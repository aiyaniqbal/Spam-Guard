"""Image screenshot OCR prediction endpoints."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session

from backend.app.api import get_app_settings, get_model_bundle, open_db_session
from backend.app.api.routes_predict import execute_text_prediction
from backend.app.core.config import Settings
from backend.app.ml.model_loader import ModelBundle
from backend.app.ml.ocr import OcrError, extract_text_from_image
from backend.app.schemas.prediction import OcrSummaryOut, PredictionResult

router = APIRouter(tags=["prediction"])


async def _read_image_bytes(file: UploadFile, max_bytes: int) -> bytes:
    content = await file.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Uploaded image exceeds {max_bytes // (1024 * 1024)} MB limit.",
        )
    return content


@router.post("/predict/image/extract", response_model=OcrSummaryOut)
async def extract_image_text_only(
    file: UploadFile = File(...),
    settings: Settings = Depends(get_app_settings),
) -> OcrSummaryOut:
    """Extract & inspect OCR text from a screenshot before classifying or saving."""
    image_bytes = await _read_image_bytes(file, settings.max_image_upload_bytes)
    try:
        ocr_result = extract_text_from_image(
            image_bytes,
            max_bytes=settings.max_image_upload_bytes,
            tesseract_cmd=settings.tesseract_cmd,
        )
    except OcrError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return OcrSummaryOut(**ocr_result.to_summary_dict(include_words=True))


@router.post("/predict/image", response_model=PredictionResult)
async def predict_from_image(
    file: UploadFile = File(...),
    save_history: bool = Form(default=True),
    explain: bool = Form(default=False),
    explain_query: Optional[bool] = Query(default=None, alias="explain"),
    bundle: ModelBundle = Depends(get_model_bundle),
    settings: Settings = Depends(get_app_settings),
) -> PredictionResult:
    """Extract text via local Tesseract OCR and classify using the unified prediction pipeline."""
    image_bytes = await _read_image_bytes(file, settings.max_image_upload_bytes)
    try:
        ocr_result = extract_text_from_image(
            image_bytes,
            max_bytes=settings.max_image_upload_bytes,
            tesseract_cmd=settings.tesseract_cmd,
        )
    except OcrError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    capped_text = ocr_result.extracted_text[: settings.max_message_length].strip()
    if len(ocr_result.extracted_text) > settings.max_message_length:
        ocr_result.warnings.append(
            f"Extracted text trimmed to {settings.max_message_length} characters for classification."
        )

    want_explain = bool(explain_query if explain_query is not None else explain)
    db: Optional[Session] = open_db_session(settings) if save_history else None
    try:
        result = execute_text_prediction(
            text=capped_text,
            bundle=bundle,
            db=db,
            save_history=save_history,
            explain=want_explain,
            source="ocr",
            scan_type="single",
        )
        result["ocr"] = ocr_result.to_summary_dict(include_words=True)
        return PredictionResult(**result)
    finally:
        if db is not None:
            db.close()
