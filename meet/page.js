// Injected into meet.google.com before its own scripts.
// Capture: every remote audio track (RTCPeerConnection "track") is mixed and sent to the host as PCM s16le 16 kHz (window.__cradleAudio).
// Speak: getUserMedia returns a WebAudio stream the host fills with PCM s16le 24 kHz (window.__cradlePlay); __cradleStop cuts it.
(() => {
  if (window.__cradle) return; window.__cradle = true;
  let ctx, dest, mix, proc, an, heard = 0, head = 0, live = [];
  const ensure = () => {
    if (ctx) return;
    ctx = new AudioContext({ sampleRate: 48000 });
    dest = ctx.createMediaStreamDestination();
    an = ctx.createAnalyser(); an.fftSize = 512;
    mix = ctx.createGain();
    proc = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain(); mute.gain.value = 0;
    mix.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
    proc.onaudioprocess = (e) => {
      const x = e.inputBuffer.getChannelData(0), n = Math.floor(x.length / 3), out = new Int16Array(n);
      let ss = 0; for (let i = 0; i < x.length; i += 4) ss += x[i] * x[i]; heard = Math.min(1, Math.sqrt(ss / (x.length / 4)) * 6);
      for (let i = 0; i < n; i++) { const v = (x[3 * i] + x[3 * i + 1] + x[3 * i + 2]) / 3; out[i] = Math.max(-1, Math.min(1, v)) * 32767; }
      const b = new Uint8Array(out.buffer); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      if (window.__cradleAudio) window.__cradleAudio(btoa(s));
    };
  };
  // ---- camera: a canvas we draw (a looping video file, or a generated agent card) with a ring that follows our own TTS level
  const CFG = window.__cradleCfg || {};
  let status = "", cv = null, lvl = 0;
  const level = () => {
    if (!an) return 0; const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d);
    let s = 0; for (const v of d) s += v * v; return Math.min(1, Math.sqrt(s / d.length) * 6);
  };
  const camera = () => {
    if (cv) return cv;
    cv = document.createElement("canvas"); cv.width = 1280; cv.height = 720; const g = cv.getContext("2d");
    const V = CFG.video || {}; let vid = null;
    if (V.mode === "face" && window.CradleFace) {
      const face = window.CradleFace.create(cv, { name: CFG.name }); let last = performance.now();
      if (CFG.font && window.CradleFace.loadFont) window.CradleFace.loadFont(CFG.font);
      const tick = () => { const now = performance.now(), dt = Math.min(.2, (now - last) / 1000); last = now; face.step(dt, { speak: level(), hear: heard, state: status }); face.draw(); };
      setInterval(tick, 40); tick(); return cv;
    }
    if (V.mode === "file" && window.__cradleVideoFile) {
      vid = document.createElement("video"); vid.muted = true; vid.loop = true; vid.playsInline = true;
      window.__cradleVideoFile().then((b64) => fetch("data:video/webm;base64," + b64)).then((r) => r.blob()).then((b) => { vid.src = URL.createObjectURL(b); return vid.play(); }).catch(() => { vid = null; });
    }
    const pill = (x, y, text, l) => {
      g.font = "600 30px sans-serif"; const w = g.measureText(text).width + 70;
      g.fillStyle = "rgba(15,23,42,0.72)"; g.beginPath(); g.roundRect(x, y, w, 52, 26); g.fill();
      g.fillStyle = l > 0.05 ? "#34d399" : "#a78bfa"; g.beginPath(); g.arc(x + 28, y + 26, 9 + l * 7, 0, 7); g.fill();
      g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(text, x + 50, y + 27);
    };
    const draw = () => {
      lvl = Math.max(level(), lvl * 0.8);
      const W = cv.width, H = cv.height, sub = ({ working: "working on it…", confused: "hm?" })[status] || (lvl > 0.05 ? "speaking" : (V.label || "AI agent") + " · listening");
      if (vid && vid.readyState >= 2) {
        const s = Math.max(W / vid.videoWidth, H / vid.videoHeight), w = vid.videoWidth * s, h = vid.videoHeight * s;
        g.drawImage(vid, (W - w) / 2, (H - h) / 2, w, h);
        if (V.label) pill(28, 28, V.label, lvl);
        else if (status || lvl > 0.05) { g.fillStyle = status ? "#fbbf24" : "#34d399"; g.beginPath(); g.arc(52, 52, 12 + lvl * 8, 0, 7); g.fill(); } // no text: a dot, green = speaking, amber = working
        return;
      }
      const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#0f172a"); bg.addColorStop(1, "#312e81"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
      const cx = W / 2, cy = 290, r = 120, t = performance.now() / 1000;
      for (let i = 3; i >= 1; i--) { g.strokeStyle = "rgba(167,139,250," + (0.12 + lvl * 0.25) / i + ")"; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, r + i * 18 + lvl * 50 + Math.sin(t * 2 + i) * 3, 0, 7); g.stroke(); }
      const fg = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r); fg.addColorStop(0, "#8b5cf6"); fg.addColorStop(1, "#06b6d4");
      g.fillStyle = fg; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 92px sans-serif"; g.fillText("AI", cx, cy + 4);
      g.font = "600 52px sans-serif"; g.fillText(CFG.name || "AI agent", cx, 520);
      g.font = "400 32px sans-serif"; g.fillStyle = "#c4b5fd"; g.fillText(sub, cx, 580);
      g.textAlign = "start";
    };
    setInterval(draw, 66); draw();
    return cv;
  };
  window.__cradleStatus = (s) => { status = s || ""; };
  const PC = window.RTCPeerConnection;
  function Wrapped(...a) {
    const pc = new PC(...a);
    pc.addEventListener("track", (ev) => {
      if (ev.track.kind !== "audio") return;
      ensure(); ctx.resume();
      const src = ctx.createMediaStreamSource(new MediaStream([ev.track])); src.connect(mix);
      const el = new Audio(); el.muted = true; el.srcObject = new MediaStream([ev.track]); el.play().catch(() => {}); // Chrome only feeds remote WebRTC audio into WebAudio while a media element consumes it
    });
    return pc;
  }
  Wrapped.prototype = PC.prototype; Object.setPrototypeOf(Wrapped, PC);
  window.RTCPeerConnection = Wrapped; window.webkitRTCPeerConnection = Wrapped;
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    ensure(); ctx.resume();
    const out = new MediaStream();
    if (c && c.audio) dest.stream.getAudioTracks().forEach((t) => out.addTrack(t));
    if (c && c.video) {
      if (CFG.video && CFG.video.mode !== "off") out.addTrack(camera().captureStream(24).getVideoTracks()[0]);
      else { try { (await gum({ video: c.video })).getVideoTracks().forEach((t) => out.addTrack(t)); } catch (e) {} }
    }
    return out;
  };
  window.__cradlePlay = (b64) => {
    ensure(); ctx.resume();
    const bin = atob(b64), n = bin.length >> 1, buf = ctx.createBuffer(1, n, 24000), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; ch[i] = v / 32768; }
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(dest); s.connect(an);
    head = Math.max(head, ctx.currentTime + 0.05); s.start(head); head += buf.duration;
    live.push(s); s.onended = () => { live = live.filter((x) => x !== s); };
    return Math.round((head - ctx.currentTime) * 1000);
  };
  // ---- who speaks: Meet's own captions (name + growing text) and a roster from participant tiles
  const capSeen = new Map(); let capTimer = 0;
  const scanCaptions = () => {
    capTimer = 0;
    const region = [...document.querySelectorAll('[role="region"]')].find((r) => /caption/i.test(r.getAttribute("aria-label") || ""));
    if (!region || !window.__cradleSpeaker) return;
    for (const block of region.children) {
      const lines = (block.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean);
      if (lines.length < 2) continue;
      const name = lines[0], text = lines.slice(1).join(" ");
      const key = block; const prev = capSeen.get(key) || "";
      if (text !== prev) { capSeen.set(key, text); window.__cradleSpeaker(JSON.stringify({ kind: "caption", name, text: text.slice(-200) })); }
    }
  };
  new MutationObserver(() => { if (!capTimer) capTimer = setTimeout(scanCaptions, 150); }).observe(document, { subtree: true, childList: true, characterData: true });
  window.__cradleRoster = () => {
    const seen = new Map();
    for (const el of document.querySelectorAll("[data-participant-id]")) {
      const id = el.getAttribute("data-participant-id"); const name = (el.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean)[0];
      if (id && name && !seen.has(id)) seen.set(id, name);
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  };
  // diagnostics for finding Meet's speaking indicator: per tile, the class lists of its descendants
  window.__cradleDiag = () => [...document.querySelectorAll("[data-participant-id]")].slice(0, 12).map((el) => ({
    id: el.getAttribute("data-participant-id"), name: (el.innerText || "").split("\n")[0],
    classes: [...el.querySelectorAll("*")].slice(0, 80).map((d) => (d.getAttribute("class") || "") + (d.getAttribute("data-audio-level") ? "|lvl=" + d.getAttribute("data-audio-level") : "")).join(" ; "),
  }));
  window.__cradleStop = () => { for (const s of live) { try { s.stop(); } catch (e) {} } live = []; head = 0; };
  window.__cradlePlaying = () => ctx ? Math.max(0, Math.round((head - ctx.currentTime) * 1000)) : 0;
})();
