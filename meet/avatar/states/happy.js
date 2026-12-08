// "happy" (set by the host on good news / success). Big Duchenne grin with crinkled eyes and lifted cheeks, a chuckling
// triple hop that settles, a retro halftone sunburst blooming behind the head, a ring of sparks bursting outward, and the
// antenna bulb flashing with little radio rings. After ~3 s it settles into a calm glow: a faint slowly turning sunburst,
// a few twinkles and an occasional contented nod. Everything is driven by the weight w and by continuous oscillators in
// c.mem, so entry, exit and interruptions never pop.
(function () {
  const TAU = Math.PI * 2;
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const easeOut = (u) => 1 - Math.pow(1 - clamp01(u), 3);
  const N_RAYS = 18, BURST = 9;

  // the sunburst: alternating long/short wedges, sliced into bands whose halftone thins outward (vector, ~3 pattern fills)
  const BANDS = [[0, 0.34, 0.875], [0.34, 0.66, 0.625], [0.66, 1, 0.375]]; // [u0, u1, tone level] along each ray
  const RAYS = []; for (let i = 0; i < N_RAYS; i++) { const long = i % 2 === 0; RAYS.push({ a: (i / N_RAYS) * TAU, R: long ? 430 : 330, hw: (long ? 0.08 : 0.055) * Math.PI }); }
  const R0 = 150;
  function sunburst(g, S, cx, cy, sc, spin) {
    const P = (r, a) => [cx + Math.cos(a) * r * sc, cy + Math.sin(a) * r * sc * 0.96];
    for (const [u0, u1, lv] of BANDS) {
      g.beginPath();
      for (const ray of RAYS) {
        const a = ray.a + spin, r0 = R0 + (ray.R - R0) * u0, r1 = R0 + (ray.R - R0) * u1, h0 = ray.hw * (1 - u0), h1 = ray.hw * (1 - u1);
        const p1 = P(r0, a - h0 * R0 / r0), p2 = P(r1, a - h1 * R0 / r1), p3 = P(r1, a + h1 * R0 / r1), p4 = P(r0, a + h0 * R0 / r0);
        g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.lineTo(p3[0], p3[1]); g.lineTo(p4[0], p4[1]); g.closePath();
      }
      g.fillStyle = S.tone(g, lv, S.pal.mid); g.fill();
    }
    g.beginPath();
    for (const ray of RAYS) { const a = ray.a + spin, p1 = P(R0, a - ray.hw), p2 = P(ray.R, a), p3 = P(R0, a + ray.hw); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.lineTo(p3[0], p3[1]); }
    g.strokeStyle = "#27a356"; g.lineWidth = 2.6; g.stroke();
  }

  CradleFace.defineState("happy", {
    pose: { smile: 1, squintL: 0.5, squintR: 0.5, lidL: 1, lidR: 1, browL: 0.42, browR: 0.42, browTiltL: 0.12, browTiltR: 0.12,
      cheek: 1, tilt: 0.05, mouthOpen: 0.3, jaw: 0.12, teeth: 1, mouthWidth: 1.12, pupilSize: 1.08, glow: 0.8, glance: 0.55 },
    stiffness: { headY: 26, tilt: 12, glow: 40, shrug: 14, mouthOpen: 24 },
    fade: 6,

    update(c) {
      const m = c.mem, dt = c.dt, on = c.state === "happy";
      if (m.y === undefined) Object.assign(m, { y: 0, v: 0, cel: 0, spin: 0, kicks: [], rings: [], parts: [], on: false, nextNod: 0, antA: 0, antV: 0, hx: 0 });
      if (on && !m.on) { // entry: schedule the chuckle hops, spawn the spark burst and the antenna rings
        const k = 1 - 0.6 * c.weight; // re-entry while still happy: a smaller flourish
        m.enter = c.t; m.kicks = [[c.t + 0.1, 10 * k], [c.t + 0.42, 7 * k], [c.t + 0.72, 4.6 * k]];
        for (const t0 of [c.t + 0.1, c.t + 0.43, c.t + 0.74]) m.rings.push({ t0, k });
        m.parts = m.parts.filter((p) => c.t - p.t0 < 1.25); // sparks still in flight from a previous burst keep flying
        const off = c.rnd() * TAU;
        for (let i = 0; i < BURST; i++) m.parts.push({ a: off + (i / BURST) * TAU + (c.rnd() - 0.5) * 0.35, d: 0.8 + c.rnd() * 0.45, r: 15 + c.rnd() * 11, t0: c.t + 0.08 + c.rnd() * 0.12, sp: (c.rnd() - 0.5) * 6, k });
        m.nextNod = c.t + 4.5 + c.rnd() * 3;
      }
      if (!on && m.on) { m.kicks = []; }
      m.on = on;
      // contented nods during the hold
      if (on && c.t > m.nextNod) { m.kicks.push([c.t, 1.6 + c.rnd() * 0.8]); m.rings.push({ t0: c.t + 0.02, k: 0.45 }); m.nextNod = c.t + 5 + c.rnd() * 4.5; }
      for (let i = m.kicks.length - 1; i >= 0; i--) if (c.t >= m.kicks[i][0]) { m.v -= m.kicks[i][1]; m.kicks.splice(i, 1); }
      // hop oscillator (headY units): under-damped, so each kick is a hop and a little rebound
      const w0 = 12, z = 0.32, n = Math.max(1, Math.ceil(dt / (1 / 240)));
      for (let i = 0; i < n; i++) { const h = dt / n; m.v += (-w0 * w0 * m.y - 2 * z * w0 * m.v) * h; m.y += m.v * h; }
      // celebration envelope: rises on entry, holds ~1.5 s, then decays into the calm hold (continuous)
      const tgt = on && c.t - m.enter < 1.5 ? 1 : 0;
      m.cel += (tgt - m.cel) * (1 - Math.exp(-dt * (tgt > m.cel ? 9 : 1.1)));
      m.spin += dt * (0.07 + 0.9 * m.cel * m.cel);
      m.rings = m.rings.filter((r) => c.t - r.t0 < 1.2);
      // shadow the rig's antenna spring so the radio rings sit on the bulb (the rig doesn't expose the tip)
      const hv = dt > 0 ? (c.rig.headX - m.hx) / dt : 0; m.hx = c.rig.headX;
      for (let i = 0; i < n; i++) { const h = dt / n, tg = -c.rig.tilt * 0.9 - hv * 0.05 + 0.04 * Math.sin(c.t * 1.3);
        m.antV += (-(70 * 70) * 0.02 * (m.antA - tg) - 2 * 0.16 * 9.9 * m.antV) * h; m.antA += m.antV * h; }
      const y = m.y * Math.min(1 / Math.max(c.weight, 1e-3), 2.5), up = Math.max(0, -y), cel = m.cel, t = c.t; // hops read even while w is still low
      return {
        headY: y + 0.04 * Math.sin(t * 1.9) * (1 - cel),
        tilt: 0.035 * Math.sin(t * 0.43 + 1) + 0.02 * Math.sin(t * 1.07) + 0.06 * cel * Math.sin(t * 5.2),
        headX: 0.06 * Math.sin(t * 0.31) + 0.03 * Math.sin(t * 0.77 + 2),
        mouthOpen: 0.6 * up * cel + 0.3 * cel - 0.15 * c.level,
        jaw: 0.5 * up * cel + 0.15 * cel,
        shrug: 0.5 * up,
        squintL: 0.4 * cel + 0.5 * up, squintR: 0.4 * cel + 0.5 * up, lidL: -0.08 * cel, lidR: -0.08 * cel,
        browL: 0.2 * cel + 0.3 * up, browR: 0.2 * cel + 0.3 * up,
        glow: cel * 0.55 * Math.sin(t * TAU * 3.2) + 0.1 * Math.sin(t * 1.6) * (1 - cel),
      };
    },

    backdrop(g, w, c) { // SCREEN space, behind the body: the sunburst
      const S = c.style, m = c.mem; if (m.y === undefined) return;
      const cel = m.cel, a = clamp01(w * 1.5) * (0.3 + 0.5 * cel);
      if (a < 0.01) return;
      g.save(); g.beginPath(); g.rect(30, 88, 884, 478); g.clip();
      g.globalAlpha = a; const sc = (0.55 + 0.45 * easeOut(w)) * (1 + 0.1 * cel);
      sunburst(g, S, c.head.x, c.head.y - 10, sc, m.spin);
      g.restore();
    },

    _overlay_off(g, w, c) { // disabled: props that belonged to the old mascot

     // HEAD space: eye crinkles, cheek gleams, antenna radio rings
      const S = c.style, m = c.mem, R = c.rig; if (m.y === undefined) return;
      const tx = R.turn * 24, aw = clamp01(w * 1.4);
      for (const s of [-1, 1]) {
        const sq = clamp01(s < 0 ? R.squintL : R.squintR), k = aw * S.smooth((sq - 0.35) / 0.45);
        if (k < 0.02) continue;
        g.globalAlpha = k; const x0 = s * 110 + tx;
        S.ink(g, S.path().m(x0, -36).q(x0 + s * 8, -42, x0 + s * 16, -46, 4).pts, 1, 4.5);
        S.ink(g, S.path().m(x0 + s * 3, -22).l(x0 + s * 19, -22, 3).pts, 1, 4.5);
        S.ink(g, S.path().m(x0, -8).q(x0 + s * 8, -2, x0 + s * 15, 3, 4).pts, 1, 4);
        // a glint on the cheek apple
        S.spark(g, s * 92 + tx, 48, 7 * k, S.pal.hot);
      }
      // radio rings off the antenna bulb
      const tipX = Math.sin(m.antA) * 78, tipY = -214 - Math.cos(m.antA) * 78;
      for (const r of m.rings) {
        const u = (c.t - r.t0) / 1.1; if (u < 0 || u > 1) continue;
        const rad = 16 + 70 * easeOut(u);
        g.globalAlpha = aw * r.k * (1 - u) * (1 - u);
        S.ink(g, S.path().arc(tipX, tipY, rad, -Math.PI * 0.95, -Math.PI * 0.05, 18).pts, 1, 6, { color: S.pal.bright });
        S.ink(g, S.path().arc(tipX, tipY, rad, Math.PI * 0.18, Math.PI * 0.82, 12).pts, 1, 4, { color: S.pal.mid });
      }
    },

    _screen_off(g, w, c) { // disabled: props that belonged to the old mascot

     // SCREEN space, in front: the spark burst on entry and calm twinkles while holding
      const S = c.style, m = c.mem; if (m.y === undefined) return;
      const aw = clamp01(w * 1.5), hx = c.head.x, hy = c.head.y - 30, t = c.t;
      for (const p of m.parts) {
        const u = (t - p.t0) / 1.25; if (u <= 0 || u >= 1) continue;
        const d = 200 + 190 * p.d * easeOut(u), x = hx + Math.cos(p.a) * d * 1.25, y = hy + Math.sin(p.a) * d * 0.9;
        if (y < 96 || y > 560) continue;
        const size = p.r * Math.sin(Math.PI * Math.min(1, u * 1.3)) * (1 - u * 0.4);
        g.globalAlpha = aw * p.k * (u < 0.7 ? 1 : (1 - u) / 0.3);
        g.save(); g.translate(x, y); g.rotate(p.sp * u); S.spark(g, 0, 0, size * 1.6, u < 0.35 ? S.pal.hot : S.pal.bright); g.restore();
      }
      // twinkles: a few stars drifting on a loose ring, each with its own incommensurate rhythm
      const calm = aw * (0.35 + 0.65 * clamp01(1 - m.cel * 1.4));
      const TW = [[0.3, 1.7, 0.0, 1.0], [1.45, 2.3, 1.3, 0.8], [2.55, 1.3, 2.9, 0.9], [3.6, 2.9, 0.7, 0.7], [4.7, 1.9, 4.1, 1.1], [5.6, 2.6, 5.3, 0.75]];
      for (const [a0, f, ph, sz] of TW) {
        const a = a0 + t * 0.045, x = hx + Math.cos(a) * 330, y = hy + 20 + Math.sin(a) * 215;
        if (y < 100 || y > 548 || x < 50 || x > 894) continue;
        const tw = Math.pow(Math.max(0, Math.sin(t * f + ph)), 3);
        if (tw < 0.03) continue;
        g.globalAlpha = calm * tw; S.spark(g, x, y, 15 * sz * (0.5 + 0.5 * tw), tw > 0.7 ? S.pal.hot : S.pal.bright);
      }
    },
  });
})();
