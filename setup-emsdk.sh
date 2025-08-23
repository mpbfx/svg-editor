#!/bin/bash

# Emscripten SDK 设置脚本
echo "🚀 开始设置 Emscripten SDK..."

# 检查是否已存在 emsdk 目录
if [ -d "emsdk" ]; then
    echo "📁 emsdk 目录已存在，跳过下载"
else
    echo "📥 下载 Emscripten SDK..."
    git clone https://github.com/emscripten-core/emsdk.git
fi

# 进入 emsdk 目录
cd emsdk

# 获取最新版本
echo "🔄 获取最新版本..."
./emsdk update

# 安装最新版本
echo "📦 安装最新版本..."
./emsdk install latest

# 激活环境
echo "⚡ 激活环境..."
./emsdk activate latest

# 设置环境变量
echo "🔧 设置环境变量..."
source ./emsdk_env.sh

# 验证安装
echo "✅ 验证安装..."
emcc --version

echo "🎉 Emscripten SDK 设置完成！"
echo "💡 使用以下命令激活环境："
echo "   source emsdk/emsdk_env.sh"
