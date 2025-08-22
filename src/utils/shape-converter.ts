import { ShapeObject } from '@/types'

// Clipper2 路径格式
export interface ClipperPath {
  points: Array<{ x: number; y: number }>
}

export interface ClipperPaths {
  paths: ClipperPath[]
}

/**
 * 将 ShapeObject 转换为 Clipper2 格式
 */
export function shapeToClipperPaths(shape: ShapeObject): ClipperPaths {
  console.log('🔄 开始转换图形:', shape)

  let result: ClipperPaths
  switch (shape.type) {
    case 'rect':
      result = rectangleToClipperPaths(shape)
      break
    case 'circle':
      result = circleToClipperPaths(shape)
      break
    default:
      // 默认转换为矩形
      result = rectangleToClipperPaths(shape)
  }

  console.log('✅ 转换完成:', result)
  return result
}

/**
 * 矩形转换为 Clipper2 路径
 */
function rectangleToClipperPaths(shape: ShapeObject): ClipperPaths {
  const width = shape.width || 0
  const height = shape.height || 0

  const points = [
    { x: shape.x, y: shape.y },
    { x: shape.x + width, y: shape.y },
    { x: shape.x + width, y: shape.y + height },
    { x: shape.x, y: shape.y + height },
  ]

  return {
    paths: [{ points }],
  }
}

/**
 * 圆形转换为 Clipper2 路径
 */
function circleToClipperPaths(shape: ShapeObject): ClipperPaths {
  const centerX = shape.x + (shape.width || 0) / 2
  const centerY = shape.y + (shape.height || 0) / 2
  const radius = Math.min((shape.width || 0) / 2, (shape.height || 0) / 2)

  // 生成圆形的近似多边形（32个点）
  const points = []
  const segments = 32
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * 2 * Math.PI
    const x = centerX + radius * Math.cos(angle)
    const y = centerY + radius * Math.sin(angle)
    points.push({ x, y })
  }

  return {
    paths: [{ points }],
  }
}

/**
 * 将 Clipper2 路径转换回 ShapeObject
 */
export function clipperPathsToShape(clipperPaths: ClipperPaths): ShapeObject {
  console.log('🔄 开始转换 Clipper2 路径回 ShapeObject:', clipperPaths)

  if (clipperPaths.paths.length === 0) {
    console.log('⚠️ 没有路径，返回空图形')
    return createEmptyShape()
  }

  const path = clipperPaths.paths[0]
  const points = path.points

  if (points.length === 0) {
    console.log('⚠️ 路径中没有点，返回空图形')
    return createEmptyShape()
  }

  // 计算边界框
  const minX = Math.min(...points.map(p => p.x))
  const maxX = Math.max(...points.map(p => p.x))
  const minY = Math.min(...points.map(p => p.y))
  const maxY = Math.max(...points.map(p => p.y))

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
    pathData: '',
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    selected: false,
  }

  console.log('✅ 转换完成:', result)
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
