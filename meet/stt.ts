// Streaming speech-to-text with turn detection and diarization. Input: PCM s16le mono 16 kHz.
import type { SttConfig } from "./config";
import { resolve } from "./config";

export type Word = { text: string; speaker?: string; language?: string; startMs?: number; endMs?: number };
export type SttHandlers = {
  /** settled words (never change) and the current tentative tail */
  words(settled: Word[], tentative: Word[]): void;
  /** the recogniser decided a turn ended */
  endpoint(): void;
  error(e: Error): void;
};
export interface Stt { write(pcm: Uint8Array): void; close(): Promise<void> }

export async function openStt(cfg: SttConfig, env: Record<string, string>, h: SttHandlers): Promise<Stt> {
  if (cfg.provider === "soniox") return soniox(cfg, env, h);
  if (cfg.provider === "azure") return (await import("./stt-azure")).azure(cfg, env, h);
  throw new Error("unknown stt provider " + (cfg as any).provider);
}

// ---- Soniox (wss, token stream; <end> = endpoint; speaker per token)
const SONIOX_URL = "wss://stt-rt.eu.soniox.com/transcribe-websocket";
async function soniox(cfg: SttConfig, env: Record<string, string>, h: SttHandlers): Promise<Stt> {
  const key = resolve(cfg as any, env)?.apiKey ?? env.SONIOX_API_KEY;
  if (!key) throw new Error("SONIOX_API_KEY missing (meet.env)");
  let ws: WebSocket | null = null, closed = false, backoff = 500, pending: Uint8Array[] = [];
  let partial = ""; // a token stream splits words; join settled tokens into words on spaces
  let cur: Word | null = null;
  const flushWord = (out: Word[]) => { if (cur && cur.text.trim()) out.push({ ...cur, text: cur.text.trim() }); cur = null; };
  const connect = () => new Promise<void>((ok) => {
    const s = new WebSocket(SONIOX_URL); ws = s;
    s.binaryType = "arraybuffer";
    s.onopen = () => {
      s.send(JSON.stringify({
        api_key: key, model: cfg.model ?? "stt-rt-v6",
        audio_format: "pcm_s16le", sample_rate: 16000, num_channels: 1,
        language_hints: cfg.languageHints ?? ["cs", "en"], enable_language_identification: true,
        enable_speaker_diarization: cfg.diarization !== false,
        enable_endpoint_detection: true, max_endpoint_delay_ms: cfg.endpointDelayMs ?? 1200,
      }));
      backoff = 500; for (const p of pending.splice(0)) s.send(p); ok();
    };
    s.onmessage = (m) => {
      let r: any; try { r = JSON.parse(String(m.data)); } catch { return; }
      if (r.error_code || r.error_message) { h.error(new Error("soniox " + r.error_code + " " + r.error_message)); return; }
      const settled: Word[] = []; let tentative = ""; let tentSpeaker: string | undefined; let endpoint = false;
      for (const t of r.tokens ?? []) {
        if (t.text === "<end>") { if (t.is_final) { flushWord(settled); endpoint = true; } continue; }
        if (t.text === "<fin>") continue;
        if (!t.is_final) { tentative += t.text; tentSpeaker ??= t.speaker != null ? String(t.speaker) : undefined; continue; }
        const sp = t.speaker != null ? String(t.speaker) : undefined;
        if (cur && sp !== cur.speaker) flushWord(settled);
        if (/^\s/.test(t.text)) flushWord(settled);
        cur ??= { text: "", speaker: sp, language: t.language, startMs: t.start_ms };
        cur.text += t.text; cur.endMs = t.end_ms;
      }
      const tent: Word[] = [];
      if (cur?.text.trim()) tent.push({ ...cur, text: cur.text.trim() });
      if (tentative.trim()) tent.push({ text: tentative.trim(), speaker: tentSpeaker });
      if (settled.length || tent.length) h.words(settled, tent);
      if (endpoint) h.endpoint();
    };
    s.onclose = () => { ws = null; if (closed) return; setTimeout(() => connect().catch((e) => h.error(e)), backoff); backoff = Math.min(8000, backoff * 2); };
    s.onerror = () => {};
  });
  await connect();
  return {
    write(pcm) { if (ws?.readyState === WebSocket.OPEN) ws.send(pcm); else if (pending.length < 200) pending.push(pcm); },
    async close() { closed = true; try { ws?.send(""); } catch {} await Bun.sleep(300); ws?.close(); },
  };
}
