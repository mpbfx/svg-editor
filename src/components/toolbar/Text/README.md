# Text 组件

## 概述

Text 是文本工具组件，提供在画布上添加和编辑文本的功能。用户可以使用此工具在画布上创建文本元素，并进行实时编辑。

## 功能特性

### 📝 核心功能
- **文本添加**：在画布上点击添加文本
- **实时编辑**：双击文本进行实时编辑
- **工具激活**：点击激活文本工具
- **状态管理**：与全局工具状态同步

### ✏️ 文本特性
- **多行支持**：支持多行文本输入
- **字体设置**：支持字体、大小、颜色设置
- **文本对齐**：支持左对齐、居中、右对齐
- **文本样式**：支持粗体、斜体、下划线

## 组件接口

### State 接口

```typescript
interface TextState {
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
<text-tool></text-tool>
```

## 交互流程

### 工具激活流程
```
用户点击 → handleClick() → 更新全局状态 → 触发tool-changed事件 → Canvas响应
```

### 文本添加流程
```
激活文本工具 → 在画布上点击 → 显示文本输入框 → 输入文本 → 确认创建
```

### 文本编辑流程
```
双击文本元素 → 进入编辑模式 → 修改文本内容 → 点击外部确认 → 更新文本
```

## 图标系统

### 文本工具图标
```svg
<!-- 文本图标 -->
<svg viewBox="0 0 24 24">
  <path d="M5 4v3h5.5v12h3V7H19V4H5z"/>
</svg>
```

### 图标特点
- **简洁设计**：清晰的文本符号
- **识别性强**：易于识别的T字形图标
- **状态变化**：激活时颜色变化

## 样式说明

### CSS 类结构
```css
.text-tool {
  /* 文本工具按钮样式 */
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

.text-tool.active {
  /* 激活状态样式 */
  background-color: #e3f2fd;
  color: #1976d2;
}

.text-tool:hover {
  /* 悬停状态样式 */
  background-color: #f5f5f5;
}

.text-tool svg {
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
  this.setState({ isActive: activeTool === 'text' })
})

// 更新全局状态
toolbarState.setActiveTool('text')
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
  detail: { tool: 'text' },
  bubbles: true,
})
document.dispatchEvent(event)
```

### 事件处理
- **工具激活**：通知Canvas组件切换到文本模式
- **状态同步**：与其他工具组件保持状态一致性

## 与Canvas的协作

### 文本模式激活
当Text工具激活时，Canvas组件会：

1. **切换文本模式**：启用文本添加功能
2. **点击事件处理**：监听画布点击事件
3. **文本框创建**：在点击位置创建文本输入框
4. **编辑模式**：支持文本的实时编辑

### 文本数据结构
```typescript
interface TextElement {
  id: string          // 文本唯一标识
  content: string     // 文本内容
  x: number          // X坐标
  y: number          // Y坐标
  fontSize: number   // 字体大小
  fontFamily: string // 字体族
  fontWeight: string // 字体粗细
  fontStyle: string  // 字体样式
  fill: string       // 文本颜色
  textAnchor: string // 文本对齐方式
  opacity: number    // 透明度
}
```

### 文本输入框
```typescript
interface TextInput {
  element: HTMLTextAreaElement  // 输入框元素
  x: number                    // 输入框X坐标
  y: number                    // 输入框Y坐标
  width: number               // 输入框宽度
  height: number              // 输入框高度
  fontSize: number            // 字体大小
  fontFamily: string          // 字体族
}
```

## 技术实现

### 核心技术
- **状态订阅** - 响应式状态管理
- **事件驱动** - 基于事件的工具切换
- **DOM操作** - 动态创建和管理文本输入框
- **SVG文本** - 使用SVG text元素显示文本

### 设计模式
- **观察者模式** - 状态变化的订阅机制
- **命令模式** - 文本操作的封装
- **策略模式** - 不同文本样式的处理

## 文本处理算法

### 文本尺寸计算
```typescript
function calculateTextSize(text: string, fontSize: number, fontFamily: string): { width: number, height: number } {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  context.font = `${fontSize}px ${fontFamily}`
  
  const metrics = context.measureText(text)
  const width = metrics.width
  const height = fontSize * 1.2 // 行高估算
  
  return { width, height }
}
```

### 多行文本处理
```typescript
function wrapText(text: string, maxWidth: number, fontSize: number, fontFamily: string): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let currentLine = ''
  
  for (const word of words) {
    const testLine = currentLine + (currentLine ? ' ' : '') + word
    const { width } = calculateTextSize(testLine, fontSize, fontFamily)
    
    if (width > maxWidth && currentLine) {
      lines.push(currentLine)
      currentLine = word
    } else {
      currentLine = testLine
    }
  }
  
  if (currentLine) {
    lines.push(currentLine)
  }
  
  return lines
}
```

### 文本输入框定位
```typescript
function positionTextInput(x: number, y: number, fontSize: number): { left: string, top: string } {
  const canvasRect = canvas.getBoundingClientRect()
  const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop
  
  const left = canvasRect.left + scrollLeft + x
  const top = canvasRect.top + scrollTop + y - fontSize
  
  return {
    left: `${left}px`,
    top: `${top}px`
  }
}
```

## 文本编辑功能

### 实时编辑
```typescript
class TextEditor {
  private textInput: HTMLTextAreaElement
  private textElement: SVGTextElement
  
  startEdit(textElement: SVGTextElement) {
    this.textElement = textElement
    this.createTextInput()
    this.positionInput()
    this.focusInput()
  }
  
  private createTextInput() {
    this.textInput = document.createElement('textarea')
    this.textInput.value = this.textElement.textContent || ''
    this.textInput.style.position = 'absolute'
    this.textInput.style.border = 'none'
    this.textInput.style.outline = 'none'
    this.textInput.style.background = 'transparent'
    this.textInput.style.resize = 'none'
    this.textInput.style.overflow = 'hidden'
    
    document.body.appendChild(this.textInput)
  }
  
  private positionInput() {
    const rect = this.textElement.getBoundingClientRect()
    const { left, top } = positionTextInput(rect.x, rect.y, 16)
    
    this.textInput.style.left = left
    this.textInput.style.top = top
  }
  
  finishEdit() {
    const newText = this.textInput.value
    this.textElement.textContent = newText
    
    document.body.removeChild(this.textInput)
    this.textInput = null
    this.textElement = null
  }
}
```

## 可访问性

### 键盘支持
- **Tab导航**：支持键盘Tab键导航
- **Enter激活**：支持Enter键激活工具
- **快捷键**：支持T键快速激活文本工具
- **编辑快捷键**：支持Ctrl+A全选、Ctrl+C复制等

### 屏幕阅读器
```html
<button 
  aria-label="文本工具"
  aria-pressed="false"
  role="button"
>
  <!-- 图标内容 -->
</button>
```

## 文本样式配置

### 字体设置
```typescript
interface FontSettings {
  fontFamily: string     // 字体族
  fontSize: number       // 字体大小
  fontWeight: string     // 字体粗细 ('normal' | 'bold')
  fontStyle: string      // 字体样式 ('normal' | 'italic')
  textDecoration: string // 文本装饰 ('none' | 'underline')
}
```

### 文本对齐
```typescript
type TextAlign = 'start' | 'middle' | 'end'

function setTextAlign(textElement: SVGTextElement, align: TextAlign) {
  textElement.setAttribute('text-anchor', align)
}
```

### 颜色设置
```typescript
function setTextColor(textElement: SVGTextElement, color: string) {
  textElement.setAttribute('fill', color)
}
```

## 性能优化

### 文本渲染优化
- **虚拟化**：大量文本的虚拟化渲染
- **缓存机制**：缓存文本尺寸计算结果
- **批量更新**：避免频繁的DOM操作

### 内存管理
- **输入框清理**：及时清理临时创建的输入框
- **事件清理**：清理文本编辑相关的事件监听器
- **引用清理**：避免循环引用导致的内存泄漏

## 扩展功能

### 富文本支持
```typescript
interface RichTextElement extends TextElement {
  spans: TextSpan[]  // 文本片段
}

interface TextSpan {
  text: string       // 文本内容
  start: number      // 起始位置
  end: number        // 结束位置
  style: TextStyle   // 样式信息
}
```

### 文本效果
- **阴影效果**：文本阴影
- **描边效果**：文本描边
- **渐变填充**：渐变色文本
- **路径文本**：沿路径排列的文本

## 测试要点

### 功能测试
- [ ] 工具激活/取消激活
- [ ] 文本添加功能
- [ ] 文本编辑功能
- [ ] 文本样式设置
- [ ] 多行文本支持

### 交互测试
- [ ] 点击工具按钮
- [ ] 点击画布添加文本
- [ ] 双击文本编辑
- [ ] 键盘快捷键
- [ ] 文本输入框操作

### 兼容性测试
- [ ] 不同浏览器兼容性
- [ ] 不同字体支持
- [ ] 移动设备适配
- [ ] 高DPI屏幕适配

## 注意事项

1. **输入框管理**：确保文本输入框的正确创建和销毁
2. **事件冲突**：避免文本编辑事件与其他工具事件冲突
3. **字体加载**：处理自定义字体的异步加载
4. **文本溢出**：处理长文本的显示和编辑
5. **内存泄漏**：及时清理DOM元素和事件监听器

## 待优化项

- [ ] 支持富文本编辑（粗体、斜体、颜色）
- [ ] 添加文本样式面板
- [ ] 支持文本的拖拽移动
- [ ] 添加文本对齐工具
- [ ] 支持文本的旋转和变形
- [ ] 添加文本搜索和替换功能
- [ ] 支持文本的导入和导出
- [ ] 添加文本模板功能