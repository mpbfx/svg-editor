/**
 * 组件: PenTool
 * 说明: 基于 Konva 的钢笔工具，支持路径创建/编辑、贝塞尔控制柄预览与 SVG 导出。
 * 设计: 使用信号管理状态；当前路径与已完成路径分离；批量绘制提升性能。
 */
import Konva from 'konva'
import { tag, signal, Component } from 'omi'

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

  // 线条样式状态
  strokeWidthState = signal<number>(this.props.strokeWidth || 1)
  dashPreset = signal<'solid' | 'dashed' | 'dotted'>(
    Array.isArray(this.props.strokeDash) && this.props.strokeDash.length > 0
      ? JSON.stringify(this.props.strokeDash) === JSON.stringify([8, 4])
        ? 'dashed'
        : 'dotted'
      : 'solid'
  )

  // Konva 实例
  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null

  // 主路径形状（自定义 Shape，统一批量绘制）
  private pathShape: Konva.Shape | null = null

  // 预览线（Konva.Line，支持 bezier）
  private previewLine: Konva.Line | null = null

  // 控制柄分组（点与控制柄）
  private pointGripsGroup: Konva.Group | null = null
  private controlGripsGroup: Konva.Group | null = null

  // 常量
  private readonly GRIP_RADIUS = 4
  private readonly CONTROL_RADIUS = 3
  private readonly CLICK_TOLERANCE = 6

  static override css = `
    :host {
      display: block;
      position: relative;
    }
    .pen-tool-container {
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      overflow: hidden;
      background: #ffffff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    }
    .toolbar {
      padding: 12px;
      background: #f9fafb;
      border-bottom: 1px solid #e5e7eb;
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .toolbar button {
      padding: 6px 12px;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      background: #ffffff;
      color: #374151;
      cursor: pointer;
      font-size: 14px;
      transition: all 0.2s ease;
    }
    .toolbar button:hover {
      background: #f3f4f6;
      border-color: #9ca3af;
    }
    .toolbar button.active {
      background: #2563eb;
      color: #ffffff;
      border-color: #2563eb;
    }
    .toolbar .separator {
      width: 1px;
      height: 24px;
      background: #e5e7eb;
      margin: 0 4px;
    }
    .status {
      margin-left: auto;
      color: #6b7280;
      font-size: 12px;
    }
    .canvas-container {
      position: relative;
      background: #ffffff;
    }
  `

  override installed() {
    this.initKonva()
    this.bindKeyboardEvents()
  }

  override uninstall() {
    if (this.stage) {
      this.stage.destroy()
    }
    this.unbindKeyboardEvents()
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

  /** 初始化 Konva 舞台与图层 */
  private initKonva() {
    const container = this.shadowRoot?.querySelector('.canvas-container') as HTMLDivElement
    if (!container) return

    // 创建Stage
    this.stage = new Konva.Stage({
      container,
      width: this.props.width || 800,
      height: this.props.height || 600,
    })

    // 创建Layer
    this.layer = new Konva.Layer()
    this.stage.add(this.layer)

    // 使用Konva.Shape创建自定义路径形状，性能更好
    this.pathShape = new Konva.Shape({
      sceneFunc: (context, shape) => {
        this.drawCustomPath(context)
        context.fillStrokeShape(shape)
      },
      stroke: this.props.strokeColor || '#2563eb',
      strokeWidth: this.strokeWidthState.value,
      dash: this.getDashArray(),
      fill: 'transparent',
      lineCap: 'round',
      lineJoin: 'round',
    })
    this.layer.add(this.pathShape)

    // 创建预览线（支持贝塞尔）
    this.previewLine = new Konva.Line({
      stroke: '#94a3b8',
      strokeWidth: 1,
      dash: [5, 5],
      visible: false,
      bezier: false, // 动态设置
    })
    this.layer.add(this.previewLine)

    // 创建Group管理控制点，提高性能
    this.pointGripsGroup = new Konva.Group()
    this.controlGripsGroup = new Konva.Group()
    this.layer.add(this.pointGripsGroup)
    this.layer.add(this.controlGripsGroup)

    // 绑定事件
    this.bindEvents()
    this.layer.draw()
  }

  private getDashArray(): number[] {
    switch (this.dashPreset.value) {
      case 'dashed':
        return [8, 4]
      case 'dotted':
        return [2, 4]
      default:
        return []
    }
  }

  /** 应用线条样式到主路径形状 */
  private applyStrokeStyle() {
    if (!this.pathShape) return
    this.pathShape.strokeWidth(this.strokeWidthState.value)
    this.pathShape.dash(this.getDashArray())
    this.layer?.batchDraw()
  }

  /** 使用 Konva 原生 Canvas API 绘制所有路径 */
  private drawCustomPath(context: Konva.Context) {
    // 合并绘制：一次 beginPath，避免后绘制清空之前路径
    context.beginPath()

    // 已完成路径
    this.completedPaths.value.forEach(completed => {
      if (completed.points.length === 0) return
      this.drawSinglePath(context, completed.points, completed.closed)
    })

    // 当前编辑路径
    const currentPoints = this.pathPoints.value
    if (currentPoints.length > 0) {
      this.drawSinglePath(context, currentPoints, false) // false表示编辑中的路径
    }
  }

  /** 绘制单条路径 */
  private drawSinglePath(context: Konva.Context, points: PathPoint[], isCompleted: boolean) {
    if (points.length === 0) return

    points.forEach((point, index) => {
      switch (point.type) {
        case 'M':
          context.moveTo(point.x, point.y)
          break
        case 'L':
          context.lineTo(point.x, point.y)
          break
        case 'C':
          if (point.cp1) {
            const prevPoint = index > 0 ? points[index - 1] : null

            // 段首控制点使用上一个点的 cp2；缺省退化为 prev 坐标（尖角）
            const firstControl = prevPoint
              ? this.computeFirstControl(prevPoint, point)
              : { x: point.x, y: point.y }

            // 使用 bezierCurveTo
            context.bezierCurveTo(
              firstControl.x,
              firstControl.y,
              point.cp1.x,
              point.cp1.y,
              point.x,
              point.y
            )
          } else {
            // 无控制点：直线
            context.lineTo(point.x, point.y)
          }
          break
      }
    })

    // 完成路径总是闭合；编辑中的依据 pathClosed
    const shouldClosePath =
      isCompleted || (points === this.pathPoints.value && this.pathClosed.value)

    if (shouldClosePath) {
      const firstPoint = points[0]
      const lastPoint = points[points.length - 1]
      if (points.length > 1) {
        const firstControl = this.computeFirstControl(lastPoint, firstPoint)
        const endControl = firstPoint.cp1
          ? { x: firstPoint.cp1.x, y: firstPoint.cp1.y }
          : { x: firstPoint.x, y: firstPoint.y }
        const shouldUseBezier = !!(lastPoint.cp2 || firstPoint.cp1)
        if (shouldUseBezier) {
          context.bezierCurveTo(
            firstControl.x,
            firstControl.y,
            endControl.x,
            endControl.y,
            firstPoint.x,
            firstPoint.y
          )
        } else {
          context.lineTo(firstPoint.x, firstPoint.y)
        }
      }
      context.closePath()
    }
  }

  /** 绑定舞台事件（委托） */
  private bindEvents() {
    if (!this.stage || !this.layer) return

    // 使用Konva的事件委托，性能更好
    this.stage.on('mousedown touchstart', e => {
      e.evt.preventDefault()
      const pos = this.stage!.getPointerPosition()
      if (!pos) return

      const target = e.target

      if (this.mode.value === 'create' || this.isDrawing.value) {
        this.handleCreateModeMouseDown(pos, e.evt)
      } else {
        this.handleEditModeMouseDown(pos, target, e.evt)
      }
    })

    this.stage.on('mousemove touchmove', () => {
      const pos = this.stage!.getPointerPosition()
      if (!pos) return

      if (this.mode.value === 'create' || this.isDrawing.value) {
        this.handleCreateModeMouseMove(pos)
      } else {
        this.handleEditModeMouseMove(pos)
      }
    })

    this.stage.on('mouseup touchend', e => {
      const pos = this.stage!.getPointerPosition()
      if (!pos) return

      if (this.mode.value === 'create' || this.isDrawing.value) {
        this.handleCreateModeMouseUp(pos, e.evt)
      } else {
        this.handleEditModeMouseUp(pos, e.evt)
      }
    })

    // 右键完成路径（仅绘制中生效）
    this.stage.on('contextmenu', e => {
      if (this.isDrawing.value) {
        e.evt.preventDefault()
        this.finishPath()
      }
    })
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
        this.layer?.batchDraw()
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

      this.previewLine.visible(true)
      this.layer?.batchDraw()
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
    this.layer?.batchDraw()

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
        id: `point_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      }
    } else if (updatedPoints.length === 0) {
      newPoint = {
        x: pos.x,
        y: pos.y,
        type: 'M',
        id: `point_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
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
        id: `point_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      }
    } else {
      newPoint = {
        x: pos.x,
        y: pos.y,
        type: 'L',
        id: `point_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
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

    // 点击在空白处 - 清除选择
    this.clearSelection()
  }

  private handleEditModeMouseMove(pos: { x: number; y: number }) {
    const dragState = this.dragState.value

    if (dragState.mode === 'point' && dragState.pointIndex !== undefined) {
      this.updatePointPosition(dragState.pointIndex, pos)
    } else if (
      dragState.mode === 'control' &&
      dragState.pointIndex !== undefined &&
      dragState.controlType
    ) {
      this.updateControlPosition(dragState.pointIndex, dragState.controlType, pos)
    }
  }

  private handleEditModeMouseUp(_pos: { x: number; y: number }, _evt: MouseEvent) {
    this.dragState.value = { mode: 'none' }
  }

  // 辅助方法

  private findClickedPoint(pos: { x: number; y: number }): number {
    const points = this.pathPoints.value
    for (let i = 0; i < points.length; i++) {
      const point = points[i]
      const distance = Math.sqrt(Math.pow(pos.x - point.x, 2) + Math.pow(pos.y - point.y, 2))
      if (distance <= this.CLICK_TOLERANCE) {
        return i
      }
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
        const distance = Math.sqrt(
          Math.pow(pos.x - point.cp1.x, 2) + Math.pow(pos.y - point.cp1.y, 2)
        )
        if (distance <= this.CLICK_TOLERANCE) {
          return { pointIndex: i, controlType: 'cp1' }
        }
      }
      if (point.cp2) {
        const distance = Math.sqrt(
          Math.pow(pos.x - point.cp2.x, 2) + Math.pow(pos.y - point.cp2.y, 2)
        )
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

    const dragDistance = Math.sqrt(dx * dx + dy * dy)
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
    this.updateVisualization()
  }

  private clearSelection() {
    this.selectedPointIndex.value = null
    this.updateVisualization()
  }

  private startPointDrag(pointIndex: number, pos: { x: number; y: number }) {
    this.dragState.value = {
      mode: 'point',
      pointIndex,
      startPos: pos,
    }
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
    pos: { x: number; y: number }
  ) {
    const points = this.pathPoints.value
    const updatedPoints = [...points]
    const anchor = updatedPoints[pointIndex]

    // 被拖拽的控制柄
    const draggedControl = { x: pos.x, y: pos.y }

    // 与锚点向量
    const vx = draggedControl.x - anchor.x
    const vy = draggedControl.y - anchor.y

    // 对侧控制柄为关于锚点的镜像
    const mirrored = { x: anchor.x - vx, y: anchor.y - vy }

    // 同步两侧把手
    const nextPointState = {
      ...anchor,
      type: 'C' as const,
      cp1: controlType === 'cp1' ? draggedControl : anchor.cp1 || mirrored,
      cp2: controlType === 'cp2' ? draggedControl : anchor.cp2 || mirrored,
    }

    // 设置另一侧为镜像位置
    if (controlType === 'cp1') {
      nextPointState.cp2 = mirrored
    } else {
      nextPointState.cp1 = mirrored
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

    this.layer?.batchDraw()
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
    this.updateVisualization()
  }

  // 节点类型切换

  /** 切换节点类型（直线/曲线） */
  private togglePointType(pointIndex: number) {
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
      const length = Math.sqrt(dx * dx + dy * dy) * 0.25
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
      const length = Math.sqrt(dx * dx + dy * dy) * 0.33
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
      const length = Math.sqrt(dx * dx + dy * dy) * 0.33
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
    this.pathShape?.getLayer()?.batchDraw()
    this.updatePointGrips()
    this.updateControlGrips()
    this.layer?.batchDraw()
    this.emitPathUpdated()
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
      listening: false,
    })
    this.controlGripsGroup?.add(line1)

    // 控制线2
    const line2 = new Konva.Line({
      points: [point.x, point.y, point.cp2.x, point.cp2.y],
      stroke: '#94a3b8',
      strokeWidth: 1,
      dash: [3, 3],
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
      draggable: interactive,
      listening: interactive,
    })
    if (interactive) {
      cp1.on('dragmove', () => {
        const pos = cp1.position()
        this.updateControlPosition(index, 'cp1', pos)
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
      draggable: interactive,
      listening: interactive,
    })
    if (interactive) {
      cp2.on('dragmove', () => {
        const pos = cp2.position()
        this.updateControlPosition(index, 'cp2', pos)
      })
    }

    this.controlGripsGroup?.add(cp2)
  }
  // 工具栏操作

  /** 新建路径（保存当前、重置状态、进入创建） */
  private newPath() {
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
  private toggleMode() {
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
    this.updateVisualization()
  }

  /** 清空所有路径与状态 */
  private clearPath() {
    this.pathPoints.value = []
    this.completedPaths.value = [] // 清空所有路径包括已完成的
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
    this.updateVisualization()
  }

  // 节点编辑功能

  /** 删除当前选中节点 */
  private deleteSelectedNode() {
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
    this.updateVisualization()
  }

  /** 开启/关闭当前路径闭合状态 */
  private closeOpenPath() {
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
    const payload = {
      points: this.pathPoints.value,
      completedPaths: this.completedPaths.value,
      closed: this.pathClosed.value,
      mode: this.mode.value,
    }
    this.fire('pathUpdated', payload)
    this.props.onPathUpdated?.(payload)
  }

  /** 派发完成事件 */
  private emitPathFinished(closed: boolean) {
    const payload = {
      points: this.pathPoints.value,
      closed,
    }
    this.fire('pathFinished', payload)
    this.props.onPathFinished?.(payload)
  }

  /** 派发清空事件 */
  private emitPathCleared() {
    this.fire('pathCleared', {})
    this.props.onPathCleared?.()
  }
  override render() {
    const points = this.pathPoints.value
    const mode = this.mode.value
    const selectedIndex = this.selectedPointIndex.value
    const isPathClosed = this.pathClosed.value
    const isDrawing = this.isDrawing.value

    return (
      <div class="pen-tool-container" style={`width:${this.props.width || 800}px`}>
        <div class="toolbar">
          <button
            class={mode === 'create' && !isDrawing ? 'active' : ''}
            onclick={() => this.newPath()}
            title="新建路径 (Ctrl+N)"
          >
            新建路径
          </button>

          <button
            class={mode === 'edit' && !isDrawing ? 'active' : ''}
            onclick={() => this.toggleMode()}
            disabled={points.length === 0 && this.completedPaths.value.length === 0}
            title="切换编辑/创建模式"
          >
            {mode === 'create' ? '编辑模式' : '创建模式'}
          </button>

          <div class="separator"></div>

          {/* 线条样式 */}
          <label style="display:flex; align-items:center; gap:6px;">
            <span style="font-size:12px;color:#6b7280;">宽度</span>
            <input
              type="number"
              min="1"
              max="24"
              value={this.strokeWidthState.value}
              oninput={(e: Event) => {
                const target = e.target as HTMLInputElement
                const next = Math.max(1, Math.min(24, Number(target.value) || 1))
                this.strokeWidthState.value = next
                this.applyStrokeStyle()
              }}
              style="width:64px;padding:4px 6px;border:1px solid #d1d5db;border-radius:6px;"
            />
          </label>

          <label style="display:flex; align-items:center; gap:6px;">
            <span style="font-size:12px;color:#6b7280;">Dash</span>
            <select
              value={this.dashPreset.value}
              onchange={(e: Event) => {
                const select = e.target as HTMLSelectElement
                this.dashPreset.value = select.value as 'solid' | 'dashed' | 'dotted'
                this.applyStrokeStyle()
              }}
              style="padding:6px 8px;border:1px solid #d1d5db;border-radius:6px;"
            >
              <option value="solid">实线</option>
              <option value="dashed">虚线</option>
              <option value="dotted">点线</option>
            </select>
          </label>

          <div class="separator"></div>

          {/* 编辑模式专用工具 */}
          {mode === 'edit' && !isDrawing && (
            <>
              <button
                onclick={() => this.deleteSelectedNode()}
                disabled={selectedIndex === null}
                title="删除选中节点 (Delete)"
              >
                删除节点
              </button>

              <button
                onclick={() => {
                  if (selectedIndex !== null) {
                    this.togglePointType(selectedIndex)
                  }
                }}
                disabled={selectedIndex === null}
                title="切换节点类型"
              >
                {selectedIndex !== null && points[selectedIndex]?.type === 'C'
                  ? '转为直线'
                  : '转为曲线'}
              </button>

              <button
                onclick={() => this.closeOpenPath()}
                disabled={points.length < 3}
                title="开启/关闭路径"
              >
                {isPathClosed ? '打开路径' : '关闭路径'}
              </button>

              <div class="separator"></div>
            </>
          )}

          <button onclick={() => this.clearPath()} title="清除所有点">
            清除
          </button>

          <div class="status">
            模式: {isDrawing ? '绘制中' : mode === 'create' ? '创建' : '编辑'} | 路径点:{' '}
            {points.length} |{selectedIndex !== null ? `选中: ${selectedIndex}` : '未选中'} |
            {isPathClosed ? '已关闭' : '开放路径'}
          </div>
        </div>

        <div
          class="canvas-container"
          style={`width:${this.props.width || 1920}px; height:${this.props.height || 1080}px;`}
        ></div>
      </div>
    )
  }
}
