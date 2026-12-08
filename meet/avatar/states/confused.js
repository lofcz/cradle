// "confused": set by the host when the bot didn't understand or something failed. Puzzled but endearing, not distressed.
// Entry: a startled double-take (eyes pop, both brows up, head bobs back), then the asymmetry settles in: left brow
// stays high, right brow drops and worries, right eye squints, the head cocks, the mouth slides to one side, a shrug.
// A tangled "thought" scribble unwinds out of the head on the raised-brow side (trail of dots + looping coil + a stray
// orbiting dot) and the antenna sputters. Hold: eyes dart between the scribble, the viewer and around; every few seconds
// a beat (re-shrug, hard squint and lean in, a "reconsider" counter-tilt with the brows swapping emphasis, a double blink).
// Exit: every offset is filtered and scaled by the weight; the scribble shrinks back into the head as w falls.
(function () {
  const TAU = Math.PI * 2;
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  // 0 before 0; eases to 1 over rise, holds, eases back to 0 over fall
  const bump = (x, rise, hold, fall) => (x <= 0 ? 0 : x < rise ? sm(x / rise) : x < rise + hold ? 1 : 1 - sm((x - rise - hold) / fall));
  const LOOKS = [[-0.75, -0.65], [-0.6, -0.5], [0.55, 0.05], [0.0, 0.05], [-0.15, 0.3], [0.7, -0.35], [-0.8, 0.1]];
  const KEYS = ["browL", "browR", "browTiltL", "browTiltR", "lidL", "lidR", "squintL", "squintR", "pupilX", "pupilY", "headX", "headY", "tilt", "turn", "shrug", "smile", "mouthShift", "mouthWidth", "glow"];
  const FAST = { pupilX: 34, pupilY: 34, glow: 40 };

  // the tangle: a thread that leaves the temple (head-relative point A), wanders out and balls up into a loopy knot
  // centred at K. grow 0..1 draws it on: thread first, then the knot. Returns flat points (screen space).
  function tangle(S, ax, ay, kx, ky, sc, t, grow) {
    const p = S.path(), NT = 22, NK = 110, tw = 0.9 * Math.sin(t * 1.3) + 0.35 * Math.sin(t * 0.47); // bounded twist: the coil winds and unwinds
    const tg = S.clamp01(grow / 0.3), kg = S.clamp01((grow - 0.3) / 0.7);
    // thread: a gentle S from the temple to the knot's rim
    const ex = kx + 54 * sc, ey = ky + 40 * sc, nt = Math.max(1, Math.round(NT * tg));
    for (let i = 0; i <= nt; i++) { const u = i / NT, x = S.lerp(ax, ex, u), y = S.lerp(ay, ey, u) + Math.sin(u * Math.PI * 2 + t * 2.2) * 9 * Math.sin(u * Math.PI) * sc;
      i ? p.l(x, y) : p.m(x, y); }
    if (kg <= 0) return p.pts;
    // spiral: enters at the rim where the thread ends and winds inwards ~2.3 turns, slowly turning
    const nk = Math.max(1, Math.round(NK * kg)), a0 = Math.atan2(ey - ky, ex - kx), R0 = Math.hypot(ex - kx, ey - ky);
    for (let i = 1; i <= nk; i++) {
      const u = i / NK, a = a0 - u * TAU * 2.3 - tw * u * u, r = R0 * (1 - 0.9 * Math.pow(u, 0.85)) * (1 + 0.06 * Math.sin(t * 2.1 - u * 6) * u);
      p.l(kx + Math.cos(a) * r, ky + Math.sin(a) * r * 0.86);
    }
    return p.pts;
  }

  CradleFace.defineState("confused", {
    fade: 5,
    pose: { browL: 0.85, browTiltL: -0.3, browR: -0.5, browTiltR: 0.75, lidL: 1.1, lidR: 0.86, squintR: 0.45, squintL: 0.05,
      smile: -0.32, mouthShift: 0.55, mouthWidth: 0.6, tilt: 0.17, turn: -0.12, shrug: 0.3, headY: 0.05,
      pupilX: -0.3, pupilY: -0.3, glance: 0.1, glow: 0.18, lipSync: 0.85, cheek: 0.05 },
    stiffness: { glow: 26, tilt: 4, shrug: 7 },
    update(c) {
      const m = c.mem, t = c.t, dt = c.dt, on = c.state === "confused";
      if (!m.f || (!on && c.weight < 0.01)) { // (re)initialise while invisible
        m.f = {}; for (const k of KEYS) m.f[k] = 0;
        m.on = false; m.grow = 0; m.gx = 0; m.gy = 0; m.nextLook = 0; m.beat = null; m.nextBeat = 0; m.fl = 0; m.flT = 0; m.nextFl = 0; m.spt = -9; m.blinks = [];
      }
      if (on && !m.on) { m.on = true; m.t0 = t; m.nextLook = t + 0.55; m.nextBeat = t + 3 + c.rnd() * 1.5; m.spt = t + 0.25; m.blinks = [t + 0.62]; }
      if (!on) m.on = false;
      const age = m.on ? t - m.t0 : 99;
      if (m.on) m.grow = Math.min(1, m.grow + dt / 0.75 * (age > 0.2 ? 1 : 0));
      for (let i = m.blinks.length - 1; i >= 0; i--) if (t >= m.blinks[i]) { c.blink(); m.blinks.splice(i, 1); }
      const o = {};
      // entry: double-take, then shrug
      const st = m.on ? bump(age, 0.1, 0.12, 0.45) : 0, sh = m.on ? bump(age - 0.3, 0.25, 0.35, 0.7) : 0;
      o.lidL = 0.22 * st; o.lidR = 0.4 * st; o.squintR = -0.45 * st; o.browR = 1.1 * st; o.browTiltR = -0.4 * st; o.headY = -0.35 * st; o.tilt = -0.12 * st;
      o.shrug = 0.6 * sh; o.browL = 0.1 * sh;
      // continuous life: slow head drift, lip chew
      o.tilt += 0.035 * Math.sin(t * 0.83) + 0.015 * Math.sin(t * 2.07 + 1);
      o.headX = 0.06 * Math.sin(t * 0.47 + 0.6);
      o.mouthShift = 0.13 * Math.sin(t * 1.55) * (0.6 + 0.4 * Math.sin(t * 0.37));
      o.smile = 0.06 * Math.sin(t * 1.1 + 2);
      o.mouthWidth = 0.05 * Math.sin(t * 1.55 + 1.2);
      // darting eyes (only while active; on exit the filter returns them to 0)
      if (m.on && t >= m.nextLook) {
        let k = Math.floor(c.rnd() * LOOKS.length); if (LOOKS[k][0] === m.gx) k = (k + 3) % LOOKS.length;
        m.gx = LOOKS[k][0]; m.gy = LOOKS[k][1]; m.nextLook = t + (c.rnd() < 0.35 ? 0.25 + c.rnd() * 0.2 : 0.7 + c.rnd() * 1.1);
      }
      o.pupilX = m.on ? m.gx + 0.3 : 0; o.pupilY = m.on ? m.gy + 0.3 : 0;
      // beats
      if (m.on && !m.beat && t >= m.nextBeat) {
        const r = c.rnd(), kind = r < 0.3 ? "shrug" : r < 0.6 ? "squint" : r < 0.85 ? "swap" : "blink";
        m.beat = { kind, t0: t, dur: kind === "swap" ? 1.7 : kind === "squint" ? 1.3 : 0.6 };
        if (kind === "blink") m.blinks.push(t + 0.05, t + 0.3); if (kind === "swap") m.blinks.push(t + 0.1);
        if (kind === "shrug" || kind === "swap") m.spt = t;
      }
      if (m.beat) {
        const b = m.beat, e = bump(t - b.t0, 0.3, b.dur, 0.5);
        if (b.kind === "shrug") { o.shrug += 0.55 * e; o.headY += -0.1 * e; o.browL += 0.1 * e; o.smile += -0.1 * e; }
        if (b.kind === "squint") { o.squintR += 0.4 * e; o.squintL += 0.3 * e; o.lidR += -0.15 * e; o.browR += -0.35 * e; o.headX += 0.22 * e; o.turn = 0.18 * e; o.headY += 0.15 * e; o.mouthWidth += -0.12 * e; }
        if (b.kind === "swap") { o.tilt += -0.26 * e; o.browL += -0.75 * e; o.browTiltL = 0.6 * e; o.browR += 1.2 * e; o.browTiltR += -0.9 * e; o.mouthShift += -0.9 * e; o.squintR += -0.4 * e; o.squintL += 0.35 * e; o.lidL = -0.15 * e; o.turn = 0.2 * e; }
        if (b.kind === "blink") { o.browL += 0.15 * e; o.lidL += 0.1 * e; o.lidR = (o.lidR || 0) + 0.1 * e; }
        if (t - b.t0 > b.dur + 0.85) { m.beat = null; m.nextBeat = t + 2.6 + c.rnd() * 3.4; }
      }
      // antenna sputter: bursts of flicker after entry and some beats, plus rare spontaneous ones
      if (m.on && t > m.spt + 2 && c.rnd() < dt * 0.12) m.spt = t;
      const burst = m.on ? bump(t - m.spt, 0.05, 0.6, 0.25) : 0;
      if (t >= m.nextFl) { m.flT = c.rnd() < 0.5 ? 1.0 : -0.15; m.nextFl = t + 0.04 + c.rnd() * 0.1; }
      o.glow = m.flT * burst;
      // filter everything: continuous output whatever the targets do
      const f = m.f;
      for (const k of KEYS) { const tg = o[k] || 0, r = FAST[k] || 12; f[k] += (tg - f[k]) * (1 - Math.exp(-r * dt)); }
      return f;
    },
    screen(g, w, c) {
      const S = c.style, P = S.pal, m = c.mem, t = c.t, hx = c.head.x, hy = c.head.y, rot = c.head.rot;
      const k = S.smooth(w), grow = S.smooth(m.grow || 0) * S.smooth(w * 1.25); if (grow <= 0.002) return; // on exit the line reels back into the head
      // anchor on the head's upper-left temple (follows tilt), knot floats out on the raised-brow side
      const lx = -150, ly = -130, ax = hx + lx * Math.cos(rot) - ly * Math.sin(rot), ay = hy + lx * Math.sin(rot) + ly * Math.cos(rot);
      const out = k * (0.3 + 0.7 * grow), sc = 0.35 + 0.65 * k;
      const kx = S.lerp(ax + 10, Math.min(hx - 250, ax - 70), out) + 4 * Math.sin(t * 0.7), ky = S.lerp(ay, Math.max(hy - 112, 156), out) + 5 * Math.sin(t * 1.1 + 1);
      g.globalAlpha = Math.min(1, w * 2);
      const pts = tangle(S, ax, ay, kx, ky, sc, t, grow);
      S.ink(g, pts, 3, 10, { taper: 0.3 });
      const n = pts.length; S.fill(g, S.path().ell(pts[n - 2], pts[n - 1], 6.5 * sc, 6.5 * sc, 12).pts, P.hot);
      // a couple of puzzled sparks blinking around the knot
      for (let i = 0; i < 2; i++) { const ph = t * 1.3 + i * 2.1, a = S.smooth(Math.sin(ph) * 2 - 0.6) * S.smooth((grow - 0.7) / 0.3);
        if (a > 0.02) { g.globalAlpha = Math.min(1, w * 2) * a; S.spark(g, kx + (i ? 64 : -58) * sc, ky + (i ? -44 : 30) * sc, 11 * sc, P.bright); } }
    },
  });
})();
