/**
 * Clipper Runner 封装
 * 提供统一的布尔运算接口，支持 4 种基本运算
 */

import { postprocessResult } from '../postprocess'
import { preprocessPaths } from '../preprocess'
import { BooleanOperationType, PathSegment } from '../types'

import { loadClipper2, getClipper2Status } from './clipper2-wasm'

export interface ClipperRunnerResult {
  success: boolean
  paths: PathSegment[]
  error?: string
}

export class ClipperRunner {
  private clipper2Module: any = null
  private isInitialized = false

  /**
   * 初始化 Clipper Runner
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return
    }

    try {
      console.log('🔄 初始化 Clipper Runner...')
      this.clipper2Module = await loadClipper2()
      this.isInitialized = true
      console.log('✅ Clipper Runner 初始化完成')
    } catch (error) {
      console.error('❌ Clipper Runner 初始化失败:', error)
      throw error
    }
  }

  /**
   * 统一的布尔运算接口
   */
  async runBooleanOp(
    pathsA: PathSegment[],
    pathsB: PathSegment[],
    opType: BooleanOperationType
  ): Promise<ClipperRunnerResult> {
    try {
      // 确保已初始化
      if (!this.isInitialized) {
        await this.initialize()
      }

      console.log(`🔄 执行 ${opType} 布尔运算`)
      console.log('📊 输入路径A:', pathsA.length, '段')
      console.log('📊 输入路径B:', pathsB.length, '段')

      // 1. Preprocess - 坐标整数化和闭合化
      const preprocessResult = await preprocessPaths(pathsA, pathsB, 'realtime')
      const processedA = preprocessResult.processedA
      const processedB = preprocessResult.processedB

      console.log('📐 预处理完成')

      // 2. 转换为 Clipper2 需要的格式
      const clipperPathsA = this._convertPolygonsToClipperFormat(processedA)
      const clipperPathsB = this._convertPolygonsToClipperFormat(processedB)

      // 3. 执行布尔运算
      let result: number[]
      switch (opType) {
        case 'union':
          result = this.clipper2Module.union(clipperPathsA, clipperPathsB)
          break
        case 'intersection':
          result = this.clipper2Module.intersect(clipperPathsA, clipperPathsB)
          break
        case 'difference':
          result = this.clipper2Module.subtract(clipperPathsA, clipperPathsB)
          break
        case 'exclusion':
          result = this.clipper2Module.xor(clipperPathsA, clipperPathsB)
          break
        default:
          throw new Error(`不支持的布尔运算类型: ${opType}`)
      }

      console.log('✅ Clipper2 运算完成')

      // 4. 转换回 PathSegment 格式
      const resultPaths = this._convertFromClipperFormat(result)

      // 5. Postprocess - 浮点还原和去零面积
      const processedResult = await postprocessResult(
        [
          {
            points: resultPaths.map((seg, index) => ({ x: seg.points[0], y: seg.points[1] })),
            closed: true,
          },
        ],
        'realtime'
      )

      console.log('📐 后处理完成，结果路径数:', processedResult.paths.length)

      return {
        success: true,
        paths: processedResult.paths,
      }
    } catch (error) {
      console.error('❌ 布尔运算失败:', error)
      return {
        success: false,
        paths: [],
        error: error instanceof Error ? error.message : '未知错误',
      }
    }
  }

  /**
   * 转换为 Clipper2 需要的格式
   */
  private _convertToClipperFormat(paths: PathSegment[]): number[] {
    const result: number[] = []

    for (const segment of paths) {
      if (segment.type === 'M' || segment.type === 'L') {
        result.push(segment.points[0], segment.points[1])
      }
      // 忽略 Z 命令，Clipper2 会自动闭合
    }

    return result
  }

  /**
   * 将多边形转换为 Clipper2 需要的格式
   */
  private _convertPolygonsToClipperFormat(polygons: any[]): number[] {
    const result: number[] = []

    for (const polygon of polygons) {
      if (polygon.points && polygon.points.length > 0) {
        for (const point of polygon.points) {
          result.push(point.x, point.y)
        }
        // 闭合多边形 - 只有当第一个点和最后一个点不同时才添加
        if (polygon.closed && polygon.points.length > 0) {
          const firstPoint = polygon.points[0]
          const lastPoint = polygon.points[polygon.points.length - 1]
          if (firstPoint.x !== lastPoint.x || firstPoint.y !== lastPoint.y) {
            result.push(firstPoint.x, firstPoint.y)
          }
        }
      }
    }

    return result
  }

  /**
   * 从 Clipper2 格式转换回 PathSegment
   */
  private _convertFromClipperFormat(clipperResult: number[]): PathSegment[] {
    const paths: PathSegment[] = []

    if (clipperResult.length < 4) {
      return paths
    }

    // 确保数组长度是偶数
    const validLength = Math.floor(clipperResult.length / 2) * 2

    // 添加起始点
    paths.push({
      type: 'M',
      points: [clipperResult[0], clipperResult[1]],
    })

    // 添加线段
    for (let i = 2; i < validLength; i += 2) {
      const x = clipperResult[i]
      const y = clipperResult[i + 1]

      // 检查坐标是否有效
      if (x !== undefined && y !== undefined && !isNaN(x) && !isNaN(y)) {
        paths.push({
          type: 'L',
          points: [x, y],
        })
      }
    }

    // 闭合路径
    paths.push({
      type: 'Z',
      points: [],
    })

    return paths
  }

  /**
   * 获取引擎状态
   */
  getStatus(): string {
    return getClipper2Status()
  }

  /**
   * 检查是否已初始化
   */
  isReady(): boolean {
    return this.isInitialized
  }
}

// 创建单例实例
export const clipperRunner = new ClipperRunner()

// 导出便捷函数
export const runBooleanOp = (
  pathsA: PathSegment[],
  pathsB: PathSegment[],
  opType: BooleanOperationType
) => clipperRunner.runBooleanOp(pathsA, pathsB, opType)
