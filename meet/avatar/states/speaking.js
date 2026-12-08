// "speaking": automatic while our TTS plays (c.speak raw level, c.level smoothed envelope).
// Lips: a small viseme driver (A/E/I/O/U/closed/F) picks a mouth shape on every syllable onset found in the level
// envelope, low-passes it and scales it by the envelope, so the mouth changes shape instead of flapping and closes in
// pauses; the rig's own random lip sync is turned down (lipSync) while this state is active.
// Body language: stressed peaks give a brow lift + small head beat + antenna flare; each phrase (speech after a pause)
// gets its own slight tilt/turn; eyes hold camera contact with an occasional thinking glance in pauses or mid-phrase.
// Overlay: radio-wave arcs leave the antenna tip on syllables. Everything is integrated in c.mem and scaled by weight.
(function () {
  "use strict";
  // viseme: [open, jaw, width, round, teeth, smile]
  const VIS = [
    [0.92, 0.62, 1.04, 0.0, 0.75, 0.05], // A
    [0.5, 0.18, 1.2, 0.0, 1.0, 0.12],    // E
    [0.34, 0.06, 1.28, 0.0, 1.0, 0.2],   // I
    [0.66, 0.42, 0.92, 0.72, 0.35, -0.05], // O
    [0.3, 0.12, 0.82, 1.0, 0.1, -0.08],  // U
    [0.0, 0.0, 0.96, 0.0, 0.8, 0.02],    // M/B/P (lips meet)
    [0.12, 0.0, 1.06, 0.0, 1.0, -0.04],  // F/V (teeth on lip)
  ];
  // vowels on onsets (A E I O U), consonant closures (M, F) in the valleys between syllables
  const CUM = (() => { const p = [0.3, 0.23, 0.14, 0.2, 0.1, 0, 0]; let s = 0; return p.map((x) => (s += x)); })();
  const pick = (r, not) => { for (let k = 0; k < 4; k++) { const u = r() * CUM[CUM.length - 1]; let i = 0; while (CUM[i] < u) i++; if (i !== not) return i; } return 0; };
  const ease = (x, target, rate, dt) => x + (target - x) * (1 - Math.exp(-rate * dt));
  const WAVE_LIFE = 1.05;

  function init(m, c) {
    m.init = true; m.T = c.t; m.v = VIS[5].slice(); m.vi = 5; m.vT = VIS[5]; m.lastVis = -9;
    m.slow = 0; m.prev = 0; m.valley = 0; m.peak = 0; m.armed = true; m.lastStress = -9; m.side = 1;
    m.eT = 0; m.e = 0; m.nod = 0; m.nodT = 0; m.kT = 0; m.k = 0; m.on = false;
    m.ph = [0, 0, 0, 0]; m.phT = [0, 0, 0, 0]; m.quiet = 0; m.inPhrase = false; m.glanced = false;
    m.gx = 0; m.gy = 0; m.gxT = 0; m.gyT = 0; m.gUntil = -1; m.nextGlance = c.t + 4 + c.rnd() * 4; m.think = 0; m.thinkT = 0;
    m.waves = []; m.lastWave = -9;
  }
  function newPhrase(m, c) {
    m.side = c.rnd() < 0.5 ? -1 : 1;
    // [tilt, turn, headX, brow asymmetry]
    m.phT = [m.side * (0.025 + 0.05 * c.rnd()), -m.side * (0.04 + 0.1 * c.rnd()), m.side * (0.03 + 0.07 * c.rnd()), (c.rnd() - 0.5) * 0.3];
  }

  CradleFace.defineState("speaking", {
    pose: { smile: 0.3, browL: 0.08, browR: 0.08, glance: 0.12, lipSync: 0.18, pupilSize: 1.06, cheek: 0.22, glow: 0.35, teeth: 0.8 },
    stiffness: { mouthOpen: 34, jaw: 26, mouthRound: 24, mouthWidth: 20, smile: 10, browL: 14, browR: 14, pupilX: 18, pupilY: 18 },
    fade: 6,
    update(c) {
      const m = c.mem;
      if (!m.init || c.t - m.T > 0.5) init(m, c);
      const dt = Math.max(0, Math.min(0.1, c.t - m.T)); m.T = c.t;
      const L = c.level, active = c.state === "speaking";
      // entry kick: a small "inhale" lift when this state takes over
      if (active && !m.on) { m.on = true; m.kT = 1; newPhrase(m, c); m.inPhrase = true; }
      if (!active) m.on = false;
      m.kT *= Math.exp(-dt * 2.6); m.k = ease(m.k, m.kT, 9, dt);
      // envelopes and syllable onsets
      m.slow = ease(m.slow, L, 2.2, dt);
      const rising = L > m.prev; m.prev = L;
      if (m.armed) {
        m.valley = Math.min(m.valley, L);
        if (rising && L - m.valley > 0.07 && L > 0.08) {
          m.armed = false; m.peak = L;
          m.vi = pick(c.rnd, m.vi); m.lastVis = c.t;
          if (L > 0.22 && c.t - m.lastWave > 0.14 && active) { m.waves.push({ t0: c.t, a: Math.min(1, 0.45 + L) }); m.lastWave = c.t; if (m.waves.length > 6) m.waves.shift(); }
        }
      } else {
        m.peak = Math.max(m.peak, L);
        if (m.peak - L > 0.05) { // past the peak: was it stressed?
          m.armed = true; m.valley = L;
          if (c.rnd() < 0.4) { m.vi = c.rnd() < 0.6 ? 5 : 6; m.lastVis = c.t; } // closing consonant in the dip
          if (m.peak > 0.38 && m.peak > m.slow * 1.18 + 0.06 && c.t - m.lastStress > 0.55) { m.lastStress = c.t; m.eT = Math.min(1, 0.55 + m.peak * 0.6); m.nodT = 1; }
        }
      }
      // long held vowel: drift to another open shape so it doesn't freeze
      if (L > 0.1 && c.t - m.lastVis > (m.vi >= 5 ? 0.12 : 0.32)) { m.vi = pick(c.rnd, m.vi); m.lastVis = c.t; }
      const vt = VIS[m.vi];
      for (let i = 0; i < 6; i++) m.v[i] = ease(m.v[i], vt[i], 26, dt);
      // pauses: phrase boundaries, thinking glances
      if (L < 0.05) m.quiet += dt; else { if (m.quiet > 0.3 && !m.inPhrase) newPhrase(m, c); m.quiet = 0; m.inPhrase = true; m.glanced = false; if (m.think > 0.01) { m.gxT = 0; m.gyT = 0; m.thinkT = 0; } }
      if (m.quiet > 0.3) m.inPhrase = false;
      if (m.quiet > 0.12 && !m.glanced) { m.glanced = true; if (c.rnd() < 0.55) { m.gxT = (c.rnd() < 0.5 ? -1 : 1) * (0.45 + 0.25 * c.rnd()); m.gyT = -0.35 - 0.25 * c.rnd(); m.thinkT = 1; m.gUntil = c.t + 1.1 + c.rnd() * 0.8; } }
      if (m.quiet > 0 && c.t > m.gUntil && m.thinkT > 0) { m.gxT = 0; m.gyT = 0; m.thinkT = 0; }
      if (L > 0.05 && c.t > m.nextGlance) { m.gxT = (c.rnd() < 0.5 ? -1 : 1) * (0.35 + 0.2 * c.rnd()); m.gyT = -0.15 - 0.2 * c.rnd(); m.gUntil = c.t + 0.45 + 0.35 * c.rnd(); m.nextGlance = c.t + 5 + c.rnd() * 5; }
      if (L > 0.05 && m.gxT && c.t > m.gUntil) { m.gxT = 0; m.gyT = 0; }
      m.gx = ease(m.gx, m.gxT, 9, dt); m.gy = ease(m.gy, m.gyT, 9, dt); m.think = ease(m.think, m.thinkT, 4, dt);
      for (let i = 0; i < 4; i++) m.ph[i] = ease(m.ph[i], m.phT[i], 2.2, dt);
      // stress envelope: quick rise, slow release; nod a touch faster
      m.eT *= Math.exp(-dt * 3.2); m.e = ease(m.e, m.eT, 16, dt);
      m.nodT *= Math.exp(-dt * 6); m.nod = ease(m.nod, m.nodT, 14, dt);
      // drop finished waves
      while (m.waves.length && c.t - m.waves[0].t0 > WAVE_LIFE) m.waves.shift();

      const a = Math.pow(Math.min(1, Math.max(0, (L - 0.03) * 2.4)), 0.75), a2 = Math.min(1, a * 1.6), v = m.v, e = m.e, k = m.k, ph = m.ph, th = m.think;
      const sideL = m.side < 0 ? 1 : 0.65, sideR = m.side < 0 ? 0.65 : 1;
      return {
        mouthOpen: v[0] * a, jaw: v[1] * a, mouthWidth: (v[2] - 1) * a2 - 0.05 * (1 - a2) - 0.08 * th, mouthRound: v[3] * a2, teeth: v[4] - 0.8,
        smile: v[5] * a2 + 0.08 * e - 0.12 * th, mouthShift: -0.18 * th * Math.sign(m.gx || 1),
        browL: 0.5 * e * sideL + 0.08 * a + ph[3] + 0.18 * k + 0.22 * th * (m.gx < 0 ? 1 : 0.3), browR: 0.5 * e * sideR + 0.08 * a - ph[3] + 0.18 * k + 0.22 * th * (m.gx > 0 ? 1 : 0.3),
        browTiltL: 0.15 * e - 0.1 * th, browTiltR: 0.15 * e - 0.1 * th,
        lidL: 0.08 * e + 0.06 * k, lidR: 0.08 * e + 0.06 * k,
        headY: 0.24 * m.nod - 0.12 * k - 0.1 * a + 0.05 * Math.sin(c.t * 2.3) * a - 0.08 * th,
        headX: ph[2] + 0.04 * Math.sin(c.t * 0.9),
        tilt: ph[0] + m.side * 0.035 * m.nod + 0.02 * Math.sin(c.t * 1.7) + 0.05 * th * Math.sign(m.gx || 1),
        turn: ph[1] + 0.12 * m.gx,
        pupilX: m.gx - 0.5 * ph[1], pupilY: m.gy, glow: 0.45 * e + 0.25 * a,
      };
    },
    overlay(g, w, c) { // radio waves leaving the ear dials, outward into the clear space beside the head
      const m = c.mem; if (!m.waves || !m.waves.length) return;
      const S = c.style;
      for (const wv of m.waves) {
        const u = (c.t - wv.t0) / WAVE_LIFE; if (u < 0 || u >= 1) continue;
        const r = 50 + 135 * Math.pow(u, 0.7), al = w * wv.a * Math.min(1, u * 12) * Math.pow(1 - u, 1.3), th = 3 + 9 * (1 - u), sp = 0.62 - 0.22 * u;
        g.globalAlpha = Math.min(1, al);
        const col = u < 0.3 ? S.pal.hot : S.pal.bright;
        for (const s of [-1, 1]) { const a0 = s > 0 ? 0 : Math.PI; S.ink(g, S.path().arc(s * 172, 8, r, a0 - sp, a0 + sp, 12).pts, 1, th, { color: col }); }
      }
      g.globalAlpha = 1;
    },
  });
})();
