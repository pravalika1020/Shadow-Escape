/**
 * HTML5 Canvas 2D Adventure & Survival Engine for SHADOW ESCAPE
 */
const GameEngine = (() => {
  const TILE = 48;
  const COLS = 24;
  const ROWS = 16;
  const WORLD_W = COLS * TILE;
  const WORLD_H = ROWS * TILE;

  let canvas = null;
  let ctx = null;
  let lightCanvas = null;
  let lightCtx = null;

  let rafId = null;
  let lastTs = 0;
  let running = false;
  let paused = false;

  // Callbacks to app.js
  let callbacks = {};

  // Active state
  let levelData = null;
  let profile = null;
  let diffConfig = { timer_mult: 1.0, damage_mult: 1.0 };
  let accessibility = {};

  let player = null;
  let enemies = [];
  let boss = null;
  let particles = [];
  let pulseWave = null;
  let camera = { x: 0, y: 0, shake: 0 };

  let timeRemaining = 300;
  let elapsedTime = 0;
  let inventory = [];
  let cluesFound = [];
  let collectiblesFound = [];
  let solvedPuzzles = new Set();
  let revealedSecrets = new Set();
  let activatedPylons = new Set();
  let triggeredEvents = new Set();
  let choicesMade = {};
  let secretMissionDone = false;
  let hazardsDisabled = false;
  let hitsTaken = 0;
  let bossDefeated = false;
  let hazardClock = 0;
  let stepAudioTimer = 0;
  let heartbeatTimer = 0;
  let alertTimer = 0;

  const keys = {};
  const touchDir = { up: false, down: false, left: false, right: false };

  function init(canvasEl, cbs) {
    canvas = canvasEl;
    ctx = canvas.getContext("2d");
    lightCanvas = document.createElement("canvas");
    lightCtx = lightCanvas.getContext("2d");
    callbacks = cbs || {};
    resize();
    window.addEventListener("resize", resize);
    bindInputs();
  }

  function resize() {
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    lightCanvas.width = canvas.width;
    lightCanvas.height = canvas.height;
  }

  function bindInputs() {
    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      keys[k] = true;
      if (!running) return;

      if (k === "escape") {
        e.preventDefault();
        if (callbacks.onEscape) callbacks.onEscape();
        return;
      }
      if (paused) return;

      if (k === "e") {
        e.preventDefault();
        interactNearest();
      } else if (e.code === "Space") {
        e.preventDefault();
        triggerShadowPulse();
      }
    });

    window.addEventListener("keyup", (e) => {
      keys[e.key.toLowerCase()] = false;
    });
  }

  function setTouchDirection(dir, active) {
    touchDir[dir] = active;
  }

  function startLevel(lvlNum, userState, checkpointSnapshot = null) {
    const template = LEVELS_DATA[lvlNum];
    if (!template) return;

    // Deep-clone level state so restarts are clean
    levelData = JSON.parse(JSON.stringify(template));
    profile = userState.profile;
    accessibility = profile.accessibility || {};
    diffConfig = (userState.difficulties && userState.difficulties[profile.difficulty]) || {
      timer_mult: 1.0,
      damage_mult: 1.0,
    };

    const charCfg = (userState.characters && userState.characters[profile.selected_character]) || {
      speed: 185,
      light_radius: 205,
      stamina_max: 105,
      color: "#e2b068",
      accent: "#5ce1e6",
    };
    const outfitCfg = (userState.outfits && userState.outfits[profile.selected_outfit]) || {};

    player = {
      x: levelData.spawn.col * TILE + TILE / 2,
      y: levelData.spawn.row * TILE + TILE / 2,
      radius: 14,
      vx: 0,
      vy: 0,
      facing: 0,
      walkCycle: 0,
      hp: profile.difficulty === "explorer" ? 5 : profile.difficulty === "nightmare" ? 3 : 4,
      maxHp: profile.difficulty === "explorer" ? 5 : profile.difficulty === "nightmare" ? 3 : 4,
      invuln: 0,
      speed: charCfg.speed,
      speedBoost: 0,
      lightRadius: charCfg.light_radius,
      stamina: charCfg.stamina_max,
      maxStamina: charCfg.stamina_max,
      color: outfitCfg.primary || charCfg.color,
      trim: outfitCfg.trim || charCfg.accent,
      charId: profile.selected_character,
    };

    timeRemaining = Math.round(levelData.timeLimit * diffConfig.timer_mult);
    elapsedTime = 0;
    inventory = [];
    cluesFound = [];
    collectiblesFound = [];
    solvedPuzzles = new Set();
    revealedSecrets = new Set();
    activatedPylons = new Set();
    triggeredEvents = new Set();
    choicesMade = {};
    secretMissionDone = false;
    hazardsDisabled = false;
    hitsTaken = 0;
    bossDefeated = !levelData.boss;
    particles = [];
    pulseWave = null;
    hazardClock = 0;

    enemies = (levelData.enemies || []).map((en) => ({
      ...en,
      x: en.col * TILE + TILE / 2,
      y: en.row * TILE + TILE / 2,
      radius: 15,
      patrolIdx: 0,
      stunTimer: 0,
      active: !en.activeAfterEvent,
      alerted: false,
    }));

    boss = levelData.boss
      ? {
          ...levelData.boss,
          x: levelData.boss.col * TILE + TILE / 2,
          y: levelData.boss.row * TILE + TILE / 2,
          radius: 24,
          hp: levelData.boss.maxHp,
          stunTimer: 0,
          shockTimer: 4.5,
          shockRing: null,
          active: true,
        }
      : null;

    if (checkpointSnapshot && checkpointSnapshot.levelNumber === lvlNum) {
      applySnapshot(checkpointSnapshot);
    }

    // Seed ambient particles
    for (let i = 0; i < 45; i++) {
      particles.push({
        x: Math.random() * WORLD_W,
        y: Math.random() * WORLD_H,
        vx: (Math.random() - 0.5) * 14,
        vy: -5 - Math.random() * 14,
        size: 1.5 + Math.random() * 2.5,
        alpha: 0.25 + Math.random() * 0.55,
      });
    }

    running = true;
    paused = false;
    lastTs = performance.now();
    SoundEngine.startAmbience(lvlNum);
    updateHud();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function applySnapshot(snap) {
    if (snap.playerX && snap.playerY) {
      player.x = snap.playerX;
      player.y = snap.playerY;
    }
    if (typeof snap.hp === "number") player.hp = Math.max(1, snap.hp);
    if (typeof snap.timeRemaining === "number") timeRemaining = snap.timeRemaining;
    if (typeof snap.elapsedTime === "number") elapsedTime = snap.elapsedTime;
    inventory = snap.inventory || [];
    cluesFound = snap.cluesFound || [];
    collectiblesFound = snap.collectiblesFound || [];
    solvedPuzzles = new Set(snap.solvedPuzzles || []);
    revealedSecrets = new Set(snap.revealedSecrets || []);
    activatedPylons = new Set(snap.activatedPylons || []);
    triggeredEvents = new Set(snap.triggeredEvents || []);
    choicesMade = snap.choicesMade || {};
    secretMissionDone = !!snap.secretMissionDone;
    hazardsDisabled = !!snap.hazardsDisabled;
    bossDefeated = !!snap.bossDefeated;
    if (boss && typeof snap.bossHp === "number") {
      boss.hp = snap.bossHp;
      if (boss.hp <= 0) boss.active = false;
    }
    // Sync door states & items
    (levelData.doors || []).forEach((d) => {
      if (snap.openDoors && snap.openDoors.includes(d.id)) d.open = true;
    });
    (levelData.secretDoors || []).forEach((sd) => {
      if (revealedSecrets.has(sd.id)) sd.revealed = true;
    });
    if (snap.collectedIds) {
      const colSet = new Set(snap.collectedIds);
      levelData.items = levelData.items.filter((it) => !colSet.has(it.id));
    }
    enemies.forEach((en) => {
      if (en.activeAfterEvent && triggeredEvents.size > 0) en.active = true;
    });
  }

  function exportSnapshot() {
    if (!levelData || !player) return {};
    const originalIds = LEVELS_DATA[levelData.levelNumber].items.map((i) => i.id);
    const remainingIds = new Set(levelData.items.map((i) => i.id));
    const collectedIds = originalIds.filter((id) => !remainingIds.has(id));

    return {
      levelNumber: levelData.levelNumber,
      playerX: Math.round(player.x),
      playerY: Math.round(player.y),
      hp: player.hp,
      timeRemaining: Math.round(timeRemaining),
      elapsedTime: Math.round(elapsedTime),
      inventory: [...inventory],
      cluesFound: [...cluesFound],
      collectiblesFound: [...collectiblesFound],
      solvedPuzzles: [...solvedPuzzles],
      revealedSecrets: [...revealedSecrets],
      activatedPylons: [...activatedPylons],
      triggeredEvents: [...triggeredEvents],
      choicesMade: { ...choicesMade },
      secretMissionDone,
      hazardsDisabled,
      bossDefeated,
      bossHp: boss ? boss.hp : 0,
      openDoors: levelData.doors.filter((d) => d.open).map((d) => d.id),
      collectedIds,
    };
  }

  function setPaused(val) {
    paused = val;
    if (!val) lastTs = performance.now();
  }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    SoundEngine.stopAmbience();
  }

  function loop(ts) {
    if (!running) return;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (!paused) {
      update(dt);
    }
    render();
    rafId = requestAnimationFrame(loop);
  }

  function isTileBlocked(col, row) {
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return true;
    const ch = levelData.map[row][col];
    if (ch === "#") return true;
    if (ch === "S") {
      const sd = (levelData.secretDoors || []).find((s) => s.col === col && s.row === row);
      return !(sd && sd.revealed);
    }
    if (ch === "D") {
      const door = (levelData.doors || []).find((d) => d.col === col && d.row === row);
      return !(door && door.open);
    }
    return false;
  }

  function moveWithCollision(entity, dx, dy) {
    const r = entity.radius;
    // X axis
    const nx = entity.x + dx;
    if (!collidesAt(nx, entity.y, r)) entity.x = nx;
    // Y axis
    const ny = entity.y + dy;
    if (!collidesAt(entity.x, ny, r)) entity.y = ny;
  }

  function collidesAt(x, y, r) {
    const minC = Math.floor((x - r) / TILE);
    const maxC = Math.floor((x + r) / TILE);
    const minR = Math.floor((y - r) / TILE);
    const maxR = Math.floor((y + r) / TILE);
    for (let row = minR; row <= maxR; row++) {
      for (let col = minC; col <= maxC; col++) {
        if (isTileBlocked(col, row)) return true;
      }
    }
    return false;
  }

  function update(dt) {
    elapsedTime += dt;
    timeRemaining -= dt;
    hazardClock += dt;

    if (timeRemaining <= 0) {
      timeRemaining = 0;
      handleDefeat("Time ran out before you could escape!");
      return;
    }

    if (timeRemaining < 35) {
      heartbeatTimer -= dt;
      if (heartbeatTimer <= 0) {
        SoundEngine.heartbeat();
        heartbeatTimer = 1.25;
      }
    }

    // Player movement
    let mx = 0;
    let my = 0;
    if (keys["w"] || keys["arrowup"] || touchDir.up) my -= 1;
    if (keys["s"] || keys["arrowdown"] || touchDir.down) my += 1;
    if (keys["a"] || keys["arrowleft"] || touchDir.left) mx -= 1;
    if (keys["d"] || keys["arrowright"] || touchDir.right) mx += 1;

    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      mx /= len;
      my /= len;
      player.facing = Math.atan2(my, mx);
      player.walkCycle += dt * 11;
      const spd = player.speed + (player.speedBoost > 0 ? 55 : 0);
      moveWithCollision(player, mx * spd * dt, my * spd * dt);

      stepAudioTimer -= dt;
      if (stepAudioTimer <= 0) {
        SoundEngine.footstep();
        stepAudioTimer = 0.28;
      }
    }

    if (player.invuln > 0) player.invuln -= dt;
    if (player.speedBoost > 0) player.speedBoost -= dt;
    player.stamina = Math.min(player.maxStamina, player.stamina + dt * 14);

    // Pulse animation
    if (pulseWave) {
      pulseWave.radius += dt * 420;
      pulseWave.alpha -= dt * 1.8;
      if (pulseWave.alpha <= 0) pulseWave = null;
    }

    // Hazard tile check (L tiles pulse on 3s cycle unless disabled)
    const pCol = Math.floor(player.x / TILE);
    const pRow = Math.floor(player.y / TILE);
    const hazardsActiveNow = !hazardsDisabled && Math.sin(hazardClock * 2.2) > 0.15;
    if (hazardsActiveNow && levelData.map[pRow] && levelData.map[pRow][pCol] === "L") {
      damagePlayer(1, levelData.biome.hazardName || "Trap Hazard");
    }

    // Enemies update
    let nearbyThreat = false;
    enemies.forEach((en) => {
      if (!en.active) return;
      if (en.stunTimer > 0) {
        en.stunTimer -= dt;
        return;
      }

      const distToPlayer = Math.hypot(player.x - en.x, player.y - en.y);
      if (distToPlayer < 210) nearbyThreat = true;

      let targetX, targetY;
      if (distToPlayer < 175) {
        en.alerted = true;
        targetX = player.x;
        targetY = player.y;
      } else {
        en.alerted = false;
        const pt = en.patrol[en.patrolIdx];
        targetX = pt.col * TILE + TILE / 2;
        targetY = pt.row * TILE + TILE / 2;
        if (Math.hypot(targetX - en.x, targetY - en.y) < 10) {
          en.patrolIdx = (en.patrolIdx + 1) % en.patrol.length;
        }
      }

      const ang = Math.atan2(targetY - en.y, targetX - en.x);
      const spd = en.alerted ? en.speed * 1.12 : en.speed;
      moveWithCollision(en, Math.cos(ang) * spd * dt, Math.sin(ang) * spd * dt);

      if (Math.hypot(player.x - en.x, player.y - en.y) < player.radius + en.radius) {
        damagePlayer(1, en.name);
      }
    });

    // Boss update
    if (boss && boss.active) {
      if (boss.stunTimer > 0) {
        boss.stunTimer -= dt;
      } else {
        const playerInArena =
          (!boss.arenaMinCol || Math.floor(player.x / TILE) >= boss.arenaMinCol) &&
          (!boss.arenaMaxRow || Math.floor(player.y / TILE) <= boss.arenaMaxRow);

        if (playerInArena) {
          nearbyThreat = true;
          const ang = Math.atan2(player.y - boss.y, player.x - boss.x);
          moveWithCollision(boss, Math.cos(ang) * boss.speed * dt, Math.sin(ang) * boss.speed * dt);
          if (Math.hypot(player.x - boss.x, player.y - boss.y) < player.radius + boss.radius) {
            damagePlayer(1, boss.name);
          }

          boss.shockTimer -= dt;
          if (boss.shockTimer <= 0) {
            boss.shockTimer = 4.6;
            boss.shockRing = { x: boss.x, y: boss.y, radius: 22, maxRadius: 185, hitDone: false };
            SoundEngine.bossRoar();
          }
        }
      }

      if (boss.shockRing) {
        boss.shockRing.radius += dt * 155;
        const d = Math.hypot(player.x - boss.shockRing.x, player.y - boss.shockRing.y);
        if (!boss.shockRing.hitDone && Math.abs(d - boss.shockRing.radius) < 18) {
          boss.shockRing.hitDone = true;
          damagePlayer(1, `${boss.name}'s Shockwave`);
        }
        if (boss.shockRing.radius >= boss.shockRing.maxRadius) {
          boss.shockRing = null;
        }
      }
    }

    // Visual audio indicator (accessibility)
    const soundEl = document.getElementById("hud-sound-indicator");
    if (accessibility.visualAudio && nearbyThreat) {
      soundEl.textContent = "🔊 Footsteps / Shadow Pulse Nearby";
      soundEl.classList.remove("hidden");
    } else {
      soundEl.classList.add("hidden");
    }

    // Particles
    particles.forEach((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y < 0) p.y = WORLD_H;
      if (p.x < 0) p.x = WORLD_W;
      if (p.x > WORLD_W) p.x = 0;
    });

    // Camera follow
    const targetCamX = player.x - canvas.width / 2;
    const targetCamY = player.y - canvas.height / 2;
    camera.x += (targetCamX - camera.x) * Math.min(1, dt * 8);
    camera.y += (targetCamY - camera.y) * Math.min(1, dt * 8);
    if (camera.shake > 0) camera.shake = Math.max(0, camera.shake - dt * 28);

    if (alertTimer > 0) {
      alertTimer -= dt;
      if (alertTimer <= 0) {
        document.getElementById("hud-alert-banner").classList.add("hidden");
      }
    }

    updateInteractPrompt();
    updateHud();
  }

  function damagePlayer(amount, sourceName) {
    if (player.invuln > 0) return;
    player.hp -= amount;
    player.invuln = 1.45;
    hitsTaken += 1;
    if (!accessibility.reducedMotion) camera.shake = 10;
    SoundEngine.hit();
    showAlert(`Hit by ${sourceName}!`);
    if (player.hp <= 0) {
      player.hp = 0;
      handleDefeat(`Overwhelmed by ${sourceName}.`);
    }
  }

  function handleDefeat(reason) {
    running = false;
    SoundEngine.stopAmbience();
    if (callbacks.onDefeat) callbacks.onDefeat(reason);
  }

  function triggerShadowPulse() {
    if (player.stamina < 42) {
      if (callbacks.onToast) callbacks.onToast("Recharging Shadow Pulse...");
      return;
    }
    player.stamina -= 42;
    player.speedBoost = 1.1;
    SoundEngine.pulse();

    const pulseRange = player.charId === "sera" ? 215 : 175;
    const stunDuration = player.charId === "sera" ? 4.2 : 3.0;
    pulseWave = { x: player.x, y: player.y, radius: 14, maxRadius: pulseRange, alpha: 1 };

    // Reveal nearby secret walls
    (levelData.secretDoors || []).forEach((sd) => {
      const sx = sd.col * TILE + TILE / 2;
      const sy = sd.row * TILE + TILE / 2;
      if (!sd.revealed && Math.hypot(sx - player.x, sy - player.y) <= pulseRange) {
        sd.revealed = true;
        revealedSecrets.add(sd.id);
        SoundEngine.doorOpen();
        showAlert("🗝️ Secret Passage Revealed!");
        if (callbacks.onSecretRevealed) callbacks.onSecretRevealed(sd.id);
      }
    });

    // Stun nearby enemies
    enemies.forEach((en) => {
      if (en.active && Math.hypot(en.x - player.x, en.y - player.y) <= pulseRange) {
        en.stunTimer = stunDuration;
      }
    });

    // Stun boss
    if (boss && boss.active && Math.hypot(boss.x - player.x, boss.y - player.y) <= pulseRange) {
      boss.stunTimer = stunDuration;
      showAlert(`⚡ ${boss.name} stunned! Activate a Rune Pylon!`);
    }
  }

  function getNearestInteractable() {
    const reach = 62;
    let best = null;
    let bestDist = reach;

    const check = (kind, obj, col, row, label) => {
      const cx = col * TILE + TILE / 2;
      const cy = row * TILE + TILE / 2;
      const d = Math.hypot(cx - player.x, cy - player.y);
      if (d < bestDist) {
        bestDist = d;
        best = { kind, obj, col, row, label };
      }
    };

    // Items
    (levelData.items || []).forEach((it) => check("item", it, it.col, it.row, `Pick up ${it.name}`));
    // Clues
    (levelData.clues || []).forEach((cl) => check("clue", cl, cl.col, cl.row, `Read ${cl.title}`));
    // Puzzles
    (levelData.puzzles || []).forEach((pz) => {
      if (!solvedPuzzles.has(pz.id)) check("puzzle", pz, pz.col, pz.row, `Solve ${pz.label}`);
    });
    // Choices
    (levelData.choices || []).forEach((ch) => {
      if (!choicesMade[ch.id]) check("choice", ch, ch.col, ch.row, `Inspect ${ch.title}`);
    });
    // Secret walls hint / reveal
    (levelData.secretDoors || []).forEach((sd) => {
      if (!sd.revealed) check("secret", sd, sd.col, sd.row, "Inspect Suspicious Wall");
    });
    // Locked doors
    (levelData.doors || []).forEach((dr) => {
      if (!dr.open) check("door", dr, dr.col, dr.row, dr.label);
    });
    // Boss pylons
    if (boss && boss.active) {
      (boss.pylons || []).forEach((py) => {
        if (!activatedPylons.has(py.id)) check("pylon", py, py.col, py.row, `Activate ${py.label}`);
      });
    }
    // Exit portal
    check("exit", levelData.exit, levelData.exit.col, levelData.exit.row, `Enter ${levelData.exit.label}`);

    return best;
  }

  function updateInteractPrompt() {
    const promptEl = document.getElementById("hud-interact-prompt");
    const textEl = document.getElementById("hud-interact-text");
    const target = getNearestInteractable();
    if (target) {
      textEl.textContent = target.label;
      promptEl.classList.remove("hidden");
    } else {
      promptEl.classList.add("hidden");
    }
  }

  function interactNearest() {
    const target = getNearestInteractable();
    if (!target) return;

    if (target.kind === "item") {
      const it = target.obj;
      SoundEngine.pickup();
      levelData.items = levelData.items.filter((x) => x.id !== it.id);
      if (it.type === "key") {
        inventory.push({ id: it.id, name: it.name, icon: it.icon });
        showAlert(`🔑 Acquired ${it.name}!`);
      } else if (it.type === "collectible") {
        collectiblesFound.push(it.id);
        showAlert(`💎 Memory Shard Collected (${collectiblesFound.length})!`);
      } else if (it.type === "secret_mission") {
        inventory.push({ id: it.id, name: it.name, icon: it.icon });
        secretMissionDone = true;
        showAlert(`🌟 Secret Mission Item Found: ${it.name}!`);
      }

      if (it.triggersEvent && !triggeredEvents.has(it.triggersEvent)) {
        triggeredEvents.add(it.triggersEvent);
        const evt = levelData.unexpectedEvents && levelData.unexpectedEvents[it.triggersEvent];
        if (evt) {
          SoundEngine.alert();
          showAlert(evt.banner, 5.5);
          if (evt.timeDropTo && timeRemaining > evt.timeDropTo) {
            timeRemaining = Math.round(evt.timeDropTo * diffConfig.timer_mult);
          }
          enemies.forEach((en) => {
            if (en.activeAfterEvent) en.active = true;
          });
        }
      }
      return;
    }

    if (target.kind === "clue") {
      const cl = target.obj;
      SoundEngine.interact();
      if (!cluesFound.includes(cl.id)) {
        cluesFound.push(cl.id);
        if (callbacks.onRecordEvent) callbacks.onRecordEvent("clue", levelData.levelNumber, cl.id);
      }
      setPaused(true);
      if (callbacks.onOpenClue) {
        callbacks.onOpenClue(cl, () => setPaused(false));
      }
      return;
    }

    if (target.kind === "puzzle") {
      const pz = target.obj;
      SoundEngine.interact();
      setPaused(true);
      PuzzleUI.open(
        pz,
        () => {
          solvedPuzzles.add(pz.id);
          if (callbacks.onRecordEvent) callbacks.onRecordEvent("puzzle", levelData.levelNumber, pz.id);
          // Unlock doors tied to this puzzle
          (levelData.doors || []).forEach((d) => {
            if (d.requiresPuzzle === pz.id) {
              d.open = true;
              SoundEngine.doorOpen();
            }
          });
          if (pz.disablesHazards) {
            hazardsDisabled = true;
            showAlert("⚡ Laser / Hazard Grid Deactivated!");
          }
          if (pz.rewardHeal) {
            player.hp = Math.min(player.maxHp, player.hp + 2);
            showAlert("💚 Emergency Stim Restored +2 Health!");
          }
          setPaused(false);
        },
        () => setPaused(false)
      );
      return;
    }

    if (target.kind === "choice") {
      const ch = target.obj;
      SoundEngine.interact();
      setPaused(true);
      if (callbacks.onOpenChoice) {
        callbacks.onOpenChoice(ch, (opt) => {
          choicesMade[ch.id] = opt.id;
          if (opt.effect === "heal") player.hp = Math.min(player.maxHp, player.hp + 1);
          if (opt.effect === "speed") player.speed += 18;
          showAlert(opt.storyNote, 4);
          setPaused(false);
        });
      }
      return;
    }

    if (target.kind === "secret") {
      const sd = target.obj;
      SoundEngine.interact();
      showAlert(`${sd.hint} (Press SPACE for Shadow Pulse!)`, 4);
      return;
    }

    if (target.kind === "door") {
      const dr = target.obj;
      if (dr.requiresKey) {
        const hasKey = inventory.some((i) => i.id === dr.requiresKey);
        if (hasKey) {
          dr.open = true;
          SoundEngine.doorOpen();
          showAlert(`🔓 Unlocked ${dr.label.split("(")[0].trim()}!`);
        } else {
          SoundEngine.doorLocked();
          showAlert(`🔒 ${dr.label}`);
        }
      } else if (dr.requiresPuzzle && !solvedPuzzles.has(dr.requiresPuzzle)) {
        SoundEngine.doorLocked();
        showAlert(`🔒 ${dr.label}`);
      } else if (dr.requiresBoss && !bossDefeated) {
        SoundEngine.doorLocked();
        showAlert(`🔒 Defeat ${boss ? boss.name : "the Guardian"} first!`);
      }
      return;
    }

    if (target.kind === "pylon" && boss && boss.active) {
      const py = target.obj;
      activatedPylons.add(py.id);
      boss.hp -= 1;
      boss.stunTimer = 2.0;
      SoundEngine.puzzleSuccess();
      if (!accessibility.reducedMotion) camera.shake = 8;

      if (boss.hp <= 0) {
        boss.active = false;
        bossDefeated = true;
        SoundEngine.victory();
        (levelData.doors || []).forEach((d) => {
          if (d.requiresBoss) d.open = true;
        });
        showAlert(`🏆 ${boss.name} Shattered! The Escape Portal is Open!`, 5);
      } else {
        showAlert(`⚡ ${py.label} Activated! ${boss.hp} Seal(s) Remaining!`);
      }
      return;
    }

    if (target.kind === "exit") {
      if (boss && boss.active) {
        SoundEngine.doorLocked();
        showAlert(`🔒 Defeat ${boss.name} by activating all Rune Altars first!`);
        return;
      }
      running = false;
      SoundEngine.stopAmbience();
      SoundEngine.victory();
      if (callbacks.onLevelComplete) {
        callbacks.onLevelComplete({
          levelNumber: levelData.levelNumber,
          completionTimeSec: Math.max(1, Math.round(elapsedTime * 10) / 10),
          puzzlesSolved: solvedPuzzles.size,
          cluesFound: cluesFound.length,
          collectiblesFound: [...collectiblesFound],
          secretFound: revealedSecrets.size > 0,
          secretMissionCompleted: secretMissionDone,
          hitsTaken,
          bossDefeated: !!levelData.boss && bossDefeated,
          choices: { ...choicesMade },
          finalEndings: levelData.finalEndings || null,
        });
      }
    }
  }

  function showAlert(msg, duration = 3.2) {
    const el = document.getElementById("hud-alert-banner");
    el.textContent = msg;
    el.classList.remove("hidden");
    alertTimer = duration;
  }

  function updateHud() {
    if (!levelData || !player) return;
    document.getElementById("hud-level-title").textContent = `${levelData.subtitle} · ${levelData.title}`;

    // Health hearts
    const heartsEl = document.getElementById("hud-health");
    heartsEl.textContent = "❤️".repeat(player.hp) + "🖤".repeat(Math.max(0, player.maxHp - player.hp));

    // Stamina
    const pct = Math.round((player.stamina / player.maxStamina) * 100);
    document.getElementById("hud-stamina").style.width = `${pct}%`;

    // Timer
    const mins = Math.floor(timeRemaining / 60);
    const secs = Math.floor(timeRemaining % 60);
    const timerEl = document.getElementById("hud-timer");
    timerEl.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    timerEl.classList.toggle("urgent", timeRemaining < 45);

    // Objective text
    const objEl = document.getElementById("hud-objective");
    if (boss && boss.active) {
      const rem = (boss.pylons || []).length - activatedPylons.size;
      objEl.textContent = `Boss: Activate ${rem} Rune Altar(s) [E] & Pulse [Space]`;
    } else {
      const lockedDoor = (levelData.doors || []).find((d) => !d.open);
      objEl.textContent = lockedDoor
        ? `Objective: ${lockedDoor.label}`
        : `Objective: Reach ${levelData.exit.label}`;
    }

    // Clue count
    document.getElementById("hud-clue-count").textContent = cluesFound.length;

    // Inventory
    const invEl = document.getElementById("hud-inventory");
    const chips = [
      ...inventory.map((i) => `<span class="inv-chip">${i.icon} ${i.name}</span>`),
      ...collectiblesFound.map(() => `<span class="inv-chip">💎 Shard</span>`),
    ];
    invEl.innerHTML = chips.length ? chips.join("") : `<span class="muted">Empty</span>`;

    // Boss bar
    const bossBar = document.getElementById("hud-boss-bar");
    if (boss && boss.active) {
      bossBar.classList.remove("hidden");
      document.getElementById("hud-boss-name").textContent = boss.name.toUpperCase();
      document.getElementById("hud-boss-fill").style.width = `${(boss.hp / boss.maxHp) * 100}%`;
    } else {
      bossBar.classList.add("hidden");
    }
  }

  // ==================== RENDERING ====================
  function render() {
    if (!ctx || !levelData) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const shakeX = camera.shake ? (Math.random() - 0.5) * camera.shake : 0;
    const shakeY = camera.shake ? (Math.random() - 0.5) * camera.shake : 0;
    const camX = Math.round(camera.x + shakeX);
    const camY = Math.round(camera.y + shakeY);

    ctx.save();
    ctx.translate(-camX, -camY);

    const hazardsActiveNow = !hazardsDisabled && Math.sin(hazardClock * 2.2) > 0.15;

    // 1. Tiles
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = levelData.map[r][c];
        const x = c * TILE;
        const y = r * TILE;

        // Floor base
        ctx.fillStyle = (r + c) % 2 === 0 ? levelData.biome.floorA : levelData.biome.floorB;
        ctx.fillRect(x, y, TILE, TILE);

        if (ch === "#") {
          drawWall(x, y);
        } else if (ch === "S") {
          const sd = (levelData.secretDoors || []).find((s) => s.col === c && s.row === r);
          if (!sd || !sd.revealed) {
            drawWall(x, y, true);
          } else {
            ctx.fillStyle = "rgba(226, 176, 104, 0.18)";
            ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
          }
        } else if (ch === "D") {
          const dr = (levelData.doors || []).find((d) => d.col === c && d.row === r);
          if (dr && !dr.open) {
            ctx.fillStyle = "#5c3a21";
            ctx.fillRect(x + 2, y + 8, TILE - 4, TILE - 16);
            ctx.strokeStyle = dr.requiresKey || dr.requiresPuzzle || dr.requiresBoss ? "#e2b068" : "#94a3b8";
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 4, y + 10, TILE - 8, TILE - 20);
            ctx.fillStyle = "#fbbf24";
            ctx.beginPath();
            ctx.arc(x + TILE / 2, y + TILE / 2, 4, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = "rgba(92, 225, 230, 0.12)";
            ctx.fillRect(x + 6, y + 6, TILE - 12, TILE - 12);
          }
        } else if (ch === "L") {
          ctx.fillStyle = hazardsDisabled
            ? "rgba(100,116,139,0.25)"
            : hazardsActiveNow
            ? "rgba(239, 68, 68, 0.65)"
            : "rgba(239, 68, 68, 0.18)";
          ctx.fillRect(x + 4, y + 4, TILE - 8, TILE - 8);
          if (!hazardsDisabled && hazardsActiveNow) {
            ctx.strokeStyle = "#fca5a5";
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 6, y + 6, TILE - 12, TILE - 12);
          }
        }
      }
    }

    // 2. Exit Portal
    const ex = levelData.exit.col * TILE + TILE / 2;
    const ey = levelData.exit.row * TILE + TILE / 2;
    const portalOpen = !boss || !boss.active;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(elapsedTime * 1.4);
    ctx.strokeStyle = portalOpen ? "#5ce1e6" : "#64748b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 1.6);
    ctx.stroke();
    ctx.fillStyle = portalOpen ? "rgba(92, 225, 230, 0.25)" : "rgba(100, 116, 139, 0.15)";
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Boss Pylons
    if (boss) {
      (boss.pylons || []).forEach((py) => {
        const px = py.col * TILE + TILE / 2;
        const pyy = py.row * TILE + TILE / 2;
        const active = activatedPylons.has(py.id);
        ctx.fillStyle = active ? "#5ce1e6" : "#f59e0b";
        ctx.beginPath();
        ctx.arc(px, pyy, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.stroke();
      });
    }

    // 4. Clues, Puzzles, Choices, Items
    (levelData.clues || []).forEach((cl) => {
      const read = cluesFound.includes(cl.id);
      drawPropBadge(cl.col, cl.row, read ? "#94a3b8" : "#fde047", "📜");
    });

    (levelData.puzzles || []).forEach((pz) => {
      const solved = solvedPuzzles.has(pz.id);
      drawPropBadge(pz.col, pz.row, solved ? "#10b981" : "#38bdf8", solved ? "✓" : "⚙");
    });

    (levelData.choices || []).forEach((ch) => {
      if (!choicesMade[ch.id]) drawPropBadge(ch.col, ch.row, "#c084fc", "⚖");
    });

    (levelData.items || []).forEach((it) => {
      const bob = Math.sin(elapsedTime * 4 + it.col) * 3;
      drawPropBadge(it.col, it.row, "#fbbf24", it.icon, bob);
    });

    // 5. Enemies & Boss
    enemies.forEach((en) => {
      if (!en.active) return;
      drawEnemy(en);
    });

    if (boss && boss.active) {
      drawBoss(boss);
    }

    // 6. Player
    drawPlayer();

    // 7. Shadow Pulse Ring
    if (pulseWave) {
      ctx.strokeStyle = `rgba(92, 225, 230, ${pulseWave.alpha})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(pulseWave.x, pulseWave.y, pulseWave.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 8. Ambient Particles
    ctx.fillStyle = levelData.biome.particleColor;
    particles.forEach((p) => {
      ctx.globalAlpha = p.alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    ctx.restore();

    // 9. Realistic Dynamic Darkness & Lighting Overlay
    renderLighting(camX, camY);
  }

  function drawWall(x, y, isSecret = false) {
    ctx.fillStyle = levelData.biome.wallSide;
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = levelData.biome.wallTop;
    ctx.fillRect(x, y, TILE, TILE - 10);
    if (accessibility.highContrast) {
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, TILE, TILE);
    }
    if (isSecret) {
      // Subtle hairline crack hint
      ctx.strokeStyle = "rgba(255, 215, 130, 0.25)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 8);
      ctx.lineTo(x + 26, y + 22);
      ctx.lineTo(x + 18, y + 36);
      ctx.stroke();
    }
  }

  function drawPropBadge(col, row, color, icon, yOffset = 0) {
    const x = col * TILE + TILE / 2;
    const y = row * TILE + TILE / 2 + yOffset;
    ctx.fillStyle = "rgba(10, 14, 24, 0.85)";
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = "15px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    ctx.fillText(icon, x, y + 1);
  }

  function drawPlayer() {
    if (player.invuln > 0 && Math.floor(player.invuln * 10) % 2 === 0) return;
    ctx.save();
    ctx.translate(player.x, player.y);

    // Shadow on floor
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 10, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Coat / shoulders
    const bob = Math.sin(player.walkCycle) * 2;
    ctx.rotate(player.facing);
    ctx.fillStyle = player.color;
    ctx.beginPath();
    ctx.arc(0, bob * 0.4, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = player.trim;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Head
    ctx.fillStyle = "#f1d6b8";
    ctx.beginPath();
    ctx.arc(2, 0, 7, 0, Math.PI * 2);
    ctx.fill();

    // Handheld Lantern glow orb
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(13, 6, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawEnemy(en) {
    ctx.save();
    ctx.translate(en.x, en.y);
    const pulse = 1 + Math.sin(elapsedTime * 5 + en.col) * 0.08;
    ctx.fillStyle = en.stunTimer > 0 ? "rgba(56, 189, 248, 0.6)" : "rgba(17, 12, 28, 0.92)";
    ctx.beginPath();
    ctx.arc(0, 0, en.radius * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = en.stunTimer > 0 ? "#7dd3fc" : en.alerted ? "#ef4444" : "#a855f7";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Glowing eyes
    ctx.fillStyle = en.stunTimer > 0 ? "#e0f2fe" : "#f43f5e";
    ctx.fillRect(-5, -3, 3, 3);
    ctx.fillRect(2, -3, 3, 3);
    ctx.restore();
  }

  function drawBoss(b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    const aura = 26 + Math.sin(elapsedTime * 4) * 4;
    ctx.fillStyle = b.stunTimer > 0 ? "rgba(56, 189, 248, 0.35)" : "rgba(220, 38, 38, 0.3)";
    ctx.beginPath();
    ctx.arc(0, 0, aura + 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#160b1c";
    ctx.beginPath();
    ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = b.stunTimer > 0 ? "#38bdf8" : "#f43f5e";
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(-7, -4, 3.5, 0, Math.PI * 2);
    ctx.arc(7, -4, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (b.shockRing) {
      ctx.strokeStyle = "rgba(244, 63, 94, 0.78)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.shockRing.x, b.shockRing.y, b.shockRing.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function renderLighting(camX, camY) {
    const darkness = accessibility.highContrast
      ? Math.max(0.35, levelData.biome.ambientDarkness - 0.35)
      : levelData.biome.ambientDarkness;

    lightCtx.clearRect(0, 0, lightCanvas.width, lightCanvas.height);
    lightCtx.fillStyle = `rgba(4, 6, 14, ${darkness})`;
    lightCtx.fillRect(0, 0, lightCanvas.width, lightCanvas.height);

    lightCtx.globalCompositeOperation = "destination-out";

    const cutLight = (wx, wy, rad) => {
      const sx = wx - camX;
      const sy = wy - camY;
      const grad = lightCtx.createRadialGradient(sx, sy, rad * 0.15, sx, sy, rad);
      grad.addColorStop(0, "rgba(0,0,0,1)");
      grad.addColorStop(0.65, "rgba(0,0,0,0.75)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      lightCtx.fillStyle = grad;
      lightCtx.beginPath();
      lightCtx.arc(sx, sy, rad, 0, Math.PI * 2);
      lightCtx.fill();
    };

    const flicker = Math.sin(elapsedTime * 7) * 5;
    cutLight(player.x, player.y, player.lightRadius + flicker);

    (levelData.lights || []).forEach((l) => {
      cutLight(l.col * TILE + TILE / 2, l.row * TILE + TILE / 2, l.radius + flicker * 0.6);
    });

    lightCtx.globalCompositeOperation = "source-over";
    ctx.drawImage(lightCanvas, 0, 0);

    // Subtle biome atmospheric tint
    if (levelData.biome.tint) {
      ctx.fillStyle = levelData.biome.tint;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  return {
    init,
    startLevel,
    setPaused,
    stop,
    setTouchDirection,
    interactNearest,
    triggerShadowPulse,
    exportSnapshot,
  };
})();
