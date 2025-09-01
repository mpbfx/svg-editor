/**
 * 模块: PenPath
 * 说明: 路径数据层，处理路径序列化、分段、分裂等操作（纯函数，无副作用）
 * 职责: SVG 路径生成、路径段处理、路径数据操作
 */

import {
  computeFirstControl,
  splitBezierCurve,
  findBezierGeometricMidpointWithParameter,
  findBezierParameterForPoint,
  mirrorAround,
} from './pen-geometry'

import type { PathPoint, CompletedPath } from './types'

/** 获取最后一个子路径的起点索引（最后一个 M 的位置） */
function getLastSubpathStartIndex(points: PathPoint[]): number {
  if (points.length === 0) return 0
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].type === 'M') return i
  }
  return 0
}

/**
 * 按点序列生成 SVG path 字符串
 * @param points 路径点数组
 * @param isClosed 是否闭合
 * @returns SVG path 字符串
 */
export function generateSVGPathFromPoints(points: PathPoint[], isClosed: boolean): string {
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
        if (point.cp1 || point.cp2) {
          const prevPoint = index > 0 ? points[index - 1] : null

          // 起点控制：来自前一点的 cp2；若缺省则退化为前一点坐标
          const firstControl = prevPoint
            ? computeFirstControl(prevPoint, point)
            : { x: point.x, y: point.y }

          // 终点控制：允许单侧控制柄，若 cp1 缺省则退化为终点（直线到终点）
          const endControl = point.cp1
            ? { x: point.cp1.x, y: point.cp1.y }
            : { x: point.x, y: point.y }

          const useBezier = !!(prevPoint?.cp2 || point.cp1)
          if (useBezier) {
            pathData += ` C ${firstControl.x.toFixed(2)} ${firstControl.y.toFixed(
              2
            )} ${endControl.x.toFixed(2)} ${endControl.y.toFixed(2)} ${point.x.toFixed(
              2
            )} ${point.y.toFixed(2)}`
          } else {
            pathData += ` L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
          }
        } else {
          pathData += ` L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
        }
        break
    }
  })

  if (isClosed) {
    // 仅闭合“最后一个子路径”：连接到最后一个 M 的起点
    const lastStartIndex = getLastSubpathStartIndex(points)
    const lastPoint = points[points.length - 1]
    const firstPoint = points[lastStartIndex]
    const subpathHasMoreThanOnePoint = points.length - 1 > lastStartIndex
    if (subpathHasMoreThanOnePoint) {
      const firstControl = computeFirstControl(lastPoint, firstPoint)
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

/**
 * 生成某段路径的数据（用于高亮/悬浮）
 * @param points 路径点数组
 * @param segmentIndex 段索引
 * @param closed 是否闭合
 * @returns SVG path 字符串
 */
export function buildSegmentPathData(
  points: PathPoint[],
  segmentIndex: number,
  closed: boolean
): string {
  if (points.length < 2) return ''
  const isClosingSegment = segmentIndex === points.length - 1 && closed && points.length > 2
  const startPoint = points[segmentIndex]
  // 闭合段终点：应连接到最后一个子路径的起点（最后一个 M），而非全局第一个点
  const endPoint = isClosingSegment
    ? points[getLastSubpathStartIndex(points)]
    : points[segmentIndex + 1]

  // 避免跨子路径边界绘制段：当下一点为 'M'（新子路径起点）时，不存在连接段
  if (!isClosingSegment && endPoint && endPoint.type === 'M') {
    return ''
  }

  const m = `M ${startPoint.x.toFixed(2)} ${startPoint.y.toFixed(2)}`

  if (isClosingSegment) {
    const firstControl = computeFirstControl(startPoint, endPoint)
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

  // 普通段：当起点有 cp2 或终点有 cp1 时使用贝塞尔，否则为直线
  const shouldUseBezier = !!(startPoint.cp2 || endPoint.cp1)
  if (shouldUseBezier) {
    const firstControl = computeFirstControl(startPoint, endPoint)
    const endControl = endPoint.cp1
      ? { x: endPoint.cp1.x, y: endPoint.cp1.y }
      : { x: endPoint.x, y: endPoint.y }
    return (
      m +
      ` C ${firstControl.x.toFixed(2)} ${firstControl.y.toFixed(2)} ${endControl.x.toFixed(
        2
      )} ${endControl.y.toFixed(2)} ${endPoint.x.toFixed(2)} ${endPoint.y.toFixed(2)}`
    )
  }

  return m + ` L ${endPoint.x.toFixed(2)} ${endPoint.y.toFixed(2)}`
}

/**
 * 获取选中点对应的路径段（以该点为终点的路径段）
 * @param points 路径点数组
 * @param selectedIndex 选中点索引
 * @returns 路径段信息数组
 */
export function getSelectedPointSegments(
  points: PathPoint[],
  selectedIndex: number | null
): Array<{ points: PathPoint[]; startIndex: number }> {
  if (selectedIndex === null || points.length === 0) return []

  const segments: Array<{ points: PathPoint[]; startIndex: number }> = []

  // 核心概念：以该点为终点的路径段是这个点所对应的路径段
  if (selectedIndex === 0) {
    // 点0（起点）：不高亮任何路径段
    return segments
  } else {
    const prevPoint = points[selectedIndex - 1]
    const currentPoint = points[selectedIndex]
    // 若当前点是子路径起点（M），则不存在以其为终点的有效段
    if (currentPoint.type === 'M') {
      return segments
    }
    // 其他点：对应从前一个点到该点的路径段
    segments.push({ points: [prevPoint, currentPoint], startIndex: selectedIndex - 1 })
  }

  return segments
}

/**
 * 计算路径段的中点
 * @param startPoint 起始点
 * @param endPoint 结束点
 * @param isClosingSegment 是否为闭合段（可选参数）
 * @returns 中点坐标和参数 t
 */
export function calculateSegmentMidPoint(
  startPoint: PathPoint,
  endPoint: PathPoint,
  isClosingSegment?: boolean
): { x: number; y: number; t?: number } {
  // 检查是否应该使用贝塞尔曲线：任一侧存在控制柄即可视为曲线段
  // 使用 isClosingSegment 以避免未使用参数的警告
  const shouldUseBezier = isClosingSegment
    ? !!(startPoint.cp2 || endPoint.cp1)
    : !!(startPoint.cp2 || endPoint.cp1)

  if (shouldUseBezier) {
    // 贝塞尔曲线段：找到真正的几何中点（弧长中点）
    const firstControl = computeFirstControl(startPoint, endPoint)
    const endControl = endPoint.cp1
      ? { x: endPoint.cp1.x, y: endPoint.cp1.y }
      : { x: endPoint.x, y: endPoint.y }

    const { point, t } = findBezierGeometricMidpointWithParameter(
      startPoint,
      firstControl,
      endControl,
      endPoint
    )
    return { x: point.x, y: point.y, t }
  } else {
    // 直线段：简单的中点
    return {
      x: (startPoint.x + endPoint.x) / 2,
      y: (startPoint.y + endPoint.y) / 2,
      t: 0.5,
    }
  }
}

/**
 * 生成唯一的点 ID
 * @returns 唯一 ID 字符串
 */
export function generatePointId(): string {
  return `point_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
}

/**
 * 分割曲线段，保持曲线连续性
 * @param points 路径点数组
 * @param segmentIndex 段索引
 * @param newX 新点 X 坐标
 * @param newY 新点 Y 坐标
 * @param t 分割参数（可选）
 * @param isClosingSegment 是否为闭合段（可选）
 * @returns 新的路径点数组
 */
export function splitCurveSegment(
  points: PathPoint[],
  segmentIndex: number,
  newX: number,
  newY: number,
  t?: number,
  isClosingSegment?: boolean
): { newPoints: PathPoint[] } {
  const newPoints = [...points]
  const startPoint = points[segmentIndex]

  // 对于闭合段，endPoint 是第一个点；否则是下一个点
  const endPoint = isClosingSegment ? points[0] : points[segmentIndex + 1]

  if (!endPoint) {
    // 如果没有下一个点，简单添加直线点
    newPoints.splice(segmentIndex + 1, 0, {
      x: newX,
      y: newY,
      type: 'L',
      cp1: undefined,
      cp2: undefined,
      id: generatePointId(),
    })
    return { newPoints }
  }

  // 检查是否应该使用贝塞尔曲线分割：任一侧存在控制柄即可视为曲线段
  const shouldUseBezier = !!(startPoint.cp2 || endPoint.cp1)

  if (!shouldUseBezier) {
    // 直线段，添加直线点
    const insertIndex = isClosingSegment ? points.length : segmentIndex + 1
    newPoints.splice(insertIndex, 0, {
      x: newX,
      y: newY,
      type: 'L',
      cp1: undefined,
      cp2: undefined,
      id: generatePointId(),
    })
  } else {
    // 曲线段，需要分割成两个曲线段
    const firstControl = computeFirstControl(startPoint, endPoint)
    const endControl = endPoint.cp1
      ? { x: endPoint.cp1.x, y: endPoint.cp1.y }
      : { x: endPoint.x, y: endPoint.y }

    // 使用传入的t参数，或者根据点位置计算t
    const splitT =
      t !== undefined
        ? t
        : findBezierParameterForPoint(newX, newY, startPoint, firstControl, endControl, endPoint)

    const splitResult = splitBezierCurve(splitT, startPoint, firstControl, endControl, endPoint)

    // 创建新的中间点（曲线类型）：沿用左侧控制柄并镜像生成另一侧
    const anchor = splitResult.splitPoint
    const cp1 = splitResult.leftCp2
    const cp2 = mirrorAround(anchor, cp1)

    const newPoint: PathPoint = {
      x: anchor.x,
      y: anchor.y,
      type: 'C',
      cp1,
      cp2,
      id: generatePointId(),
    }

    if (isClosingSegment) {
      // 闭合段：在末尾插入新点，并更新第一个点的cp1
      newPoints.push(newPoint)

      // 更新第一个点的入射控制点
      newPoints[0] = {
        ...endPoint,
        cp1: splitResult.rightCp2,
      }

      // 更新起始点的出射控制点
      if (startPoint.cp2) {
        newPoints[segmentIndex] = {
          ...startPoint,
          cp2: splitResult.leftCp1,
        }
      }
    } else {
      // 普通段：插入新点并更新相关控制点
      const updatedEndPoint: PathPoint = {
        ...endPoint,
        cp1: splitResult.rightCp2,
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
  }

  return { newPoints }
}

/**
 * 导出所有路径的 SVG path 字符串数组
 * @param completedPaths 已完成的路径数组
 * @param currentPoints 当前编辑的路径点
 * @param currentClosed 当前路径是否闭合
 * @returns SVG path 字符串数组
 */
export function exportSVGPaths(
  completedPaths: CompletedPath[],
  currentPoints: PathPoint[],
  currentClosed: boolean
): string[] {
  const allPaths: string[] = []

  // 导出已完成的路径
  completedPaths.forEach(item => {
    const svgPath = generateSVGPathFromPoints(item.points, item.closed)
    if (svgPath) allPaths.push(svgPath)
  })

  // 导出当前编辑中的路径（如果有的话）
  if (currentPoints.length > 0) {
    const svgPath = generateSVGPathFromPoints(currentPoints, currentClosed)
    if (svgPath) allPaths.push(svgPath)
  }

  return allPaths
}
