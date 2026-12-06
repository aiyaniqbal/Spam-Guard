"""Application configuration loaded from environment / .env without exposing secrets."""
from __future__ import annotations

from functools import lru_cache
import os
from pathlib import Path
from typing import List, Optional

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]


def normalize_database_url(raw_url: str) -> str:
    """Normalize Neon / Heroku style postgres URLs for SQLAlchemy + pure-Python pg8000."""
    url = (raw_url or "").strip().strip('"').strip("'").strip()
    if not url:
        return ""
    if url.startswith("postgres://"):
        return "postgresql+pg8000://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+pg8000://" + url[len("postgresql://") :]
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_prefix="SPAMGUARD_",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "SpamGuard"
    app_version: str = "3.0.0"
    environment: str = "local"
    host: str = "127.0.0.1"
    port: int = 8000

    # Paths
    model_path: Path = ROOT_DIR / "artifacts" / "models" / "spamguard_sms_pipeline_v3.joblib"
    model_metadata_path: Path = ROOT_DIR / "artifacts" / "metadata" / "model_metadata.json"
    model_comparison_path: Path = ROOT_DIR / "artifacts" / "metadata" / "model_comparison.json"
    dataset_report_path: Path = ROOT_DIR / "datasets" / "reports" / "dataset_quality_report.json"
    data_manifest_path: Path = ROOT_DIR / "datasets" / "reports" / "data_manifest.json"
    database_path: Path = ROOT_DIR / "data" / "spamguard.db"
    database_url: Optional[str] = None

    @property
    def resolved_database_url(self) -> str:
        """Resolve explicit SPAMGUARD_DATABASE_URL, Vercel Neon env vars, or SQLite."""
        default_sqlite_path = ROOT_DIR / "data" / "spamguard.db"
        if self.database_url:
            normalized = normalize_database_url(self.database_url)
            if normalized:
                return normalized
        # Preserve isolated temporary `database_path` when tests override Settings(database_path=...)
        if self.database_path != default_sqlite_path:
            return f"sqlite:///{self.database_path.as_posix()}"
        for env_key in (
            "DATABASE_URL",
            "POSTGRES_URL",
            "POSTGRES_PRISMA_URL",
            "STORAGE_DATABASE_URL",
            "STORAGE_URL",
            "STORAGE_POSTGRES_URL",
        ):
            env_val = os.environ.get(env_key)
            if env_val:
                normalized = normalize_database_url(env_val)
                if normalized:
                    return normalized
        if os.environ.get("VERCEL"):
            return "sqlite:////tmp/spamguard.db"
        return f"sqlite:///{self.database_path.as_posix()}"

    # Security & request limits
    cors_origins_raw: str = "http://127.0.0.1:8000,http://localhost:8000"
    max_message_length: int = Field(default=2000, ge=100, le=10000)
    max_batch_size: int = Field(default=100, ge=1, le=500)
    max_request_body_bytes: int = Field(default=524288, ge=4096)  # 512 KB
    max_image_upload_bytes: int = Field(default=8 * 1024 * 1024, ge=65536)  # 8 MB
    tesseract_cmd: Optional[str] = None
    rate_limit_requests_per_minute: int = Field(default=120, ge=10)
    log_level: str = "INFO"

    # Optional PhishTank reputation provider (backend-only, never exposed to frontend)
    phishtank_api_key: Optional[str] = None
    phishtank_enabled: bool = False
    phishtank_timeout_seconds: float = 6.0

    @property
    def cors_origins(self) -> List[str]:
        origins = [o.strip() for o in self.cors_origins_raw.split(",") if o.strip()]
        vercel_url = os.environ.get("VERCEL_URL", "").strip()
        if vercel_url:
            origins.append(f"https://{vercel_url}")
        return list(dict.fromkeys(origins))


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
