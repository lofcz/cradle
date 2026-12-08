// "waiting": the bot has something to say but people are talking, so it holds it and waits for its turn.
// Reads as polite readiness: chin up a little, brows raised, eyes on the speaker, lips parted as if about to start, and
// a speech bubble beside the head with three dots pulsing in turn (no text). Every few seconds a small "about to
// speak" breath: the mouth opens a touch more and the head lifts, then it holds back. Everything scales with the weight.
(function () {
  const TAU = Math.PI * 2;
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const bump = (x, rise, hold, fall) => (x <= 0 ? 0 : x < rise ? sm(x / rise) : x < rise + hold ? 1 : 1 - sm((x - rise - hold) / fall));
  const INK = "#01140a";
  CradleFace.defineState("waiting", {
    fade: 6,
    pose: { browL: 0.4, browR: 0.4, lidL: 1.08, lidR: 1.08, mouthOpen: 0.1, mouthWidth: 0.9, smile: 0.18, headY: -0.14, tilt: -0.03, glance: 0.12, lipSync: 0.6 },
    update(c) {
      const m = c.mem, on = c.state === "waiting";
      if (m.next == null || (!on && c.weight < 0.01)) { m.next = c.t + 1.6; m.at = -99; }
      if (on && c.t > m.next) { m.at = c.t; m.next = c.t + 3 + c.rnd() * 2.5; }
      const br = bump(c.t - m.at, 0.18, 0.25, 0.5); // the held breath
      return { mouthOpen: 0.16 * br, jaw: 0.1 * br, headY: -0.12 * br, browL: 0.15 * br, browR: 0.15 * br, mouthWidth: -0.08 * br, tilt: 0.012 * Math.sin(c.t * 0.8) };
    },
    screen(g, w, c) {
      const S = c.style, k = 0.5 + 0.5 * sm(w), x = c.head.x + 268, y = c.head.y - 70 + 3 * Math.sin(c.t * 1.3);
      g.globalAlpha = Math.min(1, w * 1.4); g.translate(x, y); g.scale(k, k);
      // bubble with a tail pointing at the mouth
      const bw = 78, bh = 46, r = 26, p = S.path().m(-bw + r, -bh).l(bw - r, -bh, 4).q(bw, -bh, bw, -bh + r, 6).l(bw, bh - r, 2).q(bw, bh, bw - r, bh, 6)
        .l(-bw * 0.35, bh, 3).l(-bw * 0.95, bh + 40, 3).l(-bw * 0.62, bh, 3).l(-bw + r, bh, 2).q(-bw, bh, -bw, bh - r, 6).l(-bw, -bh + r, 2).q(-bw, -bh, -bw + r, -bh, 6).pts;
      S.fill(g, p, "#12602f"); S.ink(g, p, 4, 5, { closed: true, color: S.pal.line });
      for (let i = 0; i < 3; i++) { const ph = (c.t * 1.1 - i * 0.22) % 1, u = bump(ph < 0 ? ph + 1 : ph, 0.18, 0.08, 0.3), rr = 9 + 4 * u;
        S.fill(g, S.path().ell((i - 1) * 40, -4 * u, rr, rr, 20).pts, u > 0.5 ? S.pal.hot : S.pal.line); }
    },
  });
})();
