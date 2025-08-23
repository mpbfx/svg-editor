// components/Path.ts
import Konva from 'konva'

import { allElements } from '@/store'
import { toInt32ShapeObject } from '@/utils/fixedPoint'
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
  private static currentTool: 'draw' | 'select' | null = 'select' // 默认选择模式
  // 记录是否处于钢笔模式（通过全局 tool-changed 事件同步）
  private static isPenMode: boolean = false

  // ✅ 新增：保存当前选中的图形实例
  private static selectedShape: Konva.Path | null = null

  // ✅ 新增：订阅/通知机制（供侧边栏使用）
  private static selectionListeners: Set<(data: PathData | null) => void> = new Set()
  private static dataChangeListeners: Set<(data: PathData) => void> = new Set()

  // ====== 撤销 / 重做：历史栈 ======
  private static history: any[] = []
  private static redoStack: any[] = []
  private static keydownBound = false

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
      data: shape.data(),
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
        this.stage!.off('mousedown', handleMouseDown)
        this.stage!.off('mousemove', handleMouseMove)
        this.stage!.off('mouseup', handleMouseUp)

        // ✅ 重置状态
        this.stage!.container().style.cursor = 'default'
        document.body.style.cursor = 'default'
        this.currentTool = 'select'
        allElements.value = this.stage.children[1].children.filter((child, index) => index >= 8)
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
      data: typeof shape.data === 'function' ? shape.data() : '',
    }
    return toInt32ShapeObject(raw)
  }
  static updateSelectedData(updates: Partial<PathData>): boolean {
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
    if (intUpdates.data !== undefined && typeof shape.data === 'function') {
      shape.data(intUpdates.data)
    }
    if (intUpdates.locked !== undefined) {
      // 调用已有方法设置锁定状态
      this.setLocked(intUpdates.locked, shape)
    }
    if (intUpdates.visible !== undefined) {
      shape.visible(intUpdates.visible)
    }

    // 触发重绘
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

  /**
   * 设置选中的图形（供Canvas调用）
   */
  static setSelectedShape(shape: Konva.Path | null) {
    this.selectedShape = shape
    this.emitSelectionChange()
  }
}

export default Path
