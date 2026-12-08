// "atomic": the figure is replaced by a flat atomic-age poster scene: a desert horizon and a mushroom cloud that rises,
// billows and keeps slowly rolling. Entry: a white flash covers the swap, rays and a ground shock ring, a short screen
// shake. Hold: lobes breathe, the cap drifts up, shock rings keep leaving the base. Exit: the whole scene (rendered to
// its own buffer) fades with the weight, revealing the figure again. Screen space, between the header and the footer.
(function () {
  const TAU = Math.PI * 2;
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const bump = (x, rise, hold, fall) => (x <= 0 ? 0 : x < rise ? sm(x / rise) : x < rise + hold ? 1 : 1 - sm((x - rise - hold) / fall));
  const INK = "#01140a", SKY = "#04200e", GROUND = "#0b3f1f", CLOUD = "#3bc474", SHADE = "#22914c", FAR = "#0f5229";
  const W = 944, H = 616, TOP = 86, BOT = 560, HZ = 452, CX = 472;
  let buf = null;
  // a cloud mass as overlapping discs: ink pass (grown discs) then fill pass gives one clean outline around the union
  function blob(g, S, discs, fillCol, lw) {
    g.fillStyle = INK; for (const [x, y, r] of discs) { g.beginPath(); g.arc(x, y, r + lw, 0, TAU); g.fill(); }
    g.fillStyle = fillCol; for (const [x, y, r] of discs) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  }
  function unionClip(g, discs) { g.beginPath(); for (const [x, y, r] of discs) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } g.clip(); }

  function scene(g, S, t, age) {
    const grow = 1 - Math.pow(1 - Math.min(1, age / 3.2), 3), late = Math.max(0, age - 3.2);
    const shake = 5 * Math.exp(-age * 1.1) * Math.sin(t * 43);
    g.fillStyle = SKY; g.fillRect(0, 0, W, H);
    g.save(); g.translate(shake, shake * 0.6);
    // rays from the blast point, strongest early
    const ra = 0.1 + 0.5 * Math.exp(-age * 0.7);
    g.fillStyle = "rgba(34,145,76," + ra + ")";
    for (let i = 0; i < 14; i++) { const a = Math.PI + (i + 0.25) * (Math.PI / 14) + 0.02 * Math.sin(t * 0.3), b = a + Math.PI / 30; g.beginPath(); g.moveTo(CX, HZ); g.lineTo(CX + Math.cos(a) * 900, HZ + Math.sin(a) * 900); g.lineTo(CX + Math.cos(b) * 900, HZ + Math.sin(b) * 900); g.fill(); }
    // far mesas
    S.fill(g, S.path().m(-20, HZ).l(40, HZ - 34).l(150, HZ - 38).l(190, HZ - 12).l(260, HZ - 16).l(300, HZ).pts, FAR);
    S.fill(g, S.path().m(650, HZ).l(700, HZ - 22).l(790, HZ - 26).l(820, HZ - 50).l(930, HZ - 52).l(970, HZ).pts, FAR);
    // ground
    g.fillStyle = GROUND; g.fillRect(-20, HZ, W + 40, H - HZ);
    S.ink(g, [-20, HZ, W + 20, HZ], 3, 3, { taper: 0, color: S.pal.line });
    for (let i = 1; i <= 4; i++) { const y = HZ + i * i * 6.5; S.ink(g, [-20, y, W + 20, y], 1.2, 1.2, { taper: 0, color: "rgba(34,145,76,.5)" }); }
    // ground shock rings
    for (let i = 0; i < 3; i++) { const ph = ((age * 0.28 + i / 3) % 1), r = 40 + ph * 620, a = (1 - ph) * Math.min(1, age * 2);
      if (a > 0.02) { g.globalAlpha = a; S.ink(g, S.path().ell(CX, HZ + 10 + ph * 26, r, r * 0.11, 64).pts, 2, 4 * (1 - ph) + 1.5, { closed: true, color: S.pal.bright }); g.globalAlpha = 1; } }
    // the cloud
    const capY = HZ - 50 - 190 * grow - 10 * (1 - Math.exp(-late * 0.15)) + 3 * Math.sin(t * 0.5), Rx = 40 + 135 * grow, Ry = 26 + 56 * grow;
    const stemW = 16 + 24 * grow, lw = 4;
    // stem: flared foot, waist, flare under the cap
    const top = capY + Ry * 0.55, st = S.path().m(CX - stemW * 2.6, HZ + 6).c(CX - stemW * 1.1, HZ - 20, CX - stemW * 0.9, HZ - 80, CX - stemW * 0.8, (HZ + top) / 2)
      .c(CX - stemW * 0.8, top + 40, CX - stemW * 1.3, top + 14, CX - stemW * 1.9, top).l(CX + stemW * 1.9, top)
      .c(CX + stemW * 1.3, top + 14, CX + stemW * 0.8, top + 40, CX + stemW * 0.8, (HZ + top) / 2).c(CX + stemW * 0.9, HZ - 80, CX + stemW * 1.1, HZ - 20, CX + stemW * 2.6, HZ + 6).pts;
    S.fill(g, st, CLOUD);
    g.save(); S.trace(g, st); g.clip(); g.fillStyle = SHADE; g.fillRect(CX + stemW * 0.15, top - 10, stemW * 4, HZ - top + 30); g.restore();
    S.ink(g, st, lw, lw + 1, { taper: 0, color: INK });
    for (let i = 0; i < 3; i++) { const u = ((t * 0.12 + i / 3) % 1), y = S.lerp(HZ - 20, top + 30, u); g.globalAlpha = Math.sin(u * Math.PI); // rising stripes
      S.ink(g, S.path().m(CX - stemW * 0.75, y).q(CX, y + 12, CX + stemW * 0.75, y, 10).pts, 1.5, 3.5, { color: INK }); g.globalAlpha = 1; }
    // condensation ring on the stem
    const ringY = S.lerp(HZ - 30, top + 46, 0.45 + 0.05 * Math.sin(t * 0.4)), rr = stemW * (2.2 + 0.5 * grow);
    S.fill(g, S.path().ell(CX, ringY, rr, rr * 0.2, 40).pts, CLOUD); S.ink(g, S.path().ell(CX, ringY, rr, rr * 0.2, 40).pts, lw, lw, { closed: true, color: INK });
    // dust skirt at the foot
    const dust = []; for (let i = -5; i <= 5; i++) { const sp = 30 * (0.4 + grow), r = (38 - Math.abs(i) * 4.6) * (0.5 + 0.6 * grow) * (1 + 0.08 * Math.sin(t * 1.1 + i * 1.9)); dust.push([CX + i * sp, HZ + 2 - r * 0.3, r]); }
    g.save(); g.beginPath(); g.rect(-20, 0, W + 40, HZ + 14); g.clip(); blob(g, S, dust, CLOUD, lw);
    unionClip(g, dust); g.fillStyle = SHADE; g.fillRect(CX + 10, HZ - 80, 400, 120); g.restore();
    // cap: a ring of lobes around a core, each breathing on its own rhythm
    const cap = [[CX, capY - Ry * 0.1, Ry * 1.05]];
    for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 8) * Math.PI, br = 1 + 0.07 * Math.sin(t * 1.25 + i * 2.1) + 0.04 * Math.sin(t * 0.6 + i);
      cap.push([CX + Math.cos(a) * Rx * 0.74, capY + Math.sin(a) * Ry * 0.62, (Ry * 0.62 - Math.abs(i - 4) * Ry * 0.035) * br]); }
    for (const s of [-1, 1]) cap.push([CX + s * Rx * 0.5, capY + Ry * 0.3, Ry * 0.42 * (1 + 0.06 * Math.sin(t * 0.9 + s))]); // the roll curling under
    blob(g, S, cap, CLOUD, lw);
    g.save(); unionClip(g, cap); // one flat shadow under and to the right
    S.fill(g, S.path().m(CX - Rx * 1.2, capY + Ry * 0.46).q(CX, capY + Ry * 0.1, CX + Rx * 0.5, capY - Ry * 0.5, 16).l(CX + Rx * 1.3, capY - Ry * 1.2).l(CX + Rx * 1.3, capY + Ry * 1.4).l(CX - Rx * 1.2, capY + Ry * 1.4).pts, SHADE);
    // curls
    for (const [dx, dy, r, a0] of [[-0.46, -0.28, 0.26, 2.6], [0.1, -0.5, 0.3, 3.4], [0.5, -0.05, 0.22, 4.2], [-0.12, 0.08, 0.2, 2.2]]) {
      const cx = CX + dx * Rx, cy = capY + dy * Ry * 1.2, rad = r * Ry * 1.3, sp = S.path();
      for (let i = 0; i <= 26; i++) { const u = i / 26, a = a0 + u * 4.4 + 0.25 * Math.sin(t * 0.8 + dx * 5), q = rad * (1 - 0.72 * u); i ? sp.l(cx + Math.cos(a) * q, cy + Math.sin(a) * q) : sp.m(cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
      S.ink(g, sp.pts, 1.5, 4.5, { color: INK, taper: 0.5 });
    }
    g.restore();
    // highlight band on the cap's upper left
    S.ink(g, S.path().arc(CX - Rx * 0.1, capY + Ry * 0.2, Ry * 1.25, 3.5, 4.3, 14).pts, 2, 6, { color: S.pal.hot });
    g.restore();
  }

  CradleFace.defineState("atomic", {
    fade: 14,
    pose: { glance: 0, lipSync: 0.3 },
    update(c) {
      const m = c.mem, on = c.state === "atomic";
      if (m.t0 == null || (!on && c.weight < 0.01)) { m.t0 = -99; m.on = false; m.fresh = true; }
      if (on && !m.on) { m.on = true; if (m.fresh) m.t0 = c.t; m.fresh = false; } // re-entering mid-fade keeps the cloud where it was
      if (!on) m.on = false;
      return {};
    },
    screen(g, w, c) {
      const S = c.style, age = c.t - (c.mem.t0 == null ? c.t : c.mem.t0), tr = g.getTransform(), K = Math.hypot(tr.a, tr.b);
      const bw = Math.ceil(W * K), bh = Math.ceil(H * K);
      if (!buf || buf.width !== bw || buf.height !== bh) { buf = document.createElement("canvas"); buf.width = bw; buf.height = bh; }
      const q = buf.getContext("2d"); q.setTransform(K, 0, 0, K, 0, 0); q.lineJoin = q.lineCap = "round"; q.globalAlpha = 1;
      scene(q, S, c.t, age);
      g.beginPath(); g.rect(0, TOP, W, BOT - TOP); g.clip();
      g.globalAlpha = sm(Math.min(1, w * 1.25)); g.drawImage(buf, 0, 0, W, H);
      const fl = bump(age, 0.06, 0.1, 0.9) * Math.min(1, w * 14); // the flash that hides the swap
      if (fl > 0.01) { g.globalAlpha = fl; g.fillStyle = S.pal.hot; g.fillRect(0, TOP, W, BOT - TOP); }
    },
  });
})();
