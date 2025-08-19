/**
 * Mock 布尔运算实现 - 用于测试和演示
 * 返回固定的矩形结果，确保 Worker 通信链路正常工作
 */

import { BooleanOperationType, BooleanResult, PathSegment, ProcessingMode } from './types'

/**
 * Mock 布尔运算 - 返回固定的矩形结果
 */
export class MockBooleanOps {
  /**
   * 执行布尔运算
   */
  async performOperation(
    pathA: PathSegment[],
    pathB: PathSegment[],
    operation: BooleanOperationType,
    mode: ProcessingMode = 'realtime'
  ): Promise<BooleanResult> {
    // 模拟计算延迟
    await new Promise(resolve => setTimeout(resolve, 100))

    // 根据操作类型返回不同的 Mock 结果
    let mockResult: PathSegment[]

    switch (operation) {
      case 'union':
        mockResult = this.createMockUnionResult()
        break
      case 'intersection':
        mockResult = this.createMockIntersectionResult()
        break
      case 'difference':
        mockResult = this.createMockDifferenceResult()
        break
      case 'exclusion':
        mockResult = this.createMockExclusionResult()
        break
      default:
        mockResult = this.createMockUnionResult()
    }

    return {
      success: true,
      paths: mockResult,
      polygons: [
        {
          points: [
            { x: 10, y: 10 },
            { x: 80, y: 10 },
            { x: 80, y: 60 },
            { x: 10, y: 60 },
          ],
          closed: true,
        },
      ],
      metadata: {
        operation,
        mode,
        inputComplexity: pathA.length + pathB.length,
        outputComplexity: mockResult.length,
        processingTime: 100,
        engineUsed: 'mock',
        cacheHit: false,
      },
    }
  }

  /**
   * 创建 Mock 并集结果
   */
  private createMockUnionResult(): PathSegment[] {
    // 基于输入图形的位置生成更合理的结果
    return [
      { type: 'M', points: [20, 20] },
      { type: 'L', points: [120, 20] },
      { type: 'L', points: [120, 80] },
      { type: 'L', points: [20, 80] },
      { type: 'Z', points: [] },
    ]
  }

  /**
   * 创建 Mock 交集结果
   */
  private createMockIntersectionResult(): PathSegment[] {
    return [
      { type: 'M', points: [30, 30] },
      { type: 'L', points: [50, 30] },
      { type: 'L', points: [50, 50] },
      { type: 'L', points: [30, 50] },
      { type: 'Z', points: [] },
    ]
  }

  /**
   * 创建 Mock 差集结果
   */
  private createMockDifferenceResult(): PathSegment[] {
    return [
      { type: 'M', points: [10, 10] },
      { type: 'L', points: [30, 10] },
      { type: 'L', points: [30, 50] },
      { type: 'L', points: [10, 50] },
      { type: 'Z', points: [] },
    ]
  }

  /**
   * 创建 Mock 异或结果
   */
  private createMockExclusionResult(): PathSegment[] {
    return [
      { type: 'M', points: [10, 10] },
      { type: 'L', points: [30, 10] },
      { type: 'L', points: [30, 50] },
      { type: 'L', points: [10, 50] },
      { type: 'Z', points: [] },
      { type: 'M', points: [50, 30] },
      { type: 'L', points: [70, 30] },
      { type: 'L', points: [70, 50] },
      { type: 'L', points: [50, 50] },
      { type: 'Z', points: [] },
    ]
  }
}

// 导出 Mock 实例
export const mockBooleanOps = new MockBooleanOps()
