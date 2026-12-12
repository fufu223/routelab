function network(v) {
  auto = v === null;
  show("autoinfo", auto);
  $("auto").classList.toggle("on", auto);
  use = v;
  show("network", v);

  $("clash").classList.toggle("on", v);
  budget();
}
let auto = true,
  detected = null,
  preparing = false,
  detecting = false,
  stopRequested = false;
async function detect() {
  detecting = true;
  detected = null;
  budget();
  $("found").textContent = "正在检测本机代理…";
  $("refresh").disabled = true;
  try {
    const info = await call("discover");
    detected = info;
    $("found").textContent = "Mihomo · " + info.total + " 个代理 + 直连";
    $("guide").textContent =
      "本机端口 " +
      info.port +
      " · " +
      info.mode +
      " 模式。直连请求忽略系统代理，仍可能受 TUN 或 VPN 影响。";
  } catch (e) {
    $("found").textContent = "未检测到可用代理";
    $("guide").textContent = e.message;
  } finally {
    detecting = false;
    $("refresh").disabled = false;
    budget();
  }
}
$("refresh").onclick = detect;
$("auto").onclick = () => {
  network(null);
  if (!detecting) detect();
};
$("includeDirect").onchange = budget;
$("clash").onclick = () => network(true);
function control() {
  return {
    control: val("pipe") === "http" ? val("addr") : val("pipe"),
    secret: val("secret"),
    group: val("group"),
    port: val("port"),
  };
}
function pipeChange() {
  show("http", val("pipe") === "http");
  groups = [];
  $("group").innerHTML = "";
  resetNodes();
}
$("pipe").onchange = pipeChange;
$("addr").oninput = pipeChange;
$("connect").onclick = async () => {
  let a = await call("nodes", control());
  groups = a.groups;
  $("port").value = a.port || "";
  $("group").innerHTML =
    opt("", "请选择负责 API 域名的策略组") +
    groups
      .map((g) => opt(g.name, g.name + " · " + g.nodes.length + " 个节点"))
      .join("");
  resetNodes();
  toast("已连接 · " + a.mode + " 模式 · " + groups.length + " 个手动组");
};
const group = () => groups.find((g) => g.name === val("group")),
  filtered = () =>
    (group()?.nodes || []).filter((x) =>
      x.toLowerCase().includes(val("filter").toLowerCase()),
    );
function drawNodes() {
  checks(
    "nodes",
    filtered(),
    (x) => nodes.has(x),
    (x, on) => {
      if (on) nodes.add(x);
      else nodes.delete(x);
      budget();
    },
  );
  budget();
}
function resetNodes() {
  nodes.clear();
  $("filter").value = "";
  $("current").textContent = group() ? "读取时选择：" + group().now : "";
  drawNodes();
}
$("group").onchange = resetNodes;
$("filter").oninput = drawNodes;
$("all").onclick = () => {
  filtered().forEach((n) => nodes.add(n));
  drawNodes();
};
$("none").onclick = () => {
  nodes.clear();
  drawNodes();
};
function budget() {
  let size = auto
    ? detected
      ? detected.total + 1
      : 0
    : nodes.size + Number($("includeDirect").checked);
  let n = targets.length * size * Number(val("rounds"));
  $("budget").textContent =
    auto && !size
      ? "请选择供应商和模型，开始时自动检测可用线路。"
      : targets.length +
        " 个模型组合 × " +
        size +
        " 条线路 × " +
        val("rounds") +
        " 轮 · " +
        (auto ? "预计 " : "") +
        n +
        " 次请求 · 输出上限 " +
        (n * Number(val("limit"))).toLocaleString() +
        " Token";
  $("nc").textContent = auto ? "自动识别" : use ? "已选 " + size : "默认";
  $("start").disabled =
    running ||
    preparing ||
    !targets.length ||
    (!auto && !n) ||
    (auto && detecting);
  $("start").textContent = preparing
    ? "正在匹配线路…"
    : auto
      ? "▶　全节点测速"
      : "▶　开始测速";
}
$("limit").oninput = $("rounds").oninput = budget;
