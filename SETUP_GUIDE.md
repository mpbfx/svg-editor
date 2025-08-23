# 项目设置指南

## 概述

本项目使用 Clipper2 和 Emscripten SDK 来实现高性能的布尔运算。

### 🚀 开发阶段

- 所有文件都会上传到 Git，方便开发和调试
- 包含完整的 emsdk 和 Clipper2 源码

### 📦 发布阶段

- 使用 `./cleanup-for-release.sh` 清理大文件
- 只保留必要的编译产物
- 使用 `./restore-dev-mode.sh` 恢复开发模式

## 首次设置

### 1. 设置 Emscripten SDK

**Linux/macOS:**

```bash
chmod +x setup-emsdk.sh
./setup-emsdk.sh
```

**Windows:**

```powershell
.\setup-emsdk.ps1
```

### 2. 设置 Clipper2 子模块

```bash
chmod +x setup-clipper2.sh
./setup-clipper2.sh
```

### 3. 编译 WASM 模块

**Linux/macOS:**

```bash
chmod +x compile-clipper2.sh
./compile-clipper2.sh
```

**Windows:**

```powershell
.\compile-clipper2.ps1
```

## 日常使用

### 激活 Emscripten 环境

**Linux/macOS:**

```bash
source emsdk/emsdk_env.sh
```

**Windows:**

```powershell
.\emsdk\emsdk_env.ps1
```

### 更新 Clipper2 子模块

```bash
git submodule update --remote
```

## 发布管理

### 准备发布（清理大文件）

```bash
chmod +x cleanup-for-release.sh
./cleanup-for-release.sh
```

### 恢复开发模式

```bash
chmod +x restore-dev-mode.sh
./restore-dev-mode.sh
```

## 文件说明

### 被忽略的文件

- `emsdk/node_modules/` - Emscripten 依赖
- `emsdk/downloads/` - 下载的二进制文件
- `emsdk/upstream/` - 上游工具链
- `emsdk/cache/` - 缓存文件

### 保留的文件

- `public/clipper2.js` - 编译后的 JavaScript 模块
- `public/clipper2.wasm` - 编译后的 WASM 模块
- `Clipper2/` - Clipper2 源码（作为子模块）

## 故障排除

### 如果 WASM 加载失败

项目会自动回退到 JavaScript 版本的布尔运算，不会影响基本功能。

### 如果编译失败

1. 确保已正确设置 Emscripten 环境
2. 检查 Clipper2 子模块是否正确初始化
3. 查看编译脚本的错误信息

## 性能说明

- **WASM 版本**: 高性能，适合复杂图形
- **JavaScript 版本**: 兼容性好，适合简单图形
- **自动回退**: 系统会根据情况自动选择最佳方案
