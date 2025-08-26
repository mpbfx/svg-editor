#!/bin/bash

# Clipper2 WASM 编译脚本
# 使用方法：./compile-clipper2.sh

echo "🚀 开始编译真正的 Clipper2 WASM..."

# 检查 emcc 是否可用
if ! command -v emcc &> /dev/null; then
    echo "❌ 错误：找不到 emcc 命令"
    echo "请先安装 Emscripten SDK："
    echo "git clone https://github.com/emscripten-core/emsdk.git"
    echo "cd emsdk"
    echo "./emsdk install latest"
    echo "./emsdk activate latest"
    echo "source ./emsdk_env.sh"
    exit 1
fi

# 检查 Clipper2 源码是否存在
if [ ! -d "Clipper2" ]; then
    echo "❌ 错误：找不到 Clipper2 源码目录"
    echo "请先克隆 Clipper2 仓库："
    echo "git clone https://github.com/AngusJohnson/Clipper2.git"
    exit 1
fi

echo "📁 找到 Clipper2 源码目录"

# 编译命令 - 包含真正的 Clipper2 库
emcc clipper2-wasm-wrapper.cpp \
    Clipper2/CPP/Clipper2Lib/src/clipper.engine.cpp \
    Clipper2/CPP/Clipper2Lib/src/clipper.offset.cpp \
    Clipper2/CPP/Clipper2Lib/src/clipper.rectclip.cpp \
    -I./Clipper2/CPP/Clipper2Lib/include \
    -O3 \
    -s MODULARIZE=1 \
    -s EXPORT_ES6=1 \
    -s ENVIRONMENT="web" \
    -s ALLOW_MEMORY_GROWTH=1 \
    -s EXPORTED_FUNCTIONS="['_booleanOpJSON','_testClipper2','_offsetPaths']" \
    -s EXPORTED_RUNTIME_METHODS="['UTF8ToString']" \
    -std=c++17 \
    -o public/clipper2.js

echo "✅ 编译完成！"
echo "生成的文件："
echo "  - public/clipper2.js"
echo "  - public/clipper2.wasm"
