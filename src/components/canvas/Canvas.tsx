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
   * 更新选择状态并通知布尔运算面板
   */
  private updateSelectionStatus(selectedNodes: Konva.Node[]) {
    // 创建自定义事件，通知布尔运算面板选择状态变化
    const event = new CustomEvent('selection-changed', {
      detail: {
        selectedShapes: selectedNodes.map(node => ({
          id: node.id(),
          type: node.getClassName().toLowerCase(),
          x: node.x(),
          y: node.y(),
          width: node.width ? node.width() : 0,
          height: node.height ? node.height() : 0,
          radius: node.radius ? node.radius() : 0,
        })),
        canPerformBoolean: selectedNodes.length === 2,
        selectedShapeCount: selectedNodes.length,
      },
    })
    document.dispatchEvent(event)

    console.log('🎯 选择状态更新:', selectedNodes.length, '个图形被选中')
  }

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

    // 添加点击事件监听器
    this.stage.on('click tap', e => {
      // 如果点击的是舞台本身，取消选择
      if (e.target === this.stage) {
        this.transformer!.nodes([])
        this.layer!.draw()
        // 通知布尔运算面板更新选择状态
        this.updateSelectionStatus([])
        return
      }

      // 如果点击的是图形，处理选择
      if (e.target.hasName('shape')) {
        const currentNodes = this.transformer!.nodes()
        const clickedNode = e.target

        // 检查是否已经选中了这个图形
        const isAlreadySelected = currentNodes.includes(clickedNode)

        if (e.evt.ctrlKey || e.evt.metaKey) {
          // Ctrl/Cmd + 点击：切换选择状态
          if (isAlreadySelected) {
            // 取消选择
            const newNodes = currentNodes.filter(node => node !== clickedNode)
            this.transformer!.nodes(newNodes)
            this.updateSelectionStatus(newNodes)
          } else {
            // 添加到选择
            const newNodes = [...currentNodes, clickedNode]
            this.transformer!.nodes(newNodes)
            this.updateSelectionStatus(newNodes)
          }
        } else {
          // 普通点击：只选择当前图形
          this.transformer!.nodes([clickedNode])
          this.updateSelectionStatus([clickedNode])
        }

        this.layer!.draw()
      }
    })

    // 初始化 Path 模块
    Path.setup(this.layer, this.transformer, this.stage)

    this.layer.draw()
    console.log('✅ Konva 初始化完成')
  }

  installed() {
    // 延迟初始化，确保DOM完全渲染
    setTimeout(() => {
      this.initCanvas()
      this.initKonva() // 添加这行：初始化 Konva 画布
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

    // 监听添加测试图形事件
    this.addTestShapesHandler = (e: any) => {
      const testShapes = e.detail.shapes
      console.log('🎯 Canvas接收到添加图形事件:', testShapes)

      if (!this.layer) {
        console.error('❌ Konva layer 未初始化')
        return
      }

      // 在 Konva 上创建图形
      testShapes.forEach((shape: any) => {
        if (shape.type === 'rect') {
          const rect = new Konva.Rect({
            id: shape.id,
            x: shape.x,
            y: shape.y,
            width: shape.width,
            height: shape.height,
            stroke: '#3b82f6',
            strokeWidth: 2,
            fill: 'rgba(59, 130, 246, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.layer!.add(rect)
        } else if (shape.type === 'circle') {
          const circle = new Konva.Circle({
            id: shape.id,
            x: shape.x + shape.radius,
            y: shape.y + shape.radius,
            radius: shape.radius,
            stroke: '#3b82f6',
            strokeWidth: 2,
            fill: 'rgba(59, 130, 246, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.layer!.add(circle)
        } else if (shape.type === 'triangle') {
          const triangle = new Konva.RegularPolygon({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            sides: 3,
            radius: Math.min(shape.width, shape.height) / 2,
            stroke: '#ef4444',
            strokeWidth: 2,
            fill: 'rgba(239, 68, 68, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.layer!.add(triangle)
        } else if (shape.type === 'star') {
          const star = new Konva.Star({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            numPoints: 5,
            innerRadius: shape.width / 4,
            outerRadius: shape.width / 2,
            stroke: '#8b5cf6',
            strokeWidth: 2,
            fill: 'rgba(139, 92, 246, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.layer!.add(star)
        }
      })

      // 重绘 Konva 层
      this.layer!.draw()
      console.log('✅ 测试图形已在 Konva 上创建')
    }
    document.addEventListener('add-test-shapes', this.addTestShapesHandler)

    // 监听布尔运算结果事件
    this.booleanResultHandler = (e: any) => {
      const resultShape = e.detail.resultShape
      console.log('🎯 Canvas接收到布尔运算结果:', resultShape)

      if (!this.layer) {
        console.error('❌ Konva layer 未初始化')
        return
      }

      let resultNode: Konva.Shape

      if (resultShape.type === 'path' && resultShape.pathData) {
        // 对于路径类型，使用 Konva.Path 来保持精确性
        console.log('🎨 创建精确的路径结果图形')
        console.log('🎨 pathData:', resultShape.pathData)
        console.log('🎨 原始坐标:', resultShape.x, resultShape.y)

        // 对于 path 类型，x, y 应该设为 0，因为 pathData 已经包含了绝对坐标
        resultNode = new Konva.Path({
          id: `boolean-result-${Date.now()}`,
          x: 0, // 设为 0，因为 pathData 包含绝对坐标
          y: 0, // 设为 0，因为 pathData 包含绝对坐标
          data: resultShape.pathData, // 使用原始的 pathData
          stroke: '#10b981',
          strokeWidth: 3,
          fill: 'rgba(16, 185, 129, 0.2)',
          draggable: true,
          name: 'boolean-result',
        })
      } else {
        // 对于其他类型，使用矩形作为后备
        console.log('🎨 创建矩形结果图形')
        resultNode = new Konva.Rect({
          id: `boolean-result-${Date.now()}`,
          x: resultShape.x,
          y: resultShape.y,
          width: resultShape.width,
          height: resultShape.height,
          stroke: '#10b981',
          strokeWidth: 3,
          fill: 'rgba(16, 185, 129, 0.2)',
          draggable: true,
          name: 'boolean-result',
        })
      }

      this.layer!.add(resultNode)
      this.layer!.draw()
      console.log('✅ 布尔运算结果已显示在画布上')
    }
    document.addEventListener('boolean-operation-result', this.booleanResultHandler)

    // 监听清除选择事件
    this.clearSelectionHandler = (e: any) => {
      console.log('🧹 Canvas接收到清除选择事件')

      if (this.transformer) {
        this.transformer.nodes([])
        this.layer!.draw()
        this.updateSelectionStatus([])
        console.log('✅ 已清除所有选择')
      }
    }
    document.addEventListener('clear-selection', this.clearSelectionHandler)

    // 监听清除结果事件
    this.clearResultHandler = (e: any) => {
      console.log('🗑️ Canvas接收到清除结果事件')

      if (this.layer) {
        this.layer.find('.boolean-result').forEach(shape => shape.destroy())
        this.layer.draw()
        console.log('✅ 已清除所有布尔运算结果')
      }
    }
    document.addEventListener('clear-result', this.clearResultHandler)

    // 监听重置场景事件
    this.resetSceneHandler = (e: any) => {
      console.log('🔄 Canvas接收到重置场景事件')

      if (this.layer) {
        // 清除所有结果图形
        this.layer.find('.boolean-result').forEach(shape => shape.destroy())

        // 重置所有图形位置到初始状态
        const initialPositions = [
          { id: 'test-rect-1', x: 100, y: 100 },
          { id: 'test-circle-1', x: 200, y: 120 },
          { id: 'test-triangle-1', x: 300, y: 100 },
          { id: 'test-star-1', x: 400, y: 100 },
        ]

        initialPositions.forEach(({ id, x, y }) => {
          const shape = this.layer!.find(`#${id}`)[0]
          if (shape) {
            shape.x(x)
            shape.y(y)
            shape.rotation(0)
            shape.scaleX(1)
            shape.scaleY(1)
          }
        })

        this.layer.draw()
        console.log('✅ 场景已重置')
      }
    }
    document.addEventListener('reset-scene', this.resetSceneHandler)

    // 监听添加随机图形事件
    this.addRandomShapeHandler = (e: any) => {
      const { shape } = e.detail
      console.log('🎲 Canvas接收到添加随机图形事件:', shape)

      if (!this.layer) {
        console.error('❌ Konva layer 未初始化')
        return
      }

      let konvaShape: Konva.Shape

      if (shape.type === 'rect') {
        konvaShape = new Konva.Rect({
          id: shape.id,
          x: shape.x,
          y: shape.y,
          width: shape.width,
          height: shape.height,
          stroke: shape.color,
          strokeWidth: 2,
          fill: shape.color + '20',
          draggable: true,
          name: 'shape',
        })
      } else {
        konvaShape = new Konva.Circle({
          id: shape.id,
          x: shape.x,
          y: shape.y,
          radius: shape.radius,
          stroke: shape.color,
          strokeWidth: 2,
          fill: shape.color + '20',
          draggable: true,
          name: 'shape',
        })
      }

      this.layer.add(konvaShape)
      this.layer.draw()
      console.log('✅ 随机图形已添加到画布')
    }
    document.addEventListener('add-random-shape', this.addRandomShapeHandler)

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
    if (this.addTestShapesHandler) {
      document.removeEventListener('add-test-shapes', this.addTestShapesHandler)
    }
    if (this.booleanResultHandler) {
      document.removeEventListener('boolean-operation-result', this.booleanResultHandler)
    }
    if (this.clearSelectionHandler) {
      document.removeEventListener('clear-selection', this.clearSelectionHandler)
    }
    if (this.clearResultHandler) {
      document.removeEventListener('clear-result', this.clearResultHandler)
    }
    if (this.resetSceneHandler) {
      document.removeEventListener('reset-scene', this.resetSceneHandler)
    }
    if (this.addRandomShapeHandler) {
      document.removeEventListener('add-random-shape', this.addRandomShapeHandler)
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
