/**
 * PenController - 钢笔工具交互控制器
 * 负责处理鼠标事件、键盘事件、拖拽逻辑、节点编辑等交互行为
 * 通过 PenContext 接口与 PenTool 主组件协作
 */

// Geometry functions
import {
  mirrorAround,
  computeFirstControl,
  calculateControlPoints,
  applyShift45DegreeConstraint,
} from './pen-geometry'
// Path functions
import { splitCurveSegment, generatePointId } from './pen-path'

import type {
  PenContext,
  PathPoint,
  ControlInfo,
  ModifierKeys,
  HandlesSymmetryMode,
  HoverPreviewPoint,
  AlignmentSnapInfo,
} from './types'

import { applyCursor } from '@/utils/cursor'

// =============== 画布事件处理 ===============

// 吸附与对齐常量（以屏幕像素为单位；将根据缩放换算到舞台坐标）
const SNAP_THRESHOLD_SCREEN = 8
// 拖拽识别阈值（屏幕像素）：用于区分点击与拖拽创建曲线
const DRAG_START_THRESHOLD_SCREEN = 5

function getStageScale(ctx: PenContext): number {
  const stage = ctx.stage
  if (!stage) return 1
  try {
    const sx = typeof (stage as any).scaleX === 'function' ? (stage as any).scaleX() : 1
    const sy = typeof (stage as any).scaleY === 'function' ? (stage as any).scaleY() : 1
    const scale = Math.max(Math.abs(sx || 1), Math.abs(sy || 1)) || 1
    return scale
  } catch {
    return 1
  }
}

function getSnapThresholdInStage(ctx: PenContext): number {
  const stageScale = getStageScale(ctx)
  return SNAP_THRESHOLD_SCREEN / (stageScale || 1)
}

function getDragStartThresholdInStage(ctx: PenContext): number {
  const stageScale = getStageScale(ctx)
  return DRAG_START_THRESHOLD_SCREEN / (stageScale || 1)
}

/**
 * 收集舞台坐标系下的候选对齐线（垂直/水平）
 */
// 简易缓存：缓存场景中非钢笔覆盖节点的边/中心线，减少 getClientRect 开销
let cachedSceneLines: { layerRef: any; xs: number[]; ys: number[]; ts: number } = {
  layerRef: null,
  xs: [],
  ys: [],
  ts: 0,
}

function collectSceneNodeLinesWithCache(ctx: PenContext): { xs: number[]; ys: number[] } {
  const layer = ctx.layer
  const stage = ctx.stage
  if (!layer || !stage) return { xs: [], ys: [] }

  const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()
  // 16ms TTL；若层未变且在一个刷新周期内，复用缓存
  if (cachedSceneLines.layerRef === layer && now - cachedSceneLines.ts < 16) {
    return { xs: cachedSceneLines.xs, ys: cachedSceneLines.ys }
  }

  const xs: number[] = []
  const ys: number[] = []
  try {
    const nodes = layer.getChildren(() => true) || []
    nodes.forEach(node => {
      const attr = (node as any).attrs || {}
      if (attr.penOverlay) return
      if (typeof (node as any).isVisible === 'function' && !(node as any).isVisible()) return
      if (typeof (node as any).getClientRect !== 'function') return
      const rect = (node as any).getClientRect({ relativeTo: stage })
      if (!rect || !isFinite(rect.x) || !isFinite(rect.y)) return
      const left = rect.x
      const right = rect.x + rect.width
      const top = rect.y
      const bottom = rect.y + rect.height
      const cx = rect.x + rect.width / 2
      const cy = rect.y + rect.height / 2
      if (isFinite(left)) xs.push(left)
      if (isFinite(cx)) xs.push(cx)
      if (isFinite(right)) xs.push(right)
      if (isFinite(top)) ys.push(top)
      if (isFinite(cy)) ys.push(cy)
      if (isFinite(bottom)) ys.push(bottom)
    })
  } catch {
    // 忽略异常
  }

  cachedSceneLines = { layerRef: layer, xs, ys, ts: now }
  return { xs, ys }
}

function collectStageSnapLines(
  ctx: PenContext,
  excludePointIndices?: Set<number>
): { xs: number[]; ys: number[] } {
  const xs: number[] = []
  const ys: number[] = []

  const layer = ctx.layer
  const stage = ctx.stage
  if (!layer || !stage) return { xs, ys }

  const toStage = layer.getAbsoluteTransform().copy()

  // 1) 当前编辑路径与已完成路径的锚点（对齐到相同 x 或 y）
  const pushPoint = (p?: { x: number; y: number }) => {
    if (!p) return
    const sp = toStage.point({ x: p.x, y: p.y })
    xs.push(sp.x)
    ys.push(sp.y)
  }

  ctx.pathPoints.value.forEach((p, idx) => {
    if (excludePointIndices && excludePointIndices.has(idx)) return
    pushPoint(p)
  })
  ctx.completedPaths.value.forEach(cp => {
    cp.points.forEach(p => pushPoint(p))
  })

  // 2) 图层中已有的形状边界（左/中/右，上/中/下）
  const cached = collectSceneNodeLinesWithCache(ctx)
  xs.push(...cached.xs)
  ys.push(...cached.ys)

  return { xs, ys }
}

/**
 * 计算给定"图层坐标"位置的吸附结果，返回吸附后的图层坐标与对齐线信息
 */
function calculateSnapForLayerPos(
  ctx: PenContext,
  layerPos: { x: number; y: number },
  excludePointIndices?: Set<number>
): { pos: { x: number; y: number }; snapped: boolean; info?: AlignmentSnapInfo } {
  const layer = ctx.layer
  const stage = ctx.stage
  if (!layer || !stage) return { pos: layerPos, snapped: false }

  const toStage = layer.getAbsoluteTransform().copy()
  const toLayer = toStage.copy().invert()

  const sp = toStage.point(layerPos)
  const { xs, ys } = collectStageSnapLines(ctx, excludePointIndices)
  const threshold = getSnapThresholdInStage(ctx)

  let bestVX: { value: number; dist: number } | null = null
  let bestHY: { value: number; dist: number } | null = null

  for (const x of xs) {
    const d = Math.abs(sp.x - x)
    if (d <= threshold && (!bestVX || d < bestVX.dist)) {
      bestVX = { value: x, dist: d }
    }
  }
  for (const y of ys) {
    const d = Math.abs(sp.y - y)
    if (d <= threshold && (!bestHY || d < bestHY.dist)) {
      bestHY = { value: y, dist: d }
    }
  }

  const snappedX = !!bestVX
  const snappedY = !!bestHY
  if (!snappedX && !snappedY) return { pos: layerPos, snapped: false }

  const snappedStage = {
    x: snappedX ? bestVX!.value : sp.x,
    y: snappedY ? bestHY!.value : sp.y,
  }

  const lp = toLayer.point(snappedStage)

  const info: AlignmentSnapInfo = {
    hasHorizontal: snappedY,
    hasVertical: snappedX,
    horizontal: snappedY ? { stageY: snappedStage.y } : undefined,
    vertical: snappedX ? { stageX: snappedStage.x } : undefined,
  }

  return { pos: { x: lp.x, y: lp.y }, snapped: true, info }
}

/** 处理来自画布的鼠标按下事件 */
export function handleCanvasMouseDown(
  ctx: PenContext,
  _pos: { x: number; y: number },
  evt: MouseEvent
) {
  evt.preventDefault()
  // 开始一次可撤销的交互（以 MouseDown 为起点）
  ctx.historyStart?.('pen-mousedown')
  const stagePos = ctx.stage?.getPointerPosition()
  if (!stagePos) return

  // 将舞台坐标转换为图层局部坐标，保证与 pathPoints 同一坐标系
  const pos = ctx.layer
    ? ctx.layer.getAbsoluteTransform().copy().invert().point(stagePos)
    : stagePos

  if (ctx.mode.value === 'create' || ctx.isDrawing.value) {
    handleCreateModeMouseDown(ctx, pos, evt)
  } else {
    // 编辑模式：支持按空白处按下开始矩形框选（Shift 叠加选择）
    const clickedPointIndex = findClickedPoint(ctx, pos)
    const controlInfo = findClickedControl(ctx, pos)
    // 空白处：不再自绘框选，复用已有框选（Group/Canvas）
    if (clickedPointIndex === -1 && !controlInfo) {
      return
    }
    handleEditModeMouseDown(ctx, pos, null, evt)
  }
}

/** 处理来自画布的鼠标移动事件 */
export function handleCanvasMouseMove(
  ctx: PenContext,
  _pos: { x: number; y: number },
  evt: MouseEvent
) {
  const stagePos = ctx.stage?.getPointerPosition()
  if (!stagePos) return

  // 转换为图层坐标
  const pos = ctx.layer
    ? ctx.layer.getAbsoluteTransform().copy().invert().point(stagePos)
    : stagePos

  if (ctx.mode.value === 'create' || ctx.isDrawing.value) {
    handleCreateModeMouseMove(ctx, pos, evt)
  } else {
    // 不复用内部框选逻辑
    handleEditModeMouseMove(ctx, pos, evt)
  }

  // 非编辑或正在拖拽/绘制时，清除预览点与悬浮段
  const isEdit = ctx.mode.value === 'edit'
  const notDragging = ctx.dragState.value.mode === 'none'
  const notDrawing = !ctx.isDrawing.value
  const shouldKeepHover = isEdit && notDragging && notDrawing
  if (!shouldKeepHover) {
    ctx.clearPathHover()
  }
  // suika 风格光标：创建模式下根据 Alt 与闭合预览提示
  try {
    const stage = ctx.stage
    const layer = ctx.layer
    if (stage && layer) {
      const container = stage.container()
      if (ctx.mode.value === 'create') {
        const points = ctx.pathPoints.value
        const len = points.length
        const isAlt = !!evt?.altKey
        if (len > 0) {
          // 判断是否靠近当前子路径起点以便闭合
          let subStartIndex = 0
          for (let i = len - 1; i >= 0; i--) {
            if (points[i]?.type === 'M') {
              subStartIndex = i
              break
            }
          }
          const start = points[subStartIndex]
          if (start) {
            const toStage = layer.getAbsoluteTransform().copy()
            const sp = toStage.point({ x: start.x, y: start.y })
            const mouse = stage.getPointerPosition()
            if (mouse) {
              const dx = mouse.x - sp.x
              const dy = mouse.y - sp.y
              const dist2 = dx * dx + dy * dy
              const threshold = 10 * 10
              if (dist2 <= threshold && len > 2) {
                applyCursor(container, 'pen-close')
                return
              }
            }
          }
        }
        // Alt 表示移除锚点的预览
        if (isAlt) applyCursor(container, 'pen-anchor-remove')
        else applyCursor(container, 'pen')
      }
    }
  } catch {}

  // 复用已有矩形框选：若画布上存在全局 selection-rectangle，则根据其范围命中锚点/控制柄
  if (ctx.mode.value === 'edit' && ctx.layer && ctx.stage) {
    try {
      const rectNode = ctx.layer.findOne('#selection-rectangle') as any
      if (rectNode && rectNode.isVisible && rectNode.isVisible()) {
        const rect = rectNode.getClientRect()
        // shift 叠加，否则覆盖
        const additive = !!evt?.shiftKey

        const baseAnchors = additive ? ctx.selectedAnchors.value.slice() : []
        const baseHandles = additive ? ctx.selectedHandles.value.slice() : []

        const nextAnchors = new Set<number>(baseAnchors)
        const nextHandles = new Set<string>(baseHandles.map(h => `${h.index}:${h.controlType}`))

        const toStage = ctx.layer.getAbsoluteTransform().copy()
        const hit = (x: number, y: number) =>
          x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height

        // 命中锚点
        ctx.pathPoints.value.forEach((p, i) => {
          const abs = toStage.point({ x: p.x, y: p.y })
          if (hit(abs.x, abs.y)) nextAnchors.add(i)
        })

        // 命中控制柄
        ctx.pathPoints.value.forEach((p, i) => {
          if (p.cp1) {
            const c1 = toStage.point({ x: p.cp1.x, y: p.cp1.y })
            if (hit(c1.x, c1.y)) nextHandles.add(`${i}:cp1`)
          }
          if (p.cp2) {
            const c2 = toStage.point({ x: p.cp2.x, y: p.cp2.y })
            if (hit(c2.x, c2.y)) nextHandles.add(`${i}:cp2`)
          }
        })

        ctx.selectedAnchors.value = Array.from(nextAnchors)
        ctx.selectedHandles.value = Array.from(nextHandles).map(key => {
          const [idx, ct] = key.split(':')
          return { index: Number(idx), controlType: ct as 'cp1' | 'cp2' }
        })

        ctx.updateVisualization()
      }
    } catch {
      // 忽略异常，避免影响主流程
    }
  }

  // 在创建模式：当未按下鼠标（evt.buttons===0）时，实时更新预览锚点（与 suika 一致）
  if (ctx.mode.value === 'create') {
    if ((evt as MouseEvent)?.buttons === 0) {
      try {
        // 根据suika实现：检查最近锚点和线段投影，决定预览点位置和光标样式
        const currentPoints = ctx.pathPoints.value
        let snapPoint: { x: number; y: number } | null = null
        let segmentIndex = -1
        let pathIndex = -1

        // 1. 检查是否靠近现有锚点（用于闭合检测）
        const startPoint = currentPoints.find(p => p.type === 'M')
        const tolerance = 8 // 像素容差，与suika保持一致
        if (startPoint && currentPoints.length > 1) {
          const distToStart = Math.sqrt(
            Math.pow(pos.x - startPoint.x, 2) + Math.pow(pos.y - startPoint.y, 2)
          )
          if (distToStart <= tolerance) {
            snapPoint = { x: startPoint.x, y: startPoint.y }
            // 找到起点在当前路径中的索引
            pathIndex = -1 // 当前编辑路径
            segmentIndex = 0 // 起点
          }
        }

        // 2. 如果没有锚点吸附，检查是否靠近线段（用于中点添加）
        if (!snapPoint) {
          // 检查当前路径的线段
          for (let i = 0; i < currentPoints.length - 1; i++) {
            const p1 = currentPoints[i]
            const p2 = currentPoints[i + 1]
            if (p2.type === 'M') continue // 跳过跨子路径的段

            const closest = getClosestPointOnSegment(p1, p2, pos)
            const distance = Math.sqrt(
              Math.pow(pos.x - closest.x, 2) + Math.pow(pos.y - closest.y, 2)
            )

            if (distance <= tolerance) {
              snapPoint = { x: closest.x, y: closest.y }
              pathIndex = -1 // 当前编辑路径
              segmentIndex = i // 线段索引
              // 记录 t 以便曲线插点
              ;(ctx as any)._hoverT = closest.t
              break
            }
          }

          // 若当前路径闭合，检查末段（最后点 -> 子路径起点）
          if (!snapPoint && ctx.pathClosed.value && currentPoints.length > 2) {
            const endIdx = currentPoints.length - 1
            const startIdx = getCurrentSubpathStartIndex(currentPoints)
            if (startIdx >= 0 && startIdx < endIdx) {
              const p1 = currentPoints[endIdx]
              const p2 = currentPoints[startIdx]
              const closest = getClosestPointOnSegment(p1, p2, pos)
              const distance = Math.hypot(pos.x - closest.x, pos.y - closest.y)
              if (distance <= tolerance) {
                snapPoint = { x: closest.x, y: closest.y }
                pathIndex = -1
                segmentIndex = endIdx
                ;(ctx as any)._hoverT = closest.t
              }
            }
          }

          // 检查已完成路径的线段
          if (!snapPoint) {
            const completedPaths = ctx.completedPaths.value
            for (let pIdx = 0; pIdx < completedPaths.length; pIdx++) {
              const completedPath = completedPaths[pIdx]
              const total = completedPath.points.length
              for (let i = 0; i < total - 1; i++) {
                const p1 = completedPath.points[i]
                const p2 = completedPath.points[i + 1]
                if (p2.type === 'M') continue

                const closest = getClosestPointOnSegment(p1, p2, pos)
                const distance = Math.sqrt(
                  Math.pow(pos.x - closest.x, 2) + Math.pow(pos.y - closest.y, 2)
                )

                if (distance <= tolerance) {
                  snapPoint = { x: closest.x, y: closest.y }
                  pathIndex = pIdx
                  segmentIndex = i
                  ;(ctx as any)._hoverT = closest.t
                  break
                }
              }
              if (snapPoint) break
              // 若该已完成路径闭合，补充检查闭合段（最后点到起点）
              if (!snapPoint && completedPath.closed && total > 2) {
                const endIdx = total - 1
                const startIdx = 0 // 简化：此完成路径的起点
                const p1 = completedPath.points[endIdx]
                const p2 = completedPath.points[startIdx]
                const closest = getClosestPointOnSegment(p1, p2, pos)
                const distance = Math.hypot(pos.x - closest.x, pos.y - closest.y)
                if (distance <= tolerance) {
                  snapPoint = { x: closest.x, y: closest.y }
                  pathIndex = pIdx
                  segmentIndex = endIdx
                  ;(ctx as any)._hoverT = closest.t
                }
              }
            }
          }
        }

        // 更新预览点位置
        const previewPos = snapPoint || pos
        ctx.hoverPreviewPoint.value = {
          x: previewPos.x,
          y: previewPos.y,
          pathIndex,
          segmentIndex,
          t: (ctx as any)._hoverT,
        }
        ctx.updateHoverPreviewPoint()
      } catch {
        // ignore
      }
    }
  }
}

/** 处理来自画布的鼠标释放事件 */
export function handleCanvasMouseUp(
  ctx: PenContext,
  _pos: { x: number; y: number },
  evt: MouseEvent
) {
  const stagePos = ctx.stage?.getPointerPosition()
  if (!stagePos) return

  // 转换为图层坐标
  const pos = ctx.layer
    ? ctx.layer.getAbsoluteTransform().copy().invert().point(stagePos)
    : stagePos

  if (ctx.mode.value === 'create' || ctx.isDrawing.value) {
    handleCreateModeMouseUp(ctx, pos, evt)
  } else {
    // 不复用内部框选逻辑
    handleEditModeMouseUp(ctx, pos, evt)
  }

  // 鼠标释放：提交一次历史快照（避免在 move 过程中刷屏）
  ctx.historyCommit?.('pen-mouseup')
}

/** 处理来自画布的右键菜单事件 */
export function handleCanvasContextMenu(
  ctx: PenContext,
  _pos: { x: number; y: number },
  evt: MouseEvent
) {
  if (ctx.isDrawing.value) {
    evt.preventDefault()
    finishPath(ctx)
    ctx.historyCommit?.('pen-contextmenu-finish')
  }
}

/** 处理来自画布的鼠标离开事件 */
export function handleCanvasMouseLeave(ctx: PenContext) {
  ctx.clearPathHover()
  ctx.clearGuideLines()
}

// =============== 创建模式事件 ===============

function handleCreateModeMouseDown(
  ctx: PenContext,
  pos: { x: number; y: number },
  _evt: MouseEvent
) {
  const points = ctx.pathPoints.value

  // 命中检测：是否点击现有点
  const clickedPointIndex = findClickedPoint(ctx, pos)

  if (clickedPointIndex !== -1) {
    // Shift+Esc 续写场景：未处于绘制流程时，点击当前子路径的起点也应允许进入闭合拖拽
    if (!ctx.isDrawing.value && ctx.resumeFromLastPointPending?.value) {
      const lastIndex = points.length - 1
      const subStartIndex = getCurrentSubpathStartIndex(points)
      const subpathLength = lastIndex - subStartIndex + 1
      if (clickedPointIndex === subStartIndex && subpathLength >= 2) {
        if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)
        ctx.dragState.value = {
          mode: 'closing',
          startPos: pos,
          pointIndex: subStartIndex,
        }
        // 开始闭合时重置首点入射手柄
        const fp = points[subStartIndex]
        const resetFirst = { ...fp, cp1: undefined }
        const updated = [...points]
        updated[subStartIndex] = resetFirst
        ctx.pathPoints.value = updated
        // 临时闭合以显示闭合段形状
        ctx.pathClosed.value = true
        // 消费续写标记
        if (ctx.resumeFromLastPointPending) ctx.resumeFromLastPointPending.value = false
        ctx.updateVisualization()
        ctx.requestDraw()
        return
      }
    }
    if (ctx.isDrawing.value) {
      const lastIndex = points.length - 1
      const subStartIndex = getCurrentSubpathStartIndex(points)
      if (clickedPointIndex === lastIndex) {
        // 点击当前点：结束当前子路径（保持创建模式，不移入完成集合）
        ctx.isDrawing.value = false
        if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)
        ctx.clearPathHover()
        ctx.selectedPointIndex.value = null
        // 结束开放子路径时，确保首尾为单手柄
        sanitizeOpenSubpathEndpoints(ctx)
        if (ctx.subpathBreakPending) ctx.subpathBreakPending.value = true
        ctx.requestDraw()
        ctx.emitPathUpdated()
        return
      }
      const subpathLength = lastIndex - subStartIndex + 1
      // 点击当前子路径的起点（不包括当前点）=> 进入闭合拖拽（对齐 suika）
      if (clickedPointIndex === subStartIndex && subpathLength >= 2) {
        if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)
        ctx.dragState.value = {
          mode: 'closing',
          startPos: pos,
          pointIndex: subStartIndex,
        }
        // 对齐 suika：开始闭合时重置首点入射手柄（in）
        const fp = points[subStartIndex]
        const resetFirst = { ...fp, cp1: undefined }
        const updated = [...points]
        updated[subStartIndex] = resetFirst
        ctx.pathPoints.value = updated
        // 临时闭合以显示闭合段形状
        ctx.pathClosed.value = true
        ctx.updateVisualization()
        ctx.requestDraw()
        return
      }
      // 点击中间点：将该点作为终点并结束当前链条（对齐 Figma）
      {
        const anchor = points[clickedPointIndex]
        if (!anchor) return

        // 隐藏预览线
        if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)

        const updatedPoints = ctx.pathPoints.value
        const lastPoint = updatedPoints.length > 0 ? updatedPoints[updatedPoints.length - 1] : null
        const shouldCreateCurve = !!(lastPoint && lastPoint.cp2)

        const usePos = { x: anchor.x, y: anchor.y }

        let newPoint: PathPoint
        if (shouldCreateCurve) {
          const controlPoints = calculateControlPoints(lastPoint!, usePos)
          let cp1: { x: number; y: number }
          if (controlPoints) {
            cp1 = { x: usePos.x, y: usePos.y }
          } else {
            cp1 = {
              x: usePos.x - (usePos.x - lastPoint!.x) * 0.33,
              y: usePos.y - (usePos.y - lastPoint!.y) * 0.33,
            }
          }
          newPoint = {
            x: usePos.x,
            y: usePos.y,
            type: 'C',
            cp1,
            id: generatePointId(),
          }
        } else {
          newPoint = {
            x: usePos.x,
            y: usePos.y,
            type: 'L',
            id: generatePointId(),
          }
        }

        // 追加连接段并软收笔
        ctx.pathPoints.value = [...updatedPoints, newPoint]

        ctx.isDrawing.value = false
        ctx.clearPathHover()
        ctx.selectedPointIndex.value = null
        // 结束开放子路径时，确保首尾为单手柄
        sanitizeOpenSubpathEndpoints(ctx)
        if (ctx.subpathBreakPending) ctx.subpathBreakPending.value = true

        ctx.updateVisualization()
        ctx.requestDraw()
        ctx.emitPathUpdated()
        return
      }
    }
    // 创建模式下未处于绘制流程：点击现有点不应打断闭合或消费 subpathBreakPending，直接忽略
    return
  }

  // 点击空白：
  // 1) 若 ESC 触发了子路径断开，则不开启保存，仅标记被消费
  // 2) 否则如果已有有效路径且未在绘制，则将当前路径保存到完成集合，并清空以开启新路径
  if (!ctx.isDrawing.value) {
    if (ctx.subpathBreakPending?.value) {
      // 消费标记，仅用于下一次点击
      ctx.subpathBreakPending.value = false
      const wasClosed = ctx.pathClosed.value
      // 新起子路径：取消全局闭合，以避免跨子路径错误闭合
      ctx.pathClosed.value = false
      // 若上一次为闭合：
      // - 正常 Esc：提交到完成集合（保持旧行为）
      // - Shift+Esc（resumeFromLastPointPending=true）：不提交，保留点列以在同一路径中新起子路径
      if (wasClosed && ctx.pathPoints.value.length > 1) {
        const shouldKeepInSamePath = !!ctx.resumeFromLastPointPending?.value
        if (!shouldKeepInSamePath) {
          const toSave = [...ctx.pathPoints.value]
          ctx.completedPaths.value = [...ctx.completedPaths.value, { points: toSave, closed: true }]
          // 清空当前编辑路径，准备新路径
          ctx.pathPoints.value = []
          ctx.selectedPointIndex.value = null
        }
      }
    } else if (ctx.pathClosed.value || ctx.pathPoints.value.length > 1) {
      // 保存当前路径到已完成路径集合
      if (ctx.pathPoints.value.length > 0) {
        const pointsToSave = ctx.pathClosed.value
          ? [...ctx.pathPoints.value]
          : sanitizeOpenEndpointsForAllSubpaths(ctx.pathPoints.value)
        ctx.completedPaths.value = [
          ...ctx.completedPaths.value,
          { points: pointsToSave, closed: ctx.pathClosed.value },
        ]
      }
      // 清空为新路径
      ctx.pathPoints.value = []
      ctx.pathClosed.value = false
      ctx.selectedPointIndex.value = null
    }
  }

  // 隐藏预览线：拖拽创建把手时不显示到下一点的预览
  if (ctx.shapes?.previewLine) {
    ctx.shapes.previewLine.visible(false)
    ctx.requestDraw()
  }

  // 创建新锚点
  const updatedPoints = ctx.pathPoints.value
  const startingNewSubpath = !ctx.isDrawing.value
  const lastPoint = updatedPoints.length > 0 ? updatedPoints[updatedPoints.length - 1] : null
  const shouldCreateCurve = !!(lastPoint && lastPoint.cp2)

  let newPoint: PathPoint

  if (startingNewSubpath) {
    // 若启用“从上一点继续绘制”，则不新起子路径（不插入 M），
    // 而是直接在同一子路径追加下一点，保持为“一段路径”。
    const resume = !!ctx.resumeFromLastPointPending?.value && updatedPoints.length > 0
    if (resume) {
      // 消费恢复标记
      ctx.resumeFromLastPointPending!.value = false

      const last = updatedPoints[updatedPoints.length - 1]

      // 目标位置（吸附后）
      const snapA = calculateSnapForLayerPos(ctx, pos)
      const usePosA = snapA.pos
      if (snapA.snapped && snapA.info) ctx.showGuideLines(snapA.info)

      // 需求：Shift+Esc 后以直线开始
      // 为确保直线，需清除上一点的出射控制柄 cp2，避免被视为贝塞尔段
      const newPoints = [...updatedPoints]
      newPoints[newPoints.length - 1] = { ...last, cp2: undefined }
      const nextPoint: PathPoint = { x: usePosA.x, y: usePosA.y, type: 'L', id: generatePointId() }

      // 设置点列与拖拽状态：从 last 到 usePosA 预览/拖拽
      ctx.pathPoints.value = [...newPoints, nextPoint]
      ctx.pathClosed.value = false
      ctx.dragState.value = {
        mode: 'creating_curve',
        isCreatingNewPoint: true,
        startPos: { x: last.x, y: last.y },
        currentPos: usePosA,
      }
      ctx.isDrawing.value = true
      ctx.updateVisualization()
      return
    }

    // 正常：以点击位置为新子路径起点 M
    const snap1 = calculateSnapForLayerPos(ctx, pos)
    const usePos = snap1.pos
    if (snap1.snapped && snap1.info) ctx.showGuideLines(snap1.info)
    newPoint = {
      x: usePos.x,
      y: usePos.y,
      type: 'M',
      id: generatePointId(),
    }
    // 开启新子路径时，明确退出闭合状态，避免后续误将尾段视为闭合段
    ctx.pathClosed.value = false
  } else if (updatedPoints.length === 0) {
    const snap2 = calculateSnapForLayerPos(ctx, pos)
    const usePos = snap2.pos
    if (snap2.snapped && snap2.info) ctx.showGuideLines(snap2.info)
    newPoint = {
      x: usePos.x,
      y: usePos.y,
      type: 'M',
      id: generatePointId(),
    }
  } else if (shouldCreateCurve) {
    // 曲线点：与预览线控制逻辑一致
    const controlPoints = calculateControlPoints(lastPoint!, pos)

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

    const snap3 = calculateSnapForLayerPos(ctx, pos)
    const usePos = snap3.pos
    if (snap3.snapped && snap3.info) ctx.showGuideLines(snap3.info)
    newPoint = {
      x: usePos.x,
      y: usePos.y,
      type: 'C',
      cp1: cp1,
      id: generatePointId(),
    }
  } else {
    const snap4 = calculateSnapForLayerPos(ctx, pos)
    const usePos = snap4.pos
    if (snap4.snapped && snap4.info) ctx.showGuideLines(snap4.info)
    newPoint = {
      x: usePos.x,
      y: usePos.y,
      type: 'L',
      id: generatePointId(),
    }
  }

  // 设置拖拽状态
  ctx.dragState.value = {
    mode: 'creating_curve',
    isCreatingNewPoint: true,
    startPos: pos,
    currentPos: pos,
  }

  ctx.isDrawing.value = true
  ctx.pathPoints.value = [...updatedPoints, newPoint]

  ctx.updateVisualization()
}

function handleCreateModeMouseMove(
  ctx: PenContext,
  pos: { x: number; y: number },
  evt?: MouseEvent
) {
  const dragState = ctx.dragState.value

  if (dragState.mode === 'creating_curve' && dragState.isCreatingNewPoint) {
    const modifierKeys: ModifierKeys = {
      alt: !!evt?.altKey,
      shift: !!evt?.shiftKey,
      cmd: !!(evt?.metaKey || evt?.ctrlKey),
    }
    handleCurveCreation(ctx, pos, modifierKeys)
  } else if (dragState.mode === 'closing' && dragState.pointIndex !== undefined) {
    // 闭合拖拽：调整首点控制柄；默认对称（Alt 打破对称）
    const points = ctx.pathPoints.value
    if (points.length < 2) return
    const startIdx = dragState.pointIndex
    const firstPoint = points[startIdx]
    const lastPoint = points[points.length - 1]
    if (!firstPoint || !lastPoint) return

    // 可选：Shift 约束 45 度
    let target = pos
    if (evt?.shiftKey) {
      target = applyShift45DegreeConstraint({ x: firstPoint.x, y: firstPoint.y }, pos, true)
    }

    const dx = target.x - firstPoint.x
    const dy = target.y - firstPoint.y
    const altPressed = !!evt?.altKey

    const updated = [...points]
    const newCp1 = { x: firstPoint.x - dx, y: firstPoint.y - dy }
    const newCp2 = altPressed ? firstPoint.cp2 : { x: firstPoint.x + dx, y: firstPoint.y + dy }
    // 起点保持 'M'，但允许同时拥有 cp1/cp2 以供显示（与 suika 行为一致）
    updated[startIdx] = {
      ...firstPoint,
      type: 'M',
      cp1: newCp1,
      cp2: newCp2,
    }

    ctx.pathClosed.value = true
    ctx.pathPoints.value = updated
    if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)
    ctx.updateVisualization()
    // 拖拽闭合时不高频提交历史，等 mouseup
  } else if (ctx.isDrawing.value) {
    // 应用shift45度约束到预览
    const modifierKeys: ModifierKeys = {
      alt: !!evt?.altKey,
      shift: !!evt?.shiftKey,
      cmd: !!(evt?.metaKey || evt?.ctrlKey),
    }

    let target = pos
    if (modifierKeys.shift && ctx.pathPoints.value.length > 0) {
      const lastPoint = ctx.pathPoints.value[ctx.pathPoints.value.length - 1]
      target = applyShift45DegreeConstraint({ x: lastPoint.x, y: lastPoint.y }, pos, true)
    }

    // 支持按住 Cmd/Ctrl 临时禁用吸附
    if (modifierKeys.cmd) {
      ctx.clearGuideLines()
      updatePreview(ctx, target)
    } else {
      const exclude = new Set<number>()
      if (ctx.pathPoints.value.length > 0) exclude.add(ctx.pathPoints.value.length - 1)
      const snap = calculateSnapForLayerPos(ctx, target, exclude)
      if (snap.snapped && snap.info) ctx.showGuideLines(snap.info)
      else ctx.clearGuideLines()
      updatePreview(ctx, snap.pos)
    }
  }
}

function handleCreateModeMouseUp(ctx: PenContext, pos: { x: number; y: number }, _evt: MouseEvent) {
  const dragState = ctx.dragState.value

  if (dragState.mode === 'creating_curve' && dragState.isCreatingNewPoint) {
    finalizeCurveCreation(ctx, pos)
  } else if (dragState.mode === 'closing') {
    // 结束闭合拖拽：软闭合当前子路径，保持在同一路径内，允许继续绘制
    softCloseCurrentSubpath(ctx)
  }

  // 鼠标释放后，若仍处于绘制流程，则立刻更新预览线（无需等待鼠标移动）
  if (ctx.isDrawing.value) {
    updatePreview(ctx, pos)
  }

  ctx.dragState.value = { mode: 'none' }
  // 拖拽流程结束后再重建段命中，避免拖拽过程反复销毁/创建
  ctx.scheduleRebuildSegmentHitShapes()
}

// =============== 编辑模式事件 ===============

function handleEditModeMouseDown(
  ctx: PenContext,
  pos: { x: number; y: number },
  _target: unknown,
  evt: MouseEvent
) {
  // 检查是否点击在控制点上
  const controlInfo = findClickedControl(ctx, pos)
  if (controlInfo) {
    // 同步当前选中的锚点索引，供属性面板与快捷键使用
    ctx.selectedPointIndex.value = controlInfo.pointIndex
    const inMulti = ctx.selectedHandles.value.some(
      h => h.index === controlInfo.pointIndex && h.controlType === controlInfo.controlType
    )
    if (!inMulti) {
      // 点击控制柄：以该控制柄为新的选择（清空锚点）
      ctx.selectedAnchors.value = []
      ctx.selectedHandles.value = [
        { index: controlInfo.pointIndex, controlType: controlInfo.controlType },
      ]

      ctx.updateHighlightPath()
      ctx.updateVisualization()
    }
    // 进入控制柄拖拽模式，启用对称模式逻辑
    ctx.dragState.value = {
      mode: 'control',
      pointIndex: controlInfo.pointIndex,
      controlType: controlInfo.controlType,
      startPos: pos,
    }
    return
  }

  // 检查是否点击在路径点上
  const pointIndex = findClickedPoint(ctx, pos)
  if (pointIndex !== -1) {
    // 同步当前选中的锚点索引
    ctx.selectedPointIndex.value = pointIndex
    if (!ctx.selectedAnchors.value.includes(pointIndex)) {
      // 若不在多选集合：根据 Shift 决定叠加或重置
      if (evt.shiftKey) {
        const set = new Set(ctx.selectedAnchors.value)
        set.add(pointIndex)
        ctx.selectedAnchors.value = Array.from(set)
      } else {
        ctx.selectedAnchors.value = [pointIndex]
        ctx.selectedHandles.value = []
      }
      ctx.updateHighlightPath()
      ctx.updateVisualization()
    }
    // 对齐 suika：锚点拖拽采用 multi 路径编辑风格
    ctx.dragState.value = {
      mode: 'multi',
      startPos: pos,
      multiAnchorsIndices: ctx.selectedAnchors.value.slice(),
      multiHandles: ctx.selectedHandles.value.slice(),
    }
    return
  }

  // 若当前存在段中点预览，则优先插入新点
  // 改为仅在点击预览点时插入（由 view 层的预览点点击触发），
  // 普通段点击不再自动插点，这里不处理。

  // 点击在空白处 - 清除选择
  clearSelection(ctx)
}

function handleEditModeMouseMove(ctx: PenContext, pos: { x: number; y: number }, evt?: MouseEvent) {
  const dragState = ctx.dragState.value

  // 在编辑模式下，如果没有正在拖拽，实时更新预览锚点位置
  if (dragState.mode === 'none' && (evt as MouseEvent)?.buttons === 0) {
    try {
      // 与创建模式类似的逻辑：检查最近锚点和线段投影
      const currentPoints = ctx.pathPoints.value
      let snapPoint: { x: number; y: number } | null = null
      let segmentIndex = -1
      let pathIndex = -1

      // 1. 检查是否靠近现有锚点（编辑模式下用于选择）
      const tolerance = 8 // 像素容差
      for (let i = 0; i < currentPoints.length; i++) {
        const point = currentPoints[i]
        const distance = Math.sqrt(Math.pow(pos.x - point.x, 2) + Math.pow(pos.y - point.y, 2))
        if (distance <= tolerance) {
          snapPoint = { x: point.x, y: point.y }
          pathIndex = -1 // 当前编辑路径
          segmentIndex = i // 锚点索引
          break
        }
      }

      // 2. 如果没有锚点吸附，检查是否靠近线段（用于中点添加）
      if (!snapPoint) {
        // 检查当前路径的线段
        for (let i = 0; i < currentPoints.length - 1; i++) {
          const p1 = currentPoints[i]
          const p2 = currentPoints[i + 1]
          if (p2.type === 'M') continue // 跳过跨子路径的段

          const closest = getClosestPointOnSegment(p1, p2, pos)
          const distance = Math.sqrt(
            Math.pow(pos.x - closest.x, 2) + Math.pow(pos.y - closest.y, 2)
          )

          if (distance <= tolerance) {
            snapPoint = { x: closest.x, y: closest.y }
            pathIndex = -1 // 当前编辑路径
            segmentIndex = i // 线段索引
            ;(ctx as any)._hoverT = closest.t
            break
          }
        }

        // 若当前路径闭合，检查末段（最后点 -> 子路径起点）
        if (!snapPoint && ctx.pathClosed.value && currentPoints.length > 2) {
          const endIdx = currentPoints.length - 1
          const startIdx = getCurrentSubpathStartIndex(currentPoints)
          if (startIdx >= 0 && startIdx < endIdx) {
            const p1 = currentPoints[endIdx]
            const p2 = currentPoints[startIdx]
            const closest = getClosestPointOnSegment(p1, p2, pos)
            const distance = Math.hypot(pos.x - closest.x, pos.y - closest.y)
            if (distance <= tolerance) {
              snapPoint = { x: closest.x, y: closest.y }
              pathIndex = -1
              segmentIndex = endIdx
              ;(ctx as any)._hoverT = closest.t
            }
          }
        }

        // 检查已完成路径的线段
        if (!snapPoint) {
          const completedPaths = ctx.completedPaths.value
          for (let pIdx = 0; pIdx < completedPaths.length; pIdx++) {
            const completedPath = completedPaths[pIdx]
            for (let i = 0; i < completedPath.points.length - 1; i++) {
              const p1 = completedPath.points[i]
              const p2 = completedPath.points[i + 1]
              if (p2.type === 'M') continue

              const closest = getClosestPointOnSegment(p1, p2, pos)
              const distance = Math.sqrt(
                Math.pow(pos.x - closest.x, 2) + Math.pow(pos.y - closest.y, 2)
              )

              if (distance <= tolerance) {
                snapPoint = { x: closest.x, y: closest.y }
                pathIndex = pIdx
                segmentIndex = i
                ;(ctx as any)._hoverT = closest.t
                break
              }
            }
            if (snapPoint) break
          }
        }
      }

      // 更新预览点位置（编辑模式下实时跟随鼠标）
      if (snapPoint) {
        ctx.hoverPreviewPoint.value = {
          x: snapPoint.x,
          y: snapPoint.y,
          pathIndex,
          segmentIndex,
          t: (ctx as any)._hoverT,
        }
      } else {
        // 如果没有吸附到任何线段或锚点，清除预览点
        ctx.hoverPreviewPoint.value = null
      }
      ctx.updateHoverPreviewPoint()
    } catch {
      // ignore
    }
  }

  if (dragState.mode === 'point' && dragState.pointIndex !== undefined) {
    // 应用shift45度约束到点拖拽
    if (evt?.shiftKey && ctx.pathPoints.value.length > 0) {
      const anchorPoint = ctx.pathPoints.value[dragState.pointIndex]
      const constrainedPos = applyShift45DegreeConstraint(
        { x: anchorPoint.x, y: anchorPoint.y },
        pos,
        true
      )
      if (evt?.metaKey || evt?.ctrlKey) {
        ctx.clearGuideLines()
        updatePointPosition(ctx, dragState.pointIndex, constrainedPos)
      } else {
        const snap = calculateSnapForLayerPos(ctx, constrainedPos, new Set([dragState.pointIndex]))
        if (snap.snapped && snap.info) ctx.showGuideLines(snap.info)
        else ctx.clearGuideLines()
        updatePointPosition(ctx, dragState.pointIndex, snap.pos)
      }
    } else {
      if (evt?.metaKey || evt?.ctrlKey) {
        ctx.clearGuideLines()
        updatePointPosition(ctx, dragState.pointIndex, pos)
      } else {
        const snap = calculateSnapForLayerPos(ctx, pos, new Set([dragState.pointIndex]))
        if (snap.snapped && snap.info) ctx.showGuideLines(snap.info)
        else ctx.clearGuideLines()
        updatePointPosition(ctx, dragState.pointIndex, snap.pos)
      }
    }
  } else if (
    dragState.mode === 'control' &&
    dragState.pointIndex !== undefined &&
    dragState.controlType
  ) {
    // 检测修饰键状态
    const modifierKeys: ModifierKeys = {
      shift: evt?.shiftKey || false,
      alt: evt?.altKey || false,
      cmd: evt?.metaKey || evt?.ctrlKey || false,
    }

    const anchorPoint = ctx.pathPoints.value[dragState.pointIndex]
    const pointSymmetryMode = anchorPoint?.handlesSymmetryMode ?? ctx.handlesSymmetryMode.value

    // 应用shift45度约束到控制柄拖拽
    let targetPos = pos
    if (modifierKeys.shift) {
      targetPos = applyShift45DegreeConstraint({ x: anchorPoint.x, y: anchorPoint.y }, pos, true)
    }

    // 控制柄拖拽不显示/参与辅助线吸附（Figma 行为）
    updateControlPosition(
      ctx,
      dragState.pointIndex,
      dragState.controlType,
      targetPos,
      pointSymmetryMode,
      modifierKeys
    )
  } else if (dragState.mode === 'segment' && dragState.segmentIndex !== undefined) {
    // 段拖拽：同时移动该段的两个端点
    const points = ctx.pathPoints.value
    if (points.length < 2) return
    const segmentIndex = dragState.segmentIndex
    const isClosing =
      segmentIndex === points.length - 1 && ctx.pathClosed.value && points.length > 2
    const startIdx = segmentIndex
    const endIdx = isClosing ? getLastSubpathStartIndex(points) : segmentIndex + 1

    const startPoint = points[startIdx]
    const endPoint = points[endIdx]
    if (!startPoint || !endPoint) return

    // 以拖拽当前指针位置与初始中点差值作为位移量
    const startPos = dragState.startPos || { x: 0, y: 0 }
    // 参考点：当前段的起点移动后的目标位置
    const refTarget = {
      x: points[startIdx].x + (pos.x - startPos.x),
      y: points[startIdx].y + (pos.y - startPos.y),
    }
    let deltaX = refTarget.x - points[startIdx].x
    let deltaY = refTarget.y - points[startIdx].y
    if (evt?.metaKey || evt?.ctrlKey) {
      ctx.clearGuideLines()
    } else {
      const refSnap = calculateSnapForLayerPos(ctx, refTarget, new Set([startIdx, endIdx]))
      deltaX = refSnap.pos.x - points[startIdx].x
      deltaY = refSnap.pos.y - points[startIdx].y
      if (refSnap.snapped && refSnap.info) ctx.showGuideLines(refSnap.info)
      else ctx.clearGuideLines()
    }

    const movePoint = (p: PathPoint, dx: number, dy: number): PathPoint => {
      const moved: PathPoint = {
        ...p,
        x: p.x + dx,
        y: p.y + dy,
        cp1: p.cp1 ? { x: p.cp1.x + dx, y: p.cp1.y + dy } : p.cp1,
        cp2: p.cp2 ? { x: p.cp2.x + dx, y: p.cp2.y + dy } : p.cp2,
      }
      return moved
    }

    const updated = [...points]
    updated[startIdx] = movePoint(startPoint, deltaX, deltaY)
    updated[endIdx] = movePoint(endPoint, deltaX, deltaY)
    ctx.pathPoints.value = updated
    // 维持起点，更新当前拖拽位置为新的 startPos 以持续增量
    ctx.dragState.value = {
      ...dragState,
      startPos: { x: startPos.x + deltaX, y: startPos.y + deltaY },
    }
    ctx.updateVisualization()
  } else if (dragState.mode === 'multi' && dragState.startPos) {
    // 多选拖拽：同时移动被选中的锚点与控制柄
    // 以第一个锚点为参考进行吸附
    const firstAnchorIndex =
      (dragState.multiAnchorsIndices && dragState.multiAnchorsIndices[0]) ?? null
    let dx = pos.x - dragState.startPos.x
    let dy = pos.y - dragState.startPos.y
    if (firstAnchorIndex !== null && firstAnchorIndex >= 0) {
      const refPoint = ctx.pathPoints.value[firstAnchorIndex]
      if (refPoint) {
        const refTarget = { x: refPoint.x + dx, y: refPoint.y + dy }
        if (evt?.metaKey || evt?.ctrlKey) {
          ctx.clearGuideLines()
        } else {
          const exclude = new Set<number>(dragState.multiAnchorsIndices || [])
          const snap = calculateSnapForLayerPos(ctx, refTarget, exclude)
          if (snap.snapped && snap.info) ctx.showGuideLines(snap.info)
          else ctx.clearGuideLines()
          dx = snap.pos.x - refPoint.x
          dy = snap.pos.y - refPoint.y
        }
      }
    }
    const updated = ctx.pathPoints.value.map(p => ({ ...p }))

    const moveAnchor = (idx: number) => {
      const p = updated[idx]
      if (!p) return
      p.x += dx
      p.y += dy
      if (p.cp1) p.cp1 = { x: p.cp1.x + dx, y: p.cp1.y + dy }
      if (p.cp2) p.cp2 = { x: p.cp2.x + dx, y: p.cp2.y + dy }
    }
    const moveHandle = (idx: number, ct: 'cp1' | 'cp2') => {
      const p = updated[idx]
      if (!p) return
      const c = p[ct]
      if (c) p[ct] = { x: c.x + dx, y: c.y + dy }
    }

    // suika 规则：若锚点与其 in/out 同时被选中，则以锚点为主，忽略该锚点的 in/out 平移
    const anchorSet = new Set<number>(dragState.multiAnchorsIndices || [])
    for (const ai of anchorSet) moveAnchor(ai)
    for (const h of dragState.multiHandles || []) {
      if (anchorSet.has(h.index)) continue
      moveHandle(h.index, h.controlType)
    }

    ctx.pathPoints.value = updated
    ctx.dragState.value = {
      ...dragState,
      startPos: { x: dragState.startPos.x + dx, y: dragState.startPos.y + dy },
    }
    ctx.updateVisualization()
  } else if (dragState.mode === 'bend' && dragState.segmentIndex !== undefined) {
    // Bend：根据当前指针位置在法线方向偏移，生成两端控制柄
    const points = ctx.pathPoints.value
    if (points.length < 2) return
    const segmentIndex = dragState.segmentIndex
    const isClosing =
      segmentIndex === points.length - 1 && ctx.pathClosed.value && points.length > 2
    const startIdx = segmentIndex
    const endIdx = isClosing ? getLastSubpathStartIndex(points) : segmentIndex + 1

    const p0 = points[startIdx]
    const p3 = points[endIdx]
    if (!p0 || !p3) return

    const dx = p3.x - p0.x
    const dy = p3.y - p0.y

    // 使用拖拽起始的参数 t，并避免在 0/1 处数值不稳定
    const rawT = dragState.t ?? 0.5
    const t = Math.min(1 - 1e-3, Math.max(1e-3, rawT))
    const mt = 1 - t

    // 基础控制点：优先沿用已有控制点；若无则采用 1/3–2/3 线性布局
    const baseC1 = p0.cp2 ? { x: p0.cp2.x, y: p0.cp2.y } : { x: p0.x + dx / 3, y: p0.y + dy / 3 }
    const baseC2 = p3.cp1
      ? { x: p3.cp1.x, y: p3.cp1.y }
      : { x: p0.x + (2 * dx) / 3, y: p0.y + (2 * dy) / 3 }

    // 计算当前曲线在 t 处的位置 B(t)
    const bx =
      p0.x * mt * mt * mt +
      baseC1.x * 3 * t * mt * mt +
      baseC2.x * 3 * t * t * mt +
      p3.x * t * t * t
    const by =
      p0.y * mt * mt * mt +
      baseC1.y * 3 * t * mt * mt +
      baseC2.y * 3 * t * t * mt +
      p3.y * t * t * t

    // 令 B_new(t) = pos
    // 若同时平移两个控制点同一向量 delta，则 B(t) 平移 (k1+k2)*delta = 3 t (1-t) * delta
    // 因此取 delta = (pos - B(t)) / (3 t (1-t))
    const k = 3 * t * (1 - t)
    const deltaX = (pos.x - bx) / k
    const deltaY = (pos.y - by) / k

    const c1 = { x: baseC1.x + deltaX, y: baseC1.y + deltaY }
    const c2 = { x: baseC2.x + deltaX, y: baseC2.y + deltaY }

    const updated = [...points]

    // 更新当前段两端控制柄
    const nextType0: PathPoint['type'] = p0.type === 'M' ? 'M' : 'C'
    const nextType3: PathPoint['type'] = p3.type === 'M' ? 'M' : 'C'
    const nextP0 = { ...p0, cp2: c1, type: nextType0 }
    const nextP3 = { ...p3, cp1: c2, type: nextType3 }

    // 若锚点为对称手柄，则联动更新另一侧控制柄，使相邻段也随之弯曲
    // 规则与控制柄拖拽一致：支持 full/angle/length/independent
    const computeMirroredControl = (
      anchor: {
        x: number
        y: number
        cp1?: { x: number; y: number }
        cp2?: { x: number; y: number }
        handlesSymmetryMode?: any
      },
      draggedControl: { x: number; y: number },
      currentOther: { x: number; y: number } | undefined,
      symmetryMode: 'full' | 'angle' | 'length' | 'independent'
    ): { x: number; y: number } | undefined => {
      if (symmetryMode === 'independent') return undefined
      switch (symmetryMode) {
        case 'full':
          return mirrorAround(anchor, draggedControl)
        case 'angle': {
          if (currentOther) {
            const currentLength = Math.hypot(currentOther.x - anchor.x, currentOther.y - anchor.y)
            const dragAngle = Math.atan2(draggedControl.y - anchor.y, draggedControl.x - anchor.x)
            const mirrorAngle = dragAngle + Math.PI
            return {
              x: anchor.x + Math.cos(mirrorAngle) * currentLength,
              y: anchor.y + Math.sin(mirrorAngle) * currentLength,
            }
          }
          return mirrorAround(anchor, draggedControl)
        }
        case 'length': {
          if (currentOther) {
            const dragLength = Math.hypot(draggedControl.x - anchor.x, draggedControl.y - anchor.y)
            const currentAngle = Math.atan2(currentOther.y - anchor.y, currentOther.x - anchor.x)
            return {
              x: anchor.x + Math.cos(currentAngle) * dragLength,
              y: anchor.y + Math.sin(currentAngle) * dragLength,
            }
          }
          return mirrorAround(anchor, draggedControl)
        }
        default:
          return undefined
      }
    }

    // p0：已更新 cp2=c1，按对称模式联动 cp1
    {
      const anchor = nextP0
      const dragged = c1
      const otherCurrent = anchor.cp1
      const symmetryMode = (anchor.handlesSymmetryMode ?? ctx.handlesSymmetryMode.value) as
        | 'full'
        | 'angle'
        | 'length'
        | 'independent'
      const mirrored = computeMirroredControl(anchor, dragged, otherCurrent, symmetryMode)
      if (mirrored) {
        anchor.cp1 = mirrored
        anchor.handlesSymmetryMode = symmetryMode
      }
    }

    // p3：已更新 cp1=c2，按对称模式联动 cp2
    {
      const anchor = nextP3
      const dragged = c2
      const otherCurrent = anchor.cp2
      const symmetryMode = (anchor.handlesSymmetryMode ?? ctx.handlesSymmetryMode.value) as
        | 'full'
        | 'angle'
        | 'length'
        | 'independent'
      const mirrored = computeMirroredControl(anchor, dragged, otherCurrent, symmetryMode)
      if (mirrored) {
        anchor.cp2 = mirrored
        anchor.handlesSymmetryMode = symmetryMode
      }
    }

    updated[startIdx] = nextP0
    updated[endIdx] = nextP3
    ctx.pathPoints.value = updated
    ctx.updateVisualization()
  }
}

function handleEditModeMouseUp(ctx: PenContext, _pos: { x: number; y: number }, _evt: MouseEvent) {
  ctx.dragState.value = { mode: 'none' }
  ctx.scheduleRebuildSegmentHitShapes()
  ctx.clearGuideLines()
  // 编辑拖拽结束：提交一次历史
  ctx.historyCommit?.('pen-edit-mouseup')
}

// =============== 辅助检测函数 ===============

/**
 * 根据图层绝对缩放计算屏幕一致的命中容差（返回图层坐标系下的距离阈值）。
 * 例如：当图层被缩小到 0.5 时，容差翻倍；当放大到 2 时，容差减半。
 */
function getEffectiveClickTolerance(ctx: PenContext): number {
  const base = ctx.CLICK_TOLERANCE
  const layer = ctx.layer
  if (!layer) return base
  const abs = layer.getAbsoluteTransform()
  const origin = abs.point({ x: 0, y: 0 })
  const unitX = abs.point({ x: 1, y: 0 })
  const unitY = abs.point({ x: 0, y: 1 })
  const scaleX = Math.hypot(unitX.x - origin.x, unitX.y - origin.y)
  const scaleY = Math.hypot(unitY.x - origin.x, unitY.y - origin.y)
  const scale = Math.max(scaleX, scaleY) || 1
  return base / scale
}

function findClickedPoint(ctx: PenContext, pos: { x: number; y: number }): number {
  const points = ctx.pathPoints.value
  const tol = getEffectiveClickTolerance(ctx)
  for (let i = 0; i < points.length; i++) {
    const point = points[i]
    const distance = Math.hypot(pos.x - point.x, pos.y - point.y)
    if (distance <= tol) return i
  }
  return -1
}

function findClickedControl(ctx: PenContext, pos: { x: number; y: number }): ControlInfo | null {
  const points = ctx.pathPoints.value
  const tol = getEffectiveClickTolerance(ctx)
  for (let i = 0; i < points.length; i++) {
    const point = points[i]
    if (point.cp1) {
      const distance = Math.hypot(pos.x - point.cp1.x, pos.y - point.cp1.y)
      if (distance <= tol) {
        return { pointIndex: i, controlType: 'cp1' }
      }
    }
    if (point.cp2) {
      const distance = Math.hypot(pos.x - point.cp2.x, pos.y - point.cp2.y)
      if (distance <= tol) {
        return { pointIndex: i, controlType: 'cp2' }
      }
    }
  }
  return null
}

// =============== 曲线创建逻辑 ===============

function handleCurveCreation(
  ctx: PenContext,
  pos: { x: number; y: number },
  modifierKeys?: ModifierKeys
) {
  const points = ctx.pathPoints.value
  if (points.length === 0) return

  const lastPointIndex = points.length - 1
  const lastPoint = points[lastPointIndex]
  const dragStart = ctx.dragState.value.startPos
  if (!dragStart) return

  // 应用shift45度约束
  const constrainedPos = applyShift45DegreeConstraint(dragStart, pos, !!modifierKeys?.shift)

  const dx = constrainedPos.x - dragStart.x
  const dy = constrainedPos.y - dragStart.y

  const dragDistance = Math.hypot(dx, dy)
  // 使用屏幕像素一致的阈值（按缩放换算到舞台坐标），避免放大后需要更大位移才识别为拖拽
  const dragThreshold = getDragStartThresholdInStage(ctx)
  if (dragDistance < dragThreshold) {
    return
  }

  // 曲线创建逻辑：创建控制柄（Alt 可打断对称，仅更新当前侧，另一侧保持不变）
  const updatedPoints = [...points]

  // 计算控制柄长度，基于拖拽距离（不限制最大长度）
  const controlLength = Math.max(dragDistance, 1) // 最小长度1px，确保控制柄可见
  const angle = Math.atan2(dy, dx)

  const altPressed = !!modifierKeys?.alt

  // 计算两侧控制柄。
  // 规则：
  // - 首点(M)：仅允许出射手柄 cp2
  // - 非首点：
  //   - Alt 按下：仅更新 cp2，保留已有 cp1（若无则回退为对称位置）
  //   - Alt 未按下：同时更新 cp1 与 cp2（镜像对称）
  let computedCp1: { x: number; y: number } | undefined
  if (lastPoint.type === 'M') {
    computedCp1 = undefined
  } else if (altPressed) {
    computedCp1 = lastPoint.cp1 ?? {
      x: lastPoint.x - Math.cos(angle) * controlLength,
      y: lastPoint.y - Math.sin(angle) * controlLength,
    }
  } else {
    computedCp1 = {
      x: lastPoint.x - Math.cos(angle) * controlLength,
      y: lastPoint.y - Math.sin(angle) * controlLength,
    }
  }
  const computedCp2 = {
    x: lastPoint.x + Math.cos(angle) * controlLength,
    y: lastPoint.y + Math.sin(angle) * controlLength,
  }

  if (lastPoint.type === 'M') {
    // 新子路径首点：开放路径默认单手柄起点，仅允许出射手柄
    updatedPoints[lastPointIndex] = {
      ...lastPoint,
      cp1: undefined,
      cp2: computedCp2,
    }
  } else {
    // 普通情况：设置为曲线点。Alt 时仅更新当前侧 cp2，另一侧 cp1 保持（若无则回退为对称）
    updatedPoints[lastPointIndex] = {
      ...lastPoint,
      type: 'C',
      cp1: computedCp1,
      cp2: computedCp2,
    }
  }

  ctx.pathPoints.value = updatedPoints
  ctx.updateVisualization()
}

function finalizeCurveCreation(ctx: PenContext, _pos: { x: number; y: number }) {
  ctx.updateVisualization()
}

// =============== 端点规范化（开放路径：起点仅 cp2，终点仅 cp1） ===============

/** 规范化所有开放子路径的端点手柄（返回新的点数组，原数组不变） */
function sanitizeOpenEndpointsForAllSubpaths(points: PathPoint[]): PathPoint[] {
  if (!points || points.length === 0) return []
  const result = points.map(p => ({ ...p }))

  let index = 0
  while (index < result.length) {
    // 子路径起点应为 'M'，若不是，防御性处理
    let startIndex = index
    if (result[startIndex].type !== 'M') {
      // 将首点视作子路径起点
      startIndex = index
    }

    // 寻找下一个子路径起点或数组末尾
    let j = startIndex + 1
    while (j < result.length && result[j].type !== 'M') j++
    const endIndex = j - 1 >= startIndex ? j - 1 : startIndex

    if (startIndex === endIndex) {
      // 只有一个点的子路径：两侧手柄都无意义，全部清除
      result[startIndex] = { ...result[startIndex], cp1: undefined, cp2: undefined }
    } else {
      // 起点：仅允许出射手柄
      result[startIndex] = { ...result[startIndex], cp1: undefined }
      // 终点：仅允许入射手柄
      result[endIndex] = { ...result[endIndex], cp2: undefined }
    }

    index = j // 下一个子路径
  }

  return result
}

/** 规范化当前活动开放子路径的首尾手柄（就地更新 ctx.pathPoints） */
function sanitizeOpenSubpathEndpoints(ctx: PenContext) {
  const points = ctx.pathPoints.value
  if (points.length === 0) return
  const startIndex = getCurrentSubpathStartIndex(points)
  const endIndex = points.length - 1

  const updated = [...points]
  if (startIndex === endIndex) {
    updated[startIndex] = { ...updated[startIndex], cp1: undefined, cp2: undefined }
  } else {
    updated[startIndex] = { ...updated[startIndex], cp1: undefined }
    updated[endIndex] = { ...updated[endIndex], cp2: undefined }
  }
  ctx.pathPoints.value = updated
}

// =============== 预览线更新 ===============

/** 生成预览线点序列（Konva.Line） */
function createBezierPreviewPoints(
  startPoint: PathPoint,
  endPos: { x: number; y: number }
): number[] {
  const controlPoints = calculateControlPoints(startPoint, endPos)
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

/** 获取当前子路径的起点索引（最后一个 M 的位置） */
function getCurrentSubpathStartIndex(points: PathPoint[]): number {
  if (points.length === 0) return 0
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].type === 'M') return i
  }
  return 0
}

function updatePreview(ctx: PenContext, pos: { x: number; y: number }) {
  const points = ctx.pathPoints.value
  if (points.length === 0 || !ctx.isDrawing.value) {
    if (ctx.shapes?.previewLine) {
      ctx.shapes?.previewLine.visible(false)
      ctx.requestDraw()
    }
    return
  }

  const lastPoint = points[points.length - 1]
  const subStartIndex = getCurrentSubpathStartIndex(points)

  if (ctx.shapes?.previewLine) {
    // 仅当接近起点时显示闭合预览（与 suika 对齐）
    const tol = getEffectiveClickTolerance(ctx)
    const isClosingHover =
      points.length >= 2 &&
      Math.hypot(pos.x - points[subStartIndex].x, pos.y - points[subStartIndex].y) <= tol * 1.5

    // suika风格预览：统一使用蓝色细实线
    if (ctx.shapes?.previewLine) {
      ctx.shapes.previewLine.stroke('#1592fe')
      ctx.shapes.previewLine.strokeWidth(1)
      ctx.shapes.previewLine.dash([])
    }
    if (isClosingHover) {
      // 连接到起点（无论是悬停在起点还是中间点）
      const firstPoint = points[subStartIndex]
      const firstControl = computeFirstControl(lastPoint, firstPoint)
      const endControl = firstPoint.cp1
        ? { x: firstPoint.cp1.x, y: firstPoint.cp1.y }
        : { x: firstPoint.x, y: firstPoint.y }
      const shouldUseBezier = !!(lastPoint.cp2 || firstPoint.cp1)

      if (shouldUseBezier) {
        ctx.shapes?.previewLine.points([
          lastPoint.x,
          lastPoint.y,
          firstControl.x,
          firstControl.y,
          endControl.x,
          endControl.y,
          firstPoint.x,
          firstPoint.y,
        ])
        ctx.shapes?.previewLine.bezier(true)
      } else {
        ctx.shapes?.previewLine.points([lastPoint.x, lastPoint.y, firstPoint.x, firstPoint.y])
        ctx.shapes?.previewLine.bezier(false)
      }

      // suika：保持蓝色实线
    } else if (lastPoint.cp2) {
      // 使用Konva内置贝塞尔曲线功能
      const previewPoints = createBezierPreviewPoints(lastPoint, pos)
      ctx.shapes?.previewLine.points(previewPoints)
      ctx.shapes?.previewLine.bezier(true) // 启用Konva贝塞尔曲线
      // suika：保持蓝色实线
    } else {
      // 直线预览（suika：蓝色实线）
      ctx.shapes?.previewLine.points([lastPoint.x, lastPoint.y, pos.x, pos.y])
      ctx.shapes?.previewLine.bezier(false)
      ctx.shapes?.previewLine.stroke('#1592fe')
      ctx.shapes?.previewLine.strokeWidth(1)
      ctx.shapes?.previewLine.dash([])
    }

    // 仅当数据变化时才触发可见与重绘
    if (!ctx.shapes?.previewLine.visible()) ctx.shapes?.previewLine.visible(true)
    ctx.requestDraw()
  }
}

// =============== 编辑操作 ===============

function selectPoint(ctx: PenContext, index: number, addToSelection: boolean = false) {
  if (addToSelection) {
    const set = new Set(ctx.selectedAnchors.value)
    if (set.has(index)) set.delete(index)
    else set.add(index)
    ctx.selectedAnchors.value = Array.from(set)
  } else {
    ctx.selectedPointIndex.value = index
    ctx.selectedAnchors.value = [index]
    ctx.selectedHandles.value = []
  }
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

function clearSelection(ctx: PenContext) {
  ctx.selectedPointIndex.value = null
  ctx.selectedAnchors.value = []
  ctx.selectedHandles.value = []
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

function startPointDrag(ctx: PenContext, pointIndex: number, pos: { x: number; y: number }) {
  ctx.dragState.value = {
    mode: 'point',
    pointIndex,
    startPos: pos,
  }
  // 拖拽开始：暂停命中段重建
}

function startControlDrag(
  ctx: PenContext,
  controlInfo: ControlInfo,
  pos: { x: number; y: number }
) {
  ctx.dragState.value = {
    mode: 'control',
    pointIndex: controlInfo.pointIndex,
    controlType: controlInfo.controlType,
    startPos: pos,
  }
  // 拖拽开始：暂停命中段重建
}

function updatePointPosition(ctx: PenContext, pointIndex: number, pos: { x: number; y: number }) {
  const points = ctx.pathPoints.value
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

  ctx.pathPoints.value = updatedPoints
  ctx.updateVisualization()
  // 在拖拽过程中不提交历史，待 mouseup 统一提交；这里作为微分支可选
}

function updateControlPosition(
  ctx: PenContext,
  pointIndex: number,
  controlType: 'cp1' | 'cp2',
  pos: { x: number; y: number },
  symmetryMode: HandlesSymmetryMode = 'independent',
  modifierKeys: ModifierKeys = {}
) {
  const points = ctx.pathPoints.value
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
  const isSubpathStart = anchor?.type === 'M'
  const isClosedPath = !!ctx.pathClosed.value

  // 起点(M)处理：
  // - 开放子路径：仅允许出射手柄 cp2，禁止 cp1（保持单手柄起点）
  // - 闭合子路径：允许 cp1/cp2 两侧手柄（保持类型为 'M' 以便显示/编辑）
  if (isSubpathStart) {
    if (!isClosedPath) {
      const next: PathPoint = {
        ...anchor,
        type: 'M',
        cp1: undefined,
        cp2: controlType === 'cp2' ? finalDraggedControl : anchor.cp2,
        handlesSymmetryMode: anchor.handlesSymmetryMode ?? symmetryMode,
      }
      updatedPoints[pointIndex] = next
      ctx.pathPoints.value = updatedPoints
      ctx.updateVisualization()
      return
    } else {
      const next: PathPoint = {
        ...anchor,
        type: 'M',
        [controlType]: finalDraggedControl as any,
        [otherControlType]: newOtherControl as any,
        handlesSymmetryMode: symmetryMode,
      }
      updatedPoints[pointIndex] = next
      ctx.pathPoints.value = updatedPoints
      ctx.updateVisualization()
      return
    }
  }

  // 非 M 点：按既有规则设为曲线点
  const nextPointState: PathPoint = {
    ...anchor,
    type: 'C',
    [controlType]: finalDraggedControl as any,
    [otherControlType]: newOtherControl as any,
    handlesSymmetryMode: symmetryMode,
  }

  updatedPoints[pointIndex] = nextPointState
  ctx.pathPoints.value = updatedPoints
  ctx.updateVisualization()
  // 控制柄拖拽也仅在鼠标释放时统一提交历史
}

/** 在指定位置添加新的点 */

function addPointAtPosition(ctx: PenContext, previewPoint: HoverPreviewPoint) {
  const { pathIndex, segmentIndex, x, y, t } = previewPoint

  if (pathIndex === -1) {
    // 在当前编辑路径中添加点
    const currentPoints = [...ctx.pathPoints.value]
    const isClosingSegment =
      segmentIndex === currentPoints.length - 1 && ctx.pathClosed.value && currentPoints.length > 2
    const { newPoints } = splitCurveSegment(currentPoints, segmentIndex, x, y, t, isClosingSegment)

    ctx.pathPoints.value = newPoints

    // 选中新添加的点
    ctx.selectedPointIndex.value = segmentIndex + 1
  } else {
    // 在已完成路径中添加点
    const completedPaths = [...ctx.completedPaths.value]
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

    ctx.completedPaths.value = completedPaths

    // 进入编辑模式并选中新添加的点
    ctx.mode.value = 'edit'
    ctx.selectedPointIndex.value = segmentIndex + 1

    // 将编辑路径设置为当前编辑状态
    ctx.pathPoints.value = newPoints

    // 从已完成路径中移除（因为现在在编辑）
    completedPaths.splice(pathIndex, 1)
    ctx.completedPaths.value = completedPaths
  }

  // 清除悬浮状态
  ctx.hoverPreviewPoint.value = null
  ctx.hoveredPathIndex.value = null

  // 更新显示
  ctx.updateVisualization()
  ctx.updateHighlightPath()
  ctx.updateHoverHighlightPath()
  ctx.updateHoverPreviewPoint()
  ctx.historyCommit?.('pen-add-point')
}

// =============== 路径操作 ===============

/**
 * 软闭合当前路径：结束绘制并标记为闭合，但不提交到 completedPaths。
 * 下一次点击允许以 M 开启新的子路径。
 */
function softCloseCurrentSubpath(ctx: PenContext) {
  ctx.pathClosed.value = true
  ctx.isDrawing.value = false
  if (ctx.shapes?.previewLine) {
    ctx.shapes.previewLine.visible(false)
  }

  // 清理预览状态
  ctx.clearPathHover()
  ctx.selectedPointIndex.value = null

  // 标记：下一次点击在当前路径内开启新子路径（不提交）
  if (ctx.subpathBreakPending) ctx.subpathBreakPending.value = true

  ctx.updateVisualization()
  ctx.emitPathUpdated()
}

// 原先的 closePath(ctx) 被软闭合替代；显式完成/提交请使用 finishPath/finishEditPath

/** 完成当前路径：保留当前闭合状态并移动到已完成集合 */
function finishPath(ctx: PenContext) {
  ctx.isDrawing.value = false
  if (ctx.shapes?.previewLine) {
    ctx.shapes.previewLine.visible(false)
  }

  // 彻底清理预览状态
  ctx.clearPathHover()
  ctx.selectedPointIndex.value = null

  // 完成后移动到已完成集合
  if (ctx.pathPoints.value.length > 0) {
    const isClosed = !!ctx.pathClosed.value
    const pointsToSave = isClosed
      ? [...ctx.pathPoints.value]
      : sanitizeOpenEndpointsForAllSubpaths(ctx.pathPoints.value)
    ctx.completedPaths.value = [
      ...ctx.completedPaths.value,
      { points: pointsToSave, closed: isClosed },
    ]

    // 触发完成事件
    ctx.emitPathFinished(isClosed)

    // 重置当前路径状态
    ctx.pathPoints.value = []
    ctx.pathClosed.value = false
  }

  // 重置编辑子模式，避免残留特殊光标
  if (ctx.editSubMode) ctx.editSubMode.value = 'normal'
  // 重置模式为 create，避免 edit 子模式 effect 继续作用
  if (ctx.mode) ctx.mode.value = 'create'
  // 关闭段命中监听，避免 hover 回调继续改光标
  try {
    ctx.shapes?.segmentHitGroup.listening(false)
    ctx.shapes?.segmentHitGroup.visible(false)
    ctx.shapes?.segmentHitGroup.off('mouseenter mousemove mousedown mouseleave')
  } catch {}
  // 立即重置容器光标为默认，清理遗留类/样式
  try {
    if (ctx.stage) {
      import('@/utils/cursor')
        .then(({ applyCursor }) => applyCursor(ctx.stage!.container(), 'default'))
        .catch(() => void 0)
    }
  } catch {}

  ctx.requestDraw()
  ctx.emitPathUpdated()
}

/** 完成编辑模式下的路径（保持当前闭合状态）*/
function finishEditPath(ctx: PenContext) {
  ctx.isDrawing.value = false
  if (ctx.shapes?.previewLine) {
    ctx.shapes.previewLine.visible(false)
  }

  // 彻底清理预览状态
  ctx.clearPathHover()
  ctx.selectedPointIndex.value = null

  // 编辑模式：保持当前的闭合状态
  if (ctx.pathPoints.value.length > 0) {
    const currentClosed = ctx.pathClosed.value

    ctx.completedPaths.value = [
      ...ctx.completedPaths.value,
      { points: [...ctx.pathPoints.value], closed: currentClosed },
    ]

    // 触发完成事件（使用当前闭合状态）
    ctx.emitPathFinished(currentClosed)
    // 立即切换到移动工具，避免光标残留
    try {
      import('@/components/toolbar/ToolbarState')
        .then(({ toolbarState }) => toolbarState.setActiveTool('move'))
        .catch(() => void 0)
    } catch {}
    // 触发完成事件（使用当前闭合状态）
    ctx.emitPathFinished(currentClosed)
    // 立即切换到移动工具，避免光标残留
    try {
      import('@/components/toolbar/ToolbarState')
        .then(({ toolbarState }) => toolbarState.setActiveTool('move'))
        .catch(() => void 0)
    } catch {}

    // 重置当前路径状态
    ctx.pathPoints.value = []
    ctx.pathClosed.value = false
  } else {
    // 如果没有路径点，说明是通过模式切换进入的编辑模式，直接切换到移动工具
    try {
      import('@/components/toolbar/ToolbarState')
        .then(({ toolbarState }) => {
          toolbarState.setActiveTool('move')
        })
        .catch(() => {
          // ignore import error
        })
    } catch {
      // ignore error
    }
  }

  // 重置编辑子模式，避免残留特殊光标
  if (ctx.editSubMode) ctx.editSubMode.value = 'normal'
  // 重置模式为 create，避免 edit 子模式 effect 继续作用
  if (ctx.mode) ctx.mode.value = 'create'
  // 关闭段命中监听，避免 hover 回调继续改光标
  try {
    ctx.shapes?.segmentHitGroup.listening(false)
    ctx.shapes?.segmentHitGroup.visible(false)
    ctx.shapes?.segmentHitGroup.off('mouseenter mousemove mousedown mouseleave')
  } catch {}
  // 立即重置容器光标为默认，清理遗留类/样式
  try {
    if (ctx.stage) {
      import('@/utils/cursor')
        .then(({ applyCursor }) => applyCursor(ctx.stage!.container(), 'default'))
        .catch(() => void 0)
    }
  } catch {}

  ctx.requestDraw()
  ctx.emitPathUpdated()
}

// =============== 对外接口 ===============

/** 新建路径（保存当前、重置状态、进入创建） */
export function newPath(ctx: PenContext) {
  // 如果当前有路径，先保存到已完成路径中
  if (ctx.pathPoints.value.length > 0) {
    ctx.completedPaths.value = [
      ...ctx.completedPaths.value,
      { points: [...ctx.pathPoints.value], closed: ctx.pathClosed.value },
    ]
  }

  ctx.pathPoints.value = []
  ctx.mode.value = 'create'
  ctx.selectedPointIndex.value = null
  ctx.pathClosed.value = false
  ctx.isDrawing.value = false
  ctx.dragState.value = { mode: 'none' }
  ctx.updateVisualization()
}

/** 切换创建/编辑模式 */
export function toggleMode(ctx: PenContext) {
  const next = ctx.mode.value === 'create' ? 'edit' : 'create'
  if (next === 'edit' && ctx.pathPoints.value.length === 0 && ctx.completedPaths.value.length > 0) {
    // 切到编辑模式时，若当前无路径，自动载入最后一条已完成路径
    loadCompletedPathForEditing(ctx, ctx.completedPaths.value.length - 1)
  }
  ctx.mode.value = next
  ctx.selectedPointIndex.value = null
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

/** 清空所有路径与状态 */
export function clearPath(ctx: PenContext) {
  ctx.pathPoints.value = []
  ctx.completedPaths.value = [] // 清空所有路径包括已完成的
  ctx.selectedPointIndex.value = null
  ctx.updateHighlightPath()
  ctx.updateVisualization()
  ctx.emitPathCleared()
}

/** 将指定已完成路径载入为当前可编辑路径 */
function loadCompletedPathForEditing(ctx: PenContext, pathIndex: number) {
  const items = ctx.completedPaths.value
  if (pathIndex < 0 || pathIndex >= items.length) return
  const picked = items[pathIndex]
  ctx.pathPoints.value = [...picked.points.map((p: PathPoint) => ({ ...p }))]
  // 从完成列表移除，避免重复渲染
  ctx.completedPaths.value = items.filter((_: unknown, i: number) => i !== pathIndex)
  ctx.pathClosed.value = picked.closed
  ctx.selectedPointIndex.value = null
  ctx.isDrawing.value = false
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

/** 删除当前选中节点 */
export function deleteSelectedNode(ctx: PenContext) {
  const selectedIndex = ctx.selectedPointIndex.value
  if (selectedIndex === null) return

  const points = ctx.pathPoints.value
  if (points.length <= 1) {
    clearPath(ctx)
    return
  }

  const deletingPoint = points[selectedIndex]
  const updatedPoints = points.filter((_: PathPoint, index: number) => index !== selectedIndex)

  // 若删除的是任意子路径的起点(M)，则将删除后该位置的下一个点提升为 M，防止跨子路径连接
  if (updatedPoints.length > 0) {
    const wasSubpathStart = deletingPoint?.type === 'M'
    if (selectedIndex === 0 || wasSubpathStart) {
      const promoteIndex = Math.min(selectedIndex, updatedPoints.length - 1)
      updatedPoints[promoteIndex] = { ...updatedPoints[promoteIndex], type: 'M' }
    }
  }

  // 删除节点后清理相邻点的不必要控制柄（限制在同一子路径内）
  cleanupControlHandlesAfterDeletion(updatedPoints, selectedIndex)

  ctx.pathPoints.value = updatedPoints
  ctx.selectedPointIndex.value = null
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

/**
 * 删除节点后清理控制柄状态（仅在同一子路径内进行）
 * - 不跨越 'M' 边界，不做全局闭合回绕
 */
function cleanupControlHandlesAfterDeletion(points: PathPoint[], deletedIndex: number) {
  if (points.length === 0) return

  // 邻接点（删除后新的相邻对）
  const prevIndex = deletedIndex - 1 >= 0 ? deletedIndex - 1 : null
  const nextIndex = deletedIndex < points.length ? deletedIndex : null

  // 若跨越子路径边界（任一侧是 M），则不形成连接段，直接返回
  if (
    prevIndex === null ||
    nextIndex === null ||
    points[prevIndex].type === 'M' ||
    points[nextIndex].type === 'M'
  ) {
    return
  }

  const prevPoint = points[prevIndex]
  const nextPoint = points[nextIndex]

  // 若现在这段应为直线（两端都无对应控制柄），则清理多余控制柄
  const hasCurve = !!(prevPoint.cp2 || nextPoint.cp1)
  if (!hasCurve) {
    // 清理前一点的出向控制柄
    if (prevPoint.cp2) {
      points[prevIndex] = {
        ...prevPoint,
        cp2: undefined,
        type: prevPoint.cp1 ? 'C' : prevPoint.type === 'M' ? 'M' : 'L',
      }
    }
    // 清理后一点的入向控制柄
    if (nextPoint.cp1) {
      points[nextIndex] = {
        ...nextPoint,
        cp1: undefined,
        type: nextPoint.cp2 ? 'C' : nextPoint.type === 'M' ? 'M' : 'L',
      }
    }
  }

  // 特殊处理：如果子路径仅剩两个点，确保起点为 M、终点类型与控制柄匹配
  // 从 prevIndex 向前找到子路径起点
  let subStart = prevIndex
  while (subStart > 0 && points[subStart].type !== 'M') subStart--
  // 从 nextIndex 向后找到子路径终点（下一个 M 或末尾的前一项）
  let subEnd = nextIndex
  while (subEnd + 1 < points.length && points[subEnd + 1].type !== 'M') subEnd++
  if (subEnd === subStart + 1) {
    // 仅两点子路径
    if (points[subStart].type !== 'M') {
      points[subStart] = { ...points[subStart], type: 'M', cp1: points[subStart].cp1 }
    }
    const firstPoint = points[subStart]
    const secondPoint = points[subStart + 1]
    const hasControls = !!(firstPoint.cp2 || secondPoint.cp1)
    if (secondPoint.type !== (hasControls ? 'C' : 'L')) {
      points[subStart + 1] = { ...secondPoint, type: hasControls ? 'C' : 'L' }
    }
  }
}

/** 开启/关闭当前路径闭合状态 */
export function closeOpenPath(ctx: PenContext) {
  if (ctx.pathClosed.value) {
    ctx.pathClosed.value = false
  } else {
    // 从开放切换为闭合：为当前子路径的起点补齐入射控制柄（cp1），以便显示并可编辑
    const points = ctx.pathPoints.value
    if (points.length > 1) {
      const startIndex = getCurrentSubpathStartIndex(points)
      const lastIndex = points.length - 1
      const firstPoint = points[startIndex]
      const lastPoint = points[lastIndex]

      // 若末点存在出射控制柄，则镜像为首点的入射控制柄，实现平滑闭合
      // cp1 = first + (last - last.cp2) = first - (last.cp2 - last)
      let newCp1 = firstPoint.cp1
      if (lastPoint.cp2) {
        newCp1 = {
          x: firstPoint.x + (lastPoint.x - lastPoint.cp2.x),
          y: firstPoint.y + (lastPoint.y - lastPoint.cp2.y),
        }
      }

      const updated = [...points]
      updated[startIndex] = {
        ...firstPoint,
        // 起点保持 'M' 类型，但允许存在 cp1/cp2 用于显示与编辑
        type: 'M',
        cp1: newCp1,
      }
      ctx.pathPoints.value = updated
    }

    ctx.pathClosed.value = true
  }
  ctx.updateVisualization()
}

/** 切换节点类型（直线/曲线） */
export function togglePointType(ctx: PenContext, pointIndex: number) {
  const points = ctx.pathPoints.value
  if (pointIndex < 0 || pointIndex >= points.length) return

  const updatedPoints = [...points]

  // 以该点为终点的上一段起点
  const prevIndex = getPrevIndexForSegmentEnd(points, pointIndex, ctx.pathClosed.value)
  if (prevIndex === null) return

  const prevPoint = updatedPoints[prevIndex]
  const endPoint = updatedPoints[pointIndex]

  // 判断当前点是否应该被视为"平滑曲线点"（而非尖角点）
  // 判断标准：当前点有对称的控制柄对（cp1和cp2都存在），或者上一段确实是完整的曲线
  // Alt创建的点通常只有cp2没有cp1，应该被视为"corner"状态，可以转换为smooth
  const isSmoothPoint = !!(prevPoint?.cp2 && endPoint?.cp1)

  console.warn('Toggle point type:', {
    pointIndex,
    prevIndex,
    prevPoint: { type: prevPoint?.type, cp1: !!prevPoint?.cp1, cp2: !!prevPoint?.cp2 },
    endPoint: { type: endPoint?.type, cp1: !!endPoint?.cp1, cp2: !!endPoint?.cp2 },
    isSmoothPoint,
  })

  if (isSmoothPoint) {
    // 当前点为平滑点 => 转尖角（仅影响 prev->current）
    console.warn('Converting smooth to corner')
    convertToCorner(updatedPoints, pointIndex, ctx.pathClosed.value)
  } else {
    // 当前点为尖角 => 转平滑（仅影响 prev->current）
    console.warn('Converting corner to smooth')
    convertToSmooth(updatedPoints, pointIndex, ctx.pathClosed.value)
  }

  ctx.pathPoints.value = updatedPoints
  ctx.updateVisualization()
  ctx.historyCommit?.('pen-toggle-point-type')
}

/**
 * 仅将"以该点为终点"的线段转换为曲线
 * - 只更新 prev->current 这一段（设置 prev.cp2 与 current.cp1）
 * - 不改动 current->next 段（保留或清除 current.cp2 取决于其原本是否为曲线）
 */
function convertToSmooth(points: PathPoint[], endIndex: number, pathClosed: boolean) {
  if (endIndex < 0 || endIndex >= points.length) return
  const endPoint = points[endIndex]

  // 解析上一段的起点索引；若不存在有效入射段则返回
  const prevIndex = getPrevIndexForSegmentEnd(points, endIndex, pathClosed)
  if (prevIndex === null) return

  const startPoint = points[prevIndex]
  // 避免跨子路径：若起点为 'M'，则不存在有效段
  if (startPoint.type === 'M') return

  const dx = endPoint.x - startPoint.x
  const dy = endPoint.y - startPoint.y
  const dist = Math.hypot(dx, dy)
  if (dist === 0) return
  const t = 1 / 3 // 经典三次贝塞尔控制点比例

  const cp2OfStart = { x: startPoint.x + dx * t, y: startPoint.y + dy * t }
  const cp1OfEnd = { x: endPoint.x - dx * t, y: endPoint.y - dy * t }

  // 仅当下一段原本就是曲线时才保留 current.cp2，避免为相邻直线创建控制柄
  let keepEndCp2 = false
  const hasNext = endIndex < points.length - 1
  const nextIndex = hasNext ? endIndex + 1 : pathClosed && points.length > 2 ? 0 : -1
  if (nextIndex !== -1) {
    const nextPoint = points[nextIndex]
    const isClosingNext = endIndex === points.length - 1 && nextIndex === 0 && pathClosed
    const crossesSubpath = !isClosingNext && nextPoint && nextPoint.type === 'M'
    if (!crossesSubpath) {
      const nextStart = endPoint
      const nextEnd = nextPoint
      keepEndCp2 = !!(nextStart.cp2 || nextEnd.cp1)
    }
  }

  // 更新起点：设置 cp2 以形成本段曲线；不影响起点之前的段
  points[prevIndex] = {
    ...startPoint,
    type: 'C',
    cp2: cp2OfStart,
  }

  // 更新终点：设置 cp1；仅当下一段原本就是曲线时才保留 cp2
  points[endIndex] = {
    ...endPoint,
    type: endPoint.type === 'M' ? 'M' : 'C',
    cp1: cp1OfEnd,
    cp2: keepEndCp2 ? endPoint.cp2 : undefined,
  }
}

/**
 * 仅将"以该点为终点"的曲线段转换为直线
 * - 只清除 prev.cp2 与 current.cp1，保留 current->next 的控制柄不变
 */
function convertToCorner(points: PathPoint[], endIndex: number, pathClosed: boolean) {
  if (endIndex < 0 || endIndex >= points.length) return
  const endPoint = points[endIndex]

  const prevIndex = getPrevIndexForSegmentEnd(points, endIndex, pathClosed)
  if (prevIndex === null) return

  const startPoint = points[prevIndex]

  // 清除"上一点到当前点"这段的控制柄：prev.cp2 与 current.cp1
  const nextStartState: PathPoint = {
    ...endPoint,
    // 若仍存在另一侧控制柄，则保持为 'C'，否则降级为 'L'（M 点保持不变）
    type: endPoint.type === 'M' ? 'M' : endPoint.cp2 ? 'C' : 'L',
    cp1: undefined,
  }

  const prevState: PathPoint = {
    ...startPoint,
    type: startPoint.type === 'M' ? 'M' : startPoint.cp1 ? 'C' : 'L',
    cp2: undefined,
  }

  points[endIndex] = nextStartState
  points[prevIndex] = prevState
}

/** 解析"以 endIndex 为终点"的上一段起点索引 */
function getPrevIndexForSegmentEnd(
  points: PathPoint[],
  endIndex: number,
  pathClosed: boolean
): number | null {
  if (points.length < 2) return null
  if (endIndex < 0 || endIndex >= points.length) return null

  const endPoint = points[endIndex]

  // 子路径起点（M）没有入射段；闭合情况下，索引0对应闭合段
  if (endPoint.type === 'M') {
    if (pathClosed && points.length > 2 && endIndex === 0) {
      return points.length - 1
    }
    return null
  }

  if (endIndex > 0) {
    const prev = points[endIndex - 1]
    return prev.type === 'M' ? null : endIndex - 1
  }

  if (pathClosed && points.length > 2) {
    return points.length - 1
  }
  return null
}

// =============== 键盘事件处理 ===============

/** 绑定键盘事件监听器 */
export function bindKeyboardEvents(ctx: PenContext) {
  const handleKeyDown = (e: KeyboardEvent) => handleKeyDown_internal(ctx, e)
  const handleKeyUp = (e: KeyboardEvent) => handleKeyUp_internal(ctx, e)

  document.addEventListener('keydown', handleKeyDown)
  document.addEventListener('keyup', handleKeyUp)

  // 返回清理函数
  return () => {
    document.removeEventListener('keydown', handleKeyDown)
    document.removeEventListener('keyup', handleKeyUp)
  }
}

/** 处理键盘按下事件 */
function handleKeyDown_internal(ctx: PenContext, e: KeyboardEvent) {
  // 避免在输入框中触发快捷键
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
    return
  }

  switch (e.key) {
    case 'Delete':
    case 'Backspace':
      if (ctx.mode.value === 'edit' && ctx.selectedPointIndex.value !== null) {
        e.preventDefault()
        deleteSelectedNode(ctx)
        ctx.historyCommit?.('pen-delete-node')
        // 标记当前正在 pen 编辑，避免外层全局 delete 误删整个节点
        try {
          const sel = ctx.stage?.findOne(`#${(ctx as any).editingNode?.id?.()}`)
          if (sel && (sel as any).setAttr) (sel as any).setAttr('penEditingHidden', true)
        } catch {}
      }
      break

    case 'Escape':
      // ESC：在创建模式下结束当前子路径，但不将路径移至完成集合；下一次点击自动以 M 开启新子路径
      if (ctx.mode.value === 'create') {
        e.preventDefault()
        if (ctx.isDrawing.value) {
          // 结束当前子路径，不移动到完成集合
          ctx.isDrawing.value = false
          // 隐藏预览线
          if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)
          // 清理预览/悬浮/选择
          ctx.clearPathHover()
          ctx.selectedPointIndex.value = null
          // 标记下一次点击开始新子路径
          if (ctx.subpathBreakPending) ctx.subpathBreakPending.value = true
          // Shift+Esc：下次点击从“上一点”作为起点继续（插入同坐标的 M）
          if (ctx.resumeFromLastPointPending) ctx.resumeFromLastPointPending.value = !!e.shiftKey
          ctx.requestDraw()
          ctx.emitPathUpdated()
          ctx.historyCommit?.('pen-escape-soft-end')
        } else {
          // 未处于绘制流程：也允许 Esc/Shift+Esc 设置“下一次点击开启子路径/从上一点续写”
          // 隐藏预览线（若有）
          if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)
          // 清理悬浮/选择
          ctx.clearPathHover()
          ctx.selectedPointIndex.value = null
          // 标记下一次点击开始新子路径
          if (ctx.subpathBreakPending) ctx.subpathBreakPending.value = true
          // Shift+Esc：标记从上一点续写
          if (ctx.resumeFromLastPointPending) ctx.resumeFromLastPointPending.value = !!e.shiftKey
          ctx.requestDraw()
          ctx.emitPathUpdated()
          ctx.historyCommit?.('pen-escape-idle')
        }
      } else if (ctx.mode.value === 'edit') {
        e.preventDefault()
        clearSelection(ctx)
        ctx.historyCommit?.('pen-clear-selection')
      }
      break

    case 'Enter':
      // Figma风格：在创建过程中按回车，结束当前路径并移交到可选中/变换的形状
      if (ctx.mode.value === 'create' && ctx.pathPoints.value.length > 0) {
        e.preventDefault()
        finishPath(ctx)
        ctx.historyCommit?.('pen-finish-path')
      } else if (ctx.mode.value === 'edit') {
        // 编辑模式按回车：完成编辑并切换到移动工具（保持闭合状态）
        e.preventDefault()
        finishEditPath(ctx)
        ctx.historyCommit?.('pen-finish-edit')
      }
      break

    case 'Alt':
      // Alt 键：在编辑模式下切换到加点模式（仅在普通模式和加点模式之间切换）
      if (
        ctx.mode.value === 'edit' &&
        (ctx.editSubMode.value === 'normal' || ctx.editSubMode.value === 'add-point')
      ) {
        e.preventDefault()
        ctx.editSubMode.value = ctx.editSubMode.value === 'normal' ? 'add-point' : 'normal'
        updateCursorForEditSubMode(ctx)
      }
      break

    case 'c':
    case 'C':
      if (e.ctrlKey || e.metaKey) {
        // Ctrl+C: 复制路径数据（TODO: 实现复制功能）
      } else if (ctx.mode.value === 'edit' && ctx.selectedPointIndex.value !== null) {
        // C键: 关闭/打开路径
        e.preventDefault()
        closeOpenPath(ctx)
        ctx.historyCommit?.('pen-toggle-close')
      }
      break

    case 'n':
    case 'N':
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        newPath(ctx)
        ctx.historyCommit?.('pen-new-path')
      }
      break

    case 'Tab':
      if (ctx.mode.value === 'edit') {
        e.preventDefault()
        selectNextPoint(ctx, e.shiftKey)
        ctx.historyCommit?.('pen-select-next')
      }
      break
    case 'z':
    case 'Z': {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        if (e.shiftKey) {
          // Redo: Cmd/Ctrl + Shift + Z
          const ok = ctx.redoPen ? ctx.redoPen() : false
          if (!ok) {
            try {
              import('@/store/historyState').then(m => m.redo()).catch(() => void 0)
            } catch {}
          }
        } else {
          // Undo: Cmd/Ctrl + Z
          const ok = ctx.undoPen ? ctx.undoPen() : false
          if (!ok) {
            try {
              import('@/store/historyState').then(m => m.undo()).catch(() => void 0)
            } catch {}
          }
        }
      }
      break
    }
    // Cmd/Ctrl + Y 取消映射，统一使用 Cmd/Ctrl + Shift + Z 作为重做
  }
}

/** 处理键盘释放事件 */
function handleKeyUp_internal(ctx: PenContext, e: KeyboardEvent) {
  // 避免在输入框中触发快捷键
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
    return
  }

  switch (e.key) {
    case 'Alt':
      // Alt 键释放：在编辑模式下从加点模式切换回普通模式（不影响bend模式）
      if (ctx.mode.value === 'edit' && ctx.editSubMode.value === 'add-point') {
        e.preventDefault()
        ctx.editSubMode.value = 'normal'
        updateCursorForEditSubMode(ctx)
      }
      break
  }
}

/** 根据编辑子模式更新光标样式 */
function updateCursorForEditSubMode(ctx: PenContext) {
  if (!ctx.stage) return

  try {
    import('@/utils/cursor')
      .then(({ applyCursor }) => {
        const container = ctx.stage!.container()
        if (ctx.mode.value === 'edit') {
          switch (ctx.editSubMode.value) {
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

/** 选择下一个点 */
function selectNextPoint(ctx: PenContext, reverse: boolean = false) {
  const points = ctx.pathPoints.value
  if (points.length === 0) return

  const currentIndex = ctx.selectedPointIndex.value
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

  selectPoint(ctx, nextIndex)
}

function getLastSubpathStartIndex(points: PathPoint[]): number {
  if (!points || points.length === 0) return 0
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].type === 'M') return i
  }
  return 0
}

/** 计算点到段的最近点（支持直线与三次贝塞尔），返回最近点与参数 t */
function getClosestPointOnSegment(
  p1: PathPoint,
  p2: PathPoint,
  point: { x: number; y: number }
): { x: number; y: number; t: number } {
  // 如果该段具备曲线信息（或需要按曲线默认控制点处理），走贝塞尔逻辑
  const isCurve = !!(p1.cp2 || p2.cp1 || p1.type === 'C' || p2.type === 'C')
  if (isCurve) {
    return getClosestPointOnBezier(p1, p2, point)
  }

  // 直线段：线性投影
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) {
    return { x: p1.x, y: p1.y, t: 0 }
  }
  let t = ((point.x - p1.x) * dx + (point.y - p1.y) * dy) / lengthSq
  t = Math.max(0, Math.min(1, t))
  return { x: p1.x + t * dx, y: p1.y + t * dy, t }
}

/** 获取一段的三次贝塞尔控制点，若缺失则使用 1/3–2/3 默认控制点 */
function getCubicBezierFromSegment(
  p0: PathPoint,
  p3: PathPoint
): {
  p0: { x: number; y: number }
  c1: { x: number; y: number }
  c2: { x: number; y: number }
  p3: { x: number; y: number }
} {
  // 与渲染逻辑保持一致：
  // 起点控制点使用 prev.cp2，若缺省退化为起点本身
  // 终点控制点使用 end.cp1，若缺省退化为终点本身
  const c1 = p0.cp2 ? { x: p0.cp2.x, y: p0.cp2.y } : { x: p0.x, y: p0.y }
  const c2 = p3.cp1 ? { x: p3.cp1.x, y: p3.cp1.y } : { x: p3.x, y: p3.y }
  return { p0: { x: p0.x, y: p0.y }, c1, c2, p3: { x: p3.x, y: p3.y } }
}

/** 计算三次贝塞尔曲线路径上参数 t 处的点 */
function evaluateCubicBezier(
  t: number,
  p0: { x: number; y: number },
  c1: { x: number; y: number },
  c2: { x: number; y: number },
  p3: { x: number; y: number }
): { x: number; y: number } {
  const mt = 1 - t
  const mt2 = mt * mt
  const t2 = t * t
  const a = mt2 * mt // (1-t)^3
  const b = 3 * mt2 * t
  const c = 3 * mt * t2
  const d = t * t2 // t^3
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p3.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p3.y,
  }
}

/** 近似计算点到三次贝塞尔曲线的最近点（采样+细化） */
function getClosestPointOnBezier(
  p0: PathPoint,
  p3: PathPoint,
  point: { x: number; y: number }
): { x: number; y: number; t: number } {
  const { p0: bp0, c1, c2, p3: bp3 } = getCubicBezierFromSegment(p0, p3)

  // 粗采样寻找近似最优区间
  const samples = 60
  let bestT = 0
  let bestDistSq = Number.POSITIVE_INFINITY
  for (let i = 0; i <= samples; i++) {
    const t = i / samples
    const pt = evaluateCubicBezier(t, bp0, c1, c2, bp3)
    const dx = pt.x - point.x
    const dy = pt.y - point.y
    const d2 = dx * dx + dy * dy
    if (d2 < bestDistSq) {
      bestDistSq = d2
      bestT = t
    }
  }

  // 局部细化（在 bestT 附近二分搜索）
  let left = Math.max(0, bestT - 1 / samples)
  let right = Math.min(1, bestT + 1 / samples)
  for (let k = 0; k < 8; k++) {
    const t1 = left + (right - left) / 3
    const t2 = right - (right - left) / 3
    const p1 = evaluateCubicBezier(t1, bp0, c1, c2, bp3)
    const p2 = evaluateCubicBezier(t2, bp0, c1, c2, bp3)
    const d1 = (p1.x - point.x) * (p1.x - point.x) + (p1.y - point.y) * (p1.y - point.y)
    const d2 = (p2.x - point.x) * (p2.x - point.x) + (p2.y - point.y) * (p2.y - point.y)
    if (d1 < d2) {
      right = t2
      bestT = t1
      bestDistSq = d1
    } else {
      left = t1
      bestT = t2
      bestDistSq = d2
    }
  }

  const bestPoint = evaluateCubicBezier(bestT, bp0, c1, c2, bp3)
  return { x: bestPoint.x, y: bestPoint.y, t: bestT }
}
