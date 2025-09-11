/**
 * PenTool 类型定义
 * 包含路径点、完成路径、组件属性、工具模式、拖拽状态等核心类型
 */

import type { PenViewShapes } from './pen-view'
import type Konva from 'konva'

/**
 * 路径点
 * - type: M(起点), L(直线), C(曲线)
 * - cp1: 入射控制点，cp2: 出射控制点
 */
export interface PathPoint {
  x: number
  y: number
  type: 'M' | 'L' | 'C' // moveTo, lineTo, curveTo
  cp1?: { x: number; y: number } // 控制点1
  cp2?: { x: number; y: number } // 控制点2
  id: string // 唯一标识符
  handlesSymmetryMode?: 'full' | 'angle' | 'length' | 'independent' // 控制柄对称模式
}

/** 已完成的路径及其闭合状态 */
export interface CompletedPath {
  points: PathPoint[]
  closed: boolean
}

/** 工具模式 */
export type ToolMode = 'create' | 'edit'

/** 编辑子模式 */
export type EditSubMode = 'normal' | 'add-point' | 'bend'

/** 拖拽模式 */
export type DragMode =
  | 'none'
  | 'point'
  | 'control'
  | 'segment'
  | 'bend'
  | 'creating_curve'
  | 'closing'
  | 'marquee'
  | 'multi'

/**
 * 拖拽状态
 * - pointIndex: 当前锚点索引
 * - controlType: 控制柄类型
 * - startPos/currentPos: 拖拽起止位置
 */
export interface DragState {
  mode: DragMode
  pointIndex?: number
  controlType?: 'cp1' | 'cp2'
  startPos?: { x: number; y: number }
  currentPos?: { x: number; y: number }
  isCreatingNewPoint?: boolean
  // 段拖拽/弯曲相关
  pathIndex?: number
  segmentIndex?: number
  t?: number
  // 框选相关
  marqueeStart?: { x: number; y: number }
  marqueeAdditive?: boolean
  marqueeBaseAnchors?: number[]
  marqueeBaseHandles?: { index: number; controlType: 'cp1' | 'cp2' }[]
  // 多选拖拽
  multiAnchorsIndices?: number[]
  multiHandles?: { index: number; controlType: 'cp1' | 'cp2' }[]
}

/** 组件属性 */
export interface PenToolProps {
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

/** 悬浮预览点信息 */
export interface HoverPreviewPoint {
  x: number
  y: number
  pathIndex: number
  segmentIndex: number
  t?: number
}

/** 悬浮路径索引信息 */
export interface HoveredPathIndex {
  pathIndex: number
  segmentIndex: number
}

/** 修饰键状态 */
export interface ModifierKeys {
  shift?: boolean
  alt?: boolean
  cmd?: boolean
}

/** 控制点信息 */
export interface ControlInfo {
  pointIndex: number
  controlType: 'cp1' | 'cp2'
}

/** 线条样式预设 */
export type DashPreset = 'solid' | 'dashed' | 'dotted'

/** 控制柄对称模式 */
export type HandlesSymmetryMode = 'full' | 'angle' | 'length' | 'independent'

/** PenController 上下文接口 - 提供控制器所需的状态和方法 */
export interface PenContext {
  // 状态信号
  pathPoints: { value: PathPoint[] }
  completedPaths: { value: CompletedPath[] }
  mode: { value: ToolMode }
  editSubMode: { value: EditSubMode }
  selectedPointIndex: { value: number | null }
  dragState: { value: DragState }
  isDrawing: { value: boolean }
  pathClosed: { value: boolean }
  hoverPreviewPoint: { value: HoverPreviewPoint | null }
  hoveredPathIndex: { value: HoveredPathIndex | null }
  strokeWidthState: { value: number }
  dashPreset: { value: DashPreset }
  handlesSymmetryMode: { value: HandlesSymmetryMode }
  // 多选
  selectedAnchors: { value: number[] }
  selectedHandles: { value: { index: number; controlType: 'cp1' | 'cp2' }[] }
  // ESC 结束当前子路径后，下一次点击以 M 开启新子路径
  subpathBreakPending?: { value: boolean }
  // ESC 后支持“从上一点继续绘制”：下一次点击以“上一点”为起点（插入同坐标的 M）
  resumeFromLastPointPending?: { value: boolean }

  // Konva 实例
  stage: Konva.Stage | null
  layer: Konva.Layer | null
  shapes: PenViewShapes

  // 工具激活状态（用于键盘行为与撤销策略）
  isPenActive?: boolean

  // 常量
  CLICK_TOLERANCE: number

  // 视图更新方法
  updateVisualization: () => void
  updateHighlightPath: () => void
  updateHoverHighlightPath: () => void
  updateHoverPreviewPoint: () => void
  setPathHover: (info: HoveredPathIndex | null) => void
  clearPathHover: () => void
  requestDraw: () => void
  scheduleRebuildSegmentHitShapes: () => void

  // 事件发射方法
  emitPathUpdated: () => void
  emitPathFinished: (closed: boolean) => void
  emitPathCleared: () => void

  // 对齐辅助线
  showGuideLines: (info: AlignmentSnapInfo) => void
  clearGuideLines: () => void

  // 本地撤销/重做（钢笔专用）
  historyStart?: (label?: string) => void
  historyCommit?: (label?: string) => void
  undoPen?: () => boolean
  redoPen?: () => boolean
}

/** 对齐吸附信息（舞台坐标系） */
export interface AlignmentSnapInfo {
  hasHorizontal: boolean
  hasVertical: boolean
  horizontal?: { stageY: number }
  vertical?: { stageX: number }
}
