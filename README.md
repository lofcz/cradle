# cradle

Google Chat ↔ Claude Code. Long-lived Claude sessions sit in Chat spaces as a colleague: they read messages (with images and files), take tasks, and answer through a Chat app or webhook. One daemon feeds them all. A KDE Plasma widget shows and manages them.

- `bin/gchat`: Google Chat CLI (read, search, send as the AI or as you, react, download, cards, polls, watch).
- `bin/ai-say`: `gchat send --as ai`.
- `bin/gchat-hub`: daemon. It pulls Pub/Sub, triages messages with a small model, queues them per monitor, and serves the rules.
- `bin/before-after`: before/after comparison image for chat reports.
- `plasmoid/`: Plasma 6 panel widget for monitors and rules.
- `userscript/`: Violentmonkey script that completes the Google OAuth sign-in in your normal browser.

Setup and operation are documented for agents: start at [AGENTS.md](AGENTS.md).

Requires Bun, jq, gcloud, gh, ImageMagick 7 and Claude Code. The widget requires KDE Plasma 6 and Konsole.

MIT.
