import Konva from 'konva'

import { ShapeObject, BooleanOpType } from '@/types'
import PrecisionBooleanUtils from '@/utils/boolean-ops/precisionBooleanUtils'

/**
 * 执行精确的布尔运算
 * @param shape1 第一个图形
 * @param shape2 第二个图形
 * @param opType 布尔运算类型
 * @returns 布尔运算结果
 */
export async function performPrecisionBooleanOperation(
  shape1: Konva.Shape,
  shape2: Konva.Shape,
  opType: BooleanOpType
) {
  // 模拟计算时间
  await new Promise(resolve => setTimeout(resolve, 300))

  console.log('🔧 执行精确布尔运算:', {
    shape1: { type: shape1.type, x: shape1.x, y: shape1.y },
    shape2: { type: shape2.type, x: shape2.x, y: shape2.y },
    opType,
  })

  // 将图形转换为 ShapeObject 格式，保持原始图形类型
  const shapeObj1: ShapeObject = {
    id: shape1.id,
    type: shape1.type || 'rect', // 直接使用Canvas传递的类型
    x: shape1.x,
    y: shape1.y,
    width: shape1.width || 0,
    height: shape1.height || 0,
    radius: shape1.radius || 0,
    radiusX: shape1.radiusX || 0,
    radiusY: shape1.radiusY || 0,
    pathData: shape1.pathData || '',
    selected: false,
  }

  const shapeObj2: ShapeObject = {
    id: shape2.id,
    type: shape2.type || 'rect', // 直接使用Canvas传递的类型
    x: shape2.x,
    y: shape2.y,
    width: shape2.width || 0,
    height: shape2.height || 0,
    radius: shape2.radius || 0,
    radiusX: shape2.radiusX || 0,
    radiusY: shape2.radiusY || 0,
    pathData: shape2.pathData || '',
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
 * @param shapes 一组图形
 * @param opType 布尔运算类型
 * @returns 布尔运算结果
 */
export async function performBatchBooleanOperation(shapes: Konva.Shape[], opType: BooleanOpType) {
  await new Promise(resolve => setTimeout(resolve, 100)) // Simulate async work

  console.log(`🔧 Executing batch boolean operation: ${opType} on ${shapes.length} shapes`)

  const shapeObjects: ShapeObject[] = shapes.map(shape => ({
    id: shape.id,
    type: shape.type || 'rect',
    x: shape.x,
    y: shape.y,
    width: shape.width || 0,
    height: shape.height || 0,
    radius: shape.radius || 0,
    radiusX: shape.radiusX || 0,
    radiusY: shape.radiusY || 0,
    pathData: shape.pathData || '',
    selected: false,
  }))

  console.log('🔧 Converted batch shape objects:', shapeObjects)

  const result = PrecisionBooleanUtils.performBatchBooleanOperation(shapeObjects, opType)

  console.log('✅ Batch boolean operation complete:', result)

  return result
}
