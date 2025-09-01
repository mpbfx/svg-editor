# SVG Editor 开发环境设置指南

## 🎯 项目概述

SVG Editor 使用 Clipper2 库进行布尔运算，通过 WebAssembly (WASM) 实现高性能的几何计算。

## 📦 轻量级设计

为了保持项目轻量级，我们采用以下策略：

- **保留编译产物**: `public/` 目录中的 `.wasm` 和 `.js` 文件
- **忽略源码**: `Clipper2/` 和 `emsdk/` 目录被 `.gitignore` 忽略
- **按需下载**: 开发时通过脚本自动下载依赖

## 🚀 快速开始

### 1. 克隆项目

```bash
git clone <your-repo-url>
cd svg-editor
```

### 2. 安装 Node.js 依赖

```bash
npm install
```

### 3. 设置开发环境

**Windows 用户:**

```powershell
.\setup-dev-env.ps1
```

**Linux/macOS 用户:**

```bash
chmod +x setup-dev-env.sh
./setup-dev-env.sh
```

### 4. 启动开发服务器

```bash
npm run dev
```

## 🔧 开发工作流

### 修改 Clipper2 代码

1. 编辑 `Clipper2/CPP/Clipper2Lib/src/` 中的源文件
2. 重新运行设置脚本编译 WASM
3. 测试功能

### 环境变量设置

**Windows PowerShell:**

```powershell
.\emsdk\emsdk_env.ps1
```

**Linux/macOS:**

```bash
source emsdk/emsdk_env.sh
```

## 📁 项目结构

```
svg-editor/
├── public/                    # 编译产物（保留在 Git 中）
│   ├── clipper2.wasm         # 基础布尔运算
│   ├── clipper2.js
│   ├── clipper2-offset.wasm  # 带偏移功能
│   └── clipper2-offset.js
├── emsdk/                    # Emscripten SDK（忽略大文件）
├── Clipper2/                 # Clipper2 源码（忽略）
├── setup-dev-env.sh          # Linux/macOS 设置脚本
├── setup-dev-env.ps1         # Windows 设置脚本
└── .gitignore               # 忽略规则
```

## 🎯 布尔运算功能

项目支持以下布尔运算：

- **Union** (并集)
- **Intersection** (交集)
- **Difference** (差集)
- **XOR** (异或)
- **Offset** (偏移)

## 🔍 故障排除

### 常见问题

1. **emcc 命令未找到**

   - 确保已运行环境变量设置脚本
   - 重新运行开发环境设置脚本

2. **编译失败**

   - 检查 emsdk 是否正确安装
   - 确保 Clipper2 源码完整

3. **WASM 加载失败**
   - 检查 `public/` 目录中的文件是否存在
   - 确认 Web 服务器正确配置 MIME 类型

## 📝 注意事项

- 编译产物会自动保存到 `public/` 目录
- 修改 Clipper2 源码后需要重新编译
- 开发环境设置脚本会下载大量文件，请确保网络连接稳定
