# 轻量级项目策略

## 🎯 目标

保持项目轻量级，同时保留所有必要的开发功能。

## 📦 当前策略

### 保留的文件

- ✅ `Clipper2/CPP/Clipper2Lib/` - 核心源码（用于编译）
- ✅ `Clipper2/CPP/CMakeLists.txt` - 构建配置
- ✅ `public/*.wasm` - 编译好的 WASM 文件
- ✅ `public/*.js` - 编译好的 JS 文件
- ✅ `emsdk/` 核心文件 - 用于开发环境

### 忽略的文件

- ❌ `Clipper2/CPP/Examples/` - 示例代码（大文件）
- ❌ `Clipper2/CPP/Tests/` - 测试文件（大文件）
- ❌ `Clipper2/CPP/BenchMark/` - 基准测试（大文件）
- ❌ `Clipper2/CSharp/` - C# 版本（不需要）
- ❌ `Clipper2/Delphi/` - Delphi 版本（不需要）
- ❌ `Clipper2/DLL/` - DLL 版本（不需要）
- ❌ `emsdk/node_modules/` - 依赖文件（可重新下载）
- ❌ `emsdk/downloads/` - 下载缓存（可重新下载）

## 🔄 工作流程

### 开发时

1. 克隆项目
2. 运行 `npm install`
3. 如果需要修改 Clipper2 源码，编辑 `Clipper2/CPP/Clipper2Lib/`
4. 使用设置脚本重新编译 WASM

### 发布时

1. 确保 `public/` 目录包含最新的 WASM 文件
2. 提交更改
3. 其他人克隆后可以直接使用，无需重新编译

## 💡 优势

- **轻量级**: 移除了不必要的大文件
- **功能完整**: 保留了所有必要的开发功能
- **易于维护**: 源码仍然可用，可以修改和重新编译
- **团队友好**: 新成员可以快速上手

## 📝 注意事项

- 修改 Clipper2 源码后需要重新编译 WASM
- 编译产物会自动保存到 `public/` 目录
- 设置脚本会处理依赖下载和环境配置
