$ErrorActionPreference = "Stop"

$ProjectDir = Split-Path -Parent $PSScriptRoot

Write-Host "🔨 Building Docker image..." -ForegroundColor Cyan
docker build -t finally $ProjectDir

Write-Host "🚀 Starting FinAlly..." -ForegroundColor Cyan
docker run -d `
  --name finally `
  -p 8000:8000 `
  --env-file "$ProjectDir\.env" `
  -v finally-db:/app/db `
  finally

Write-Host ""
Write-Host "✅ FinAlly is running at http://localhost:8000" -ForegroundColor Green
Write-Host "📊 Open http://localhost:8000 in your browser"
Write-Host ""
Write-Host "To stop: .\scripts\stop_windows.ps1" -ForegroundColor Yellow
