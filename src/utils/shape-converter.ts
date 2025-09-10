import { AffineTransform, Point2D } from './affineTransform'

import { isSimplificationEnabled, simplificationTolerance } from '@/store/uiState'
import { ShapeObject } from '@/types'
// Clipper2 路径格式
export interface ClipperPath {
  points: Array<{ x: number; y: number }>
}

export interface ClipperPaths {
  paths: ClipperPath[]
}

// 动态计算安全的缩放因子
export function calculateSafeScale(shapes: ShapeObject[]): number {
  // 收集所有坐标
  const allCoords: number[] = []

  shapes.forEach(shape => {
    switch (shape.type) {
      case 'rect':
        allCoords.push(
          shape.x,
          shape.y,
          shape.x + (shape.width || 0),
          shape.y + (shape.height || 0)
        )
        break
      case 'circle':
        const centerX = shape.x + (shape.width || 0) / 2
        const centerY = shape.y + (shape.height || 0) / 2
        const radius = Math.min((shape.width || 0) / 2, (shape.height || 0) / 2)
        allCoords.push(centerX - radius, centerY - radius, centerX + radius, centerY + radius)
        break
      default:
        allCoords.push(
          shape.x,
          shape.y,
          shape.x + (shape.width || 0),
          shape.y + (shape.height || 0)
        )
    }
  })

  // 计算最大坐标值
  const maxCoord = Math.max(...allCoords.map(Math.abs))
  console.log('🔍 最大坐标值:', maxCoord)

  // 计算安全的缩放因子，确保乘以缩放因子后 < 2^53
  const SCALE = Math.min(1e6, Math.floor(2 ** 53 / maxCoord / 2))
  console.log('🔍 计算出的安全缩放因子:', SCALE)

  return SCALE
}

/**
 * 应用图形变换到点坐标
 */
function applyShapeTransform(points: Point2D[], shape: ShapeObject): Point2D[] {
  console.log('🔄 应用图形变换:', {
    shapeId: shape.id,
    shapeType: shape.type,
    scaleX: shape.scaleX,
    scaleY: shape.scaleY,
    rotation: shape.rotation,
    x: shape.x,
    y: shape.y,
    width: shape.width,
    height: shape.height,
  })

  // 检查是否需要变换
  const needsTransform =
    (shape.scaleX && shape.scaleX !== 1) ||
    (shape.scaleY && shape.scaleY !== 1) ||
    (shape.rotation && shape.rotation !== 0) ||
    shape.x !== 0 ||
    shape.y !== 0

  if (!needsTransform) {
    console.log('🚫 无需变换，返回原始坐标')
    return points
  }

  // 为圆形和椭圆特殊处理中心点
  let centerX = 0,
    centerY = 0
  if (shape.type === 'circle' || shape.type === 'ellipse') {
    // 对于圆形和椭圆，中心点就是shape.x + width/2, shape.y + height/2
    centerX = (shape.width || 0) / 2
    centerY = (shape.height || 0) / 2
    console.log(`🔧 圆形/椭圆中心点: (${centerX}, ${centerY})`)
  } else {
    // 其他图形，计算边界框中心
    if (points.length > 0) {
      const bounds = points.reduce(
        (acc, point) => ({
          minX: Math.min(acc.minX, point.x),
          maxX: Math.max(acc.maxX, point.x),
          minY: Math.min(acc.minY, point.y),
          maxY: Math.max(acc.maxY, point.y),
        }),
        { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
      )
      centerX = (bounds.minX + bounds.maxX) / 2
      centerY = (bounds.minY + bounds.maxY) / 2
    }
  }

  // 创建仿射变换
  const transform = AffineTransform.fromShapeObject({
    ...shape,
    centerX,
    centerY,
  })

  console.log('🔧 变换矩阵:', transform.debug())

  // 应用变换
  const transformedPoints = transform.transformPoints(points)

  console.log('✅ 变换完成:', {
    原始点数: points.length,
    变换后点数: transformedPoints.length,
    示例变换:
      points.length > 0
        ? {
            原始: points[0],
            变换后: transformedPoints[0],
          }
        : null,
  })

  return transformedPoints
}

/**
 * 将 ShapeObject 转换为 Clipper2 格式
 */
export function shapeToClipperPaths(shape: ShapeObject, scale: number = 1000): ClipperPaths {
  console.log('🔄 shapeToClipperPaths函数转换前shape:', shape)

  let result: ClipperPaths = { paths: [] }

  // 对于有pathData的图形，优先使用pathData（已经包含了正确的变换处理）
  if (shape.pathData && shape.type === 'path') {
    console.log('🔧 使用pathData转换（已包含变换）')
    result = pathDataToClipperPaths(shape, scale)
  } else {
    // 对于几何图形，使用几何转换（需要额外应用变换）
    console.log('🔧 使用几何转换（需要应用变换）')
    switch (shape.type) {
      case 'rect':
        result = pathDataToClipperPaths(shape, scale)
        break
      case 'circle':
        console.log('yuanxshi1', shape)

        result = circleToClipperPaths(shape, scale)
        break
      case 'ellipse':
        result = ellipseToClipperPaths(shape, scale)
        break
      case 'polygon':
        result = polygonToClipperPaths(shape, scale)
        break
      case 'triangle':
        result = regularPolygonToClipperPaths(shape, scale, 3)
        break
      case 'pentagon':
        result = regularPolygonToClipperPaths(shape, scale, 5)
        break
      case 'hexagon':
        result = regularPolygonToClipperPaths(shape, scale, 6)
        break
      case 'star':
        result = starToClipperPaths(shape, scale)
        break
      case 'heart':
        result = heartToClipperPaths(shape, scale)
        break
      case 'diamond':
        result = diamondToClipperPaths(shape, scale)
        break
      case 'arrow':
        result = arrowToClipperPaths(shape, scale)
        break
      case 'line':
        result = lineToClipperPaths(shape, scale)
        break
      case 'path':
        result = pathDataToClipperPaths(shape, scale)
        break
      default:
        // 默认转换为矩形
        result = rectangleToClipperPaths(shape, scale)
    }
  }

  console.log('✅ shapeToClipperPaths函数转换后result:', result)
  console.log('✅ 转换完成:', result)
  return result
}

// 椭圆转多边形
function ellipseToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  const rx = shape.radiusX || (shape.width || 0) / 2
  const ry = shape.radiusY || (shape.height || 0) / 2

  // 生成椭圆的原始点（相对于中心）
  const originalPoints: Point2D[] = []
  const segments = 32
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * 2 * Math.PI
    const x = rx * Math.cos(angle)
    const y = ry * Math.sin(angle)
    originalPoints.push({ x, y })
  }

  // 应用变换（如果有）
  const transformedPoints = applyShapeTransform(originalPoints, shape)

  // 应用缩放因子并转换为整数
  const points = transformedPoints.map(point => ({
    x: Math.round(point.x * scale),
    y: Math.round(point.y * scale),
  }))

  return { paths: [{ points }] }
}

// 多边形（点集）
function polygonToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  if (!shape.points || shape.points.length < 6) return { paths: [] }

  // 将点数组转换为Point2D数组（相对于原点）
  const originalPoints: Point2D[] = []
  for (let i = 0; i < shape.points.length; i += 2) {
    originalPoints.push({
      x: shape.points[i],
      y: shape.points[i + 1],
    })
  }

  // 应用变换（如果有）
  const transformedPoints = applyShapeTransform(originalPoints, shape)

  // 应用缩放因子并转换为整数
  const points = transformedPoints.map(point => ({
    x: Math.round(point.x * scale),
    y: Math.round(point.y * scale),
  }))

  // 闭合
  if (
    points.length > 0 &&
    (points[0].x !== points[points.length - 1].x || points[0].y !== points[points.length - 1].y)
  ) {
    points.push({ ...points[0] })
  }

  return { paths: [{ points }] }
}

// 正多边形（如三角形、五边形、六边形）
function regularPolygonToClipperPaths(
  shape: ShapeObject,
  scale: number,
  sides: number
): ClipperPaths {
  const r = Math.min(shape.width || 0, shape.height || 0) / 2

  // 生成正多边形的原始点（相对于中心）
  const originalPoints: Point2D[] = []
  for (let i = 0; i < sides; i++) {
    const angle = (i * 2 * Math.PI) / sides - Math.PI / 2
    const x = r * Math.cos(angle)
    const y = r * Math.sin(angle)
    originalPoints.push({ x, y })
  }

  // 应用变换（如果有）
  const transformedPoints = applyShapeTransform(originalPoints, shape)

  // 应用缩放因子并转换为整数
  const points = transformedPoints.map(point => ({
    x: Math.round(point.x * scale),
    y: Math.round(point.y * scale),
  }))

  // 闭合多边形
  points.push({ ...points[0] })

  return { paths: [{ points }] }
}

// 星形
function starToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  const cx = shape.x
  const cy = shape.y
  const outerR = Math.min(shape.width || 0, shape.height || 0) / 2
  const innerR = outerR * 0.4
  const points = []
  const num = 5
  for (let i = 0; i < num * 2; i++) {
    const angle = (i * Math.PI) / num - Math.PI / 2
    const r = i % 2 === 0 ? outerR : innerR
    const x = cx + r * Math.cos(angle)
    const y = cy + r * Math.sin(angle)
    points.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
  }
  points.push({ ...points[0] })
  return { paths: [{ points }] }
}

// 心形
function heartToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  // 与 precisionBooleanUtils.ts 保持一致
  const boundingWidth = shape.width || 0
  const boundingHeight = shape.height || 0
  const centerX = shape.x || 0
  const centerY = shape.y || 0
  const scaleX = shape.scaleX || 1
  const scaleY = shape.scaleY || 1
  const rotation = shape.rotation || 0
  const segments = 100
  // 1. 生成标准心形点集
  const baseVertices: [number, number][] = []
  for (let i = 0; i <= segments; i++) {
    const t = (i * 2 * Math.PI) / segments
    const x = 16 * Math.pow(Math.sin(t), 3)
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
    baseVertices.push([x, y])
  }
  // 2. 计算标准心形边界
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity
  baseVertices.forEach(([x, y]) => {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  })
  const standardWidth = maxX - minX
  const standardHeight = maxY - minY
  const standardCenterX = (minX + maxX) / 2
  const standardCenterY = (minY + maxY) / 2
  // 3. 居中到原点
  const centeredVertices = baseVertices.map(([x, y]) => [x - standardCenterX, y - standardCenterY])
  // 4. 计算缩放和旋转
  const rotationRad = (rotation * Math.PI) / 180
  const cos = Math.cos(rotationRad)
  const sin = Math.sin(rotationRad)
  const absCos = Math.abs(cos)
  const absSin = Math.abs(sin)
  const scaledWidth = standardWidth * Math.abs(scaleX)
  const scaledHeight = standardHeight * Math.abs(scaleY)
  const estimatedBoundingWidth = scaledWidth * absCos + scaledHeight * absSin
  const estimatedBoundingHeight = scaledWidth * absSin + scaledHeight * absCos
  const adjustScaleX = boundingWidth / estimatedBoundingWidth
  const adjustScaleY = boundingHeight / estimatedBoundingHeight
  // 5. 应用所有变换
  const points = centeredVertices.map(([x, y]) => {
    const scaledX = x * scaleX * adjustScaleX
    const scaledY = y * scaleY * adjustScaleY
    const rotatedX = scaledX * cos - scaledY * sin
    const rotatedY = scaledX * sin + scaledY * cos
    return {
      x: Math.round((centerX + rotatedX) * scale),
      y: Math.round((centerY + rotatedY) * scale),
    }
  })
  // 闭合
  if (
    points.length > 0 &&
    (points[0].x !== points[points.length - 1].x || points[0].y !== points[points.length - 1].y)
  ) {
    points.push({ ...points[0] })
  }
  return { paths: [{ points }] }
}

// 菱形
function diamondToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  // 与 precisionBooleanUtils.ts 保持一致，支持旋转、缩放、中心点、边界自适应
  const boundingWidth = shape.width || 0
  const boundingHeight = shape.height || 0
  const centerX = shape.x || 0
  const centerY = shape.y || 0
  const rotation = shape.rotation || 0
  const scaleX = shape.scaleX || 1
  const scaleY = shape.scaleY || 1
  // 旋转角度（弧度）
  const rotationRad = (rotation * Math.PI) / 180
  const cos = Math.cos(rotationRad)
  const sin = Math.sin(rotationRad)
  const absCos = Math.abs(cos)
  const absSin = Math.abs(sin)
  let diagonalX, diagonalY
  if (absCos > 1e-10 && absSin > 1e-10) {
    // 解方程组求完整对角线长度D1和D2
    const det = absCos * absCos - absSin * absSin
    if (Math.abs(det) > 1e-10) {
      const D1 = (boundingWidth * absCos - boundingHeight * absSin) / det
      const D2 = (boundingHeight * absCos - boundingWidth * absSin) / det
      diagonalX = Math.abs(D1) / 2
      diagonalY = Math.abs(D2) / 2
    }
  }
  if (diagonalX === undefined || diagonalY === undefined) {
    if (Math.abs(sin) < 1e-10) {
      diagonalX = boundingWidth / 2
      diagonalY = boundingHeight / 2
    } else if (Math.abs(cos) < 1e-10) {
      diagonalX = boundingHeight / 2
      diagonalY = boundingWidth / 2
    } else {
      const avgBounding = (boundingWidth + boundingHeight) / 2
      const D = avgBounding / (absCos + absSin)
      diagonalX = D / 2
      diagonalY = D / 2
    }
  }
  // 生成原始菱形顶点（以原点为中心）
  const baseVertices = [
    [0, -diagonalY],
    [diagonalX, 0],
    [0, diagonalY],
    [-diagonalX, 0],
  ]
  // 应用缩放、旋转、平移
  const points = baseVertices.map(([x, y]) => {
    // 支持缩放
    const sx = x * scaleX
    const sy = y * scaleY
    // 旋转
    const rx = sx * cos - sy * sin
    const ry = sx * sin + sy * cos
    // 平移到中心点
    return {
      x: Math.round((centerX + rx) * scale),
      y: Math.round((centerY + ry) * scale),
    }
  })
  // 闭合
  if (
    points.length > 0 &&
    (points[0].x !== points[points.length - 1].x || points[0].y !== points[points.length - 1].y)
  ) {
    points.push({ ...points[0] })
  }
  return { paths: [{ points }] }
}

// 箭头
function arrowToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  const cx = shape.x
  const cy = shape.y
  const w = shape.width || 40
  const h = shape.height || 30
  const halfW = w / 2
  const shaftH = h * 0.4
  const headW = w * 0.3
  const headH = h * 0.6
  const shaftHalfH = shaftH / 2
  const headHalfH = headH / 2
  const headStartX = halfW - headW
  const points = [
    { x: Math.round((cx - halfW) * scale), y: Math.round((cy - shaftHalfH) * scale) },
    { x: Math.round((cx + headStartX) * scale), y: Math.round((cy - shaftHalfH) * scale) },
    { x: Math.round((cx + headStartX) * scale), y: Math.round((cy - headHalfH) * scale) },
    { x: Math.round((cx + halfW) * scale), y: Math.round(cy * scale) },
    { x: Math.round((cx + headStartX) * scale), y: Math.round((cy + headHalfH) * scale) },
    { x: Math.round((cx + headStartX) * scale), y: Math.round((cy + shaftHalfH) * scale) },
    { x: Math.round((cx - halfW) * scale), y: Math.round((cy + shaftHalfH) * scale) },
    { x: Math.round((cx - halfW) * scale), y: Math.round((cy - shaftHalfH) * scale) },
  ]
  return { paths: [{ points }] }
}

// 线段（转为细矩形）
function lineToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  if (!shape.points || shape.points.length < 4) return { paths: [] }
  const x1 = shape.points[0]
  const y1 = shape.points[1]
  const x2 = shape.points[2]
  const y2 = shape.points[3]
  const strokeWidth = 2
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len === 0) return { paths: [] }
  const ux = dx / len
  const uy = dy / len
  const vx = -uy
  const vy = ux
  const hw = strokeWidth / 2
  const points = [
    { x: Math.round((x1 + vx * hw) * scale), y: Math.round((y1 + vy * hw) * scale) },
    { x: Math.round((x2 + vx * hw) * scale), y: Math.round((y2 + vy * hw) * scale) },
    { x: Math.round((x2 - vx * hw) * scale), y: Math.round((y2 - vy * hw) * scale) },
    { x: Math.round((x1 - vx * hw) * scale), y: Math.round((y1 - vy * hw) * scale) },
    { x: Math.round((x1 + vx * hw) * scale), y: Math.round((y1 + vy * hw) * scale) },
  ]
  return { paths: [{ points }] }
}

// 路径 pathData 转多边形（支持复杂SVG路径命令）
function pathDataToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  console.log('🔄 pathDataToClipperPaths函数转换前shape:', shape)
  if (!shape.pathData) return { paths: [] }

  console.log('🔄 转换pathData到Clipper格式:', shape.pathData)
  console.log(`📌 对象位置: x=${shape.x}, y=${shape.y}`)

  try {
    // 使用更复杂的路径解析器（得到本地坐标）
    const localPaths = parseComplexPathData(shape.pathData, 1) // 先不缩放，保持原始精度
    console.log('✅ pathData本地转换完成:', localPaths.length, '个路径')

    // 应用图形变换：缩放 + 旋转 + 位置偏移 + 全局缩放
    const scaleX = shape.scaleX || 1
    const scaleY = shape.scaleY || 1
    const rotation = shape.rotation || 0
    console.log(
      `🔧 应用图形变换: scaleX=${scaleX}, scaleY=${scaleY}, rotation=${rotation}, x=${shape.x}, y=${shape.y}`
    )

    const globalPaths = localPaths.map(path => ({
      points: path.points.map(point => {
        // 1. 先应用缩放
        let transformedX = point.x * scaleX
        let transformedY = point.y * scaleY

        // 2. 应用旋转（如果有）- 旋转角度可能是度数，需要转换为弧度
        if (rotation !== 0) {
          // 检查角度是否是度数（通常大于2π的值是度数）
          const rotationInRadians =
            Math.abs(rotation) > 6.28 ? (rotation * Math.PI) / 180 : rotation
          console.log(`🔧 旋转变换: 原始角度=${rotation}, 弧度=${rotationInRadians}`)

          // 计算图形的几何中心作为旋转中心
          // 注意：这里使用缩放后的坐标计算中心
          const centerX = 0 // 对于pathData，通常以(0,0)为基准
          const centerY = 0

          // 相对于中心的坐标
          const relativeX = transformedX - centerX
          const relativeY = transformedY - centerY

          // 应用旋转变换
          const cos = Math.cos(rotationInRadians)
          const sin = Math.sin(rotationInRadians)
          const rotatedX = relativeX * cos - relativeY * sin
          const rotatedY = relativeX * sin + relativeY * cos

          // 转换回绝对坐标
          transformedX = rotatedX + centerX
          transformedY = rotatedY + centerY

          console.log(`🔧 旋转变换详情:`)
          console.log(`   原始点: (${point.x}, ${point.y})`)
          console.log(`   缩放后: (${point.x * scaleX}, ${point.y * scaleY})`)
          console.log(`   旋转后: (${transformedX.toFixed(2)}, ${transformedY.toFixed(2)})`)
        }

        // 3. 应用位置偏移和全局缩放
        return {
          x: Math.round((transformedX + shape.x) * scale),
          y: Math.round((transformedY + shape.y) * scale),
        }
      }),
    }))
    console.log('🔧 应用变换后的全局坐标:', globalPaths)

    console.log('✅ 已应用全局位置偏移')
    const result = { paths: globalPaths }
    console.log('✅ pathDataToClipperPaths函数转换后result:', result)
    return result
  } catch (error) {
    console.warn('⚠️ 复杂路径解析失败，回退到简单解析:', error)

    // 回退方案也需要应用变换
    const localSimplePaths = parseSimplePathData(shape.pathData, 1) // 先不缩放
    const scaleX = shape.scaleX || 1
    const scaleY = shape.scaleY || 1
    const rotation = shape.rotation || 0
    console.log(`🔧 回退方案应用变换: scaleX=${scaleX}, scaleY=${scaleY}, rotation=${rotation}`)

    const globalSimplePaths = localSimplePaths.paths.map(path => ({
      points: path.points.map(point => {
        // 1. 先应用缩放
        let transformedX = point.x * scaleX
        let transformedY = point.y * scaleY

        // 2. 应用旋转（如果有）- 旋转角度可能是度数，需要转换为弧度
        if (rotation !== 0) {
          // 检查角度是否是度数（通常大于2π的值是度数）
          const rotationInRadians =
            Math.abs(rotation) > 6.28 ? (rotation * Math.PI) / 180 : rotation
          console.log(`🔧 回退方案旋转变换: 原始角度=${rotation}, 弧度=${rotationInRadians}`)

          const cos = Math.cos(rotationInRadians)
          const sin = Math.sin(rotationInRadians)
          const newX = transformedX * cos - transformedY * sin
          const newY = transformedX * sin + transformedY * cos
          transformedX = newX
          transformedY = newY
        }

        // 3. 应用位置偏移和全局缩放
        return {
          x: Math.round((transformedX + shape.x) * scale),
          y: Math.round((transformedY + shape.y) * scale),
        }
      }),
    }))

    const fallbackResult = { paths: globalSimplePaths }
    console.log('✅ pathDataToClipperPaths函数转换后fallbackResult:', fallbackResult)
    return fallbackResult
  }
}

// 解析复杂SVG路径数据（支持曲线命令）
export function parseComplexPathData(pathData: string, scale: number): ClipperPath[] {
  console.log('🔄 parseComplexPathData函数转换前pathData:', pathData)
  const paths: ClipperPath[] = []
  let currentPath: Array<{ x: number; y: number }> = []
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0
  // let lastControlX = 0, lastControlY = 0  // 保留用于未来的S/T命令支持

  // 规范化路径字符串
  const normalized = pathData
    .replace(/([MLHVCSQTAZmlhvcsqtaz])/g, ' $1 ')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const tokens = normalized.split(' ')
  let i = 0

  while (i < tokens.length) {
    const cmd = tokens[i]
    if (!cmd) {
      i++
      continue
    }

    switch (cmd.toUpperCase()) {
      case 'M': {
        const newX = parseFloat(tokens[i + 1]) || 0
        const newY = parseFloat(tokens[i + 2]) || 0

        if (cmd === 'M') {
          // 绝对移动 - 完成当前路径并开始新路径
          if (currentPath.length > 0) {
            paths.push({ points: [...currentPath] })
          }
          currentPath = []
          x = newX
          y = newY
          startX = x
          startY = y
          currentPath.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
        } else {
          // 相对移动 - 在当前路径中移动
          x += newX
          y += newY
          currentPath.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
        }

        i += 3
        break
      }

      case 'L': {
        const newX = parseFloat(tokens[i + 1]) || 0
        const newY = parseFloat(tokens[i + 2]) || 0

        if (cmd === 'L') {
          x = newX
          y = newY
        } else {
          x += newX
          y += newY
        }

        currentPath.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
        i += 3
        break
      }

      case 'H': {
        const newX = parseFloat(tokens[i + 1]) || 0
        x = cmd === 'H' ? newX : x + newX
        currentPath.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
        i += 2
        break
      }

      case 'V': {
        const newY = parseFloat(tokens[i + 1]) || 0
        y = cmd === 'V' ? newY : y + newY
        currentPath.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
        i += 2
        break
      }

      case 'C': {
        // 三次贝塞尔曲线 - 近似为多个线段
        const cp1x = parseFloat(tokens[i + 1]) || 0
        const cp1y = parseFloat(tokens[i + 2]) || 0
        const cp2x = parseFloat(tokens[i + 3]) || 0
        const cp2y = parseFloat(tokens[i + 4]) || 0
        const endX = parseFloat(tokens[i + 5]) || 0
        const endY = parseFloat(tokens[i + 6]) || 0

        let actualCp1x, actualCp1y, actualCp2x, actualCp2y, actualEndX, actualEndY

        if (cmd === 'C') {
          actualCp1x = cp1x
          actualCp1y = cp1y
          actualCp2x = cp2x
          actualCp2y = cp2y
          actualEndX = endX
          actualEndY = endY
        } else {
          actualCp1x = x + cp1x
          actualCp1y = y + cp1y
          actualCp2x = x + cp2x
          actualCp2y = y + cp2y
          actualEndX = x + endX
          actualEndY = y + endY
        }

        // 近似贝塞尔曲线为多个线段
        const bezierPoints = approximateBezierCurve(
          x,
          y,
          actualCp1x,
          actualCp1y,
          actualCp2x,
          actualCp2y,
          actualEndX,
          actualEndY,
          16
        )

        bezierPoints.slice(1).forEach(point => {
          currentPath.push({ x: Math.round(point.x * scale), y: Math.round(point.y * scale) })
        })

        x = actualEndX
        y = actualEndY
        // lastControlX = actualCp2x; lastControlY = actualCp2y  // 保留用于S命令
        i += 7
        break
      }

      case 'Q': {
        // 二次贝塞尔曲线 - 近似为多个线段
        const cpx = parseFloat(tokens[i + 1]) || 0
        const cpy = parseFloat(tokens[i + 2]) || 0
        const endX = parseFloat(tokens[i + 3]) || 0
        const endY = parseFloat(tokens[i + 4]) || 0

        let actualCpx, actualCpy, actualEndX, actualEndY

        if (cmd === 'Q') {
          actualCpx = cpx
          actualCpy = cpy
          actualEndX = endX
          actualEndY = endY
        } else {
          actualCpx = x + cpx
          actualCpy = y + cpy
          actualEndX = x + endX
          actualEndY = y + endY
        }

        // 近似二次贝塞尔曲线为多个线段
        const quadPoints = approximateQuadraticBezier(
          x,
          y,
          actualCpx,
          actualCpy,
          actualEndX,
          actualEndY,
          12
        )

        quadPoints.slice(1).forEach(point => {
          currentPath.push({ x: Math.round(point.x * scale), y: Math.round(point.y * scale) })
        })

        x = actualEndX
        y = actualEndY
        // lastControlX = actualCpx; lastControlY = actualCpy  // 保留用于T命令
        i += 5
        break
      }

      case 'A': {
        // 椭圆弧 - 近似为多个线段
        const rx = parseFloat(tokens[i + 1]) || 0
        const ry = parseFloat(tokens[i + 2]) || 0
        const xAxisRotation = parseFloat(tokens[i + 3]) || 0
        const largeArcFlag = parseFloat(tokens[i + 4]) || 0
        const sweepFlag = parseFloat(tokens[i + 5]) || 0
        const endX = parseFloat(tokens[i + 6]) || 0
        const endY = parseFloat(tokens[i + 7]) || 0

        let actualEndX, actualEndY
        if (cmd === 'A') {
          actualEndX = endX
          actualEndY = endY
        } else {
          actualEndX = x + endX
          actualEndY = y + endY
        }

        // 近似椭圆弧为多个线段
        const arcPoints = approximateEllipticalArc(
          x,
          y,
          rx,
          ry,
          xAxisRotation,
          largeArcFlag,
          sweepFlag,
          actualEndX,
          actualEndY,
          16
        )

        arcPoints.slice(1).forEach(point => {
          currentPath.push({ x: Math.round(point.x * scale), y: Math.round(point.y * scale) })
        })

        x = actualEndX
        y = actualEndY
        i += 8
        break
      }

      case 'Z':
      case 'z': {
        // 闭合路径
        if (
          currentPath.length > 0 &&
          (currentPath[0].x !== Math.round(x * scale) || currentPath[0].y !== Math.round(y * scale))
        ) {
          currentPath.push({ x: Math.round(startX * scale), y: Math.round(startY * scale) })
        }
        x = startX
        y = startY
        i += 1
        break
      }

      default:
        i += 1
        break
    }
  }

  // 完成最后一个路径
  if (currentPath.length > 0) {
    paths.push({ points: currentPath })
  }

  console.log('✅ parseComplexPathData函数转换后paths:', paths)
  return paths
}

// 简单路径解析（原有逻辑，仅支持M/L/Z）
function parseSimplePathData(pathData: string, scale: number, shape?: ShapeObject): ClipperPaths {
  const cmds = pathData.match(/[MLZmlz][^MLZmlz]*/g)
  if (!cmds) return { paths: [] }
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0
  const points = []

  for (const cmd of cmds) {
    const type = cmd[0]
    const nums = cmd
      .slice(1)
      .trim()
      .split(/[ ,]+/)
      .map(Number)
      .filter(n => !isNaN(n))
    if (type === 'M' || type === 'm') {
      x = type === 'M' ? nums[0] : x + nums[0]
      y = type === 'M' ? nums[1] : y + nums[1]
      startX = x
      startY = y
      points.push({ x, y })
    } else if (type === 'L' || type === 'l') {
      x = type === 'L' ? nums[0] : x + nums[0]
      y = type === 'L' ? nums[1] : y + nums[1]
      points.push({ x, y })
    } else if (type === 'Z' || type === 'z') {
      if (points.length > 0) {
        points.push({ x: startX, y: startY })
      }
    }
  }

  // 如果有shape信息，应用变换
  let transformedPoints = points
  if (shape) {
    transformedPoints = points.map(point => {
      // 首先应用缩放
      let x = point.x * (shape.scaleX || 1)
      let y = point.y * (shape.scaleY || 1)

      // 然后应用旋转（如果有）
      if (shape.rotation) {
        const rad = (shape.rotation * Math.PI) / 180
        const cos = Math.cos(rad)
        const sin = Math.sin(rad)
        const newX = x * cos - y * sin
        const newY = x * sin + y * cos
        x = newX
        y = newY
      }

      // 最后应用位移
      x = x + (shape.x || 0)
      y = y + (shape.y || 0)

      return { x, y }
    })
  }

  // 应用最终缩放
  const scaledPoints = transformedPoints.map(point => ({
    x: Math.round(point.x * scale),
    y: Math.round(point.y * scale),
  }))

  return { paths: [{ points: scaledPoints }] }
}

// 近似三次贝塞尔曲线
function approximateBezierCurve(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  steps: number
): Array<{ x: number; y: number }> {
  const points = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const t2 = t * t
    const t3 = t2 * t
    const mt = 1 - t
    const mt2 = mt * mt
    const mt3 = mt2 * mt

    const x = mt3 * x0 + 3 * mt2 * t * x1 + 3 * mt * t2 * x2 + t3 * x3
    const y = mt3 * y0 + 3 * mt2 * t * y1 + 3 * mt * t2 * y2 + t3 * y3

    points.push({ x, y })
  }
  return points
}

// 近似二次贝塞尔曲线
function approximateQuadraticBezier(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  steps: number
): Array<{ x: number; y: number }> {
  const points = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const t2 = t * t
    const mt = 1 - t
    const mt2 = mt * mt

    const x = mt2 * x0 + 2 * mt * t * x1 + t2 * x2
    const y = mt2 * y0 + 2 * mt * t * y1 + t2 * y2

    points.push({ x, y })
  }
  return points
}

// 近似椭圆弧 - 使用标准SVG椭圆弧算法
function approximateEllipticalArc(
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  xAxisRotation: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number,
  steps: number
): Array<{ x: number; y: number }> {
  // 如果起点和终点相同，返回起点
  if (Math.abs(x2 - x1) < 1e-6 && Math.abs(y2 - y1) < 1e-6) {
    return [{ x: x1, y: y1 }]
  }

  // 如果任一半径为0，返回直线
  if (rx === 0 || ry === 0) {
    const points = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const x = x1 + (x2 - x1) * t
      const y = y1 + (y2 - y1) * t
      points.push({ x, y })
    }
    return points
  }

  // 确保半径为正数
  rx = Math.abs(rx)
  ry = Math.abs(ry)

  // 转换为弧度
  const xAxisRotationRad = (xAxisRotation * Math.PI) / 180
  const cosXAxisRotation = Math.cos(xAxisRotationRad)
  const sinXAxisRotation = Math.sin(xAxisRotationRad)

  // 计算椭圆中心点（使用标准SVG算法）
  const dx = (x1 - x2) / 2
  const dy = (y1 - y2) / 2

  const x1Prime = cosXAxisRotation * dx + sinXAxisRotation * dy
  const y1Prime = -sinXAxisRotation * dx + cosXAxisRotation * dy

  // 修正半径
  const rxSq = rx * rx
  const rySq = ry * ry
  const x1PrimeSq = x1Prime * x1Prime
  const y1PrimeSq = y1Prime * y1Prime

  const radiusCheck = x1PrimeSq / rxSq + y1PrimeSq / rySq
  if (radiusCheck > 1) {
    rx = rx * Math.sqrt(radiusCheck)
    ry = ry * Math.sqrt(radiusCheck)
  }

  // 计算椭圆中心
  const sign = largeArcFlag === sweepFlag ? -1 : 1
  const sq = Math.max(
    0,
    (rxSq * rySq - rxSq * y1PrimeSq - rySq * x1PrimeSq) / (rxSq * y1PrimeSq + rySq * x1PrimeSq)
  )
  const coeff = sign * Math.sqrt(sq)

  const cxPrime = coeff * ((rx * y1Prime) / ry)
  const cyPrime = coeff * (-(ry * x1Prime) / rx)

  const cx = cosXAxisRotation * cxPrime - sinXAxisRotation * cyPrime + (x1 + x2) / 2
  const cy = sinXAxisRotation * cxPrime + cosXAxisRotation * cyPrime + (y1 + y2) / 2

  // 计算起始角度和结束角度
  const ux = (x1Prime - cxPrime) / rx
  const uy = (y1Prime - cyPrime) / ry
  const vx = (-x1Prime - cxPrime) / rx
  const vy = (-y1Prime - cyPrime) / ry

  const n = Math.sqrt(ux * ux + uy * uy)
  const p = ux
  const angleStart = Math.acos(p / n) * (uy < 0 ? -1 : 1)

  const n2 = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy))
  const p2 = ux * vx + uy * vy
  let angleExtent = Math.acos(p2 / n2) * (ux * vy - uy * vx < 0 ? -1 : 1)

  if (sweepFlag === 0 && angleExtent > 0) {
    angleExtent -= 2 * Math.PI
  } else if (sweepFlag === 1 && angleExtent < 0) {
    angleExtent += 2 * Math.PI
  }

  // 生成弧上的点
  const points = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const angle = angleStart + angleExtent * t

    const x = rx * Math.cos(angle)
    const y = ry * Math.sin(angle)

    // 应用旋转和平移
    const finalX = cosXAxisRotation * x - sinXAxisRotation * y + cx
    const finalY = sinXAxisRotation * x + cosXAxisRotation * y + cy

    points.push({ x: finalX, y: finalY })
  }

  return points
}

/**
 * 矩形转换为 Clipper2 路径（带缩放）
 */
function rectangleToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  console.log('🔧 转换矩形:', shape)

  // 优先使用pathData，如果存在
  if (shape.pathData) {
    console.log('🔧 矩形有pathData，使用pathData转换')
    return pathDataToClipperPaths(shape, scale)
  }

  // 几何矩形转换
  const width = shape.width || 0
  const height = shape.height || 0

  console.log(`🔧 矩形尺寸: ${width} x ${height}`)

  // 创建原始矩形顶点（相对于原点）
  const originalPoints: Point2D[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ]

  // 应用变换（如果有）
  const transformedPoints = applyShapeTransform(originalPoints, shape)

  // 应用缩放因子并转换为整数
  const points = transformedPoints.map(point => ({
    x: Math.round(point.x * scale),
    y: Math.round(point.y * scale),
  }))

  console.log('🔧 矩形转换完成，点数:', points.length)

  return {
    paths: [{ points }],
  }
}

/**
 * 圆形转换为 Clipper2 路径（带缩放）
 */
function circleToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  console.log('🔄 circleToClipperPaths函数转换前shape:', shape)
  console.log('🔧 转换圆形到Clipper路径:', shape)

  // 检查是否有pathData，如果有，优先使用pathData解析
  if (shape.pathData) {
    console.log('🔧 使用pathData转换圆形:', shape.pathData)
    try {
      const pathResult = pathDataToClipperPaths(shape, scale)
      console.log('✅ pathData转换成功，返回路径数:', pathResult.paths.length)
      return pathResult
    } catch (error) {
      console.warn('⚠️ pathData转换失败，回退到几何转换:', error)
    }
  }

  // 几何圆形转换
  console.log('🔧 使用几何方式转换圆形')

  // 计算半径 - 支持椭圆
  let radiusX = shape.radiusX || (shape.width || 0) / 2
  let radiusY = shape.radiusY || (shape.height || 0) / 2

  // 如果有radius字段，使用它作为圆形半径
  if (typeof shape.radius === 'number' && shape.radius > 0) {
    radiusX = radiusY = shape.radius
  }

  console.log(`🔧 圆形半径: radiusX=${radiusX}, radiusY=${radiusY}`)

  // 生成圆形/椭圆的原始点（相对于中心点）
  const originalPoints: Point2D[] = []
  const segments = 32
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * 2 * Math.PI
    const x = radiusX * Math.cos(angle)
    const y = radiusY * Math.sin(angle)
    originalPoints.push({ x, y })
  }

  console.log(`🔧 生成了 ${originalPoints.length} 个原始点`)

  // 应用变换（如果有）
  const transformedPoints = applyShapeTransform(originalPoints, shape)

  console.log(`🔧 变换后点数: ${transformedPoints.length}`)

  // 应用缩放因子并转换为整数
  const points = transformedPoints.map(point => ({
    x: Math.round(point.x * scale),
    y: Math.round(point.y * scale),
  }))

  console.log(`🔧 最终Clipper点数: ${points.length}`)

  const result = {
    paths: [{ points }],
  }
  console.log('✅ circleToClipperPaths函数转换后result:', result)
  return result
}

/**
 * 将 Clipper2 路径转换回 ShapeObject（带反缩放）
 */
/**
 * 将 Clipper2 路径转换回 ShapeObject（带反缩放）
 */
export function clipperPathsToShape(
  clipperPaths: ClipperPaths,
  scale: number = 1000,
  refShape?: ShapeObject,
  isSimplificationEnabledParam?: boolean,
  simplificationToleranceParam?: number
): ShapeObject {
  console.log('🔄 clipperPathsToShape函数转换前clipperPaths:', clipperPaths)
  console.log('🔄 开始转换 Clipper2 路径回 ShapeObject:', clipperPaths, '缩放因子:', scale)
  console.log(
    '🔍 isSimplificationEnabled:',
    isSimplificationEnabled.value,
    'param:',
    isSimplificationEnabledParam
  )
  console.log(
    '🔍 simplificationTolerance:',
    simplificationTolerance.value,
    'param:',
    simplificationToleranceParam
  )

  if (clipperPaths.paths.length === 0) {
    console.log('⚠️ 没有路径，返回空图形')
    return createEmptyShape()
  }

  // 过滤掉异常坐标的路径
  const validPaths = clipperPaths.paths.filter(path => {
    return path.points.every(point => {
      const isValid =
        !isNaN(point.x) &&
        !isNaN(point.y) &&
        isFinite(point.x) &&
        isFinite(point.y) &&
        Math.abs(point.x) < 2 ** 53 &&
        Math.abs(point.y) < 2 ** 53
      if (!isValid) {
        console.warn('⚠️ 过滤掉异常坐标点:', point)
      }
      return isValid
    })
  })

  if (validPaths.length === 0) {
    console.log('⚠️ 没有有效的路径，返回空图形')
    return createEmptyShape()
  }

  // 使用参数或 uiState 的值
  const simplifyEnabled = isSimplificationEnabledParam ?? isSimplificationEnabled.value
  const tolerance = Math.min(
    Math.max(simplificationToleranceParam ?? simplificationTolerance.value, 0),
    10
  ) // 限制在 0-10

  // 合并所有路径的点，并根据需要进行路径简化
  const allUnscaledPoints: Array<{ x: number; y: number }> = []
  const processedPaths = validPaths.map((path, pathIndex) => {
    console.log(
      `🔍 处理路径 ${pathIndex + 1}/${validPaths.length}，包含 ${path.points.length} 个点`
    )

    // 反缩放：将整数坐标转换回浮点数
    let points = path.points.map(point => ({
      x: point.x / scale,
      y: point.y / scale,
    }))

    console.log(`🔍 反缩放后点数: ${points.length}`)

    // 如果启用路径简化，减少点的数量
    if (simplifyEnabled && points.length > 4) {
      // 动态容差：1% of bounding box
      const pathLength = Math.max(
        Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x)),
        Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y))
      )
      const dynamicTolerance = Math.max(1, pathLength * 0.01) // 至少 1
      const finalTolerance = Math.min(Math.max(tolerance, 0), Math.min(10, dynamicTolerance)) // 限制 0-10
      console.log(`🔧 路径简化启用，公差: ${finalTolerance}, 原始点数: ${points.length}`)
      points = simplifyRDP(points, finalTolerance)
      console.log(`🔧 简化后点数: ${points.length}`)
    }

    allUnscaledPoints.push(...points)
    return { points }
  })

  console.log('🔍 合并后的总点数:', allUnscaledPoints.length)
  console.log('🔍 反缩放后的前几个点:', allUnscaledPoints.slice(0, 5))

  if (allUnscaledPoints.length === 0) {
    console.log('⚠️ 没有有效的点，返回空图形')
    return createEmptyShape()
  }

  // 计算边界框
  const minX = Math.min(...allUnscaledPoints.map(p => p.x))
  const maxX = Math.max(...allUnscaledPoints.map(p => p.x))
  const minY = Math.min(...allUnscaledPoints.map(p => p.y))
  const maxY = Math.max(...allUnscaledPoints.map(p => p.y))

  // 生成 SVG pathData（合并所有路径）
  let pathData = ''
  processedPaths.forEach((path, pathIndex) => {
    for (let i = 0; i < path.points.length; i++) {
      const point = path.points[i]
      if (i === 0) {
        pathData += `M ${point.x} ${point.y}`
      } else {
        pathData += ` L ${point.x} ${point.y}`
      }
    }
    if (path.points.length > 0) {
      pathData += ' Z'
    }
    if (pathIndex < processedPaths.length - 1) {
      pathData += ' '
    }
  })

  // 检查是否为圆形（放宽点数要求）
  let isCircle = false
  let centerX = 0,
    centerY = 0,
    radius = 0
  if (processedPaths.length === 1 && processedPaths[0].points.length >= 10) {
    const xs = processedPaths[0].points.map(p => p.x)
    const ys = processedPaths[0].points.map(p => p.y)
    centerX = xs.reduce((a, b) => a + b, 0) / xs.length
    centerY = ys.reduce((a, b) => a + b, 0) / ys.length
    radius =
      processedPaths[0].points.reduce(
        (sum, p) => sum + Math.hypot(p.x - centerX, p.y - centerY),
        0
      ) / xs.length
    const maxDev = Math.max(
      ...processedPaths[0].points.map(p =>
        Math.abs(Math.hypot(p.x - centerX, p.y - centerY) - radius)
      )
    )
    if (maxDev < 1e-3) isCircle = true
  }

  const result = {
    id: `result_${Date.now()}`,
    type: (isCircle ? 'circle' : 'path') as ShapeObject['type'],
    x: isCircle ? centerX : minX,
    y: isCircle ? centerY : minY,
    width: isCircle ? undefined : maxX - minX,
    height: isCircle ? undefined : maxY - minY,
    radius: isCircle ? radius : 0,
    radiusX: 0,
    radiusY: 0,
    pathData: pathData,
    rotation: refShape?.rotation || 0,
    scaleX: refShape?.scaleX || 1,
    scaleY: refShape?.scaleY || 1,
    selected: false,
  } as ShapeObject

  console.log('✅ clipperPathsToShape函数转换后result:', result)
  console.log('✅ 转换完成:', result)
  console.log('📐 生成的 pathData:', pathData)
  return result
}

// Ramer-Douglas-Peucker 算法实现
function simplifyRDP(
  points: Array<{ x: number; y: number }>,
  epsilon: number
): Array<{ x: number; y: number }> {
  if (points.length <= 2) return points

  // 计算点到线段的最大距离
  function perpendicularDistance(
    point: { x: number; y: number },
    start: { x: number; y: number },
    end: { x: number; y: number }
  ): number {
    const dx = end.x - start.x
    const dy = end.y - start.y
    const len = Math.sqrt(dx * dx + dy * dy)
    if (len < 1e-6) return Math.hypot(point.x - start.x, point.y - start.y)
    const t = Math.max(
      0,
      Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (len * len))
    )
    const projX = start.x + t * dx
    const projY = start.y + t * dy
    return Math.hypot(point.x - projX, point.y - projY)
  }

  // 递归简化
  function simplifyRDPRecursive(
    startIndex: number,
    endIndex: number,
    points: Array<{ x: number; y: number }>,
    epsilon: number
  ): Array<{ x: number; y: number }> {
    let maxDistance = 0
    let maxIndex = 0

    for (let i = startIndex + 1; i < endIndex; i++) {
      const distance = perpendicularDistance(points[i], points[startIndex], points[endIndex])
      if (distance > maxDistance) {
        maxDistance = distance
        maxIndex = i
      }
    }

    if (maxDistance > epsilon) {
      const left = simplifyRDPRecursive(startIndex, maxIndex, points, epsilon)
      const right = simplifyRDPRecursive(maxIndex, endIndex, points, epsilon)
      return left.slice(0, -1).concat(right)
    } else {
      return [points[startIndex], points[endIndex]]
    }
  }

  return simplifyRDPRecursive(0, points.length - 1, points, epsilon)
}

function createEmptyShape(): ShapeObject {
  return {
    id: `result_${Date.now()}`,
    type: 'path',
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    radius: 0,
    radiusX: 0,
    radiusY: 0,
    pathData: '',
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    selected: false,
  }
}
