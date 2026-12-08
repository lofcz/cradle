# Incoming webhook (per space)

Cheapest AI identity: send-only, not taggable, not a member. `gchat send --as ai` uses it only when the Chat app is not configured or not in the space (403/404).

1. In the space: **Apps & integrations → Webhooks → Add webhooks**. Fill in the name and the avatar URL. This works even in spaces that say "App management is restricted".
   - Avatar: a public HTTPS image. Drive links (`lh3.googleusercontent.com/d/…`) are rejected; `raw.githubusercontent.com` works. That CDN caches for about 5 minutes, so to change an image, use a new filename.
   - The Save button stays disabled until the name changes.
2. Store the URL (it is a secret; if it leaks, delete and re-add the webhook):
   ```bash
   jq --arg s "spaces/ID" --arg u "URL" '.[$s]=$u' ~/.config/ai-assistant/webhooks.json > /tmp/w && install -m600 /tmp/w ~/.config/ai-assistant/webhooks.json
   ```
3. Test: `ai-say <space> "test"`.

Limits: it cannot read, react, edit, upload, or receive anything. `--thread T` works (`REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD`). Files go through `staticRepo` cards like the app's ([attachments](../attachments.md)).
