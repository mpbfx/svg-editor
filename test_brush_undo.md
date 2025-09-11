# 笔刷工具 Undo/Redo 功能修复验证

## 问题总结
1. **节点创建失败**: `createNode` 方法对brush类型返回null
2. **Opacity类型错误**: 传递给Konva的opacity是字符串，应该是数字
3. **applyPaintToKonva调用null节点**: reconcile方法在节点为null时仍调用了applyPaintToKonva

## 修复方案

### 1. BrushEngine.ts 修复
- 修复了opacity类型：使用 `opacity: commonAttrs.opacity` 而不是 `String(commonAttrs.opacity)`
- 保持了executeWithHistory包装，确保历史记录正确集成

### 2. Canvas.tsx 修复
#### createNode方法增强
- 添加了数据验证：检查spray类型的points数据完整性
- 增强了calligraphy类型的segments解析，支持数组和字符串格式
- 添加了basic/marker类型的路径数据验证
- 增加了错误处理和警告日志

#### reconcile方法修复
- 修复了applyPaintToKonva的调用顺序：先检查节点是否创建成功，再应用样式
- 修复了操作符优先级问题：`(a ?? b) || c` 而不是 `a ?? b || c`
- 统一了数值类型转换：确保strokeWidth和opacity都是数字

## 测试步骤
1. 启动开发服务器: `pnpm dev`
2. 选择笔刷工具
3. 在画布上绘制
4. 按 Cmd+Z 进行撤销
5. 按 Cmd+Shift+Z 进行重做

## 预期结果
- 绘制后应该能看到笔刷图形
- Cmd+Z 应该撤销笔刷图形
- Cmd+Shift+Z 应该恢复笔刷图形
- 控制台不应该出现错误日志

## 修复的关键代码

### BrushEngine.ts
```typescript
style: { 
  opacity: commonAttrs.opacity // 直接使用数字
},
```

### Canvas.tsx createNode
```typescript
if (!pathData.trim()) {
  console.warn('笔刷节点缺少路径数据:', el.id)
  return null
}
```

### Canvas.tsx reconcile
```typescript
if (created) {
  // 只有节点创建成功时才应用样式
  applyPaintToKonva(created, { ... })
}
```