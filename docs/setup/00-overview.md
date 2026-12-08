# Setup order

1. Tools: `bun`, `jq`, `gcloud`, `gh` (signed in, push access to `staticRepo`), `magick`, and at least one agent CLI: `claude`, `codex`, `cx`, `agy`.
2. Link binaries:
   ```bash
   for f in gchat gchat-hub ai-say before-after; do ln -sf "$PWD/bin/$f" ~/.local/bin/$f; done
   mkdir -p ~/.config/ai-assistant/monitors
   cp examples/config.example.json ~/.config/ai-assistant/config.json   # then edit
   ```
3. [01-oauth](01-oauth.md): `gchat spaces` works. With only this, you can read and send as the user.
4. [02-webhook](02-webhook.md) and/or [03-chat-app](03-chat-app.md): `ai-say <space> "test"` posts as the AI.
5. [04-push-events](04-push-events.md): sub-second wakeups. Optional: without `pull` the hub polls every 20 s.
6. [05-hub-and-widget](05-hub-and-widget.md): daemon, widget, first monitor.
7. [06-agents](06-agents.md): pick the CLI per monitor (claude / codex / cx / agy).

Minimal viable: steps 1–3, a webhook, and the hub without `pull`.

## config.json keys

| Key | Used by | Meaning |
| --- | --- | --- |
| `appServiceAccount` | gchat | service account behind the Chat app. Unset: `--as ai` uses the webhook only |
| `appTopic` | gchat | full Pub/Sub topic name; card buttons route clicks there |
| `appSubscription` | gchat-hub | pull subscription on `appTopic` (DMs, clicks, votes). Unset: no app events |
| `staticRepo`, `staticBranch` | gchat | public GitHub repo for files the AI posts |
| `aiName`, `aiNicknames` | gchat-hub | how people refer to the AI (triage prompt) |
| `defaultAgent` | gchat-hub | CLI for monitors without `agent`: `claude` (default), `codex`, `cx`, `agy` |
| `agentArgs` | gchat-hub | per-CLI extra args for headless turns (default: full access, see [06-agents](06-agents.md)) |
| `triage` | gchat-hub | `{agent, model?, args?}` for the screening model (default `{agent:"claude", model:"haiku"}`) |
| `trigger` | gchat watch | regex for "addressed to the AI" without `--all` |
| `addressed` | gchat-hub | regex that wakes the session without triage |
