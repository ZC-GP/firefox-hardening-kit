param(
    [string]$Out = ""
)

# 把 extension/ 目录打包成未签名 XPI（本质是 zip）。
# 条目名固定用正斜杠、时间戳固定，保证同样的源码产出同样的字节。

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root "extension"
if (-not $Out) { $Out = Join-Path $root "extension.xpi" }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

if (Test-Path -LiteralPath $Out) { Remove-Item -LiteralPath $Out -Force }
$files = Get-ChildItem -LiteralPath $src -Recurse -File | Sort-Object FullName
$zip = [System.IO.Compression.ZipFile]::Open($Out, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($f in $files) {
        $rel = $f.FullName.Substring($src.Length + 1).Replace('\', '/')
        $entry = $zip.CreateEntry($rel, [System.IO.Compression.CompressionLevel]::Optimal)
        $entry.LastWriteTime = [DateTimeOffset]::new(2020, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
        $es = $entry.Open()
        try {
            $bytes = [System.IO.File]::ReadAllBytes($f.FullName)
            $es.Write($bytes, 0, $bytes.Length)
        } finally { $es.Dispose() }
    }
} finally { $zip.Dispose() }
Write-Host ("已打包: " + $Out + " (" + (Get-Item -LiteralPath $Out).Length + " 字节, " + $files.Count + " 个文件)")
