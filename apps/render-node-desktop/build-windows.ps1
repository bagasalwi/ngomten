# Builds the Mokusocial Render installer on a Windows PC: what .github/workflows/render-node.yml
# does on CI. Needs Bun, Rust (rustup, MSVC) and Visual Studio Build Tools with C++; see README.md.
#   powershell -ExecutionPolicy Bypass -File apps\render-node-desktop\build-windows.ps1
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$desktop = "$root\apps\render-node-desktop"
$bin = "$desktop\src-tauri\binaries"
$triple = "x86_64-pc-windows-msvc"
$ffmpegUrl = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n8.1-latest-win64-gpl-8.1.zip"

foreach ($tool in "bun", "cargo") {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool tidak ditemukan. Pasang dulu (lihat README.md), lalu buka PowerShell baru." }
}

Write-Host "1/4 Render node (satu .exe)"
New-Item -ItemType Directory -Force $bin | Out-Null
$node = "$bin\mokusocial-render-node-$triple.exe"
bun build --compile --target=bun-windows-x64 "$root\apps\render-node\src\main.ts" --outfile $node
if ($LASTEXITCODE) { throw "bun build gagal." }

Write-Host "2/4 ffmpeg 8.1 (BtbN GPL: libx264 + libass)"
$ffmpeg = "$bin\mokusocial-ffmpeg-$triple.exe"
if (-not (Test-Path $ffmpeg)) {
  $zip = "$env:TEMP\mokusocial-ffmpeg.zip"
  $dir = "$env:TEMP\mokusocial-ffmpeg"
  Invoke-WebRequest $ffmpegUrl -OutFile $zip
  if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
  Expand-Archive $zip $dir
  Copy-Item (Get-ChildItem $dir -Recurse -Filter ffmpeg.exe | Select-Object -First 1).FullName $ffmpeg
}

Write-Host "3/4 Cek"
& $node --version
& $ffmpeg -hide_banner -version | Select-Object -First 1
if (-not (& $ffmpeg -hide_banner -encoders | Select-String libx264)) { throw "ffmpeg ini tidak punya libx264." }

Write-Host "4/4 Aplikasi + installer (build pertama 10-20 menit)"
Push-Location $desktop
try {
  bunx "@tauri-apps/cli@2" build
  if ($LASTEXITCODE) { throw "tauri build gagal." }
} finally { Pop-Location }

Get-ChildItem "$desktop\src-tauri\target\release\bundle\nsis\*.exe" | ForEach-Object { Write-Host "Installer: $($_.FullName)" }
