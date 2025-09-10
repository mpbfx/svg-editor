import { ShapeObject, BooleanOpType } from '@/types'
import PrecisionBooleanUtils from '@/utils/boolean-ops/precisionBooleanUtils'
import { executeBooleanOp, FillRule, executeBatchBooleanOp } from '@/utils/clipper-wasm-loader'
import { shapeToClipperPaths, clipperPathsToShape } from '@/utils/shape-converter'

// 动态导入 polygon-clipping 用于对比测试
let polygonClipping: any = null
async function getPolygonClipping() {
  if (!polygonClipping) {
    try {
      console.log('🔄 尝试导入 polygon-clipping...')
      polygonClipping = await import('polygon-clipping')
      console.log('✅ polygon-clipping 导入成功:', Object.keys(polygonClipping))
    } catch (error) {
      console.warn('⚠️ polygon-clipping 导入失败:', error)
      return null
    }
  }
  return polygonClipping
}

// polygon-clipping 对比测试
async function testPolygonClippingUnion(Apaths: any[], Bpaths: any[], scale: number) {
  try {
    console.log('🔄 开始 polygon-clipping 对比测试...')
    const pc = await getPolygonClipping()
    if (!pc) {
      console.warn('⚠️ polygon-clipping 不可用')
      return null
    }

    // 反缩放回原始坐标
    const a = Apaths.map(p => p.points.map((pt: any) => [pt.x / scale, pt.y / scale]))
    const b = Bpaths.map(p => p.points.map((pt: any) => [pt.x / scale, pt.y / scale]))

    console.log('🔍 polygon-clipping 输入 A:', a)
    console.log('🔍 polygon-clipping 输入 B:', b)

    // 使用正确的导入方式
    const res = pc.default.union(a, b)
    console.log('🔍 polygon-clipping 结果:', res)
    console.log('🔍 polygon-clipping 返回区域数:', res.length)

    return res
  } catch (error) {
    console.warn('⚠️ polygon-clipping 测试失败:', error)
    return null
  }
}

// 定义 BooleanResult 接口
interface BooleanResult {
  success: boolean
  pathData: string
  operationType: BooleanOpType
  inputShapes: ShapeObject[]
  timestamp: number
  complexityScore?: number
  timeout?: boolean
  cacheHit?: boolean
  error?: string
}

// 从Canvas extractShapeInfo方法提取的形状信息类型
interface ExtractedShapeInfo {
  id: string
  type: string
  x: number
  y: number
  width: number
  height: number
  radius: number
  radiusX: number
  radiusY: number
  rotation: number
  scaleX: number
  scaleY: number
  pathData?: string
}

// 将 ShapeObject 转换为 JSON 格式
function shapeToJSON(shape: ShapeObject, scale: number): string {
  console.log('🔄 shapeToJSON函数转换前shape:', shape)
  const clipperPaths = shapeToClipperPaths(shape, scale)
  const result = JSON.stringify(clipperPaths)
  console.log('✅ shapeToJSON函数转换后result:', result)
  return result
}

// 路径预处理：网格量化和清理
function snapAndCleanPaths(paths: any[], scale: number) {
  const eps = 0.5 / scale // in float coords
  function snap(pt: any) {
    return {
      x: Math.round(pt.x * scale) / scale,
      y: Math.round(pt.y * scale) / scale,
    }
  }
  return paths
    .map(p => {
      const snapped = p.points.map(snap)
      // remove consecutive duplicates
      const clean = []
      for (let i = 0; i < snapped.length; i++) {
        const cur = snapped[i]
        const prev = clean[clean.length - 1]
        if (!prev || Math.hypot(prev.x - cur.x, prev.y - cur.y) > eps) clean.push(cur)
      }
      if (clean.length >= 1) {
        const f = clean[0],
          l = clean[clean.length - 1]
        if (Math.hypot(f.x - l.x, f.y - l.y) > eps) clean.push({ ...f })
      }
      return { points: clean }
    })
    .filter(p => p.points.length >= 3)
}

// 分析路径的几何质量
function analyzePaths(paths: any[]) {
  const info = paths.map((p, idx) => {
    const first = p.points[0]
    const last = p.points[p.points.length - 1]
    const closed = first.x === last.x && first.y === last.y
    const bbox = p.points.reduce(
      (b: any, pt: any) => {
        b.minX = Math.min(b.minX, pt.x)
        b.maxX = Math.max(b.maxX, pt.x)
        b.minY = Math.min(b.minY, pt.y)
        b.maxY = Math.max(b.maxY, pt.y)
        return b
      },
      { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
    )
    return { idx, closed, nPoints: p.points.length, bbox }
  })
  console.log('🔎 analyzePaths:', info)
  return info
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

  // 使用更合理的缩放因子计算
  // 如果坐标很小（< 1000），使用固定缩放因子 1000
  // 如果坐标较大，动态计算但限制在合理范围内
  let SCALE = 1000 // 默认缩放因子

  if (maxCoord > 1000) {
    // 对于大坐标，确保缩放后不超过 2^53
    SCALE = Math.min(10000, Math.floor(2 ** 53 / maxCoord / 2))
  }

  console.log('🔍 计算出的安全缩放因子:', SCALE)
  return SCALE
}

/**
 * 执行精确的布尔运算（优先使用 WASM）
 * @param shape1 第一个图形（从Canvas提取的图形信息）
 * @param shape2 第二个图形（从Canvas提取的图形信息）
 * @param opType 布尔运算类型
 * @returns 布尔运算结果
 */
export async function performPrecisionBooleanOperation(
  shape1: ExtractedShapeInfo,
  shape2: ExtractedShapeInfo,
  opType: BooleanOpType
): Promise<BooleanResult> {
  console.log('🔧 执行精确布尔运算:', { shape1, shape2, opType })

  // 转换为 ShapeObject
  const shapeObj1: ShapeObject = {
    id: shape1.id,
    type: (shape1.type as ShapeObject['type']) || 'rect',
    x: shape1.x,
    y: shape1.y,
    width: shape1.width,
    height: shape1.height,
    radius: shape1.radius,
    radiusX: shape1.radiusX,
    radiusY: shape1.radiusY,
    pathData: shape1.pathData,
    rotation: shape1.rotation,
    scaleX: shape1.scaleX,
    scaleY: shape1.scaleY,
    selected: false,
  }

  const shapeObj2: ShapeObject = {
    id: shape2.id,
    type: (shape2.type as ShapeObject['type']) || 'rect',
    x: shape2.x,
    y: shape2.y,
    width: shape2.width,
    height: shape2.height,
    radius: shape2.radius,
    radiusX: shape2.radiusX,
    radiusY: shape2.radiusY,
    pathData: shape2.pathData,
    rotation: shape2.rotation,
    scaleX: shape2.scaleX,
    scaleY: shape2.scaleY,
    selected: false,
  }

  console.log('🔧 转换后的图形对象:')
  console.log('📊 图形1:', shapeObj1)
  console.log('📊 图形2:', shapeObj2)

  // 计算安全的缩放因子
  const scale = calculateSafeScale([shapeObj1, shapeObj2])
  console.log('🔧 使用缩放因子:', scale)

  // 尝试使用 WASM 版本（优先）
  try {
    const jsonA = shapeToJSON(shapeObj1, scale)
    const jsonB = shapeToJSON(shapeObj2, scale)

    console.log('🚀 尝试使用 WASM 版本执行布尔运算')
    console.log('📤 输入图形 A:', shapeObj1)
    console.log('📤 输入图形 B:', shapeObj2)
    console.log('📤 转换后的 JSON A:', jsonA)
    console.log('📤 转换后的 JSON B:', jsonB)
    console.log('📤 操作类型:', opType)

    // 步骤 1：分析输入路径质量
    const parsedA = JSON.parse(jsonA)
    const parsedB = JSON.parse(jsonB)
    console.log('🔍 分析输入路径 A:')
    analyzePaths(parsedA.paths)
    console.log('🔍 分析输入路径 B:')
    analyzePaths(parsedB.paths)

    // 步骤 2：预处理路径（snap + clean）
    console.log('🔧 预处理路径...')
    const cleanedA = snapAndCleanPaths(parsedA.paths, scale)
    const cleanedB = snapAndCleanPaths(parsedB.paths, scale)
    console.log('🔧 清理后的路径 A:', cleanedA)
    console.log('🔧 清理后的路径 B:', cleanedB)

    // 重新生成 JSON
    const cleanedJsonA = JSON.stringify({ paths: cleanedA })
    const cleanedJsonB = JSON.stringify({ paths: cleanedB })

    // 步骤 3：测试不同的填充规则
    const fillRules = [FillRule.EvenOdd, FillRule.NonZero]
    let wasmResult = null

    for (const fillRule of fillRules) {
      console.log(`🔧 测试填充规则: ${fillRule === FillRule.EvenOdd ? 'EvenOdd' : 'NonZero'}`)
      try {
        wasmResult = await executeBooleanOp(cleanedJsonA, cleanedJsonB, opType, fillRule)
        const parsedResult = JSON.parse(wasmResult)
        console.log(
          `📊 填充规则 ${fillRule === FillRule.EvenOdd ? 'EvenOdd' : 'NonZero'} 返回 ${
            parsedResult.paths.length
          } 条路径`
        )

        // 如果返回 1 条路径，说明成功了
        if (parsedResult.paths.length === 1) {
          console.log('✅ 找到正确的填充规则！')
          break
        }
      } catch (error) {
        console.warn(`⚠️ 填充规则 ${fillRule} 失败:`, error)
      }
    }

    if (!wasmResult) {
      throw new Error('所有填充规则都失败了')
    }

    // 解析 WASM 结果
    const parsedResult = JSON.parse(wasmResult)
    console.log('📥 WASM 返回的原始结果:', wasmResult)
    console.log('📥 解析后的结果:', parsedResult)

    // 步骤 4：对比 polygon-clipping 结果
    console.log('🔍 对比 polygon-clipping 结果...')
    const pcResult = await testPolygonClippingUnion(parsedA.paths, parsedB.paths, scale)

    if (pcResult) {
      console.log(
        `🔍 对比结果: WASM 返回 ${parsedResult.paths.length} 条路径，polygon-clipping 返回 ${pcResult.length} 个区域`
      )
      if (parsedResult.paths.length !== pcResult.length) {
        console.warn('⚠️ 结果不一致！可能需要进一步优化')
      } else {
        console.log('✅ 结果一致！WASM 工作正常')
      }
    }

    // 检查是否有错误
    if (parsedResult.error) {
      throw new Error(`WASM 错误: ${parsedResult.error}`)
    }

    // 验证坐标值
    if (parsedResult.paths && parsedResult.paths.length > 0) {
      const firstPath = parsedResult.paths[0]
      if (firstPath.points && firstPath.points.length > 0) {
        const firstPoint = firstPath.points[0]
        console.log('🔍 第一个点的坐标:', firstPoint)
        console.log('🔍 所有路径数量:', parsedResult.paths.length)
        console.log('🔍 第一个路径的点数:', firstPath.points.length)

        // 检查坐标值是否合理（考虑缩放后的范围）
        const maxExpectedCoord = 2 ** 53
        if (
          Math.abs(firstPoint.x) > maxExpectedCoord ||
          Math.abs(firstPoint.y) > maxExpectedCoord
        ) {
          console.warn('⚠️ 坐标值异常大，WASM 精度问题，回退到 Worker 系统')
          throw new Error('WASM 坐标精度问题')
        }
      }
    }

    // 将结果转换回 ShapeObject 格式（使用相同的缩放因子）
    const resultShape = clipperPathsToShape(parsedResult, scale)
    console.log('📥 转换回 ShapeObject:', resultShape)

    // 将 ShapeObject 转换为 BooleanResult 格式
    const booleanResult: BooleanResult = {
      success: true,
      pathData: resultShape.pathData || '',
      operationType: opType,
      inputShapes: [shapeObj1, shapeObj2],
      timestamp: Date.now(),
      complexityScore: 1.0, // 简单估算
      timeout: false,
      cacheHit: false,
    }

    console.log('📥 转换为 BooleanResult:', booleanResult)
    return booleanResult
  } catch (error) {
    console.warn('⚠️ WASM 版本失败，回退到 JavaScript 版本:', error)

    // 回退到 JavaScript 版本（原有逻辑）
    const result = await PrecisionBooleanUtils.performPrecisionBooleanOperation(
      shapeObj1,
      shapeObj2,
      opType
    )

    console.log('✅ JavaScript 布尔运算完成:', result)
    // Need to convert result to BooleanResult format if PrecisionBooleanUtils returns a different type
    // Assuming PrecisionBooleanUtils.performPrecisionBooleanOperation already returns BooleanResult or compatible
    return result as BooleanResult // Cast for now, assuming compatibility
  }
}

/**
 * 执行批量的精确布尔运算
 * @param shapes 一组图形（从Canvas提取的图形信息数组）
 * @param opType 布尔运算类型
 * @returns 布尔运算结果
 */
export async function performBatchBooleanOperation(
  shapes: ExtractedShapeInfo[],
  opType: BooleanOpType
): Promise<BooleanResult> {
  console.log(`🔧 执行批量布尔运算: ${opType} on ${shapes.length} shapes`)
  const shapeObjects: ShapeObject[] = shapes.map(shape => ({
    id: shape.id,
    type: (shape.type as ShapeObject['type']) || 'rect',
    x: shape.x,
    y: shape.y,
    width: shape.width || 0,
    height: shape.height || 0,
    radius: shape.radius || 0,
    radiusX: shape.radiusX || 0,
    radiusY: shape.radiusY || 0,
    pathData: shape.pathData || '',
    rotation: shape.rotation || 0,
    scaleX: shape.scaleX || 1,
    scaleY: shape.scaleY || 1,
    selected: false,
  }))
  // 调试箭头图形
  shapeObjects.forEach(shape => {
    if (shape.type === 'arrow') {
      console.log('🔍 箭头图形输入:', {
        id: shape.id,
        x: shape.x,
        y: shape.y,
        width: shape.width,
        height: shape.height,
      })
    }
  })

  const scale = calculateSafeScale(shapeObjects)
  console.log('🔧 使用缩放因子:', scale)

  try {
    const jsonPaths = shapeObjects.map(shape => {
      const json = shapeToJSON(shape, scale)
      const parsed = JSON.parse(json)
      const cleaned = snapAndCleanPaths(parsed.paths, scale)
      if (shape.type === 'arrow') {
        console.log('🔍 箭头图形清理后路径:', cleaned)
      }
      return JSON.stringify({ paths: cleaned })
    })

    const fillRules = [FillRule.EvenOdd, FillRule.NonZero, FillRule.Positive, FillRule.Negative]
    let wasmResult = null
    for (const fillRule of fillRules) {
      console.log(`🔧 测试填充规则: ${fillRule}`)
      try {
        wasmResult = await executeBatchBooleanOp(jsonPaths, opType, fillRule)
        const parsedResult = JSON.parse(wasmResult)
        console.log(`📊 填充规则 ${fillRule} 返回 ${parsedResult.paths.length} 条路径`)
        if (parsedResult.paths.length >= 1) {
          console.log('✅ 找到正确的填充规则！')
          break
        }
      } catch (error) {
        console.warn(`⚠️ 填充规则 ${fillRule} 失败:`, error)
      }
    }

    if (!wasmResult) {
      throw new Error('所有填充规则都失败了')
    }

    const parsedResult = JSON.parse(wasmResult)
    console.log('📥 WASM 返回的原始结果:', parsedResult)

    // 优先使用箭头图形作为参考
    const refShape = shapeObjects.find(s => s.type === 'arrow') || shapeObjects[0]
    const resultShape = clipperPathsToShape({ paths: parsedResult.paths }, scale, refShape)
    console.log('📥 转换回 ShapeObject:', resultShape)

    if (shapeObjects.some(s => s.type === 'arrow')) {
      console.log('🔍 箭头图形结果位置:', { x: resultShape.x, y: resultShape.y })
    }
    const booleanResult: BooleanResult = {
      success: true,
      pathData: resultShape.pathData || '',
      operationType: opType,
      inputShapes: shapeObjects,
      timestamp: Date.now(),
      complexityScore: shapes.length,
      timeout: false,
      cacheHit: false,
    }

    console.log('📥 转换为 BooleanResult:', booleanResult)
    console.log('🔍 结果 pathData:', booleanResult.pathData)
    return booleanResult
  } catch (error) {
    console.warn('⚠️ WASM 批量版本失败，回退到 JavaScript 版本:', error)
    const result = PrecisionBooleanUtils.performBatchBooleanOperation(shapeObjects, opType)
    console.log('✅ JavaScript 批量布尔运算完成:', result)
    return result as BooleanResult
  }
}
