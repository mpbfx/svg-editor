import { ShapeObject } from '@/types'

// Clipper2 路径格式
export interface ClipperPath {
  points: Array<{ x: number; y: number }>
}

export interface ClipperPaths {
  paths: ClipperPath[]
}

// 动态计算安全的缩放因子
function calculateSafeScale(shapes: ShapeObject[]): number {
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
 * 将 ShapeObject 转换为 Clipper2 格式
 */
export function shapeToClipperPaths(shape: ShapeObject, scale: number = 1000): ClipperPaths {
  console.log('🔄 开始转换图形:', shape, '缩放因子:', scale)

  let result: ClipperPaths
  switch (shape.type) {
    case 'rect':
      result = rectangleToClipperPaths(shape, scale)
      break
    case 'circle':
      result = circleToClipperPaths(shape, scale)
      break
    default:
      // 默认转换为矩形
      result = rectangleToClipperPaths(shape, scale)
  }

  console.log('✅ 转换完成:', result)
  return result
}

/**
 * 矩形转换为 Clipper2 路径（带缩放）
 */
function rectangleToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  const width = shape.width || 0
  const height = shape.height || 0

  // 应用缩放因子
  const scaledX = Math.round(shape.x * scale)
  const scaledY = Math.round(shape.y * scale)
  const scaledWidth = Math.round(width * scale)
  const scaledHeight = Math.round(height * scale)

  const points = [
    { x: scaledX, y: scaledY },
    { x: scaledX + scaledWidth, y: scaledY },
    { x: scaledX + scaledWidth, y: scaledY + scaledHeight },
    { x: scaledX, y: scaledY + scaledHeight },
  ]

  return {
    paths: [{ points }],
  }
}

/**
 * 圆形转换为 Clipper2 路径（带缩放）
 */
function circleToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  const centerX = shape.x + (shape.width || 0) / 2
  const centerY = shape.y + (shape.height || 0) / 2
  const radius = Math.min((shape.width || 0) / 2, (shape.height || 0) / 2)

  // 应用缩放因子
  const scaledCenterX = Math.round(centerX * scale)
  const scaledCenterY = Math.round(centerY * scale)
  const scaledRadius = Math.round(radius * scale)

  // 生成圆形的近似多边形（32个点）
  const points = []
  const segments = 32
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * 2 * Math.PI
    const x = scaledCenterX + scaledRadius * Math.cos(angle)
    const y = scaledCenterY + scaledRadius * Math.sin(angle)
    points.push({ x: Math.round(x), y: Math.round(y) })
  }

  return {
    paths: [{ points }],
  }
}

/**
 * 将 Clipper2 路径转换回 ShapeObject（带反缩放）
 */
export function clipperPathsToShape(clipperPaths: ClipperPaths, scale: number = 1000): ShapeObject {
  console.log('🔄 开始转换 Clipper2 路径回 ShapeObject:', clipperPaths, '缩放因子:', scale)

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

  // 合并所有路径的点
  const allUnscaledPoints: Array<{ x: number; y: number }> = []

  validPaths.forEach((path, pathIndex) => {
    console.log(
      `🔍 处理路径 ${pathIndex + 1}/${validPaths.length}，包含 ${path.points.length} 个点`
    )

    // 反缩放：将整数坐标转换回浮点数
    const unscaledPoints = path.points.map(point => ({
      x: point.x / scale,
      y: point.y / scale,
    }))

    allUnscaledPoints.push(...unscaledPoints)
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

  validPaths.forEach((path, pathIndex) => {
    // 每个路径都以 M 开始
    for (let i = 0; i < path.points.length; i++) {
      const point = path.points[i]
      const unscaledX = point.x / scale
      const unscaledY = point.y / scale

      if (i === 0) {
        pathData += `M ${unscaledX} ${unscaledY}`
      } else {
        pathData += ` L ${unscaledX} ${unscaledY}`
      }
    }

    // 每个路径都要闭合
    if (path.points.length > 0) {
      pathData += ' Z'
    }

    // 在路径之间添加空格分隔（除了最后一个路径）
    if (pathIndex < validPaths.length - 1) {
      pathData += ' '
    }
  })

  const result = {
    id: `result_${Date.now()}`,
    type: 'path',
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    radius: 0,
    radiusX: 0,
    radiusY: 0,
    pathData: pathData,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    selected: false,
  }

  console.log('✅ 转换完成:', result)
  console.log('📐 生成的 pathData:', pathData)
  return result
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
