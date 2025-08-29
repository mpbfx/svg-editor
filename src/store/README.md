# Store 全局状态管理规范

基于 Omi 原生 Signal 的全局响应式状态管理规范，为 SVG 编辑器提供统一的状态管理标准。

## 📁 **模块结构参考**

```
src/store/
├── index.ts          # 统一出口，整合所有模块
├── uiState.ts        # 状态管理规范示例（完整实现）
├── shapesState.ts    # 图形状态管理
├── historyState.ts   # 历史记录管理
└── README.md         # 使用规范文档
```

## 🚀 **快速开始**

### 1. 导入状态

1. 导入状态与操作
   在任何组件（类组件或函数组件）中，直接从@/store导入所需的signal和action。

```typescript
// 导入UI状态（规范示例）
import { zoomLevel, zoomIn, zoomOut, zoomPercentage } from '@/store'
```

### 2. 在组件中使用

Omi的响应式系统会自动追踪.value的访问，并在其变化时精准更新UI。

```typescript
// 函数组件中使用
// 示例：一个显示和控制缩放的状态栏组件
import { zoomIn, zoomOut, zoomPercentage } from '@/store'

export function StatusBar() {
  return (
    <div className="status-bar">
      <div className="zoom-control">
        <button onClick={zoomOut}>-</button>
        {/* 直接使用 computed signal 的 .value 进行渲染 */}
        <span>{zoomPercentage.value}</span>
        <button onClick={zoomIn}>+</button>
      </div>
    </div>
  )
}
```

## 📋 **规范详解**

### UI 状态管理规范示例 (`uiState.ts`)

**state定义规范**

```typescript
// file: src/store/uiState.ts

import { signal, computed } from 'omi'

// 1. 使用 signal() 创建独立的、响应式的状态单元
export const activeTool = signal<string>('select')

// 画布缩放级别，以数字表示（例如 1 代表 100%）
export const zoomLevel = signal(1)

// 2. 使用 computed() 基于其他signal创建派生状态 (计算属性)
// 根据 zoomLevel 派生出用于UI展示的百分比字符串
export const zoomPercentage = computed(() => {
  return `${Math.round(zoomLevel.value * 100)}%`
})
```

**Action定义规范**

```typescript
// file: src/store/uiState.ts (续)

// 1. 基础操作函数
export const setActiveTool = (toolName: string) => {
  activeTool.value = toolName
}

export const setZoom = (level: number) => {
  // 可以在Action中封装业务逻辑，如边界保护
  const clampedLevel = Math.max(0.1, Math.min(level, 16)) // 限制在10%到1600%
  zoomLevel.value = clampedLevel
}

// 2. 复合操作函数 (可以调用其他Action)
export const zoomIn = () => {
  setZoom(zoomLevel.value + 0.25)
}

export const zoomOut = () => {
  setZoom(zoomLevel.value - 0.25)
}
```

## 🔧 **最佳实践**

### 1. **状态访问**

```typescript
// ✅ 正确：在组件中直接导入需要的 signal
// ✅ 正确：在组件中直接导入需要的 signal
import { zoomLevel } from '@/store'

// ✅ 正确：在模板或JS逻辑中通过 .value 访问其值
const currentZoom = zoomLevel.value
```

### 2. **状态修改**

Omi Signal 对于数组和对象的“原地修改”（如 `push`, `splice`）**不会自动触发更新**。因此，我们有两种选择，**强烈推荐第一种**。

```typescript
import { setZoom, addElement } from '@/store'
setZoom(1.5)
executeWithHistory('添加矩形', () => {
  addElement({
    id: 'rect1',
    type: 'rectangle',
    attrs: { width: 200, height: 150 },
    style: { fill: '#ff0000' },
    transform: { x: 100, y: 100, rotation: 0, scaleX: 1, scaleY: 1 },
    layerId: 'default-layer',
  })
})
```

**API 参考**

### UI状态 (`uiState.ts`)

#### 状态

- `activeTool: Signal<ToolType>` - 当前选择的工具
- `zoomLevel: Signal<number>` - 缩放级别
- `panPosition: Signal<Point>` - 平移位置
- `canvasSize: Signal<Size>` - 画布尺寸
- `gridSettings: Signal<GridSettings>` - 网格设置

#### 计算属性

- `zoomPercentage: Computed<string>` - 缩放百分比字符串
- `viewportTransform: Computed<object>` - 视口变换矩阵

#### 操作函数

- `setActiveTool(toolName: ToolType)` - 设置活动工具
- `setZoom(level: number)` - 设置缩放级别
- `zoomIn()` - 放大
- `zoomOut()` - 缩小
- `setPan(position: Point)` - 设置平移位置
- `resetView()` - 重置视图
- `snapToGrid(point: Point): Point` - 网格吸附

### 图形状态 (`shapesState.ts`)

#### 状态

- `elements: Signal<ElementData[]>` - 所有图形元素
- `selectedElementIds: Signal<string[]>` - 选中的元素ID
- `layers: Signal<LayerData[]>` - 图层列表

#### 计算属性

- `selectedElements: Computed<ElementData[]>` - 选中的元素对象
- `selectionInfo: Computed<object>` - 选择状态信息
- `elementsStats: Computed<object>` - 元素统计信息

#### 操作函数

- `addElement(element: ElementData)` - 添加元素
- `deleteElement(elementId: string)` - 删除元素
- `updateElement(elementId: string, updates: Partial<ElementData>)` - 更新元素
- `moveElement(elementId: string, x: number, y: number)` - 移动元素
- `moveElements(elementIds: string[], deltaX: number, deltaY: number)` - 批量移动元素
- `selectElement(elementId: string)` - 选择元素
- `clearSelection()` - 清空选择
- `getElementBounds(elementId: string)` - 获取元素边界框
- `getSelectionBounds()` - 获取选择边界框

### 历史记录 (`historyState.ts`)

#### 状态

- `historyItems: Signal<HistoryItem[]>` - 历史记录列表
- `currentHistoryIndex: Signal<number>` - 当前历史记录索引
- `maxHistorySize: Signal<number>` - 最大历史记录数量
- `isUndoRedoing: Signal<boolean>` - 是否正在执行undo/redo操作
- `booleanResults: Signal<BooleanResultSnapshot[]>` - 布尔运算结果集合

#### 计算属性

- `historyInfo: Computed<object>` - 历史记录信息
- `historyList: Computed<object[]>` - 用于UI显示的历史记录列表

#### 操作函数

- `undo(): boolean` - 撤销操作
- `redo(): boolean` - 重做操作
- `addHistoryItem(description: string)` - 添加历史记录
- `executeWithHistory<T>(description: string, operation: () => T): T` - 执行操作并自动添加历史记录
- `jumpToHistory(index: number): boolean` - 跳转到指定历史记录
- `setMaxHistorySize(size: number)` - 设置最大历史记录数量
- `restoreFromStorage(): Promise<boolean>` - 从本地存储恢复历史记录
- `addBooleanResult(pathData: string): string` - 添加布尔运算结果
- `clearBooleanResults()` - 清除所有布尔运算结果

#### 事件

HistoryPanel组件会触发以下自定义事件：

- `history-item-selected` - 当用户点击历史记录项时触发
- `history-panel-toggled` - 当用户切换历史记录面板开/关状态时触发

#### 使用示例

```
// 撤销操作
import { undo } from '@/store/historyState'

if (undo()) {
  console.log('撤销成功')
} else {
  console.log('无法撤销')
}

// 重做操作
import { redo } from '@/store/historyState'

if (redo()) {
  console.log('重做成功')
} else {
  console.log('无法重做')
}

// 执行操作并自动添加历史记录
import { executeWithHistory } from '@/store/historyState'

executeWithHistory('添加矩形', () => {
  // 添加元素的逻辑
  addElement({
    id: 'rect1',
    type: 'rectangle',
    attrs: { width: 100, height: 100 },
    style: { fill: '#3b82f6' }
  })
})

// 跳转到指定历史记录
import { jumpToHistory } from '@/store/historyState'

// 跳转到历史记录列表中的第3个记录
jumpToHistory(2)

// 跳转到初始状态
jumpToHistory(-1)
```

**使用示例**

### 创建图形元素

```typescript
import { effect } from 'omi'
import { zoomLevel } from '@/store'

// effect 会在 zoomLevel.value 变化时，自动重新执行
const dispose = effect(() => {
  console.log('Zoom level changed to:', zoomLevel.value)
  // 示例：将用户偏好的缩放级别存入本地存储
  localStorage.setItem('user-preferred-zoom', String(zoomLevel.value))
})

// 注意: 在组件卸载时，应调用 dispose() 函数来清理副作用，防止内存泄漏。
```

### 4. **类型安全**

```
// ✅ 正确：使用类型约束
export const currentTheme = signal<'light' | 'dark'>('light')

// ✅ 正确：使用接口定义
export interface Shape {
  id: string
  type: string
  // ...
}
```

## 📝 **注意事项**

1. **避免循环依赖**：模块间不要相互导入
2. **性能优化**：合理使用 `computed` 和 `effect`
3. **内存管理**：及时清理不需要的 `effect`
4. **调试友好**：使用有意义的信号名称和描述

## 🚀 **扩展指南**

### 添加新的状态模块

1. 创建新的状态文件：`src/store/newModule.ts`
2. 参考 `uiState.ts` 的规范实现
3. 在 `src/store/index.ts` 中导出
4. 更新此文档
