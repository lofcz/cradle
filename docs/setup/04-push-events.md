# Push: Workspace Events → Pub/Sub

Without this, the hub polls each space every 20 s. With it, a new message wakes the hub in about 2 s (one measurement, send included). A 5-minute poll stays on as a safety net.

```bash
gcloud services enable pubsub.googleapis.com workspaceevents.googleapis.com --project=PROJECT
gcloud pubsub topics create gchat-events --project=PROJECT
gcloud pubsub topics add-iam-policy-binding gchat-events --member=serviceAccount:chat-api-push@system.gserviceaccount.com --role=roles/pubsub.publisher --project=PROJECT
# one subscription per monitored space (one consumer each)
gcloud pubsub subscriptions create gchat-events-myproject --topic=gchat-events --ack-deadline=30 --message-retention-duration=1d --project=PROJECT
```

Events subscription, created with the **user** token (gchat's login), not ADC:
```bash
gchat read myproject -n 1 --no-media >/dev/null   # refreshes ~/.cache/gchat/token.json
TOK=$(jq -r .token ~/.cache/gchat/token.json)
curl -sS -X POST https://workspaceevents.googleapis.com/v1/subscriptions -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d '{
  "targetResource": "//chat.googleapis.com/spaces/SPACE_ID",
  "eventTypes": ["google.workspace.chat.message.v1.created","google.workspace.chat.message.v1.updated"],
  "notificationEndpoint": {"pubsubTopic": "projects/PROJECT/topics/gchat-events"},
  "payloadOptions": {"includeResource": false}, "ttl": "0s"}'
```
- The call returns an operation. Its `response.name` (`subscriptions/chat-spaces-…`) goes into the monitor as `wsSub`. The Pub/Sub subscription goes in as `pull`.
- `ttl: "0s"` sets the maximum, 7 days without resource data. The hub checks every 12 h and PATCHes `?updateMask=ttl {"ttl":"0s"}` when fewer than 2 days remain or the state is not ACTIVE. A failure reaches the session as a `watchdog` line; tell the user.
- The payload is ignored on purpose. The hub calls `gchat watch --space S --all --once`, which reads from the saved position.
- zsh: quote URLs that contain `?`, `(` or `)`.
