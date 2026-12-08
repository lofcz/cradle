// "atomic": the figure is replaced by a test-site shot of a mushroom cloud, in the style of a posterised archive
// photograph on the phosphor: a turbulent density field (stem, rolling cap, ground surge) computed per pixel at a third
// of the resolution, lit from within while the fireball is hot, and quantised to flat tone bands.
// Entry: a white flash covers the swap, the fireball lifts off and the cloud climbs for ~4 s, a shock front runs along
// the ground, the picture shakes. Hold: the cap keeps rolling over, the stem keeps streaming up, the glow cools.
// Exit: the whole picture fades with the weight. Screen space, between the header and the footer.
(function () {
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const bump = (x, rise, hold, fall) => (x <= 0 ? 0 : x < rise ? sm(x / rise) : x < rise + hold ? 1 : 1 - sm((x - rise - hold) / fall));
  const W = 944, H = 616, TOP = 86, BOT = 560, HZ = 468, CX = 472, UNIT = 222, SC = 2;
  const LW = Math.ceil(W / SC), LH = Math.ceil(H / SC), R0 = Math.floor(TOP / SC), R1 = Math.ceil(BOT / SC);
  // palette, dark to bright (ABGR for the Uint32 view)
  const PALHEX = ["#010903", "#02140a", "#062a14", "#0c4623", "#15693a", "#229450", "#3bc474", "#7df0a6", "#d8ffe4"];
  const PAL = PALHEX.map((h) => { const n = parseInt(h.slice(1), 16); return (255 << 24) | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | (n >> 16); });
  // value noise, periodic in y with period P (so the polar lookup in the cap has no seam)
  const NT = 64, TAB = new Float32Array(NT * NT); { let s = 987654321; for (let i = 0; i < NT * NT; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; TAB[i] = s / 4294967296; } }
  function vn(x, y, P) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const x0 = xi & 63, x1 = (xi + 1) & 63, y0 = (((yi % P) + P) % P) * NT, y1 = ((((yi + 1) % P) + P) % P) * NT;
    const a = TAB[y0 + x0], b = TAB[y0 + x1], c = TAB[y1 + x0], d = TAB[y1 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x, y, P) => (vn(x, y, P) * 0.5 + vn(x * 2 + 17, y * 2, Math.min(64, P * 2)) * 0.3 + vn(x * 4 + 5, y * 4, Math.min(64, P * 4)) * 0.2) * 2 - 1;
  let low = null, img = null, px = null;

  function render(t, age) {
    const g = 1 - Math.pow(1 - Math.min(1, age / 4.2), 2.6), late = Math.max(0, age - 4.2);
    const hc = 0.2 + 0.98 * g + 0.04 * (1 - Math.exp(-late * 0.12)), a = 0.15 + 0.6 * g + 0.04 * (1 - Math.exp(-late * 0.1)), b = 0.11 + 0.25 * g;
    const heat = Math.exp(-age * 0.42), rs0 = 0.065 + 0.075 * g, sp = 0.15 + 1.0 * (1 - Math.exp(-age * 0.55)), hd0 = 0.05 + 0.09 * (1 - Math.exp(-age * 0.8));
    const ringR = age * 0.85, ringA = Math.exp(-age * 0.55), cyr = hc - 0.1 * b, K = 8 / (2 * Math.PI);
    const xb = Math.max(a * 1.45, sp) + 0.25, yb = hc + b * 1.5 + 0.1, skyI = 0.55 + 1.3 * heat;
    for (let j = R0; j < R1; j++) {
      const y = (HZ - (j + 0.5) * SC) / UNIT, row = j * LW;
      for (let i = 0; i < LW; i++) {
        const x = ((i + 0.5) * SC - CX) / UNIT, ax = x < 0 ? -x : x;
        let idx;
        if (y < 0) { // ground: flat tones, a glow near the horizon while hot, the shock front running outwards
          const rho = Math.sqrt(x * x + y * y * 30), dr = rho - ringR;
          let v = 1.2 + 1.6 * heat * Math.exp(y * 9) * Math.exp(-ax * 0.9);
          if (dr > -0.1 && dr < 0.02 + 0.03 * ringR) v += 2.6 * ringA; else if (dr < 0) v += 0.5 * ringA * Math.exp(dr * 2);
          idx = v < 0 ? 0 : v > 5 ? 5 : v | 0;
        } else {
          let F = -9, lit = 0, inCloud = false;
          if (ax < xb && y < yb) {
            // undisturbed shape: cap ellipse with a flatter underside + the roll curling under, stem with flares, ground surge
            const dy = y - hc, bb = dy > 0 ? b : b * 0.5, qc = Math.sqrt((x * x) / (a * a) + (dy * dy) / (bb * bb));
            let Fc = 1 - qc; const tx = ax - 0.62 * a, ty = y - (hc - 0.3 * b), Ft = 1 - Math.sqrt(tx * tx + ty * ty) / (0.5 * b); if (Ft > Fc) Fc = Ft;
            let Fs = -9; if (y < hc) { const up = hc - 0.45 * b - y, rs = rs0 * (1 + 2.4 * Math.exp(-y * 7) + 1.3 * Math.exp(-(up > 0 ? up : 0) * 6)); Fs = 1 - ax / rs; }
            let Fd = -9; if (ax < sp) { const e = ax / sp, hd = hd0 * (1 - e * e) + 0.012; Fd = 1 - y / hd; }
            F = Fc > Fs ? Fc : Fs; if (Fd > F) F = Fd;
            if (F > -0.75) {
              // turbulence: streaming upwards in the stem and on the axis, rolling over around the cap's ring core
              const wy = sm((y - (hc - b * 0.9)) / (b * 0.5)), wp = wy * sm(ax / (0.3 * a));
              let n = 0, n2 = 0;
              if (wp < 0.999) { n = fbm(x * 5.2 + 40, y * 5.2 - t * 0.85, 64); n2 = vn(x * 11 + 9, y * 11 - t * 1.5, 64); }
              if (wp > 0.001) { const rx = ax - 0.5 * a, ry = y - cyr, th = Math.atan2(ry, rx), rho = Math.sqrt(rx * rx + ry * ry);
                const np = fbm(rho * 7 + (x < 0 ? 0 : 23), (th + t * 0.42) * K + 64, 8), np2 = vn(rho * 15 + (x < 0 ? 3 : 31), (th + t * 0.6) * K * 2 + 64, 16);
                n = n * (1 - wp) + np * wp; n2 = n2 * (1 - wp) + np2 * wp; }
              const amp = Fc >= F ? 0.3 : Fd >= F ? 0.4 : 0.22;
              F += n * amp;
              if (F > 0) { inCloud = true;
                // light: from the upper left, darker under the cap, glowing from inside while the fireball is hot
                const core = Math.exp(-qc * qc * 1.6) + (y < hc ? 0.5 * Math.exp(-(ax * ax) / (rs0 * rs0 * 2.2)) : 0);
                lit = 0.46 + 0.3 * n + 0.2 * (n2 - 0.5) + 0.22 * (dy > 0 ? dy / b : dy / (b * 2.2)) - 0.22 * (x / (a + 0.2)) + 1.35 * heat * core;
                if (F < 0.09) lit -= 0.16; // darker rim: the silhouette reads against the glow
              }
            }
          }
          if (inCloud) { const v = 2.6 + lit * 6.6; idx = v < 2 ? 2 : v > 8 ? 8 : v | 0; }
          else { // sky: flat bands of glow around the fireball, a lighter band over the horizon
            const ddx = x, ddy = (y - hc * 0.85) * 1.15, d = Math.sqrt(ddx * ddx + ddy * ddy);
            const v = skyI * Math.exp(-d * 1.25) * 3.4 + 1.5 * Math.exp(-y * 3.2) + 0.25 * vn(x * 1.3 + 7, y * 1.3 + t * 0.05, 64);
            idx = v < 0 ? 0 : v > 6 ? 6 : v | 0;
          }
        }
        px[row + i] = PAL[idx];
      }
    }
  }

  CradleFace.defineState("atomic", {
    fade: 3.5,
    pose: { glance: 0, lipSync: 0.3 },
    update(c) {
      const m = c.mem, on = c.state === "atomic";
      if (m.t0 == null || (!on && c.weight < 0.01)) { m.t0 = -99; m.on = false; m.fresh = true; }
      if (on && !m.on) { m.on = true; if (m.fresh) m.t0 = c.t; m.fresh = false; } // re-entering mid-fade keeps the cloud where it was
      if (!on) m.on = false;
      return {};
    },
    screen(g, w, c) {
      const age = c.t - (c.mem.t0 == null ? c.t : c.mem.t0);
      if (!low) { low = document.createElement("canvas"); low.width = LW; low.height = LH; img = low.getContext("2d").createImageData(LW, LH); px = new Uint32Array(img.data.buffer); px.fill(PAL[0]); }
      c.mem.fr = (c.mem.fr || 0) + 1; if (c.mem.fr % 2 === 1) { render(c.t, age); low.getContext("2d").putImageData(img, 0, 0); } // the field is recomputed every other frame
      const shake = 6 * Math.exp(-age * 0.9) * Math.sin(c.t * 41);
      g.beginPath(); g.rect(0, TOP, W, BOT - TOP); g.clip();
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
      g.globalAlpha = sm(Math.min(1, w * 1.25)); g.drawImage(low, shake - 8, shake * 0.6 - 6, LW * SC + 16, LH * SC + 12);
      const fl = bump(age, 0.06, 0.1, 0.9) * Math.min(1, w * 14); // the flash that hides the swap
      if (fl > 0.01) { g.globalAlpha = fl; g.fillStyle = c.style.pal.hot; g.fillRect(0, TOP, W, BOT - TOP); }
    },
  });
})();
