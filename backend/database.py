"""SQLite / PostgreSQL & SQLAlchemy database setup."""

from __future__ import annotations

import threading

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from backend.config import DATABASE_URL


class Base(DeclarativeBase):
    """Base declarative class for all ORM models."""


is_sqlite = DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if is_sqlite else {}
engine_kwargs = {"connect_args": connect_args, "future": True}
if not is_sqlite:
    # Serverless Postgres (e.g. Neon) closes idle connections; pre-ping recovers cleanly.
    engine_kwargs["pool_pre_ping"] = True

engine = create_engine(DATABASE_URL, **engine_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

_init_lock = threading.Lock()
_initialized = False


def get_db():
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    ensure_db_ready()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create all database tables if they do not exist."""
    import backend.models  # noqa: F401

    Base.metadata.create_all(bind=engine)


def ensure_db_ready() -> None:
    """Thread-safe one-time schema initialization and idempotent seeding."""
    global _initialized
    if _initialized:
        return
    with _init_lock:
        if _initialized:
            return
        from backend.seed import seed_database

        init_db()
        with SessionLocal() as db:
            seed_database(db)
        _initialized = True
