# 模型测速台 · RouteLab

![平台](https://img.shields.io/badge/platform-Windows%20x64-0078D6)
![.NET](https://img.shields.io/badge/.NET-8.0-512BD4)
![版本](https://img.shields.io/badge/version-1.3.0-2275E0)
![代理](https://img.shields.io/badge/proxy-Clash%20%2F%20Mihomo-17856B)

RouteLab 在 Windows 上对比同一个模型经不同线路生成回复的速度。选好供应商和模型，测速台会找出 API 域名实际使用的策略组，把本机直连和各个可切换代理放进同一张榜单。你可以看到哪条线路最先返回内容、哪条持续输出更快，以及最快代理比直连快多少。

![测速台展示本机直连、最快代理、节点排名和请求明细，使用模拟数据](docs/images/bench.png)

## 功能特性

### 供应商与模型

- 从 OpenCode Go、OpenAI、Anthropic 或 DeepSeek 模板开始，也可以填入兼容的中转站地址。供应商图标可单独选择。
- 在编辑窗口读取模型后，可以搜索、添加或移除条目，点「保存」后生效。接口不提供模型列表时，可手动添加模型 ID。
- 每个模型都能单独测试连通性。短请求收到首段后结束，显示耗时，不纳入节点排名。

### 直连与代理

- 「全节点」在每次测速前重新检测本机 Clash / Mihomo，按域名匹配策略组，展开嵌套手动组并去重。确认窗口列出实际线路数、请求数和输出预算。
- 「手动选择」适合复测。可以只选直连，也可以勾选几条候选线路，比较多轮表现。
- 每轮先测直连，再按随机顺序逐个测试代理。正常结束或点击「停止并恢复」时，程序会尝试恢复原来的策略组选择。

### 排名与历史

- 「速度之王」按有效样本的输出速度中位数评选，直连也能夺冠。首段耗时反映等待时间，P10 帮助判断较慢时的表现。
- 按批次、供应商和模型回看结果。请求明细可单独筛选直连、代理或异常记录，支持按批次导出 CSV。
- 自动清理超过七天的测速记录。程序关闭期间过期的记录会在下次启动时清理。

## 界面预览

| 供应商编辑 | 请求明细 |
| --- | --- |
| <img src="docs/images/supplier.png" width="420" alt="选择供应商图标和测试单个模型"> | <img src="docs/images/records.png" width="420" alt="按线路查看每次请求的速度和首段耗时"> |

截图使用模拟数据。指标计算、线路核验和常见错误见[使用指南](docs/guide.md)。

## 环境要求

- Windows 10 / 11 x64，使用本机浏览器打开测速台。
- 从源码构建需要 [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)。仅运行发布文件需要 .NET 8 Desktop Runtime 和 ASP.NET Core 8 Runtime。
- 测试代理节点需要本机可用的 Clash / Mihomo 控制器，例如 Clash Verge。仅测直连时无需启动代理客户端。

## 快速开始

```powershell
git clone https://github.com/fufu223/routelab.git
cd routelab
.\scripts\routelab.ps1
```

启动脚本会发布当前源码，运行 `dist\RouteLab.exe` 并打开默认浏览器。使用期间保持控制台打开，同一时间只运行一个实例。

| 命令 | 用途 |
| --- | --- |
| `.\scripts\routelab.ps1` | 构建并启动 |
| `.\scripts\routelab.ps1 -BuildOnly` | 只生成 Windows x64 单文件程序 |
| `.\scripts\routelab.ps1 -NoBuild` | 直接启动已有发布文件 |

首次使用时，在「供应商」中填入 API 根地址和密钥，读取模型并保存。回到测速台勾选一个模型，先跑一轮全节点，再用相同提示词复测直连和排名靠前的两三条线路。

> [!IMPORTANT]
> 连通性测试和正式测速都会向供应商发送真实推理请求，可能产生费用。以 20 个代理和 1 条直连为例，2 个模型各测 3 轮，共需 126 次请求。切换策略组会影响共用该组的其他程序。直连会忽略系统 HTTP 代理，仍可能受 TUN 或 VPN 影响。

## 目录结构

| 路径 | 用途 |
| --- | --- |
| `src/Program.cs` | 本机服务入口、供应商配置和测速流程 |
| `src/Network/` | 策略组展开、线路发现与域名匹配 |
| `src/Benchmark/` | 流式响应解析、首段计时与吞吐量计算 |
| `src/Storage/` | 记录写入和七天滚动清理 |
| `src/Web/` | 页面、样式、图标、供应商管理、线路选择与报表，构建时嵌入程序 |
| [scripts/routelab.ps1](scripts/routelab.ps1) | 构建与启动入口 |
| [docs/](docs/) | 使用指南和界面预览 |
| `dist/` | 本机构建产物，不纳入版本库 |

## 本地数据

程序仅监听本机回环地址。浏览器启动链接含临时访问凭据，请勿转发。配置和测速历史保存在 `%LOCALAPPDATA%\RouteLab`，移动项目目录不会改变数据位置。

| 文件 | 内容 |
| --- | --- |
| `providers.json` | 供应商地址、图标和模型列表。API 密钥通过当前 Windows 账户的 DPAPI 加密。 |
| `results.jsonl` | 最近七天的节点、模型、时间与性能指标。不保存提示词和回复正文。 |

CSV 导出文件由用户自行管理，分享前请检查其中的供应商名称和节点信息。
