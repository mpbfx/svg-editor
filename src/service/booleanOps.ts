import { ShapeObject, BooleanOpType } from '@/types'
import PrecisionBooleanUtils from '@/utils/boolean-ops/precisionBooleanUtils'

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

/**
 * 执行精确的布尔运算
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

  // 使用精确的布尔运算库
  const result = PrecisionBooleanUtils.performPrecisionBooleanOperation(
    shapeObj1,
    shapeObj2,
    opType
  )

  console.log('✅ 精确布尔运算完成:', result)

  return result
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
  await new Promise(resolve => setTimeout(resolve, 100)) // Simulate async work

  console.log(`🔧 Executing batch boolean operation: ${opType} on ${shapes.length} shapes`)

  const shapeObjects: ShapeObject[] = shapes.map(shape => ({
    id: shape.id,
    type: (shape.type as ShapeObject['type']) || 'rect', // 类型转换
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

  console.log('🔧 Converted batch shape objects:', shapeObjects)

  const result = PrecisionBooleanUtils.performBatchBooleanOperation(shapeObjects, opType)

  console.log('✅ Batch boolean operation complete:', result)

  return result
}
