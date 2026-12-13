"""Pydantic request and response schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=6, max_length=128)
    email: str | None = Field(default=None, max_length=120)
    display_name: str | None = Field(default=None, min_length=2, max_length=40)


class LoginRequest(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class UpgradeGuestRequest(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=6, max_length=128)
    email: str | None = Field(default=None, max_length=120)


class ProfileUpdateRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=40)
    selected_character: str | None = None
    selected_outfit: str | None = None
    difficulty: str | None = None
    tutorial_completed: bool | None = None
    audio_settings: dict[str, Any] | None = None
    accessibility: dict[str, Any] | None = None


class SaveProgressRequest(BaseModel):
    current_level: int = Field(ge=1, le=7)
    checkpoint: dict[str, Any] = Field(default_factory=dict)
    inventory: list[str] = Field(default_factory=list)
    clues: list[str] = Field(default_factory=list)
    choices: dict[str, Any] = Field(default_factory=dict)
    collectibles: list[str] = Field(default_factory=list)


class CompleteLevelRequest(BaseModel):
    level_number: int = Field(ge=1, le=7)
    completion_time_sec: float = Field(gt=0, le=36000)
    difficulty: str = "survivor"
    puzzles_solved: int = Field(default=0, ge=0)
    clues_found: int = Field(default=0, ge=0)
    collectibles_found: list[str] = Field(default_factory=list)
    secret_found: bool = False
    secret_mission_completed: bool = False
    hits_taken: int = Field(default=0, ge=0)
    boss_defeated: bool = False
    ending_type: str | None = None
    choices: dict[str, Any] = Field(default_factory=dict)


class RecordEventRequest(BaseModel):
    event_type: str  # "death" | "clue" | "puzzle" | "secret"
    level_number: int = Field(ge=1, le=7)
    detail: str | None = None
