// "idle": in the meeting, nobody talking, nothing to do. Calm, attentive, quietly content.
//   hold:  slow drift of head/smile/brows (incommensurate sines with seeded phases), breathing-synced antenna bulb
//          (glow rises on each in-breath, strength varies per breath), occasional looks around the room (eyes lead,
//          head follows: single glances, two-stop sweeps, eyes-only peeks), and now and then a "contented moment"
//          (smile swells, cheeks lift, sometimes with a slow cat-like blink pair). All timings drawn from c.rnd.
//   props: the radio-dial ears idly "tune" (a pointer drifts on each dial, nudged by where he looks), and a slow carrier
//          blip glides along the footer scope once per breath, with per-breath strength (some breaths skip). Both fade with w.
//   entry: a small settling exhale (head dips, smile warms) on arrival; first look-around waits a few seconds.
//   exit:  every offset is a continuous function of time and is multiplied by w by the rig; props fade with w.
CradleFace.defineState("idle", (() => {
  const TAU = Math.PI * 2, PER = 4.3, BR = TAU / PER;  // the rig's breathing period (face.js: sin(t * TAU / 4.3))
  const c01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), sm = (u) => ((u = c01(u)), u * u * (3 - 2 * u));
  const bump = (u) => (u <= 0 || u >= 1 ? 0 : Math.pow(Math.sin(Math.PI * u), 2));
  const hash = (n) => { let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
  // per-breath strength, interpolated across the breath so it never steps
  const breathAmp = (t, salt) => { const f = t / PER - 0.75, n = Math.floor(f), u = f - n, a = (k) => { const h = hash(k * 7 + salt); return h < 0.22 ? 0.15 : 0.45 + 0.55 * h; };
    return { n, u, a: a(n) + (a(n + 1) - a(n)) * sm((u - 0.7) / 0.3), a0: a(n) }; };
  const KEYS = ["px", "py", "turn", "hx", "tilt", "brow"];
  const zero = () => ({ px: 0, py: 0, turn: 0, hx: 0, tilt: 0, brow: 0 });

  function plan(m, c, t) { // queue of gaze stops, each {at, g:{...}}; ends back at the camera
    const r = c.rnd, s = r() < 0.5 ? -1 : 1, k = r(), q = [];
    const stop = (sd, amp, head, hold, brow) => ({ hold, g: { px: sd * amp, py: -0.06 + 0.22 * r(), turn: sd * head, hx: sd * head * 0.35,
      tilt: sd * (r() < 0.5 ? 0.035 : -0.02) * (head > 0.08 ? 1 : 0.3), brow } });
    if (k < 0.5) q.push(stop(s, 0.45 + 0.35 * r(), 0.1 + 0.2 * r(), 1.4 + 2.0 * r(), r() < 0.35 ? 0.18 : 0));
    else if (k < 0.72) { q.push(stop(s, 0.4 + 0.3 * r(), 0.08 + 0.14 * r(), 1.0 + 0.9 * r(), 0)); q.push(stop(-s, 0.45 + 0.3 * r(), 0.1 + 0.16 * r(), 1.1 + 1.2 * r(), r() < 0.3 ? 0.15 : 0)); }
    else q.push(stop(s, 0.5 + 0.3 * r(), 0.03, 0.7 + 0.8 * r(), 0));
    m.queue = q; m.stopEnd = t;
  }

  return {
    pose: { smile: 0.33, squintL: 0.1, squintR: 0.1, cheek: 0.2, browL: 0.05, browR: 0.05, glance: 0.35, glow: 0.2 },
    stiffness: { headX: 3, turn: 3.2, tilt: 3 },
    fade: 5,
    update(c) {
      const m = c.mem, t = c.t, dt = c.dt, r = c.rnd, act = c.state === "idle";
      if (!m.ph) { m.ph = [0, 1, 2, 3, 4, 5, 6].map(() => r() * TAU); m.cur = zero(); m.tgt = zero(); m.lt = t; m.queue = []; m.stopEnd = 0;
        m.nextLook = t + 2.5 + 3 * r(); m.nextJoy = t + 7 + 8 * r(); m.joyT = -99; m.enterT = -99; }
      if (t - m.lt > 1.5) { m.cur = zero(); m.tgt = zero(); m.queue = []; m.joyT = -99; } // long absence: start fresh
      m.lt = t;
      if (act && !m.act) { m.enterT = t; m.nextLook = Math.max(m.nextLook, t + 2 + 3.5 * r()); m.nextJoy = Math.max(m.nextJoy, t + 4 + 6 * r()); }
      m.act = act;
      const joyAge = t - m.joyT, joyOn = joyAge < 3.4;
      // gaze schedule (only while idle is the active state; otherwise drift home)
      if (!act) { m.queue = []; m.tgt = zero(); }
      else if (t >= m.stopEnd) {
        if (m.queue.length) { const s = m.queue.shift(); m.tgt = s.g; m.stopEnd = t + s.hold; if (!m.queue.length) m.nextLook = m.stopEnd + 0.01; }
        else if (m.tgt !== m.home) { m.tgt = m.home = zero(); m.stopEnd = 1e9; m.nextLook = t + 1.8 + 2.6 * r() + 8 * r() * r(); }
      }
      if (act && t >= m.nextLook && !m.queue.length && m.stopEnd >= 1e9) { if (joyOn) m.nextLook = t + 1.5; else { plan(m, c, t); m.stopEnd = t; } }
      if (act && t >= m.nextJoy) { if (m.stopEnd < 1e9) m.nextJoy = t + 1; else { m.joyT = t; m.joyBlink = r() < 0.6; m.joySide = r() < 0.5 ? -1 : 1; m.nextJoy = t + 10 + 14 * r(); } }
      // ease current towards target: eyes lead, head follows
      const ke = 1 - Math.exp(-9 * dt), kh = 1 - Math.exp(-2.4 * dt);
      for (const k of KEYS) m.cur[k] += (m.tgt[k] - m.cur[k]) * (k === "px" || k === "py" ? ke : kh);
      const g = m.cur, p = m.ph;
      // contented moment
      const ju = joyAge / 3.4, joy = joyOn ? sm(ju / 0.22) * (1 - sm((ju - 0.6) / 0.4)) : 0;
      const dip = (u) => sm(u / 0.22) * (1 - sm((u - 0.62) / 0.38)); // quick close, a held beat, unhurried open
      const sb = m.joyBlink && joyOn ? dip((joyAge - 0.5) / 0.65) + 0.9 * dip((joyAge - 1.35) / 0.6) : 0;
      // settling exhale on arrival
      const settle = bump((t - m.enterT) / 1.8);
      const b = Math.sin(t * BR), ba = breathAmp(t, 1).a;
      const lid = -sb - 0.03 * joy;
      return {
        headX: 0.035 * Math.sin(t * 0.23 + p[0]) + 0.02 * Math.sin(t * 0.61 + p[1]) + g.hx,
        headY: 0.03 * b + 0.07 * settle - 0.03 * joy,
        tilt: 0.016 * Math.sin(t * 0.17 + p[2]) + g.tilt + 0.045 * joy * (m.joySide || 1),
        turn: 0.03 * Math.sin(t * 0.29 + p[3]) + g.turn,
        pupilX: g.px, pupilY: g.py - 0.05 * joy,
        smile: 0.04 * Math.sin(t * 0.13 + p[4]) + 0.17 * joy + 0.06 * settle,
        squintL: 0.25 * joy + 0.5 * sb, squintR: 0.25 * joy + 0.5 * sb, cheek: 0.22 * joy,
        browL: 0.04 * Math.sin(t * 0.19 + p[5]) + g.brow + 0.08 * joy + 0.12 * sb, browR: 0.04 * Math.sin(t * 0.19 + p[5] + 0.4) + g.brow * 0.8 + 0.08 * joy + 0.12 * sb,
        lidL: lid, lidR: lid,
        glow: 0.16 * ba * (0.5 - 0.5 * b) + 0.1 * joy,
      };
    },
    _overlay_off(g, w, c) { // disabled: props that belonged to the old mascot
     // radio-dial ears idly "tuning": a bright pointer drifts on each dial's outer arc (head space)
      const m = c.mem; if (!m.ph) return;
      const S = c.style, t = c.t, p = m.ph, look = m.cur ? m.cur.px : 0;
      g.globalAlpha = Math.min(1, w * 1.2);
      for (const s of [-1, 1]) {
        const k = s < 0 ? 0 : 1, wob = 0.55 * Math.sin(t * (0.21 + 0.05 * k) + p[6] + 2 * k) + 0.3 * Math.sin(t * 0.47 + p[k]);
        const a = (s < 0 ? Math.PI : 0) + s * (wob + 0.5 * look * s) * w, ca = Math.cos(a), sa = Math.sin(a), x = s * 172, y = 8;
        S.ink(g, [x + ca * 23, y + sa * 23, x + ca * 41, y + sa * 41], 3, 7, { taper: 0, profile: (u) => 1 - 0.6 * u, color: S.pal.hot });
        S.fill(g, S.path().ell(x + ca * 45, y + sa * 45, 3.6, 3.6, 10).pts, S.pal.bright);
      }
    },
    screen(g, w, c) { // a slow carrier blip gliding along the footer scope, once per breath
      const { n, u } = breathAmp(c.t, 3), h = hash(n * 7 + 3); if (h < 0.22) return;
      const S = c.style, base = 616 - 26, x0 = 120, x1 = 640, cx = x0 + (x1 - x0) * sm(u), amp = 9 * w * (0.5 + 0.5 * h) * Math.sin(Math.PI * u);
      if (amp < 0.3) return;
      const p = S.path(), N = 44, half = 80;
      for (let i = 0; i <= N; i++) { const x = cx - half + (2 * half * i) / N, d = (x - cx) / 38, y = base - amp * Math.exp(-d * d) * Math.cos(d * 2.4);
        if (x < x0 || x > x1) continue; p.pts.length ? p.l(x, y) : p.m(x, y); }
      if (p.pts.length < 4) return;
      g.globalAlpha = Math.min(1, w); S.ink(g, p.pts, 1.2, 3.2, { taper: 0.8, color: S.pal.bright });
    },
  };
})());
