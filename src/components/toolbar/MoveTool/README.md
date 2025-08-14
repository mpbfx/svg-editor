# MoveTool 组件

## 概述

MoveTool 是移动工具组件，提供选择、移动画布元素的功能。支持两种子工具：移动工具和手动工具，通过下拉菜单进行切换。

## 功能特性

### 🎯 核心功能

- **元素选择**：点击激活移动工具
- **工具切换**：支持移动工具和手动工具切换
- **下拉菜单**：提供工具选择界面
- **状态管理**：与全局工具状态同步

### 🔄 子工具

#### 1. 移动工具 (move)

- **图标**：十字箭头图标
- **功能**：选择和移动画布上的元素
- **用途**：精确的元素操作

#### 2. 手动工具 (hand)

- **图标**：手掌图标
- **功能**：画布拖拽和平移
- **用途**：画布视图导航

## 组件接口

### State 接口

```typescript
interface MoveToolState {
  isActive: boolean // 工具是否激活
  showDropdown: boolean // 是否显示下拉菜单
  selectedTool: string // 当前选中的子工具 ('move' | 'hand')
}
```

### 主要方法

#### 生命周期方法

- `install()` - 组件安装，订阅状态变化
- `uninstall()` - 组件卸载，清理订阅和事件

#### 交互方法

- `handleClick()` - 处理主按钮点击
- `handleDropdownClick(e: Event)` - 处理下拉箭头点击
- `handleToolSelect(tool: string)` - 处理子工具选择
- `handleDocumentClick(e: Event)` - 处理文档点击（关闭下拉菜单）

#### 渲染方法

- `getToolIcon(toolType: string)` - 根据工具类型返回对应图标

## 使用示例

```tsx
// 在工具栏中使用
<move-tool></move-tool>
```

## 交互流程

### 工具激活流程

```
用户点击 → handleClick() → 更新全局状态 → 触发tool-changed事件 → Canvas响应
```

### 子工具切换流程

```
点击下拉箭头 → 显示菜单 → 选择子工具 → 更新状态 → 关闭菜单 → 触发事件
```

### 菜单关闭流程

```
点击外部区域 → handleDocumentClick() → 关闭下拉菜单
```

## 图标系统

### 移动工具图标

```svg
<!-- 十字箭头图标 -->
<svg viewBox="0 0 117 117">
  <path d="M5.29318 58.5L26.8125 36.9807L33.7068 43.875..." />
</svg>
```

### 手动工具图标

```svg
<!-- 手掌图标 -->
<svg viewBox="0 0 91 91">
  <path d="M15.1667 34.125C15.1667 17.3724 28.7474 3.79166..." />
</svg>
```

### 下拉箭头图标

```svg
<!-- 向下箭头 -->
<svg viewBox="0 0 60 60">
  <path d="M30 39.2105L17.6256 26.8361L21.1611 23.3006..." />
</svg>
```

## 样式说明

### CSS 类结构

```css
.move-tool-container {
  /* 工具容器 */
}

.move-tool {
  /* 主工具按钮 */
}

.move-tool.active {
  /* 激活状态样式 */
}

.dropdown-arrow {
  /* 下拉箭头样式 */
}

.dropdown-menu {
  /* 下拉菜单容器 */
}

.dropdown-item {
  /* 菜单项样式 */
}
```

### 视觉状态

- **默认状态**：灰色图标，无背景
- **激活状态**：高亮背景，深色图标
- **悬停状态**：轻微背景变化
- **下拉展开**：菜单显示，箭头旋转

## 状态管理

### 与全局状态集成

```typescript
// 订阅全局状态变化
this.unsubscribe = toolbarState.subscribe((activeTool: ToolType) => {
  this.setState({ isActive: activeTool === 'move' })
})

// 更新全局状态
toolbarState.setActiveTool(newTool)
```

### 本地状态管理

- **isActive**：根据全局状态自动更新
- **showDropdown**：本地控制下拉菜单显示
- **selectedTool**：记住用户最后选择的子工具

## 事件系统

### 触发的事件

#### tool-changed 事件

```typescript
const event = new CustomEvent('tool-changed', {
  detail: { tool: newTool },
  bubbles: true,
})
document.dispatchEvent(event)
```

### 监听的事件

- **全局状态变化** - 通过toolbarState.subscribe
- **文档点击** - 用于关闭下拉菜单

## 技术实现

### 核心技术

- **状态订阅** - 响应式状态管理
- **事件委托** - 统一的事件处理
- **动态图标** - 根据状态切换图标
- **条件渲染** - 下拉菜单的显示控制

### 设计模式

- **观察者模式** - 状态订阅机制
- **策略模式** - 不同工具的图标策略
- **组合模式** - 主工具和子工具的组合

## 可访问性

### 键盘支持

- 支持Tab键导航
- 支持Enter键激活
- 支持Escape键关闭菜单

### 屏幕阅读器

- 提供适当的aria-label
- 状态变化的语音反馈

## 性能优化

### 事件优化

- **事件委托** - 减少事件监听器
- **防抖处理** - 避免频繁状态更新
- **事件清理** - 组件卸载时清理事件

### 渲染优化

- **条件渲染** - 按需渲染下拉菜单
- **图标缓存** - 避免重复创建SVG元素

## 扩展指南

### 添加新的子工具

1. **更新工具类型**

```typescript
type MoveSubTool = 'move' | 'hand' | 'new-tool'
```

2. **添加图标**

```typescript
getToolIcon(toolType: string) {
  switch (toolType) {
    case 'new-tool':
      return <path d="..." />
    // ...
  }
}
```

3. **添加菜单项**

```tsx
<div className="dropdown-item" onClick={() => this.handleToolSelect('new-tool')}>
  {/* 图标和文本 */}
</div>
```

## 注意事项

1. **事件冒泡**：下拉箭头点击需要阻止事件冒泡
2. **状态同步**：确保本地状态与全局状态保持一致
3. **内存泄漏**：及时清理事件监听器和状态订阅
4. **用户体验**：点击外部区域关闭下拉菜单

## 测试要点

### 功能测试

- [ ] 工具激活/取消激活
- [ ] 下拉菜单显示/隐藏
- [ ] 子工具切换
- [ ] 图标动态更新

### 交互测试

- [ ] 点击主按钮
- [ ] 点击下拉箭头
- [ ] 点击菜单项
- [ ] 点击外部区域

### 状态测试

- [ ] 全局状态同步
- [ ] 本地状态管理
- [ ] 事件触发

## 待优化项

- [ ] 添加工具快捷键支持
- [ ] 支持工具提示显示
- [ ] 添加工具使用统计
- [ ] 支持自定义工具图标
- [ ] 添加工具分组功能
