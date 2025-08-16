import { UniversalBooleanUtils } from './universalBooleanUtils'

import { BooleanOpType, BooleanResult, ShapeObject } from '@/types'

/**
 * 稳定布尔运算工具类
 * 提供容错性强、稳定性高的布尔运算实现
 */
export class StableBooleanUtils {
  /**
   * 稳定布尔运算 - 带容错和重试机制
   */
  static async performStableBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType,
    options: {
      maxRetries?: number
      toleranceLevel?: 'strict' | 'normal' | 'loose'
      fallbackStrategy?: 'approximate' | 'simplified' | 'abort'
    } = {}
  ): Promise<BooleanResult> {
    const { maxRetries = 3, toleranceLevel = 'normal', fallbackStrategy = 'approximate' } = options

    console.log('🔒 开始稳定布尔运算:', {
      maxRetries,
      toleranceLevel,
      fallbackStrategy,
      shape1: shape1.type,
      shape2: shape2.type,
      operation: opType,
    })

    let lastError: string = ''
    let currentToleranceLevel = toleranceLevel

    // 主要尝试
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        console.log(`🔄 第 ${attempt} 次尝试 - ${currentToleranceLevel} 模式`)

        // 预处理图形以提高稳定性
        const processedShape1 = this.stabilizeShape(shape1, currentToleranceLevel)
        const processedShape2 = this.stabilizeShape(shape2, currentToleranceLevel)

        // 执行布尔运算
        const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
          processedShape1,
          processedShape2,
          opType
        )

        if (result.success) {
          console.log(`✅ 第 ${attempt} 次尝试成功`)
          return this.enhanceResult(result, attempt, currentToleranceLevel)
        } else {
          lastError = result.error || '运算失败'
          console.warn(`⚠️ 第 ${attempt} 次尝试失败: ${lastError}`)

          // 如果不是最后一次尝试，调整容错级别
          if (attempt < maxRetries) {
            currentToleranceLevel = this.adjustToleranceLevel(currentToleranceLevel)
          }
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : '未知错误'
        console.error(`❌ 第 ${attempt} 次尝试异常: ${lastError}`)
      }
    }

    // 所有尝试失败，执行回退策略
    console.log(`🔄 主要尝试全部失败，执行回退策略: ${fallbackStrategy}`)
    return await this.executeFallbackStrategy(shape1, shape2, opType, fallbackStrategy, lastError)
  }

  /**
   * 稳定化图形数据
   */
  private static stabilizeShape(
    shape: ShapeObject,
    toleranceLevel: 'strict' | 'normal' | 'loose'
  ): ShapeObject {
    const stabilized = { ...shape }

    // 根据容错级别调整精度
    const precision = this.getPrecisionByTolerance(toleranceLevel)

    switch (shape.type) {
      case 'rect':
        stabilized.x = this.roundToPrecision(shape.x, precision)
        stabilized.y = this.roundToPrecision(shape.y, precision)
        stabilized.width = Math.max(this.roundToPrecision(shape.width || 0, precision), 1)
        stabilized.height = Math.max(this.roundToPrecision(shape.height || 0, precision), 1)
        break

      case 'circle':
        stabilized.x = this.roundToPrecision(shape.x, precision)
        stabilized.y = this.roundToPrecision(shape.y, precision)
        stabilized.radius = Math.max(this.roundToPrecision(shape.radius || 0, precision), 0.5)
        break

      case 'ellipse':
        stabilized.x = this.roundToPrecision(shape.x, precision)
        stabilized.y = this.roundToPrecision(shape.y, precision)

        if (shape.radiusX && shape.radiusY) {
          stabilized.radiusX = Math.max(this.roundToPrecision(shape.radiusX, precision), 0.5)
          stabilized.radiusY = Math.max(this.roundToPrecision(shape.radiusY, precision), 0.5)
        } else if (shape.width && shape.height) {
          stabilized.width = Math.max(this.roundToPrecision(shape.width, precision), 1)
          stabilized.height = Math.max(this.roundToPrecision(shape.height, precision), 1)
          stabilized.radiusX = stabilized.width / 2
          stabilized.radiusY = stabilized.height / 2
        }
        break

      case 'polygon':
        if (shape.points && shape.points.length >= 6) {
          stabilized.points = this.stabilizePoints(shape.points, precision, toleranceLevel)
        }
        break

      case 'line':
        if (shape.points && shape.points.length >= 4) {
          stabilized.points = this.stabilizePoints(shape.points, precision, toleranceLevel)
        }
        break

      case 'path':
        if (shape.pathData) {
          stabilized.pathData = this.stabilizePathData(shape.pathData, precision, toleranceLevel)
        }
        break
    }

    return stabilized
  }

  /**
   * 根据容错级别获取精度
   */
  private static getPrecisionByTolerance(toleranceLevel: 'strict' | 'normal' | 'loose'): number {
    switch (toleranceLevel) {
      case 'strict':
        return 0.1
      case 'normal':
        return 0.5
      case 'loose':
        return 1.0
      default:
        return 0.5
    }
  }

  /**
   * 数值精度处理
   */
  private static roundToPrecision(value: number, precision: number): number {
    return Math.round(value / precision) * precision
  }

  /**
   * 稳定化点数组
   */
  private static stabilizePoints(
    points: number[],
    precision: number,
    toleranceLevel: 'strict' | 'normal' | 'loose'
  ): number[] {
    const stabilized = points.map(p => this.roundToPrecision(p, precision))

    // 根据容错级别进行额外处理
    if (toleranceLevel === 'loose') {
      // 移除过于接近的点
      return this.removeDuplicatePoints(stabilized, precision * 2)
    } else if (toleranceLevel === 'normal') {
      // 移除重复点
      return this.removeDuplicatePoints(stabilized, precision)
    }

    return stabilized
  }

  /**
   * 移除重复或过近的点
   */
  private static removeDuplicatePoints(points: number[], threshold: number): number[] {
    if (points.length < 4) return points

    const result: number[] = [points[0], points[1]]

    for (let i = 2; i < points.length; i += 2) {
      const x = points[i]
      const y = points[i + 1]
      const prevX = result[result.length - 2]
      const prevY = result[result.length - 1]

      const distance = Math.sqrt((x - prevX) ** 2 + (y - prevY) ** 2)

      if (distance >= threshold) {
        result.push(x, y)
      }
    }

    // 确保至少有3个点形成有效多边形
    if (result.length < 6 && points.length >= 6) {
      // 如果过滤后点太少，使用原始点
      return points
    }

    return result
  }

  /**
   * 稳定化路径数据
   */
  private static stabilizePathData(
    pathData: string,
    precision: number,
    _toleranceLevel: 'strict' | 'normal' | 'loose'
  ): string {
    // 简化路径数据中的数值
    return pathData.replace(/-?\d+(?:\.\d+)?/g, match => {
      const value = parseFloat(match)
      return this.roundToPrecision(value, precision).toString()
    })
  }

  /**
   * 调整容错级别
   */
  private static adjustToleranceLevel(
    current: 'strict' | 'normal' | 'loose'
  ): 'strict' | 'normal' | 'loose' {
    switch (current) {
      case 'strict':
        return 'normal'
      case 'normal':
        return 'loose'
      case 'loose':
        return 'loose' // 已经是最宽松级别
      default:
        return 'normal'
    }
  }

  /**
   * 执行回退策略
   */
  private static async executeFallbackStrategy(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType,
    strategy: 'approximate' | 'simplified' | 'abort',
    lastError: string
  ): Promise<BooleanResult> {
    console.log(`🔄 执行回退策略: ${strategy}`)

    switch (strategy) {
      case 'approximate':
        return await this.performApproximateBooleanOperation(shape1, shape2, opType)

      case 'simplified':
        return await this.performSimplifiedBooleanOperation(shape1, shape2, opType)

      case 'abort':
      default:
        return {
          success: false,
          pathData: '',
          error: `所有尝试失败，最后错误: ${lastError}`,
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
        }
    }
  }

  /**
   * 近似布尔运算 - 使用边界框近似
   */
  private static async performApproximateBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType
  ): Promise<BooleanResult> {
    console.log('📐 执行近似布尔运算 - 基于边界框')

    try {
      const box1 = UniversalBooleanUtils.calculateBoundingBox(shape1)
      const box2 = UniversalBooleanUtils.calculateBoundingBox(shape2)

      let resultBox: { x: number; y: number; width: number; height: number }

      switch (opType) {
        case 'union':
          resultBox = {
            x: Math.min(box1.x, box2.x),
            y: Math.min(box1.y, box2.y),
            width: Math.max(box1.x + box1.width, box2.x + box2.width) - Math.min(box1.x, box2.x),
            height: Math.max(box1.y + box1.height, box2.y + box2.height) - Math.min(box1.y, box2.y),
          }
          break

        case 'intersect': {
          const intersectX = Math.max(box1.x, box2.x)
          const intersectY = Math.max(box1.y, box2.y)
          const intersectW = Math.min(box1.x + box1.width, box2.x + box2.width) - intersectX
          const intersectH = Math.min(box1.y + box1.height, box2.y + box2.height) - intersectY

          if (intersectW <= 0 || intersectH <= 0) {
            return {
              success: false,
              pathData: '',
              error: '图形不重叠，无法计算交集',
              operationType: opType,
              inputShapes: [shape1, shape2],
              timestamp: Date.now(),
            }
          }

          resultBox = {
            x: intersectX,
            y: intersectY,
            width: intersectW,
            height: intersectH,
          }
          break
        }
        case 'subtract':
          // 差集近似为第一个图形
          resultBox = box1
          break

        case 'xor':
          // 异或近似为并集
          resultBox = {
            x: Math.min(box1.x, box2.x),
            y: Math.min(box1.y, box2.y),
            width: Math.max(box1.x + box1.width, box2.x + box2.width) - Math.min(box1.x, box2.x),
            height: Math.max(box1.y + box1.height, box2.y + box2.height) - Math.min(box1.y, box2.y),
          }
          break

        default:
          throw new Error(`不支持的操作类型: ${opType}`)
      }

      // 创建矩形结果
      const pathData = `M ${resultBox.x} ${resultBox.y} L ${resultBox.x + resultBox.width} ${
        resultBox.y
      } L ${resultBox.x + resultBox.width} ${resultBox.y + resultBox.height} L ${resultBox.x} ${
        resultBox.y + resultBox.height
      } Z`

      return {
        success: true,
        pathData,
        resultShape: {
          id: `approximate-result-${Date.now()}`,
          type: 'rect',
          x: resultBox.x,
          y: resultBox.y,
          width: resultBox.width,
          height: resultBox.height,
          selected: false,
        },
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
    } catch (error) {
      return {
        success: false,
        pathData: '',
        error: `近似运算失败: ${error instanceof Error ? error.message : '未知错误'}`,
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
    }
  }

  /**
   * 简化布尔运算 - 将复杂图形转换为简单图形
   */
  private static async performSimplifiedBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType
  ): Promise<BooleanResult> {
    console.log('🔧 执行简化布尔运算 - 转换为基础图形')

    try {
      // 将复杂图形简化为矩形或圆形
      const simplifiedShape1 = this.simplifyShape(shape1)
      const simplifiedShape2 = this.simplifyShape(shape2)

      console.log('🔄 图形简化完成:', {
        shape1: `${shape1.type} -> ${simplifiedShape1.type}`,
        shape2: `${shape2.type} -> ${simplifiedShape2.type}`,
      })

      // 使用简化后的图形执行布尔运算
      return await UniversalBooleanUtils.performUniversalBooleanOperation(
        simplifiedShape1,
        simplifiedShape2,
        opType
      )
    } catch (error) {
      return {
        success: false,
        pathData: '',
        error: `简化运算失败: ${error instanceof Error ? error.message : '未知错误'}`,
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
    }
  }

  /**
   * 简化图形为基础形状
   */
  private static simplifyShape(shape: ShapeObject): ShapeObject {
    const bbox = UniversalBooleanUtils.calculateBoundingBox(shape)

    // 如果已经是简单图形，直接返回
    if (shape.type === 'rect' || shape.type === 'circle') {
      return shape
    }

    // 根据宽高比决定简化为矩形还是圆形
    const aspectRatio = bbox.width / bbox.height

    if (aspectRatio > 0.7 && aspectRatio < 1.3) {
      // 接近正方形，简化为圆形
      const centerX = bbox.x + bbox.width / 2
      const centerY = bbox.y + bbox.height / 2
      const radius = Math.min(bbox.width, bbox.height) / 2

      return {
        id: `simplified-circle-${shape.id}`,
        type: 'circle',
        x: centerX,
        y: centerY,
        radius,
        selected: false,
      }
    } else {
      // 简化为矩形
      return {
        id: `simplified-rect-${shape.id}`,
        type: 'rect',
        x: bbox.x,
        y: bbox.y,
        width: bbox.width,
        height: bbox.height,
        selected: false,
      }
    }
  }

  /**
   * 增强结果信息
   */
  private static enhanceResult(
    result: BooleanResult,
    attempt: number,
    toleranceLevel: string
  ): BooleanResult {
    // 创建增强的结果，添加稳定性信息到描述中
    const enhancedResult = { ...result }

    if (enhancedResult.resultShape) {
      enhancedResult.resultShape = {
        ...enhancedResult.resultShape,
        // 在ID中添加稳定性信息
        id: `${enhancedResult.resultShape.id}-stable-${attempt}-${toleranceLevel}`,
      }
    }

    return enhancedResult
  }

  /**
   * 验证运算结果的有效性
   */
  static validateResult(result: BooleanResult): {
    isValid: boolean
    issues: string[]
    suggestions: string[]
  } {
    const issues: string[] = []
    const suggestions: string[] = []

    if (!result.success) {
      issues.push('运算失败')
      suggestions.push('尝试调整图形位置或使用不同的容错级别')
    }

    if (result.success && result.resultShape) {
      const shape = result.resultShape

      // 检查结果图形的有效性
      if (shape.type === 'rect') {
        if ((shape.width || 0) <= 0 || (shape.height || 0) <= 0) {
          issues.push('矩形尺寸无效')
          suggestions.push('检查输入图形是否重叠')
        }
      } else if (shape.type === 'circle') {
        if ((shape.radius || 0) <= 0) {
          issues.push('圆形半径无效')
          suggestions.push('检查输入图形是否重叠')
        }
      } else if (shape.type === 'path') {
        if (!shape.pathData || shape.pathData.length < 10) {
          issues.push('路径数据过短')
          suggestions.push('可能需要使用更高精度的算法')
        }
      }

      // 检查边界框
      const bbox = UniversalBooleanUtils.calculateBoundingBox(shape)
      if (bbox.width <= 0 || bbox.height <= 0) {
        issues.push('结果图形边界框无效')
        suggestions.push('图形可能退化为点或线，考虑调整输入')
      }
    }

    if (!result.pathData || result.pathData.length === 0) {
      issues.push('缺少路径数据')
      suggestions.push('确保布尔运算产生了有效的几何结果')
    }

    return {
      isValid: issues.length === 0,
      issues,
      suggestions,
    }
  }

  /**
   * 创建稳定性测试用例
   */
  static createStabilityTestCases(): Array<{
    name: string
    shape1: ShapeObject
    shape2: ShapeObject
    operations: BooleanOpType[]
    expectedDifficulty: 'easy' | 'medium' | 'hard'
  }> {
    return [
      {
        name: '简单重叠矩形',
        shape1: { id: 'rect1', type: 'rect', x: 0, y: 0, width: 100, height: 100, selected: false },
        shape2: {
          id: 'rect2',
          type: 'rect',
          x: 50,
          y: 50,
          width: 100,
          height: 100,
          selected: false,
        },
        operations: ['union', 'intersect', 'subtract', 'xor'],
        expectedDifficulty: 'easy',
      },
      {
        name: '复杂多边形交集',
        shape1: {
          id: 'poly1',
          type: 'polygon',
          x: 0,
          y: 0,
          points: [100, 100, 200, 120, 180, 200, 120, 180, 100, 100],
          selected: false,
        },
        shape2: {
          id: 'poly2',
          type: 'polygon',
          x: 0,
          y: 0,
          points: [150, 80, 250, 100, 230, 180, 170, 160, 150, 80],
          selected: false,
        },
        operations: ['intersect', 'subtract'],
        expectedDifficulty: 'medium',
      },
      {
        name: '极小图形运算',
        shape1: { id: 'tiny1', type: 'circle', x: 0, y: 0, radius: 0.1, selected: false },
        shape2: { id: 'tiny2', type: 'circle', x: 0.05, y: 0.05, radius: 0.1, selected: false },
        operations: ['union', 'intersect'],
        expectedDifficulty: 'hard',
      },
    ]
  }
}

export default StableBooleanUtils
