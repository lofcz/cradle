# AGENTS.md

You are setting up or operating cradle. Read only the doc the task needs.

| Task | Doc |
| --- | --- |
| Install from zero (order matters) | [docs/setup/00-overview.md](docs/setup/00-overview.md) |
| User OAuth login for `gchat` | [docs/setup/01-oauth.md](docs/setup/01-oauth.md) |
| Incoming webhook (cheap fallback identity) | [docs/setup/02-webhook.md](docs/setup/02-webhook.md) |
| Chat app (taggable identity, cards, DMs) | [docs/setup/03-chat-app.md](docs/setup/03-chat-app.md) |
| Push: Workspace Events → Pub/Sub | [docs/setup/04-push-events.md](docs/setup/04-push-events.md) |
| gchat-hub daemon + Plasma widget + new monitor | [docs/setup/05-hub-and-widget.md](docs/setup/05-hub-and-widget.md) |
| Run a monitor on claude / codex / cx / agy | [docs/setup/06-agents.md](docs/setup/06-agents.md) |
| You ARE a monitor session (any CLI): protocol | [docs/monitor-protocol.md](docs/monitor-protocol.md) |
| Reading inbound images/files/Drive docs; sending files | [docs/attachments.md](docs/attachments.md) |
| Before/after screenshots and videos for reports | [docs/before-after.md](docs/before-after.md) |
| AI as a voice participant in Google Meet (ad-hoc meeting monitors, widget Meets tab, Chromium extension) | [docs/meet.md](docs/meet.md) |
| Things that broke before | [docs/gotchas.md](docs/gotchas.md) |

## Layout on disk (nothing secret is in this repo)

| Path | What | Secret |
| --- | --- | --- |
| `~/gchat-client.json` | Desktop OAuth client | yes |
| `~/.config/ai-assistant/config.json` | deployment identities ([example](examples/config.example.json)) | no |
| `~/.config/ai-assistant/login.json` | gchat refresh token | yes |
| `~/.config/ai-assistant/webhooks.json` | space → webhook URL | yes |
| `~/.config/ai-assistant/aliases.json` | short name → `spaces/ID` | no |
| `~/.config/ai-assistant/monitors/monitors.json` | monitors ([example](examples/monitors.example.json)) | no |
| `~/.config/ai-assistant/monitors/global.md`, `<name>.md` | natural-language rules ([examples](examples/monitors)) | no |
| `~/.cache/gchat/` | tokens, space list, read/watch positions, media, polls | tokens |
| `~/.cache/gchat/hub/queues.json` | hub queues (survive restarts) | no |

## Invariants

- Exactly one consumer per Pub/Sub subscription. gchat-hub owns all pulls; nothing else may pull them.
- Space messages are read with `gchat watch --space S --all --once`. Its position file (`~/.cache/gchat/watch-state.json`) prevents gaps and repeats. Push only wakes the reader.
- gchat's user login must not include `cloud-platform`, because that scope triggers Workspace session-control reauth. Pub/Sub and IAM calls use ADC (`gcloud auth application-default print-access-token`).
- Never commit tokens, webhook URLs, client JSON or passwords. `.gitignore` ignores `*.json` except `examples/` and plasmoid metadata.
- `staticRepo` is public. Anything sent with `--as ai --file` is world-readable forever, so leave out personal data and real people's work.
