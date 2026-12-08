// "waiting": the bot has something to say but people are talking, so it waits for its turn, and the longer it waits
// the less patiently. Impatience p climbs from 0 to 1 over about 30 s of waiting:
//   p ~ 0    polite and calm: attentive face, a small speech bubble with slow dots, a quiet breath now and then
//   p ~ 0.3  a hand comes up, low and still; the false starts (a breath in, the mouth opens, it holds back) get closer
//   p ~ 0.6  the hand is up at head height and starts to wave; the eyes begin to hunt for a gap between the speakers
//   p = 1    bursting: chin up, eyes wide, brows high, a false start about every second with the hand reaching higher,
//            shoulders bouncing, the bubble shaking with fast dots
// Leaving and re-entering before the state has faded out keeps the level; everything also scales with the weight.
(function () {
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u)), lerp = (a, b, u) => a + (b - a) * u;
  const bump = (x, rise, hold, fall) => (x <= 0 ? 0 : x < rise ? sm(x / rise) : x < rise + hold ? 1 : 1 - sm((x - rise - hold) / fall));
  const INK = "#01140a", SKIN = "#3bc474", SKIN_SH = "#22914c", SHIRT = "#12602f", RAMP = 30;
  CradleFace.defineState("waiting", {
    fade: 7,
    pose: { browL: 0.2, browR: 0.2, lidL: 1.05, lidR: 1.05, mouthOpen: 0.04, smile: 0.2, headY: -0.08, glance: 0.4, lipSync: 0.6 },
    stiffness: { headY: 11, headX: 8, tilt: 8, browL: 14, browR: 14, mouthOpen: 30, jaw: 26, shrug: 13, pupilX: 28, mouthWidth: 18 },
    update(c) {
      const m = c.mem, on = c.state === "waiting", t = c.t;
      if (m.t0 == null || (!on && c.weight < 0.01)) { m.t0 = null; m.next = 0; m.at = -99; m.side = 1; m.lookAt = 0; m.look = 0; m.jab = 0; m.p = 0; m.amp = 0; }
      if (on && m.t0 == null) { m.t0 = t; m.next = t + 2.2; m.lookAt = t; }
      const p = m.t0 == null ? 0 : Math.pow(Math.min(1, (t - m.t0) / RAMP), 1.25); m.p = p;
      if (on && t > m.next) { m.at = t; m.amp = 0.3 + 0.7 * p; m.next = t + lerp(4.2, 0.95, p) + c.rnd() * lerp(1.6, 0.9, p); m.side = -m.side; }
      if (t > m.lookAt) { m.look = (c.rnd() < 0.5 ? -1 : 1) * (0.35 + 0.35 * c.rnd()); m.lookAt = t + lerp(1.6, 0.35, p) + c.rnd() * 0.6; } // hunting for a gap between the speakers
      const x = t - m.at, A = m.amp, go = A * bump(x, 0.09 + 0.1 * (1 - p), 0.16, 0.12 + 0.2 * (1 - p)), bite = A * bump(x - 0.3, 0.08, 0.22, 0.25), nod = A * bump(x - 0.34, 0.07, 0.03, 0.16);
      m.jab = go; // the hand reaches up with each attempt (read by the draw function)
      const hunt = sm((p - 0.4) / 0.4);
      return { browL: 0.55 * p + 0.25 * go - 0.3 * bite, browR: 0.55 * p + 0.25 * go - 0.3 * bite, browTiltL: 0.25 * p, browTiltR: 0.25 * p,
        lidL: 0.17 * p + 0.1 * go, lidR: 0.17 * p + 0.1 * go, pupilSize: 0.12 * p, squintL: 0.25 * bite, squintR: 0.25 * bite,
        mouthOpen: 0.1 * p + 0.5 * go - 0.14 * bite, jaw: 0.4 * go, mouthWidth: -0.08 * p - 0.2 * bite + 0.1 * go, smile: -0.08 * p - 0.1 * bite,
        headY: -0.22 * p - 0.3 * go + 0.4 * nod, headX: 0.12 * m.side * go + 0.04 * p * Math.sin(t * 7.3), tilt: 0.07 * m.side * (go + 0.5 * bite) + 0.015 * p * Math.sin(t * 5.1),
        glance: -0.4 * hunt, pupilX: m.look * hunt * (1 - go), pupilY: -0.1 * p, shrug: 0.12 * p + 0.22 * p * p * Math.pow(Math.sin(t * 6.4), 2) + 0.3 * go };
    },
    screen(g, w, c) {
      const S = c.style, m = c.mem, t = c.t, jab = m.jab || 0, p = m.p || 0, a = Math.min(1, w * 1.4);
      // a raised open hand (palm to the viewer), the forearm coming up from below the frame in one piece. It appears once
      // the wait has gone on a little, low and still at first, then higher, then waving and reaching with each attempt.
      const up = sm((p - 0.1) / 0.22), high = sm((p - 0.3) / 0.45), wave = sm((p - 0.5) / 0.35);
      if (up > 0.003) {
      g.save(); g.globalAlpha = a; g.beginPath(); g.rect(0, 86, 944, 474); g.clip(); // stay between the header and the footer
      const hx = c.head.x - 236, hy = lerp(535, 430, high) + (1 - sm(w) * up) * 300 - 30 * jab * (0.4 + 0.6 * high) - 5 * wave * Math.abs(Math.sin(t * 6.4));
      g.translate(hx, hy); g.scale(1.06, 1.06); g.rotate(-0.05 + 0.03 * Math.sin(t * 3.2));
      const arm = S.path().m(-27, 6).l(-40, 240, 6).l(46, 240, 2).l(29, 6, 6).pts; S.fill(g, arm, SKIN);
      S.fill(g, S.path().m(8, 6).l(14, 240).l(46, 240).l(29, 6).pts, SKIN_SH);
      S.ink(g, S.path().m(-27, 6).l(-40, 240, 6).pts, 4, 4.5, { taper: 0, color: INK }); S.ink(g, S.path().m(29, 6).l(46, 240, 6).pts, 4, 4.5, { taper: 0, color: INK });
      g.rotate(0.11 * wave * Math.sin(t * 6.4) + 0.08 * jab); // the wave, from the wrist
      const cap = (x, y, ang, L, wd) => { g.save(); g.translate(x, y); g.rotate(ang); const h = wd / 2, p = S.path().m(-h, 4).l(-h, -L + h, 4).q(-h, -L, 0, -L, 6).q(h, -L, h, -L + h, 6).l(h, 4, 4).pts;
        S.fill(g, p, SKIN); S.ink(g, p, 3.5, 4.5, { taper: 0, color: INK }); g.restore(); };
      const sp = 0.55 + 0.45 * high + 0.5 * jab; // fingers spread on each attempt
      cap(-31, -80, -0.2 * sp, 48, 21); cap(-10, -86, -0.07 * sp, 64, 22); cap(12, -86, 0.05 * sp, 70, 23); cap(33, -80, 0.17 * sp, 60, 22); // pinky .. index
      cap(34, -34, 0.85 + 0.15 * sp, 46, 27); // thumb, on the side nearest the head
      const palm = S.path().m(-27, 8).q(-44, -30, -41, -76, 8).q(-40, -92, -24, -92, 4).l(28, -92, 4).q(41, -90, 41, -74, 4).q(42, -30, 29, 8, 8).pts;
      S.fill(g, palm, SKIN); S.ink(g, palm, 3.5, 4.5, { taper: 0, color: INK });
      S.ink(g, S.path().m(-24, -48).q(0, -62, 24, -44, 8).pts, 1.5, 3, { color: INK }); S.ink(g, S.path().m(-18, -26).q(2, -36, 16, -14, 8).pts, 1.5, 3, { color: INK }); // palm creases
      g.restore();
      }
      // speech bubble: small and steady at first, bigger and shaking as patience runs out; the dots speed up
      const k = (0.5 + 0.5 * sm(w)) * (0.7 + 0.3 * p) * (1 + 0.06 * p * p * Math.sin(t * 12.8) + 0.12 * jab), x = c.head.x + 236, y = c.head.y - 96 - 10 * jab;
      g.globalAlpha = a; g.translate(x, y); g.rotate(0.07 * p * p * Math.sin(t * 12.8)); g.scale(k, k);
      const bw = 82, bh = 48, r = 26, bp = S.path().m(-bw + r, -bh).l(bw - r, -bh, 4).q(bw, -bh, bw, -bh + r, 6).l(bw, bh - r, 2).q(bw, bh, bw - r, bh, 6)
        .l(-bw * 0.35, bh, 3).l(-bw * 0.95, bh + 42, 3).l(-bw * 0.62, bh, 3).l(-bw + r, bh, 2).q(-bw, bh, -bw, bh - r, 6).l(-bw, -bh + r, 2).q(-bw, -bh, -bw + r, -bh, 6).pts;
      S.fill(g, bp, SHIRT); S.ink(g, bp, 4, 6, { closed: true, color: p > 0.6 ? S.pal.bright : S.pal.line });
      m.ph = (m.ph || 0); // dot phase is integrated in draw time so the speed can change without a jump
      const dph = t * lerp(0.8, 2.3, p);
      for (let i = 0; i < 3; i++) { let ph = (dph - i * 0.2) % 1; if (ph < 0) ph += 1; const u = bump(ph, 0.15, 0.08, 0.3), rr = 10 + 5 * u;
        S.fill(g, S.path().ell((i - 1) * 42, -9 * u, rr, rr, 20).pts, u > 0.4 ? S.pal.hot : S.pal.line); }
    },
  });
})();
