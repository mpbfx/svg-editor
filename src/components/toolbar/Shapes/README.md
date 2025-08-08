# Shapes 组件

## 概述

Shapes 是形状工具组件，提供绘制几何形状的功能。支持矩形、圆形、三角形和直线等基本形状，通过下拉菜单进行形状切换。

## 功能特性

### 🔷 核心功能
- **形状绘制**：支持多种几何形状绘制
- **形状切换**：通过下拉菜单切换不同形状
- **工具激活**：点击激活形状工具
- **状态管理**：与全局工具状态同步

### 📐 支持的形状

#### 1. 矩形 (rectangle)
- **图标**：矩形轮廓
- **绘制方式**：拖拽定义矩形区域
- **特点**：支持正方形（按住Shift）

#### 2. 圆形 (circle)
- **图标**：圆形轮廓
- **绘制方式**：拖拽定义圆形半径
- **特点**：支持正圆（按住Shift）

#### 3. 三角形 (triangle)
- **图标**：三角形轮廓
- **绘制方式**：拖拽定义三角形区域
- **特点**：等腰三角形

#### 4. 直线 (line)
- **图标**：直线
- **绘制方式**：拖拽定义起点和终点
- **特点**：支持水平/垂直线（按住Shift）

## 组件接口

### State 接口

```typescript
interface ShapesState {
  isActive: boolean      // 工具是否激活
  showDropdown: boolean  // 是否显示下拉菜单
  selectedShape: string  // 当前选中的形状类型
}
```

### 主要方法

#### 生命周期方法
- `install()` - 组件安装，订阅状态变化
- `uninstall()` - 组件卸载，清理订阅和事件

#### 交互方法
- `handleClick()` - 处理主按钮点击
- `handleDropdownClick(e: Event)` - 处理下拉箭头点击
- `handleShapeSelect(shape: string)` - 处理形状选择
- `handleDocumentClick(e: Event)` - 处理文档点击（关闭下拉菜单）

#### 渲染方法
- `getShapeIcon(shapeType: string)` - 根据形状类型返回对应图标

## 使用示例

```tsx
// 在工具栏中使用
<shapes-tool></shapes-tool>
```

## 交互流程

### 工具激活流程
```
用户点击 → handleClick() → 更新全局状态 → 触发tool-changed事件 → Canvas响应
```

### 形状切换流程
```
点击下拉箭头 → 显示菜单 → 选择形状 → 更新状态 → 关闭菜单 → 触发事件
```

### 形状绘制流程
```
激活形状工具 → 选择形状类型 → 在画布上拖拽 → 生成形状 → 添加到画布
```

## 图标系统

### 矩形图标
```svg
<svg viewBox="0 0 24 24">
  <rect x="3" y="3" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"/>
</svg>
```

### 圆形图标
```svg
<svg viewBox="0 0 24 24">
  <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/>
</svg>
```

### 三角形图标
```svg
<svg viewBox="0 0 24 24">
  <path d="M12 2 L22 20 L2 20 Z" fill="none" stroke="currentColor" stroke-width="2"/>
</svg>
```

### 直线图标
```svg
<svg viewBox="0 0 24 24">
  <line x1="3" y1="21" x2="21" y2="3" stroke="currentColor" stroke-width="2"/>
</svg>
```

### 下拉箭头图标
```svg
<svg viewBox="0 0 60 60">
  <path d="M30 39.2105L17.6256 26.8361L21.1611 23.3006L30 31.1395L38.8389 23.3006L42.3744 26.8361L30 39.2105Z"/>
</svg>
```

## 样式说明

### CSS 类结构
```css
.shapes-tool-container {
  /* 形状工具容器 */
  position: relative;
  display: flex;
  align-items: center;
}

.shapes-tool {
  /* 主工具按钮 */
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

.shapes-tool.active {
  /* 激活状态样式 */
  background-color: #e3f2fd;
  color: #1976d2;
}

.dropdown-arrow {
  /* 下拉箭头样式 */
  width: 12px;
  height: 12px;
  margin-left: 4px;
  cursor: pointer;
}

.dropdown-menu {
  /* 下拉菜单容器 */
  position: absolute;
  top: 100%;
  left: 0;
  background: white;
  border: 1px solid #ccc;
  border-radius: 4px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.1);
  z-index: 1000;
}

.dropdown-item {
  /* 菜单项样式 */
  display: flex;
  align-items: center;
  padding: 8px 12px;
  cursor: pointer;
  white-space: nowrap;
}

.dropdown-item:hover {
  background-color: #f5f5f5;
}
```

### 视觉状态
- **默认状态**：透明背景，灰色图标
- **激活状态**：蓝色背景，深蓝色图标
- **悬停状态**：浅灰色背景
- **下拉展开**：菜单显示，箭头旋转

## 状态管理

### 与全局状态集成
```typescript
// 订阅全局状态变化
this.unsubscribe = toolbarState.subscribe((activeTool: ToolType) => {
  this.setState({ isActive: activeTool === 'shapes' })
})

// 更新全局状态
toolbarState.setActiveTool('shapes')
```

### 本地状态管理
- **isActive**：根据全局状态自动更新
- **showDropdown**：本地控制下拉菜单显示
- **selectedShape**：记住用户最后选择的形状类型

## 事件系统

### 触发的事件

#### tool-changed 事件
```typescript
const event = new CustomEvent('tool-changed', {
  detail: { 
    tool: 'shapes',
    subTool: selectedShape  // 具体的形状类型
  },
  bubbles: true,
})
document.dispatchEvent(event)
```

### 监听的事件
- **全局状态变化** - 通过toolbarState.subscribe
- **文档点击** - 用于关闭下拉菜单

## 与Canvas的协作

### 形状绘制模式
当Shapes工具激活时，Canvas组件会：

1. **切换绘制模式**：启用形状绘制功能
2. **鼠标事件处理**：监听拖拽事件
3. **形状预览**：拖拽过程中显示形状预览
4. **形状创建**：释放鼠标时创建最终形状

### 形状数据结构
```typescript
interface Shape {
  id: string           // 形状唯一标识
  type: ShapeType      // 形状类型
  x: number           // X坐标
  y: number           // Y坐标
  width: number       // 宽度
  height: number      // 高度
  fill: string        // 填充颜色
  stroke: string      // 边框颜色
  strokeWidth: number // 边框宽度
}

type ShapeType = 'rectangle' | 'circle' | 'triangle' | 'line'
```

## 形状绘制算法

### 矩形绘制
```typescript
function createRectangle(startPoint: Point, endPoint: Point): Shape {
  const x = Math.min(startPoint.x, endPoint.x)
  const y = Math.min(startPoint.y, endPoint.y)
  const width = Math.abs(endPoint.x - startPoint.x)
  const height = Math.abs(endPoint.y - startPoint.y)
  
  return {
    type: 'rectangle',
    x, y, width, height,
    // 其他属性...
  }
}
```

### 圆形绘制
```typescript
function createCircle(startPoint: Point, endPoint: Point): Shape {
  const centerX = startPoint.x
  const centerY = startPoint.y
  const radius = Math.sqrt(
    Math.pow(endPoint.x - startPoint.x, 2) + 
    Math.pow(endPoint.y - startPoint.y, 2)
  )
  
  return {
    type: 'circle',
    x: centerX - radius,
    y: centerY - radius,
    width: radius * 2,
    height: radius * 2,
    // 其他属性...
  }
}
```

### 三角形绘制
```typescript
function createTriangle(startPoint: Point, endPoint: Point): Shape {
  const width = Math.abs(endPoint.x - startPoint.x)
  const height = Math.abs(endPoint.y - startPoint.y)
  const x = Math.min(startPoint.x, endPoint.x)
  const y = Math.min(startPoint.y, endPoint.y)
  
  return {
    type: 'triangle',
    x, y, width, height,
    // 其他属性...
  }
}
```

## 技术实现

### 核心技术
- **状态订阅** - 响应式状态管理
- **事件委托** - 统一的事件处理
- **动态图标** - 根据选择切换图标
- **SVG绘制** - 使用SVG元素绘制形状

### 设计模式
- **观察者模式** - 状态订阅机制
- **工厂模式** - 形状对象的创建
- **策略模式** - 不同形状的绘制策略

## 性能优化

### 绘制优化
- **预览优化**：使用轻量级预览元素
- **批量更新**：避免频繁的DOM操作
- **内存管理**：及时清理临时绘制数据

### 事件优化
- **事件委托** - 减少事件监听器
- **防抖处理** - 避免频繁状态更新
- **事件清理** - 组件卸载时清理事件

## 可访问性

### 键盘支持
- **Tab导航**：支持键盘Tab键导航
- **Enter激活**：支持Enter键激活工具
- **方向键**：支持方向键选择形状

### 屏幕阅读器
```html
<button 
  aria-label="形状工具"
  aria-pressed="false"
  aria-haspopup="true"
  aria-expanded="false"
>
  <!-- 图标内容 -->
</button>
```

## 扩展指南

### 添加新形状

1. **定义形状类型**
```typescript
type ShapeType = 'rectangle' | 'circle' | 'triangle' | 'line' | 'polygon'
```

2. **添加图标**
```typescript
getShapeIcon(shapeType: string) {
  switch (shapeType) {
    case 'polygon':
      return <path d="..." />
    // ...
  }
}
```

3. **添加菜单项**
```tsx
<div className="dropdown-item" onClick={() => this.handleShapeSelect('polygon')}>
  {this.getShapeIcon('polygon')}
  <span>多边形</span>
</div>
```

4. **实现绘制逻辑**
```typescript
function createPolygon(points: Point[]): Shape {
  // 多边形创建逻辑
}
```

## 测试要点

### 功能测试
- [ ] 工具激活/取消激活
- [ ] 下拉菜单显示/隐藏
- [ ] 形状切换
- [ ] 形状绘制
- [ ] 图标动态更新

### 交互测试
- [ ] 点击主按钮
- [ ] 点击下拉箭头
- [ ] 点击菜单项
- [ ] 拖拽绘制形状
- [ ] 点击外部区域

### 绘制测试
- [ ] 各种形状绘制正确
- [ ] 形状尺寸计算准确
- [ ] 预览效果正常
- [ ] 最终形状生成正确

## 注意事项

1. **事件冒泡**：下拉箭头点击需要阻止事件冒泡
2. **状态同步**：确保本地状态与全局状态保持一致
3. **内存泄漏**：及时清理事件监听器和状态订阅
4. **用户体验**：点击外部区域关闭下拉菜单
5. **形状精度**：确保形状绘制的数学计算精确

## 待优化项

- [ ] 支持形状属性设置面板
- [ ] 添加更多形状类型（椭圆、多边形等）
- [ ] 支持形状的旋转和变形
- [ ] 添加形状对齐和分布功能
- [ ] 支持形状的复制和粘贴
- [ ] 添加形状的图层管理
- [ ] 支持形状的组合和分解