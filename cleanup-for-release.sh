#!/bin/bash

# 发布阶段清理脚本
echo "🧹 开始清理项目，准备发布..."

# 备份当前的 .gitignore
cp .gitignore .gitignore.backup

# 更新 .gitignore 为发布模式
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

# Emscripten SDK - 发布时忽略大文件
emsdk/node_modules/
emsdk/downloads/
emsdk/upstream/
emsdk/cache/
emsdk/emsdk_env.sh
emsdk/emsdk_env.bat
emsdk/emsdk_env.ps1

# Clipper2 编译产物 - 只保留 public 目录下的
*.wasm
*.js
!public/*.wasm
!public/*.js

# 开发工具
setup-emsdk.sh
setup-emsdk.ps1
setup-clipper2.sh
cleanup-for-release.sh
restore-dev-mode.sh
EOF

# 从 Git 中移除大文件（但保留本地文件）
echo "📦 从 Git 中移除大文件..."
git rm -r --cached emsdk/node_modules 2>/dev/null || true
git rm -r --cached emsdk/downloads 2>/dev/null || true
git rm -r --cached emsdk/upstream 2>/dev/null || true
git rm -r --cached emsdk/cache 2>/dev/null || true

# 提交清理
git add .gitignore
git commit -m "chore: 清理项目，准备发布 - 移除大文件"

echo "✅ 清理完成！"
echo "💡 项目现在适合发布，大文件已被移除"
echo "📝 如果需要恢复开发模式，运行: ./restore-dev-mode.sh"
