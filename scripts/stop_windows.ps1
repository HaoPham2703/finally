$ErrorActionPreference = "Stop"

Write-Host "🛑 Stopping FinAlly..." -ForegroundColor Cyan
docker stop finally 2>$null
docker rm finally 2>$null
Write-Host "✅ FinAlly stopped (data preserved in volume)" -ForegroundColor Green
