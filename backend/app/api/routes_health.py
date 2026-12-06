"""Health check endpoint with non-crashing DB/runtime diagnostics."""
from __future__ import annotations

import re
from typing import Any, Dict
from fastapi import APIRouter, Request
from sqlalchemy import text

from backend.app.api import ensure_runtime_ready, get_app_settings, init_db_manager_if_needed
from backend.app.database.db import get_db_manager
from backend.app.ml.model_loader import load_model_bundle
from backend.app.ml.ocr import resolve_tesseract_cmd

router = APIRouter(tags=["health"])


@router.get("/health")
def health(request: Request) -> Dict[str, Any]:
    settings = get_app_settings(request)
    bundle = getattr(request.app.state, "model_bundle", None)
    model_error = None
    if bundle is None:
        try:
            bundle = load_model_bundle(settings.model_path, settings.model_metadata_path)
            request.app.state.model_bundle = bundle
        except Exception as exc:
            model_error = f"{type(exc).__name__}: {str(exc)[:160]}"

    db_ok = False
    db_error = None
    try:
        init_db_manager_if_needed(settings)
        with get_db_manager().get_session() as db:
            db.execute(text("SELECT 1"))
        db_ok = True
    except Exception as exc:
        safe_msg = re.sub(r"://[^@\s]+@", "://***@", str(exc))
        db_error = f"{type(exc).__name__}: {safe_msg[:180]}"

    model_ok = bundle is not None
    if model_ok and db_ok:
        # Keep cached app state ready if this was the first warm hit
        try:
            ensure_runtime_ready(request)
        except Exception:
            pass

    status = "ok" if (db_ok and model_ok) else "degraded"
    payload: Dict[str, Any] = {
        "status": status,
        "app": settings.app_name,
        "version": settings.app_version,
        "model_loaded": model_ok,
        "model_version": bundle.model_version if bundle else None,
        "database_ok": db_ok,
        "db_backend": "sqlite" if settings.resolved_database_url.startswith("sqlite") else "postgresql",
        "ocr_available": resolve_tesseract_cmd(settings.tesseract_cmd) is not None,
    }
    if model_error:
        payload["model_error"] = model_error
    if db_error:
        payload["database_error"] = db_error
    return payload
