# Gotchas (each one happened)

- **Missed messages:** watchers built on `gcloud auth print-access-token` (user login) silently missed about 3.5 hours of messages after session control expired the login. Use ADC for cloud APIs and gchat's own login for Chat.
- **Double-applied votes:** two consumers pulled the same subscription, so each click was applied twice. Run one gchat-hub and no legacy `wait-*` or `gchat watch` loops beside it.
- **Background waiter killed:** Claude Code reaps background tasks under memory pressure. Start claude with `CLAUDE_CODE_DISABLE_BG_SHELL_PRESSURE_REAP=1` in its environment.
- **Token waste:** monitors used to post "nothing happened for an hour" and re-checked the waiter on timers. The brief forbids both, and triage keeps chatter from waking the session.
- **Monitor tool:** it expired every 30 minutes and cost a turn per restart. Use the blocking `gchat-hub wait`.
- **Polling every 20 s:** too slow. Use push ([04](setup/04-push-events.md)).
- **Chat app checkboxes:** "Build as Workspace add-on" is irreversible. With "specific people" visibility, clicks from anyone else fail.
- **App events:** messages posted through the API never produce app events; only typed messages do. A Pub/Sub app's button click always shows an error toast in Chat.
- **Webhook avatar:** Drive image URLs are rejected. The raw GitHub CDN caches for about 5 minutes.
- **Admin:** creating a separate Workspace user for the AI needs a Workspace admin. Without one, the Chat app is the identity.
- **gchat scopes:** they cannot delete spaces or list some memberships. Do that in the UI.
- **zsh:** unquoted `?`, `(` or `)` in URLs or `--format=value(name)` cause "no matches found".
- **Plasma:** reinstall with `kpackagetool6 -u`, then restart plasmashell. The panel order comes from config, not from runtime moves.
