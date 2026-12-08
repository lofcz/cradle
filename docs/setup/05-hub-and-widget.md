# gchat-hub, widget, monitors

## Daemon

```bash
cp systemd/gchat-hub.service ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now gchat-hub
gchat-hub state | jq '.monitors[] | {name,status,queued}'
journalctl --user -u gchat-hub -f
```
It listens on `127.0.0.1:47823` (`GCHAT_HUB_PORT`). The unit's `PATH` must contain `gchat`, `claude` and `gcloud`.

HTTP API (used by the widget and for tests):
- `GET /state`, `GET /spaces`
- `GET /brief/<name>`, `GET /wait/<name>` (long-poll; claude monitors only), `GET /open/<name>` (`{cmd,cwd,agent}`; creates the session for push agents)
- `POST /monitors` `{name,space,cwd,…}`, `PATCH /monitors/<name>`, `DELETE /monitors/<name>`
- `PUT /rules/global`, `PUT /rules/<name>`
- `POST /inject/<name>` `{text,sender}` fakes a message (test)

## Monitor fields (`monitors.json`; the hub reloads on change)

| Field | |
| --- | --- |
| `name` | `[a-z0-9_-]`, also the rules file name |
| `space` | alias or `spaces/ID` |
| `cwd` | project dir the session starts in |
| `session` | Claude session id. The widget sets it; liveness = the id appears in some `claude` process cmdline |
| `pull` / `wsSub` | from [04-push-events](04-push-events.md); omit both to poll |
| `dm` | this monitor receives DMs to the app |
| `paused` | messages are held; the session stays |
| `triage` | `false` = every message wakes the session |
| `agent` | `claude` / `codex` / `cx` / `agy` ([06-agents](06-agents.md)) |
| `agentArgs` | extra CLI args for headless turns (push agents) |

## Triage (token saving)

The hub batches bursts for up to 15 s. Text matching `config.addressed` wakes the session at once. Otherwise `claude -p --model haiku` (no tools, no MCP, no settings) gets the last 14 messages plus the rules and answers `WAKE|SKIP <reason>`. Errors count as WAKE. Skipped messages are delivered with the next wakeup as `context` lines (the last 30 are kept).

## Widget (Plasma 6)

```bash
kpackagetool6 -t Plasma/Applet -i plasmoid/org.lofcz.gchatmonitors   # -u to upgrade
systemctl --user restart plasma-plasmashell
```
Add "Chat monitors" to the panel. To place it, set the order in the panel config; Plasma ignores runtime reordering. From the widget you can:
- create, pause or delete monitors and edit global or per-monitor rules (saving pushes them to the sessions);
- see the last messages with their triage verdict;
- open a monitor's session in Konsole, as its own `systemd-run --user` unit. A plain child or a scope does not survive: Plasma's executable engine kills the processes it started when plasmashell exits.

To start a session the widget asks the hub (`GET /open/<name>`, also `gchat-hub open <name>`) for the command for the monitor's CLI ([06-agents](06-agents.md)). For claude it runs `claude --resume <session>`, or `--session-id <uuid> -n gchat-<name>` for a new one, with the prompt:
`You are the gchat monitor "<name>". Run gchat-hub brief <name> now and follow it; …`

## Starting a monitor without the widget

```bash
curl -sX POST 127.0.0.1:47823/monitors -H 'Content-Type: application/json' -d '{"name":"myproject","space":"myproject","cwd":"/home/you/src/myproject"}'
cd /home/you/src/myproject && CLAUDE_CODE_DISABLE_BG_SHELL_PRESSURE_REAP=1 claude "You are the gchat monitor \"myproject\". Run gchat-hub brief myproject now and follow it."
```
`CLAUDE_CODE_DISABLE_BG_SHELL_PRESSURE_REAP=1` must be in claude's own environment. Without it, low RAM kills the background waiter.
