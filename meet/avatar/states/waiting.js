// "waiting": the bot has something to say but people are talking. It is visibly bursting to get a word in:
// leaning in with the chin up and eyes wide, brows high, a raised index finger that jabs upwards ("may I?"), and every
// second or so a false start: a sharp breath in, the mouth opens to begin, the finger goes up, then it bites it back
// with pressed lips and a quick nod. Between attempts the eyes flick from speaker to speaker looking for a gap and the
// shoulders bounce. A speech bubble by the head shakes with three fast dots. Everything scales with the weight.
(function () {
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const bump = (x, rise, hold, fall) => (x <= 0 ? 0 : x < rise ? sm(x / rise) : x < rise + hold ? 1 : 1 - sm((x - rise - hold) / fall));
  const INK = "#01140a", SKIN = "#3bc474", SKIN_SH = "#22914c", SHIRT = "#12602f";
  CradleFace.defineState("waiting", {
    fade: 8,
    pose: { browL: 0.75, browR: 0.75, browTiltL: 0.25, browTiltR: 0.25, lidL: 1.22, lidR: 1.22, pupilSize: 1.12, mouthOpen: 0.14, mouthWidth: 0.92, smile: 0.12,
      headY: -0.3, glance: 0, lipSync: 0.6, shrug: 0.12 },
    stiffness: { headY: 13, headX: 9, tilt: 9, browL: 16, browR: 16, mouthOpen: 34, jaw: 28, shrug: 14, pupilX: 30, mouthWidth: 20 },
    update(c) {
      const m = c.mem, on = c.state === "waiting", t = c.t;
      if (m.next == null || (!on && c.weight < 0.01)) { m.next = t + 0.35; m.at = -99; m.side = 1; m.lookAt = t; m.look = 0; m.jab = 0; }
      if (on && t > m.next) { m.at = t; m.next = t + 0.95 + c.rnd() * 0.9; m.side = -m.side; }
      if (t > m.lookAt) { m.look = (c.rnd() < 0.5 ? -1 : 1) * (0.35 + 0.35 * c.rnd()); m.lookAt = t + 0.35 + c.rnd() * 0.6; } // hunting for a gap between the speakers
      const x = t - m.at, go = bump(x, 0.09, 0.16, 0.12), bite = bump(x - 0.3, 0.08, 0.22, 0.25), nod = bump(x - 0.34, 0.07, 0.03, 0.16);
      m.jab = go; // the finger goes up with each attempt (read by the draw function)
      return { mouthOpen: 0.5 * go - 0.14 * bite, jaw: 0.4 * go, mouthWidth: -0.2 * bite + 0.1 * go, smile: -0.1 * bite,
        headY: -0.3 * go + 0.4 * nod, headX: 0.12 * m.side * go + 0.04 * Math.sin(t * 7.3), tilt: 0.07 * m.side * (go + 0.5 * bite) + 0.015 * Math.sin(t * 5.1),
        browL: 0.25 * go - 0.3 * bite, browR: 0.25 * go - 0.3 * bite, lidL: 0.1 * go, lidR: 0.1 * go, squintL: 0.25 * bite, squintR: 0.25 * bite,
        pupilX: m.look * (1 - go), pupilY: -0.1, shrug: 0.22 * Math.pow(Math.sin(t * 6.4), 2) + 0.3 * go };
    },
    screen(g, w, c) {
      const S = c.style, m = c.mem, t = c.t, jab = m.jab || 0, a = Math.min(1, w * 1.4);
      // raised hand with the index finger up, coming from the lower left, jabbing with each attempt
      g.save(); g.globalAlpha = a; g.beginPath(); g.rect(0, 86, 944, 474); g.clip(); // stay between the header and the footer
      const hx = c.head.x - 268, hy = 566 + (1 - sm(w)) * 190 - 30 * jab - 7 * Math.abs(Math.sin(t * 6.4));
      g.translate(hx, hy); g.rotate(-0.1 + 0.05 * Math.sin(t * 6.4) - 0.06 * jab);
      const sleeve = S.path().m(-44, 10).l(-36, -92, 4).l(40, -92, 4).l(52, 10, 4).pts; S.fill(g, sleeve, SHIRT); S.ink(g, sleeve, 4, 5, { taper: 0, color: S.pal.line });
      const fist = S.path().m(-34, -92).q(-42, -150, -22, -168, 8).l(26, -172, 4).q(44, -150, 36, -92, 8).pts; S.fill(g, fist, SKIN);
      g.save(); S.trace(g, fist); g.clip(); g.fillStyle = SKIN_SH; g.fillRect(12, -180, 40, 100); g.restore();
      const finger = S.path().m(-22, -160).l(-21, -236, 4).q(-11, -252, -1, -236, 8).l(0, -160, 4).pts; S.fill(g, finger, SKIN); S.ink(g, finger, 3.5, 4.5, { taper: 0, color: INK });
      S.ink(g, fist, 3.5, 4.5, { taper: 0, closed: true, color: INK });
      for (let i = 0; i < 3; i++) S.ink(g, S.path().m(2 + i * 13, -168).q(8 + i * 13, -146, 4 + i * 13, -132, 6).pts, 1.5, 3.5, { color: INK }); // curled fingers
      S.ink(g, S.path().m(-34, -118).q(-52, -128, -44, -148, 6).q(-36, -156, -28, -142, 6).pts, 3, 4, { taper: 0.1, color: INK }); // thumb
      g.restore();
      // speech bubble, shaking, with fast dots
      const k = (0.55 + 0.45 * sm(w)) * (1 + 0.06 * Math.sin(t * 12.8) + 0.12 * jab), x = c.head.x + 272, y = c.head.y - 84 - 10 * jab;
      g.globalAlpha = a; g.translate(x, y); g.rotate(0.07 * Math.sin(t * 12.8)); g.scale(k, k);
      const bw = 82, bh = 48, r = 26, p = S.path().m(-bw + r, -bh).l(bw - r, -bh, 4).q(bw, -bh, bw, -bh + r, 6).l(bw, bh - r, 2).q(bw, bh, bw - r, bh, 6)
        .l(-bw * 0.35, bh, 3).l(-bw * 0.95, bh + 42, 3).l(-bw * 0.62, bh, 3).l(-bw + r, bh, 2).q(-bw, bh, -bw, bh - r, 6).l(-bw, -bh + r, 2).q(-bw, -bh, -bw + r, -bh, 6).pts;
      S.fill(g, p, SHIRT); S.ink(g, p, 4, 6, { closed: true, color: S.pal.bright });
      for (let i = 0; i < 3; i++) { let ph = (t * 2.3 - i * 0.2) % 1; if (ph < 0) ph += 1; const u = bump(ph, 0.15, 0.08, 0.3), rr = 10 + 5 * u;
        S.fill(g, S.path().ell((i - 1) * 42, -9 * u, rr, rr, 20).pts, u > 0.4 ? S.pal.hot : S.pal.line); }
    },
  });
})();
