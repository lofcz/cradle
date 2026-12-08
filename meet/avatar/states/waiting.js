// "waiting": the bot has something to say but people are talking, so it waits for its turn, and the longer it waits
// the less patiently. Impatience p climbs from 0 to 1 over about 30 s of waiting:
//   p ~ 0    polite and calm: attentive face, a small speech bubble with slow dots, a quiet breath now and then
//   p ~ 0.3  a hand comes up beside the face, low, fingers loosely curled; the false starts get closer together
//   p ~ 0.6  the hand is up and open and starts to wave from the wrist; the eyes hunt for a gap between the speakers
//   p = 1    bursting: chin up, eyes wide, a false start about every second with the arm reaching, fingers drumming
// The arm is a real chain, not a sliding picture: shoulder -> elbow (two-bone IK to a sprung wrist target) -> wrist ->
// palm -> four fingers of three phalanges and a thumb of two, each joint with its own flexion. Flexion is towards the
// viewer, so a phalanx's drawn length is its length times cos(accumulated flexion): curled fingers foreshorten and
// fold over the palm. The hand is life-size against the head (about three quarters of the face's height).
// Leaving and re-entering before the state has faded out keeps the level; everything also scales with the weight.
(function () {
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u)), lerp = (a, b, u) => a + (b - a) * u, cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const bump = (x, rise, hold, fall) => (x <= 0 ? 0 : x < rise ? sm(x / rise) : x < rise + hold ? 1 : 1 - sm((x - rise - hold) / fall));
  const INK = "#01140a", SKIN = "#3bc474", SKIN_SH = "#22914c", SHIRT = "#12602f", RAMP = 30;
  const L1 = 330, L2 = 300, SHOULDER = [172, 576], REACH = 250; // upper arm, forearm (screen units), the shoulder joint on the body, how far in front of the shoulders the hand is held
  // fingers, pinky .. index: knuckle x on the palm's top edge, spread angle when open, phalanx lengths and half-widths, how readily it curls
  const FINGERS = [
    { x: -48, y: -146, spread: -0.27, len: [41, 25, 22], r: [15.5, 14, 12.5], curl: 1.15 },
    { x: -17, y: -152, spread: -0.1, len: [53, 33, 27], r: [17.5, 16, 14.5], curl: 1.05 },
    { x: 16, y: -153, spread: 0.03, len: [58, 36, 29], r: [18.5, 17, 15.5], curl: 1 },
    { x: 49, y: -148, spread: 0.2, len: [52, 32, 27], r: [18, 16.5, 15], curl: 0.92 },
  ];
  const THUMB = { x: 30, y: -34, len: [58, 46, 36], r: [30, 23, 19, 15.5], ang: [0.95, 0.72, 0.5], rest: [0.6, 0.35, 0.2] }; // metacarpal, proximal, distal: in-plane angles when open / at rest
  const spring = (s, tg, k, z, dt) => { const n = Math.max(1, Math.ceil(dt * k / 0.4)), h = dt / n; for (let i = 0; i < n; i++) { s.v += (k * k * (tg - s.x) - 2 * z * k * s.v) * h; s.x += s.v * h; } };

  // a limb segment or phalanx: a tapered capsule from a to b; the outline is left open at a so it joins what it grows from
  function capsule(g, S, ax, ay, bx, by, ra, rb, fillCol, lw) {
    let dx = bx - ax, dy = by - ay; const d = Math.hypot(dx, dy) || 1e-6; dx /= d; dy /= d; const nx = -dy, ny = dx, p = [ax + nx * ra, ay + ny * ra, bx + nx * rb, by + ny * rb];
    for (let i = 1; i < 10; i++) { const a = Math.PI * (i / 10), cx = Math.cos(a), sx = Math.sin(a); p.push(bx + (nx * cx + dx * sx) * rb, by + (ny * cx + dy * sx) * rb); }
    p.push(bx - nx * rb, by - ny * rb, ax - nx * ra, ay - ny * ra);
    S.fill(g, p, fillCol); S.ink(g, p, lw, lw + 1, { taper: 0, color: INK });
  }

  function drawArm(g, S, c, A, alpha, w) {
    const t = c.t, sx = SHOULDER[0] + (c.rig.headX || 0) * 19, sy = SHOULDER[1] - (c.rig.shrug || 0) * 18;
    const wx = A.wx.x, wy = A.wy.x + (1 - sm(w)) * 320;
    // two-bone IK in 3D (z towards the viewer), then an orthographic projection: the hand is held REACH in front of the
    // shoulders, and of all elbow positions the two bone lengths allow (a circle around the shoulder-wrist axis) the arm
    // takes the lowest, slightly outward one, as a relaxed raised arm does. Bones therefore foreshorten on screen.
    let dx = wx - sx, dy = wy - sy, dz = REACH; const d0 = Math.hypot(dx, dy, dz), ux = dx / d0, uy = dy / d0, uz = dz / d0, d = cl(d0, L1 - L2 + 14, L1 + L2 - 4);
    const aa = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, L1 * L1 - aa * aa));
    const px0 = -0.35, py0 = 1, dot = px0 * ux + py0 * uy; let qx = px0 - ux * dot, qy = py0 - uy * dot, qz = -uz * dot; const ql = Math.hypot(qx, qy, qz) || 1; qx /= ql; qy /= ql;
    const ex = sx + ux * aa + qx * hh, ey = sy + uy * aa + qy * hh;
    g.save(); g.globalAlpha = alpha; g.beginPath(); g.rect(0, 86, 944, 474); g.clip(); // between the header and the footer
    // upper arm (short sleeve over the top half), elbow, forearm
    capsule(g, S, sx, sy, ex, ey, 50, 52, SKIN, 4);
    capsule(g, S, sx, sy, sx + (ex - sx) * 0.55, sy + (ey - sy) * 0.55, 54, 56, SHIRT, 4);
    capsule(g, S, ex, ey, wx, wy, 54, 41, SKIN, 4);
    // hand frame: origin at the wrist, -y along the forearm, turned by the wrist joint
    const fa = Math.atan2(wy - ey, wx - ex) + Math.PI / 2, wr = A.wr.x, open = cl(A.open.x, 0, 1.15), drum = A.drum || 0;
    g.translate(wx, wy); g.rotate(fa * 0.2 + wr); // the wrist straightens the hand most of the way back to upright
    // thumb: a metacarpal inside the ball of the thumb and two phalanges, each joint turning a little further upright,
    // swinging out from the palm as the hand opens. Drawn first: the palm's edge then reads as the crease it grows from.
    { const o = cl(open, 0, 1), fl = [0.25 * (1 - o), 0.5 * (1 - o), 0.45 * (1 - o)]; let px = THUMB.x, py = THUMB.y, th = 0;
      for (let i = 0; i < 3; i++) { th += fl[i]; const L = THUMB.len[i] * Math.cos(th), a2 = lerp(THUMB.rest[i], THUMB.ang[i], o) - A.lag * 0.5, qx = px + Math.sin(a2) * L, qy = py - Math.cos(a2) * L;
        capsule(g, S, px, py, qx, qy, THUMB.r[i], THUMB.r[i + 1], SKIN, 3.5); px = qx; py = qy; } }
    const palm = S.path().m(-41, 6).q(-60, -48, -66, -116, 10).q(-68, -150, -48, -154, 6).l(50, -156, 6).q(70, -154, 71, -128, 6).q(70, -48, 41, 6, 10).pts;
    S.fill(g, palm, SKIN);
    g.save(); S.trace(g, palm); g.clip(); S.fill(g, S.path().m(46, 10).q(58, -70, 50, -160, 8).l(80, -160).l(80, 10).pts, SKIN_SH); g.restore(); // flat shadow on the far side
    S.ink(g, palm, 4, 5, { taper: 0, color: INK });
    S.ink(g, S.path().m(-40, -96).q(-4, -112, 38, -84, 10).pts, 1.5, 3.5, { color: INK }); S.ink(g, S.path().m(-30, -66).q(0, -84, 30, -40, 10).pts, 1.5, 3.5, { color: INK }); // palm creases
    S.ink(g, S.path().m(8, -8).q(40, -40, 40, -92, 10).pts, 1.5, 3.5, { color: INK }); // thenar line
    // fingers: three phalanges each; flexion accumulates joint by joint and foreshortens the drawn length
    for (let f = 0; f < 4; f++) { const F = FINGERS[f], ang = F.spread * (0.3 + 0.7 * open) - A.lag * (1 + 0.15 * f);
      const tap = drum * Math.max(0, Math.sin(t * 9.5 - f * 0.85)) * 0.55, base = (1 - open) * F.curl;
      const fl = [0.5 * base + tap, 0.75 * base + tap * 0.8, 0.55 * base + tap * 0.5]; let px = F.x, py = F.y, th = 0;
      for (let i = 0; i < 3; i++) { th += fl[i]; const L = F.len[i] * Math.cos(th), qx = px + Math.sin(ang) * L, qy = py - Math.cos(ang) * L;
        capsule(g, S, px, py, qx, qy, F.r[i], i < 2 ? F.r[i + 1] : F.r[2] * 0.92, SKIN, 3.5);
        if (i && th < 1) { const nx = Math.cos(ang), ny = Math.sin(ang), r = F.r[i] * 0.6; S.ink(g, [px - nx * r, py - ny * r, px + nx * r, py + ny * r], 1.5, 2.5, { color: INK }); } // joint crease
        px = qx; py = qy; } }
    g.restore();
  }

  CradleFace.defineState("waiting", {
    fade: 7,
    pose: { browL: 0.2, browR: 0.2, lidL: 1.05, lidR: 1.05, mouthOpen: 0.04, smile: 0.2, headY: -0.08, glance: 0.4, lipSync: 0.6 },
    stiffness: { headY: 11, headX: 8, tilt: 8, browL: 14, browR: 14, mouthOpen: 30, jaw: 26, shrug: 13, pupilX: 28, mouthWidth: 18 },
    update(c) {
      const m = c.mem, on = c.state === "waiting", t = c.t;
      if (m.t0 === undefined || (!on && c.weight < 0.01)) { m.t0 = null; m.next = 0; m.at = -99; m.side = 1; m.lookAt = 0; m.look = 0; m.jab = 0; m.p = 0; m.amp = 0;
        m.arm = { wx: { x: 196, v: 0 }, wy: { x: 900, v: 0 }, wr: { x: 0.05, v: 0 }, open: { x: 0, v: 0 }, lag: 0, drum: 0 }; }
      if (on && m.t0 == null) { m.t0 = t; m.next = t + 2.2; m.lookAt = t; }
      const p = m.t0 == null ? 0 : Math.pow(Math.min(1, (t - m.t0) / RAMP), 1.25); m.p = p;
      if (on && t > m.next) { m.at = t; m.amp = 0.3 + 0.7 * p; m.next = t + lerp(4.2, 0.95, p) + c.rnd() * lerp(1.6, 0.9, p); m.side = -m.side; }
      if (t > m.lookAt) { m.look = (c.rnd() < 0.5 ? -1 : 1) * (0.35 + 0.35 * c.rnd()); m.lookAt = t + lerp(1.6, 0.35, p) + c.rnd() * 0.6; } // hunting for a gap between the speakers
      const x = t - m.at, A = m.amp, go = A * bump(x, 0.09 + 0.1 * (1 - p), 0.16, 0.12 + 0.2 * (1 - p)), bite = A * bump(x - 0.3, 0.08, 0.22, 0.25), nod = A * bump(x - 0.34, 0.07, 0.03, 0.16);
      m.jab = go;
      // the arm: joint targets from the level of impatience, followed by springs (slightly under-damped, so it settles like a limb)
      const up = on ? sm((p - 0.1) / 0.22) : 0, high = sm((p - 0.3) / 0.45), wave = sm((p - 0.5) / 0.35), wv = Math.sin(t * 6.4), arm = m.arm, dt = c.dt || 0;
      if (dt > 0) {
        spring(arm.wx, 162 - 22 * high + 10 * wave * wv, 9, 0.75, dt);
        spring(arm.wy, lerp(lerp(900, 690, up), 476, high * up) - 44 * go * (0.3 + 0.7 * high), 9, 0.72, dt);
        spring(arm.open, up * (0.12 + 0.78 * high) + 0.45 * go, 11, 0.8, dt);
        const wr0 = arm.wr.x; spring(arm.wr, 0.06 + 0.16 * wave * wv + 0.1 * go * m.side, 16, 0.7, dt);
        arm.lag += ((arm.wr.x - wr0) / dt * 0.055 - arm.lag) * Math.min(1, dt * 14); // the fingers trail the wrist's swing
        arm.drum += (sm((p - 0.72) / 0.25) * (1 - go) - arm.drum) * Math.min(1, dt * 5); // fingers drumming once patience is nearly gone
      }
      const hunt = sm((p - 0.4) / 0.4);
      return { browL: 0.55 * p + 0.25 * go - 0.3 * bite, browR: 0.55 * p + 0.25 * go - 0.3 * bite, browTiltL: 0.25 * p, browTiltR: 0.25 * p,
        lidL: 0.17 * p + 0.1 * go, lidR: 0.17 * p + 0.1 * go, pupilSize: 0.12 * p, squintL: 0.25 * bite, squintR: 0.25 * bite,
        mouthOpen: 0.1 * p + 0.5 * go - 0.14 * bite, jaw: 0.4 * go, mouthWidth: -0.08 * p - 0.2 * bite + 0.1 * go, smile: -0.08 * p - 0.1 * bite,
        headY: -0.22 * p - 0.3 * go + 0.4 * nod, headX: 0.12 * m.side * go + 0.04 * p * Math.sin(t * 7.3), tilt: 0.07 * m.side * (go + 0.5 * bite) + 0.015 * p * Math.sin(t * 5.1),
        glance: -0.4 * hunt, pupilX: m.look * hunt * (1 - go), pupilY: -0.1 * p, shrug: 0.12 * p + 0.22 * p * p * Math.pow(Math.sin(t * 6.4), 2) + 0.3 * go };
    },
    screen(g, w, c) {
      const S = c.style, m = c.mem, t = c.t, jab = m.jab || 0, p = m.p || 0, a = Math.min(1, w * 1.4);
      if (m.arm && m.arm.wy.x < 880) drawArm(g, S, c, m.arm, Math.min(1, w * 3), w);
      // speech bubble: steady. It grows a little as patience runs out and lifts with each attempt; the dots pulse in
      // turn (size only), a little faster with time. No shaking, no colour changes.
      const k = (0.5 + 0.5 * sm(w)) * (0.72 + 0.28 * p) * (1 + 0.06 * jab), x = c.head.x + 272, y = c.head.y - 84 - 8 * jab + 3 * Math.sin(t * 1.4);
      g.globalAlpha = a; g.translate(x, y); g.scale(k, k);
      const bw = 82, bh = 48, r = 26, bp = S.path().m(-bw + r, -bh).l(bw - r, -bh, 4).q(bw, -bh, bw, -bh + r, 6).l(bw, bh - r, 2).q(bw, bh, bw - r, bh, 6)
        .l(-bw * 0.35, bh, 3).l(-bw * 0.95, bh + 42, 3).l(-bw * 0.62, bh, 3).l(-bw + r, bh, 2).q(-bw, bh, -bw, bh - r, 6).l(-bw, -bh + r, 2).q(-bw, -bh, -bw + r, -bh, 6).pts;
      S.fill(g, bp, SHIRT); S.ink(g, bp, 4, 6, { closed: true, color: S.pal.line });
      m.dph = (m.dph || 0) + (c.t - (m.dt0 == null ? c.t : m.dt0)) * lerp(0.7, 1.35, p); m.dt0 = c.t; // phase integrated, so the speed can change without a jump
      for (let i = 0; i < 3; i++) { let ph = (m.dph - i * 0.22) % 1; if (ph < 0) ph += 1; const u = bump(ph, 0.2, 0.06, 0.34), rr = 10 + 4 * u;
        S.fill(g, S.path().ell((i - 1) * 42, -5 * u, rr, rr, 20).pts, S.pal.bright); }
    },
  });
})();
