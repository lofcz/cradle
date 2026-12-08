// "completed": a task just finished. Adult and understated: one firm nod, a wink, a confident smile, and a seal with a
// check mark that stamps in beside the head (the mark draws itself). Hold: calm satisfied look. Exit: the seal shrinks
// and fades with the weight; every offset is a smooth bump from the entry time, so nothing pops.
(function () {
  const TAU = Math.PI * 2;
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const bump = (x, rise, hold, fall) => (x <= 0 ? 0 : x < rise ? sm(x / rise) : x < rise + hold ? 1 : 1 - sm((x - rise - hold) / fall));
  const INK = "#01140a";
  CradleFace.defineState("completed", {
    fade: 6,
    pose: { smile: 0.7, browL: 0.28, browR: 0.28, squintL: 0.18, squintR: 0.18, tilt: 0.035, glance: 0.15, mouthWidth: 1.08 },
    update(c) {
      const m = c.mem, on = c.state === "completed";
      if (m.t0 == null || (!on && c.weight < 0.01)) { m.t0 = -99; m.on = false; m.grow = 0; }
      if (on && !m.on) { m.on = true; m.t0 = c.t; m.grow = 0; }
      if (!on) m.on = false;
      const age = c.t - m.t0;
      if (m.on) m.grow = Math.min(1, Math.max(0, (age - 0.25) / 0.4));
      const nod = bump(age - 0.1, 0.13, 0.04, 0.32), wink = bump(age - 0.6, 0.07, 0.14, 0.16);
      return { headY: 0.55 * nod, browL: -0.15 * nod, browR: -0.15 * nod + 0.25 * wink, lidR: -1.1 * wink, squintR: 0.5 * wink, smile: 0.2 * wink, mouthShift: 0.25 * wink,
        tilt: 0.01 * Math.sin(c.t * 0.7) };
    },
    screen(g, w, c) {
      const S = c.style, m = c.mem, k = 0.55 + 0.45 * sm(w), x = c.head.x + 262, y = c.head.y - 96, R = 62;
      g.globalAlpha = Math.min(1, w * 1.4); g.translate(x, y); g.scale(k, k); g.rotate(-0.12 + 0.03 * Math.sin(c.t * 0.9));
      // scalloped seal: flat fill, bright rim, inner ring
      const seal = S.path(); for (let i = 0; i <= 96; i++) { const a = (i / 96) * TAU, r = R + 6 * Math.cos(a * 16); i ? seal.l(Math.cos(a) * r, Math.sin(a) * r) : seal.m(Math.cos(a) * r, Math.sin(a) * r); }
      S.fill(g, seal.pts, "#12602f"); S.ink(g, seal.pts, 4, 5, { closed: true, color: S.pal.line });
      S.ink(g, S.path().ell(0, 0, R - 16, R - 16, 48).pts, 2, 3, { closed: true, color: S.pal.mid });
      // the check mark draws itself
      const ck = S.path().m(-26, 2).l(-8, 22, 8).l(30, -22, 14).pts, n = Math.max(2, Math.round((ck.length / 2) * (m.grow || 0)));
      if ((m.grow || 0) > 0.02) { S.ink(g, ck.slice(0, n * 2), 15, 15, { taper: 0, color: INK }); S.ink(g, ck.slice(0, n * 2), 9, 9, { taper: 0, color: S.pal.hot }); }
    },
  });
})();
