// "atomic": the welcome. A one-shot test-site sequence drawn in the house style (flat phosphor tone bands, dark ink
// silhouettes), modelled on Nevada test photographs (Upshot-Knothole Badger, Teapot Apple-2/Bee/MET): a night desert,
// a bright horizon, Joshua trees in the foreground for scale, a white-hot cauliflower fireball that climbs into a
// thick-stemmed mushroom over a wide boiling dust skirt, a halo in the sky.
//   0.0 s  detonation: the whole screen goes white, then the white shrinks into the fireball's halo
//   0.3 s  the cloud climbs (about 4 s); the shock front arcs across the sky and races over the desert floor
//   4.5 s  the front reaches the camera: the trees whip, the picture shakes and the screen goes completely white
//   5.4 s  the white fades and the figure is there. After that the state draws nothing (it is the normal face).
// The cloud is a per-pixel field at half resolution: an analytic shape (cap, stem, skirt) displaced and shaded by
// cellular "cauliflower" lobes that stream up the stem and roll over the cap, quantised to flat tones.
(function () {
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const bump = (x, rise, hold, fall) => (x <= 0 ? 0 : x < rise ? sm(x / rise) : x < rise + hold ? 1 : 1 - sm((x - rise - hold) / fall));
  const W = 944, H = 616, TOP = 86, BOT = 560, HZ = 462, CX = 472, UNIT = 215, SC = 2;
  const T_HIT = 4.45, T_WHITE = 5.0, T_HOLD = 0.4, T_REVEAL = 1.3, T_END = T_WHITE + T_HOLD + T_REVEAL;
  const LW = Math.ceil(W / SC), LH = Math.ceil(H / SC), R0 = Math.floor(TOP / SC), R1 = Math.ceil(BOT / SC);
  const PALHEX = ["#010903", "#02140a", "#062a14", "#0c4623", "#15693a", "#229450", "#3bc474", "#7df0a6", "#d8ffe4"];
  const PAL = PALHEX.map((h) => { const n = parseInt(h.slice(1), 16); return (255 << 24) | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | (n >> 16); });
  const NT = 64, TA = new Float32Array(NT * NT), TB = new Float32Array(NT * NT);
  { let s = 987654321; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); for (let i = 0; i < NT * NT; i++) { TA[i] = 0.12 + 0.76 * r(); TB[i] = 0.12 + 0.76 * r(); } }
  // cellular lobes: 1 at a cell's feature point, falling like a hemisphere to 0 at ~0.8 cells; periodic in y with period P
  function bulb(x, y, P) {
    const xi = Math.floor(x), yi = Math.floor(y); let m = 9;
    for (let j = -1; j <= 1; j++) { const yy = yi + j, row = ((((yy % P) + P) % P) & 63) * NT;
      for (let i = -1; i <= 1; i++) { const xx = xi + i, k = row + (xx & 63), dx = xx + TA[k] - x, dy = yy + TB[k] - y, d = dx * dx + dy * dy; if (d < m) m = d; } }
    m = 1 - m * 1.55; return m > 0 ? Math.sqrt(m) : 0;
  }
  const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), x0 = xi & 63, x1 = (xi + 1) & 63, y0 = (yi & 63) * NT, y1 = ((yi + 1) & 63) * NT;
    const a = TA[y0 + x0], b = TA[y0 + x1], c = TA[y1 + x0], d = TA[y1 + x1]; return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  let low = null, img = null, px = null;

  function render(t, age) {
    const g = 1 - Math.pow(1 - Math.min(1, age / 4.4), 2.4);
    const hc = 0.2 + 0.98 * g, a = 0.17 + 0.5 * g, b = 0.15 + 0.27 * g, rs0 = 0.09 + 0.19 * g;
    const heat = Math.exp(-age * 0.3), sp = 0.25 + 1.9 * (1 - Math.exp(-age * 0.5)), hd0 = 0.07 + 0.2 * (1 - Math.exp(-age * 0.7));
    const cyr = hc - 0.12 * b, KP = 10 / (2 * Math.PI), skyI = 0.45 + 2.2 * heat;
    const xb = Math.max(a * 1.5, sp) + 0.3, yb = hc + b * 1.5 + 0.15;
    const arcR = 1.15 * (age - 0.25), arcA = Math.max(0, 1 - age / 2.6);          // shock front in the air
    const tau = Math.max(0, (age - 0.5) / (T_HIT - 0.5)), sF = 0.46 * Math.pow(Math.min(1.15, tau), 2.3); // and on the ground, racing at the camera
    for (let j = R0; j < R1; j++) {
      const y = (HZ - (j + 0.5) * SC) / UNIT, row = j * LW;
      for (let i = 0; i < LW; i++) {
        const x = ((i + 0.5) * SC - CX) / UNIT, ax = x < 0 ? -x : x;
        let idx;
        if (y < 0) { // desert floor: black, the horizon burning, the fireball mirrored in the haze, the shock front and its dust
          const s = -y, front = sF * (1 - 0.05 * x * x), ds = front - s;
          let v = 0.6 + 4.4 * heat * Math.exp(-s * 22) * Math.exp(-ax * 0.55) + (s < 0.014 ? 2.2 + 3 * heat : 0);
          if (sF > 0.003 && ds > 0) { const wall = Math.exp(-ds / (0.02 + 0.25 * front)); // dust thrown up behind the front, thickest right behind it
            v += wall * (2.6 + 2.2 * bulb(x * 9 / (0.3 + s * 3) + 7, s * 60 - t * 3, 64)) + 1.1 * (1 - wall) * vn(x * 3 + 5, s * 30 - t); if (ds < 0.006 + 0.03 * front) v += 3.4; }
          idx = v < 0 ? 0 : v > 8 ? 8 : v | 0;
        } else {
          let inCloud = false, lit = 0;
          if (ax < xb && y < yb) {
            const dy = y - hc, bb = dy > 0 ? b : b * 0.55, qc = Math.sqrt((x * x) / (a * a) + (dy * dy) / (bb * bb));
            let Fc = 1 - qc; const tx = ax - 0.6 * a, ty = y - (hc - 0.32 * b), Ft = 1 - Math.sqrt(tx * tx + ty * ty) / (0.52 * b); if (Ft > Fc) Fc = Ft;
            let Fs = -9; if (y < hc) { const up = hc - 0.5 * b - y, rs = rs0 * (1 + 0.9 * Math.exp(-y * 5) + 0.7 * Math.exp(-(up > 0 ? up : 0) * 5) + 0.12 * Math.sin(y * 9 - t * 1.5)); Fs = 1 - ax / rs; }
            let Fd = -9; if (ax < sp) { const e = ax / sp, hd = hd0 * Math.pow(1 - e * e, 0.55) * (0.75 + 0.25 * Math.exp(-ax * 2)) + 0.012; Fd = 1 - y / hd; }
            let F = Fc > Fs ? Fc : Fs; const part = Fd > F ? 2 : Fc >= F ? 0 : 1; if (Fd > F) F = Fd;
            if (F > -0.5) {
              // lobes: streaming up in the stem and skirt, rolling over around the cap's ring core
              const wy = sm((y - (hc - b * 0.95)) / (b * 0.5)), wp = wy * sm(ax / (0.28 * a));
              let B1 = 0, B2 = 0;
              if (wp < 0.999) { const sx = part === 2 ? x * 4.4 + (x < 0 ? -1 : 1) * t * 0.25 : x * 4.2; B1 = bulb(sx + 40, y * 4.2 - t * (part === 2 ? 0.25 : 0.7), 64); B2 = bulb(sx * 2.3 + 9, y * 9.5 - t * 1.3, 64); }
              if (wp > 0.001) { const rx = ax - 0.5 * a, ry = y - cyr, th = Math.atan2(ry, rx), rho = Math.sqrt(rx * rx + ry * ry);
                const P1 = bulb(rho * 4.6 / (0.5 + g) + (x < 0 ? 0 : 23), (th + t * 0.32) * KP + 64, 10), P2 = bulb(rho * 10 / (0.5 + g) + (x < 0 ? 3 : 31), (th + t * 0.45) * KP * 2 + 64, 20);
                B1 = B1 * (1 - wp) + P1 * wp; B2 = B2 * (1 - wp) + P2 * wp; }
              F += (B1 - 0.55) * (part === 2 ? 0.55 : 0.34) + (B2 - 0.5) * 0.12;
              if (F > 0) { inCloud = true;
                const core = Math.exp(-qc * qc * 1.3) + (y < hc ? 0.75 * Math.exp(-(ax * ax) / (rs0 * rs0 * 1.6)) * Math.exp(-y * 0.6) : 0);
                // light: each lobe is bright on its crown and dark in the creases; the top is white-hot, the underside and the skirt are in shadow
                lit = 0.1 + 0.42 * B1 + 0.2 * B2 + 0.16 * (dy > 0 ? dy / b : dy / (b * 2)) - 0.1 * (x / (a + 0.3)) + 1.15 * heat * core + (part === 2 ? -0.12 + 0.5 * heat * Math.exp(-ax * 1.6) : 0);
                if (F < 0.07) lit -= 0.14;
              }
            }
          }
          if (inCloud) { const v = 2.2 + lit * 6.8; idx = v < 2 ? 2 : v > 8 ? 8 : v | 0; }
          else { // night sky: flat halo bands around the fireball, the shock front as a thin bright arc
            const ddy = (y - hc * 0.9) * 1.1, d = Math.sqrt(x * x + ddy * ddy), d0 = Math.sqrt(x * x + y * y);
            let v = skyI * Math.exp(-d * 1.05) * 3.2 + 1.3 * heat * Math.exp(-y * 4) + 0.3 * vn(x * 1.3 + 7, y * 1.3 + t * 0.05);
            if (arcA > 0 && d0 > arcR - 0.022 && d0 < arcR) v += 1 + 1.4 * arcA;
            idx = v < 0 ? 0 : v > 7 ? 7 : v | 0;
          }
        }
        px[row + i] = PAL[idx];
      }
    }
  }

  // a Joshua tree silhouette: trunk, forked arms, spiky tufts. Drawn black in front of the horizon, for scale.
  function tree(g, S, x, base, h, lean, seed) {
    g.save(); g.translate(x, base); g.transform(1, 0, lean, 1, 0, 0);
    const ink = (p, w) => S.ink(g, p, w, w, { taper: 0, color: "#010903" });
    const tuft = (tx, ty, r) => { const p = S.path(); for (let i = 0; i <= 26; i++) { const a = -Math.PI * 1.15 + (i / 26) * Math.PI * 1.3, rr = i % 2 ? r : r * 0.34; i ? p.l(tx + Math.cos(a) * rr, ty + Math.sin(a) * rr) : p.m(tx + Math.cos(a) * rr, ty + Math.sin(a) * rr); } S.fill(g, p.pts, "#010903"); };
    ink([0, 0, 2, -h * 0.55], h * 0.075);
    const arms = seed ? [[2, -h * 0.5, -h * 0.2, -h * 0.82], [2, -h * 0.55, h * 0.16, -h], [-h * 0.1, -h * 0.66, -h * 0.3, -h * 0.72]] : [[2, -h * 0.5, h * 0.24, -h * 0.8], [2, -h * 0.55, -h * 0.1, -h], [h * 0.12, -h * 0.65, h * 0.34, -h * 0.6]];
    for (const [x0, y0, x1, y1] of arms) { ink([x0, y0, x1, y1], h * 0.055); tuft(x1, y1, h * 0.17); }
    g.restore();
  }

  CradleFace.defineState("atomic", {
    fade: 3.5,
    pose: {},
    update(c) {
      const m = c.mem, on = c.state === "atomic";
      if (m.t0 == null || (!on && c.weight < 0.01)) { m.t0 = -99; m.on = false; m.fresh = true; }
      if (on && !m.on) { m.on = true; if (m.fresh) m.t0 = c.t; m.fresh = false; } // re-entering mid-fade keeps the sequence where it was
      if (!on) m.on = false;
      const age = c.t - m.t0; // the figure arrives looking at you
      return age < T_END + 0.6 ? { browL: 0.25, browR: 0.25, smile: 0.2, glance: -0.8 } : {};
    },
    screen(g, w, c) {
      const S = c.style, m = c.mem, age = c.t - (m.t0 == null ? c.t : m.t0);
      if (age > T_END) return;
      const scene = age < T_WHITE + T_HOLD ? 1 : 0;
      if (scene) {
        if (!low) { low = document.createElement("canvas"); low.width = LW; low.height = LH; img = low.getContext("2d").createImageData(LW, LH); px = new Uint32Array(img.data.buffer); px.fill(PAL[0]); }
        m.fr = (m.fr || 0) + 1; if (m.fr % 2 === 1 || age < 0.5) { render(c.t, age); low.getContext("2d").putImageData(img, 0, 0); } // the field is recomputed every other frame
        const hit = bump(age - T_HIT + 0.25, 0.25, 0.5, 0.3), shake = (7 * Math.exp(-age * 1.1) + 13 * hit) * Math.sin(c.t * 43);
        g.save(); g.beginPath(); g.rect(0, TOP, W, BOT - TOP); g.clip();
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
        g.globalAlpha = sm(Math.min(1, w * 1.25)); g.drawImage(low, shake - 14, shake * 0.6 - 10, LW * SC + 28, LH * SC + 20);
        const lean = 0.03 * Math.sin(c.t * 1.3) - 0.5 * hit - 0.06 * hit * Math.sin(c.t * 31); // the trees whip when the front arrives
        tree(g, S, 150 + shake, BOT + 6, 150, lean, 0); tree(g, S, 800 + shake, BOT + 8, 118, lean * 0.9, 1); tree(g, S, 640 + shake, BOT + 4, 62, lean * 0.8, 0); tree(g, S, 300 + shake, BOT + 4, 50, lean * 0.8, 1);
        g.restore();
      }
      // white: the detonation flash, then the blast reaching the camera, held, then fading to reveal the figure
      const k = Math.min(1, w * 14), flash = bump(age, 0.05, 0.2, 1.1);
      const white = age < T_WHITE ? Math.max(flash, sm((age - T_HIT + 0.1) / (T_WHITE - T_HIT + 0.1))) : 1 - sm((age - T_WHITE - T_HOLD) / T_REVEAL);
      if (white > 0.004) { g.globalAlpha = white * (age < 1.5 ? k : Math.min(1, w * 3)); g.fillStyle = "#f2fff6"; g.fillRect(-10, -10, W + 20, H + 20); }
    },
  });
})();
