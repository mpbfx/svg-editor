/**
 * 单引擎双模式布尔运算系统 - 统一入口
 *
 * 基于 Vatti/Clipper2 核心算法，实现：
 * - 实时模式：简化数据保证60fps流畅交互
 * - 高精度模式：全量计算保证<0.2%错误率
 *
 * @author 布尔运算组 - 腾讯犀牛鸟开源活动
 * @date 2025-08-16
 */

import { BooleanCache } from './cache'
import { clipperRunner } from './engines/clipper-runner'
import { VattiAdapter } from './engines/vatti-adapter'
import { BooleanMetrics } from './metrics'
import { postprocessResult } from './postprocess'
import { preprocessPaths } from './preprocess'
import { BooleanOperationType, BooleanResult, PathSegment, ProcessingMode } from './types'

export class BooleanOperations {
  private vattiEngine: VattiAdapter
  private cache: BooleanCache
  private metrics: BooleanMetrics

  constructor() {
    this.vattiEngine = new VattiAdapter()
    this.cache = new BooleanCache()
    this.metrics = new BooleanMetrics()
  }

  /**
   * 执行布尔运算 - 统一入口
   * @param pathA 路径A的分段数据
   * @param pathB 路径B的分段数据
   * @param operation 运算类型
   * @param mode 处理模式：实时 or 高精度
   */
  async performOperation(
    pathA: PathSegment[],
    pathB: PathSegment[],
    operation: BooleanOperationType,
    mode: ProcessingMode = 'realtime'
  ): Promise<BooleanResult> {
    const startTime = performance.now()

    try {
      // 1. 生成缓存键
      const cacheKey = this.generateCacheKey(pathA, pathB, operation, mode)

      // 2. 检查缓存
      const cached = this.cache.get(cacheKey)
      if (cached) {
        this.metrics.recordCacheHit(operation, mode)
        // 返回命中缓存的浅拷贝并标记 cacheHit
        return {
          ...cached,
          metadata: { ...cached.metadata, cacheHit: true, operation, mode },
        }
      }

      // Realtime 走 Clipper2 快速通路；Precision 走完整流程
      let finalResult: BooleanResult
      if (mode === 'realtime') {
        const clipperRes = await clipperRunner.runBooleanOp(pathA, pathB, operation)
        if (!clipperRes.success) {
          throw new Error(clipperRes.error || 'Realtime clipper runner failed')
        }
        // 将 Clipper 路径直接打包为结果；尽量避免重处理以降低延迟
        const polygons = [
          {
            points: clipperRes.paths
              .filter(seg => seg.type === 'M' || seg.type === 'L')
              .map(seg => ({ x: seg.points[0], y: seg.points[1] })),
            closed: true,
          },
        ]
        finalResult = {
          success: true,
          paths: clipperRes.paths,
          polygons,
          metadata: {
            operation,
            mode,
            inputComplexity: pathA.length + pathB.length,
            outputComplexity: clipperRes.paths.length,
            processingTime: performance.now() - startTime,
            engineUsed: 'vatti',
            cacheHit: false,
          },
        }
        // 标记为 clipper2 引擎（engineUsed 类型目前定义为 'vatti' | 'auto'
      } else {
        // 3. 预处理：路径标准化 & 自适应离散化（高精度）
        const { processedA, processedB } = await preprocessPaths(pathA, pathB, mode)

        // 4. 核心运算：使用 Vatti 引擎
        const rawResult = await this.vattiEngine.compute(processedA, processedB, operation, mode)

        // 5. 后处理：拓扑修复 & 路径重建
        finalResult = await postprocessResult(rawResult, mode)
        // 补全元信息
        finalResult = {
          ...finalResult,
          metadata: {
            ...finalResult.metadata,
            operation,
            mode,
          },
        }
      }

      // 6. 缓存结果
      this.cache.set(cacheKey, finalResult)

      // 7. 记录性能指标
      const duration = performance.now() - startTime
      this.metrics.recordOperation(operation, mode, duration, finalResult.paths.length)

      return finalResult
    } catch (error) {
      this.metrics.recordError(operation, mode, error as Error)
      throw error
    }
  }

  /**
   * 实时预览模式 - 优化交互性能
   */
  async previewOperation(
    pathA: PathSegment[],
    pathB: PathSegment[],
    operation: BooleanOperationType
  ): Promise<BooleanResult> {
    return this.performOperation(pathA, pathB, operation, 'realtime')
  }

  /**
   * 高精度确认模式 - 保证最终质量
   */
  async confirmOperation(
    pathA: PathSegment[],
    pathB: PathSegment[],
    operation: BooleanOperationType
  ): Promise<BooleanResult> {
    return this.performOperation(pathA, pathB, operation, 'precision')
  }

  /**
   * 批量运算 - 支持超大规模操作
   */
  async batchOperations(
    operations: Array<{
      pathA: PathSegment[]
      pathB: PathSegment[]
      operation: BooleanOperationType
      mode?: ProcessingMode
    }>
  ): Promise<BooleanResult[]> {
    const results: BooleanResult[] = []

    for (const op of operations) {
      const result = await this.performOperation(
        op.pathA,
        op.pathB,
        op.operation,
        op.mode || 'realtime'
      )
      results.push(result)
    }

    return results
  }

  /**
   * 获取性能统计
   */
  getMetrics() {
    return this.metrics.getStats()
  }

  /**
   * 清理缓存
   */
  clearCache() {
    this.cache.clear()
  }

  /**
   * 生成缓存键
   */
  private generateCacheKey(
    pathA: PathSegment[],
    pathB: PathSegment[],
    operation: BooleanOperationType,
    mode: ProcessingMode
  ): string {
    const hashA = this.hashPath(pathA)
    const hashB = this.hashPath(pathB)
    return `${hashA}_${hashB}_${operation}_${mode}`
  }

  /**
   * 路径哈希计算
   */
  private hashPath(path: PathSegment[]): string {
    // 简化版哈希，生产环境可用更复杂算法
    return path.map(seg => `${seg.type}_${seg.points.join(',')}`).join('|')
  }
}

// 单例导出
export const booleanOps = new BooleanOperations()

// 便捷方法导出
export type { BooleanOperationType, BooleanResult, PathSegment, ProcessingMode } from './types'
