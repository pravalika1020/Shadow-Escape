"""Application configuration, progression constants, and deterministic events."""

from __future__ import annotations

import hashlib
import os
from datetime import date, datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"


def resolve_database_url() -> tuple[str, bool]:
    """Resolve database URL from env vars with safe Vercel and local SQLite fallbacks.

    Returns (database_url, is_ephemeral_sqlite).
    """
    raw = (
        os.environ.get("SHADOW_ESCAPE_DB_URL")
        or os.environ.get("DATABASE_URL")
        or os.environ.get("POSTGRES_URL")
    )
    if raw:
        url = raw.strip()
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url[len("postgres://"):]
        elif url.startswith("postgresql://") and "+psycopg" not in url:
            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        return url, False

    if os.environ.get("VERCEL"):
        # Vercel serverless functions have a read-only code directory; /tmp is writable (ephemeral)
        return "sqlite:////tmp/shadow_escape.db", True

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(DATA_DIR / 'shadow_escape.db').as_posix()}", False


DATABASE_URL, IS_EPHEMERAL_SQLITE = resolve_database_url()

SECRET_KEY = (
    os.environ.get("SHADOW_ESCAPE_SECRET")
    or os.environ.get("SECRET_KEY")
    or "shadow-escape-forbidden-world-local-dev-secret-2026"
)
TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 14  # 14 days

CHARACTERS = {
    "elena": {
        "id": "elena",
        "name": "Elena Vance",
        "title": "Occult Archivist",
        "perk": "Radiant Lantern (+22% light radius, +15% clue XP)",
        "speed": 178,
        "light_radius": 235,
        "stamina_max": 100,
        "color": "#e2b068",
        "accent": "#6ec5ff",
    },
    "marcus": {
        "id": "marcus",
        "name": "Marcus Vale",
        "title": "Master Locksmith",
        "perk": "Quick Reflex (+25% dash stamina, +15% puzzle bonus)",
        "speed": 186,
        "light_radius": 195,
        "stamina_max": 125,
        "color": "#7aa2f7",
        "accent": "#ffd166",
    },
    "sera": {
        "id": "sera",
        "name": "Sera Thorne",
        "title": "Shadow-Touched",
        "perk": "Veil Walker (+10% speed, longer shadow-stun pulse)",
        "speed": 198,
        "light_radius": 205,
        "stamina_max": 110,
        "color": "#c084fc",
        "accent": "#f43f5e",
    },
}

OUTFITS = {
    "default": {
        "id": "default",
        "name": "Traveler's Coat",
        "description": "Worn wool coat worn on the night you vanished.",
        "unlock_hint": "Unlocked by default",
        "primary": None,
        "trim": None,
    },
    "midnight_cloak": {
        "id": "midnight_cloak",
        "name": "Midnight Cloak",
        "description": "Obsidian weave stitched with silver ward-thread.",
        "unlock_hint": "Reach Player Level 2 or clear Level 1",
        "primary": "#1f2438",
        "trim": "#94a3b8",
    },
    "alchemist_coat": {
        "id": "alchemist_coat",
        "name": "Alchemist's Mantle",
        "description": "Brass-buttoned laboratory coat stained with luminescent serum.",
        "unlock_hint": "Clear Level 3 or unlock from a Mystery Reliquary",
        "primary": "#115e59",
        "trim": "#fbbf24",
    },
    "gilded_sentinel": {
        "id": "gilded_sentinel",
        "name": "Gilded Sentinel",
        "description": "Ceremonial armor of the Underground City's oathkeepers.",
        "unlock_hint": "Reach Player Level 4 or clear Level 5",
        "primary": "#78350f",
        "trim": "#fde047",
    },
    "astral_shroud": {
        "id": "astral_shroud",
        "name": "Astral Shroud",
        "description": "Woven from fractured starlight inside the Shadow Nexus.",
        "unlock_hint": "Complete the Final Level or unlock 8 achievements",
        "primary": "#4c1d95",
        "trim": "#38bdf8",
    },
}

DIFFICULTY_MODIFIERS = {
    "explorer": {"label": "Explorer", "timer_mult": 1.35, "damage_mult": 0.65, "score_mult": 0.85},
    "survivor": {"label": "Survivor", "timer_mult": 1.0, "damage_mult": 1.0, "score_mult": 1.0},
    "nightmare": {"label": "Nightmare", "timer_mult": 0.8, "damage_mult": 1.45, "score_mult": 1.4},
}


def xp_for_level(level: int) -> int:
    """Total cumulative XP required to reach a given player level."""
    if level <= 1:
        return 0
    return int(120 * (level - 1) + 45 * ((level - 1) ** 2))


def compute_player_level(xp: int) -> int:
    """Compute player level from total XP."""
    lvl = 1
    while xp >= xp_for_level(lvl + 1) and lvl < 50:
        lvl += 1
    return lvl


def current_week_key(now: datetime | None = None) -> str:
    """Return ISO year-week key for weekly competitions (e.g. '2026-W50')."""
    dt = now or datetime.now(timezone.utc)
    iso = dt.isocalendar()
    return f"{iso.year}-W{iso.week:02d}"


def get_daily_challenge(today: date | None = None) -> dict:
    """Generate a fair, non-manipulative daily challenge based on UTC date."""
    d = today or datetime.now(timezone.utc).date()
    seed = int(hashlib.sha256(d.isoformat().encode()).hexdigest()[:8], 16)
    templates = [
        {
            "code": f"daily_{d.isoformat()}_speed",
            "title": "Whispering Haste",
            "description": "Escape Level 1 (The Abandoned Mansion) in under 180 seconds.",
            "target_level": 1,
            "condition": "time_under",
            "threshold": 180,
            "xp_reward": 140,
            "mystery_reward": True,
        },
        {
            "code": f"daily_{d.isoformat()}_relics",
            "title": "Curator of Secrets",
            "description": "Collect at least 2 Memory Shards in Level 2 (The Haunted Hospital).",
            "target_level": 2,
            "condition": "collectibles_at_least",
            "threshold": 2,
            "xp_reward": 160,
            "mystery_reward": True,
        },
        {
            "code": f"daily_{d.isoformat()}_stealth",
            "title": "Unseen Through the Fog",
            "description": "Complete Level 4 (The Forgotten Forest) taking 1 or fewer hits.",
            "target_level": 4,
            "condition": "hits_at_most",
            "threshold": 1,
            "xp_reward": 180,
            "mystery_reward": True,
        },
        {
            "code": f"daily_{d.isoformat()}_scholar",
            "title": "Echoes of the Lab",
            "description": "Complete Level 3 (The Underground Laboratory) and uncover its secret room.",
            "target_level": 3,
            "condition": "secret_found",
            "threshold": 1,
            "xp_reward": 175,
            "mystery_reward": True,
        },
    ]
    chosen = templates[seed % len(templates)]
    chosen["date"] = d.isoformat()
    return chosen


def get_active_limited_event(now: datetime | None = None) -> dict:
    """Return the current seasonal/weekly limited-time event metadata (always fair & free)."""
    dt = now or datetime.now(timezone.utc)
    week_num = dt.isocalendar().week
    events = [
        {
            "id": "crimson_eclipse",
            "name": "Crimson Eclipse Week",
            "description": "All levels grant +20% bonus XP and extra Mystery Reliquary fragments when secrets are found.",
            "xp_bonus_pct": 20,
            "badge": "Limited-Time Event",
        },
        {
            "id": "lantern_vigil",
            "name": "Vigil of the Lantern",
            "description": "Secret missions yield bonus Archivists' XP and unlockable cosmetic drops.",
            "xp_bonus_pct": 15,
            "badge": "Seasonal Vigil",
        },
    ]
    evt = dict(events[week_num % len(events)])
    evt["week_key"] = current_week_key(dt)
    return evt
