param(
    [ValidateSet("standard", "private", "compat", "verify")]
    [string]$Mode = "standard",
    [string]$Identity = "default"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

function Find-Firefox {
    $candidates = @(
        (Join-Path $root "engine\firefox-esr\core\firefox.exe"),
        (Join-Path $root "engine\firefox-esr\firefox.exe"),
        "$env:ProgramFiles\Mozilla Firefox\firefox.exe",
        "${env:ProgramFiles(x86)}\Mozilla Firefox\firefox.exe",
        "$env:LOCALAPPDATA\Mozilla Firefox\firefox.exe"
    )
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c) { return $c }
    }
    $keys = @(
        "HKLM:\SOFTWARE\Mozilla\Mozilla Firefox",
        "HKLM:\SOFTWARE\WOW6432Node\Mozilla\Mozilla Firefox",
        "HKCU:\SOFTWARE\Mozilla\Mozilla Firefox"
    )
    foreach ($k in $keys) {
        try {
            $item = Get-ItemProperty -Path $k -ErrorAction Stop
            if ($item.CurrentVersion) {
                $p = (Get-ItemProperty -Path "$k\$($item.CurrentVersion)\Main" -ErrorAction SilentlyContinue).PathToExe
                if ($p -and (Test-Path -LiteralPath $p)) { return $p }
            }
        } catch { }
    }
    return $null
}

$ff = Find-Firefox
if (-not $ff) {
    Write-Host "[!] 没有找到 Firefox。" -ForegroundColor Yellow
    Write-Host "    先运行: powershell -ExecutionPolicy Bypass -File scripts\fetch-engine.ps1" -ForegroundColor Yellow
    Write-Host "    或者自行安装 Firefox 后再运行本脚本。"
    exit 1
}

$ver = ""
try { $ver = (Get-Item -LiteralPath $ff).VersionInfo.ProductVersion } catch { }
if (-not $ver) { $ver = "unknown" }

$isCompat = ($Mode -eq "compat")
$safeId = ($Identity -replace '[^A-Za-z0-9_-]', '_')
$baseName = if ($safeId -eq "default" -or -not $safeId) { "profile" } else { "profile-" + $safeId }
$profileName = if ($isCompat) { $baseName + "-compat" } else { $baseName }
$prof = Join-Path $root ("runtime\" + $profileName)
if (-not (Test-Path -LiteralPath $prof)) {
    New-Item -ItemType Directory -Path $prof -Force | Out-Null
}

$verFile = Join-Path $prof ".engine-version"
$prevVer = ""
if (Test-Path -LiteralPath $verFile) {
    try { $prevVer = (Get-Content -LiteralPath $verFile -Raw).Trim() } catch { }
}
if ($prevVer -and $prevVer -ne $ver) {
    $bak = $prof + ".old-" + (Get-Date -Format "yyyyMMdd-HHmmss")
    try {
        Move-Item -LiteralPath $prof -Destination $bak -Force -ErrorAction Stop
        New-Item -ItemType Directory -Path $prof -Force | Out-Null
        Write-Host "引擎版本变化（$prevVer -> $ver），旧 profile 已归档：$bak"
    } catch {
        Write-Host "[!] 引擎版本变化，但旧 profile 正在被占用。请先关闭浏览器窗口，再重新双击 start.cmd。" -ForegroundColor Yellow
        exit 1
    }
}

$fresh = -not (Test-Path -LiteralPath (Join-Path $prof ".first-run-done"))

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$base = Join-Path $root "profile\user.js"
$out = Join-Path $prof "user.js"
$content = [System.IO.File]::ReadAllText($base, [System.Text.Encoding]::UTF8)
if ($isCompat) {
    $over = Join-Path $root "profile\compat-overrides.js"
    $content = $content + "`n" + [System.IO.File]::ReadAllText($over, [System.Text.Encoding]::UTF8)
}
[System.IO.File]::WriteAllText($out, $content, $utf8NoBom)

$chromeSrc = Join-Path $root "profile\chrome"
$chromeDst = Join-Path $prof "chrome"
if ((Test-Path -LiteralPath $chromeSrc) -and (-not (Test-Path -LiteralPath $chromeDst))) {
    Copy-Item -LiteralPath $chromeSrc -Destination $chromeDst -Recurse -Force
}

$extSrc = Join-Path $root "extension.xpi"
$extDirSrc = Join-Path $root "extension"
$needBuild = -not (Test-Path -LiteralPath $extSrc)
if (-not $needBuild -and (Test-Path -LiteralPath $extDirSrc)) {
    $xpiTime = (Get-Item -LiteralPath $extSrc).LastWriteTimeUtc
    $newer = Get-ChildItem -LiteralPath $extDirSrc -Recurse -File | Where-Object { $_.LastWriteTimeUtc -gt $xpiTime } | Select-Object -First 1
    if ($newer) { $needBuild = $true }
}
if ($needBuild) {
    $builder = Join-Path $root "scripts\build-xpi.ps1"
    if (Test-Path -LiteralPath $builder) {
        try { & $builder -Out $extSrc | Out-Null } catch { Write-Host "[!] 扩展打包失败：$($_.Exception.Message)" -ForegroundColor Yellow }
    }
}
if (Test-Path -LiteralPath $extSrc) {
    $extDir = Join-Path $prof "extensions"
    if (-not (Test-Path -LiteralPath $extDir)) {
        New-Item -ItemType Directory -Path $extDir -Force | Out-Null
    }
    $extDst = Join-Path $extDir "homogenize@privacy-browser.local.xpi"
    $needCopy = $true
    if (Test-Path -LiteralPath $extDst) {
        if ((Get-Item -LiteralPath $extDst).Length -eq (Get-Item -LiteralPath $extSrc).Length) { $needCopy = $false }
    }
    if ($needCopy) {
        try {
            Copy-Item -LiteralPath $extSrc -Destination $extDst -Force -ErrorAction Stop
        } catch {
            Write-Host "[!] 扩展包正被占用（浏览器已在运行），下次启动时会自动更新。" -ForegroundColor Yellow
        }
    }
}

$env:MOZ_CRASHREPORTER_DISABLE = "1"
$argList = @("-profile", "`"$prof`"")
if ($Mode -eq "private") { $argList += "-private-window" }
if ($Mode -eq "verify" -or ($fresh -and $Mode -ne "private")) {
    $verify = Join-Path $root "verify\index.html"
    $uri = ([System.Uri]$verify).AbsoluteUri
    $argList += "-url"
    $argList += "`"$uri`""
}

Write-Host "引擎 : $ff  ($ver)"
Write-Host "配置 : $prof  ($Mode / $Identity)"
Start-Process -FilePath $ff -ArgumentList $argList
New-Item -ItemType File -Path (Join-Path $prof ".first-run-done") -Force | Out-Null
Set-Content -LiteralPath $verFile -Value $ver -Encoding ASCII
