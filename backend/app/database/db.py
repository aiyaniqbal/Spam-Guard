"""SQLite engine and session lifecycle management."""
from __future__ import annotations

from pathlib import Path
from typing import Optional

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    pass


class DatabaseManager:
    """Manages SQLAlchemy engine and session creation for a configured SQLite path."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        url = f"sqlite:///{self.db_path.as_posix()}"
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
        """Apply additive schema migrations for existing SQLite databases."""
        with self.engine.begin() as conn:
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

    def get_session(self) -> Session:
        return self.SessionLocal()


_db_manager: Optional[DatabaseManager] = None


def init_db_manager(db_path: Path) -> DatabaseManager:
    global _db_manager
    _db_manager = DatabaseManager(db_path)
    _db_manager.create_tables()
    return _db_manager


def get_db_manager(db_path: Optional[Path] = None) -> DatabaseManager:
    global _db_manager
    if _db_manager is None:
        if db_path is None:
            from backend.app.core.config import get_settings
            db_path = get_settings().database_path
        return init_db_manager(db_path)
    return _db_manager
