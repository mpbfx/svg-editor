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
  fill: string
  stroke: string
  strokeWidth: number
  opacity: number
  data: string // SVG path data
}

export class Path {
  private static layer: Konva.Layer | null = null
  private static transformer: Konva.Transformer | null = null
  private static stage: Konva.Stage | null = null
  private static currentTool: 'draw' | 'select' | null = 'select' // 默认选择模式

  // ✅ 新增：保存当前选中的图形实例
  private static selectedShape: Konva.Path | null = null

  // 初始化方法
  static setup(layer: Konva.Layer, transformer: Konva.Transformer, stage: Konva.Stage) {
    this.layer = layer
    this.transformer = transformer
    this.stage = stage

    // ✅ 新增：绑定舞台点击事件，实现点击选中图形
    this.stage.on('click', e => {
      // 如果当前是绘制模式，不响应选择
      if (this.currentTool === 'draw') return

      const target = e.target
      // 如果点击的是舞台空白区域，target 是 stage 本身
      if (target === this.stage) {
        this.transformer?.nodes([])
        this.selectedShape = null // ✅ 清空选中引用
      } else if (target instanceof Konva.Path && target.name() === 'custom-path') {
        // 选中自定义路径
        this.transformer?.nodes([target])
        this.selectedShape = target // ✅ 保存选中图形引用
      }
    })
  }

  /**
   * 启动交互式创建：点击按钮后，拖拽生成三角形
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
        x: startX,
        y: startY,
        data: shape.attrs.d || '',
        fill: shape.attrs.fill || 'lightblue',
        stroke: shape.attrs.stroke || 'blue',
        strokeWidth: shape.attrs.strokeWidth || 2,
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
          .name('custom-path') // ✅ 命名，便于选择
          .off('mousedown mousemove mouseup')

        this.bindEvents(previewPath)
        this.transformer?.nodes([previewPath])
        this.selectedShape = previewPath // ✅ 创建后自动设为选中

        this.layer!.draw()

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
    path.off('dragmove transform')

    path.on('dragmove', () => {
      // console.log(`📍 ${path.id()} 移动到:`, path.x().toFixed(2), path.y().toFixed(2))
    })

    path.on('transform', () => {
      // console.log(`🔄 ${path.id()} 变换:`, {
      //   rotation: path.rotation().toFixed(2),
      //   scaleX: path.scaleX().toFixed(2),
      //   scaleY: path.scaleY().toFixed(2),
      // })
      path.getLayer()?.batchDraw()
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
      fill: shape.fill() || '',
      stroke: shape.stroke() || '',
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
    return true
  }
}

export default Path
