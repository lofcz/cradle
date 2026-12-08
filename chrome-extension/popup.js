const HUB = "http://127.0.0.1:47823";
const $ = (id) => document.getElementById(id);
const codeOf = (url) => (/^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/.exec(url || "") || [])[1];
const COLORS = { "in-call": "#81c995", joining: "#fdd663", starting: "#fdd663", failed: "#f28b82", ended: "#9aa0a6" };
let code, timer;
$("agent").value = localStorage.agent || "claude";
$("agent").onchange = () => (localStorage.agent = $("agent").value);

async function refresh() {
  let m;
  try { const r = await fetch(HUB + "/meets"); m = (await r.json()).meetings.find((x) => x.code === code); }
  catch { $("status").innerHTML = '<span class="err">gchat-hub is not running</span> <span class="muted">systemctl --user start gchat-hub</span>'; $("joinRow").hidden = $("leaveRow").hidden = true; return; }
  const live = m && ["in-call", "joining", "starting"].includes(m.status);
  $("joinRow").hidden = !!live; $("leaveRow").hidden = !live;
  if (!m) { $("status").textContent = "The AI is not in this meeting."; $("recent").textContent = ""; return; }
  const who = m.roster && m.roster.length ? " · " + m.roster.join(", ") : "";
  const label = m.status === "joining" || m.status === "starting" ? "joining, admit it in Meet" : m.status === "in-call" ? (m.working ? "in the call, working on a task" : "in the call") : m.status;
  $("status").innerHTML = '<span class="dot" style="background:' + (COLORS[m.status] || "#9aa0a6") + '"></span>' + label + ' <span class="muted">' + m.agent + who + "</span>" + (m.error && !live ? '<div class="err">' + m.error + "</div>" : "");
  $("recent").innerHTML = (m.recent || []).map((t) => '<div class="line"><b>' + t.speaker + "</b> " + String(t.text).replace(/</g, "&lt;") + "</div>").join("");
}

chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  code = codeOf(tab && tab.url);
  if (!code) { $("title").textContent = "cradle"; $("status").textContent = "Open a Google Meet tab to send the AI in."; $("joinRow").hidden = $("leaveRow").hidden = true; return; }
  $("title").textContent = "AI in " + code;
  refresh(); timer = setInterval(refresh, 1500);
});
$("join").onclick = async () => {
  $("join").disabled = true; $("status").textContent = "starting…";
  const r = await fetch(HUB + "/meets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://meet.google.com/" + code, agent: $("agent").value }) }).catch(() => null);
  if (!r || !r.ok) { const e = r ? await r.json().catch(() => ({})) : {}; $("status").innerHTML = '<span class="err">' + (e.error || "hub unreachable") + "</span>"; }
  $("join").disabled = false; refresh();
};
$("leave").onclick = async () => { await fetch(HUB + "/meets/" + code + "/leave", { method: "POST" }).catch(() => {}); refresh(); };
$("log").onclick = async () => { await fetch(HUB + "/meets/" + code + "/log", { method: "POST" }).catch(() => {}); };
