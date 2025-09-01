# Cleanup redundant files script
Write-Host "Cleaning up redundant files..." -ForegroundColor Yellow

# Files to delete
$filesToDelete = @(
    # Duplicate compilation scripts
    "compile-clipper2.sh",
    "compile-clipper2-offset.sh", 
    "compile-clipper2.ps1",
    
    # Duplicate setup scripts
    "setup-emsdk.sh",
    "setup-emsdk.ps1",
    "setup-clipper2.sh",
    
    # Outdated documentation files
    "PERFORMANCE_MONITORING_README.md",
    "IMPLEMENTATION_SUMMARY.md",
    "FINAL_VERIFICATION.md",
    "IMPLEMENTATION_COMPLETE_GUIDE.md",
    "STAGE0_COMPLETION_REPORT.md",
    "WORKER_TESTING_GUIDE.md",
    "SETUP_GUIDE.md",
    "CLIPPER2_WASM_GUIDE.md",
    "TIMEOUT_DEGRADATION_TEST.md",
    "USAGE_GUIDE.md",
    "PERFORMANCE_MONITORING_GUIDE.md",
    "TESTING_GUIDE.md",
    "PATH_PROCESSING_INTEGRATION_GUIDE.md",
    "PATH_PROCESSING_OPTIMIZATION.md",
    "NON_CLOSED_PATH_TESTING.md",
    "IMPLEMENTATION_REPORT.md",
    
    # Test and example files
    "test-offset.html",
    "demo-stage0.html",
    "mock-boolean-test.js",
    "performance-test.html",
    "panel-integration-example.tsx",
    "canvas-integration-example.tsx",
    "interface-usage-example.tsx",
    
    # Temporary files
    "cleanup-for-release.sh",
    "restore-dev-mode.sh",
    "pnpm-workspace.yaml.template"
)

$deletedCount = 0

foreach ($file in $filesToDelete) {
    if (Test-Path $file) {
        Remove-Item $file -Force
        Write-Host "Deleted: $file" -ForegroundColor Red
        $deletedCount++
    } else {
        Write-Host "File not found: $file" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "Cleanup completed! Deleted $deletedCount files" -ForegroundColor Green
Write-Host ""
Write-Host "Important files kept:" -ForegroundColor Cyan
Write-Host "  - setup-dev-env.ps1 (Main setup script)" -ForegroundColor White
Write-Host "  - setup-dev-env.sh (Linux/macOS setup script)" -ForegroundColor White
Write-Host "  - check-env.ps1 (Environment check script)" -ForegroundColor White
Write-Host "  - check-env.sh (Linux/macOS environment check)" -ForegroundColor White
Write-Host "  - DEVELOPMENT_SETUP.md (Development setup guide)" -ForegroundColor White
Write-Host "  - BRANCH_SWITCHING_GUIDE.md (Branch switching guide)" -ForegroundColor White
Write-Host "  - LIGHTWEIGHT_STRATEGY.md (Lightweight strategy)" -ForegroundColor White
