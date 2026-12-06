"""Unified ASGI package exposing `app` for both `uvicorn api:app` and Vercel."""
from backend.app.main import app, create_app

__all__ = ["app", "create_app"]
