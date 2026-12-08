# Attachments

## Inbound

- Images: `gchat read|thread|search` and hub events download them automatically to `~/.cache/gchat/media/<spaceId>/<msgId>-<i>.<ext>`. In text output they appear as `[att: img /path]`, in `--json` as `localImages`, and in hub events as `images[]`. Open them with Read; you see the picture. `--no-media` turns this off.
- Other uploads and Drive files: the event lists them in `files[]` (names only). Fetch them with:
  ```bash
  gchat download <space> <messageId> --out /tmp/x      # uploads → bytes; Drive: Google Docs/Sheets/Slides → exported text (.txt), others → raw
  ```
  Pass the message id as printed (`·ID` or the event's `message`). Full names `spaces/S/messages/M.M` are accepted.
- Multi-tab Google Docs: the text export flattens the tabs. For structure, use `GET https://docs.googleapis.com/v1/documents/<id>?includeTabsContent=true` with `Authorization: Bearer $(jq -r .token ~/.cache/gchat/token.json)`.
- Linked Docs or Sheets in the message text (not attached): use the same token against the Docs, Sheets and Drive APIs; the login has those scopes.
- PDFs and pictures from `download`: Read them.

## Outbound

| as | how | result |
| --- | --- | --- |
| AI (`ai-say`, `--as ai`) | `--file a.png,b.mp4` (repeatable, any type) | each file is committed to public `staticRepo` at `img/ai/chat/<day>/<stamp>-<name>` via `gh api PUT`, then shown in a card: images inline, video/audio "play" link, others "open" link |
| user (`--as me`) | `--file …` | real Chat upload (`attachments:upload`) |

- The app and the webhook cannot upload media: Google returns "doesn't support app authentication". Public Drive links in image cards render broken. Hence `staticRepo`.
- `staticRepo` is public. Don't send real people's data or work through it. Crop or blur, or use `--as me` (the user's identity, so only with the user's consent).
- raw.githubusercontent caches for about 5 minutes. Paths are unique per send, so this is fine; never overwrite an old path.
