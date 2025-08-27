#!/bin/bash

# 检查开发环境是否完整
echo "🔍 检查开发环境..."

missing=()

# 检查 emsdk
if [ ! -d "emsdk/upstream/emscripten" ]; then
    missing+=("emsdk/upstream/emscripten")
fi

# 检查 Clipper2
if [ ! -d "Clipper2/CPP/Examples" ]; then
    missing+=("Clipper2/CPP/Examples")
fi

# 检查编译产物
if [ ! -f "public/clipper2.js" ]; then
    missing+=("public/clipper2.js (编译产物)")
fi

if [ ! -f "public/clipper2-offset.js" ]; then
    missing+=("public/clipper2-offset.js (编译产物)")
fi

if [ ${#missing[@]} -gt 0 ]; then
    echo "❌ 缺少以下组件："
    for item in "${missing[@]}"; do
        echo "  - $item"
    done
    echo ""
    echo "🛠️  运行设置脚本："
    echo "  ./setup-dev-env.sh"
    echo ""
    echo "📖 详细说明请查看：BRANCH_SWITCHING_GUIDE.md"
else
    echo "✅ 开发环境完整！"
    echo "🚀 可以开始开发了："
    echo "  npm run dev"
fi
