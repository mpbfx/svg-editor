// components/Path.ts
import Konva from 'konva'
import { toInt32ShapeObject } from '@/utils/fixedPoint'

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
  /**
   * 自动将当前选中的开放路径闭合为 polygon
   * 仅处理 SVG path data 以 M/L/C/Q/A 等开头、结尾不是 Z/z 的情况
   */
  static closeOpenPath(): boolean {
    if (!this.selectedShape) return false;
    const shape = this.selectedShape;
    let d = shape.data();
    if (!d) return false;
    // 判断是否已闭合（以 Z/z 结尾）
    const isClosed = /[zZ]\s*$/.test(d);
    if (isClosed) return false;
    // 自动闭合：在 path data 末尾加 Z
    d = d.trim() + ' Z';
    shape.data(d);
    shape.getLayer()?.batchDraw();
    this.emitDataChange();
    return true;
  }
  private static layer: Konva.Layer | null = null
  private static transformer: Konva.Transformer | null = null
  private static stage: Konva.Stage | null = null
  private static currentTool: 'draw' | 'select' | null = 'select' // 默认选择模式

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

    // ✅ 兼容外部（如钢笔/Canvas）触发的选择事件
    document.addEventListener('external-select', (ev: Event) => {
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

      const rawPos = this.stage!.getPointerPosition()
      if (!rawPos) return
      const transform = this.stage!.getAbsoluteTransform().copy()
      transform.invert()
      const pos = transform.point(rawPos)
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
        const raw = this.stage!.getPointerPosition()
        if (!raw) return
        const tr = this.stage!.getAbsoluteTransform().copy()
        tr.invert()
        const currentPos = tr.point(raw)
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
    const raw = {
      id: shape.id() || shape._id.toString(), // 防止无id
      x: shape.x(),
      y: shape.y(),
      width: 60 * Math.abs(scaleX),
      height: 52 * Math.abs(scaleY),
      rotation: shape.rotation(),
      scaleX: scaleX,
      scaleY: scaleY,
      fill: (shape.fill() as unknown as string | CanvasGradient) || '',
      stroke: (shape.stroke() as unknown as string | CanvasGradient) || '',
      strokeWidth: shape.strokeWidth(),
      opacity: shape.opacity(),
      data: shape.data(),
    }
    return toInt32ShapeObject(raw)
  }
  static updateSelectedData(updates: Partial<PathData>): boolean {
    if (!this.selectedShape) return false
    const shape = this.selectedShape
    // 先整数化
    const intUpdates = toInt32ShapeObject(updates)
    // 执行更新（只更新传入的字段）
    if (intUpdates.x !== undefined) shape.x(intUpdates.x)
    if (intUpdates.y !== undefined) shape.y(intUpdates.y)
    if (intUpdates.rotation !== undefined) shape.rotation(intUpdates.rotation)
    if (intUpdates.fill !== undefined) shape.fill(intUpdates.fill)
    if (intUpdates.stroke !== undefined) shape.stroke(intUpdates.stroke)
    if (intUpdates.strokeWidth !== undefined) shape.strokeWidth(intUpdates.strokeWidth)
    if (intUpdates.opacity !== undefined) shape.opacity(intUpdates.opacity)
    if (intUpdates.width !== undefined && typeof intUpdates.width === 'number') {
      const originalWidth = 60
      const currentScaleX = shape.scaleX()
      const newScaleX = (currentScaleX < 0 ? -1 : 1) * (intUpdates.width / originalWidth)
      shape.scaleX(newScaleX)
    }
    if (intUpdates.height !== undefined && typeof intUpdates.height === 'number') {
      const originalHeight = 52
      const currentScaleY = shape.scaleY()
      const newScaleY = (currentScaleY < 0 ? -1 : 1) * (intUpdates.height / originalHeight)
      shape.scaleY(newScaleY)
    }
    if (intUpdates.data !== undefined) shape.data(intUpdates.data)
    shape.getLayer()?.batchDraw()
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
