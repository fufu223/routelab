using System.Text.Json;

/// <summary>按请求完成时间保留最近七天的记录。清理和写入共用锁，以免覆盖新结果。</summary>
sealed class ResultStore(string path)
{
    private readonly object sync = new();
    internal string[] Prune()
    {
        lock (sync)
        {
            if (!File.Exists(path)) return [];
            var cutoff = DateTimeOffset.UtcNow.AddDays(-7).ToUnixTimeMilliseconds();
            var keep = new List<string>();
            var dirty = false;
            foreach (var line in File.ReadLines(path))
            {
                try
                {
                    using var doc = JsonDocument.Parse(line);
                    if (doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty("ts", out var stamp) && stamp.ValueKind == JsonValueKind.Number && stamp.TryGetInt64(out var ts) && ts >= cutoff)
                    {
                        keep.Add(line);
                        continue;
                    }
                }
                catch (JsonException) { /* 中断写入产生的残缺行不能用于测速。 */ }
                dirty = true;
            }
            if (dirty)
            {
                File.WriteAllLines(path + ".tmp", keep);
                File.Move(path + ".tmp", path, true);
            }
            return keep.ToArray();
        }
    }
    internal void Append(object row) { lock (sync) File.AppendAllText(path, JsonSerializer.Serialize(row) + "\n"); }
    internal void Clear() { lock (sync) File.WriteAllText(path, ""); }
    internal async Task Maintain(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        try
        {
            while (await timer.WaitForNextTickAsync(ct))
            {
                try { Prune(); }
                catch (IOException) { Console.WriteLine("历史记录暂时被占用，稍后重试清理。"); }
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
    }
}
