import { PrecisionBooleanUtils } from './precisionBooleanUtils'

import { BooleanOpType, BooleanResult, ShapeObject } from '@/types'

/**
 * 通用布尔运算工具类
 * 支持任意图形类型的布尔运算
 */
export class UniversalBooleanUtils {
  /**
   * 执行通用布尔运算 - 支持任意图形
   */
  static async performUniversalBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType
  ): Promise<BooleanResult> {
    try {
      console.log('🌟 开始通用布尔运算:', {
        shape1: { type: shape1.type, id: shape1.id },
        shape2: { type: shape2.type, id: shape2.id },
        opType,
      })

      // 验证输入
      if (!this.validateShape(shape1) || !this.validateShape(shape2)) {
        return {
          success: false,
          pathData: '',
          error: '输入图形无效',
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
        }
      }

      // 预处理图形 - 确保所有图形都能被处理
      const processedShape1 = this.preprocessShape(shape1)
      const processedShape2 = this.preprocessShape(shape2)

      // 使用精确布尔运算

      const result = await PrecisionBooleanUtils.performPrecisionBooleanOperation(

        processedShape1,
        processedShape2,
        opType
      )

      console.log('✅ 通用布尔运算完成:', {
        success: result.success,
        hasResult: !!result.resultShape,
      })

      return result
    } catch (error) {
      console.error('❌ 通用布尔运算失败:', error)
      return {
        success: false,
        pathData: '',
        error: error instanceof Error ? error.message : '未知错误',
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
    }
  }

  /**
   * 验证图形是否有效
   */
  private static validateShape(shape: ShapeObject): boolean {
    if (!shape || !shape.id || !shape.type) {
      console.warn('⚠️ 图形基本信息无效:', shape)
      return false
    }

    switch (shape.type) {
      case 'rect':
        return (
          typeof shape.x === 'number' &&
          typeof shape.y === 'number' &&
          typeof shape.width === 'number' &&
          typeof shape.height === 'number' &&
          shape.width > 0 &&
          shape.height > 0
        )

      case 'circle':
        return (
          typeof shape.x === 'number' &&
          typeof shape.y === 'number' &&
          typeof shape.radius === 'number' &&
          shape.radius > 0
        )

      case 'ellipse':
        return (
          typeof shape.x === 'number' &&
          typeof shape.y === 'number' &&
          ((typeof shape.radiusX === 'number' && typeof shape.radiusY === 'number') ||
            (typeof shape.width === 'number' && typeof shape.height === 'number'))
        )

      case 'polygon':
        return (
          Array.isArray(shape.points) && shape.points.length >= 6 && shape.points.length % 2 === 0
        )

      case 'line':
        return Array.isArray(shape.points) && shape.points.length >= 4

      case 'path':
        return typeof shape.pathData === 'string' && shape.pathData.length > 0

      default:
        console.warn('⚠️ 不支持的图形类型:', shape.type)
        return false
    }
  }

  /**
   * 预处理图形 - 标准化图形数据
   */
  private static preprocessShape(shape: ShapeObject): ShapeObject {
    const processedShape = { ...shape }

    switch (shape.type) {
      case 'rect':
        // 确保矩形有完整的位置和尺寸信息
        processedShape.x = shape.x || 0
        processedShape.y = shape.y || 0
        processedShape.width = shape.width || 0
        processedShape.height = shape.height || 0
        break

      case 'circle':
        // 确保圆形有完整的位置和半径信息
        processedShape.x = shape.x || 0
        processedShape.y = shape.y || 0
        processedShape.radius = shape.radius || 0
        break

      case 'ellipse':
        // 标准化椭圆参数
        processedShape.x = shape.x || 0
        processedShape.y = shape.y || 0

        if (shape.radiusX && shape.radiusY) {
          processedShape.radiusX = shape.radiusX
          processedShape.radiusY = shape.radiusY
        } else if (shape.width && shape.height) {
          processedShape.radiusX = shape.width / 2
          processedShape.radiusY = shape.height / 2
          processedShape.width = shape.width
          processedShape.height = shape.height
        }
        break

      case 'polygon': {
        // 确保多边形点数组有效
        if (!processedShape.points || processedShape.points.length < 6) {
          console.warn('⚠️ 多边形点数不足，创建默认三角形')
          processedShape.points = [0, 0, 50, 0, 25, 43]
        }

        // 确保多边形路径闭合
        const points = processedShape.points
        if (
          points.length >= 4 &&
          (points[0] !== points[points.length - 2] || points[1] !== points[points.length - 1])
        ) {
          processedShape.points = [...points, points[0], points[1]]
        }
        break
      }
      case 'line':
        // 确保线段有足够的点
        if (!processedShape.points || processedShape.points.length < 4) {
          console.warn('⚠️ 线段点数不足，创建默认线段')
          processedShape.points = [0, 0, 50, 50]
        }
        break

      case 'path':
        // 确保路径数据有效
        if (!processedShape.pathData) {
          console.warn('⚠️ 路径数据无效，创建默认矩形路径')
          const x = shape.x || 0
          const y = shape.y || 0
          const w = shape.width || 50
          const h = shape.height || 50
          processedShape.pathData = `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${
            y + h
          } Z`
        }
        break
    }

    return processedShape
  }

  /**
   * 检查两个图形是否可以执行布尔运算
   */
  static canPerformBooleanOperation(shape1: ShapeObject, shape2: ShapeObject): boolean {
    if (!shape1 || !shape2) {
      return false
    }

    const isValid1 = this.validateShape(shape1)
    const isValid2 = this.validateShape(shape2)

    console.log('🔍 布尔运算可行性检查:', {
      shape1: { type: shape1.type, valid: isValid1 },
      shape2: { type: shape2.type, valid: isValid2 },
      canPerform: isValid1 && isValid2,
    })

    return isValid1 && isValid2
  }

  /**
   * 获取支持的图形类型列表
   */
  static getSupportedShapeTypes(): string[] {
    return ['rect', 'circle', 'ellipse', 'polygon', 'line', 'path']
  }

  /**
   * 获取支持的布尔运算类型列表
   */
  static getSupportedOperationTypes(): BooleanOpType[] {
    return ['union', 'intersect', 'subtract', 'xor']
  }

  /**
   * 创建测试图形 - 用于演示任意图形布尔运算
   */
  static createTestShapes(): {
    basicShapes: ShapeObject[]
    complexShapes: ShapeObject[]
    pathShapes: ShapeObject[]
  } {
    const basicShapes: ShapeObject[] = [
      {
        id: 'test-rect',
        type: 'rect',
        x: 100,
        y: 100,
        width: 120,
        height: 80,
        selected: false,
      },
      {
        id: 'test-circle',
        type: 'circle',
        x: 180,
        y: 140,
        radius: 60,
        selected: false,
      },
      {
        id: 'test-ellipse',
        type: 'ellipse',
        x: 300,
        y: 120,
        radiusX: 70,
        radiusY: 45,
        selected: false,
      },
    ]

    const complexShapes: ShapeObject[] = [
      {
        id: 'test-pentagon',
        type: 'polygon',
        x: 0,
        y: 0,
        points: this.createRegularPolygonPoints(400, 150, 50, 5),
        selected: false,
      },
      {
        id: 'test-hexagon',
        type: 'polygon',
        x: 0,
        y: 0,
        points: this.createRegularPolygonPoints(500, 180, 60, 6),
        selected: false,
      },
      {
        id: 'test-octagon',
        type: 'polygon',
        x: 0,
        y: 0,
        points: this.createRegularPolygonPoints(600, 150, 55, 8),
        selected: false,
      },
    ]

    const pathShapes: ShapeObject[] = [
      {
        id: 'test-star',
        type: 'path',
        x: 0,
        y: 0,
        pathData: this.createStarPath(150, 300, 50, 5),
        selected: false,
      },
      {
        id: 'test-heart',
        type: 'path',
        x: 0,
        y: 0,
        pathData: this.createHeartPath(300, 300, 40),
        selected: false,
      },
      {
        id: 'test-butterfly',
        type: 'path',
        x: 0,
        y: 0,
        pathData: this.createButterflyPath(450, 300, 35),
        selected: false,
      },
    ]

    return { basicShapes, complexShapes, pathShapes }
  }

  /**
   * 创建正多边形点数组
   */
  private static createRegularPolygonPoints(
    centerX: number,
    centerY: number,
    radius: number,
    sides: number
  ): number[] {
    const points: number[] = []

    for (let i = 0; i < sides; i++) {
      const angle = (2 * Math.PI * i) / sides - Math.PI / 2
      const x = centerX + radius * Math.cos(angle)
      const y = centerY + radius * Math.sin(angle)
      points.push(x, y)
    }

    // 闭合多边形
    points.push(points[0], points[1])

    return points
  }

  /**
   * 创建星形路径
   */
  private static createStarPath(
    centerX: number,
    centerY: number,
    radius: number,
    points: number
  ): string {
    const outerRadius = radius
    const innerRadius = radius * 0.4
    let path = ''

    for (let i = 0; i < points * 2; i++) {
      const angle = (i * Math.PI) / points - Math.PI / 2
      const r = i % 2 === 0 ? outerRadius : innerRadius
      const x = centerX + r * Math.cos(angle)
      const y = centerY + r * Math.sin(angle)

      if (i === 0) {
        path += `M ${x} ${y}`
      } else {
        path += ` L ${x} ${y}`
      }
    }

    path += ' Z'
    return path
  }

  /**
   * 创建心形路径
   */
  private static createHeartPath(centerX: number, centerY: number, size: number): string {
    const x = centerX
    const y = centerY
    const s = size

    return `M ${x} ${y + s * 0.3} 
            C ${x - s * 0.5} ${y - s * 0.3}, ${x - s} ${y - s * 0.1}, ${x - s * 0.5} ${y + s * 0.1}
            C ${x - s * 0.3} ${y + s * 0.3}, ${x} ${y + s * 0.6}, ${x} ${y + s}
            C ${x} ${y + s * 0.6}, ${x + s * 0.3} ${y + s * 0.3}, ${x + s * 0.5} ${y + s * 0.1}
            C ${x + s} ${y - s * 0.1}, ${x + s * 0.5} ${y - s * 0.3}, ${x} ${y + s * 0.3} Z`
  }

  /**
   * 创建蝴蝶路径
   */
  private static createButterflyPath(centerX: number, centerY: number, size: number): string {
    const x = centerX
    const y = centerY
    const s = size

    return `M ${x} ${y}
            C ${x - s * 0.6} ${y - s * 0.8}, ${x - s * 1.2} ${y - s * 0.4}, ${x - s * 0.8} ${
              y + s * 0.2
            }
            C ${x - s * 0.4} ${y + s * 0.6}, ${x} ${y + s * 0.3}, ${x} ${y}
            C ${x} ${y + s * 0.3}, ${x + s * 0.4} ${y + s * 0.6}, ${x + s * 0.8} ${y + s * 0.2}
            C ${x + s * 1.2} ${y - s * 0.4}, ${x + s * 0.6} ${y - s * 0.8}, ${x} ${y}
            M ${x} ${y}
            C ${x - s * 0.6} ${y + s * 0.8}, ${x - s * 1.2} ${y + s * 0.4}, ${x - s * 0.8} ${
              y - s * 0.2
            }
            C ${x - s * 0.4} ${y - s * 0.6}, ${x} ${y - s * 0.3}, ${x} ${y}
            C ${x} ${y - s * 0.3}, ${x + s * 0.4} ${y - s * 0.6}, ${x + s * 0.8} ${y - s * 0.2}
            C ${x + s * 1.2} ${y + s * 0.4}, ${x + s * 0.6} ${y + s * 0.8}, ${x} ${y}`
  }

  /**
   * 获取图形类型的中文名称
   */
  static getShapeTypeName(type: string): string {
    const names: Record<string, string> = {
      rect: '矩形',
      circle: '圆形',
      ellipse: '椭圆',
      polygon: '多边形',
      line: '线段',
      path: '路径',
    }
    return names[type] || type
  }

  /**
   * 获取操作类型的中文名称
   */
  static getOperationTypeName(type: BooleanOpType): string {
    const names: Record<BooleanOpType, string> = {
      union: '并集',
      intersect: '交集',
      subtract: '差集',
      xor: '异或',
    }
    return names[type] || type
  }

  /**
   * 计算图形的边界框
   */
  static calculateBoundingBox(shape: ShapeObject): {
    x: number
    y: number
    width: number
    height: number
  } {
    switch (shape.type) {
      case 'rect':
        return {
          x: shape.x,
          y: shape.y,
          width: shape.width || 0,
          height: shape.height || 0,
        }

      case 'circle': {
        const radius = shape.radius || 0
        return {
          x: shape.x - radius,
          y: shape.y - radius,
          width: radius * 2,
          height: radius * 2,
        }
      }
      case 'ellipse': {
        const rx = shape.radiusX || shape.width! / 2 || 0
        const ry = shape.radiusY || shape.height! / 2 || 0
        return {
          x: shape.x - rx,
          y: shape.y - ry,
          width: rx * 2,
          height: ry * 2,
        }
      }
      case 'polygon':
      case 'line': {
        if (!shape.points || shape.points.length < 2) {
          return { x: 0, y: 0, width: 0, height: 0 }
        }

        const xs = shape.points.filter((_, i) => i % 2 === 0)
        const ys = shape.points.filter((_, i) => i % 2 === 1)

        const minX = Math.min(...xs)
        const maxX = Math.max(...xs)
        const minY = Math.min(...ys)
        const maxY = Math.max(...ys)

        return {
          x: minX,
          y: minY,
          width: maxX - minX,
          height: maxY - minY,
        }
      }
      case 'path':
        // 对于路径，返回预设的边界框或者基于位置的估算
        return {
          x: shape.x,
          y: shape.y,
          width: shape.width || 100,
          height: shape.height || 100,
        }

      default:
        return { x: 0, y: 0, width: 0, height: 0 }
    }
  }

  /**
   * 检查两个图形是否重叠
   */
  static shapesOverlap(shape1: ShapeObject, shape2: ShapeObject): boolean {
    const box1 = this.calculateBoundingBox(shape1)
    const box2 = this.calculateBoundingBox(shape2)

    return !(
      box1.x + box1.width < box2.x ||
      box2.x + box2.width < box1.x ||
      box1.y + box1.height < box2.y ||
      box2.y + box2.height < box1.y
    )
  }

  /**
   * 生成布尔运算的详细报告
   */
  static generateOperationReport(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType,
    result: BooleanResult
  ): string {
    const shape1Name = this.getShapeTypeName(shape1.type)
    const shape2Name = this.getShapeTypeName(shape2.type)
    const opName = this.getOperationTypeName(opType)

    const overlap = this.shapesOverlap(shape1, shape2)
    const box1 = this.calculateBoundingBox(shape1)
    const box2 = this.calculateBoundingBox(shape2)

    let report = `布尔运算报告：\n`
    report += `操作类型：${opName}\n`
    report += `图形1：${shape1Name} (ID: ${shape1.id})\n`
    report += `  位置：(${box1.x.toFixed(1)}, ${box1.y.toFixed(1)})\n`
    report += `  尺寸：${box1.width.toFixed(1)} × ${box1.height.toFixed(1)}\n`
    report += `图形2：${shape2Name} (ID: ${shape2.id})\n`
    report += `  位置：(${box2.x.toFixed(1)}, ${box2.y.toFixed(1)})\n`
    report += `  尺寸：${box2.width.toFixed(1)} × ${box2.height.toFixed(1)}\n`
    report += `重叠检测：${overlap ? '重叠' : '不重叠'}\n`
    report += `运算结果：${result.success ? '成功' : '失败'}\n`

    if (result.error) {
      report += `错误信息：${result.error}\n`
    }

    report += `执行时间：${new Date(result.timestamp).toLocaleTimeString()}\n`

    return report
  }
}

export default UniversalBooleanUtils
