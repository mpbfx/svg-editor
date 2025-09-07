# 布尔组循环依赖修复方案

## 问题诊断

用户遇到的错误：

```
reactivity.ts:40
Uncaught RangeError: Maximum call stack size exceeded
```

这是由于布尔组的新Konva集成机制引入了循环调用导致的。

## 循环依赖分析

### 可能的循环路径

1. **布尔组计算 → Canvas数据提取 → 触发新事件 → 布尔组重新计算**
2. **EvaluationPipeline事件处理 → 布尔组求值 → Canvas变化 → 新事件**
3. **Konva节点数据提取 → extractShapeInfo → 可能触发监听器 → 递归调用**

## 解决方案

### 1. BooleanGroup防循环机制

```typescript
// 防止循环评估
private static isEvaluating = new Set<string>()

// 防止循环数据获取
private static isGettingKonvaData = false
```

**实现要点：**

- 使用静态Set跟踪正在评估的布尔组ID
- 用静态标记防止Konva数据获取的循环调用
- 使用try/finally确保标记总是被清理

### 2. Canvas防循环机制

```typescript
// 防止循环调用
private static isExtractingKonvaData = false
```

**实现要点：**

- 静态标记防止同时进行的数据提取
- try/finally确保异常情况下也能重置标记

### 3. EvaluationPipeline防循环机制

```typescript
// 防止循环处理
private static isProcessingShapeChange = false
private lastShapeChangeTimestamp = 0
```

**实现要点：**

- 静态标记防止事件处理的重入
- 时间戳去重，避免处理相同的事件
- 多个出口点都要重置标记

## 修复的文件

### 1. `/src/core/BooleanGroup.ts`

- 添加了评估防循环机制
- 添加了Konva数据获取防循环机制
- 确保异常安全的标记清理

### 2. `/src/components/canvas/Canvas.tsx`

- 添加了数据提取防循环机制
- 保护extractShapeInfo调用链

### 3. `/src/core/EvaluationPipeline.ts`

- 添加了事件处理防循环机制
- 实现时间戳去重
- 多出口点的标记重置

## 安全特性

### 1. 异常安全

```typescript
try {
  // 关键操作
} finally {
  // 确保标记总是被重置
  SomeClass.isProcessing = false
}
```

### 2. 多重保护

- 静态标记防止类级别的重入
- 实例级别的状态检查
- 时间戳去重防止重复事件

### 3. 降级策略

- 循环检测时返回缓存结果
- 数据获取失败时使用本地缓存
- 多层回退机制确保系统稳定

## 测试验证

### 1. 手动测试

1. 创建两个图形
2. 创建布尔组
3. 快速移动图形多次
4. 观察控制台是否有循环警告
5. 确保布尔组正常更新

### 2. 控制台验证

查看是否有以下日志：

- `⚠️ 检测到循环调用，跳过...`
- `⚠️ 正在评估中，跳过重复调用`
- `⚠️ 正在处理图形变化，跳过重复事件`

### 3. 性能监控

- 使用浏览器开发者工具检查调用栈
- 确认没有深度递归
- 验证内存使用稳定

## 预期效果

1. **消除循环调用**：不再出现Maximum call stack exceeded错误
2. **保持功能完整**：布尔组仍然能正常工作和更新
3. **性能优化**：减少不必要的重复计算
4. **系统稳定**：即使在异常情况下也不会崩溃

## 注意事项

1. **标记清理**：必须确保所有标记在异常情况下也能被清理
2. **性能影响**：防循环检查会有微小的性能开销，但比循环调用好得多
3. **调试信息**：保留了详细的日志，便于问题诊断
4. **向后兼容**：修复不影响现有功能

## 如果问题仍然存在

如果修复后仍有问题，请检查：

1. **其他事件监听器**：可能还有其他地方触发循环
2. **reactive状态更新**：检查是否有状态更新触发了意外的重新渲染
3. **第三方库**：Konva或其他库可能有自己的事件循环

建议在浏览器开发者工具中设置断点，追踪具体的调用路径。
