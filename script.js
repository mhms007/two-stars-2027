(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches; // phones: lighter effects
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[Math.random() * arr.length | 0];
  const mtof = m => 440 * 2 ** ((m - 69) / 12);
  const vibrate = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (_) {} };
  const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

  /* ======================================================================
     1. Names and message (also carried inside the link)
     ====================================================================== */
  const DEFAULTS = {
    a: "Mohammed Soojath", b: "Nustha Begum",
    msg: "Another year is ending, and you are still my favourite part of it. In 2027 I want more slow mornings, silly arguments about dinner, and your hand finding mine without looking. Wherever the year takes us, let's go there together. Happy New Year, my love."
  };
  const params = new URLSearchParams(location.hash.slice(1));
  const state = {
    a: (params.get("a") || DEFAULTS.a).slice(0, 18),
    b: (params.get("b") || DEFAULTS.b).slice(0, 18),
    msg: (params.get("msg") || DEFAULTS.msg).slice(0, 420)
  };
  const initial = s => (Array.from(s.trim())[0] || "").toUpperCase();

  /* ======================================================================
     2. Sound: everything is synthesised, no audio files
     ====================================================================== */
  const Sound = (() => {
    let ac = null, master, dry, verb, padBus, padFilter, noiseBuf = null, silentEl = null;
    const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    // iPhones mute Web Audio when the ring/silent switch is off. Playing a silent
    // media element (and asking for a "playback" session) lets the music through.
    function silentLoop() {
      if (silentEl) return silentEl;
      const n = 4000, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
      const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      str(0, "RIFF"); v.setUint32(4, 36 + n, true); str(8, "WAVE"); str(12, "fmt ");
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
      str(36, "data"); v.setUint32(40, n, true);
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
      silentEl = new Audio(URL.createObjectURL(new Blob([buf], { type: "audio/wav" })));
      silentEl.loop = true; silentEl.setAttribute("playsinline", "");
      return silentEl;
    }
    function unlockIOS(play) {
      if (!iOS) return;
      try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (_) {}
      const el = silentLoop();
      if (play) { const p = el.play(); if (p && p.catch) p.catch(() => {}); } else el.pause();
    }
    // a phone call, lock screen or app switch can leave the context "interrupted"
    const wake = () => { if (on && ac && ac.state !== "running") { ac.resume(); unlockIOS(true); } };
    addEventListener("pointerdown", wake, true);
    addEventListener("touchend", wake, true);
    let on = false, padTimer = 0, twinkleTimer = 0, chordIx = 0;
    const CHORDS = [[48, 55, 64, 67, 71], [45, 52, 60, 64, 71], [41, 53, 57, 60, 64], [43, 50, 57, 62, 67]];
    const SPARKLE = [72, 74, 76, 79, 81, 84, 86, 88];
    const live = () => on && ac && !document.hidden;

    function init() {
      if (ac) return true;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ac = new AC();
      master = ac.createGain(); master.gain.value = .85;
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 4;
      master.connect(comp); comp.connect(ac.destination);
      dry = ac.createGain(); dry.connect(master);
      verb = ac.createConvolver(); verb.buffer = impulse(3.6);
      const wet = ac.createGain(); wet.gain.value = .5;
      verb.connect(wet); wet.connect(master);
      padFilter = ac.createBiquadFilter();
      padFilter.type = "lowpass"; padFilter.frequency.value = 760; padFilter.Q.value = .5;
      padBus = ac.createGain(); padBus.gain.value = 0;
      padFilter.connect(padBus); out(padBus, .9);
      return true;
    }
    function impulse(sec) {
      const len = ac.sampleRate * sec | 0, b = ac.createBuffer(2, len, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8);
      }
      return b;
    }
    function out(node, send = .6) {
      node.connect(dry);
      const s = ac.createGain(); s.gain.value = send;
      node.connect(s); s.connect(verb);
    }
    function env(t, vol, attack, decay) {
      const g = ac.createGain();
      g.gain.setValueAtTime(.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(vol, .0002), t + attack);
      g.gain.exponentialRampToValueAtTime(.0001, t + attack + decay);
      return g;
    }
    function noise() {
      if (!noiseBuf) {
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const s = ac.createBufferSource(); s.buffer = noiseBuf; return s;
    }
    function bell(freq, delay = 0, vol = .12) {
      if (!live()) return;
      const t = ac.currentTime + delay, g = env(t, vol, .006, 2.6);
      [[1, 1], [2.76, .28], [5.4, .09]].forEach(([r, a]) => {
        const o = ac.createOscillator(), og = ac.createGain();
        o.frequency.value = freq * r; og.gain.value = a;
        o.connect(og); og.connect(g); o.start(t); o.stop(t + 2.8);
      });
      out(g, .75);
    }
    function boom(vol = .4, delay = 0) {
      if (!live()) return;
      const t = ac.currentTime + delay, src = noise(), f = ac.createBiquadFilter(), g = env(t, vol, .004, 1.5);
      f.type = "lowpass";
      f.frequency.setValueAtTime(1000, t); f.frequency.exponentialRampToValueAtTime(60, t + .9);
      src.connect(f); f.connect(g); out(g, .55);
      src.start(t, Math.random()); src.stop(t + 1.7);
    }
    function crackle(n = 8, delay = 0) {
      if (!live()) return;
      for (let i = 0; i < n; i++) {
        const t = ac.currentTime + delay + Math.random() * .7, src = noise(), f = ac.createBiquadFilter(), g = env(t, .07, .002, .05);
        f.type = "highpass"; f.frequency.value = 3200;
        src.connect(f); f.connect(g); out(g, .3);
        src.start(t, Math.random()); src.stop(t + .09);
      }
    }
    function whoosh(dur = 1) {
      if (!live()) return;
      const t = ac.currentTime, src = noise(), f = ac.createBiquadFilter(), g = env(t, .04, .12, dur);
      f.type = "bandpass"; f.Q.value = 5;
      f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(2800, t + dur);
      src.connect(f); f.connect(g); out(g, .3);
      src.start(t, Math.random()); src.stop(t + dur + .2);
    }
    function heartbeat(vol = .45) {
      if (!live()) return;
      [0, .19].forEach((d, i) => {
        const t = ac.currentTime + d, o = ac.createOscillator(), g = env(t, vol * (i ? .65 : 1), .01, .28);
        o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(40, t + .22);
        o.connect(g); g.connect(dry); o.start(t); o.stop(t + .35);
      });
    }
    function chord() {
      if (!live()) return;
      const t = ac.currentTime, notes = CHORDS[chordIx++ % CHORDS.length];
      notes.forEach(m => [-7, 7].forEach(cents => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = "sawtooth"; o.frequency.value = mtof(m); o.detune.value = cents;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(.022, t + 3);
        g.gain.setValueAtTime(.022, t + 8);
        g.gain.linearRampToValueAtTime(0, t + 11.5);
        o.connect(g); g.connect(padFilter); o.start(t); o.stop(t + 11.6);
      }));
    }
    function twinkle() {
      bell(mtof(pick(SPARKLE)), 0, .03);
      twinkleTimer = setTimeout(twinkle, rand(1800, 4500));
    }
    function set(v) {
      unlockIOS(v);
      if (!init()) return false;
      on = v;
      if (ac.state !== "running") ac.resume();
      const t = ac.currentTime;
      padBus.gain.cancelScheduledValues(t);
      padBus.gain.setTargetAtTime(v ? .5 : 0, t, v ? 1.4 : .25);
      clearInterval(padTimer); clearTimeout(twinkleTimer);
      if (v) { chord(); padTimer = setInterval(chord, 8000); twinkleTimer = setTimeout(twinkle, 2600); }
      return true;
    }
    document.addEventListener("visibilitychange", () => {
      if (!ac) return;
      if (document.hidden) { ac.suspend(); if (silentEl) silentEl.pause(); }
      else if (on) { ac.resume(); unlockIOS(true); }
    });
    return { set, bell, boom, crackle, whoosh, heartbeat, get on() { return on; } };
  })();

  function setSound(v) {
    if (!Sound.set(v)) { $("soundBtn").hidden = true; return; }
    $("soundBtn").setAttribute("aria-pressed", String(v));
    $("soundLabel").textContent = v ? "Music on" : "Music off";
  }
  $("soundBtn").addEventListener("click", () => {
    setSound(!Sound.on);
    Sound.bell(659, 0, .1); Sound.bell(988, .15, .08);
  });

  /* ======================================================================
     3. The sky: stars, meteors, rockets and particles on one canvas
     ====================================================================== */
  const canvas = $("sky"), ctx = canvas.getContext("2d");
  const PAL = { rose: "#ff6f91", teal: "#63e6d8", gold: "#ffd27a", moon: "#f4f0ff", lilac: "#b79cff", peach: "#ffb38a" };
  const COLORS = Object.values(PAL);
  let W = 0, H = 0;

  const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
  const sprites = new Map();
  function sprite(color) {
    let s = sprites.get(color);
    if (s) return s;
    s = document.createElement("canvas"); s.width = s.height = 64;
    const c = s.getContext("2d"), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "#ffffff"); g.addColorStop(.16, color);
    g.addColorStop(.42, hexA(color, .3)); g.addColorStop(1, hexA(color, 0));
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    sprites.set(color, s);
    return s;
  }
  function glow(x, y, r, color, a = 1) {
    if (a <= 0) return;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(sprite(color), x - r, y - r, r * 2, r * 2);
  }

  let stars = [], meteors = [], nextMeteor = 2500;
  function makeStars() {
    const n = Math.min(340, W * H / 3600 | 0);
    stars = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: Math.random() * H, r: Math.random() ** 2 * 1.5 + .25,
      p: Math.random() * TAU, z: pick([.15, .35, .7]),
      c: Math.random() < .12 ? pick([PAL.gold, PAL.teal, PAL.rose]) : PAL.moon
    }));
  }

  const parts = [], rockets = [], rings = [];
  const MAX = coarse ? 1600 : 3200;
  function spark(o) {
    if (reduced || parts.length >= MAX) return;
    parts.push(Object.assign({ vx: 0, vy: 0, life: 1, decay: .012, size: 2.4, drag: .985, grav: .045, c: PAL.gold, flick: false, crackle: false }, o));
  }

  const TYPES = ["peony", "ring", "heart", "willow", "twin", "crackle", "palm"];
  function explode(x, y, type, color, power = 1) {
    if (reduced) return;
    type = type || pick(TYPES); color = color || pick(COLORS);
    const s = Math.max(.6, Math.min(1.3, Math.min(W, H) / 700)) * power;
    const n = (type === "willow" ? 110 : 90) * Math.min(power, 1.4) * (coarse ? .65 : 1) | 0;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rand(-.05, .05);
      let vx, vy, c = color, o = {};
      if (type === "ring") { vx = Math.cos(a) * 4.2; vy = Math.sin(a) * 4.2 * .55; o.decay = .014; }
      else if (type === "heart") {
        vx = 16 * Math.sin(a) ** 3 / 16 * 4.4;
        vy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16 * 4.4;
        c = i % 2 ? PAL.rose : "#ffa3b8"; o = { decay: .011, grav: .02 };
      } else if (type === "willow") {
        const v = rand(1, 4.2); vx = Math.cos(a) * v; vy = Math.sin(a) * v;
        c = PAL.gold; o = { decay: .0055, drag: .97, grav: .03, size: 2, flick: true };
      } else if (type === "twin") {
        const v = rand(1.5, 5); vx = Math.cos(a) * v; vy = Math.sin(a) * v;
        c = i % 2 ? PAL.rose : PAL.teal;
      } else if (type === "palm") {
        const aa = (i % 8) / 8 * TAU + rand(-.07, .07), v = rand(2, 5.5);
        vx = Math.cos(aa) * v; vy = Math.sin(aa) * v; o = { decay: .009, size: 2.8 };
      } else if (type === "crackle") {
        const v = rand(1, 5); vx = Math.cos(a) * v; vy = Math.sin(a) * v;
        c = PAL.moon; o = { crackle: Math.random() < .5, decay: .016 };
      } else {
        const v = 5 * rand(.55, 1); vx = Math.cos(a) * v; vy = Math.sin(a) * v;
      }
      spark(Object.assign({ x, y, vx: vx * s, vy: vy * s, c }, o));
    }
    spark({ x, y, size: 34 * s, decay: .07, grav: 0, drag: 1, c: "#ffffff" });
    Sound.boom(rand(.25, .42) * Math.min(power, 1.3));
    if (type === "crackle" || type === "willow") Sound.crackle(9, .45);
  }

  function launch(tx, ty, type, color) {
    if (reduced || !W) return;
    tx = tx == null ? rand(W * .15, W * .85) : tx;
    ty = ty == null ? rand(H * .12, H * .42) : ty;
    const g = .06, x0 = tx + rand(-W * .05, W * .05), y0 = H + 10;
    const vy = -Math.sqrt(2 * g * Math.max(90, y0 - ty)), frames = -vy / g;
    rockets.push({ x: x0, y: y0, vx: (tx - x0) / frames, vy, g, type, color: color || pick(COLORS) });
    Sound.whoosh(Math.min(1.4, frames / 60));
  }

  /* ---------- the two stars ---------- */
  let phase = "idle", progress = 0, holding = false, angle = 0, swarm = [];
  let flash = 0, heroFade = 1, finaleUntil = 0, nextRocket = 0, nextBeat = 0;
  let px = 0, py = 0, tpx = 0, tpy = 0;
  // the scene lives in the empty stage between the headline and the hold button
  let stageCY = 0, stageH = 0;
  function measureStage() {
    const r = $("stage").getBoundingClientRect();
    stageCY = r.top + scrollY + r.height / 2;
    stageH = Math.max(160, r.height);
  }
  const centerY = () => stageCY || H * .5;
  const easeIO = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

  function heartPoints() {
    const size = Math.min(W * .85 / 32, stageH * .82 / 29), oy = centerY() - 2.5 * size;
    return Array.from({ length: 760 }, (_, i) => {
      const t = i / 760 * TAU, f = i % 3 ? 1 : Math.sqrt(Math.random());
      return {
        x: W / 2 + 16 * Math.sin(t) ** 3 * size * f,
        y: oy - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * size * f
      };
    });
  }
  function textPoints() {
    const off = document.createElement("canvas");
    off.width = W; off.height = H;
    const c = off.getContext("2d", { willReadFrequently: true });
    const fs = Math.min(W * .3, stageH * .85, 270);
    c.font = `${fs}px Gloock, Georgia, serif`;
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("2027", W / 2, centerY());
    const data = c.getImageData(0, 0, W, H).data, pts = [];
    const step = Math.max(3, Math.round(fs / 44));
    for (let y = 0; y < H; y += step)
      for (let x = 0; x < W; x += step)
        if (data[(y * W + x) * 4 + 3] > 128) pts.push({ x, y });
    return pts;
  }
  function aim(points) {
    for (let i = points.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [points[i], points[j]] = [points[j], points[i]]; }
    points = points.slice(0, coarse ? 750 : 1200);
    while (swarm.length < points.length)
      swarm.push({ x: W / 2, y: centerY(), vx: rand(-14, 14), vy: rand(-14, 14), c: pick(COLORS) });
    swarm.length = points.length;
    swarm.forEach((p, i) => { p.tx = points[i].x; p.ty = points[i].y; });
  }

  // the two stars circle one shared centre and spiral inward while you hold
  const trailA = [], trailB = [];
  const TRAIL = coarse ? 16 : 24;
  function drawCouple(now) {
    const e = easeIO(progress);
    // a wide screen gets a wide, tilted orbit; a tall phone gets a near-round one,
    // so the stars clearly go round instead of sliding in from the sides
    const ry = stageH * .33;                                     // room above the Hold button
    let far = Math.min(W * .34, 260);
    far = Math.min(far, H > W ? ry / .8 : ry / .42);             // portrait: nearly round; wide: tilted
    const tilt = Math.max(.4, Math.min(.9, ry / far));
    const d = far * (1 - e * .96), cy = centerY();
    const sc = Math.max(.6, Math.min(1, far / 200));            // glow size follows orbit size
    const pos = k => {
      const a = angle + k;
      return { x: W / 2 + Math.cos(a) * d, y: cy + Math.sin(a) * d * tilt, z: Math.sin(a) };
    };
    const A = pos(Math.PI), B = pos(0);

    // faint orbit ring, shrinking with the stars
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = (.14 + progress * .2) * heroFade;
    ctx.strokeStyle = PAL.gold; ctx.lineWidth = 1;
    ctx.setLineDash([2, 7]);
    ctx.beginPath(); ctx.ellipse(W / 2, cy, Math.max(1, d), Math.max(1, d * tilt), 0, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);

    // the thread between them, bowing gently as it turns
    const grad = ctx.createLinearGradient(A.x, A.y, B.x, B.y);
    grad.addColorStop(0, PAL.rose); grad.addColorStop(.5, PAL.gold); grad.addColorStop(1, PAL.teal);
    const bend = (1 - progress) * d * .25, nx = -(B.y - A.y), ny = B.x - A.x, nl = Math.hypot(nx, ny) || 1;
    ctx.globalAlpha = (.22 + progress * .7) * heroFade;
    ctx.strokeStyle = grad; ctx.lineWidth = 1 + progress * 2.5;
    ctx.beginPath(); ctx.moveTo(A.x, A.y);
    ctx.quadraticCurveTo(W / 2 + nx / nl * bend, cy + ny / nl * bend, B.x, B.y);
    ctx.stroke();

    // comet trails show which way they are turning
    const lastA = trailA[trailA.length - 1];
    if (lastA && Math.hypot(lastA.x - A.x, lastA.y - A.y) > 80) { trailA.length = 0; trailB.length = 0; }
    trailA.push({ x: A.x, y: A.y }); trailB.push({ x: B.x, y: B.y });
    if (trailA.length > TRAIL) { trailA.shift(); trailB.shift(); }
    ctx.globalCompositeOperation = "lighter";
    [[trailA, PAL.rose], [trailB, PAL.teal]].forEach(([t, c]) => {
      t.forEach((p, i) => {
        const f = i / t.length;
        glow(p.x, p.y, (4 + f * 14) * sc, c, f * .55 * heroFade);
      });
    });

    // the farther star is drawn first and a little smaller, for depth
    const pair = [[A, PAL.rose, 0], [B, PAL.teal, 1]].sort((p, q) => p[0].z - q[0].z);
    pair.forEach(([p, c, j]) => {
      const depth = 1 + p.z * .12 * (1 - progress);
      const pulse = (1 + Math.sin(now / 520 + j * Math.PI) * .07) * depth * sc;
      glow(p.x, p.y, (64 + progress * 56) * pulse, c, .85 * heroFade);
      glow(p.x, p.y, (18 + progress * 8) * depth * sc + 4, "#ffffff", .9 * heroFade);
      for (let m = 0; m < 3; m++) {
        const a = now / (900 + m * 300) + m * 2.1 + j;
        glow(p.x + Math.cos(a) * (30 + m * 12) * sc, p.y + Math.sin(a) * (14 + m * 6) * sc, 5, c, .7 * heroFade);
      }
    });
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = Math.max(0, 1 - progress * 1.4) * heroFade;
    ctx.fillStyle = PAL.moon; ctx.font = `500 ${coarse ? 12 : 14}px Figtree, sans-serif`; ctx.textAlign = "center";
    // names sit below a star in the upper half and above it in the lower half,
    // so they never run into the headline or the Hold button
    const ly = 34 + 18 * sc, base = ctx.globalAlpha;
    [[state.a, A], [state.b, B]].forEach(([name, p]) => {
      const t = Math.max(0, Math.min(1, (p.z + .1) / .6)), s = t * t * (3 - 2 * t); // smooth crossfade
      if (s < 1) { ctx.globalAlpha = base * (1 - s); ctx.fillText(name, p.x, p.y + ly); }
      if (s > 0) { ctx.globalAlpha = base * s; ctx.fillText(name, p.x, p.y - ly + 10); }
    });
  }

  /* ---------- the frame loop ---------- */
  let last = 0;
  function frame(now) {
    const dt = Math.min(now - last, 50) || 16.7; last = now;
    const k = dt / 16.7, sy = scrollY;
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    px += (tpx - px) * .04 * k; py += (tpy - py) * .04 * k;

    for (const s of stars) {
      const x = s.x + px * s.z * 22, y = ((s.y - sy * s.z * .25) % H + H) % H + py * s.z * 22;
      ctx.globalAlpha = reduced ? .75 : .3 + (Math.sin(now / 900 + s.p) + 1) * .33;
      ctx.fillStyle = s.c;
      ctx.beginPath(); ctx.arc(x, y, s.r, 0, TAU); ctx.fill();
    }

    if (!reduced && now > nextMeteor) {
      meteors.push({ x: rand(W * .2, W * 1.1), y: rand(-20, H * .35), vx: -rand(8, 13), vy: rand(3, 5.5), life: 1 });
      nextMeteor = now + rand(3500, 9000);
    }
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.x += m.vx * k; m.y += m.vy * k; m.life -= .012 * k;
      if (m.life <= 0) { meteors.splice(i, 1); continue; }
      const g = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 10, m.y - m.vy * 10);
      g.addColorStop(0, `rgba(255,255,255,${m.life})`); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = 1; ctx.strokeStyle = g; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - m.vx * 10, m.y - m.vy * 10); ctx.stroke();
    }

    heroFade = Math.max(0, 1 - sy / (H * .6));
    if (holding) progress = Math.min(1, progress + dt / HOLD_MS);
    else if (phase === "idle") progress = Math.max(0, progress - dt / 1200);
    if (progress >= 1 && phase === "idle") unite();
    $("ring").style.strokeDashoffset = 289 * (1 - progress);
    if (holding && now > nextBeat) {
      Sound.heartbeat(.3 + progress * .45); vibrate(12);
      nextBeat = now + 900 - progress * 540;
    }

    // steady orbit (about one turn in 9 s) that speeds into a spiral as you hold
    if (!reduced) angle += (.0007 + progress * progress * .0075) * dt;
    if (phase === "idle" && heroFade > 0) drawCouple(now);

    ctx.globalCompositeOperation = "lighter";
    if (heroFade > 0) swarm.forEach((p, i) => {
      if (reduced) { p.x = p.tx; p.y = p.ty; }
      else {
        p.vx = (p.vx + (p.tx - p.x) * .012 * k) * Math.pow(.88, k);
        p.vy = (p.vy + (p.ty - p.y) * .012 * k) * Math.pow(.88, k);
        p.x += p.vx * k; p.y += p.vy * k;
      }
      const beat = reduced ? 0 : Math.sin(now / 300 + i) * .8;
      glow(p.x, p.y, 4.4 + beat, p.c, heroFade);
    });

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.x += r.vx * k; r.y += r.vy * k; r.vy += r.g * k;
      spark({ x: r.x, y: r.y, vx: rand(-.3, .3), vy: rand(.4, 1.4), decay: .045, size: 1.8, grav: 0, c: PAL.peach });
      glow(r.x, r.y, 7, "#ffffff", 1);
      if (r.vy >= 0) { explode(r.x, r.y, r.type, r.color); rockets.splice(i, 1); }
    }

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i], dk = Math.pow(p.drag, k);
      p.vx *= dk; p.vy = p.vy * dk + p.grav * k;
      p.x += p.vx * k; p.y += p.vy * k; p.life -= p.decay * k;
      if (p.life <= 0) {
        if (p.crackle) for (let j = 0; j < 4; j++)
          spark({ x: p.x, y: p.y, vx: rand(-1.6, 1.6), vy: rand(-1.6, 1.6), decay: .08, size: 1.6, grav: 0, c: "#fff8e0" });
        parts[i] = parts[parts.length - 1]; parts.pop(); continue;
      }
      const a = p.flick ? p.life * rand(.4, 1) : p.life;
      glow(p.x, p.y, p.size * (.6 + p.life * .8) * 2, p.c, a);
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.r += 14 * k; r.life -= .018 * k;
      if (r.life <= 0) { rings.splice(i, 1); continue; }
      ctx.globalAlpha = r.life * .8; ctx.strokeStyle = PAL.gold; ctx.lineWidth = 2 + r.life * 4;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU); ctx.stroke();
    }

    const finale = now < finaleUntil;
    if (!reduced && now > nextRocket) {
      if (finale) { launch(); if (Math.random() < .45) launch(); nextRocket = now + rand(240, 560); }
      else if (phase === "year" && heroFade > .25) { launch(); nextRocket = now + rand(1000, 1800); }
    }

    if (flash > 0) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = flash; ctx.fillStyle = "#fff7e6"; ctx.fillRect(0, 0, W, H);
      flash = Math.max(0, flash - .03 * k);
    }

    if (cursorOn) {
      cx += (ctxX - cx) * .22 * k; cy += (ctxY - cy) * .22 * k;
      cursorEl.style.transform = `translate(${cx}px,${cy}px)`;
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    requestAnimationFrame(frame);
  }

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, coarse ? 1.75 : 2);
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeStars(); measureStage();
    if (phase !== "idle") aim(phase === "heart" ? heartPoints() : textPoints());
  }
  // re-measure when fonts load or the names change the headline's height
  new ResizeObserver(() => {
    const before = stageCY;
    measureStage();
    if (Math.abs(stageCY - before) > 4 && phase !== "idle") aim(phase === "heart" ? heartPoints() : textPoints());
  }).observe($("stage"));

  /* ======================================================================
     4. Hold to bring the two stars together
     ====================================================================== */
  const HOLD_MS = 2600;
  const btn = $("holdBtn");
  function start() {
    if (phase !== "idle") return;
    holding = true; btn.classList.add("on"); nextBeat = 0;
    $("hint").textContent = "Closer…";
  }
  function stop() {
    if (!holding) return;
    holding = false; btn.classList.remove("on");
    if (phase === "idle") $("hint").textContent = "Don't let go yet. Hold again.";
  }
  function unite() {
    phase = "heart"; holding = false; btn.classList.remove("on");
    flash = reduced ? 0 : .85;
    rings.push({ x: W / 2, y: centerY(), r: 0, life: 1 });
    explode(W / 2, centerY(), "twin", null, 1.35);
    aim(heartPoints());
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => Sound.bell(f, i * .12, .1));
    vibrate([60, 80, 140]);
    $("sub").textContent = "Together.";
    $("hint").textContent = "Two hearts, one orbit";
    setTimeout(() => {
      if (phase !== "heart") return;
      phase = "year"; aim(textPoints());
      $("sub").textContent = `Happy New Year, ${state.a} and ${state.b}.`;
      $("hint").textContent = "Tap the sky to send up fireworks";
      $("holdLabel").textContent = "Replay";
      launch(W * .25); launch(W * .75);
    }, 3800);
  }
  function reset() {
    phase = "idle"; progress = 0; swarm = []; trailA.length = 0; trailB.length = 0;
    $("sub").textContent = "Two stars, one sky. Bring them together to open your 2027.";
    $("hint").textContent = "Press and hold together";
    $("holdLabel").textContent = "Hold";
  }
  let pressedPhase = "idle";
  btn.addEventListener("pointerdown", e => {
    pressedPhase = phase;
    if (phase !== "idle") return;
    btn.setPointerCapture(e.pointerId); start();
  });
  ["pointerup", "pointercancel", "lostpointercapture", "blur"].forEach(t => btn.addEventListener(t, stop));
  // replay on release (a click never fires on touch because of the touchstart guard below)
  btn.addEventListener("pointerup", () => { if (phase === "year" && pressedPhase !== "idle") reset(); });
  // stop phones from treating a long press as text selection, a callout menu or a scroll
  btn.addEventListener("touchstart", e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  btn.addEventListener("contextmenu", e => e.preventDefault());
  btn.addEventListener("keydown", e => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) pressedPhase = phase;
    if (phase === "idle") start();
  });
  btn.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); stop(); if (phase === "year" && pressedPhase !== "idle") reset(); } });

  $("hero").addEventListener("pointerdown", e => {
    if (e.target.closest("button, a") || phase === "idle") return;
    launch(e.clientX, e.clientY);
    Sound.bell(880 + Math.random() * 440, 0, .05);
  });

  /* ======================================================================
     5. Cursor glow, pointer parallax and stardust trail
     ====================================================================== */
  const cursorEl = $("cursor");
  let cursorOn = false, cx = 0, cy = 0, ctxX = 0, ctxY = 0, moves = 0;
  addEventListener("pointermove", e => {
    tpx = e.clientX / (W || 1) * 2 - 1; tpy = e.clientY / (H || 1) * 2 - 1;
    if (!fine || reduced || e.pointerType !== "mouse") return;
    ctxX = e.clientX; ctxY = e.clientY;
    if (!cursorOn) { cursorOn = true; cx = ctxX; cy = ctxY; }
    cursorEl.classList.add("show");
    if (++moves % 2 === 0) spark({ x: e.clientX, y: e.clientY, vx: rand(-.4, .4), vy: rand(-.6, .2), decay: .03, size: 1.5, grav: -.005, c: pick(COLORS) });
  }, { passive: true });
  document.documentElement.addEventListener("mouseleave", () => cursorEl.classList.remove("show"));
  document.addEventListener("pointerover", e => cursorEl.classList.toggle("big", !!e.target.closest("button, a, input, textarea, .jar")));

  /* ======================================================================
     6. Names on the page
     ====================================================================== */
  function split(el, text) {
    el.textContent = "";
    const sr = document.createElement("span"); sr.className = "sr"; sr.textContent = text;
    const wrap = document.createElement("span"); wrap.setAttribute("aria-hidden", "true");
    let i = 0;
    text.split(/\s+/).filter(Boolean).forEach((w, wi) => {
      if (wi) wrap.appendChild(document.createTextNode(" "));
      const word = document.createElement("span"); word.className = "word";
      Array.from(w).forEach(ch => {
        const s = document.createElement("span"); s.className = "ch"; s.style.setProperty("--i", i++); s.textContent = ch;
        word.appendChild(s);
      });
      wrap.appendChild(word);
    });
    el.append(sr, wrap);
  }
  function applyNames() {
    $$("[data-a]").forEach(e => e.hasAttribute("data-split") ? split(e, state.a) : e.textContent = state.a);
    $$("[data-b]").forEach(e => e.hasAttribute("data-split") ? split(e, state.b) : e.textContent = state.b);
    $("sealText").textContent = `${initial(state.a)}&${initial(state.b)}`;
    $("waxText").textContent = initial(state.a);
  }
  function applyState() {
    applyNames();
    $("inA").value = state.a; $("inB").value = state.b; $("inMsg").value = state.msg;
    $("msgCount").textContent = `${state.msg.length} / 420`;
    if (letterSeen) typeLetter();
  }

  /* ======================================================================
     7. Intro envelope
     ====================================================================== */
  const intro = $("intro"), inertables = [$("main"), $("bar"), $("dots"), $("foot")];
  let opened = false;
  const setInert = v => inertables.forEach(el => { el.inert = v; });
  setInert(true);
  function openIntro(withSound) {
    if (opened) return;
    opened = true;
    if (withSound) setSound(true);
    $("envelope").classList.add("open");
    Sound.bell(784, .1, .09); Sound.bell(1175, .35, .07);
    setTimeout(() => {
      intro.classList.add("gone");
      document.body.classList.remove("locked");
      document.body.classList.add("ready");
      setInert(false);
      setTimeout(() => { if (opened) intro.hidden = true; }, 1200);
    }, reduced ? 50 : 1500);
  }
  function showIntro() {
    opened = false;
    document.body.classList.remove("ready");
    reset(); scrollTo({ top: 0, behavior: "auto" });
    intro.hidden = false;
    $("envelope").classList.remove("open");
    void intro.offsetWidth;
    intro.classList.remove("gone");
    document.body.classList.add("locked");
    setInert(true);
    $("openSound").focus({ preventScroll: true });
  }
  $("seal").addEventListener("click", () => openIntro(true));
  $("openSound").addEventListener("click", () => openIntro(true));
  $("openQuiet").addEventListener("click", () => openIntro(false));
  $("replay").addEventListener("click", showIntro);

  /* ======================================================================
     8. Scroll: reveals, chapter dots, progress line, in-page links
     ====================================================================== */
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { threshold: .12, rootMargin: "0px 0px -6% 0px" });
  $$(".reveal").forEach(el => io.observe(el));

  const dots = $$(".dots a");
  const secIO = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) dots.forEach(d => d.classList.toggle("on", d.getAttribute("href") === "#" + e.target.id));
  }), { rootMargin: "-45% 0px -45% 0px" });
  $$("main section").forEach(s => secIO.observe(s));

  let scrollQueued = false;
  addEventListener("scroll", () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      $("progress").style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
    });
  }, { passive: true });

  // the hash carries the names, so in-page links scroll instead of changing it
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const target = document.querySelector(a.getAttribute("href"));
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  });

  /* ======================================================================
     9. The letter types itself
     ====================================================================== */
  let typeTimer, letterSeen = false;
  const msgEl = $("message");
  function finishLetter() {
    clearInterval(typeTimer);
    msgEl.textContent = state.msg; msgEl.classList.remove("typing");
    $("skip").classList.add("done");
  }
  function typeLetter() {
    clearInterval(typeTimer);
    if (reduced) return finishLetter();
    const chars = Array.from(state.msg);
    let i = 0;
    msgEl.textContent = ""; msgEl.classList.add("typing"); $("skip").classList.remove("done");
    typeTimer = setInterval(() => {
      const ch = chars[i++];
      if (ch === undefined) return finishLetter();
      msgEl.textContent += ch;
    }, 26);
  }
  $("paper").addEventListener("click", finishLetter);
  new IntersectionObserver((entries, obs) => {
    if (entries[0].isIntersecting) { letterSeen = true; typeLetter(); obs.disconnect(); }
  }, { threshold: .35 }).observe($("paper"));

  /* ======================================================================
     10. Constellation: join ten stars into a heart
     ====================================================================== */
  const WORDS = ["Kindness", "Laughter", "Courage", "Patience", "Adventure", "Home", "Trust", "Wonder", "Comfort", "Forever"];
  // hand-picked points along the heart curve so both lobes stay round
  const CT = [0, .55, 1.1, 1.75, 2.45, Math.PI, TAU - 2.45, TAU - 1.75, TAU - 1.1, TAU - .55];
  const CPTS = WORDS.map((w, i) => {
    const t = CT[i];
    return {
      w,
      x: 50 + 16 * Math.sin(t) ** 3 * 2.55,
      y: 45 - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 2.3
    };
  });
  const NOTES = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
  const map = $("skyMap"), links = $("links");
  $("heartFill").setAttribute("points", CPTS.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" "));
  let cNext = 0;
  const cStars = CPTS.map((p, i) => {
    const b = document.createElement("button");
    const side = i === 1 ? " r" : i === 9 ? " l" : p.y < 30 ? " up" : "";
    b.type = "button"; b.className = "cstar" + (i === 0 ? " next" : "") + side;
    b.style.left = p.x + "%"; b.style.top = p.y + "%"; b.style.setProperty("--i", i);
    b.setAttribute("aria-label", `Star ${i + 1} of 10: ${p.w}`);
    const label = document.createElement("span"); label.textContent = p.w;
    b.appendChild(label);
    b.addEventListener("click", () => tapStar(i));
    map.appendChild(b);
    return b;
  });
  function addLink(p, q) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M${p.x} ${p.y}L${q.x} ${q.y}`);
    path.setAttribute("pathLength", "1");
    links.appendChild(path);
  }
  function tapStar(i) {
    if (map.classList.contains("done")) return;
    const b = cStars[i];
    if (i !== cNext) {
      if (b.classList.contains("on")) return;
      restart(b, "nope");
      $("cHint").textContent = "Follow the star with the glowing ring.";
      Sound.bell(196, 0, .03);
      return;
    }
    b.classList.add("on"); b.classList.remove("next");
    if (i > 0) addLink(CPTS[i - 1], CPTS[i]);
    Sound.bell(mtof(NOTES[i]), 0, .09);
    vibrate(10);
    cNext++;
    $("cHint").textContent = `${CPTS[i].w}. ${cNext} of 10.`;
    if (cNext === CPTS.length) { addLink(CPTS[i], CPTS[0]); setTimeout(completeConstellation, 700); }
    else cStars[cNext].classList.add("next");
  }
  function completeConstellation() {
    map.classList.add("done");
    $("cHint").textContent = "Every star I ever wished on was pointing to you.";
    $("cReset").hidden = false;
    const r = map.getBoundingClientRect();
    explode(r.left + r.width / 2, r.top + r.height * .5, "heart", null, 1.1);
    [72, 76, 79, 84].forEach((m, i) => Sound.bell(mtof(m), i * .14, .08));
    vibrate([30, 40, 80]);
  }
  $("cReset").addEventListener("click", () => {
    cNext = 0; links.textContent = ""; map.classList.remove("done");
    cStars.forEach((b, i) => { b.classList.remove("on", "nope"); b.classList.toggle("next", i === 0); });
    $("cHint").textContent = "Begin with the star that's breathing.";
    $("cReset").hidden = true;
  });

  /* ======================================================================
     11. Lanterns: twelve months, twelve promises
     ====================================================================== */
  const PROMISES = [
    ["Jan", "We start the year by choosing each other, again."],
    ["Feb", "I will say I love you on an ordinary Tuesday."],
    ["Mar", "We try one new thing neither of us is good at."],
    ["Apr", "When it rains, we take the long walk anyway."],
    ["May", "I will listen first and fix things second."],
    ["Jun", "We take a trip, even a tiny one."],
    ["Jul", "One whole evening with our phones asleep."],
    ["Aug", "I will keep laughing at your worst jokes."],
    ["Sep", "We cheer loudly for each other's dreams."],
    ["Oct", "No going to sleep as opponents."],
    ["Nov", "We thank each other for the small things."],
    ["Dec", "We look back, hold hands, and ask for one more year."]
  ];
  let lit = 0;
  // each promise pops up over the page, then fades away on its own (or on tap)
  const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const pop = $("pop");
  let popTimer = 0;
  function showPromise(idx, text, finale) {
    $("popMonth").textContent = `${FULL[idx]} · Promise ${idx + 1} of 12`;
    $("popText").textContent = text;
    $("popExtra").hidden = !finale;
    const dur = finale ? 7000 : 4500;
    pop.style.setProperty("--dur", dur + "ms");
    pop.classList.add("show");
    restart($("popCard"), "bump");
    restart($("popTimer"), "run");
    clearTimeout(popTimer);
    popTimer = setTimeout(hidePromise, dur);
  }
  function hidePromise() {
    clearTimeout(popTimer);
    pop.classList.remove("show");
  }
  pop.addEventListener("click", hidePromise);
  addEventListener("keydown", e => { if (e.key === "Escape" && pop.classList.contains("show")) hidePromise(); });

  PROMISES.forEach(([month, text], idx) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "lantern";
    b.setAttribute("aria-pressed", "false");
    b.setAttribute("aria-label", `${month}: light this lantern`);
    b.append(document.createElement("i"), month);
    b.addEventListener("click", () => {
      const r = b.querySelector("i").getBoundingClientRect();
      if (!b.classList.contains("lit")) {
        b.classList.add("lit"); b.setAttribute("aria-pressed", "true"); lit++;
        if (!reduced) {
          const fly = document.createElement("div");
          fly.className = "sky-lantern";
          fly.style.left = r.left + "px"; fly.style.top = r.top + "px";
          fly.addEventListener("animationend", () => fly.remove());
          document.body.appendChild(fly);
        }
        for (let j = 0; j < 26; j++) {
          const a = rand(0, TAU), v = rand(.5, 3);
          spark({ x: r.left + r.width / 2, y: r.top + r.height / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, decay: .02, size: 2, grav: .02, c: pick([PAL.gold, PAL.peach, PAL.rose]) });
        }
        $("meterFill").style.width = lit / 12 * 100 + "%";
        $("meterLabel").textContent = `${lit} of 12 lit`;
      }
      Sound.bell(mtof(NOTES[idx % 10] + (idx >= 10 ? 12 : 0)), 0, .09);
      let finale = false;
      if (lit === 12 && !b.dataset.done) {
        $$(".lantern").forEach(l => { l.dataset.done = "1"; });
        finale = true;
        for (let j = 0; j < 5; j++) setTimeout(() => launch(null, null, j === 2 ? "heart" : null), j * 260);
      }
      showPromise(idx, text, finale);
    });
    $("grid").appendChild(b);
  });

  /* ======================================================================
     12. Wish jar (kept on this device)
     ====================================================================== */
  const WKEY = "twostars-wishes-2027";
  let wishes = [];
  try { wishes = JSON.parse(localStorage.getItem(WKEY)) || []; } catch (_) { wishes = []; }
  if (!Array.isArray(wishes)) wishes = [];
  const seeded = i => { const x = Math.sin(i * 9301 + 49297) * 233280; return x - Math.floor(x); };
  const saveWishes = () => { try { localStorage.setItem(WKEY, JSON.stringify(wishes)); } catch (_) {} };
  function renderJar(fresh = -1) {
    const jar = $("jar");
    $$(".wstar", jar).forEach(n => n.remove());
    wishes.forEach((w, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "wstar" + (i === fresh ? " new" : "");
      b.style.left = 8 + seeded(i + 1) * 84 + "%";
      b.style.top = 10 + seeded(i + 101) * 66 + "%";
      b.style.setProperty("--s", (.7 + seeded(i + 51) * .6).toFixed(2));
      b.style.setProperty("--dl", (-seeded(i + 7) * 3).toFixed(2) + "s");
      b.setAttribute("aria-label", `Read wish ${i + 1}`);
      b.addEventListener("click", () => {
        $$(".wstar.sel", jar).forEach(n => n.classList.remove("sel"));
        b.classList.add("sel");
        $("wishRead").textContent = `“${w.t}”`;
        Sound.bell(mtof(84 + (i % 5) * 2), 0, .06);
      });
      jar.appendChild(b);
    });
    $("wishCount").textContent = wishes.length
      ? `${wishes.length} ${wishes.length === 1 ? "wish" : "wishes"} in our sky`
      : "No wishes yet. Make the first one.";
    $("clearWishes").hidden = !wishes.length;
  }
  $("wishForm").addEventListener("submit", e => {
    e.preventDefault();
    const t = $("wishIn").value.trim();
    if (!t) { $("wishIn").focus(); return; }
    wishes.push({ t: t.slice(0, 90), at: Date.now() });
    if (wishes.length > 40) wishes.shift();
    saveWishes(); $("wishIn").value = "";
    renderJar(wishes.length - 1);
    $("wishRead").textContent = "Sent. It's up there now, shining.";
    const r = $("jar").getBoundingClientRect();
    launch(r.left + r.width / 2 + rand(-80, 80), Math.max(40, r.top + 30), "peony", PAL.gold);
    [76, 81, 88].forEach((m, i) => Sound.bell(mtof(m), i * .1, .07));
  });
  let clearArmed = 0;
  $("clearWishes").addEventListener("click", () => {
    if (!clearArmed) {
      $("clearWishes").textContent = "Tap again to clear every wish";
      clearArmed = setTimeout(() => { clearArmed = 0; $("clearWishes").textContent = "Clear our wishes"; }, 3500);
      return;
    }
    clearTimeout(clearArmed); clearArmed = 0;
    wishes = []; saveWishes(); renderJar();
    $("clearWishes").textContent = "Clear our wishes";
    $("wishRead").textContent = "A clean sky, ready for new wishes.";
  });

  /* ======================================================================
     13. Countdown to local midnight, and the finale
     ====================================================================== */
  const TARGET = new Date(2027, 0, 1).getTime();
  const lastFrac = {};
  let autoStarted = false, finaleState = "off", finaleTimer = 0;
  function setOrb(id, val, max) {
    const b = $(id), f = $(id + "f"), txt = String(val).padStart(2, "0");
    if (b.textContent !== txt) { b.textContent = txt; restart(b, "tick"); }
    const frac = Math.min(1, val / max);
    f.style.transition = lastFrac[id] !== undefined && frac > lastFrac[id] + .3 ? "none" : "";
    f.style.strokeDashoffset = 283 * (1 - frac);
    lastFrac[id] = frac;
  }
  function tick() {
    const diff = TARGET - Date.now(), after = diff <= 0, left = Math.abs(diff) / 1000 | 0;
    $("countTitle").textContent = after ? "Our 2027, so far" : "Until our midnight";
    $("countSub").textContent = after
      ? "The year is here, and so are we. This is how long it has been ours."
      : "Keep this page open. When the clock reaches zero, it celebrates with you.";
    setOrb("d", left / 86400 | 0, after ? 365 : 31);
    setOrb("h", left % 86400 / 3600 | 0, 24);
    setOrb("m", left % 3600 / 60 | 0, 60);
    setOrb("s", left % 60, 60);
    if (!after && left <= 10 && left > 0 && !autoStarted && finaleState === "off" && opened) {
      autoStarted = true; runCountdown(left);
    }
  }

  const finaleEl = $("finale");
  function runCountdown(from = 10) {
    if (finaleState !== "off") return;
    finaleState = "count";
    finaleEl.hidden = false; finaleEl.classList.remove("celebrate");
    void finaleEl.offsetWidth;
    finaleEl.classList.add("show");
    document.body.classList.add("finale-on");
    setInert(true);
    $("finaleClose").focus({ preventScroll: true });
    let n = from;
    const step = () => {
      if (finaleState !== "count") return;
      if (n <= 0) return celebrate();
      const num = $("finaleNum");
      num.textContent = n; restart(num, "pop");
      Sound.heartbeat(.35 + (from - n) / from * .45);
      Sound.bell(n <= 3 ? 880 : 440, 0, .05);
      vibrate(30);
      n--; finaleTimer = setTimeout(step, 1000);
    };
    step();
  }
  function celebrate() {
    finaleState = "party";
    finaleEl.classList.add("celebrate"); $("finaleNum").textContent = "";
    flash = reduced ? 0 : .8;
    finaleUntil = performance.now() + 18000; nextRocket = 0;
    for (let i = 0; i < 6; i++) setTimeout(() => launch(null, null, i === 3 ? "heart" : null), i * 140);
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => Sound.bell(f, i * .1, .1));
    vibrate([100, 60, 100, 60, 300]);
  }
  function closeFinale() {
    clearTimeout(finaleTimer);
    finaleState = "off"; finaleUntil = 0;
    finaleEl.classList.remove("show");
    document.body.classList.remove("finale-on");
    setInert(false);
    setTimeout(() => { if (finaleState === "off") finaleEl.hidden = true; }, 800);
    $("previewBtn").focus({ preventScroll: true });
  }
  $("previewBtn").addEventListener("click", () => runCountdown(10));
  $("finaleClose").addEventListener("click", closeFinale);
  addEventListener("keydown", e => { if (e.key === "Escape" && finaleState !== "off") closeFinale(); });

  /* ======================================================================
     14. Make it yours
     ====================================================================== */
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    state.a = $("inA").value.trim() || DEFAULTS.a;
    state.b = $("inB").value.trim() || DEFAULTS.b;
    state.msg = $("inMsg").value.trim() || DEFAULTS.msg;
    history.replaceState(null, "", "#" + new URLSearchParams(state));
    applyState();
    $("status").textContent = "Wish updated. Scroll up to see it.";
    Sound.bell(784, 0, .07);
  });
  ["inA", "inB"].forEach(id => $(id).addEventListener("input", () => {
    state.a = $("inA").value.trim() || DEFAULTS.a;
    state.b = $("inB").value.trim() || DEFAULTS.b;
    applyNames();
  }));
  $("inMsg").addEventListener("input", () => { $("msgCount").textContent = `${$("inMsg").value.length} / 420`; });
  // in-app browsers (WhatsApp, Instagram…) often block the clipboard API
  function legacyCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(ta);
    ta.select(); ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) {}
    ta.remove();
    return ok;
  }
  $("copyBtn").addEventListener("click", async () => {
    $("form").requestSubmit();
    const url = location.href;
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch (_) { ok = legacyCopy(url); }
    $("status").textContent = ok ? "Link copied. Send it to someone you love." : `Press and hold to copy: ${url}`;
  });
  if (navigator.share) {
    $("shareBtn").hidden = false;
    $("shareBtn").addEventListener("click", async () => {
      $("form").requestSubmit();
      try { await navigator.share({ title: "Two Stars, One Sky · 2027", text: `A little New Year universe for ${state.b}`, url: location.href }); }
      catch (_) {}
    });
  }

  /* ======================================================================
     15. Start
     ====================================================================== */
  applyState(); renderJar(); tick(); setInterval(tick, 250);
  addEventListener("resize", () => { if (innerWidth !== W || Math.abs(innerHeight - H) > 120) resize(); });
  addEventListener("hashchange", () => location.reload());
  resize();
  requestAnimationFrame(t => { last = t; frame(t); });
})();
