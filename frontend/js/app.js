/**
 * Main UI & State Orchestrator for SHADOW ESCAPE – THE FORBIDDEN WORLD
 */
(() => {
  let state = null;
  let levelsList = [];
  let activeLevelNum = 1;
  let previewRaf = null;
  let introTimer = null;

  // ==================== SCREEN ROUTING ====================
  function showScreen(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    document.getElementById(id).classList.add("active");
    if (id === "screen-hub") {
      SoundEngine.startAmbience("hub");
    }
  }

  function showToast(msg) {
    const container = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  // ==================== AUTH BACKGROUND PARTICLES ====================
  function initTitleParticles() {
    const cvs = document.getElementById("bg-particles");
    if (!cvs) return;
    const c = cvs.getContext("2d");
    const resize = () => {
      cvs.width = window.innerWidth;
      cvs.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const embers = Array.from({ length: 55 }, () => ({
      x: Math.random() * cvs.width,
      y: Math.random() * cvs.height,
      r: 1 + Math.random() * 2.5,
      vy: -0.25 - Math.random() * 0.6,
      vx: (Math.random() - 0.5) * 0.35,
      a: 0.2 + Math.random() * 0.6,
    }));

    function draw() {
      if (document.getElementById("screen-auth").classList.contains("active")) {
        c.clearRect(0, 0, cvs.width, cvs.height);
        embers.forEach((p) => {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -10) { p.y = cvs.height + 10; p.x = Math.random() * cvs.width; }
          c.fillStyle = `rgba(226, 176, 104, ${p.a})`;
          c.beginPath();
          c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          c.fill();
        });
      }
      requestAnimationFrame(draw);
    }
    draw();
  }

  // ==================== AUTH HANDLERS ====================
  function bindAuth() {
    document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll("[data-auth-tab]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const tab = btn.dataset.authTab;
        document.getElementById("form-login").classList.toggle("active", tab === "login");
        document.getElementById("form-register").classList.toggle("active", tab === "register");
        document.getElementById("auth-error").textContent = "";
      };
    });

    document.getElementById("form-login").onsubmit = async (e) => {
      e.preventDefault();
      SoundEngine.ensureContext();
      const errEl = document.getElementById("auth-error");
      errEl.textContent = "";
      try {
        const res = await API.login({
          username: document.getElementById("login-username").value.trim(),
          password: document.getElementById("login-password").value,
        });
        API.setToken(res.access_token);
        await onAuthenticated(res.state, false);
      } catch (err) {
        errEl.textContent = err.message;
      }
    };

    document.getElementById("form-register").onsubmit = async (e) => {
      e.preventDefault();
      SoundEngine.ensureContext();
      const errEl = document.getElementById("auth-error");
      errEl.textContent = "";
      try {
        const res = await API.register({
          username: document.getElementById("reg-username").value.trim(),
          display_name: document.getElementById("reg-display").value.trim() || null,
          email: document.getElementById("reg-email").value.trim() || null,
          password: document.getElementById("reg-password").value,
        });
        API.setToken(res.access_token);
        await onAuthenticated(res.state, true);
      } catch (err) {
        errEl.textContent = err.message;
      }
    };

    document.getElementById("btn-guest-login").onclick = async () => {
      SoundEngine.ensureContext();
      try {
        const res = await API.guestLogin();
        API.setToken(res.access_token);
        await onAuthenticated(res.state, true);
      } catch (err) {
        document.getElementById("auth-error").textContent = err.message;
      }
    };
  }

  async function onAuthenticated(nextState, isNewSession) {
    state = nextState;
    applyUserSettings();
    await refreshLevels();
    if (isNewSession && !state.profile.tutorial_completed) {
      playOpeningCinematic();
    } else {
      enterHub();
    }
  }

  function applyUserSettings() {
    if (!state) return;
    const acc = state.profile.accessibility || {};
    document.body.classList.toggle("high-contrast", !!acc.highContrast);
    document.body.classList.toggle("large-text", !!acc.largeText);
    document.body.classList.toggle("show-touch", !!acc.showTouch);
    SoundEngine.setSettings(state.profile.audio_settings || {});
  }

  async function refreshLevels() {
    const res = await API.getLevels();
    levelsList = res.levels || [];
  }

  // ==================== OPENING CINEMATIC ====================
  const INTRO_SCENES = [
    {
      chapter: "PROLOGUE · THE AWAKENING",
      art: "🏚️⚡",
      text: "Lightning splits the velvet sky. You awaken on cold oak floorboards inside an abandoned manor—no memory of your name's past, only a flickering brass lantern beside your hand.",
    },
    {
      chapter: "THE WHISPERING DOORS",
      art: "🕯️🗝️",
      text: "Every doorway in Blackwood Manor hums with unnatural silence. Shadows shift just beyond your lantern's reach, guarding journals, secret passages, and forgotten mechanisms.",
    },
    {
      chapter: "THE FORBIDDEN WORLD",
      art: "🌌⚖️",
      text: "Beneath the manor lies a chain of buried realms—from quarantine halls to an astral nexus. Every door hides a secret. Every decision changes your destiny.",
    },
  ];

  function playOpeningCinematic() {
    showScreen("screen-cinematic");
    SoundEngine.startAmbience(1);
    let idx = 0;

    const renderScene = () => {
      const sc = INTRO_SCENES[idx];
      document.getElementById("cinematic-chapter").textContent = sc.chapter;
      document.getElementById("cinematic-art").textContent = sc.art;
      const textEl = document.getElementById("cinematic-text");
      textEl.textContent = "";
      if (introTimer) clearInterval(introTimer);

      let i = 0;
      introTimer = setInterval(() => {
        textEl.textContent += sc.text[i];
        i++;
        if (i >= sc.text.length) clearInterval(introTimer);
      }, 20);
    };

    document.getElementById("btn-cinematic-next").onclick = () => {
      SoundEngine.interact();
      if (idx < INTRO_SCENES.length - 1) {
        idx++;
        renderScene();
      } else {
        if (introTimer) clearInterval(introTimer);
        enterHub();
      }
    };

    document.getElementById("btn-cinematic-skip").onclick = () => {
      if (introTimer) clearInterval(introTimer);
      enterHub();
    };

    renderScene();
  }

  // ==================== SANCTUARY HUB ====================
  function enterHub() {
    showScreen("screen-hub");
    renderHubHeader();
    renderChaptersView();
    renderCharacterView();
    renderTrophiesView();
    loadLeaderboard();
  }

  function renderHubHeader() {
    const p = state.profile;
    document.getElementById("hub-player-name").textContent = p.display_name;
    document.getElementById("hub-player-level").textContent = `LV ${p.player_level}`;
    document.getElementById("hub-guest-badge").classList.toggle("hidden", !state.user.is_guest);
    document.getElementById("btn-upgrade-guest").classList.toggle("hidden", !state.user.is_guest);

    const span = Math.max(1, p.xp_next_floor - p.xp_current_floor);
    const pct = Math.min(100, Math.round(((p.xp - p.xp_current_floor) / span) * 100));
    document.getElementById("hub-xp-fill").style.width = `${pct}%`;
    document.getElementById("hub-xp-text").textContent = `${p.xp} / ${p.xp_next_floor} XP`;

    const charCfg = state.characters[p.selected_character];
    if (charCfg) {
      document.getElementById("hub-avatar-dot").style.background = charCfg.color;
    }
  }

  function renderChaptersView() {
    // Daily Challenge
    const d = state.daily_challenge;
    document.getElementById("daily-title").textContent = d.title;
    document.getElementById("daily-desc").textContent = d.description;
    document.getElementById("daily-reward-label").textContent = `+${d.xp_reward} XP & Mystery Reliquary`;
    const statusEl = document.getElementById("daily-status");
    statusEl.textContent = d.completed ? "Completed ✓" : "Available";
    statusEl.classList.toggle("done", !!d.completed);

    // Limited Event
    const evt = state.limited_event;
    document.getElementById("event-badge").textContent = evt.badge.toUpperCase();
    document.getElementById("event-title").textContent = evt.name;
    document.getElementById("event-desc").textContent = evt.description;
    document.getElementById("event-bonus").textContent = `+${evt.xp_bonus_pct}% Bonus XP Active`;

    // Difficulty
    const curDiff = state.profile.difficulty || "survivor";
    const hints = {
      explorer: "Forgiving timers (+35%), 5 Health, 0.85x Score.",
      survivor: "Balanced mystery & survival tension (1.0x Score).",
      nightmare: "Tight timers (-20%), 3 Health, 1.4x Score & exclusive badge.",
    };
    document.querySelectorAll(".diff-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.diff === curDiff);
      btn.onclick = async () => {
        SoundEngine.interact();
        state = await API.updateProfile({ difficulty: btn.dataset.diff });
        renderChaptersView();
      };
    });
    document.getElementById("diff-hint").textContent = hints[curDiff];

    // Continue Saved Checkpoint button
    const cp = state.progress.checkpoint;
    const contBtn = document.getElementById("btn-continue-checkpoint");
    if (cp && cp.levelNumber) {
      contBtn.classList.remove("hidden");
      contBtn.textContent = `▶ Continue Ch.${cp.levelNumber} Checkpoint`;
      contBtn.onclick = () => launchChapter(cp.levelNumber, cp);
    } else {
      contBtn.classList.add("hidden");
    }

    // Endings summary
    const endings = state.progress.endings_unlocked || [];
    document.getElementById("hub-endings-summary").textContent = `Endings Discovered: ${endings.length} / 4`;

    // Chapter cards
    const grid = document.getElementById("chapters-grid");
    grid.innerHTML = "";
    levelsList.forEach((lvl) => {
      const card = document.createElement("div");
      card.className = `chapter-card glass-panel ${lvl.unlocked ? "" : "locked"}`;
      const bestTxt = lvl.best_time_sec ? `Best: ${lvl.best_time_sec}s` : `Par: ${lvl.par_time_sec}s`;
      card.innerHTML = `
        <div class="chapter-top">
          <span>${lvl.subtitle}</span>
          <span>${lvl.completed ? "✓ CLEARED" : lvl.unlocked ? "UNLOCKED" : "🔒 LOCKED"}</span>
        </div>
        <h3>${lvl.title}</h3>
        <p class="chapter-desc">${lvl.description}</p>
        <div class="chapter-meta">
          <span>⏱ ${bestTxt}</span>
          ${lvl.boss_name ? `<span>⚔️ Boss: ${lvl.boss_name}</span>` : ""}
        </div>
        <div class="chapter-secret">🌟 Secret: ${lvl.secret_mission_desc}</div>
        <button class="btn ${lvl.unlocked ? "btn-primary" : "btn-ghost"} btn-full" ${lvl.unlocked ? "" : "disabled"}>
          ${lvl.completed ? "Replay Chapter" : lvl.unlocked ? "Play Chapter" : "Complete Previous Chapter"}
        </button>
      `;
      if (lvl.unlocked) {
        card.querySelector("button").onclick = () => launchChapter(lvl.level_number, null);
      }
      grid.appendChild(card);
    });
  }

  function renderCharacterView() {
    const p = state.profile;
    const charsEl = document.getElementById("character-cards");
    charsEl.innerHTML = "";
    Object.values(state.characters).forEach((ch) => {
      const card = document.createElement("div");
      card.className = `select-card ${p.selected_character === ch.id ? "selected" : ""}`;
      card.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
          <span style="width:18px;height:18px;border-radius:50%;background:${ch.color};display:inline-block;border:2px solid ${ch.accent};"></span>
          <strong>${ch.name}</strong>
        </div>
        <div class="muted" style="font-size:0.8rem;margin-bottom:6px;">${ch.title}</div>
        <div style="font-size:0.84rem;color:#cbd5e1;">${ch.perk}</div>
      `;
      card.onclick = async () => {
        SoundEngine.interact();
        state = await API.updateProfile({ selected_character: ch.id });
        renderHubHeader();
        renderCharacterView();
      };
      charsEl.appendChild(card);
    });

    const outfitsEl = document.getElementById("outfit-cards");
    outfitsEl.innerHTML = "";
    const unlocked = new Set(p.unlocked_outfits || ["default"]);
    Object.values(state.outfits).forEach((of) => {
      const isUnlocked = unlocked.has(of.id);
      const card = document.createElement("div");
      card.className = `select-card ${p.selected_outfit === of.id ? "selected" : ""} ${isUnlocked ? "" : "locked"}`;
      card.innerHTML = `
        <strong>${of.name} ${isUnlocked ? "" : "🔒"}</strong>
        <p class="muted" style="font-size:0.8rem;margin:6px 0;">${of.description}</p>
        <div style="font-size:0.76rem;color:${isUnlocked ? "#6ee7b7" : "#fbbf24"};">
          ${isUnlocked ? "Unlocked" : of.unlock_hint}
        </div>
      `;
      if (isUnlocked) {
        card.onclick = async () => {
          SoundEngine.interact();
          state = await API.updateProfile({ selected_outfit: of.id });
          renderCharacterView();
        };
      }
      outfitsEl.appendChild(card);
    });

    const curChar = state.characters[p.selected_character];
    const curOutfit = state.outfits[p.selected_outfit];
    document.getElementById("char-preview-details").innerHTML = `
      <strong style="color:var(--accent-gold);font-size:1.1rem;">${curChar.name}</strong>
      <div class="muted">${curChar.title} · ${curOutfit.name}</div>
      <p style="font-size:0.86rem;margin-top:8px;">${curChar.perk}</p>
    `;

    startCharacterPreviewAnim(curChar, curOutfit);
  }

  function startCharacterPreviewAnim(ch, outfit) {
    if (previewRaf) cancelAnimationFrame(previewRaf);
    const cvs = document.getElementById("char-preview-canvas");
    if (!cvs) return;
    const c = cvs.getContext("2d");
    let t = 0;

    function frame() {
      t += 0.04;
      c.clearRect(0, 0, cvs.width, cvs.height);

      // Ambient lantern glow
      const cx = cvs.width / 2;
      const cy = cvs.height / 2;
      const grad = c.createRadialGradient(cx, cy, 12, cx, cy, 110 + Math.sin(t * 2) * 8);
      grad.addColorStop(0, "rgba(253, 224, 71, 0.28)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      c.fillStyle = grad;
      c.fillRect(0, 0, cvs.width, cvs.height);

      c.save();
      c.translate(cx, cy + Math.sin(t * 2) * 4);

      const primary = outfit.primary || ch.color;
      const trim = outfit.trim || ch.accent;

      // Cloak body
      c.fillStyle = primary;
      c.beginPath();
      c.arc(0, 10, 32, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = trim;
      c.lineWidth = 4;
      c.stroke();

      // Head
      c.fillStyle = "#f1d6b8";
      c.beginPath();
      c.arc(0, -10, 18, 0, Math.PI * 2);
      c.fill();

      // Lantern orbiting slightly
      c.fillStyle = "#fde047";
      c.beginPath();
      c.arc(34, 6 + Math.cos(t * 2.5) * 4, 8, 0, Math.PI * 2);
      c.fill();

      c.restore();
      if (document.getElementById("hub-view-character").classList.contains("active")) {
        previewRaf = requestAnimationFrame(frame);
      }
    }
    frame();
  }

  function renderTrophiesView() {
    const stats = state.profile.stats || {};
    const statsRow = document.getElementById("stats-summary-row");
    const items = [
      ["Runs Completed", stats.runsCompleted || 0],
      ["Puzzles Solved", stats.puzzlesSolved || 0],
      ["Secrets Found", stats.secretsFound || 0],
      ["Memory Shards", (state.progress.collectibles || []).length],
      ["Bosses Defeated", stats.bossesDefeated || 0],
      ["Endings Unlocked", `${(state.progress.endings_unlocked || []).length}/4`],
    ];
    statsRow.innerHTML = items
      .map(
        ([lbl, val]) => `
        <div class="stat-tile glass-panel">
          <div class="val">${val}</div>
          <div class="lbl">${lbl}</div>
        </div>`
      )
      .join("");

    const achGrid = document.getElementById("achievements-grid");
    achGrid.innerHTML = (state.achievements || [])
      .map(
        (a) => `
        <div class="ach-card glass-panel ${a.unlocked ? "" : "locked"}">
          <div class="ach-icon">${a.icon}</div>
          <div>
            <strong>${a.title}</strong>
            <div class="muted" style="font-size:0.78rem;margin:3px 0;">${a.description}</div>
            <div style="font-size:0.74rem;color:var(--accent-gold);">+${a.xp_reward} XP ${a.unlocked ? "· Unlocked ✓" : ""}</div>
          </div>
        </div>`
      )
      .join("");

    const rewardsList = document.getElementById("rewards-list");
    const nonAch = (state.rewards || []).filter((r) => r.type !== "achievement");
    rewardsList.innerHTML = nonAch.length
      ? nonAch
          .map(
            (r) => `
          <div class="reward-item glass-panel">
            <div>
              <strong style="color:var(--accent-cyan);">${r.title}</strong>
              <div class="muted" style="font-size:0.8rem;">${r.description}</div>
            </div>
            <span class="status-pill">${r.type.toUpperCase()}</span>
          </div>`
          )
          .join("")
      : `<div class="glass-panel" style="padding:18px;" class="muted">Uncover secret rooms, beat daily challenges, or defeat bosses to earn Mystery Reliquary rewards!</div>`;
  }

  let currentLbScope = "global";
  async function loadLeaderboard() {
    const lvl = document.getElementById("lb-level-filter").value;
    const data = await API.getLeaderboard(currentLbScope, lvl);
    document.getElementById("lb-week-label").textContent =
      currentLbScope === "weekly" ? `Active Week: ${data.week_key}` : "All-Time Best Runs";

    const tbody = document.getElementById("leaderboard-tbody");
    if (!data.entries.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:20px;">No escape records yet—be the first investigator to set a record!</td></tr>`;
      return;
    }
    tbody.innerHTML = data.entries
      .map(
        (e) => `
        <tr>
          <td><strong>#${e.rank}</strong></td>
          <td>${escapeHtml(e.display_name)}</td>
          <td>Chapter ${e.level_number}</td>
          <td style="text-transform:capitalize;">${e.difficulty}</td>
          <td><strong style="color:var(--accent-gold);">${e.score}</strong></td>
          <td>${e.completion_time_sec}s</td>
          <td>${e.ending_type || "—"}</td>
        </tr>`
      )
      .join("");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ==================== HUB NAVIGATION & MODALS ====================
  function bindHubNav() {
    document.querySelectorAll("[data-hub-view]").forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll("[data-hub-view]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const v = btn.dataset.hubView;
        document.querySelectorAll(".hub-view").forEach((el) => el.classList.remove("active"));
        document.getElementById(`hub-view-${v}`).classList.add("active");
        if (v === "character") renderCharacterView();
        if (v === "trophies") renderTrophiesView();
        if (v === "leaderboard") loadLeaderboard();
      };
    });

    document.querySelectorAll("[data-lb-scope]").forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll("[data-lb-scope]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentLbScope = btn.dataset.lbScope;
        loadLeaderboard();
      };
    });
    document.getElementById("lb-level-filter").onchange = loadLeaderboard;

    document.getElementById("btn-replay-intro").onclick = playOpeningCinematic;
    document.getElementById("btn-hub-settings").onclick = openSettingsModal;
    document.getElementById("btn-logout").onclick = () => {
      API.setToken(null);
      SoundEngine.stopAmbience();
      state = null;
      showScreen("screen-auth");
    };

    // Upgrade Guest
    document.getElementById("btn-upgrade-guest").onclick = () => {
      document.getElementById("modal-upgrade").classList.remove("hidden");
    };
    document.getElementById("btn-upg-cancel").onclick = () => {
      document.getElementById("modal-upgrade").classList.add("hidden");
    };
    document.getElementById("form-upgrade-guest").onsubmit = async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("upg-error");
      errEl.textContent = "";
      try {
        const res = await API.upgradeGuest({
          username: document.getElementById("upg-username").value.trim(),
          email: document.getElementById("upg-email").value.trim() || null,
          password: document.getElementById("upg-password").value,
        });
        API.setToken(res.access_token);
        state = res.state;
        document.getElementById("modal-upgrade").classList.add("hidden");
        renderHubHeader();
        showToast("Account saved permanently!");
      } catch (err) {
        errEl.textContent = err.message;
      }
    };
  }

  // ==================== SETTINGS MODAL ====================
  function openSettingsModal() {
    const a = state.profile.audio_settings || {};
    const acc = state.profile.accessibility || {};
    document.getElementById("set-vol-master").value = a.master ?? 0.75;
    document.getElementById("set-vol-music").value = a.music ?? 0.55;
    document.getElementById("set-vol-sfx").value = a.sfx ?? 0.8;
    document.getElementById("set-muted").checked = !!a.muted;
    document.getElementById("set-high-contrast").checked = !!acc.highContrast;
    document.getElementById("set-reduced-motion").checked = !!acc.reducedMotion;
    document.getElementById("set-large-text").checked = !!acc.largeText;
    document.getElementById("set-visual-audio").checked = !!acc.visualAudio;
    document.getElementById("set-show-touch").checked = !!acc.showTouch;
    document.getElementById("modal-settings").classList.remove("hidden");
  }

  function bindSettingsModal() {
    document.getElementById("btn-settings-close").onclick = async () => {
      const audio_settings = {
        master: parseFloat(document.getElementById("set-vol-master").value),
        music: parseFloat(document.getElementById("set-vol-music").value),
        sfx: parseFloat(document.getElementById("set-vol-sfx").value),
        muted: document.getElementById("set-muted").checked,
      };
      const accessibility = {
        highContrast: document.getElementById("set-high-contrast").checked,
        reducedMotion: document.getElementById("set-reduced-motion").checked,
        largeText: document.getElementById("set-large-text").checked,
        visualAudio: document.getElementById("set-visual-audio").checked,
        showTouch: document.getElementById("set-show-touch").checked,
      };
      state = await API.updateProfile({ audio_settings, accessibility });
      applyUserSettings();
      document.getElementById("modal-settings").classList.add("hidden");
      showToast("Settings saved.");
    };
  }

  // ==================== GAME LAUNCH & FLOW ====================
  function launchChapter(lvlNum, checkpointSnap = null) {
    activeLevelNum = lvlNum;
    showScreen("screen-game");

    const tutEl = document.getElementById("tutorial-toast");
    if (lvlNum === 1 && !state.profile.tutorial_completed) {
      tutEl.classList.remove("hidden");
    } else {
      tutEl.classList.add("hidden");
    }

    GameEngine.startLevel(lvlNum, state, checkpointSnap);
  }

  function bindGameUI() {
    GameEngine.init(document.getElementById("game-canvas"), {
      onEscape: () => {
        if (!document.getElementById("modal-clue").classList.contains("hidden")) {
          document.getElementById("btn-clue-close").click();
          return;
        }
        if (!document.getElementById("modal-puzzle").classList.contains("hidden")) {
          return;
        }
        togglePause();
      },
      onToast: showToast,
      onSecretRevealed: (id) => {
        API.recordEvent({ event_type: "secret", level_number: activeLevelNum, detail: id }).catch(() => {});
      },
      onRecordEvent: (event_type, level_number, detail) => {
        API.recordEvent({ event_type, level_number, detail }).catch(() => {});
      },
      onOpenClue: (clue, onDone) => {
        document.getElementById("clue-modal-tag").textContent = "DISCOVERED CLUE";
        document.getElementById("clue-modal-title").textContent = clue.title;
        document.getElementById("clue-modal-body").textContent = clue.body;
        document.getElementById("modal-clue").classList.remove("hidden");
        document.getElementById("btn-clue-close").onclick = () => {
          document.getElementById("modal-clue").classList.add("hidden");
          onDone();
        };
      },
      onOpenChoice: (choice, onChoose) => {
        document.getElementById("choice-title").textContent = choice.title;
        document.getElementById("choice-desc").textContent = choice.description;
        const optsEl = document.getElementById("choice-options");
        optsEl.innerHTML = "";
        choice.options.forEach((opt) => {
          const b = document.createElement("button");
          b.className = "btn btn-secondary";
          b.textContent = opt.label;
          b.onclick = () => {
            document.getElementById("modal-choice").classList.add("hidden");
            onChoose(opt);
          };
          optsEl.appendChild(b);
        });
        document.getElementById("modal-choice").classList.remove("hidden");
      },
      onDefeat: (reason) => {
        API.recordEvent({ event_type: "death", level_number: activeLevelNum }).catch(() => {});
        showResultModal({
          tag: "FALLEN IN THE SHADOW",
          title: "Escape Failed",
          story: `${reason} Your lantern flickers out, yet the Forbidden World pulls you back to try again.`,
          metrics: [["Chapter", activeLevelNum], ["Difficulty", state.profile.difficulty]],
          unlocks: [],
          showNext: false,
        });
      },
      onLevelComplete: async (summary) => {
        // Level 7 offers multiple endings before submitting!
        if (summary.levelNumber === 7 && summary.finalEndings) {
          promptFinalEndingChoice(summary);
          return;
        }
        await finalizeLevelCompletion(summary, null);
      },
    });

    // Tutorial dismiss
    document.getElementById("btn-tut-dismiss").onclick = async () => {
      document.getElementById("tutorial-toast").classList.add("hidden");
      state = await API.updateProfile({ tutorial_completed: true });
    };

    // HUD buttons
    document.getElementById("btn-hud-pause").onclick = togglePause;
    document.getElementById("btn-hud-save").onclick = saveCheckpointNow;
    document.getElementById("btn-hud-journal").onclick = () => {
      const snap = GameEngine.exportSnapshot();
      const lvl = LEVELS_DATA[activeLevelNum];
      const readList = (lvl.clues || [])
        .filter((c) => (snap.cluesFound || []).includes(c.id))
        .map((c) => `• ${c.title}\n${c.body}`)
        .join("\n\n");
      GameEngine.setPaused(true);
      document.getElementById("clue-modal-tag").textContent = "INVESTIGATOR JOURNAL";
      document.getElementById("clue-modal-title").textContent = `Chapter ${activeLevelNum} Clues`;
      document.getElementById("clue-modal-body").textContent =
        readList || "No clues inspected in this chapter yet. Look for glowing scrolls [📜].";
      document.getElementById("modal-clue").classList.remove("hidden");
      document.getElementById("btn-clue-close").onclick = () => {
        document.getElementById("modal-clue").classList.add("hidden");
        GameEngine.setPaused(false);
      };
    };

    // Pause menu buttons
    document.getElementById("btn-pause-resume").onclick = togglePause;
    document.getElementById("btn-pause-save").onclick = async () => {
      await saveCheckpointNow();
      togglePause();
    };
    document.getElementById("btn-pause-restart").onclick = () => {
      document.getElementById("modal-pause").classList.add("hidden");
      launchChapter(activeLevelNum, null);
    };
    document.getElementById("btn-pause-settings").onclick = openSettingsModal;
    document.getElementById("btn-pause-hub").onclick = () => {
      document.getElementById("modal-pause").classList.add("hidden");
      GameEngine.stop();
      enterHub();
    };

    // Result modal buttons
    document.getElementById("btn-result-retry").onclick = () => {
      document.getElementById("modal-result").classList.add("hidden");
      launchChapter(activeLevelNum, null);
    };
    document.getElementById("btn-result-hub").onclick = () => {
      document.getElementById("modal-result").classList.add("hidden");
      enterHub();
    };
    document.getElementById("btn-result-next").onclick = () => {
      document.getElementById("modal-result").classList.add("hidden");
      launchChapter(Math.min(7, activeLevelNum + 1), null);
    };

    // Mobile Touch Controls
    document.querySelectorAll(".dpad-btn").forEach((btn) => {
      const dir = btn.dataset.dir;
      const start = (e) => { e.preventDefault(); GameEngine.setTouchDirection(dir, true); };
      const end = (e) => { e.preventDefault(); GameEngine.setTouchDirection(dir, false); };
      btn.addEventListener("touchstart", start, { passive: false });
      btn.addEventListener("touchend", end, { passive: false });
      btn.addEventListener("mousedown", start);
      btn.addEventListener("mouseup", end);
      btn.addEventListener("mouseleave", end);
    });
    document.getElementById("mobile-btn-interact").onclick = () => GameEngine.interactNearest();
    document.getElementById("mobile-btn-pulse").onclick = () => GameEngine.triggerShadowPulse();
  }

  function togglePause() {
    const modal = document.getElementById("modal-pause");
    const willPause = modal.classList.contains("hidden");
    modal.classList.toggle("hidden", !willPause);
    GameEngine.setPaused(willPause);
  }

  async function saveCheckpointNow() {
    const snap = GameEngine.exportSnapshot();
    try {
      const res = await API.saveProgress({
        current_level: activeLevelNum,
        checkpoint: snap,
        inventory: (snap.inventory || []).map((i) => i.id),
        clues: snap.cluesFound || [],
        choices: snap.choicesMade || {},
        collectibles: snap.collectiblesFound || [],
      });
      state = res.state;
      showToast("💾 Checkpoint saved to cloud!");
    } catch (err) {
      showToast(`Save failed: ${err.message}`);
    }
  }

  function promptFinalEndingChoice(summary) {
    document.getElementById("choice-title").textContent = "The Nexus of Destiny";
    document.getElementById("choice-desc").textContent =
      "With The Shadow Sovereign shattered, the Nexus awaits your final command. Every door you opened has led to this moment.";
    const optsEl = document.getElementById("choice-options");
    optsEl.innerHTML = "";

    const available = summary.finalEndings.filter(
      (end) => !end.requiresSecret || summary.secretMissionCompleted
    );

    available.forEach((end) => {
      const btn = document.createElement("button");
      btn.className = "btn btn-secondary";
      btn.style.textAlign = "left";
      btn.innerHTML = `<div><strong>${end.title}</strong><div class="muted" style="font-size:0.8rem;margin-top:3px;">${end.description}</div></div>`;
      btn.onclick = async () => {
        document.getElementById("modal-choice").classList.add("hidden");
        await finalizeLevelCompletion(summary, end);
      };
      optsEl.appendChild(btn);
    });

    document.getElementById("modal-choice").classList.remove("hidden");
  }

  async function finalizeLevelCompletion(summary, chosenEnding) {
    try {
      const res = await API.completeLevel({
        level_number: summary.levelNumber,
        completion_time_sec: summary.completionTimeSec,
        difficulty: state.profile.difficulty,
        puzzles_solved: summary.puzzlesSolved,
        clues_found: summary.cluesFound,
        collectibles_found: summary.collectiblesFound,
        secret_found: summary.secretFound,
        secret_mission_completed: summary.secretMissionCompleted,
        hits_taken: summary.hitsTaken,
        boss_defeated: summary.bossDefeated,
        ending_type: chosenEnding ? chosenEnding.title : null,
        choices: summary.choices,
      });

      state = res.state;
      await refreshLevels();

      const lvlMeta = LEVELS_DATA[summary.levelNumber];
      showResultModal({
        tag: chosenEnding ? "DESTINY FULFILLED" : "CHAPTER ESCAPED",
        title: chosenEnding ? chosenEnding.title : `Escaped ${lvlMeta.title}`,
        story: chosenEnding
          ? chosenEnding.description
          : `You broke free from ${lvlMeta.title} in ${summary.completionTimeSec}s!`,
        metrics: [
          ["Score", res.score],
          ["XP Earned", `+${res.xp_gained}`],
          ["Time", `${summary.completionTimeSec}s`],
          ["Hits Taken", summary.hitsTaken],
          ["Shards", summary.collectiblesFound.length],
          ...(res.is_personal_best ? [["Record", "NEW BEST!"]] : []),
        ],
        unlocks: res.unlocked_items || [],
        showNext: summary.levelNumber < 7,
      });
    } catch (err) {
      showToast(err.message);
      enterHub();
    }
  }

  function showResultModal({ tag, title, story, metrics, unlocks, showNext }) {
    document.getElementById("result-tag").textContent = tag;
    document.getElementById("result-title").textContent = title;
    document.getElementById("result-story").textContent = story;

    document.getElementById("result-metrics").innerHTML = metrics
      .map(
        ([lbl, val]) => `
        <div class="stat-tile glass-panel">
          <div class="val">${val}</div>
          <div class="lbl">${lbl}</div>
        </div>`
      )
      .join("");

    document.getElementById("result-unlocks").innerHTML = unlocks.length
      ? unlocks
          .map((u) => `<span class="unlock-chip">${u.icon || "🎁"} ${u.title}${u.xp ? ` (+${u.xp} XP)` : ""}</span>`)
          .join("")
      : `<span class="muted">Play faster or uncover hidden rooms to earn Mystery Reliquaries &amp; Badges!</span>`;

    document.getElementById("btn-result-next").classList.toggle("hidden", !showNext);
    document.getElementById("modal-result").classList.remove("hidden");
  }

  // ==================== BOOTSTRAP ====================
  async function boot() {
    initTitleParticles();
    bindAuth();
    bindHubNav();
    bindSettingsModal();
    bindGameUI();

    if (API.getToken()) {
      try {
        const me = await API.getMe();
        await onAuthenticated(me, false);
        return;
      } catch {
        API.setToken(null);
      }
    }
    showScreen("screen-auth");
  }

  window.addEventListener("DOMContentLoaded", boot);
})();
