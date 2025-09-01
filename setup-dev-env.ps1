# SVG Editor 开发环境设置脚本 (Windows)

Write-Host "🚀 设置 SVG Editor 开发环境..." -ForegroundColor Green

# 1. 设置 emsdk
Write-Host "📦 设置 Emscripten SDK..." -ForegroundColor Yellow

if (-not (Test-Path "emsdk")) {
    Write-Host "下载 emsdk..." -ForegroundColor Cyan
    git clone https://github.com/emscripten-core/emsdk.git
}

Set-Location emsdk

# 安装最新版本的 emsdk
.\emsdk install latest
.\emsdk activate latest

# 设置环境变量
& .\emsdk_env.ps1

Set-Location ..

# 2. 设置 Clipper2
Write-Host "🔧 设置 Clipper2..." -ForegroundColor Yellow

if (-not (Test-Path "Clipper2")) {
    Write-Host "下载 Clipper2..." -ForegroundColor Cyan
    git clone https://github.com/AngusJohnson/Clipper2.git
}

# 3. 编译 Clipper2 到 WASM
Write-Host "⚙️  编译 Clipper2 到 WASM..." -ForegroundColor Yellow

Set-Location Clipper2/CPP

# 编译基础版本
emcc -O3 -s WASM=1 -s EXPORTED_FUNCTIONS="['_malloc','_free']" `
     -s EXPORTED_RUNTIME_METHODS="['ccall','cwrap']" `
     -I Clipper2Lib/include `
     Clipper2Lib/src/clipper.engine.cpp `
     -o ../../public/clipper2.js

# 编译带偏移功能的版本
emcc -O3 -s WASM=1 -s EXPORTED_FUNCTIONS="['_malloc','_free']" `
     -s EXPORTED_RUNTIME_METHODS="['ccall','cwrap']" `
     -I Clipper2Lib/include `
     Clipper2Lib/src/clipper.engine.cpp `
     Clipper2Lib/src/clipper.offset.cpp `
     -o ../../public/clipper2-offset.js

Set-Location ../..

Write-Host "✅ 开发环境设置完成！" -ForegroundColor Green
Write-Host ""
Write-Host "📝 使用说明：" -ForegroundColor Cyan
Write-Host "1. 每次打开新 PowerShell 时，运行: .\emsdk\emsdk_env.ps1" -ForegroundColor White
Write-Host "2. 修改 Clipper2 代码后，重新运行此脚本编译" -ForegroundColor White
Write-Host "3. 编译产物保存在 public/ 目录中" -ForegroundColor White
