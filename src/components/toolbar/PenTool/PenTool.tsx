/**
 * 组件: PenTool
 * 说明: 基于 Konva 的钢笔工具，支持路径创建/编辑、贝塞尔控制柄预览与 SVG 导出。
 * 设计: 使用信号管理状态；当前路径与已完成路径分离；批量绘制提升性能。
 * 职责: 核心绘制逻辑、路径管理、事件处理
 */
import Konva from 'konva'
import { tag, signal, Component, effect, computed } from 'omi'

/**
 * 路径点
 * - type: M(起点), L(直线), C(曲线)
 * - cp1: 入射控制点，cp2: 出射控制点
 */
interface PathPoint {
  x: number
  y: number
  type: 'M' | 'L' | 'C' // moveTo, lineTo, curveTo
  cp1?: { x: number; y: number } // 控制点1
  cp2?: { x: number; y: number } // 控制点2
  id: string // 唯一标识符
  handlesSymmetryMode?: 'full' | 'angle' | 'length' | 'independent' // 控制柄对称模式
}

/** 已完成的路径及其闭合状态 */
interface CompletedPath {
  points: PathPoint[]
  closed: boolean
}

/** 组件属性 */
interface PenToolProps {
  width?: number
  height?: number
  strokeColor?: string
  strokeWidth?: number
  strokeDash?: number[]
  // 事件回调
  onPathUpdated?: (payload: {
    points: PathPoint[]
    completedPaths: CompletedPath[]
    closed: boolean
    mode: ToolMode
    selectedPointIndex: number | null
    isDrawing: boolean
    strokeWidth: number
    dashPreset: 'solid' | 'dashed' | 'dotted'
  }) => void
  onPathFinished?: (payload: { points: PathPoint[]; closed: boolean }) => void
  onPathCleared?: () => void
}

/** 工具模式 */
type ToolMode = 'create' | 'edit'

/** 拖拽模式 */
type DragMode = 'none' | 'point' | 'control' | 'creating_curve'

/**
 * 拖拽状态
 * - pointIndex: 当前锚点索引
 * - controlType: 控制柄类型
 * - startPos/currentPos: 拖拽起止位置
 */
interface DragState {
  mode: DragMode
  pointIndex?: number
  controlType?: 'cp1' | 'cp2'
  startPos?: { x: number; y: number }
  currentPos?: { x: number; y: number }
  isCreatingNewPoint?: boolean
}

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
  handlesSymmetryMode = signal<'full' | 'angle' | 'length' | 'independent'>('full')

  // 悬浮高亮状态
  hoveredPathIndex = signal<{ pathIndex: number; segmentIndex: number } | null>(null)

  // 使用 Konva 段命中替代手写悬浮检测，无需节流

  // 悬浮预览点状态
  hoverPreviewPoint = signal<{
    x: number
    y: number
    pathIndex: number
    segmentIndex: number
    t?: number
  } | null>(null)

  // 线条样式状态
  strokeWidthState = signal<number>(this.props.strokeWidth || 1)
  dashPreset = signal<'solid' | 'dashed' | 'dotted'>(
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

  // 主路径形状（Konva.Path）
  private pathShape: Konva.Path | null = null

  // 高亮路径形状（Konva.Path，用于高亮选中点相关的路径段）
  private highlightShape: Konva.Path | null = null

  // 悬浮高亮路径形状（Konva.Path，用于高亮鼠标悬浮的路径段）
  private hoverHighlightShape: Konva.Path | null = null

  // 悬浮预览点形状（显示在路径段中间可点击添加新点）
  private hoverPreviewPointShape: Konva.Circle | null = null

  // 预览线（Konva.Line，支持 bezier）
  private previewLine: Konva.Line | null = null

  // 控制柄分组（点与控制柄）
  private pointGripsGroup: Konva.Group | null = null
  private controlGripsGroup: Konva.Group | null = null
  // 段命中分组（不可见，用于段级 hover/事件）
  private segmentHitGroup: Konva.Group | null = null

  // 常量
  private readonly GRIP_RADIUS = 4
  private readonly CONTROL_RADIUS = 3
  private readonly CLICK_TOLERANCE = 6
  // 段命中额外扩展宽度（在视觉线宽基础上增加，便于命中）
  private readonly SEGMENT_HIT_EXTRA = 20

  // 渲染缓存与节流
  private lastMainPathData = ''
  private lastHighlightData = ''
  private lastHoverHighlightData = ''
  private segmentRebuildScheduled = false
  private disposeStyleEffect?: () => void

  // 事件降噪（微节流 + 浅比较）
  private lastEmittedSnapshot?: {
    pointsRef: PathPoint[]
    completedRef: CompletedPath[]
    closed: boolean
    mode: ToolMode
    selectedPointIndex: number | null
    isDrawing: boolean
    strokeWidth: number
    dashPreset: 'solid' | 'dashed' | 'dotted'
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
    dashPreset: 'solid' | 'dashed' | 'dotted'
  } | null = null

  // 将零散的绘制统一调度到下一帧，避免频繁 batchDraw
  private drawScheduled = false
  private requestDraw() {
    if (!this.layer || this.drawScheduled) return
    this.drawScheduled = true
    requestAnimationFrame(() => {
      this.drawScheduled = false
      if (this.layer) this.layer.batchDraw()
    })
  }

  // 统一 ID 生成，减少重复字符串模板
  private generatePointId() {
    return `point_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
  }

  static override css = ``

  override installed() {
    this.bindKeyboardEvents()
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
    this.unbindKeyboardEvents()
    this.disposeStyleEffect?.()
  }

  // 键盘事件

  private bindKeyboardEvents() {
    document.addEventListener('keydown', this.handleKeyDown)
  }

  private unbindKeyboardEvents() {
    document.removeEventListener('keydown', this.handleKeyDown)
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    // 避免在输入框中触发快捷键
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return
    }

    switch (e.key) {
      case 'Delete':
      case 'Backspace':
        if (this.mode.value === 'edit' && this.selectedPointIndex.value !== null) {
          e.preventDefault()
          this.deleteSelectedNode()
        }
        break

      case 'Escape':
        // ESC：退出绘制或清除选择
        if (this.isDrawing.value) {
          e.preventDefault()
          this.finishPath()
        } else if (this.mode.value === 'edit') {
          e.preventDefault()
          this.clearSelection()
        }
        break

      case 'Enter':
        if (this.mode.value === 'create' && this.pathPoints.value.length > 0) {
          e.preventDefault()
          this.enterEditMode()
        }
        break

      case 'c':
      case 'C':
        if (e.ctrlKey || e.metaKey) {
          // Ctrl+C: 复制路径数据（TODO: 实现复制功能）
        } else if (this.mode.value === 'edit' && this.selectedPointIndex.value !== null) {
          // C键: 关闭/打开路径
          e.preventDefault()
          this.closeOpenPath()
        }
        break

      case 'n':
      case 'N':
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault()
          this.newPath()
        }
        break

      case 'Tab':
        if (this.mode.value === 'edit') {
          e.preventDefault()
          this.selectNextPoint(e.shiftKey)
        }
        break
    }
  }

  private selectNextPoint(reverse: boolean = false) {
    const points = this.pathPoints.value
    if (points.length === 0) return

    const currentIndex = this.selectedPointIndex.value
    let nextIndex: number

    if (currentIndex === null) {
      nextIndex = reverse ? points.length - 1 : 0
    } else {
      if (reverse) {
        nextIndex = currentIndex > 0 ? currentIndex - 1 : points.length - 1
      } else {
        nextIndex = currentIndex < points.length - 1 ? currentIndex + 1 : 0
      }
    }

    this.selectPoint(nextIndex)
  }

  /** 画布就绪回调 - 接收来自 Canvas 组件的 Konva 实例 */
  handleCanvasReady = (stage: Konva.Stage, layer: Konva.Layer) => {
    this.stage = stage
    this.layer = layer

    // 初始化所有绘制形状
    this.initializeShapes()

    // 初始渲染一次
    this.updateMainPathData()
    this.rebuildSegmentHitShapes()
    this.layer.draw()
  }

  /** 初始化所有绘制形状 */
  private initializeShapes() {
    if (!this.layer) return

    // 使用 Konva.Path 基于 SVG path data 绘制主路径
    this.pathShape = new Konva.Path({
      data: '',
      stroke: this.props.strokeColor || '#2563eb',
      strokeWidth: this.strokeWidthState.value,
      dash: this.dashArray.value,
      fill: 'transparent',
      lineCap: 'round',
      lineJoin: 'round',
      perfectDrawEnabled: false,
      listening: false,
    })
    this.layer.add(this.pathShape)

    // 创建高亮路径（Konva.Path）
    this.highlightShape = new Konva.Path({
      data: '',
      stroke: '#ef4444',
      strokeWidth: (this.strokeWidthState.value || 1) + 1,
      fill: 'transparent',
      lineCap: 'round',
      lineJoin: 'round',
      visible: false,
      perfectDrawEnabled: false,
      listening: false,
    })
    this.layer.add(this.highlightShape)

    // 创建悬浮高亮路径（Konva.Path）
    this.hoverHighlightShape = new Konva.Path({
      data: '',
      stroke: '#10b981',
      strokeWidth: (this.strokeWidthState.value || 1) + 1,
      fill: 'transparent',
      lineCap: 'round',
      lineJoin: 'round',
      visible: false,
      perfectDrawEnabled: false,
      listening: false,
    })
    this.layer.add(this.hoverHighlightShape)

    // 段命中分组（用于段级 hover/命中，保持不可见）
    this.segmentHitGroup = new Konva.Group({ listening: true })
    this.layer.add(this.segmentHitGroup)

    // 创建悬浮预览点形状，用于在路径段中间显示可添加的预览点
    this.hoverPreviewPointShape = new Konva.Circle({
      radius: 4,
      fill: '#4A90E2',
      stroke: '#ffffff',
      strokeWidth: 2,
      visible: false,
      listening: false,
      opacity: 0.8,
      perfectDrawEnabled: false,
      // 添加鼠标悬浮效果
      shadowColor: '#4A90E2',
      shadowBlur: 8,
      shadowOpacity: 0.3,
    })
    this.layer.add(this.hoverPreviewPointShape)

    // 创建预览线（支持贝塞尔）
    this.previewLine = new Konva.Line({
      stroke: '#94a3b8',
      strokeWidth: 1,
      dash: [5, 5],
      visible: false,
      perfectDrawEnabled: false,
      bezier: false, // 动态设置
    })
    this.layer.add(this.previewLine)

    // 创建Group管理控制点，提高性能
    this.pointGripsGroup = new Konva.Group()
    this.controlGripsGroup = new Konva.Group()
    this.layer.add(this.pointGripsGroup)
    this.layer.add(this.controlGripsGroup)
  }

  /** 应用线条样式到主路径形状 */
  private applyStrokeStyle() {
    if (!this.pathShape) return
    this.pathShape.strokeWidth(this.strokeWidthState.value)
    this.pathShape.dash(this.dashArray.value)

    // 同时更新高亮路径的线宽（比主路径稍粗）
    if (this.highlightShape) {
      this.highlightShape.strokeWidth((this.strokeWidthState.value || 1) + 2)
    }

    this.scheduleRebuildSegmentHitShapes()
    this.requestDraw()
  }

  /** 汇总并更新主路径（Konva.Path.data） */
  private updateMainPathData() {
    if (!this.pathShape) return
    const parts: string[] = []
    // 已完成路径
    this.completedPaths.value.forEach(item => {
      const d = this.generateSVGPathFromPoints(item.points, item.closed)
      if (d) parts.push(d)
    })
    // 当前编辑路径
    if (this.pathPoints.value.length > 0) {
      const d = this.generateSVGPathFromPoints(this.pathPoints.value, this.pathClosed.value)
      if (d) parts.push(d)
    }
    const nextData = parts.join(' ')
    if (nextData !== this.lastMainPathData) {
      this.pathShape.data(nextData)
      this.lastMainPathData = nextData
    }
  }

  /** 段命中形状重建调度（合帧） */
  private scheduleRebuildSegmentHitShapes() {
    if (this.segmentRebuildScheduled) return
    this.segmentRebuildScheduled = true
    requestAnimationFrame(() => {
      this.segmentRebuildScheduled = false
      this.rebuildSegmentHitShapes()
    })
  }

  /** 获取选中点对应的路径段（以该点为终点的路径段） */
  private getSelectedPointSegments(): Array<{ points: PathPoint[]; startIndex: number }> {
    const selectedIndex = this.selectedPointIndex.value
    const points = this.pathPoints.value

    if (selectedIndex === null || points.length === 0) return []

    const segments: Array<{ points: PathPoint[]; startIndex: number }> = []

    // 核心概念：以该点为终点的路径段是这个点所对应的路径段
    if (selectedIndex === 0) {
      // 点0（起点）：不高亮任何路径段
      return segments
    } else {
      // 其他点：对应从前一个点到该点的路径段
      const prevPoint = points[selectedIndex - 1]
      const currentPoint = points[selectedIndex]
      segments.push({
        points: [prevPoint, currentPoint],
        startIndex: selectedIndex - 1,
      })
    }

    return segments
  }

  /** 生成某段路径的数据（用于高亮/悬浮） */
  private buildSegmentPathData(points: PathPoint[], segmentIndex: number, closed: boolean): string {
    if (points.length < 2) return ''
    const isClosingSegment = segmentIndex === points.length - 1 && closed && points.length > 2
    const startPoint = points[segmentIndex]
    const endPoint = isClosingSegment ? points[0] : points[segmentIndex + 1]

    const m = `M ${startPoint.x.toFixed(2)} ${startPoint.y.toFixed(2)}`

    if (isClosingSegment) {
      const firstControl = this.computeFirstControl(startPoint, endPoint)
      const endControl = endPoint.cp1
        ? { x: endPoint.cp1.x, y: endPoint.cp1.y }
        : { x: endPoint.x, y: endPoint.y }
      const shouldUseBezier = !!(startPoint.cp2 || endPoint.cp1)
      if (shouldUseBezier) {
        return (
          m +
          ` C ${firstControl.x.toFixed(2)} ${firstControl.y.toFixed(2)} ${endControl.x.toFixed(
            2
          )} ${endControl.y.toFixed(2)} ${endPoint.x.toFixed(2)} ${endPoint.y.toFixed(2)}`
        )
      }
      return m + ` L ${endPoint.x.toFixed(2)} ${endPoint.y.toFixed(2)}`
    }

    // 普通段
    if (endPoint.type === 'C' && endPoint.cp1) {
      const firstControl = this.computeFirstControl(startPoint, endPoint)
      return (
        m +
        ` C ${firstControl.x.toFixed(2)} ${firstControl.y.toFixed(2)} ${endPoint.cp1.x.toFixed(
          2
        )} ${endPoint.cp1.y.toFixed(2)} ${endPoint.x.toFixed(2)} ${endPoint.y.toFixed(2)}`
      )
    }

    return m + ` L ${endPoint.x.toFixed(2)} ${endPoint.y.toFixed(2)}`
  }

  // 移除了自定义 Canvas 绘制，改由 Konva.Path 的 data() 统一渲染

  /** 处理来自画布的鼠标按下事件 */
  handleCanvasMouseDown = (_pos: { x: number; y: number }, evt: MouseEvent) => {
    evt.preventDefault()
    const pos = this.stage?.getPointerPosition()
    if (!pos) return

    if (this.mode.value === 'create' || this.isDrawing.value) {
      this.handleCreateModeMouseDown(pos, evt)
    } else {
      this.handleEditModeMouseDown(pos, null, evt)
    }
  }

  /** 处理来自画布的鼠标移动事件 */
  handleCanvasMouseMove = (_pos: { x: number; y: number }, _evt: MouseEvent) => {
    const pos = this.stage?.getPointerPosition()
    if (!pos) return

    if (this.mode.value === 'create' || this.isDrawing.value) {
      this.handleCreateModeMouseMove(pos)
    } else {
      this.handleEditModeMouseMove(pos)
    }

    // 非编辑或正在拖拽/绘制时，清除预览点与悬浮段
    const isEdit = this.mode.value === 'edit'
    const notDragging = this.dragState.value.mode === 'none'
    const notDrawing = !this.isDrawing.value
    const shouldKeepHover = isEdit && notDragging && notDrawing
    if (!shouldKeepHover) {
      this.clearPathHover()
    }
  }

  /** 处理来自画布的鼠标释放事件 */
  handleCanvasMouseUp = (_pos: { x: number; y: number }, evt: MouseEvent) => {
    const pos = this.stage?.getPointerPosition()
    if (!pos) return

    if (this.mode.value === 'create' || this.isDrawing.value) {
      this.handleCreateModeMouseUp(pos, evt)
    } else {
      this.handleEditModeMouseUp(pos, evt)
    }
  }

  /** 处理来自画布的右键菜单事件 */
  handleCanvasContextMenu = (_pos: { x: number; y: number }, evt: MouseEvent) => {
    if (this.isDrawing.value) {
      evt.preventDefault()
      this.finishPath()
    }
  }

  /** 处理来自画布的鼠标离开事件 */
  handleCanvasMouseLeave = () => {
    this.clearPathHover()
  }

  // 预览线

  /** 计算预览段控制点：起点用上个点 cp2，终点退化为鼠标位置 */
  private calculateControlPoints(
    startPoint: PathPoint,
    endPos: { x: number; y: number }
  ): { startControl: { x: number; y: number }; endControl: { x: number; y: number } } | null {
    if (!startPoint.cp2) {
      return null // 没有出射控制柄时，不使用曲线
    }

    // 预览场景：终点控制点退化为鼠标位置（尚未设置 cp1）
    return {
      startControl: { x: startPoint.cp2.x, y: startPoint.cp2.y },
      endControl: { x: endPos.x, y: endPos.y },
    }
  }

  /** 计算段首控制点：优先 prev.cp2，否则退化为 prev 坐标 */
  private computeFirstControl(
    prevPoint: PathPoint,
    _currentPoint: PathPoint
  ): { x: number; y: number } {
    // 标准规则：段的第一控制点 = 前一个锚点的出射把手 cp2；
    // 若缺省，则退化为前一个锚点自身（即零长度把手，形成尖角）。
    return prevPoint.cp2
      ? { x: prevPoint.cp2.x, y: prevPoint.cp2.y }
      : { x: prevPoint.x, y: prevPoint.y }
  }

  // 路径悬浮检测

  /** 在指定位置添加新的点 */
  private addPointAtPosition(previewPoint: {
    x: number
    y: number
    pathIndex: number
    segmentIndex: number
    t?: number
  }) {
    const { pathIndex, segmentIndex, x, y, t } = previewPoint

    if (pathIndex === -1) {
      // 在当前编辑路径中添加点
      const currentPoints = [...this.pathPoints.value]
      const { newPoints } = this.splitCurveSegment(currentPoints, segmentIndex, x, y, t)

      this.pathPoints.value = newPoints

      // 选中新添加的点
      this.selectedPointIndex.value = segmentIndex + 1
    } else {
      // 在已完成路径中添加点
      const completedPaths = [...this.completedPaths.value]
      const targetPath = completedPaths[pathIndex]
      const { newPoints } = this.splitCurveSegment(targetPath.points, segmentIndex, x, y, t)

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

  /** 获取贝塞尔曲线上指定参数t处的点 */
  private getBezierPoint(
    t: number,
    p0: { x: number; y: number },
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    p3: { x: number; y: number }
  ): { x: number; y: number } {
    const u = 1 - t
    const tt = t * t
    const uu = u * u
    const uuu = uu * u
    const ttt = tt * t

    return {
      x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
      y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    }
  }

  /** 计算路径段的中点 */
  private calculateSegmentMidPoint(
    startPoint: PathPoint,
    endPoint: PathPoint
  ): { x: number; y: number; t?: number } {
    if (endPoint.type === 'L') {
      // 直线段：简单的中点
      return {
        x: (startPoint.x + endPoint.x) / 2,
        y: (startPoint.y + endPoint.y) / 2,
        t: 0.5,
      }
    } else if (endPoint.type === 'C' && endPoint.cp1) {
      // 贝塞尔曲线段：找到真正的几何中点（弧长中点）
      const firstControl = this.computeFirstControl(startPoint, endPoint)
      const { point, t } = this.findBezierGeometricMidpointWithParameter(
        startPoint,
        firstControl,
        endPoint.cp1,
        endPoint
      )
      return { x: point.x, y: point.y, t }
    } else {
      // 退化为直线
      return {
        x: (startPoint.x + endPoint.x) / 2,
        y: (startPoint.y + endPoint.y) / 2,
        t: 0.5,
      }
    }
  }

  /** 分割曲线段，保持曲线连续性 */
  private splitCurveSegment(
    points: PathPoint[],
    segmentIndex: number,
    newX: number,
    newY: number,
    t?: number
  ): { newPoints: PathPoint[] } {
    const newPoints = [...points]
    const startPoint = points[segmentIndex]
    const endPoint = points[segmentIndex + 1]

    if (!endPoint) {
      // 如果没有下一个点，简单添加直线点
      newPoints.splice(segmentIndex + 1, 0, {
        x: newX,
        y: newY,
        type: 'L',
        cp1: undefined,
        cp2: undefined,
        id: this.generatePointId(),
      })
      return { newPoints }
    }

    if (endPoint.type === 'L') {
      // 原来是直线段，添加直线点
      newPoints.splice(segmentIndex + 1, 0, {
        x: newX,
        y: newY,
        type: 'L',
        cp1: undefined,
        cp2: undefined,
        id: this.generatePointId(),
      })
    } else if (endPoint.type === 'C' && endPoint.cp1) {
      // 原来是曲线段，需要分割成两个曲线段
      const firstControl = this.computeFirstControl(startPoint, endPoint)

      // 使用传入的t参数，或者根据点位置计算t
      const splitT =
        t !== undefined
          ? t
          : this.findBezierParameterForPoint(
              newX,
              newY,
              startPoint,
              firstControl,
              endPoint.cp1,
              endPoint
            )

      const splitResult = this.splitBezierCurve(
        splitT,
        startPoint,
        firstControl,
        endPoint.cp1,
        endPoint
      )

      // 创建新的中间点（曲线类型）：沿用左侧控制柄并镜像生成另一侧
      const anchor = splitResult.splitPoint
      const cp1 = splitResult.leftCp2
      const cp2 = this.mirrorAround(anchor, cp1)

      const newPoint: PathPoint = {
        x: anchor.x,
        y: anchor.y,
        type: 'C',
        cp1,
        cp2,
        id: this.generatePointId(),
      }

      // 更新结束点的第一个控制点
      const updatedEndPoint: PathPoint = {
        ...endPoint,
        cp1: splitResult.rightCp2, // 右侧曲线的出射控制点
      }

      // 插入新点并更新结束点
      newPoints.splice(segmentIndex + 1, 0, newPoint)
      newPoints[segmentIndex + 2] = updatedEndPoint

      // 如果起始点有cp2，需要更新它
      if (startPoint.cp2) {
        newPoints[segmentIndex] = {
          ...startPoint,
          cp2: splitResult.leftCp1,
        }
      }
    }

    return { newPoints }
  }

  /** 使用de Casteljau算法分割贝塞尔曲线 */
  private splitBezierCurve(
    t: number,
    p0: { x: number; y: number },
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    p3: { x: number; y: number }
  ): {
    leftCp1: { x: number; y: number }
    leftCp2: { x: number; y: number }
    splitPoint: { x: number; y: number }
    rightCp1: { x: number; y: number }
    rightCp2: { x: number; y: number }
  } {
    // de Casteljau算法
    const q0 = this.lerpPoint(p0, p1, t)
    const q1 = this.lerpPoint(p1, p2, t)
    const q2 = this.lerpPoint(p2, p3, t)

    const r0 = this.lerpPoint(q0, q1, t)
    const r1 = this.lerpPoint(q1, q2, t)

    const splitPoint = this.lerpPoint(r0, r1, t)

    return {
      leftCp1: q0,
      leftCp2: r0,
      splitPoint,
      rightCp1: r1,
      rightCp2: q2,
    }
  }

  /**
   * 计算 `handle` 关于 `anchor` 的镜像点
   * 等价于: mirror = 2 * anchor - handle
   */
  private mirrorAround(
    anchor: { x: number; y: number },
    handle: { x: number; y: number }
  ): { x: number; y: number } {
    return {
      x: anchor.x - (handle.x - anchor.x),
      y: anchor.y - (handle.y - anchor.y),
    }
  }

  /** 线性插值两个点 */
  private lerpPoint(
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    t: number
  ): { x: number; y: number } {
    return {
      x: p1.x + (p2.x - p1.x) * t,
      y: p1.y + (p2.y - p1.y) * t,
    }
  }

  /** 找到贝塞尔曲线的几何中点（近似弧长中点）并返回参数t */
  private findBezierGeometricMidpointWithParameter(
    p0: { x: number; y: number },
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    p3: { x: number; y: number }
  ): { point: { x: number; y: number }; t: number } {
    // 使用自适应采样来估算弧长，找到真正的几何中点
    const samples = 20 // 采样点数量
    const segmentLengths: number[] = []
    let totalLength = 0

    // 计算每段的长度
    for (let i = 0; i < samples; i++) {
      const t1 = i / samples
      const t2 = (i + 1) / samples
      const point1 = this.getBezierPoint(t1, p0, p1, p2, p3)
      const point2 = this.getBezierPoint(t2, p0, p1, p2, p3)
      const length = Math.hypot(point2.x - point1.x, point2.y - point1.y)
      segmentLengths.push(length)
      totalLength += length
    }

    // 找到累积长度达到总长度一半的位置
    const halfLength = totalLength / 2
    let accumulatedLength = 0
    let targetT = 0.5 // 默认参数中点

    for (let i = 0; i < segmentLengths.length; i++) {
      const nextLength = accumulatedLength + segmentLengths[i]
      if (nextLength >= halfLength) {
        // 在这个段内进行线性插值
        const ratio = (halfLength - accumulatedLength) / segmentLengths[i]
        targetT = (i + ratio) / samples
        break
      }
      accumulatedLength = nextLength
    }

    const point = this.getBezierPoint(targetT, p0, p1, p2, p3)
    return { point, t: targetT }
  }

  /** 找到给定点在贝塞尔曲线上的最接近参数t */
  private findBezierParameterForPoint(
    targetX: number,
    targetY: number,
    p0: { x: number; y: number },
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    p3: { x: number; y: number }
  ): number {
    let bestT = 0.5
    let minDistance = Infinity

    // 粗略搜索：使用较少的采样点找到大致区域
    const coarseSteps = 10
    for (let i = 0; i <= coarseSteps; i++) {
      const t = i / coarseSteps
      const point = this.getBezierPoint(t, p0, p1, p2, p3)
      const distance = Math.hypot(point.x - targetX, point.y - targetY)
      if (distance < minDistance) {
        minDistance = distance
        bestT = t
      }
    }

    // 精细搜索：在最佳区域周围进行更密集的搜索
    const searchRange = 1 / coarseSteps // 搜索范围
    const fineSteps = 20
    const startT = Math.max(0, bestT - searchRange / 2)
    const endT = Math.min(1, bestT + searchRange / 2)

    for (let i = 0; i <= fineSteps; i++) {
      const t = startT + (endT - startT) * (i / fineSteps)
      const point = this.getBezierPoint(t, p0, p1, p2, p3)
      const distance = Math.hypot(point.x - targetX, point.y - targetY)
      if (distance < minDistance) {
        minDistance = distance
        bestT = t
      }
    }

    return bestT
  }

  /** 设置路径悬浮状态 */
  private setPathHover(hoverInfo: { pathIndex: number; segmentIndex: number } | null) {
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

  /** 生成预览线点序列（Konva.Line） */
  private createBezierPreviewPoints(
    startPoint: PathPoint,
    endPos: { x: number; y: number }
  ): number[] {
    const controlPoints = this.calculateControlPoints(startPoint, endPos)
    if (!controlPoints) {
      return [startPoint.x, startPoint.y, endPos.x, endPos.y]
    }
    return [
      startPoint.x,
      startPoint.y,
      controlPoints.startControl.x,
      controlPoints.startControl.y,
      endPos.x,
      endPos.y, // 预览阶段无 cp1，终点控制退化为终点
      endPos.x,
      endPos.y,
    ]
  }

  private updatePreview(pos: { x: number; y: number }) {
    const points = this.pathPoints.value
    if (points.length === 0 || !this.isDrawing.value) {
      if (this.previewLine) {
        this.previewLine.visible(false)
        this.requestDraw()
      }
      return
    }

    const lastPoint = points[points.length - 1]

    if (this.previewLine) {
      // 检查是否接近起点
      const isClosingHover =
        points.length >= 2 &&
        Math.hypot(pos.x - points[0].x, pos.y - points[0].y) <= this.CLICK_TOLERANCE * 1.5

      // 智能连接：检查是否接近任何中间点（索引 > 0），如果是则视为要连接到起点
      let shouldConnectToStart = false
      if (points.length >= 3) {
        const lastIndex = points.length - 1 // 排除当前点（最后一个点）
        for (let i = 1; i < lastIndex; i++) {
          const distance = Math.hypot(pos.x - points[i].x, pos.y - points[i].y)
          if (distance <= this.CLICK_TOLERANCE * 1.5) {
            shouldConnectToStart = true
            break
          }
        }
      }

      if (isClosingHover || shouldConnectToStart) {
        // 连接到起点（无论是悬停在起点还是中间点）
        const firstPoint = points[0]
        const firstControl = this.computeFirstControl(lastPoint, firstPoint)
        const endControl = firstPoint.cp1
          ? { x: firstPoint.cp1.x, y: firstPoint.cp1.y }
          : { x: firstPoint.x, y: firstPoint.y }
        const shouldUseBezier = !!(lastPoint.cp2 || firstPoint.cp1)

        if (shouldUseBezier) {
          this.previewLine.points([
            lastPoint.x,
            lastPoint.y,
            firstControl.x,
            firstControl.y,
            endControl.x,
            endControl.y,
            firstPoint.x,
            firstPoint.y,
          ])
          this.previewLine.bezier(true)
        } else {
          this.previewLine.points([lastPoint.x, lastPoint.y, firstPoint.x, firstPoint.y])
          this.previewLine.bezier(false)
        }

        this.previewLine.stroke('#94a3b8')
        this.previewLine.dash([5, 5])
      } else if (lastPoint.cp2) {
        // 使用Konva内置贝塞尔曲线功能
        const previewPoints = this.createBezierPreviewPoints(lastPoint, pos)
        this.previewLine.points(previewPoints)
        this.previewLine.bezier(true) // 启用Konva贝塞尔曲线
        this.previewLine.stroke('#94a3b8') // 恢复默认颜色
        this.previewLine.dash([5, 5])
      } else {
        // 直线预览
        this.previewLine.points([lastPoint.x, lastPoint.y, pos.x, pos.y])
        this.previewLine.bezier(false) // 使用直线
        this.previewLine.stroke('#94a3b8') // 恢复默认颜色
        this.previewLine.dash([5, 5])
      }

      // 仅当数据变化时才触发可见与重绘
      if (!this.previewLine.visible()) this.previewLine.visible(true)
      this.requestDraw()
    }
  }

  // 创建模式事件

  private handleCreateModeMouseDown(pos: { x: number; y: number }, _evt: MouseEvent) {
    const points = this.pathPoints.value

    // 命中检测：是否点击现有点
    const clickedPointIndex = this.findClickedPoint(pos)

    if (clickedPointIndex !== -1) {
      if (this.isDrawing.value) {
        const lastIndex = points.length - 1
        if (clickedPointIndex === lastIndex) {
          // 点击当前点：退出创建模式（结束路径，不闭合）
          this.finishPath()
          return
        }
        if (clickedPointIndex === 0 && points.length >= 3) {
          // 点击起点：闭合路径
          this.closePath()
          return
        }
        if (clickedPointIndex > 0 && points.length >= 3) {
          // 点击中间点：智能连接到起点并闭合
          this.closePath()
          return
        }
        // 其他情况：结束路径绘制
        this.finishPath()
        return
      }
    }

    // 点击空白：若已有有效路径，则保存并开启新路径
    if ((this.pathClosed.value || this.pathPoints.value.length > 1) && !this.isDrawing.value) {
      // 保存当前路径到已完成路径集合
      if (this.pathPoints.value.length > 0) {
        this.completedPaths.value = [
          ...this.completedPaths.value,
          { points: [...this.pathPoints.value], closed: this.pathClosed.value },
        ]
      }

      // 开始新路径：重置当前路径状态
      this.pathPoints.value = []
      this.pathClosed.value = false
      this.selectedPointIndex.value = null
    }

    // 隐藏预览线：拖拽创建把手时不显示到下一点的预览
    this.previewLine?.visible(false)
    this.requestDraw()

    // 创建新锚点
    const updatedPoints = this.pathPoints.value
    const startingNewSubpath = !this.isDrawing.value
    const lastPoint = updatedPoints.length > 0 ? updatedPoints[updatedPoints.length - 1] : null
    const shouldCreateCurve = !!(lastPoint && lastPoint.cp2)

    let newPoint: PathPoint

    if (startingNewSubpath) {
      // 即使已有历史路径点，只要当前不在绘制流程，就以 M 开启新的子路径
      newPoint = {
        x: pos.x,
        y: pos.y,
        type: 'M',
        id: this.generatePointId(),
      }
    } else if (updatedPoints.length === 0) {
      newPoint = {
        x: pos.x,
        y: pos.y,
        type: 'M',
        id: this.generatePointId(),
      }
    } else if (shouldCreateCurve) {
      // 曲线点：与预览线控制逻辑一致
      const controlPoints = this.calculateControlPoints(lastPoint!, pos)

      // 计算入射控制点（初始贴近终点，后续拖拽对称生成）
      let cp1: { x: number; y: number }

      if (controlPoints) {
        // 预览终点控制退化为终点；初始 cp1 贴近终点，避免强弯
        cp1 = { x: pos.x, y: pos.y }
      } else {
        // 无前置控制柄：使用默认控制点
        cp1 = {
          x: pos.x - (pos.x - lastPoint!.x) * 0.33,
          y: pos.y - (pos.y - lastPoint!.y) * 0.33,
        }
      }

      newPoint = {
        x: pos.x,
        y: pos.y,
        type: 'C',
        cp1: cp1,
        id: this.generatePointId(),
      }
    } else {
      newPoint = {
        x: pos.x,
        y: pos.y,
        type: 'L',
        id: this.generatePointId(),
      }
    }

    // 设置拖拽状态
    this.dragState.value = {
      mode: 'creating_curve',
      isCreatingNewPoint: true,
      startPos: pos,
      currentPos: pos,
    }

    this.isDrawing.value = true
    this.pathPoints.value = [...updatedPoints, newPoint]

    this.updateVisualization()
  }

  private handleCreateModeMouseMove(pos: { x: number; y: number }) {
    const dragState = this.dragState.value

    if (dragState.mode === 'creating_curve' && dragState.isCreatingNewPoint) {
      this.handleCurveCreation(pos)
    } else if (this.isDrawing.value) {
      this.updatePreview(pos)
    }
  }

  private handleCreateModeMouseUp(pos: { x: number; y: number }, _evt: MouseEvent) {
    const dragState = this.dragState.value

    if (dragState.mode === 'creating_curve' && dragState.isCreatingNewPoint) {
      this.finalizeCurveCreation(pos)
    }

    // 鼠标释放后，若仍处于绘制流程，则立刻更新预览线（无需等待鼠标移动）
    if (this.isDrawing.value) {
      this.updatePreview(pos)
    }

    this.dragState.value = { mode: 'none' }
    // 拖拽流程结束后再重建段命中，避免拖拽过程反复销毁/创建
    this.scheduleRebuildSegmentHitShapes()
  }

  // 编辑模式事件

  private handleEditModeMouseDown(
    pos: { x: number; y: number },
    _target: unknown,
    evt: MouseEvent
  ) {
    // 检查是否点击在控制点上
    const controlInfo = this.findClickedControl(pos)
    if (controlInfo) {
      this.startControlDrag(controlInfo, pos)
      return
    }

    // 检查是否点击在路径点上
    const pointIndex = this.findClickedPoint(pos)
    if (pointIndex !== -1) {
      this.selectPoint(pointIndex, evt.shiftKey)
      this.startPointDrag(pointIndex, pos)
      return
    }

    // 若当前存在段中点预览，则优先插入新点
    if (this.hoverPreviewPoint.value) {
      this.addPointAtPosition(this.hoverPreviewPoint.value)
      return
    }

    // 点击在空白处 - 清除选择
    this.clearSelection()
  }

  private handleEditModeMouseMove(pos: { x: number; y: number }, evt?: MouseEvent) {
    const dragState = this.dragState.value

    if (dragState.mode === 'point' && dragState.pointIndex !== undefined) {
      this.updatePointPosition(dragState.pointIndex, pos)
    } else if (
      dragState.mode === 'control' &&
      dragState.pointIndex !== undefined &&
      dragState.controlType
    ) {
      // 检测修饰键状态
      const modifierKeys = {
        shift: evt?.shiftKey || false,
        alt: evt?.altKey || false,
        cmd: evt?.metaKey || evt?.ctrlKey || false,
      }

      this.updateControlPosition(
        dragState.pointIndex,
        dragState.controlType,
        pos,
        this.handlesSymmetryMode.value,
        modifierKeys
      )
    }
  }

  private handleEditModeMouseUp(_pos: { x: number; y: number }, _evt: MouseEvent) {
    this.dragState.value = { mode: 'none' }
    this.scheduleRebuildSegmentHitShapes()
  }

  // 辅助方法

  private findClickedPoint(pos: { x: number; y: number }): number {
    const points = this.pathPoints.value
    for (let i = 0; i < points.length; i++) {
      const point = points[i]
      const distance = Math.hypot(pos.x - point.x, pos.y - point.y)
      if (distance <= this.CLICK_TOLERANCE) return i
    }
    return -1
  }

  private findClickedControl(pos: {
    x: number
    y: number
  }): { pointIndex: number; controlType: 'cp1' | 'cp2' } | null {
    const points = this.pathPoints.value
    for (let i = 0; i < points.length; i++) {
      const point = points[i]
      if (point.cp1) {
        const distance = Math.hypot(pos.x - point.cp1.x, pos.y - point.cp1.y)
        if (distance <= this.CLICK_TOLERANCE) {
          return { pointIndex: i, controlType: 'cp1' }
        }
      }
      if (point.cp2) {
        const distance = Math.hypot(pos.x - point.cp2.x, pos.y - point.cp2.y)
        if (distance <= this.CLICK_TOLERANCE) {
          return { pointIndex: i, controlType: 'cp2' }
        }
      }
    }
    return null
  }

  private handleCurveCreation(pos: { x: number; y: number }) {
    const points = this.pathPoints.value
    if (points.length === 0) return

    const lastPointIndex = points.length - 1
    const lastPoint = points[lastPointIndex]
    const dragStart = this.dragState.value.startPos
    if (!dragStart) return

    const dx = pos.x - dragStart.x
    const dy = pos.y - dragStart.y

    const dragDistance = Math.hypot(dx, dy)
    if (dragDistance < 5) {
      return
    }

    // 曲线创建逻辑：创建对称的控制柄（钢笔工具按下并拖动时）
    const updatedPoints = [...points]

    // 计算控制柄长度，基于拖拽距离（不限制最大长度）
    const controlLength = Math.max(dragDistance, 1) // 最小长度1px，确保控制柄可见
    const angle = Math.atan2(dy, dx)

    if (lastPoint.type === 'M') {
      // 新子路径的首个点：保留为 M，创建双向对称控制柄（符合标准钢笔工具行为）
      updatedPoints[lastPointIndex] = {
        ...lastPoint,
        cp1: {
          x: lastPoint.x - Math.cos(angle) * controlLength,
          y: lastPoint.y - Math.sin(angle) * controlLength,
        },
        cp2: {
          x: lastPoint.x + Math.cos(angle) * controlLength,
          y: lastPoint.y + Math.sin(angle) * controlLength,
        },
      }
    } else {
      // 普通情况：当前锚点设置为曲线点，并创建两侧对称把手
      updatedPoints[lastPointIndex] = {
        ...lastPoint,
        type: 'C',
        cp1: {
          x: lastPoint.x - Math.cos(angle) * controlLength,
          y: lastPoint.y - Math.sin(angle) * controlLength,
        },
        cp2: {
          x: lastPoint.x + Math.cos(angle) * controlLength,
          y: lastPoint.y + Math.sin(angle) * controlLength,
        },
      }
    }

    this.pathPoints.value = updatedPoints
    this.updateVisualization()
  }

  private finalizeCurveCreation(_pos: { x: number; y: number }) {
    this.updateVisualization()
  }

  private selectPoint(index: number, addToSelection: boolean = false) {
    if (addToSelection) {
      // TODO: 实现多选逻辑
    } else {
      this.selectedPointIndex.value = index
    }
    this.updateHighlightPath()
    this.updateVisualization()
  }

  private clearSelection() {
    this.selectedPointIndex.value = null
    this.updateHighlightPath()
    this.updateVisualization()
  }

  /** 更新高亮路径的显示状态 */
  private updateHighlightPath() {
    if (!this.highlightShape) return

    const selectedIndex = this.selectedPointIndex.value
    const hasSelection = selectedIndex !== null && this.mode.value === 'edit'
    const segments = this.getSelectedPointSegments()

    if (hasSelection && segments.length > 0) {
      // 更新高亮路径的数据与线宽
      const dParts: string[] = []
      for (const seg of segments) {
        const segPath = this.buildSegmentPathData(
          this.pathPoints.value,
          seg.startIndex,
          this.pathClosed.value
        )
        dParts.push(segPath)
      }
      const d = dParts.join(' ')
      if (d !== this.lastHighlightData) {
        this.highlightShape.data(d)
        this.lastHighlightData = d
      }
      this.highlightShape.strokeWidth((this.strokeWidthState.value || 1) + 2)
      this.highlightShape.visible(true)
      this.requestDraw()
    } else {
      this.highlightShape.visible(false)
      this.requestDraw()
    }
  }

  /** 更新悬浮高亮路径的显示状态 */
  private updateHoverHighlightPath() {
    if (!this.hoverHighlightShape) return

    const hoverInfo = this.hoveredPathIndex.value

    if (hoverInfo) {
      // 计算该段路径数据
      const { pathIndex, segmentIndex } = hoverInfo
      let points: PathPoint[] = []
      let closed = false

      if (pathIndex === -1) {
        points = this.pathPoints.value
        closed = this.pathClosed.value
      } else {
        const cp = this.completedPaths.value[pathIndex]
        if (cp) {
          points = cp.points
          closed = cp.closed
        }
      }

      if (points.length > 0 && segmentIndex >= 0) {
        const d = this.buildSegmentPathData(points, segmentIndex, closed)
        if (d !== this.lastHoverHighlightData) {
          this.hoverHighlightShape.data(d)
          this.lastHoverHighlightData = d
        }
        this.hoverHighlightShape.strokeWidth((this.strokeWidthState.value || 1) + 1)
        this.hoverHighlightShape.visible(true)
        this.requestDraw()
      } else {
        this.hoverHighlightShape.visible(false)
        this.requestDraw()
      }
    } else {
      this.hoverHighlightShape.visible(false)
      this.requestDraw()
    }
  }

  /** 更新悬浮预览点显示 */
  private updateHoverPreviewPoint() {
    if (!this.hoverPreviewPointShape) return

    const previewPoint = this.hoverPreviewPoint.value
    const mode = this.mode.value

    // 只在编辑模式下显示预览点
    if (previewPoint && mode === 'edit') {
      this.hoverPreviewPointShape.x(previewPoint.x)
      this.hoverPreviewPointShape.y(previewPoint.y)
      this.hoverPreviewPointShape.visible(true)
      // 视觉反馈：根据是否可点击调整透明度和半径
      this.hoverPreviewPointShape.opacity(0.9)
      this.hoverPreviewPointShape.radius(4)
      this.requestDraw()
    } else {
      this.hoverPreviewPointShape.visible(false)
      this.requestDraw()
    }
  }

  private startPointDrag(pointIndex: number, pos: { x: number; y: number }) {
    this.dragState.value = {
      mode: 'point',
      pointIndex,
      startPos: pos,
    }
    // 拖拽开始：暂停命中段重建
  }

  private startControlDrag(
    controlInfo: { pointIndex: number; controlType: 'cp1' | 'cp2' },
    pos: { x: number; y: number }
  ) {
    this.dragState.value = {
      mode: 'control',
      pointIndex: controlInfo.pointIndex,
      controlType: controlInfo.controlType,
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
    symmetryMode: 'full' | 'angle' | 'length' | 'independent' = 'full',
    modifierKeys: { shift?: boolean; alt?: boolean; cmd?: boolean } = {}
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
        newOtherControl = this.mirrorAround(anchor, draggedControl)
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
          newOtherControl = this.mirrorAround(anchor, draggedControl)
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
          newOtherControl = this.mirrorAround(anchor, draggedControl)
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

  /** 闭合当前路径并移动到已完成集合 */
  private closePath() {
    this.pathClosed.value = true
    this.isDrawing.value = false
    this.previewLine?.visible(false)

    // 闭合后移动到已完成集合
    if (this.pathPoints.value.length > 0) {
      this.completedPaths.value = [
        ...this.completedPaths.value,
        { points: [...this.pathPoints.value], closed: true },
      ]

      // 触发完成事件
      this.emitPathFinished(true)

      // 重置当前路径状态
      this.pathPoints.value = []
      this.pathClosed.value = false
    }

    this.updateVisualization()
  }

  /** 完成当前路径（不闭合）并移动到已完成集合 */
  private finishPath() {
    this.isDrawing.value = false
    this.previewLine?.visible(false)

    // 完成后移动到已完成集合
    if (this.pathPoints.value.length > 0) {
      this.completedPaths.value = [
        ...this.completedPaths.value,
        { points: [...this.pathPoints.value], closed: false },
      ]

      // 触发完成事件
      this.emitPathFinished(false)

      // 重置当前路径状态
      this.pathPoints.value = []
      this.pathClosed.value = false
    }

    this.requestDraw()
    this.emitPathUpdated()
  }

  /** 进入编辑模式；若无当前路径，载入最后一条已完成路径 */
  private enterEditMode() {
    // 若当前没有可编辑的路径，尝试从已完成路径中载入最后一条
    if (this.pathPoints.value.length === 0 && this.completedPaths.value.length > 0) {
      this.loadCompletedPathForEditing(this.completedPaths.value.length - 1)
    }

    this.mode.value = 'edit'
    this.isDrawing.value = false
    this.previewLine?.visible(false)
    this.updateHighlightPath()
    this.updateVisualization()
  }

  // 节点类型切换

  /** 切换节点类型（直线/曲线） */
  togglePointType(pointIndex: number) {
    const points = this.pathPoints.value
    if (pointIndex < 0 || pointIndex >= points.length) return

    const point = points[pointIndex]
    const updatedPoints = [...points]

    if (point.type === 'L') {
      this.convertToSmooth(updatedPoints, pointIndex)
    } else if (point.type === 'C') {
      this.convertToCorner(updatedPoints, pointIndex)
    }

    this.pathPoints.value = updatedPoints
    this.updateVisualization()
  }

  /** 将直线节点转换为平滑曲线节点 */
  private convertToSmooth(points: PathPoint[], pointIndex: number) {
    const point = points[pointIndex]
    const prevPoint = pointIndex > 0 ? points[pointIndex - 1] : null
    const nextPoint = pointIndex < points.length - 1 ? points[pointIndex + 1] : null

    let cp1: { x: number; y: number } | undefined
    let cp2: { x: number; y: number } | undefined

    if (prevPoint && nextPoint) {
      const dx = nextPoint.x - prevPoint.x
      const dy = nextPoint.y - prevPoint.y
      const length = Math.hypot(dx, dy) * 0.25
      const angle = Math.atan2(dy, dx)

      cp1 = {
        x: point.x - Math.cos(angle) * length,
        y: point.y - Math.sin(angle) * length,
      }
      cp2 = {
        x: point.x + Math.cos(angle) * length,
        y: point.y + Math.sin(angle) * length,
      }
    } else if (prevPoint) {
      const dx = point.x - prevPoint.x
      const dy = point.y - prevPoint.y
      const length = Math.hypot(dx, dy) * 0.33
      const angle = Math.atan2(dy, dx)

      cp1 = {
        x: point.x - Math.cos(angle) * length,
        y: point.y - Math.sin(angle) * length,
      }
      cp2 = {
        x: point.x + Math.cos(angle) * length,
        y: point.y + Math.sin(angle) * length,
      }
    } else if (nextPoint) {
      const dx = nextPoint.x - point.x
      const dy = nextPoint.y - point.y
      const length = Math.hypot(dx, dy) * 0.33
      const angle = Math.atan2(dy, dx)

      cp1 = {
        x: point.x - Math.cos(angle) * length,
        y: point.y - Math.sin(angle) * length,
      }
      cp2 = {
        x: point.x + Math.cos(angle) * length,
        y: point.y + Math.sin(angle) * length,
      }
    }

    points[pointIndex] = {
      ...point,
      type: 'C',
      cp1,
      cp2,
    }
  }

  /** 将曲线节点转换为直线节点（拐角） */
  private convertToCorner(points: PathPoint[], pointIndex: number) {
    const point = points[pointIndex]
    points[pointIndex] = {
      ...point,
      type: 'L',
      cp1: undefined,
      cp2: undefined,
    }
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
    if (!this.layer || !this.segmentHitGroup) return

    // 仅在编辑模式、非拖拽且非绘制时开启命中监听
    const activeForHover = this.activeForHover.value
    this.segmentHitGroup.listening(activeForHover)
    this.segmentHitGroup.visible(true)
    // 只绑定一次 group 级别的 mouseleave，用于在离开整个命中区域时清理
    this.segmentHitGroup.off('mouseleave')
    this.segmentHitGroup.on('mouseleave', () => {
      if (this.stage) this.stage.container()!.style.cursor = 'crosshair'
      this.clearPathHover()
    })

    // 若当前不需要 hover 命中，跳过重建，降低频繁更新的开销
    if (!activeForHover) return

    // 清空旧的段命中形状
    this.segmentHitGroup.destroyChildren()

    const addShapeForSegment = (
      points: PathPoint[],
      closed: boolean,
      pathIndex: number,
      segmentIndex: number
    ) => {
      if (points.length < 2) return
      const d = this.buildSegmentPathData(points, segmentIndex, closed)
      if (!d) return

      const hitWidth = (this.strokeWidthState.value || 1) + this.SEGMENT_HIT_EXTRA

      const segShape = new Konva.Path({
        data: d,
        stroke: '#000000',
        strokeWidth: Math.max(this.strokeWidthState.value || 1, 1),
        lineCap: 'round',
        lineJoin: 'round',
        opacity: 0.001, // 几乎不可见，但仍参与可视与命中绘制
        hitStrokeWidth: hitWidth,
        perfectDrawEnabled: false,
        shadowForStrokeEnabled: false,
        listening: activeForHover,
      })

      // 悬浮时更新预览点与高亮段
      const onHover = () => {
        const isClosing = segmentIndex === points.length - 1 && closed && points.length > 2
        const start = points[segmentIndex]
        const end = isClosing ? points[0] : points[segmentIndex + 1]
        const mid = this.calculateSegmentMidPoint(start, end)
        this.hoverPreviewPoint.value = {
          x: mid.x,
          y: mid.y,
          pathIndex,
          segmentIndex,
          t: mid.t,
        }
        this.setPathHover({ pathIndex, segmentIndex })
        if (this.stage) this.stage.container()!.style.cursor = 'pointer'
      }

      segShape.on('mouseenter', onHover)
      segShape.on('mousemove', onHover)

      // 点击段中点插入点
      segShape.on('click', () => {
        const previewPoint = this.hoverPreviewPoint.value
        if (previewPoint) {
          this.addPointAtPosition(previewPoint)
        }
      })

      this.segmentHitGroup!.add(segShape)
    }

    // 为已完成路径创建段命中
    for (let p = 0; p < this.completedPaths.value.length; p++) {
      const cp = this.completedPaths.value[p]
      const pts = cp.points
      for (let s = 0; s < pts.length - 1; s++) addShapeForSegment(pts, cp.closed, p, s)
      if (cp.closed && pts.length > 2) addShapeForSegment(pts, true, p, pts.length - 1)
    }

    // 为当前编辑路径创建段命中
    const curr = this.pathPoints.value
    if (curr.length > 1) {
      for (let s = 0; s < curr.length - 1; s++)
        addShapeForSegment(curr, this.pathClosed.value, -1, s)
      if (this.pathClosed.value && curr.length > 2)
        addShapeForSegment(curr, true, -1, curr.length - 1)
    }

    this.requestDraw()
  }

  /** 刷新锚点可视化（抓手） */
  private updatePointGrips() {
    // 清除现有的点抓手
    this.pointGripsGroup?.destroyChildren()

    const points = this.pathPoints.value
    const selectedIndex = this.selectedPointIndex.value

    points.forEach((point, index) => {
      const isSelected = index === selectedIndex
      const grip = new Konva.Circle({
        x: point.x,
        y: point.y,
        radius: this.GRIP_RADIUS,
        fill: isSelected ? '#ef4444' : '#2563eb',
        stroke: '#ffffff',
        strokeWidth: 2,
        visible: this.mode.value === 'edit' || this.isDrawing.value,
        perfectDrawEnabled: false,
        draggable: this.mode.value === 'edit',
      })

      // 仅编辑模式可拖拽
      if (this.mode.value === 'edit') {
        grip.on('dragstart', () => {
          this.selectPoint(index)
          this.startPointDrag(index, { x: point.x, y: point.y })
        })

        grip.on('dragmove', () => {
          const pos = grip.position()
          this.updatePointPosition(index, pos)
        })

        grip.on('dragend', () => {
          this.dragState.value = { mode: 'none' }
        })
      }

      this.pointGripsGroup?.add(grip)
    })
  }

  /** 刷新控制柄可视化 */
  private updateControlGrips() {
    // 清除现有的控制点抓手
    this.controlGripsGroup?.destroyChildren()

    const points = this.pathPoints.value
    const selectedIndex = this.selectedPointIndex.value
    const isEdit = this.mode.value === 'edit'

    // 编辑模式：按选择规则显示并可交互
    if (isEdit) {
      points.forEach((point, index) => {
        const shouldShow = point.type === 'C' && (selectedIndex === null || selectedIndex === index)
        if (shouldShow) {
          this.createControlVisualization(point, index, true)
        }
      })
    }

    // 创建模式：绘制中显示最后一个点的控制柄
    if (!isEdit && this.isDrawing.value && points.length > 0) {
      const lastIndex = points.length - 1
      const lastPoint = points[lastIndex]
      // 支持任何有控制柄的点类型（包括M类型的点，因为拖拽时会添加控制柄）
      if (lastPoint.cp1 || lastPoint.cp2) {
        this.createControlVisualization(lastPoint, lastIndex, false)
      }
    }
  }

  /** 创建单个点的控制柄与连线可视化 */
  private createControlVisualization(point: PathPoint, index: number, interactive: boolean = true) {
    if (!point.cp1 || !point.cp2) return

    // 控制线1
    const line1 = new Konva.Line({
      points: [point.x, point.y, point.cp1.x, point.cp1.y],
      stroke: '#94a3b8',
      strokeWidth: 1,
      dash: [3, 3],
      perfectDrawEnabled: false,
      listening: false,
    })
    this.controlGripsGroup?.add(line1)

    // 控制线2
    const line2 = new Konva.Line({
      points: [point.x, point.y, point.cp2.x, point.cp2.y],
      stroke: '#94a3b8',
      strokeWidth: 1,
      dash: [3, 3],
      perfectDrawEnabled: false,
      listening: false,
    })
    this.controlGripsGroup?.add(line2)

    // 控制点1
    const cp1 = new Konva.Circle({
      x: point.cp1.x,
      y: point.cp1.y,
      radius: this.CONTROL_RADIUS,
      fill: '#ef4444',
      stroke: '#ffffff',
      strokeWidth: 1,
      perfectDrawEnabled: false,
      draggable: interactive,
      listening: interactive,
    })
    if (interactive) {
      cp1.on('dragmove', evt => {
        const pos = cp1.position()
        // 从 Konva 事件中获取修饰键状态
        const modifierKeys = {
          shift: evt.evt?.shiftKey || false,
          alt: evt.evt?.altKey || false,
          cmd: evt.evt?.metaKey || evt.evt?.ctrlKey || false,
        }
        this.updateControlPosition(index, 'cp1', pos, this.handlesSymmetryMode.value, modifierKeys)
      })
    }

    this.controlGripsGroup?.add(cp1)

    // 控制点2
    const cp2 = new Konva.Circle({
      x: point.cp2.x,
      y: point.cp2.y,
      radius: this.CONTROL_RADIUS,
      fill: '#3b82f6',
      stroke: '#ffffff',
      strokeWidth: 1,
      perfectDrawEnabled: false,
      draggable: interactive,
      listening: interactive,
    })
    if (interactive) {
      cp2.on('dragmove', evt => {
        const pos = cp2.position()
        // 从 Konva 事件中获取修饰键状态
        const modifierKeys = {
          shift: evt.evt?.shiftKey || false,
          alt: evt.evt?.altKey || false,
          cmd: evt.evt?.metaKey || evt.evt?.ctrlKey || false,
        }
        this.updateControlPosition(index, 'cp2', pos, this.handlesSymmetryMode.value, modifierKeys)
      })
    }

    this.controlGripsGroup?.add(cp2)
  }
  // 工具栏操作

  /** 新建路径（保存当前、重置状态、进入创建） */
  newPath() {
    // 如果当前有路径，先保存到已完成路径中
    if (this.pathPoints.value.length > 0) {
      this.completedPaths.value = [
        ...this.completedPaths.value,
        { points: [...this.pathPoints.value], closed: this.pathClosed.value },
      ]
    }

    this.pathPoints.value = []
    this.mode.value = 'create'
    this.selectedPointIndex.value = null
    this.pathClosed.value = false
    this.isDrawing.value = false
    this.dragState.value = { mode: 'none' }
    this.updateVisualization()
  }

  /** 切换创建/编辑模式 */
  toggleMode() {
    const next = this.mode.value === 'create' ? 'edit' : 'create'
    if (
      next === 'edit' &&
      this.pathPoints.value.length === 0 &&
      this.completedPaths.value.length > 0
    ) {
      // 切到编辑模式时，若当前无路径，自动载入最后一条已完成路径
      this.loadCompletedPathForEditing(this.completedPaths.value.length - 1)
    }
    this.mode.value = next
    this.selectedPointIndex.value = null
    this.updateHighlightPath()
    this.updateVisualization()
  }

  /** 清空所有路径与状态 */
  clearPath() {
    this.pathPoints.value = []
    this.completedPaths.value = [] // 清空所有路径包括已完成的
    this.selectedPointIndex.value = null
    this.updateHighlightPath()
    this.updateVisualization()
    this.emitPathCleared()
  }

  // 已完成路径载入

  /** 将指定已完成路径载入为当前可编辑路径 */
  private loadCompletedPathForEditing(pathIndex: number) {
    const items = this.completedPaths.value
    if (pathIndex < 0 || pathIndex >= items.length) return
    const picked = items[pathIndex]
    this.pathPoints.value = [...picked.points.map(p => ({ ...p }))]
    // 从完成列表移除，避免重复渲染
    this.completedPaths.value = items.filter((_, i) => i !== pathIndex)
    this.pathClosed.value = picked.closed
    this.selectedPointIndex.value = null
    this.isDrawing.value = false
    this.updateHighlightPath()
    this.updateVisualization()
  }

  // 节点编辑功能

  /** 删除当前选中节点 */
  deleteSelectedNode() {
    const selectedIndex = this.selectedPointIndex.value
    if (selectedIndex === null) return

    const points = this.pathPoints.value
    if (points.length <= 1) {
      this.clearPath()
      return
    }

    const updatedPoints = points.filter((_, index) => index !== selectedIndex)

    if (selectedIndex === 0 && updatedPoints.length > 0) {
      updatedPoints[0] = { ...updatedPoints[0], type: 'M' }
    }

    this.pathPoints.value = updatedPoints
    this.selectedPointIndex.value = null
    this.updateHighlightPath()
    this.updateVisualization()
  }

  /** 开启/关闭当前路径闭合状态 */
  closeOpenPath() {
    if (this.pathClosed.value) {
      this.pathClosed.value = false
    } else {
      this.pathClosed.value = true
    }
    this.updateVisualization()
  }

  // SVG 路径生成

  /** 导出所有路径的 SVG path 字符串 */
  exportSVGPaths(): string[] {
    const allPaths: string[] = []

    // 导出已完成的路径
    this.completedPaths.value.forEach(item => {
      const svgPath = this.generateSVGPathFromPoints(item.points, item.closed)
      if (svgPath) allPaths.push(svgPath)
    })

    // 导出当前编辑中的路径（如果有的话）
    if (this.pathPoints.value.length > 0) {
      const svgPath = this.generateSVGPath() // 使用generateSVGPath方法
      if (svgPath) allPaths.push(svgPath)
    }

    return allPaths
  }

  /** 导出当前编辑路径的 SVG path 字符串 */
  private generateSVGPath(): string {
    return this.generateSVGPathFromPoints(this.pathPoints.value, this.pathClosed.value)
  }

  /**
   * 按点序列生成 SVG path 字符串
   * isClosed: 是否闭合
   */
  private generateSVGPathFromPoints(points: PathPoint[], isClosed: boolean): string {
    if (points.length === 0) return ''

    let pathData = ''

    points.forEach((point, index) => {
      switch (point.type) {
        case 'M':
          pathData += `M ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
          break
        case 'L':
          pathData += ` L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
          break
        case 'C':
          if (point.cp1) {
            const prevPoint = index > 0 ? points[index - 1] : null

            // 使用统一的控制点计算逻辑 - 与Canvas绘制保持一致
            const firstControl = prevPoint
              ? this.computeFirstControl(prevPoint, point)
              : { x: point.x, y: point.y }

            // 保留小数点后两位以减少路径数据大小
            pathData += ` C ${firstControl.x.toFixed(2)} ${firstControl.y.toFixed(
              2
            )} ${point.cp1.x.toFixed(2)} ${point.cp1.y.toFixed(2)} ${point.x.toFixed(
              2
            )} ${point.y.toFixed(2)}`
          } else {
            pathData += ` L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
          }
          break
      }
    })

    if (isClosed) {
      const firstPoint = points[0]
      const lastPoint = points[points.length - 1]
      if (points.length > 1) {
        const firstControl = this.computeFirstControl(lastPoint, firstPoint)
        const endControl = firstPoint.cp1
          ? { x: firstPoint.cp1.x, y: firstPoint.cp1.y }
          : { x: firstPoint.x, y: firstPoint.y }
        const shouldUseBezier = !!(lastPoint.cp2 || firstPoint.cp1)
        if (shouldUseBezier) {
          pathData += ` C ${firstControl.x.toFixed(2)} ${firstControl.y.toFixed(
            2
          )} ${endControl.x.toFixed(2)} ${endControl.y.toFixed(2)} ${firstPoint.x.toFixed(
            2
          )} ${firstPoint.y.toFixed(2)}`
        } else {
          pathData += ` L ${firstPoint.x.toFixed(2)} ${firstPoint.y.toFixed(2)}`
        }
      }
      pathData += ' Z'
    }

    return pathData.trim()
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

  handlePropertyPanelDashPresetChange = (preset: 'solid' | 'dashed' | 'dotted') => {
    this.dashPreset.value = preset
  }
  override render() {
    // 仅承担钢笔逻辑与事件，不负责布局与子视图渲染
    return <div style="display:none"></div>
  }
}
