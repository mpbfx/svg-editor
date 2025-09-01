// utils/fixedPoint.ts
// 全局定点整数化工具

/**
 * 将 ShapeObject 及其嵌套的所有数字字段转为 int32
 */
export function toInt32ShapeObject(obj: any): any {
  if (Array.isArray(obj)) {
    return obj.map(toInt32ShapeObject)
  }
  if (obj && typeof obj === 'object') {
    const result: any = {}
    for (const key in obj) {
      if (typeof obj[key] === 'number') {
        result[key] = obj[key] | 0
      } else if (Array.isArray(obj[key])) {
        result[key] = obj[key].map(v => (typeof v === 'number' ? v | 0 : toInt32ShapeObject(v)))
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        result[key] = toInt32ShapeObject(obj[key])
      } else {
        result[key] = obj[key]
      }
    }
    return result
  }
  return obj
}

/**
 * 用于布尔运算、渲染、导入导出等所有 Shape/Path 数据流入口
 * 例：const fixedShape = toInt32ShapeObject(shape)
 */
