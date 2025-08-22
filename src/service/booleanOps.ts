import { ShapeObject, BooleanOpType } from '@/types'
import PrecisionBooleanUtils from '@/utils/boolean-ops/precisionBooleanUtils'
import {
  executeBooleanOp,
  BooleanOpType as WasmBooleanOpType,
  FillRule,
} from '@/utils/clipper-wasm-loader'
import { shapeToClipperPaths, clipperPathsToShape } from '@/utils/shape-converter'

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
function shapeToJSON(shape: ShapeObject): string {
  const clipperPaths = shapeToClipperPaths(shape)
  return JSON.stringify(clipperPaths)
}

// 将 BooleanOpType 转换为 WASM 的操作类型
function convertOpType(opType: BooleanOpType): WasmBooleanOpType {
  switch (opType) {
    case 'union':
      return WasmBooleanOpType.Union
    case 'intersect':
      return WasmBooleanOpType.Intersection
    case 'subtract':
      return WasmBooleanOpType.Difference
    case 'xor':
      return WasmBooleanOpType.Xor
    default:
      return WasmBooleanOpType.Union
  }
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
) {
  // 模拟计算时间
  await new Promise(resolve => setTimeout(resolve, 300))

  console.log('🔧 执行精确布尔运算:', {
    shape1: {
      type: shape1.type,
      x: shape1.x,
      y: shape1.y,
      rotation: shape1.rotation,
      scaleX: shape1.scaleX,
      scaleY: shape1.scaleY,
    },
    shape2: {
      type: shape2.type,
      x: shape2.x,
      y: shape2.y,
      rotation: shape2.rotation,
      scaleX: shape2.scaleX,
      scaleY: shape2.scaleY,
    },
    opType,
  })

  // 将图形转换为 ShapeObject 格式，保持原始图形类型
  const shapeObj1: ShapeObject = {
    id: shape1.id,
    type: (shape1.type as ShapeObject['type']) || 'rect', // 类型转换
    x: shape1.x,
    y: shape1.y,
    width: shape1.width || 0,
    height: shape1.height || 0,
    radius: shape1.radius || 0,
    radiusX: shape1.radiusX || 0,
    radiusY: shape1.radiusY || 0,
    pathData: shape1.pathData || '',
    rotation: shape1.rotation || 0,
    scaleX: shape1.scaleX || 1,
    scaleY: shape1.scaleY || 1,
    selected: false,
  }

  const shapeObj2: ShapeObject = {
    id: shape2.id,
    type: (shape2.type as ShapeObject['type']) || 'rect', // 类型转换
    x: shape2.x,
    y: shape2.y,
    width: shape2.width || 0,
    height: shape2.height || 0,
    radius: shape2.radius || 0,
    radiusX: shape2.radiusX || 0,
    radiusY: shape2.radiusY || 0,
    pathData: shape2.pathData || '',
    rotation: shape2.rotation || 0,
    scaleX: shape2.scaleX || 1,
    scaleY: shape2.scaleY || 1,
    selected: false,
  }

  console.log('🔧 转换后的图形对象:', { shapeObj1, shapeObj2 })

  // 尝试使用 WASM 版本（优先）
  try {
    const wasmOpType = convertOpType(opType)
    const jsonA = shapeToJSON(shapeObj1)
    const jsonB = shapeToJSON(shapeObj2)

    console.log('🚀 尝试使用 WASM 版本执行布尔运算')
    console.log('📤 输入图形 A:', shapeObj1)
    console.log('📤 输入图形 B:', shapeObj2)
    console.log('📤 转换后的 JSON A:', jsonA)
    console.log('📤 转换后的 JSON B:', jsonB)
    console.log('📤 操作类型:', opType, '-> WASM 类型:', wasmOpType)

    const wasmResult = await executeBooleanOp(jsonA, jsonB, wasmOpType, FillRule.NonZero)

    // 解析 WASM 结果
    const parsedResult = JSON.parse(wasmResult)
    console.log('📥 WASM 返回的原始结果:', wasmResult)
    console.log('📥 解析后的结果:', parsedResult)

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
        if (Math.abs(firstPoint.x) > 10000 || Math.abs(firstPoint.y) > 10000) {
          console.warn('⚠️ 坐标值异常大，WASM 精度问题，回退到 Worker 系统')
          throw new Error('WASM 坐标精度问题')
        }
      }
    }

    // 将结果转换回 ShapeObject 格式
    const resultShape = clipperPathsToShape(parsedResult)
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
    const result = PrecisionBooleanUtils.performPrecisionBooleanOperation(
      shapeObj1,
      shapeObj2,
      opType
    )

    console.log('✅ JavaScript 布尔运算完成:', result)
    return result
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
) {
  console.log(`🔧 Executing batch boolean operation: ${opType} on ${shapes.length} shapes`)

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

  // 对于批量操作，暂时使用 JavaScript 版本
  // TODO: 实现 WASM 批量操作
  const result = PrecisionBooleanUtils.performBatchBooleanOperation(shapeObjects, opType)

  console.log('✅ Batch boolean operation complete:', result)
  return result
}
