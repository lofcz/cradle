// gchat-meet — an AI colleague in Google Meet: hears (streaming STT + diarization), decides (fast dispatcher), speaks (streaming TTS),
// and hands real work to the monitor's agent session through gchat-hub.
//
//   gchat-meet join <url|code> [--monitor <name>] [--name "Bot"] [--fg] [--profile dir]   join (detached systemd unit unless --fg)
//   gchat-meet say <code> <text|->        speak in the meeting (queued; waits for a pause; a human talking over it stops it)
//   gchat-meet chat <code> <text>         post into the meeting chat
//   gchat-meet transcript <code> [-n 50]  recent transcript
//   gchat-meet login                      sign the bot's browser profile into Google once (needed for meetings closed to guests)
//   gchat-meet avatar [--name "Bot"]           render the camera loop (HyperFrames) now instead of on the first join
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
if (cmd === "login") {
  // the bot's persistent profile, opened on the real display so a human can sign in (2FA etc.); config points joins at it
  const cfg0 = loadConfig(); const prof = cfg0.join.signedInProfile ?? join(HOME, ".cache/gchat/meet-profile");
  const { chromium } = await import("playwright-core");
  const ctx = await chromium.launchPersistentContext(prof, { headless: false, args: ["--disable-blink-features=AutomationControlled", "--lang=en-US"], viewport: null });
  const page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto("https://accounts.google.com/");
  console.log("Sign in in the window that opened, then close it. Profile: " + prof);
  await new Promise<void>((ok) => ctx.on("close", () => ok()));
  const cfgPath = join(CONF, "config.json"); const c = JSON.parse(readFileSync(cfgPath, "utf8"));
  c.meet = { ...(c.meet ?? {}), join: { ...(c.meet?.join ?? {}), signedInProfile: prof } }; writeFileSync(cfgPath, JSON.stringify(c, null, 1));
  console.log("Saved: meetings now join with this profile (meet.join.signedInProfile).");
  process.exit(0);
}
if (cmd === "avatar") { const c0 = loadConfig(); const { renderAvatar } = await import("./avatar"); const p = await renderAvatar(flag("name") ?? c0.botName, c0.video.subtitle ?? "AI agent", console.error); console.log(p ?? "render failed"); process.exit(p ? 0 : 1); }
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

const rules = () => { const r = (f: string) => { try { return readFileSync(join(CONF, "monitors", f), "utf8"); } catch { return ""; } }; return r("global.md") + "\n" + r("meet.md") + "\n" + (monitor && !monitor.startsWith("meet-") ? r(monitor + ".md") : ""); };
const dispatcher = makeDispatcher(cfg, rules, log); dispatcher.warm();
const tts = openTts(cfg.tts, env);
const transcript: Turn[] = [];
const addTurn = (t: Turn) => { transcript.push(t); if (transcript.length > 500) transcript.splice(0, 100); appendFileSync(TRANSCRIPT, JSON.stringify(t) + "\n"); };

// ---- who speaks: caption events (name, wall time) vote diarization labels onto names
const said: { t: number; name: string }[] = [];             // caption growth events
const votes: Record<string, Record<string, number>> = {};   // label -> name -> votes
let roster: { id: string; name: string }[] = [];
const ME = /^(you|vy|ty)$/i;
function onSpeaker(e: { kind: string; name: string }) {
  if (e.kind !== "caption" || !e.name || ME.test(e.name) || e.name === botName) return;
  said.push({ t: Date.now(), name: e.name }); if (said.length > 2000) said.splice(0, 500);
}
function nameFor(label: string, from: number, to: number): string | undefined {
  const tally: Record<string, number> = {};
  for (const s of said) if (s.t >= from - 1500 && s.t <= to + 2500) tally[s.name] = (tally[s.name] ?? 0) + 1;
  const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
  if (best && best[1] >= 2) { (votes[label] ??= {})[best[0]] = (votes[label][best[0]] ?? 0) + best[1]; return best[0]; }
  const remembered = Object.entries(votes[label] ?? {}).sort((a, b) => b[1] - a[1])[0];
  if (remembered && remembered[1] >= 3) return remembered[0];
  const others = roster.filter((p) => p.name !== botName && !ME.test(p.name));
  if (others.length === 1) return others[0].name;              // one-to-one call
  return undefined;
}

// ---- hearing
let humanUntil = 0;            // someone is talking until about this time
let open: (Word & { t: number })[] = [];  // settled words of the turn in progress, with wall-clock arrival
let speaking: AbortController | null = null, speakingText = "";
const label = (s?: string) => (s ? "S" + s : "?");
const stt = await openStt(cfg.stt, env, {
  words(settled, tentative) {
    const now = Date.now(); open.push(...settled.map((w) => ({ ...w, t: now })));
    const heard = [...settled, ...tentative].map((w) => w.text).join(" ");
    if (heard.trim()) humanUntil = Date.now() + 600;
    // barge-in: a human starts talking over the AI -> stop it
    if (speaking && tentative.map((w) => w.text).join(" ").length >= 6) { log("barge-in, stopping speech"); speaking.abort(); bot?.stop(); }
  },
  endpoint() {
    if (!open.length) return;
    const runs: (Turn & { label: string; from: number; to: number })[] = [];
    for (const w of open) { const sp = label(w.speaker); const last = runs[runs.length - 1]; if (last && last.label === sp) { last.text += " " + w.text; last.to = w.t; } else runs.push({ speaker: sp, label: sp, text: w.text, at: w.t, from: w.t, to: w.t }); }
    open = [];
    for (const r of runs) { const n = nameFor(r.label, r.from, r.to); if (n) r.speaker = n; delete (r as any).from; delete (r as any).to; }
    for (const t of runs) { addTurn(t); log("heard", t.speaker + ":", t.text); }
    dispatch();
  },
  error: (e) => log("stt", String(e)),
});

// ---- deciding (latest turn wins; an older decision in flight is dropped)
async function dispatch() {
  try {
    const d = await dispatcher.decide(transcript, roster.map((p) => p.name));
    if (d.stale) { log("decide", d.action, "(stale, newer turns pending)"); if (d.action !== "task") return; }
    log("decide", d.action, (d as any).ms + "ms", d.reason);
    if (d.action === "none") return;
    if (d.say) say(d.say);
    if (d.action === "task") {
      if (!monitor) { log("task without --monitor, dropped:", d.task); return; }
      bot?.status("working on it…");
      const recent = transcript.slice(-25).map((t) => (t.ai ? botName : t.speaker) + ": " + t.text).join("\n");
      await fetch(HUB + "/event/" + monitor, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        type: "meet", meeting: code, task: d.task, said: d.say, recent, transcript: TRANSCRIPT,
        reply: "gchat-meet say " + code + " \"<short spoken answer>\"", chat: "gchat-meet chat " + code + " \"<text or link>\"" }) }).catch((e) => log("hub", String(e)));
    }
  } catch (e: any) { log("decide error", String(e?.message ?? e).slice(0, 200)); }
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
  if (p === "/say") { if (!b.text?.trim()) return new Response("empty", { status: 400 }); bot?.status(""); say(String(b.text)); return new Response("queued"); }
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
  await bot?.leave().catch(() => {}); await stt.close().catch(() => {}); dispatcher.close();
  if (monitor) await fetch(HUB + "/event/" + monitor, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "meet", meeting: code, event: "left", why, transcript: TRANSCRIPT, turns: transcript.length }) }).catch(() => {});
  process.exit(0);
}
process.on("SIGTERM", () => end("stopped"));
try {
  const { joinMeet } = await import("./bot");
  // each meeting works on its own copy of the signed-in profile (Chromium locks a profile to one process)
  let profileDir = profile;
  if (profile && existsSync(profile)) { profileDir = join(dir, "profile"); Bun.spawnSync(["rm", "-rf", profileDir]); Bun.spawnSync(["cp", "-a", profile, profileDir]); for (const f of ["SingletonLock", "SingletonCookie", "SingletonSocket"]) Bun.spawnSync(["rm", "-f", join(profileDir, f)]); }
  let video: any = cfg.video;
  if (video.mode === "avatar") {
    const { avatarPath, renderAvatar } = await import("./avatar");
    const p = avatarPath(botName, video.subtitle ?? "AI agent");
    if (existsSync(p)) video = { mode: "file", file: p, label: "" };
    else { renderAvatar(botName, video.subtitle ?? "AI agent", log); video = { ...video, mode: "card" }; log("avatar: not rendered yet, card for this meeting"); }
  }
  bot = await joinMeet({ onTitle: (t) => { state.title = t; saveState(); log("meeting title:", t); }, onSpeaker, shotOnFail: join(dir, "join-failed-" + new Date().toISOString().slice(11, 19).replace(/:/g, "") + ".png"), url, name: botName, profileDir, headless: cfg.join.headless === true, video, log, onAudio: (pcm) => stt.write(pcm) });
} catch (e: any) {
  state.status = "failed"; state.error = String(e?.message ?? e); saveState(); log(state.error);
  try { const { chromium } = await import("playwright-core"); } catch {}
  if (monitor) await fetch(HUB + "/event/" + monitor, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "meet", meeting: code, event: "join-failed", error: state.error }) }).catch(() => {});
  process.exit(1);
}
state.status = "in-call"; saveState();
// roster + speaking-indicator diagnostics (to learn Meet's tile markup during live tests)
const DIAG = join(dir, "diag.jsonl");
setInterval(async () => { if (!bot) return; roster = await bot.roster(); state.roster = roster; saveState(); }, 5000);
setInterval(async () => { if (!bot || Date.now() > humanUntil) return; appendFileSync(DIAG, JSON.stringify({ t: Date.now(), tiles: await bot.diag() }) + "\n"); }, 1000);
// alone or dropped -> leave
let aloneSince = 0;
setInterval(async () => {
  if (!bot) return;
  if (!(await bot.inCall())) return end("call ended or removed");
  const n = await bot.participants();
  if (n === 1) { aloneSince ||= Date.now(); if (Date.now() - aloneSince > cfg.join.leaveWhenAloneMin * 60_000) end("alone"); } else aloneSince = 0;
}, 15_000);
