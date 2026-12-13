"""Comprehensive test suite for SHADOW ESCAPE – THE FORBIDDEN WORLD."""

from __future__ import annotations

import os
import re
import subprocess
from collections import deque
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect

# Isolate test database before importing backend
TEST_DB_PATH = Path(__file__).resolve().parent / "test_shadow_escape.db"
os.environ["SHADOW_ESCAPE_DB_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"

from backend.database import engine, init_db  # noqa: E402
from backend.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()
    with TestClient(app) as c:
        yield c
    engine.dispose()
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()


def test_database_tables_exist(client):
    init_db()
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    expected = {
        "Users",
        "PlayerProfiles",
        "GameProgress",
        "Levels",
        "Achievements",
        "PlayerRewards",
        "Leaderboard",
    }
    assert expected.issubset(tables)


def test_register_login_and_profile_flow(client):
    # Register
    reg = client.post(
        "/api/auth/register",
        json={
            "username": "elena_tester",
            "password": "securePassword123",
            "email": "elena@example.com",
            "display_name": "Elena V",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    token = data["access_token"]
    assert data["state"]["user"]["username"] == "elena_tester"
    assert data["state"]["profile"]["display_name"] == "Elena V"

    # Duplicate registration fails
    dup = client.post(
        "/api/auth/register",
        json={"username": "elena_tester", "password": "securePassword123"},
    )
    assert dup.status_code == 400

    # Wrong password rejected
    bad_login = client.post(
        "/api/auth/login",
        json={"username": "elena_tester", "password": "wrongPassword"},
    )
    assert bad_login.status_code == 401

    # Valid login
    good_login = client.post(
        "/api/auth/login",
        json={"username": "elena_tester", "password": "securePassword123"},
    )
    assert good_login.status_code == 200
    headers = {"Authorization": f"Bearer {token}"}

    # Update character, difficulty, audio & accessibility
    upd = client.patch(
        "/api/profile",
        headers=headers,
        json={
            "selected_character": "marcus",
            "difficulty": "nightmare",
            "audio_settings": {"master": 0.6, "muted": False},
            "accessibility": {"highContrast": True, "visualAudio": True},
        },
    )
    assert upd.status_code == 200
    prof = upd.json()["profile"]
    assert prof["selected_character"] == "marcus"
    assert prof["difficulty"] == "nightmare"
    assert prof["accessibility"]["highContrast"] is True

    # Locked outfit cannot be equipped prematurely
    bad_outfit = client.patch(
        "/api/profile",
        headers=headers,
        json={"selected_outfit": "astral_shroud"},
    )
    assert bad_outfit.status_code == 400


def test_guest_upgrade_checkpoint_and_progression(client):
    guest_res = client.post("/api/auth/guest")
    assert guest_res.status_code == 201
    token = guest_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Levels list seeded with all 7 chapters
    lvls = client.get("/api/levels", headers=headers)
    assert lvls.status_code == 200
    assert len(lvls.json()["levels"]) == 7
    assert lvls.json()["levels"][0]["unlocked"] is True
    assert lvls.json()["levels"][1]["unlocked"] is False

    # Save checkpoint
    save_res = client.post(
        "/api/progress/save",
        headers=headers,
        json={
            "current_level": 1,
            "checkpoint": {"levelNumber": 1, "playerX": 200, "playerY": 300},
            "inventory": ["brass_key"],
            "clues": ["m1_note1"],
            "choices": {"m1_mirror_choice": "free_echo"},
            "collectibles": ["m1_shard1"],
        },
    )
    assert save_res.status_code == 200
    assert save_res.json()["state"]["progress"]["checkpoint"]["playerX"] == 200

    # Complete Level 1 cleanly (no hits, secret found, under par time)
    comp = client.post(
        "/api/progress/complete-level",
        headers=headers,
        json={
            "level_number": 1,
            "completion_time_sec": 95.5,
            "difficulty": "survivor",
            "puzzles_solved": 1,
            "clues_found": 2,
            "collectibles_found": ["m1_shard1", "m1_shard2"],
            "secret_found": True,
            "secret_mission_completed": True,
            "hits_taken": 0,
            "boss_defeated": False,
        },
    )
    assert comp.status_code == 200
    cdata = comp.json()
    assert cdata["score"] > 1500
    assert cdata["xp_gained"] > 200
    assert cdata["state"]["progress"]["unlocked_level"] == 2
    assert "midnight_cloak" in cdata["state"]["profile"]["unlocked_outfits"]

    # Check leaderboard global & weekly
    lb_global = client.get("/api/leaderboard?scope=global&level_number=1")
    assert lb_global.status_code == 200
    assert len(lb_global.json()["entries"]) >= 1

    lb_weekly = client.get("/api/leaderboard?scope=weekly")
    assert lb_weekly.status_code == 200
    assert len(lb_weekly.json()["entries"]) >= 1

    # Upgrade guest account
    upg = client.post(
        "/api/auth/upgrade-guest",
        headers=headers,
        json={
            "username": "upgraded_hero",
            "password": "myNewPassword99",
            "email": "hero@example.com",
        },
    )
    assert upg.status_code == 200
    assert upg.json()["state"]["user"]["is_guest"] is False


def test_all_seven_level_maps_are_valid_and_reachable():
    """Parse frontend/js/levels_data.js via Node or Python JSON-like extraction and verify BFS reachability."""
    js_path = Path(__file__).resolve().parent.parent / "frontend" / "js" / "levels_data.js"
    raw = js_path.read_text(encoding="utf-8")

    # Use node if available, otherwise parse level maps directly
    # Let's extract each level's map, spawn, exit, items, puzzles, clues, secretDoors
    # Actually let's check via Python regex per level block cleanly
    blocks = re.split(r"\n\s{2}([1-7]):\s*\{", raw)
    assert len(blocks) >= 15  # 1 header + 7 pairs of (num, body)

    for i in range(1, len(blocks), 2):
        lvl_num = int(blocks[i])
        body = blocks[i + 1]

        map_match = re.search(r"map:\s*\[(.*?)\]", body, re.S)
        assert map_match, f"Level {lvl_num} missing map"
        rows = re.findall(r'"([#.SDL]+)"', map_match.group(1))
        assert len(rows) == 16, f"Level {lvl_num} must have 16 rows, got {len(rows)}"
        for r_idx, row in enumerate(rows):
            assert len(row) == 24, f"Level {lvl_num} row {r_idx} length {len(row)} != 24"

        spawn_m = re.search(r"spawn:\s*\{\s*col:\s*(\d+),\s*row:\s*(\d+)\s*\}", body)
        exit_m = re.search(r"exit:\s*\{\s*col:\s*(\d+),\s*row:\s*(\d+)", body)
        assert spawn_m and exit_m, f"Level {lvl_num} missing spawn or exit"
        sc, sr = int(spawn_m.group(1)), int(spawn_m.group(2))
        ec, er = int(exit_m.group(1)), int(exit_m.group(2))
        assert rows[sr][sc] == ".", f"Level {lvl_num} spawn ({sc},{sr}) is not floor"
        assert rows[er][ec] == ".", f"Level {lvl_num} exit ({ec},{er}) is not floor"

        # BFS assuming all D doors and S secret doors can be opened
        visited = {(sc, sr)}
        q = deque([(sc, sr)])
        while q:
            c, r = q.popleft()
            for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nc, nr = c + dc, r + dr
                if 0 <= nc < 24 and 0 <= nr < 16 and (nc, nr) not in visited:
                    if rows[nr][nc] != "#":
                        visited.add((nc, nr))
                        q.append((nc, nr))

        assert (ec, er) in visited, f"Level {lvl_num} exit ({ec},{er}) unreachable!"

        # Check all col/row props inside this level body are on floor and reachable
        for m in re.finditer(r"col:\s*(\d+),\s*row:\s*(\d+)", body):
            pc, pr = int(m.group(1)), int(m.group(2))
            ch = rows[pr][pc]
            assert ch != "#", f"Level {lvl_num} prop at ({pc},{pr}) is inside solid wall '#'"
            assert (pc, pr) in visited, f"Level {lvl_num} prop at ({pc},{pr}) unreachable!"


def test_vercel_database_url_resolution_and_pyproject(monkeypatch):
    import tomllib
    from backend.config import resolve_database_url

    pyproject = tomllib.loads(
        (Path(__file__).resolve().parent.parent / "pyproject.toml").read_text(encoding="utf-8")
    )
    assert pyproject["tool"]["vercel"]["entrypoint"] == "backend.main:app"

    # Simulate Vercel serverless without external DB -> safe /tmp SQLite fallback
    monkeypatch.delenv("SHADOW_ESCAPE_DB_URL", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("POSTGRES_URL", raising=False)
    monkeypatch.setenv("VERCEL", "1")
    url, is_ephemeral = resolve_database_url()
    assert url == "sqlite:////tmp/shadow_escape.db"
    assert is_ephemeral is True

    # Simulate Neon / Vercel Marketplace Postgres URL normalization
    monkeypatch.setenv("DATABASE_URL", "postgres://user:pass@ep-host.neon.tech/neondb?sslmode=require")
    pg_url, pg_ephemeral = resolve_database_url()
    assert pg_url.startswith("postgresql+psycopg://")
    assert pg_ephemeral is False
