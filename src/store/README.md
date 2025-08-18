# SVG编辑器 Store 状态管理

基于 **Omi Signal** 的全局状态管理

**模块结构**

```
src/store/
├── index.ts          # 统一出口，整合所有模块
├── types.ts          # 类型定义
├── uiState.ts        # UI状态管理（缩放、平移、工具等）
├── shapesState.ts    # 图形状态管理（元素、选择、图层）
├── historyState.ts   # 历史记录管理（undo/redo）
└── README.md         # 使用文档
```

**快速开始**

### 1. 在组件中使用状态

```typescript
import { zoomLevel, zoomIn, zoomOut, zoomPercentage } from '@/store'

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

### 2. 执行操作

```typescript
import { executeWithHistory, undo, redo } from '@/store'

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

// 撤销重做
undo()
redo()
```

**核心模块详解**

### 1. UI状态管理 (`uiState.ts`)

管理编辑器的UI相关状态，如缩放、平移、工具选择等。

```typescript
// 基础状态
export const activeTool = signal<ToolType>('select')
export const zoomLevel = signal<number>(1)
export const panPosition = signal<Point>({ x: 0, y: 0 })

// 计算属性
export const zoomPercentage = computed(() => {
  return `${Math.round(zoomLevel.value * 100)}%`
})

// 操作函数
export const setZoom = (level: number) => {
  const clampedLevel = Math.max(0.1, Math.min(level, 16))
  zoomLevel.value = clampedLevel
}
```

**主要功能：**

- 工具选择（select, rectangle, circle, line, text, pen, hand）
- 缩放控制（10% - 1600%）
- 平移控制
- 画布尺寸管理
- 侧边栏、工具栏显示控制
- 网格设置和吸附
- 坐标转换工具

### 2. 图形状态管理 (`shapesState.ts`)

管理图形元素、选择状态、图层等核心数据。

```typescript
// 基础状态
export const elements = signal<ElementData[]>([])
export const selectedElementIds = signal<string[]>([])
export const layers = signal<LayerData[]>([])

// 计算属性
export const selectedElements = computed(() => {
  const elementMap = new Map(elements.value.map(el => [el.id, el]))
  return selectedElementIds.value.map(id => elementMap.get(id)).filter(Boolean) as ElementData[]
})

// 操作函数
export const addElement = (element: ElementData) => {
  elements.value = [...elements.value, element]
  setSelectedElements([element.id])
}
```

**主要功能：**

- 元素管理（添加、删除、更新、移动、复制）
- 选择管理（单选、多选、全选、反选）
- 图层管理（创建、删除、重命名、排序）
- 剪贴板操作（复制、剪切、粘贴）
- 边界框计算
- 元素查询和统计

### 3. 历史记录管理 (`historyState.ts`)

基于状态快照实现的undo/redo功能。

```typescript
// 基础状态
export const historyItems = signal<HistoryItem[]>([])
export const currentHistoryIndex = signal<number>(-1)

// 操作函数
export const undo = (): boolean => {
  currentHistoryIndex.value--；
  // 应用历史快照...
  return true；
}
```

**最佳实践**

### 1. **状态访问**

```typescript
import { zoomLevel, selectedElements } from '@/store'

const currentZoom = zoomLevel.value
const selected = selectedElements.value
```

### 2. **状态修改**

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

#### 计算属性

- `historyInfo: Computed<object>` - 历史记录信息

#### 操作函数

- `undo(): boolean` - 撤销操作
- `redo(): boolean` - 重做操作
- `addHistoryItem(description: string)` - 添加历史记录
- `executeWithHistory<T>(description: string, operation: () => T): T` - 执行操作
- `jumpToHistory(index: number): boolean` - 跳转到指定历史记录

**使用示例**

### 创建图形元素

```typescript
import { executeWithHistory, addElement } from '@/store'

// 创建矩形
executeWithHistory('添加矩形', () => {
  addElement({
    id: `rect_${Date.now()}`,
    type: 'rectangle',
    attrs: {
      width: 200,
      height: 150,
      rx: 5, // 圆角
      ry: 5,
    },
    style: {
      fill: '#ff6b6b',
      stroke: '#333',
      strokeWidth: 2,
    },
    transform: {
      x: 100,
      y: 100,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    },
    layerId: 'default-layer',
  })
})
```
