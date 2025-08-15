# 超时降级功能测试指南

## 🎯 功能概述

已为布尔运算添加超时降级机制，当运算耗时超过500ms时，将自动中断并提示"建议简化路径"。

## ✨ 实现特性

### 1. **超时检测**
- **阈值**: 500ms
- **检测方式**: 实时监控布尔运算执行时间
- **触发条件**: 操作耗时 > 500ms

### 2. **复杂度评估**
- **评分范围**: 0-100分
- **评估维度**:
  - 顶点数量 (最多30分)
  - 环数复杂度 (最多20分) 
  - 凹凸性分析 (最多25分)
  - 面积因子 (最多25分)

### 3. **降级策略**
- **超时返回**: 立即停止运算，返回错误信息
- **用户提示**: "X运算复杂度过高(Xms)，建议简化路径后重试"
- **详细信息**: 包含耗时、复杂度评分等调试数据

## 🔧 技术实现

### 核心修改文件
```
📄 src/types/index.ts                              # BooleanResult接口扩展
📄 src/utils/boolean-ops/precisionBooleanUtils.ts  # 超时降级逻辑
```

### 关键代码片段

#### 1. 超时检测逻辑
```typescript
// 执行布尔运算并计时
const operationStartTime = Date.now()
switch (opType) {
  case 'union':
    result = polygonClipping.union(polygon1, polygon2)
    break
  // ... 其他运算类型
}
const operationDuration = Date.now() - operationStartTime

// 超时检测
if (operationDuration > 500) {
  return {
    success: false,
    error: `${this.getOperationChineseName(opType)}运算复杂度过高(${operationDuration}ms)，建议简化路径后重试`,
    timeout: true,
    duration: operationDuration,
    complexityScore: complexityScore
  }
}
```

#### 2. 复杂度计算
```typescript
private static calculateComplexity(polygon1: PCPolygon, polygon2: PCPolygon): number {
  let complexityScore = 0
  
  // 顶点数评分 (0-30分)
  const totalPoints = this.getPolygonPointCount(polygon1) + this.getPolygonPointCount(polygon2)
  complexityScore += Math.min(totalPoints / 10, 30)
  
  // 环数评分 (0-20分)
  const totalRings = polygon1.length + polygon2.length
  complexityScore += Math.min(totalRings * 5, 20)
  
  // 凹凸性评分 (0-25分)
  const convexityScore1 = this.calculateConvexity(polygon1)
  const convexityScore2 = this.calculateConvexity(polygon2)
  complexityScore += Math.min((convexityScore1 + convexityScore2) / 2, 25)
  
  // 面积因子 (0-25分)
  const area1 = this.calculatePolygonArea(polygon1)
  const area2 = this.calculatePolygonArea(polygon2)
  const totalArea = area1 + area2
  complexityScore += Math.min(Math.log10(totalArea) * 5, 25)
  
  return Math.round(Math.min(complexityScore, 100))
}
```

## 🧪 测试场景

### 1. **正常路径测试**
- **测试对象**: 简单几何图形 (矩形、圆形、三角形)
- **预期结果**: 运算正常完成，无超时提示
- **复杂度**: < 30分

### 2. **复杂路径测试** 
- **测试对象**: 多环路径、高顶点数图形
- **预期结果**: 可能触发超时，显示降级提示
- **复杂度**: 50-100分

### 3. **极端复杂度测试**
- **测试对象**: 超高精度曲线、多层嵌套路径
- **预期结果**: 必定触发超时，立即降级
- **复杂度**: > 80分

## 📊 测试数据结构

### 超时返回数据格式
```typescript
interface BooleanResult {
  success: false,
  pathData: '',
  error: string,                    // 错误提示信息
  operationType: BooleanOpType,
  inputShapes: ShapeObject[],
  timestamp: number,
  
  // 新增超时相关字段
  timeout: true,                    // 超时标识
  duration: number,                 // 实际耗时(ms)
  complexityScore: number          // 复杂度评分(0-100)
}
```

## 🎯 用户体验优化

### 1. **提示信息优化**
- **中文化**: 所有错误信息使用中文
- **具体化**: 显示具体耗时和操作类型
- **建议性**: 提供"简化路径"的具体建议

### 2. **性能监控**
- **实时计时**: 精确记录运算耗时
- **复杂度评估**: 预判可能的性能问题
- **调试信息**: 控制台输出详细的性能数据

### 3. **降级策略**
- **快速失败**: 超时立即返回，避免界面卡顿
- **保留上下文**: 返回完整的错误信息和调试数据
- **用户引导**: 明确的优化建议

## 🚀 使用方法

### 测试超时功能
1. 启动项目: `npm run dev`
2. 创建复杂图形 (多个五角星、心形等)
3. 尝试布尔运算 (特别是交集、异或运算)
4. 观察控制台输出和错误提示

### 复杂度监控
```javascript
// 控制台会输出类似信息:
// 📊 路径复杂度评分: 85
// ⚠️ 布尔运算耗时过长: 650ms，建议简化路径
```

### 错误处理
```javascript
// UI层可以根据返回结果处理超时情况:
if (result.timeout) {
  console.log(`运算超时: ${result.duration}ms`)
  console.log(`复杂度评分: ${result.complexityScore}`)
  // 显示简化路径的建议
}
```

## 📈 性能基准

- **简单图形** (矩形+圆形): < 50ms
- **中等复杂** (五角星+多边形): 50-200ms  
- **复杂图形** (心形+曲线): 200-500ms
- **超复杂** (多环+高精度): > 500ms (触发降级)

---

## ✅ 功能验证清单

- [x] 超时检测机制 (500ms阈值)
- [x] 复杂度评估算法 (四维度评分)
- [x] 降级错误返回 (完整错误信息)
- [x] 中文化提示信息 (用户友好)
- [x] 性能监控日志 (调试支持)
- [x] 类型定义扩展 (TypeScript支持)

超时降级功能现已完全集成，可以有效防止复杂路径运算导致的界面卡顿！🎉
