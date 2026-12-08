// Injected into meet.google.com before its own scripts.
// Capture: every remote audio track (RTCPeerConnection "track") is mixed and sent to the host as PCM s16le 16 kHz (window.__cradleAudio).
// Speak: getUserMedia returns a WebAudio stream the host fills with PCM s16le 24 kHz (window.__cradlePlay); __cradleStop cuts it.
(() => {
  if (window.__cradle) return; window.__cradle = true;
  let ctx, dest, mix, proc, head = 0, live = [];
  const ensure = () => {
    if (ctx) return;
    ctx = new AudioContext({ sampleRate: 48000 });
    dest = ctx.createMediaStreamDestination();
    mix = ctx.createGain();
    proc = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain(); mute.gain.value = 0;
    mix.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
    proc.onaudioprocess = (e) => {
      const x = e.inputBuffer.getChannelData(0), n = Math.floor(x.length / 3), out = new Int16Array(n);
      for (let i = 0; i < n; i++) { const v = (x[3 * i] + x[3 * i + 1] + x[3 * i + 2]) / 3; out[i] = Math.max(-1, Math.min(1, v)) * 32767; }
      const b = new Uint8Array(out.buffer); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      if (window.__cradleAudio) window.__cradleAudio(btoa(s));
    };
  };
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
    if (c && c.video) { try { (await gum({ video: c.video })).getVideoTracks().forEach((t) => out.addTrack(t)); } catch (e) {} }
    return out;
  };
  window.__cradlePlay = (b64) => {
    ensure(); ctx.resume();
    const bin = atob(b64), n = bin.length >> 1, buf = ctx.createBuffer(1, n, 24000), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; ch[i] = v / 32768; }
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(dest);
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
