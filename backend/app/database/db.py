"""SQLite & Neon PostgreSQL engine and session lifecycle management."""
from __future__ import annotations

import os
import ssl
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool


class Base(DeclarativeBase):
    pass


def _prepare_postgres_engine_args(url: str) -> tuple[str, Dict[str, Any]]:
    """Adapt libpq URL params (e.g. Neon `?sslmode=require&channel_binding=require`) cleanly for pg8000."""
    if not url.startswith("postgresql+pg8000://"):
        return url, {}

    parsed = urlsplit(url)
    params = dict(parse_qsl(parsed.query, keep_blank_values=True))
    sslmode = params.pop("sslmode", "").lower()
    raw_timeout = params.pop("connect_timeout", "")
    for libpq_only_key in ("channel_binding", "pgbouncer", "target_session_attrs", "gssencmode", "options"):
        params.pop(libpq_only_key, None)
    clean_query = urlencode(params)
    clean_url = urlunsplit((parsed.scheme, parsed.netloc, parsed.path, clean_query, parsed.fragment))

    host = (parsed.hostname or "").lower()
    use_ssl = sslmode in {"require", "verify-ca", "verify-full"} or (
        sslmode != "disable" and host not in {"localhost", "127.0.0.1", "::1"}
    )
    connect_args: Dict[str, Any] = {}
    if use_ssl:
        connect_args["ssl_context"] = ssl.create_default_context()
    try:
        timeout_val = int(raw_timeout) if raw_timeout else 8
        if timeout_val > 0:
            connect_args["timeout"] = timeout_val
    except ValueError:
        connect_args["timeout"] = 8
    return clean_url, connect_args


class DatabaseManager:
    """Manages SQLAlchemy engine and session creation for local SQLite or remote PostgreSQL."""

    def __init__(
        self,
        db_path: Optional[Path] = None,
        database_url: Optional[str] = None,
    ) -> None:
        if database_url:
            url = database_url
        elif db_path is not None:
            self.db_path = Path(db_path)
            url = f"sqlite:///{self.db_path.as_posix()}"
        else:
            from backend.app.core.config import get_settings
            url = get_settings().resolved_database_url

        self.database_url = url
        self.is_sqlite = url.startswith("sqlite")

        if self.is_sqlite:
            if not hasattr(self, "db_path") and db_path is not None:
                self.db_path = Path(db_path)
            if url.startswith("sqlite:///") and not url.endswith(":memory:"):
                raw_path = url[len("sqlite:///") :]
                Path(raw_path).parent.mkdir(parents=True, exist_ok=True)
            self.engine: Engine = create_engine(
                url,
                connect_args={"check_same_thread": False},
                future=True,
            )

            @event.listens_for(self.engine, "connect")
            def _set_sqlite_pragma(dbapi_conn, _connection_record) -> None:
                cursor = dbapi_conn.cursor()
                cursor.execute("PRAGMA journal_mode=WAL;")
                cursor.execute("PRAGMA synchronous=NORMAL;")
                cursor.execute("PRAGMA foreign_keys=ON;")
                cursor.close()
        else:
            pg_url, pg_connect_args = _prepare_postgres_engine_args(url)
            use_null_pool = bool(os.environ.get("VERCEL")) or "-pooler." in pg_url
            engine_kwargs: Dict[str, Any] = {
                "connect_args": pg_connect_args,
                "future": True,
            }
            if use_null_pool:
                engine_kwargs["poolclass"] = NullPool
            else:
                engine_kwargs.update(
                    pool_pre_ping=True,
                    pool_recycle=60,
                    pool_size=2,
                    max_overflow=3,
                )
            self.engine = create_engine(pg_url, **engine_kwargs)

        self.SessionLocal = sessionmaker(
            bind=self.engine,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
            class_=Session,
        )

    def create_tables(self) -> None:
        from backend.app.database import models  # noqa: F401
        Base.metadata.create_all(bind=self.engine)
        self._apply_migrations()

    def _apply_migrations(self) -> None:
        """Apply additive schema migrations cleanly on SQLite or PostgreSQL."""
        with self.engine.begin() as conn:
            if self.is_sqlite:
                cols = {
                    row[1]
                    for row in conn.execute(text("PRAGMA table_info(scan_history)")).fetchall()
                }
                if cols and "source" not in cols:
                    conn.execute(
                        text("ALTER TABLE scan_history ADD COLUMN source VARCHAR(24) NOT NULL DEFAULT 'text'")
                    )
                    conn.execute(
                        text("CREATE INDEX IF NOT EXISTS ix_scan_history_source ON scan_history (source)")
                    )
            else:
                cols = {
                    row[0]
                    for row in conn.execute(
                        text(
                            "SELECT column_name FROM information_schema.columns "
                            "WHERE table_name = 'scan_history'"
                        )
                    ).fetchall()
                }
                if cols and "source" not in cols:
                    conn.execute(
                        text("ALTER TABLE scan_history ADD COLUMN IF NOT EXISTS source VARCHAR(24) NOT NULL DEFAULT 'text'")
                    )
                    conn.execute(
                        text("CREATE INDEX IF NOT EXISTS ix_scan_history_source ON scan_history (source)")
                    )

    def get_session(self) -> Session:
        return self.SessionLocal()


_db_manager: Optional[DatabaseManager] = None


def init_db_manager(
    db_path: Optional[Path] = None,
    database_url: Optional[str] = None,
) -> DatabaseManager:
    global _db_manager
    manager = DatabaseManager(db_path=db_path, database_url=database_url)
    try:
        manager.create_tables()
    except Exception:
        manager.engine.dispose()
        raise
    if _db_manager is not None and _db_manager is not manager:
        try:
            _db_manager.engine.dispose()
        except Exception:
            pass
    _db_manager = manager
    return _db_manager


def get_db_manager(
    db_path: Optional[Path] = None,
    database_url: Optional[str] = None,
) -> DatabaseManager:
    global _db_manager
    if _db_manager is None:
        if db_path is None and database_url is None:
            from backend.app.core.config import get_settings
            database_url = get_settings().resolved_database_url
        return init_db_manager(db_path=db_path, database_url=database_url)
    return _db_manager
