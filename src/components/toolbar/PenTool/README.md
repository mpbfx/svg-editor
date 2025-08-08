# PenTool 组件

## 概述

PenTool 是画笔工具组件，提供自由绘制功能。用户可以使用此工具在画布上绘制自由线条和路径。

## 功能特性

### 🎨 核心功能
- **自由绘制**：支持鼠标/触摸自由绘制
- **工具激活**：点击激活画笔工具
- **状态管理**：与全局工具状态同步
- **视觉反馈**：激活状态的视觉指示

### ✏️ 绘制特性
- **流畅线条**：平滑的绘制体验
- **实时预览**：绘制过程实时显示
- **路径记录**：记录完整的绘制路径

## 组件接口

### State 接口

```typescript
interface PenToolState {
  isActive: boolean  // 工具是否激活
}
```

### 主要方法

#### 生命周期方法
- `install()` - 组件安装，订阅状态变化
- `uninstall()` - 组件卸载，清理订阅

#### 交互方法
- `handleClick()` - 处理工具按钮点击

## 使用示例

```tsx
// 在工具栏中使用
<pen-tool></pen-tool>
```

## 交互流程

### 工具激活流程
```
用户点击 → handleClick() → 更新全局状态 → 触发tool-changed事件 → Canvas响应
```

### 绘制流程
```
激活画笔工具 → 在画布上按下鼠标 → 拖拽绘制 → 释放鼠标 → 完成路径
```

## 图标系统

### 画笔工具图标
```svg
<!-- 画笔图标 -->
<svg viewBox="0 0 24 24">
  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>
</svg>
```

### 图标特点
- **简洁设计**：清晰的画笔轮廓
- **识别性强**：易于识别的工具图标
- **状态变化**：激活时颜色变化

## 样式说明

### CSS 类结构
```css
.pen-tool {
  /* 画笔工具按钮样式 */
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: none;
  background: transparent;
  cursor: pointer;
  border-radius: 4px;
}

.pen-tool.active {
  /* 激活状态样式 */
  background-color: #e3f2fd;
  color: #1976d2;
}

.pen-tool:hover {
  /* 悬停状态样式 */
  background-color: #f5f5f5;
}

.pen-tool svg {
  /* 图标样式 */
  width: 20px;
  height: 20px;
  fill: currentColor;
}
```

### 视觉状态
- **默认状态**：透明背景，灰色图标
- **激活状态**：蓝色背景，深蓝色图标
- **悬停状态**：浅灰色背景
- **禁用状态**：半透明显示

## 状态管理

### 与全局状态集成
```typescript
// 订阅全局状态变化
this.unsubscribe = toolbarState.subscribe((activeTool: ToolType) => {
  this.setState({ isActive: activeTool === 'pen' })
})

// 更新全局状态
toolbarState.setActiveTool('pen')
```

### 状态流转
```
未激活 → 点击按钮 → 激活状态 → 切换其他工具 → 未激活
```

## 事件系统

### 触发的事件

#### tool-changed 事件
```typescript
const event = new CustomEvent('tool-changed', {
  detail: { tool: 'pen' },
  bubbles: true,
})
document.dispatchEvent(event)
```

### 事件处理
- **工具激活**：通知Canvas组件切换到绘制模式
- **状态同步**：与其他工具组件保持状态一致性

## 与Canvas的协作

### 绘制模式激活
当PenTool激活时，Canvas组件会：

1. **切换绘制模式**：启用自由绘制功能
2. **鼠标事件处理**：监听鼠标按下、移动、释放事件
3. **路径创建**：创建SVG路径元素
4. **实时更新**：绘制过程中实时更新路径

### 绘制数据结构
```typescript
interface DrawingPath {
  id: string          // 路径唯一标识
  points: Point[]     // 路径点集合
  strokeColor: string // 线条颜色
  strokeWidth: number // 线条宽度
  opacity: number     // 透明度
}

interface Point {
  x: number  // X坐标
  y: number  // Y坐标
}
```

## 技术实现

### 核心技术
- **状态订阅** - 响应式状态管理
- **事件驱动** - 基于事件的工具切换
- **SVG绘制** - 使用SVG路径进行绘制
- **实时渲染** - 绘制过程的实时反馈

### 设计模式
- **观察者模式** - 状态变化的订阅机制
- **命令模式** - 绘制操作的封装
- **策略模式** - 不同绘制策略的切换

## 绘制算法

### 路径平滑
```typescript
// 贝塞尔曲线平滑算法
function smoothPath(points: Point[]): string {
  if (points.length < 2) return ''
  
  let path = `M ${points[0].x} ${points[0].y}`
  
  for (let i = 1; i < points.length - 1; i++) {
    const cp1x = points[i].x
    const cp1y = points[i].y
    const cp2x = (points[i].x + points[i + 1].x) / 2
    const cp2y = (points[i].y + points[i + 1].y) / 2
    
    path += ` Q ${cp1x} ${cp1y} ${cp2x} ${cp2y}`
  }
  
  return path
}
```

### 性能优化
- **点位简化**：减少冗余的路径点
- **批量更新**：避免频繁的DOM操作
- **内存管理**：及时清理临时绘制数据

## 可访问性

### 键盘支持
- **Tab导航**：支持键盘Tab键导航
- **Enter激活**：支持Enter键激活工具
- **快捷键**：支持P键快速激活画笔工具

### 屏幕阅读器
```html
<button 
  aria-label="画笔工具"
  aria-pressed="false"
  role="button"
>
  <!-- 图标内容 -->
</button>
```

## 扩展功能

### 画笔属性配置
```typescript
interface PenSettings {
  strokeWidth: number    // 线条宽度
  strokeColor: string    // 线条颜色
  opacity: number        // 透明度
  lineCap: 'round' | 'square' | 'butt'  // 线条端点样式
  lineJoin: 'round' | 'bevel' | 'miter' // 线条连接样式
}
```

### 绘制模式
- **自由绘制**：跟随鼠标轨迹绘制
- **直线模式**：绘制直线
- **曲线模式**：绘制贝塞尔曲线

## 性能监控

### 关键指标
- **绘制延迟**：从鼠标移动到路径更新的延迟
- **内存使用**：绘制过程中的内存占用
- **渲染帧率**：绘制时的页面帧率

### 优化策略
- **节流处理**：限制鼠标事件的处理频率
- **虚拟化**：大量路径点的虚拟化处理
- **缓存机制**：缓存常用的绘制数据

## 测试要点

### 功能测试
- [ ] 工具激活/取消激活
- [ ] 绘制功能正常
- [ ] 状态同步正确
- [ ] 事件触发正常

### 性能测试
- [ ] 长时间绘制性能
- [ ] 大量路径点处理
- [ ] 内存泄漏检测

### 兼容性测试
- [ ] 不同浏览器兼容性
- [ ] 移动设备触摸支持
- [ ] 高DPI屏幕适配

## 注意事项

1. **内存管理**：及时清理绘制过程中的临时数据
2. **性能优化**：避免频繁的DOM操作和重绘
3. **事件清理**：组件卸载时清理所有事件监听器
4. **状态一致性**：确保工具状态与全局状态保持同步

## 待优化项

- [ ] 支持画笔压感检测
- [ ] 添加撤销/重做功能
- [ ] 支持多种画笔样式
- [ ] 添加绘制预览功能
- [ ] 支持画笔设置面板
- [ ] 添加绘制性能优化
- [ ] 支持向量化绘制结果