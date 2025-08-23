# Emscripten SDK 设置脚本 (Windows PowerShell)
Write-Host "🚀 开始设置 Emscripten SDK..." -ForegroundColor Green

# 检查是否已存在 emsdk 目录
if (Test-Path "emsdk") {
    Write-Host "📁 emsdk 目录已存在，跳过下载" -ForegroundColor Yellow
} else {
    Write-Host "📥 下载 Emscripten SDK..." -ForegroundColor Blue
    git clone https://github.com/emscripten-core/emsdk.git
}

# 进入 emsdk 目录
Set-Location emsdk

# 获取最新版本
Write-Host "🔄 获取最新版本..." -ForegroundColor Blue
.\emsdk.bat update

# 安装最新版本
Write-Host "📦 安装最新版本..." -ForegroundColor Blue
.\emsdk.bat install latest

# 激活环境
Write-Host "⚡ 激活环境..." -ForegroundColor Blue
.\emsdk.bat activate latest

# 设置环境变量
Write-Host "🔧 设置环境变量..." -ForegroundColor Blue
& ".\emsdk_env.ps1"

# 验证安装
Write-Host "✅ 验证安装..." -ForegroundColor Green
emcc --version

Write-Host "🎉 Emscripten SDK 设置完成！" -ForegroundColor Green
Write-Host "💡 使用以下命令激活环境：" -ForegroundColor Cyan
Write-Host "   .\emsdk\emsdk_env.ps1" -ForegroundColor White
