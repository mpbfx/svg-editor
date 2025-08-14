/**
 * 组件: PenToolLayout
 * 说明: 仅承担布局与事件转发，将逻辑组件 `<pen-tool>` 与视图组件
 *       `<pen-tool-property-panel>`、`<canvas-board>` 进行组合。
 * 目标: 让 `pen-tool` 组件聚焦钢笔核心逻辑，不承载 UI。
 */
import Konva from 'konva'
import { tag, Component } from 'omi'

import PenTool from './PenTool'
import './PenToolPropertyPanel'
import './Canvas'

type ToolMode = 'create' | 'edit'

interface PathPoint {
  x: number
  y: number
  type: 'M' | 'L' | 'C'
  cp1?: { x: number; y: number }
  cp2?: { x: number; y: number }
  id: string
  handlesSymmetryMode?: 'full' | 'angle' | 'length' | 'independent'
}

interface CompletedPath {
  points: PathPoint[]
  closed: boolean
}

interface PenToolLayoutProps {
  width?: number
  height?: number
  strokeColor?: string
  strokeWidth?: number
  strokeDash?: number[]
  // 透传事件（对外）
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

interface PenToolLayoutState {
  mode: ToolMode
  pathPoints: PathPoint[]
  selectedPointIndex: number | null
  pathClosed: boolean
  isDrawing: boolean
  strokeWidth: number
  dashPreset: 'solid' | 'dashed' | 'dotted'
  completedPaths: CompletedPath[]
  handlesSymmetryMode: 'full' | 'angle' | 'length' | 'independent'
}

// PenTool.getState() 的快照类型
type PenToolStateSnapshot = {
  points: PathPoint[]
  completedPaths: CompletedPath[]
  closed: boolean
  mode: ToolMode
  selectedPointIndex: number | null
  isDrawing: boolean
  strokeWidth: number
  dashPreset: 'solid' | 'dashed' | 'dotted'
}

@tag('pen-tool-layout')
export default class PenToolLayout extends Component<PenToolLayoutProps> {
  static override props = {
    width: { type: Number },
    height: { type: Number },
    strokeColor: { type: String },
    strokeWidth: { type: Number },
    strokeDash: { type: Array },
    onPathUpdated: { type: Function },
    onPathFinished: { type: Function },
    onPathCleared: { type: Function },
  }

  // 内部视图状态（不使用 setState，采用直接赋值 + update()）
  private viewState: PenToolLayoutState = {
    mode: 'create',
    pathPoints: [],
    selectedPointIndex: null,
    pathClosed: false,
    isDrawing: false,
    strokeWidth: 1,
    dashPreset: 'solid',
    completedPaths: [],
    handlesSymmetryMode: 'full',
  }
  private penRef: PenTool | null = null
  private stageRef: Konva.Stage | null = null
  private layerRef: Konva.Layer | null = null

  static override css = `
    :host { display: block; }
    .pen-layout { border: 1px solid #e5e7eb; border-radius: 8px; background: #fff; }
  `

  override installed() {
    // 初次同步一次状态（若逻辑组件已就绪）
    this.trySyncFromPen()
  }

  private trySyncFromPen() {
    if (!this.penRef) return
    const s: PenToolStateSnapshot | undefined = this.penRef?.getState?.()
    if (!s) return
    this.viewState = {
      mode: s.mode,
      pathPoints: s.points,
      selectedPointIndex: s.selectedPointIndex,
      pathClosed: s.closed,
      isDrawing: s.isDrawing,
      strokeWidth: s.strokeWidth,
      dashPreset: s.dashPreset,
      completedPaths: s.completedPaths,
      handlesSymmetryMode: this.viewState.handlesSymmetryMode, // 保持当前值
    }
    this.update()
  }

  // 逻辑组件 → 布局：更新状态并向外抛事件
  private handlePathUpdated = (payload: {
    points: PathPoint[]
    completedPaths: CompletedPath[]
    closed: boolean
    mode: ToolMode
    selectedPointIndex: number | null
    isDrawing: boolean
    strokeWidth: number
    dashPreset: 'solid' | 'dashed' | 'dotted'
  }) => {
    // payload 将由 pen-tool 扩展包含更多状态字段
    const p: Partial<PenToolLayoutState> & {
      points?: PathPoint[]
      completedPaths?: CompletedPath[]
      closed?: boolean
      mode?: ToolMode
      selectedPointIndex?: number | null
      isDrawing?: boolean
      strokeWidth?: number
      dashPreset?: 'solid' | 'dashed' | 'dotted'
    } = payload
    this.viewState = {
      mode: p.mode ?? this.viewState.mode,
      pathPoints: p.points ?? this.viewState.pathPoints,
      pathClosed: p.closed ?? this.viewState.pathClosed,
      completedPaths: p.completedPaths ?? this.viewState.completedPaths,
      selectedPointIndex:
        p.selectedPointIndex !== undefined
          ? p.selectedPointIndex
          : this.viewState.selectedPointIndex,
      isDrawing: p.isDrawing !== undefined ? p.isDrawing : this.viewState.isDrawing,
      strokeWidth: p.strokeWidth ?? this.viewState.strokeWidth ?? (this.props.strokeWidth || 1),
      dashPreset: p.dashPreset ?? this.viewState.dashPreset ?? 'solid',
      handlesSymmetryMode: this.viewState.handlesSymmetryMode, // 保持当前值
    }
    this.update()
    this.props.onPathUpdated?.(payload)
  }

  private handlePathFinished = (payload: { points: PathPoint[]; closed: boolean }) => {
    this.props.onPathFinished?.(payload)
  }

  private handlePathCleared = () => {
    this.trySyncFromPen()
    this.props.onPathCleared?.()
  }

  // 面板回调 → 逻辑组件
  private onNewPath = () => this.penRef?.handlePropertyPanelNewPath()
  private onToggleMode = () => this.penRef?.handlePropertyPanelToggleMode()
  private onDeleteSelectedNode = () => this.penRef?.handlePropertyPanelDeleteSelectedNode()
  private onTogglePointType = (index: number) =>
    this.penRef?.handlePropertyPanelTogglePointType(index)
  private onCloseOpenPath = () => this.penRef?.handlePropertyPanelCloseOpenPath()
  private onClearPath = () => this.penRef?.handlePropertyPanelClearPath()
  private onStrokeWidthChange = (w: number) => this.penRef?.handlePropertyPanelStrokeWidthChange(w)
  private onDashPresetChange = (p: 'solid' | 'dashed' | 'dotted') =>
    this.penRef?.handlePropertyPanelDashPresetChange(p)
  private onHandlesSymmetryModeChange = (mode: 'full' | 'angle' | 'length' | 'independent') => {
    this.viewState.handlesSymmetryMode = mode
    if (this.penRef) {
      this.penRef.handlesSymmetryMode.value = mode
    }
    this.update()
  }

  // 画布回调 → 逻辑组件
  private onStageReady = (stage: Konva.Stage, layer: Konva.Layer) => {
    this.stageRef = stage
    this.layerRef = layer
    this.penRef?.handleCanvasReady?.(stage, layer)
  }
  private onMouseDown = (pos: { x: number; y: number }, evt: MouseEvent) =>
    this.penRef?.handleCanvasMouseDown?.(pos, evt)
  private onMouseMove = (pos: { x: number; y: number }, evt: MouseEvent) =>
    this.penRef?.handleCanvasMouseMove?.(pos, evt)
  private onMouseUp = (pos: { x: number; y: number }, evt: MouseEvent) =>
    this.penRef?.handleCanvasMouseUp?.(pos, evt)
  private onContextMenu = (pos: { x: number; y: number }, evt: MouseEvent) =>
    this.penRef?.handleCanvasContextMenu?.(pos, evt)
  private onMouseLeave = () => this.penRef?.handleCanvasMouseLeave?.()

  override render() {
    const width = this.props.width || 800
    const height = this.props.height || 600
    const s = this.viewState

    return (
      <div class="pen-layout" style={`width:${width}px`}>
        {/* 逻辑组件：隐藏渲染，只用于承载逻辑与事件 */}
        <pen-tool
          onInstalled={(evt: CustomEvent) => {
            this.penRef = evt.detail as PenTool
            this.trySyncFromPen()
            // 若画布已就绪，补发一次 ready 给 pen
            if (this.stageRef && this.layerRef) {
              this.penRef?.handleCanvasReady?.(this.stageRef, this.layerRef)
            }
          }}
          width={width}
          height={height}
          strokeColor={this.props.strokeColor}
          strokeWidth={this.props.strokeWidth}
          strokeDash={this.props.strokeDash}
          onPathUpdated={this.handlePathUpdated}
          onPathFinished={this.handlePathFinished}
          onPathCleared={this.handlePathCleared}
        ></pen-tool>

        {/* 属性面板 */}
        <pen-tool-property-panel
          mode={s.mode || 'create'}
          pathPoints={s.pathPoints || []}
          selectedPointIndex={s.selectedPointIndex ?? null}
          pathClosed={!!s.pathClosed}
          isDrawing={!!s.isDrawing}
          strokeWidth={s.strokeWidth ?? (this.props.strokeWidth || 1)}
          dashPreset={s.dashPreset || 'solid'}
          completedPaths={s.completedPaths || []}
          handlesSymmetryMode={s.handlesSymmetryMode || 'full'}
          onNewPath={this.onNewPath}
          onToggleMode={this.onToggleMode}
          onDeleteSelectedNode={this.onDeleteSelectedNode}
          onTogglePointType={this.onTogglePointType}
          onCloseOpenPath={this.onCloseOpenPath}
          onClearPath={this.onClearPath}
          onStrokeWidthChange={this.onStrokeWidthChange}
          onDashPresetChange={this.onDashPresetChange}
          onHandlesSymmetryModeChange={this.onHandlesSymmetryModeChange}
        ></pen-tool-property-panel>

        {/* 画布 */}
        <canvas-board
          width={width}
          height={height}
          onStageReady={this.onStageReady}
          onMouseDown={this.onMouseDown}
          onMouseMove={this.onMouseMove}
          onMouseUp={this.onMouseUp}
          onContextMenu={this.onContextMenu}
          onMouseLeave={this.onMouseLeave}
        ></canvas-board>
      </div>
    )
  }
}
