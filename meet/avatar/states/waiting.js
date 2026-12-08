// "waiting": the bot has something to say but people are talking. It is visibly bursting to get a word in:
// leaning in with the chin up and eyes wide, brows high, a raised open hand that waves and reaches higher ("may I?"), and every
// second or so a false start: a sharp breath in, the mouth opens to begin, the hand goes up, then it bites it back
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
      m.jab = go; // the hand reaches up with each attempt (read by the draw function)
      return { mouthOpen: 0.5 * go - 0.14 * bite, jaw: 0.4 * go, mouthWidth: -0.2 * bite + 0.1 * go, smile: -0.1 * bite,
        headY: -0.3 * go + 0.4 * nod, headX: 0.12 * m.side * go + 0.04 * Math.sin(t * 7.3), tilt: 0.07 * m.side * (go + 0.5 * bite) + 0.015 * Math.sin(t * 5.1),
        browL: 0.25 * go - 0.3 * bite, browR: 0.25 * go - 0.3 * bite, lidL: 0.1 * go, lidR: 0.1 * go, squintL: 0.25 * bite, squintR: 0.25 * bite,
        pupilX: m.look * (1 - go), pupilY: -0.1, shrug: 0.22 * Math.pow(Math.sin(t * 6.4), 2) + 0.3 * go };
    },
    screen(g, w, c) {
      const S = c.style, m = c.mem, t = c.t, jab = m.jab || 0, a = Math.min(1, w * 1.4);
      // a raised open hand (palm to the viewer, fingers spread), the forearm coming up from below the frame in one piece.
      // It waves in small quick strokes and reaches higher with each attempt.
      g.save(); g.globalAlpha = a; g.beginPath(); g.rect(0, 86, 944, 474); g.clip(); // stay between the header and the footer
      const hx = c.head.x - 285, hy = 452 + (1 - sm(w)) * 260 - 34 * jab - 5 * Math.abs(Math.sin(t * 6.4));
      g.translate(hx, hy); g.scale(1.18, 1.18); g.rotate(-0.05 + 0.03 * Math.sin(t * 3.2));
      const arm = S.path().m(-27, 6).l(-40, 240, 6).l(46, 240, 2).l(29, 6, 6).pts; S.fill(g, arm, SKIN);
      S.fill(g, S.path().m(8, 6).l(14, 240).l(46, 240).l(29, 6).pts, SKIN_SH);
      S.ink(g, S.path().m(-27, 6).l(-40, 240, 6).pts, 4, 4.5, { taper: 0, color: INK }); S.ink(g, S.path().m(29, 6).l(46, 240, 6).pts, 4, 4.5, { taper: 0, color: INK });
      g.rotate(0.11 * Math.sin(t * 6.4) + 0.08 * jab); // the wave, from the wrist
      const cap = (x, y, ang, L, wd) => { g.save(); g.translate(x, y); g.rotate(ang); const h = wd / 2, p = S.path().m(-h, 4).l(-h, -L + h, 4).q(-h, -L, 0, -L, 6).q(h, -L, h, -L + h, 6).l(h, 4, 4).pts;
        S.fill(g, p, SKIN); S.ink(g, p, 3.5, 4.5, { taper: 0, color: INK }); g.restore(); };
      const sp = 1 + 0.5 * jab; // fingers spread on each attempt
      cap(-31, -80, -0.2 * sp, 48, 21); cap(-10, -86, -0.07 * sp, 64, 22); cap(12, -86, 0.05 * sp, 70, 23); cap(33, -80, 0.17 * sp, 60, 22); // pinky .. index
      cap(34, -34, 0.85 + 0.15 * sp, 46, 27); // thumb, on the side nearest the head
      const palm = S.path().m(-27, 8).q(-44, -30, -41, -76, 8).q(-40, -92, -24, -92, 4).l(28, -92, 4).q(41, -90, 41, -74, 4).q(42, -30, 29, 8, 8).pts;
      S.fill(g, palm, SKIN); S.ink(g, palm, 3.5, 4.5, { taper: 0, color: INK });
      S.ink(g, S.path().m(-24, -48).q(0, -62, 24, -44, 8).pts, 1.5, 3, { color: INK }); S.ink(g, S.path().m(-18, -26).q(2, -36, 16, -14, 8).pts, 1.5, 3, { color: INK }); // palm creases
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
