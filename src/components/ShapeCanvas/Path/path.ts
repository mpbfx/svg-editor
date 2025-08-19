import Konva from 'konva'

import { allElements } from '@/store'
// 定义图形结构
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
  locked?: boolean // 是否锁定
  visible?: boolean
}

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
  locked?: boolean // ✅ 新增字段
  visible?: boolean
}

export class Path {
  private static layer: Konva.Layer | null = null
  private static transformer: Konva.Transformer | null = null
  private static stage: Konva.Stage | null = null
  private static currentTool: 'draw' | 'select' | null = 'select' // 默认选择模式

  // ✅ 当前选中的图形
  private static selectedShape: Konva.Path | null = null
  private static selectionListeners: Set<(data: PathData | null) => void> = new Set()
  private static dataChangeListeners: Set<(data: PathData) => void> = new Set()

  /**
   * 订阅选中变化
   */
  static onSelectionChange(listener: (data: PathData | null) => void): () => void {
    this.selectionListeners.add(listener)
    return () => this.selectionListeners.delete(listener)
  }

  /**
   * 订阅数据变化
   */
  static onDataChange(listener: (data: PathData) => void): () => void {
    this.dataChangeListeners.add(listener)
    return () => this.dataChangeListeners.delete(listener)
  }

  private static emitSelectionChange() {
    const data = this.getSelectedData()
    this.selectionListeners.forEach(cb => {
      try {
        cb(data)
      } catch (error) {
        console.error('Selection change listener error:', error)
      }
    })
    document.dispatchEvent(new CustomEvent('path:selection-change', { detail: data }))
  }

  private static emitDataChange() {
    const data = this.getSelectedData()
    if (!data) return
    this.dataChangeListeners.forEach(cb => {
      try {
        cb(data)
      } catch (error) {
        console.error('Data change listener error:', error)
      }
    })
    document.dispatchEvent(new CustomEvent('path:data-change', { detail: data }))
  }

  /**
   * 初始化
   */
  static setup(layer: Konva.Layer, transformer: Konva.Transformer, stage: Konva.Stage) {
    this.layer = layer
    this.transformer = transformer
    this.stage = stage

    this.stage.on('click', e => {
      if (this.currentTool === 'draw') return

      const target = e.target

      // 点击空白处取消选中
      if (target === this.stage) {
        this.transformer?.nodes([])
        this.selectedShape = null
        this.emitSelectionChange()
      } else if (target instanceof Konva.Path && target.name() === 'custom-path') {
        // 跳过锁定元素
        if (target.getAttr('locked') === true) return

        this.transformer?.nodes([target])
        this.selectedShape = target
        this.emitSelectionChange()
      }
    })
  }

  /**
   * 启动绘制模式
   */
  static startDrawing(shape: Shape) {
    if (!this.layer || !this.stage) return

    // 防止重复进入绘制模式
    if (this.currentTool === 'draw') return

    this.currentTool = 'draw'
    this.setCursor('crosshair')

    const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.evt.button !== 0) return

      const pos = this.stage!.getPointerPosition()!
      const startX = pos.x
      const startY = pos.y

      // 创建预览图形
      const previewPath = new Konva.Path({
        id: shape.id,
        x: startX,
        y: startY,
        data: shape.attrs.d || '',
        fill: shape.attrs.fill || 'lightblue',
        stroke: shape.attrs.stroke || 'blue',
        strokeWidth: shape.attrs.strokeWidth || 2,
        strokeScaleEnabled: false,
        opacity: 0.7,
        dash: [6, 4],
        scaleX: 0.1,
        scaleY: 0.1,
        name: 'preview-path',
        locked: shape.locked === true, // ✅ 保存 locked 状态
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
        // 提升为正式图形
        previewPath
          .dash([])
          .opacity(1)
          .draggable(shape.locked !== true) // 锁定则不可拖
          .strokeScaleEnabled(false)
          .name('custom-path')
          .setAttr('locked', shape.locked === true) // ✅ 确保属性保留
          .setAttr('visible', shape.visible)

        this.bindEvents(previewPath)
        this.transformer?.nodes([previewPath])
        this.selectedShape = previewPath
        this.emitSelectionChange()

        this.layer!.draw()

        // 清理事件
        this.stage!.off('mousemove', handleMouseMove)
        this.stage!.off('mouseup', handleMouseUp)
        this.setCursor('default')
        this.currentTool = 'select'
        allElements.value = this.stage.children[0].children.filter(
          (child, index, array) => index !== 0
        )
      }

      this.stage!.on('mousemove', handleMouseMove)
      this.stage!.on('mouseup', handleMouseUp)
      this.stage!.off('mousedown', handleMouseDown)
    }

    // 绑定 mousedown（先解绑防止重复）
    this.stage.off('mousedown', handleMouseDown)
    this.stage.on('mousedown', handleMouseDown)
  }

  /**
   * 绑定交互事件（拖拽、变换）
   */
  private static bindEvents(path: Konva.Path) {
    // 锁定元素不绑定交互
    if (path.getAttr('locked') === true) {
      path.draggable(false)
      return
    }

    path.off('dragmove transform') // 清理旧事件

    path.on('dragmove', () => {
      this.emitDataChange()
    })

    path.on('transform', () => {
      path.getLayer()?.batchDraw()
      this.emitDataChange()
    })
  }

  /**
   * 获取当前选中图形的数据
   */
  static getSelectedData(): PathData | null {
    if (!this.selectedShape) return null

    const shape = this.selectedShape
    const scaleX = shape.scaleX()
    const scaleY = shape.scaleY()

    return {
      id: shape.id() || shape._id.toString(),
      x: shape.x(),
      y: shape.y(),
      width: 60 * Math.abs(scaleX),
      height: 52 * Math.abs(scaleY),
      rotation: shape.rotation(),
      scaleX: scaleX,
      scaleY: scaleY,
      fill: shape.fill() as string | CanvasGradient,
      stroke: shape.stroke() as string | CanvasGradient,
      strokeWidth: shape.strokeWidth(),
      opacity: shape.opacity(),
      data: shape.data(),
    }
  }

  /**
   * 更新当前选中图形
   */
  static updateSelectedData(updates: Partial<PathData>): boolean {
    if (!this.selectedShape) return false

    const shape = this.selectedShape

    if (updates.x !== undefined) shape.x(updates.x)
    if (updates.y !== undefined) shape.y(updates.y)
    if (updates.rotation !== undefined) shape.rotation(updates.rotation)
    if (updates.fill !== undefined) shape.fill(updates.fill)
    if (updates.stroke !== undefined) shape.stroke(updates.stroke)
    if (updates.strokeWidth !== undefined) shape.strokeWidth(updates.strokeWidth)
    if (updates.opacity !== undefined) shape.opacity(updates.opacity)

    // 处理 width/height → 转为 scale
    if (updates.width !== undefined && typeof updates.width === 'number') {
      const newScaleX = (shape.scaleX() < 0 ? -1 : 1) * (updates.width / 60)
      shape.scaleX(newScaleX)
    }
    if (updates.height !== undefined && typeof updates.height === 'number') {
      const newScaleY = (shape.scaleY() < 0 ? -1 : 1) * (updates.height / 52)
      shape.scaleY(newScaleY)
    }

    if (updates.data !== undefined) {
      shape.data(updates.data)
    }
    if (updates.locked !== undefined) {
      // 调用已有方法设置锁定状态
      this.setLocked(updates.locked)
    }
    if (updates.visible !== undefined) {
      shape.visible(updates.visible)
    }

    shape.getLayer()?.batchDraw()
    this.emitDataChange()
    return true
  }
  static setLocked(locked: boolean, shape: Konva.Path): void {
    shape.setAttr('locked', locked)
    shape.draggable(!locked)
    shape.getLayer()?.batchDraw()
    this.emitDataChange()
  }
  static setVisible(visible: boolean, shape: Konva.Path): void {
    shape.visible(visible)
    shape.getLayer()?.batchDraw()
    this.emitDataChange()
  }

  /**
   * 设置鼠标样式
   */
  private static setCursor(cursor: string) {
    if (this.stage) {
      this.stage.container().style.cursor = cursor
    }
    document.body.style.cursor = cursor
  }

  /**
   * 设置锁定状态（外部调用）
   */
  // static setLocked(locked: boolean): boolean {
  //   if (!this.selectedShape) return false

  //   this.selectedShape.setAttr('locked', locked)
  //   this.selectedShape.draggable(!locked)
  //   this.selectedShape.opacity(locked ? 0.6 : 1)

  //   // 视觉反馈：可加边框或滤镜
  //   if (locked) {
  //     this.selectedShape.stroke('#999')
  //   } else {
  //     // 恢复原 stroke，这里可扩展保存原值
  //   }

  //   this.selectedShape.getLayer()?.batchDraw()
  //   this.emitDataChange()
  //   return true
  // }

  /**
   * 判断当前选中是否锁定
   */
  static isLocked(): boolean {
    return this.selectedShape?.getAttr('locked') === true
  }
}

export default Path
