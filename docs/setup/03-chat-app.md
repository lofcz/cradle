# Chat app (the AI's real identity)

Gives you an @-taggable member that receives DMs and can post, edit and delete its own messages, cards, buttons and polls. It cannot add reactions (those use `gchat react`, as the user) and cannot upload media (files go through `staticRepo`).

## Prerequisites (Workspace admin)

If the space shows "App management is restricted", that is domain policy; nothing per-space or per-API lifts it. Ask the admin for:
- Chat: allow users to install Chat apps; incoming webhooks on.
- Marketplace: allow apps. API controls: trust internal, domain-owned apps.
- Optional: Google Cloud session control set to never reauth, or trusted apps exempt.
- Visibility to the whole domain: Marketplace apps → Manage apps list → add the app to the allowlist.

## Service account (keyless; the user impersonates it)

```bash
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com pubsub.googleapis.com --project=PROJECT
gcloud iam service-accounts create chat-app --display-name="Chat app" --project=PROJECT
gcloud iam service-accounts add-iam-policy-binding chat-app@PROJECT.iam.gserviceaccount.com \
  --member=user:OWNER_EMAIL --role=roles/iam.serviceAccountTokenCreator --project=PROJECT
```
gchat mints `chat.bot` tokens with `iamcredentials …:generateAccessToken` using ADC, and caches them in `~/.cache/gchat/app-token.json`. Right after the grant, expect about a minute of 403 `iam.serviceAccounts.getAccessToken` while IAM propagates.

## App events topic

```bash
gcloud pubsub topics create gchat-app-events --project=PROJECT
gcloud pubsub subscriptions create gchat-app-sub --topic=gchat-app-events --ack-deadline=30 --project=PROJECT
for m in serviceAccount:chat@system.gserviceaccount.com serviceAccount:chat-api-push@system.gserviceaccount.com \
         serviceAccount:service-PROJECT_NUMBER@gcp-sa-gsuiteaddons.iam.gserviceaccount.com; do
  gcloud pubsub topics add-iam-policy-binding gchat-app-events --member=$m --role=roles/pubsub.publisher --project=PROJECT
done
```
The `gcp-sa-gsuiteaddons` member is the one that matters if the app is built as a Workspace add-on. Without it, no events arrive. If you use raw `:setIamPolicy` instead of `add-iam-policy-binding`, send the full member list, because it replaces the existing one.

## Console (human; no API)

Chat API → Configuration:
- Name, avatar URL, description.
- Functionality: join spaces and group conversations.
- Connection: **Cloud Pub/Sub**, topic `projects/PROJECT/topics/gchat-app-events`.
- Visibility: specific people (max 5 emails, no groups), or the domain once it is allowlisted. If the clicking user is outside visibility, every click fails with "doesn't have permission to post in this space".
- Leave "Build as a Google Workspace add-on" unchecked. You cannot undo it, and it switches events to the add-on format (gchat-hub handles both: `full.chat.*`, `commonEventObject.parameters`). One Chat app per project.

## Wire up

`~/.config/ai-assistant/config.json`: `appServiceAccount`, `appTopic`, `appSubscription`. Add the app to each space: **Apps & integrations → Add apps**. Test:
```bash
ai-say myproject "hello"                                          # as the app
gchat card myproject --title "Deploy?" --buttons "Yes=approve,No=reject" --id d1
gchat poll myproject --question "Lunch?" --options "A|B|C"
```
- Button `onClick.action.function` must be the full topic name. A bare name returns "unable to process"; a `//pubsub.googleapis.com/…` name errors.
- After every click, Chat shows an error, because a Pub/Sub app cannot reply synchronously. People click again, so votes are idempotent: a repeat click keeps the vote, and a different option moves it.
- Only messages typed in the Chat UI produce app events; messages posted through the API do not.
- Treat approvals as valid only when they come from the owner's verified `user.email`.
