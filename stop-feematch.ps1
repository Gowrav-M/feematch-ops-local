# FeeMatch Ops - Stop Script
# Stops all Docker containers for FeeMatch Ops

Write-Host "Stopping FeeMatch Ops containers..." -ForegroundColor Yellow

docker compose down

if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ FeeMatch Ops stopped successfully!" -ForegroundColor Green
} else {
    Write-Host "✗ Failed to stop FeeMatch Ops" -ForegroundColor Red
    exit 1
}
