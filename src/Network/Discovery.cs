using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json.Nodes;

/// <summary>仅通过本机控制器读取节点。探测线路时不发送供应商密钥、提示词或推理请求。</summary>
internal static class Discovery
{
    internal sealed record Group(string name, string now, string[] nodes, string[] all);
    internal sealed record Step(string group, string select);
    internal sealed record Candidate(string node, Step[] path);
    internal static Group[] Groups(JsonObject all)
    {
        bool Eligible(string name) => all[name] is JsonObject item && item["all"] == null &&
            item["type"]?.ToString().ToLowerInvariant() is not (null or "reject" or "rejectdrop" or "direct" or "pass" or "passrule" or "compatible" or "dns" or "block");
        return all.Where(x => x.Value?["type"]?.ToString() == "Selector" && x.Value["all"] is JsonArray)
            .Select(x => new Group(x.Key, x.Value!["now"]?.ToString() ?? "", x.Value["all"]!.AsArray()
                .Select(v => v!.ToString()).Where(Eligible).Distinct().ToArray(), x.Value["all"]!.AsArray().Select(v => v!.ToString()).ToArray())).ToArray();
    }
    /// <summary>按最短切换路径去重，处理手动组的嵌套和循环引用。</summary>
    internal static Candidate[] Expand(Group root, Group[] groups)
    {
        var map = groups.ToDictionary(g => g.name);
        var pending = new Queue<(Group group, Step[] path)>(); pending.Enqueue((root, []));
        var seen = new HashSet<string> { root.name }; var found = new Dictionary<string, Candidate>();
        while (pending.TryDequeue(out var entry))
        {
            var (g, prefix) = entry;
            foreach (var name in g.nodes) found.TryAdd(name, new(name, [.. prefix, new(g.name, name)]));
            foreach (var child in g.all) if (map.TryGetValue(child, out var sub) && seen.Add(child)) pending.Enqueue((sub, [.. prefix, new(g.name, child)]));
        }
        return found.Values.ToArray();
    }
    internal static async Task<Group> Match(HttpClient control, int port, Uri url, Group[] groups, CancellationToken ct)
    {
        if (url.IsLoopback) throw new InvalidDataException("本地中转的上游由中转程序决定，请在手动选择中仅勾选直连，或填写远端 API 地址。");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(9)); var t = timeout.Token;
        using var socket = new TcpClient(); await socket.ConnectAsync(IPAddress.Loopback, port, t);
        var local = ((IPEndPoint)socket.Client.LocalEndPoint!).Port.ToString();
        using var stream = socket.GetStream(); var host = $"{url.IdnHost}:{url.Port}";
        await stream.WriteAsync(Encoding.ASCII.GetBytes($"CONNECT {host} HTTP/1.1\r\nHost: {host}\r\n\r\n"), t);
        using var reader = new StreamReader(stream); var status = await reader.ReadLineAsync(t);
        if (status?.Contains(" 200 ") != true) throw new InvalidDataException("本地代理拒绝建立连接，请检查混合端口与认证要求。");
        // 完成 TLS 握手以触发依赖域名嗅探的规则，不请求任何 HTTP 资源。
        while (await reader.ReadLineAsync(t) is { Length: > 0 }) { }
        using var tls = new System.Net.Security.SslStream(stream, true);
        await tls.AuthenticateAsClientAsync(new System.Net.Security.SslClientAuthenticationOptions { TargetHost = url.IdnHost }, t);
        for (int i = 0; i < 8; i++)
        {
            var conns = JsonNode.Parse(await control.GetStringAsync("/connections", t))?["connections"]?.AsArray();
            var match = conns?.FirstOrDefault(x => x?["metadata"]?["sourcePort"]?.ToString() == local && x["metadata"]?["destinationPort"]?.ToString() == url.Port.ToString());
            if (match?["chains"] is JsonArray chain)
            {
                var names = chain.Select(x => x!.ToString()).ToHashSet();
                var result = groups.Where(g => names.Contains(g.name) && g.now != "" && Expand(g, groups).Length > 0).OrderByDescending(g => Expand(g, groups).Length).FirstOrDefault();
                return result ?? throw new InvalidDataException($"{url.Host} 未经过可手动切换的节点组，请检查分流规则。未发起测速。");
            }
            await Task.Delay(150, t);
        }
        throw new InvalidDataException($"无法确认 {url.Host} 的出口，请检查代理或改用手动模式。");
    }
}
