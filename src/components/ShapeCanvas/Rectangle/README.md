# 矩形模块 (Rectangle Module)

矩形模块是 SVG 编辑器中的一个核心组件，允许用户在画布上绘制、编辑和操作矩形图形。该模块使用 Omi 和 Konva 库来实现交互式图形编辑功能。

## 功能概述

**绘制矩形**：用户可以通过工具栏选择矩形工具，并在画布上拖拽以绘制新的矩形。
**选择矩形**：用户可以点击画布上的矩形来选择它，以便进行进一步的编辑。
**编辑属性**：用户可以在工具栏中调整选中矩形的属性，包括填充颜色、边框颜色、边框宽度、尺寸和旋转角度。
**移动矩形**：用户可以拖拽选中的矩形到画布上的新位置。
**缩放和旋转**：用户可以通过工具栏中的控件来缩放和旋转选中的矩形。

## 组件结构

**Rectangle.tsx**：负责在 Konva 画布上渲染矩形，并处理与用户交互相关的逻辑。
**RectangleTool.tsx**：提供用户界面，允许用户设置矩形的属性和触发绘制操作。
**index.tsx**：将 Rectangle 和 RectangleTool 组件整合到形状画布中。

## 安装和使用

1. 确保你的项目中已经安装了 Omi 和 Konva 库。
2. 将矩形模块的代码集成到你的项目中。
3. 在你的应用中引入 `<rectangle-tool>` 和 `<rectangle-shape>` 组件。

## 代码示例

**Rectangle.tsx** 中的关键代码片段：

```typescript
@tag('rectangle-shape')
export default class Rectangle extends WeElement {
  // ...组件逻辑
  handleStageClick = (e: MouseEvent) => {
    // ...处理画布点击事件
  }

  initKonva() {
    // ...初始化 Konva 画布和层
  }

  updateRect() {
    // ...更新画布上的矩形状态
  }

  render() {
    return (
      <div id="konva-container" style={{ width: '100%', height: '100%' }}></div>
    )
  }
}
```

**RectangleTool.tsx** 中的关键代码片段：

```typescript
@tag('rectangle-tool')
export default class RectangleTool extends WeElement {
  // ...组件逻辑
  handleCreateRect = () => {
    // ...处理创建矩形的操作
  }

  render() {
    return (
      <div>
        <h3>矩形工具</h3>
        <button class="tool-btn" onClick={this.handleCreateRect}>创建矩形</button>
        {/* 其他属性设置控件 */}
      </div>
    )
  }
}
```

## 由 [Your Name](https://github.com/Pu-NINE-9) 维护
