# 分支切换指南

## 🎯 **分支切换时的处理流程**

### **✅ 成功完成的工作回顾**

1. **✅ 大文件已删除** - emsdk 和 Clipper2 的大文件已从仓库移除
2. **✅ .gitignore 已更新** - 增强了保护规则，防止大文件再次被提交
3. **✅ 已推送到远程** - 更新已同步到 GitHub
4. **✅ 功能完整保留** - 布尔运算功能完全正常

### **🔄 分支切换场景**

#### **场景1：从其他分支切换到 feature/ops-to-main**

bus

```bash
# 1. 切换到目标分支
git checkout feature/ops-to-main
git pull origin feature/ops-to-main

# 2. 检查是否需要重新设置环境
ls emsdk/upstream/ 2>/dev/null || echo "需要重新设置 emsdk"
ls Clipper2/CPP/Examples/ 2>/dev/null || echo "需要重新设置 Clipper2"

# 3. 如果缺少大文件，运行设置脚本
# Windows:
.\setup-dev-env.ps1

# Linux/macOS:
./setup-dev-env.sh
```

#### **场景2：从 feature/ops-to-main 切换到其他分支**

```bash
# 1. 保存当前工作（如果有未提交的更改）
git stash

# 2. 切换到目标分支
git checkout other-branch
git pull origin other-branch

# 3. 检查目标分支是否需要大文件
# 如果目标分支有完整的大文件，直接使用
# 如果目标分支也是轻量级，运行设置脚本
```

### **🛠️ 环境检查脚本**

创建一个快速检查脚本 `check-env.ps1` (Windows):

```powershell
# 检查开发环境是否完整
Write-Host "🔍 检查开发环境..." -ForegroundColor Yellow

$missing = @()

# 检查 emsdk
if (-not (Test-Path "emsdk/upstream/emscripten")) {
    $missing += "emsdk/upstream/emscripten"
}

# 检查 Clipper2
if (-not (Test-Path "Clipper2/CPP/Examples")) {
    $missing += "Clipper2/CPP/Examples"
}

if ($missing.Count -gt 0) {
    Write-Host "❌ 缺少以下组件：" -ForegroundColor Red
    $missing | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
    Write-Host ""
    Write-Host "🛠️  运行设置脚本：" -ForegroundColor Yellow
    Write-Host "  .\setup-dev-env.ps1" -ForegroundColor Cyan
} else {
    Write-Host "✅ 开发环境完整！" -ForegroundColor Green
}
```

### **📋 分支切换检查清单**

- [ ] **切换分支前**：保存当前工作 (`git stash`)
- [ ] **切换分支后**：拉取最新代码 (`git pull`)
- [ ] **检查环境**：运行环境检查脚本
- [ ] **设置环境**：如果缺少大文件，运行设置脚本
- [ ] **验证功能**：运行 `npm run dev` 测试布尔运算功能

### **🚨 注意事项**

1. **大文件不会自动下载** - 切换分支后需要手动运行设置脚本
2. **.gitignore 保护** - 大文件不会被意外提交
3. **功能完整性** - 设置脚本确保所有功能正常工作
4. **跨平台兼容** - Windows 和 Linux/macOS 都有对应的设置脚本

### **💡 最佳实践**

- **定期检查环境**：每次切换分支后检查环境完整性
- **使用检查脚本**：自动化环境检查流程
- **保持同步**：确保本地分支与远程分支同步
- **备份工作**：切换分支前保存重要更改

---

**记住：轻量化设计让项目更高效，但需要正确的环境设置流程！** 🎯
