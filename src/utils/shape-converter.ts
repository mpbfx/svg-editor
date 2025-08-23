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

  let result: ClipperPaths = { paths: [] }
  switch (shape.type) {
    case 'rect':
      result = rectangleToClipperPaths(shape, scale)
      break
    case 'circle':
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

  console.log('✅ 转换完成:', result)
  return result
}

// 椭圆转多边形
function ellipseToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  const centerX = shape.x
  const centerY = shape.y
  const rx = shape.radiusX || (shape.width || 0) / 2
  const ry = shape.radiusY || (shape.height || 0) / 2
  const segments = 32
  const points = []
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * 2 * Math.PI
    const x = centerX + rx * Math.cos(angle)
    const y = centerY + ry * Math.sin(angle)
    points.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
  }
  return { paths: [{ points }] }
}

// 多边形（点集）
function polygonToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  if (!shape.points || shape.points.length < 6) return { paths: [] }
  const points = []
  for (let i = 0; i < shape.points.length; i += 2) {
    points.push({ x: Math.round(shape.points[i] * scale), y: Math.round(shape.points[i + 1] * scale) })
  }
  // 闭合
  if (points.length > 0 && (points[0].x !== points[points.length - 1].x || points[0].y !== points[points.length - 1].y)) {
    points.push({ ...points[0] })
  }
  return { paths: [{ points }] }
}

// 正多边形（如三角形、五边形、六边形）
function regularPolygonToClipperPaths(shape: ShapeObject, scale: number, sides: number): ClipperPaths {
  const cx = shape.x
  const cy = shape.y
  const r = Math.min(shape.width || 0, shape.height || 0) / 2
  const points = []
  for (let i = 0; i < sides; i++) {
    const angle = (i * 2 * Math.PI) / sides - Math.PI / 2
    const x = cx + r * Math.cos(angle)
    const y = cy + r * Math.sin(angle)
    points.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
  }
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
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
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
  if (points.length > 0 && (points[0].x !== points[points.length - 1].x || points[0].y !== points[points.length - 1].y)) {
    points.push({ ...points[0] })
  }
  return { paths: [{ points }] }
}

// 菱形
function diamondToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  // 与 precisionBooleanUtils.ts 保持一致，支持旋转、缩放、中心点、边界自适应
  const boundingWidth = shape.width || 0;
  const boundingHeight = shape.height || 0;
  const centerX = shape.x || 0;
  const centerY = shape.y || 0;
  const rotation = shape.rotation || 0;
  const scaleX = shape.scaleX || 1;
  const scaleY = shape.scaleY || 1;
  // 旋转角度（弧度）
  const rotationRad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);
  const absCos = Math.abs(cos);
  const absSin = Math.abs(sin);
  let diagonalX, diagonalY;
  if (absCos > 1e-10 && absSin > 1e-10) {
    // 解方程组求完整对角线长度D1和D2
    const det = absCos * absCos - absSin * absSin;
    if (Math.abs(det) > 1e-10) {
      const D1 = (boundingWidth * absCos - boundingHeight * absSin) / det;
      const D2 = (boundingHeight * absCos - boundingWidth * absSin) / det;
      diagonalX = Math.abs(D1) / 2;
      diagonalY = Math.abs(D2) / 2;
    }
  }
  if (diagonalX === undefined || diagonalY === undefined) {
    if (Math.abs(sin) < 1e-10) {
      diagonalX = boundingWidth / 2;
      diagonalY = boundingHeight / 2;
    } else if (Math.abs(cos) < 1e-10) {
      diagonalX = boundingHeight / 2;
      diagonalY = boundingWidth / 2;
    } else {
      const avgBounding = (boundingWidth + boundingHeight) / 2;
      const D = avgBounding / (absCos + absSin);
      diagonalX = D / 2;
      diagonalY = D / 2;
    }
  }
  // 生成原始菱形顶点（以原点为中心）
  const baseVertices = [
    [0, -diagonalY],
    [diagonalX, 0],
    [0, diagonalY],
    [-diagonalX, 0],
  ];
  // 应用缩放、旋转、平移
  const points = baseVertices.map(([x, y]) => {
    // 支持缩放
    const sx = x * scaleX;
    const sy = y * scaleY;
    // 旋转
    const rx = sx * cos - sy * sin;
    const ry = sx * sin + sy * cos;
    // 平移到中心点
    return {
      x: Math.round((centerX + rx) * scale),
      y: Math.round((centerY + ry) * scale),
    };
  });
  // 闭合
  if (points.length > 0 && (points[0].x !== points[points.length - 1].x || points[0].y !== points[points.length - 1].y)) {
    points.push({ ...points[0] });
  }
  return { paths: [{ points }] };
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

// 路径 pathData 转多边形（简单近似，仅支持 M/L/Z）
function pathDataToClipperPaths(shape: ShapeObject, scale: number): ClipperPaths {
  if (!shape.pathData) return { paths: [] }
  // 只解析 M/L/Z 命令
  const cmds = shape.pathData.match(/[MLZmlz][^MLZmlz]*/g)
  if (!cmds) return { paths: [] }
  let x = 0, y = 0, startX = 0, startY = 0
  const points = []
  for (const cmd of cmds) {
    const type = cmd[0]
    const nums = cmd.slice(1).trim().split(/[ ,]+/).map(Number).filter(n => !isNaN(n))
    if (type === 'M' || type === 'm') {
      x = (type === 'M' ? nums[0] : x + nums[0])
      y = (type === 'M' ? nums[1] : y + nums[1])
      startX = x; startY = y
      points.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
    } else if (type === 'L' || type === 'l') {
      x = (type === 'L' ? nums[0] : x + nums[0])
      y = (type === 'L' ? nums[1] : y + nums[1])
      points.push({ x: Math.round(x * scale), y: Math.round(y * scale) })
    } else if (type === 'Z' || type === 'z') {
      points.push({ x: Math.round(startX * scale), y: Math.round(startY * scale) })
    }
  }
  return { paths: [{ points }] }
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
  // 修正：x/y 直接为圆心
  const centerX = shape.x
  const centerY = shape.y
  // 优先 radius 字段，否则 width/height 推断
  let radius = shape.radius
  if (typeof radius !== 'number' || radius <= 0) {
    radius = Math.min((shape.width || 0) / 2, (shape.height || 0) / 2)
  }
  // 应用缩放因子
  const scaledCenterX = Math.round(centerX * scale)
  const scaledCenterY = Math.round(centerY * scale)
  const scaledRadius = Math.round((radius || 0) * scale)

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

  // 检查是否为圆形（点数=33，且全部等距）
  let isCircle = false
  let centerX = 0, centerY = 0, radius = 0
  if (validPaths.length === 1 && validPaths[0].points.length === 33) {
    // 取所有点的平均值为圆心
    const xs = validPaths[0].points.map(p => p.x / scale)
    const ys = validPaths[0].points.map(p => p.y / scale)
    centerX = xs.reduce((a, b) => a + b, 0) / xs.length
    centerY = ys.reduce((a, b) => a + b, 0) / ys.length
    // 半径取所有点到中心的平均距离
    radius = validPaths[0].points.reduce((sum, p) => sum + Math.hypot(p.x / scale - centerX, p.y / scale - centerY), 0) / xs.length
    // 判断所有点到中心距离是否近似相等
    const maxDev = Math.max(...validPaths[0].points.map(p => Math.abs(Math.hypot(p.x / scale - centerX, p.y / scale - centerY) - radius)))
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
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    selected: false,
  } as ShapeObject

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
