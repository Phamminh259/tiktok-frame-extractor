# Cài đặt lần đầu trên Windows 11. Chạy: powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

function Need($cmd, $hint) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { Write-Host "[THIẾU] $cmd -> $hint" -ForegroundColor Red; return $false }
  Write-Host "[OK] $cmd" -ForegroundColor Green; return $true
}
$ok = (Need "python" "winget install Python.Python.3.12") -and (Need "node" "winget install OpenJS.NodeJS.LTS") -and (Need "ffmpeg" "winget install Gyan.FFmpeg")
if (-not $ok) { Write-Host "Cài các công cụ còn thiếu, ĐÓNG và MỞ LẠI VS Code rồi chạy lại script." -ForegroundColor Yellow; exit 1 }

Write-Host "`n== Backend ==" -ForegroundColor Cyan
Set-Location "$root\backend"
if (-not (Test-Path ".venv")) { python -m venv .venv }
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (-not (Test-Path ".env")) { Copy-Item .env.example .env; Write-Host "Đã tạo backend\.env (điền GEMINI_API_KEY hoặc nhập trong trang Cài đặt)" }

Write-Host "`n== Frontend ==" -ForegroundColor Cyan
Set-Location "$root\frontend"
npm install
if (-not (Test-Path ".env.local")) { Copy-Item .env.example .env.local }

Write-Host "`nHoàn tất! Trong VS Code: Terminal > Run Task > 'Chạy toàn bộ ứng dụng', rồi mở http://localhost:3000" -ForegroundColor Green
