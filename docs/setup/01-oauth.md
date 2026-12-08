# User OAuth login (gchat)

Goal: `gchat` acts as the user with Chat + Drive/Docs/Sheets/Slides scopes and renews its own login.

## One-time, in the Cloud console (a human does this; there is no API for these steps)

1. Pick or create a GCP project in the Workspace org. Then:
   ```bash
   gcloud services enable chat.googleapis.com drive.googleapis.com docs.googleapis.com sheets.googleapis.com slides.googleapis.com --project=PROJECT
   ```
2. Chat API → Configuration: fill in name, avatar and description. The Chat API refuses user calls until this page is saved, even if you never use an app. If no app is wanted yet, turn interactive features off.
3. Google Auth Platform → Audience: **Internal**. With External/Testing, refresh tokens die after 7 days.
4. Credentials → Create OAuth client → **Desktop app** → download as `~/gchat-client.json`.

## Sign in

```bash
gchat login          # opens the default browser; loopback redirect 127.0.0.1:<random>, PKCE, offline, prompt=consent
gchat auth           # account, age, observed lifetime, refresh check, scopes
```
- Scopes: `openid email chat.spaces chat.messages drive documents spreadsheets presentations`. **No `cloud-platform`**: with it, Workspace "Google Cloud session control" forces reauth, which `gcloud` can only do on a TTY and without TOTP.
- Every command signs in by itself when the login is missing or rejected. Concurrent commands wait on `~/.cache/gchat/login.lock`. When Google rejects a login, its lifetime is recorded, and the next login is renewed at 90% of that lifetime.
- To complete the browser flow unattended, install `userscript/google-signin.user.js` in Violentmonkey. Set the account and password in its menu, not in the file. It fills in the password, routes 2-step verification to the authenticator code from a local 2fa bridge (`127.0.0.1`), and approves consent only for the gchat client.

## ADC (separate login, for Pub/Sub, IAM, the app token)

```bash
gcloud auth application-default login --client-id-file=$HOME/gchat-client.json \
  --scopes=https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/chat.spaces,https://www.googleapis.com/auth/chat.messages
```
`cloud-platform` is mandatory for ADC. Use ADC, not `gcloud auth print-access-token`: the user gcloud login expires under session control, and a watcher built on it once missed about 3.5 hours of messages.

## Verify

```bash
gchat spaces && gchat alias myproject "<part of the space name>" && gchat read myproject -n 5
```
