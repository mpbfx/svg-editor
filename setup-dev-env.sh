#!/bin/bash

echo "🚀 设置 SVG Editor 开发环境..."

# 检查操作系统
if [[ "$OSTYPE" == "msys" || "$OSTYPE" == "cygwin" ]]; then
    echo "⚠️  检测到 Windows 环境，请使用 setup-dev-env.ps1 脚本"
    exit 1
fi

# 1. 设置 emsdk
echo "📦 设置 Emscripten SDK..."

if [ ! -d "emsdk" ]; then
    echo "下载 emsdk..."
    git clone https://github.com/emscripten-core/emsdk.git
fi

cd emsdk

# 安装最新版本的 emsdk
./emsdk install latest
./emsdk activate latest

# 设置环境变量
source ./emsdk_env.sh

cd ..

# 2. 设置 Clipper2
echo "🔧 设置 Clipper2..."

if [ ! -d "Clipper2" ]; then
    echo "下载 Clipper2..."
    git clone https://github.com/AngusJohnson/Clipper2.git
fi

# 3. 编译 Clipper2 到 WASM
echo "⚙️  编译 Clipper2 到 WASM..."

cd Clipper2/CPP

# 编译基础版本
emcc -O3 -s WASM=1 -s EXPORTED_FUNCTIONS="['_malloc','_free']" \
     -s EXPORTED_RUNTIME_METHODS="['ccall','cwrap']" \
     -I Clipper2Lib/include \
     Clipper2Lib/src/clipper.engine.cpp \
     -o ../../public/clipper2.js

# 编译带偏移功能的版本
emcc -O3 -s WASM=1 -s EXPORTED_FUNCTIONS="['_malloc','_free']" \
     -s EXPORTED_RUNTIME_METHODS="['ccall','cwrap']" \
     -I Clipper2Lib/include \
     Clipper2Lib/src/clipper.engine.cpp \
     Clipper2Lib/src/clipper.offset.cpp \
     -o ../../public/clipper2-offset.js

cd ../..

echo "✅ 开发环境设置完成！"
echo ""
echo "📝 使用说明："
echo "1. 每次打开新终端时，运行: source emsdk/emsdk_env.sh"
echo "2. 修改 Clipper2 代码后，重新运行此脚本编译"
echo "3. 编译产物保存在 public/ 目录中"
