// components/Path.ts
import Konva from 'konva'

interface Shape {
  id: string
  type: string
  attrs: {
    d?: string
    fill?: string
    stroke?: string
    strokeWidth?: number
    [key: string]: unknown
  }
}

// ✅ 新增：定义导出的数据结构
export interface PathData {
  id: string
  x: number
  y: number
  width: number // 实际宽度（基于缩放）
  height: number // 实际高度
  rotation: number
  scaleX: number
  scaleY: number

  fill: string | CanvasGradient
  stroke: string | CanvasGradient
  strokeWidth: number
  opacity: number
  data: string // SVG path data
}

export class Path {
  private static layer: Konva.Layer | null = null
  private static transformer: Konva.Transformer | null = null
  private static stage: Konva.Stage | null = null
  private static currentTool: 'draw' | 'select' | null = 'select' // 默认选择模式
  // 记录是否处于钢笔模式（通过全局 tool-changed 事件同步）
  private static isPenMode: boolean = false

  // ✅ 新增：保存当前选中的图形实例
  private static selectedShape: Konva.Path | null = null

  // ✅ 新增：订阅/通知机制（供侧边栏使用）
  private static selectionListeners: Set<(data: PathData | null) => void> = new Set()
  private static dataChangeListeners: Set<(data: PathData) => void> = new Set()

  /**
   * 订阅选中图形变化
   */
  static onSelectionChange(listener: (data: PathData | null) => void): () => void {
    this.selectionListeners.add(listener)
    return () => this.selectionListeners.delete(listener)
  }

  /**
   * 订阅图形数据变化（位置、尺寸、样式等被更新时）
   */
  static onDataChange(listener: (data: PathData) => void): () => void {
    this.dataChangeListeners.add(listener)
    return () => this.dataChangeListeners.delete(listener)
  }

  private static emitSelectionChange() {
    const data = this.getSelectedData()
    // 回调方式
    this.selectionListeners.forEach(cb => {
      try {
        cb(data)
      } catch (error) {
        console.error('Selection change listener error:', error)
      }
    })
    // 事件总线方式（可选用）
    document.dispatchEvent(
      new CustomEvent('path:selection-change', {
        detail: data,
      })
    )
  }

  private static emitDataChange() {
    const data = this.getSelectedData()
    if (!data) return
    // 回调方式
    this.dataChangeListeners.forEach(cb => {
      try {
        cb(data)
      } catch (error) {
        console.error('Data change listener error:', error)
      }
    })
    // 事件总线方式（可选用）
    document.dispatchEvent(
      new CustomEvent('path:data-change', {
        detail: data,
      })
    )
  }
  // 初始化方法
  static setup(layer: Konva.Layer, transformer: Konva.Transformer, stage: Konva.Stage) {
    this.layer = layer
    this.transformer = transformer
    this.stage = stage

    // 不再处理点击选择，让 Canvas 统一处理多选逻辑
    // Path 模块只负责同步状态和属性面板更新

    // 同步当前工具，钢笔模式下不应展示 Transformer
    document.addEventListener('tool-changed', (e: Event) => {
      const ce = e as CustomEvent<{ tool: string }>
      const tool = ce?.detail?.tool
      this.isPenMode = tool === 'pen'
      if (this.isPenMode && this.transformer) {
        this.transformer.nodes([])
        this.transformer.visible(false)
        this.layer?.batchDraw()
      } else if (!this.isPenMode && this.transformer) {
        this.transformer.visible(true)
        this.layer?.batchDraw()
      }
    })

    // ✅ 兼容外部（如钢笔/Canvas）触发的选择事件
    document.addEventListener('external-select', (ev: Event) => {
      // 钢笔模式下忽略外部选择，避免显示选中框
      if (this.isPenMode) return
      const ce = ev as CustomEvent<{ nodeId: string }>
      const nodeId = ce?.detail?.nodeId
      if (!nodeId || !this.layer || !this.transformer) return
      const node = this.layer.findOne(`#${nodeId}`)
      if (node && node instanceof Konva.Path) {
        this.transformer.nodes([node])
        this.selectedShape = node
        this.bindEvents(node)
        this.emitSelectionChange()
        this.layer.draw()
      }
    })
  }

  /*
    启动交互式创建：点击按钮后，拖拽生成

   */
  static startDrawing(shape: Shape) {
    if (!this.layer || !this.stage) return

    // ✅ 1. 如果已经在绘制模式，先退出，防止重复进入
    if (this.currentTool === 'draw') {
      // console.log('⚠️ 已在绘制模式，忽略重复点击')
      return
    }

    this.currentTool = 'draw'
    this.stage.container().style.cursor = 'crosshair'
    document.body.style.cursor = 'crosshair'

    // console.log('🎯 进入绘制模式：请在画布上点击并拖拽', this.currentTool)

    // ✅ 2. 定义事件处理器
    const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.evt.button !== 0) return

      const pos = this.stage!.getPointerPosition()!
      const startX = pos.x
      const startY = pos.y

      const previewPath = new Konva.Path({
        id: shape.id,
        x: startX,
        y: startY,
        data: shape.attrs.d || '',
        fill: shape.attrs.fill || 'lightblue',
        stroke: shape.attrs.stroke || 'blue',
        strokeWidth: shape.attrs.strokeWidth || 2,
        // 保持笔画粗细在缩放过程中不变
        strokeScaleEnabled: false,
        opacity: 0.7,
        dash: [6, 4],
        scaleX: 0.1,
        scaleY: 0.1,
        name: 'preview-path',
      })

      this.layer!.add(previewPath)
      this.layer!.draw()

      const handleMouseMove = () => {
        const currentPos = this.stage!.getPointerPosition()!
        const dx = currentPos.x - startX
        const dy = currentPos.y - startY

        const scaleX = Math.abs(dx) < 1 ? 0.1 : dx / 60
        const scaleY = Math.abs(dy) < 1 ? 0.1 : dy / 52

        previewPath.scaleX(scaleX)
        previewPath.scaleY(scaleY)
        this.layer!.draw()
      }

      const handleMouseUp = () => {
        // const finalScaleX = previewPath.scaleX()
        // const finalScaleY = previewPath.scaleY()

        previewPath
          .dash([])
          .opacity(1)
          .draggable(true)
          // 再次确保最终图形笔画不随缩放改变
          .strokeScaleEnabled(false)
          .name('shape') // ✅ 使用shape名称，让Canvas统一处理选择
          .off('mousedown mousemove mouseup')

        this.bindEvents(previewPath)
        this.transformer?.nodes([previewPath])
        this.selectedShape = previewPath // ✅ 创建后自动设为选中

        this.layer!.draw()
        // 通知选中变化
        this.emitSelectionChange()
        // ✅ 清理当前拖拽事件
        this.stage!.off('mousedown', handleMouseDown)
        this.stage!.off('mousemove', handleMouseMove)
        this.stage!.off('mouseup', handleMouseUp)

        // ✅ 重置状态
        this.stage!.container().style.cursor = 'default'
        document.body.style.cursor = 'default'
        this.currentTool = 'select'
      }

      this.stage!.on('mousemove', handleMouseMove)
      this.stage!.on('mouseup', handleMouseUp)
    }

    // ✅ 3. 绑定 mousedown —— 但先解绑防止重复
    this.stage.off('mousedown', handleMouseDown)
    this.stage.on('mousedown', handleMouseDown)
  }

  private static bindEvents(path: Konva.Path) {
    path.off('dragstart dragmove transform')

    // 开始拖拽时，若未被选中，则通知 Canvas 进行选择并附加 Transformer
    path.on('dragstart', () => {
      if (!this.transformer) return
      const nodes = this.transformer.nodes()
      const alreadySelected = nodes.includes(path)
      if (!alreadySelected) {
        const evt = new CustomEvent('external-select', { detail: { nodeId: path.id() } })
        document.dispatchEvent(evt)
      }
    })

    path.on('dragmove', () => {
      // console.log(`📍 ${path.id()} 移动到:`, path.x().toFixed(2), path.y().toFixed(2))
      this.emitDataChange()
    })

    path.on('transform', () => {
      // console.log(`🔄 ${path.id()} 变换:`, {
      //   rotation: path.rotation().toFixed(2),
      //   scaleX: path.scaleX().toFixed(2),
      //   scaleY: path.scaleY().toFixed(2),
      // })
      path.getLayer()?.batchDraw()
      this.emitDataChange()
    })
  }

  // ✅ 新增：对外暴露当前选中图形的数据
  static getSelectedData(): PathData | null {
    if (!this.selectedShape) return null

    const shape = this.selectedShape
    const scaleX = shape.scaleX()
    const scaleY = shape.scaleY()

    // 根据原始 path 尺寸（宽60，高52）计算实际宽高
    return {
      id: shape.id() || shape._id.toString(), // 防止无id
      x: shape.x(),
      y: shape.y(),
      width: 60 * Math.abs(scaleX),
      height: 52 * Math.abs(scaleY),
      rotation: shape.rotation(),
      scaleX: scaleX,
      scaleY: scaleY,

      // Konva 的 fill/stroke 可能为 string 或 CanvasGradient
      fill: (shape.fill() as unknown as string | CanvasGradient) || '',
      stroke: (shape.stroke() as unknown as string | CanvasGradient) || '',
      strokeWidth: shape.strokeWidth(),
      opacity: shape.opacity(),
      data: shape.data(), // 返回 SVG path d 属性
    }
  }
  static updateSelectedData(updates: Partial<PathData>): boolean {
    if (!this.selectedShape) {
      // console.warn('❌ 没有选中任何图形，无法更新')
      return false
    }

    const shape = this.selectedShape

    // 执行更新（只更新传入的字段）
    if (updates.x !== undefined) shape.x(updates.x)
    if (updates.y !== undefined) shape.y(updates.y)
    if (updates.rotation !== undefined) shape.rotation(updates.rotation)
    if (updates.fill !== undefined) shape.fill(updates.fill)
    if (updates.stroke !== undefined) shape.stroke(updates.stroke)
    if (updates.strokeWidth !== undefined) shape.strokeWidth(updates.strokeWidth)
    if (updates.opacity !== undefined) shape.opacity(updates.opacity)

    // 特别注意：width / height 是通过 scaleX/scaleY 控制的
    // 原始 path 宽60 高52，所以我们要反推 scale
    if (updates.width !== undefined && typeof updates.width === 'number') {
      const originalWidth = 60
      const currentScaleX = shape.scaleX()
      const newScaleX = (currentScaleX < 0 ? -1 : 1) * (updates.width / originalWidth)
      shape.scaleX(newScaleX)
    }
    if (updates.height !== undefined && typeof updates.height === 'number') {
      const originalHeight = 52
      const currentScaleY = shape.scaleY()
      const newScaleY = (currentScaleY < 0 ? -1 : 1) * (updates.height / originalHeight)
      shape.scaleY(newScaleY)
    }

    // 如果更新了 data（SVG路径），支持动态修改形状
    if (updates.data !== undefined) {
      shape.data(updates.data)
    }

    // 触发重绘
    shape.getLayer()?.batchDraw()

    // console.log('✅ 图形已更新:', updates)
    this.emitDataChange()
    return true
  }

  /**
   * 设置选中的图形（供Canvas调用）
   */
  static setSelectedShape(shape: Konva.Path | null) {
    this.selectedShape = shape
    this.emitSelectionChange()
  }
}

export default Path
