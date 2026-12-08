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

## Meetings are ad-hoc monitors

Each meeting gets its own temporary monitor `meet-<code>` (`kind: "meet"`) with its own agent session. The agent is `meet.agent`, else `defaultAgent`; the working directory is `meet.cwd`, else `$HOME`. Its rules are `global.md` plus `monitors/meet.md` (shared by all meetings). The dispatcher reads the same files.

Start one with any of:
- **Widget → Meets tab:** paste a link, pick the agent, click Join. The tab lists meetings with status, participants and the last lines, and has buttons to open the meeting, open the agent session, and take the AI out.
- **Chromium extension** (`chrome-extension/`): the popup on a Meet tab shows the AI's status, participants and last lines, with an agent picker, Join, "Take the AI out" and "Agent log". The badge shows `…` (joining, admit it in Meet), `ON` (in the call), `!` (failed) or `×` (hub down).
- `curl -X POST 127.0.0.1:47823/meets -H 'Content-Type: application/json' -d '{"url":"https://meet.google.com/abc-defg-hij","agent":"claude"}'`

The hub (`POST /meets`) creates the monitor (`headless: true`), runs `gchat-meet join <url> --monitor meet-<code>` and starts the agent session immediately, without a terminal:
- **claude:** one persistent `claude -p --input-format stream-json --output-format stream-json` process per meeting. The brief is the first message, and each task is pushed in as a new user message; the CLI queues them. It runs with `--permission-mode bypassPermissions` (override with `meet.claudeArgs`) and with `--settings '{"env":{"ANTHROPIC_API_KEY":""}}'`, so a key exported by `~/.claude/settings.json` is not used and the subscription is. Being headless, there is no workspace-trust prompt.
- **codex/cx/agy:** as in [06-agents](setup/06-agents.md).
- The session's activity (text, tool calls, results, turn ends) is rendered to `~/.cache/gchat/hub/meet-<code>.log`. The widget's terminal button and the extension's "Agent log" open it with `tail -F`. When the bot leaves or fails to join, the monitor is marked `ended` and removed after `meet.keepEndedMin` (default 30). Other endpoints: `GET /meets`, `POST /meets/<code>/leave`.

**Installing the extension:** `chrome://extensions` → Developer mode on → Load unpacked → select `chrome-extension/`. Its ID is fixed by the `key` in the manifest (`lkoalbmbjnhhmgkojmpgjppknknmkfmp`). The hub accepts browser requests only from that origin; `config.extensionIds` overrides the list. Requests with any other `Origin`, or cross-site `Sec-Fetch-Site`, get 403, so web pages can't drive the local hub. The CLI and widget send no Origin.

## Use

```bash
gchat-meet join https://meet.google.com/abc-defg-hij --monitor myproject   # detached systemd unit gchat-meet-<code> (the hub does this for /meets)
gchat-meet list
gchat-meet transcript abc-defg-hij -n 30
gchat-meet say abc-defg-hij "Mám to, posílám odkaz do chatu."
gchat-meet chat abc-defg-hij "https://…"
gchat-meet leave abc-defg-hij
journalctl --user -u gchat-meet-abc-defg-hij -f      # heard / decide / barge-in log
```
State: `~/.cache/gchat/meet/<code>/` holds `state.json` (pid, control port, status), `transcript.jsonl`, and `join-failed.png` when joining fails.

## Joining

- Default: an anonymous guest with `botName`. It clicks "Continue as guest", enters the name and asks to join; someone must admit it (it waits 10 min). Meetings closed to guests (Workspace "trusted"/restricted access) refuse a guest at once with "You can't join this video call".
- For those, use a signed-in profile: run `gchat-meet login` once, sign in, and close the window. That saves `meet.join.signedInProfile`. Each meeting joins with a fresh copy of the profile, because Chromium locks a profile to one process, and the bot shows that account's name. It clicks "Join now", "Ask to join" or "Join here too", never "Switch here", which would move the account owner's own session.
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

## Camera

The bot never sends a real camera. `page.js` answers Meet's video `getUserMedia` with a 15 fps canvas track, so everyone sees the participant is an agent. `meet.video.mode`:

- `"avatar"` (default): a seamless 8 s loop rendered by [HyperFrames](https://github.com/heygen-com/hyperframes) from `meet/avatar/index.html` with variables `name` (= `botName`) and `subtitle` (`meet.video.subtitle`, default "AI agent"). Every tween is periodic in 8 s (full turns, yoyo pairs), so the last frame flows into the first. It's cached as `~/.cache/gchat/meet/avatar/<hash>.mp4`, keyed on name + subtitle + composition. The first join with a new name renders in the background and uses `"card"` for that meeting; `gchat-meet avatar` renders it ahead of time. Needs Node >= 22 (nvm's newest is used under systemd) and ffmpeg. A pill shows "speaking" / "working on it…" over the loop.
- `"card"`: a live canvas card (name, status line, ring following the TTS level). No dependencies.
- `"file"` (implied by `file`): `{"video": {"file": "/path/clip.mp4", "label": "AI agent of …"}}`. The clip loops with `label` as a pill.
- `"off"`: the camera stays off.

Playwright's Chromium has no H.264/AAC, so any non-webm file (avatar renders included) is transcoded once to VP9 720p 15 fps into `~/.cache/gchat/meet/video/`. A missing file or a failed ffmpeg falls back to the card. Edit the composition with `npx hyperframes preview meet/avatar`. To disable HyperFrames' usage telemetry, run `npx hyperframes telemetry disable` once.

## Known limits

- Naming relies on Meet captions (class-independent selectors: role, aria-label, text lines) and is unverified until a live test. Caption text in a language Meet doesn't caption well is irrelevant; only the name and timing are used.
- Meet mixes remote audio server-side into a few streams. The bot mixes those to mono, so overlapping speech is harder for diarization.
- The Meet UI selectors (lobby buttons, chat box, participant count) were written against the English UI, `--lang=en-US`. The lobby path is verified only up to "Check your meeting code"; admission, speaking, chat and the participant count are unverified until a live test.
- Dispatcher latency (about 1 s, about 2.5 s for a task) comes on top of the STT endpoint (about 0.5 s) and TTS first audio (about 0.25 s).
