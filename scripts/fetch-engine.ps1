param(
    [string]$Url = "https://download.mozilla.org/?product=firefox-esr-latest-ssl&os=win64&lang=zh-CN"
)

# 下载 Firefox ESR 安装包 → 校验 SHA256（对照 Mozilla 官方 SHA256SUMS）→ 解包成便携引擎到 engine\firefox-esr
# 只有校验通过的安装包才会被解包。

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $root ".cache"
$engineRoot = Join-Path $root "engine"
$dest = Join-Path $engineRoot "firefox-esr"
$exe = Join-Path $cache "firefox-esr-setup.exe"
$curl = Join-Path $env:SystemRoot "System32\curl.exe"

New-Item -ItemType Directory -Path $cache -Force | Out-Null
New-Item -ItemType Directory -Path $engineRoot -Force | Out-Null

if ((Test-Path -LiteralPath (Join-Path $dest "core\firefox.exe")) -or (Test-Path -LiteralPath (Join-Path $dest "firefox.exe"))) {
    Write-Host "引擎已就绪: $dest"
    exit 0
}

if (-not (Test-Path -LiteralPath $curl)) {
    Write-Host "[!] 找不到系统 curl.exe，无法自动下载。请手动安装 Firefox ESR 或把便携版解包到 $dest"
    exit 1
}

function Get-Sha256([string]$path) {
    return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
}

# 1. 解析出实际版本号（product 地址会 302 到带版本号的路径）
$ver = ""
try {
    $effective = (& $curl -sIL -m 30 -o NUL -w "%{url_effective}" $Url | Out-String).Trim()
    if ($effective -match "/releases/([^/]+)/") { $ver = $Matches[1] }
} catch { }
if (-not $ver) {
    Write-Host "[!] 无法从下载地址解析版本号，已中止。"
    Write-Host "    请用 -Url 指定带版本号的安装包地址，例如："
    Write-Host "    https://download-installer.cdn.mozilla.net/pub/firefox/releases/153.9.0esr/win64/zh-CN/Firefox%20Setup%20153.9.0esr.exe"
    exit 1
}
Write-Host "目标版本: $ver"

# 2. 取官方 SHA256SUMS，找出 win64/zh-CN 安装包对应的哈希
$sumsUrl = "https://download-installer.cdn.mozilla.net/pub/firefox/releases/$ver/SHA256SUMS"
$sumsFile = Join-Path $cache "SHA256SUMS-$ver"
& $curl -sL -m 60 --retry 3 --retry-delay 2 -o $sumsFile $sumsUrl
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $sumsFile)) {
    Write-Host "[!] 无法获取官方校验清单: $sumsUrl"
    exit 1
}
$expected = ""
foreach ($line in (Get-Content -LiteralPath $sumsFile)) {
    if ($line -match "^([0-9a-fA-F]{64})\s+\*?(.*win64/zh-CN/Firefox Setup[^/]*\.exe)$") {
        $expected = $Matches[1].ToLowerInvariant()
        break
    }
}
if (-not $expected) {
    Write-Host "[!] 校验清单里没找到 win64/zh-CN 安装包的哈希，已中止。"
    exit 1
}
Write-Host "官方哈希: $expected"

# 3. 下载（已有缓存则先校验，不匹配就删掉重下）
if (Test-Path -LiteralPath $exe) {
    if ((Get-Sha256 $exe) -eq $expected) {
        Write-Host "已有缓存安装包且哈希一致，跳过下载。"
    } else {
        Write-Host "缓存安装包哈希不匹配，重新下载。"
        Remove-Item -LiteralPath $exe -Force
    }
}
if (-not (Test-Path -LiteralPath $exe)) {
    Write-Host "下载 Firefox ESR 安装包 ..."
    & $curl -L -C - --retry 5 --retry-delay 3 --retry-all-errors -o $exe $Url
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $exe)) {
        Write-Host "[!] 下载失败。可换网络后重试。"
        exit 1
    }
}

# 4. 校验，不通过绝不继续
$actual = Get-Sha256 $exe
if ($actual -ne $expected) {
    Write-Host "[!] SHA256 校验失败，安装包已删除。" -ForegroundColor Red
    Write-Host "    期望: $expected"
    Write-Host "    实际: $actual"
    Remove-Item -LiteralPath $exe -Force -ErrorAction SilentlyContinue
    exit 1
}
Write-Host "SHA256 校验通过。"

# 5. 解包：优先 7z，其次 bsdtar，最后静默安装
$tmp = Join-Path $cache "extract"
if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
New-Item -ItemType Directory -Path $tmp -Force | Out-Null

$sevenZip = @(
    (Join-Path ${env:ProgramFiles} "7-Zip\7z.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "7-Zip\7z.exe"),
    "7z.exe"
) | Where-Object { $_ -and (Get-Command $_ -ErrorAction SilentlyContinue) } | Select-Object -First 1

if ($sevenZip) {
    & $sevenZip x -y "-o$tmp" $exe | Out-Null
}
if (-not (Test-Path -LiteralPath (Join-Path $tmp "core\firefox.exe"))) {
    $tar = Join-Path $env:SystemRoot "System32\tar.exe"
    if (Test-Path -LiteralPath $tar) {
        try { & $tar -xf $exe -C $tmp 2>$null } catch { }
    }
}

if (Test-Path -LiteralPath (Join-Path $tmp "core\firefox.exe")) {
    Move-Item -LiteralPath (Join-Path $tmp "core") -Destination $dest -Force
} elseif (Test-Path -LiteralPath (Join-Path $tmp "firefox.exe")) {
    Move-Item -LiteralPath $tmp -Destination $dest -Force
} else {
    Write-Host "解包失败，改用静默安装到 engine 目录 ..."
    & $exe /S "/InstallDirectoryPath=$dest" /TaskbarShortcut=false /DesktopShortcut=false /StartMenuShortcut=false /MaintenanceService=false /PreventRebootRequired=true | Out-Null
    Start-Sleep -Seconds 15
}

$ff = Join-Path $dest "core\firefox.exe"
if (-not (Test-Path -LiteralPath $ff)) { $ff = Join-Path $dest "firefox.exe" }
if (Test-Path -LiteralPath $ff) {
    $got = (Get-Item -LiteralPath $ff).VersionInfo.ProductVersion
    Write-Host "完成: $ff ($got)"
    exit 0
} else {
    Write-Host "[!] 自动准备失败，请手动安装 Firefox ESR 后重试。"
    exit 1
}
