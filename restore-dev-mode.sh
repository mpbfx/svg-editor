#!/bin/bash

# 恢复开发模式脚本
echo "🔧 恢复开发模式..."

# 检查是否有备份文件
if [ -f ".gitignore.backup" ]; then
    echo "📋 从备份恢复 .gitignore..."
    cp .gitignore.backup .gitignore
else
    echo "📋 创建开发模式的 .gitignore..."
    cat > .gitignore << 'EOF'
# Logs
logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
lerna-debug.log*

node_modules
dist
dist-ssr
*.local

# Editor directories and files
.vscode/*
!.vscode/extensions.json
.idea
.DS_Store
*.suo
*.ntvs*
*.njsproj
*.sln
*.sw?

# Emscripten SDK - 开发阶段保留，发布时忽略
# emsdk/node_modules/
# emsdk/downloads/
# emsdk/upstream/
# emsdk/cache/
# emsdk/emsdk_env.sh
# emsdk/emsdk_env.bat
# emsdk/emsdk_env.ps1

# Clipper2 编译产物 - 开发阶段保留
# *.wasm
# *.js
# !public/*.wasm
# !public/*.js
EOF
fi

# 重新添加所有文件
echo "📦 重新添加所有文件到 Git..."
git add .

# 提交更改
git commit -m "chore: 恢复开发模式 - 重新包含所有文件"

echo "✅ 开发模式已恢复！"
echo "💡 现在可以正常开发 Clipper2 和 WASM 功能"
