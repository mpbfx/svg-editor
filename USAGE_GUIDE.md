# 布尔运算系统使用指南

## 🎯 系统概述

您的项目中有3套布尔运算实现方式：

1. **Panel系统** (DOM事件驱动) - `BooleanOpsPanel.tsx`
2. **状态管理系统** (Reactive) - `@/store`
3. **标准化接口** (OOP封装) - `BooleanOpsInterface.ts`
4. **完整演示** (综合示例) - `BooleanOpsWorkingNew.tsx`

---

## 🚀 使用方式选择

### 方式1: 保持现有Panel系统 (最简单)

**适用场景**: 不想大幅修改现有代码

```typescript
// 在Canvas组件中触发选择事件
const event = new CustomEvent('selection-changed', {
  detail: {
    selectedShapes: shapes,
    canPerformBoolean: shapes.length === 2,
    selectedShapeCount: shapes.length
  }
})
document.dispatchEvent(event)

// Panel会自动接收并更新状态
```

**优点**: 无需修改现有代码  
**缺点**: DOM事件可能有性能开销

---

### 方式2: 渐进式集成状态管理 (推荐)

**适用场景**: 想要现代化状态管理，但保持向后兼容

```typescript
import { selectedShapes, canPerformBoolean } from '@/store'

// 在组件中直接读取状态
const canPerform = canPerformBoolean.value
const shapes = selectedShapes.value

// 同时支持DOM事件和状态管理
```

**实现步骤**:
1. 只添加状态管理的导入
2. 在现有方法中读取状态管理的值
3. 保持DOM事件作为备用机制

---

### 方式3: 完全使用状态管理 (现代化)

**适用场景**: 新项目或愿意重构现有代码

```typescript
import {
  selectedShapes,
  canPerformBoolean,
  toggleShapeSelection,
  startBooleanOperation,
  completeBooleanOperation
} from '@/store'

// 所有操作都通过状态管理
toggleShapeSelection(shapeObject)
startBooleanOperation('union')
completeBooleanOperation(result)
```

**优点**: 
- 实时响应
- 类型安全
- 性能优化
- 跨组件同步

---

### 方式4: 使用标准化接口 (企业级)

**适用场景**: 需要标准化API，便于测试和维护

```typescript
import { booleanOpsManager } from '@/components/BooleanOps/BooleanOpsInterface'

// 使用标准化方法
const result = await booleanOpsManager.performBooleanOperation(
  shape1, shape2, 'union'
)

// 监听事件
booleanOpsManager.onBooleanOperationComplete((result) => {
  console.log('运算完成:', result)
})
```

**优点**:
- 标准化API
- 封装完整
- 易于测试
- 支持撤销重做

---

## 📋 集成步骤

### Step 1: 选择集成方式

**选择建议**:
- 🟢 **快速测试**: 保持现有Panel系统
- 🟡 **逐步升级**: 渐进式集成状态管理  
- 🔵 **长期项目**: 完全使用状态管理
- 🟣 **企业应用**: 使用标准化接口

### Step 2: 修改您的组件

**最小改动示例** (渐进式):
```typescript
// 在现有Panel中添加
import { selectedShapes, canPerformBoolean } from '@/store'

// 在现有方法中读取状态
performBooleanOp = async (operationType: string) => {
  // 优先使用状态管理的值
  const canPerform = canPerformBoolean.value || this.state.canPerformBoolean
  const shapes = selectedShapes.value.length > 0 
    ? selectedShapes.value 
    : this.state.selectedShapes
    
  // 继续现有逻辑...
}
```

### Step 3: 在Canvas中集成选择逻辑

```typescript
// Canvas点击处理
this.stage.on('click', (e) => {
  const target = e.target as Konva.Shape
  
  if (target.hasName('shape')) {
    const shapeObject = this.konvaShapeToShapeObject(target)
    
    // 方式A: 状态管理
    toggleShapeSelection(shapeObject)
    
    // 方式B: DOM事件 (向后兼容)
    const event = new CustomEvent('selection-changed', {
      detail: { selectedShapes: [shapeObject] }
    })
    document.dispatchEvent(event)
  }
})
```

---

## 🔧 调试和测试

### 状态管理调试
```typescript
// 在控制台查看当前状态
console.log('选中的图形:', selectedShapes.value)
console.log('可以执行布尔运算:', canPerformBoolean.value)
```

### 接口调试
```typescript
// 获取接口状态
const state = booleanOpsManager.getBooleanOpsState()
console.log('接口状态:', state)
```

### DOM事件调试
```typescript
// 监听所有布尔运算相关事件
document.addEventListener('selection-changed', console.log)
document.addEventListener('boolean-operation-result', console.log)
```

---

## 📚 参考文件

- **`BooleanOpsPanel.tsx`** - 当前Panel实现
- **`BooleanOpsWorkingNew.tsx`** - 完整功能演示
- **`BooleanOpsInterface.ts`** - 标准化接口定义
- **`@/store/booleanState.ts`** - 状态管理实现
- **示例文件** - 本目录中的 `*-example.tsx` 文件

---

## ❓ 常见问题

**Q: 我应该选择哪种方式？**  
A: 如果不确定，建议先尝试**渐进式集成**，既能使用新功能又保持兼容性。

**Q: 可以混合使用不同方式吗？**  
A: 可以！渐进式集成就是混合方式，DOM事件和状态管理可以并存。

**Q: 如何确保数据同步？**  
A: 使用状态管理系统，所有组件都会自动同步状态变化。

**Q: BooleanOpsWorkingNew.tsx 太复杂了怎么办？**  
A: 它是完整演示，您可以只提取需要的部分，如选择逻辑或布尔运算逻辑。

---

## 🎉 开始使用

1. 查看示例文件了解不同方式
2. 选择适合您项目的集成方式  
3. 从小的改动开始，逐步集成
4. 使用调试工具验证功能

**推荐第一步**: 尝试渐进式集成，在现有Panel中添加状态管理的读取！