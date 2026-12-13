# SHADOW ESCAPE – THE FORBIDDEN WORLD

> *Every door hides a secret. Every decision changes your destiny.*

A complete 2D mystery-survival adventure game built with **Python 3 (FastAPI + SQLAlchemy + SQLite)** and **HTML5 Canvas + CSS3 + Vanilla JavaScript + Web Audio API**.

## Features

- **Atmospheric Opening Cinematic** & **Character/Outfit Selection** (Elena Vance, Marcus Vale, Sera Thorne + 5 unlockable outfits)
- **7 Full Playable Chapters** with unique biomes, dynamic lantern lighting, fog-of-war, patrol AI, traps, secret passages, moral choices, and 3 boss encounters:
  1. **The Abandoned Mansion**
  2. **The Haunted Hospital**
  3. **The Underground Laboratory** (*Boss: Subject Zero*)
  4. **The Forgotten Forest**
  5. **The Secret Underground City**
  6. **The Forbidden Castle** (*Boss: The Iron Warden*)
  7. **The Truth Behind the Shadow** (*Boss: The Shadow Sovereign* + 4 endings)
- **Tactile Visual Puzzles**: Rotating Cipher Dials, Power Conduit Grid, Resonance Tone Sequence, and Symbol Deduction
- **Fair Engagement Systems** (zero pay-to-win or manipulative timers): Daily Challenges, Weekly Competitions, Global Leaderboard, 14 Achievement Badges, Mystery Reliquary Rewards, Secret Missions, and Limited-Time Seasonal Events
- **Accessibility & Cloud Saves**: Guest & Registered accounts (`scrypt` password hashing), checkpoint saving, high-contrast mode, reduced motion, visual sound alerts, large text, and mobile touch controls

## Controls

- `WASD` / `Arrow Keys`: Move (or on-screen D-Pad on touch/mobile)
- `E`: Inspect clues, collect items, solve puzzles, unlock doors, activate boss altars
- `Spacebar`: **Shadow Pulse** (reveals nearby secret doors, stuns nearby enemies/bosses, brief speed surge)
- `ESC`: Pause / Resume

## Running Locally

```powershell
.\.venv\Scripts\python.exe run.py
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser.

## Running Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

## Deploying on Vercel

This repository is configured for Vercel's native FastAPI runtime via [`pyproject.toml`](pyproject.toml):

```toml
[tool.vercel]
entrypoint = "backend.main:app"
```

### Environment Variables (Vercel Project Settings)

- `SHADOW_ESCAPE_SECRET` *(recommended)*: Random secret string used to sign authentication tokens.
- `DATABASE_URL` *(recommended for persistent storage)*: PostgreSQL connection string (for example, **Neon Postgres** via Vercel Marketplace).
  - If `DATABASE_URL` is not set on Vercel, the app falls back to `/tmp/shadow_escape.db` so serverless functions run without read-only filesystem errors, though `/tmp` data is ephemeral across cold starts and instances.
