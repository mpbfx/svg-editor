# 🚀 Clipper2 WASM 实践指南

## 📋 前置要求

### 安装 Emscripten SDK

```bash
git clone https://github.com/emscripten-core/emsdk.git
cd emsdk
./emsdk install latest
./emsdk activate latest
source ./emsdk_env.sh  # Linux/Mac
# 或 emsdk_env.bat    # Windows
```

## 🔧 实践步骤

### 第一步：编译 WASM

```bash
# 使用提供的编译脚本
chmod +x compile-clipper2.sh
./compile-clipper2.sh

# 或手动编译
emcc clipper2-bridge.cpp \
    -O3 \
    -s MODULARIZE=1 \
    -s EXPORT_ES6=1 \
    -s ENVIRONMENT="web" \
    -s ALLOW_MEMORY_GROWTH=1 \
    -s EXPORTED_FUNCTIONS="['_booleanOpJSON']" \
    -s EXPORTED_RUNTIME_METHODS="['UTF8ToString']" \
    -o public/clipper2.js
```

### 第二步：测试验证

```bash
# 启动开发服务器
npm run dev

# 打开测试页面
# http://localhost:5173/test-clipper2-wasm.html
```

### 第三步：在代码中使用

```typescript
import { union, Paths } from './utils/clipper-wasm';

const pathsA: Paths = {
  paths: [{
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 }
    ]
  }]
};

const result = await union(pathsA, pathsB);
```

## 🐛 常见问题

1. **找不到 emcc**：确保执行了 `source ./emsdk_env.sh`
2. **WASM 加载失败**：检查文件路径和服务器配置
3. **函数调用失败**：检查函数名和参数类型

## 🎯 下一步

1. 集成真正的 Clipper2 库
2. 实现二进制数据传输
3. 添加 Web Worker 支持
