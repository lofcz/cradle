// The browser side: Chromium (Playwright) joins a Meet as a participant, with page.js hooking audio in and out.
import { chromium, type Browser, type Page } from "playwright-core";
import { readFileSync, mkdirSync, existsSync, statSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";

export type Bot = { status(text: string): Promise<void>; roster(): Promise<{ id: string; name: string }[]>; diag(): Promise<any>; page: Page; close(): Promise<void>; play(pcm24: Uint8Array): Promise<number>; stop(): Promise<void>; playingMs(): Promise<number>; chat(text: string): Promise<void>; leave(): Promise<void>; inCall(): Promise<boolean>; participants(): Promise<number>; shot(path: string): Promise<void> };

const HERE = dirname(new URL(import.meta.url).pathname);
// face engine + every state module (states/*.js) + the hooks; read per join so edits to the face apply to the next meeting
const pageJs = () => [join(HERE, "avatar/face.js"), ...readdirSync(join(HERE, "avatar/states")).filter((f) => f.endsWith(".js")).sort().map((f) => join(HERE, "avatar/states", f)), join(HERE, "page.js")].map((f) => readFileSync(f, "utf8")).join("\n;\n");
const FONT = join(HERE, "avatar/fonts/Righteous-Regular.ttf");

export async function joinMeet(o: { onTitle?(t: string): void; onSpeaker?(e: { kind: string; name: string; text?: string }): void; shotOnFail?: string; url: string; name: string; profileDir?: string; headless: boolean; onAudio(pcm16: Uint8Array): void; log(...a: any[]): void; admitTimeoutMs?: number; video?: { mode: string; file?: string; label?: string } }): Promise<Bot> {
  const args = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--lang=en-US", "--disable-blink-features=AutomationControlled", "--no-default-browser-check", "--disable-features=Translate"];
  const ctxOpts = { bypassCSP: true, locale: "en-US", permissions: ["microphone", "camera"], viewport: { width: 1280, height: 800 }, userAgent: undefined as string | undefined };
  let ctx: any, close: () => Promise<void>;
  if (o.profileDir) { mkdirSync(o.profileDir, { recursive: true }); ctx = await chromium.launchPersistentContext(o.profileDir, { headless: o.headless, args, ...ctxOpts }); close = () => ctx.close(); }
  else { const browser: Browser = await chromium.launch({ headless: o.headless, args }); ctx = await browser.newContext(ctxOpts); close = () => browser.close(); }
  await ctx.grantPermissions(["microphone", "camera"], { origin: "https://meet.google.com" });
  await ctx.exposeBinding("__cradleAudio", (_s, b64: string) => o.onAudio(Uint8Array.from(Buffer.from(b64, "base64"))));
  await ctx.exposeBinding("__cradleSpeaker", (_s, j: string) => { try { o.onSpeaker?.(JSON.parse(j)); } catch {} });
  const vfile = o.video?.mode === "file" && o.video.file ? webm(o.video.file, o.log) : undefined;
  if (vfile) await ctx.exposeBinding("__cradleVideoFile", () => readFileSync(vfile).toString("base64"));
  await ctx.addInitScript("window.__cradleCfg = " + JSON.stringify({ name: o.name, font: existsSync(FONT) ? "data:font/ttf;base64," + readFileSync(FONT).toString("base64") : undefined, video: o.video ? { ...o.video, mode: o.video.mode === "file" && !vfile ? "card" : o.video.mode } : undefined }) + ";\n" + pageJs());
  const page = ctx.pages()[0] ?? await ctx.newPage();
  try { return await lobby(page, o, close); } catch (e) { if (o.shotOnFail) await page.screenshot({ path: o.shotOnFail }).catch(() => {}); await close().catch(() => {}); throw e; }
}

async function lobby(page: Page, o: Parameters<typeof joinMeet>[0], close: () => Promise<void>): Promise<Bot> {
  await page.goto(o.url, { waitUntil: "domcontentloaded" });
  const btn = (re: RegExp) => page.getByRole("button", { name: re }).first();
  const visible = async (l: any) => { try { return await l.isVisible({ timeout: 200 }); } catch { return false; } };
  const deadline = Date.now() + 90_000; let asked = false, titled = false, lastLabels = "";
  while (!asked) {
    if (!titled) { const t = (await page.title().catch(() => "")).replace(/^Meet\s*[-–]\s*/i, "").trim(); if (t && !/^(Meet|Google Meet)$/i.test(t) && !/[a-z]{3}-[a-z]{4}-[a-z]{3}/.test(t)) { titled = true; o.onTitle?.(t); } }
    if (Date.now() > deadline) throw new Error("join: lobby not reached (see screenshot)");
    const body = (await page.evaluate(() => document.body.innerText).catch(() => "")) ?? "";
    if (/You can't join this video call|Check your meeting code|Invalid video call name/i.test(body)) throw new Error("join: " + (body.match(/You can't join this video call|Check your meeting code|Invalid video call name/i)?.[0]));
    for (const re of [/^Got it$/i, /^Dismiss$/i, /^Accept all$/i, /^Continue as guest$/i, /^Continue without (microphone|camera|microphone and camera)$/i]) { const b = btn(re); if (await visible(b)) { await b.click().catch(() => {}); o.log("lobby: clicked " + re.source); } }
    const nameBox = page.getByRole("textbox", { name: /your name/i }).first();
    if (await visible(nameBox) && !(await nameBox.inputValue().catch(() => ""))) await nameBox.fill(o.name);
    const camWanted = !!o.video && o.video.mode !== "off";
    const camToggle = page.locator(camWanted ? '[aria-label*="Turn on camera" i]' : '[aria-label*="Turn off camera" i]').first(); if (await visible(camToggle)) await camToggle.click().catch(() => {});
    const micOn = page.locator('[aria-label*="Turn on microphone" i]').first(); if (await visible(micOn)) await micOn.click().catch(() => {});
    // never "Switch here": with the owner's account that would move the owner's own session to the bot
    const join = btn(/^(Ask to join|Join now|Join anyway|Join here too)$/i);
    // diagnostics: the lobby's visible buttons, logged when they change
    const labels = (await page.evaluate(() => [...document.querySelectorAll("button,[role=button]")].filter((b: any) => b.offsetParent).map((b: any) => (b.innerText || b.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ")).filter(Boolean).slice(0, 25).join(" | ")).catch(() => "")) as string;
    if (labels !== lastLabels) { lastLabels = labels; o.log("lobby buttons: " + labels.slice(0, 400)); }
    // same account already in the call: "Join here too" hides under "Other ways to join" (next to "Switch here", which we never press)
    if (!(await visible(join)) && await visible(btn(/^Switch here$/i))) {
      const other = btn(/Other ways to join/i);
      if (await visible(other)) {
        await other.click({ timeout: 3000 }).catch(() => {}); await Bun.sleep(400);
        const too = page.getByRole("menuitem", { name: /Join here too/i }).or(page.getByRole("button", { name: /Join here too/i })).or(page.getByText(/^Join here too$/i)).first();
        if (await visible(too)) { await too.click({ timeout: 3000 }).catch(() => {}); asked = true; o.log("join: clicked Join here too"); break; }
        o.log("join: 'Other ways to join' has no 'Join here too'"); await page.keyboard.press("Escape").catch(() => {});
      }
    }
    if (await visible(join) && await join.isEnabled().catch(() => false)) { const label = (await join.textContent().catch(() => "")) ?? ""; await join.click({ timeout: 3000 }).catch(() => {}); asked = true; o.log("join: clicked " + label.trim()); break; }
    await Bun.sleep(500);
  }
  const inCall = async () => visible(page.locator('[aria-label*="Leave call" i]').first());
  const until = Date.now() + (o.admitTimeoutMs ?? 10 * 60_000);
  while (!(await inCall())) {
    // visible text only (textContent includes hidden templates)
    const body = (await page.evaluate(() => document.body.innerText).catch(() => "")) ?? "";
    const refused = /denied your request|No one responded to your request|You can't join this (video )?call|removed you from the (meeting|call)|request to join was declined/i.exec(body);
    if (refused) throw new Error("join: not admitted (\"" + refused[0] + "\")");
    if (Date.now() > until) throw new Error("join: not admitted in time");
    await Bun.sleep(1000);
  }
  o.log("join: in the call");
  // captions carry Meet's own speaker attribution
  for (let i = 0; i < 10; i++) { const on = page.locator('[aria-label*="Turn on captions" i]').first(); if (await visible(on)) { await on.click().catch(() => {}); o.log("captions on"); break; } if (await visible(page.locator('[aria-label*="Turn off captions" i]').first())) break; await Bun.sleep(1000); }
  const micOn = page.locator('[aria-label*="Turn on microphone" i]').first(); if (await visible(micOn)) await micOn.click().catch(() => {});
  if (o.video && o.video.mode !== "off") { const camOn = page.locator('[aria-label*="Turn on camera" i]').first(); if (await visible(camOn)) await camOn.click().catch(() => {}); }
  return {
    page, close: () => close().catch(() => {}),
    play: (pcm) => page.evaluate((b) => (window as any).__cradlePlay(b), Buffer.from(pcm).toString("base64")),
    stop: () => page.evaluate(() => (window as any).__cradleStop()),
    status: (t) => page.evaluate((s) => (window as any).__cradleStatus(s), t).catch(() => {}),
    roster: () => page.evaluate(() => (window as any).__cradleRoster()).catch(() => []),
    diag: () => page.evaluate(() => (window as any).__cradleDiag()).catch(() => []),
    playingMs: () => page.evaluate(() => (window as any).__cradlePlaying()).catch(() => 0),
    inCall,
    async participants() {
      // the people button's label carries the count, e.g. "Show everyone (3)" / badge text; -1 when unknown
      const n = await page.evaluate(() => {
        const el = [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label") || "").find((l) => /^(Show everyone|People)/i.test(l));
        const m = el && /(\d+)/.exec(el); return m ? +m[1] : -1;
      }).catch(() => -1);
      return n;
    },
    async chat(text) {
      const box = page.getByRole("textbox", { name: /send a message/i }).first();
      if (!(await visible(box))) { const open = page.locator('[aria-label*="Chat with everyone" i]').first(); await open.click().catch(() => {}); await box.waitFor({ timeout: 5000 }); }
      await box.fill(text); await box.press("Enter");
    },
    async leave() { await page.locator('[aria-label*="Leave call" i]').first().click().catch(() => {}); await Bun.sleep(800); await close().catch(() => {}); },
    async shot(path) { await page.screenshot({ path }).catch(() => {}); },
  };
}

// Playwright's Chromium has no H.264/AAC: anything that isn't webm is transcoded once (VP9, 720p, no audio) into a cache keyed by path+mtime.
export function webm(path: string, log: (...a: any[]) => void): string | undefined {
  if (!existsSync(path)) { log("video: file not found, using the card:", path); return; }
  if (/\.webm$/i.test(path)) return path;
  const key = Buffer.from(path + ":" + statSync(path).mtimeMs).toString("base64url").slice(-40);
  const dir = join(homedir(), ".cache/gchat/meet/video"), out = join(dir, key + ".webm");
  if (existsSync(out)) return out;
  mkdirSync(dir, { recursive: true });
  const r = Bun.spawnSync(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-an", "-vf", "scale=-2:720,fps=15", "-c:v", "libvpx-vp9", "-b:v", "900k", "-deadline", "realtime", "-cpu-used", "8", out]);
  if (r.exitCode !== 0) { log("video: ffmpeg failed, using the card:", r.stderr.toString().slice(0, 300)); return; }
  return out;
}
