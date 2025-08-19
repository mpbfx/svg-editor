# 🔧 Worker 通信链路测试指南

## 概述

本文档说明如何测试 Worker 通信链路是否正常工作。经过修复，现在 Worker 应该能够：

1. ✅ 正确初始化
2. ✅ 接收消息
3. ✅ 执行 Mock 布尔运算
4. ✅ 返回结果
5. ✅ 处理错误

## 测试方法

### 方法 1：使用测试页面

```bash
npm run test-worker
```

这会打开 `test-worker.html` 页面，点击"测试 Worker"按钮即可验证。

### 方法 2：使用演示页面

```bash
npm run stage0-demo
```

这会打开 `demo-stage0.html` 页面，点击"🚀 启动 Worker 演示"按钮。

### 方法 3：控制台测试

在浏览器控制台中：

```javascript
// 测试 Worker 管理器
import('./src/core/worker-manager.js').then(({ workerManager }) => {
  workerManager
    .computeBoolean({
      pathA: [{ type: 'M', points: [0, 0] }],
      pathB: [{ type: 'M', points: [10, 10] }],
      operation: 'union',
      mode: 'realtime',
    })
    .then(result => {
      console.log('✅ Worker 测试成功:', result)
    })
    .catch(error => {
      console.error('❌ Worker 测试失败:', error)
    })
})
```

## 修复内容

### 1. 算法模块导出修复

- ✅ 在 `src/core/algorithms/index.ts` 中导出 `booleanOps` 实例

### 2. Mock 布尔运算实现

- ✅ 创建 `src/core/algorithms/mock-boolean.ts`
- ✅ 实现 Mock 布尔运算，返回固定矩形结果

### 3. Worker 导入修复

- ✅ 修复 Worker 中的导入路径
- ✅ 使用 Mock 实现替代真实算法

### 4. Worker 管理器完善

- ✅ 添加 Worker 状态检查
- ✅ 完善错误处理
- ✅ 支持 Worker 重新初始化

### 5. 演示页面修复

- ✅ 修复模块导入路径
- ✅ 使用 Mock 布尔运算

## 预期结果

### 成功情况

- Worker 正确初始化
- 能够发送布尔运算请求
- 返回 Mock 矩形结果
- 完整的 UI→Worker→Store→Canvas 链路

### 失败情况

如果测试失败，可能的原因：

1. Worker 文件路径错误
2. 模块导入失败
3. 浏览器不支持 Web Worker
4. Vite 配置问题

## 故障排除

### 1. Worker 初始化失败

检查浏览器控制台是否有错误信息，确认：

- Worker 文件路径正确
- 模块导入成功
- 浏览器支持 Web Worker

### 2. 消息发送失败

检查：

- Worker 状态是否正常
- 消息格式是否正确
- 是否有 JavaScript 错误

### 3. 结果处理失败

检查：

- Worker 响应格式
- 错误处理逻辑
- 类型定义匹配

## 下一步

Worker 通信链路修复完成后，可以：

1. 集成真实的布尔运算算法
2. 添加更多运算类型
3. 实现进度报告
4. 添加性能监控
5. 支持批量运算

---

**🎯 目标：确保 UI→Worker→Store→Canvas 完整链路正常工作**
