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
  window.__cradleStop = () => { for (const s of live) { try { s.stop(); } catch (e) {} } live = []; head = 0; };
  window.__cradlePlaying = () => ctx ? Math.max(0, Math.round((head - ctx.currentTime) * 1000)) : 0;
})();
