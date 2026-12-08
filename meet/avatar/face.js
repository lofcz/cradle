// CradleFace: the bot's camera feed. An original 1950s atomic-age wrist-computer: a graphite-and-aluminium device whose
// green phosphor CRT shows an original cartoon mascot ("Matěj 2.0", a slick-haired chap with radio-dial ears, an antenna
// and a bow tie). Runs live in Meet (page.js, plain init script, no modules) and in HyperFrames (index.html, deterministic).
//
// ─── API ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
//   CradleFace.create(canvas, {name, seed, profile}) -> face   (profile: optional {} that collects per-stage ms; it forces
//                                             a GPU/raster flush per stage, so leave it off outside profiling)
//       face.step(dt, {speak, hear, state})   advance time (s). speak = our TTS level 0..1, hear = remote level 0..1,
//                                             state = host state ("working" | "happy" | "confused" | "idle" | ""/undefined)
//       face.draw()                           render one frame into the canvas
//       face.state                            the active state name;  face.time  seconds simulated
//       face.params                           live read-only view {param: value} of the spring outputs (dev overlay)
//       face.weights                          live read-only view {state: weight 0..1}
//   CradleFace.defineState(name, def)         register / replace a state (call before or after create, both work)
//   CradleFace.states                         list of defined state names, in definition order
//   CradleFace.loadFont(src)                  src = URL, data: URL or ArrayBuffer -> Promise<boolean>. data:/ArrayBuffer
//                                             is decoded in JS, so it works under Meet's CSP. Until it resolves a
//                                             fallback font is used; the name plate re-renders when it lands.
//   CradleFace.params                         descriptor table {param: {base, min, max, stiffness, doc}}
//   CradleFace.style                          drawing helpers + palette, see STYLE below
//
// ─── ACTIVE STATE ─────────────────────────────────────────────────────────────────────────────────────────────────────
//   host state wins when it names a defined state other than "idle"; else "speaking" while speak > .03 (held .35 s),
//   else "listening" while hear > .06 (held .8 s), else "idle". Undefined states are ignored (falls through).
//
// ─── STATE DEF ────────────────────────────────────────────────────────────────────────────────────────────────────────
//   defineState(name, {
//     pose:      {param: value}       targets while this state is active; missing params use the base pose
//     stiffness: {param: rad/s}       spring stiffness overrides while active (higher = snappier)
//     fade:      rad/s                speed of this state's weight spring (default 6)
//     update(c)  -> {param: offset}   per-step procedural target offsets; called while weight > 0 (also while fading
//                                     out), result is multiplied by the weight. Use c.rnd for randomness (seeded).
//     backdrop(g, w, c)               SCREEN space, behind the body (on the phosphor, under bloom/scanlines)
//     overlay(g, w, c)                HEAD space, in front of the face; moves/tilts with the head
//     screen(g, w, c)                 SCREEN space, in front of everything on the phosphor
//   })   w = this state's weight 0..1 (eases in when active, out after). Draw functions run only while w > .003.
//   c = { t, dt, speak, hear, level, heard, rnd, weight, state, since, rig, mem, style, head, blink(), look(x,y,s) }
//     level/heard: smoothed speak/hear envelopes; since: seconds since the active state changed; rig: current param
//     values; mem: a per-state object that persists (keep your own timers here); head: {x, y, rot, scale} head centre in
//     screen space; blink(): trigger a blink now; look(x,y,secs): hold the rig's gaze target (-1..1) for secs.
//
// ─── COORDINATE SPACES (reference units; the canvas is scaled for you, 1 unit = 1 px at 1280x720) ──────────────────
//   SCREEN: the CRT's phosphor, 0..944 x 0..616, origin top-left. Rest head centre (472,300). Header strip y<84 holds
//           the name (left) and meters (right); footer y>566 holds the scope. Corners are hidden by the curved bezel,
//           keep things 30 units in from the edges.
//   HEAD:   origin = head centre, +y down, already translated/tilted with the head. Head outline x ±170, crown y -206,
//           chin y +204. Eyes centred (±62, -22) radius ~44x50, brows y ≈ -98, nose (0,30), mouth (0,105),
//           ear dials (±172, 8) r 40, antenna base (0,-214), tip ≈ 80 above. Viewer's left = negative x = "L" params.
//   Everything on the phosphor gets bloom, fringe, scanlines and glass for free: draw flat greens from style.pal.
//
// ─── PARAMS (spring outputs; base = rest pose; stiffness = default rad/s) ──────────────────────────────────────────
//   See PARAMS below (also CradleFace.params). Rig-owned extras added on top at draw time: breathing, sway, blinks
//   (multiply the lids), saccades (scaled by glance), antenna wobble, lip sync from speak (scaled by lipSync).
//
// ─── STYLE (CradleFace.style) ─────────────────────────────────────────────────────────────────────────────────────────
//   pal                  phosphor palette: bg, deep, shade, dim, face, mid, bright, hot, void
//   path()               point builder: .m(x,y) .l(x,y,n) .q(cx,cy,x,y,n) .c(c1x,c1y,c2x,c2y,x,y,n) .arc(cx,cy,r,a0,a1,n)
//                        .ell(cx,cy,rx,ry,n) → .pts (flat [x,y,...])
//   ink(g, pts, w0, w1, {closed, heavy:[dx,dy], taper, color, profile})   thick-thin brush line (filled ribbon).
//                        open: w0 at the ends, w1 in the middle (taper exponent, default .6; 0 = uniform w1).
//                        heavy: lines get up to w1 where the normal faces that direction (ink-shadow convention).
//   fill(g, pts, color)  fill a point list
//   tone(g, level, color)   halftone dot pattern (level 0..1) usable as fillStyle, sized in reference units
//   hatch(g, level, color)  diagonal hatch pattern, same
//   dots(g, pts, shadeFn, {spacing, rmax, color})  gradient halftone clipped to pts, shadeFn(x,y) -> 0..1 (slow: cache)
//   spark(g, x, y, r, color)   4-point atomic starburst
//   sprite(g, key, w, h, fn, x, y)   draw fn once into a cached canvas (w x h units, origin at centre), blit at x,y
//   font(px)             CSS font string with the vendored display font + fallbacks
(function (G) {
  "use strict";
  const TAU = Math.PI * 2, D2R = Math.PI / 180;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), clamp01 = (x) => clamp(x, 0, 1), lerp = (a, b, u) => a + (b - a) * u;
  const smooth = (u) => ((u = clamp01(u)), u * u * (3 - 2 * u));

  // name: [base, min, max, stiffness rad/s, meaning]
  const PARAMS = {
    headX:      [0, -1, 1, 4, "head shift left/right, ±1 = ±55 units (body follows 35%)"],
    headY:      [0, -1, 1, 5, "head shift, +1 = down 35 units (nod down), -1 = up"],
    tilt:       [0, -0.35, 0.35, 5, "head roll in radians around the neck, + = clockwise (towards viewer's right)"],
    turn:       [0, -1, 1, 5, "fake yaw: features slide sideways and the far eye narrows, + = looks to viewer's right"],
    browL:      [0, -1, 1, 10, "left brow height, -1 = lowered/frown, +1 = raised high"],
    browR:      [0, -1, 1, 10, "right brow height"],
    browTiltL:  [0, -1, 1, 10, "left brow tilt, + = inner end up (worried/sad), - = inner end down (angry/focused)"],
    browTiltR:  [0, -1, 1, 10, "right brow tilt"],
    lidL:       [1, 0, 1.3, 18, "left upper lid, 1 = normal open, 0 = closed, >1 = wide eyed (blinks multiply this)"],
    lidR:       [1, 0, 1.3, 18, "right upper lid"],
    squintL:    [0, 0, 1, 10, "left lower lid raise (smiling eyes at 1)"],
    squintR:    [0, 0, 1, 10, "right lower lid raise"],
    pupilX:     [0, -1, 1, 22, "gaze x, ±1 = to the eye's edge (the rig's saccades are added, scaled by glance)"],
    pupilY:     [0, -1, 1, 22, "gaze y, +1 = down"],
    pupilSize:  [1, 0.5, 1.6, 8, "pupil scale"],
    smile:      [0.25, -1, 1, 8, "mouth corners, +1 = big grin, -1 = frown"],
    mouthOpen:  [0, 0, 1, 30, "lip opening (lip sync adds to this)"],
    mouthWidth: [1, 0.4, 1.5, 14, "mouth width scale"],
    mouthShift: [0, -1, 1, 8, "mouth slides sideways (smirk / 'hmm'), ±1 = ±38 units"],
    mouthRound: [0, 0, 1, 20, "'oo' pucker: narrower and rounder"],
    jaw:        [0, 0, 1, 20, "jaw drop: deepens the open mouth and lowers the chin crease"],
    teeth:      [0.8, 0, 1, 10, "upper-teeth band visibility when the mouth is open"],
    cheek:      [0.15, 0, 1, 6, "cheek blush halftone + slight lower-lid push"],
    shrug:      [0, 0, 1, 6, "shoulders up, head sinks a little"],
    glow:       [0.25, 0, 1, 8, "antenna bulb + ear-dial lamps brightness (speech adds to it)"],
    glance:     [1, 0, 1, 3, "amplitude of the rig's idle saccades (0 = gaze fully owned by the state)"],
    lipSync:    [1, 0, 1, 6, "how strongly speak drives the mouth"],
  };
  const KEYS = Object.keys(PARAMS);
  const DEFS = {}, ORDER = [];
  function defineState(name, def) { if (!DEFS[name]) ORDER.push(name); DEFS[name] = def || {}; }

  // ─── palette & style helpers ─────────────────────────────────────────────────────────────────────────────────────
  const PAL = { bg: "#010903", deep: "#03170a", shade: "#03190b", dim: "#0a3a1c", face: "#0d4321", mid: "#22914c",
    bright: "#57ff92", hot: "#d8ffe4", void: "#010402" };
  const FAMILY = "CradleDisplay";
  let fontVer = 0;
  const font = (px) => px + "px " + FAMILY + ", Righteous, 'DejaVu Sans', 'Liberation Sans', sans-serif";

  function Path() { this.pts = []; }
  Path.prototype = {
    _last() { const p = this.pts; return [p[p.length - 2], p[p.length - 1]]; },
    m(x, y) { this.pts.push(x, y); return this; },
    l(x, y, n) { n = n || 1; const [x0, y0] = this._last(); for (let i = 1; i <= n; i++) this.pts.push(lerp(x0, x, i / n), lerp(y0, y, i / n)); return this; },
    q(cx, cy, x, y, n) { n = n || 14; const [x0, y0] = this._last();
      for (let i = 1; i <= n; i++) { const u = i / n, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), d = u * u; this.pts.push(a * x0 + b * cx + d * x, a * y0 + b * cy + d * y); } return this; },
    c(ax, ay, bx, by, x, y, n) { n = n || 18; const [x0, y0] = this._last();
      for (let i = 1; i <= n; i++) { const u = i / n, v = 1 - u, A = v * v * v, B = 3 * v * v * u, C = 3 * v * u * u, E = u * u * u;
        this.pts.push(A * x0 + B * ax + C * bx + E * x, A * y0 + B * ay + C * by + E * y); } return this; },
    arc(cx, cy, r, a0, a1, n) { n = n || 24; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); this.pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } return this; },
    ell(cx, cy, rx, ry, n) { n = n || 48; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i / n) * TAU; this.pts.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); } return this; },
  };
  const path = () => new Path();

  function trace(g, pts, close) { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); if (close !== false) g.closePath(); }
  function fill(g, pts, color) { if (color) g.fillStyle = color; trace(g, pts); g.fill(); }

  // thick-thin brush stroke as a filled ribbon
  function ink(g, pts, w0, w1, o) {
    o = o || {};
    let n = pts.length >> 1; if (n < 2) return;
    const closed = !!o.closed;
    if (closed && Math.abs(pts[0] - pts[2 * n - 2]) < 1e-6 && Math.abs(pts[1] - pts[2 * n - 1]) < 1e-6) n--;
    let sg = 1;
    if (closed) { let A = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; A += pts[2 * i] * pts[2 * j + 1] - pts[2 * j] * pts[2 * i + 1]; } sg = A >= 0 ? 1 : -1; }
    const hv = o.heavy, taper = o.taper == null ? (closed ? 0 : 0.6) : o.taper, L = new Array(2 * n), R = new Array(2 * n);
    for (let i = 0; i < n; i++) {
      const i0 = closed ? (i - 1 + n) % n : Math.max(0, i - 1), i1 = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
      let tx = pts[2 * i1] - pts[2 * i0], ty = pts[2 * i1 + 1] - pts[2 * i0 + 1]; const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
      const nx = ty * sg, ny = -tx * sg;
      let f = 1;
      if (hv) f = 0.5 + 0.5 * (nx * hv[0] + ny * hv[1]);
      if (!closed && taper > 0) f *= Math.pow(Math.max(0, Math.sin(Math.PI * (i / (n - 1)))), taper);
      if (o.profile) f = o.profile(i / (n - 1), f);
      const w = (w0 + (w1 - w0) * f) * 0.5, x = pts[2 * i], y = pts[2 * i + 1];
      L[2 * i] = x + nx * w; L[2 * i + 1] = y + ny * w; R[2 * i] = x - nx * w; R[2 * i + 1] = y - ny * w;
    }
    g.fillStyle = o.color || PAL.bright; g.beginPath();
    g.moveTo(L[0], L[1]); for (let i = 1; i < n; i++) g.lineTo(L[2 * i], L[2 * i + 1]);
    if (closed) { g.closePath(); g.moveTo(R[0], R[1]); for (let i = 1; i < n; i++) g.lineTo(R[2 * i], R[2 * i + 1]); g.closePath(); g.fill("evenodd"); }
    else { for (let i = n - 1; i >= 0; i--) g.lineTo(R[2 * i], R[2 * i + 1]); g.closePath(); g.fill(); }
  }

  const scaleOf = (g) => { const m = g.getTransform(); return Math.max(0.05, Math.hypot(m.a, m.b)); };
  let scratch = null; const mkc = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  const patCache = {};
  function pattern(g, kind, level, color) {
    const s = Math.round(scaleOf(g) * 4) / 4, lv = Math.round(clamp01(level) * 8) / 8, key = kind + lv + color + s;
    let e = patCache[key];
    if (!e) {
      const T = 8, c = mkc(T * s, T * s), x = c.getContext("2d"); x.scale(c.width / T, c.height / T); x.fillStyle = x.strokeStyle = color;
      if (kind === "tone") { const r = 3.1 * Math.sqrt(lv); if (r > 0.05) for (const [px, py] of [[0, 0], [T, 0], [0, T], [T, T], [T / 2, T / 2]]) { x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill(); } }
      else { x.lineWidth = 0.4 + 2.6 * lv; x.beginPath(); for (const o of [-T, 0, T]) { x.moveTo(o, T); x.lineTo(o + T, 0); } x.stroke(); }
      e = patCache[key] = { c, s, pat: null };
    }
    const p = g.createPattern(e.c, "repeat"); p.setTransform(new DOMMatrix().scale(1 / e.s)); return p;
  }
  const tone = (g, level, color) => pattern(g, "tone", level, color || PAL.shade);
  const hatch = (g, level, color) => pattern(g, "hatch", level, color || PAL.shade);

  function dots(g, pts, fn, o) {
    o = o || {}; const sp = o.spacing || 7, rmax = o.rmax || sp * 0.6;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
    g.save(); trace(g, pts); g.clip(); g.fillStyle = o.color || PAL.shade; g.beginPath();
    for (let y = y0 - sp, row = 0; y <= y1 + sp; y += sp * 0.5, row++) for (let x = x0 - sp + (row & 1) * sp * 0.5; x <= x1 + sp; x += sp) {
      const v = fn(x, y); if (v <= 0.02) continue; const r = rmax * Math.sqrt(Math.min(1, v)); g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU);
    }
    g.fill(); g.restore();
  }
  function spark(g, x, y, r, color) {
    g.fillStyle = color || PAL.bright; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8 - Math.PI / 2, rr = i % 2 ? r * 0.22 : i % 4 ? r * 0.62 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }
  const spriteCache = {};
  function sprite(g, key, w, h, fn, x, y) {
    const s = Math.round(scaleOf(g) * 4) / 4, k = key + "@" + s + "#" + fontVer;
    let c = spriteCache[k];
    if (!c) { c = spriteCache[k] = mkc(w * s, h * s); const x2 = c.getContext("2d"); x2.scale(s, s); x2.translate(w / 2, h / 2); fn(x2); }
    g.drawImage(c, x - w / 2, y - h / 2, w, h);
  }
  const style = { pal: PAL, path, ink, fill, trace, tone, hatch, dots, spark, sprite, font, clamp, clamp01, lerp, smooth };

  // ─── fonts ─────────────────────────────────────────────────────────────────────────────────────────────────────
  function loadFont(src) {
    try {
      if (typeof FontFace === "undefined" || !G.document) return Promise.resolve(false);
      let body = src;
      if (typeof src === "string" && /^data:[^,]*;base64,/.test(src)) {
        const b = atob(src.slice(src.indexOf(",") + 1)), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); body = u.buffer;
      } else if (typeof src === "string") body = "url(" + JSON.stringify(src) + ")";
      const f = new FontFace(FAMILY, body);
      return f.load().then(() => { document.fonts.add(f); fontVer++; return true; }, (e) => { console.warn("CradleFace.loadFont:", e && e.message); return false; });
    } catch (e) { console.warn("CradleFace.loadFont:", e && e.message); return Promise.resolve(false); }
  }

  // ─── geometry (reference units, 1280x720) ──────────────────────────────────────────────────────────────────────
  const SX = 168, SY = 52, SW = 944, SH = 616, SR = 70, BOW = 7;
  const HEAD = { x: 472, y: 300 }, NECK = { x: 472, y: 460 }, BODY = { x: 472, y: 492 };
  const HB = { x: -250, y: -240, w: 500, h: 480 }; // head sprite bounds in head space
  const BB = { x: -420, y: -110, w: 840, h: 250 }; // body sprite bounds in body space
  const GA = { x: 1208, y: 196 }, GB = { x: 1208, y: 404 }, GR = 50, LAMP = { x: 72, y: 534 };

  function screenShape(g, x, y, w, h, r, b, keep) { // rounded rect with gently bowed edges: reads as a CRT tube face
    if (!keep) g.beginPath(); g.moveTo(x + r, y); g.quadraticCurveTo(x + w / 2, y - b, x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.quadraticCurveTo(x + w + b, y + h / 2, x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.quadraticCurveTo(x + w / 2, y + h + b, x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.quadraticCurveTo(x - b, y + h / 2, x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  const prng = (seed) => { let a = seed >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  // ─── the mascot: static parts drawn once ─────────────────────────────────────────────────────────────────────
  const headOutline = () => path().m(0, -194).c(104, -194, 170, -138, 170, -38).c(170, 58, 150, 128, 100, 170).c(66, 198, 30, 204, 0, 204)
    .c(-30, 204, -66, 198, -100, 170).c(-150, 128, -170, 58, -170, -38).c(-170, -138, -104, -194, 0, -194).pts;
  const hairOutline = () => path().m(171, -46).c(152, -100, 122, -142, 74, -147).c(34, -152, -18, -150, -56, -134)
    .c(-96, -150, -150, -112, -171, -46).c(-178, -150, -110, -208, 0, -208).c(110, -208, 178, -150, 171, -46).pts;
  const hairline = (x) => -147 + 0.0006 * x * x * 1.2 + (x < -56 ? 8 : 0);

  function drawHead(g) {
    const head = headOutline();
    // radio-dial ears (behind the head)
    for (const s of [-1, 1]) {
      const ex = s * 172, ey = 8;
      fill(g, path().ell(ex, ey, 42, 42).pts, PAL.dim);
      dots(g, path().ell(ex, ey, 42, 42).pts, (x, y) => smooth((Math.hypot(x - ex + 14, y - ey + 14) - 24) / 40), { spacing: 6, color: PAL.shade });
      ink(g, path().ell(ex, ey, 42, 42).pts, 3, 9, { closed: true, heavy: [0.6, 0.8] });
      g.save(); g.translate(ex, ey);
      for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; ink(g, [Math.cos(a) * 31, Math.sin(a) * 31, Math.cos(a) * 38, Math.sin(a) * 38], 2.2, 2.2, { taper: 0, color: PAL.mid }); }
      fill(g, path().ell(0, 0, 25, 25).pts, PAL.void); ink(g, path().ell(0, 0, 25, 25).pts, 2, 4, { closed: true, heavy: [-0.6, -0.8], color: PAL.mid });
      ink(g, path().ell(0, 0, 17, 17).pts, 1, 2, { closed: true, color: PAL.dim });
      g.restore();
    }
    // skull
    fill(g, head, PAL.face);
    const shade = (x, y) => {
      const d = Math.hypot((x + 50) / 205, (y + 80) / 245);
      let v = smooth((d - 0.6) / 0.42);
      const hl = hairline(x); if (y > hl) v += 0.75 * Math.exp(-Math.pow((y - hl - 6) / 16, 2));
      v += 0.6 * Math.exp(-Math.pow((y - 150) / 28, 2)) * smooth((Math.abs(x) - 40) / 80); // under-jaw
      return v;
    };
    dots(g, head, shade, { spacing: 7.5, rmax: 4.4 });
    // rim light, upper left
    ink(g, path().arc(-6, -8, 156, 192 * D2R, 252 * D2R, 20).pts, 1, 5, { color: "#3ccf72" });
    ink(g, head, 3.5, 11, { closed: true, heavy: [0.55, 0.83] });
    // hair: glossy dark slick with a side part
    const hair = hairOutline();
    fill(g, hair, PAL.void);
    dots(g, hair, (x, y) => 0.5 * smooth((-x - 20) / 160) * smooth((y + 150) / 60), { spacing: 6, rmax: 2.6, color: "#0b3519" });
    const gloss = [
      [-30, -160, 10, -192, 80, -190, 132, -140, 1, 7, "#3fd477"],
      [-20, -172, 20, -196, 60, -198, 96, -186, 0.6, 3, "#2a9a55"],
      [-70, -160, -110, -180, -146, -150, -160, -100, 0.8, 4, "#2a9a55"],
    ];
    for (const [ax, ay, bx, by, cx, cy, dx, dy, w0, w1, col] of gloss) ink(g, path().m(ax, ay).c(bx, by, cx, cy, dx, dy).pts, w0, w1, { color: col });
    ink(g, path().m(-58, -136).q(-66, -170, -84, -198, 10).pts, 1, 4.5, { color: PAL.mid }); // the part
    ink(g, hair, 3, 10, { closed: true, heavy: [0.5, 0.86] });
    // antenna socket
    fill(g, path().ell(0, -210, 20, 9).pts, PAL.dim);
    ink(g, path().ell(0, -210, 20, 9).pts, 2.5, 5, { closed: true, heavy: [0, 1] });
  }

  function drawBody(g) {
    const sh = path().m(-420, 140).l(-400, 70).c(-380, 34, -300, 18, -190, 6).l(-62, -14).l(0, 40).l(62, -14).l(190, 6).c(300, 18, 380, 34, 400, 70).l(420, 140).pts;
    // neck
    const neck = path().m(-52, -110).l(52, -110).l(56, 8).q(0, 30, -56, 8).pts;
    fill(g, neck, PAL.face); dots(g, neck, (x, y) => 0.9 - (y + 110) / 140 + 0.3 * smooth(x / 50), { spacing: 7.5, rmax: 4.4 });
    ink(g, path().m(-52, -110).l(-56, 8, 6).pts, 3, 7, { taper: 0.3 }); ink(g, path().m(52, -110).l(56, 8, 6).pts, 3, 9, { taper: 0.3 });
    // jacket
    fill(g, sh, "#082d13");
    g.save(); trace(g, sh); g.clip(); g.fillStyle = hatch(g, 0.55, "#17703a"); g.fillRect(-420, -20, 840, 160);
    dots(g, sh, (x, y) => smooth((Math.abs(x) - 150) / 220) * 0.9 + smooth((y - 60) / 80) * 0.4, { spacing: 7, rmax: 4, color: PAL.void });
    g.restore();
    ink(g, sh.slice(0, sh.length), 3, 10, { taper: 0.25, heavy: [0, -1] });
    // shirt V and collar points
    const shirt = path().m(-62, -14).l(62, -14).l(36, 140).l(-36, 140).pts; fill(g, shirt, "#1b7a40");
    g.save(); trace(g, shirt); g.clip(); g.fillStyle = tone(g, 0.35, PAL.deep); g.fillRect(-70, -20, 140, 170); g.restore();
    for (const s of [-1, 1]) {
      const col = path().m(s * 4, 6).l(s * 66, -16).l(s * 56, 48).l(s * 4, 6).pts;
      fill(g, col, "#9dffbd"); ink(g, col, 2.5, 6, { closed: true, heavy: [0.3, 0.9], color: PAL.void });
      ink(g, path().m(s * 66, -16).l(s * 40, 70, 4).l(s * 12, 140, 4).pts, 3, 8, { taper: 0.4 }); // lapel edge
      ink(g, path().m(s * 40, 70).l(s * 96, 40, 3).l(s * 112, 70, 3).pts, 2, 6, { taper: 0.5 }); // lapel notch
    }
    // bow tie with polka dots
    const bt = (s) => path().m(0, 34).c(s * 14, 18, s * 40, 4, s * 50, 12).c(s * 56, 28, s * 56, 44, s * 50, 58).c(s * 40, 64, s * 14, 52, 0, 36).pts;
    for (const s of [-1, 1]) { const w = bt(s); fill(g, w, PAL.bright); g.save(); trace(g, w); g.clip(); g.fillStyle = tone(g, 0.5, "#0a3a1c"); g.fillRect(-60, 0, 120, 70); g.restore(); ink(g, w, 2.5, 7, { closed: true, heavy: [0.3, 0.9], color: PAL.void }); }
    const knot = path().ell(0, 35, 12, 14).pts; fill(g, knot, PAL.hot); ink(g, knot, 2.5, 5, { closed: true, heavy: [0.3, 0.9], color: PAL.void });
  }

  // ─── create ─────────────────────────────────────────────────────────────────────────────────────────────────
  function create(canvas, opts) {
    opts = opts || {};
    const name = String(opts.name || "Matěj 2.0").toLocaleUpperCase("cs");
    const g = canvas.getContext("2d");
    const CW = canvas.width, CH = canvas.height, K = Math.min(CW / 1280, CH / 720), OX = (CW - 1280 * K) / 2, OY = (CH - 720 * K) / 2;
    const rnd = prng(opts.seed || 20260), frnd = prng(99); // frnd: decoration only, keeps rnd's stream for animation
    const layer = (w, h, fn) => { const c = mkc(w * K, h * K), x = c.getContext("2d"); x.scale(K, K); if (fn) fn(x); return c; };

    // springs
    const S = {}; for (const k of KEYS) S[k] = { x: PARAMS[k][0], v: 0 };
    const spring = (s, T, w, dt) => { const e = s.x - T, a = s.v + w * e, ex = Math.exp(-w * dt); s.x = T + (e + a * dt) * ex; s.v = (s.v - w * a * dt) * ex; };
    const W = {}, mem = {};
    let t = 0, active = "idle", changedAt = 0, lastSpeak = -9, lastHear = -9, spEnv = 0, heEnv = 0;
    let blinkAt = -9, nextBlink = 1.2, gazeX = 0, gazeY = 0, nextGaze = 0.8, holdGaze = -1, phon = 0, nextPhon = 0;
    let antA = 0, antV = 0, needle = [{ x: 0, v: 0 }, { x: 0, v: 0 }], histAcc = 0;
    const HIST = 128, histS = new Float32Array(HIST), histH = new Float32Array(HIST); let histI = 0;
    const lamps = new Float32Array(6);

    const rig = {}; for (const k of KEYS) Object.defineProperty(rig, k, { get: () => S[k].x, enumerable: true }); Object.freeze(rig);
    const weights = {}; const wv = (n) => clamp01(W[n] ? W[n].x : 0);
    const head = { x: HEAD.x, y: HEAD.y, rot: 0, scale: 1 };
    const c = { t: 0, dt: 0, speak: 0, hear: 0, level: 0, heard: 0, rnd, weight: 0, state: "idle", since: 0, rig, mem: null, style, head,
      blink: () => { if (t - blinkAt > 0.2) blinkAt = t; }, look: (x, y, secs) => { gazeX = x; gazeY = y; holdGaze = t + (secs || 1); } };

    function step(dt, inp) {
      inp = inp || {}; dt = clamp(+dt || 0, 0, 0.25);
      const speak = clamp01(+inp.speak || 0), hear = clamp01(+inp.hear || 0);
      t += dt;
      if (speak > 0.03) lastSpeak = t; if (hear > 0.06) lastHear = t;
      spEnv = lerp(spEnv, speak, 1 - Math.exp(-dt * (speak > spEnv ? 35 : 11)));
      heEnv = lerp(heEnv, hear, 1 - Math.exp(-dt * (hear > heEnv ? 20 : 5)));
      let st = inp.state && inp.state !== "idle" && DEFS[inp.state] ? inp.state : null;
      if (!st) st = t - lastSpeak < 1.0 && DEFS.speaking ? "speaking" : t - lastHear < 0.8 && DEFS.listening ? "listening" : "idle";
      if (st !== active) { active = st; changedAt = t; if (rnd() < 0.6) c.blink(); }
      for (const n of ORDER) { if (!W[n]) { W[n] = { x: 0, v: 0 }; mem[n] = {}; Object.defineProperty(weights, n, { get: () => wv(n), enumerable: true }); }
        spring(W[n], n === active ? 1 : 0, DEFS[n].fade || 6, dt); }
      const def = DEFS[active] || {}, pose = def.pose || {}, tg = {};
      for (const k of KEYS) tg[k] = k in pose ? pose[k] : PARAMS[k][0];
      Object.assign(c, { t, dt, speak, hear, level: spEnv, heard: heEnv, state: active, since: t - changedAt });
      for (const n of ORDER) {
        const d = DEFS[n], w = wv(n); if (!d.update || (w < 0.003 && n !== active)) continue;
        c.weight = w; c.mem = mem[n];
        let off; try { off = d.update(c); } catch (e) { console.warn("state " + n + ".update:", e); }
        if (off) for (const k in off) if (k in tg && isFinite(off[k])) tg[k] += off[k] * w;
      }
      // rig-owned life: saccades, lip sync, glow
      if (t > nextGaze && t > holdGaze) { gazeX = (rnd() * 2 - 1) * 0.55; gazeY = (rnd() * 2 - 1) * 0.3; nextGaze = t + 0.5 + rnd() * 2.6; }
      const gl = t < holdGaze ? 1 : S.glance.x;
      tg.pupilX += gazeX * gl; tg.pupilY += gazeY * gl;
      if (spEnv > 0.04 && t > nextPhon) { phon = rnd(); nextPhon = t + 0.07 + rnd() * 0.13; }
      const ls = S.lipSync.x, o = clamp01(spEnv * 1.8) * ls, rd = phon > 0.72 ? (phon - 0.72) / 0.28 : 0;
      tg.mouthOpen += o * (1 - 0.4 * tg.mouthOpen) * (0.65 + 0.35 * phon); tg.jaw += o * 0.45 * phon;
      tg.mouthRound += o * rd; tg.mouthWidth += o * (phon < 0.25 ? 0.12 : -0.08);
      tg.browL += o * 0.12; tg.browR += o * 0.12; tg.glow += spEnv * 0.8;
      tg.squintL += tg.cheek * 0.25; tg.squintR += tg.cheek * 0.25;
      for (const k of KEYS) { const p = PARAMS[k]; spring(S[k], clamp(tg[k], p[1] - 0.2, p[2] + 0.2), (def.stiffness && def.stiffness[k]) || p[3], dt); }
      // blinks
      if (t > nextBlink) { c.blink(); nextBlink = t + (rnd() < 0.15 ? 0.32 : 2.2 + rnd() * 3.6); }
      // antenna + gauge needles: under-damped, integrated in fixed sub-steps (deterministic)
      const nsub = Math.ceil(dt / (1 / 240));
      for (let i = 0; i < nsub; i++) {
        const h = dt / nsub, tgA = -S.tilt.x * 0.9 - S.headX.v * 0.05 - S.headY.v * 0.0 + 0.04 * Math.sin(t * 1.3);
        antV += (-(70 * 70) * 0.02 * (antA - tgA) - 2 * 0.16 * 9.9 * antV) * h; antA += antV * h;
        const lv = [clamp01(spEnv * 1.15), clamp01(heEnv * 1.3)];
        for (let j = 0; j < 2; j++) { const s = needle[j]; s.v += (-(16 * 16) * (s.x - lv[j]) - 2 * 0.42 * 16 * s.v) * h; s.x += s.v * h; }
      }
      histAcc += dt;
      while (histAcc >= 1 / 30) { histAcc -= 1 / 30; histS[histI] = spEnv; histH[histI] = heEnv; histI = (histI + 1) % HIST;
        for (let j = 0; j < 6; j++) if (frnd() < 0.08 + 0.25 * (j < 3 ? spEnv : heEnv)) lamps[j] = 1; }
      for (let j = 0; j < 6; j++) lamps[j] *= Math.exp(-dt * 6);
    }

    // ─── static layers ─────────────────────────────────────────────────────────────────────────────────────────
    let headImg = null, bodyImg = null, caseImg = null, glassImg = null, frontImg = null, bgImgs = null, bgVer = -1, band = null, gaugeGlass = null;
    function sprites(x) { // the mascot at the device scale, at the transform's scale
      headImg = layer(HB.w, HB.h, (q) => { q.translate(-HB.x, -HB.y); q.lineJoin = q.lineCap = "round"; drawHead(q); });
      bodyImg = layer(BB.w, BB.h, (q) => { q.translate(-BB.x, -BB.y); q.lineJoin = q.lineCap = "round"; drawBody(q); });
    }
    function buildBg() {
      bgVer = fontVer;
      const base = layer(SW, SH, (q) => {
        const r = q.createRadialGradient(SW / 2, SH * 0.46, 10, SW / 2, SH * 0.46, SW * 0.62);
        r.addColorStop(0, "#04200f"); r.addColorStop(0.55, "#021208"); r.addColorStop(1, "#010502"); q.fillStyle = r; q.fillRect(0, 0, SW, SH);
        q.fillStyle = "rgba(60,200,110,.11)"; for (let y = 24; y < SH; y += 24) for (let x = 24; x < SW; x += 24) q.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
        const R = prng(7); for (let i = 0; i < 9; i++) { const x = 60 + R() * (SW - 120), y = 110 + R() * 420; if (Math.abs(x - SW / 2) < 270) continue; spark(q, x, y, 5 + R() * 9, "rgba(60,200,110,.35)"); }
        q.strokeStyle = PAL.mid; q.lineWidth = 2; q.lineCap = "round";
        for (const [x, y, sx, sy] of [[30, 30, 1, 1], [SW - 30, 30, -1, 1], [30, SH - 30, 1, -1], [SW - 30, SH - 30, -1, -1]]) { q.beginPath(); q.moveTo(x, y + sy * 28); q.lineTo(x, y); q.lineTo(x + sx * 28, y); q.stroke(); }
        for (const x of [34, SW - 34]) { const d = x < SW / 2 ? 1 : -1; for (let y = 130, i = 0; y <= 520; y += 15, i++) { q.globalAlpha = i % 5 ? 0.55 : 1; q.beginPath(); q.moveTo(x, y); q.lineTo(x + d * (i % 5 ? 6 : 14), y); q.stroke(); } q.globalAlpha = 1; q.beginPath(); q.moveTo(x, 130); q.lineTo(x, 520); q.stroke(); }
        // header: name plate + rules
        q.font = font(48); q.textBaseline = "alphabetic"; try { q.letterSpacing = "3px"; } catch (e) {}
        const tw = q.measureText(name).width, sc = Math.min(1, 470 / tw);
        q.save(); q.translate(58, 64); q.scale(sc, 1); q.fillStyle = PAL.bright; q.fillText(name, 0, 0); q.restore();
        const nameEnd = 58 + tw * sc + 18;
        q.fillStyle = PAL.mid; q.fillRect(58, 76, SW - 116, 2.5); q.fillRect(58, 81, SW - 116, 1.2);
        for (let x = 58; x <= SW - 58; x += 22) q.fillRect(x, 82, 1.5, 5);
        q.fillStyle = PAL.bright; q.beginPath(); q.moveTo(nameEnd, 34); q.lineTo(nameEnd + 12, 44); q.lineTo(nameEnd, 54); q.fill();
        // meter icons: a little speaker (TX) and incoming waves (RX)
        q.save(); q.translate(640, 38); q.fillStyle = PAL.bright; q.fillRect(-6, -4, 6, 8); q.beginPath(); q.moveTo(0, -4); q.lineTo(8, -10); q.lineTo(8, 10); q.lineTo(0, 4); q.fill();
        q.strokeStyle = PAL.bright; q.lineWidth = 2; for (const r of [6, 11]) { q.beginPath(); q.arc(10, 0, r, -0.8, 0.8); q.stroke(); } q.restore();
        q.save(); q.translate(646, 62); q.fillStyle = PAL.mid; q.beginPath(); q.arc(6, 0, 3, 0, TAU); q.fill(); q.strokeStyle = PAL.mid; q.lineWidth = 2;
        for (const r of [6, 11]) { q.beginPath(); q.arc(6, 0, r, Math.PI - 0.8, Math.PI + 0.8); q.stroke(); } q.restore();
      });
      // three copies with different baked-in phosphor grain, cycled per frame (grain for free)
      const nr = prng(5);
      bgImgs = [0, 1, 2].map(() => { const c2 = mkc(base.width, base.height), x = c2.getContext("2d"); x.drawImage(base, 0, 0);
        const id = x.getImageData(0, 0, c2.width, c2.height), d = id.data; for (let i = 0; i < d.length; i += 4) { const v = (nr() - 0.5) * 22; d[i] = clamp(d[i] + v * 0.5, 0, 255); d[i + 1] = clamp(d[i + 1] + v, 0, 255); d[i + 2] = clamp(d[i + 2] + v * 0.6, 0, 255); }
        x.putImageData(id, 0, 0); return c2; });
    }
    function buildStatic() {
      sprites();
      // footer panel (drawn in front of the body)
      frontImg = layer(SW, 60, (q) => {
        const gr = q.createLinearGradient(0, 0, 0, 60); gr.addColorStop(0, "rgba(1,9,3,.92)"); gr.addColorStop(1, "rgba(1,6,2,.98)"); q.fillStyle = gr; q.fillRect(0, 6, SW, 54);
        q.fillStyle = PAL.mid; q.fillRect(58, 4, SW - 116, 2.5); q.fillRect(58, 9, SW - 116, 1.2);
        q.strokeStyle = "rgba(60,200,110,.35)"; q.lineWidth = 1; q.beginPath(); q.moveTo(120, 34); q.lineTo(640, 34); q.stroke();
        for (let x = 120; x <= 640; x += 26) { q.fillStyle = "rgba(60,200,110,.45)"; q.fillRect(x, 31, 1.2, 6); }
      });
      // casing
      caseImg = layer(1280, 720, (q) => {
        const R = prng(31);
        q.fillStyle = "#020202"; q.fillRect(0, 0, 1280, 720);
        q.save(); q.beginPath(); q.roundRect(4, 4, 1272, 712, 44); q.clip();
        let gr = q.createLinearGradient(0, 0, 0, 720); gr.addColorStop(0, "#43464a"); gr.addColorStop(0.08, "#34373a"); gr.addColorStop(0.6, "#25272a"); gr.addColorStop(1, "#161718");
        q.fillStyle = gr; q.fillRect(0, 0, 1280, 720);
        gr = q.createLinearGradient(0, 0, 1280, 0); gr.addColorStop(0, "rgba(0,0,0,.35)"); gr.addColorStop(0.12, "rgba(0,0,0,0)"); gr.addColorStop(0.88, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.4)");
        q.fillStyle = gr; q.fillRect(0, 0, 1280, 720);
        for (let i = 0; i < 26000; i++) { q.fillStyle = R() < 0.5 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.08)"; q.fillRect(R() * 1280, R() * 720, 1.2, 1.2); }
        q.restore();
        q.lineWidth = 3; q.strokeStyle = "rgba(255,255,255,.14)"; q.beginPath(); q.roundRect(6, 6, 1268, 708, 42); q.stroke();
        q.lineWidth = 2; q.strokeStyle = "rgba(0,0,0,.6)"; q.beginPath(); q.roundRect(9, 9, 1262, 702, 39); q.stroke();
        // side-panel seams
        for (const x of [144, 1136]) { q.fillStyle = "rgba(0,0,0,.55)"; q.fillRect(x - 1, 30, 2, 660); q.fillStyle = "rgba(255,255,255,.07)"; q.fillRect(x + 1, 30, 1, 660); }
        // bezel ring: brushed aluminium
        const cx = SX + SW / 2, cy = SY + SH / 2;
        q.save(); q.shadowColor = "rgba(0,0,0,.7)"; q.shadowBlur = 18; q.shadowOffsetY = 6; screenShape(q, SX - 26, SY - 26, SW + 52, SH + 52, SR + 26, BOW); q.fillStyle = "#555"; q.fill(); q.restore();
        screenShape(q, SX - 26, SY - 26, SW + 52, SH + 52, SR + 26, BOW);
        const cg = q.createConicGradient(-0.3, cx, cy);
        [["#6d7277", 0], ["#c9ced2", 0.07], ["#7c8186", 0.16], ["#3f4347", 0.25], ["#8d9297", 0.36], ["#d9dde0", 0.45], ["#80858a", 0.55], ["#3a3e42", 0.68], ["#a3a8ad", 0.8], ["#5b6065", 0.9], ["#6d7277", 1]].forEach(([col, s]) => cg.addColorStop(s, col));
        q.fillStyle = cg; q.fill();
        q.save(); q.clip(); for (let i = 0; i < 260; i++) { const a = R() * TAU, r1 = 300 + R() * 400; q.strokeStyle = R() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.06)"; q.lineWidth = 1; q.beginPath(); q.arc(cx, cy, r1, a, a + 0.05 + R() * 0.2); q.stroke(); } q.restore();
        q.lineWidth = 2; q.strokeStyle = "rgba(255,255,255,.35)"; screenShape(q, SX - 25, SY - 25, SW + 50, SH + 50, SR + 25, BOW); q.stroke();
        // inner chamfer + rubber gasket
        screenShape(q, SX - 10, SY - 10, SW + 20, SH + 20, SR + 10, BOW);
        gr = q.createLinearGradient(0, SY - 10, 0, SY + SH + 10); gr.addColorStop(0, "#1d1f21"); gr.addColorStop(1, "#4b4f53"); q.fillStyle = gr; q.fill();
        screenShape(q, SX - 4, SY - 4, SW + 8, SH + 8, SR + 4, BOW); q.fillStyle = "#050606"; q.fill();
        q.save(); q.globalCompositeOperation = "lighter"; screenShape(q, SX - 26, SY - 26, SW + 52, SH + 52, SR + 26, BOW); q.clip();
        q.shadowColor = "rgba(70,255,140,.55)"; q.shadowBlur = 30 * K; q.lineWidth = 6; q.strokeStyle = "rgba(70,255,140,.25)"; screenShape(q, SX - 2, SY - 2, SW + 4, SH + 4, SR + 2, BOW); q.stroke(); q.restore();
        // bezel screws
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const ccx = sx < 0 ? SX + SR : SX + SW - SR, ccy = sy < 0 ? SY + SR : SY + SH - SR; screw(q, ccx + sx * (SR + 13) * 0.72, ccy + sy * (SR + 13) * 0.72, 6.5, R() * 3); }
        // casing screws
        for (const [x, y] of [[30, 30], [1250, 30], [30, 690], [1250, 690]]) screw(q, x, y, 10, R() * 3);
        q.save(); q.globalCompositeOperation = "destination-out"; screenShape(q, SX, SY, SW, SH, SR, BOW); q.fill(); q.restore();
        // left panel: atom badge, vents, lamp bezel, knob
        badge(q, 72, 108);
        for (let i = 0; i < 9; i++) slot(q, 40, 186 + i * 31, 64, 13);
        q.save(); q.beginPath(); q.arc(LAMP.x, LAMP.y, 22, 0, TAU); gr = q.createLinearGradient(0, LAMP.y - 22, 0, LAMP.y + 22); gr.addColorStop(0, "#d9dde0"); gr.addColorStop(1, "#4a4e52"); q.fillStyle = gr; q.fill();
        q.beginPath(); q.arc(LAMP.x, LAMP.y, 15, 0, TAU); q.fillStyle = "#2a1404"; q.fill(); q.restore();
        knob(q, 72, 628, 30, R);
        // right panel: gauge housings, speaker grille
        gauge(q, GA.x, GA.y, 0); gauge(q, GB.x, GB.y, 1);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = 1181 + i * 18, y = 570 + j * 18; q.beginPath(); q.arc(x, y, 5, 0, TAU); q.fillStyle = "#080909"; q.fill(); q.beginPath(); q.arc(x, y + 1.2, 5, 0.2, Math.PI - 0.2); q.strokeStyle = "rgba(255,255,255,.18)"; q.lineWidth = 1; q.stroke(); }
      });
      gaugeGlass = layer(GR * 2 + 4, GR * 2 + 4, (q) => {
        q.translate(GR + 2, GR + 2);
        q.fillStyle = "#b8862e"; q.beginPath(); q.arc(0, 0, 7, 0, TAU); q.fill(); q.fillStyle = "#f1cf7a"; q.beginPath(); q.arc(-1.5, -1.5, 3.5, 0, TAU); q.fill();
        const gl = q.createLinearGradient(-GR, -GR, GR * 0.2, GR * 0.4); gl.addColorStop(0, "rgba(255,255,255,.38)"); gl.addColorStop(0.45, "rgba(255,255,255,.06)"); gl.addColorStop(1, "rgba(255,255,255,0)");
        q.fillStyle = gl; q.beginPath(); q.arc(0, 0, GR - 7, Math.PI * 0.95, Math.PI * 1.75); q.quadraticCurveTo(0, -6, -GR * 0.66, GR * 0.18); q.fill();
      });
      // glass: curved-tube vignette, scanlines, reflections (one image, source-over)
      glassImg = layer(SW, SH, (q) => {
        q.save(); screenShape(q, 0, 0, SW, SH, SR, BOW); q.clip();
        q.fillStyle = "rgba(0,0,0,.26)"; for (let y = 0; y < SH; y += 3) q.fillRect(0, y + 1.6, SW, 1.3);
        const v = q.createRadialGradient(SW / 2, SH / 2, SH * 0.3, SW / 2, SH / 2, SW * 0.62); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.7, "rgba(0,0,0,.18)"); v.addColorStop(1, "rgba(0,0,0,.75)");
        q.fillStyle = v; q.fillRect(0, 0, SW, SH);
        q.shadowColor = "rgba(0,0,0,.95)"; q.shadowBlur = 46 * K; q.beginPath(); q.rect(-200, -200, SW + 400, SH + 400); screenShape(q, 0, 0, SW, SH, SR, BOW, true); q.fillStyle = "#000"; q.fill("evenodd");
        q.shadowBlur = 0;
        const rf = q.createRadialGradient(SW * 0.24, SH * 0.1, 10, SW * 0.24, SH * 0.1, SW * 0.5); rf.addColorStop(0, "rgba(220,255,235,.11)"); rf.addColorStop(1, "rgba(220,255,235,0)");
        q.fillStyle = rf; q.fillRect(0, 0, SW, SH);
        const st = q.createLinearGradient(0, 0, SW, SH); st.addColorStop(0.0, "rgba(255,255,255,0)"); st.addColorStop(0.56, "rgba(255,255,255,0)"); st.addColorStop(0.6, "rgba(255,255,255,.035)"); st.addColorStop(0.68, "rgba(255,255,255,.035)"); st.addColorStop(0.72, "rgba(255,255,255,0)");
        q.fillStyle = st; q.fillRect(0, 0, SW, SH);
        q.strokeStyle = "rgba(235,255,240,.16)"; q.lineWidth = 3; q.lineCap = "round"; q.beginPath(); q.moveTo(SR + 20, 16); q.quadraticCurveTo(SW * 0.3, 8, SW * 0.48, 13); q.stroke();
        q.lineWidth = 1.6; q.strokeStyle = "rgba(235,255,240,.08)"; q.beginPath(); q.moveTo(14, SR + 30); q.quadraticCurveTo(9, SH * 0.3, 12, SH * 0.42); q.stroke();
        q.restore();
      });
      band = layer(SW, 140, (q) => { const b = q.createLinearGradient(0, 0, 0, 140); b.addColorStop(0, "rgba(90,255,150,0)"); b.addColorStop(0.7, "rgba(90,255,150,.5)"); b.addColorStop(0.85, "rgba(150,255,190,.8)"); b.addColorStop(1, "rgba(90,255,150,0)"); q.fillStyle = b; q.fillRect(0, 0, SW, 140); });
    }
    function screw(q, x, y, r, a) {
      q.save(); q.translate(x, y);
      q.beginPath(); q.arc(0, 1, r + 2.5, 0, TAU); q.fillStyle = "rgba(0,0,0,.55)"; q.fill();
      const gr = q.createRadialGradient(-r * 0.4, -r * 0.5, 1, 0, 0, r * 1.1); gr.addColorStop(0, "#f2f3f4"); gr.addColorStop(0.5, "#9da2a6"); gr.addColorStop(1, "#4b4f52");
      q.beginPath(); q.arc(0, 0, r, 0, TAU); q.fillStyle = gr; q.fill();
      q.rotate(a); q.fillStyle = "#26292b"; q.fillRect(-r * 0.8, -r * 0.13, r * 1.6, r * 0.26); q.fillStyle = "rgba(255,255,255,.35)"; q.fillRect(-r * 0.8, r * 0.13, r * 1.6, 0.8);
      q.restore();
    }
    function slot(q, x, y, w, h) {
      q.save(); q.beginPath(); q.roundRect(x, y, w, h, h / 2); q.fillStyle = "#070808"; q.fill();
      q.clip(); q.shadowColor = "rgba(0,0,0,1)"; q.shadowBlur = 6; q.shadowOffsetY = 3; q.strokeStyle = "#000"; q.lineWidth = 4; q.beginPath(); q.roundRect(x - 2, y - 2, w + 4, h + 4, h / 2 + 2); q.stroke(); q.restore();
      q.strokeStyle = "rgba(255,255,255,.16)"; q.lineWidth = 1.2; q.beginPath(); q.moveTo(x + h / 2, y + h + 1); q.lineTo(x + w - h / 2, y + h + 1); q.stroke();
    }
    function badge(q, x, y) {
      q.save(); q.translate(x, y);
      let gr = q.createLinearGradient(0, -36, 0, 36); gr.addColorStop(0, "#f4d58a"); gr.addColorStop(0.5, "#b4862f"); gr.addColorStop(1, "#6e4c15");
      q.shadowColor = "rgba(0,0,0,.6)"; q.shadowBlur = 6; q.shadowOffsetY = 3; q.beginPath(); q.ellipse(0, 0, 40, 40, 0, 0, TAU); q.fillStyle = gr; q.fill(); q.shadowColor = "transparent";
      gr = q.createLinearGradient(0, -32, 0, 32); gr.addColorStop(0, "#5a3d10"); gr.addColorStop(1, "#c99a40"); q.beginPath(); q.arc(0, 0, 32, 0, TAU); q.fillStyle = gr; q.fill();
      q.beginPath(); q.arc(0, 0, 30, 0, TAU); q.fillStyle = "#2b2f33"; q.fill();
      q.lineWidth = 2.4; for (const a of [0, Math.PI / 3, -Math.PI / 3]) { q.save(); q.rotate(a); q.beginPath(); q.ellipse(0, 0, 22, 8, 0, 0, TAU); q.strokeStyle = "#e9c574"; q.stroke(); q.restore(); }
      q.beginPath(); q.arc(0, 0, 4.5, 0, TAU); q.fillStyle = "#f6dd9a"; q.fill();
      q.restore();
    }
    function knob(q, x, y, r, R) {
      q.save(); q.translate(x, y);
      q.beginPath(); q.arc(0, 3, r + 4, 0, TAU); q.fillStyle = "rgba(0,0,0,.5)"; q.fill();
      for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; q.beginPath(); q.arc(Math.cos(a) * r, Math.sin(a) * r, 2.6, 0, TAU); q.fillStyle = i % 2 ? "#2a2d30" : "#5d6266"; q.fill(); }
      const gr = q.createRadialGradient(-r * 0.3, -r * 0.4, 2, 0, 0, r); gr.addColorStop(0, "#9aa0a5"); gr.addColorStop(1, "#2b2e31"); q.beginPath(); q.arc(0, 0, r - 1, 0, TAU); q.fillStyle = gr; q.fill();
      q.beginPath(); q.arc(0, 0, r * 0.62, 0, TAU); const g2 = q.createLinearGradient(0, -r, 0, r); g2.addColorStop(0, "#d4d8db"); g2.addColorStop(1, "#555a5e"); q.fillStyle = g2; q.fill();
      q.rotate(-0.7); q.fillStyle = "#e0a336"; q.fillRect(-1.5, -r * 0.58, 3, r * 0.4); q.restore();
    }
    function gauge(q, x, y, kind) {
      q.save(); q.translate(x, y);
      q.shadowColor = "rgba(0,0,0,.7)"; q.shadowBlur = 10; q.shadowOffsetY = 4; q.beginPath(); q.arc(0, 0, GR, 0, TAU);
      let gr = q.createLinearGradient(0, -GR, 0, GR); gr.addColorStop(0, "#f4d58a"); gr.addColorStop(0.5, "#a77a28"); gr.addColorStop(1, "#5e400f"); q.fillStyle = gr; q.fill(); q.shadowColor = "transparent";
      q.beginPath(); q.arc(0, 0, GR - 6, 0, TAU); gr = q.createRadialGradient(-10, -14, 4, 0, 0, GR); gr.addColorStop(0, "#f7f0dc"); gr.addColorStop(1, "#c9bc98"); q.fillStyle = gr; q.fill();
      q.strokeStyle = "#1d1a14"; q.lineCap = "butt";
      for (let i = 0; i <= 20; i++) { const a = (135 + 270 * (i / 20)) * D2R, r0 = i % 5 ? 34 : 29; q.lineWidth = i % 5 ? 1.2 : 2.2; q.beginPath(); q.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); q.lineTo(Math.cos(a) * 39, Math.sin(a) * 39); q.stroke(); }
      q.strokeStyle = "#c2381a"; q.lineWidth = 4; q.beginPath(); q.arc(0, 0, 37, (135 + 270 * 0.8) * D2R, 405 * D2R); q.stroke();
      q.strokeStyle = "#1d1a14"; q.fillStyle = "#1d1a14"; q.lineWidth = 1.8; q.translate(0, 22);
      if (kind === 0) { q.fillRect(-8, -3, 4, 6); q.beginPath(); q.moveTo(-4, -3); q.lineTo(1, -7); q.lineTo(1, 7); q.lineTo(-4, 3); q.fill(); for (const r of [4, 8]) { q.beginPath(); q.arc(2, 0, r, -0.8, 0.8); q.stroke(); } }
      else { q.beginPath(); q.arc(6, 0, 2.4, 0, TAU); q.fill(); for (const r of [5, 9]) { q.beginPath(); q.arc(6, 0, r, Math.PI - 0.8, Math.PI + 0.8); q.stroke(); } }
      q.restore();
    }
    buildStatic();

    // ─── per-frame buffers ───────────────────────────────────────────────────────────────────────────────────
    const pc = mkc(SW * K, SH * K), pg = pc.getContext("2d", { alpha: false });
    const q2 = mkc(pc.width / 2, pc.height / 2), q4 = mkc(pc.width / 4, pc.height / 4), q8 = mkc(pc.width / 8, pc.height / 8), fr = mkc(q4.width, q4.height), fb = mkc(q4.width, q4.height);
    const g2 = q2.getContext("2d"), g4 = q4.getContext("2d"), g8 = q8.getContext("2d"), gfr = fr.getContext("2d"), gfb = fb.getContext("2d");
    const bl = mkc(q4.width, q4.height), gb = bl.getContext("2d");
    let frame = 0;

    function eachDraw(kind, space) {
      for (const n of ORDER) { const d = DEFS[n], fn = d[kind], w = wv(n); if (!fn || w < 0.003) continue;
        c.weight = w; c.mem = mem[n]; space.save(); try { fn(space, w, c); } catch (e) { console.warn("state " + n + "." + kind + ":", e); } space.restore(); }
    }

    function drawFace(q, P, blink) {
      const tx = P.turn * 24;
      // eyes
      for (const s of [-1, 1]) {
        const L = s < 0, lid = (L ? P.lidL : P.lidR) * (1 - blink), sq = clamp01(L ? P.squintL : P.squintR), wide = Math.max(0, lid - 1);
        const far = Math.max(0, s * P.turn), rx = 44 * (1 - 0.2 * far) * (1 + wide * 0.15), ry = 50 * (1 + wide * 0.3);
        const ex = s * 62 + tx * (1 + 0.15 * s * P.turn), ey = -22;
        const open = clamp01(lid), yc = ey + ry * 0.32;
        const yTop = lerp(yc, ey - ry * 1.04, open), yBot = lerp(yc + 0.01, lerp(ey + ry * 1.04, ey + ry * 0.05, sq), Math.pow(open, 0.35));
        const bTop = 12 * (1 - open) - 10 * sq * (1 - open), bBot = -16 * sq;
        const band = (pad) => path().m(ex - rx - pad, yTop - pad).q(ex, yTop + 2 * bTop - pad, ex + rx + pad, yTop - pad).l(ex + rx + pad, yBot + pad).q(ex, yBot + 2 * bBot + pad, ex - rx - pad, yBot + pad).pts;
        const eye = path().ell(ex, ey, rx, ry, 40).pts;
        if (yBot - yTop > 1) {
          q.save(); trace(q, band(0)); q.clip();
          fill(q, eye, "#b9ffd0");
          q.save(); trace(q, eye); q.clip(); q.fillStyle = tone(q, 0.35, "#4fd583"); q.fillRect(ex - rx, ey - ry, rx * 2, ry * 0.7); q.restore();
          const ps = P.pupilSize, px = ex + clamp(P.pupilX, -1.2, 1.2) * rx * 0.45, py = ey + clamp(P.pupilY, -1.2, 1.2) * ry * 0.4 + 6;
          fill(q, path().ell(px, py, 18 * ps * (1 - 0.2 * far), 24 * ps, 24).pts, PAL.void);
          fill(q, path().ell(px - 6 * ps, py - 9 * ps, 5.5 * ps, 6.5 * ps, 14).pts, PAL.hot);
          fill(q, path().ell(px + 6 * ps, py + 8 * ps, 2.2 * ps, 2.2 * ps, 10).pts, "#8dffb4");
          q.restore();
          q.save(); trace(q, band(5)); q.clip(); ink(q, eye, 2.5, 7, { closed: true, heavy: [0, -1] }); q.restore();
        }
        // upper lid line across the eye (thick lash line), lower lid line when squinting
        const hw = (y) => rx * Math.sqrt(Math.max(0, 1 - Math.pow((y - ey) / ry, 2)));
        const wT = hw(yTop + bTop);
        if (wT > 3) ink(q, path().m(ex - wT - 3, yTop).q(ex, yTop + 2 * bTop, ex + wT + 3, yTop, 16).pts, 2, 8 + 2 * (1 - open));
        if (open < 0.5) ink(q, path().m(ex + s * (wT + 2), yTop).l(ex + s * (wT + 12), yTop - 6).pts, 2, 4); // lash flick when closing
        const wB = hw(yBot + bBot);
        if (sq > 0.08 && wB > 3) ink(q, path().m(ex - wB, yBot).q(ex, yBot + 2 * bBot, ex + wB, yBot, 14).pts, 1, 2 + 4 * sq, { color: lerp(0, 1, sq) > 0.5 ? PAL.bright : PAL.mid });
        // brow
        const br = L ? P.browL : P.browR, bt = L ? P.browTiltL : P.browTiltR;
        const bx = s * 64 + tx * 1.1, by = -98 - br * 26 - (wide * 14), ang = s * bt * 0.42, arch = 12 * (1 - 0.6 * Math.max(0, -br));
        q.save(); q.translate(bx, by); q.rotate(ang);
        ink(q, path().m(-s * 36, 4).q(0, -arch * 2 + 4, s * 44, 6, 16).pts, 4, 15, { profile: (u, f) => (s < 0 ? 1 - u : u) < 0.85 ? Math.min(1, 0.55 + f) : f });
        q.restore();
      }
      // cheeks
      const ck = clamp01(P.cheek);
      if (ck > 0.02) for (const s of [-1, 1]) { q.save(); q.globalAlpha = Math.min(1, ck * 1.3); q.fillStyle = tone(q, 0.25 + ck * 0.55, PAL.mid); q.beginPath(); q.ellipse(s * 104 + tx, 62, 36, 22, 0, 0, TAU); q.fill(); q.restore(); }
      // nose
      ink(q, path().m(2 + tx * 1.2, 4).c(24 + tx * 1.2, 22, 26 + tx * 1.2, 44, 4 + tx * 1.2, 46, 16).pts, 2, 7, { heavy: [0.7, 0.7], taper: 0.5 });
      // mouth
      const sm = clamp(P.smile, -1.2, 1.2), op = clamp01(P.mouthOpen), rd = clamp01(P.mouthRound), jw = clamp01(P.jaw);
      const mx = P.mouthShift * 38 + tx * 1.15, my = 106, hw = 64 * P.mouthWidth * (1 - 0.42 * rd) * (1 + 0.08 * sm);
      const cy = my - sm * 24, ctlU = my + sm * 22 - op * 16, ctlL = ctlU + 4 + op * (96 + jw * 46) * (1 - 0.15 * rd);
      const N = 20, up = [], lo = [];
      for (let i = 0; i <= N; i++) { const u = i / N, x = lerp(mx - hw, mx + hw, u), b = 2 * u * (1 - u);
        up.push(x, (1 - b) * cy + b * ctlU); lo.push(x, (1 - b) * cy + b * ctlL); }
      if (rd > 0.01) { // blend towards an ellipse for 'oo'
        const ecy = (ctlU + ctlL) / 4 + cy / 2, ery = Math.max(2, (ctlL - ctlU) / 4 + 2);
        for (let i = 0; i <= N; i++) { const a = Math.PI + (i / N) * Math.PI, ux = mx + Math.cos(a) * hw, k = 2 * i;
          up[k] = lerp(up[k], ux, rd); up[k + 1] = lerp(up[k + 1], ecy + Math.sin(a) * ery, rd); lo[k] = lerp(lo[k], ux, rd); lo[k + 1] = lerp(lo[k + 1], ecy - Math.sin(a) * ery, rd); }
      }
      const gap = (ctlL - ctlU) * 0.5;
      if (gap > 2.5) {
        const shape = up.slice(); for (let i = N; i >= 0; i--) shape.push(lo[2 * i], lo[2 * i + 1]);
        fill(q, shape, PAL.void);
        q.save(); trace(q, shape); q.clip();
        const tt = clamp01(P.teeth) * smooth(gap / 14);
        if (tt > 0.02) { const tb = up.slice(); for (let i = N; i >= 0; i--) tb.push(up[2 * i], up[2 * i + 1] + 15 * tt); fill(q, tb, "#c6ffd7"); }
        fill(q, path().ell(mx + hw * 0.1, (ctlL + cy) / 2 + gap * 0.42, hw * 0.55, Math.max(3, gap * 0.42), 24).pts, PAL.mid);
        q.fillStyle = tone(q, 0.35, PAL.deep); q.fillRect(mx - hw, cy - 40, hw * 2, 200);
        q.restore();
        ink(q, shape, 3, 9, { closed: true, heavy: [0, 1] });
      } else {
        ink(q, up, 3, 9 + 2 * Math.abs(sm), { taper: 0.45 });
      }
      // corner creases (smile) / downturn ticks (frown), lower-lip shadow, chin
      const ca = clamp01(Math.abs(sm) * 1.6 - 0.1);
      if (ca > 0.02) for (const s of [-1, 1]) {
        const x0 = mx + s * (hw + 4), y0 = cy;
        q.save(); q.globalAlpha = ca;
        if (sm > 0) ink(q, path().m(x0 - s * 2, y0 - 14).q(x0 + s * 12, y0, x0 - s * 1, y0 + 14, 10).pts, 1.5, 5.5);
        else ink(q, path().m(x0, y0 - 2).q(x0 + s * 6, y0 + 6, x0 + s * 4, y0 + 14, 8).pts, 1.5, 4.5);
        q.restore();
      }
      const ll = Math.max(ctlL, ctlU) * 0.5 + cy * 0.5;
      ink(q, path().m(mx - hw * 0.28, ll + 18 + gap * 0.1).q(mx, ll + 26 + gap * 0.1, mx + hw * 0.28, ll + 18 + gap * 0.1, 10).pts, 1, 4, { color: PAL.mid });
      ink(q, path().m(mx * 0.5 - 16, 172 + jw * 22).q(mx * 0.5, 180 + jw * 22, mx * 0.5 + 16, 172 + jw * 22, 8).pts, 1, 4, { color: PAL.mid });
    }

    function draw() {
      const PR = opts.profile, pt = PR ? () => { PR._f && PR._f(); } : null; let _t0 = PR ? performance.now() : 0; const mark = PR ? (k) => { pg.getImageData(0, 0, 1, 1); g.getImageData(0, 0, 1, 1); const n = performance.now(); PR[k] = (PR[k] || 0) + n - _t0; _t0 = n; } : () => {};
      if (bgVer !== fontVer) buildBg();
      frame++;
      const P = {}; for (const k of KEYS) P[k] = S[k].x;
      const tau = t - blinkAt, blink = tau < 0 ? 0 : tau < 0.06 ? smooth(tau / 0.06) : tau < 0.2 ? 1 - smooth((tau - 0.06) / 0.14) : 0;
      const breath = Math.sin(t * TAU / 4.3), swayX = 5 * Math.sin(t * 0.53) + 3 * Math.sin(t * 1.27 + 1), swayR = 0.018 * Math.sin(t * 0.41 + 0.5) + 0.008 * Math.sin(t * 1.13);
      Object.assign(c, { t, dt: 0, state: active, since: t - changedAt });
      // phosphor (with a little persistence: last frame shows through 18%)
      pg.setTransform(K, 0, 0, K, 0, 0); pg.lineJoin = pg.lineCap = "round";
      pg.globalAlpha = frame > 1 ? 0.82 : 1; pg.drawImage(bgImgs[(frame * 7 + (frame >> 2)) % 3], 0, 0, SW, SH); pg.globalAlpha = 1;
      // decorative atom orbits behind the mascot
      const hx = HEAD.x + P.headX * 55 + swayX, hy = HEAD.y + P.headY * 35 + breath * 2 + P.shrug * 14;
      pg.save(); pg.translate(HEAD.x + P.headX * 20, HEAD.y - 20); pg.strokeStyle = "rgba(40,170,90,.42)"; pg.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) { const a = i * (TAU / 3) + t * 0.05; pg.save(); pg.rotate(a); pg.beginPath(); pg.ellipse(0, 0, 330, 96, 0, 0, TAU); pg.stroke();
        const e = t * (0.5 + 0.13 * i) + i * 2; pg.fillStyle = PAL.mid; pg.beginPath(); pg.arc(Math.cos(e) * 330, Math.sin(e) * 96, 4.5, 0, TAU); pg.fill(); pg.restore(); }
      pg.restore();
      eachDraw("backdrop", pg); mark("bg");
      // body
      const bx = BODY.x + P.headX * 19 + swayX * 0.3, by = BODY.y + breath * 3 - P.shrug * 18;
      pg.drawImage(bodyImg, bx + BB.x, by + BB.y, BB.w, BB.h); mark("body");
      // head
      const rot = P.tilt + swayR, nx = NECK.x + (hx - HEAD.x), ny = NECK.y + (hy - HEAD.y);
      pg.save(); pg.translate(nx, ny); pg.rotate(rot); pg.translate(HEAD.x - NECK.x, HEAD.y - NECK.y);
      head.x = nx + Math.cos(rot) * 0 - Math.sin(rot) * (HEAD.y - NECK.y); head.y = ny + Math.cos(rot) * (HEAD.y - NECK.y); head.rot = rot;
      // antenna (behind the hair cap)
      const aa = antA, len = 78, tipX = Math.sin(aa) * len, tipY = -214 - Math.cos(aa) * len, gw = clamp01(P.glow);
      ink(pg, path().m(0, -212).q(Math.sin(aa * 0.4) * len * 0.5, -214 - len * 0.55, tipX, tipY, 14).pts, 4, 6, { taper: 0.2 });
      fill(pg, path().ell(tipX, tipY, 13, 13, 24).pts, PAL.dim);
      pg.globalAlpha = 0.25 + 0.75 * gw; fill(pg, path().ell(tipX, tipY, 9, 9, 20).pts, gw > 0.6 ? PAL.hot : PAL.bright); pg.globalAlpha = 1;
      ink(pg, path().ell(tipX, tipY, 13, 13, 24).pts, 2.5, 5, { closed: true, heavy: [0.6, 0.8] });
      if (gw > 0.45) { pg.globalAlpha = smooth((gw - 0.45) / 0.4); spark(pg, tipX, tipY, 22 + 8 * Math.sin(t * 9), PAL.bright); fill(pg, path().ell(tipX, tipY, 8, 8, 16).pts, PAL.hot); pg.globalAlpha = 1; }
      pg.drawImage(headImg, HB.x, HB.y, HB.w, HB.h); mark("headimg");
      for (const s of [-1, 1]) { pg.globalAlpha = 0.15 + 0.85 * gw; fill(pg, path().ell(s * 172, 8, 9, 9, 16).pts, gw > 0.6 ? PAL.hot : PAL.bright); pg.globalAlpha = 1; }
      drawFace(pg, P, blink); mark("face");
      eachDraw("overlay", pg);
      pg.restore();
      // front chrome: meters, footer scope, activity lamps
      for (let i = 0; i < 14; i++) { const on = spEnv * 14 > i + 0.3, x = 674 + i * 17;
        pg.fillStyle = on ? (i > 10 ? PAL.hot : PAL.bright) : "rgba(60,200,110,.18)"; pg.fillRect(x, 31, 12, 14);
        const on2 = heEnv * 14 > i + 0.3; pg.fillStyle = on2 ? PAL.mid : "rgba(60,200,110,.12)"; pg.fillRect(x, 56, 12, 10); }
      pg.drawImage(frontImg, 0, SH - 60, SW, 60);
      const base = SH - 26;
      for (const [hist, col, amp, ph, lw] of [[histH, "rgba(60,200,110,.75)", 13, 1.7, 1.6], [histS, PAL.bright, 17, 0, 2.6]]) {
        pg.strokeStyle = col; pg.lineWidth = lw; pg.beginPath();
        for (let i = 0; i < HIST; i++) { const v = hist[(histI + i) % HIST], x = 120 + (i / (HIST - 1)) * 520, y = base + Math.sin(i * 1.15 + t * 9 + ph) * v * amp * 1.6; i ? pg.lineTo(x, y) : pg.moveTo(x, y); }
        pg.stroke();
      }
      for (let j = 0; j < 6; j++) { const x = 700 + j * 30; pg.fillStyle = "rgba(60,200,110,.2)"; pg.fillRect(x, base - 7, 18, 14); if (lamps[j] > 0.05) { pg.globalAlpha = lamps[j]; pg.fillStyle = j < 3 ? PAL.bright : PAL.mid; pg.fillRect(x, base - 7, 18, 14); pg.globalAlpha = 1; } }
      eachDraw("screen", pg); mark("chrome");

      // ─── composite onto the device ─────────────────────────────────────────────────────────────────────────
      const X = OX + SX * K, Y = OY + SY * K, Wp = SW * K, Hp = SH * K;
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.imageSmoothingEnabled = true;
      g.drawImage(pc, X, Y); mark("pc");
      g2.drawImage(pc, 0, 0, q2.width, q2.height); g4.drawImage(q2, 0, 0, q4.width, q4.height); g8.drawImage(q4, 0, 0, q8.width, q8.height);
      for (const [gx, col] of [[gfr, "#ff5a28"], [gfb, "#2b8dff"]]) { gx.globalCompositeOperation = "copy"; gx.drawImage(q4, 0, 0); gx.globalCompositeOperation = "color"; gx.fillStyle = col; gx.fillRect(0, 0, q4.width, q4.height); }
      const bw = q4.width, bh = q4.height, sh = 0.7 * K;
      gb.globalCompositeOperation = "copy"; gb.globalAlpha = 0.3; gb.drawImage(q4, 0, 0);
      gb.globalCompositeOperation = "lighter"; gb.globalAlpha = 0.42; gb.drawImage(q8, -2, -2, bw + 4, bh + 4);
      gb.globalAlpha = 0.15; gb.drawImage(fr, sh, 0); gb.drawImage(fb, -sh, 0);
      const fl = 0.93 + 0.07 * Math.sin(t * 61) * Math.sin(t * 7.7);
      g.globalCompositeOperation = "lighter"; g.globalAlpha = fl; g.drawImage(bl, X, Y, Wp, Hp); mark("bloom");
      const by2 = ((t / 7.5) % 1) * (SH + 140) - 140; g.globalAlpha = 0.07; g.drawImage(band, X, Y + by2 * K, Wp, 140 * K);
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1; g.drawImage(glassImg, X, Y, Wp, Hp); mark("glass");
      g.drawImage(caseImg, OX, OY, 1280 * K, 720 * K); mark("case");
      // pilot lamp (on air)
      const la = 0.25 + 0.75 * clamp01(spEnv * 2.2);
      g.setTransform(K, 0, 0, K, OX, OY);
      let rg = g.createRadialGradient(LAMP.x, LAMP.y, 2, LAMP.x, LAMP.y, 40); rg.addColorStop(0, "rgba(255,190,80," + la + ")"); rg.addColorStop(0.3, "rgba(255,140,30," + la * 0.5 + ")"); rg.addColorStop(1, "rgba(255,120,20,0)");
      g.globalAlpha = 1; g.fillStyle = rg; g.fillRect(LAMP.x - 40, LAMP.y - 40, 80, 80);
      g.globalCompositeOperation = "source-over";
      rg = g.createRadialGradient(LAMP.x - 4, LAMP.y - 5, 1, LAMP.x, LAMP.y, 15); rg.addColorStop(0, "rgba(255,240,200," + (0.5 + 0.5 * la) + ")"); rg.addColorStop(0.5, "rgba(240,140,30," + (0.35 + 0.65 * la) + ")"); rg.addColorStop(1, "rgba(90,40,5,1)");
      g.fillStyle = rg; g.beginPath(); g.arc(LAMP.x, LAMP.y, 14, 0, TAU); g.fill();
      // gauge needles
      for (const [j, G0] of [[0, GA], [1, GB]]) {
        const a = (135 + 270 * clamp(needle[j].x, -0.02, 1.04)) * D2R; g.save(); g.translate(G0.x, G0.y); g.rotate(a);
        g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.moveTo(-10, 2.5); g.lineTo(38, 3.5); g.lineTo(38, 5); g.lineTo(-10, 5.5); g.fill();
        g.fillStyle = "#c8361a"; g.beginPath(); g.moveTo(-12, -2.4); g.lineTo(39, -0.6); g.lineTo(39, 0.6); g.lineTo(-12, 2.4); g.closePath(); g.fill();
        g.restore(); g.drawImage(gaugeGlass, G0.x - GR - 2, G0.y - GR - 2, GR * 2 + 4, GR * 2 + 4);
      }
      g.setTransform(1, 0, 0, 1, 0, 0); mark("hw");
    }

    return { step, draw, get state() { return active; }, get time() { return t; }, params: rig, weights };
  }

  const params = {}; for (const k of KEYS) { const p = PARAMS[k]; params[k] = Object.freeze({ base: p[0], min: p[1], max: p[2], stiffness: p[3], doc: p[4] }); }
  G.CradleFace = { create, defineState, get states() { return ORDER.slice(); }, loadFont, params: Object.freeze(params), style,
    space: Object.freeze({ screen: { w: SW, h: SH, head: HEAD }, head: { eyes: [[-62, -22], [62, -22]], mouth: [0, 106], crown: [0, -206], chin: [0, 204], ears: [[-172, 8], [172, 8]] } }) };
})(typeof window !== "undefined" ? window : globalThis);
