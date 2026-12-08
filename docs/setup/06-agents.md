# Agent CLIs per monitor

Each monitor has its own `agent`, so different CLIs can watch different conversations at the same time (for example claude on one space, codex on another, agy on a third). Set it with `"agent"` in `monitors.json`, the widget's Agent box, or `PATCH /monitors/<name> {"agent":"agy"}`. Switching the agent drops the old session id, because a session belongs to one CLI. `config.defaultAgent` covers monitors that don't set one.

| agent | delivery | new session | event into session | open in terminal |
| --- | --- | --- | --- | --- |
| `claude` | **wait**: the session runs `gchat-hub wait <name>` in the background and is notified when it exits | widget/`gchat-hub open`: `claude --session-id <uuid> -n gchat-<name> "<run gchat-hub brief>"` | waiter output | `claude --resume <id>` |
| `codex` | **push** | `codex exec --json --skip-git-repo-check -C <cwd> <args> -` with the brief; id = `thread.started.thread_id` | `codex queue --thread <id> --message <batch> --resume` (shared app-server daemon) | `codex resume <id>` (an open TUI shows queued turns live) |
| `cx` | **push** | `cx exec …` as for codex | `cx queue --remote unix:// …` | `cx --remote unix:// resume <id>` |
| `agy` | **push** | `agy <args> --output-format json -p <brief>`; id = `conversation_id` | `agy <args> --conversation <id> --output-format json -p <batch>` | `agy --conversation <id>` |

- **Push** = the hub runs the CLI headlessly with the batch as a new user turn: `[gchat-hub] Events for monitor "<name>" …` followed by JSON lines (the same line types as `wait`). One delivery at a time per monitor; anything that arrives meanwhile is sent in the next turn. If a delivery fails, the events stay queued and are retried after 60 s, and the widget shows the error.
- **cx**: the `cx` launcher adds `--no-daemon`, and `cx queue` refuses to run with it. `--remote unix://` routes through the shared daemon instead, so open the session the same way; otherwise the TUI and the queue run on different servers.
- **agy**: a headless turn on a conversation that is also open interactively is not safe, so the hub holds deliveries while an `agy` process for that conversation id is running (widget: "held while the agy window is open") and sends them when the window closes.
- **Permissions**: headless turns cannot answer approval prompts. Defaults: codex/cx `-s danger-full-access` (exec never asks for approval), agy `--dangerously-skip-permissions`. Override with `config.agentArgs.<agent>` or per monitor with `agentArgs`. For codex/cx these flags apply when the thread is created (`exec`); queued turns keep the thread's settings.
- **Accounts/quota**: an agy turn whose JSON `status` is not `SUCCESS` counts as a failed delivery and is retried. For codex/cx the hub only knows that the queue call succeeded: a queued turn that then fails on quota is logged by the CLI, not by the hub. Check `codex exec`/`cx accounts list` for quota. Tested: agy end to end (two deliveries into one conversation, in order); codex session creation and `queue` (turns themselves untested while the accounts were out of quota).
- Every CLI the hub starts gets an environment without `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN`, so claude runs on its own login (subscription), not on whatever key a shell exported.
- **Triage** runs on any of them: `config.triage = {agent: "codex", model: "<small model>"}`. codex/cx run `exec --ephemeral -s read-only`; agy runs `-p`. Output: the last line starting with WAKE or SKIP.
- Liveness (the widget's "session open"): some process whose cmdline contains claude/codex/cx-binary/agy and the session id, ignoring the hub's own `-p`/`exec`/`queue` runs.

## Verify a monitor end to end without Google

```bash
curl -sX POST 127.0.0.1:47823/inject/<name> -H 'Content-Type: application/json' \
  -d '{"sender":"Tester","text":"Test. Run nothing, post nothing. Reply exactly: ACK-1","message":"spaces/X/messages/t1"}'
gchat-hub state | jq '.monitors[] | select(.name=="<name>") | {agent,status,error,session}'
```
Then open the session (`gchat-hub open <name>` prints the command) and check that the turn arrived. For an isolated hub: `GCHAT_HUB_PORT=47899 GCHAT_HUB_DIR=/tmp/x/dir GCHAT_HUB_CACHE=/tmp/x/cache gchat-hub serve`, with a stub `gchat` on `PATH` so it never touches Google. Monitors there must not have `pull`, and `config.appSubscription` must be unset or the env must point elsewhere, because each subscription allows one consumer.
