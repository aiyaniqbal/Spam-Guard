"""Main FastAPI application for SpamGuard v3."""
from __future__ import annotations

from contextlib import asynccontextmanager
import re

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.app.api.image_predict import router as image_predict_router
from backend.app.api.routes_analytics import router as analytics_router
from backend.app.api.routes_explain import router as explain_router
from backend.app.api.routes_health import router as health_router
from backend.app.api.routes_history import router as history_router
from backend.app.api.routes_links import router as links_router
from backend.app.api.routes_model import router as model_router
from backend.app.api.routes_predict import router as predict_router
from backend.app.core.config import ROOT_DIR, Settings, get_settings
from backend.app.core.logging import setup_logging
from backend.app.core.security import SecurityMiddleware, SlidingWindowRateLimiter
from backend.app.database.db import init_db_manager
from backend.app.ml.model_loader import load_model_bundle

FRONTEND_DIR = ROOT_DIR / "frontend"
DIST_DIR = FRONTEND_DIR / "dist"
ASSETS_DIR = DIST_DIR / "assets"

PAGE_ROUTES = {
    "/": "index.html",
    "/detect": "index.html",
    "/batch-scan": "index.html",
    "/analytics": "index.html",
    "/link-inspector": "index.html",
    "/model-data": "index.html",
    "/how-it-works": "index.html",
    "/about": "index.html",
}


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    settings = custom_settings or get_settings()
    logger = setup_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI):
        app_instance.state.settings = settings
        app_instance.state.db_init_error = None
        app_instance.state.model_init_error = None
        try:
            init_db_manager(database_url=settings.resolved_database_url)
        except Exception as exc:
            safe_msg = re.sub(r"://[^@\s]+@", "://***@", str(exc))
            app_instance.state.db_init_error = f"{type(exc).__name__}: {safe_msg[:200]}"
            logger.exception("Database startup degraded: %s", type(exc).__name__)

        bundle = None
        try:
            bundle = load_model_bundle(settings.model_path, settings.model_metadata_path)
            app_instance.state.model_bundle = bundle
        except Exception as exc:
            app_instance.state.model_init_error = f"{type(exc).__name__}: {str(exc)[:200]}"
            logger.exception("Model startup degraded: %s", type(exc).__name__)

        logger.info(
            "SpamGuard backend started",
            extra={
                "extra_fields": {
                    "version": settings.app_version,
                    "model_version": bundle.model_version if bundle else None,
                    "db_backend": "sqlite" if settings.resolved_database_url.startswith("sqlite") else "postgresql",
                    "db_ready": app_instance.state.db_init_error is None,
                    "model_ready": app_instance.state.model_init_error is None,
                }
            },
        )
        yield

    application = FastAPI(
        title="SpamGuard API",
        version=settings.app_version,
        description="AI-Powered Spam, Scam & Phishing Detection Platform",
        lifespan=lifespan,
    )
    application.state.settings = settings

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )
    limiter = SlidingWindowRateLimiter(
        max_requests=settings.rate_limit_requests_per_minute,
        window_seconds=60,
    )
    application.add_middleware(
        SecurityMiddleware,
        max_body_bytes=settings.max_request_body_bytes,
        rate_limiter=limiter,
        route_body_limits={
            "/predict/image": settings.max_image_upload_bytes,
            "/predict/image/extract": settings.max_image_upload_bytes,
        },
    )

    application.include_router(health_router)
    application.include_router(predict_router)
    application.include_router(image_predict_router)
    application.include_router(explain_router)
    application.include_router(history_router)
    application.include_router(analytics_router)
    application.include_router(model_router)
    application.include_router(links_router)

    @application.exception_handler(Exception)
    async def _unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server error: %s", type(exc).__name__)
        safe_msg = re.sub(r"://[^@\s]+@", "://***@", str(exc))
        return JSONResponse(
            status_code=500,
            content={"detail": f"Server error ({type(exc).__name__}): {safe_msg[:220]}"},
        )

    if ASSETS_DIR.exists():
        application.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")

    def _serve_page(filename: str) -> FileResponse:
        page_path = (DIST_DIR / filename).resolve()
        if DIST_DIR.resolve() not in page_path.parents or not page_path.exists():
            raise HTTPException(status_code=404, detail="Frontend page not found.")
        return FileResponse(path=str(page_path), media_type="text/html; charset=utf-8")

    for route_path, html_file in PAGE_ROUTES.items():
        def make_handler(fname: str):
            def page_handler() -> FileResponse:
                return _serve_page(fname)
            return page_handler

        application.add_api_route(
            route_path,
            make_handler(html_file),
            methods=["GET"],
            include_in_schema=False,
        )

    return application


app = create_app()
