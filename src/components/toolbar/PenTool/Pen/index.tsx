/**
 * 组件: PenTool
 * 说明: 基于 Konva 的钢笔工具，支持路径创建/编辑、贝塞尔控制柄预览与 SVG 导出。
 * 设计: 使用信号管理状态；当前路径与已完成路径分离；批量绘制提升性能。
 * 职责: 核心绘制逻辑、路径管理、事件处理
 */
import Konva from 'konva'
import { tag, Component, effect, computed } from 'omi'

import { convertPathDataToPenModel } from './path-import'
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
import { mirrorAround, transformPathPoints } from './pen-geometry'
import { splitCurveSegment, exportSVGPaths, generateSVGPathFromPoints } from './pen-path'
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
  showGuideLines as viewShowGuideLines,
  clearGuideLines as viewClearGuideLines,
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
  EditSubMode,
  ModifierKeys,
  DashPreset,
  HandlesSymmetryMode,
  PenContext,
  HoverPreviewPoint,
  HoveredPathIndex,
} from './types'

import cssString from '@/components/toolbar/PenTool/PenTool.css?raw'
import { toolbarState, type LocalToolType } from '@/components/toolbar/ToolbarState'
import {
  penPathPoints,
  penCompletedPaths,
  penMode,
  penEditSubMode,
  penSelectedPointIndex,
  penDragState,
  penIsDrawing,
  penPathClosed,
  penHoverPreviewPoint,
  penHoveredPathIndex,
  penStrokeWidth,
  penDashPreset,
  penDashArray,
  penHandlesSymmetryMode,
  setPenToolInstance,
  rightPanel,
  setRightPanel,
  penSelectedAnchors,
  penSelectedHandles,
  penDefaultStrokeWidth,
  penDefaultDashPreset,
} from '@/store'
import { addHistoryItem } from '@/store/historyState'
import { addElement, deleteElement, elements } from '@/store/shapesState'
import { recordPerf } from '@/utils/localPerf'

interface PenToolState {
  isActive: boolean
}

interface PenSnapshot {
  points: PathPoint[]
  completedPaths: CompletedPath[]
  closed: boolean
  mode: ToolMode
  editSubMode: EditSubMode
  selectedPointIndex: number | null
  selectedAnchors: number[]
  selectedHandles: { index: number; controlType: 'cp1' | 'cp2' }[]
  isDrawing: boolean
}

@tag('pen-tool')
export default class PenTool extends Component<PenToolProps> {
  static override css = cssString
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

  state: PenToolState = {
    isActive: false,
  }

  // 交互计时与计数
  private drawStartTime?: number
  private moveCount: number = 0

  // 状态信号
  pathPoints = penPathPoints
  completedPaths = penCompletedPaths
  mode = penMode
  editSubMode = penEditSubMode
  selectedPointIndex = penSelectedPointIndex
  dragState = penDragState
  isDrawing = penIsDrawing
  pathClosed = penPathClosed
  previewPoint = penHoverPreviewPoint

  // 控制柄对称模式
  handlesSymmetryMode = penHandlesSymmetryMode

  // 悬浮高亮状态
  hoveredPathIndex = penHoveredPathIndex
  // 多选状态
  selectedAnchors = penSelectedAnchors
  selectedHandles = penSelectedHandles

  // 使用 Konva 段命中替代手写悬浮检测，无需节流

  // 悬浮预览点状态
  hoverPreviewPoint = penHoverPreviewPoint

  // ESC 后开启新子路径的等待标记（局部信号）
  private subpathBreakPending = { value: false }
  // ESC 后“从上一点继续绘制”为起点的等待标记
  private resumeFromLastPointPending = { value: false }

  // 线条样式状态
  strokeWidthState = penStrokeWidth
  dashPreset = penDashPreset

  // 派生：由 dashPreset 计算 Konva 需要的 dash 数组
  dashArray = penDashArray

  // 派生：是否启用段级 hover 命中
  activeForHover = computed<boolean>(() => {
    const idle = this.dragState.value.mode === 'none' && !this.isDrawing.value
    // 编辑模式下启用；创建模式在空闲（未绘制）时也启用以便插点与高亮
    return (this.mode.value === 'edit' && idle) || (this.mode.value === 'create' && idle)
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

  /** 仅供 store 调用：设置线宽。编辑模式下只影响当前编辑视图；创建模式下同时更新默认样式 */
  public setStrokeWidth(width: number) {
    const clamped = Math.max(1, Math.min(24, Math.floor(Number(width) || 1)))
    this.strokeWidthState.value = clamped
    if (this.mode.value !== 'edit') {
      penDefaultStrokeWidth.value = clamped
    }
  }

  /** 仅供 store 调用：设置虚线预设。编辑模式下仅影响当前；创建模式更新默认 */
  public setDashPreset(preset: DashPreset) {
    const v = preset
    if (v === 'solid' || v === 'dashed' || v === 'dotted') {
      this.dashPreset.value = v
      if (this.mode.value !== 'edit') {
        penDefaultDashPreset.value = v
      }
    }
  }

  // Konva 实例
  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null
  private overlayLayer: Konva.Layer | null = null
  private editingNode: Konva.Path | null = null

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
  private disposeRightPanelEffect?: () => void
  private disposeEditSubModeEffect?: () => void
  private unbindKeyboard?: () => void
  private unsubscribeToolbar?: () => void
  private handleGlobalKeyDown?: (e: KeyboardEvent) => void
  // 防抖标记：避免右侧面板切换时的重复清理导致的响应式循环
  private rightPanelResetScheduled: boolean = false

  // ======== Pen 局部历史（撤销/重做，仅在钢笔模式下生效） ========
  private penHistoryPast: PenSnapshot[] = []
  private penHistoryFuture: PenSnapshot[] = []
  private penHistoryLastHash: string | null = null

  private resetPenHistory() {
    this.penHistoryPast = []
    this.penHistoryFuture = []
    this.penHistoryLastHash = null
    // 建立基线快照（若为空编辑状态也建立一次）
    const base = this.capturePenSnapshot()
    this.penHistoryPast.push(base)
    this.penHistoryLastHash = this.hashPenSnapshot(base)
  }

  private capturePenSnapshot(): PenSnapshot {
    const snapshot: PenSnapshot = {
      points: this.pathPoints.value.map(p => ({
        ...p,
        cp1: p.cp1 ? { ...p.cp1 } : undefined,
        cp2: p.cp2 ? { ...p.cp2 } : undefined,
      })),
      completedPaths: this.completedPaths.value.map(cp => ({
        closed: !!cp.closed,
        points: cp.points.map(p => ({
          ...p,
          cp1: p.cp1 ? { ...p.cp1 } : undefined,
          cp2: p.cp2 ? { ...p.cp2 } : undefined,
        })),
      })),
      closed: !!this.pathClosed.value,
      mode: this.mode.value as ToolMode,
      editSubMode: this.editSubMode.value,
      selectedPointIndex: this.selectedPointIndex.value,
      selectedAnchors: this.selectedAnchors.value.slice(),
      selectedHandles: this.selectedHandles.value.map(h => ({
        index: h.index,
        controlType: h.controlType,
      })),
      isDrawing: !!this.isDrawing.value,
    }
    return snapshot
  }

  private applyPenSnapshot(s: PenSnapshot) {
    this.pathPoints.value = s.points.map(p => ({
      ...p,
      cp1: p.cp1 ? { ...p.cp1 } : undefined,
      cp2: p.cp2 ? { ...p.cp2 } : undefined,
    }))
    this.completedPaths.value = s.completedPaths.map(cp => ({
      closed: !!cp.closed,
      points: cp.points.map(p => ({
        ...p,
        cp1: p.cp1 ? { ...p.cp1 } : undefined,
        cp2: p.cp2 ? { ...p.cp2 } : undefined,
      })),
    }))
    this.pathClosed.value = !!s.closed
    this.mode.value = s.mode
    this.editSubMode.value = s.editSubMode
    this.selectedPointIndex.value = s.selectedPointIndex
    this.selectedAnchors.value = s.selectedAnchors.slice()
    this.selectedHandles.value = s.selectedHandles.map(h => ({
      index: h.index,
      controlType: h.controlType,
    }))
    this.isDrawing.value = !!s.isDrawing
    this.updateVisualization()
  }

  private hashPenSnapshot(s: PenSnapshot) {
    // 轻量哈希：只关心点与闭合/模式等关键字段
    try {
      const key = {
        closed: s.closed,
        mode: s.mode,
        edit: s.editSubMode,
        sel: [
          s.selectedPointIndex,
          s.selectedAnchors,
          s.selectedHandles.map(h => [h.index, h.controlType]),
        ],
        draw: s.isDrawing,
        cps: s.completedPaths.length,
        pts: s.points.map(p => [
          p.type,
          p.x,
          p.y,
          p.cp1 ? [p.cp1.x, p.cp1.y] : null,
          p.cp2 ? [p.cp2.x, p.cp2.y] : null,
        ]),
      }
      return JSON.stringify(key)
    } catch {
      return String(Date.now())
    }
  }

  private historyCommit = (_label?: string) => {
    // 仅需舞台存在即可记录，避免激活状态误判导致历史不记录
    if (!this.stage) return
    const snap = this.capturePenSnapshot()
    const h = this.hashPenSnapshot(snap)
    if (h === this.penHistoryLastHash) return
    this.penHistoryPast.push(snap)
    this.penHistoryFuture = []
    this.penHistoryLastHash = h
    // 可选：调试输出
    // console.debug('[pen-history] commit', label)
  }

  private undoPen = (): boolean => {
    if (this.penHistoryPast.length <= 1) return false
    const current = this.penHistoryPast.pop()!
    this.penHistoryFuture.push(current)
    const target = this.penHistoryPast[this.penHistoryPast.length - 1]
    this.applyPenSnapshot(target)
    this.penHistoryLastHash = this.hashPenSnapshot(target)
    return true
  }

  private redoPen = (): boolean => {
    if (this.penHistoryFuture.length === 0) return false
    const target = this.penHistoryFuture.pop()!
    this.penHistoryPast.push(target)
    this.applyPenSnapshot(target)
    this.penHistoryLastHash = this.hashPenSnapshot(target)
    return true
  }

  // 舞台事件绑定
  private stageEventsBound: boolean = false
  private handleStageMouseDown?: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void
  private handleStageMouseMove?: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void
  private handleStageMouseUp?: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void
  private handleStageContextMenu?: (e: Konva.KonvaEventObject<MouseEvent>) => void
  private handleStageMouseLeave?: () => void

  private handleCanvasReadyEvent = (e: Event) => {
    const ce = e as CustomEvent<{ stage: Konva.Stage; layer: Konva.Layer }>
    if (!ce?.detail) return
    this.handleCanvasReady(ce.detail.stage, ce.detail.layer)
    // 工具激活时再绑定事件
    if (this.state.isActive) {
      this.bindStageEvents()
    }
  }

  private ensureStageBindingOnActivate() {
    if (this.stage && this.layer) {
      this.bindStageEvents()
    }
  }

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
    handlesSymmetryMode: HandlesSymmetryMode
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
    handlesSymmetryMode: HandlesSymmetryMode
  } | null = null

  // 统一调度绘制请求到下一帧
  private requestDraw() {
    requestDraw(this.overlayLayer || this.layer, this.renderCache)
  }

  /** 创建控制器上下文对象 */
  private createContext(): PenContext {
    return {
      // 状态信号
      pathPoints: this.pathPoints,
      completedPaths: this.completedPaths,
      mode: this.mode,
      editSubMode: this.editSubMode,
      selectedPointIndex: this.selectedPointIndex,
      dragState: this.dragState,
      isDrawing: this.isDrawing,
      pathClosed: this.pathClosed,
      hoverPreviewPoint: this.hoverPreviewPoint,
      hoveredPathIndex: this.hoveredPathIndex,
      strokeWidthState: this.strokeWidthState,
      dashPreset: this.dashPreset,
      handlesSymmetryMode: this.handlesSymmetryMode,
      selectedAnchors: this.selectedAnchors,
      selectedHandles: this.selectedHandles,
      subpathBreakPending: this.subpathBreakPending,
      resumeFromLastPointPending: this.resumeFromLastPointPending,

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

      // 对齐辅助线
      showGuideLines: info => {
        if (this.shapes && this.layer && this.stage) {
          viewShowGuideLines(this.shapes, this.layer, this.stage, info)
        }
      },
      clearGuideLines: () => {
        if (this.shapes) viewClearGuideLines(this.shapes)
      },

      // Pen 局部历史
      historyStart: (_label?: string) => {
        // 采用基线+commit策略，start 仅确保已建立基线
        if (!this.penHistoryPast.length) this.resetPenHistory()
      },
      historyCommit: (label?: string) => this.historyCommit(label),
      undoPen: () => this.undoPen(),
      redoPen: () => this.redoPen(),

      // 激活状态
      isPenActive: this.state.isActive,
    }
  }

  override installed() {
    // 注册全局实例，供 store 动作调用
    setPenToolInstance(this)

    // 键盘事件绑定延迟到Canvas准备好之后（在handleCanvasReady中）
    // 用 effect 自动同步线条样式
    this.disposeStyleEffect = effect(() => {
      // 建立依赖关系
      void this.strokeWidthState.value
      void this.dashPreset.value
      this.applyStrokeStyle()
    })

    // 监听编辑子模式变化，重新构建段命中形状（仅在工具激活时）
    this.disposeEditSubModeEffect = effect(() => {
      void this.editSubMode.value // 建立依赖
      // 当editSubMode变化时，需要重新构建段命中形状，因为allowSegmentClick条件改变了
      if (this.state.isActive && this.shapes && this.layer && this.stage) {
        this.rebuildSegmentHitShapes()
        this.updateCursorForEditSubMode() // 同时更新光标
      }
    })
    // 监听右侧面板切换：离开"属性"时，若处于编辑态则退出编辑
    this.disposeRightPanelEffect = effect(() => {
      // 仅追踪 rightPanel 的变化，其他状态读取与写入放到微任务中，避免依赖循环
      const panel = rightPanel.value
      if (panel !== 'properties') {
        if (this.rightPanelResetScheduled) return
        this.rightPanelResetScheduled = true
        Promise.resolve().then(() => {
          this.rightPanelResetScheduled = false
          // 若期间又切回了属性面板，则不再执行
          if (rightPanel.value === 'properties') return

          const isEditingState =
            !!this.editingNode ||
            this.mode.value === 'edit' ||
            this.pathPoints.value.length > 0 ||
            this.isDrawing.value
          if (isEditingState) {
            // 先恢复被隐藏的节点
            if (this.editingNode) {
              try {
                this.editingNode.visible(true)
                const layerOfNode = this.editingNode.getLayer ? this.editingNode.getLayer() : null
                ;(layerOfNode || this.layer)?.draw()
              } finally {
                this.editingNode = null
              }
            }

            // 清理内部编辑状态（在微任务中执行，避免 effect 自身重复触发）
            this.mode.value = 'create'
            this.selectedPointIndex.value = null
            this.clearPathHover()
            this.pathPoints.value = []
            this.pathClosed.value = false
            this.completedPaths.value = []
            this.updateMainPathData()
            this.updateVisualization()
            this.requestDraw()

            // 切回移动工具，触发统一的隐藏/解绑逻辑
            toolbarState.setActiveTool('move')
          }
        })
      }
    })

    // 工具栏订阅
    const currentTool = toolbarState.getActiveTool()
    this.state.isActive = currentTool === 'pen'
    this.update()
    this.unsubscribeToolbar = toolbarState.subscribe((activeTool: LocalToolType) => {
      const nextActive = activeTool === 'pen'
      const prevActive = this.state.isActive
      if (prevActive !== nextActive) {
        this.state.isActive = nextActive
        this.update()
        if (nextActive) {
          // 激活时绑定舞台事件
          this.ensureStageBindingOnActivate()
          if (this.stage) {
            import('@/utils/cursor')
              .then(({ applyCursor }) => {
                applyCursor(this.stage!.container(), 'pen')
                // eslint-disable-next-line no-console
                console.debug('[cursor] pen-tool activate -> pen')
              })
              .catch(() => void 0)
          }

          // 重置钢笔工具的核心状态，确保每次激活都从干净状态开始
          this.mode.value = 'create'
          this.selectedPointIndex.value = null
          this.isDrawing.value = false
          this.pathPoints.value = []
          this.pathClosed.value = false
          this.completedPaths.value = []
          this.editingNode = null

          // 清理路径悬浮和预览状态
          this.clearPathHover()

          // 重新显示钢笔工具的覆盖形状（上一次退出时可能被隐藏）
          if (this.shapes) {
            this.shapes.pathShape.visible(true)
            // 高亮与悬浮高亮在无选择/悬浮时应保持隐藏
            this.shapes.highlightShape.visible(false)
            this.shapes.hoverHighlightShape.visible(false)
            // 预览点与预览线仅在需要时显示，这里确保它们默认隐藏
            this.shapes.hoverPreviewPointShape.visible(false)
            this.shapes.previewLine.visible(false)
            this.shapes.pointGripsGroup.visible(true)
            this.shapes.controlGripsGroup.visible(true)
            this.shapes.segmentHitGroup.visible(true)
            this.shapes.segmentHitGroup.listening(true)
            // 清空高亮数据，避免残留
            this.shapes.highlightShape.data('')
            this.shapes.hoverHighlightShape.data('')
          }
          // 清空悬浮/预览状态，避免残留
          this.hoverPreviewPoint.value = null
          this.hoveredPathIndex.value = null
          // 重置渲染缓存，确保后续更新不使用旧数据
          this.renderCache.lastHighlightData = ''
          this.renderCache.lastHoverHighlightData = ''

          // 更新主路径数据和可视化
          this.updateMainPathData()
          this.updateVisualization()
          // 重置局部历史基线
          this.resetPenHistory()

          // 触发一次可视化同步，按当前状态决定是否展示高亮
          this.updateHighlightPath()
          this.updateHoverHighlightPath()
          this.updateHoverPreviewPoint()
          this.requestDraw()
          // 组件关闭时，重置编辑子模式，避免残留特殊光标
          this.editSubMode.value = 'normal'
        } else {
          // 关闭时解绑舞台事件
          this.unbindStageEvents()
          // 禁用段命中组，避免残留事件继续修改光标
          if (this.shapes) {
            try {
              this.shapes.segmentHitGroup.listening(false)
              this.shapes.segmentHitGroup.visible(false)
              this.shapes.segmentHitGroup.off('mouseenter mousemove mousedown mouseleave')
            } catch {}
          }
          if (this.stage) {
            import('@/utils/cursor')
              .then(({ applyCursor }) => {
                applyCursor(this.stage!.container(), 'default')
                // eslint-disable-next-line no-console
                console.debug('[cursor] pen-tool deactivate -> default')
              })
              .catch(() => void 0)
          }
          // 若有隐藏的编辑目标，恢复显示并清理编辑态
          if (this.editingNode) {
            try {
              this.editingNode.setAttr('penEditingHidden', false)
              this.editingNode.visible(true)
              const layerOfNode = this.editingNode.getLayer ? this.editingNode.getLayer() : null
              ;(layerOfNode || this.layer)?.draw()
            } finally {
              this.editingNode = null
            }
          }
          // 清空内部编辑状态，避免残留显示
          if (this.pathPoints.value.length > 0 || this.completedPaths.value.length > 0) {
            this.pathPoints.value = []
            this.pathClosed.value = false
            this.completedPaths.value = []
            this.updateMainPathData()
            this.requestDraw()
          }
          // 清理辅助线
          if (this.shapes) {
            try {
              viewClearGuideLines(this.shapes)
            } catch (error) {
              console.warn('清理辅助线时出错:', error)
            }
          }
          // 强制隐藏所有钢笔工具的覆盖形状，避免残留
          if (this.shapes) {
            this.shapes.pathShape.visible(false)
            this.shapes.highlightShape.visible(false)
            this.shapes.hoverHighlightShape.visible(false)
            this.shapes.hoverPreviewPointShape.visible(false)
            this.shapes.previewLine.visible(false)
            this.shapes.pointGripsGroup.visible(false)
            this.shapes.controlGripsGroup.visible(false)
            this.shapes.segmentHitGroup.visible(false)
            this.shapes.segmentHitGroup.listening(false)
          }
          if (this.layer) this.layer.draw()
          // 清空局部历史
          this.penHistoryPast = []
          this.penHistoryFuture = []
          this.penHistoryLastHash = null
        }
      }
    })

    // 监听主画布就绪事件
    document.addEventListener('canvas-ready', this.handleCanvasReadyEvent)

    // 属性面板改为使用全局 signal/store，无需事件监听

    // 全局键盘监听：在选择工具下按 Enter 回到钢笔编辑模式
    this.handleGlobalKeyDown = (e: KeyboardEvent) => {
      // 避免在输入框中触发
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      const isEditable = (target as any)?.isContentEditable
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || isEditable) return

      if (e.key !== 'Enter') return

      // 允许在任意右侧面板下通过 Enter 进入钢笔编辑

      // 仅在非钢笔激活时处理（选择工具下）
      if (this.state.isActive) return
      if (!this.layer) return

      const transformer = this.layer.findOne<Konva.Transformer>('Transformer')
      const nodes = transformer ? transformer.nodes() : []
      if (nodes && nodes.length === 1) {
        const node = nodes[0] as Konva.Path
        if (node?.getClassName?.() === 'Path') {
          e.preventDefault()
          this.startEditFromNode(node)
        }
      }
    }
    document.addEventListener('keydown', this.handleGlobalKeyDown)
  }

  override uninstall() {
    setPenToolInstance(null)
    // Konva 实例的销毁现在由 Canvas 组件负责
    // 只需要清理键盘事件监听
    this.unbindKeyboard?.()
    this.disposeStyleEffect?.()
    this.disposeRightPanelEffect?.()
    this.disposeEditSubModeEffect?.()
    this.unbindStageEvents()
    if (this.unsubscribeToolbar) this.unsubscribeToolbar()
    document.removeEventListener('canvas-ready', this.handleCanvasReadyEvent)
    // 属性面板改为使用全局 signal/store，无需事件解除
    if (this.handleGlobalKeyDown) document.removeEventListener('keydown', this.handleGlobalKeyDown)
    // 若有隐藏的编辑目标，组件卸载时确保恢复
    if (this.editingNode) {
      try {
        this.editingNode.setAttr('penEditingHidden', false)
        this.editingNode.visible(true)
        if (this.layer) this.layer.draw()
      } finally {
        this.editingNode = null
      }
    }
  }

  // 事件总线命令已移除；属性面板通过 store 的 action 调用

  /** 画布就绪回调 - 接收来自 Canvas 组件的 Konva 实例 */
  handleCanvasReady = (stage: Konva.Stage, layer: Konva.Layer) => {
    this.stage = stage
    this.layer = layer
    // 优先把钢笔覆盖物挂载到 guides-layer，保证始终在最上层
    const maybeGuides = this.stage?.findOne<Konva.Layer>('#guides-layer') || null
    this.overlayLayer = (maybeGuides as Konva.Layer) || this.layer

    // 初始化所有绘制形状
    const style: PenViewStyle = {
      strokeColor: this.props.strokeColor || '#000000',
      strokeWidth: this.strokeWidthState.value,
      dashArray: this.dashArray.value,
    }
    this.shapes = initializeShapes(this.overlayLayer, style)
    this.bindHoverPreviewPointClick()

    // 现在可以安全地绑定键盘事件了（shapes已初始化）
    this.unbindKeyboard = bindKeyboardEvents(this.createContext())

    // 初始渲染一次
    this.updateMainPathData()
    this.rebuildSegmentHitShapes()
    ;(this.overlayLayer || layer).draw()

    // 如果钢笔工具已处于激活状态，且此时 stage 刚就绪，则立即应用光标
    if (this.state.isActive && this.stage) {
      import('@/utils/cursor')
        .then(({ applyCursor }) => {
          applyCursor(this.stage!.container(), 'pen')
          // eslint-disable-next-line no-console
          console.log('[cursor] pen-tool canvas-ready -> pen')
        })
        .catch(() => void 0)
    }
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
    this.drawStartTime = performance.now()
    this.moveCount = 0
    handleCanvasMouseDown(this.createContext(), _pos, evt)
  }

  /** 处理来自画布的鼠标移动事件 */
  handleCanvasMouseMove = (_pos: { x: number; y: number }, evt: MouseEvent) => {
    this.moveCount++
    handleCanvasMouseMove(this.createContext(), _pos, evt)
  }

  /** 处理来自画布的鼠标释放事件 */
  handleCanvasMouseUp = (_pos: { x: number; y: number }, evt: MouseEvent) => {
    if (this.drawStartTime) {
      const duration = performance.now() - this.drawStartTime
      recordPerf('interaction.draw', duration, { tool: 'pen', moved_points: this.moveCount })
      this.drawStartTime = undefined
    }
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

  /** 绑定舞台事件到钢笔逻辑 */
  private bindStageEvents() {
    if (!this.stage || this.stageEventsBound) return
    // 仅在激活时绑定
    if (!this.state.isActive) return

    this.handleStageMouseDown = e => {
      // 统一转为坐标与原生事件
      const pos = this.stage!.getPointerPosition()
      if (pos) {
        const nativeEvt = e.evt as unknown as MouseEvent
        nativeEvt.preventDefault?.()
        this.handleCanvasMouseDown(pos, nativeEvt)
      }
    }
    this.handleStageMouseMove = e => {
      const pos = this.stage!.getPointerPosition()
      if (pos) {
        const nativeEvt = e.evt as unknown as MouseEvent
        this.handleCanvasMouseMove(pos, nativeEvt)
      }
    }
    this.handleStageMouseUp = e => {
      const pos = this.stage!.getPointerPosition()
      if (pos) {
        const nativeEvt = e.evt as unknown as MouseEvent
        this.handleCanvasMouseUp(pos, nativeEvt)
      }
    }
    this.handleStageContextMenu = e => {
      const pos = this.stage!.getPointerPosition()
      if (pos) {
        const nativeEvt = e.evt as MouseEvent
        this.handleCanvasContextMenu(pos, nativeEvt)
      }
    }
    this.handleStageMouseLeave = () => {
      this.handleCanvasMouseLeave()
    }

    this.stage.on('mousedown touchstart', this.handleStageMouseDown)
    this.stage.on('mousemove touchmove', this.handleStageMouseMove)
    this.stage.on('mouseup touchend', this.handleStageMouseUp)
    this.stage.on('contextmenu', this.handleStageContextMenu)
    this.stage.on('mouseleave', this.handleStageMouseLeave)

    this.stageEventsBound = true
  }

  /** 解绑舞台事件 */
  private unbindStageEvents() {
    if (!this.stage || !this.stageEventsBound) return
    if (this.handleStageMouseDown) this.stage.off('mousedown touchstart', this.handleStageMouseDown)
    if (this.handleStageMouseMove) this.stage.off('mousemove touchmove', this.handleStageMouseMove)
    if (this.handleStageMouseUp) this.stage.off('mouseup touchend', this.handleStageMouseUp)
    if (this.handleStageContextMenu) this.stage.off('contextmenu', this.handleStageContextMenu)
    if (this.handleStageMouseLeave) this.stage.off('mouseleave', this.handleStageMouseLeave)
    this.stageEventsBound = false
  }

  // 预览线

  // 路径悬浮检测

  /** 在指定位置添加新的点 */
  private addPointAtPosition(previewPoint: HoverPreviewPoint) {
    const { pathIndex, segmentIndex, x, y, t } = previewPoint

    if (pathIndex === -1) {
      // 在当前编辑路径中添加点
      const currentPoints = [...this.pathPoints.value]
      const isClosingSegment =
        segmentIndex === currentPoints.length - 1 &&
        this.pathClosed.value &&
        currentPoints.length > 2
      const { newPoints } = splitCurveSegment(
        currentPoints,
        segmentIndex,
        x,
        y,
        t,
        isClosingSegment
      )

      this.pathPoints.value = newPoints

      // 选中新添加的点
      this.selectedPointIndex.value = segmentIndex + 1
    } else {
      // 在已完成路径中添加点
      const completedPaths = [...this.completedPaths.value]
      const targetPath = completedPaths[pathIndex]
      const isClosingSegment =
        segmentIndex === targetPath.points.length - 1 &&
        targetPath.closed &&
        targetPath.points.length > 2
      const { newPoints } = splitCurveSegment(
        targetPath.points,
        segmentIndex,
        x,
        y,
        t,
        isClosingSegment
      )

      completedPaths[pathIndex] = {
        ...targetPath,
        points: newPoints,
      }

      this.completedPaths.value = completedPaths

      // 进入编辑模式并选中新添加的点
      this.mode.value = 'edit'
      this.selectedPointIndex.value = segmentIndex + 1

      // 在切换到该子路径为当前编辑路径前，先保存原当前路径到已完成集合
      if (this.pathPoints.value.length > 0) {
        completedPaths.push({
          points: this.pathPoints.value.map(p => ({ ...p })),
          closed: this.pathClosed.value,
        })
      }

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

    // 若路径发生切换，清理预览点以避免跨路径错位
    if (hoverInfo && currentHover && hoverInfo.pathIndex !== currentHover.pathIndex) {
      this.hoverPreviewPoint.value = null
    }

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
      const set = new Set(this.selectedAnchors.value)
      if (set.has(index)) set.delete(index)
      else set.add(index)
      this.selectedAnchors.value = Array.from(set)
    } else {
      this.selectedPointIndex.value = index
      this.selectedAnchors.value = [index]
      this.selectedHandles.value = []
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
    // 若没有有效的 hoveredPathIndex，或预览点属于不同路径，则隐藏
    const hp = this.hoverPreviewPoint.value
    const hv = this.hoveredPathIndex.value
    // 显示规则：
    // - 只要存在 hp（包括创建模式下 pathIndex:-1 的尖端预览），就显示；
    // - 仅当 hp 属于某条路径且与当前 hoveredPathIndex 冲突时隐藏
    if (!hp) {
      this.shapes.hoverPreviewPointShape.visible(false)
      this.requestDraw()
      return
    }
    if (hp.pathIndex !== -1 && hv && hp.pathIndex !== hv.pathIndex) {
      this.shapes.hoverPreviewPointShape.visible(false)
      this.requestDraw()
      return
    }
    updateHoverPreviewPoint(this.shapes, hp, this.mode.value, this.editSubMode.value)
    this.requestDraw()
  }

  // 预览点点击：在中点添加点
  private bindHoverPreviewPointClick() {
    if (!this.shapes) return
    // 确保不重复绑定
    this.shapes.hoverPreviewPointShape.off('mousedown click touchstart')
    const handler = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      e.cancelBubble = true
      e.evt?.preventDefault?.()
      if (!this.hoverPreviewPoint.value) return
      // 仅在编辑模式且加点模式下生效
      if (this.mode.value !== 'edit' || this.editSubMode.value !== 'add-point') return

      // 根据 suika 实现：直接添加锚点，预览点消失，新锚点被选中（蓝色填充）
      this.addPointAtPosition(this.hoverPreviewPoint.value)
    }
    this.shapes.hoverPreviewPointShape.on('mousedown', handler)
    this.shapes.hoverPreviewPointShape.on('touchstart', handler)
    this.shapes.hoverPreviewPointShape.on('click', handler)
  }

  // 段拖拽开始
  private startSegmentDrag(info: {
    pathIndex: number
    segmentIndex: number
    x: number
    y: number
  }) {
    // 若来自已完成路径，将其切换为当前编辑路径
    if (info.pathIndex >= 0) {
      const cps = [...this.completedPaths.value]
      const target = cps[info.pathIndex]
      if (target) {
        this.mode.value = 'edit'
        // 在切换前，将当前编辑路径保存到已完成集合
        if (this.pathPoints.value.length > 0) {
          cps.push({
            points: this.pathPoints.value.map(p => ({ ...p })),
            closed: this.pathClosed.value,
          })
        }
        this.pathPoints.value = [...target.points]
        // 保持闭合状态
        this.pathClosed.value = target.closed
        // 从已完成集合移除该路径
        cps.splice(info.pathIndex, 1)
        this.completedPaths.value = cps
        // 清空选择与悬浮，避免跨路径索引错乱
        this.selectedPointIndex.value = null
        this.selectedAnchors.value = []
        this.selectedHandles.value = []
        this.hoverPreviewPoint.value = null
        this.hoveredPathIndex.value = null
        // 立即刷新可视化并重建命中段
        this.updateVisualization()
      }
    }

    // 以当前指针在图层坐标中的位置作为拖拽起点，避免首次“跳动”
    let startPos = { x: info.x, y: info.y }
    const stagePos = this.stage?.getPointerPosition()
    if (stagePos && this.layer) {
      const local = this.layer.getAbsoluteTransform().copy().invert().point(stagePos)
      startPos = { x: local.x, y: local.y }
    }

    // 拖拽开始时隐藏中点预览，避免视觉错位
    this.hoverPreviewPoint.value = null
    this.updateHoverPreviewPoint()

    this.dragState.value = {
      mode: 'segment',
      pathIndex: info.pathIndex,
      segmentIndex: info.segmentIndex,
      startPos,
    }
  }

  private startBendDrag(info: {
    pathIndex: number
    segmentIndex: number
    x: number
    y: number
    t?: number
  }) {
    if (info.pathIndex >= 0) {
      const cps = [...this.completedPaths.value]
      const target = cps[info.pathIndex]
      if (target) {
        this.mode.value = 'edit'
        // 在切换前，将当前编辑路径保存到已完成集合
        if (this.pathPoints.value.length > 0) {
          cps.push({
            points: this.pathPoints.value.map(p => ({ ...p })),
            closed: this.pathClosed.value,
          })
        }
        this.pathPoints.value = [...target.points]
        this.pathClosed.value = target.closed
        cps.splice(info.pathIndex, 1)
        this.completedPaths.value = cps
        // 清空选择与悬浮，避免跨路径索引错乱
        this.selectedPointIndex.value = null
        this.selectedAnchors.value = []
        this.selectedHandles.value = []
        this.hoverPreviewPoint.value = null
        this.hoveredPathIndex.value = null
        // 立即刷新可视化并重建命中段
        this.updateVisualization()
      }
    }

    let startPos = { x: info.x, y: info.y }
    const stagePos = this.stage?.getPointerPosition()
    if (stagePos && this.layer) {
      const local = this.layer.getAbsoluteTransform().copy().invert().point(stagePos)
      startPos = { x: local.x, y: local.y }
    }

    // 拖拽开始时隐藏中点预览，避免视觉错位
    this.hoverPreviewPoint.value = null
    this.updateHoverPreviewPoint()

    this.dragState.value = {
      mode: 'bend',
      pathIndex: info.pathIndex,
      segmentIndex: info.segmentIndex,
      startPos,
      t: info.t ?? 0.5,
    }
  }

  private startPointDrag(pointIndex: number, pos: { x: number; y: number }) {
    const isMulti =
      this.selectedAnchors.value.includes(pointIndex) &&
      (this.selectedAnchors.value.length > 1 || this.selectedHandles.value.length > 0)
    if (isMulti) {
      this.dragState.value = {
        mode: 'multi',
        startPos: pos,
        multiAnchorsIndices: this.selectedAnchors.value.slice(),
        multiHandles: this.selectedHandles.value.slice(),
      }
    } else {
      this.dragState.value = {
        mode: 'point',
        pointIndex,
        startPos: pos,
      }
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
    symmetryMode: HandlesSymmetryMode = 'independent',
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
    this.updatePointGrips()
    this.updateControlGrips()
    this.updateHighlightPath()
    this.updateHoverHighlightPath()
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
        // 若跨路径切换，先清掉旧的预览点，避免显示错位
        const prev = this.hoveredPathIndex.value
        if (!prev || prev.pathIndex !== info.pathIndex) {
          this.hoverPreviewPoint.value = {
            x: info.x,
            y: info.y,
            pathIndex: info.pathIndex,
            segmentIndex: info.segmentIndex,
            t: info.t,
          }
        }
        this.setPathHover({ pathIndex: info.pathIndex, segmentIndex: info.segmentIndex })
      },
      onSegmentClick: (info: SegmentClickInfo) => {
        // 创建模式空闲时，段点击不触发拖拽，避免误打断闭合或串连老路径
        const idle = this.dragState.value.mode === 'none' && !this.isDrawing.value
        if (this.mode.value === 'create' && idle) return

        // bend模式或Cmd/Ctrl 拖拽段：进入 Bend；否则移动整段
        if (this.editSubMode.value === 'bend' || (info as any).modifiers?.cmd) {
          this.startBendDrag(info as any)
        } else {
          this.startSegmentDrag(info)
        }
      },
      clearPathHover: () => this.clearPathHover(),
      allowSegmentClick: this.mode.value !== 'create' && this.editSubMode.value !== 'add-point',
    })

    this.requestDraw()
  }

  /** 刷新锚点可视化（抓手） */
  private updatePointGrips() {
    if (!this.shapes) return
    updatePointGrips(
      this.shapes,
      this.completedPaths.value,
      this.pathPoints.value,
      this.selectedPointIndex.value,
      this.selectedAnchors.value,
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
        this.historyCommit('pen-point-drag-end')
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
      this.completedPaths.value,
      this.pathPoints.value,
      this.selectedPointIndex.value,
      this.selectedAnchors.value,
      this.selectedHandles.value,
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
        if (this.dragState.value.mode === 'multi') return
        this.updateControlPosition(index, controlType, pos, symmetryMode, modifierKeys)
      }
    )
  }

  // 工具栏操作

  /** 新建路径（保存当前、重置状态、进入创建） */
  newPath() {
    controllerNewPath(this.createContext())
    this.historyCommit('pen-new-path')
  }

  /** 切换创建/编辑模式 */
  toggleMode() {
    controllerToggleMode(this.createContext())
  }

  /** 更新编辑子模式的光标样式 */
  updateCursorForEditSubMode() {
    if (!this.stage) return

    try {
      import('@/utils/cursor')
        .then(({ applyCursor }) => {
          const container = this.stage!.container()
          if (this.mode.value === 'edit') {
            switch (this.editSubMode.value) {
              case 'add-point':
                applyCursor(container, 'pen-anchor-add')
                break
              case 'bend':
                applyCursor(container, 'crosshair') // 使用十字光标表示bend模式
                break
              default:
                applyCursor(container, 'pen')
                break
            }
          }
        })
        .catch(() => {
          // ignore cursor error
        })
    } catch {
      // ignore cursor error
    }
  }

  /** 清空所有路径与状态 */
  clearPath() {
    // 若处于编辑状态，删除正在编辑的节点，避免刷新后复活
    try {
      if (this.editingNode) {
        const nodeId = this.editingNode.id()
        if (elements.value.some(el => el.id === nodeId)) {
          deleteElement(nodeId)
        }
        try {
          this.editingNode.destroy()
          this.layer?.draw()
        } catch {}
        this.editingNode = null
        // 清除后恢复默认样式，避免影响后续新建
        this.strokeWidthState.value = penDefaultStrokeWidth.value
        this.dashPreset.value = penDefaultDashPreset.value
      }
    } catch {}
    controllerClearPath(this.createContext())
    this.historyCommit('pen-clear-path')
  }

  /** 设置选中点或指定点的控制柄对称模式；无选中则更新全局默认 */
  private applyPointHandlesSymmetryMode(mode: HandlesSymmetryMode, pointIndex?: number) {
    const idx = typeof pointIndex === 'number' ? pointIndex : this.selectedPointIndex.value
    if (idx == null || idx < 0 || idx >= this.pathPoints.value.length) {
      this.handlesSymmetryMode.value = mode
      return
    }
    const points = this.pathPoints.value
    const updated = [...points]
    const anchor = updated[idx]
    updated[idx] = {
      ...anchor,
      handlesSymmetryMode: mode,
    }
    this.pathPoints.value = updated
    this.updateVisualization()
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
    this.historyCommit('pen-toggle-close')
  }

  // SVG 路径生成

  /** 导出所有路径的 SVG path 字符串 */
  exportSVGPaths(): string[] {
    return exportSVGPaths(this.completedPaths.value, this.pathPoints.value, this.pathClosed.value)
  }

  /** 提供给外部：载入路径进入编辑模式 */
  loadForEditing(points: PathPoint[], closed: boolean) {
    // 清空已完成路径，避免与当前编辑路径重复显示
    this.completedPaths.value = []

    // 将外部提供的点作为当前路径，并进入编辑模式
    this.pathPoints.value = [...points]
    this.pathClosed.value = !!closed
    this.mode.value = 'edit'
    this.selectedPointIndex.value = null
    this.isDrawing.value = false

    // 进入编辑模式时清除悬浮与预览，避免残留上一次的预览点/线
    this.hoverPreviewPoint.value = null
    this.hoveredPathIndex.value = null
    if (this.shapes) {
      this.shapes.hoverPreviewPointShape.visible(false)
      this.shapes.previewLine.visible(false)
    }

    // 先更新主路径数据，确保清除已完成路径的显示
    this.updateMainPathData()
    this.updateHighlightPath()
    this.updateVisualization()

    // 载入后以当前状态作为历史基线，避免第一次撤销清空并导致原节点仍隐藏
    this.resetPenHistory()
  }

  /** 载入复合路径（多子路径）进入编辑模式 */
  loadCompoundForEditing(items: CompletedPath[]) {
    const normalized: CompletedPath[] = items.map(cp => ({
      points: cp.points.map(p => ({ ...p })),
      closed: !!cp.closed,
    }))

    if (normalized.length > 0) {
      const active = normalized[0]
      const rest = normalized.slice(1)
      this.pathPoints.value = active.points.map(p => ({ ...p }))
      this.pathClosed.value = !!active.closed
      this.completedPaths.value = rest
    } else {
      this.pathPoints.value = []
      this.pathClosed.value = false
      this.completedPaths.value = []
    }

    this.mode.value = 'edit'
    this.selectedPointIndex.value = null
    this.isDrawing.value = false

    this.hoverPreviewPoint.value = null
    this.hoveredPathIndex.value = null
    if (this.shapes) {
      this.shapes.hoverPreviewPointShape.visible(false)
      this.shapes.previewLine.visible(false)
    }

    this.updateMainPathData()
    this.updateHighlightPath()
    this.updateVisualization()

    // 载入后以当前状态作为历史基线
    this.resetPenHistory()
  }

  /** 对外：通过节点ID进入现有路径的编辑模式 */
  public startEditFromNodeById(nodeId: string) {
    if (!this.layer) return
    const node = this.layer.findOne<Konva.Path>(`#${nodeId}`)
    if (node && node.getClassName && node.getClassName() === 'Path') {
      this.startEditFromNode(node)
    }
  }

  /** 对外：通过已选 Path 节点进入编辑模式（隐藏原节点并载入点集） */
  public startEditFromNode(node: Konva.Path) {
    // 切换到钢笔工具，确保事件绑定与覆盖形状可见
    toolbarState.setActiveTool('pen')

    // 切换到属性面板，避免面板监听逻辑干扰编辑状态
    setRightPanel('properties')

    const compound = (node as any).attrs?.penCompletedPaths as CompletedPath[] | undefined
    const rawPoints = (node as any).attrs?.penPoints as PathPoint[] | undefined
    const penClosed = !!(node as any).attrs?.penClosed
    const hasCompound = Array.isArray(compound) && compound.length > 0
    const hasSingle = Array.isArray(rawPoints) && rawPoints.length > 0

    // 优先：从当前节点 data() 解析，保证与渲染一致；失败再回退到元数据
    let parsed: CompletedPath[] | null = null
    try {
      const d = String((node as any).data?.() || '')
      if (d && d.trim()) {
        const cps = convertPathDataToPenModel(d)
        if (Array.isArray(cps) && cps.length > 0) parsed = cps
      }
    } catch {
      // ignore parse failures and fallback to metadata
    }

    if (!parsed && !hasCompound && !hasSingle) {
      return
    }

    // 标记为编辑现有节点并隐藏原节点
    this.editingNode = node
    node.setAttr('penEditingHidden', true)
    node.visible(false)
    const layerOfNode = node.getLayer ? node.getLayer() : null
    ;(layerOfNode || this.layer)?.draw()

    // 将创建模式的默认样式保存，避免编辑模式的变更影响到后续新建
    // 并将当前节点的样式应用到编辑视图，确保“每条路径有独立样式”
    try {
      const nodeStrokeWidth = (node as any).strokeWidth?.() ?? undefined
      if (typeof nodeStrokeWidth === 'number' && Number.isFinite(nodeStrokeWidth)) {
        this.strokeWidthState.value = nodeStrokeWidth
      } else {
        // 若节点没有定义，则沿用默认
        this.strokeWidthState.value = penDefaultStrokeWidth.value
      }
      // dash 仅依据节点的 dash 数组做简单判定
      const ndash: number[] | undefined = (node as any).dash?.()
      if (Array.isArray(ndash) && ndash.length > 0) {
        this.dashPreset.value = ndash.length === 2 && ndash[0] >= 6 ? 'dashed' : 'dotted'
      } else {
        this.dashPreset.value = penDefaultDashPreset.value
      }
    } catch {
      this.strokeWidthState.value = penDefaultStrokeWidth.value
      this.dashPreset.value = penDefaultDashPreset.value
    }

    // 使用相对图层的变换矩阵（节点→图层），避免叠加舞台缩放
    // 将节点的"绝对坐标"转换为图层局部坐标：layer^-1 * nodeAbs
    const adjustedTransform = this.layer
      ? this.layer.getAbsoluteTransform().copy().invert().multiply(node.getAbsoluteTransform())
      : node.getTransform()

    if (hasCompound && compound) {
      const adjustedCompound = compound.map(cp => ({
        points: transformPathPoints(cp.points, adjustedTransform),
        closed: !!cp.closed,
      }))
      this.loadCompoundForEditing(adjustedCompound)
    } else if (hasSingle && rawPoints) {
      const adjustedPoints = transformPathPoints(rawPoints, adjustedTransform)
      this.loadForEditing(adjustedPoints, penClosed)
    }

    // 取消当前选择（避免 Transformer 干扰）
    if (this.layer) {
      const transformer = this.layer.findOne<Konva.Transformer>('Transformer')
      if (transformer) {
        transformer.nodes([])
        this.layer.draw()
      }
    }
  }

  /** 公开：设置选中点或指定点的控制柄对称模式（供 store/属性面板调用） */
  public setPointHandlesSymmetryMode(mode: HandlesSymmetryMode, pointIndex?: number) {
    this.applyPointHandlesSymmetryMode(mode, pointIndex)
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
      handlesSymmetryMode: this.handlesSymmetryMode.value,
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
      handlesSymmetryMode: snapshot.handlesSymmetryMode,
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
        last.dashPreset !== next.dashPreset ||
        last.handlesSymmetryMode !== next.handlesSymmetryMode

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
  private async emitPathFinished(closed: boolean) {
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

    try {
      // ✅ 编辑已有节点：就地更新，不创建新节点
      if (this.editingNode && this.layer) {
        // 将“图层坐标”转换为“节点局部坐标”，避免拖拽/缩放/舞台变换引发的偏移
        const layerAbs = this.layer.getAbsoluteTransform().copy()
        const nodeAbs = this.editingNode.getAbsoluteTransform().copy()
        const layerToNode = nodeAbs.copy().invert().multiply(layerAbs)

        const relativePoints = payload.points.map(p => {
          const rp = layerToNode.point({ x: p.x, y: p.y })
          const cp1 = p.cp1 ? layerToNode.point({ x: p.cp1.x, y: p.cp1.y }) : undefined
          const cp2 = p.cp2 ? layerToNode.point({ x: p.cp2.x, y: p.cp2.y }) : undefined
          return { ...p, x: rp.x, y: rp.y, cp1, cp2 }
        })
        const updatedPathData = generateSVGPathFromPoints(relativePoints, payload.closed)

        this.editingNode.data(updatedPathData)
        this.editingNode.setAttrs({
          penPoints: relativePoints,
          penClosed: payload.closed,
          // 保留原有填充/渐变，不强制重置 fill；仅同步描边相关样式
          stroke: this.props.strokeColor || this.editingNode.stroke() || '#000000',
          strokeWidth: this.strokeWidthState.value,
          dash: this.dashArray.value,
        })

        // 更新 elements 状态中的路径数据，确保历史记录能正确恢复
        const { updateElement, elements } = await import('@/store/shapesState')
        const existingElement = elements.value.find(el => el.id === this.editingNode!.id())
        if (existingElement) {
          // 判断是否为复合路径（根据节点上是否存有 penCompletedPaths）
          const originalCompound = (this.editingNode as any).attrs?.penCompletedPaths as
            | CompletedPath[]
            | undefined

          if (Array.isArray(originalCompound) && originalCompound.length > 0) {
            // 将当前视图状态（completedPaths + 当前路径）转换回节点局部
            const compoundSubpaths: CompletedPath[] =
              this.completedPaths.value.length > 0
                ? this.completedPaths.value.map(cp => ({ points: cp.points, closed: cp.closed }))
                : [{ points: payload.points, closed: payload.closed }]

            const relativeCompound = compoundSubpaths.map(cp => ({
              points: cp.points.map(p => {
                const rp = layerToNode.point({ x: p.x, y: p.y })
                const rcp1 = p.cp1 ? layerToNode.point({ x: p.cp1.x, y: p.cp1.y }) : undefined
                const rcp2 = p.cp2 ? layerToNode.point({ x: p.cp2.x, y: p.cp2.y }) : undefined
                return { ...p, x: rp.x, y: rp.y, cp1: rcp1, cp2: rcp2 }
              }),
              closed: !!cp.closed,
            }))

            const updatedData = relativeCompound
              .map(cp => generateSVGPathFromPoints(cp.points, cp.closed))
              .filter(Boolean)
              .join(' ')

            this.editingNode.data(updatedData)
            this.editingNode.setAttrs({ penCompletedPaths: relativeCompound })

            updateElement(this.editingNode!.id(), {
              attrs: {
                ...existingElement.attrs,
                d: updatedData,
                stroke: this.props.strokeColor || '#000000',
                strokeWidth: this.strokeWidthState.value,
              },
              metadata: {
                ...existingElement.metadata,
                penCompletedPaths: JSON.stringify(relativeCompound),
              },
            })
          } else {
            // 单路径写回（保持原逻辑）
            updateElement(this.editingNode!.id(), {
              attrs: {
                ...existingElement.attrs,
                d: updatedPathData,
                stroke: this.props.strokeColor || '#000000',
                strokeWidth: this.strokeWidthState.value,
              },
              metadata: {
                ...existingElement.metadata,
                penPoints: JSON.stringify(relativePoints),
                penClosed: payload.closed.toString(),
              },
            })
          }
          // console.warn only
        } else {
          console.warn('🖊️ 钢笔工具：未找到要更新的元素:', this.editingNode!.id())
        }
        this.editingNode.setAttr('penEditingHidden', false)
        this.editingNode.visible(true)
        this.layer.draw()

        toolbarState.setActiveTool('move')
        document.dispatchEvent(
          new CustomEvent('external-select', {
            detail: { nodeId: this.editingNode.id() },
          })
        )

        // 🔄 统一让 Canvas 刷新图层面板（含背景分组）
        document.dispatchEvent(new Event('undatelayer'))
        requestAnimationFrame(() => document.dispatchEvent(new Event('undatelayer')))

        // 清理编辑态
        this.mode.value = 'create'
        this.selectedPointIndex.value = null
        this.clearPathHover()
        this.pathPoints.value = []
        this.pathClosed.value = false
        this.completedPaths.value = []
        this.updateMainPathData()
        this.updateVisualization()
        this.requestDraw()

        // 退出编辑后，将样式恢复为默认，避免影响后续新建
        try {
          this.strokeWidthState.value = penDefaultStrokeWidth.value
          this.dashPreset.value = penDefaultDashPreset.value
        } catch {}

        // 添加历史记录：钢笔路径编辑完成
        addHistoryItem(`编辑钢笔路径${payload.closed ? '(闭合)' : '(开放)'}`)
        this.editingNode = null
        return
      }

      // ✅ 新建路径
      const lastCompleted =
        this.completedPaths.value.length > 0
          ? this.completedPaths.value.map(cp => ({ points: cp.points, closed: cp.closed }))
          : [{ points: this.pathPoints.value, closed: payload.closed }]

      // --- 规范化坐标：将路径平移到自身包围盒左上角，使 transform.x/y 表示实际位置 ---
      const allPoints = lastCompleted.flatMap(cp => cp.points)
      const getMinOfPoint = (p: any, axis: 'x' | 'y') =>
        Math.min(p[axis], p.cp1 ? p.cp1[axis] : p[axis], p.cp2 ? p.cp2[axis] : p[axis])
      const minX = allPoints.length ? Math.min(...allPoints.map(p => getMinOfPoint(p, 'x'))) : 0
      const minY = allPoints.length ? Math.min(...allPoints.map(p => getMinOfPoint(p, 'y'))) : 0

      const normalizedCompleted = lastCompleted.map(cp => ({
        closed: cp.closed,
        points: cp.points.map(p => ({
          ...p,
          x: p.x - minX,
          y: p.y - minY,
          cp1: p.cp1 ? { x: p.cp1.x - minX, y: p.cp1.y - minY } : undefined,
          cp2: p.cp2 ? { x: p.cp2.x - minX, y: p.cp2.y - minY } : undefined,
        })),
      }))

      const lastPathData = normalizedCompleted
        .map(cp => generateSVGPathFromPoints(cp.points, cp.closed))
        .filter(Boolean)
        .join(' ')

      if (lastPathData && this.layer) {
        // 先从内部预览移除刚完成的那条，避免与真正的 Path 叠加
        if (lastCompleted) {
          this.completedPaths.value = this.completedPaths.value.slice(0, -1)
        }
        this.pathPoints.value = []
        this.pathClosed.value = false
        this.updateMainPathData()
        this.requestDraw()

        // 不再直接创建 Konva 节点，而是通过 Canvas 的 reconcile 方法来管理
        // 这样可以确保历史记录能正确恢复
        const pathId = `path_${Date.now()}`
        // console.warn only

        // 将路径添加到 elements 状态中，确保历史记录能正确恢复
        const isCompound = lastCompleted.length > 1
        const pathElement = {
          id: pathId,
          type: 'path' as const,
          name: pathId,
          attrs: {
            id: pathId,
            name: pathId,
            x: minX,
            y: minY,
            width: 60,
            height: 52,
            // 不覆盖填充/渐变；让 Canvas 根据 attrs.gradient* 决定
            stroke: this.props.strokeColor || '#000000',
            strokeWidth: this.strokeWidthState.value,
            d: lastPathData,
          },
          className: 'path',
          style: {
            opacity: 1,
          },
          transform: {
            x: minX,
            y: minY,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
          },
          layerId: 'default-layer',
          locked: false,
          visible: true,
          children: [],
          metadata: (isCompound
            ? {
                penCompletedPaths: JSON.stringify(
                  normalizedCompleted.map(cp => ({ points: cp.points, closed: cp.closed }))
                ),
              }
            : {
                penPoints: JSON.stringify(normalizedCompleted[0]?.points ?? this.pathPoints.value),
                penClosed: payload.closed.toString(),
              }) as Record<string, string>,
        }

        // console.warn only
        addElement(pathElement)

        // 验证元素是否成功添加到 elements 状态
        await import('@/store/shapesState')
        // console.warn only

        // 注意：现在路径通过 elements 状态管理，双击编辑功能将在 Canvas 的 reconcile 方法中处理
        // 这样可以确保历史记录能正确恢复

        // 🔄 统一让 Canvas 刷新图层面板（含背景分组）
        document.dispatchEvent(new Event('undatelayer'))
        requestAnimationFrame(() => document.dispatchEvent(new Event('undatelayer')))

        // 切到选择工具并选择新节点（保持你原有流程）
        toolbarState.setActiveTool('move')
        // 通知 Canvas 选择该节点（统一由 Canvas 管理 Transformer 与选择状态）
        const selectEvent = new CustomEvent('external-select', { detail: { nodeId: pathId } })
        document.dispatchEvent(selectEvent)

        // 注意：Transformer 选择现在由 Canvas 的 reconcile 方法统一管理
        // 这样可以确保历史记录能正确恢复

        // 通知 Canvas 更新选择状态（让侧边面板等联动）
        const selEvent = new CustomEvent('selection-changed', {
          detail: {
            selectedShapes: [{ id: pathId, type: 'path' }],
            canPerformBoolean: false,
            selectedShapeCount: 1,
          },
        })
        document.dispatchEvent(selEvent)

        // 切换到选择工具
        toolbarState.setActiveTool('move')
        // 添加历史记录：钢笔图形创建成功
        addHistoryItem(`创建钢笔路径${closed ? '(闭合)' : '(开放)'}`)

        // 清理已在上方完成（仅移除刚完成的那条 + 清空当前 points）
      }
    } catch {
      // 忽略可选化失败
    }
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
  handlePropertyPanelHandlesSymmetryModeChange = (mode: HandlesSymmetryMode) => {
    // 优先作用于当前选中点；若无选中，则更新全局默认模式
    this.setPointHandlesSymmetryMode(mode)
  }
  handleClick = () => {
    const newTool: LocalToolType = this.state.isActive ? null : 'pen'
    toolbarState.setActiveTool(newTool)
    const event = new CustomEvent('tool-changed', {
      detail: { tool: newTool },
      bubbles: true,
    })
    document.dispatchEvent(event)
  }

  override render() {
    const { isActive } = this.state
    return (
      <div className="pen-tool-container">
        <div className={`pen-tool ${isActive ? 'active' : ''}`} onClick={this.handleClick}>
          <svg
            className="icon"
            viewBox="0 0 117 117"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M74.3129 11.7868L66.7224 25.6406C61.9774 34.3008 54.2577 40.9505 44.9903 44.3605L27.6026 50.7584L24.2536 78.3109L49.9652 52.5993L56.3881 59.0222L30.6774 84.7329L58.2185 81.3836L64.6569 63.7438C67.9923 54.6058 74.4773 46.9568 82.9466 42.1714L96.8079 34.3395L101.276 42.2478L87.415 50.0797C80.8277 53.8016 75.7838 59.7508 73.1896 66.8582L64.8422 89.7283L12.9485 96.0392L19.2555 44.151L41.8536 35.8359C49.0616 33.1837 55.0658 28.0117 58.7564 21.276L66.3469 7.4222L74.3129 11.7868Z"
              fill="currentColor"
              fillOpacity="0.9"
            />
          </svg>
          <span>钢笔</span>
          <span className="placeholder"></span>
        </div>
      </div>
    )
  }
}
