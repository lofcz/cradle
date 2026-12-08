# Google Meet: the AI as a voice participant

`gchat-meet` joins a Meet call, listens, decides when it is needed, speaks, and hands real work to a monitor's agent session.

## Why a browser bot

- The Meet Media API, the only official route to live meeting media, is receive-only and turned down on 2027-01-15 (Meet release notes, 2026-10-28). No official Google MCP server covers Meet (Workspace MCP servers: Gmail, Drive, Docs, Sheets, Slides, Calendar, Chat, Tasks, People, Classroom, Universal Search).
- `spaces.gatewaySipAccess` (Meet REST API) exposes a SIP URI and access code. A SIP user agent could dial in with two-way audio, which would be an official path, but it needs a SIP gateway or account and is not built here.
- This is what Recall.ai, Vexa and Attendee do: Chromium (Playwright) joins as a participant. `meet/page.js` hooks `RTCPeerConnection` to capture every remote audio track and replaces `getUserMedia` with a WebAudio stream that the TTS fills.

## Pipeline

```
Meet (Chromium in Xvfb) --remote audio, mixed, PCM16 16k--> STT (Soniox stt-rt-v6: diarization + endpoint)
  --settled words, <end>--> turns (S1, S2, ...) --> transcript.jsonl
  --each finished turn--> dispatcher (claude CLI on the subscription: one long-lived Haiku session per meeting,
                         stream-json, --json-schema, no tools/MCP/settings, fed only the new turns): none | say | task
       say  --> TTS (Cartesia sonic-3.6, SSE PCM16 24k) --> waits for a pause --> virtual mic
       task --> spoken acknowledgement + gchat-hub POST /event/<monitor> {type:"meet", task, recent, transcript}
                --> the monitor's session (claude/codex/cx/agy) works, usually through subagents
                --> `gchat-meet say <code> "..."` / `gchat-meet chat <code> "..."`
A human starting to talk over the AI (6 or more chars of tentative words) stops playback (barge-in).
```

Measured on 2026-12-08 with `gchat-meet selftest` (single runs, this machine, EU Soniox endpoint):
- Cartesia first audio: 261 ms.
- Soniox endpoint: 481 ms after the end of the audio. Transcript exact, Czech, "2.0" kept.
- Dispatcher (persistent `claude -p --model haiku` session): 1.8 s to start the session (paid when the bot joins), then 1.08 s and 1.03 s for two "none" decisions and 2.46 s for a "task" decision (longer output).

## Setup

1. Secrets: `~/.config/ai-assistant/meet.env` (see [example](../examples/meet.env.example)), chmod 600.
2. Config: `meet` section of `config.json` ([example](../examples/config.example.json)). `botName` is the display name; `aliases` are what people call it; `stt`, `tts` and `dispatcher` select the providers.
3. `bun install` in the repo (`playwright-core`). The dispatcher needs a logged-in `claude` CLI. Chromium: `bunx playwright-core install chromium` if `~/.cache/ms-playwright` lacks the build. `xvfb-run` is required: Meet rejects headless browsers.
4. `ln -sf $PWD/bin/gchat-meet ~/.local/bin/`, then `gchat-meet selftest` (TTS, then STT, then two dispatcher decisions).

## Use

```bash
gchat-meet join https://meet.google.com/abc-defg-hij --monitor myproject   # detached systemd unit gchat-meet-<code>
gchat-meet list
gchat-meet transcript abc-defg-hij -n 30
gchat-meet say abc-defg-hij "Mám to, posílám odkaz do chatu."
gchat-meet chat abc-defg-hij "https://…"
gchat-meet leave abc-defg-hij
journalctl --user -u gchat-meet-abc-defg-hij -f      # heard / decide / barge-in log
```
State: `~/.cache/gchat/meet/<code>/` holds `state.json` (pid, control port, status), `transcript.jsonl`, and `join-failed.png` when joining fails.

## Joining

- Default: an anonymous guest with `botName`. Someone in the meeting must admit it (it waits 10 min). If the meeting's access is restricted to the organization, guests can't even knock. Then use a signed-in profile: `--profile ~/.cache/gchat/meet-profile` (or `meet.join.signedInProfile`). Sign that Chromium profile into a Google account once, by running with `meet.join.headless: false`. The bot then shows that account's name.
- It leaves when the call ends, when it is removed, after `leaveWhenAloneMin` alone, or on `gchat-meet leave`. The monitor gets `{type:"meet", event:"left", transcript}`.

## Providers

| | provider | notes |
| --- | --- | --- |
| STT | `soniox` (default `stt-rt-v6`) | diarization and endpointing on the server, wss EU endpoint |
| STT | `azure` (MAI-Transcribe-2-Streaming) | public preview; needs a Foundry resource (`*.services.ai.azure.com`) with a MAI-Transcribe-2-Streaming deployment (`stt.deployment`). **No server turn detection and no diarization**: the adapter commits on its own energy-based pauses and every turn is speaker "?". |
| TTS | `cartesia` (default `sonic-3.6`) | SSE, raw PCM16 24 kHz |
| dispatcher | `claude` CLI, `--model haiku` | runs on the CLI's own login (subscription); `ANTHROPIC_API_KEY` is removed from its environment |

Add a provider by implementing `Stt` in `meet/stt.ts` or `Tts` in `meet/tts.ts` and adding it to the switch.

## Behaviour rules

- The dispatcher reads the monitor's `global.md` plus `<monitor>.md`, so the chat rules (who may ask what, tone) apply to the meeting too.
- It speaks only into a pause (`speech.silenceBeforeSpeakMs`, default 700 ms after the last heard word), gives up on a line after 30 s of continuous talk, and stops when talked over.
- `say` covers short replies; anything needing tools goes to the monitor session as `task`. The session is told to answer out loud briefly and to put links in the meeting chat.

## Who is speaking

Google publishes no speaking events. Workspace Events for Meet cover only conference started/ended, participant joined/left and generated recording/transcript files. Inside the call, the bot names speakers like this:
1. **Meet's live captions** are turned on after joining. Meet attributes each caption line to a participant itself. `page.js` watches the captions region (`role=region`, aria-label containing "caption") and reports `{name, text}` whenever a line grows; that is the speaker timeline.
2. **Votes.** When a turn ends, each diarization label's words (wall-clock arrival) are matched against caption events from 1.5 s before to 2.5 s after the run. A name with at least 2 events wins and earns votes for that label, and a label with at least 3 votes keeps its name when captions are missing.
3. **One-to-one calls.** With exactly one other person in the roster (`data-participant-id` tiles), that person is the speaker.
4. The roster is passed to the dispatcher ("Participants now: …") whenever it changes.

While someone speaks, `~/.cache/gchat/meet/<code>/diag.jsonl` records the participant tiles' markup once per second, to find Meet's active-speaker indicator, a faster signal than captions. It is not used yet.

## Known limits

- Naming relies on Meet captions (class-independent selectors: role, aria-label, text lines) and is unverified until a live test. Caption text in a language Meet doesn't caption well is irrelevant; only the name and timing are used.
- Meet mixes remote audio server-side into a few streams. The bot mixes those to mono, so overlapping speech is harder for diarization.
- The Meet UI selectors (lobby buttons, chat box, participant count) were written against the English UI, `--lang=en-US`. The lobby path is verified only up to "Check your meeting code"; admission, speaking, chat and the participant count are unverified until a live test.
- Dispatcher latency (about 1 s, about 2.5 s for a task) comes on top of the STT endpoint (about 0.5 s) and TTS first audio (about 0.25 s).
