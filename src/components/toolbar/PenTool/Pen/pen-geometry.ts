/**
 * PenGeometry.ts
 * 纯几何计算函数，包含贝塞尔曲线操作、线性插值等数学运算
 * 所有函数都是纯函数，无副作用，不依赖 Konva 或外部状态
 */

import type { PathPoint } from './types'
import type Konva from 'konva'

/**
 * 线性插值两个点
 */
export function lerpPoint(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  t: number
): { x: number; y: number } {
  return {
    x: p1.x + (p2.x - p1.x) * t,
    y: p1.y + (p2.y - p1.y) * t,
  }
}

/**
 * 计算 `handle` 关于 `anchor` 的镜像点
 * 等价于: mirror = 2 * anchor - handle
 */
export function mirrorAround(
  anchor: { x: number; y: number },
  handle: { x: number; y: number }
): { x: number; y: number } {
  return {
    x: anchor.x - (handle.x - anchor.x),
    y: anchor.y - (handle.y - anchor.y),
  }
}

/**
 * 获取贝塞尔曲线上指定参数t处的点
 */
export function getBezierPoint(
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

/**
 * 使用de Casteljau算法分割贝塞尔曲线
 */
export function splitBezierCurve(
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
  const q0 = lerpPoint(p0, p1, t)
  const q1 = lerpPoint(p1, p2, t)
  const q2 = lerpPoint(p2, p3, t)

  const r0 = lerpPoint(q0, q1, t)
  const r1 = lerpPoint(q1, q2, t)

  const splitPoint = lerpPoint(r0, r1, t)

  return {
    leftCp1: q0,
    leftCp2: r0,
    splitPoint,
    rightCp1: r1,
    rightCp2: q2,
  }
}

/**
 * 找到贝塞尔曲线的几何中点（近似弧长中点）并返回参数t
 */
export function findBezierGeometricMidpointWithParameter(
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
    const point1 = getBezierPoint(t1, p0, p1, p2, p3)
    const point2 = getBezierPoint(t2, p0, p1, p2, p3)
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

  const point = getBezierPoint(targetT, p0, p1, p2, p3)
  return { point, t: targetT }
}

/**
 * 找到给定点在贝塞尔曲线上的最接近参数t
 */
export function findBezierParameterForPoint(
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
    const point = getBezierPoint(t, p0, p1, p2, p3)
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
    const point = getBezierPoint(t, p0, p1, p2, p3)
    const distance = Math.hypot(point.x - targetX, point.y - targetY)
    if (distance < minDistance) {
      minDistance = distance
      bestT = t
    }
  }

  return bestT
}

/**
 * 计算段首控制点：优先 prev.cp2，否则退化为 prev 坐标
 */
export function computeFirstControl(
  prevPoint: PathPoint,
  _currentPoint: PathPoint
): { x: number; y: number } {
  // 标准规则：段的第一控制点 = 前一个锚点的出射把手 cp2；
  // 若缺省，则退化为前一个锚点自身（即零长度把手，形成尖角）。
  return prevPoint.cp2
    ? { x: prevPoint.cp2.x, y: prevPoint.cp2.y }
    : { x: prevPoint.x, y: prevPoint.y }
}

/**
 * 计算预览段控制点：起点用上个点 cp2，终点退化为鼠标位置
 */
export function calculateControlPoints(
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

/**
 * 使用Konva变换矩阵转换路径点坐标
 * @param points 原始路径点数组
 * @param transform Konva变换矩阵
 * @returns 变换后的路径点数组
 */
export function transformPathPoints(points: PathPoint[], transform: Konva.Transform): PathPoint[] {
  return points.map(p => {
    // 变换主坐标点
    const transformedPoint = transform.point({ x: p.x, y: p.y })

    // 变换控制点
    const transformedCp1 = p.cp1 ? transform.point({ x: p.cp1.x, y: p.cp1.y }) : undefined
    const transformedCp2 = p.cp2 ? transform.point({ x: p.cp2.x, y: p.cp2.y }) : undefined

    return {
      ...p,
      x: transformedPoint.x,
      y: transformedPoint.y,
      cp1: transformedCp1,
      cp2: transformedCp2,
    }
  })
}

/**
 * 应用shift45度约束到点位置
 * 当shift键按下时，将点位置约束到最近的45度角
 * @param startPoint 起始点
 * @param currentPoint 当前点
 * @param applyConstraint 是否应用约束
 * @returns 约束后的点位置
 */
export function applyShift45DegreeConstraint(
  startPoint: { x: number; y: number },
  currentPoint: { x: number; y: number },
  applyConstraint: boolean
): { x: number; y: number } {
  if (!applyConstraint) {
    return currentPoint
  }

  const dx = currentPoint.x - startPoint.x
  const dy = currentPoint.y - startPoint.y
  const distance = Math.hypot(dx, dy)

  if (distance === 0) {
    return currentPoint
  }

  // 计算当前角度
  const currentAngle = Math.atan2(dy, dx)

  // 45度角的倍数
  const angle45 = Math.PI / 4
  const angle90 = Math.PI / 2

  // 找到最近的45度角
  let constrainedAngle: number

  // 水平方向 (0度)
  if (Math.abs(currentAngle) <= angle45 / 2) {
    constrainedAngle = 0
  }
  // 45度方向
  else if (currentAngle > angle45 / 2 && currentAngle <= (angle45 * 3) / 2) {
    constrainedAngle = angle45
  }
  // 90度方向
  else if (currentAngle > (angle45 * 3) / 2 && currentAngle <= (angle45 * 5) / 2) {
    constrainedAngle = angle90
  }
  // 135度方向
  else if (currentAngle > (angle45 * 5) / 2 && currentAngle <= (angle45 * 7) / 2) {
    constrainedAngle = angle45 * 3
  }
  // 180度方向 (水平负方向)
  else if (currentAngle > (angle45 * 7) / 2 || currentAngle <= (-angle45 * 7) / 2) {
    constrainedAngle = Math.PI
  }
  // -135度方向
  else if (currentAngle > (-angle45 * 7) / 2 && currentAngle <= (-angle45 * 5) / 2) {
    constrainedAngle = -angle45 * 3
  }
  // -90度方向
  else if (currentAngle > (-angle45 * 5) / 2 && currentAngle <= (-angle45 * 3) / 2) {
    constrainedAngle = -angle90
  }
  // -45度方向
  else {
    constrainedAngle = -angle45
  }

  // 应用约束后的角度，保持距离不变
  return {
    x: startPoint.x + Math.cos(constrainedAngle) * distance,
    y: startPoint.y + Math.sin(constrainedAngle) * distance,
  }
}
