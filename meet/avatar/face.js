// The bot's face: an original 1950s-cartoon head drawn in phosphor green on a CRT, driven live in Meet (page.js) and by HyperFrames (index.html).
// Every feature is a critically damped spring chasing a target pose, so changing state never jumps: poses only move targets.
// States: idle, listening, speaking (both automatic from audio levels), working, happy, confused (set by the host).
(function (G) {
  const PH = "#6dff9c", SKIN = "#0a2414", INK = "#021008";
  const POSES = {
    idle:      {},
    listening: { smile: .25, browL: .22, browR: .22, tilt: .07, py: .05, look: .3 },
    speaking:  { smile: .45, browL: .12, browR: .12, look: .35 },
    working:   { smile: 0, width: .55, shift: .38, browL: -.15, browR: .7, browTilt: .25, px: .7, py: -.75, tilt: -.07, look: .12, work: 1 },
    happy:     { smile: 1, squint: .85, browL: .35, browR: .35, tilt: .05, look: .3 },
    confused:  { smile: -.35, width: .7, shift: -.22, browL: .65, browR: -.25, browTilt: -.3, tilt: .13, px: -.35, py: .1, look: .2 },
  };
  const BASE = { smile: .35, width: 1, shift: 0, browL: 0, browR: 0, browTilt: 0, squint: 0, px: 0, py: 0, tilt: 0, look: 1, work: 0 };
  // stiffness per feature (rad/s): high for lips and lids, low for head and brows so they glide
  const W = { tilt: 5, hx: 4, hy: 6, browL: 9, browR: 9, browTilt: 8, eye: 38, squint: 9, px: 14, py: 14, smile: 7, open: 32, width: 12, shift: 7, work: 5 };

  function create(canvas, opts) {
    opts = opts || {};
    const g = canvas.getContext("2d"), Wd = canvas.width, Ht = canvas.height;
    let seed = opts.seed || 7; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) % 100000) / 100000; };
    const sp = {}; for (const k in W) sp[k] = { x: k === "eye" || k === "width" ? 1 : k === "smile" ? .35 : 0, v: 0 };
    let t = 0, blinkUntil = -1, blinkNext = 1.5, glanceNext = 2, gx = 0, gy = 0, speakHold = 0, hearHold = 0, spk = 0, state = "idle";
    // static layers: background glow, scanlines, vignette
    const layer = (fn) => { const c = document.createElement("canvas"); c.width = Wd; c.height = Ht; fn(c.getContext("2d")); return c; };
    const bg = layer((c) => { const r = c.createRadialGradient(Wd / 2, Ht * .45, 40, Wd / 2, Ht * .45, Wd * .7); r.addColorStop(0, "#0b3a1d"); r.addColorStop(1, "#010803"); c.fillStyle = r; c.fillRect(0, 0, Wd, Ht); });
    const fx = layer((c) => {
      c.fillStyle = "rgba(0,0,0,.22)"; for (let y = 0; y < Ht; y += 4) c.fillRect(0, y, Wd, 2);
      const v = c.createRadialGradient(Wd / 2, Ht / 2, Ht * .35, Wd / 2, Ht / 2, Wd * .62); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.75)"); c.fillStyle = v; c.fillRect(0, 0, Wd, Ht);
    });

    function step(dt, inp) {
      inp = inp || {};
      const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
      const speak = inp.speak || 0, hear = inp.hear || 0;
      if (speak > .03) speakHold = t + .3; if (hear > .06) hearHold = t + .7;
      spk = Math.max(speak, spk * Math.exp(-dt * 10));
      state = POSES[inp.state] && inp.state !== "idle" ? inp.state : t < speakHold ? "speaking" : t < hearHold ? "listening" : "idle";
      if (state !== "speaking" && t < speakHold && state !== "working") state = "speaking";
      const p = Object.assign({}, BASE, POSES[state]);
      if (t > glanceNext) { gx = rnd() * 1.2 - .6; gy = rnd() * .8 - .4; glanceNext = t + 1.2 + rnd() * 3; }
      if (t > blinkNext) { blinkUntil = t + .11; blinkNext = t + (rnd() < .15 ? .25 : 2.2 + rnd() * 3.5); }
      const open = Math.min(1, spk * 1.9);
      const tg = {
        tilt: p.tilt + .025 * Math.sin(t * .45) + (state === "speaking" ? .02 * Math.sin(t * 1.9) : 0),
        hx: 8 * Math.sin(t * .6) + 4 * Math.sin(t * 1.7),
        hy: 5 * Math.sin(t * .9) - open * 7 + (state === "listening" ? 4 * Math.sin(t * 2.4) : 0),
        browL: p.browL + open * .3, browR: p.browR + open * .3, browTilt: p.browTilt,
        eye: t < blinkUntil ? 0 : 1, squint: p.squint,
        px: p.px + gx * p.look, py: p.py + gy * p.look * .6,
        smile: p.smile, open, width: p.width - open * .2, shift: p.shift, work: p.work,
      };
      for (let i = 0; i < n; i++) for (const k in W) { const s = sp[k], w = W[k]; s.v += (w * w * (tg[k] - s.x) - 2 * w * s.v) * h; s.x += s.v * h; }
      t += dt;
    }

    function draw() {
      const v = (k) => sp[k].x;
      g.save(); g.drawImage(bg, 0, 0);
      g.translate(Wd / 2 + v("hx"), Ht * .44 + v("hy")); g.rotate(v("tilt")); g.scale(Ht / 720, Ht / 720);
      g.lineJoin = g.lineCap = "round"; g.strokeStyle = PH; g.shadowColor = PH; g.shadowBlur = 16; g.lineWidth = 7;
      const shape = (fn, fill) => { g.beginPath(); fn(); if (fill) { g.fillStyle = fill; g.fill(); } g.stroke(); };
      for (const s of [-1, 1]) shape(() => g.ellipse(s * 182, 15, 30, 46, 0, 0, 7), SKIN);
      shape(() => g.ellipse(0, 0, 182, 208, 0, 0, 7), SKIN);
      // pompadour
      shape(() => { g.moveTo(-160, -95); g.bezierCurveTo(-175, -250, 30, -315, 125, -215); g.bezierCurveTo(165, -170, 105, -140, 80, -180); g.bezierCurveTo(50, -225, -55, -205, -95, -140); g.closePath(); }, SKIN);
      g.lineWidth = 4; shape(() => { g.moveTo(-120, -180); g.bezierCurveTo(-80, -250, 20, -270, 70, -235); });
      g.lineWidth = 7;
      // eyes: lids from blink (eye), lower lid from squint
      const eo = Math.max(.05, v("eye")), sq = Math.max(0, v("squint"));
      for (const s of [-1, 1]) {
        const ex = s * 70, ey = -28, ry = 50 * eo;
        g.save(); g.beginPath(); g.ellipse(ex, ey, 40, ry, 0, 0, 7); g.fillStyle = PH; g.shadowBlur = 0; g.fill(); g.clip();
        g.fillStyle = INK; g.beginPath(); g.arc(ex + Math.max(-1, Math.min(1, v("px"))) * 15, ey + Math.max(-1, Math.min(1, v("py"))) * 18, 17, 0, 7); g.fill();
        g.fillStyle = "#c9ffd9"; g.beginPath(); g.arc(ex + v("px") * 15 - 6, ey + v("py") * 18 - 7, 5, 0, 7); g.fill();
        g.fillStyle = SKIN; g.beginPath(); g.ellipse(ex, ey + 105 - sq * 80, 62, 62, 0, 0, 7); g.fill(); g.strokeStyle = PH; g.lineWidth = 5; g.stroke();
        g.restore();
        shape(() => g.ellipse(ex, ey, 40, ry, 0, 0, 7));
        // brow
        const raise = s < 0 ? v("browL") : v("browR"), by = -98 - raise * 30, bt = v("browTilt");
        g.lineWidth = 10; shape(() => { g.moveTo(s * 28, by - bt * 14); g.quadraticCurveTo(s * 70, by - 16, s * 112, by + bt * 8); }); g.lineWidth = 7;
      }
      shape(() => { g.moveTo(-4, 12); g.quadraticCurveTo(26, 42, -2, 56); });
      // mouth: corners lift with smile, lower lip drops with open; teeth band along the upper lip
      const sm = v("smile"), op = Math.max(0, v("open")), mx = v("shift") * 45, my = 105, w = 72 * v("width") + 12, cy = my - sm * 24;
      const uy = my + sm * 14 - op * 8, ly = Math.max(uy + 3, my + sm * 42 + op * 88 + 3);
      const mouth = () => { g.moveTo(mx - w, cy); g.quadraticCurveTo(mx, uy, mx + w, cy); g.quadraticCurveTo(mx, ly, mx - w, cy); g.closePath(); };
      g.save(); g.beginPath(); mouth(); g.fillStyle = INK; g.fill(); g.clip(); g.shadowBlur = 0;
      g.strokeStyle = PH; g.lineWidth = 26 * Math.max(0, Math.min(1, sm * .9 + op * .6)); if (g.lineWidth > .5) { g.beginPath(); g.moveTo(mx - w, cy); g.quadraticCurveTo(mx, uy, mx + w, cy); g.stroke(); }
      g.fillStyle = "rgba(109,255,156,.28)"; g.beginPath(); g.ellipse(mx, ly - 6, w * .45, 22 * op, 0, 0, 7); g.fill();
      g.restore(); g.lineWidth = 7; shape(mouth);
      if (sm > .02) { g.globalAlpha = Math.min(1, sm); g.lineWidth = 5; for (const s of [-1, 1]) shape(() => g.arc(s * (w + 22) + mx, cy - 4, 14, s < 0 ? -.4 : Math.PI - .9, s < 0 ? .9 : Math.PI + .4)); g.globalAlpha = 1; }
      // working: a thought trail of dots circling over the shoulder (no text)
      const wk = v("work");
      if (wk > .01) {
        g.globalAlpha = Math.min(1, wk); g.fillStyle = PH;
        for (const [x, y, r] of [[190, -150, 7], [225, -180, 10]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
        for (let i = 0; i < 3; i++) { const a = t * 3 + i * 2.094; g.beginPath(); g.arc(300 + Math.cos(a) * 34, -235 + Math.sin(a) * 34, 8 + 3 * Math.sin(t * 6 + i), 0, 7); g.fill(); }
        g.lineWidth = 5; shape(() => g.arc(300, -235, 56, 0, 7)); g.globalAlpha = 1;
      }
      g.restore();
      if (opts.name) { g.save(); g.font = "700 " + Math.round(Ht * .064) + "px 'DejaVu Sans Mono', 'Courier New', monospace"; g.textAlign = "center"; g.fillStyle = PH; g.shadowColor = PH; g.shadowBlur = 14; g.fillText(opts.name, Wd / 2, Ht * .93); g.restore(); }
      g.globalAlpha = .96 + .04 * Math.sin(t * 7.3) * Math.sin(t * 2.1); g.drawImage(fx, 0, 0); g.globalAlpha = 1;
    }
    return { step, draw, get state() { return state; }, get time() { return t; } };
  }
  G.CradleFace = { create, states: Object.keys(POSES) };
})(typeof window !== "undefined" ? window : globalThis);
