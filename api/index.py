"""Vercel Python Serverless Function ASGI entrypoint for SpamGuard."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

try:
    from backend.app.main import app  # noqa: E402
except Exception as startup_exc:  # pragma: no cover - defensive Vercel cold-start diagnostic fallback
    from fastapi import FastAPI, Request
    from fastapi.responses import JSONResponse

    safe_err = re.sub(r"://[^@\s]+@", "://***@", f"{type(startup_exc).__name__}: {startup_exc}")[:240]
    app = FastAPI(title="SpamGuard API (Startup Fallback)")

    @app.get("/health")
    def _startup_health():
        return {
            "status": "degraded",
            "app": "SpamGuard",
            "model_loaded": False,
            "database_ok": False,
            "startup_error": safe_err,
        }

    @app.api_route("/{full_path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
    async def _startup_error_route(_request: Request, full_path: str = ""):
        return JSONResponse(
            status_code=500,
            content={"detail": f"Backend startup failed on /{full_path}: {safe_err}"},
        )

__all__ = ["app"]
