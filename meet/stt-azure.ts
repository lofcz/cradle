// Azure MAI-Transcribe-2-Streaming (Realtime API, public preview). Docs: learn.microsoft.com/.../mai-transcribe-2-streaming-realtime
// No server-side turn detection and no diarization: this adapter commits on its own energy-based pause detection,
// and words carry no speaker. Needs a Foundry resource (*.services.ai.azure.com) with a MAI-Transcribe-2-Streaming deployment.
import type { SttConfig } from "./config";
import type { SttHandlers, Stt, Word } from "./stt";

export async function azure(cfg: SttConfig & { endpoint?: string; deployment?: string }, env: Record<string, string>, h: SttHandlers): Promise<Stt> {
  const key = env.AZURE_STREAMING_KEY ?? env.AZURE_TRANSCRIBE_KEY;
  const base = (cfg.endpoint ?? env.AZURE_STREAMING_ENDPOINT ?? env.AZURE_TRANSCRIBE_ENDPOINT ?? "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const deployment = cfg.deployment ?? cfg.model ?? "MAI-Transcribe-2-Streaming";
  if (!key || !base) throw new Error("azure stt: key / endpoint missing (meet.env AZURE_STREAMING_KEY + AZURE_STREAMING_ENDPOINT)");
  const url = "wss://" + base + "/mai/v1/realtime?intent=transcription";
  const ws = new WebSocket(url, { headers: { "api-key": key } } as any);
  let ready = false; const queue: string[] = [];
  let finalText = "", intermediate = "";
  const send = (o: any) => { const s = JSON.stringify(o); if (ready) ws.send(s); else queue.push(s); };
  await new Promise<void>((ok, fail) => {
    ws.onmessage = (m) => {
      const e = JSON.parse(String(m.data));
      if (e.type === "session.created") ws.send(JSON.stringify({ type: "session.update", session: { type: "transcription", audio: { input: {
        format: { type: "audio/pcm", rate: 16000 }, transcription: { model: deployment, language: cfg.languageHints?.length === 1 ? cfg.languageHints[0] : null }, turn_detection: null, noise_reduction: null } } } }));
      else if (e.type === "session.updated") { ready = true; for (const s of queue.splice(0)) ws.send(s); ok(); }
      else if (e.type === "conversation.item.input_audio_transcription.delta") { finalText += e.delta; h.words(words(e.delta), intermediate ? words(intermediate) : []); }
      else if (e.type === "conversation.item.input_audio_transcription.intermediate") { intermediate = e.intermediate ?? ""; h.words([], words(intermediate)); }
      else if (e.type === "conversation.item.input_audio_transcription.completed") { intermediate = ""; finalText = ""; h.endpoint(); }
      else if (e.type === "error" || String(e.type).endsWith(".failed")) { const err = new Error("azure stt: " + JSON.stringify(e.error ?? e).slice(0, 300)); if (!ready) fail(err); else h.error(err); }
    };
    ws.onerror = () => fail(new Error("azure stt: websocket error (" + url.replace(/\/\/[^.]+/, "//<resource>") + ")"));
  });
  const words = (t: string): Word[] => t.split(/\s+/).filter(Boolean).map((text) => ({ text }));
  // pause detection: commit after speech followed by silenceMs of low energy
  let speaking = false, silentMs = 0, spokenMs = 0;
  const silenceMs = cfg.endpointDelayMs ?? 700;
  return {
    write(pcm) {
      const s = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 1);
      let sum = 0; for (let i = 0; i < s.length; i++) sum += s[i] * s[i];
      const rms = Math.sqrt(sum / Math.max(1, s.length)) / 32768, ms = (s.length / 16000) * 1000;
      send({ type: "input_audio_buffer.append", audio: Buffer.from(pcm).toString("base64") });
      if (rms > 0.01) { speaking = true; silentMs = 0; spokenMs += ms; }
      else if (speaking) { silentMs += ms; if (silentMs >= silenceMs) { if (spokenMs > 250) send({ type: "input_audio_buffer.commit" }); speaking = false; silentMs = 0; spokenMs = 0; } }
    },
    async close() { try { send({ type: "input_audio_buffer.commit" }); } catch {} await Bun.sleep(500); ws.close(); },
  };
}
