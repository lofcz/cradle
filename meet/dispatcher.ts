// Low-latency decider: after each finished turn, does the meeting need the AI right now?
// Runs on the Claude subscription through the claude CLI: one long-lived Haiku session per meeting
// (stream-json in/out, no tools, no MCP, no settings), fed only the new turns, so each decision skips process start-up
// and reuses the session's cached context. ANTHROPIC_API_KEY is removed from its environment so the CLI's own login is used.
import type { MeetConfig } from "./config";
import { findClaude } from "./config";

export type Turn = { speaker: string; text: string; at: number; ai?: boolean; label?: string };
export type Decision = { action: "none" | "say" | "task"; say: string; task: string; reason: string; ms?: number; stale?: boolean };

const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["action", "say", "task", "reason"],
  properties: {
    action: { type: "string", enum: ["none", "say", "task"] },
    say: { type: "string", description: "What to say out loud now, in the meeting's language. Empty for none." },
    task: { type: "string", description: "For task: a self-contained description of what the agent must do or answer, with names and details from the conversation. Empty otherwise." },
    reason: { type: "string", description: "At most 8 words." },
  },
};

export function makeDispatcher(cfg: MeetConfig, rules: () => string, log: (...a: any[]) => void = () => {}) {
  const name = cfg.botName, aka = [name, ...cfg.aliases].join(", ");
  const system = () => [
    "You are the ears of \"" + name + "\", an AI colleague attending a Google Meet call by voice. People may call it: " + aka + ".",
    "You receive the meeting as it happens: each user message holds the new turns since the last one (the AI's own lines are marked (AI)). After each, decide fast whether the AI must act right now. Speaking costs the humans' attention: when in doubt, stay silent.",
    "",
    "Choose:",
    "- none: people talk among themselves, think aloud, the turn is unfinished, small talk, or anything not directed at the AI. Also none while a human clearly holds the floor or someone else was asked.",
    "- say: the AI was addressed and a short spoken answer (one or two sentences) fully handles it right now with what is in the conversation: a greeting, a confirmation, a simple factual answer from what was said, a clarifying question.",
    "- task: the AI was asked to do, find, check, build, look up, summarize or answer something that needs tools, files, the internet or real thought. Put a short spoken acknowledgement in say (for example that it is on it) and a self-contained task description in task.",
    "Never interrupt or talk over people. Never repeat what the AI already said. Address people by name when you know it. Spoken style: no lists, no markdown, no URLs, short sentences, the meeting's language (default " + cfg.language + ").",
    "Speakers are named from Meet's own captions where possible; unnamed ones keep a diarization label (S1, S2, ...): infer who they are from the conversation where you can.",
    "",
    "Standing rules from the user (apply them):",
    rules().slice(0, 6000),
  ].join("\n");

  let proc: ReturnType<typeof Bun.spawn> | null = null, rulesAt = "", decisions = 0, sent = 0;
  let buf = "", waiting: ((r: any) => void) | null = null;
  const env = { ...process.env } as Record<string, string>; delete env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_AUTH_TOKEN;
  const bin = findClaude();
  function start(seed: Turn[]) {
    try { proc?.kill(); } catch {}
    const sys = system(); rulesAt = sys; decisions = 0;
    const p = Bun.spawn([bin, "-p", "--model", cfg.dispatcher.model, "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
      "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
      ...(cfg.dispatcher.effort ? ["--effort", cfg.dispatcher.effort] : []), "--json-schema", JSON.stringify(SCHEMA), "--system-prompt", sys],
      { stdin: "pipe", stdout: "pipe", stderr: "pipe", env, cwd: "/tmp" });
    proc = p; buf = "";
    (async () => {
      const dec = new TextDecoder();
      for await (const chunk of p.stdout as any as AsyncIterable<Uint8Array>) {
        buf += dec.decode(chunk, { stream: true }); let i: number;
        while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let j: any; try { j = JSON.parse(l); } catch { continue; } if (j.type === "result" && waiting) { const w = waiting; waiting = null; w(j); } }
      }
      if (waiting) { const w = waiting; waiting = null; w(null); }
      if (proc === p) proc = null;
    })();
    (async () => { const t = await new Response(p.stderr).text(); if (t.trim()) log("dispatcher stderr", t.trim().slice(0, 300)); })();
    sent = Math.max(0, seed.length);
    const intro = seed.length ? "Meeting so far (context only, decide nothing yet):\n" + fmt(seed) + "\n\n" : "";
    return ask(intro + "The meeting is starting. Reply with action none.");
  }
  const fmt = (ts: Turn[]) => ts.map((t) => (t.ai ? name + " (AI)" : t.speaker) + ": " + t.text).join("\n");
  function ask(text: string): Promise<any> {
    return new Promise((ok) => { waiting = ok; proc!.stdin!.write(JSON.stringify({ type: "user", message: { role: "user", content: text } }) + "\n"); (proc!.stdin as any).flush?.(); });
  }
  let chain: Promise<any> = Promise.resolve(), generation = 0;
  const warm = () => (chain = chain.then(() => start([])).catch((e) => log("dispatcher", String(e))));
  // decide on everything not yet sent; a newer call makes older results stale
  let lastRoster = "";
  function decide(transcript: Turn[], participants: string[] = []): Promise<Decision> {
    const my = ++generation;
    const run = async (): Promise<Decision> => {
      if (!proc || rulesAt !== system() || decisions >= 80) await start(transcript.slice(Math.max(0, transcript.length - cfg.dispatcher.maxContextTurns), Math.max(0, transcript.length - 1)));
      if (sent > transcript.length) sent = transcript.length;
      const fresh = transcript.slice(sent); if (!fresh.length) return { action: "none", say: "", task: "", reason: "nothing new" };
      sent = transcript.length; decisions++;
      const t0 = Date.now();
      const ros = participants.join(", "); const head = ros && ros !== lastRoster ? "Participants now: " + ros + "\n" : ""; lastRoster = ros || lastRoster;
      const r = await ask(head + "New turns:\n" + fmt(fresh));
      if (!r) throw new Error("dispatcher session ended");
      const d: Decision = r.structured_output ?? JSON.parse(String(r.result ?? "{}").match(/\{[\s\S]*\}/)?.[0] ?? "{}");
      d.ms = Date.now() - t0; d.stale = my !== generation;
      return { action: d.action ?? "none", say: d.say ?? "", task: d.task ?? "", reason: d.reason ?? "", ms: d.ms, stale: d.stale };
    };
    const p = chain.then(run, run); chain = p.catch(() => {}); return p;
  }
  return { decide, warm, close: () => { try { proc?.kill(); } catch {} } };
}
