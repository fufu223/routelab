const $ = (id) => document.getElementById(id),
  val = (id) => $(id).value.trim(),
  esc = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  opt = (x, t) => `<option value="${esc(x)}">${esc(t)}</option>`,
  show = (id, v) => ($(id).hidden = !v);
const key = location.hash.slice(1) || sessionStorage.lab;
sessionStorage.lab = key;
history.replaceState(null, "", location.pathname);
let list = [],
  rows = [],
  targets = [],
  nodes = new Set(),
  groups = [],
  use = false,
  editing = "",
  timer,
  abort,
  selected = "",
  running = false;
function toast(t) {
  clearTimeout(timer);
  $("toast").textContent = t;
  show("toast", true);
  timer = setTimeout(() => show("toast", false), 4800);
}
async function call(path, data = {}, stream) {
  let r = await fetch("/" + path, {
    method: "POST",
    headers: { "X-Lab": key, "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: stream ? abort.signal : undefined,
  });
  if (!r.ok) throw Error("请从程序启动窗口重新打开页面");
  let buf = "",
    result;
  for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
    buf += part;
    let lines = buf.split("\n");
    buf = lines.pop();
    for (let l of lines) {
      result = JSON.parse(l);
      if (result.error) throw Error(result.error);
      if (stream) stream(result);
    }
  }
  return result;
}
window.onunhandledrejection = (e) => toast(e.reason.message);
const current = () => list.find((x) => x.id === val("provider"));
async function init(id) {
  const a = await call("init");
  list = a.list;
  rows = [];
  for (let s of a.history)
    try {
      rows.push(JSON.parse(s));
    } catch {}
  if (!$("pipe").length) {
    $("pipe").innerHTML =
      a.pipes.map((p) => opt("pipe:" + p, p)).join("") +
      opt("http", "本地 HTTP 控制器");
    pipeChange();
  }
  $("provider").innerHTML =
    list.map((x) => opt(x.id, x.name)).join("") ||
    opt("", "请先添加供应商");
  if (list.some((x) => x.id === id)) $("provider").value = id;
  targets = targets.filter((t) => list.some((x) => x.id === t.id));
  catalog();
  drawModels();
  batches();
  report();
}
function switchTab(lib) {
  show("dashboard", !lib);
  show("library", lib);
  $("manage").classList.toggle("on", lib);
  $("bench").classList.toggle("on", !lib);
}
$("bench").onclick = () => switchTab(false);
$("manage").onclick = () => switchTab(true);
