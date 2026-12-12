function status(t, bad = false) {
  show("now", true);
  $("now").className = "tip" + (bad ? " bad" : "");
  $("now").textContent = t;
}
function busy(v) {
  running = v;
  for (let k of ["options", "manage", "wipe", "batch"]) $(k).disabled = v;
  show("stop", v);
  show("start", !v);
  budget();
}
$("stop").onclick = () => {
  stopRequested = true;
  status("正在停止并检查策略组，请勿关闭窗口…");
  call("stop");
};
window.onbeforeunload = (e) => {
  if (running) {
    e.preventDefault();
    e.returnValue = "";
  }
};
$("start").onclick = async () => {
  if (
    !$("rounds").checkValidity() ||
    !$("limit").checkValidity() ||
    !val("prompt")
  )
    return toast("请检查轮次、输出上限与提示词");
  let plans = [],
    n = 0;
  const rounds = +val("rounds");
  preparing = true;
  budget();
  for (let k of ["options", "manage", "wipe", "batch"])
    $(k).disabled = true;
  try {
    if (auto) {
      status("正在核对供应商的实际分流和节点列表，不发送模型请求…");
      await detect();
      if (!detected) throw Error($("guide").textContent);
      const info = await call("plan", {
        control: detected.control,
        ids: [...new Set(targets.map((x) => x.id))],
      });
      for (const route of info.routes) {
        const selected = targets.filter((t) => t.id === route.id);
        if (!selected.length || !route.nodes.length)
          throw Error("无可用节点");
        plans.push({
          control: detected.control,
          port: info.port,
          group: route.group,
          nodes: route.nodes,
          direct: true,
          targets: selected,
        });
      }
    } else
      plans = [
        {
          ...control(),
          nodes: [...nodes],
          targets,
          direct: $("includeDirect").checked,
        },
      ];
    n = plans.reduce(
      (sum, p) =>
        sum +
        (p.nodes.length + Number(p.direct)) * rounds * p.targets.length,
      0,
    );
    if (n > 5000 || !n)
      throw Error("每批支持 1–5000 次请求，请调整模型数或轮次");
    const description = plans
      .map(
        (p) =>
          [
            ...new Set(
              p.targets.map((t) => list.find((x) => x.id === t.id).name),
            ),
          ].join("、") +
          " · " +
          (p.nodes.length
            ? p.group +
              " · " +
              p.nodes.length +
              " 个代理" +
              (p.direct ? " + 直连" : "")
            : "仅本机直连") +
          " × " +
          p.targets.length +
          " 个模型",
      )
      .join("\n");
    if (
      !confirm(
        description +
          "\n共 " +
          n +
          " 次请求，输出上限 " +
          (n * Number(val("limit"))).toLocaleString() +
          " Token。\n会消耗真实额度，输入和推理可能另行计费。" +
          (plans.some((p) => p.nodes.length)
            ? "\n将临时切换以上策略组，可能影响其他程序。"
            : "") +
          "\n确认开始？",
      )
    ) {
      status("已取消，未发送推理请求。");
      return;
    }
  } catch (e) {
    status(e.message, true);
    return;
  } finally {
    preparing = false;
    busy(false);
  }
  abort = new AbortController();
  stopRequested = false;
  busy(true);
  let warning = "",
    original = "",
    i = 0,
    completed = 0,
    batch = Date.now();
  status("等待首个请求…");
  try {
    for (const plan of plans) {
      if (stopRequested || warning) break;
      original = "";
      await call(
        "run",
        {
          ...plan,
          batch,
          rounds,
          limit: +val("limit"),
          prompt: val("prompt"),
          effort: val("effort"),
          usage: $("usage").checked,
        },
        (r) => {
          if (r.original) original = r.original;
          if (r.progress) {
            let x = r.progress;
            status(
              ++i +
                " / " +
                n +
                "　" +
                x.name +
                " · " +
                x.model +
                "　→　" +
                x.node +
                "　·　第 " +
                x.round +
                " 轮" +
                (original ? "\n原选择：" + original : ""),
            );
          }
          if (r.row) {
            completed++;
            rows.push(r.row);
            if (+val("batch") !== r.row.batch) batches();
            report();
          }
          if (r.stopped) stopRequested = true;
          if (r.warning) warning = r.warning;
        },
      );
    }
    status(
      warning ||
        (stopRequested ? "已停止，" : "本批已结束，") +
          "完成 " +
          completed +
          " / " +
          n +
          " 次请求。" +
          (original ? "策略组已恢复。" : ""),
      !!warning,
    );
  } catch (e) {
    status(
      e.message +
        (original ? " 请确认策略组已恢复至 " + original : "") +
        warning,
      true,
    );
  } finally {
    busy(false);
  }
};
setInterval(() => {
  let n = rows.length;
  rows = rows.filter((r) => r.ts >= Date.now() - 604800000);
  if (n !== rows.length) {
    let b = val("batch");
    batches();
    if (rows.some((r) => String(r.batch) === b)) $("batch").value = b;
    report();
  }
}, 60000);
init().then(detect);
