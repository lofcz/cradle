// gchat-meet selftest: TTS → STT round trip and one dispatcher call, no meeting needed.
import { loadConfig, loadEnv } from "./config";
import { openTts, TTS_RATE } from "./tts";
import { openStt } from "./stt";
import { makeDispatcher } from "./dispatcher";
import { resample16 } from "./audio";

export async function selftest(text = "Ahoj, tady Matěj dva nula. Zkouška přepisu, jedna, dva, tři.") {
  const cfg = loadConfig(), env = loadEnv();
  const t0 = Date.now(); let first = 0; const parts: Uint8Array[] = [];
  for await (const c of openTts(cfg.tts, env).stream(text)) { if (!first) first = Date.now() - t0; parts.push(c); }
  const pcm24 = Buffer.concat(parts); console.log("tts: first audio " + first + " ms, total " + (Date.now() - t0) + " ms, " + (pcm24.length / 2 / TTS_RATE).toFixed(2) + " s audio");
  const pcm16 = resample16(new Int16Array(pcm24.buffer, pcm24.byteOffset, pcm24.length >> 1), TTS_RATE);
  let heard = ""; let endAt = 0; const s0 = Date.now();
  const stt = await openStt(cfg.stt, env, {
    words: (settled) => { for (const w of settled) heard += (heard ? " " : "") + (w.speaker ? "[S" + w.speaker + "] " : "") + w.text; },
    endpoint: () => { endAt ||= Date.now() - s0; },
    error: (e) => console.error(String(e)),
  });
  const bytes = new Uint8Array(pcm16.buffer); const chunk = 640; // 20 ms
  for (let i = 0; i < bytes.length; i += chunk) { stt.write(bytes.slice(i, i + chunk)); await Bun.sleep(20); }
  const silence = new Uint8Array(chunk); for (let i = 0; i < 100 && !endAt; i++) { stt.write(silence); await Bun.sleep(20); }
  await Bun.sleep(500); await stt.close();
  const audioMs = Math.round(bytes.length / 32);
  console.log("stt (" + cfg.stt.provider + "): " + JSON.stringify(heard) + "  endpoint " + (endAt ? (endAt - audioMs) + " ms after audio end" : "none"));
  const disp = makeDispatcher(cfg, () => "", (...a) => console.error(...a));
  const w0 = Date.now(); await disp.warm(); console.log("dispatcher warm-up (process start + first turn): " + (Date.now() - w0) + " ms");
  const tr: any[] = [];
  for (const add of [
    [{ speaker: "S1", text: "Tak jak jsme na tom s tím exportem?", at: 0 }, { speaker: "S2", text: "Myslím, že dobře, zítra to dodělám.", at: 1 }],
    [{ speaker: "S1", text: cfg.botName + ", můžeš mi prosím najít, kolik stál loni hosting a poslat to do chatu?", at: 2 }],
    [{ speaker: "S2", text: "Díky. A ty, Petře, máš ten návrh hotový?", at: 3 }],
  ]) { tr.push(...add); const d = await disp.decide(tr); console.log("dispatcher: " + JSON.stringify(d)); }
  disp.close();
}
