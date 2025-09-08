/**
 * 模块: PenView
 * 说明: 钢笔工具的绘制与视觉层，负责 Konva 形状的管理、更新和渲染
 * 职责: Konva 形状初始化、路径渲染、控制柄可视化、段级命中检测
 */
import Konva from 'konva'

import { computeFirstControl, findBezierParameterForPoint } from './pen-geometry'
import {
  generateSVGPathFromPoints,
  buildSegmentPathData,
  getSelectedPointSegments,
  calculateSegmentMidPoint,
} from './pen-path'

import type {
  PathPoint,
  CompletedPath,
  ToolMode,
  HandlesSymmetryMode,
  ModifierKeys,
  HoverPreviewPoint,
  HoveredPathIndex,
} from './types'

import { applyCursor } from '@/utils/cursor'

/** Konva 形状集合类型 */
export interface PenViewShapes {
  pathShape: Konva.Path
  highlightShape: Konva.Path
  hoverHighlightShape: Konva.Path
  hoverPreviewPointShape: Konva.Circle
  previewLine: Konva.Line
  pointGripsGroup: Konva.Group
  controlGripsGroup: Konva.Group
  segmentHitGroup: Konva.Group
  snapGuideGroup: Konva.Group
}

/** 绘制样式配置 */
export interface PenViewStyle {
  strokeColor: string
  strokeWidth: number
  dashArray: number[]
}

/** 渲染缓存 */
export interface ViewRenderCache {
  lastMainPathData: string
  lastHighlightData: string
  lastHoverHighlightData: string
  segmentRebuildScheduled: boolean
  drawScheduled: boolean
}

/** 段悬浮信息 */
export interface SegmentHoverInfo {
  pathIndex: number
  segmentIndex: number
  x: number
  y: number
  t?: number
}

/** 段点击信息 */
export interface SegmentClickInfo {
  pathIndex: number
  segmentIndex: number
  x: number
  y: number
  t?: number
  modifiers?: ModifierKeys
}

// 常量配置
const GRIP_RADIUS = 4
const CONTROL_RADIUS = 4
// suika 风格颜色
const HANDLE_STROKE = '#1592fe'
const PATH_LINE_STROKE = '#a4a4a4'
const SEGMENT_HIT_EXTRA = 28

function getInverseStageScale(node: Konva.Node | null | undefined): { x: number; y: number } {
  const parent = (node as any)?.getParent?.()
  // 优先用父节点的绝对缩放，避免嵌套组或非均匀缩放导致误差
  const absScale = parent?.getAbsoluteScale?.() ?? (node as any)?.getAbsoluteScale?.()
  const sx = absScale?.x ?? 1
  const sy = absScale?.y ?? sx
  const invX = sx > 0 ? 1 / sx : 1
  const invY = sy > 0 ? 1 / sy : 1
  return { x: invX, y: invY }
}

/** 将抓手与控制柄的可视大小与命中半径同步为屏幕恒定（随舞台缩放反向缩放） */
function resyncOverlayScales(shapes: PenViewShapes): void {
  if (!shapes) return
  // 预览中点
  const invPreview = getInverseStageScale(shapes.hoverPreviewPointShape)
  shapes.hoverPreviewPointShape.scale(invPreview)

  // 锚点抓手（圆）
  shapes.pointGripsGroup.getChildren().forEach(child => {
    const cls = (child as any).getClassName?.()
    if (cls === 'Circle') {
      const inv = getInverseStageScale(child as Konva.Node)
      ;(child as Konva.Shape).scale(inv)
    }
  })

  // 控制柄（菱形），不对连线(Line)做反向缩放
  shapes.controlGripsGroup.getChildren().forEach(child => {
    const cls = (child as any).getClassName?.()
    if (cls === 'RegularPolygon') {
      const inv = getInverseStageScale(child as Konva.Node)
      ;(child as Konva.Shape).scale(inv)
    }
  })

  // 段命中形状：更新 hitStrokeWidth 以保持恒定命中带宽（使用 group 绝对缩放）
  const groupAbs = (shapes.segmentHitGroup as any)?.getAbsoluteScale?.()
  const scaleX = groupAbs?.x ?? 1
  const inv = scaleX > 0 ? 1 / scaleX : 1
  shapes.segmentHitGroup.getChildren().forEach(child => {
    const cls = (child as any).getClassName?.()
    if (cls === 'Path') {
      const strokeW = (child as Konva.Path).strokeWidth() || 1
      const hitWidth = Math.max(6, (strokeW + SEGMENT_HIT_EXTRA) * inv)
      ;(child as Konva.Path).hitStrokeWidth(hitWidth)
    }
  })
}

/** 监听舞台缩放变化，自动同步抓手/控制柄的反向缩放 */
function attachStageScaleSync(layer: Konva.Layer, shapes: PenViewShapes): void {
  const bind = (stage: Konva.Stage) => {
    // 先解绑上一次的命名空间监听，避免重复
    stage.off('scaleXChange.penView scaleYChange.penView wheel.penView')
    const sync = () => resyncOverlayScales(shapes)
    stage.on('scaleXChange.penView scaleYChange.penView wheel.penView', sync)
    // 初次同步一次
    sync()
  }

  const stage = layer.getStage()
  if (stage) {
    bind(stage)
  } else {
    // 若尚未在舞台中，等添加后再绑定
    layer.off('added.penView')
    layer.on('added.penView', () => {
      const st = layer.getStage()
      if (st) bind(st)
      layer.off('added.penView')
    })
  }
}

/** 初始化所有 Konva 绘制形状 */
export function initializeShapes(layer: Konva.Layer, style: PenViewStyle): PenViewShapes {
  // 使用 Konva.Path 基于 SVG path data 绘制主路径
  const pathShape = new Konva.Path({
    data: '',
    stroke: style.strokeColor,
    strokeWidth: style.strokeWidth,
    dash: style.dashArray,
    fill: 'transparent',
    lineCap: 'round',
    lineJoin: 'round',
    listening: false,
  })
  // 标记为钢笔覆盖形状，避免被画布虚拟化逻辑错误切换可见性
  pathShape.setAttr('penOverlay', true)
  layer.add(pathShape)

  // 创建高亮路径（Konva.Path）
  const highlightShape = new Konva.Path({
    data: '',
    stroke: '#ef4444',
    strokeWidth: style.strokeWidth + 1,
    fill: 'transparent',
    lineCap: 'round',
    lineJoin: 'round',
    visible: false,
    listening: false,
  })
  highlightShape.setAttr('penOverlay', true)
  layer.add(highlightShape)

  // 创建悬浮高亮路径（Konva.Path）
  const hoverHighlightShape = new Konva.Path({
    data: '',
    stroke: '#10b981',
    strokeWidth: style.strokeWidth + 1,
    fill: 'transparent',
    lineCap: 'round',
    lineJoin: 'round',
    visible: false,
    listening: false,
  })
  hoverHighlightShape.setAttr('penOverlay', true)
  layer.add(hoverHighlightShape)

  // 段命中分组（用于段级 hover/命中，保持不可见）
  const segmentHitGroup = new Konva.Group({ listening: true })
  segmentHitGroup.setAttr('penOverlay', true)
  layer.add(segmentHitGroup)

  // 创建悬浮预览点形状，用于在路径段中间显示可添加的预览点
  // 与实际锚点样式完全一致：GRIP_RADIUS=4，白色填充，蓝色描边，描边宽度1
  const hoverPreviewPointShape = new Konva.Circle({
    radius: GRIP_RADIUS, // 与实际锚点使用相同半径
    fill: '#ffffff', // 白色填充，与实际锚点一致
    stroke: HANDLE_STROKE, // 蓝色描边，与实际锚点一致
    strokeWidth: 1, // 描边宽度1，与实际锚点一致
    strokeScaleEnabled: false,
    visible: false,
    listening: false, // 预览点不应该拦截事件
    opacity: 1,
    shadowForStrokeEnabled: false,
  })
  hoverPreviewPointShape.setAttr('penOverlay', true)
  layer.add(hoverPreviewPointShape)

  // 创建预览线（支持贝塞尔）
  const previewLine = new Konva.Line({
    stroke: '#94a3b8',
    strokeWidth: 1,
    strokeScaleEnabled: false,
    hitStrokeWidth: 10,
    dash: [5, 5],
    visible: false,
    bezier: false, // 动态设置
  })
  previewLine.setAttr('penOverlay', true)
  layer.add(previewLine)

  // 创建Group管理控制点，提高性能
  const pointGripsGroup = new Konva.Group()
  pointGripsGroup.setAttr('penOverlay', true)
  const controlGripsGroup = new Konva.Group()
  controlGripsGroup.setAttr('penOverlay', true)
  layer.add(pointGripsGroup)
  layer.add(controlGripsGroup)

  // 对齐辅助线分组（位于最上层，不参与命中）
  const snapGuideGroup = new Konva.Group({ listening: false })
  snapGuideGroup.setAttr('penOverlay', true)
  layer.add(snapGuideGroup)

  const shapes: PenViewShapes = {
    pathShape,
    highlightShape,
    hoverHighlightShape,
    hoverPreviewPointShape,
    previewLine,
    pointGripsGroup,
    controlGripsGroup,
    segmentHitGroup,
    snapGuideGroup,
  }

  // 绑定舞台缩放同步，确保抓手/控制柄视觉恒定大小
  attachStageScaleSync(layer, shapes)

  return shapes
}

/** 应用线条样式到主路径形状 */
export function applyStrokeStyle(shapes: PenViewShapes, style: PenViewStyle): void {
  shapes.pathShape.strokeWidth(style.strokeWidth)
  shapes.pathShape.dash(style.dashArray)

  // 同时更新高亮路径的线宽（比主路径稍粗）
  shapes.highlightShape.strokeWidth(style.strokeWidth + 2)
  shapes.hoverHighlightShape.strokeWidth(style.strokeWidth + 1)
}

/** 汇总并更新主路径（Konva.Path.data） */
export function updateMainPathData(
  shapes: PenViewShapes,
  completedPaths: CompletedPath[],
  currentPoints: PathPoint[],
  pathClosed: boolean,
  cache: ViewRenderCache
): void {
  const parts: string[] = []

  // 已完成路径
  completedPaths.forEach(item => {
    const d = generateSVGPathFromPoints(item.points, item.closed)
    if (d) parts.push(d)
  })

  // 当前编辑路径
  if (currentPoints.length > 0) {
    const d = generateSVGPathFromPoints(currentPoints, pathClosed)
    if (d) parts.push(d)
  }

  const nextData = parts.join(' ')
  if (nextData !== cache.lastMainPathData) {
    shapes.pathShape.data(nextData)
    cache.lastMainPathData = nextData
  }
}

/** 更新高亮路径的显示状态 */
export function updateHighlightPath(
  shapes: PenViewShapes,
  currentPoints: PathPoint[],
  selectedPointIndex: number | null,
  mode: ToolMode,
  pathClosed: boolean,
  strokeWidth: number,
  cache: ViewRenderCache
): void {
  const hasSelection = selectedPointIndex !== null && mode === 'edit'
  const segments = getSelectedPointSegments(currentPoints, selectedPointIndex)

  if (hasSelection && segments.length > 0) {
    // 更新高亮路径的数据与线宽
    const dParts: string[] = []
    for (const seg of segments) {
      const segPath = buildSegmentPathData(currentPoints, seg.startIndex, pathClosed)
      dParts.push(segPath)
    }
    const d = dParts.join(' ')
    if (d !== cache.lastHighlightData) {
      shapes.highlightShape.data(d)
      cache.lastHighlightData = d
    }
    shapes.highlightShape.strokeWidth(strokeWidth + 2)
    shapes.highlightShape.visible(true)
  } else {
    shapes.highlightShape.visible(false)
  }
}

/** 更新悬浮高亮路径的显示状态 */
export function updateHoverHighlightPath(
  shapes: PenViewShapes,
  hoveredPathIndex: HoveredPathIndex | null,
  completedPaths: CompletedPath[],
  currentPoints: PathPoint[],
  pathClosed: boolean,
  strokeWidth: number,
  cache: ViewRenderCache
): void {
  if (hoveredPathIndex) {
    // 计算该段路径数据
    const { pathIndex, segmentIndex } = hoveredPathIndex
    let points: PathPoint[] = []
    let closed = false

    if (pathIndex === -1) {
      points = currentPoints
      closed = pathClosed
    } else {
      const cp = completedPaths[pathIndex]
      if (cp) {
        points = cp.points
        closed = cp.closed
      }
    }

    if (points.length > 0 && segmentIndex >= 0) {
      const d = buildSegmentPathData(points, segmentIndex, closed)
      if (d !== cache.lastHoverHighlightData) {
        shapes.hoverHighlightShape.data(d)
        cache.lastHoverHighlightData = d
      }
      shapes.hoverHighlightShape.strokeWidth(strokeWidth + 1)
      shapes.hoverHighlightShape.visible(true)
    } else {
      shapes.hoverHighlightShape.visible(false)
    }
  } else {
    shapes.hoverHighlightShape.visible(false)
  }
}

/** 更新悬浮预览点显示 */
export function updateHoverPreviewPoint(
  shapes: PenViewShapes,
  hoverPreviewPoint: HoverPreviewPoint | null,
  mode: ToolMode,
  editSubMode?: string
): void {
  // 仅在以下情况显示预览点：
  // 1. 创建模式下（用于跟随光标尖端）
  // 2. 编辑模式且加点模式下（用于线段上加点）
  // bend模式不显示预览点，因为是直接拖拽线段进行弯曲
  const shouldShowPreview =
    hoverPreviewPoint && (mode === 'create' || (mode === 'edit' && editSubMode === 'add-point'))

  if (shouldShowPreview) {
    shapes.hoverPreviewPointShape.x(hoverPreviewPoint.x)
    shapes.hoverPreviewPointShape.y(hoverPreviewPoint.y)
    const inv = getInverseStageScale(shapes.hoverPreviewPointShape)
    shapes.hoverPreviewPointShape.scale(inv)
    // 创建模式下不拦截事件，避免吞掉点击；编辑模式下仅在加点模式允许点击预览点加锚点
    const canListenToClick = mode === 'edit' && editSubMode === 'add-point'
    shapes.hoverPreviewPointShape.listening(canListenToClick)
    shapes.hoverPreviewPointShape.visible(true)
    // 预览锚点与实际锚点样式完全一致：GRIP_RADIUS=4，白色填充，蓝色描边，描边宽度1
    shapes.hoverPreviewPointShape.radius(GRIP_RADIUS) // 与实际锚点使用相同半径
  } else {
    shapes.hoverPreviewPointShape.visible(false)
  }
}

/** 重建段命中形状，使用 Konva 的 hitStrokeWidth 做段级命中与 hover */
export function rebuildSegmentHitShapes(args: {
  shapes: PenViewShapes
  completedPaths: CompletedPath[]
  currentPoints: PathPoint[]
  pathClosed: boolean
  strokeWidth: number
  activeForHover: boolean
  stage: Konva.Stage | null
  onSegmentHover: (info: SegmentHoverInfo) => void
  onSegmentClick: (info: SegmentClickInfo) => void
  clearPathHover: () => void
  allowSegmentClick?: boolean
}): void {
  const {
    shapes,
    completedPaths,
    currentPoints,
    pathClosed,
    strokeWidth,
    activeForHover,
    stage,
    onSegmentHover,
    onSegmentClick,
    clearPathHover,
    allowSegmentClick = true,
  } = args

  // 仅在编辑模式、非拖拽且非绘制时开启命中监听
  shapes.segmentHitGroup.listening(activeForHover)
  shapes.segmentHitGroup.visible(true)

  // 只绑定一次 group 级别的 mouseleave，用于在离开整个命中区域时清理
  shapes.segmentHitGroup.off('mouseleave')
  shapes.segmentHitGroup.on('mouseleave', () => {
    // 当指针从段命中区域移动到预览中点时，不要清理悬浮状态，避免闪烁
    if (stage && shapes.hoverPreviewPointShape.visible()) {
      const pointer = stage.getPointerPosition()
      if (pointer) {
        const absPos = shapes.hoverPreviewPointShape.getAbsolutePosition()
        const absScale = shapes.hoverPreviewPointShape.getAbsoluteScale?.()
        const radius = shapes.hoverPreviewPointShape.radius()
        const effectiveRadius = radius * Math.max(absScale?.x || 1, absScale?.y || 1) + 3
        const dx = pointer.x - absPos.x
        const dy = pointer.y - absPos.y
        if (dx * dx + dy * dy <= effectiveRadius * effectiveRadius) {
          // 提示段中点可添加锚点，用 suika 样式更明显
          applyCursor(stage.container()!, 'pen-anchor-add')
          return
        }
      }
    }

    if (stage) applyCursor(stage.container()!, 'pen')
    clearPathHover()
  })

  // 若当前不需要 hover 命中，跳过重建，降低频繁更新的开销
  if (!activeForHover) return

  // 清空旧的段命中形状
  shapes.segmentHitGroup.destroyChildren()

  const addShapeForSegment = (
    points: PathPoint[],
    closed: boolean,
    pathIndex: number,
    segmentIndex: number
  ) => {
    if (points.length < 2) return

    // 计算闭合段终点为最后一个子路径起点
    const isClosing = segmentIndex === points.length - 1 && closed && points.length > 2
    const getLastSubpathStartIndex = (pts: PathPoint[]) => {
      if (!pts || pts.length === 0) return 0
      for (let i = pts.length - 1; i >= 0; i--) {
        if (pts[i].type === 'M') return i
      }
      return 0
    }
    const endIdx = isClosing ? getLastSubpathStartIndex(points) : segmentIndex + 1

    const d = buildSegmentPathData(points, segmentIndex, closed)
    if (!d) return

    const stageScale = stage?.scaleX?.() ?? 1
    const inv = stageScale > 0 ? 1 / stageScale : 1
    const hitWidth = Math.max(6, (strokeWidth + SEGMENT_HIT_EXTRA) * inv)

    const segShape = new Konva.Path({
      data: d,
      stroke: '#000000',
      strokeWidth: Math.max(strokeWidth, 1),
      lineCap: 'round',
      lineJoin: 'round',
      opacity: 0, // 几乎不可见，但仍参与可视与命中绘制
      hitStrokeWidth: hitWidth,
      shadowForStrokeEnabled: false,
      listening: activeForHover,
    })

    // 悬浮时更新预览点与高亮段（使用指针对齐到最近的段位置）
    const onHover = () => {
      const start = points[segmentIndex]
      const end = points[endIdx]

      let px = start.x
      let py = start.y
      let t = 0.5

      try {
        const layer = shapes.segmentHitGroup.getLayer?.()
        const st = stage
        const stagePos = st?.getPointerPosition()
        const local =
          stagePos && layer
            ? layer.getAbsoluteTransform().copy().invert().point(stagePos)
            : stagePos
        if (local) {
          // 计算最近参数 t
          const isBezier = !!(start.cp2 || end.cp1)
          if (isBezier) {
            const c1 = computeFirstControl(start, end)
            const c2 = end.cp1 ? { x: end.cp1.x, y: end.cp1.y } : { x: end.x, y: end.y }
            t = findBezierParameterForPoint(local.x, local.y, start, c1, c2, end)
            // 取三次贝塞尔点
            const Bx = (u: number) =>
              Math.pow(1 - u, 3) * start.x +
              3 * Math.pow(1 - u, 2) * u * c1.x +
              3 * (1 - u) * Math.pow(u, 2) * c2.x +
              Math.pow(u, 3) * end.x
            const By = (u: number) =>
              Math.pow(1 - u, 3) * start.y +
              3 * Math.pow(1 - u, 2) * u * c1.y +
              3 * (1 - u) * Math.pow(u, 2) * c2.y +
              Math.pow(u, 3) * end.y
            px = Bx(t)
            py = By(t)
          } else {
            const dx = end.x - start.x
            const dy = end.y - start.y
            const len2 = dx * dx + dy * dy || 1
            t = Math.max(
              0,
              Math.min(1, ((local.x - start.x) * dx + (local.y - start.y) * dy) / len2)
            )
            px = start.x + t * dx
            py = start.y + t * dy
          }
        } else {
          const mid = calculateSegmentMidPoint(start, end, isClosing)
          px = mid.x
          py = mid.y
          t = mid.t ?? 0.5
        }
      } catch {
        const mid = calculateSegmentMidPoint(start, end, isClosing)
        px = mid.x
        py = mid.y
        t = mid.t ?? 0.5
      }

      onSegmentHover({ pathIndex, segmentIndex, x: px, y: py, t })

      if (stage) applyCursor(stage.container()!, 'pen-anchor-add')
    }

    segShape.on('mouseenter', onHover)
    segShape.on('mousemove', onHover)

    // 按下段开始拖拽（等价为两端点一起移动）
    const onMouseDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (!allowSegmentClick) {
        return // 不吞噬事件，交由舞台点击创建锚点
      }
      e.cancelBubble = true
      const start = points[segmentIndex]
      const end = points[endIdx]

      // 计算指针在图层坐标中的位置
      const layer = shapes.segmentHitGroup.getLayer?.()
      const stagePos = stage?.getPointerPosition()
      const local =
        stagePos && layer ? layer.getAbsoluteTransform().copy().invert().point(stagePos) : stagePos

      // 计算靠近指针的参数 t 与坐标
      let t = 0.5
      let clickX = (start.x + end.x) / 2
      let clickY = (start.y + end.y) / 2
      if (local) {
        clickX = local.x
        clickY = local.y
        const isBezier = !!(start.cp2 || end.cp1)
        if (isBezier) {
          const c1 = computeFirstControl(start, end)
          const c2 = end.cp1 ? { x: end.cp1.x, y: end.cp1.y } : { x: end.x, y: end.y }
          t = findBezierParameterForPoint(local.x, local.y, start, c1, c2, end)
        } else {
          const dx = end.x - start.x
          const dy = end.y - start.y
          const len2 = dx * dx + dy * dy || 1
          t = Math.max(0, Math.min(1, ((local.x - start.x) * dx + (local.y - start.y) * dy) / len2))
        }
      } else {
        const mid = calculateSegmentMidPoint(start, end, isClosing)
        clickX = mid.x
        clickY = mid.y
        t = mid.t ?? 0.5
      }

      onSegmentClick({
        pathIndex,
        segmentIndex,
        x: clickX,
        y: clickY,
        t,
        modifiers: {
          shift: !!(e.evt as MouseEvent | (TouchEvent & { shiftKey?: boolean })).shiftKey,
          alt: !!(e.evt as MouseEvent | (TouchEvent & { altKey?: boolean })).altKey,
          cmd: !!(
            (e.evt as MouseEvent | (TouchEvent & { metaKey?: boolean; ctrlKey?: boolean }))
              .metaKey ||
            (e.evt as MouseEvent | (TouchEvent & { metaKey?: boolean; ctrlKey?: boolean })).ctrlKey
          ),
        },
      })
    }
    if (allowSegmentClick) {
      segShape.on('mousedown', onMouseDown)
      segShape.on('touchstart', onMouseDown)
    }

    shapes.segmentHitGroup.add(segShape)
  }

  // 为已完成路径创建段命中
  for (let p = 0; p < completedPaths.length; p++) {
    const cp = completedPaths[p]
    const pts = cp.points
    for (let s = 0; s < pts.length - 1; s++) {
      // 跳过跨子路径段：当下一点为 'M' 时不生成段命中形状
      if (pts[s + 1]?.type === 'M') continue
      addShapeForSegment(pts, cp.closed, p, s)
    }
    if (cp.closed && pts.length > 2) {
      addShapeForSegment(pts, true, p, pts.length - 1)
    }
  }

  // 为当前编辑路径创建段命中
  if (currentPoints.length > 1) {
    for (let s = 0; s < currentPoints.length - 1; s++) {
      if (currentPoints[s + 1]?.type === 'M') continue
      addShapeForSegment(currentPoints, pathClosed, -1, s)
    }
    if (pathClosed && currentPoints.length > 2) {
      addShapeForSegment(currentPoints, true, -1, currentPoints.length - 1)
    }
  }
}

/** 刷新锚点可视化（抓手） */
export function updatePointGrips(
  shapes: PenViewShapes,
  completedPaths: CompletedPath[],
  currentPoints: PathPoint[],
  selectedPointIndex: number | null,
  selectedAnchors: number[],
  mode: ToolMode,
  isDrawing: boolean,
  onPointDragStart: (index: number, pos: { x: number; y: number }) => void,
  onPointDragMove: (index: number, pos: { x: number; y: number }) => void,
  onPointDragEnd: () => void,
  onPointSelect: (index: number) => void
): void {
  // 清除现有的点抓手
  shapes.pointGripsGroup.destroyChildren()

  // 先渲染已完成路径的抓手（仅可视，不可交互）
  if (mode === 'edit') {
    for (const cp of completedPaths) {
      for (let i = 0; i < cp.points.length; i++) {
        const p = cp.points[i]
        const grip = new Konva.Circle({
          x: p.x,
          y: p.y,
          radius: GRIP_RADIUS,
          fill: '#ffffff',
          stroke: HANDLE_STROKE,
          strokeWidth: 1,
          strokeScaleEnabled: false,
          visible: true,
          draggable: false,
          listening: false,
        })
        const inv = getInverseStageScale(grip)
        grip.scale(inv)
        shapes.pointGripsGroup.add(grip)
      }
    }
  }

  // 再渲染当前编辑路径的抓手（可交互）
  currentPoints.forEach((point, index) => {
    const isSelected =
      (selectedPointIndex !== null && index === selectedPointIndex) ||
      selectedAnchors.includes(index)
    const radius = isSelected ? GRIP_RADIUS + 1.5 : GRIP_RADIUS
    const grip = new Konva.Circle({
      x: point.x,
      y: point.y,
      radius,
      fill: isSelected ? HANDLE_STROKE : '#ffffff',
      stroke: isSelected ? '#ffffff' : HANDLE_STROKE,
      strokeWidth: isSelected ? 1.75 : 1,
      strokeScaleEnabled: false,
      visible: mode === 'edit' || isDrawing,
      draggable: mode === 'edit',
    })

    // 仅编辑模式可拖拽
    if (mode === 'edit') {
      grip.on('dragstart', () => {
        onPointSelect(index)
        onPointDragStart(index, { x: point.x, y: point.y })
      })

      grip.on('dragmove', () => {
        const pos = grip.position()
        onPointDragMove(index, pos)
      })

      grip.on('dragend', () => {
        onPointDragEnd()
      })
    }

    const inv = getInverseStageScale(grip)
    grip.scale(inv)
    shapes.pointGripsGroup.add(grip)
  })
  // 渲染后做一次全局反向缩放同步，稳住大小
  resyncOverlayScales(shapes)
}

/** 刷新控制柄可视化 */
export function updateControlGrips(
  shapes: PenViewShapes,
  completedPaths: CompletedPath[],
  currentPoints: PathPoint[],
  selectedPointIndex: number | null,
  selectedAnchors: number[],
  selectedHandles: { index: number; controlType: 'cp1' | 'cp2' }[],
  mode: ToolMode,
  isDrawing: boolean,
  handlesSymmetryMode: HandlesSymmetryMode,
  onControlDragMove: (
    index: number,
    controlType: 'cp1' | 'cp2',
    pos: { x: number; y: number },
    symmetryMode: HandlesSymmetryMode,
    modifierKeys: ModifierKeys
  ) => void
): void {
  // 清除现有的控制点抓手
  shapes.controlGripsGroup.destroyChildren()

  const isEdit = mode === 'edit'

  // 先绘制已完成路径的控制柄（仅显示，不可交互）
  if (isEdit) {
    for (const cp of completedPaths) {
      cp.points.forEach((point, index) => {
        // 显示任何带有控制柄的点（包括起点 'M' 的 cp1/cp2）
        if (point.cp1 || point.cp2) {
          const effectiveMode = point.handlesSymmetryMode ?? handlesSymmetryMode
          createControlVisualization(shapes, point, index, false, effectiveMode, onControlDragMove)
        }
      })
    }
  }

  // 编辑模式：按选择规则显示并可交互（当前编辑路径）
  if (isEdit) {
    const selectedHandleKeySet = new Set(selectedHandles.map(h => `${h.index}:${h.controlType}`))
    currentPoints.forEach((point, index) => {
      const handleSelectedForPoint = selectedHandles.some(h => h.index === index)
      const shouldShow =
        // 允许任何带控制柄的点显示（不再限制为 'C'）
        (point.cp1 || point.cp2) &&
        ((selectedPointIndex === null && !isDrawing) ||
          selectedPointIndex === index ||
          selectedAnchors.includes(index) ||
          handleSelectedForPoint)
      if (shouldShow) {
        const effectiveMode = point.handlesSymmetryMode ?? handlesSymmetryMode
        const isCp1Selected = selectedHandleKeySet.has(`${index}:cp1`)
        const isCp2Selected = selectedHandleKeySet.has(`${index}:cp2`)
        createControlVisualization(shapes, point, index, true, effectiveMode, onControlDragMove, {
          cp1Selected: isCp1Selected,
          cp2Selected: isCp2Selected,
        })
      }
    })
  }

  // 创建模式：绘制中显示最后一个点的控制柄
  if (!isEdit && isDrawing && currentPoints.length > 0) {
    const lastIndex = currentPoints.length - 1
    const lastPoint = currentPoints[lastIndex]
    // 支持任何有控制柄的点类型（包括M类型的点，因为拖拽时会添加控制柄）
    if (lastPoint.cp1 || lastPoint.cp2) {
      const effectiveMode = lastPoint.handlesSymmetryMode ?? handlesSymmetryMode
      createControlVisualization(
        shapes,
        lastPoint,
        lastIndex,
        false,
        effectiveMode,
        onControlDragMove
      )
    }

    // 闭合拖拽场景：同时显示当前子路径起点的控制柄（首点在闭合时会生成 cp1）
    // 通过从末尾向前查找最近的 'M' 点来定位当前子路径的起点
    let subStartIndex = 0
    for (let i = lastIndex; i >= 0; i--) {
      if (currentPoints[i]?.type === 'M') {
        subStartIndex = i
        break
      }
    }
    if (subStartIndex >= 0 && subStartIndex < currentPoints.length) {
      const startPoint = currentPoints[subStartIndex]
      // 仅在闭合拖拽阶段显示：首点在闭合拖拽时会生成 cp1；开放状态下首点不应显示
      if (startPoint.cp1 && subStartIndex !== lastIndex) {
        const effectiveModeStart = startPoint.handlesSymmetryMode ?? handlesSymmetryMode
        createControlVisualization(
          shapes,
          startPoint,
          subStartIndex,
          false,
          effectiveModeStart,
          onControlDragMove
        )
      }
    }
  }
}

/** 创建单个点的控制柄与连线可视化 */
export function createControlVisualization(
  shapes: PenViewShapes,
  point: PathPoint,
  index: number,
  interactive: boolean,
  handlesSymmetryMode: HandlesSymmetryMode,
  onControlDragMove: (
    index: number,
    controlType: 'cp1' | 'cp2',
    pos: { x: number; y: number },
    symmetryMode: HandlesSymmetryMode,
    modifierKeys: ModifierKeys
  ) => void,
  selectedFlags?: { cp1Selected?: boolean; cp2Selected?: boolean }
): void {
  if (!point.cp1 && !point.cp2) return

  // 控制线1（若存在）
  if (point.cp1) {
    const cp1Selected = !!selectedFlags?.cp1Selected
    const line1 = new Konva.Line({
      points: [point.x, point.y, point.cp1.x, point.cp1.y],
      stroke: cp1Selected ? HANDLE_STROKE : PATH_LINE_STROKE,
      strokeWidth: 1,
      strokeScaleEnabled: false,
      listening: false,
    })
    shapes.controlGripsGroup.add(line1)
  }

  // 控制线2（若存在）
  if (point.cp2) {
    const cp2Selected = !!selectedFlags?.cp2Selected
    const line2 = new Konva.Line({
      points: [point.x, point.y, point.cp2.x, point.cp2.y],
      stroke: cp2Selected ? HANDLE_STROKE : PATH_LINE_STROKE,
      strokeWidth: 1,
      strokeScaleEnabled: false,
      listening: false,
    })
    shapes.controlGripsGroup.add(line2)
  }

  // 控制点1
  if (point.cp1) {
    const cp1Selected = !!selectedFlags?.cp1Selected
    const radius1 = cp1Selected ? CONTROL_RADIUS + 1.5 : CONTROL_RADIUS
    const cp1 = new Konva.RegularPolygon({
      x: point.cp1.x,
      y: point.cp1.y,
      sides: 4,
      radius: radius1,
      rotation: 45,
      fill: cp1Selected ? HANDLE_STROKE : '#ffffff',
      stroke: cp1Selected ? '#ffffff' : HANDLE_STROKE,
      strokeWidth: cp1Selected ? 1.5 : 1,
      strokeScaleEnabled: false,
      draggable: interactive,
      listening: interactive,
    })

    if (interactive) {
      cp1.on('dragmove', evt => {
        const pos = cp1.position()
        // 从 Konva 事件中获取修饰键状态
        const modifierKeys: ModifierKeys = {
          shift: evt.evt?.shiftKey || false,
          alt: evt.evt?.altKey || false,
          cmd: evt.evt?.metaKey || evt.evt?.ctrlKey || false,
        }
        onControlDragMove(index, 'cp1', pos, handlesSymmetryMode, modifierKeys)
      })
    }

    const inv1 = getInverseStageScale(cp1)
    cp1.scale(inv1)
    shapes.controlGripsGroup.add(cp1)
  }

  // 控制点2
  if (point.cp2) {
    const cp2Selected = !!selectedFlags?.cp2Selected
    const radius2 = cp2Selected ? CONTROL_RADIUS + 1.5 : CONTROL_RADIUS
    const cp2 = new Konva.RegularPolygon({
      x: point.cp2.x,
      y: point.cp2.y,
      sides: 4,
      radius: radius2,
      rotation: 45,
      fill: cp2Selected ? HANDLE_STROKE : '#ffffff',
      stroke: cp2Selected ? '#ffffff' : HANDLE_STROKE,
      strokeWidth: cp2Selected ? 1.5 : 1,
      strokeScaleEnabled: false,
      draggable: interactive,
      listening: interactive,
    })

    if (interactive) {
      cp2.on('dragmove', evt => {
        const pos = cp2.position()
        // 从 Konva 事件中获取修饰键状态
        const modifierKeys: ModifierKeys = {
          shift: evt.evt?.shiftKey || false,
          alt: evt.evt?.altKey || false,
          cmd: evt.evt?.metaKey || evt.evt?.ctrlKey || false,
        }
        onControlDragMove(index, 'cp2', pos, handlesSymmetryMode, modifierKeys)
      })
    }

    const inv2 = getInverseStageScale(cp2)
    cp2.scale(inv2)
    shapes.controlGripsGroup.add(cp2)
  }
  // 控制柄渲染后统一同步一次，消除边界误差
  resyncOverlayScales(shapes)
}

/** 统一调度绘制请求到下一帧 */
export function requestDraw(layer: Konva.Layer | null, cache: ViewRenderCache): void {
  if (!layer || cache.drawScheduled) return
  cache.drawScheduled = true
  requestAnimationFrame(() => {
    cache.drawScheduled = false
    if (layer) layer.batchDraw()
  })
}

/** 调度段命中形状重建（合帧） */
export function scheduleRebuildSegmentHitShapes(
  cache: ViewRenderCache,
  rebuildCallback: () => void
): void {
  if (cache.segmentRebuildScheduled) return
  cache.segmentRebuildScheduled = true
  requestAnimationFrame(() => {
    cache.segmentRebuildScheduled = false
    rebuildCallback()
  })
}

/** 显示辅助线（传入舞台坐标的对齐线位置） */
export function showGuideLines(
  shapes: PenViewShapes,
  layer: Konva.Layer | null,
  stage: Konva.Stage | null,
  snapInfo: {
    hasHorizontal: boolean
    hasVertical: boolean
    horizontal?: { stageY: number }
    vertical?: { stageX: number }
  }
): void {
  if (!shapes || !layer || !stage) return
  const group = shapes.snapGuideGroup
  group.destroyChildren()

  const toLayer = layer.getAbsoluteTransform().copy().invert()
  const stageWidth = stage.width() || 800
  const stageHeight = stage.height() || 600

  if (snapInfo.hasHorizontal && snapInfo.horizontal) {
    const y = snapInfo.horizontal.stageY
    const p1 = toLayer.point({ x: 0, y })
    const p2 = toLayer.point({ x: stageWidth, y })
    const line = new Konva.Line({
      points: [p1.x, p1.y, p2.x, p2.y],
      stroke: '#ff6b6b',
      strokeWidth: 1,
      dash: [5, 5],
      opacity: 0.9,
      listening: false,
      name: 'pen-snap-horizontal',
    })
    group.add(line)
  }

  if (snapInfo.hasVertical && snapInfo.vertical) {
    const x = snapInfo.vertical.stageX
    const p1 = toLayer.point({ x, y: 0 })
    const p2 = toLayer.point({ x, y: stageHeight })
    const line = new Konva.Line({
      points: [p1.x, p1.y, p2.x, p2.y],
      stroke: '#ff6b6b',
      strokeWidth: 1,
      dash: [5, 5],
      opacity: 0.9,
      listening: false,
      name: 'pen-snap-vertical',
    })
    group.add(line)
  }

  group.getLayer()?.batchDraw()
}

/** 清除辅助线 */
export function clearGuideLines(shapes: PenViewShapes): void {
  const group = shapes.snapGuideGroup
  group.destroyChildren()
  group.getLayer()?.batchDraw()
}
