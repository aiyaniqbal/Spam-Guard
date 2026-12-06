"""Vercel Python Serverless Function ASGI entrypoint for SpamGuard."""
from backend.app.main import app

__all__ = ["app"]
