"""Single and batch message prediction endpoints."""
from __future__ import annotations

import logging
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.app.api import get_app_settings, get_model_bundle, open_db_session
from backend.app.core.config import Settings
from backend.app.core.logging import message_fingerprint
from backend.app.database.repository import ScanHistoryRepository
from backend.app.ml.explain import generate_plain_explanation
from backend.app.ml.model_loader import ModelBundle
from backend.app.ml.predictor import predict_message
from backend.app.schemas.prediction import (
    BatchItemResult,
    BatchPredictRequest,
    BatchPredictResponse,
    BatchSummary,
    PredictRequest,
    PredictionResult,
)

router = APIRouter(tags=["prediction"])
logger = logging.getLogger("spamguard.predict")


def execute_text_prediction(
    *,
    text: str,
    bundle: ModelBundle,
    db: Optional[Session],
    save_history: bool = True,
    explain: bool = False,
    source: str = "text",
    scan_type: str = "single",
) -> Dict[str, Any]:
    """Run unified ML + rules inference, optional SQLite logging, and optional explanation."""
    result = predict_message(text, bundle, scan_type=scan_type)
    result["source"] = source

    if explain:
        result["plain_explanation"] = generate_plain_explanation(
            result["verdict"],
            result.get("indicators"),
            result.get("benign_signals"),
            confidence=result["confidence"],
        )

    if save_history:
        if db is None:
            raise RuntimeError("Database session is required when save_history=True.")
        repo = ScanHistoryRepository(db)
        saved = repo.create(
            message=text,
            prediction=result["normalized_label"],
            verdict=result["verdict"],
            class_id=result["class_id"],
            confidence=result["confidence"],
            spam_probability=result["spam_probability"],
            ham_probability=result["ham_probability"],
            reasons=result["reasons"],
            categories=result["categories"],
            extracted_urls=result["extracted_urls"],
            model_version=result["model_version"],
            scan_type=scan_type,
            source=source,
        )
        result["id"] = saved["id"]

    logger.info(
        "Message predicted",
        extra={
            "extra_fields": {
                "msg_hash": message_fingerprint(text),
                "msg_len": len(text),
                "verdict": result["verdict"],
                "confidence": result["confidence"],
                "source": source,
            }
        },
    )
    return result


@router.post("/predict", response_model=PredictionResult)
def predict_single(
    payload: PredictRequest,
    explain: bool = Query(default=False, description="Include jargon-free plain-language explanation"),
    bundle: ModelBundle = Depends(get_model_bundle),
    settings: Settings = Depends(get_app_settings),
) -> PredictionResult:
    db: Optional[Session] = open_db_session(settings) if payload.save_history else None
    try:
        result = execute_text_prediction(
            text=payload.text,
            bundle=bundle,
            db=db,
            save_history=payload.save_history,
            explain=bool(explain or payload.explain),
            source=payload.source,
            scan_type="single",
        )
        return PredictionResult(**result)
    finally:
        if db is not None:
            db.close()


@router.post("/predict/batch", response_model=BatchPredictResponse)
def predict_batch(
    payload: BatchPredictRequest,
    bundle: ModelBundle = Depends(get_model_bundle),
    settings: Settings = Depends(get_app_settings),
) -> BatchPredictResponse:
    if len(payload.messages) > settings.max_batch_size:
        from fastapi import HTTPException
        raise HTTPException(
            status_code=400,
            detail=f"Batch size {len(payload.messages)} exceeds limit of {settings.max_batch_size} messages.",
        )

    items: List[BatchItemResult] = []
    to_persist = []
    spam_count = 0
    ham_count = 0
    uncertain_count = 0
    succeeded = 0
    failed = 0

    for idx, raw in enumerate(payload.messages):
        text = (raw or "").strip() if isinstance(raw, str) else ""
        preview = " ".join(text.split())[:100]
        if not text:
            failed += 1
            items.append(BatchItemResult(
                index=idx,
                status="error",
                message_preview="(empty message)",
                error="Message cannot be empty.",
            ))
            continue
        if len(text) > settings.max_message_length:
            failed += 1
            items.append(BatchItemResult(
                index=idx,
                status="error",
                message_preview=preview + "…",
                error=f"Message exceeds {settings.max_message_length} character limit.",
            ))
            continue

        res = predict_message(text, bundle, scan_type="batch")
        pred_id = str(uuid.uuid4())
        res["id"] = pred_id
        succeeded += 1
        if res["verdict"] == "spam":
            spam_count += 1
        elif res["verdict"] == "ham":
            ham_count += 1
        else:
            uncertain_count += 1

        if payload.save_history:
            to_persist.append({
                "id": pred_id,
                "message": text,
                "prediction": res["normalized_label"],
                "verdict": res["verdict"],
                "class_id": res["class_id"],
                "confidence": res["confidence"],
                "spam_probability": res["spam_probability"],
                "ham_probability": res["ham_probability"],
                "reasons": res["reasons"],
                "categories": res["categories"],
                "extracted_urls": res["extracted_urls"],
                "model_version": res["model_version"],
                "scan_type": "batch",
            })

        items.append(BatchItemResult(
            index=idx,
            status="ok",
            message_preview=preview,
            result=PredictionResult(**res),
        ))

    if payload.save_history and to_persist:
        db = open_db_session(settings)
        try:
            ScanHistoryRepository(db).create_many(to_persist)
        finally:
            db.close()

    logger.info(
        "Batch messages predicted",
        extra={
            "extra_fields": {
                "total": len(payload.messages),
                "succeeded": succeeded,
                "failed": failed,
                "spam": spam_count,
                "ham": ham_count,
                "uncertain": uncertain_count,
            }
        },
    )
    return BatchPredictResponse(
        summary=BatchSummary(
            total=len(payload.messages),
            succeeded=succeeded,
            failed=failed,
            spam_count=spam_count,
            ham_count=ham_count,
            uncertain_count=uncertain_count,
        ),
        items=items,
    )
