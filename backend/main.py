"""FastAPI application and REST APIs for Shadow Escape - The Forbidden World."""

from __future__ import annotations

import json
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from backend.auth import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from backend.config import (
    CHARACTERS,
    DATABASE_URL,
    DIFFICULTY_MODIFIERS,
    IS_EPHEMERAL_SQLITE,
    OUTFITS,
    compute_player_level,
    current_week_key,
    get_active_limited_event,
    get_daily_challenge,
    xp_for_level,
)
from backend.database import ensure_db_ready, get_db
from backend.models import (
    Achievement,
    GameProgress,
    Leaderboard,
    Level,
    PlayerProfile,
    PlayerReward,
    User,
)
from backend.schemas import (
    CompleteLevelRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RecordEventRequest,
    RegisterRequest,
    SaveProgressRequest,
    UpgradeGuestRequest,
)

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_db_ready()
    yield


app = FastAPI(
    title="SHADOW ESCAPE – THE FORBIDDEN WORLD",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _loads(raw: str | None, fallback):
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def _grant_reward(
    db: Session,
    user_id: int,
    reward_type: str,
    reward_code: str,
    title: str,
    description: str,
    metadata: dict | None = None,
) -> PlayerReward | None:
    existing = db.scalar(
        select(PlayerReward).where(
            PlayerReward.user_id == user_id,
            PlayerReward.reward_type == reward_type,
            PlayerReward.reward_code == reward_code,
        )
    )
    if existing:
        return None
    reward = PlayerReward(
        user_id=user_id,
        reward_type=reward_type,
        reward_code=reward_code,
        title=title,
        description=description,
        metadata_json=json.dumps(metadata or {}),
    )
    db.add(reward)
    return reward


def _unlock_outfit(profile: PlayerProfile, outfit_id: str) -> bool:
    outfits = _loads(profile.unlocked_outfits_json, ["default"])
    if outfit_id in OUTFITS and outfit_id not in outfits:
        outfits.append(outfit_id)
        profile.unlocked_outfits_json = json.dumps(outfits)
        return True
    return False


def _serialize_user_state(db: Session, user: User) -> dict:
    profile = user.profile
    progress = user.progress
    achievements_all = db.scalars(select(Achievement).order_by(Achievement.id)).all()
    rewards = db.scalars(
        select(PlayerReward)
        .where(PlayerReward.user_id == user.id)
        .order_by(desc(PlayerReward.earned_at))
    ).all()

    earned_ach_codes = {
        r.reward_code for r in rewards if r.reward_type == "achievement"
    }
    daily = get_daily_challenge()
    daily_completed = any(
        r.reward_type == "daily" and r.reward_code == daily["code"] for r in rewards
    )

    cur_lvl = profile.player_level
    cur_floor = xp_for_level(cur_lvl)
    next_floor = xp_for_level(cur_lvl + 1)

    return {
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "is_guest": user.is_guest,
        },
        "profile": {
            "display_name": profile.display_name,
            "selected_character": profile.selected_character,
            "selected_outfit": profile.selected_outfit,
            "unlocked_outfits": _loads(profile.unlocked_outfits_json, ["default"]),
            "xp": profile.xp,
            "player_level": profile.player_level,
            "xp_current_floor": cur_floor,
            "xp_next_floor": next_floor,
            "difficulty": profile.difficulty,
            "tutorial_completed": profile.tutorial_completed,
            "audio_settings": _loads(profile.audio_settings_json, {}),
            "accessibility": _loads(profile.accessibility_json, {}),
            "stats": _loads(profile.stats_json, {}),
        },
        "progress": {
            "current_level": progress.current_level,
            "unlocked_level": progress.unlocked_level,
            "completed_levels": _loads(progress.completed_levels_json, []),
            "checkpoint": _loads(progress.checkpoint_json, {}),
            "inventory": _loads(progress.inventory_json, []),
            "clues": _loads(progress.clues_json, []),
            "choices": _loads(progress.choices_json, {}),
            "collectibles": _loads(progress.collectibles_json, []),
            "endings_unlocked": _loads(progress.endings_unlocked_json, []),
            "updated_at": progress.updated_at.isoformat() if progress.updated_at else None,
        },
        "achievements": [
            {
                "code": a.code,
                "title": a.title,
                "description": a.description,
                "icon": a.icon,
                "xp_reward": a.xp_reward,
                "category": a.category,
                "unlocked": a.code in earned_ach_codes,
            }
            for a in achievements_all
        ],
        "rewards": [
            {
                "type": r.reward_type,
                "code": r.reward_code,
                "title": r.title,
                "description": r.description,
                "metadata": _loads(r.metadata_json, {}),
                "earned_at": r.earned_at.isoformat() if r.earned_at else None,
            }
            for r in rewards
        ],
        "daily_challenge": {**daily, "completed": daily_completed},
        "limited_event": get_active_limited_event(),
        "characters": CHARACTERS,
        "outfits": OUTFITS,
        "difficulties": DIFFICULTY_MODIFIERS,
    }


def _create_user_records(
    db: Session,
    username: str,
    password: str,
    email: str | None,
    display_name: str,
    is_guest: bool,
) -> User:
    user = User(
        username=username,
        email=email,
        password_hash=hash_password(password),
        is_guest=is_guest,
    )
    db.add(user)
    db.flush()

    profile = PlayerProfile(
        user_id=user.id,
        display_name=display_name,
    )
    progress = GameProgress(user_id=user.id)
    db.add(profile)
    db.add(progress)
    db.commit()
    db.refresh(user)
    return user


@app.get("/api/health")
def health_check():
    ensure_db_ready()
    db_backend = "sqlite" if DATABASE_URL.startswith("sqlite") else "postgresql"
    return {
        "status": "ok",
        "game": "SHADOW ESCAPE - THE FORBIDDEN WORLD",
        "database_backend": db_backend,
        "ephemeral_storage": IS_EPHEMERAL_SQLITE,
    }


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.username == payload.username)):
        raise HTTPException(status_code=400, detail="Username is already taken.")
    if payload.email and db.scalar(select(User).where(User.email == payload.email)):
        raise HTTPException(status_code=400, detail="Email is already registered.")

    user = _create_user_records(
        db=db,
        username=payload.username,
        password=payload.password,
        email=payload.email,
        display_name=payload.display_name or payload.username,
        is_guest=False,
    )
    token = create_access_token(user.id, user.username)
    return {"access_token": token, "state": _serialize_user_state(db, user)}


@app.post("/api/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.username == payload.username))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    token = create_access_token(user.id, user.username)
    return {"access_token": token, "state": _serialize_user_state(db, user)}


@app.post("/api/auth/guest", status_code=status.HTTP_201_CREATED)
def guest_login(db: Session = Depends(get_db)):
    suffix = secrets.token_hex(4)
    username = f"wanderer_{suffix}"
    user = _create_user_records(
        db=db,
        username=username,
        password=secrets.token_urlsafe(16),
        email=None,
        display_name=f"Wanderer #{suffix[:4].upper()}",
        is_guest=True,
    )
    token = create_access_token(user.id, user.username)
    return {"access_token": token, "state": _serialize_user_state(db, user)}


@app.post("/api/auth/upgrade-guest")
def upgrade_guest(
    payload: UpgradeGuestRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not user.is_guest:
        raise HTTPException(status_code=400, detail="Account is already registered.")
    if db.scalar(select(User).where(User.username == payload.username)):
        raise HTTPException(status_code=400, detail="Username is already taken.")
    if payload.email and db.scalar(select(User).where(User.email == payload.email)):
        raise HTTPException(status_code=400, detail="Email is already registered.")

    user.username = payload.username
    user.email = payload.email
    user.password_hash = hash_password(payload.password)
    user.is_guest = False
    user.profile.display_name = payload.username
    db.commit()
    token = create_access_token(user.id, user.username)
    return {"access_token": token, "state": _serialize_user_state(db, user)}


@app.get("/api/me")
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.commit()
    return _serialize_user_state(db, user)


@app.patch("/api/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = user.profile
    if payload.display_name is not None:
        profile.display_name = payload.display_name
    if payload.selected_character is not None:
        if payload.selected_character not in CHARACTERS:
            raise HTTPException(status_code=400, detail="Invalid character selection.")
        profile.selected_character = payload.selected_character
    if payload.selected_outfit is not None:
        unlocked = _loads(profile.unlocked_outfits_json, ["default"])
        if payload.selected_outfit not in unlocked:
            raise HTTPException(status_code=400, detail="Outfit not unlocked yet.")
        profile.selected_outfit = payload.selected_outfit
    if payload.difficulty is not None:
        if payload.difficulty not in DIFFICULTY_MODIFIERS:
            raise HTTPException(status_code=400, detail="Invalid difficulty.")
        profile.difficulty = payload.difficulty
    if payload.tutorial_completed is not None:
        profile.tutorial_completed = payload.tutorial_completed
    if payload.audio_settings is not None:
        cur = _loads(profile.audio_settings_json, {})
        cur.update(payload.audio_settings)
        profile.audio_settings_json = json.dumps(cur)
    if payload.accessibility is not None:
        cur = _loads(profile.accessibility_json, {})
        cur.update(payload.accessibility)
        profile.accessibility_json = json.dumps(cur)

    db.commit()
    return _serialize_user_state(db, user)


@app.get("/api/levels")
def list_levels(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    levels = db.scalars(select(Level).order_by(Level.level_number)).all()
    progress = user.progress
    completed = set(_loads(progress.completed_levels_json, []))
    stats = _loads(user.profile.stats_json, {})
    best_times = stats.get("bestTimes", {})

    return {
        "levels": [
            {
                "level_number": lvl.level_number,
                "slug": lvl.slug,
                "title": lvl.title,
                "subtitle": lvl.subtitle,
                "description": lvl.description,
                "time_limit_sec": lvl.time_limit_sec,
                "par_time_sec": lvl.par_time_sec,
                "secret_mission_desc": lvl.secret_mission_desc,
                "boss_name": lvl.boss_name,
                "unlocked": lvl.level_number <= progress.unlocked_level,
                "completed": lvl.level_number in completed,
                "best_time_sec": best_times.get(str(lvl.level_number)),
            }
            for lvl in levels
        ]
    }


@app.post("/api/progress/save")
def save_progress(
    payload: SaveProgressRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    progress = user.progress
    progress.current_level = payload.current_level
    progress.checkpoint_json = json.dumps(payload.checkpoint)
    progress.inventory_json = json.dumps(payload.inventory)

    merged_clues = sorted(
        set(_loads(progress.clues_json, [])) | set(payload.clues)
    )
    progress.clues_json = json.dumps(merged_clues)

    choices = _loads(progress.choices_json, {})
    choices.update(payload.choices)
    progress.choices_json = json.dumps(choices)

    merged_collectibles = sorted(
        set(_loads(progress.collectibles_json, [])) | set(payload.collectibles)
    )
    progress.collectibles_json = json.dumps(merged_collectibles)

    db.commit()
    return {"saved": True, "state": _serialize_user_state(db, user)}


@app.post("/api/progress/record-event")
def record_event(
    payload: RecordEventRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = user.profile
    stats = _loads(profile.stats_json, {})
    if payload.event_type == "death":
        stats["deaths"] = stats.get("deaths", 0) + 1
    elif payload.event_type == "clue":
        stats["cluesRead"] = stats.get("cluesRead", 0) + 1
    elif payload.event_type == "puzzle":
        stats["puzzlesSolved"] = stats.get("puzzlesSolved", 0) + 1
    elif payload.event_type == "secret":
        stats["secretsFound"] = stats.get("secretsFound", 0) + 1
        ach = db.scalar(select(Achievement).where(Achievement.code == "secret_hunter"))
        if ach:
            if _grant_reward(
                db, user.id, "achievement", ach.code, ach.title, ach.description
            ):
                profile.xp += ach.xp_reward
                profile.player_level = compute_player_level(profile.xp)
    profile.stats_json = json.dumps(stats)
    db.commit()
    return {"ok": True, "xp": profile.xp, "player_level": profile.player_level}


@app.post("/api/progress/complete-level")
def complete_level(
    payload: CompleteLevelRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    level = db.scalar(select(Level).where(Level.level_number == payload.level_number))
    if not level:
        raise HTTPException(status_code=404, detail="Level not found.")

    profile = user.profile
    progress = user.progress
    diff_cfg = DIFFICULTY_MODIFIERS.get(
        payload.difficulty, DIFFICULTY_MODIFIERS["survivor"]
    )
    limited_event = get_active_limited_event()

    # Calculate fair skill-based score
    base_score = 1000 + payload.level_number * 250
    par_bonus = max(0, int((level.par_time_sec - payload.completion_time_sec) * 6))
    no_hit_bonus = 350 if payload.hits_taken == 0 else max(0, 200 - payload.hits_taken * 50)
    secret_bonus = (250 if payload.secret_found else 0) + (300 if payload.secret_mission_completed else 0)
    collectible_bonus = len(payload.collectibles_found) * 120
    score = int(
        (base_score + par_bonus + no_hit_bonus + secret_bonus + collectible_bonus)
        * diff_cfg["score_mult"]
    )

    # Calculate XP with character perk & active seasonal bonus
    xp_gain = 140 + payload.level_number * 40
    if payload.secret_found:
        xp_gain += 55
    if payload.secret_mission_completed:
        xp_gain += 80
    if payload.completion_time_sec <= level.par_time_sec:
        xp_gain += 60
    if profile.selected_character == "elena":
        xp_gain += int(payload.clues_found * 8)
    elif profile.selected_character == "marcus":
        xp_gain += int(payload.puzzles_solved * 10)
    xp_gain = int(xp_gain * (1 + limited_event["xp_bonus_pct"] / 100.0))

    unlocked_items: list[dict] = []

    # Update progress
    completed_levels = set(_loads(progress.completed_levels_json, []))
    completed_levels.add(payload.level_number)
    progress.completed_levels_json = json.dumps(sorted(completed_levels))
    if payload.level_number >= progress.unlocked_level and payload.level_number < 7:
        progress.unlocked_level = payload.level_number + 1
        progress.current_level = payload.level_number + 1
    else:
        progress.current_level = payload.level_number
    progress.checkpoint_json = "{}"
    progress.inventory_json = "[]"

    merged_collectibles = sorted(
        set(_loads(progress.collectibles_json, [])) | set(payload.collectibles_found)
    )
    progress.collectibles_json = json.dumps(merged_collectibles)

    choices = _loads(progress.choices_json, {})
    choices.update(payload.choices)
    progress.choices_json = json.dumps(choices)

    if payload.level_number == 7 and payload.ending_type:
        endings = _loads(progress.endings_unlocked_json, [])
        if payload.ending_type not in endings:
            endings.append(payload.ending_type)
            progress.endings_unlocked_json = json.dumps(endings)

    # Update stats
    stats = _loads(profile.stats_json, {})
    stats["runsCompleted"] = stats.get("runsCompleted", 0) + 1
    stats["puzzlesSolved"] = stats.get("puzzlesSolved", 0) + payload.puzzles_solved
    stats["cluesRead"] = stats.get("cluesRead", 0) + payload.clues_found
    stats["secretsFound"] = stats.get("secretsFound", 0) + (1 if payload.secret_found else 0)
    stats["totalTimeSec"] = round(stats.get("totalTimeSec", 0) + payload.completion_time_sec, 1)
    if payload.boss_defeated:
        stats["bossesDefeated"] = stats.get("bossesDefeated", 0) + 1
    best_times = stats.get("bestTimes", {})
    key = str(payload.level_number)
    is_personal_best = False
    if key not in best_times or payload.completion_time_sec < best_times[key]:
        best_times[key] = round(payload.completion_time_sec, 2)
        is_personal_best = True
    stats["bestTimes"] = best_times
    profile.stats_json = json.dumps(stats)

    # Achievement checks
    ach_codes_to_grant: list[str] = []
    story_map = {
        1: "first_step",
        2: "hospital_survivor",
        3: "lab_escape",
        4: "forest_walker",
        5: "city_architect",
        6: "warden_slayer",
        7: "truth_seeker",
    }
    if payload.level_number in story_map:
        ach_codes_to_grant.append(story_map[payload.level_number])
    if payload.secret_found:
        ach_codes_to_grant.append("secret_hunter")
    if payload.hits_taken == 0:
        ach_codes_to_grant.append("ghost_runner")
    if payload.completion_time_sec <= level.par_time_sec:
        ach_codes_to_grant.append("speed_escapist")
    if len(merged_collectibles) >= 6:
        ach_codes_to_grant.append("collector_savant")
    if payload.difficulty == "nightmare":
        ach_codes_to_grant.append("nightmare_conqueror")
    if len(_loads(progress.endings_unlocked_json, [])) >= 2:
        ach_codes_to_grant.append("multiverse_fate")

    # Daily challenge evaluation
    daily = get_daily_challenge()
    daily_passed = False
    if payload.level_number == daily["target_level"]:
        cond = daily["condition"]
        thresh = daily["threshold"]
        if cond == "time_under" and payload.completion_time_sec <= thresh:
            daily_passed = True
        elif cond == "collectibles_at_least" and len(payload.collectibles_found) >= thresh:
            daily_passed = True
        elif cond == "hits_at_most" and payload.hits_taken <= thresh:
            daily_passed = True
        elif cond == "secret_found" and payload.secret_found:
            daily_passed = True

    if daily_passed:
        if _grant_reward(
            db,
            user.id,
            "daily",
            daily["code"],
            f"Daily: {daily['title']}",
            daily["description"],
            {"xp": daily["xp_reward"]},
        ):
            xp_gain += daily["xp_reward"]
            unlocked_items.append(
                {"type": "daily", "title": daily["title"], "xp": daily["xp_reward"]}
            )
            ach_codes_to_grant.append("daily_devotee")

    # Secret mission reward
    if payload.secret_mission_completed:
        sm_code = f"secret_mission_lvl_{payload.level_number}"
        if _grant_reward(
            db,
            user.id,
            "secret_mission",
            sm_code,
            f"Secret Mission · Ch.{payload.level_number}",
            level.secret_mission_desc,
        ):
            unlocked_items.append(
                {
                    "type": "secret_mission",
                    "title": f"Secret Mission · Ch.{payload.level_number}",
                }
            )

    # Mystery reward earned through gameplay (secret found, daily, or boss victory)
    if payload.secret_found or daily_passed or payload.boss_defeated:
        mystery_pool = [
            ("reliquary_obsidian", "Obsidian Compass", "Grants lore insight into the Architect's routes.", None),
            ("reliquary_alchemist", "Luminescent Vial", "Unlocks the Alchemist's Mantle outfit!", "alchemist_coat"),
            ("reliquary_cipher", "Encrypted Tarot", "A fragment of the Veil's founding cipher.", None),
            ("reliquary_warden", "Warden's Signet", "Unlocks the Gilded Sentinel outfit!", "gilded_sentinel"),
        ]
        choice_idx = (payload.level_number + len(completed_levels)) % len(mystery_pool)
        m_code, m_title, m_desc, m_outfit = mystery_pool[choice_idx]
        if _grant_reward(db, user.id, "mystery", m_code, m_title, m_desc):
            if m_outfit and _unlock_outfit(profile, m_outfit):
                unlocked_items.append({"type": "outfit", "title": OUTFITS[m_outfit]["name"]})
            unlocked_items.append({"type": "mystery", "title": m_title, "description": m_desc})

    # Grant achievements & their XP
    ach_rows = {
        a.code: a
        for a in db.scalars(
            select(Achievement).where(Achievement.code.in_(ach_codes_to_grant))
        ).all()
    }
    for code in ach_codes_to_grant:
        ach = ach_rows.get(code)
        if ach and _grant_reward(
            db, user.id, "achievement", ach.code, ach.title, ach.description
        ):
            xp_gain += ach.xp_reward
            unlocked_items.append(
                {"type": "achievement", "title": ach.title, "icon": ach.icon, "xp": ach.xp_reward}
            )

    # Apply XP & check outfit unlocks
    old_level = profile.player_level
    profile.xp += xp_gain
    profile.player_level = compute_player_level(profile.xp)

    if profile.player_level >= 2 or 1 in completed_levels:
        if _unlock_outfit(profile, "midnight_cloak"):
            unlocked_items.append({"type": "outfit", "title": OUTFITS["midnight_cloak"]["name"]})
    if 3 in completed_levels:
        if _unlock_outfit(profile, "alchemist_coat"):
            unlocked_items.append({"type": "outfit", "title": OUTFITS["alchemist_coat"]["name"]})
    if profile.player_level >= 4 or 5 in completed_levels:
        if _unlock_outfit(profile, "gilded_sentinel"):
            unlocked_items.append({"type": "outfit", "title": OUTFITS["gilded_sentinel"]["name"]})
    earned_ach_count = db.scalars(
        select(PlayerReward).where(
            PlayerReward.user_id == user.id, PlayerReward.reward_type == "achievement"
        )
    ).all()
    if 7 in completed_levels or len(earned_ach_count) >= 8:
        if _unlock_outfit(profile, "astral_shroud"):
            unlocked_items.append({"type": "outfit", "title": OUTFITS["astral_shroud"]["name"]})

    # Post leaderboard record
    lb_entry = Leaderboard(
        user_id=user.id,
        display_name=profile.display_name,
        level_number=payload.level_number,
        difficulty=payload.difficulty,
        score=score,
        completion_time_sec=round(payload.completion_time_sec, 2),
        ending_type=payload.ending_type,
        week_key=current_week_key(),
    )
    db.add(lb_entry)
    db.commit()

    return {
        "score": score,
        "xp_gained": xp_gain,
        "leveled_up": profile.player_level > old_level,
        "new_player_level": profile.player_level,
        "is_personal_best": is_personal_best,
        "daily_completed": daily_passed,
        "unlocked_items": unlocked_items,
        "state": _serialize_user_state(db, user),
    }


@app.get("/api/achievements")
def get_achievements(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    state = _serialize_user_state(db, user)
    return {"achievements": state["achievements"]}


@app.get("/api/rewards")
def get_rewards(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    state = _serialize_user_state(db, user)
    return {
        "rewards": state["rewards"],
        "daily_challenge": state["daily_challenge"],
        "limited_event": state["limited_event"],
        "unlocked_outfits": state["profile"]["unlocked_outfits"],
        "outfits": OUTFITS,
    }


@app.get("/api/leaderboard")
def get_leaderboard(
    scope: str = Query(default="global", pattern="^(global|weekly)$"),
    level_number: int | None = Query(default=None, ge=1, le=7),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = select(Leaderboard)
    if scope == "weekly":
        stmt = stmt.where(Leaderboard.week_key == current_week_key())
    if level_number is not None:
        stmt = stmt.where(Leaderboard.level_number == level_number)

    stmt = stmt.order_by(desc(Leaderboard.score), Leaderboard.completion_time_sec).limit(limit)
    rows = db.scalars(stmt).all()
    return {
        "scope": scope,
        "week_key": current_week_key(),
        "entries": [
            {
                "rank": idx + 1,
                "display_name": r.display_name,
                "level_number": r.level_number,
                "difficulty": r.difficulty,
                "score": r.score,
                "completion_time_sec": r.completion_time_sec,
                "ending_type": r.ending_type,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for idx, r in enumerate(rows)
        ],
    }


# Serve static frontend assets
app.mount("/css", StaticFiles(directory=str(FRONTEND_DIR / "css")), name="css")
app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")


@app.get("/")
def serve_index():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return Response(status_code=204)
