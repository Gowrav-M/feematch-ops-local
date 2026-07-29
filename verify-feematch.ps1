# FeeMatch Ops - Verify Script
# Checks the status of all Docker containers and performs health checks

Write-Host "Verifying FeeMatch Ops status..." -ForegroundColor Cyan

# Check container status
Write-Host ""
Write-Host "Container Status:" -ForegroundColor Yellow
docker compose ps

# Check web application
Write-Host ""
Write-Host "Web Application Health Check:" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3000" -UseBasicParsing -TimeoutSec 5
    if ($response.StatusCode -eq 200) {
        Write-Host "✓ Web application responding (HTTP 200)" -ForegroundColor Green
    } else {
        Write-Host "✗ Web application returned HTTP $($response.StatusCode)" -ForegroundColor Red
    }
} catch {
    Write-Host "✗ Web application not responding" -ForegroundColor Red
}

# Check PostgreSQL
Write-Host ""
Write-Host "PostgreSQL Health Check:" -ForegroundColor Yellow
try {
    $response = docker compose exec -T postgres psql -U postgres -c "SELECT 1;" 2>&1
    if ($LASTEXITCODE -eq 0) {
        Write-Host "✓ PostgreSQL responding" -ForegroundColor Green
    } else {
        Write-Host "✗ PostgreSQL not responding" -ForegroundColor Red
    }
} catch {
    Write-Host "✗ PostgreSQL health check failed" -ForegroundColor Red
}

# Display demo credentials
Write-Host ""
Write-Host "Demo Credentials:" -ForegroundColor Yellow
Write-Host "  Email: owner@demo.feematch.in" -ForegroundColor White
Write-Host "  Password: password123" -ForegroundColor White

Write-Host ""
Write-Host "Verification complete!" -ForegroundColor Green
