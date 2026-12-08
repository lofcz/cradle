// Streaming text-to-speech. Output: PCM s16le mono 24 kHz chunks.
import type { TtsConfig } from "./config";
import { resolve } from "./config";
export const TTS_RATE = 24000;
export interface Tts { stream(text: string, signal?: AbortSignal): AsyncIterable<Uint8Array> }

export function openTts(cfg: TtsConfig, env: Record<string, string>): Tts {
  if (cfg.provider === "cartesia") return cartesia(cfg, env);
  throw new Error("unknown tts provider " + (cfg as any).provider);
}

// ---- Cartesia (SSE, raw pcm_s16le)
function cartesia(cfg: TtsConfig, env: Record<string, string>): Tts {
  const key = env.CARTESIA_API_KEY; const voice = resolve(cfg.voice, env);
  if (!key || !voice) throw new Error("CARTESIA_API_KEY / voice missing (meet.env, config meet.tts.voice)");
  return {
    async *stream(text, signal) {
      const r = await fetch("https://api.cartesia.ai/tts/sse", {
        method: "POST", signal,
        headers: { Authorization: "Bearer " + key, "Cartesia-Version": "2026-08-14", "Content-Type": "application/json" },
        body: JSON.stringify({
          model_id: cfg.model ?? "sonic-3.6", transcript: text, voice: { id: voice }, language: (cfg.language ?? "cs").slice(0, 2),
          output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: TTS_RATE },
          generation_config: { speed: cfg.speed ?? 1, volume: cfg.volume ?? 1, ...(cfg.emotion ? { emotion: cfg.emotion } : {}) },
        }),
      });
      if (!r.ok || !r.body) throw new Error("cartesia " + r.status + " " + (await r.text()).slice(0, 200));
      const dec = new TextDecoder(); let buf = ""; let carry = new Uint8Array(0);
      for await (const chunk of r.body as any as AsyncIterable<Uint8Array>) {
        buf += dec.decode(chunk, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const ev = buf.slice(0, i); buf = buf.slice(i + 2);
          const data = ev.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
          if (!data) continue;
          const e = JSON.parse(data);
          if (e.type === "error") throw new Error("cartesia: " + e.message);
          if (e.type === "done") return;
          if (e.data) {
            let pcm = Uint8Array.from(atob(e.data), (c) => c.charCodeAt(0));
            if (carry.length) { const m = new Uint8Array(carry.length + pcm.length); m.set(carry); m.set(pcm, carry.length); pcm = m; carry = new Uint8Array(0); }
            if (pcm.length % 2) { carry = pcm.slice(-1); pcm = pcm.slice(0, -1); }
            if (pcm.length) yield pcm;
          }
        }
      }
    },
  };
}
