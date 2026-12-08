// Meet configuration: ~/.config/ai-assistant/config.json "meet" (non-secret) + ~/.config/ai-assistant/meet.env (secrets).
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const HOME = homedir();
export const CONF = join(HOME, ".config/ai-assistant");
export const STATE = join(HOME, ".cache/gchat/meet");

const readJson = (p: string) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return {}; } };
export function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  try { for (const l of readFileSync(join(CONF, "meet.env"), "utf8").split("\n")) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l.trim()); if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, ""); } } catch {}
  for (const [k, v] of Object.entries(process.env)) if (v && !(k in out) && /^(SONIOX|CARTESIA|AZURE|ELEVENLABS)_/.test(k)) out[k] = v;
  return out;
}
// the claude CLI is often only on an interactive PATH (nvm); services need to find it themselves
export function findClaude(): string {
  const w = Bun.which("claude"); if (w) return w;
  const { readdirSync, existsSync } = require("node:fs");
  const nvm = join(HOME, ".nvm/versions/node");
  try { for (const v of readdirSync(nvm).sort().reverse()) if (existsSync(join(nvm, v, "bin/claude"))) return join(nvm, v, "bin/claude"); } catch {}
  for (const p of [join(HOME, ".local/bin/claude"), join(HOME, ".claude/local/claude")]) if (require("node:fs").existsSync(p)) return p;
  return "claude";
}
// "env:NAME" values are read from meet.env / the environment
export const resolve = (v: any, env: Record<string, string>) => typeof v === "string" && v.startsWith("env:") ? env[v.slice(4)] : v;

export type SttConfig = { provider: "soniox" | "azure"; model?: string; languageHints?: string[]; endpointDelayMs?: number; diarization?: boolean };
export type TtsConfig = { provider: "cartesia"; model?: string; voice?: string; speed?: number; volume?: number; emotion?: string; language?: string };
export type MeetConfig = {
  botName: string; aliases: string[]; language: string;
  stt: SttConfig; tts: TtsConfig;
  dispatcher: { model: string; effort?: "low" | "medium" | "high"; maxContextTurns: number };
  join: { headless: boolean | "xvfb"; signedInProfile?: string; leaveWhenAloneMin: number };
  speech: { silenceBeforeSpeakMs: number; bargeInMs: number };
  /** what the bot's camera shows: a seamless HyperFrames loop (meet/avatar, rendered once per name), a live canvas card, a looping video file (any format ffmpeg reads; non-webm is transcoded once), or nothing */
  video: { mode: "avatar" | "card" | "file" | "off"; file?: string; label: string; subtitle?: string };
};
export function loadConfig(): MeetConfig {
  const cfg = readJson(join(CONF, "config.json"));
  const m = cfg.meet ?? {};
  return {
    botName: m.botName ?? cfg.aiName ?? "Assistant",
    aliases: m.aliases ?? (cfg.aiNicknames ? String(cfg.aiNicknames).split(/,\s*/) : []),
    language: m.language ?? "cs",
    stt: { provider: "soniox", model: "stt-rt-v6", languageHints: ["cs", "en"], endpointDelayMs: 1200, diarization: true, ...m.stt },
    tts: { provider: "cartesia", model: "sonic-3.6", voice: "env:CARTESIA_VOICE_ID_MALE", speed: 1, language: m.language ?? "cs", ...m.tts },
    dispatcher: { model: "haiku", effort: "low", maxContextTurns: 40, ...m.dispatcher },
    join: { headless: "xvfb", leaveWhenAloneMin: 5, ...m.join },
    speech: { silenceBeforeSpeakMs: 700, bargeInMs: 400, ...m.speech },
    video: { mode: m.video?.file ? "file" : "avatar", label: "AI agent", subtitle: "AI agent", ...m.video },
  };
}
