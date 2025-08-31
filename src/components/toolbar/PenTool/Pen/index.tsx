/**
 * 组件: PenTool
 * 说明: 基于 Konva 的钢笔工具，支持路径创建/编辑、贝塞尔控制柄预览与 SVG 导出。
 * 设计: 使用信号管理状态；当前路径与已完成路径分离；批量绘制提升性能。
 * 职责: 核心绘制逻辑、路径管理、事件处理
 */
import Konva from 'konva'
import { tag, Component, effect, computed } from 'omi'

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
  ModifierKeys,
  DashPreset,
  HandlesSymmetryMode,
  PenContext,
  HoverPreviewPoint,
  HoveredPathIndex,
} from './types'
import type { ElementType } from '@/store/types'

import cssString from '@/components/toolbar/PenTool/PenTool.css?raw'
import { toolbarState, type LocalToolType } from '@/components/toolbar/ToolbarState'
import {
  penPathPoints,
  penCompletedPaths,
  penMode,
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
  penSelectedAnchors,
  penSelectedHandles,
} from '@/store'
import { recordPerf } from '@/utils/localPerf'

interface PenToolState {
  isActive: boolean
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

  // Konva 实例
  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null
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
  private unbindKeyboard?: () => void
  private unsubscribeToolbar?: () => void
  private handleGlobalKeyDown?: (e: KeyboardEvent) => void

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
      selectedAnchors: this.selectedAnchors,
      selectedHandles: this.selectedHandles,
      subpathBreakPending: this.subpathBreakPending,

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
    // 监听右侧面板切换：离开“属性”时，若处于编辑态则退出编辑
    this.disposeRightPanelEffect = effect(() => {
      const panel = rightPanel.value
      if (panel !== 'properties') {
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

          // 清理内部编辑状态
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

          // 触发一次可视化同步，按当前状态决定是否展示高亮
          this.updateHighlightPath()
          this.updateHoverHighlightPath()
          this.updateHoverPreviewPoint()
          this.requestDraw()
        } else {
          // 关闭时解绑舞台事件
          this.unbindStageEvents()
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

      // 非属性面板时，禁止通过 Enter 进入钢笔编辑
      if (rightPanel.value !== 'properties') {
        return
      }

      // 仅在非钢笔激活时处理（选择工具下）
      if (this.state.isActive) return
      if (!this.layer) return

      const transformer = this.layer.findOne<Konva.Transformer>('Transformer')
      const nodes = transformer ? transformer.nodes() : []
      if (nodes && nodes.length === 1) {
        const node = nodes[0] as Konva.Path
        // 支持单路径与复合路径两种元数据
        const penPoints = (node as any).attrs?.penPoints as PathPoint[] | undefined
        const penClosed = !!(node as any).attrs?.penClosed
        const penCompletedPaths = (node as any).attrs?.penCompletedPaths as
          | CompletedPath[]
          | undefined
        const hasCompound = Array.isArray(penCompletedPaths) && penCompletedPaths.length > 0
        const hasSingle = Array.isArray(penPoints) && penPoints.length > 0
        if (node?.getClassName?.() === 'Path' && (hasCompound || hasSingle)) {
          e.preventDefault()
          // 切换到钢笔工具并载入编辑
          toolbarState.setActiveTool('pen')

          // 标记为编辑现有节点并隐藏原节点
          this.editingNode = node
          node.setAttr('penEditingHidden', true)
          node.visible(false)
          const layerOfNode = node.getLayer ? node.getLayer() : null
          ;(layerOfNode || this.layer)?.draw()

          // 使用相对图层的变换矩阵（节点→图层），避免叠加舞台缩放
          const adjustedTransform = this.layer
            ? this.layer
                .getAbsoluteTransform()
                .copy()
                .invert()
                .multiply(node.getAbsoluteTransform())
            : node.getTransform()

          if (hasCompound && penCompletedPaths) {
            // 进入编辑时默认激活第一条子路径，确保立即显示点与控制柄
            const adjustedCompound = penCompletedPaths.map(cp => ({
              points: transformPathPoints(cp.points, adjustedTransform),
              closed: !!cp.closed,
            }))
            this.loadCompoundForEditing(adjustedCompound)
          } else if (hasSingle && penPoints) {
            const adjustedPoints = transformPathPoints(penPoints, adjustedTransform)
            this.loadForEditing(adjustedPoints, penClosed)
          }

          // 取消当前选择
          if (transformer) {
            transformer.nodes([])
            this.layer.draw()
          }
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

    // 初始化所有绘制形状
    const style: PenViewStyle = {
      strokeColor: this.props.strokeColor || '#000000',
      strokeWidth: this.strokeWidthState.value,
      dashArray: this.dashArray.value,
    }
    this.shapes = initializeShapes(layer, style)
    this.bindHoverPreviewPointClick()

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
    updateHoverPreviewPoint(this.shapes, this.hoverPreviewPoint.value, this.mode.value)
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
      // 仅在编辑模式下生效
      if (this.mode.value !== 'edit') return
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
      }
    }

    // 以当前指针在图层坐标中的位置作为拖拽起点，避免首次“跳动”
    let startPos = { x: info.x, y: info.y }
    const stagePos = this.stage?.getPointerPosition()
    if (stagePos && this.layer) {
      const local = this.layer.getAbsoluteTransform().copy().invert().point(stagePos)
      startPos = { x: local.x, y: local.y }
    }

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
      }
    }

    let startPos = { x: info.x, y: info.y }
    const stagePos = this.stage?.getPointerPosition()
    if (stagePos && this.layer) {
      const local = this.layer.getAbsoluteTransform().copy().invert().point(stagePos)
      startPos = { x: local.x, y: local.y }
    }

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
        // 创建模式空闲时，段点击不触发拖拽，避免误打断闭合或串连老路径
        const idle = this.dragState.value.mode === 'none' && !this.isDrawing.value
        if (this.mode.value === 'create' && idle) return

        // Cmd/Ctrl 拖拽段：进入 Bend；否则移动整段
        if ((info as any).modifiers?.cmd) {
          this.startBendDrag(info as any)
        } else {
          this.startSegmentDrag(info)
        }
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
  }

  /** 切换创建/编辑模式 */
  toggleMode() {
    controllerToggleMode(this.createContext())
  }

  /** 清空所有路径与状态 */
  clearPath() {
    controllerClearPath(this.createContext())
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
  }

  /** 载入复合路径（多子路径）进入编辑模式 */
  loadCompoundForEditing(items: CompletedPath[]) {
    // 将外部复合子路径载入编辑：默认激活第一条子路径，其他作为已完成路径保留
    const normalized: CompletedPath[] = items.map(cp => ({
      points: cp.points.map(p => ({ ...p })),
      closed: !!cp.closed,
    }))

    // 若存在子路径，默认选择第一条进入“当前编辑路径”，这样能立即显示锚点与控制柄
    if (normalized.length > 0) {
      const active = normalized[0]
      const rest = normalized.slice(1)
      this.pathPoints.value = active.points.map(p => ({ ...p }))
      this.pathClosed.value = !!active.closed
      this.completedPaths.value = rest
    } else {
      // 无子路径则保持空状态
      this.pathPoints.value = []
      this.pathClosed.value = false
      this.completedPaths.value = []
    }

    this.mode.value = 'edit'
    this.selectedPointIndex.value = null
    this.isDrawing.value = false

    // 清理悬浮/预览
    this.hoverPreviewPoint.value = null
    this.hoveredPathIndex.value = null
    if (this.shapes) {
      this.shapes.hoverPreviewPointShape.visible(false)
      this.shapes.previewLine.visible(false)
    }

    // 刷新显示（包含点抓手与控制柄）
    this.updateMainPathData()
    this.updateHighlightPath()
    this.updateVisualization()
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

    // 路径完成后，导出为可选择的 Path 元素，并自动切换到选择工具与选中该元素
    try {
      // 若当前正在编辑既有节点，则直接更新该节点，避免创建重复路径
      if (this.editingNode && this.layer) {
        // 使用节点相对图层的逆变换将图层坐标转换回节点局部坐标
        const nodeLocalTransform = this.editingNode.getTransform()
        const inverseTransform = nodeLocalTransform.copy().invert()

        // 若原节点是复合路径，保持复合结构；否则按单路径更新
        const originalCompound = (this.editingNode as any).attrs?.penCompletedPaths as
          | CompletedPath[]
          | undefined

        if (Array.isArray(originalCompound) && originalCompound.length > 0) {
          // 将当前状态视图（completedPaths + 当前路径）转回节点局部并合并
          const compoundSubpaths: CompletedPath[] =
            this.completedPaths.value.length > 0
              ? this.completedPaths.value.map(cp => ({ points: cp.points, closed: cp.closed }))
              : [{ points: this.pathPoints.value, closed: payload.closed }]

          const relativeCompound = compoundSubpaths.map(cp => ({
            points: cp.points.map(p => {
              const rp = inverseTransform.point({ x: p.x, y: p.y })
              const rcp1 = p.cp1 ? inverseTransform.point({ x: p.cp1.x, y: p.cp1.y }) : undefined
              const rcp2 = p.cp2 ? inverseTransform.point({ x: p.cp2.x, y: p.cp2.y }) : undefined
              return { ...p, x: rp.x, y: rp.y, cp1: rcp1, cp2: rcp2 }
            }),
            closed: !!cp.closed,
          }))

          const updatedData = relativeCompound
            .map(cp => generateSVGPathFromPoints(cp.points, cp.closed))
            .filter(Boolean)
            .join(' ')

          this.editingNode.data(updatedData)
          this.editingNode.setAttrs({
            penCompletedPaths: relativeCompound,
            stroke: this.props.strokeColor || '#000000',
            strokeWidth: this.strokeWidthState.value,
            dash: this.dashArray.value,
          })
        } else {
          const relativePoints = payload.points.map(p => {
            const relativePoint = inverseTransform.point({ x: p.x, y: p.y })
            const relativeCp1 = p.cp1
              ? inverseTransform.point({ x: p.cp1.x, y: p.cp1.y })
              : undefined
            const relativeCp2 = p.cp2
              ? inverseTransform.point({ x: p.cp2.x, y: p.cp2.y })
              : undefined
            return {
              ...p,
              x: relativePoint.x,
              y: relativePoint.y,
              cp1: relativeCp1,
              cp2: relativeCp2,
            }
          })
          const updatedPathData = generateSVGPathFromPoints(relativePoints, payload.closed)
          this.editingNode.data(updatedPathData)
          this.editingNode.setAttrs({
            penPoints: relativePoints,
            penClosed: payload.closed,
            stroke: this.props.strokeColor || '#000000',
            strokeWidth: this.strokeWidthState.value,
            dash: this.dashArray.value,
          })
        }
        this.editingNode.setAttr('penEditingHidden', false)
        this.editingNode.visible(true)
        this.layer.draw()

        // 先切换到选择工具，确保 Path 模块不再处于钢笔模式
        toolbarState.setActiveTool('move')
        // 再通知 Canvas 选择该节点
        const selectEvent = new CustomEvent('external-select', {
          detail: { nodeId: this.editingNode.id() },
        })
        document.dispatchEvent(selectEvent)

        // 彻底清理编辑状态
        this.mode.value = 'create' // 重置内部模式
        this.selectedPointIndex.value = null
        this.clearPathHover() // 清理预览点和悬浮状态

        // 清空内部编辑路径状态（在更新节点后清理）
        this.pathPoints.value = []
        this.pathClosed.value = false
        // 清空已完成路径，避免重复显示
        this.completedPaths.value = []
        this.updateMainPathData()
        this.updateVisualization() // 刷新显示
        this.requestDraw()

        // 清理编辑引用
        this.editingNode = null
        return
      }

      // 创建新路径：将 completedPaths 与当前路径合并为一个复合 Path（单节点）
      const compoundSubpaths: CompletedPath[] =
        this.completedPaths.value.length > 0
          ? this.completedPaths.value.map(cp => ({ points: cp.points, closed: cp.closed }))
          : [{ points: this.pathPoints.value, closed: payload.closed }]

      if (compoundSubpaths.length > 0 && this.layer) {
        // 在导出前，清空内部编辑路径以避免与 pathShape 重叠
        this.pathPoints.value = []
        this.pathClosed.value = false
        // 立即刷新可视化
        this.updateMainPathData()
        this.requestDraw()

        // 组装复合 Path 的 d 字符串
        const compoundData = compoundSubpaths
          .map(cp => generateSVGPathFromPoints(cp.points, cp.closed))
          .filter(Boolean)
          .join(' ')

        const node = new Konva.Path({
          data: compoundData,
          stroke: this.props.strokeColor || '#000000',
          strokeWidth: this.strokeWidthState.value,
          dash: this.dashArray.value,
          fill: 'transparent',
          lineCap: 'round',
          lineJoin: 'round',
          name: 'shape',
          draggable: true,
          id: `path_${Date.now()}`,
        })
        // 附加复合元数据（相对于节点原点）
        ;(node as any).setAttrs({ penCompletedPaths: compoundSubpaths })

        // 绑定进入编辑：复合路径载入
        node.on('dblclick dbltap', () => {
          if (rightPanel.value !== 'properties') return
          const attrs = (node as any).attrs || {}
          const compound = (attrs.penCompletedPaths as CompletedPath[]) || []
          if (compound.length > 0) {
            toolbarState.setActiveTool('pen')
            this.editingNode = node
            node.setAttr('penEditingHidden', true)
            node.visible(false)
            const layerOfNode = node.getLayer ? node.getLayer() : null
            ;(layerOfNode || this.layer)?.draw()
            this.hoverPreviewPoint.value = null
            this.hoveredPathIndex.value = null
            if (this.shapes) {
              this.shapes.hoverPreviewPointShape.visible(false)
              this.shapes.previewLine.visible(false)
            }
            const adjustedTransform = this.layer
              ? this.layer
                  .getAbsoluteTransform()
                  .copy()
                  .invert()
                  .multiply(node.getAbsoluteTransform())
              : node.getTransform()
            const adjustedCompound = compound.map(cp => ({
              points: transformPathPoints(cp.points, adjustedTransform),
              closed: !!cp.closed,
            }))
            this.loadCompoundForEditing(adjustedCompound)
            const transformer = this.layer!.findOne<Konva.Transformer>('Transformer')
            if (transformer) {
              transformer.nodes([])
              this.layer!.draw()
            }
          }
        })

        node.on('click tap', () => {
          if (rightPanel.value !== 'properties') return
          const transformer = this.layer!.findOne<Konva.Transformer>('Transformer')
          if (!transformer) return
          const isSelected = transformer.nodes().some(n => n === node)
          if (!isSelected) return
          const attrs = (node as any).attrs || {}
          const compound = (attrs.penCompletedPaths as CompletedPath[]) || []
          if (compound.length > 0) {
            toolbarState.setActiveTool('pen')
            this.editingNode = node
            node.setAttr('penEditingHidden', true)
            node.visible(false)
            const layerOfNode2 = node.getLayer ? node.getLayer() : null
            ;(layerOfNode2 || this.layer)?.draw()
            this.hoverPreviewPoint.value = null
            this.hoveredPathIndex.value = null
            if (this.shapes) {
              this.shapes.hoverPreviewPointShape.visible(false)
              this.shapes.previewLine.visible(false)
            }
            const adjustedTransform = this.layer
              ? this.layer
                  .getAbsoluteTransform()
                  .copy()
                  .invert()
                  .multiply(node.getAbsoluteTransform())
              : node.getTransform()
            const adjustedCompound = compound.map(cp => ({
              points: transformPathPoints(cp.points, adjustedTransform),
              closed: !!cp.closed,
            }))
            this.loadCompoundForEditing(adjustedCompound)
            const transformer2 = this.layer!.findOne<Konva.Transformer>('Transformer')
            if (transformer2) {
              transformer2.nodes([])
              this.layer!.draw()
            }
          }
        })

        this.layer.add(node)
        this.layer.draw()

        // 清空 completedPaths（所有已导出）
        this.completedPaths.value = []

        // 更新allElements以同步到图层面板
        const { allElements } = await import('@/store/shapesState')
        if (this.stage && this.stage.children[1]) {
          const konvaNodes = this.stage.children[1].children.filter((_, index) => index >= 9)
          const elementDataArray = konvaNodes.map(node => {
            const scaleX = node.scaleX()
            const scaleY = node.scaleY()

            // 检查节点是否为Shape类型（有fill、stroke等属性）
            const isShape = 'fill' in node && 'stroke' in node && 'strokeWidth' in node
            const className = node.getClassName().toLowerCase()
            const typeMap: Record<string, ElementType> = {
              path: 'path',
              rect: 'rectangle',
              rectangle: 'rectangle',
              circle: 'circle',
              line: 'line',
              text: 'text',
              group: 'group',
              image: 'image',
            }
            const elementType: ElementType = typeMap[className] ?? 'path'
            return {
              id: node.id(),
              type: elementType,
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

        // 先切换到选择工具，避免 Path 模块因钢笔模式而忽略选择事件
        toolbarState.setActiveTool('move')
        // 通知 Canvas 选择新创建的复合节点
        const selectEvent = new CustomEvent('external-select', { detail: { nodeId: node.id() } })
        document.dispatchEvent(selectEvent)
        if (this.stage && this.layer) {
          const transformer = this.layer.findOne<Konva.Transformer>('Transformer')
          if (transformer) {
            transformer.nodes([node])
            this.layer.draw()
          }
        }

        // 通知 Canvas 更新选择状态（让侧边面板等联动）
        const selEvent = new CustomEvent('selection-changed', {
          detail: {
            selectedShapes: [{ id: node.id(), type: 'path' }],
            canPerformBoolean: false,
            selectedShapeCount: 1,
          },
        })
        document.dispatchEvent(selEvent)
        // 清理已在上方完成（所有已导出 + 清空当前 points 已处理）
      }
    } catch {
      // 忽略可选化失败，不影响主流程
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
