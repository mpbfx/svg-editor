// components/Path.ts
import Konva from 'konva'

import { allElements } from '@/store'
import { elements, updateElement } from '@/store'
import { applyCursor } from '@/utils/cursor'
// 定义图形结构
import { PathOffsetUtils } from '@/utils/pathOffset'
import { ShapeToPathConverter } from '@/utils/shapeToPath'

interface Shape {
  id: string
  type: string
  name?: string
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
  pathOffset: number

  fill: string | CanvasGradient
  stroke: string | CanvasGradient
  strokeWidth: number
  opacity: number
  data: string // SVG path data
  locked?: boolean // ✅ 新增字段
  visible?: boolean
  // 🔽 可选的样式扩展，供属性面板使用
  gradientType?: 'none' | 'linear' | 'radial'
  gradientColors?: string[]
  // ✨ 新增：更精细的渐变控制
  gradientAngle?: number // 线性渐变角度（度）
  gradientStartX?: number // 渐变起始点X（0-1）
  gradientStartY?: number // 渐变起始点Y（0-1）
  gradientEndX?: number // 渐变结束点X（0-1）
  gradientEndY?: number // 渐变结束点Y（0-1）
  gradientCenterX?: number // 径向渐变中心X（0-1）
  gradientCenterY?: number // 径向渐变中心Y（0-1）
  gradientRadius?: number // 径向渐变半径（0-1）
  gradientColorStops?: Array<{ color: string; position: number }> // 颜色停止点
  shadowBlur?: number
  shadowColor?: string
  shadowDistance?: number
  // ✨ 新增：阴影方向控制
  shadowAngle?: number // 阴影角度（度，0度=向右，90度=向下）
  shadowOffsetX?: number // 阴影X偏移
  shadowOffsetY?: number // 阴影Y偏移
  borderRadius?: number
  borderStyle?: 'solid' | 'dashed' | 'dotted' | 'double'
}

// ===== 历史记录相关类型（直接使用 PathData）=====
interface HistoryEntry {
  type: 'add' | 'remove' | 'update' | 'batch-update'
  before?: PathData
  after?: PathData
  beforeList?: PathData[]
  afterList?: PathData[]
}

export class Path {
  private static layer: Konva.Layer | null = null
  private static transformer: Konva.Transformer | null = null
  private static stage: Konva.Stage | null = null

  private static currentTool: 'draw' | 'select' | 'text' | null = 'select' // 默认选择模式

  // 记录是否处于钢笔模式（通过全局 tool-changed 事件同步）
  private static isPenMode: boolean = false

  // ✅ 新增：保存当前选中的图形实例 - 支持多种图形类型
  private static selectedShape: Konva.Shape | null = null

  // ✅ 新增：保存原始路径数据（用于offset计算）
  private static originalPathData = new Map<string, string>()

  // ✅ 新增：保存偏移路径图形实例
  private static offsetPaths = new Map<string, Konva.Path>()

  // ✅ 新增：订阅/通知机制（供侧边栏使用）
  private static selectionListeners: Set<(data: PathData | null) => void> = new Set()
  private static dataChangeListeners: Set<(data: PathData) => void> = new Set()

  // ====== 撤销 / 重做：历史栈 ======
  private static history: any[] = []
  private static redoStack: any[] = []
  private static keydownBound = false

  // ✅ 新增：Shift键状态监听
  private static isShiftPressed: boolean = false
  private static shiftKeyBound = false

  // ✅ 优化：生成精确正图形的方法
  private static generateRegularShape(shapeType: string, size: number): string {
    switch (shapeType) {
      case 'rectangle':
        // 生成精确正方形
        return `M0 0 H${size} V${size} H0 Z`
      case 'circle':
        // 生成精确正圆（使用4段贝塞尔曲线近似，更平滑）
        const radius = size / 2
        const kappa = 0.5522847498 // 贝塞尔曲线控制点系数
        const offset = radius * kappa

        return [
          `M${radius},0`,
          `C${radius + offset},0 ${size},${radius - offset} ${size},${radius}`,
          `C${size},${radius + offset} ${radius + offset},${size} ${radius},${size}`,
          `C${radius - offset},${size} 0,${radius + offset} 0,${radius}`,
          `C0,${radius - offset} ${radius - offset},0 ${radius},0 Z`,
        ].join(' ')
      case 'line':
        // 生成45度对角线
        return `M0 0 L${size} ${size}`
      case 'triangle':
        // 生成精确正三角形（等边三角形）
        const height = (size * Math.sqrt(3)) / 2
        const halfWidth = size / 2
        return `M${halfWidth},0 L${size},${height} L0,${height} Z`
      default:
        return ''
    }
  }

  // ✅ 新增：将图形添加到全局 elements 状态中，确保历史记录能正确恢复
  private static addShapeToElements(shape: Konva.Shape, originalShape: Shape) {
    try {
      // 根据形状类型确定 elementType
      let elementType: ElementType = 'path'
      if (originalShape.name?.includes('rectangle')) {
        elementType = 'rectangle'
      } else if (originalShape.name?.includes('circle')) {
        elementType = 'circle'
      } else if (originalShape.name?.includes('line')) {
        elementType = 'line'
      } else if (originalShape.name?.includes('triangle')) {
        elementType = 'path' // 三角形使用 path 类型
      }

      // 创建 element 数据
      const element = {
        id: shape.id(),
        type: elementType,
        name: shape.id(),
        attrs: {
          id: shape.id(),
          name: shape.id(),
          x: shape.x(),
          y: shape.y(),
          width: 60 * Math.abs(shape.scaleX()),
          height: 52 * Math.abs(shape.scaleY()),
          fill: (shape as any).fill() || 'transparent',
          stroke: (shape as any).stroke() || '#000000',
          strokeWidth: (shape as any).strokeWidth() || 2,
          ...(elementType === 'path' ? { d: this.isKonvaPath(shape) ? shape.data() : '' } : {}),
        },
        className: elementType,
        style: {
          opacity: shape.opacity() || 1,
        },
        transform: {
          x: shape.x(),
          y: shape.y(),
          rotation: shape.rotation(),
          scaleX: shape.scaleX(),
          scaleY: shape.scaleY(),
        },
        layerId: 'default-layer',
        locked: shape.getAttr('locked') || false,
        visible: shape.visible() !== false,
        children: [],
      }

      // 添加图形到全局状态
      try {
        addElement(element)

        // 立即检查 elements 状态是否更新
        // 验证元素是否成功添加
        const addedElement = allElements.value.find(el => el.id === element.id)
        if (!addedElement) {
          console.warn('图形工具：元素未添加到状态中')
        }
      } catch (error) {
        console.error('图形工具：addElement 调用失败:', error)
      }

      // 验证元素是否成功添加到 elements 状态
      // 元素添加完成

      // 添加全局历史记录
      const shapeName = this.getShapeDisplayName(originalShape.name || originalShape.id)
      addHistoryItem(`创建${shapeName}`)
    } catch (error) {
      console.error('🔷 图形工具：添加图形到 elements 状态失败:', error)
    }
  }

  // ✅ 新增：获取图形的显示名称
  private static getShapeDisplayName(shapeName: string): string {
    if (shapeName.includes('rectangle')) return '矩形'
    if (shapeName.includes('circle')) return '圆形'
    if (shapeName.includes('line')) return '直线'
    if (shapeName.includes('triangle')) return '三角形'
    return '图形'
  }

  private static snapshot(shape: Konva.Path): PathData {
    const scaleX = shape.scaleX()
    const scaleY = shape.scaleY()
    return {
      id: shape.id(),
      x: shape.x(),
      y: shape.y(),
      width: 60 * Math.abs(scaleX),
      height: 52 * Math.abs(scaleY),
      rotation: shape.rotation(),
      scaleX,
      scaleY,
      pathOffset: (shape as any).pathOffset || 0,
      data: this.isKonvaPath(shape) ? (shape as Konva.Path).data() : '',
      fill: shape.fill(),
      stroke: shape.stroke(),
      strokeWidth: shape.strokeWidth(),
      opacity: shape.opacity(),
      // 扩展样式（通过自定义 attr 存储）
      gradientType: (shape.getAttr('gradientType') as any) || 'none',
      gradientColors: (shape.getAttr('gradientColors') as any) || undefined,
      shadowBlur: shape.shadowBlur?.(),
      shadowColor: shape.shadowColor?.(),
      shadowDistance:
        (shape.getAttr('shadowDistance') as number | undefined) ??
        (() => {
          const ox = typeof shape.shadowOffsetX === 'function' ? shape.shadowOffsetX() : 0
          const oy = typeof shape.shadowOffsetY === 'function' ? shape.shadowOffsetY() : 0
          const d = Math.max(Math.abs(ox || 0), Math.abs(oy || 0))
          return d || undefined
        })(),
      // ✨ 新增：阴影方向控制参数的读取
      shadowAngle: (shape.getAttr('shadowAngle') as number) ?? 315, // 默认315度（右下角）
      shadowOffsetX:
        (shape.getAttr('shadowOffsetX') as number) ??
        (typeof shape.shadowOffsetX === 'function' ? shape.shadowOffsetX() : 0),
      shadowOffsetY:
        (shape.getAttr('shadowOffsetY') as number) ??
        (typeof shape.shadowOffsetY === 'function' ? shape.shadowOffsetY() : 0),
      borderRadius: (shape.getAttr('borderRadius') as number | undefined) ?? undefined,
      borderStyle: (shape.getAttr('borderStyle') as any) ?? undefined,
    }
  }

  private static rebuildShape(snap: PathData): Konva.Path {
    const shape = new Konva.Path({
      id: snap.id,
      x: snap.x,
      y: snap.y,
      data: snap.data,
      fill: snap.fill,
      stroke: snap.stroke,
      strokeWidth: snap.strokeWidth,
      opacity: snap.opacity,
      strokeScaleEnabled: false,

      name: 'custom-path',

      draggable: true,
      scaleX: snap.scaleX,
      scaleY: snap.scaleY,
      rotation: snap.rotation,
    })
    // 还原扩展样式
    if (snap.borderStyle) {
      shape.setAttr('borderStyle', snap.borderStyle)
      this.applyBorderStyle(shape, snap.borderStyle)
    }
    if (snap.shadowBlur != null) shape.shadowBlur(snap.shadowBlur)
    if (snap.shadowColor) shape.shadowColor(snap.shadowColor)
    if (snap.shadowDistance != null) {
      shape.setAttr('shadowDistance', snap.shadowDistance)
      // 使用新的角度控制方式，如果有角度参数则使用，否则使用默认值
      const shadowAngle = snap.shadowAngle ?? 315 // 默认右下角
      this.applyShadowWithAngle(shape, snap.shadowDistance, shadowAngle)
    }

    // ✨ 新增：阴影方向控制参数的恢复
    if (snap.shadowAngle != null) {
      shape.setAttr('shadowAngle', snap.shadowAngle)
    }
    if (snap.shadowOffsetX != null) {
      shape.setAttr('shadowOffsetX', snap.shadowOffsetX)
    }
    if (snap.shadowOffsetY != null) {
      shape.setAttr('shadowOffsetY', snap.shadowOffsetY)
    }

    // 如果有直接的偏移值，优先使用它们
    if (snap.shadowOffsetX != null || snap.shadowOffsetY != null) {
      const offsetX = snap.shadowOffsetX ?? 0
      const offsetY = snap.shadowOffsetY ?? 0
      shape.shadowOffset({ x: offsetX, y: offsetY })
    }
    if (
      snap.gradientType &&
      snap.gradientType !== 'none' &&
      snap.gradientColors &&
      snap.gradientColors.length >= 2
    ) {
      shape.setAttr('gradientType', snap.gradientType)
      shape.setAttr('gradientColors', snap.gradientColors)
      this.applyGradient(shape, snap.gradientType, snap.gradientColors, snap)
    }
    if (snap.borderRadius != null) {
      shape.setAttr('borderRadius', snap.borderRadius)
      // 仅当是矩形类图形时重建圆角路径
      if (shape.id().includes('rectangle')) {
        shape.data(this.generateRoundedRectPath(60, 52, snap.borderRadius))
      }
    }

    this.layer?.add(shape)
    this.bindEvents(shape)
    return shape
  }

  private static pushHistory(entry: HistoryEntry) {
    this.history.push(entry)
    // 一旦有新操作，清空 redo 栈
    this.redoStack = []
    // console.log('📜 push history', entry.type, entry)
  }

  // 批量更新记录（对齐 / 分布 等多节点同时变化）
  static recordBatchUpdate(beforeList: PathData[], afterList: PathData[]) {
    // 判断是否真的有变化
    const changed = beforeList.some(b => {
      const a = afterList.find(x => x.id === b.id)
      if (!a) return false
      return (
        b.x !== a.x ||
        b.y !== a.y ||
        b.scaleX !== a.scaleX ||
        b.scaleY !== a.scaleY ||
        b.rotation !== a.rotation ||
        b.width !== a.width ||
        b.height !== a.height
      )
    })
    if (!changed) return
    this.pushHistory({ type: 'batch-update', beforeList, afterList })
  }

  // 捕获一组 Konva.Path 的 PathData（只捕获 name=custom-path 的）
  static capturePathData(paths: Konva.Path[]): PathData[] {
    return paths
      .filter(p => p instanceof Konva.Path && p.name() === 'custom-path')

      .map(p => this.snapshot(p))
  }

  private static recordAdd(shape: Konva.Path) {
    this.pushHistory({ type: 'add', after: this.snapshot(shape) })
  }
  private static recordRemove(snap: PathData) {
    this.pushHistory({ type: 'remove', before: snap })
  }
  private static recordUpdate(before: PathData, after: PathData) {
    // 如果位置/缩放/旋转等都没变化则不记录
    const changed =
      before.x !== after.x ||
      before.y !== after.y ||
      before.width !== after.width ||
      before.height !== after.height ||
      before.scaleX !== after.scaleX ||
      before.scaleY !== after.scaleY ||
      before.rotation !== after.rotation ||
      before.data !== after.data ||
      before.fill !== after.fill ||
      before.stroke !== after.stroke ||
      before.strokeWidth !== after.strokeWidth ||
      before.opacity !== after.opacity
    if (changed) this.pushHistory({ type: 'update', before, after })
  }

  static undo() {
    if (!this.layer || this.history.length === 0) return
    const entry = this.history.pop() as HistoryEntry
    this.applyEntry(entry, 'undo')
    this.redoStack.push(entry)
    this.layer.draw()
  }

  static redo() {
    if (!this.layer || this.redoStack.length === 0) return
    const entry = this.redoStack.pop() as HistoryEntry
    this.applyEntry(entry, 'redo')
    this.history.push(entry)
    this.layer.draw()
  }

  private static applyEntry(entry: HistoryEntry, direction: 'undo' | 'redo') {
    switch (entry.type) {
      case 'add':
        if (direction === 'undo') {
          // 删除添加的图形
          if (entry.after) {
            const node = this.layer!.findOne(`#${entry.after.id}`) as Konva.Path | null
            if (node) node.destroy()
            if (this.selectedShape && this.selectedShape.id() === entry.after.id) {
              this.selectedShape = null
              this.transformer?.nodes([])
            }
          }
        } else {
          // 重做添加
          if (entry.after) this.rebuildShape(entry.after)
        }
        break
      case 'remove':
        if (direction === 'undo') {
          // 重新创建被删除的
          if (entry.before) this.rebuildShape(entry.before)
        } else {
          // 再次删除
          if (entry.before) {
            const node = this.layer!.findOne(`#${entry.before.id}`) as Konva.Path | null
            if (node) node.destroy()
            if (this.selectedShape && this.selectedShape.id() === entry.before.id) {
              this.selectedShape = null
              this.transformer?.nodes([])
            }
          }
        }
        break
      case 'update':
        if (entry.before && entry.after) {
          const targetSnap = direction === 'undo' ? entry.before : entry.after
          let node = this.layer!.findOne(`#${targetSnap.id}`) as Konva.Path | null
          if (!node) {
            // 若节点不存在（理论少见），重建
            node = this.rebuildShape(targetSnap)
          } else {
            node.position({ x: targetSnap.x, y: targetSnap.y })
            node.scale({ x: targetSnap.scaleX, y: targetSnap.scaleY })
            node.rotation(targetSnap.rotation)
            node.data(targetSnap.data)
            node.fill(targetSnap.fill)
            node.stroke(targetSnap.stroke)
            node.strokeWidth(targetSnap.strokeWidth)
            node.opacity(targetSnap.opacity)
          }
          if (this.selectedShape && this.selectedShape.id() === targetSnap.id) {
            this.selectedShape = node
          }
        }
        break
      case 'batch-update':
        const list = direction === 'undo' ? entry.beforeList : entry.afterList
        if (list) {
          list.forEach(snap => {
            let node = this.layer!.findOne(`#${snap.id}`) as Konva.Path | null
            if (!node) {
              node = this.rebuildShape(snap)
            } else {
              node.position({ x: snap.x, y: snap.y })
              node.scale({ x: snap.scaleX, y: snap.scaleY })
              node.rotation(snap.rotation)
              node.data(snap.data)
              node.fill(snap.fill)
              node.stroke(snap.stroke)
              node.strokeWidth(snap.strokeWidth)
              node.opacity(snap.opacity)
            }
            if (this.selectedShape && this.selectedShape.id() === snap.id) {
              this.selectedShape = node
            }
          })
        }
        break
    }
    this.emitSelectionChange()
  }

  static deleteSelected(): boolean {
    if (!this.selectedShape) return false
    const snap = this.snapshot(this.selectedShape)
    this.selectedShape.destroy()
    this.selectedShape = null
    this.transformer?.nodes([])
    this.recordRemove(snap)
    this.layer?.draw()
    this.emitSelectionChange()
    return true
  }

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
    // console.log('🖼️ 选中图形变化，当前选中数据:', data)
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

  // 通知数据变化（供Canvas等外部模块实时驱动属性面板刷新）
  static notifyDataChange() {
    this.emitDataChange()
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

    // 绑定快捷键（只绑定一次）
    if (!this.keydownBound) {
      const doc = stage.container().ownerDocument || document
      doc.addEventListener('keydown', e => {
        const key = e.key.toLowerCase()
        if (e.ctrlKey && !e.shiftKey && key === 'z') {
          e.preventDefault()
          Path.undo()
        } else if (e.ctrlKey && (key === 'y' || (e.shiftKey && key === 'z'))) {
          e.preventDefault()
          Path.redo()
        } else if (key === 'delete' || key === 'backspace') {
          // 当钢笔工具处于激活/编辑状态或选中节点被钢笔编辑隐藏时，禁止全局删除图形
          if (this.isPenMode) return
          const sel = this.selectedShape
          const isEditingHidden = !!(sel as any)?.getAttr?.('penEditingHidden')
          if (isEditingHidden) return
          if (Path.deleteSelected()) {
            e.preventDefault()
          }
        }
      })
      this.keydownBound = true
    }

    // ✅ 新增：绑定Shift键状态监听（只绑定一次）
    if (!this.shiftKeyBound) {
      const doc = stage.container().ownerDocument || document
      doc.addEventListener('keydown', e => {
        if (e.key === 'Shift') {
          this.isShiftPressed = true
        }
      })
      doc.addEventListener('keyup', e => {
        if (e.key === 'Shift') {
          this.isShiftPressed = false
        }
      })
      this.shiftKeyBound = true
    }
  }

  /*
    启动交互式创建：点击按钮后，拖拽生成

   */
  static startDrawing(shape: Shape) {
    if (!this.layer || !this.stage) return

    // ✅ 1. 如果已经在绘制模式，先退出，防止重复进入
    if (this.currentTool === 'draw') {
      this.stage.off('mousedown.draw')
      this.stage.off('mousemove.draw')
      this.stage.off('mouseup.draw')
    }

    this.currentTool = 'draw'
    applyCursor(this.stage.container(), 'crosshair')

    // console.log('🎯 进入绘制模式：请在画布上点击并拖拽', this.currentTool)

    // ✅ 2. 定义事件处理器
    const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.evt.button !== 0 || this.currentTool !== 'draw') return // ✅ 确保仅在绘制模式下触发
      const x = this.stage.x()
      const y = this.stage.y()
      const pos = this.stage!.getPointerPosition()!
      const scale = this.stage!.scaleX()
      const startX = (pos.x - x) / scale
      const startY = (pos.y - y) / scale
      // const startX = pos.x
      // const startY = pos.y

      const actualShapeId = shape.id + '-' + Date.now()
      const previewPath = new Konva.Path({
        id: actualShapeId,
        x: startX,
        y: startY,
        width: 0,
        height: 0,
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

        name: shape.name || 'custom-path',
      })

      // 设置pathOffset初始值
      ;(previewPath as any).pathOffset = 0

      // 保存原始路径数据，使用实际的图形ID
      this.originalPathData.set(actualShapeId, shape.attrs.d || '')

      this.layer!.add(previewPath)
      this.layer!.draw()
      this.emitSelectionChange()

      const handleMouseMove = () => {
        const currentPos = this.stage!.getPointerPosition()!
        const scale = this.stage!.scaleX()
        const x = (currentPos.x - this.stage.x()) / scale
        const y = (currentPos.y - this.stage.y()) / scale
        // previewPath.x(Math.min(previewPath.x(), x))
        // previewPath.y(Math.min(previewPath.y(), y))
        previewPath.width(Math.abs(x - previewPath.x()))
        previewPath.height(Math.abs(y - previewPath.y()))
        const dx = x - previewPath.x()
        const dy = y - previewPath.y()

        const scaleX = Math.abs(dx) < 1 ? 0.1 : dx / 60
        const scaleY = Math.abs(dy) < 1 ? 0.1 : dy / 52

        // ✅ 重新设计：Shift键绘制真正的正图形，尺寸与实际拖拽匹配
        if (this.isShiftPressed) {
          const shapeName = shape.name || shape.id
          const _size = Math.max(Math.abs(dx), Math.abs(dy))

          // 计算实际尺寸，不使用固定比例
          const actualWidth = Math.abs(dx)
          const actualHeight = Math.abs(dy)
          const actualSize = Math.max(actualWidth, actualHeight)

          // 根据拖拽方向确定起始点
          const startPosX = dx < 0 ? startX - actualSize : startX
          const startPosY = dy < 0 ? startY - actualSize : startY

          if (shapeName.includes('rectangle')) {
            // 矩形：生成真正的正方形，尺寸=实际拖拽距离
            const squarePath = this.generateRegularShape('rectangle', actualSize)
            previewPath.data(squarePath)
            previewPath.x(startPosX)
            previewPath.y(startPosY)
            previewPath.scaleX(1)
            previewPath.scaleY(1)
          } else if (shapeName.includes('circle')) {
            // 椭圆：生成真正的正圆，直径=实际拖拽距离
            const circlePath = this.generateRegularShape('circle', actualSize)
            previewPath.data(circlePath)
            previewPath.x(startPosX)
            previewPath.y(startPosY)
            previewPath.scaleX(1)
            previewPath.scaleY(1)
          } else if (shapeName.includes('line')) {
            // 线条：生成45度线，长度=实际拖拽距离
            const linePath = this.generateRegularShape('line', actualSize)
            previewPath.data(linePath)
            previewPath.x(startPosX)
            previewPath.y(startPosY)
            previewPath.scaleX(1)
            previewPath.scaleY(1)
          } else if (shapeName.includes('triangle')) {
            // 三角形：生成真正的正三角形，边长=实际拖拽距离
            const trianglePath = this.generateRegularShape('triangle', actualSize)
            previewPath.data(trianglePath)
            previewPath.x(startPosX)
            previewPath.y(startPosY)
            previewPath.scaleX(1)
            previewPath.scaleY(1)
          }

          // 不再使用缩放，直接使用实际尺寸
          return
        }

        // 非Shift模式：保持原有缩放逻辑
        previewPath.to({
          scaleX: scaleX,
          scaleY: scaleY,
          duration: 0.0,
          easing: Konva.Easings.EaseOut,
        })
        this.layer!.draw()
        this.layer!.batchDraw()
      }

      const handleMouseUp = () => {
        // ✅ Shift 正图形逻辑（原样保留）
        if (this.isShiftPressed) {
          const shapeName = shape.name || shape.id
          const currentPos = this.stage!.getPointerPosition()!
          const dx = currentPos.x - startX
          const dy = currentPos.y - startY

          // 计算实际尺寸，不使用固定比例
          const actualWidth = Math.abs(dx)
          const actualHeight = Math.abs(dy)
          const actualSize = Math.max(actualWidth, actualHeight)

          // 根据拖拽方向确定起始点
          const finalX = dx < 0 ? startX - actualSize : startX
          const finalY = dy < 0 ? startY - actualSize : startY

          // 根据形状类型生成精确的路径数据
          let finalPath = ''
          if (shapeName.includes('rectangle')) {
            // 矩形：生成真正的正方形，边长=实际拖拽距离
            finalPath = this.generateRegularShape('rectangle', actualSize)
          } else if (shapeName.includes('circle')) {
            // 椭圆：生成真正的正圆，直径=实际拖拽距离
            finalPath = this.generateRegularShape('circle', actualSize)
          } else if (shapeName.includes('line')) {
            // 线条：生成45度线，长度=实际拖拽距离
            finalPath = this.generateRegularShape('line', actualSize)
          } else if (shapeName.includes('triangle')) {
            // 三角形：生成真正的正三角形，边长=实际拖拽距离
            finalPath = this.generateRegularShape('triangle', actualSize)
          }

          if (finalPath) {
            // previewPath.data(finalPath)
            // previewPath.scaleX(1)
            // previewPath.scaleY(1)
            // if (dx < 0) previewPath.x(startX - size)
            // if (dy < 0) previewPath.y(startY - size)
            // 设置精确的路径数据
            previewPath.data(finalPath)
            // 重置缩放为1，因为路径数据已经包含了精确的尺寸
            previewPath.scaleX(1)
            previewPath.scaleY(1)

            // 精确定位，确保图形从起始点开始
            previewPath.x(finalX)
            previewPath.y(finalY)
          }
        }

        if (this.currentTool !== 'draw') return

        previewPath
          .dash([])
          .opacity(1)
          .draggable(true)
          .strokeScaleEnabled(false)
          .name('shape') // ✅ 关键：让吸附/选择/面板逻辑识别
          .setAttr('locked', shape.locked === true)
          .setAttr('visible', shape.visible)

        this.bindEvents(previewPath)
        this.transformer?.nodes([previewPath])
        this.selectedShape = previewPath
        console.log('✅ 完成图形绘制，生成新图形:', previewPath)

        this.layer!.draw()
        this.emitSelectionChange()
        this.recordAdd(previewPath)

        // 清理临时事件
        this.stage!.off('mousemove.draw', handleMouseMove)
        this.stage!.off('mouseup.draw', handleMouseUp)
        if (this.currentTool === 'draw') {
          this.stage!.off('mousedown.draw', handleMouseDown)
          this.stage!.on('mousedown.draw', handleMouseDown)
        } else {
          this.stopDrawing()
        }

        // 重置状态
        applyCursor(this.stage!.container(), 'default')
        this.currentTool = 'select'
        this.requestLayerSync()
        // 同步舞台中的 Konva 节点到全局 elements（类型上此处仅占位，避免类型错误）
        try {
          const layer = this.stage?.children?.[1] as any
          const kids = (layer?.children || []).filter((_: any, index: number) => {
            // 基础索引过滤
            if (index < 9) return false

            // 过滤掉系统内部对象和空Group
            const child = layer.children[index]
            const id = child.id?.() || child.id
            if (id === 'selection-rectangle' || id === 'hit-rect' || id === 'transformer')
              return false

            // 过滤掉空的Group
            if (child.getClassName?.() === 'Group') {
              const realChildren =
                child.children?.filter(
                  (c: any) => c.id?.() !== 'hit-rect' && c.id?.() !== 'selection-rectangle'
                ) || []
              return realChildren.length > 0
            }

            return true
          })
          ;(allElements as any).value = kids as any
        } catch (error) {
          void error
        }

        // 更新allElements以同步到图层面板
        if (this.stage && this.stage.children[1]) {
          const konvaNodes = this.stage.children[1].children.filter((child, index) => {
            // 基础索引过滤 + 有效性检查
            if (index < 9) return false

            // 过滤掉系统内部对象
            const id = child.id()
            if (id === 'selection-rectangle' || id === 'hit-rect' || id === 'transformer')
              return false

            // 过滤掉空的Group（没有有效子元素）
            if (child.getClassName() === 'Group') {
              const group = child as Konva.Group
              const realChildren =
                group.children?.filter(
                  c => c.id() !== 'hit-rect' && c.id() !== 'selection-rectangle'
                ) || []
              return realChildren.length > 0
            }

            return true
          })
          const convertKonvaNodesToElementData = (nodes: Konva.Node[]): any[] => {
            return nodes
              .map(node => {
                const scaleX = node.scaleX()
                const scaleY = node.scaleY()

                // 检查节点是否为Shape类型（有fill、stroke等属性）
                const isShape = 'fill' in node && 'stroke' in node && 'strokeWidth' in node
                const className = node.getClassName().toLowerCase()
                const typeMap: Record<string, any> = {
                  path: 'path',
                  rect: 'rectangle',
                  rectangle: 'rectangle',
                  circle: 'circle',
                  line: 'line',
                  text: 'text',
                  group: 'group',
                  image: 'image',
                }
                const elementType = typeMap[className] ?? 'path'

                // 🔥 修复：正确处理Group的子节点
                let children: any[] = []
                if (node.getClassName() === 'Group' && (node as any).children) {
                  // 过滤掉hit-rect和其他系统节点，只保留真实的图形节点
                  const realChildren = (node as any).children.filter((child: any) => {
                    const id = child.id()
                    return id !== 'hit-rect' && id !== 'selection-rectangle' && id !== 'transformer'
                  })
                  // 递归转换子节点
                  children = convertKonvaNodesToElementData(realChildren)
                }

                return {
                  id: node.id(),
                  type: elementType,
                  name: node.id(),
                  attrs: {
                    id: node.id(),
                    name: node.id(),
                    x: node.x(),
                    y: node.y(),
                    width: 60 * Math.abs(scaleX),
                    height: 52 * Math.abs(scaleY),
                    fill: isShape ? (node as any).fill() || '#000000' : '#000000',
                    stroke: isShape ? (node as any).stroke() || 'transparent' : 'transparent',
                    strokeWidth: isShape ? (node as any).strokeWidth() || 0 : 0,
                    locked: node.getAttr('locked') || false,
                    visible: node.visible() !== false,
                    opacity: node.opacity() || 1,
                    ...(node.getClassName() === 'Path' ? { d: (node as Konva.Path).data() } : {}),
                  },
                  className: node.getClassName().toLowerCase(),
                  style: {
                    opacity: node.opacity() || 1,
                  },
                  transform: {
                    x: node.x(),
                    y: node.y(),
                    rotation: node.rotation(),
                    scaleX,
                    scaleY,
                  },
                  layerId: 'default-layer',
                  locked: node.getAttr('locked') || false,
                  visible: node.visible() !== false,
                  children: children,
                }
              })
              .filter(element => {
                // 🔥 新增：过滤掉空的Group（解组后产生的空Group）
                if (
                  element.type === 'group' &&
                  (!element.children || element.children.length === 0)
                ) {
                  console.log(`🗑️ 过滤空Group: ${element.id}`)
                  return false
                }
                return true
              })
          }
          const elementDataArray = convertKonvaNodesToElementData(konvaNodes)
          allElements.value = elementDataArray

          // 触发图层面板更新
          const layerPanelUpdateEvent = new CustomEvent('layer-panel-update', {
            detail: { elements: elementDataArray },
          })
          document.dispatchEvent(layerPanelUpdateEvent)
        }
      }

      this.stage!.on('mousemove.draw', handleMouseMove)
      this.stage!.on('mouseup.draw', handleMouseUp)
    }

    // ✅ 3. 绑定 mousedown —— 但先解绑防止重复
    this.stage.off('mousedown.draw')
    this.stage.on('mousedown.draw', handleMouseDown)

    // ✅ 添加键盘事件监听以退出绘制模式
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.currentTool === 'draw') {
        this.stopDrawing()
        document.removeEventListener('keydown', handleKeyDown)
      }
    }
    document.removeEventListener('keydown', handleKeyDown)
    document.addEventListener('keydown', handleKeyDown)
  }
  private static requestLayerSync() {
    document.dispatchEvent(new CustomEvent('undatelayer', { detail: { source: 'path' } }))
  }

  private static bindEvents(path: Konva.Shape) {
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

    // 移除点击事件处理，让Canvas统一处理多选逻辑
    // path.on('click', () => {
    //   if (!this.transformer) return
    //   const nodes = this.transformer.nodes()
    //   const alreadySelected = nodes.includes(path)
    //   if (!alreadySelected) {
    //     const evt = new CustomEvent('external-select', { detail: { nodeId: path.id() } })
    //     document.dispatchEvent(evt)
    //   }
    // })

    // 拖拽更新历史：start 记录 before，end 记录 after
    path.on('dragstart', () => {
      ;(path as any)._historyBefore = this.snapshot(path)
    })
    path.on('dragmove', () => {
      this.emitDataChange()

      // 🔥 修复：通知Canvas系统图形发生变化，触发布尔组重新计算
      this.notifyCanvasShapeChange()
    })
    path.on('dragend', () => {
      const before = (path as any)._historyBefore
      if (before) {
        const after = this.snapshot(path)
        this.recordUpdate(before, after)
        delete (path as any)._historyBefore
      }
      this.emitDataChange()

      // 🔥 修复：强制通知Canvas系统图形发生变化，触发布尔组重新计算（拖拽结束）
      this.notifyCanvasShapeChange(true)
    })

    // 变换（缩放/旋转）
    path.on('transformstart', () => {
      ;(path as any)._historyBefore = this.snapshot(path)
    })
    path.on('transform', () => {
      path.getLayer()?.batchDraw()
      this.emitDataChange()

      // 🔥 修复：通知Canvas系统图形发生变化，触发布尔组重新计算
      this.notifyCanvasShapeChange()
    })
    path.on('transformend', () => {
      const before = (path as any)._historyBefore
      if (before) {
        const after = this.snapshot(path)
        this.recordUpdate(before, after)
        delete (path as any)._historyBefore
      }
      this.emitDataChange()

      // 🔥 修复：强制通知Canvas系统图形发生变化，触发布尔组重新计算（变换结束）
      this.notifyCanvasShapeChange(true)
    })
  }

  // 🔥 修复：通知Canvas系统图形发生变化，触发布尔组重新计算（优化版）
  private static lastNotifyTime = 0
  private static notifyCanvasShapeChange(forceNotify: boolean = false) {
    // 获取所有图形信息
    if (!this.layer) return

    // 🔥 检查是否有图形正在变换中，如果有则跳过通知（除非强制通知）
    if (!forceNotify && this.transformer) {
      const transformingNodes = this.transformer.nodes()
      if (transformingNodes.length > 0) {
        console.log('🔄 Path工具: 检测到图形正在变换中，跳过布尔运算通知')
        return
      }
    }

    if (forceNotify) {
      console.log('✅ Path工具: 强制通知布尔运算（变换结束）')
    }

    // 🔥 防抖：避免过于频繁的事件触发
    const now = Date.now()
    if (now - this.lastNotifyTime < 50) {
      // 50ms内不重复触发
      return
    }
    this.lastNotifyTime = now

    const allShapes = this.layer.children.filter(
      child =>
        child !== this.transformer &&
        child.getClassName() !== 'Group' &&
        child.id() && // 只包含有ID的图形
        !child.id().startsWith('boolean-group-') // 🔥 排除布尔组结果，避免循环依赖
    )

    if (allShapes.length === 0) return

    // 提取图形信息，使用简化的信息结构
    const shapeInfos = allShapes.map(child => {
      const shape = child as Konva.Shape // 转换为Shape类型
      return {
        id: shape.id() || (shape as any)._id.toString(),
        type: 'path', // Path类创建的都是path类型
        x: shape.x(),
        y: shape.y(),
        scaleX: shape.scaleX(),
        scaleY: shape.scaleY(),
        rotation: shape.rotation(),
        width: 60 * Math.abs(shape.scaleX()), // 基于默认尺寸计算
        height: 52 * Math.abs(shape.scaleY()),
        pathData: this.isKonvaPath(shape) ? (shape as Konva.Path).data() : '',
        // 其他属性...
        fill: shape.fill(),
        stroke: shape.stroke(),
        strokeWidth: shape.strokeWidth(),
        opacity: shape.opacity(),
      }
    })

    // 🔥 只有真正的源图形变化时才通知
    if (shapeInfos.length > 0) {
      console.log('🔧 Path工具通知Canvas图形变化:', {
        图形数量: shapeInfos.length,
        变化图形IDs: shapeInfos.map(s => s.id),
        触发时间: now,
      })

      // 触发Canvas的shape-change-detected事件
      const changeEvent = new CustomEvent('shape-change-detected', {
        detail: {
          shapes: shapeInfos,
          timestamp: now,
          triggerType: 'path-tool-change', // 标记是Path工具触发的变化
        },
      })
      document.dispatchEvent(changeEvent)
    }
  }

  static stopDrawing() {
    if (this.currentTool === 'draw' && this.stage) {
      this.currentTool = 'select'
      applyCursor(this.stage.container(), 'default')
      this.stage.off('mousedown.draw')
      this.stage.off('mousemove.draw')
      this.stage.off('mouseup.draw')
      console.log('🛑 Path绘制模式已停止')
    }
  }

  // ✅ 新增：切换到文本模式
  static startTextMode() {
    if (!this.stage) return
    this.stopDrawing() // 退出绘制模式，确保不干扰文本模式
    this.currentTool = 'text'
    applyCursor(this.stage.container(), 'text')
    console.log('📝 进入文本创建模式')
    // 文本创建逻辑应由其他模块（如 Canvas 或 Text 工具）处理
    // 这里仅设置状态，确保不干扰其他事件
  }

  // ✅ 新增：计算SVG路径的边界框
  private static calculatePathBounds(pathData: string): { width: number; height: number } {
    if (!pathData) return { width: 60, height: 52 }

    // 简单的SVG路径解析，提取坐标值
    const numbers = pathData.match(/[-+]?\d*\.?\d+/g)
    if (!numbers || numbers.length === 0) return { width: 60, height: 52 }

    const coords = numbers.map(Number)
    const xs = []
    const ys = []

    // 提取x和y坐标
    for (let i = 0; i < coords.length; i += 2) {
      if (i < coords.length) xs.push(coords[i])
      if (i + 1 < coords.length) ys.push(coords[i + 1])
    }

    if (xs.length === 0 || ys.length === 0) return { width: 60, height: 52 }

    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)

    return {
      width: Math.max(maxX - minX, 1), // 确保最小宽度为1
      height: Math.max(maxY - minY, 1), // 确保最小高度为1
    }
  }

  // ✅ 新增：对外暴露当前选中图形的数据
  static getSelectedData(): PathData | null {
    if (!this.selectedShape) return null

    const shape = this.selectedShape
    // console.log('📐 获取当前选中图形数据:', this.selectedShape)
    const scaleX = shape.scaleX()
    const scaleY = shape.scaleY()

    // ✅ 重新设计：计算实际尺寸，考虑Shift键绘制的正图形
    let actualWidth = 60 * Math.abs(scaleX)
    let actualHeight = 52 * Math.abs(scaleY)

    // 对于Path类型且scale为1的情况，使用实际路径尺寸
    if (shape.getClassName() === 'Path' && scaleX === 1 && scaleY === 1) {
      const pathData = (shape as Konva.Path).data()
      if (pathData) {
        const bounds = this.calculatePathBounds(pathData)
        actualWidth = bounds.width
        actualHeight = bounds.height
      }
    }

    // 尝试从节点本身读取 x/y，如果为 0 且路径数据包含正偏移，则使用 clientRect 左上角作为位置
    const rawX = shape.x()
    const rawY = shape.y()
    let finalX = rawX
    let finalY = rawY

    try {
      const isPath = this.isKonvaPath(shape)
      const dataStr = isPath ? (shape as Konva.Path).data() : ''
      // 若外部未按本次规范化（或历史数据），则 fallback 使用 clientRect 顶点
      if ((rawX === 0 || rawY === 0) && dataStr && /[MLCQAZmlcqaz]/.test(dataStr)) {
        const rect = shape.getClientRect({ skipStroke: false })
        if (rawX === 0) finalX = rect.x
        if (rawY === 0) finalY = rect.y
      }
    } catch {}

    return {
      id: shape.id() || shape._id.toString(), // 防止无id
      x: finalX,
      y: finalY,
      width: actualWidth,
      height: actualHeight,
      rotation: shape.rotation(),
      scaleX: scaleX,
      scaleY: scaleY,
      pathOffset: (shape as any).pathOffset || 0, // 获取pathOffset属性，默认为0

      // Konva 的 fill/stroke 可能为 string 或 CanvasGradient
      fill: (shape.fill() as unknown as string | CanvasGradient) || '',
      stroke: (shape.stroke() as unknown as string | CanvasGradient) || '',
      strokeWidth: shape.strokeWidth(),
      opacity: shape.opacity(),

      data: this.isKonvaPath(shape) ? (shape as Konva.Path).data() : '', // 返回 SVG path d 属性

      // 扩展样式（通过自定义 attr 存储）
      gradientType: (shape.getAttr('gradientType') as any) || 'none',
      gradientColors: (shape.getAttr('gradientColors') as any) || undefined,
      // ✨ 新增：读取精细的渐变控制参数
      gradientAngle: (shape.getAttr('gradientAngle') as number) ?? 0,
      gradientStartX: (shape.getAttr('gradientStartX') as number) ?? 0,
      gradientStartY: (shape.getAttr('gradientStartY') as number) ?? 0,
      gradientEndX: (shape.getAttr('gradientEndX') as number) ?? 1,
      gradientEndY: (shape.getAttr('gradientEndY') as number) ?? 0,
      gradientCenterX: (shape.getAttr('gradientCenterX') as number) ?? 0.5,
      gradientCenterY: (shape.getAttr('gradientCenterY') as number) ?? 0.5,
      gradientRadius: (shape.getAttr('gradientRadius') as number) ?? 0.5,
      gradientColorStops: (shape.getAttr('gradientColorStops') as any) || undefined,
      shadowBlur: shape.shadowBlur?.(),
      shadowColor: shape.shadowColor?.(),
      shadowDistance:
        (shape.getAttr('shadowDistance') as number | undefined) ??
        (() => {
          const ox = typeof shape.shadowOffsetX === 'function' ? shape.shadowOffsetX() : 0
          const oy = typeof shape.shadowOffsetY === 'function' ? shape.shadowOffsetY() : 0
          const d = Math.max(Math.abs(ox || 0), Math.abs(oy || 0))
          return d || undefined
        })(),
      // ✨ 新增：阴影方向控制参数的读取
      shadowAngle: (shape.getAttr('shadowAngle') as number) ?? 315, // 默认315度（右下角）
      shadowOffsetX:
        (shape.getAttr('shadowOffsetX') as number) ??
        (typeof shape.shadowOffsetX === 'function' ? shape.shadowOffsetX() : 0),
      shadowOffsetY:
        (shape.getAttr('shadowOffsetY') as number) ??
        (typeof shape.shadowOffsetY === 'function' ? shape.shadowOffsetY() : 0),
      borderRadius: (shape.getAttr('borderRadius') as number | undefined) ?? undefined,
      borderStyle: (shape.getAttr('borderStyle') as any) ?? undefined,
    }
  }

  static async updateSelectedData(updates: Partial<PathData>): Promise<boolean> {
    if (!this.selectedShape) {
      return false
    }

    const shape = this.selectedShape
    // ======== 1. 判断当前元素类型 ========
    const isTemplate = shape.parent?.getAttr('isComponentSource') === true
    const isInstance = shape.parent?.getAttr('isInstance') === true
    const componentId = shape.parent?.getAttr('componentId')

    // ======== 2. 执行当前元素的更新 ========
    // （你原有的所有更新逻辑保持不变）
    if (updates.x !== undefined) shape.x(updates.x)
    if (updates.y !== undefined) shape.y(updates.y)
    if (updates.rotation !== undefined) shape.rotation(updates.rotation)
    if (updates.fill !== undefined) shape.fill(updates.fill)
    if (updates.stroke !== undefined) shape.stroke(updates.stroke)
    if (updates.strokeWidth !== undefined) shape.strokeWidth(updates.strokeWidth)
    if (updates.opacity !== undefined) shape.opacity(updates.opacity)

    // 宽高处理...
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

    if (updates.data !== undefined && this.isKonvaPath(shape)) {
      ;(shape as Konva.Path).data(updates.data)
    }
    if (updates.locked !== undefined) {
      this.setLocked(updates.locked, shape)
    }
    if (updates.visible !== undefined) {
      shape.visible(updates.visible)
    }
    // 🔽 扩展：阴影
    if (updates.shadowBlur !== undefined) {
      shape.shadowBlur(updates.shadowBlur)
    }
    if (updates.shadowColor !== undefined) {
      shape.shadowColor(updates.shadowColor)
      shape.shadowOpacity(1)
    }
    if (updates.shadowDistance !== undefined) {
      shape.setAttr('shadowDistance', updates.shadowDistance)
      // 获取当前的阴影角度，如果没有则使用默认值（315度，右下角）
      const shadowAngle = (shape.getAttr('shadowAngle') as number) ?? 315
      this.applyShadowWithAngle(shape, updates.shadowDistance, shadowAngle)
    }

    // ✨ 新增：阴影角度控制
    if (updates.shadowAngle !== undefined) {
      shape.setAttr('shadowAngle', updates.shadowAngle)
      // 保持当前距离，重新计算偏移
      const shadowDistance = (shape.getAttr('shadowDistance') as number) ?? 0
      this.applyShadowWithAngle(shape, shadowDistance, updates.shadowAngle)
    }

    // ✨ 新增：直接的X、Y偏移控制
    if (updates.shadowOffsetX !== undefined || updates.shadowOffsetY !== undefined) {
      const offsetX =
        updates.shadowOffsetX ??
        (shape.getAttr('shadowOffsetX') as number) ??
        (typeof shape.shadowOffsetX === 'function' ? shape.shadowOffsetX() : 0)
      const offsetY =
        updates.shadowOffsetY ??
        (shape.getAttr('shadowOffsetY') as number) ??
        (typeof shape.shadowOffsetY === 'function' ? shape.shadowOffsetY() : 0)

      shape.setAttr('shadowOffsetX', offsetX)
      shape.setAttr('shadowOffsetY', offsetY)
      shape.shadowOffset({ x: offsetX, y: offsetY })
    }

    // 🔽 扩展：边框样式
    if (updates.borderStyle !== undefined) {
      shape.setAttr('borderStyle', updates.borderStyle)
      this.applyBorderStyle(shape, updates.borderStyle)
    }

    // 🔽 扩展：圆角（仅对矩形基形生效）
    if (updates.borderRadius !== undefined) {
      shape.setAttr('borderRadius', updates.borderRadius)

      if (shape.id().includes('rectangle')) {
        const nextPath = this.generateRoundedRectPath(60, 52, updates.borderRadius)
        shape.data(nextPath)
      }
    }

    // 🔽 扩展：渐变
    if (updates.gradientType !== undefined) {
      shape.setAttr('gradientType', updates.gradientType)
      // 切换类型时，清理两种渐变配置
      if (updates.gradientType === 'none') {
        shape.fillLinearGradientColorStops(undefined as any)
        shape.fillRadialGradientColorStops(undefined as any)
        // 也清理描边渐变，避免残留影响
        ;(shape as any).strokeLinearGradientColorStops?.(undefined as any)
        ;(shape as any).strokeRadialGradientColorStops?.(undefined as any)
      }
    }
    if (updates.gradientColors !== undefined) {
      shape.setAttr('gradientColors', updates.gradientColors)
    }
    // 若仅切换了类型而未设置颜色，初始化默认颜色并立即应用
    if (
      updates.gradientType &&
      updates.gradientType !== 'none' &&
      updates.gradientColors === undefined &&
      !(shape.getAttr('gradientColors') as any)
    ) {
      const isPath = shape instanceof Konva.Path
      const dataStr = isPath ? (shape as Konva.Path).data() : ''
      const isClosed = /[zZ]/.test(dataStr) || shape.getAttr('penClosed') === true
      const baseColor = isClosed
        ? (typeof shape.fill() === 'string' && (shape.fill() as string)) || '#4a90e2'
        : (typeof shape.stroke() === 'string' && (shape.stroke() as string)) || '#4a90e2'
      const defaultColors = [baseColor, '#000000']
      shape.setAttr('gradientColors', defaultColors)
    }

    // ✨ 新增：保存所有渐变参数到shape属性中
    if (updates.gradientAngle !== undefined) {
      shape.setAttr('gradientAngle', updates.gradientAngle)
    }
    if (updates.gradientStartX !== undefined) {
      shape.setAttr('gradientStartX', updates.gradientStartX)
    }
    if (updates.gradientStartY !== undefined) {
      shape.setAttr('gradientStartY', updates.gradientStartY)
    }
    if (updates.gradientEndX !== undefined) {
      shape.setAttr('gradientEndX', updates.gradientEndX)
    }
    if (updates.gradientEndY !== undefined) {
      shape.setAttr('gradientEndY', updates.gradientEndY)
    }
    if (updates.gradientCenterX !== undefined) {
      shape.setAttr('gradientCenterX', updates.gradientCenterX)
    }
    if (updates.gradientCenterY !== undefined) {
      shape.setAttr('gradientCenterY', updates.gradientCenterY)
    }
    if (updates.gradientRadius !== undefined) {
      shape.setAttr('gradientRadius', updates.gradientRadius)
    }
    if (updates.gradientColorStops !== undefined) {
      shape.setAttr('gradientColorStops', updates.gradientColorStops)
    }
    // 根据当前（或更新后的）类型与颜色应用渐变
    const gType = (updates.gradientType ?? (shape.getAttr('gradientType') as any)) || 'none'
    const gColors = (updates.gradientColors ?? (shape.getAttr('gradientColors') as any)) as
      | string[]
      | undefined
    if (gType !== 'none' && gColors && gColors.length >= 2) {
      // 收集渐变相关的更新数据
      const gradientData = {
        gradientAngle: updates.gradientAngle ?? shape.getAttr('gradientAngle'),
        gradientStartX: updates.gradientStartX ?? shape.getAttr('gradientStartX'),
        gradientStartY: updates.gradientStartY ?? shape.getAttr('gradientStartY'),
        gradientEndX: updates.gradientEndX ?? shape.getAttr('gradientEndX'),
        gradientEndY: updates.gradientEndY ?? shape.getAttr('gradientEndY'),
        gradientCenterX: updates.gradientCenterX ?? shape.getAttr('gradientCenterX'),
        gradientCenterY: updates.gradientCenterY ?? shape.getAttr('gradientCenterY'),
        gradientRadius: updates.gradientRadius ?? shape.getAttr('gradientRadius'),
        gradientColorStops: updates.gradientColorStops ?? shape.getAttr('gradientColorStops'),
      }
      this.applyGradient(shape, gType, gColors, gradientData)
    } else if (gType === 'none') {
      // 回到纯色
      shape.fill(shape.fill() || '#000000')
    }

    // === 将渐变相关属性同步到全局 elements store，以便 Canvas.reconcile 能持久应用 ===
    const gradientKeys: Array<keyof PathData> = [
      'gradientType',
      'gradientColors',
      'gradientAngle',
      'gradientStartX',
      'gradientStartY',
      'gradientEndX',
      'gradientEndY',
      'gradientCenterX',
      'gradientCenterY',
      'gradientRadius',
      'gradientColorStops',
    ]
    const hasGradientUpdate = gradientKeys.some(k => (updates as any)[k] !== undefined)
    if (hasGradientUpdate) {
      try {
        const el = elements.value.find(el => el.id === shape.id())
        const currentAttrs = el?.attrs || {}
        const nextAttrs: any = { ...currentAttrs }
        // 从 shape.attr 中读取最新值进行同步（避免部分字段未传入 updates 时丢失）
        nextAttrs.gradientType = shape.getAttr('gradientType')
        nextAttrs.gradientColors = shape.getAttr('gradientColors')
        nextAttrs.gradientAngle = shape.getAttr('gradientAngle')
        nextAttrs.gradientStartX = shape.getAttr('gradientStartX')
        nextAttrs.gradientStartY = shape.getAttr('gradientStartY')
        nextAttrs.gradientEndX = shape.getAttr('gradientEndX')
        nextAttrs.gradientEndY = shape.getAttr('gradientEndY')
        nextAttrs.gradientCenterX = shape.getAttr('gradientCenterX')
        nextAttrs.gradientCenterY = shape.getAttr('gradientCenterY')
        nextAttrs.gradientRadius = shape.getAttr('gradientRadius')
        nextAttrs.gradientColorStops = shape.getAttr('gradientColorStops')
        updateElement(shape.id(), { attrs: nextAttrs })
      } catch (err) {
        console.warn('同步渐变属性到 elements store 失败:', err)
      }
    }
    // 处理pathOffset属性
    if (updates.pathOffset !== undefined) {
      const newPathOffset = updates.pathOffset
      const oldPathOffset = (shape as any).pathOffset || 0

      // 更新pathOffset值
      ;(shape as any).pathOffset = newPathOffset

      // 如果pathOffset发生变化，重新计算路径
      if (newPathOffset !== oldPathOffset) {
        await this.applyPathOffset(shape, newPathOffset)
      }
    }

    // 注意：现在不再维护偏移路径预览，因为我们直接创建新的实体图形
    // 如果用户想要基于当前图形再次生成偏移，需要重新调用偏移功能

    // 🔽 阴影、边框、圆角、渐变、pathOffset 等扩展属性（保持不变）
    // ...（你原有的代码，略）

    // ======== 3. 新增：如果是模板，同步到所有实例 ========
    if (isTemplate && componentId) {
      this.syncTemplateToInstances(shape, updates, componentId)
    }

    // ======== 4. 如果是实例，标记覆盖状态 ========
    else if (isInstance && componentId) {
      this.markInstanceOverrides(shape, updates)
    }

    // ======== 5. 触发重绘 ========
    shape.getLayer()?.batchDraw()
    this.emitDataChange()
    return true
  }
  private static syncTemplateToInstances(
    template: Konva.Group,
    updates: Partial<PathData>,
    componentId: string
  ) {
    const layer = template.getLayer()
    if (!layer) return

    // 获取所有该组件的实例
    const instances = layer.children.filter(
      item => item.getAttr('componentId') === componentId && item.getAttr('isInstance') === true
    )
    // 可继承的属性列表
    const inheritableProps: Array<keyof PathData> = [
      'fill',
      'stroke',
      'strokeWidth',
      'opacity',
      'text',
      'fontSize',
    ]
    console.log(instances)

    instances.forEach(instance => {
      console.log(instance)

      // 获取实例的覆盖状态
      const _overrideState = instance.getAttr('overrideStyles') || {}

      // 获取实例的 stableId 映射（必须在 createInstance 时构建）
      const stableIdMap = instance.getAttr('stableIdMap') as Map<string, Konva.Node> | undefined
      if (!stableIdMap) return
      console.log(template)

      const stableId = template.getAttr('stableId')
      if (!stableId) return

      const instanceChild = stableIdMap.get(stableId)
      if (!instanceChild) return

      const updatesToApply: Partial<PathData> = {}

      inheritableProps.forEach(prop => {
        instance.children.forEach(child => {
          if (child.getAttr('stableId') === stableId) {
            if (updates[prop] !== undefined && child.getAttr('overrideStyles')[prop] === false) {
              updatesToApply[prop] = updates[prop]

              if (Object.keys(updatesToApply).length > 0) {
                this.applyUpdatesToShape(child, updatesToApply)
              }
            }
          }
        })

        // 如果该属性在本次更新中被修改，且实例未覆盖，则同步
      })
    })
  }
  private static markInstanceOverrides(shape: Konva.Group, updates: Partial<PathData>) {
    const instance = shape.getParent()

    const _overrideState = { ...instance.getAttr('overrideStyles') }

    const stableId = shape.getAttr('stableId')
    if (!stableId) return

    const inheritableProps: Array<keyof PathData> = [
      'fill',
      'stroke',
      'strokeWidth',
      'opacity',
      'text',
      'fontSize',
    ]

    inheritableProps.forEach(prop => {
      if (updates[prop] !== undefined) {
        shape.getAttr('overrideStyles')[prop] = true
      }
    })
  }
  private static applyUpdatesToShape(shape: Konva.Node, updates: Partial<PathData>) {
    if (updates.fill !== undefined) shape.fill(updates.fill)
    if (updates.stroke !== undefined) shape.stroke(updates.stroke)
    if (updates.strokeWidth !== undefined) shape.strokeWidth(updates.strokeWidth)
    if (updates.opacity !== undefined) shape.opacity(updates.opacity)
    if (updates.text !== undefined && 'text' in shape && typeof shape.text === 'function') {
      ;(shape as Konva.Text).text(updates.text)
    }
    if (updates.fontSize !== undefined && 'fontSize' in shape) {
      ;(shape as Konva.Text).fontSize(updates.fontSize)
    }
    // 其他属性...
    shape.getLayer()?.batchDraw()
  }

  // 辅助方法：找到 instance 中哪个子元素被修改了
  private static findChildByShape(instance: Konva.Group, shape: Konva.Node): Konva.Node | null {
    if (instance === shape) return null // instance 自身不算子元素
    return instance.getChildren().find(child => child === shape) || null
  }

  static setLocked(locked: boolean, shape: Konva.Shape): void {
    shape.setAttr('locked', locked)
    shape.draggable(!locked)
    shape.getLayer()?.batchDraw()
    this.emitDataChange()
  }
  static setVisible(visible: boolean, shape: Konva.Shape): void {
    shape.visible(visible)
    shape.getLayer()?.batchDraw()
    this.emitDataChange()
  }
  static setName(name: string, shape: Konva.Path): void {
    shape.name(name)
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
   * 停止绘制模式（供Canvas工具切换时调用）
   */

  // static stopDrawing() {
  //   if (this.currentTool === 'draw' && this.stage) {
  //     this.stage.container().style.cursor = 'default'
  //     document.body.style.cursor = 'default'
  //     this.currentTool = 'select'
  //     // 移除所有绘制相关的事件监听器
  //     this.stage.off('mousedown mousemove mouseup')
  //   }
  // }

  /**
   * 设置锁定状态（外部调用）
   */
  // static setLocked(locked: boolean): boolean {
  //   if (!this.selectedShape) return false
  //
  //   this.selectedShape.setAttr('locked', locked)
  //   this.selectedShape.draggable(!locked)
  //   this.selectedShape.opacity(locked ? 0.6 : 1)
  //
  //   // 视觉反馈：可加边框或滤镜
  //   if (locked) {
  //     this.selectedShape.stroke('#999')
  //   } else {
  //     // 恢复原 stroke，这里可扩展保存原值
  //   }
  //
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

  /**

   * 从路径ID中提取图形类型
   */
  private static extractShapeType(pathId: string): string | null {
    // 尝试从ID中提取图形类型，如 'rectangle-1756257160355' -> 'rectangle'
    const parts = pathId.split('-')
    if (parts.length > 0) {
      const shapeType = parts[0]
      // 验证是否是已知的图形类型
      const knownTypes = [
        'rectangle',
        'circle',
        'ellipse',
        'polygon',
        'star',
        'line',
        'path',
        'text',
      ]
      if (knownTypes.includes(shapeType)) {
        return shapeType
      }
    }
    return null
  }

  /**

   * 应用路径偏移 - 创建偏移预览图形，保留原图形
   * @param shape 原始图形（现在支持多种类型）
   * @param offset 偏移量
   * @param isPreview 是否为预览模式（默认true）
   * @returns 新创建的图形实例（仅在非预览模式下）
   */

  private static async applyPathOffset(
    shape: Konva.Shape,
    offset: number,
    isPreview: boolean = true
  ): Promise<Konva.Path | undefined> {
    try {
      const pathId = shape.id() || shape._id.toString()

      let originalPath = this.originalPathData.get(pathId)

      if (!originalPath) {
        console.warn(`❌ 未找到精确匹配的原始路径数据，查找的ID: ${pathId}`)
        console.warn(`❌ 可用的路径数据ID:`, Array.from(this.originalPathData.keys()))

        // 尝试部分匹配：查找包含图形类型的键
        const allKeys = Array.from(this.originalPathData.keys())
        const shapeType = this.extractShapeType(pathId)

        if (shapeType) {
          // 尝试匹配包含相同形状类型的键
          const matchingKey = allKeys.find(
            key => key.includes(shapeType) || shapeType.includes(key.split('-')[0])
          )

          if (matchingKey) {
            originalPath = this.originalPathData.get(matchingKey)
          }
        }

        if (!originalPath) {
          console.error('❌ 无法找到任何匹配的原始路径数据，偏移操作失败')
          return
        }
      }

      // 移除旧的偏移路径
      this.removeOffsetPath(pathId)

      // 获取原始图形的描边宽度
      const strokeWidth = shape.strokeWidth() || 0

      // 计算偏移路径数据

      let offsetPathData = await PathOffsetUtils.offsetPath(originalPath, offset, strokeWidth)

      if (offset === 0) {
        // 偏移为0时，移除预览图形并恢复原图形

        // 检查当前是否是偏移图形
        const currentOriginalShapeId = (shape as any).originalShapeId
        if (currentOriginalShapeId) {
          // 当前是偏移图形，需要删除它并恢复原图形
          const realOriginalShape = this.layer?.findOne(`#${currentOriginalShapeId}`)
          if (realOriginalShape && realOriginalShape instanceof Konva.Shape) {
            // 恢复原图形状态
            realOriginalShape.draggable(true)
            realOriginalShape.listening(true)
            realOriginalShape.name('shape')

            // 恢复原始填充色
            const originalFill = (realOriginalShape as any).originalFill
            if (originalFill !== undefined) {
              realOriginalShape.fill(originalFill)
            }

            // 确保原图形在正确的层级
            realOriginalShape.moveToTop()

            // 选中原图形
            this.transformer?.nodes([realOriginalShape])
            this.selectedShape = realOriginalShape

            // 删除偏移图形
            shape.destroy()
            this.removeOffsetPath(currentOriginalShapeId)

            // 触发事件
            this.emitSelectionChange()
          }
        }
        return undefined
      }

      if (isPreview) {
        // 预览模式：创建可编辑的偏移图形，原图形变为显示状态

        let actualOriginalShape = shape
        let actualOriginalPath = originalPath
        let actualOriginalPathId = pathId

        // 检查当前图形是否已经是偏移图形
        const currentOriginalShapeId = (shape as any).originalShapeId
        if (currentOriginalShapeId) {
          // 如果当前选中的是偏移图形，需要找到真正的原图形

          const realOriginalShape = this.layer?.findOne(`#${currentOriginalShapeId}`)
          if (realOriginalShape && realOriginalShape instanceof Konva.Shape) {
            actualOriginalShape = realOriginalShape
            actualOriginalPathId = currentOriginalShapeId
            actualOriginalPath =
              this.originalPathData.get(actualOriginalPathId) || actualOriginalPath

            // 删除当前的偏移图形
            shape.destroy()
            this.removeOffsetPath(currentOriginalShapeId)
          }
        }

        // 重新计算基于真正原图形的偏移路径

        if (actualOriginalPath !== originalPath) {
          const strokeWidth = actualOriginalShape.strokeWidth() || 0
          offsetPathData = await PathOffsetUtils.offsetPath(actualOriginalPath, offset, strokeWidth)
        }

        // 1. 保存原图形的原始填充色并设置为透明
        let originalFill = actualOriginalShape.fill()
        if (actualOriginalShape.name() !== 'original-shape') {
          // 保存原始填充色
          ;(actualOriginalShape as any).originalFill = originalFill

          // 将原图形设置为不可选择状态
          actualOriginalShape.draggable(false)
          actualOriginalShape.listening(false)
          actualOriginalShape.fill('transparent') // 设置填充为透明，只保留边框
          actualOriginalShape.name('original-shape') // 标记为原图形
        } else {
          // 如果已经是原图形状态，从保存的数据中获取原始填充
          originalFill = (actualOriginalShape as any).originalFill || originalFill
        }

        // 确保原图形在最上层显示
        actualOriginalShape.moveToTop()

        // 2. 创建可编辑的偏移图形 - 修复位置计算
        const offsetShape = new Konva.Path({
          id: `${actualOriginalPathId}_offset_${Date.now()}`,
          x: actualOriginalShape.x(), // 与原图形保持相同位置
          y: actualOriginalShape.y(), // 与原图形保持相同位置
          data: offsetPathData,
          fill: originalFill, // 继承原图形的原始填充色
          stroke: actualOriginalShape.stroke(), // 继承原图形的描边
          strokeWidth: actualOriginalShape.strokeWidth(), // 继承原图形的描边宽度
          opacity: actualOriginalShape.opacity(), // 使用原图形的透明度
          scaleX: actualOriginalShape.scaleX(),
          scaleY: actualOriginalShape.scaleY(),
          rotation: actualOriginalShape.rotation(),
          name: 'shape', // 正常图形名称，可被选择
          draggable: true, // 可拖拽
          listening: true, // 可响应鼠标事件
        })

        // 设置偏移属性
        ;(offsetShape as any).pathOffset = offset
        ;(offsetShape as any).originalShapeId = actualOriginalPathId

        // 为偏移图形绑定事件
        this.bindEvents(offsetShape)

        // 添加到图层
        this.layer!.add(offsetShape)

        // 确保原图形始终在偏移图形之上
        actualOriginalShape.moveToTop()

        // 4. 选中新的偏移图形
        this.transformer?.nodes([offsetShape])
        this.selectedShape = offsetShape

        // 保存偏移图形引用
        this.offsetPaths.set(actualOriginalPathId, offsetShape)

        // 保存偏移图形的原始路径数据
        const offsetShapeId = offsetShape.id() || offsetShape._id.toString()
        this.originalPathData.set(offsetShapeId, actualOriginalPath)

        // 触发选择变化事件
        this.emitSelectionChange()

        return undefined
      } else {
        // 非预览模式：创建实体图形

        const newShape = new Konva.Path({
          id: `${pathId}_offset_${Date.now()}`,
          x: shape.x(),
          y: shape.y(),
          data: offsetPathData,
          fill: shape.fill(),
          stroke: shape.stroke(),
          strokeWidth: shape.strokeWidth(),
          opacity: shape.opacity(),
          scaleX: shape.scaleX(),
          scaleY: shape.scaleY(),
          rotation: shape.rotation(),
          name: 'shape',
          draggable: true,
          listening: true,
        })

        // 为新图形绑定事件
        this.bindEvents(newShape)

        // 保存新图形的原始路径数据
        const newPathId = newShape.id() || newShape._id.toString()
        this.originalPathData.set(newPathId, originalPath)

        // 设置新图形的pathOffset属性
        ;(newShape as any).pathOffset = offset

        // 添加到图层
        this.layer!.add(newShape)

        return newShape
      }
    } catch {
      return undefined
    }
  }

  /**
   * 移除偏移路径（现在主要用于清理，因为我们创建实体图形而不是预览）
   */
  private static removeOffsetPath(pathId: string) {
    const existingOffsetPath = this.offsetPaths.get(pathId)
    if (existingOffsetPath) {
      existingOffsetPath.destroy()
      this.offsetPaths.delete(pathId)
    }
  }

  /**
   * Type guard to check if a shape is a Konva.Path
   */
  private static isKonvaPath(shape: Konva.Shape): shape is Konva.Path {
    return shape instanceof Konva.Path && typeof shape.data === 'function'
  }

  /**
   * 设置选中的图形（供Canvas调用）- 现在支持所有图形类型
   */
  static setSelectedShape(shape: Konva.Shape | null) {
    // 现在接受所有支持的Konva图形类型
    if (shape && ShapeToPathConverter.isSupportedShape(shape)) {
      this.selectedShape = shape
      console.log(`✅ 选中了${ShapeToPathConverter.getShapeTypeName(shape)}，偏移功能已启用`)
    } else if (shape) {
      console.warn(`⚠️ 不支持的图形类型: ${shape.getClassName()}，偏移功能不可用`)
      this.selectedShape = null
    } else {
      this.selectedShape = null
    }

    // 如果选中了图形，准备路径数据
    if (this.selectedShape) {
      const pathId = this.selectedShape.id() || this.selectedShape._id.toString()

      if (!this.originalPathData.has(pathId)) {
        // 根据图形类型获取或生成路径数据
        let pathData: string = ''

        if (this.isKonvaPath(this.selectedShape)) {
          // 如果是Path类型，直接获取路径数据
          pathData = (this.selectedShape as Konva.Path).data()
        } else {
          // 其他类型图形，转换为路径数据
          const shapePathData = ShapeToPathConverter.convertShapeToPath(this.selectedShape)
          if (shapePathData) {
            pathData = shapePathData.pathData
          }
        }

        if (pathData) {
          this.originalPathData.set(pathId, pathData)
          console.log(
            `📝 保存了${ShapeToPathConverter.getShapeTypeName(this.selectedShape)}的路径数据`
          )
        }
      }

      // 确保pathOffset属性存在
      if ((this.selectedShape as any).pathOffset === undefined) {
        ;(this.selectedShape as any).pathOffset = 0
      }
    }

    this.emitSelectionChange()
  }
  static setSelectedPath(shape: Konva.Path | null) {
    if (!shape || !this.transformer) return
    this.transformer.nodes([shape])
  }

  // ✅ 新增：获取当前工具模式
  static getCurrentTool(): string | null {
    return this.currentTool
  }

  // ===== 辅助：应用边框样式 =====
  private static applyBorderStyle(shape: Konva.Path, style: PathData['borderStyle']) {
    switch (style) {
      case 'dashed':
        shape.dash([8, 4])
        break
      case 'dotted':
        shape.dash([2, 4])
        break
      case 'double':
        // Konva 不直接支持双线，这里保持实线，保留样式标记
        shape.dash([])
        break
      default:
        shape.dash([])
        break
    }
  }

  // ===== 辅助：应用渐变 =====
  private static applyGradient(
    shape: Konva.Path,
    type: 'linear' | 'radial',
    colors: string[],
    data?: Partial<PathData>
  ) {
    const shapeBox = shape.getClientRect()
    const width = shapeBox.width || 60
    const height = shapeBox.height || 52

    // 获取渐变参数，提供默认值
    const angle = data?.gradientAngle ?? 0
    const startX = data?.gradientStartX ?? 0
    const startY = data?.gradientStartY ?? 0
    const endX = data?.gradientEndX ?? 1
    const endY = data?.gradientEndY ?? 0
    const centerX = data?.gradientCenterX ?? 0.5
    const centerY = data?.gradientCenterY ?? 0.5
    const radius = data?.gradientRadius ?? 0.5
    const colorStops = data?.gradientColorStops

    // 判断路径是否闭合：优先依据 path data 是否包含 Z/z，其次读取 penClosed 属性
    const dataStr =
      typeof (shape as Konva.Path).data === 'function' ? (shape as Konva.Path).data() : ''
    const isClosed = /[zZ]/.test(dataStr) || shape.getAttr('penClosed') === true

    // 闭合路径 → 应用到填充；未闭合路径 → 应用到描边
    if (isClosed && type === 'linear') {
      // 先清理描边渐变，避免残留影响
      ;(shape as any).strokeLinearGradientColorStops?.(undefined as any)
      ;(shape as any).strokeRadialGradientColorStops?.(undefined as any)

      // 计算线性渐变的起始和结束点（基于角度）
      const radians = (angle * Math.PI) / 180

      // 使用自定义起始和结束点，或根据角度计算
      let startPoint, endPoint

      if (
        data?.gradientStartX !== undefined ||
        data?.gradientStartY !== undefined ||
        data?.gradientEndX !== undefined ||
        data?.gradientEndY !== undefined
      ) {
        // 使用自定义点
        startPoint = { x: startX * width, y: startY * height }
        endPoint = { x: endX * width, y: endY * height }
      } else {
        // 根据角度计算
        const centerPointX = width / 2
        const centerPointY = height / 2
        const maxDistance = Math.max(width, height) / 2

        startPoint = {
          x: centerPointX - Math.cos(radians) * maxDistance,
          y: centerPointY - Math.sin(radians) * maxDistance,
        }
        endPoint = {
          x: centerPointX + Math.cos(radians) * maxDistance,
          y: centerPointY + Math.sin(radians) * maxDistance,
        }
      }

      shape.fillLinearGradientStartPoint(startPoint)
      shape.fillLinearGradientEndPoint(endPoint)

      // 设置颜色停止点
      if (colorStops && colorStops.length > 0) {
        const stops: (string | number)[] = []
        colorStops.forEach(stop => {
          stops.push(stop.position, stop.color)
        })
        shape.fillLinearGradientColorStops(stops)
      } else {
        // 使用默认两色渐变
        const c1 = colors[0] || '#ffffff'
        const c2 = colors[1] || '#000000'
        shape.fillLinearGradientColorStops([0, c1, 1, c2])
      }

      shape.fillPriority('linear-gradient')
    } else if (isClosed && type === 'radial') {
      // 先清理描边渐变，避免残留影响
      ;(shape as any).strokeLinearGradientColorStops?.(undefined as any)
      ;(shape as any).strokeRadialGradientColorStops?.(undefined as any)

      // 径向渐变
      const center = {
        x: centerX * width,
        y: centerY * height,
      }
      const gradientRadius = radius * Math.max(width, height)

      shape.fillRadialGradientStartPoint(center)
      shape.fillRadialGradientEndPoint(center)
      shape.fillRadialGradientStartRadius(0)
      shape.fillRadialGradientEndRadius(gradientRadius)

      // 设置颜色停止点
      if (colorStops && colorStops.length > 0) {
        const stops: (string | number)[] = []
        colorStops.forEach(stop => {
          stops.push(stop.position, stop.color)
        })
        shape.fillRadialGradientColorStops(stops)
      } else {
        // 使用默认两色渐变
        const c1 = colors[0] || '#ffffff'
        const c2 = colors[1] || '#000000'
        shape.fillRadialGradientColorStops([0, c1, 1, c2])
      }

      shape.fillPriority('radial-gradient')
    } else if (!isClosed && type === 'linear') {
      // 未闭合：对描边应用线性渐变，并清理填充渐变
      shape.fillLinearGradientColorStops(undefined as any)
      shape.fillRadialGradientColorStops(undefined as any)

      const radians = (angle * Math.PI) / 180
      let startPoint, endPoint
      if (
        data?.gradientStartX !== undefined ||
        data?.gradientStartY !== undefined ||
        data?.gradientEndX !== undefined ||
        data?.gradientEndY !== undefined
      ) {
        startPoint = { x: startX * width, y: startY * height }
        endPoint = { x: endX * width, y: endY * height }
      } else {
        const centerPointX = width / 2
        const centerPointY = height / 2
        const maxDistance = Math.max(width, height) / 2
        startPoint = {
          x: centerPointX - Math.cos(radians) * maxDistance,
          y: centerPointY - Math.sin(radians) * maxDistance,
        }
        endPoint = {
          x: centerPointX + Math.cos(radians) * maxDistance,
          y: centerPointY + Math.sin(radians) * maxDistance,
        }
      }

      ;(shape as any).strokeLinearGradientStartPoint?.(startPoint)
      ;(shape as any).strokeLinearGradientEndPoint?.(endPoint)

      if (colorStops && colorStops.length > 0) {
        const stops: (string | number)[] = []
        colorStops.forEach(stop => {
          stops.push(stop.position, stop.color)
        })
        ;(shape as any).strokeLinearGradientColorStops?.(stops)
      } else {
        const c1 = colors[0] || '#ffffff'
        const c2 = colors[1] || '#000000'
        ;(shape as any).strokeLinearGradientColorStops?.([0, c1, 1, c2])
      }
    } else if (!isClosed && type === 'radial') {
      // 未闭合：对描边应用径向渐变，并清理填充渐变
      shape.fillLinearGradientColorStops(undefined as any)
      shape.fillRadialGradientColorStops(undefined as any)

      const center = {
        x: centerX * width,
        y: centerY * height,
      }
      const gradientRadius = radius * Math.max(width, height)

      ;(shape as any).strokeRadialGradientStartPoint?.(center)
      ;(shape as any).strokeRadialGradientEndPoint?.(center)
      ;(shape as any).strokeRadialGradientStartRadius?.(0)
      ;(shape as any).strokeRadialGradientEndRadius?.(gradientRadius)

      if (colorStops && colorStops.length > 0) {
        const stops: (string | number)[] = []
        colorStops.forEach(stop => {
          stops.push(stop.position, stop.color)
        })
        ;(shape as any).strokeRadialGradientColorStops?.(stops)
      } else {
        const c1 = colors[0] || '#ffffff'
        const c2 = colors[1] || '#000000'
        ;(shape as any).strokeRadialGradientColorStops?.([0, c1, 1, c2])
      }
    }
  }

  // ===== 辅助：生成圆角矩形 Path（基于 60x52 基准尺寸） =====
  private static generateRoundedRectPath(
    width: number,
    height: number,
    radiusInput?: number
  ): string {
    const maxR = Math.min(width, height) / 2
    const r = Math.max(0, Math.min(radiusInput || 0, maxR))
    if (r === 0) return `M0 0 H${width} V${height} H0 Z`
    // 使用绝对命令，顺时针
    return [
      `M${r} 0`,
      `H${width - r}`,
      `A ${r} ${r} 0 0 1 ${width} ${r}`,
      `V${height - r}`,
      `A ${r} ${r} 0 0 1 ${width - r} ${height}`,
      `H${r}`,
      `A ${r} ${r} 0 0 1 0 ${height - r}`,
      `V${r}`,
      `A ${r} ${r} 0 0 1 ${r} 0`,
      'Z',
    ].join(' ')
  }
  /**
   * 提交偏移：将偏移图形转换为新的原图形
   */
  static commitOffset(): boolean {
    if (!this.selectedShape) {
      return false
    }

    // 当前选中的应该是偏移图形
    const originalShapeId = (this.selectedShape as any).originalShapeId

    if (!originalShapeId) {
      return false
    }

    try {
      // 查找原图形
      const originalShape = this.layer?.findOne(`#${originalShapeId}`)

      if (originalShape) {
        // 删除原图形
        originalShape.destroy()

        // 清理原图形的数据
        this.originalPathData.delete(originalShapeId)
      }

      // 将当前偏移图形转换为新的原图形
      const currentOffsetShape = this.selectedShape

      // 清理偏移相关的属性，使其成为正常的原图形
      ;(currentOffsetShape as any).originalShapeId = undefined
      ;(currentOffsetShape as any).pathOffset = 0

      // 保存新的原图形的路径数据供未来偏移使用
      const newShapeId = currentOffsetShape.id() || currentOffsetShape._id.toString()
      const currentPathData = (currentOffsetShape as Konva.Path).data()
      this.originalPathData.set(newShapeId, currentPathData)

      // 清理偏移引用
      this.offsetPaths.delete(originalShapeId)

      // 触发重绘和事件
      this.layer?.batchDraw()
      this.emitDataChange()

      return true
    } catch {
      return false
    }
  }

  /**
   * 撤销偏移：删除偏移图形，恢复原图形
   */
  static cancelOffset(): boolean {
    if (!this.selectedShape) {
      return false
    }

    // 当前选中的应该是偏移图形
    const offsetShapeId = this.selectedShape.id() || this.selectedShape._id.toString()
    const originalShapeId = (this.selectedShape as any).originalShapeId

    if (!originalShapeId) {
      return false
    }

    try {
      // 查找原图形
      const originalShape = this.layer?.findOne(`#${originalShapeId}`)

      if (originalShape) {
        // 恢复原图形的正常状态
        originalShape.draggable(true)
        originalShape.listening(true)
        originalShape.name('shape') // 恢复正常名称

        // 恢复原始填充色
        const originalFill = (originalShape as any).originalFill
        if (originalFill !== undefined) {
          ;(originalShape as Konva.Shape).fill(originalFill)
        }

        // 确保原图形在正确的层级
        originalShape.moveToTop()

        // 选中原图形
        this.transformer?.nodes([originalShape])

        // 删除偏移图形
        this.selectedShape.destroy()

        // 更新选中的图形引用
        this.selectedShape = originalShape as Konva.Shape
      } else {
        // 如果找不到原图形，直接删除偏移图形
        this.selectedShape.destroy()
        this.selectedShape = null as any
      }

      // 清理偏移图形的数据
      this.originalPathData.delete(offsetShapeId)
      this.offsetPaths.delete(originalShapeId)

      // 触发重绘和事件
      this.layer?.batchDraw()
      this.emitSelectionChange()

      return true
    } catch {
      return false
    }
  }

  /**
   * 检查是否有偏移预览
   */
  static hasOffsetPreview(): boolean {
    if (!this.selectedShape) return false

    // 检查当前选中的图形是否是偏移图形
    const originalShapeId = (this.selectedShape as any).originalShapeId
    return !!originalShapeId
  }

  /**
   * 获取当前偏移值
   */
  static getCurrentOffset(): number {
    if (!this.selectedShape) return 0

    // 如果当前选中的是偏移图形，直接返回其pathOffset属性
    return (this.selectedShape as any).pathOffset || 0
  }

  /**

   * 为图形准备路径数据（供Canvas多选调用）
   */
  static prepareShapePathData(shape: Konva.Shape) {
    console.log(
      `🔧 prepareShapePathData 被调用，图形类型: ${shape.getClassName()}, ID: ${shape.id()}`
    )

    if (!ShapeToPathConverter.isSupportedShape(shape)) {
      console.warn(`⚠️ 不支持的图形类型: ${shape.getClassName()}，无法准备路径数据`)
      return
    }

    const pathId = shape.id() || (shape as any)._id.toString()
    console.log(`🔧 准备保存路径数据，pathId: ${pathId}`)

    if (!this.originalPathData.has(pathId)) {
      // 根据图形类型获取或生成路径数据
      let pathData: string = ''

      if (this.isKonvaPath(shape)) {
        // 如果是Path类型，直接获取路径数据
        pathData = (shape as Konva.Path).data()
        console.log(`🔧 从Path获取数据，长度: ${pathData.length}`)
        console.log(`🔧 路径数据内容: ${pathData}`)

        // 验证路径数据的有效性
        if (!pathData || pathData.trim() === '') {
          console.warn(`⚠️ Path图形的路径数据为空，尝试从几何属性重建`)
          // 尝试从图形的几何属性重建路径
          pathData = this.reconstructPathFromGeometry(shape)
        }
      } else {
        // 其他类型图形，转换为路径数据
        console.log(`🔧 转换非Path图形到路径数据`)
        const shapePathData = ShapeToPathConverter.convertShapeToPath(shape)
        if (shapePathData) {
          pathData = shapePathData.pathData
          console.log(`🔧 转换成功，路径数据长度: ${pathData.length}`)
          console.log(`🔧 路径数据内容: ${pathData}`)
        } else {
          console.log(`🔧 转换失败`)
        }
      }

      if (pathData) {
        this.originalPathData.set(pathId, pathData)
        console.log(
          `📝 为图形 ${pathId} 保存了路径数据，当前缓存大小: ${this.originalPathData.size}`
        )
      } else {
        console.warn(`⚠️ 无法获取图形 ${pathId} 的路径数据`)
      }
    } else {
      console.log(`🔧 图形 ${pathId} 的路径数据已存在`)
    }
  }

  /**
   * 从图形的几何属性重建路径数据
   */
  private static reconstructPathFromGeometry(shape: Konva.Shape): string {
    console.log(`🔧 尝试从几何属性重建路径数据`)

    // 获取图形的基本属性
    const x = shape.x()
    const y = shape.y()
    const scaleX = shape.scaleX()
    const scaleY = shape.scaleY()

    console.log(`🔧 图形几何属性: x=${x}, y=${y}, scaleX=${scaleX}, scaleY=${scaleY}`)

    // 根据图形ID推测类型和生成对应路径
    const shapeId = shape.id() || ''

    if (shapeId.includes('circle')) {
      // 圆形路径重建
      const width = Math.abs(scaleX * 60) // 假设基础宽度60
      const height = Math.abs(scaleY * 52) // 假设基础高度52
      const radiusX = width / 2
      const radiusY = height / 2
      const centerX = radiusX
      const centerY = radiusY

      console.log(
        `🔧 重建圆形路径: centerX=${centerX}, centerY=${centerY}, radiusX=${radiusX}, radiusY=${radiusY}`
      )

      // 生成椭圆路径（匹配原有的椭圆路径格式）
      const pathData = `M${centerX},${centerY} m-${radiusX},0 a${radiusX},${radiusY} 0 1,0 ${width},0 a${radiusX},${radiusY} 0 1,0 -${width},0`
      console.log(`🔧 重建的圆形路径: ${pathData}`)
      return pathData
    } else if (shapeId.includes('rectangle')) {
      // 矩形路径重建
      const width = Math.abs(scaleX * 60)
      const height = Math.abs(scaleY * 52)
      const pathData = `M0 0 H${width} V${height} H0 Z`
      console.log(`🔧 重建的矩形路径: ${pathData}`)
      return pathData
    }

    console.warn(`⚠️ 无法识别图形类型进行路径重建: ${shapeId}`)
    return ''
  }

  /**

   * 清理图形相关的所有数据（在图形删除时调用）
   */
  static cleanupShape(pathId: string) {
    // 移除原始路径数据
    this.originalPathData.delete(pathId)

    // 移除偏移路径
    this.removeOffsetPath(pathId)
  }

  /**
   * ✨ 根据角度和距离应用阴影偏移
   * @param shape 图形对象
   * @param distance 阴影距离
   * @param angle 阴影角度（度，0度=向右，90度=向下）
   */
  private static applyShadowWithAngle(shape: Konva.Shape, distance: number, angle: number): void {
    // 将角度转换为弧度
    const angleRad = (angle * Math.PI) / 180

    // 计算X和Y偏移
    // 注意：这里使用负sin是因为UI坐标系中Y轴向下为正
    const offsetX = distance * Math.cos(angleRad)
    const offsetY = distance * Math.sin(angleRad)

    // 存储计算出的偏移值
    shape.setAttr('shadowOffsetX', offsetX)
    shape.setAttr('shadowOffsetY', offsetY)

    // 应用到Konva的阴影偏移
    shape.shadowOffset({ x: offsetX, y: offsetY })
  }
}

export default Path
