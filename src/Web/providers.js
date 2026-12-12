let draft = [],
  chosen = "bolt",
  probeState = new Map(),
  probing = false,
  draftVersion = 0;
function resetDraftTests() {
  draftVersion++;
  for (const key of probeState.keys())
    if (JSON.parse(key)[0] === "draft") probeState.delete(key);
  show("formError", false);
  drawDraft();
}
function drawIcons() {
  $("icons").innerHTML = Object.keys(glyphs)
    .map(
      (k) =>
        `<button aria-pressed="${chosen === k}" data-icon="${k}" title="${glyphs[k][0]}">${badge(k, 28)}</button>`,
    )
    .join("");
}
$("icons").onclick = (e) => {
  let b = e.target.closest("[data-icon]");
  if (b) {
    chosen = b.dataset.icon;
    drawIcons();
    drawDraft();
  }
};
function probeButton(i, m, id) {
  let result = probeState.get(JSON.stringify([id, m]));
  return `<button class="probe ${result?.state || ""}" data-probe="${i}" title="${esc(result?.title || "实际发送一次短请求，测试连通性")}" aria-label="测试 ${esc(m)} 的连通性">${esc(result?.label || "测试")}</button>`;
}
async function probe(b, model, id) {
  if (probing || running) return;
  if (
    !confirm(
      "测试 " +
        model +
        " 的连通性？\n使用当前网络发送一次短请求（最多 64 个输出 Token），可能计费，不参与排名。",
    )
  )
    return;
  probing = true;
  const version = draftVersion;
  show("formError", false);
  b.disabled = true;
  b.textContent = "连接中";
  let state;
  try {
    let r = await call(id === "draft" ? "previewProbe" : "probe", {
      ...(id === "draft" ? draftData() : { id }),
      model,
    });
    state = {
      state: "ok",
      label: r.first + " ms",
      title: "收到首段内容，点击重新测试",
    };
  } catch (e) {
    if (id === "draft" && version !== draftVersion) return;
    state = { state: "err", label: "失败", title: e.message };
    if ($("edit").open) {
      $("formError").textContent = e.message;
      show("formError", true);
    } else toast(e.message);
  } finally {
    probing = false;
    b.disabled = false;
  }
  if (id === "draft" && version !== draftVersion) return;
  probeState.set(JSON.stringify([id, model]), state);
  if (!b.isConnected) {
    if (id === "draft") drawDraft();
    else drawModels();
    return;
  }
  b.className = "probe " + state.state;
  b.textContent = state.label;
  b.title = state.title;
}

function catalog() {
  $("catalog").innerHTML =
    list
      .map(
        (p, i) =>
          `<div class="card"><div class="spread"><h2 class="row">${badge(providerIcon(p), 34)}${esc(p.name)}</h2><span class="pill">${esc(p.kind)}</span></div><p class="section">${esc(p.url)}</p><small>${p.has ? "密钥已加密" : "无密钥"} · ${p.models.length} 个模型</small><div class="actions"><button data-del="${i}" class="danger">删除</button><button data-edit="${i}">编辑</button><button class="primary" data-go="${i}">选择模型</button></div></div>`,
      )
      .join("") ||
    '<p class="muted">尚未添加供应商，可从 OpenCode Go 模板开始。</p>';
}
$("catalog").onclick = async (e) => {
  let { del, edit, go } = e.target.dataset;
  if (edit != null) openEdit(list[edit]);
  if (go != null) {
    $("provider").value = list[go].id;
    $("model").value = "";
    drawModels();
    switchTab(false);
  }
  if (
    del != null &&
    confirm("删除此供应商和已存密钥？历史测速记录将保留。")
  ) {
    await call("delete", { id: list[del].id });
    await init();
  }
};
function endpoint() {
  $("endpoint").textContent =
    "生成接口：" +
    val("base").replace(/\/+$/, "") +
    ({ anthropic: "/messages", responses: "/responses" }[val("kind")] ||
      "/chat/completions");
}
function openEdit(p = {}) {
  editing = p.id || "";
  $("title").textContent = editing ? "编辑供应商" : "添加供应商";
  $("preset").selectedIndex = 0;
  for (let [id, v] of Object.entries({
    name: p.name,
    kind: p.kind || "chat",
    base: p.url,
    key: "",
  }))
    $(id).value = v || "";
  $("key").placeholder = p.has ? "留空保留原密钥" : "仅发送给上述地址";
  $("forget").checked = $("key").disabled = false;
  show("formError", false);
  endpoint();
  draft = [...(p.models || [])];
  chosen = providerIcon(p);
  $("draftsearch").value = "";
  drawIcons();
  drawDraft();
  $("edit").showModal();
}
$("add").onclick = $("create").onclick = () => openEdit();
$("cancel").onclick = () => $("edit").close();
$("edit").onclose = () => ($("key").value = "");
$("kind").onchange = $("base").oninput = () => {
  endpoint();
  resetDraftTests();
};
$("key").oninput = resetDraftTests;
$("forget").onchange = () => {
  $("key").disabled = $("forget").checked;
  $("key").value = "";
  resetDraftTests();
};
$("preset").onchange = () => {
  let i = $("preset").selectedIndex;
  $("name").value = i ? val("preset") : "";
  $("base").value = [
    "",
    "https://opencode.ai/zen/go/v1",
    "https://api.openai.com/v1",
    "https://api.anthropic.com/v1",
    "https://api.deepseek.com/v1",
  ][i];
  $("kind").value = ["chat", "chat", "modern", "anthropic", "chat"][i];
  draft = i === 1 ? ["deepseek-v4.1-flash"] : [];
  chosen = ["bolt", "code", "flower", "sun", "wave"][i];
  $("draftsearch").value = "";
  drawIcons();
  $("key").value = "";
  $("forget").checked = $("key").disabled = false;
  resetDraftTests();
  endpoint();
};
function draftData() {
  return {
    id: editing,
    name: val("name"),
    icon: chosen,
    url: val("base"),
    kind: val("kind"),
    key: val("key"),
    forget: $("forget").checked,
    models: draft,
  };
}
function drawDraft() {
  let visible = draft.filter((m) =>
    m.toLowerCase().includes(val("draftsearch").toLowerCase()),
  );
  $("draftcount").textContent = "模型列表 · " + draft.length;
  $("draftlist").innerHTML =
    visible
      .map(
        (m, i) =>
          `<div class="modelrow">${modelBadge(m, { icon: chosen })}<span title="${esc(m)}">${esc(m)}</span>${probeButton(i, m, "draft")}<button data-remove="${i}" title="从列表移除" class="remove">×</button></div>`,
      )
      .join("") ||
    '<div class="empty"><b>暂无模型</b><br>读取供应商列表或手动添加</div>';
  $("draftlist").onclick = (e) => {
    let { probe: idx, remove } = e.target.dataset;
    if (remove != null) {
      draft = draft.filter((m) => m !== visible[remove]);
      drawDraft();
    }
    if (idx != null) probe(e.target, visible[idx], "draft");
  };
}
$("draftsearch").oninput = drawDraft;
$("append").onclick = () => {
  let id = val("draftsearch");
  if (!id) return $("draftsearch").focus();
  draft = [...new Set([id, ...draft])];
  $("draftsearch").value = "";
  drawDraft();
};
$("draftsearch").onkeydown = (e) => {
  if (e.key === "Enter") $("append").click();
};
async function submit(read) {
  if (probing) return;
  show("formError", false);
  $("cancel").disabled = true;
  $("edit").oncancel = (e) => e.preventDefault();
  $("save").disabled = $("fetch").disabled = true;
  try {
    if (read) {
      $("fetch").textContent = "读取中…";
      const version = draftVersion;
      let r = await call("preview", draftData());
      if (version !== draftVersion)
        throw Error("连接配置已变更，请重新读取模型");
      draft = r.models;
      $("draftsearch").value = "";
      drawDraft();
      return;
    }
    const data = draftData();
    let { id } = await call("save", data);
    pruneSelected(id, data.models);
    $("edit").close();
    $("model").value = "";
    await init(id);
    switchTab(false);
    toast("供应商已保存");
  } catch (e) {
    $("formError").textContent = e.message;
    show("formError", true);
  } finally {
    $("cancel").disabled = false;
    $("edit").oncancel = null;
    $("save").disabled = $("fetch").disabled = false;
    $("fetch").textContent = "读取模型";
  }
}
$("save").onclick = () => submit(false);
$("fetch").onclick = () => submit(true);
$("edit").addEventListener("close", () => {
  draftVersion++;
  probeState.clear();
});
// 只取消从供应商列表中移除的模型，保留用户临时加入的模型。
function pruneSelected(id, models) {
  const previous = new Set(list.find((p) => p.id === id)?.models || []);
  const next = new Set(models);
  targets = targets.filter(
    (t) => t.id !== id || !previous.has(t.model) || next.has(t.model),
  );
}
async function load() {
  let p = current();
  if (!p) return openEdit();
  $("load").disabled = true;
  $("load").textContent = "读取中…";
  try {
    let r = await call("models", { id: p.id });
    pruneSelected(p.id, r.models);
    p.models = r.models;
    catalog();
    drawModels();
    toast("已读取 " + p.models.length + " 个模型");
  } catch (e) {
    toast(e.message + "，也可手动输入模型 ID");
  } finally {
    $("load").disabled = false;
    $("load").textContent = "↻ 读取模型";
  }
}
$("load").onclick = load;
function checks(id, items, selected, change) {
  let el = $(id);
  el.innerHTML = items
    .map(
      (x, i) =>
        `<label><input type="checkbox" data-i="${i}" ${selected(x) ? "checked" : ""}>${esc(x)}</label>`,
    )
    .join("");
  el.onchange = (e) => change(items[e.target.dataset.i], e.target.checked);
}
function addTarget(model, on) {
  let id = val("provider");
  if (!id || !model) return;
  targets = targets.filter((x) => x.id !== id || x.model !== model);
  if (on) targets.push({ id, model });
  drawModels();
}
function drawModels() {
  let p = current(),
    models = p?.models || [];
  $("modelcount").textContent = models.length + " 个可用模型";
  $("picked").innerHTML = p ? badge(providerIcon(p)) : "";
  const visible = models.filter((m) =>
    m.toLowerCase().includes(val("model").toLowerCase()),
  );
  $("models").innerHTML =
    visible
      .map(
        (m, i) =>
          `<div class="modelrow"><label><input type="checkbox" data-i="${i}" ${targets.some((t) => t.id === p.id && t.model === m) ? "checked" : ""}>${modelBadge(m, p)}<span title="${esc(m)}">${esc(m)}</span></label>${probeButton(i, m, p.id)}</div>`,
      )
      .join("") || "<small>暂无匹配模型，可读取列表或手动加入。</small>";
  $("models").onchange = (e) =>
    addTarget(visible[e.target.dataset.i], e.target.checked);
  $("models").onclick = (e) => {
    const b = e.target.closest("[data-probe]");
    if (b) probe(b, visible[b.dataset.probe], p.id);
  };
  $("targets").innerHTML =
    targets
      .map(
        (x, i) =>
          `<button data-i="${i}">${modelBadge(
            x.model,
            list.find((p) => p.id === x.id),
          )}<span>${esc(list.find((p) => p.id === x.id).name)} / ${esc(x.model)}</span> ×</button>`,
      )
      .join("") || "<small>可跨供应商选择多个模型</small>";
  budget();
}
$("provider").onchange = () => {
  $("model").value = "";
  drawModels();
};
$("model").oninput = drawModels;
$("manual").onclick = () => {
  if (!current()) return openEdit();
  if (!val("model")) return toast("请输入模型 ID");
  addTarget(val("model"), true);
  $("model").value = "";
  drawModels();
};
$("targets").onclick = (e) => {
  const chip = e.target.closest("button[data-i]");
  if (chip) {
    targets.splice(+chip.dataset.i, 1);
    drawModels();
  }
};
$("clearTargets").onclick = () => {
  targets = [];
  drawModels();
};
