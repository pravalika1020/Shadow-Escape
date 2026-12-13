"""SQLAlchemy ORM models for Shadow Escape - The Forbidden World."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    """Registered and guest user accounts."""

    __tablename__ = "Users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(120), unique=True, nullable=True)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    is_guest: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    profile: Mapped[PlayerProfile] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    progress: Mapped[GameProgress] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    rewards: Mapped[list[PlayerReward]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    leaderboard_entries: Mapped[list[Leaderboard]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class PlayerProfile(Base):
    """Player customization, progression, settings, and statistics."""

    __tablename__ = "PlayerProfiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("Users.id"), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(64), nullable=False)
    selected_character: Mapped[str] = mapped_column(String(32), default="elena", nullable=False)
    selected_outfit: Mapped[str] = mapped_column(String(32), default="default", nullable=False)
    unlocked_outfits_json: Mapped[str] = mapped_column(Text, default='["default"]', nullable=False)
    xp: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    player_level: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    difficulty: Mapped[str] = mapped_column(String(24), default="survivor", nullable=False)
    tutorial_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    audio_settings_json: Mapped[str] = mapped_column(
        Text,
        default='{"master":0.75,"music":0.55,"sfx":0.8,"muted":false}',
        nullable=False,
    )
    accessibility_json: Mapped[str] = mapped_column(
        Text,
        default='{"highContrast":false,"reducedMotion":false,"largeText":false,"visualAudio":false}',
        nullable=False,
    )
    stats_json: Mapped[str] = mapped_column(
        Text,
        default='{"runsCompleted":0,"puzzlesSolved":0,"secretsFound":0,"cluesRead":0,"totalTimeSec":0,"bestTimes":{},"deaths":0,"bossesDefeated":0}',
        nullable=False,
    )

    user: Mapped[User] = relationship(back_populates="profile")


class GameProgress(Base):
    """Cloud-ready save state, unlocked chapters, checkpoints, collectibles, and choices."""

    __tablename__ = "GameProgress"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("Users.id"), unique=True, nullable=False)
    current_level: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    unlocked_level: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    completed_levels_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    checkpoint_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    inventory_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    clues_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    choices_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    collectibles_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    endings_unlocked_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    user: Mapped[User] = relationship(back_populates="progress")


class Level(Base):
    """Metadata and par requirements for each of the 7 chapters."""

    __tablename__ = "Levels"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    level_number: Mapped[int] = mapped_column(Integer, unique=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    subtitle: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    time_limit_sec: Mapped[int] = mapped_column(Integer, default=300, nullable=False)
    par_time_sec: Mapped[int] = mapped_column(Integer, default=180, nullable=False)
    secret_mission_desc: Mapped[str] = mapped_column(String(240), nullable=False)
    boss_name: Mapped[str | None] = mapped_column(String(100), nullable=True)


class Achievement(Base):
    """Catalog of achievement badges earnable through exploration, skill, and secrets."""

    __tablename__ = "Achievements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(String(240), nullable=False)
    icon: Mapped[str] = mapped_column(String(32), default="★", nullable=False)
    xp_reward: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    category: Mapped[str] = mapped_column(String(40), default="story", nullable=False)


class PlayerReward(Base):
    """Unlocked achievements, daily challenges, secret missions, and mystery rewards."""

    __tablename__ = "PlayerRewards"
    __table_args__ = (
        UniqueConstraint("user_id", "reward_type", "reward_code", name="uq_user_reward"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("Users.id"), nullable=False, index=True)
    reward_type: Mapped[str] = mapped_column(String(40), nullable=False)  # achievement | daily | mystery | secret_mission | outfit
    reward_code: Mapped[str] = mapped_column(String(80), nullable=False)
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(String(260), nullable=False)
    metadata_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    earned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="rewards")


class Leaderboard(Base):
    """Global and weekly competition leaderboard records."""

    __tablename__ = "Leaderboard"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("Users.id"), nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(64), nullable=False)
    level_number: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    difficulty: Mapped[str] = mapped_column(String(24), default="survivor", nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    completion_time_sec: Mapped[float] = mapped_column(Float, nullable=False)
    ending_type: Mapped[str | None] = mapped_column(String(48), nullable=True)
    week_key: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="leaderboard_entries")
