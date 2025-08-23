Write-Host "🚀 开始编译 Clipper2 WASM..."

# 检查 emcc 是否可用
if (-not (Get-Command emcc -ErrorAction SilentlyContinue)) {
    Write-Error "❌ 错误：找不到 emcc 命令，请先运行 emsdk_env.ps1"
    exit 1
}

# 检查 Clipper2 源码目录
if (-not (Test-Path ".\Clipper2")) {
    Write-Error "❌ 错误：找不到 Clipper2 源码目录，请先执行：git clone https://github.com/AngusJohnson/Clipper2.git"
    exit 1
}

Write-Host "📁 找到 Clipper2 源码目录"

# 执行 emcc 编译
emcc clipper2-wasm-wrapper.cpp `
    Clipper2/CPP/Clipper2Lib/src/clipper.engine.cpp `
    Clipper2/CPP/Clipper2Lib/src/clipper.offset.cpp `
    Clipper2/CPP/Clipper2Lib/src/clipper.rectclip.cpp `
    -I./Clipper2/CPP/Clipper2Lib/include `
    -O3 `
    -s MODULARIZE=1 `
    -s EXPORT_ES6=1 `
    -s ENVIRONMENT="web" `
    -s ALLOW_MEMORY_GROWTH=1 `
    -s EXPORTED_FUNCTIONS="['_booleanOpJSON','_testClipper2']" `
    -s EXPORTED_RUNTIME_METHODS="['UTF8ToString']" `
    -std=c++17 `
    -o public/clipper2.js

Write-Host "✅ 编译完成！"
Write-Host "生成的文件："
Write-Host "  - public/clipper2.js"
Write-Host "  - public/clipper2.wasm"
