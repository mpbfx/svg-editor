import Konva from 'konva'
import { tag, Component } from 'omi'

import Path from '../ShapeCanvas/Group03Path/path'

import cssString from '@/components/canvas/Canvas.css?raw'

interface Shape {
  type: string
  startX: number
  startY: number
  endX: number
  endY: number
  id: number
  isSquare?: boolean
  text?: string
  fontSize?: number
  fontFamily?: string
}

interface ToolChangeEvent {
  detail: {
    tool: string
  }
}

interface CanvasState {
  currentTool: string
  isDrawing: boolean
  shapes: Shape[]
  selectedShapeId: number | null
  isDragging: boolean
  dragOffset: { x: number; y: number }
  isEditingText: boolean
  textInput: {
    x: number
    y: number
    text: string
    fontSize: number
    fontFamily: string
  } | null
}

@tag('svg-canvas')
export default class Canvas extends Component<Record<string, never>, CanvasState> {
  // 局部作用域的 css
  static css = cssString

  private canvasRef: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private startX: number = 0
  private startY: number = 0
  private toolChangeHandler: ((e: ToolChangeEvent) => void) | null = null
  private resizeHandler: (() => void) | null = null

  state: CanvasState = {
    currentTool: 'move',
    isDrawing: false,
    shapes: [],
    selectedShapeId: null,
    isDragging: false,
    dragOffset: { x: 0, y: 0 },
    isEditingText: false,
    textInput: null,
  }

  stage: Konva.Stage | null = null
  layer: Konva.Layer | null = null
  transformer: Konva.Transformer | null = null
  /**
   * 初始化 Konva 画布
   */
  private initKonva(container: HTMLElement) {
    // 防止重复初始化
    if (this.stage) return

    this.stage = new Konva.Stage({
      container,
      width: 1000,
      height: 500,
    })

    this.layer = new Konva.Layer()
    this.stage.add(this.layer)

    this.transformer = new Konva.Transformer()
    this.layer.add(this.transformer)

    // 初始化 Path 模块
    Path.setup(this.layer, this.transformer, this.stage)

    this.layer.draw()
    console.log('✅ Konva 初始化完成')
  }

  installed() {
    // 延迟初始化，确保DOM完全渲染
    setTimeout(() => {
      this.initCanvas()
      this.setupEventListeners()
    }, 100)
  }

  initCanvas = () => {
    const canvas = this.shadowRoot?.querySelector(
      '#container .konvajs-content canvas'
    ) as HTMLCanvasElement
    if (canvas) {
      this.canvasRef = canvas
      this.ctx = canvas.getContext('2d')
      this.resizeCanvas()
    }
  }

  resizeCanvas = () => {
    if (!this.canvasRef || !this.ctx) return

    // 获取容器尺寸（需要减去刻度尺的空间）
    const container = this.canvasRef.parentElement
    if (container) {
      const rect = container.getBoundingClientRect()
      const newWidth = Math.floor(rect.width)
      const newHeight = Math.floor(rect.height)

      // 只有当尺寸真正发生变化时才调整
      if (this.canvasRef.width !== newWidth || this.canvasRef.height !== newHeight) {
        // 设置新的画布尺寸
        this.canvasRef.width = newWidth
        this.canvasRef.height = newHeight

        // 重新设置画布样式
        this.ctx.strokeStyle = '#000000'
        this.ctx.lineWidth = 2

        // 重绘所有形状
        this.redrawCanvas()

        // 触发重新渲染以更新刻度尺
        this.update()
      }
    }
  }

  setupEventListeners = () => {
    // 监听工具栏变化
    this.toolChangeHandler = (e: ToolChangeEvent) => {
      this.setState({ currentTool: e.detail.tool })
    }
    document.addEventListener('tool-changed', this.toolChangeHandler)

    // 监听窗口resize事件，使用防抖
    let resizeTimeout: number
    this.resizeHandler = () => {
      clearTimeout(resizeTimeout)
      resizeTimeout = setTimeout(() => {
        this.resizeCanvas()
      }, 100)
    }
    window.addEventListener('resize', this.resizeHandler)
  }

  uninstall() {
    // 清理事件监听器
    if (this.toolChangeHandler) {
      document.removeEventListener('tool-changed', this.toolChangeHandler)
    }
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler)
    }
    super.uninstall()
  }

  handleMouseDown = (e: MouseEvent) => {
    if (!this.canvasRef || !this.ctx) return

    const rect = this.canvasRef.getBoundingClientRect()
    this.startX = e.clientX - rect.left
    this.startY = e.clientY - rect.top

    // 如果是移动工具，检查是否点击了形状
    if (this.state.currentTool === 'move') {
      const clickedShape = this.getShapeAtPoint(this.startX, this.startY)
      if (clickedShape) {
        this.setState({
          selectedShapeId: clickedShape.id,
          isDragging: true,
          dragOffset: {
            x: this.startX - clickedShape.startX,
            y: this.startY - clickedShape.startY,
          },
        })
      } else {
        this.setState({ selectedShapeId: null })
      }
      return
    }

    // 如果是文本工具，创建文本输入
    if (this.state.currentTool === 'text') {
      this.createTextInput(this.startX, this.startY)
      return
    }

    this.setState({ isDrawing: true })

    if (this.state.currentTool === 'shapes' || this.state.currentTool === 'rectangle') {
      this.ctx.beginPath()
    } else if (this.state.currentTool === 'circle') {
      this.ctx.beginPath()
    } else if (this.state.currentTool === 'line') {
      this.ctx.beginPath()
      this.ctx.moveTo(this.startX, this.startY)
    } else if (this.state.currentTool === 'pen') {
      this.ctx.beginPath()
      this.ctx.moveTo(this.startX, this.startY)
    }
  }

  handleMouseMove = (e: MouseEvent) => {
    if (!this.canvasRef || !this.ctx) return

    const rect = this.canvasRef.getBoundingClientRect()
    const currentX = e.clientX - rect.left
    const currentY = e.clientY - rect.top

    // 如果正在拖拽形状
    if (this.state.isDragging && this.state.selectedShapeId) {
      const newX = currentX - this.state.dragOffset.x
      const newY = currentY - this.state.dragOffset.y

      // 更新形状位置
      const updatedShapes = this.state.shapes.map(shape => {
        if (shape.id === this.state.selectedShapeId) {
          if (shape.type === 'text') {
            // 文本元素只需要更新起始位置
            return {
              ...shape,
              startX: newX,
              startY: newY,
            }
          } else {
            // 其他形状需要保持宽高
            const width = shape.endX - shape.startX
            const height = shape.endY - shape.startY
            return {
              ...shape,
              startX: newX,
              startY: newY,
              endX: newX + width,
              endY: newY + height,
            }
          }
        }
        return shape
      })

      this.setState({ shapes: updatedShapes })
      this.redrawCanvas()
      return
    }

    if (!this.state.isDrawing) return

    // 清除画布并重绘所有形状
    this.redrawCanvas()

    // 绘制当前正在创建的形状
    this.ctx.strokeStyle = '#000000'
    this.ctx.lineWidth = 2

    if (this.state.currentTool === 'shapes' || this.state.currentTool === 'rectangle') {
      let width = currentX - this.startX
      let height = currentY - this.startY

      // 按住Shift键绘制正方形
      if (e.shiftKey) {
        const size = Math.min(Math.abs(width), Math.abs(height))
        width = width >= 0 ? size : -size
        height = height >= 0 ? size : -size
      }

      this.ctx.strokeRect(this.startX, this.startY, width, height)
    } else if (this.state.currentTool === 'circle') {
      const radius = Math.sqrt(
        Math.pow(currentX - this.startX, 2) + Math.pow(currentY - this.startY, 2)
      )
      this.ctx.beginPath()
      this.ctx.arc(this.startX, this.startY, radius, 0, 2 * Math.PI)
      this.ctx.stroke()
    } else if (this.state.currentTool === 'triangle') {
      // 绘制三角形
      const width = currentX - this.startX
      const height = currentY - this.startY

      this.ctx.beginPath()
      this.ctx.moveTo(this.startX + width / 2, this.startY) // 顶点
      this.ctx.lineTo(this.startX, this.startY + height) // 左下角
      this.ctx.lineTo(this.startX + width, this.startY + height) // 右下角
      this.ctx.closePath()
      this.ctx.stroke()
    } else if (this.state.currentTool === 'line') {
      this.ctx.beginPath()
      this.ctx.moveTo(this.startX, this.startY)
      this.ctx.lineTo(currentX, currentY)
      this.ctx.stroke()
    } else if (this.state.currentTool === 'pen') {
      this.ctx.lineTo(currentX, currentY)
      this.ctx.stroke()
      this.ctx.beginPath()
      this.ctx.moveTo(currentX, currentY)
    }
  }

  handleMouseUp = (e: MouseEvent) => {
    // 如果正在拖拽，结束拖拽
    if (this.state.isDragging) {
      this.setState({ isDragging: false })
      return
    }

    if (!this.state.isDrawing || !this.canvasRef || !this.ctx) return

    const rect = this.canvasRef.getBoundingClientRect()
    let endX = e.clientX - rect.left
    let endY = e.clientY - rect.top

    // 如果是形状工具且按住Shift键，创建正方形
    if (
      (this.state.currentTool === 'shapes' || this.state.currentTool === 'rectangle') &&
      e.shiftKey
    ) {
      const width = endX - this.startX
      const height = endY - this.startY
      const size = Math.min(Math.abs(width), Math.abs(height))
      endX = this.startX + (width >= 0 ? size : -size)
      endY = this.startY + (height >= 0 ? size : -size)
    }

    // 保存形状到状态
    const shapeType = this.state.currentTool === 'shapes' ? 'rectangle' : this.state.currentTool

    // 对于pen工具，不需要保存形状，因为已经直接绘制到画布上了
    if (this.state.currentTool !== 'pen') {
      const newShape = {
        type: shapeType,
        startX: this.startX,
        startY: this.startY,
        endX: endX,
        endY: endY,
        id: Date.now(),
        isSquare:
          (this.state.currentTool === 'shapes' || this.state.currentTool === 'rectangle') &&
          e.shiftKey,
      }

      this.setState({
        isDrawing: false,
        shapes: [...this.state.shapes, newShape],
      })
    } else {
      this.setState({ isDrawing: false })
    }
  }

  createTextInput = (x: number, y: number) => {
    // 如果已经在编辑文本，先完成当前编辑
    if (this.state.isEditingText && this.state.textInput) {
      this.finishTextInput()
    }

    this.setState({
      isEditingText: true,
      textInput: {
        x: x,
        y: y,
        text: '',
        fontSize: 16,
        fontFamily: 'Arial',
      },
    })
  }

  finishTextInput = () => {
    if (!this.state.textInput || !this.state.textInput.text.trim()) {
      this.setState({ isEditingText: false, textInput: null })
      return
    }

    // 创建文本形状并添加到shapes数组
    const newTextShape = {
      type: 'text',
      startX: this.state.textInput.x,
      startY: this.state.textInput.y,
      endX: this.state.textInput.x,
      endY: this.state.textInput.y,
      text: this.state.textInput.text,
      fontSize: this.state.textInput.fontSize,
      fontFamily: this.state.textInput.fontFamily,
      id: Date.now(),
    }

    this.setState({
      shapes: [...this.state.shapes, newTextShape],
      isEditingText: false,
      textInput: null,
    })

    this.redrawCanvas()
  }

  handleTextInputChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    if (this.state.textInput) {
      this.setState({
        textInput: {
          ...this.state.textInput,
          text: target.value,
        },
      })
    }
  }

  handleTextInputKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      this.finishTextInput()
    } else if (e.key === 'Escape') {
      this.setState({ isEditingText: false, textInput: null })
    }
  }

  getShapeAtPoint = (x: number, y: number) => {
    // 从后往前检查（最新绘制的形状在最上层）
    for (let i = this.state.shapes.length - 1; i >= 0; i--) {
      const shape = this.state.shapes[i]

      if (shape.type === 'rectangle') {
        const minX = Math.min(shape.startX, shape.endX)
        const maxX = Math.max(shape.startX, shape.endX)
        const minY = Math.min(shape.startY, shape.endY)
        const maxY = Math.max(shape.startY, shape.endY)

        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          return shape
        }
      } else if (shape.type === 'circle') {
        const radius = Math.sqrt(
          Math.pow(shape.endX - shape.startX, 2) + Math.pow(shape.endY - shape.startY, 2)
        )
        const distance = Math.sqrt(Math.pow(x - shape.startX, 2) + Math.pow(y - shape.startY, 2))

        if (distance <= radius) {
          return shape
        }
      } else if (shape.type === 'triangle') {
        // 三角形点击检测（简单的边界框检测）
        const minX = Math.min(shape.startX, shape.endX)
        const maxX = Math.max(shape.startX, shape.endX)
        const minY = Math.min(shape.startY, shape.endY)
        const maxY = Math.max(shape.startY, shape.endY)

        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          return shape
        }
      } else if (shape.type === 'line') {
        // 简单的线条点击检测（在线条附近5像素内）
        const tolerance = 5
        const lineLength = Math.sqrt(
          Math.pow(shape.endX - shape.startX, 2) + Math.pow(shape.endY - shape.startY, 2)
        )

        if (lineLength === 0) continue

        const t = Math.max(
          0,
          Math.min(
            1,
            ((x - shape.startX) * (shape.endX - shape.startX) +
              (y - shape.startY) * (shape.endY - shape.startY)) /
              (lineLength * lineLength)
          )
        )

        const projX = shape.startX + t * (shape.endX - shape.startX)
        const projY = shape.startY + t * (shape.endY - shape.startY)
        const distance = Math.sqrt(Math.pow(x - projX, 2) + Math.pow(y - projY, 2))

        if (distance <= tolerance) {
          return shape
        }
      } else if (shape.type === 'text') {
        // 文本点击检测（简单的边界框检测）
        if (!this.ctx) continue

        this.ctx.font = `${shape.fontSize}px ${shape.fontFamily}`
        const textMetrics = this.ctx.measureText(shape.text)
        const textWidth = textMetrics.width
        const textHeight = shape.fontSize

        if (
          x >= shape.startX &&
          x <= shape.startX + textWidth &&
          y >= shape.startY - textHeight &&
          y <= shape.startY
        ) {
          return shape
        }
      }
    }
    return null
  }

  redrawCanvas = () => {
    if (!this.canvasRef || !this.ctx) return

    // 清除画布
    this.ctx.clearRect(0, 0, this.canvasRef.width, this.canvasRef.height)

    // 重绘所有保存的形状
    this.state.shapes.forEach(shape => {
      const isSelected = shape.id === this.state.selectedShapeId

      // 设置样式
      this.ctx!.strokeStyle = isSelected ? '#dc3545' : '#000000'
      this.ctx!.lineWidth = isSelected ? 3 : 2

      if (shape.type === 'rectangle') {
        const width = shape.endX - shape.startX
        const height = shape.endY - shape.startY
        this.ctx!.strokeRect(shape.startX, shape.startY, width, height)
      } else if (shape.type === 'circle') {
        const radius = Math.sqrt(
          Math.pow(shape.endX - shape.startX, 2) + Math.pow(shape.endY - shape.startY, 2)
        )
        this.ctx!.beginPath()
        this.ctx!.arc(shape.startX, shape.startY, radius, 0, 2 * Math.PI)
        this.ctx!.stroke()
      } else if (shape.type === 'triangle') {
        const width = shape.endX - shape.startX
        const height = shape.endY - shape.startY

        this.ctx!.beginPath()
        this.ctx!.moveTo(shape.startX + width / 2, shape.startY) // 顶点
        this.ctx!.lineTo(shape.startX, shape.startY + height) // 左下角
        this.ctx!.lineTo(shape.startX + width, shape.startY + height) // 右下角
        this.ctx!.closePath()
        this.ctx!.stroke()
      } else if (shape.type === 'line') {
        this.ctx!.beginPath()
        this.ctx!.moveTo(shape.startX, shape.startY)
        this.ctx!.lineTo(shape.endX, shape.endY)
        this.ctx!.stroke()
      } else if (shape.type === 'text') {
        // 绘制文本
        this.ctx!.font = `${shape.fontSize}px ${shape.fontFamily}`
        this.ctx!.fillStyle = isSelected ? '#dc3545' : '#000000'
        this.ctx!.fillText(shape.text, shape.startX, shape.startY)

        // 如果选中，绘制文本边界框
        if (isSelected) {
          const textMetrics = this.ctx!.measureText(shape.text)
          const textWidth = textMetrics.width
          const textHeight = shape.fontSize
          this.ctx!.strokeStyle = '#dc3545'
          this.ctx!.lineWidth = 1
          this.ctx!.strokeRect(shape.startX, shape.startY - textHeight, textWidth, textHeight)
        }
      }
    })
  }

  renderRulerMarks = (isHorizontal: boolean, length: number) => {
    const marks = []
    const step = 10 // 每10像素一个小刻度
    const majorStep = 50 // 每50像素一个大刻度

    for (let i = 0; i <= length; i += step) {
      const isMajor = i % majorStep === 0
      const markStyle = isHorizontal
        ? {
            left: `${i}px`,
            top: isMajor ? '20px' : '22px',
            width: '1px',
            height: isMajor ? '10px' : '6px',
          }
        : {
            left: isMajor ? '20px' : '22px',
            top: `${i}px`,
            width: isMajor ? '10px' : '6px',
            height: '1px',
          }

      marks.push(
        <div
          key={`mark-${i}`}
          className={`ruler-mark ${isMajor ? 'major' : ''}`}
          style={markStyle}
        ></div>
      )

      // 添加数字标签（仅大刻度）
      if (isMajor && i > 0) {
        const numberStyle = isHorizontal
          ? {
              left: `${i - 8}px`,
              top: '2px',
            }
          : {
              left: '2px',
              top: `${i - 6}px`,
            }

        marks.push(
          <div key={`number-${i}`} className="ruler-number" style={numberStyle}>
            {i}
          </div>
        )
      }
    }

    return marks
  }

  render() {
    const canvasWidth = this.canvasRef?.width || 800
    const canvasHeight = this.canvasRef?.height || 600

    return (
      <div className="canvas-container">
        {/* 左上角 */}
        <div className="ruler-corner corner-tl"></div>

        {/* 顶部刻度尺 */}
        <div className="ruler ruler-top" style={{ position: 'relative' }}>
          {this.renderRulerMarks(true, canvasWidth)}
        </div>

        {/* 右上角 */}
        <div className="ruler-corner corner-tr"></div>

        {/* 左侧刻度尺 */}
        <div className="ruler ruler-left" style={{ position: 'relative' }}>
          {this.renderRulerMarks(false, canvasHeight)}
        </div>

        {/* 画布 */}
        {/* <canvas
          onMouseDown={this.handleMouseDown}
          onMouseMove={this.handleMouseMove}
          onMouseUp={this.handleMouseUp}
        ></canvas> */}
        {/* konvas画布 */}
        <div
          id="container"
          ref={el => {
            if (el && !this.stage) {
              this.initKonva(el)
            }
          }}
          className="w-[1000px] h-[500px] bg-gray-50 border border-gray-300 mx-auto mt-4 cursor-default"
          style={{ outline: 'none' }}
        ></div>

        {/* 右侧刻度尺 */}
        <div className="ruler ruler-right" style={{ position: 'relative' }}>
          {this.renderRulerMarks(false, canvasHeight)}
        </div>

        {/* 左下角 */}
        <div className="ruler-corner corner-bl"></div>

        {/* 底部刻度尺 */}
        <div className="ruler ruler-bottom" style={{ position: 'relative' }}>
          {this.renderRulerMarks(true, canvasWidth)}
        </div>

        {/* 右下角 */}
        <div className="ruler-corner corner-br"></div>

        {/* 文本输入框 */}
        {this.state.isEditingText && this.state.textInput && (
          <input
            type="text"
            className="text-input"
            style={{
              position: 'absolute',
              left: `${this.state.textInput.x + 30}px`, // 考虑左侧刻度尺的宽度
              top: `${this.state.textInput.y - this.state.textInput.fontSize + 30}px`, // 考虑顶部刻度尺的高度
              fontSize: `${this.state.textInput.fontSize}px`,
              fontFamily: this.state.textInput.fontFamily,
              border: '1px solid #007bff',
              background: 'transparent',
              outline: 'none',
              minWidth: '100px',
              zIndex: 1000,
            }}
            value={this.state.textInput.text}
            onChange={this.handleTextInputChange}
            onKeyDown={this.handleTextInputKeyDown}
            onBlur={this.finishTextInput}
            autoFocus
          />
        )}
      </div>
    )
  }
}
