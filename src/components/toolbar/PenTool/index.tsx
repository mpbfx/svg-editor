/**
 * 组件: PenTool
 * 说明: 基于 Konva 的钢笔工具，支持路径创建/编辑、贝塞尔控制柄预览与 SVG 导出。
 * 设计: 使用信号管理状态；当前路径与已完成路径分离；批量绘制提升性能。
 * 职责: 核心绘制逻辑、路径管理、事件处理
 */
import Konva from 'konva'
import { tag, signal, Component, effect, computed } from 'omi'

import {
  handleCanvasMouseDown,
  handleCanvasMouseMove,
  handleCanvasMouseUp,
  handleCanvasContextMenu,
  handleCanvasMouseLeave,
  bindKeyboardEvents,
  newPath as controllerNewPath,
  toggleMode as controllerToggleMode,
  clearPath as controllerClearPath,
  deleteSelectedNode as controllerDeleteSelectedNode,
  closeOpenPath as controllerCloseOpenPath,
  togglePointType as controllerTogglePointType,
} from './pen-controller'
import { mirrorAround } from './pen-geometry'
import { splitCurveSegment, exportSVGPaths } from './pen-path'
import {
  initializeShapes,
  applyStrokeStyle,
  updateMainPathData,
  updateHighlightPath,
  updateHoverHighlightPath,
  updateHoverPreviewPoint,
  rebuildSegmentHitShapes,
  updatePointGrips,
  updateControlGrips,
  requestDraw,
  scheduleRebuildSegmentHitShapes,
  type PenViewShapes,
  type PenViewStyle,
  type ViewRenderCache,
  type SegmentHoverInfo,
  type SegmentClickInfo,
} from './pen-view'

import type {
  PathPoint,
  CompletedPath,
  PenToolProps,
  ToolMode,
  DragState,
  HoverPreviewPoint,
  HoveredPathIndex,
  ModifierKeys,
  DashPreset,
  HandlesSymmetryMode,
  PenContext,
} from './types'

@tag('pen-tool')
export default class PenTool extends Component<PenToolProps> {
  static override props = {
    width: { type: Number },
    height: { type: Number },
    strokeColor: { type: String },
    strokeWidth: { type: Number },
    strokeDash: {
      type: Array,
      changed(this: PenTool, v: number[]) {
        if (!Array.isArray(v)) return
        const isSame = (a: number[], b: number[]) =>
          Array.isArray(a) && a.length === b.length && a.every((n, i) => n === b[i])
        const nextPreset: 'solid' | 'dashed' | 'dotted' = isSame(v, [8, 4])
          ? 'dashed'
          : v.length > 0
          ? 'dotted'
          : 'solid'
        this.dashPreset.value = nextPreset
      },
    },
  }

  // 状态信号
  pathPoints = signal<PathPoint[]>([]) // 当前正在编辑的路径
  completedPaths = signal<CompletedPath[]>([]) // 已完成的路径集合（包含是否闭合）
  mode = signal<ToolMode>('create')
  selectedPointIndex = signal<number | null>(null)
  dragState = signal<DragState>({ mode: 'none' })
  isDrawing = signal<boolean>(false)
  pathClosed = signal<boolean>(false)
  previewPoint = signal<{ x: number; y: number } | null>(null)

  // 控制柄对称模式
  handlesSymmetryMode = signal<HandlesSymmetryMode>('full')

  // 悬浮高亮状态
  hoveredPathIndex = signal<HoveredPathIndex | null>(null)

  // 使用 Konva 段命中替代手写悬浮检测，无需节流

  // 悬浮预览点状态
  hoverPreviewPoint = signal<HoverPreviewPoint | null>(null)

  // 线条样式状态
  strokeWidthState = signal<number>(this.props.strokeWidth || 1)
  dashPreset = signal<DashPreset>(
    Array.isArray(this.props.strokeDash) && this.props.strokeDash.length > 0
      ? JSON.stringify(this.props.strokeDash) === JSON.stringify([8, 4])
        ? 'dashed'
        : 'dotted'
      : 'solid'
  )

  // 派生：由 dashPreset 计算 Konva 需要的 dash 数组
  dashArray = computed<number[]>(() => {
    switch (this.dashPreset.value) {
      case 'dashed':
        return [8, 4]
      case 'dotted':
        return [2, 4]
      default:
        return []
    }
  })

  // 派生：是否启用段级 hover 命中
  activeForHover = computed<boolean>(() => {
    return (
      this.mode.value === 'edit' && this.dragState.value.mode === 'none' && !this.isDrawing.value
    )
  })

  /** 对外暴露：获取状态快照，供布局组件同步 */
  getState() {
    return {
      points: this.pathPoints.value,
      completedPaths: this.completedPaths.value,
      closed: this.pathClosed.value,
      mode: this.mode.value as ToolMode,
      selectedPointIndex: this.selectedPointIndex.value,
      isDrawing: this.isDrawing.value,
      strokeWidth: this.strokeWidthState.value,
      dashPreset: this.dashPreset.value,
    }
  }

  // Konva 实例
  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null

  // Konva 形状集合
  private shapes: PenViewShapes | null = null

  // 常量
  private readonly CLICK_TOLERANCE = 6

  // 渲染缓存与节流
  private renderCache: ViewRenderCache = {
    lastMainPathData: '',
    lastHighlightData: '',
    lastHoverHighlightData: '',
    segmentRebuildScheduled: false,
    drawScheduled: false,
  }
  private disposeStyleEffect?: () => void
  private unbindKeyboard?: () => void

  // 事件降噪（微节流 + 浅比较）
  private lastEmittedSnapshot?: {
    pointsRef: PathPoint[]
    completedRef: CompletedPath[]
    closed: boolean
    mode: ToolMode
    selectedPointIndex: number | null
    isDrawing: boolean
    strokeWidth: number
    dashPreset: DashPreset
  }
  private latestPendingSnapshot?: typeof this.lastEmittedSnapshot
  private isEmitScheduled: boolean = false
  private pendingEmitPayload: {
    points: PathPoint[]
    completedPaths: CompletedPath[]
    closed: boolean
    mode: ToolMode
    selectedPointIndex: number | null
    isDrawing: boolean
    strokeWidth: number
    dashPreset: DashPreset
  } | null = null

  // 统一调度绘制请求到下一帧
  private requestDraw() {
    requestDraw(this.layer, this.renderCache)
  }

  /** 创建控制器上下文对象 */
  private createContext(): PenContext {
    return {
      // 状态信号
      pathPoints: this.pathPoints,
      completedPaths: this.completedPaths,
      mode: this.mode,
      selectedPointIndex: this.selectedPointIndex,
      dragState: this.dragState,
      isDrawing: this.isDrawing,
      pathClosed: this.pathClosed,
      hoverPreviewPoint: this.hoverPreviewPoint,
      hoveredPathIndex: this.hoveredPathIndex,
      strokeWidthState: this.strokeWidthState,
      dashPreset: this.dashPreset,
      handlesSymmetryMode: this.handlesSymmetryMode,

      // Konva 实例
      stage: this.stage,
      layer: this.layer,
      shapes: this.shapes!,

      // 常量
      CLICK_TOLERANCE: this.CLICK_TOLERANCE,

      // 视图更新方法
      updateVisualization: () => this.updateVisualization(),
      updateHighlightPath: () => this.updateHighlightPath(),
      updateHoverHighlightPath: () => this.updateHoverHighlightPath(),
      updateHoverPreviewPoint: () => this.updateHoverPreviewPoint(),
      setPathHover: (info: HoveredPathIndex | null) => this.setPathHover(info),
      clearPathHover: () => this.clearPathHover(),
      requestDraw: () => this.requestDraw(),
      scheduleRebuildSegmentHitShapes: () => this.scheduleRebuildSegmentHitShapes(),

      // 事件发射方法
      emitPathUpdated: () => this.emitPathUpdated(),
      emitPathFinished: (closed: boolean) => this.emitPathFinished(closed),
      emitPathCleared: () => this.emitPathCleared(),
    }
  }

  static override css = ``

  override installed() {
    // 键盘事件绑定延迟到Canvas准备好之后（在handleCanvasReady中）
    // 用 effect 自动同步线条样式
    this.disposeStyleEffect = effect(() => {
      // 建立依赖关系
      void this.strokeWidthState.value
      void this.dashPreset.value
      this.applyStrokeStyle()
    })
  }

  override uninstall() {
    // Konva 实例的销毁现在由 Canvas 组件负责
    // 只需要清理键盘事件监听
    this.unbindKeyboard?.()
    this.disposeStyleEffect?.()
  }

  /** 画布就绪回调 - 接收来自 Canvas 组件的 Konva 实例 */
  handleCanvasReady = (stage: Konva.Stage, layer: Konva.Layer) => {
    this.stage = stage
    this.layer = layer

    // 初始化所有绘制形状
    const style: PenViewStyle = {
      strokeColor: this.props.strokeColor || '#2563eb',
      strokeWidth: this.strokeWidthState.value,
      dashArray: this.dashArray.value,
    }
    this.shapes = initializeShapes(layer, style)

    // 现在可以安全地绑定键盘事件了（shapes已初始化）
    this.unbindKeyboard = bindKeyboardEvents(this.createContext())

    // 初始渲染一次
    this.updateMainPathData()
    this.rebuildSegmentHitShapes()
    layer.draw()
  }

  /** 应用线条样式到主路径形状 */
  private applyStrokeStyle() {
    if (!this.shapes) return
    const style: PenViewStyle = {
      strokeColor: this.props.strokeColor || '#2563eb',
      strokeWidth: this.strokeWidthState.value,
      dashArray: this.dashArray.value,
    }
    applyStrokeStyle(this.shapes, style)
    this.scheduleRebuildSegmentHitShapes()
    this.requestDraw()
  }

  /** 汇总并更新主路径（Konva.Path.data） */
  private updateMainPathData() {
    if (!this.shapes) return
    updateMainPathData(
      this.shapes,
      this.completedPaths.value,
      this.pathPoints.value,
      this.pathClosed.value,
      this.renderCache
    )
  }

  /** 段命中形状重建调度（合帧） */
  private scheduleRebuildSegmentHitShapes() {
    scheduleRebuildSegmentHitShapes(this.renderCache, () => {
      this.rebuildSegmentHitShapes()
    })
  }

  // 移除了自定义 Canvas 绘制，改由 Konva.Path 的 data() 统一渲染

  /** 处理来自画布的鼠标按下事件 */
  handleCanvasMouseDown = (_pos: { x: number; y: number }, evt: MouseEvent) => {
    handleCanvasMouseDown(this.createContext(), _pos, evt)
  }

  /** 处理来自画布的鼠标移动事件 */
  handleCanvasMouseMove = (_pos: { x: number; y: number }, evt: MouseEvent) => {
    handleCanvasMouseMove(this.createContext(), _pos, evt)
  }

  /** 处理来自画布的鼠标释放事件 */
  handleCanvasMouseUp = (_pos: { x: number; y: number }, evt: MouseEvent) => {
    handleCanvasMouseUp(this.createContext(), _pos, evt)
  }

  /** 处理来自画布的右键菜单事件 */
  handleCanvasContextMenu = (_pos: { x: number; y: number }, evt: MouseEvent) => {
    handleCanvasContextMenu(this.createContext(), _pos, evt)
  }

  /** 处理来自画布的鼠标离开事件 */
  handleCanvasMouseLeave = () => {
    handleCanvasMouseLeave(this.createContext())
  }

  // 预览线

  // 路径悬浮检测

  /** 在指定位置添加新的点 */
  private addPointAtPosition(previewPoint: HoverPreviewPoint) {
    const { pathIndex, segmentIndex, x, y, t } = previewPoint

    if (pathIndex === -1) {
      // 在当前编辑路径中添加点
      const currentPoints = [...this.pathPoints.value]
      const { newPoints } = splitCurveSegment(currentPoints, segmentIndex, x, y, t)

      this.pathPoints.value = newPoints

      // 选中新添加的点
      this.selectedPointIndex.value = segmentIndex + 1
    } else {
      // 在已完成路径中添加点
      const completedPaths = [...this.completedPaths.value]
      const targetPath = completedPaths[pathIndex]
      const { newPoints } = splitCurveSegment(targetPath.points, segmentIndex, x, y, t)

      completedPaths[pathIndex] = {
        ...targetPath,
        points: newPoints,
      }

      this.completedPaths.value = completedPaths

      // 进入编辑模式并选中新添加的点
      this.mode.value = 'edit'
      this.selectedPointIndex.value = segmentIndex + 1

      // 将编辑路径设置为当前编辑状态
      this.pathPoints.value = newPoints

      // 从已完成路径中移除（因为现在在编辑）
      completedPaths.splice(pathIndex, 1)
      this.completedPaths.value = completedPaths
    }

    // 清除悬浮状态
    this.hoverPreviewPoint.value = null
    this.hoveredPathIndex.value = null

    // 更新显示
    this.updateVisualization()
    this.updateHighlightPath()
    this.updateHoverHighlightPath()
    this.updateHoverPreviewPoint()
  }

  // 旧的手写悬浮命中与距离函数已移除，改为基于 Konva 段命中形状

  /** 设置路径悬浮状态 */
  private setPathHover(hoverInfo: HoveredPathIndex | null) {
    const currentHover = this.hoveredPathIndex.value
    const bothNull = currentHover === null && hoverInfo === null
    const sameNonNull =
      currentHover !== null &&
      hoverInfo !== null &&
      currentHover.pathIndex === hoverInfo.pathIndex &&
      currentHover.segmentIndex === hoverInfo.segmentIndex
    if (bothNull || sameNonNull) return
    this.hoveredPathIndex.value = hoverInfo

    // 更新悬浮高亮显示
    this.updateHoverHighlightPath()

    // 更新悬浮预览点显示
    this.updateHoverPreviewPoint()
  }

  /** 清除路径悬浮状态 */
  private clearPathHover() {
    this.setPathHover(null)
    this.hoverPreviewPoint.value = null
    this.updateHoverPreviewPoint()
  }

  // 创建模式事件

  // 编辑模式事件

  // 辅助方法

  private selectPoint(index: number, addToSelection: boolean = false) {
    if (addToSelection) {
      // TODO: 实现多选逻辑
    } else {
      this.selectedPointIndex.value = index
    }
    this.updateHighlightPath()
    this.updateVisualization()
  }

  /** 更新高亮路径的显示状态 */
  private updateHighlightPath() {
    if (!this.shapes) return
    updateHighlightPath(
      this.shapes,
      this.pathPoints.value,
      this.selectedPointIndex.value,
      this.mode.value,
      this.pathClosed.value,
      this.strokeWidthState.value,
      this.renderCache
    )
    this.requestDraw()
  }

  /** 更新悬浮高亮路径的显示状态 */
  private updateHoverHighlightPath() {
    if (!this.shapes) return
    updateHoverHighlightPath(
      this.shapes,
      this.hoveredPathIndex.value,
      this.completedPaths.value,
      this.pathPoints.value,
      this.pathClosed.value,
      this.strokeWidthState.value,
      this.renderCache
    )
    this.requestDraw()
  }

  /** 更新悬浮预览点显示 */
  private updateHoverPreviewPoint() {
    if (!this.shapes) return
    updateHoverPreviewPoint(this.shapes, this.hoverPreviewPoint.value, this.mode.value)
    this.requestDraw()
  }

  private startPointDrag(pointIndex: number, pos: { x: number; y: number }) {
    this.dragState.value = {
      mode: 'point',
      pointIndex,
      startPos: pos,
    }
    // 拖拽开始：暂停命中段重建
  }

  private updatePointPosition(pointIndex: number, pos: { x: number; y: number }) {
    const points = this.pathPoints.value
    const updatedPoints = [...points]
    const currentPoint = updatedPoints[pointIndex]

    // 计算锚点位移
    const deltaX = pos.x - currentPoint.x
    const deltaY = pos.y - currentPoint.y

    // 更新锚点，同时保持控制柄相对位置
    updatedPoints[pointIndex] = {
      ...currentPoint,
      x: pos.x,
      y: pos.y,
      // 若存在控制柄，同步位移
      cp1: currentPoint.cp1
        ? {
            x: currentPoint.cp1.x + deltaX,
            y: currentPoint.cp1.y + deltaY,
          }
        : currentPoint.cp1,
      cp2: currentPoint.cp2
        ? {
            x: currentPoint.cp2.x + deltaX,
            y: currentPoint.cp2.y + deltaY,
          }
        : currentPoint.cp2,
    }

    this.pathPoints.value = updatedPoints
    this.updateVisualization()
  }

  private updateControlPosition(
    pointIndex: number,
    controlType: 'cp1' | 'cp2',
    pos: { x: number; y: number },
    symmetryMode: HandlesSymmetryMode = 'full',
    modifierKeys: ModifierKeys = {}
  ) {
    const points = this.pathPoints.value
    const updatedPoints = [...points]
    const anchor = updatedPoints[pointIndex]

    // 被拖拽的控制柄
    const draggedControl = { x: pos.x, y: pos.y }
    const otherControlType = controlType === 'cp1' ? 'cp2' : 'cp1'
    const currentOtherControl = anchor[otherControlType]

    let newOtherControl: { x: number; y: number } | undefined

    // 根据对称模式和修饰键决定对侧控制柄的行为
    if (modifierKeys.alt) {
      // Alt键：完全独立，不更新对侧
      symmetryMode = 'independent'
    }

    switch (symmetryMode) {
      case 'full':
        // 完全对称：角度和长度都镜像
        newOtherControl = mirrorAround(anchor, draggedControl)
        break

      case 'angle':
        // 角度对称，长度不对称：保持当前对侧长度，但角度镜像
        if (currentOtherControl) {
          const currentLength = Math.hypot(
            currentOtherControl.x - anchor.x,
            currentOtherControl.y - anchor.y
          )
          const dragAngle = Math.atan2(draggedControl.y - anchor.y, draggedControl.x - anchor.x)
          const mirrorAngle = dragAngle + Math.PI
          newOtherControl = {
            x: anchor.x + Math.cos(mirrorAngle) * currentLength,
            y: anchor.y + Math.sin(mirrorAngle) * currentLength,
          }
        } else {
          // 如果对侧不存在，回退到完全对称
          newOtherControl = mirrorAround(anchor, draggedControl)
        }
        break

      case 'length':
        // 长度对称，角度不对称：保持当前对侧角度，但长度匹配
        if (currentOtherControl) {
          const dragLength = Math.hypot(draggedControl.x - anchor.x, draggedControl.y - anchor.y)
          const currentAngle = Math.atan2(
            currentOtherControl.y - anchor.y,
            currentOtherControl.x - anchor.x
          )
          newOtherControl = {
            x: anchor.x + Math.cos(currentAngle) * dragLength,
            y: anchor.y + Math.sin(currentAngle) * dragLength,
          }
        } else {
          // 如果对侧不存在，回退到完全对称
          newOtherControl = mirrorAround(anchor, draggedControl)
        }
        break

      case 'independent':
        // 完全独立：不更新对侧控制柄
        newOtherControl = currentOtherControl
        break
    }

    // 应用修饰键的额外约束
    let finalDraggedControl = draggedControl
    if (modifierKeys.shift) {
      // Shift键：锁定到45度角
      const angle = Math.atan2(draggedControl.y - anchor.y, draggedControl.x - anchor.x)
      const length = Math.hypot(draggedControl.x - anchor.x, draggedControl.y - anchor.y)
      const snapAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4)
      finalDraggedControl = {
        x: anchor.x + Math.cos(snapAngle) * length,
        y: anchor.y + Math.sin(snapAngle) * length,
      }
    }

    // 更新点状态
    const nextPointState = {
      ...anchor,
      type: 'C' as const,
      [controlType]: finalDraggedControl,
      [otherControlType]: newOtherControl,
      // 记录当前的对称模式
      handlesSymmetryMode: symmetryMode,
    }

    updatedPoints[pointIndex] = nextPointState
    this.pathPoints.value = updatedPoints
    this.updateVisualization()
  }

  // 节点类型切换

  /** 切换节点类型（直线/曲线） */
  togglePointType(pointIndex: number) {
    controllerTogglePointType(this.createContext(), pointIndex)
  }

  // 可视化更新

  /** 刷新路径与控制柄的可视化 */
  private updateVisualization() {
    // 使用Konva的batchDraw优化性能
    this.updateMainPathData()
    this.scheduleRebuildSegmentHitShapes()
    this.updateHighlightPath()
    this.updateHoverHighlightPath()
    this.updatePointGrips()
    this.updateControlGrips()
    this.requestDraw()
    this.emitPathUpdated()
  }

  /** 重建段命中形状，使用 Konva 的 hitStrokeWidth 做段级命中与 hover */
  private rebuildSegmentHitShapes() {
    if (!this.shapes) return

    rebuildSegmentHitShapes({
      shapes: this.shapes,
      completedPaths: this.completedPaths.value,
      currentPoints: this.pathPoints.value,
      pathClosed: this.pathClosed.value,
      strokeWidth: this.strokeWidthState.value,
      activeForHover: this.activeForHover.value,
      stage: this.stage,
      onSegmentHover: (info: SegmentHoverInfo) => {
        this.hoverPreviewPoint.value = {
          x: info.x,
          y: info.y,
          pathIndex: info.pathIndex,
          segmentIndex: info.segmentIndex,
          t: info.t,
        }
        this.setPathHover({ pathIndex: info.pathIndex, segmentIndex: info.segmentIndex })
      },
      onSegmentClick: (info: SegmentClickInfo) => {
        const previewPoint = {
          x: info.x,
          y: info.y,
          pathIndex: info.pathIndex,
          segmentIndex: info.segmentIndex,
          t: info.t,
        }
        this.addPointAtPosition(previewPoint)
      },
      clearPathHover: () => this.clearPathHover(),
    })

    this.requestDraw()
  }

  /** 刷新锚点可视化（抓手） */
  private updatePointGrips() {
    if (!this.shapes) return
    updatePointGrips(
      this.shapes,
      this.pathPoints.value,
      this.selectedPointIndex.value,
      this.mode.value,
      this.isDrawing.value,
      (index: number, pos: { x: number; y: number }) => {
        this.selectPoint(index)
        this.startPointDrag(index, pos)
      },
      (index: number, pos: { x: number; y: number }) => {
        this.updatePointPosition(index, pos)
      },
      () => {
        this.dragState.value = { mode: 'none' }
      },
      (index: number) => {
        this.selectPoint(index)
      }
    )
  }

  /** 刷新控制柄可视化 */
  private updateControlGrips() {
    if (!this.shapes) return
    updateControlGrips(
      this.shapes,
      this.pathPoints.value,
      this.selectedPointIndex.value,
      this.mode.value,
      this.isDrawing.value,
      this.handlesSymmetryMode.value,
      (
        index: number,
        controlType: 'cp1' | 'cp2',
        pos: { x: number; y: number },
        symmetryMode: HandlesSymmetryMode,
        modifierKeys: ModifierKeys
      ) => {
        this.updateControlPosition(index, controlType, pos, symmetryMode, modifierKeys)
      }
    )
  }

  // 工具栏操作

  /** 新建路径（保存当前、重置状态、进入创建） */
  newPath() {
    controllerNewPath(this.createContext())
  }

  /** 切换创建/编辑模式 */
  toggleMode() {
    controllerToggleMode(this.createContext())
  }

  /** 清空所有路径与状态 */
  clearPath() {
    controllerClearPath(this.createContext())
  }

  // 已完成路径载入

  // 节点编辑功能

  /** 删除当前选中节点 */
  deleteSelectedNode() {
    controllerDeleteSelectedNode(this.createContext())
  }

  /** 开启/关闭当前路径闭合状态 */
  closeOpenPath() {
    controllerCloseOpenPath(this.createContext())
  }

  // SVG 路径生成

  /** 导出所有路径的 SVG path 字符串 */
  exportSVGPaths(): string[] {
    return exportSVGPaths(this.completedPaths.value, this.pathPoints.value, this.pathClosed.value)
  }

  /** 派发更新事件 */
  private emitPathUpdated() {
    // 构建快照（浅比较）
    const snapshot = {
      pointsRef: this.pathPoints.value,
      completedRef: this.completedPaths.value,
      closed: this.pathClosed.value,
      mode: this.mode.value as ToolMode,
      selectedPointIndex: this.selectedPointIndex.value,
      isDrawing: this.isDrawing.value,
      strokeWidth: this.strokeWidthState.value,
      dashPreset: this.dashPreset.value,
    }

    // 生成上抛载荷
    this.pendingEmitPayload = {
      points: snapshot.pointsRef,
      completedPaths: snapshot.completedRef,
      closed: snapshot.closed,
      mode: snapshot.mode,
      selectedPointIndex: snapshot.selectedPointIndex,
      isDrawing: snapshot.isDrawing,
      strokeWidth: snapshot.strokeWidth,
      dashPreset: snapshot.dashPreset,
    }

    this.latestPendingSnapshot = snapshot

    // 若已安排在下一帧发射，则仅更新待发数据
    if (this.isEmitScheduled) return
    this.isEmitScheduled = true

    requestAnimationFrame(() => {
      this.isEmitScheduled = false
      if (!this.pendingEmitPayload || !this.latestPendingSnapshot) return

      const last = this.lastEmittedSnapshot
      const next = this.latestPendingSnapshot

      const changed =
        !last ||
        last.pointsRef !== next.pointsRef ||
        last.completedRef !== next.completedRef ||
        last.closed !== next.closed ||
        last.mode !== next.mode ||
        last.selectedPointIndex !== next.selectedPointIndex ||
        last.isDrawing !== next.isDrawing ||
        last.strokeWidth !== next.strokeWidth ||
        last.dashPreset !== next.dashPreset

      if (changed) {
        this.lastEmittedSnapshot = next
        this.props.onPathUpdated?.(this.pendingEmitPayload)
      }

      // 清理
      this.pendingEmitPayload = null
      this.latestPendingSnapshot = undefined
    })
  }

  /** 派发完成事件 */
  private emitPathFinished(closed: boolean) {
    const payload = {
      points: this.pathPoints.value,
      closed,
      mode: this.mode.value,
      selectedPointIndex: this.selectedPointIndex.value,
      isDrawing: this.isDrawing.value,
      strokeWidth: this.strokeWidthState.value,
      dashPreset: this.dashPreset.value,
    }
    this.props.onPathFinished?.(payload)
  }

  /** 派发清空事件 */
  private emitPathCleared() {
    this.props.onPathCleared?.()
  }

  // 属性面板回调方法
  handlePropertyPanelNewPath = () => {
    this.newPath()
  }

  handlePropertyPanelToggleMode = () => {
    this.toggleMode()
  }

  handlePropertyPanelDeleteSelectedNode = () => {
    this.deleteSelectedNode()
  }

  handlePropertyPanelTogglePointType = (index: number) => {
    this.togglePointType(index)
  }

  handlePropertyPanelCloseOpenPath = () => {
    this.closeOpenPath()
  }

  handlePropertyPanelClearPath = () => {
    this.clearPath()
  }

  handlePropertyPanelStrokeWidthChange = (width: number) => {
    this.strokeWidthState.value = width
  }

  handlePropertyPanelDashPresetChange = (preset: DashPreset) => {
    this.dashPreset.value = preset
  }
  override render() {
    // 仅承担钢笔逻辑与事件，不负责布局与子视图渲染
    return <div style="display:none"></div>
  }
}
