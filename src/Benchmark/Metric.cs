using System.Diagnostics;
using System.Text.Json.Nodes;

/// <summary>以客户端收到首段模型内容至服务端结束事件的间隔计算吞吐量。</summary>
class Metric
{
    public long? first, ms;
    public int? tokens;
    public double? tps;
    public async Task Measure(HttpClient api, string url, string kind, string model, int limit, string prompt, string effort, bool usage, Func<Task> verify, CancellationToken ct, bool probe = false)
    {
        var responses = kind == "responses"; var claude = kind == "anthropic";
        var path = responses ? "/responses" : claude ? "/messages" : "/chat/completions";
        var body = new JsonObject { { "model", model }, { "stream", true }, { responses ? "max_output_tokens" : claude || kind == "chat" ? "max_tokens" : "max_completion_tokens", limit } };
        if (responses) body["input"] = prompt;
        else body["messages"] = new JsonArray(new JsonObject { { "role", "user" }, { "content", prompt } });
        if (!responses && !claude && usage) body["stream_options"] = new JsonObject { { "include_usage", true } };
        if (effort != "" && !claude) { if (responses) body["reasoning"] = new JsonObject { { "effort", effort } }; else body["reasoning_effort"] = effort; }
        using var request = new HttpRequestMessage(HttpMethod.Post, url + path) { Content = JsonContent.Create(body) };
        request.Headers.Accept.ParseAdd("text/event-stream");
        var clock = Stopwatch.StartNew();
        using var response = await api.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        response.EnsureSuccessStatusCode();
        using var reader = new StreamReader(await response.Content.ReadAsStreamAsync(ct));
        // 核验与读取并行，避免控制器查询耗时计入首字延迟。
        var check = verify(); bool done = false; long end = 0; var chunks = 0;
        try
        {
            while (await reader.ReadLineAsync(ct) is string line)
            {
                if (!line.StartsWith("data:")) continue; var data = line[5..].Trim(); if (data == "") continue;
                var now = clock.ElapsedMilliseconds;
                if (data == "[DONE]") { done = true; end = now; break; }
                var j = JsonNode.Parse(data)!; var type = j["type"]?.ToString() ?? "";
                if (j["error"] != null || type is "error" or "response.failed") throw new InvalidDataException("供应商返回流式错误");
                var u = j["usage"] ?? j["response"]?["usage"];
                if (int.TryParse((u?["completion_tokens"] ?? u?["output_tokens"])?.ToString(), out var count)) tokens = count;
                var d = j["choices"] is JsonArray a && a.Count > 0 ? a[0]?["delta"] : null;
                bool has = responses ? type.EndsWith(".delta") && !string.IsNullOrEmpty(j["delta"]?.ToString()) : claude ? type == "content_block_delta" && new[] { "text", "thinking", "partial_json" }.Any(k => !string.IsNullOrEmpty(j["delta"]?[k]?.ToString())) : new[] { "content", "reasoning_content", "reasoning", "tool_calls" }.Any(k => !string.IsNullOrEmpty(d?[k]?.ToString()));
                if (has) { first ??= now; chunks++; if (probe) return; }
                if (type is "response.completed" or "response.incomplete" or "message_stop") { done = true; end = now; break; }
            }
        }
        finally { ms = clock.ElapsedMilliseconds; await check; }
        if (!done || first == null) throw new InvalidDataException("缺少完整 SSE 输出或结束事件");
        if (tokens is not > 0) throw new InvalidDataException("缺少输出用量，无法计速");
        if (chunks < 2 || end - first < 100) throw new InvalidDataException("流式数据过短或被缓冲");
        tps = Math.Round(1000.0 * tokens.Value / (end - first.Value), 1);
    }
}
