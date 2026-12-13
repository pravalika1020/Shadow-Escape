/**
 * Procedural Web Audio synthesizer for atmospheric music & responsive SFX.
 * Zero external copyrighted audio assets required; runs reliably offline.
 */
const SoundEngine = (() => {
  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let ambientTimer = null;
  let currentBiome = null;

  let settings = {
    master: 0.75,
    music: 0.55,
    sfx: 0.8,
    muted: false,
  };

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      musicGain = ctx.createGain();
      sfxGain = ctx.createGain();
      musicGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(ctx.destination);
      applySettings();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function applySettings() {
    if (!ctx) return;
    const now = ctx.currentTime;
    const m = settings.muted ? 0 : settings.master;
    masterGain.gain.setTargetAtTime(m, now, 0.04);
    musicGain.gain.setTargetAtTime(settings.music * 0.45, now, 0.08);
    sfxGain.gain.setTargetAtTime(settings.sfx, now, 0.04);
  }

  function setSettings(next) {
    settings = { ...settings, ...next };
    applySettings();
  }

  function getSettings() {
    return { ...settings };
  }

  function playTone(freq, duration = 0.16, type = "sine", vol = 0.25, slideTo = null, bus = "sfx") {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(bus === "music" ? musicGain : sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const BIOME_SCALES = {
    1: [110, 130.81, 146.83, 164.81, 196],       // Mansion (A minor gothic)
    2: [98, 116.54, 138.59, 146.83, 174.61],     // Hospital (eerie diminished)
    3: [87.31, 103.83, 130.81, 155.56, 196],     // Lab (cold synth)
    4: [110, 123.47, 146.83, 164.81, 220],       // Forest (misty modal)
    5: [92.5, 110, 138.59, 164.81, 207.65],      // Underground City (obsidian)
    6: [82.41, 98, 123.47, 146.83, 164.81],      // Castle (doom organ)
    7: [110, 138.59, 164.81, 207.65, 246.94],    // Nexus (astral)
    hub: [110, 130.81, 164.81, 196, 220],
  };

  function startAmbience(biomeKey = "hub") {
    currentBiome = biomeKey;
    stopAmbience();
    ensureContext();
    const scale = BIOME_SCALES[biomeKey] || BIOME_SCALES.hub;
    let step = 0;

    const tick = () => {
      if (!ctx || settings.muted) return;
      const note = scale[(step * 2 + (step % 3)) % scale.length];
      playTone(note, 2.4, biomeKey === 3 ? "triangle" : "sine", 0.12, note * 0.99, "music");
      if (step % 2 === 0) {
        playTone(note * 0.5, 3.1, "triangle", 0.09, null, "music");
      }
      step++;
    };
    tick();
    ambientTimer = setInterval(tick, 2200);
  }

  function stopAmbience() {
    if (ambientTimer) {
      clearInterval(ambientTimer);
      ambientTimer = null;
    }
  }

  return {
    ensureContext,
    setSettings,
    getSettings,
    startAmbience,
    stopAmbience,
    footstep: () => playTone(95 + Math.random() * 22, 0.06, "triangle", 0.08, 60),
    interact: () => playTone(520, 0.12, "sine", 0.2, 660),
    pickup: () => {
      playTone(587, 0.12, "triangle", 0.24, 880);
      setTimeout(() => playTone(880, 0.16, "sine", 0.22, 1174), 70);
    },
    doorOpen: () => {
      playTone(180, 0.28, "sawtooth", 0.14, 110);
      setTimeout(() => playTone(330, 0.22, "triangle", 0.18, 440), 110);
    },
    doorLocked: () => playTone(125, 0.18, "square", 0.16, 95),
    puzzleClick: () => playTone(440, 0.07, "triangle", 0.16, 510),
    puzzleSuccess: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
        setTimeout(() => playTone(f, 0.22, "triangle", 0.22), idx * 75)
      );
    },
    puzzleFail: () => {
      playTone(220, 0.2, "sawtooth", 0.18, 140);
      setTimeout(() => playTone(160, 0.24, "sawtooth", 0.18, 110), 120);
    },
    pulse: () => {
      playTone(280, 0.32, "sine", 0.26, 620);
      setTimeout(() => playTone(620, 0.28, "triangle", 0.18, 210), 90);
    },
    hit: () => playTone(140, 0.28, "sawtooth", 0.3, 55),
    alert: () => {
      playTone(620, 0.15, "square", 0.16, 480);
      setTimeout(() => playTone(620, 0.15, "square", 0.16, 480), 180);
    },
    bossRoar: () => {
      playTone(95, 0.6, "sawtooth", 0.28, 48);
      setTimeout(() => playTone(130, 0.5, "square", 0.18, 65), 140);
    },
    victory: () => {
      [440, 554.37, 659.25, 880].forEach((f, idx) =>
        setTimeout(() => playTone(f, 0.35, "triangle", 0.24), idx * 100)
      );
    },
    heartbeat: () => {
      playTone(62, 0.12, "sine", 0.25, 45);
      setTimeout(() => playTone(56, 0.14, "sine", 0.2, 40), 140);
    },
    playResonanceNote: (idx) => {
      const notes = [329.63, 392.0, 440.0, 523.25];
      playTone(notes[idx % notes.length], 0.28, "triangle", 0.25);
    },
  };
})();
