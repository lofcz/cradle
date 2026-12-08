// Low-latency decider: after each finished turn, does the meeting need the AI right now?
// Answers with one of: none | say (short spoken reply it can give itself) | task (needs the agent session; may say a short ack first).
import Anthropic from "@anthropic-ai/sdk";
import type { MeetConfig } from "./config";

export type Turn = { speaker: string; text: string; at: number; ai?: boolean };
export type Decision = { action: "none" | "say" | "task"; say: string; task: string; reason: string };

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

export function makeDispatcher(cfg: MeetConfig, env: Record<string, string>, rules: () => string) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const name = cfg.botName, aka = [name, ...cfg.aliases].join(", ");
  const system = () => [
    "You are the ears of \"" + name + "\", an AI colleague attending a Google Meet call by voice. People may call it: " + aka + ".",
    "After each finished turn you decide, fast, whether the AI must act right now. Speaking costs the humans' attention: when in doubt, stay silent.",
    "",
    "Choose:",
    "- none: people talk among themselves, think aloud, the turn is unfinished, small talk, or anything not directed at the AI. Also none while a human clearly holds the floor or someone else was asked.",
    "- say: the AI was addressed and a short spoken answer (one or two sentences) fully handles it right now with what is in the conversation: a greeting, a confirmation, a simple factual answer from the transcript, a clarifying question.",
    "- task: the AI was asked to do, find, check, build, look up, summarize or answer something that needs tools, files, the internet or real thought. Put a short spoken acknowledgement in say (for example that it is on it) and a self-contained task description in task.",
    "Never interrupt or talk over people. Never repeat what the AI already said. Address people by name when you know it. Spoken style: no lists, no markdown, no URLs, short sentences, the meeting's language (default " + cfg.language + ").",
    "Speakers are labelled by diarization (S1, S2, ...) unless a name is known; infer names from the conversation where you can.",
    "",
    "Standing rules from the user (apply them):",
    rules().slice(0, 6000),
  ].join("\n");
  return async function decide(transcript: Turn[], signal?: AbortSignal): Promise<Decision> {
    const lines = transcript.slice(-cfg.dispatcher.maxContextTurns).map((t) => (t.ai ? name + " (AI)" : t.speaker) + ": " + t.text).join("\n");
    const t0 = Date.now();
    const r = await client.messages.create({
      model: cfg.dispatcher.model, max_tokens: 1024,
      thinking: { type: "disabled" } as any,
      output_config: { effort: cfg.dispatcher.effort ?? "low", format: { type: "json_schema", schema: SCHEMA } } as any,
      system: system(),
      messages: [{ role: "user", content: "Meeting transcript so far (oldest first; the last line is the turn that just ended):\n" + lines }],
    } as any, { signal });
    const text = r.content.map((b: any) => (b.type === "text" ? b.text : "")).join("");
    if (r.stop_reason === "refusal") return { action: "none", say: "", task: "", reason: "refused" };
    const d = JSON.parse(text) as Decision;
    (d as any).ms = Date.now() - t0;
    return d;
  };
}
