# Canvas 组件

## 概述

Canvas 组件是 SVG 编辑器的核心绘图区域，负责处理所有的绘图操作、形状管理和用户交互。

## 功能特性

### 🎨 绘图功能
- **多种形状绘制**：支持矩形、圆形、三角形、直线绘制等
- **自由绘画**：支持画笔工具进行自由绘制
- **文本编辑**：支持在画布上添加和编辑文本

### 📏 刻度尺系统
- **四周刻度尺**：顶部、底部、左侧、右侧完整刻度显示
- **精确测量**：每10像素小刻度，每50像素大刻度带数字标签
- **响应式更新**：随画布尺寸变化自动调整

### 🎯 交互功能
- **形状选择**：点击选择画布上的形状
- **拖拽移动**：支持拖拽移动选中的形状
- **实时预览**：绘制过程中实时显示形状轮廓

## 组件接口

### State 接口

```typescript
interface CanvasState {
  currentTool: string           // 当前激活的工具
  isDrawing: boolean            // 是否正在绘制
  shapes: any[]                 // 画布上的所有形状
  selectedShapeId: number | null // 当前选中的形状ID
  isDragging: boolean           // 是否正在拖拽
  dragOffset: { x: number; y: number } // 拖拽偏移量
  isEditingText: boolean        // 是否正在编辑文本
  textInput: TextInput | null   // 文本输入状态
}
```

### 主要方法

#### 绘图方法
- `handleMouseDown(e: MouseEvent)` - 处理鼠标按下事件
- `handleMouseMove(e: MouseEvent)` - 处理鼠标移动事件
- `handleMouseUp(e: MouseEvent)` - 处理鼠标抬起事件
- `redrawCanvas()` - 重绘画布上的所有形状

#### 形状管理
- `getShapeAtPoint(x: number, y: number)` - 获取指定坐标的形状
- `createTextInput(x: number, y: number)` - 创建文本输入
- `finishTextInput()` - 完成文本输入

#### 刻度尺
- `renderRulerMarks(isHorizontal: boolean, length: number)` - 渲染刻度标记

## 使用示例

```tsx
// 在Layout组件中使用
<svg-canvas></svg-canvas>
```

## 事件监听

### 监听的事件
- `tool-changed` - 工具切换事件
- `resize` - 窗口大小变化事件

### 触发的事件
- `shape-selected` - 形状选择事件
- `shape-moved` - 形状移动事件

## 样式说明

### CSS 类
- `.canvas-container` - 画布容器，使用Grid布局
- `.ruler` - 刻度尺基础样式
- `.ruler-top/.ruler-bottom/.ruler-left/.ruler-right` - 四个方向的刻度尺
- `.ruler-corner` - 四个角落的装饰区域
- `.ruler-mark` - 刻度标记
- `.ruler-number` - 刻度数字

### 布局结构
```
┌─────────┬─────────────┬─────────┐
│ corner  │ ruler-top   │ corner  │
├─────────┼─────────────┼─────────┤
│ ruler-  │   canvas    │ ruler-  │
│ left    │             │ right   │
├─────────┼─────────────┼─────────┤
│ corner  │ ruler-bottom│ corner  │
└─────────┴─────────────┴─────────┘
```

## 技术实现

### 核心技术
- **Canvas API** - 使用HTML5 Canvas进行图形绘制
- **CSS Grid** - 使用Grid布局实现刻度尺系统
- **事件委托** - 统一处理鼠标事件

### 性能优化
- **防抖处理** - 窗口resize事件使用防抖
- **增量更新** - 只在必要时重绘画布
- **事件清理** - 组件卸载时清理所有事件监听器

## 注意事项

1. **坐标系统**：画布坐标系以左上角为原点
2. **事件处理**：需要考虑刻度尺占用的空间（30px）
3. **内存管理**：及时清理事件监听器避免内存泄漏
4. **浏览器兼容**：依赖现代浏览器的Canvas API支持

## 待优化项

- [ ] 添加撤销/重做功能
- [ ] 支持形状的复制粘贴
- [ ] 添加网格对齐功能
- [ ] 支持多选操作
- [ ] 添加缩放功能