"""FastAPI route dependencies with serverless cold-start fallback initialization."""
from __future__ import annotations

import re
from typing import Generator
from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from backend.app.core.config import Settings, get_settings
from backend.app.database.db import get_db_manager, init_db_manager
from backend.app.ml.model_loader import ModelBundle, load_model_bundle


def _safe_error_detail(prefix: str, exc: Exception) -> str:
    safe_msg = re.sub(r"://[^@\s]+@", "://***@", str(exc))
    return f"{prefix} ({type(exc).__name__}): {safe_msg[:200]}"


def get_app_settings(request: Request) -> Settings:
    s = getattr(request.app.state, "settings", None)
    if s is not None:
        return s
    return get_settings()


def get_db(request: Request) -> Generator[Session, None, None]:
    settings = get_app_settings(request)
    try:
        init_db_manager_if_needed(settings)
        db = get_db_manager().get_session()
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=_safe_error_detail("Database unavailable", exc),
        ) from exc
    try:
        yield db
    finally:
        db.close()


def open_db_session(settings: Settings) -> Session:
    """Lazily open a SQLAlchemy session only when an endpoint needs persistence."""
    try:
        init_db_manager_if_needed(settings)
        return get_db_manager().get_session()
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=_safe_error_detail("Database unavailable", exc),
        ) from exc


def ensure_runtime_ready(request: Request) -> ModelBundle:
    """Lazy-initialize DB & model bundle if ASGI lifespan did not run (e.g. serverless adapters)."""
    settings = get_app_settings(request)
    if getattr(request.app.state, "settings", None) is None:
        request.app.state.settings = settings
    init_db_manager_if_needed(settings)
    bundle = getattr(request.app.state, "model_bundle", None)
    if bundle is None:
        bundle = load_model_bundle(settings.model_path, settings.model_metadata_path)
        request.app.state.model_bundle = bundle
    return bundle


def init_db_manager_if_needed(settings: Settings) -> None:
    from backend.app.database import db as db_mod
    target_url = settings.resolved_database_url
    if db_mod._db_manager is None or db_mod._db_manager.database_url != target_url:
        init_db_manager(database_url=target_url)


def get_model_bundle(request: Request) -> ModelBundle:
    bundle = getattr(request.app.state, "model_bundle", None)
    if bundle is None:
        settings = get_app_settings(request)
        if getattr(request.app.state, "settings", None) is None:
            request.app.state.settings = settings
        try:
            bundle = load_model_bundle(settings.model_path, settings.model_metadata_path)
            request.app.state.model_bundle = bundle
        except Exception as exc:
            raise HTTPException(
                status_code=503,
                detail=_safe_error_detail("Model artifact unavailable", exc),
            ) from exc
    return bundle
