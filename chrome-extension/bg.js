// Click on a Meet tab: the AI joins (or leaves, if it is already there). The badge shows its state for the tab's meeting.
const HUB = "http://127.0.0.1:47823";
const codeOf = (url) => (/^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/.exec(url || "") || [])[1];
const BADGE = { starting: ["…", "#888"], joining: ["…", "#888"], "in-call": ["ON", "#1a7f37"], failed: ["!", "#c62828"], ended: ["", "#888"], none: ["", "#888"], down: ["×", "#c62828"] };

async function meetings() { const r = await fetch(HUB + "/meets"); if (!r.ok) throw new Error(r.status); return (await r.json()).meetings; }
async function show(tabId, url) {
  const code = codeOf(url);
  if (!code) { await chrome.action.setBadgeText({ tabId, text: "" }); await chrome.action.setTitle({ tabId, title: "Open a Google Meet to send the AI in" }); return; }
  let st = "none", m;
  try { m = (await meetings()).find((x) => x.code === code); st = m ? m.status : "none"; } catch { st = "down"; }
  const [text, color] = BADGE[st] || ["?", "#888"];
  await chrome.action.setBadgeText({ tabId, text }); await chrome.action.setBadgeBackgroundColor({ tabId, color });
  const title = st === "down" ? "gchat-hub is not running (systemctl --user start gchat-hub)"
    : st === "in-call" ? "The AI is in " + code + (m.roster && m.roster.length ? " with " + m.roster.join(", ") : "") + ". Click to take it out."
    : st === "joining" || st === "starting" ? "The AI is joining " + code + " (admit it in Meet). Click to cancel."
    : st === "failed" ? "Joining failed: " + (m.error || "?") + ". Click to try again."
    : "Send the AI into " + code;
  await chrome.action.setTitle({ tabId, title });
}

chrome.action.onClicked.addListener(async (tab) => {
  const code = codeOf(tab.url);
  if (!code) return show(tab.id, tab.url);
  try {
    const m = (await meetings()).find((x) => x.code === code);
    if (m && ["in-call", "joining", "starting"].includes(m.status)) await fetch(HUB + "/meets/" + code + "/leave", { method: "POST" });
    else {
      await chrome.action.setBadgeText({ tabId: tab.id, text: "…" });
      const r = await fetch(HUB + "/meets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://meet.google.com/" + code }) });
      if (!r.ok) { const e = await r.json().catch(() => ({})); await chrome.action.setBadgeText({ tabId: tab.id, text: "!" }); await chrome.action.setTitle({ tabId: tab.id, title: "Failed: " + (e.error || r.status) }); return; }
    }
  } catch { /* hub down: show() reports it */ }
  setTimeout(() => show(tab.id, tab.url), 800);
});
chrome.tabs.onUpdated.addListener((id, info, tab) => { if (info.url || info.status === "complete") show(id, tab.url); });
chrome.tabs.onActivated.addListener(async ({ tabId }) => { const t = await chrome.tabs.get(tabId); show(tabId, t.url); });
// keep the badge of Meet tabs current while the AI joins/leaves
setInterval(async () => { for (const t of await chrome.tabs.query({ url: "https://meet.google.com/*" })) show(t.id, t.url); }, 4000);
