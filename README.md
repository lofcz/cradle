# cradle

Google Chat ↔ coding agents (Claude Code, Codex, CX, Antigravity `agy`). Long-lived agent sessions sit in Chat spaces as a colleague: they read messages (with images and files), take tasks, and answer through a Chat app or webhook. One daemon feeds them all, and each monitored conversation can run on a different CLI. A KDE Plasma widget shows and manages them.

- `bin/gchat`: Google Chat CLI (read, search, send as the AI or as you, react, download, cards, polls, watch).
- `bin/ai-say`: `gchat send --as ai`.
- `bin/gchat-hub`: daemon. It pulls Pub/Sub, triages messages with a small model, queues them per monitor, and serves the rules. It delivers to each monitor's agent: claude sessions wait for events themselves; codex, cx and agy get them pushed in as new turns.
- `bin/gchat-meet`: joins Google Meet calls by voice. Streaming STT with diarization (Soniox, Azure MAI), a fast Haiku dispatcher, and streaming TTS (Cartesia). Real tasks go to a monitor's agent session.
- `bin/before-after`: before/after comparison image for chat reports.
- `plasmoid/`: Plasma 6 panel widget for monitors, rules and meetings.
- `chrome-extension/`: one click on a Meet tab sends the AI in, or takes it out.
- `userscript/`: Violentmonkey script that completes the Google OAuth sign-in in your normal browser.

Setup and operation are documented for agents: start at [AGENTS.md](AGENTS.md).

Requires Bun, jq, gcloud, gh, ImageMagick 7 and at least one of `claude`, `codex`, `cx`, `agy`. The widget requires KDE Plasma 6 and Konsole.

MIT.
