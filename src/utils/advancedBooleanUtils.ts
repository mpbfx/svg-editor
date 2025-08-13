import { BooleanOpType, BooleanResult, ShapeObject } from '../types'
import { UniversalBooleanUtils } from './universalBooleanUtils'
import { PrecisionBooleanUtils } from './precisionBooleanUtils'

/**
 * 高级布尔运算工具类
 * 提供批量处理、优化策略和复杂运算支持
 */
export class AdvancedBooleanUtils {

  /**
   * 批量布尔运算 - 一次处理多个图形
   */
  static async performBatchBooleanOperation(
    shapes: ShapeObject[],
    opType: BooleanOpType,
    strategy: 'sequential' | 'hierarchical' | 'optimized' = 'optimized'
  ): Promise<BooleanResult[]> {
    if (shapes.length < 2) {
      return [{
        success: false,
        pathData: '',
        error: '批量操作需要至少2个图形',
        operationType: opType,
        inputShapes: shapes,
        timestamp: Date.now(),
      }]
    }

    console.log(`🔄 开始批量布尔运算: ${strategy} 策略, ${shapes.length} 个图形, 操作: ${opType}`)

    try {
      switch (strategy) {
        case 'sequential':
          return await this.performSequentialBooleanOperation(shapes, opType)
        case 'hierarchical':
          return await this.performHierarchicalBooleanOperation(shapes, opType)
        case 'optimized':
          return await this.performOptimizedBooleanOperation(shapes, opType)
        default:
          throw new Error(`不支持的批量处理策略: ${strategy}`)
      }
    } catch (error) {
      console.error('❌ 批量布尔运算失败:', error)
      return [{
        success: false,
        pathData: '',
        error: error instanceof Error ? error.message : '批量运算失败',
        operationType: opType,
        inputShapes: shapes,
        timestamp: Date.now(),
      }]
    }
  }

  /**
   * 顺序批量处理 - 按顺序两两运算
   */
  private static async performSequentialBooleanOperation(
    shapes: ShapeObject[],
    opType: BooleanOpType
  ): Promise<BooleanResult[]> {
    const results: BooleanResult[] = []
    let currentShape = shapes[0]

    for (let i = 1; i < shapes.length; i++) {
      console.log(`🔄 顺序处理第 ${i} 步: ${currentShape.id} ${opType} ${shapes[i].id}`)
      
      const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
        currentShape,
        shapes[i],
        opType
      )
      
      results.push(result)

      if (result.success && result.resultShape) {
        currentShape = result.resultShape
      } else {
        console.warn(`⚠️ 第 ${i} 步运算失败，中止批量处理`)
        break
      }
    }

    return results
  }

  /**
   * 分层批量处理 - 分组配对运算
   */
  private static async performHierarchicalBooleanOperation(
    shapes: ShapeObject[],
    opType: BooleanOpType
  ): Promise<BooleanResult[]> {
    const results: BooleanResult[] = []
    let currentShapes = [...shapes]

    let level = 1
    while (currentShapes.length > 1) {
      console.log(`🔄 分层处理第 ${level} 层: ${currentShapes.length} 个图形`)
      
      const nextLevelShapes: ShapeObject[] = []
      const levelResults: BooleanResult[] = []

      // 两两配对处理
      for (let i = 0; i < currentShapes.length; i += 2) {
        if (i + 1 < currentShapes.length) {
          const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
            currentShapes[i],
            currentShapes[i + 1],
            opType
          )
          
          levelResults.push(result)
          
          if (result.success && result.resultShape) {
            nextLevelShapes.push(result.resultShape)
          } else {
            // 如果运算失败，保留第一个图形
            nextLevelShapes.push(currentShapes[i])
          }
        } else {
          // 奇数个图形，保留最后一个
          nextLevelShapes.push(currentShapes[i])
        }
      }

      results.push(...levelResults)
      currentShapes = nextLevelShapes
      level++

      // 防止无限循环
      if (level > 10) {
        console.warn('⚠️ 分层处理层数过多，可能存在问题')
        break
      }
    }

    return results
  }

  /**
   * 优化批量处理 - 智能选择最佳策略
   */
  private static async performOptimizedBooleanOperation(
    shapes: ShapeObject[],
    opType: BooleanOpType
  ): Promise<BooleanResult[]> {
    // 分析图形特征选择最佳策略
    const analysis = this.analyzeShapes(shapes)
    
    console.log('🧮 图形分析结果:', analysis)

    // 根据分析结果选择策略
    if (analysis.hasComplexShapes && shapes.length <= 4) {
      console.log('📊 选择顺序策略 - 复杂图形少量处理')
      return await this.performSequentialBooleanOperation(shapes, opType)
    } else if (shapes.length > 6) {
      console.log('📊 选择分层策略 - 大量图形分层处理')
      return await this.performHierarchicalBooleanOperation(shapes, opType)
    } else {
      console.log('📊 选择混合策略 - 预处理+顺序处理')
      return await this.performPreprocessedSequentialOperation(shapes, opType)
    }
  }

  /**
   * 预处理+顺序处理
   */
  private static async performPreprocessedSequentialOperation(
    shapes: ShapeObject[],
    opType: BooleanOpType
  ): Promise<BooleanResult[]> {
    // 预处理：按面积排序，大图形优先
    const sortedShapes = this.sortShapesByArea(shapes)
    
    console.log('🔄 预处理完成，按面积排序:', sortedShapes.map(s => ({ 
      id: s.id, 
      type: s.type, 
      area: this.calculateShapeArea(s).toFixed(1) 
    })))

    return await this.performSequentialBooleanOperation(sortedShapes, opType)
  }

  /**
   * 分析图形特征
   */
  private static analyzeShapes(shapes: ShapeObject[]): {
    hasComplexShapes: boolean,
    totalArea: number,
    averageArea: number,
    shapeTypes: string[],
    overlapCount: number
  } {
    const shapeTypes = [...new Set(shapes.map(s => s.type))]
    const complexTypes = ['path', 'polygon']
    const hasComplexShapes = shapeTypes.some(type => complexTypes.includes(type))
    
    const areas = shapes.map(s => this.calculateShapeArea(s))
    const totalArea = areas.reduce((sum, area) => sum + area, 0)
    const averageArea = totalArea / shapes.length

    // 计算重叠图形数量
    let overlapCount = 0
    for (let i = 0; i < shapes.length; i++) {
      for (let j = i + 1; j < shapes.length; j++) {
        if (UniversalBooleanUtils.shapesOverlap(shapes[i], shapes[j])) {
          overlapCount++
        }
      }
    }

    return {
      hasComplexShapes,
      totalArea,
      averageArea,
      shapeTypes,
      overlapCount
    }
  }

  /**
   * 计算图形面积
   */
  private static calculateShapeArea(shape: ShapeObject): number {
    switch (shape.type) {
      case 'rect':
        return (shape.width || 0) * (shape.height || 0)
      
      case 'circle':
        const radius = shape.radius || 0
        return Math.PI * radius * radius
      
      case 'ellipse':
        const rx = shape.radiusX || shape.width! / 2 || 0
        const ry = shape.radiusY || shape.height! / 2 || 0
        return Math.PI * rx * ry
      
      case 'polygon':
        return this.calculatePolygonArea(shape.points || [])
      
      case 'line':
        // 线段面积估算为长度乘以假设线宽
        return this.calculateLineLength(shape.points || []) * 2
      
      case 'path':
        // 路径面积估算
        const bbox = UniversalBooleanUtils.calculateBoundingBox(shape)
        return bbox.width * bbox.height * 0.7 // 假设路径填充70%的边界框
      
      default:
        return 0
    }
  }

  /**
   * 计算多边形面积（使用鞋带公式）
   */
  private static calculatePolygonArea(points: number[]): number {
    if (points.length < 6) return 0
    
    let area = 0
    const n = points.length / 2

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const x1 = points[i * 2]
      const y1 = points[i * 2 + 1]
      const x2 = points[j * 2]
      const y2 = points[j * 2 + 1]
      
      area += x1 * y2 - x2 * y1
    }

    return Math.abs(area) / 2
  }

  /**
   * 计算线段长度
   */
  private static calculateLineLength(points: number[]): number {
    if (points.length < 4) return 0
    
    let totalLength = 0
    
    for (let i = 2; i < points.length; i += 2) {
      const dx = points[i] - points[i - 2]
      const dy = points[i + 1] - points[i - 1]
      totalLength += Math.sqrt(dx * dx + dy * dy)
    }
    
    return totalLength
  }

  /**
   * 按面积排序图形
   */
  private static sortShapesByArea(shapes: ShapeObject[]): ShapeObject[] {
    return [...shapes].sort((a, b) => {
      const areaA = this.calculateShapeArea(a)
      const areaB = this.calculateShapeArea(b)
      return areaB - areaA // 降序排列，大面积优先
    })
  }

  /**
   * 布尔运算链式处理
   */
  static async performChainedBooleanOperations(
    operations: Array<{
      shapes: [ShapeObject, ShapeObject],
      operation: BooleanOpType,
      name?: string
    }>
  ): Promise<{
    results: BooleanResult[],
    finalShape?: ShapeObject,
    chainReport: string
  }> {
    const results: BooleanResult[] = []
    let currentShape: ShapeObject | null = null
    let chainReport = '布尔运算链执行报告:\n'

    for (let i = 0; i < operations.length; i++) {
      const { shapes, operation, name } = operations[i]
      const stepName = name || `步骤 ${i + 1}`
      
      console.log(`🔗 执行链式运算 ${stepName}: ${operation}`)
      chainReport += `\n${stepName}: ${UniversalBooleanUtils.getOperationTypeName(operation)}\n`

      // 如果不是第一步，使用上一步的结果作为第一个图形
      const shape1 = currentShape || shapes[0]
      const shape2 = shapes[1]

      const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
        shape1,
        shape2,
        operation
      )

      results.push(result)

      if (result.success && result.resultShape) {
        currentShape = result.resultShape
        chainReport += `  结果: 成功\n`
        chainReport += `  输出图形: ${result.resultShape.type} (${result.resultShape.id})\n`
      } else {
        chainReport += `  结果: 失败 - ${result.error}\n`
        console.error(`❌ 链式运算第 ${i + 1} 步失败:`, result.error)
        break
      }
    }

    chainReport += `\n总共执行: ${results.length} 步运算\n`
    chainReport += `最终结果: ${currentShape ? '成功' : '失败'}\n`

    return {
      results,
      finalShape: currentShape || undefined,
      chainReport
    }
  }

  /**
   * 自适应布尔运算 - 根据图形类型自动选择最佳算法
   */
  static async performAdaptiveBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType
  ): Promise<BooleanResult> {
    console.log('🔄 开始自适应布尔运算')

    // 分析图形复杂度
    const complexity1 = this.analyzeShapeComplexity(shape1)
    const complexity2 = this.analyzeShapeComplexity(shape2)
    
    console.log('📊 图形复杂度分析:', { 
      shape1: { type: shape1.type, complexity: complexity1 },
      shape2: { type: shape2.type, complexity: complexity2 }
    })

    // 根据复杂度选择算法
    if (complexity1 === 'simple' && complexity2 === 'simple') {
      console.log('🚀 使用简化算法 - 两个简单图形')
      return await this.performSimpleBooleanOperation(shape1, shape2, opType)
    } else {
      console.log('🔧 使用精确算法 - 包含复杂图形')
      return await UniversalBooleanUtils.performUniversalBooleanOperation(shape1, shape2, opType)
    }
  }

  /**
   * 分析图形复杂度
   */
  private static analyzeShapeComplexity(shape: ShapeObject): 'simple' | 'medium' | 'complex' {
    switch (shape.type) {
      case 'rect':
      case 'circle':
        return 'simple'
      
      case 'ellipse':
        return 'medium'
      
      case 'polygon':
        const pointCount = (shape.points?.length || 0) / 2
        if (pointCount <= 6) return 'medium'
        return 'complex'
      
      case 'line':
        return 'simple'
      
      case 'path':
        // 分析路径复杂度
        const pathData = shape.pathData || ''
        const commandCount = (pathData.match(/[MLHVCSQTAZ]/gi) || []).length
        if (commandCount <= 5) return 'medium'
        return 'complex'
      
      default:
        return 'complex'
    }
  }

  /**
   * 简化布尔运算 - 用于简单图形的快速处理
   */
  private static async performSimpleBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType
  ): Promise<BooleanResult> {
    // 对于简单图形，可以使用更快的几何计算
    console.log('⚡ 执行简化布尔运算')

    // 这里可以实现针对简单图形的优化算法
    // 目前直接使用通用算法
    return await UniversalBooleanUtils.performUniversalBooleanOperation(shape1, shape2, opType)
  }

  /**
   * 并行布尔运算 - 同时处理多个独立的布尔运算
   */
  static async performParallelBooleanOperations(
    operations: Array<{
      shape1: ShapeObject,
      shape2: ShapeObject,
      operation: BooleanOpType,
      name?: string
    }>
  ): Promise<BooleanResult[]> {
    console.log(`🔄 开始并行布尔运算: ${operations.length} 个操作`)

    const promises = operations.map(async (op, index) => {
      const name = op.name || `操作 ${index + 1}`
      console.log(`🚀 启动 ${name}: ${op.operation}`)
      
      try {
        const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
          op.shape1,
          op.shape2,
          op.operation
        )
        
        console.log(`✅ ${name} 完成:`, result.success ? '成功' : '失败')
        return result
      } catch (error) {
        console.error(`❌ ${name} 异常:`, error)
        return {
          success: false,
          pathData: '',
          error: error instanceof Error ? error.message : '并行运算失败',
          operationType: op.operation,
          inputShapes: [op.shape1, op.shape2],
          timestamp: Date.now(),
        }
      }
    })

    const results = await Promise.all(promises)
    console.log(`✅ 并行运算完成: ${results.filter(r => r.success).length}/${results.length} 成功`)
    
    return results
  }

  /**
   * 生成运算性能报告
   */
  static generatePerformanceReport(results: BooleanResult[]): string {
    const successCount = results.filter(r => r.success).length
    const failCount = results.length - successCount
    
    let report = '布尔运算性能报告\n'
    report += '='.repeat(30) + '\n'
    report += `总运算次数: ${results.length}\n`
    report += `成功次数: ${successCount}\n`
    report += `失败次数: ${failCount}\n`
    report += `成功率: ${((successCount / results.length) * 100).toFixed(1)}%\n`
    
    if (results.length > 1) {
      const timestamps = results.map(r => r.timestamp)
      const totalTime = Math.max(...timestamps) - Math.min(...timestamps)
      report += `总耗时: ${totalTime}ms\n`
      report += `平均耗时: ${(totalTime / results.length).toFixed(1)}ms\n`
    }
    
    // 按操作类型统计
    const opStats: Record<string, { total: number, success: number }> = {}
    results.forEach(r => {
      const op = r.operationType
      if (!opStats[op]) {
        opStats[op] = { total: 0, success: 0 }
      }
      opStats[op].total++
      if (r.success) opStats[op].success++
    })
    
    report += '\n操作类型统计:\n'
    Object.entries(opStats).forEach(([op, stats]) => {
      const rate = ((stats.success / stats.total) * 100).toFixed(1)
      report += `  ${UniversalBooleanUtils.getOperationTypeName(op as BooleanOpType)}: ${stats.success}/${stats.total} (${rate}%)\n`
    })
    
    return report
  }

  /**
   * 创建复杂测试场景
   */
  static createComplexTestScenario(): {
    shapes: ShapeObject[],
    operations: Array<{
      shapes: [ShapeObject, ShapeObject],
      operation: BooleanOpType,
      name: string
    }>,
    description: string
  } {
    const shapes = UniversalBooleanUtils.createTestShapes()
    const allShapes = [...shapes.basicShapes, ...shapes.complexShapes, ...shapes.pathShapes]
    
    const operations = [
      {
        shapes: [allShapes[0], allShapes[1]] as [ShapeObject, ShapeObject],
        operation: 'union' as BooleanOpType,
        name: '矩形与圆形合并'
      },
      {
        shapes: [allShapes[2], allShapes[3]] as [ShapeObject, ShapeObject],
        operation: 'intersect' as BooleanOpType,
        name: '椭圆与五边形交集'
      },
      {
        shapes: [allShapes[6], allShapes[7]] as [ShapeObject, ShapeObject],
        operation: 'subtract' as BooleanOpType,
        name: '星形减去心形'
      },
      {
        shapes: [allShapes[4], allShapes[5]] as [ShapeObject, ShapeObject],
        operation: 'xor' as BooleanOpType,
        name: '六边形与八边形异或'
      }
    ]

    return {
      shapes: allShapes,
      operations,
      description: '复杂图形组合测试场景，包含基础图形、多边形和路径图形的各种布尔运算'
    }
  }
}

export default AdvancedBooleanUtils