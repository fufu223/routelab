[CmdletBinding()]
param([switch]$BuildOnly, [switch]$NoBuild)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$output = Join-Path $root 'dist'
$exe = Join-Path $output 'RouteLab.exe'
if ($NoBuild -and $BuildOnly) { throw '请只选择一种运行模式。' }
if (!$NoBuild) {
    dotnet publish (Join-Path $root 'src/RouteLab.csproj') -c Release -r win-x64 --self-contained false -p:PublishSingleFile=true -o $output
    if ($LASTEXITCODE -ne 0) { throw '发布失败，请检查 .NET 8 SDK 和构建日志。' }
}
if (!(Test-Path -LiteralPath $exe)) { throw '未找到发布程序，请先运行构建。' }
if (!$BuildOnly) { & $exe }
