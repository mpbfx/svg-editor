#!/bin/bash

# Clipper2 子模块设置脚本
echo "🚀 开始设置 Clipper2 子模块..."

# 检查是否已存在 Clipper2 目录
if [ -d "Clipper2" ]; then
    echo "📁 Clipper2 目录已存在，检查是否为子模块..."
    if [ -f "Clipper2/.git" ]; then
        echo "✅ Clipper2 已经是子模块"
    else
        echo "⚠️  Clipper2 不是子模块，需要重新设置"
        rm -rf Clipper2
    fi
fi

# 如果不存在或不是子模块，添加为子模块
if [ ! -d "Clipper2" ]; then
    echo "📥 添加 Clipper2 子模块..."
    git submodule add https://github.com/AngusJohnson/Clipper2.git Clipper2
fi

# 更新子模块
echo "🔄 更新子模块..."
git submodule update --init --recursive

echo "🎉 Clipper2 子模块设置完成！"
echo "💡 使用以下命令更新子模块："
echo "   git submodule update --remote"
