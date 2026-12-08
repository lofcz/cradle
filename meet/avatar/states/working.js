// "working": the bot handed a task to its agent and is busy (searching, writing code, looking things up). Can last minutes.
// Face: eyes up and aside, right brow cocked, mouth pursed to the side, a slow chewing-on-it rhythm with occasional glances
// down to "read". Prop: a thought-chain of bubbles rising from the head into a cluster of meshed gears that turn steadily,
// with a comet orbiting them; a third gear joins after a while and a spark flashes at the mesh now and then.
// Everything is a continuous function of the weight w (enter: bubbles rise in order, gears grow out of the last one; exit:
// the reverse) and of time integrated in update() (gear angle, speed), so interruptions at any point morph cleanly.
(function () {
  const TAU = Math.PI * 2;
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const backOut = (u) => { u = u <= 0 ? 0 : u >= 1 ? 1 : u; const k = 1.9; return 1 + (k + 1) * Math.pow(u - 1, 3) + k * Math.pow(u - 1, 2); };
  // gear cluster, head space (the head origin is its centre; crown y -206, right edge x 170)
  const G1 = { x: 290, y: -96, r: 58, n: 12 };                  // big gear
  const A12 = -0.8, D12 = 58 + 33 + 2;                           // small gear sits at this angle / distance from G1
  const G2 = { x: G1.x + Math.cos(A12) * D12, y: G1.y + Math.sin(A12) * D12, r: 33, n: 7 };
  const A13 = 1.05, D13 = 58 + 24 + 2;
  const G3 = { x: G1.x + Math.cos(A13) * D13, y: G1.y + Math.sin(A13) * D13, r: 24, n: 5 };
  const BUB = [[160, -150, 7], [192, -150, 11], [236, -118, 0]];   // thought chain from the temple; the last one is G1's seed

  function gearPts(S, r, n, depth) { // outline: n trapezoid teeth
    const p = S.path(), ro = r + depth * 0.5, ri = r - depth * 0.5, step = TAU / n;
    for (let i = 0; i < n; i++) {
      const a = i * step, h = step * 0.22, f = step * 0.3;
      const pts = [[ri, a - f - h * 0.5], [ro, a - h], [ro, a + h], [ri, a + f + h * 0.5]];
      for (const [rr, aa] of pts) { if (!p.pts.length) p.m(Math.cos(aa) * rr, Math.sin(aa) * rr); else p.l(Math.cos(aa) * rr, Math.sin(aa) * rr); }
      p.arc(0, 0, ri, a + f + h * 0.5, a + step - f - h * 0.5, 3);
    }
    return p.pts;
  }
  function drawGear(S, q, G, spokes) {
    const pal = S.pal, out = gearPts(S, G.r, G.n, 12);
    S.fill(q, out, "#17703a");
    q.save(); S.trace(q, out); q.clip(); q.fillStyle = S.tone(q, 0.4, pal.deep); q.fillRect(-G.r - 10, -G.r - 10, G.r * 2 + 20, G.r * 2 + 20); q.restore();
    if (spokes) for (let i = 0; i < spokes; i++) { // lightening holes
      const a = (i + 0.5) * TAU / spokes, hr = G.r * 0.26, hx = Math.cos(a) * G.r * 0.5, hy = Math.sin(a) * G.r * 0.5, h = S.path().ell(hx, hy, hr, hr, 20).pts;
      S.fill(q, h, pal.void); S.ink(q, h, 1.5, 3.5, { closed: true, heavy: [-0.6, -0.8], color: pal.mid });
    }
    S.ink(q, S.path().arc(0, 0, G.r - 10, Math.PI * 1.05, Math.PI * 1.55, 10).pts, 1, 3.5, { color: pal.mid }); // rim light
    S.ink(q, out, 2.5, 6.5, { closed: true, heavy: [0.55, 0.83], color: pal.bright });
    const hub = S.path().ell(0, 0, G.r * 0.2, G.r * 0.2, 20).pts; S.fill(q, hub, pal.hot); S.ink(q, hub, 2, 4, { closed: true, heavy: [0.5, 0.8], color: pal.void });
  }
  function bubble(S, g, x, y, r) { const e = S.path().ell(x, y, r, r, 20).pts; S.fill(g, e, S.pal.dim); S.ink(g, e, 2, 4.5, { closed: true, heavy: [0.55, 0.83], color: S.pal.bright }); }

  // smooth deterministic wander, -1..1
  const wander = (t, a, b) => 0.6 * Math.sin(t * a + b) + 0.4 * Math.sin(t * a * 2.37 + b * 1.7);

  // gaze "beats": think (up, aside) most of the time, now and then read (down, the other side) or ponder (up, other side)
  const BEATS = [[0, 0, 0], [-1.15, 1.05, 1], [-0.95, 0.05, 0], [0.15, -0.1, 0]]; // dx, dy, reading?

  CradleFace.defineState("working", {
    pose: { pupilX: 0.62, pupilY: -0.78, pupilSize: 0.88, glance: 0.12, browL: -0.18, browTiltL: -0.35, browR: 0.62, browTiltR: 0.15,
      lidL: 0.84, lidR: 0.94, squintL: 0.3, squintR: 0.12, smile: -0.12, mouthShift: 0.85, mouthWidth: 0.46, mouthRound: 0.3, lipSync: 0.75,
      tilt: -0.05, turn: 0.12, headY: -0.12, glow: 0.55, cheek: 0.05 },
    fade: 5,
    update(c) {
      const m = c.mem, t = c.t, on = c.state === "working";
      if (on && !m.on) { if (!(c.weight > 0.05)) { m.t0 = t; m.ang = m.ang || 0; m.beat = 0; m.from = [0, 0, 0]; m.to = [0, 0, 0]; m.bt = t; m.next = t + 4 + c.rnd() * 3; m.spark = t + 5 + c.rnd() * 4; m.sparkAt = -9; } }
      m.on = on;
      if (m.t0 == null) m.t0 = t;
      const age = t - m.t0; m.age = age;
      // gear spin: speed wanders slowly, ramps with weight; angle integrated so it never jumps
      const sp = (1.05 + 0.35 * wander(t, 0.11, 0.3) + 0.15 * wander(t, 0.53, 2.1)) * c.weight;
      m.ang = (m.ang || 0) + sp * c.dt; m.sp = sp; m.tape = (m.tape || 0) + sp * 34 * c.dt; m.chase = (m.chase || 0) + sp * 1.5 * c.dt;
      // third gear joins after a while
      m.g3 = sm((age - 9) / 1.6);
      if (on && t > m.spark) { m.sparkAt = t; m.spark = t + 7 + c.rnd() * 9; }
      // gaze beats
      if (on && t > m.next) {
        m.from = cur(m, t); m.bt = t; const r = c.rnd();
        m.beat = m.beat !== 0 ? 0 : r < 0.45 ? 1 : r < 0.75 ? 2 : 3;
        m.to = BEATS[m.beat]; m.next = t + (m.beat === 0 ? 4 + c.rnd() * 5 : m.beat === 1 ? 2.2 + c.rnd() * 2 : 1.6 + c.rnd() * 1.6);
      }
      const gz = cur(m, t), rd = gz[2];
      // entry beat: a little "hmm" (head tips back, brow pops) that starts at 0 and decays
      const u = Math.min(age, 4) / 0.45, hmm = u * Math.exp(1 - u);
      return {
        pupilX: gz[0], pupilY: gz[1],
        browR: -0.5 * rd + 0.18 * hmm + 0.06 * wander(t, 0.7, 1), browL: -0.12 * rd, squintL: 0.2 * rd, squintR: 0.25 * rd, lidL: -0.05 * rd,
        mouthShift: 0.07 * wander(t, 0.83, 0.4), mouthRound: 0.08 * wander(t, 1.3, 2) - 0.1 * rd,
        headY: -0.14 * hmm + 0.32 * rd + 0.05 * wander(t, 0.45, 3), tilt: -0.03 * hmm + 0.05 * rd + 0.025 * wander(t, 0.3, 5),
        turn: -0.22 * rd + 0.06 * wander(t, 0.21, 0.9), glow: 0.18 * Math.sin(t * 1.9),
      };
    },
    // footer: the speech scope idles while working, so a data trace (a scrolling bit train) runs there, and the activity
    // lamps chase. Both yield to the speech trace when the bot talks.
    screen(g, w, c) {
      const S = c.style, m = c.mem, pal = S.pal, a = w * (1 - S.clamp01(c.level * 3)); if (a < 0.02) return;
      const base = 590, x0 = 120, x1 = 640, cw = 13, sc = m.tape || 0, i0 = Math.floor((x0 + sc) / cw), i1 = Math.floor((x1 + sc) / cw);
      const bit = (i) => ((Math.imul(i, 2654435761) >>> 15) & 1) ? 1 : -1;
      g.globalAlpha = a * 0.85; g.strokeStyle = pal.bright; g.lineWidth = 2; g.beginPath();
      let prev = bit(i0); g.moveTo(x0, base - prev * 6);
      for (let i = i0 + 1; i <= i1; i++) { const x = i * cw - sc, b = bit(i); if (b !== prev) { g.lineTo(x, base - prev * 6); g.lineTo(x, base - b * 6); prev = b; } }
      g.lineTo(x1, base - prev * 6); g.stroke();
      const ph = (m.chase || 0) % 8; // a soft dot sweeping across the six lamps (with a pause off the ends)
      g.fillStyle = pal.bright;
      for (let j = 0; j < 6; j++) { const d = Math.abs(ph - 1 - j), v = Math.max(0, 1 - d * 0.7); if (v < 0.02) continue; g.globalAlpha = a * v * v; g.fillRect(700 + j * 30, base - 7, 18, 14); }
      g.globalAlpha = 1;
    },
    overlay(g, w, c) {
      const S = c.style, m = c.mem, t = c.t, pal = S.pal;
      // pursed-lip crease beside the outer mouth corner (follows the rig's mouth; fades with w and when the mouth opens)
      const P = c.rig, mx = P.mouthShift * 38 + P.turn * 24 * 1.15, hw = 64 * P.mouthWidth * (1 - 0.42 * S.clamp01(P.mouthRound)), my = 106 - P.smile * 24;
      const ka = w * S.clamp01(1 - P.mouthOpen * 4) * S.clamp01(P.mouthShift * 2);
      if (ka > 0.02) { g.globalAlpha = ka; const x0 = mx + hw + 7;
        S.ink(g, S.path().m(x0 - 4, my - 15).q(x0 + 9, my - 2, x0 - 2, my + 13, 10).pts, 1.5, 5.5);
        S.ink(g, S.path().m(mx - hw * 0.4, my + 13).q(mx, my + 19, mx + hw * 0.5, my + 12, 8).pts, 1, 3.5, { color: S.pal.mid });
        g.globalAlpha = 1; }
      // thought chain: bubbles rise in order with w (and drain in reverse)
      for (let i = 0; i < 2; i++) {
        const [x, y, r] = BUB[i], k = backOut((w - 0.08 - i * 0.16) / 0.38); if (k <= 0.01) continue;
        const bob = 2.5 * Math.sin(t * 1.6 + i * 1.3);
        bubble(S, g, x, y + bob, r * k);
      }
      // gears grow out of the end of the chain
      const kg = backOut((w - 0.42) / 0.5); if (kg <= 0.01) return;
      const ang = m.ang || 0, k3 = (m.g3 || 0) * kg;
      g.save();
      const bx = BUB[2][0], by = BUB[2][1];
      g.translate(bx, by); g.scale(kg, kg); g.translate(-bx, -by + 2.5 * Math.sin(t * 0.9));
      // comet orbit (behind the gears): a slow "progress" dot with a fading tail
      const cx = G1.x + 14, cy = G1.y - 10, orx = 118, ory = 74, oa = -0.45, ca = t * 0.9 + 1;
      g.save(); g.translate(cx, cy); g.rotate(oa);
      g.globalAlpha = 0.35; g.strokeStyle = pal.mid; g.lineWidth = 1.6; g.setLineDash([3, 9]); g.beginPath(); g.ellipse(0, 0, orx, ory, 0, 0, TAU); g.stroke(); g.setLineDash([]);
      for (let i = 7; i >= 0; i--) { const a = ca - i * 0.09; g.globalAlpha = (1 - i / 8) * 0.9; S.fill(g, S.path().ell(Math.cos(a) * orx, Math.sin(a) * ory, 6.5 - i * 0.6, 6.5 - i * 0.6, 12).pts, i ? pal.bright : pal.hot); }
      g.globalAlpha = 1; g.restore();
      // gears: big (12), small (7) and the late third (5), meshed
      const a1 = ang, a2 = A12 + Math.PI - Math.PI / 7 + (12 / 7) * (A12 - a1), a3 = A13 + Math.PI - Math.PI / 5 + (12 / 5) * (A13 - a1);
      const blit = (G, a, key, sp, s) => { g.save(); g.translate(G.x, G.y); g.rotate(a); if (s !== 1) g.scale(s, s); S.sprite(g, key, G.r * 2 + 30, G.r * 2 + 30, (q) => drawGear(S, q, G, sp), 0, 0); g.restore(); };
      if (k3 > 0.01) { const s3 = backOut(k3 / kg) ; g.save(); g.translate(G1.x + (G3.x - G1.x) * (0.55 + 0.45 * s3), G1.y + (G3.y - G1.y) * (0.55 + 0.45 * s3)); g.translate(-G3.x, -G3.y); blit(G3, a3, "wk-g3", 0, s3); g.restore(); }
      blit(G2, a2, "wk-g2", 3, 1);
      blit(G1, a1, "wk-g1", 4, 1);
      // a spark at the mesh now and then
      const st = t - (m.sparkAt || -9);
      if (st >= 0 && st < 0.7) { const e = Math.sin(Math.PI * st / 0.7); const mx = G1.x + Math.cos(A12) * 50, my = G1.y + Math.sin(A12) * 50; g.globalAlpha = e; S.spark(g, mx, my, 10 + 16 * e, pal.hot); g.globalAlpha = 1; }
      g.restore();
    },
  });
  function cur(m, t) { const u = sm((t - m.bt) / 0.4), f = m.from || [0, 0, 0], to = m.to || [0, 0, 0]; return [f[0] + (to[0] - f[0]) * u, f[1] + (to[1] - f[1]) * u, f[2] + (to[2] - f[2]) * u]; }
})();
