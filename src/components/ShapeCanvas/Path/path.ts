// components/Path.ts
import Konva from 'konva'

import { toInt32ShapeObject } from '@/utils/fixedPoint'

// 定义图形结构
import { allElements } from '@/store/shapesState'
import { ElementData, ElementType } from '@/store/types'
import { PathOffsetUtils } from '@/utils/pathOffset'
import { ShapeToPathConverter } from '@/utils/shapeToPath'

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
  pathOffset: number

  fill: string | CanvasGradient
  stroke: string | CanvasGradient
  strokeWidth: number
  opacity: number
  data: string // SVG path data
  locked?: boolean // ✅ 新增字段
  visible?: boolean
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
  /**
   * 自动将当前选中的开放路径闭合为 polygon
   * 仅处理 SVG path data 以 M/L/C/Q/A 等开头、结尾不是 Z/z 的情况
   */
  static closeOpenPath(): boolean {
    if (!this.selectedShape) return false
    const shape = this.selectedShape
    let d = shape.data()
    if (!d) return false
    // 判断是否已闭合（以 Z/z 结尾）
    const isClosed = /[zZ]\s*$/.test(d)
    if (isClosed) return false
    // 自动闭合：在 path data 末尾加 Z
    d = d.trim() + ' Z'
    shape.data(d)
    shape.getLayer()?.batchDraw()
    this.emitDataChange()
    return true
  }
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

  private static snapshot(shape: Konva.Shape): PathData {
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
    // 设置 pathOffset 属性
    ;(shape as any).pathOffset = snap.pathOffset || 0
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
    this.updateAllElements()
  }
  private static recordRemove(snap: PathData) {
    this.pushHistory({ type: 'remove', before: snap })
    this.updateAllElements()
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
    // 更新 allElements 数据
    this.updateAllElements()
  }

  // 更新 allElements 数据
  private static updateAllElements() {
    if (this.stage && this.stage.children[1]) {
      allElements.value = this.stage.children[1].children.filter(
        (child, index) => index >= 8
      ) as any
    }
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
          if (Path.deleteSelected()) {
            e.preventDefault()
          }
        }
      })
      this.keydownBound = true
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
      console.log('🔄 重新设置绘制模式以支持连续绘制')
    }

    this.currentTool = 'draw'
    this.stage.container().style.cursor = 'crosshair'
    document.body.style.cursor = 'crosshair'

    // console.log('🎯 进入绘制模式：请在画布上点击并拖拽', this.currentTool)

    // ✅ 2. 定义事件处理器
    const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.evt.button !== 0 || this.currentTool !== 'draw') return // ✅ 确保仅在绘制模式下触发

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

      // 设置pathOffset初始值
      ;(previewPath as any).pathOffset = 0

      // 保存原始路径数据
      const pathId = shape.id || previewPath._id.toString()
      this.originalPathData.set(pathId, shape.attrs.d || '')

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
        if (this.currentTool !== 'draw') return
        // const finalScaleX = previewPath.scaleX()
        // const finalScaleY = previewPath.scaleY()

        previewPath
          .dash([])
          .opacity(1)
          .draggable(true)
          // 再次确保最终图形笔画不随缩放改变
          .strokeScaleEnabled(false)

          .name('custom-path')
          .setAttr('locked', shape.locked === true) // ✅ 确保属性保留
          .setAttr('visible', shape.visible)

        this.bindEvents(previewPath)
        this.transformer?.nodes([previewPath])
        this.selectedShape = previewPath // ✅ 创建后自动设为选中

        this.layer!.draw()
        // 通知选中变化
        this.emitSelectionChange()
        // 记录添加历史
        this.recordAdd(previewPath)
        // ✅ 清理当前拖拽事件
        this.stage!.off('mousemove.draw', handleMouseMove)
        this.stage!.off('mouseup.draw', handleMouseUp)

        if (this.currentTool === 'draw') {
          this.stage!.off('mousedown.draw', handleMouseDown)
          this.stage!.on('mousedown.draw', handleMouseDown)
        } else {
          this.stopDrawing()
        }

        // ✅ 重置状态
        this.stage!.container().style.cursor = 'default'
        document.body.style.cursor = 'default'
        this.currentTool = 'select'

        // 更新allElements以同步到图层面板
        if (this.stage && this.stage.children[1]) {
          const konvaNodes = this.stage.children[1].children.filter((child, index) => index >= 8)
          const elementDataArray: ElementData[] = konvaNodes.map(node => {
            const scaleX = node.scaleX()
            const scaleY = node.scaleY()

            // 检查节点是否为Shape类型（有fill、stroke等属性）
            const isShape = 'fill' in node && 'stroke' in node && 'strokeWidth' in node

            return {
              id: node.id(),
              type: node.getClassName().toLowerCase() as ElementType,
              name: node.id(),
              attrs: {
                width: 60 * Math.abs(scaleX),
                height: 52 * Math.abs(scaleY),
                fill: isShape ? (node as any).fill() || '#000000' : '#000000',
                stroke: isShape ? (node as any).stroke() || 'transparent' : 'transparent',
                strokeWidth: isShape ? (node as any).strokeWidth() || 0 : 0,
                ...(node.getClassName() === 'Path' ? { d: (node as Konva.Path).data() } : {}),
              },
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
              locked: false,
              visible: true,
            }
          })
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

    // 拖拽更新历史：start 记录 before，end 记录 after
    path.on('dragstart', () => {
      ;(path as any)._historyBefore = this.snapshot(path)
    })
    path.on('dragmove', () => {
      this.emitDataChange()
    })
    path.on('dragend', () => {
      const before = (path as any)._historyBefore
      if (before) {
        const after = this.snapshot(path)
        this.recordUpdate(before, after)
        delete (path as any)._historyBefore
      }
      this.emitDataChange()
    })

    // 变换（缩放/旋转）
    path.on('transformstart', () => {
      ;(path as any)._historyBefore = this.snapshot(path)
    })
    path.on('transform', () => {
      path.getLayer()?.batchDraw()
      this.emitDataChange()
    })
    path.on('transformend', () => {
      const before = (path as any)._historyBefore
      if (before) {
        const after = this.snapshot(path)
        this.recordUpdate(before, after)
        delete (path as any)._historyBefore
      }
      this.emitDataChange()
    })
  }

  static stopDrawing() {
    if (this.currentTool === 'draw' && this.stage) {
      this.currentTool = 'select'
      this.stage.container().style.cursor = 'default'
      document.body.style.cursor = 'default'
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
    this.stage.container().style.cursor = 'text'
    document.body.style.cursor = 'text'
    console.log('📝 进入文本创建模式')
    // 文本创建逻辑应由其他模块（如 Canvas 或 Text 工具）处理
    // 这里仅设置状态，确保不干扰其他事件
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

      pathOffset: (shape as any).pathOffset || 0, // 获取pathOffset属性，默认为0

      // Konva 的 fill/stroke 可能为 string 或 CanvasGradient

      fill: (shape.fill() as unknown as string | CanvasGradient) || '',
      stroke: (shape.stroke() as unknown as string | CanvasGradient) || '',
      strokeWidth: shape.strokeWidth(),
      opacity: shape.opacity(),
      data: this.isKonvaPath(shape) ? (shape as Konva.Path).data() : '',
    }
    return toInt32ShapeObject(raw)
  }
  static async updateSelectedData(updates: Partial<PathData>): Promise<boolean> {
    if (!this.selectedShape) return false
    const shape = this.selectedShape

    // 先整数化（保持你分支的功能）
    const intUpdates = toInt32ShapeObject(updates)
    const before = this.snapshot(shape)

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

    // 如果更新了 data（SVG路径），支持动态修改形状
    if (updates.data !== undefined && this.isKonvaPath(shape)) {
      ;(shape as Konva.Path).data(updates.data)
    }
    if (intUpdates.locked !== undefined) {
      // 调用已有方法设置锁定状态
      this.setLocked(intUpdates.locked, shape)
    }
    if (intUpdates.visible !== undefined) {
      shape.visible(intUpdates.visible)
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

    // 触发重绘
    shape.getLayer()?.batchDraw()
    this.emitDataChange()
    return true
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
  static stopDrawing() {
    if (this.currentTool === 'draw' && this.stage) {
      this.stage.container().style.cursor = 'default'
      document.body.style.cursor = 'default'
      this.currentTool = 'select'
      // 移除所有绘制相关的事件监听器
      this.stage.off('mousedown mousemove mouseup')
    }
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
      const originalPath = this.originalPathData.get(pathId)

      if (!originalPath) {
        console.warn('❌ 未找到原始路径数据，无法进行偏移操作')
        return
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
        if (actualOriginalPath !== offsetPathData) {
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
  // ✅ 新增：获取当前工具模式
  static getCurrentTool(): string | null {
    return this.currentTool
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
   * 清理图形相关的所有数据（在图形删除时调用）
   */
  static cleanupShape(pathId: string) {
    // 移除原始路径数据
    this.originalPathData.delete(pathId)

    // 移除偏移路径
    this.removeOffsetPath(pathId)
  }
}

export default Path
