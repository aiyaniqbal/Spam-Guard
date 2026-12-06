"""Plain-language explanation endpoints for stored scan records."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.app.api import get_db
from backend.app.database.repository import ScanHistoryRepository
from backend.app.ml.explain import (
    format_shareable_explanation,
    generate_plain_explanation,
)
from backend.app.ml.rules import analyze_rules

router = APIRouter(prefix="/explain", tags=["explain"])


class ExplainRecordOut(BaseModel):
    id: str
    verdict: str
    plain_explanation: str
    share_text: str


def _build_record_explanation(rec: dict) -> tuple[str, str]:
    rule_info = analyze_rules(rec.get("message", ""))
    explanation = generate_plain_explanation(
        rec["verdict"],
        rule_info.get("indicators"),
        rule_info.get("benign_signals"),
        confidence=float(rec.get("confidence", 0.0)),
    )
    share_text = format_shareable_explanation(rec["verdict"], explanation)
    return explanation, share_text


@router.get("/{history_id}", response_model=ExplainRecordOut)
def get_record_explanation(
    history_id: str,
    db: Session = Depends(get_db),
) -> ExplainRecordOut:
    rec = ScanHistoryRepository(db).get(history_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Scan record not found.")
    explanation, share_text = _build_record_explanation(rec)
    return ExplainRecordOut(
        id=rec["id"],
        verdict=rec["verdict"],
        plain_explanation=explanation,
        share_text=share_text,
    )


@router.get("/{history_id}/share-text", response_class=PlainTextResponse)
def get_shareable_explanation_text(
    history_id: str,
    db: Session = Depends(get_db),
) -> PlainTextResponse:
    rec = ScanHistoryRepository(db).get(history_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Scan record not found.")
    _, share_text = _build_record_explanation(rec)
    return PlainTextResponse(content=share_text, media_type="text/plain; charset=utf-8")
