/**
 * 路径预处理模块 - 数据标准化 & 优化
 *
 * 功能：
 * 1. SVG Path → 标准化分段
 * 2. 曲线离散化（实时模式简化，精确模式保真）
 * 3. 坐标整数化（避免浮点误差）
 * 4. 数据复杂度分析
 */

import {
  PathSegment,
  ProcessingMode,
  PreprocessConfig,
  ComplexityAnalysis,
  Point,
  Polygon,
} from './types'

// 默认配置
const DEFAULT_CONFIGS: Record<ProcessingMode, PreprocessConfig> = {
  realtime: {
    mode: 'realtime',
    toleranceLevel: 2.0, // 实时模式：较大容差，简化计算
    maxSegments: 500, // 限制分段数量保证性能
    curveFlatness: 1.0, // 曲线平坦化参数
    integerScale: 100, // 放大倍数（避免精度丢失）
  },
  precision: {
    mode: 'precision',
    toleranceLevel: 0.1, // 精确模式：小容差，保证质量
    maxSegments: 5000, // 允许更多分段
    curveFlatness: 0.25, // 更精细的曲线处理
    integerScale: 1000, // 更高精度
  },
}

/**
 * 预处理路径对
 */
export async function preprocessPaths(
  pathA: PathSegment[],
  pathB: PathSegment[],
  mode: ProcessingMode = 'realtime'
): Promise<{
  processedA: Polygon[]
  processedB: Polygon[]
  complexity: ComplexityAnalysis
}> {
  const baseConfig = DEFAULT_CONFIGS[mode]

  // 1. 复杂度分析
  const complexity = analyzeComplexity(pathA, pathB)

  // 1.5 自适应采样
  const curveRatio = complexity.curveCount / Math.max(1, complexity.segmentCount)
  const effectiveConfig: PreprocessConfig = {
    ...baseConfig,
    // Realtime：曲线越多，容差越大；Precision：曲线越多，容差越小
    toleranceLevel:
      mode === 'realtime'
        ? Math.min(4.0, baseConfig.toleranceLevel * (1 + 2 * curveRatio))
        : Math.max(0.02, baseConfig.toleranceLevel * (1 - 0.8 * curveRatio)),
    // Realtime：平坦化更强；Precision：更细
    curveFlatness:
      mode === 'realtime'
        ? Math.min(2.0, baseConfig.curveFlatness * (1 + 2 * curveRatio))
        : Math.max(0.1, baseConfig.curveFlatness * (1 - 0.8 * curveRatio)),
    // 适度调整整数缩放，Precision 提高精度
    integerScale:
      mode === 'realtime'
        ? baseConfig.integerScale
        : Math.min(4000, baseConfig.integerScale * (1 + curveRatio)),
    // 限制分段数量，Realtime 更严格
    maxSegments:
      mode === 'realtime'
        ? Math.max(200, Math.floor(baseConfig.maxSegments * (1 - 0.5 * curveRatio)))
        : Math.min(10000, Math.floor(baseConfig.maxSegments * (1 + curveRatio))),
  }

  // 2. 路径标准化
  const normalizedA = normalizePath(pathA, effectiveConfig)
  const normalizedB = normalizePath(pathB, effectiveConfig)

  // 3. 曲线离散化
  const discretizedA = discretizeCurves(normalizedA, effectiveConfig)
  const discretizedB = discretizeCurves(normalizedB, effectiveConfig)

  // 4. 转换为多边形格式
  const polygonsA = convertToPolygons(discretizedA, effectiveConfig)
  const polygonsB = convertToPolygons(discretizedB, effectiveConfig)

  // 5. 坐标整数化
  const processedA = integerizePolygons(polygonsA, effectiveConfig)
  const processedB = integerizePolygons(polygonsB, effectiveConfig)

  return {
    processedA,
    processedB,
    complexity,
  }
}

/**
 * 分析路径复杂度
 */
function analyzeComplexity(pathA: PathSegment[], pathB: PathSegment[]): ComplexityAnalysis {
  const totalSegments = pathA.length + pathB.length
  const curveCount = [...pathA, ...pathB].filter(seg => seg.type === 'Q' || seg.type === 'C').length

  // 估算交点数量（简化计算）
  const intersectionEstimate = Math.min(pathA.length * pathB.length * 0.1, 1000)

  // 内存估算（字节）
  const memoryEstimate = totalSegments * 64 + intersectionEstimate * 32

  // 时间估算（毫秒）
  const timeEstimate = totalSegments * 0.1 + intersectionEstimate * 0.5

  // 推荐引擎和模式
  const recommendedEngine = 'vatti' as const
  const recommendedMode = totalSegments > 1000 ? 'realtime' : 'precision'

  return {
    segmentCount: totalSegments,
    curveCount,
    intersectionEstimate,
    memoryEstimate,
    timeEstimate,
    recommendedEngine,
    recommendedMode,
  }
}

/**
 * 路径标准化
 */
function normalizePath(path: PathSegment[], config: PreprocessConfig): PathSegment[] {
  const normalized: PathSegment[] = []
  let currentPoint: Point = { x: 0, y: 0 }

  for (const segment of path) {
    switch (segment.type) {
      case 'M':
        currentPoint = { x: segment.points[0], y: segment.points[1] }
        normalized.push(segment)
        break

      case 'L':
        normalized.push(segment)
        currentPoint = { x: segment.points[0], y: segment.points[1] }
        break

      case 'Q':
      case 'C':
        // 曲线段保持原样，后续离散化处理
        normalized.push(segment)
        const endIdx = segment.points.length - 2
        currentPoint = { x: segment.points[endIdx], y: segment.points[endIdx + 1] }
        break

      case 'Z':
        normalized.push(segment)
        break
    }
  }

  return normalized
}

/**
 * 曲线离散化
 */
function discretizeCurves(path: PathSegment[], config: PreprocessConfig): PathSegment[] {
  const discretized: PathSegment[] = []
  let currentPoint: Point = { x: 0, y: 0 }

  for (const segment of path) {
    if (segment.type === 'Q' || segment.type === 'C') {
      // 将曲线转换为直线段序列
      const lineSegments = discretizeCurve(segment, currentPoint, config)
      discretized.push(...lineSegments)

      // 更新当前点
      if (lineSegments.length > 0) {
        const lastSeg = lineSegments[lineSegments.length - 1]
        currentPoint = { x: lastSeg.points[0], y: lastSeg.points[1] }
      }
    } else {
      discretized.push(segment)

      if (segment.type === 'M' || segment.type === 'L') {
        currentPoint = { x: segment.points[0], y: segment.points[1] }
      }
    }
  }

  return discretized
}

/**
 * 单个曲线离散化
 */
function discretizeCurve(
  curve: PathSegment,
  startPoint: Point,
  config: PreprocessConfig
): PathSegment[] {
  const segments: PathSegment[] = []
  const tolerance = config.toleranceLevel
  const maxSegments = config.maxSegments
  let produced = 0

  if (curve.type === 'Q') {
    // 二次贝塞尔曲线
    const [cpX, cpY, endX, endY] = curve.points
    const points = discretizeQuadratic(
      startPoint,
      { x: cpX, y: cpY },
      { x: endX, y: endY },
      tolerance
    )

    for (let i = 1; i < points.length; i++) {
      if (produced >= maxSegments) break
      segments.push({
        type: 'L',
        points: [points[i].x, points[i].y],
      })
      produced++
    }
  } else if (curve.type === 'C') {
    // 三次贝塞尔曲线
    const [cp1X, cp1Y, cp2X, cp2Y, endX, endY] = curve.points
    const points = discretizeCubic(
      startPoint,
      { x: cp1X, y: cp1Y },
      { x: cp2X, y: cp2Y },
      { x: endX, y: endY },
      tolerance
    )

    for (let i = 1; i < points.length; i++) {
      if (produced >= maxSegments) break
      segments.push({
        type: 'L',
        points: [points[i].x, points[i].y],
      })
      produced++
    }
  }

  return segments
}

/**
 * 二次贝塞尔曲线离散化
 */
function discretizeQuadratic(start: Point, control: Point, end: Point, tolerance: number): Point[] {
  const points: Point[] = [start]

  function subdivide(p0: Point, p1: Point, p2: Point, t0: number, t1: number): void {
    const midT = (t0 + t1) / 2

    // 计算中点
    const mid = evaluateQuadratic(p0, p1, p2, midT)

    // 计算线性插值点
    const linear = {
      x: p0.x + (p2.x - p0.x) * ((midT - t0) / (t1 - t0)),
      y: p0.y + (p2.y - p0.y) * ((midT - t0) / (t1 - t0)),
    }

    // 检查偏差
    const distance = Math.sqrt(Math.pow(mid.x - linear.x, 2) + Math.pow(mid.y - linear.y, 2))

    if (distance > tolerance && t1 - t0 > 0.001) {
      // 递归细分
      subdivide(p0, p1, p2, t0, midT)
      subdivide(p0, p1, p2, midT, t1)
    } else {
      // 添加中点
      points.push(mid)
    }
  }

  subdivide(start, control, end, 0, 1)
  points.push(end)

  return points
}

/**
 * 三次贝塞尔曲线离散化
 */
function discretizeCubic(
  start: Point,
  control1: Point,
  control2: Point,
  end: Point,
  tolerance: number
): Point[] {
  const points: Point[] = [start]

  function subdivide(p0: Point, p1: Point, p2: Point, p3: Point, t0: number, t1: number): void {
    const midT = (t0 + t1) / 2

    // 计算中点
    const mid = evaluateCubic(p0, p1, p2, p3, midT)

    // 计算线性插值点
    const linear = {
      x: p0.x + (p3.x - p0.x) * ((midT - t0) / (t1 - t0)),
      y: p0.y + (p3.y - p0.y) * ((midT - t0) / (t1 - t0)),
    }

    // 检查偏差
    const distance = Math.sqrt(Math.pow(mid.x - linear.x, 2) + Math.pow(mid.y - linear.y, 2))

    if (distance > tolerance && t1 - t0 > 0.001) {
      // 递归细分
      subdivide(p0, p1, p2, p3, t0, midT)
      subdivide(p0, p1, p2, p3, midT, t1)
    } else {
      // 添加中点
      points.push(mid)
    }
  }

  subdivide(start, control1, control2, end, 0, 1)
  points.push(end)

  return points
}

/**
 * 计算二次贝塞尔曲线上的点
 */
function evaluateQuadratic(p0: Point, p1: Point, p2: Point, t: number): Point {
  const mt = 1 - t
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  }
}

/**
 * 计算三次贝塞尔曲线上的点
 */
function evaluateCubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const mt = 1 - t
  const mt2 = mt * mt
  const mt3 = mt2 * mt
  const t2 = t * t
  const t3 = t2 * t

  return {
    x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t3 * p3.x,
    y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t3 * p3.y,
  }
}

/**
 * 转换为多边形格式
 */
function convertToPolygons(path: PathSegment[], config: PreprocessConfig): Polygon[] {
  const polygons: Polygon[] = []
  let currentPolygon: Point[] = []

  for (const segment of path) {
    switch (segment.type) {
      case 'M':
        // 开始新的多边形
        if (currentPolygon.length > 0) {
          polygons.push({ points: currentPolygon, closed: false })
        }
        currentPolygon = [{ x: segment.points[0], y: segment.points[1] }]
        break

      case 'L':
        currentPolygon.push({ x: segment.points[0], y: segment.points[1] })
        break

      case 'Z':
        // 闭合当前多边形
        if (currentPolygon.length > 2) {
          polygons.push({ points: currentPolygon, closed: true })
        }
        currentPolygon = []
        break
    }
  }

  // 处理未闭合的路径
  if (currentPolygon.length > 0) {
    polygons.push({ points: currentPolygon, closed: false })
  }

  return polygons
}

/**
 * 坐标整数化
 */
function integerizePolygons(polygons: Polygon[], config: PreprocessConfig): Polygon[] {
  const scale = config.integerScale

  return polygons.map(polygon => ({
    ...polygon,
    points: polygon.points.map(point => ({
      x: Math.round(point.x * scale),
      y: Math.round(point.y * scale),
    })),
    holes: polygon.holes?.map(hole => ({
      ...hole,
      points: hole.points.map(point => ({
        x: Math.round(point.x * scale),
        y: Math.round(point.y * scale),
      })),
    })),
  }))
}
