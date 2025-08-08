# SVG编辑器 Store 状态管理

## 概述

基于命令模式实现的状态管理系统，提供完整的undo/redo功能和全局状态管理。

## 使用方法

### 基础用法

```typescript
import { createEditorStore } from './store'

// 创建Store实例
const store = createEditorStore()

// 监听状态变化
const unsubscribe = store.subscribe('ui', event => {
  console.log('状态变化:', event.newState)
})

// 执行命令
await store.executeCommand('add-element', {
  id: 'rect1',
  type: 'rectangle',
  attrs: { x: 100, y: 100, width: 200, height: 150 },
  style: { fill: '#ff0000' },
  layerId: 'default-layer',
})

// 撤销操作
store.undo()

// 重做操作
store.redo()
```

## 命令种类

### 元素操作命令

- `add-element` - 添加元素
- `delete-element` - 删除元素
- `update-element` - 更新元素属性
- `move-element` - 移动元素
- `duplicate-element` - 复制元素

### 选择操作命令

- `select-elements` - 选择元素
- `clear-selection` - 清空选择
- `select-all` - 全选
- `invert-selection` - 反选
- `select-next-element` - 选择下一个元素
- `select-prev-element` - 选择上一个元素

### 画布操作命令

- `set-zoom` - 设置缩放
- `set-pan` - 设置平移
- `set-canvas-size` - 设置画布尺寸
- `reset-view` - 重置视图
- `fit-to-canvas` - 适应画布
- `toggle-grid` - 切换网格
- `set-grid-size` - 设置网格大小
- `toggle-snap-to-grid` - 切换网格吸附

## 状态结构

```typescript
interface EditorState {
  // 核心数据
  elements: ElementData[] // 所有图形元素
  selectedElementIds: string[] // 选中的元素ID
  selectedTool: string // 当前选择的工具

  // 画布设置
  canvasSize: Size // 画布尺寸
  zoom: number // 缩放级别
  pan: Point // 平移偏移

  // 图层管理
  layers: LayerData[] // 图层列表

  // 剪贴板
  clipboard: ElementData[] // 剪贴板内容

  // 网格和参考线
  grid: GridSettings // 网格设置
  guides: GuideData[] // 参考线列表

  // 文档信息
  document: DocumentInfo // 文档元数据
}
```

## 配置选项

```typescript
interface StoreConfig {
  maxHistorySize?: number // 最大历史记录数量（默认200）
  enableAutoMerge?: boolean // 是否启用命令自动合并（默认true）
  mergeTimeWindow?: number // 命令合并时间窗口（默认1000ms）
}
```

## API 参考

### EditorStore

#### 核心方法

- `getState(): Readonly<EditorState>` - 获取当前状态
- `executeCommand<T>(commandId: string, payload: T, description?: string): Promise<boolean>` - 执行命令
- `undo(): boolean` - 撤销操作
- `redo(): boolean` - 重做操作
- `canUndo(): boolean` - 检查是否可以撤销
- `canRedo(): boolean` - 检查是否可以重做

#### 命令管理

- `getCommand(commandId: string): Command | undefined` - 获取命令
- `getCommands(): Command[]` - 获取所有命令

#### 历史记录

- `getHistoryInfo()` - 获取历史记录信息
- `clearHistory(): void` - 清空历史记录

#### 事件监听

- `subscribe(id: string, listener: (event: StateChangeEvent) => void): () => void` - 订阅状态变化
- `unsubscribe(id: string): void` - 取消订阅

#### 数据管理

- `reset(): void` - 重置到初始状态
