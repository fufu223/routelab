function batches() {
  let ids = [...new Set(rows.map((x) => x.batch))].reverse();
  $("batch").innerHTML =
    ids
      .map((x) =>
        opt(
          x,
          new Date(x).toLocaleString("zh-CN", { hour12: false }) +
            " · " +
            rows.find((r) => r.batch === x).limit +
            " Token",
        ),
      )
      .join("") || opt("", "暂无历史批次");
}
const subset = () => rows.filter((x) => x.batch === +val("batch"));
function quant(arr, p = 0.5) {
  if (!arr.length) return null;
  let a = arr.slice().sort((x, y) => x - y),
    i = (a.length - 1) * p;
  return +(
    a[Math.floor(i)] +
    (a[Math.ceil(i)] - a[Math.floor(i)]) * (i % 1)
  ).toFixed(1);
}
function grouped(items, k) {
  let result = new Map();
  for (let x of items) {
    let key = k(x);
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(x);
  }
  return result;
}
const crown = `<svg class="crown" viewBox="0 0 72 68" aria-hidden="true"><defs><linearGradient id="gold" x1="0" x2=".6" y2="1"><stop stop-color="#fff6b8"/><stop offset=".55" stop-color="#ffcb57"/><stop offset="1" stop-color="#eb8b20"/></linearGradient></defs><path fill="url(#gold)" d="M7 17l16 11 13-21 13 21 16-11-7 31H14zM15 52h42v6H15z"/><path fill="#fff6cf" d="M7 17l16 11-9 20zm29-10v31L23 28z"/><path d="m36 26 6 8-6 8-6-8z" fill="#273550"/><g fill="#ffe596"><circle cx="6" cy="15" r="3"/><circle cx="66" cy="15" r="3"/><circle cx="36" cy="6" r="3"/></g></svg>`;
function valid(r) {
  return r.tps > 0 && r.verified && !r.note;
}
const routeTitle = (r) => (r.direct ? "本机直连" : r.node);
function report() {
  let batch = subset(),
    combos = [
      ...grouped(batch, (x) =>
        JSON.stringify([x.providerId || x.name, x.model]),
      ).values(),
    ],
    prev = val("which");
  $("export").disabled = !batch.length;
  $("which").innerHTML = combos
    .map((rs, i) => opt(i, rs[0].name + " / " + rs[0].model))
    .join("");
  if ($("which").dataset.batch === val("batch") && combos[+prev])
    $("which").value = prev || "0";
  $("which").dataset.batch = val("batch");
  let a = combos[+val("which")] || [],
    sample = a[0];
  $("which").parentElement.hidden = !sample;
  $("rankmark").innerHTML = sample ? modelBadge(sample.model, sample) : "";
  let rank = [];
  for (let [, rr] of grouped(a, (x) =>
    JSON.stringify([!!x.direct, x.node]),
  )) {
    let good = rr.filter(valid),
      v = good.map((x) => x.tps);
    rank.push({
      node: routeTitle(rr[0]),
      direct: rr[0].direct,
      k: v.length,
      n: rr.length,
      med: quant(v),
      p10: quant(v, 0.1),
      tt: quant(good.map((x) => x.first)),
      hit: v.filter((x) => x >= 150).length,
    });
  }
  rank.sort((a, b) => b.med - a.med || b.k - a.k || a.tt - b.tt);
  const best = rank.find((r) => r.med),
    base = rank.find((r) => r.direct),
    proxy = rank.find((r) => !r.direct && r.med && r.node !== "系统默认"),
    pct = base?.med && proxy ? 100 * (proxy.med / base.med - 1) : null;
  $("champ").innerHTML = best
    ? `<div class="hero">${crown}<div class="fill"><div class="king">速度之王 <span>TOP 01</span></div><div class="winner" title="${esc(best.node)}">${esc(best.node)}</div></div><div class="heroSpeed">${best.med.toFixed(1)} <small>tok/s</small></div></div>`
    : "";
  $("stats").innerHTML = sample
    ? `<div><small>本机直连 · tok/s</small><strong>${base?.med ?? (base ? "无有效值" : "未测")}</strong></div><div><small>最快代理 · tok/s</small><strong title="${esc(proxy?.node || "")}">${proxy?.med ?? "—"}</strong><small class="clip fastname" title="${esc(proxy?.node || "")}">${esc(proxy?.node || "")}</small></div><div><small>最快代理比直连</small><strong class="${pct == null ? "" : pct >= 0 ? "pos" : "neg"}">${pct == null ? "—" : (pct > 0 ? "+" : "") + pct.toFixed(1) + "%"}</strong></div>`
    : "";
  const box = $("ranking"),
    scroll = box.scrollTop;
  box.innerHTML = sample
    ? `<table><thead><tr><th>线路 · 中位速度排名</th><th>有效 / 总数</th><th>首段 ms</th><th>P10</th><th>tok/s</th></tr></thead><tbody>${rank.map((r, i) => `<tr class="${i === 0 && best ? "firstplace" : ""}"><td><div class="lane"><b>${r.med ? String(i + 1).padStart(2, "0") : "—"}</b><div class="fill"><div class="clip" title="${esc(r.node)}">${esc(r.node)}</div><div class="bar"><i style="width:${r.med ? (100 * r.med) / best.med : 0}%"></i></div></div></div></td><td>${r.k} / ${r.n}</td><td>${r.tt ?? "—"}</td><td>${r.k >= 3 ? r.p10 : "—"}</td><td><b>${r.med?.toFixed(1) ?? "—"}</b></td></tr>`).join("")}</tbody></table>`
    : `<div class="empty"><svg viewBox="0 0 180 105" fill="none"><path d="M25 90a65 65 0 0 1 130 0" stroke="#e0e9f1" stroke-width="14"/><path d="M25 90a65 65 0 0 1 100-55" stroke="#13ab93" stroke-width="14"/><path d="M90 88l35-52" stroke="#18334b" stroke-width="6" stroke-linecap="round"/><circle cx="90" cy="88" r="10" fill="#18334b"/></svg><h3>选好模型，找出最快线路</h3>同一批次对比本机直连与所有可切换节点</div>`;
  box.scrollTop = scroll;
  const filter = val("logfilter"),
    shown = a.filter((r) =>
      filter === "direct"
        ? r.direct
        : filter === "proxy"
          ? !r.direct && r.node !== "系统默认"
          : filter === "fail"
            ? !valid(r)
            : true,
    );
  $("count").textContent =
    a.filter(valid).length + " / " + a.length + " 有效";
  $("log").innerHTML =
    shown
      .slice()
      .reverse()
      .map(
        (r) =>
          `<tr><td><div class="row">${modelBadge(r.model, r)}<div class="fill"><div class="clip" title="${esc(r.name + " · " + r.model)}">${esc(r.model)}</div><small class="clip" title="${esc(routeTitle(r))}">${esc(routeTitle(r))}</small></div></div>${r.note ? `<div class="danger">${esc(r.note)}</div>` : ""}</td><td>${r.round}</td><td>${r.first ?? "—"}</td><td>${r.tokens ?? "—"}</td><td>${r.ms ? (r.ms / 1000).toFixed(2) : "—"}</td><td><b>${r.tps ?? "—"}</b></td></tr>`,
      )
      .join("") ||
    '<tr><td colspan="6" class="muted">暂无匹配的请求记录</td></tr>';
}
$("which").onchange = () => {
  $("ranking").scrollTop = $("detail").scrollTop = 0;
  report();
};
$("logfilter").onchange = report;
$("batch").onchange = report;
$("wipe").onclick = async () => {
  if (confirm("确认永久删除全部测速记录？")) {
    await call("clear");
    rows = [];
    batches();
    report();
  }
};
$("export").onclick = () => {
  let a = subset(),
    k = Object.keys(a[0]);
  function quote(v) {
    let s = String(v ?? "");
    if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  }
  let b = new Blob(
      [
        "\uFEFF" +
          [k, ...a.map((x) => k.map((c) => x[c]))]
            .map((r) => r.map(quote).join(","))
            .join("\r\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    ),
    link = document.createElement("a");
  link.href = URL.createObjectURL(b);
  link.download = "RouteLab-" + val("batch") + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
