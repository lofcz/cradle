// gchat-meet — an AI colleague in Google Meet: hears (streaming STT + diarization), decides (fast dispatcher), speaks (streaming TTS),
// and hands real work to the monitor's agent session through gchat-hub.
//
//   gchat-meet join <url|code> [--monitor <name>] [--name "Bot"] [--fg] [--profile dir]   join (detached systemd unit unless --fg)
//   gchat-meet say <code> <text|->        speak in the meeting (queued; waits for a pause; a human talking over it stops it)
//   gchat-meet chat <code> <text>         post into the meeting chat
//   gchat-meet transcript <code> [-n 50]  recent transcript
//   gchat-meet leave <code> | list | selftest
import { mkdirSync, writeFileSync, readFileSync, appendFileSync, readdirSync, existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, loadEnv, STATE, CONF, HOME } from "./config";
import { openStt, type Word } from "./stt";
import { openTts } from "./tts";
import { makeDispatcher, type Turn } from "./dispatcher";

const args = process.argv.slice(2);
const flag = (n: string, d?: string) => { const i = args.indexOf("--" + n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const bool = (n: string) => { const i = args.indexOf("--" + n); if (i < 0) return false; args.splice(i, 1); return true; };
const codeOf = (s: string) => (/([a-z]{3}-[a-z]{4}-[a-z]{3})/.exec(s)?.[1]) ?? s.replace(/[^a-z0-9-]/gi, "");
const urlOf = (s: string) => s.startsWith("http") ? s : "https://meet.google.com/" + codeOf(s);
const HUB = "http://127.0.0.1:" + (process.env.GCHAT_HUB_PORT ?? 47823);
const ctl = async (code: string, path: string, body?: any) => {
  const st = JSON.parse(readFileSync(join(STATE, code, "state.json"), "utf8"));
  const r = await fetch("http://127.0.0.1:" + st.port + path, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });
  return r.text();
};

const cmd = args.shift();
const self = realpathSync(new URL(import.meta.url).pathname);

if (cmd === "join") {
  const target = args.shift(); if (!target) { console.error("usage: gchat-meet join <url|code> [--monitor m]"); process.exit(2); }
  const code = codeOf(target), monitor = flag("monitor"), name = flag("name"), profile = flag("profile");
  const run = [process.execPath, self, "run", urlOf(target), ...(monitor ? ["--monitor", monitor] : []), ...(name ? ["--name", name] : []), ...(profile ? ["--profile", profile] : [])];
  if (bool("fg")) { const p = Bun.spawn(run, { stdio: ["inherit", "inherit", "inherit"] }); process.exit(await p.exited); }
  const unit = "gchat-meet-" + code;
  const p = Bun.spawnSync(["systemd-run", "--user", "--collect", "--unit", unit, "--setenv=PATH=" + process.env.PATH, "--setenv=HOME=" + HOME, ...run], { stdout: "pipe", stderr: "pipe" });
  console.log(p.exitCode === 0 ? "joining " + code + " (unit " + unit + "; journalctl --user -u " + unit + " -f)" : p.stderr.toString());
  process.exit(p.exitCode ?? 1);
}
if (cmd === "say") { const code = codeOf(args.shift()!); const text = args.length ? args.join(" ") : await Bun.stdin.text(); console.log(await ctl(code, "/say", { text })); process.exit(0); }
if (cmd === "chat") { const code = codeOf(args.shift()!); console.log(await ctl(code, "/chat", { text: args.join(" ") })); process.exit(0); }
if (cmd === "leave") { const code = codeOf(args.shift()!); console.log(await ctl(code, "/leave", {})); process.exit(0); }
if (cmd === "transcript") { const code = codeOf(args.shift()!); const n = +(flag("n", "50")!); const f = join(STATE, code, "transcript.jsonl"); const lines = existsSync(f) ? readFileSync(f, "utf8").trim().split("\n").slice(-n) : []; for (const l of lines) { try { const t = JSON.parse(l); console.log(new Date(t.at).toLocaleTimeString("cs-CZ") + " " + t.speaker + ": " + t.text); } catch {} } process.exit(0); }
if (cmd === "list") { for (const c of existsSync(STATE) ? readdirSync(STATE) : []) { try { const s = JSON.parse(readFileSync(join(STATE, c, "state.json"), "utf8")); let alive = false; try { process.kill(s.pid, 0); alive = true; } catch {} console.log(c + "  " + (alive ? s.status ?? "running" : "ended") + "  monitor=" + (s.monitor ?? "-") + "  " + s.url); } catch {} } process.exit(0); }
if (cmd === "selftest") { await (await import("./selftest")).selftest(args.join(" ") || undefined); process.exit(0); }
if (cmd !== "run") { console.log(readFileSync(self, "utf8").split("\n").slice(0, 9).filter((l) => l.startsWith("//")).map((l) => l.slice(3)).join("\n")); process.exit(cmd ? 1 : 0); }

// ------------------------------------------------------------------ the meeting process
const cfg = loadConfig(), env = loadEnv();
const url = args.shift()!, code = codeOf(url);
const monitor = flag("monitor"), botName = flag("name") ?? cfg.botName, profile = flag("profile") ?? cfg.join.signedInProfile;
const dir = join(STATE, code); mkdirSync(dir, { recursive: true });
const TRANSCRIPT = join(dir, "transcript.jsonl");
const log = (...a: any[]) => console.error(new Date().toISOString().slice(11, 23), ...a);
const state: any = { pid: process.pid, url, code, monitor, started: Date.now(), status: "joining" };
const saveState = () => writeFileSync(join(dir, "state.json"), JSON.stringify(state, null, 1));

// headful Chromium in a private X server (Meet refuses headless browsers)
if (cfg.join.headless === "xvfb" && !process.env.CRADLE_XVFB) {
  const p = Bun.spawn(["xvfb-run", "-a", "-s", "-screen 0 1280x800x24", process.execPath, self, "run", url, ...process.argv.slice(4)], { env: { ...process.env, CRADLE_XVFB: "1", WAYLAND_DISPLAY: "" }, stdio: ["inherit", "inherit", "inherit"] });
  process.exit(await p.exited);
}

const rules = () => { const r = (f: string) => { try { return readFileSync(join(CONF, "monitors", f), "utf8"); } catch { return ""; } }; return r("global.md") + "\n" + (monitor ? r(monitor + ".md") : ""); };
const decide = makeDispatcher(cfg, env, rules);
const tts = openTts(cfg.tts, env);
const transcript: Turn[] = [];
const addTurn = (t: Turn) => { transcript.push(t); if (transcript.length > 500) transcript.splice(0, 100); appendFileSync(TRANSCRIPT, JSON.stringify(t) + "\n"); };

// ---- hearing
let humanUntil = 0;            // someone is talking until about this time
let open: Word[] = [];         // settled words of the turn in progress
let speaking: AbortController | null = null, speakingText = "";
const label = (s?: string) => (s ? "S" + s : "?");
const stt = await openStt(cfg.stt, env, {
  words(settled, tentative) {
    open.push(...settled);
    const heard = [...settled, ...tentative].map((w) => w.text).join(" ");
    if (heard.trim()) humanUntil = Date.now() + 600;
    // barge-in: a human starts talking over the AI -> stop it
    if (speaking && tentative.map((w) => w.text).join(" ").length >= 6) { log("barge-in, stopping speech"); speaking.abort(); bot?.stop(); }
  },
  endpoint() {
    if (!open.length) return;
    const runs: Turn[] = [];
    for (const w of open) { const sp = label(w.speaker); const last = runs[runs.length - 1]; if (last && last.speaker === sp) last.text += " " + w.text; else runs.push({ speaker: sp, text: w.text, at: Date.now() }); }
    open = [];
    for (const t of runs) { addTurn(t); log("heard", t.speaker + ":", t.text); }
    dispatch();
  },
  error: (e) => log("stt", String(e)),
});

// ---- deciding (latest turn wins; an older decision in flight is dropped)
let inflight: AbortController | null = null;
async function dispatch() {
  inflight?.abort(); const ac = new AbortController(); inflight = ac;
  try {
    const d = await decide(transcript, ac.signal);
    if (ac.signal.aborted) return;
    log("decide", d.action, (d as any).ms + "ms", d.reason);
    if (d.action === "none") return;
    if (d.say) say(d.say);
    if (d.action === "task") {
      if (!monitor) { log("task without --monitor, dropped:", d.task); return; }
      const recent = transcript.slice(-25).map((t) => (t.ai ? botName : t.speaker) + ": " + t.text).join("\n");
      await fetch(HUB + "/event/" + monitor, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        type: "meet", meeting: code, task: d.task, said: d.say, recent, transcript: TRANSCRIPT,
        reply: "gchat-meet say " + code + " \"<short spoken answer>\"", chat: "gchat-meet chat " + code + " \"<text or link>\"" }) }).catch((e) => log("hub", String(e)));
    }
  } catch (e: any) { if (!ac.signal.aborted) log("decide error", String(e?.message ?? e).slice(0, 200)); }
}

// ---- speaking: one line at a time, only into a pause; a human talking over it stops it
const lines: string[] = [];
let pumping = false;
function say(text: string) { lines.push(text); pump(); }
async function pump() {
  if (pumping) return; pumping = true;
  try {
    while (lines.length && bot) {
      const waitUntil = Date.now() + 30_000;
      while (Date.now() < humanUntil + cfg.speech.silenceBeforeSpeakMs && Date.now() < waitUntil) await Bun.sleep(50);
      const text = lines.shift()!; speaking = new AbortController(); speakingText = text;
      const ac = speaking; let played = false;
      try { for await (const pcm of tts.stream(text, ac.signal)) { if (ac.signal.aborted) break; await bot.play(pcm); played = true; } }
      catch (e: any) { if (!ac.signal.aborted) log("tts", String(e?.message ?? e)); }
      if (played) addTurn({ speaker: botName, text: ac.signal.aborted ? text + " [interrupted]" : text, at: Date.now(), ai: true });
      while (!ac.signal.aborted && (await bot.playingMs()) > 0) await Bun.sleep(50);
      speaking = null; speakingText = "";
    }
  } finally { pumping = false; }
}

// ---- control API (gchat-meet say/chat/leave talk to this)
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
  const p = new URL(req.url).pathname; const b: any = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  if (p === "/say") { if (!b.text?.trim()) return new Response("empty", { status: 400 }); say(String(b.text)); return new Response("queued"); }
  if (p === "/chat") { await bot?.chat(String(b.text)); addTurn({ speaker: botName, text: "[chat] " + b.text, at: Date.now(), ai: true }); return new Response("sent"); }
  if (p === "/leave") { setTimeout(() => end("asked to leave"), 10); return new Response("leaving"); }
  if (p === "/state") return Response.json({ ...state, turns: transcript.length, speaking: speakingText });
  return new Response("not found", { status: 404 });
} });
state.port = server.port; saveState();

// ---- join
let bot: Awaited<ReturnType<typeof import("./bot").joinMeet>> | null = null;
async function end(why: string) {
  log("leaving:", why); state.status = "ended"; state.ended = Date.now(); state.why = why; saveState();
  await bot?.leave().catch(() => {}); await stt.close().catch(() => {});
  if (monitor) await fetch(HUB + "/event/" + monitor, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "meet", meeting: code, event: "left", why, transcript: TRANSCRIPT, turns: transcript.length }) }).catch(() => {});
  process.exit(0);
}
process.on("SIGTERM", () => end("stopped"));
try {
  const { joinMeet } = await import("./bot");
  bot = await joinMeet({ shotOnFail: join(dir, "join-failed.png"), url, name: botName, profileDir: profile, headless: cfg.join.headless === true, log, onAudio: (pcm) => stt.write(pcm) });
} catch (e: any) {
  state.status = "failed"; state.error = String(e?.message ?? e); saveState(); log(state.error);
  try { const { chromium } = await import("playwright-core"); } catch {}
  if (monitor) await fetch(HUB + "/event/" + monitor, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "meet", meeting: code, event: "join-failed", error: state.error }) }).catch(() => {});
  process.exit(1);
}
state.status = "in-call"; saveState();
// alone or dropped -> leave
let aloneSince = 0;
setInterval(async () => {
  if (!bot) return;
  if (!(await bot.inCall())) return end("call ended or removed");
  const n = await bot.participants();
  if (n === 1) { aloneSince ||= Date.now(); if (Date.now() - aloneSince > cfg.join.leaveWhenAloneMin * 60_000) end("alone"); } else aloneSince = 0;
}, 15_000);
