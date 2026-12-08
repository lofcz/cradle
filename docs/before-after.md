# Before/after evidence

Rule: if a finished change is visible, the report carries a picture or a short video that can be judged at a glance.

## Capture (headless; give this to the subagent doing the work)

- Take the "before" shots **before** changing code, or check out the previous commit into a worktree and run that.
- Use Playwright Chromium, headless (`env -u WAYLAND_DISPLAY`), with a fixed viewport (1440×900 desktop, 390×844 phone), the same URL, data, login state and scroll for both shots. Seed auth through cookies or `localStorage` rather than clicking through login.
- Same framing in both. Crop to the changed region when the page is large; add a full-page shot only when context matters.
- Video: Playwright `recordVideo: {dir, size}` on the context, one `before/*.webm` and one `after/*.webm`. Convert with `ffmpeg -i x.webm -c:v libx264 -pix_fmt yuv420p x.mp4` if a player chokes on the webm.

## Compose

```bash
before-after out.png before.png after.png                          # side by side, red divider, labels
before-after out.png b1.png a1.png b2.png a2.png --title "Login"   # one row per pair, black divider between rows
before-after out.png before.png after.png --stack                  # wide screenshots: after under before
before-after out.png b.png a.png --labels "Old,New" --width 720
```
Under the hood: ImageMagick `magick` with `+append`/`-append`, `-splice` for the label band, and `xc:` for dividers. In a Claude REPL `$` template, ImageMagick's `\( … \)` breaks quoting, so call the script, or run `bash -c`.

## Send

```bash
ai-say <space> --file out.png "@First Last done: …"
ai-say <space> --file out.png --file after.mp4 "…"
```
