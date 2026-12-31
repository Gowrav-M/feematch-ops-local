# FeeMatch Ops - Start Script
# Starts all Docker containers for FeeMatch Ops

Write-Host "Starting FeeMatch Ops containers..." -ForegroundColor Green

Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath .env)) {
    node scripts/init-local-env.mjs
    if ($LASTEXITCODE -ne 0) { exit 1 }
}
docker compose up -d

if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ FeeMatch Ops containers started. The first build may take several minutes." -ForegroundColor Green
    Write-Host "  - PostgreSQL (dev): localhost:5432" -ForegroundColor Cyan
    Write-Host "  - PostgreSQL (test): localhost:5433" -ForegroundColor Cyan
    Write-Host "  - Web application: http://localhost:3000" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "See README.md to seed optional demo accounts." -ForegroundColor Yellow
} else {
    Write-Host "✗ Failed to start FeeMatch Ops" -ForegroundColor Red
    exit 1
}
