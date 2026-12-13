/**
 * Interactive Visual Puzzle Mini-Games for SHADOW ESCAPE
 * Archetypes:
 *  - cipher: Rotating combination dials / symbol wheels
 *  - conduit: Click-to-rotate power/mana conduit grid with live BFS flow
 *  - resonance: Watch & repeat musical/rune tone sequence
 *  - deduction: Slot matching based on discovered lore clues
 */
const PuzzleUI = (() => {
  const modal = () => document.getElementById("modal-puzzle");
  const titleEl = () => document.getElementById("puzzle-title");
  const descEl = () => document.getElementById("puzzle-desc");
  const stageEl = () => document.getElementById("puzzle-stage");
  const feedbackEl = () => document.getElementById("puzzle-feedback");

  let activeCleanup = null;

  function close() {
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    modal().classList.add("hidden");
  }

  function open(puzzleConfig, onSolved, onCancel) {
    titleEl().textContent = puzzleConfig.title;
    descEl().textContent = puzzleConfig.description;
    feedbackEl().textContent = "";
    stageEl().innerHTML = "";
    modal().classList.remove("hidden");

    const btnHint = document.getElementById("btn-puzzle-hint");
    const btnCancel = document.getElementById("btn-puzzle-cancel");

    btnHint.onclick = () => {
      SoundEngine.interact();
      feedbackEl().textContent = `💡 Hint: ${puzzleConfig.hint}`;
    };

    btnCancel.onclick = () => {
      close();
      if (onCancel) onCancel();
    };

    const succeed = () => {
      SoundEngine.puzzleSuccess();
      feedbackEl().textContent = "✓ Mechanism unlocked!";
      setTimeout(() => {
        close();
        onSolved();
      }, 480);
    };

    if (puzzleConfig.type === "cipher") {
      renderCipher(puzzleConfig, succeed);
    } else if (puzzleConfig.type === "conduit") {
      renderConduit(puzzleConfig, succeed);
    } else if (puzzleConfig.type === "resonance") {
      renderResonance(puzzleConfig, succeed);
    } else if (puzzleConfig.type === "deduction") {
      renderDeduction(puzzleConfig, succeed);
    }
  }

  // 1. CIPHER DIALS
  function renderCipher(cfg, onSuccess) {
    const symbols = cfg.symbols || ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
    const target = cfg.solution;
    const state = target.map(() => 0);

    const wrap = document.createElement("div");
    wrap.className = "cipher-dials";

    const valEls = [];
    target.forEach((_, idx) => {
      const col = document.createElement("div");
      col.className = "dial-col";

      const up = document.createElement("button");
      up.className = "btn btn-ghost btn-sm";
      up.textContent = "▲";

      const val = document.createElement("div");
      val.className = "dial-val";
      val.textContent = symbols[0];
      valEls.push(val);

      const down = document.createElement("button");
      down.className = "btn btn-ghost btn-sm";
      down.textContent = "▼";

      up.onclick = () => {
        SoundEngine.puzzleClick();
        state[idx] = (state[idx] + 1) % symbols.length;
        val.textContent = symbols[state[idx]];
      };
      down.onclick = () => {
        SoundEngine.puzzleClick();
        state[idx] = (state[idx] - 1 + symbols.length) % symbols.length;
        val.textContent = symbols[state[idx]];
      };

      col.append(up, val, down);
      wrap.appendChild(col);
    });

    const submit = document.createElement("button");
    submit.className = "btn btn-primary";
    submit.style.display = "block";
    submit.style.margin = "18px auto 0";
    submit.textContent = "Engage Lock";
    submit.onclick = () => {
      const current = state.map((i) => symbols[i]);
      if (current.every((v, idx) => String(v) === String(target[idx]))) {
        onSuccess();
      } else {
        SoundEngine.puzzleFail();
        feedbackEl().textContent = "✗ The tumblers resist. Check the clues you discovered.";
      }
    };

    stageEl().append(wrap, submit);
  }

  // 2. CONDUIT / CIRCUIT ROTATION GRID
  // Tile shapes define openings [Top, Right, Bottom, Left]
  const SHAPES = {
    straight: [1, 0, 1, 0],
    corner: [1, 1, 0, 0],
    tee: [1, 1, 0, 1],
    cross: [1, 1, 1, 1],
  };

  function rotateMask(mask, rot) {
    const out = [...mask];
    for (let r = 0; r < rot; r++) {
      out.unshift(out.pop());
    }
    return out;
  }

  function renderConduit(cfg, onSuccess) {
    const rows = cfg.grid.length;
    const cols = cfg.grid[0].length;
    const rots = cfg.grid.map((row) => row.map((cell) => cell.rot || 0));

    const gridEl = document.createElement("div");
    gridEl.className = "conduit-grid";
    gridEl.style.gridTemplateColumns = `repeat(${cols}, 66px)`;

    const tileEls = [];

    function evaluateFlow() {
      const powered = Array.from({ length: rows }, () => Array(cols).fill(false));
      const queue = [[cfg.source[0], cfg.source[1]]];
      powered[cfg.source[0]][cfg.source[1]] = true;

      const dirs = [
        [-1, 0, 0, 2], // up: my top(0) connects neighbor bottom(2)
        [0, 1, 1, 3],  // right: my right(1) connects neighbor left(3)
        [1, 0, 2, 0],  // down
        [0, -1, 3, 1], // left
      ];

      while (queue.length) {
        const [r, c] = queue.shift();
        const myMask = rotateMask(SHAPES[cfg.grid[r][c].shape], rots[r][c]);
        for (const [dr, dc, mySide, oppSide] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || powered[nr][nc]) continue;
          const nbMask = rotateMask(SHAPES[cfg.grid[nr][nc].shape], rots[nr][nc]);
          if (myMask[mySide] && nbMask[oppSide]) {
            powered[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          tileEls[r][c].classList.toggle("powered", powered[r][c]);
        }
      }

      if (powered[cfg.target[0]][cfg.target[1]]) {
        onSuccess();
      }
    }

    function drawPipeSvg(shape, isSource, isTarget) {
      const mask = SHAPES[shape];
      const lines = [];
      if (mask[0]) lines.push('<line x1="30" y1="30" x2="30" y2="0" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>');
      if (mask[1]) lines.push('<line x1="30" y1="30" x2="60" y2="30" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>');
      if (mask[2]) lines.push('<line x1="30" y1="30" x2="30" y2="60" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>');
      if (mask[3]) lines.push('<line x1="30" y1="30" x2="0" y2="30" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>');
      const nodeColor = isSource ? "#5ce1e6" : isTarget ? "#fbbf24" : "currentColor";
      return `<svg viewBox="0 0 60 60" width="54" height="54" style="color:#94a3b8">${lines.join("")}<circle cx="30" cy="30" r="${isSource || isTarget ? 9 : 5}" fill="${nodeColor}"/></svg>`;
    }

    for (let r = 0; r < rows; r++) {
      tileEls[r] = [];
      for (let c = 0; c < cols; c++) {
        const cell = cfg.grid[r][c];
        const isSource = r === cfg.source[0] && c === cfg.source[1];
        const isTarget = r === cfg.target[0] && c === cfg.target[1];
        const tile = document.createElement("button");
        tile.className = "conduit-tile";
        tile.innerHTML = drawPipeSvg(cell.shape, isSource, isTarget);
        tile.style.transform = `rotate(${rots[r][c] * 90}deg)`;
        tile.title = isSource ? "Power Source" : isTarget ? "Target Relay" : "Click to rotate";

        tile.onclick = () => {
          SoundEngine.puzzleClick();
          rots[r][c] = (rots[r][c] + 1) % 4;
          tile.style.transform = `rotate(${rots[r][c] * 90}deg)`;
          evaluateFlow();
        };

        tileEls[r][c] = tile;
        gridEl.appendChild(tile);
      }
    }

    const legend = document.createElement("p");
    legend.className = "muted";
    legend.style.textAlign = "center";
    legend.style.marginTop = "12px";
    legend.textContent = "Rotate tiles to route cyan power from the Source node to the Golden Relay.";

    stageEl().append(gridEl, legend);
    evaluateFlow();
  }

  // 3. RESONANCE MEMORY SEQUENCE
  function renderResonance(cfg, onSuccess) {
    const pads = cfg.pads || ["☾", "☀", "✦", "❖"];
    const sequence = cfg.sequence || [0, 2, 1, 3];
    let playerInput = [];
    let isPlayingBack = false;
    let cancelled = false;

    activeCleanup = () => { cancelled = true; };

    const grid = document.createElement("div");
    grid.className = "resonance-pad-grid";
    const padBtns = [];

    pads.forEach((sym, idx) => {
      const btn = document.createElement("button");
      btn.className = "res-pad";
      btn.textContent = sym;
      btn.onclick = () => {
        if (isPlayingBack) return;
        flashPad(idx);
        playerInput.push(idx);
        const step = playerInput.length - 1;
        if (playerInput[step] !== sequence[step]) {
          SoundEngine.puzzleFail();
          feedbackEl().textContent = "✗ Wrong resonance! Watch the sequence again.";
          playerInput = [];
          setTimeout(() => { if (!cancelled) playSequence(); }, 700);
          return;
        }
        if (playerInput.length === sequence.length) {
          onSuccess();
        }
      };
      padBtns.push(btn);
      grid.appendChild(btn);
    });

    function flashPad(idx) {
      SoundEngine.playResonanceNote(idx);
      padBtns[idx].classList.add("lit");
      setTimeout(() => padBtns[idx].classList.remove("lit"), 320);
    }

    function playSequence() {
      isPlayingBack = true;
      feedbackEl().textContent = "Listen and observe the sequence...";
      sequence.forEach((padIdx, i) => {
        setTimeout(() => {
          if (cancelled) return;
          flashPad(padIdx);
          if (i === sequence.length - 1) {
            setTimeout(() => {
              if (!cancelled) {
                isPlayingBack = false;
                feedbackEl().textContent = "Now repeat the exact sequence.";
              }
            }, 380);
          }
        }, 420 + i * 520);
      });
    }

    const replayBtn = document.createElement("button");
    replayBtn.className = "btn btn-ghost btn-sm";
    replayBtn.style.display = "block";
    replayBtn.style.margin = "14px auto 0";
    replayBtn.textContent = "Replay Sequence";
    replayBtn.onclick = () => { if (!isPlayingBack) playSequence(); };

    stageEl().append(grid, replayBtn);
    playSequence();
  }

  // 4. ALCHEMY / SYMBOL DEDUCTION
  function renderDeduction(cfg, onSuccess) {
    const options = cfg.options;
    const solution = cfg.solution;
    const chosen = solution.map(() => 0);

    const slotsWrap = document.createElement("div");
    slotsWrap.className = "alchemy-slots";

    solution.forEach((_, idx) => {
      const btn = document.createElement("button");
      btn.className = "btn btn-secondary";
      btn.style.minWidth = "135px";
      btn.style.padding = "14px";
      btn.textContent = `${cfg.slotLabels[idx]}: ${options[0]}`;
      btn.onclick = () => {
        SoundEngine.puzzleClick();
        chosen[idx] = (chosen[idx] + 1) % options.length;
        btn.textContent = `${cfg.slotLabels[idx]}: ${options[chosen[idx]]}`;
      };
      slotsWrap.appendChild(btn);
    });

    const verify = document.createElement("button");
    verify.className = "btn btn-primary";
    verify.style.display = "block";
    verify.style.margin = "18px auto 0";
    verify.textContent = "Confirm Formula";
    verify.onclick = () => {
      if (chosen.every((optIdx, i) => options[optIdx] === solution[i])) {
        onSuccess();
      } else {
        SoundEngine.puzzleFail();
        feedbackEl().textContent = "✗ Unstable reaction! Re-read your clues carefully.";
      }
    };

    stageEl().append(slotsWrap, verify);
  }

  return { open, close };
})();
