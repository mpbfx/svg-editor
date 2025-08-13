import Konva from 'konva'
import { tag, Component } from 'omi'

import Path from '@/components/ShapeCanvas/Group03Path/path'
import { createBooleanResultTransformer } from '@/utils/boolean-ops/booleanResultTransformer'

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
export default class Canvas extends Component<{}, CanvasState> {
  // 局部作用域的 css
  static css = cssString

  private canvasRef: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private startX: number = 0
  private startY: number = 0
  private toolChangeHandler: ((e: ToolChangeEvent) => void) | null = null
  private resizeHandler: (() => void) | null = null
  private addTestShapesHandler: ((e: any) => void) | null = null
  private booleanResultHandler: ((e: any) => void) | null = null
  private clearSelectionHandler: ((e: any) => void) | null = null
  private clearResultHandler: ((e: any) => void) | null = null
  private resetSceneHandler: ((e: any) => void) | null = null
  private addRandomShapeHandler: ((e: any) => void) | null = null
  
  // 节流控制相关
  private throttleTimeouts: Map<string, number> = new Map()
  private readonly THROTTLE_DELAY = 16 // 约60fps的更新频率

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
   * 创建心形路径 - 相对于(0,0)绘制
   */
  private createHeartPath(cx: number, cy: number, size: number): string {
    // 使心形路径相对于(0,0)，便于Konva.Path正确定位
    const x = cx - size
    const y = cy - size / 2
    return `M ${x + size / 2} ${y + size / 4}
            C ${x + size / 2} ${y}, ${x} ${y}, ${x} ${y + size / 4}
            C ${x} ${y + size / 2}, ${x + size / 4} ${y + 3 * size / 4}, ${x + size / 2} ${y + size}
            C ${x + 3 * size / 4} ${y + 3 * size / 4}, ${x + size} ${y + size / 2}, ${x + size} ${y + size / 4}
            C ${x + size} ${y}, ${x + size / 2} ${y}, ${x + size / 2} ${y + size / 4} Z`
  }

  /**
   * 创建箭头路径
   */
  private createArrowPath(x: number, y: number, width: number, height: number): string {
    const shaftHeight = height * 0.4
    const headWidth = width * 0.3
    const headHeight = height * 0.6
    
    const shaftY = y + (height - shaftHeight) / 2
    const headX = x + width - headWidth
    const headY = y + (height - headHeight) / 2
    
    return `M ${x} ${shaftY}
            L ${headX} ${shaftY}
            L ${headX} ${headY}
            L ${x + width} ${y + height / 2}
            L ${headX} ${headY + headHeight}
            L ${headX} ${shaftY + shaftHeight}
            L ${x} ${shaftY + shaftHeight}
            Z`
  }
  /**
   * 更新选择状态并通知布尔运算面板
   */
  private updateSelectionStatus(selectedNodes: Konva.Node[]) {
    // 创建自定义事件，通知布尔运算面板选择状态变化
    const event = new CustomEvent('selection-changed', {
      detail: {
        selectedShapes: selectedNodes.map(node => this.extractShapeInfo(node)),
        canPerformBoolean: selectedNodes.length === 2,
        selectedShapeCount: selectedNodes.length,
      },
    })
    document.dispatchEvent(event)

    console.log('🎯 选择状态更新:', selectedNodes.length, '个图形被选中')
  }

  /**
   * 从Konva节点提取图形信息
   */
  private extractShapeInfo(node: Konva.Node) {
    const className = node.getClassName()
    const id = node.id()
    
    console.log('🔍 提取图形信息:', { className, id })
    if (id.includes('diamond')) {
      console.log('� 菱形节点详细调试:', {
        className: className,
        x: node.x(),
        y: node.y(), 
        width: (node as any).width ? (node as any).width() : 'undefined',
        height: (node as any).height ? (node as any).height() : 'undefined',
        data: (node as any).data ? (node as any).data() : 'undefined',
        getClientRect: node.getClientRect ? node.getClientRect() : 'undefined'
      })
    }
    
    const baseInfo = {
      id: id,
      x: node.x(),
      y: node.y(),
      width: (node as any).width ? (node as any).width() : 0,
      height: (node as any).height ? (node as any).height() : 0,
      radius: (node as any).radius ? (node as any).radius() : 0,
      radiusX: (node as any).radiusX ? (node as any).radiusX() : 0,
      radiusY: (node as any).radiusY ? (node as any).radiusY() : 0,
    }

    // 根据ID和className推断实际的图形类型
    let shapeType = className.toLowerCase()
    
    // 优先检查className，特别是Path类型
    if (className === 'Path') {
      // 对于Path类型，从ID推断具体的图形类型
      if (id.includes('diamond')) {
        shapeType = 'diamond'
      } else if (id.includes('heart')) {
        shapeType = 'heart'
      } else if (id.includes('arrow')) {
        shapeType = 'arrow'
      } else {
        shapeType = 'path'
      }
      
      // 获取路径数据
      const pathData = (node as any).data ? (node as any).data() : ''
      
      // 对于复杂图形（Path类型），需要从创建时的原始参数中获取几何信息
      if (shapeType === 'diamond' || shapeType === 'heart' || shapeType === 'arrow') {
        let originalInfo = baseInfo
        
        // 尝试从路径边界框计算几何信息
        const bbox = node.getClientRect()
        
        console.log('🎯 Path类型图形调试:', { shapeType, id, bbox, baseInfo })
        
        // 强制使用边界框信息计算坐标
        console.log('🎯 强制使用边界框计算坐标 - bbox:', bbox)
        originalInfo = {
          ...baseInfo,
          x: bbox.x + bbox.width / 2,  // 中心点坐标
          y: bbox.y + bbox.height / 2,
          width: bbox.width,
          height: bbox.height
        }
        console.log('🎯 边界框计算结果:', originalInfo)
        
        console.log('✅ 识别的图形类型:', shapeType)
        
        return { ...originalInfo, type: shapeType, pathData }
      } else {
        // 其他Path类型
        return { ...baseInfo, type: 'path', pathData }
      }
    }
    
    // 特殊图形类型的识别（非Path类型）
    if (id.includes('triangle')) {
      shapeType = 'triangle'
    } else if (id.includes('pentagon')) {
      shapeType = 'pentagon'
    } else if (id.includes('hexagon')) {
      shapeType = 'hexagon'
    } else if (id.includes('star')) {
      shapeType = 'star'
    } else if (id.includes('ellipse')) {
      shapeType = 'ellipse'
    } else if (className === 'RegularPolygon') {
      // 根据边数判断多边形类型
      const sides = (node as any).sides ? (node as any).sides() : 3
      if (sides === 3) shapeType = 'triangle'
      else if (sides === 5) shapeType = 'pentagon'
      else if (sides === 6) shapeType = 'hexagon'
      else shapeType = 'polygon'
    }

    console.log('✅ 识别的图形类型:', shapeType)
    
    return { ...baseInfo, type: shapeType }
  }

  /**
   * 初始化 Konva 画布
   */
  private initKonva(container: HTMLElement) {
    // 防止重复初始化
    if (this.stage) return

    this.stage = new Konva.Stage({
      container: container as HTMLDivElement,
      width: 1000,
      height: 500,
    })

    this.layer = new Konva.Layer()
    this.stage.add(this.layer)

    this.transformer = new Konva.Transformer()
    this.layer.add(this.transformer)

    // 绑定Transformer事件监听
    this.bindTransformerEvents()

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

  /**
   * 绑定Transformer事件监听器
   */
  private bindTransformerEvents() {
    if (!this.transformer) return

    console.log('🔧 绑定Transformer事件监听器')

    // 变换开始事件
    this.transformer.on('transformstart', () => {
      const nodes = this.transformer!.nodes()
      if (nodes.length > 0) {
        const shape = nodes[0] as Konva.Shape
        console.log('🔄 Transformer: 开始变换', {
          id: shape.id(),
          type: shape.getClassName(),
          initialTransform: {
            x: shape.x(),
            y: shape.y(),
            scaleX: shape.scaleX(),
            scaleY: shape.scaleY(),
            rotation: shape.rotation(),
          }
        })

        // 触发自定义事件
        this.dispatchTransformEvent('transformstart', shape, {
          x: shape.x(),
          y: shape.y(),
          scaleX: shape.scaleX(),
          scaleY: shape.scaleY(),
          rotation: shape.rotation(),
        })
      }
    })

    // 变换进行中事件 - 实时监听变换数据变化
    this.transformer.on('transform', () => {
      const nodes = this.transformer!.nodes()
      if (nodes.length > 0) {
        const shape = nodes[0] as Konva.Shape
        const transformData = {
          x: shape.x(),
          y: shape.y(),
          scaleX: shape.scaleX(),
          scaleY: shape.scaleY(),
          rotation: shape.rotation(),
          width: shape.width ? shape.width() * Math.abs(shape.scaleX()) : undefined,
          height: shape.height ? shape.height() * Math.abs(shape.scaleY()) : undefined,
        }

        console.log('🔄 Transformer: 变换中', {
          id: shape.id(),
          transform: transformData
        })

        // 触发实时变换事件
        this.dispatchTransformEvent('transform', shape, transformData)
      }
    })

    // 变换结束事件 - 最终变换结果
    this.transformer.on('transformend', () => {
      const nodes = this.transformer!.nodes()
      if (nodes.length > 0) {
        const shape = nodes[0] as Konva.Shape
        const finalTransform = {
          x: shape.x(),
          y: shape.y(),
          scaleX: shape.scaleX(),
          scaleY: shape.scaleY(),
          rotation: shape.rotation(),
          width: shape.width ? shape.width() * Math.abs(shape.scaleX()) : undefined,
          height: shape.height ? shape.height() * Math.abs(shape.scaleY()) : undefined,
        }

        console.log('✅ Transformer: 变换结束', {
          id: shape.id(),
          finalTransform
        })

        // 触发变换结束事件
        this.dispatchTransformEvent('transformend', shape, finalTransform)

        // 重绘画布以确保显示最新状态
        this.layer?.draw()
      }
    })
  }

  /**
   * 节流函数 - 控制事件触发频率
   */
  private throttle(key: string, func: () => void, delay: number = this.THROTTLE_DELAY) {
    // 清除之前的定时器
    const existingTimeout = this.throttleTimeouts.get(key)
    if (existingTimeout) {
      clearTimeout(existingTimeout)
    }

    // 设置新的定时器
    const timeout = setTimeout(func, delay)
    this.throttleTimeouts.set(key, timeout as unknown as number)
  }

  /**
   * 获取Path类型图形的当前路径数据
   */
  private getCurrentPathData(shape: Konva.Shape): string | null {
    if (shape.getClassName() === 'Path') {
      const pathShape = shape as Konva.Path
      const originalData = pathShape.data()
      
      if (!originalData) return null
      
      // 获取变换信息
      const transform = shape.getAbsoluteTransform()
      const hasTransform = shape.x() !== 0 || shape.y() !== 0 || 
                          shape.scaleX() !== 1 || shape.scaleY() !== 1 || 
                          shape.rotation() !== 0
      
      if (!hasTransform) {
        return originalData
      }
      
      // 应用变换矩阵到路径数据
      try {
        // 基础的路径变换 - 这里可以进一步增强
        const transformedData = this.transformPathData(originalData, {
          x: shape.x(),
          y: shape.y(),
          scaleX: shape.scaleX(),
          scaleY: shape.scaleY(),
          rotation: shape.rotation()
        })
        
        return transformedData
      } catch (error) {
        console.warn('路径数据变换失败，返回原始数据:', error)
        return originalData
      }
    }
    return null
  }

  /**
   * 应用变换矩阵到路径数据
   * 简化实现 - 主要处理位移变换
   */
  private transformPathData(pathData: string, transform: {
    x: number, y: number, scaleX: number, scaleY: number, rotation: number
  }): string {
    // 这是一个简化的实现，主要处理位移
    // 实际应用中需要更完整的SVG路径变换算法
    
    if (transform.x === 0 && transform.y === 0 && 
        transform.scaleX === 1 && transform.scaleY === 1 && 
        transform.rotation === 0) {
      return pathData
    }
    
    // 基础的坐标偏移处理
    // 更复杂的缩放和旋转变换需要完整的矩阵计算
    let transformedData = pathData
    
    // 简单的位移处理 - 这里可以扩展为完整的矩阵变换
    if (transform.x !== 0 || transform.y !== 0) {
      // 注意：这是一个简化的实现
      // 实际应用应该使用proper SVG path transformation
      transformedData = pathData.replace(/([ML])\s*([\d.-]+)\s*([\d.-]+)/g, 
        (match, command, x, y) => {
          const newX = parseFloat(x) + transform.x
          const newY = parseFloat(y) + transform.y
          return `${command} ${newX} ${newY}`
        })
    }
    
    return transformedData
  }

  /**
   * 发送Transformer变换事件（增强版）
   */
  private dispatchTransformEvent(eventType: string, shape: Konva.Shape, transformData: any) {
    const shapeId = shape.id()
    const shapeType = shape.getClassName()
    
    // 获取扩展的变换信息
    const extendedTransformData = {
      ...transformData,
      // 基本变换信息
      position: { x: shape.x(), y: shape.y() },
      scale: { x: shape.scaleX(), y: shape.scaleY() },
      rotation: shape.rotation(),
      // 边界框信息
      bounds: shape.getClientRect(),
      // Path数据（如果是Path类型）
      pathData: this.getCurrentPathData(shape),
      // 变换矩阵
      transform: shape.getTransform(),
      // 绝对变换数据
      absoluteTransform: shape.getAbsoluteTransform(),
    }

    const event = new CustomEvent(`transformer-${eventType}`, {
      detail: {
        shapeId,
        shapeType,
        transform: extendedTransformData,
        shape: shape,
        timestamp: Date.now(),
      },
    })

    // 根据事件类型决定是否使用节流
    if (eventType === 'transform') {
      // 对变换中的事件使用节流
      this.throttle(`transform-${shapeId}`, () => {
        document.dispatchEvent(event)
        this.onTransformChange?.(eventType, shape, extendedTransformData)
      })
    } else {
      // 开始和结束事件立即发送
      document.dispatchEvent(event)
      this.onTransformChange?.(eventType, shape, extendedTransformData)
    }

    // 控制台日志（节流）
    this.throttle(`log-${eventType}-${shapeId}`, () => {
      console.log(`🔄 Transform ${eventType}:`, {
        id: shapeId,
        type: shapeType,
        position: extendedTransformData.position,
        scale: extendedTransformData.scale,
        rotation: extendedTransformData.rotation,
        bounds: extendedTransformData.bounds
      })
    })
  }

  /**
   *  Transformer变换回调函数（可选）
   */
  private onTransformChange?(eventType: string, shape: Konva.Shape, transformData: any): void

  /**
   * 设置Transformer变换监听回调
   */
  public setTransformCallback(callback: (eventType: string, shape: Konva.Shape, transformData: any) => void) {
    this.onTransformChange = callback
  }

  /**
   * 获取当前选中的图形变换信息
   */
  public getCurrentTransformInfo() {
    const nodes = this.transformer?.nodes()
    if (!nodes || nodes.length === 0) {
      return null
    }

    const shape = nodes[0] as Konva.Shape
    return {
      shapeId: shape.id(),
      shapeType: shape.getClassName(),
      transform: {
        x: shape.x(),
        y: shape.y(),
        scaleX: shape.scaleX(),
        scaleY: shape.scaleY(),
        rotation: shape.rotation(),
        width: shape.width ? shape.width() * Math.abs(shape.scaleX()) : undefined,
        height: shape.height ? shape.height() * Math.abs(shape.scaleY()) : undefined,
      },
      shape: shape,
    }
  }

  /**
   * 获取图形的边界框信息
   */
  public getShapeBounds(shape?: Konva.Shape) {
    const targetShape = shape || (this.transformer?.nodes()[0] as Konva.Shape)
    if (!targetShape) return null

    const clientRect = targetShape.getClientRect()
    return {
      x: clientRect.x,
      y: clientRect.y,
      width: clientRect.width,
      height: clientRect.height,
      rotation: targetShape.rotation(),
    }
  }

  /**
   * 检查是否有图形正在变换
   */
  public isTransforming(): boolean {
    return this.transformer?.nodes().length > 0
  }

    /**
   * 清除Transformer选择
   */
  public clearTransformerSelection() {
    if (this.transformer) {
      this.transformer.nodes([])
      this.layer?.draw()
    }
  }

  /**
   * 为图形绑定拖拽事件，支持位置变化的实时同步
   */
  private bindDragEvents(shape: Konva.Shape) {
    // 拖拽开始事件
    shape.on('dragstart', (e) => {
      const target = e.target as Konva.Shape
      console.log('🎯 开始拖拽:', target.id())
      
      // 发送拖拽开始事件
      this.dispatchTransformEvent('dragstart', target, {
        x: target.x(),
        y: target.y(),
        startPosition: { x: target.x(), y: target.y() }
      })
    })

    // 拖拽中事件 - 实时同步位置变化
    shape.on('dragmove', (e) => {
      const target = e.target as Konva.Shape
      
      // 使用节流来控制更新频率
      this.throttle(`dragmove-${target.id()}`, () => {
        const currentTransform = {
          x: target.x(),
          y: target.y(),
          scaleX: target.scaleX(),
          scaleY: target.scaleY(),
          rotation: target.rotation(),
        }
        
        // 发送拖拽中事件，包含完整的变换信息
        this.dispatchTransformEvent('dragmove', target, currentTransform)
      })
    })

    // 拖拽结束事件
    shape.on('dragend', (e) => {
      const target = e.target as Konva.Shape
      console.log('✅ 拖拽结束:', target.id(), '最终位置:', { x: target.x(), y: target.y() })
      
      const finalTransform = {
        x: target.x(),
        y: target.y(),
        scaleX: target.scaleX(),
        scaleY: target.scaleY(),
        rotation: target.rotation(),
      }
      
      // 发送拖拽结束事件
      this.dispatchTransformEvent('dragend', target, finalTransform)
    })

    console.log(`✅ 已为图形 ${shape.id()} 绑定拖拽事件`)
  }

  

  installed() {
    // 延迟初始化，确保DOM完全渲染
    setTimeout(() => {
      this.initCanvas()
      // 获取容器元素
      const container = (this as any).shadowRoot?.querySelector('#container')
      if (container) {
        this.initKonva(container)
      }
      this.setupEventListeners()
    }, 100)
  }

  initCanvas = () => {
    const canvas = (this as any).shadowRoot?.querySelector(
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
        this.update({})
      }
    }
  }

  setupEventListeners = () => {
    // 监听工具栏变化
    this.toolChangeHandler = (e: ToolChangeEvent) => {
      this.state.currentTool = e.detail.tool
      this.update()
    }
    document.addEventListener('tool-changed', this.toolChangeHandler as EventListener)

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
          this.bindDragEvents(rect) // 绑定拖拽事件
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
          this.bindDragEvents(circle) // 绑定拖拽事件
          this.layer!.add(circle)
        } else if (shape.type === 'ellipse') {
          const ellipse = new Konva.Ellipse({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            radiusX: shape.width / 2,
            radiusY: shape.height / 2,
            stroke: '#06b6d4',
            strokeWidth: 2,
            fill: 'rgba(6, 182, 212, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(ellipse) // 绑定拖拽事件
          this.layer!.add(ellipse)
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
          this.bindDragEvents(triangle) // 绑定拖拽事件
          this.layer!.add(triangle)
        } else if (shape.type === 'pentagon') {
          const pentagon = new Konva.RegularPolygon({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            sides: 5,
            radius: Math.min(shape.width, shape.height) / 2,
            stroke: '#f59e0b',
            strokeWidth: 2,
            fill: 'rgba(245, 158, 11, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(pentagon) // 绑定拖拽事件
          this.layer!.add(pentagon)
        } else if (shape.type === 'hexagon') {
          const hexagon = new Konva.RegularPolygon({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            sides: 6,
            radius: Math.min(shape.width, shape.height) / 2,
            stroke: '#10b981',
            strokeWidth: 2,
            fill: 'rgba(16, 185, 129, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(hexagon) // 绑定拖拽事件
          this.layer!.add(hexagon)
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
          this.bindDragEvents(star) // 绑定拖拽事件
          this.layer!.add(star)
        } else if (shape.type === 'heart') {
          // 创建心形路径 - 修正位置计算
          const heartPath = this.createHeartPath(shape.width / 2, shape.height / 2, shape.width / 2)
          const heart = new Konva.Path({
            id: shape.id,
            x: shape.x, // 设置正确的x位置
            y: shape.y, // 设置正确的y位置
            data: heartPath,
            stroke: '#ec4899',
            strokeWidth: 2,
            fill: 'rgba(236, 72, 153, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(heart) // 绑定拖拽事件
          this.layer!.add(heart)
        } else if (shape.type === 'diamond') {
          // 创建菱形路径 - 修正位置计算
          const cx = shape.width / 2
          const cy = shape.height / 2
          const w = shape.width / 2
          const h = shape.height / 2
          const diamondPath = `M ${cx} ${cy - h} L ${cx + w} ${cy} L ${cx} ${cy + h} L ${cx - w} ${cy} Z`
          const diamond = new Konva.Path({
            id: shape.id,
            x: shape.x, // 设置正确的x位置
            y: shape.y, // 设置正确的y位置
            data: diamondPath,
            stroke: '#f97316',
            strokeWidth: 2,
            fill: 'rgba(249, 115, 22, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(diamond) // 绑定拖拽事件
          this.layer!.add(diamond)
        } else if (shape.type === 'arrow') {
          // 创建箭头路径 - 修正位置计算
          const arrowPath = this.createArrowPath(0, 0, shape.width, shape.height)
          const arrow = new Konva.Path({
            id: shape.id,
            x: shape.x, // 设置正确的x位置
            y: shape.y, // 设置正确的y位置
            data: arrowPath,
            stroke: '#6366f1',
            strokeWidth: 2,
            fill: 'rgba(99, 102, 241, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(arrow) // 绑定拖拽事件
          this.layer!.add(arrow)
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
          name: 'shape', // 添加 'shape' 名称使其能被选择和变换
          shapeType: 'boolean-result', // 标识为布尔运算结果
          // 存储原始路径数据以支持变换
          originalPathData: resultShape.pathData,
        })

        // 创建专门的布尔结果变换器
        const booleanTransformer = createBooleanResultTransformer(resultNode as Konva.Path)
        
        // 将变换器存储在节点上，以便后续清理
        ;(resultNode as any).booleanTransformer = booleanTransformer
        
        // 绑定拖拽事件
        this.bindDragEvents(resultNode)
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
          name: 'shape', // 添加 'shape' 名称使其能被选择和变换
          shapeType: 'boolean-result', // 标识为布尔运算结果
        })

        // 为矩形图形添加变换事件监听
        resultNode.on('transform', () => {
          console.log('🔄 矩形结果正在变换')
        })

        resultNode.on('transformend', () => {
          console.log('✅ 矩形结果变换完成')
        })
        
        // 绑定拖拽事件
        this.bindDragEvents(resultNode)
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

      this.bindDragEvents(konvaShape) // 绑定拖拽事件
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
        Object.assign(this.state, {
          selectedShapeId: clickedShape.id,
          isDragging: true,
          dragOffset: {
            x: this.startX - clickedShape.startX,
            y: this.startY - clickedShape.startY,
          },
        })
        this.update()
      } else {
        this.state.selectedShapeId = null
        this.update()
      }
      return
    }

    // 如果是文本工具，创建文本输入
    if (this.state.currentTool === 'text') {
      this.createTextInput(this.startX, this.startY)
      return
    }

    this.state.isDrawing = true
    this.update()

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

      this.state.shapes = updatedShapes
      this.update()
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
      this.state.isDragging = false
      this.update()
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

      Object.assign(this.state, {
        isDrawing: false,
        shapes: [...this.state.shapes, newShape],
      })
      this.update()
    } else {
      this.state.isDrawing = false
      this.update()
    }
  }

  createTextInput = (x: number, y: number) => {
    // 如果已经在编辑文本，先完成当前编辑
    if (this.state.isEditingText && this.state.textInput) {
      this.finishTextInput()
    }

    Object.assign(this.state, {
      isEditingText: true,
      textInput: {
        x: x,
        y: y,
        text: '',
        fontSize: 16,
        fontFamily: 'Arial',
      },
    })
    this.update()
  }

  finishTextInput = () => {
    if (!this.state.textInput || !this.state.textInput.text.trim()) {
      Object.assign(this.state, { isEditingText: false, textInput: null })
      this.update()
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

    Object.assign(this.state, {
      shapes: [...this.state.shapes, newTextShape],
      isEditingText: false,
      textInput: null,
    })
    this.update()

    this.redrawCanvas()
  }

  handleTextInputChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    if (this.state.textInput) {
      this.state.textInput!.text = target.value
      this.update()
    }
  }

  handleTextInputKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      this.finishTextInput()
    } else if (e.key === 'Escape') {
      Object.assign(this.state, { isEditingText: false, textInput: null })
      this.update()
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

        this.ctx.font = `${shape.fontSize || 16}px ${shape.fontFamily || 'Arial'}`
        const textMetrics = this.ctx.measureText(shape.text || '')
        const textWidth = textMetrics.width
        const textHeight = shape.fontSize || 16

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
        this.ctx!.font = `${shape.fontSize || 16}px ${shape.fontFamily || 'Arial'}`
        this.ctx!.fillStyle = isSelected ? '#dc3545' : '#000000'
        this.ctx!.fillText(shape.text || '', shape.startX, shape.startY)

        // 如果选中，绘制文本边界框
        if (isSelected) {
          const textMetrics = this.ctx!.measureText(shape.text || '')
          const textWidth = textMetrics.width
          const textHeight = shape.fontSize || 16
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
