# Toolbar 组件

## 概述

Toolbar 组件是工具栏的容器组件，负责管理和协调各个工具组件的状态，处理工具切换事件。

## 功能特性

### 🛠️ 工具管理

- **工具状态管理**：统一管理当前激活的工具
- **事件协调**：监听和处理工具切换事件
- **组件集成**：集成所有工具子组件

### 🎯 交互功能

- **工具切换**：响应工具选择事件
- **状态同步**：保持工具状态的一致性
- **事件传播**：处理工具变化的事件传播

## 组件接口

### State 接口

```typescript
interface ToolbarState {
  activeTool: string | null // 当前激活的工具
}
```

### 主要方法

#### 生命周期方法

- `install()` - 组件安装时添加事件监听
- `uninstall()` - 组件卸载时清理事件监听

#### 事件处理

- `handleToolChange(e: any)` - 处理工具切换事件

## 包含的工具组件

### 1. MoveTool (移动工具)

- **标签**：`<move-tool>`
- **功能**：选择和移动画布上的元素
- **子工具**：移动、手动工具

### 2. PenTool (画笔工具)

- **标签**：`<pen-tool>`
- **功能**：自由绘制线条
- **特性**：支持不同笔刷样式

### 3. Shapes (形状工具)

- **标签**：`<shapes-tool>`
- **功能**：绘制几何形状
- **支持形状**：矩形、圆形、三角形、直线

### 4. Text (文本工具)

- **标签**：`<text-tool>`
- **功能**：添加和编辑文本
- **特性**：支持字体、大小设置

## 使用示例

```tsx
// 在Layout组件中使用
<div className="toolbar">
  <move-tool></move-tool>
  <pen-tool></pen-tool>
  <shapes-tool></shapes-tool>
  <text-tool></text-tool>
</div>
```

## 事件系统

### 监听的事件

#### tool-changed 事件

```typescript
// 事件结构
interface ToolChangeEvent {
  detail: {
    tool: string | null // 新激活的工具
  }
}

// 监听示例
document.addEventListener('tool-changed', e => {
  console.log('工具切换为:', e.detail.tool)
})
```

### 事件流程

```
用户点击工具 → 工具组件触发事件 → Toolbar监听事件 → 更新状态 → 通知其他组件
```

## 样式说明

### CSS 类结构

```css
.toolbar {
  /* 工具栏容器样式 */
}

.toolbar-tools {
  /* 工具按钮容器样式 */
}
```

### 布局特点

- **垂直排列**：工具按钮垂直排列
- **固定宽度**：工具栏宽度固定
- **间距统一**：工具间距保持一致

## 状态管理

### 状态流转

```
初始状态 (null) → 选择工具 → 激活状态 → 切换工具 → 新激活状态
```

### 状态同步

- **单向数据流**：状态从Toolbar流向子组件
- **事件驱动**：通过事件系统保持状态同步
- **全局状态**：与ToolbarState集成

## 技术实现

### 核心技术

- **事件委托** - 统一处理工具切换事件
- **组件组合** - 集成多个工具子组件
- **状态管理** - 维护工具激活状态

### 设计模式

- **观察者模式** - 事件监听和状态更新
- **组合模式** - 工具组件的组合管理

## 与其他组件的关系

### 上级组件

- **Layout** - 在布局中使用Toolbar

### 下级组件

- **MoveTool** - 移动工具组件
- **PenTool** - 画笔工具组件
- **Shapes** - 形状工具组件
- **Text** - 文本工具组件

### 协作组件

- **Canvas** - 接收工具切换事件
- **ToolbarState** - 全局状态管理

## 配置选项

### 工具配置

```typescript
// 可配置的工具列表
const TOOLS = [
  { component: 'move-tool', name: '移动工具' },
  { component: 'pen-tool', name: '画笔工具' },
  { component: 'shapes-tool', name: '形状工具' },
  { component: 'text-tool', name: '文本工具' },
]
```

## 扩展指南

### 添加新工具

1. **创建工具组件**

```typescript
@tag('new-tool')
export default class NewTool extends Component {
  // 工具实现
}
```

2. **注册到Toolbar**

```tsx
<div className="toolbar-tools">
  {/* 现有工具 */}
  <new-tool></new-tool>
</div>
```

3. **更新事件处理**

```typescript
// 在ToolbarState中添加新工具类型
export type ToolType = 'move' | 'pen' | 'shapes' | 'text' | 'new-tool' | null
```

## 性能优化

### 事件优化

- **事件委托** - 减少事件监听器数量
- **防抖处理** - 避免频繁的状态更新

### 渲染优化

- **条件渲染** - 只渲染必要的组件
- **状态缓存** - 避免不必要的重新渲染

## 注意事项

1. **事件清理**：组件卸载时必须清理事件监听器
2. **状态一致性**：确保工具状态在各组件间保持一致
3. **内存泄漏**：避免事件监听器导致的内存泄漏
4. **工具冲突**：确保同时只有一个工具处于激活状态

## 待优化项

- [ ] 支持工具的快捷键操作
- [ ] 添加工具提示功能
- [ ] 支持工具的自定义排序
- [ ] 添加工具分组功能
- [ ] 支持工具的禁用状态
