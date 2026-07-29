# FeeMatch Ops - Start Script
# Starts all Docker containers for FeeMatch Ops

Write-Host "Starting FeeMatch Ops containers..." -ForegroundColor Green

docker compose up -d

if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ FeeMatch Ops started successfully!" -ForegroundColor Green
    Write-Host "  - PostgreSQL (dev): localhost:5432" -ForegroundColor Cyan
    Write-Host "  - PostgreSQL (test): localhost:5433" -ForegroundColor Cyan
    Write-Host "  - Web application: http://localhost:3000" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Demo credentials:" -ForegroundColor Yellow
    Write-Host "  Email: owner@demo.feematch.in" -ForegroundColor White
    Write-Host "  Password: password123" -ForegroundColor White
} else {
    Write-Host "✗ Failed to start FeeMatch Ops" -ForegroundColor Red
    exit 1
}
