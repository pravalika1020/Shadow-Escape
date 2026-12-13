"""Database seeding for the 7 chapters and achievement catalog."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.models import Achievement, Level

SEED_LEVELS = [
    {
        "level_number": 1,
        "slug": "abandoned-mansion",
        "title": "The Abandoned Mansion",
        "subtitle": "Chapter I · Blackwood Manor",
        "description": (
            "You awaken on cold oak floorboards with no memory of how you arrived. "
            "Storm-lashed shutters rattle as shadowy silhouettes patrol the halls. "
            "Uncover the brass key, align the Grandfather Clock, and escape before the manor seals itself forever."
        ),
        "time_limit_sec": 300,
        "par_time_sec": 150,
        "secret_mission_desc": "Discover the hidden study behind the sliding bookcase and recover the Blackwood Ledger.",
        "boss_name": None,
    },
    {
        "level_number": 2,
        "slug": "haunted-hospital",
        "title": "The Haunted Hospital",
        "subtitle": "Chapter II · St. Jude Quarantine Wing",
        "description": (
            "A flickering corridor leads into an abandoned isolation ward. "
            "Restore the backup generator, decode the patient wristband cipher, and outrun the quarantine lockdown."
        ),
        "time_limit_sec": 330,
        "par_time_sec": 175,
        "secret_mission_desc": "Reach the hidden Cold Storage room and escape with fewer than 2 Phantom hits.",
        "boss_name": None,
    },
    {
        "level_number": 3,
        "slug": "underground-laboratory",
        "title": "The Underground Laboratory",
        "subtitle": "Chapter III · Sub-Level Helix",
        "description": (
            "Beneath the hospital lies a secret research complex bathed in cold cyan light. "
            "Synthesize the stabilizing reagent, disable the laser containment grid, and evade Subject Zero."
        ),
        "time_limit_sec": 340,
        "par_time_sec": 190,
        "secret_mission_desc": "Unlock the Redacted Vault and inspect Dr. Vance's classified audio log.",
        "boss_name": "Subject Zero",
    },
    {
        "level_number": 4,
        "slug": "forgotten-forest",
        "title": "The Forgotten Forest",
        "subtitle": "Chapter IV · Whispering Pines",
        "description": (
            "Emerging into a moonless fog-choked wood, ancient standing stones hum with residual energy. "
            "Light the four Moonlit Braziers in constellation order while Night Prowlers hunt by sound."
        ),
        "time_limit_sec": 360,
        "par_time_sec": 200,
        "secret_mission_desc": "Find the Ranger's Hollow shrine and recover the Silver Locket before crossing the bridge.",
        "boss_name": None,
    },
    {
        "level_number": 5,
        "slug": "secret-underground-city",
        "title": "The Secret Underground City",
        "subtitle": "Chapter V · Nocturne Hollow",
        "description": (
            "Deep beneath the roots lies a forgotten obsidian metropolis lit by arcane conduits. "
            "Align the Clockwork Aqueduct locks, survive the Sentinel patrols, and decide the fate of an Echo."
        ),
        "time_limit_sec": 380,
        "par_time_sec": 215,
        "secret_mission_desc": "Open the Sunken Treasury behind the cracked obsidian wall.",
        "boss_name": None,
    },
    {
        "level_number": 6,
        "slug": "forbidden-castle",
        "title": "The Forbidden Castle",
        "subtitle": "Chapter VI · Crimson Spire Keep",
        "description": (
            "A monolithic citadel suspended over an abyssal rift. Gather the three Shadow Seals, "
            "navigate lethal spike corridors, and shatter The Iron Warden's barrier."
        ),
        "time_limit_sec": 420,
        "par_time_sec": 240,
        "secret_mission_desc": "Claim the Royal Crest inside the hidden Armory alcove before confronting the Warden.",
        "boss_name": "The Iron Warden",
    },
    {
        "level_number": 7,
        "slug": "truth-behind-the-shadow",
        "title": "The Truth Behind the Shadow",
        "subtitle": "Final Chapter · The Astral Nexus",
        "description": (
            "At the heart of the Forbidden World, fragments of your lost past converge. "
            "Shatter The Shadow Sovereign's shields using the Astral Altars and choose the destiny of this realm."
        ),
        "time_limit_sec": 480,
        "par_time_sec": 270,
        "secret_mission_desc": "Activate the Hidden Memory Obelisk to unlock the True Dawn revelation.",
        "boss_name": "The Shadow Sovereign",
    },
]

SEED_ACHIEVEMENTS = [
    {
        "code": "first_step",
        "title": "Awakened",
        "description": "Escape Chapter I: The Abandoned Mansion.",
        "icon": "🕯️",
        "xp_reward": 100,
        "category": "story",
    },
    {
        "code": "hospital_survivor",
        "title": "Quarantine Breacher",
        "description": "Escape Chapter II: The Haunted Hospital.",
        "icon": "🏥",
        "xp_reward": 125,
        "category": "story",
    },
    {
        "code": "lab_escape",
        "title": "Containment Shattered",
        "description": "Escape Chapter III and outwit Subject Zero.",
        "icon": "🧪",
        "xp_reward": 150,
        "category": "story",
    },
    {
        "code": "forest_walker",
        "title": "Starlit Pathfinder",
        "description": "Complete Chapter IV: The Forgotten Forest.",
        "icon": "🌲",
        "xp_reward": 160,
        "category": "story",
    },
    {
        "code": "city_architect",
        "title": "Citizen of Nocturne",
        "description": "Escape Chapter V: The Secret Underground City.",
        "icon": "🏛️",
        "xp_reward": 180,
        "category": "story",
    },
    {
        "code": "warden_slayer",
        "title": "Breaker of Iron",
        "description": "Defeat The Iron Warden and escape Chapter VI.",
        "icon": "⚔️",
        "xp_reward": 220,
        "category": "combat",
    },
    {
        "code": "truth_seeker",
        "title": "Architect of Destiny",
        "description": "Defeat The Shadow Sovereign and complete the Final Level.",
        "icon": "👑",
        "xp_reward": 350,
        "category": "story",
    },
    {
        "code": "secret_hunter",
        "title": "Behind the Veil",
        "description": "Discover a hidden room or secret passage.",
        "icon": "🗝️",
        "xp_reward": 120,
        "category": "exploration",
    },
    {
        "code": "ghost_runner",
        "title": "Untouchable Phantom",
        "description": "Complete any level without taking a single hit.",
        "icon": "💨",
        "xp_reward": 200,
        "category": "skill",
    },
    {
        "code": "speed_escapist",
        "title": "Racing the Eclipse",
        "description": "Beat the par time on any chapter.",
        "icon": "⏱️",
        "xp_reward": 150,
        "category": "skill",
    },
    {
        "code": "collector_savant",
        "title": "Memory Keeper",
        "description": "Collect at least 6 Memory Shards across your journey.",
        "icon": "💎",
        "xp_reward": 220,
        "category": "exploration",
    },
    {
        "code": "nightmare_conqueror",
        "title": "Heart of Obsidian",
        "description": "Clear any chapter on Nightmare difficulty.",
        "icon": "💀",
        "xp_reward": 250,
        "category": "skill",
    },
    {
        "code": "daily_devotee",
        "title": "Daily Investigator",
        "description": "Complete a Daily Challenge.",
        "icon": "📜",
        "xp_reward": 140,
        "category": "engagement",
    },
    {
        "code": "multiverse_fate",
        "title": "Master of Destinies",
        "description": "Unlock at least 2 different endings in the Final Level.",
        "icon": "✨",
        "xp_reward": 300,
        "category": "story",
    },
]


def seed_database(db: Session) -> None:
    """Populate Levels and Achievements tables idempotently."""
    existing_levels = {
        lvl.level_number: lvl for lvl in db.scalars(select(Level)).all()
    }
    for item in SEED_LEVELS:
        if item["level_number"] not in existing_levels:
            db.add(Level(**item))
        else:
            lvl = existing_levels[item["level_number"]]
            for key, val in item.items():
                setattr(lvl, key, val)

    existing_achs = {
        ach.code: ach for ach in db.scalars(select(Achievement)).all()
    }
    for item in SEED_ACHIEVEMENTS:
        if item["code"] not in existing_achs:
            db.add(Achievement(**item))
        else:
            ach = existing_achs[item["code"]]
            for key, val in item.items():
                setattr(ach, key, val)

    try:
        db.commit()
    except IntegrityError:
        # Another cold-starting serverless instance seeded concurrently
        db.rollback()
