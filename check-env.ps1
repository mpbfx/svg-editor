# 检查开发环境是否完整
Write-Host "🔍 检查开发环境..." -ForegroundColor Yellow

$missing = @()

# 检查 emsdk
if (-not (Test-Path "emsdk/upstream/emscripten")) {
    $missing += "emsdk/upstream/emscripten"
}

# 检查 Clipper2
if (-not (Test-Path "Clipper2/CPP/Examples")) {
    $missing += "Clipper2/CPP/Examples"
}

# 检查编译产物
if (-not (Test-Path "public/clipper2.js")) {
    $missing += "public/clipper2.js (编译产物)"
}

if (-not (Test-Path "public/clipper2-offset.js")) {
    $missing += "public/clipper2-offset.js (编译产物)"
}

if ($missing.Count -gt 0) {
    Write-Host "❌ 缺少以下组件：" -ForegroundColor Red
    $missing | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
    Write-Host ""
    Write-Host "🛠️  运行设置脚本：" -ForegroundColor Yellow
    Write-Host "  .\setup-dev-env.ps1" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "📖 详细说明请查看：BRANCH_SWITCHING_GUIDE.md" -ForegroundColor Gray
} else {
    Write-Host "✅ 开发环境完整！" -ForegroundColor Green
    Write-Host "🚀 可以开始开发了：" -ForegroundColor Cyan
    Write-Host "  npm run dev" -ForegroundColor White
}
