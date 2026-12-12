using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.IO.Pipes;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text;
using J = System.Text.Json.Nodes.JsonNode;

var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory });
builder.Logging.ClearProviders();
builder.WebHost.UseUrls("http://127.0.0.1:0");
var app = builder.Build();
var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
using var instance = new Mutex(false, args.Contains("--test") ? Guid.NewGuid().ToString() : @"Local\RouteLab.v1", out bool created);
if (!created) { Console.WriteLine("RouteLab 已运行，请使用原窗口中的地址。"); Thread.Sleep(3000); return; }
var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RouteLab");
if (args.Contains("--test")) folder = Path.Combine(Path.GetTempPath(), "RouteLab-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(folder);
var db = Path.Combine(folder, "providers.json");
var results = new ResultStore(Path.Combine(folder, "results.jsonl"));
results.Prune();
_ = results.Maintain(app.Lifetime.ApplicationStopping);
var providers = File.Exists(db) ? J.Parse(File.ReadAllText(db))!.AsObject() : new JsonObject();
CancellationTokenSource? active = null;
var gate = new SemaphoreSlim(1);
string Encrypt(string key) => Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(key), null, DataProtectionScope.CurrentUser));
string Decrypt(string key) => Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(key), null, DataProtectionScope.CurrentUser));
string[] Pipes() => Directory.GetFiles(@"\\.\pipe\").Select(x => x[9..]).Where(x => x.Contains("mihomo", StringComparison.OrdinalIgnoreCase) || x.Contains("clash", StringComparison.OrdinalIgnoreCase)).ToArray();
string S(J? j, string k) => j?[k]?.ToString() ?? "";
void Check(bool test, string msg) { if (!test) throw new InvalidDataException(msg); }
string Error(Exception e) => e switch { InvalidDataException => e.Message, OperationCanceledException => "请求停止或超时", HttpRequestException h when h.StatusCode != null => "HTTP " + (int)h.StatusCode, HttpRequestException => "连接失败，请检查地址、代理及证书", JsonException => "接口响应不是合法 JSON", _ => "操作失败 · " + e.GetType().Name };
void Store() { File.WriteAllText(db + ".tmp", providers.ToJsonString()); File.Move(db + ".tmp", db, true); }
// 启动时一次性组合内嵌页面，发布目录无需附带静态文件。
static string ReadAsset(string file)
{
    using var reader = new StreamReader(typeof(Program).Assembly.GetManifestResourceStream($"RouteLab.Web.{file}")
        ?? throw new InvalidOperationException($"缺少界面资源 {file}"));
    return reader.ReadToEnd();
}
var page = System.Text.RegularExpressions.Regex.Replace(ReadAsset("index.html"), @"\{\{([a-z]+\.(?:css|js))\}\}", match => ReadAsset(match.Groups[1].Value));
string origin = "";
app.Use(async (ctx, next) =>
{
    ctx.Response.Headers.CacheControl = "no-store";
    ctx.Response.Headers["Content-Security-Policy"] = "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    if ("http://" + ctx.Request.Host != origin || (ctx.Request.Method != "GET" && (ctx.Request.Headers["X-Lab"] != token || ctx.Request.Headers.Origin != origin))) { ctx.Response.StatusCode = 403; return; }
    await next();
});
app.MapGet("/", () => Results.Content(page, "text/html; charset=utf-8"));
app.MapPost("/{action}", async (HttpContext ctx, string action) =>
{
    using var run = CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted, app.Lifetime.ApplicationStopping);
    var ct = run.Token;
    async Task Send(object data) { await ctx.Response.WriteAsync(JsonSerializer.Serialize(data) + "\n", ctx.RequestAborted); await ctx.Response.Body.FlushAsync(ctx.RequestAborted); }
    if (action == "stop")
    {
        try { Volatile.Read(ref active)?.Cancel(); } catch (ObjectDisposedException) { }
        await Send(new { ok = true }); return;
    }
    if (!await gate.WaitAsync(0)) { await Send(new { error = "另一个任务正在运行" }); return; }
    try
    {
        var q = (await J.ParseAsync(ctx.Request.Body, cancellationToken: ct))!;
        string V(string k) => S(q, k).Trim();
        var id = V("id"); var p = providers[id];
        if (action == "init")
        {
            await Send(new { pipes = Pipes(), list = providers.Select(o => new { id = o.Key, name = S(o.Value, "name"), icon = S(o.Value, "icon"), url = S(o.Value, "url"), kind = S(o.Value, "kind"), models = o.Value!["models"], has = S(o.Value, "key").Length > 0 }), history = results.Prune() }); return;
        }
        if (action == "clear") { results.Clear(); await Send(new { ok = true }); return; }
        if (action == "delete") { providers.Remove(id); Store(); await Send(new { ok = true }); return; }
        if (action is "save" or "preview" or "previewProbe")
        {
            var url = V("url").TrimEnd('/'); var name = V("name");
            Check(Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.UserInfo == "" && uri.Query == "" && uri.Fragment == "" && (uri.Scheme == "https" || uri.Scheme == "http" && uri.IsLoopback), "请填写 HTTPS API 根地址（仅本机可用 HTTP），不能含密钥、参数或片段");
            if (action == "save") Check(name != "" && !providers.Any(x => x.Key != id && S(x.Value, "name") == name), "请填写不重复的供应商名称");
            var key = V("forget") == "true" ? "" : V("key"); if (id == "") id = Guid.NewGuid().ToString("N");
            if (key == "" && V("forget") != "true" && S(p, "key") != "") { Check(url == S(p, "url"), "地址变化后请重新填写密钥或勾选清除"); key = S(p, "key"); } else key = key == "" ? "" : Encrypt(key);
            p = new JsonObject { { "url", url }, { "name", name }, { "icon", V("icon") }, { "key", key }, { "kind", V("kind") }, { "models", q["models"]?.DeepClone() } };
            if (action == "save") { providers[id] = p; Store(); await Send(new { id }); return; }
        }
        HttpClient Client(string proxy, Action<int>? port = null)
        {
            var h = new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false, AutomaticDecompression = DecompressionMethods.All, UseProxy = proxy != "off" };
            if (proxy != "" && proxy != "off") h.Proxy = new WebProxy(proxy);
            if (port != null) h.ConnectCallback = async (c, t) =>
            {
                var socket = new System.Net.Sockets.Socket(System.Net.Sockets.SocketType.Stream, System.Net.Sockets.ProtocolType.Tcp) { NoDelay = true };
                try { await socket.ConnectAsync(c.DnsEndPoint, t); port(((IPEndPoint)socket.LocalEndPoint!).Port); return new System.Net.Sockets.NetworkStream(socket, true); } catch { socket.Dispose(); throw; }
            };
            return new HttpClient(h) { Timeout = TimeSpan.FromSeconds(35), MaxResponseContentBufferSize = 8 * 1024 * 1024 };
        }
        HttpClient Control(string? candidate = null)
        {
            var h = new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false }; string addr = candidate ?? V("control");
            if (addr.StartsWith("pipe:"))
            {
                var pipe = addr[5..]; Check(Pipes().Contains(pipe), "请刷新页面重新选择管道"); addr = "http://localhost";
                h.ConnectCallback = async (_, t) => { var stream = new NamedPipeClientStream(".", pipe, PipeDirection.InOut, PipeOptions.Asynchronous); try { await stream.ConnectAsync(3000, t); return stream; } catch { stream.Dispose(); throw; } };
            }
            else Check(Uri.TryCreate(addr, UriKind.Absolute, out var u) && u.IsLoopback && u.Scheme == "http" && u.UserInfo == "", "控制器仅支持本机 HTTP 或管道");
            var c = new HttpClient(h) { BaseAddress = new Uri(addr), Timeout = TimeSpan.FromSeconds(5) };
            if (candidate == null && V("secret") != "") c.DefaultRequestHeaders.Authorization = new("Bearer", V("secret")); return c;
        }
        async Task<J> Get(HttpClient c, string path, CancellationToken t) => J.Parse(await c.GetStringAsync(path, t))!;
        if (action is "discover" or "nodes" or "plan")
        {
            var candidates = action == "discover" ? Pipes().Select(s => "pipe:" + s).Concat(new[] { "http://127.0.0.1:9090", "http://127.0.0.1:9097" }) : new[] { V("control") };
            foreach (var endpoint in candidates)
            {
                try
                {
                    using var c = Control(action == "discover" ? endpoint : null);
                    using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    deadline.CancelAfter(TimeSpan.FromSeconds(action == "discover" ? 2 : 7));
                    var cfg = await Get(c, "/configs", deadline.Token);
                    var groups = Discovery.Groups((await Get(c, "/proxies", deadline.Token))["proxies"]!.AsObject());
                    var port = new[] { S(cfg, "mixed-port"), S(cfg, "port") }.FirstOrDefault(x => int.TryParse(x, out var n) && n is > 0 and < 65536);
                    if (action == "discover" && (port == null || !groups.Any(g => g.nodes.Length > 0))) continue;
                    if (action == "plan")
                    {
                        Check(port != null, "未找到 HTTP 或混合端口");
                        var routes = new List<object>(); var cache = new Dictionary<string, Discovery.Group>();
                        foreach (var pid in q["ids"]!.AsArray().Select(x => x!.ToString()).Distinct())
                        {
                            var url = new Uri(S(providers[pid], "url"));
                            if (!cache.TryGetValue(url.Authority, out var route))
                            {
                                route = await Discovery.Match(c, int.Parse(port!), url, groups, ct);
                                cache[url.Authority] = route;
                            }
                            routes.Add(new { id = pid, group = route.name, nodes = Discovery.Expand(route, groups).Select(x => x.node), original = route.now });
                        }
                        await Send(new { routes, port }); return;
                    }
                    if (action == "nodes") groups = groups.Select(g => g with { nodes = Discovery.Expand(g, groups).Select(x => x.node).ToArray() }).ToArray();
                    await Send(new { groups, port, mode = S(cfg, "mode"), control = endpoint, total = groups.SelectMany(g => g.nodes).Distinct().Count() }); return;
                }
                catch (Exception) when (action == "discover" && !ct.IsCancellationRequested) { continue; }
            }
            throw new InvalidDataException("未检测到可用的 Clash / Mihomo 控制器。请启动客户端，或在手动模式中填写本机地址与 Secret。");
        }
        HttpClient Api(J item, string proxy, Action<int>? port = null)
        {
            var c = Client(proxy, port); var key = S(item, "key"); var kind = S(item, "kind");
            if (kind == "anthropic") c.DefaultRequestHeaders.Add("anthropic-version", "2023-06-01");
            if (key != "") { if (kind == "anthropic") c.DefaultRequestHeaders.Add("x-api-key", Decrypt(key)); else c.DefaultRequestHeaders.Authorization = new("Bearer", Decrypt(key)); }
            c.DefaultRequestHeaders.UserAgent.ParseAdd("RouteLab/1.3"); return c;
        }
        if (action is "probe" or "previewProbe")
        {
            Check(p != null && V("model") != "", "请选择供应商和模型");
            using var api = Api(p!, "");
            if (S(p, "url").StartsWith("https://opencode.ai/zen/go/", StringComparison.OrdinalIgnoreCase)) api.DefaultRequestHeaders.Add("x-opencode-session", Guid.NewGuid().ToString("N"));
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct); deadline.CancelAfter(TimeSpan.FromSeconds(25));
            var m = new Metric();
            await m.Measure(api, S(p, "url"), S(p, "kind"), V("model"), 64, "只回答 OK", "", false, () => Task.CompletedTask, deadline.Token, true);
            await Send(new { first = m.first }); return;
        }
        if (action is "models" or "preview")
        {
            Check(p != null, "请先保存供应商"); using var c = Api(p!, ""); var result = await Get(c, S(p, "url") + "/models", ct);
            var arr = (result is JsonArray ? result : result["data"] ?? result["models"])?.AsArray(); Check(arr != null, "无法识别模型列表，请手动添加");
            var models = arr!.Select(x => x is JsonValue ? x.ToString() : S(x, "id")).Where(x => x != "").Distinct().Order().ToArray(); Check(models.Length > 0, "空模型列表，请手动添加");
            if (action == "models") { p!["models"] = JsonSerializer.SerializeToNode(models); Store(); }
            await Send(new { models }); return;
        }
        Volatile.Write(ref active, run);
        Check(action == "run", "操作不存在");
        var targets = q["targets"]!.AsArray(); var nodes = q["nodes"]!.AsArray().Select(x => x!.ToString()).Distinct().ToArray();
        var rounds = q["rounds"]!.GetValue<int>(); var limit = q["limit"]!.GetValue<int>(); var group = V("group"); var use = nodes.Length > 0; var baseline = V("direct") == "true"; Check(use || baseline, "请至少选择一条线路");
        Check(rounds is >= 1 and <= 10 && limit is >= 128 and <= 8192 && targets.Count > 0 && (long)targets.Count * rounds * (nodes.Length + (baseline ? 1 : 0)) <= 5000, "每批最多 5000 次，1–10 轮，每次 128–8192 Token");
        using var controller = use ? Control() : null;
        var proxy = ""; var originals = new Dictionary<string, string>(); var last = new Dictionary<string, string>();
        var paths = new Dictionary<string, Discovery.Step[]>();
        string PathFor(string name) => "/proxies/" + Uri.EscapeDataString(name);
        async Task<string> Current(string name, CancellationToken t) => S(await Get(controller!, PathFor(name), t), "now");
        async Task Switch(string name, string node) { using var r = await controller!.PutAsJsonAsync(PathFor(name), new { name = node }, CancellationToken.None); r.EnsureSuccessStatusCode(); Check(await Current(name, CancellationToken.None) == node, "策略组未成功切换"); }
        if (use)
        {
            Check(int.TryParse(V("port"), out var port) && port is > 0 and < 65536, "请填写本机 HTTP 或混合端口"); proxy = "http://127.0.0.1:" + port;
            var all = Discovery.Groups((await Get(controller!, "/proxies", ct))["proxies"]!.AsObject());
            var root = all.FirstOrDefault(g => g.name == group) ?? throw new InvalidDataException("策略组已变化，请重新检测");
            paths = Discovery.Expand(root, all).Where(x => nodes.Contains(x.node)).ToDictionary(x => x.node, x => x.path);
            Check(paths.Count == nodes.Length, "节点已变化，请重新检测");
            foreach (var name in paths.Values.SelectMany(x => x).Select(x => x.group).Distinct())
            {
                var current = all.First(g => g.name == name).now; Check(current != "", "策略组不可用"); originals[name] = last[name] = current;
            }
            await Send(new { original = string.Join("、", originals.Select(o => o.Key + " → " + o.Value)) });
        }

        var batch = q["batch"]?.GetValue<long>() ?? DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        // 同一批次的对比请求使用固定会话标识，保持上游路由一致。
        var failures = 0;
        var sessionId = Guid.TryParse(V("session"), out var sid) ? sid.ToString("N") : Guid.NewGuid().ToString("N");
        try
        {
            for (int round = 1; round <= rounds; round++) foreach (var target in targets)
                {
                    var item = providers[S(target, "id")]!; var model = S(target, "model"); Check(item != null && model.Length > 0, "供应商或模型不存在");
                    // 每一轮先走不使用系统代理的连接，再随机测试各代理。直连失败不影响代理轮次。
                    IEnumerable<string?> lanes = nodes.OrderBy(_ => Random.Shared.Next());
                    if (baseline) lanes = lanes.Prepend(null);
                    foreach (var lane in lanes)
                    {
                        bool direct = lane == null; var node = lane ?? "本机直连";
                        ct.ThrowIfCancellationRequested(); var name = S(item, "name"); await Send(new { progress = new { name, model, node, round } });
                        if (!direct) foreach (var step in paths[node].Reverse())
                            {
                                Check(await Current(step.group, ct) == last[step.group], "检测到外部切换，已中止");
                                if (last[step.group] != step.select) { last[step.group] = step.select; await Switch(step.group, step.select); }
                            }
                        var metric = new Metric(); var verified = direct && !use; var note = ""; var local = 0;
                        try
                        {
                            using var api = Api(item!, direct ? "off" : proxy, x => local = x); using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct); timeout.CancelAfter(TimeSpan.FromSeconds(direct ? 90 : 150));
                            async Task Verify()
                            {
                                if (!use) return;
                                var conns = (await Get(controller!, "/connections", timeout.Token))["connections"]!.AsArray();
                                if (direct)
                                {
                                    // 透明代理可能接管应用层直连；识别到非直连时不参与基线排名。
                                    var intercepted = conns.FirstOrDefault(x => S(x?["metadata"], "sourcePort") == local.ToString() && S(x?["metadata"], "destinationPort") == new Uri(S(item, "url")).Port.ToString());
                                    verified = intercepted == null || intercepted["chains"] is JsonArray hops && hops.Any(x => x?.ToString() == "DIRECT");
                                    Check(verified, "直连被透明代理接管，已排除该样本"); return;
                                }
                                verified = conns.Any(x => S(x?["metadata"], "sourcePort") == local.ToString() && x?["chains"] is JsonArray chain && chain.Any(y => y?.ToString() == node));
                                Check(verified, "实际连接未经过指定节点，请检查分流规则或策略组");
                            }
                            if (S(item, "url").StartsWith("https://opencode.ai/zen/go/", StringComparison.OrdinalIgnoreCase)) api.DefaultRequestHeaders.Add("x-opencode-session", sessionId);
                            await metric.Measure(api, S(item, "url"), S(item, "kind"), model, limit, V("prompt"), V("effort"), V("usage") == "true", Verify, timeout.Token);
                        }
                        catch (Exception e) when (!ct.IsCancellationRequested) { note = Error(e); }
                        ct.ThrowIfCancellationRequested();
                        var row = new { batch, ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), name, providerId = S(target, "id"), icon = S(item, "icon"), model, node, direct, round, limit, effort = V("effort"), group = direct ? "" : group, verified, note, metric.first, metric.ms, metric.tokens, metric.tps };
                        results.Append(row); await Send(new { row });
                        if (direct && use && note is not ("HTTP 401" or "HTTP 402" or "HTTP 429")) continue;
                        if (note is "HTTP 400" or "HTTP 401" or "HTTP 402" or "HTTP 429" or "HTTP 422") throw new InvalidDataException(note + "，已停止，请检查供应商配置或额度");
                        failures = note == "" ? 0 : failures + 1;
                        if (failures >= 5) throw new InvalidDataException("连续五次失败，已停止以避免无效消耗");
                        if (!verified && metric.ms > 0) throw new InvalidDataException("无法核实实际节点，停止本批以减少消耗");
                    }
                }
        }
        finally
        {
            var warnings = new List<string>();
            foreach (var (name, original) in originals)
            {
                try { var chosen = await Current(name, CancellationToken.None); if (chosen == last[name] && chosen != original) await Switch(name, original); else if (chosen != original) warnings.Add(name + " → " + original); }
                catch { warnings.Add(name + " → " + original); }
            }
            if (warnings.Count > 0) { var warning = "请手动检查策略组，原选择为 " + string.Join("、", warnings); Console.WriteLine(warning); if (!ctx.RequestAborted.IsCancellationRequested) await Send(new { warning }); }
        }
        await Send(new { done = true });
    }
    catch (Exception e)
    {
        if (!ctx.RequestAborted.IsCancellationRequested)
        {
            if (ct.IsCancellationRequested) await Send(new { stopped = true }); else await Send(new { error = Error(e) });
        }
    }
    finally { Volatile.Write(ref active, null); gate.Release(); }
});
await app.StartAsync(); origin = app.Urls.First(); var link = origin + "/#" + token;
Console.WriteLine("RouteLab 已启动。测速期间请保持窗口打开。\n" + link);
if (!args.Contains("--silent")) Process.Start(new ProcessStartInfo(link) { UseShellExecute = true });
await app.WaitForShutdownAsync();
GC.KeepAlive(instance);
