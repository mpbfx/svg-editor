#!/bin/bash

# Clipper2 偏移 WASM 编译脚本
# 使用方法：./compile-clipper2-offset.sh

echo "🚀 开始编译 Clipper2 偏移 WASM 模块..."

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

# 编译命令 - 专门编译偏移功能
echo "🔧 编译 Clipper2 偏移模块..."
emcc clipper2-offset-wrapper.cpp \
    Clipper2/CPP/Clipper2Lib/src/clipper.engine.cpp \
    Clipper2/CPP/Clipper2Lib/src/clipper.offset.cpp \
    Clipper2/CPP/Clipper2Lib/src/clipper.rectclip.cpp \
    -I./Clipper2/CPP/Clipper2Lib/include \
    -O3 \
    -s MODULARIZE=1 \
    -s EXPORT_ES6=1 \
    -s ENVIRONMENT="web" \
    -s ALLOW_MEMORY_GROWTH=1 \
    -s EXPORTED_RUNTIME_METHODS="['UTF8ToString']" \
    --bind \
    -std=c++17 \
    -o public/clipper2-offset.js

if [ $? -eq 0 ]; then
    echo "✅ 偏移模块编译完成！"
    echo "生成的文件："
    echo "  - public/clipper2-offset.js"
    echo "  - public/clipper2-offset.wasm"
    
    # 检查文件是否真的生成了
    if [ -f "public/clipper2-offset.js" ] && [ -f "public/clipper2-offset.wasm" ]; then
        echo "📁 文件生成确认：✅"
        echo "📏 文件大小："
        ls -lh public/clipper2-offset.*
    else
        echo "❌ 警告：虽然编译成功，但文件未找到！"
    fi
else
    echo "❌ 偏移模块编译失败！"
    exit 1
fi
