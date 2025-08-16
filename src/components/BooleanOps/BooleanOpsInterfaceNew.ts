/* eslint-disable @typescript-eslint/no-explicit-any */
import { ShapeObject, BooleanResult } from '@/types'
import { AdvancedBooleanUtils } from '@/utils/boolean-ops/advancedBooleanUtils'
import { StableBooleanUtils } from '@/utils/boolean-ops/stableBooleanUtils'
import { UniversalBooleanUtils } from '@/utils/boolean-ops/universalBooleanUtils'

/**
 * 布尔运算组对外暴露的标准化接口
 * 用于与其他组（UI/UX、状态管理、撤销重做等）进行集成
 * 🌟 现已支持任意图形的布尔运算！
 */
export interface BooleanOpsInterface {
  // 核心布尔运算功能
  performBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): Promise<BooleanResult>

  // 🌟 新增：通用布尔运算 - 支持任意图形
  performUniversalBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): Promise<BooleanResult>

  // 🌟 新增：稳定布尔运算 - 带容错机制
  performStableBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor',
    options?: {
      maxRetries?: number
      toleranceLevel?: 'strict' | 'normal' | 'loose'
      fallbackStrategy?: 'approximate' | 'simplified' | 'abort'
    }
  ): Promise<BooleanResult>

  // 🌟 新增：批量布尔运算
  performBatchBooleanOperation(
    shapes: ShapeObject[],
    opType: 'union' | 'intersect' | 'subtract' | 'xor',
    strategy?: 'sequential' | 'hierarchical' | 'optimized'
  ): Promise<BooleanResult[]>

  // 🌟 新增：验证图形是否支持布尔运算
  canPerformBooleanOnShapes(shape1: ShapeObject, shape2: ShapeObject): boolean

  // 🌟 新增：获取支持的图形类型
  getSupportedShapeTypes(): string[]

  // 状态管理接口
  getSelectedShapes(): ShapeObject[]
  setSelectedShapes(shapes: ShapeObject[]): void
  clearSelection(): void

  // 撤销重做接口
  createSnapshot(): string
  restoreSnapshot(snapshot: string): boolean

  // UI状态接口
  getBooleanOpsState(): BooleanOpsState
  setBooleanOpsState(state: Partial<BooleanOpsState>): void

  // 事件通知接口
  onSelectionChange(callback: (shapes: ShapeObject[]) => void): void
  onBooleanOperationComplete(callback: (result: BooleanResult) => void): void
  onStateChange(callback: (state: BooleanOpsState) => void): void
}

/**
 * 布尔运算组的状态接口
 */
export interface BooleanOpsState {
  selectedShapes: ShapeObject[]
  canPerformBoolean: boolean
  lastOperation: {
    type: 'union' | 'intersect' | 'subtract' | 'xor' | null
    result: BooleanResult | null
    timestamp: number
  }
  isProcessing: boolean
}

/**
 * 🌟 增强的布尔运算组实现类 - 支持任意图形
 */
export class BooleanOpsManager implements BooleanOpsInterface {
  private selectedShapes: ShapeObject[] = []
  private state: BooleanOpsState = {
    selectedShapes: [],
    canPerformBoolean: false,
    lastOperation: {
      type: null,
      result: null,
      timestamp: 0,
    },
    isProcessing: false,
  }

  private selectionCallbacks: Array<(shapes: ShapeObject[]) => void> = []
  private operationCallbacks: Array<(result: BooleanResult) => void> = []
  private stateCallbacks: Array<(state: BooleanOpsState) => void> = []

  // 🌟 核心布尔运算功能 - 现在支持任意图形
  async performBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): Promise<BooleanResult> {
    console.log('🎯 执行核心布尔运算 - 自动选择最佳算法')

    // 自动选择最适合的算法
    if (this.shouldUseStableAlgorithm(shape1, shape2)) {
      console.log('🔒 使用稳定算法')
      return await this.performStableBooleanOperation(shape1, shape2, opType)
    } else {
      console.log('🌟 使用通用算法')
      return await this.performUniversalBooleanOperation(shape1, shape2, opType)
    }
  }

  // 🌟 通用布尔运算 - 支持任意图形
  async performUniversalBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): Promise<BooleanResult> {
    this.state.isProcessing = true
    this.notifyStateChange()

    try {
      console.log('🌟 调用通用布尔运算')
      const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
        shape1,
        shape2,
        opType
      )

      this.state.lastOperation = {
        type: opType,
        result,
        timestamp: Date.now(),
      }

      this.notifyOperationComplete(result)
      return result
    } catch (error) {
      const errorResult: BooleanResult = {
        success: false,
        pathData: '',
        error: error instanceof Error ? error.message : '通用布尔运算失败',
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
      return errorResult
    } finally {
      this.state.isProcessing = false
      this.notifyStateChange()
    }
  }

  // 🌟 稳定布尔运算 - 带容错机制
  async performStableBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor',
    options?: {
      maxRetries?: number
      toleranceLevel?: 'strict' | 'normal' | 'loose'
      fallbackStrategy?: 'approximate' | 'simplified' | 'abort'
    }
  ): Promise<BooleanResult> {
    this.state.isProcessing = true
    this.notifyStateChange()

    try {
      console.log('🔒 调用稳定布尔运算')
      const result = await StableBooleanUtils.performStableBooleanOperation(
        shape1,
        shape2,
        opType,
        options
      )

      this.state.lastOperation = {
        type: opType,
        result,
        timestamp: Date.now(),
      }

      this.notifyOperationComplete(result)
      return result
    } catch (error) {
      const errorResult: BooleanResult = {
        success: false,
        pathData: '',
        error: error instanceof Error ? error.message : '稳定布尔运算失败',
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
      return errorResult
    } finally {
      this.state.isProcessing = false
      this.notifyStateChange()
    }
  }

  // 🌟 批量布尔运算
  async performBatchBooleanOperation(
    shapes: ShapeObject[],
    opType: 'union' | 'intersect' | 'subtract' | 'xor',
    strategy?: 'sequential' | 'hierarchical' | 'optimized'
  ): Promise<BooleanResult[]> {
    this.state.isProcessing = true
    this.notifyStateChange()

    try {
      console.log('📦 调用批量布尔运算')
      const results = await AdvancedBooleanUtils.performBatchBooleanOperation(
        shapes,
        opType,
        strategy
      )

      // 更新最后一个成功的操作
      const successResults = results.filter(r => r.success)
      const lastSuccessResult = successResults[successResults.length - 1]
      if (lastSuccessResult) {
        this.state.lastOperation = {
          type: opType,
          result: lastSuccessResult,
          timestamp: Date.now(),
        }
      }

      // 通知每个完成的操作
      results.forEach(result => this.notifyOperationComplete(result))

      return results
    } catch (error) {
      const errorResult: BooleanResult = {
        success: false,
        pathData: '',
        error: error instanceof Error ? error.message : '批量布尔运算失败',
        operationType: opType,
        inputShapes: shapes,
        timestamp: Date.now(),
      }
      return [errorResult]
    } finally {
      this.state.isProcessing = false
      this.notifyStateChange()
    }
  }

  // 🌟 验证图形是否支持布尔运算
  canPerformBooleanOnShapes(shape1: ShapeObject, shape2: ShapeObject): boolean {
    return UniversalBooleanUtils.canPerformBooleanOperation(shape1, shape2)
  }

  // 🌟 获取支持的图形类型
  getSupportedShapeTypes(): string[] {
    return UniversalBooleanUtils.getSupportedShapeTypes()
  }

  // 🌟 判断是否应该使用稳定算法
  private shouldUseStableAlgorithm(shape1: ShapeObject, shape2: ShapeObject): boolean {
    // 复杂图形或精度要求高的情况使用稳定算法
    const complexTypes = ['path', 'polygon']
    const hasComplexShape = complexTypes.includes(shape1.type) || complexTypes.includes(shape2.type)

    // 检查图形尺寸是否很小（需要高精度）
    const bbox1 = UniversalBooleanUtils.calculateBoundingBox(shape1)
    const bbox2 = UniversalBooleanUtils.calculateBoundingBox(shape2)
    const hasSmallShape =
      bbox1.width < 10 || bbox1.height < 10 || bbox2.width < 10 || bbox2.height < 10

    return hasComplexShape || hasSmallShape
  }

  // 状态管理接口
  getSelectedShapes(): ShapeObject[] {
    return [...this.selectedShapes]
  }

  setSelectedShapes(shapes: ShapeObject[]): void {
    this.selectedShapes = [...shapes]
    this.state.selectedShapes = [...shapes]
    this.state.canPerformBoolean = shapes.length === 2
    this.notifySelectionChange()
    this.notifyStateChange()
  }

  clearSelection(): void {
    this.selectedShapes = []
    this.state.selectedShapes = []
    this.state.canPerformBoolean = false
    this.notifySelectionChange()
    this.notifyStateChange()
  }

  // 撤销重做接口
  createSnapshot(): string {
    return JSON.stringify({
      selectedShapes: this.selectedShapes,
      state: this.state,
    })
  }

  restoreSnapshot(snapshot: string): boolean {
    try {
      const data = JSON.parse(snapshot)
      this.selectedShapes = data.selectedShapes || []
      this.state = { ...this.state, ...data.state }
      this.notifySelectionChange()
      this.notifyStateChange()
      return true
    } catch (error) {
      console.error('恢复快照失败:', error)
      return false
    }
  }

  // UI状态接口
  getBooleanOpsState(): BooleanOpsState {
    return { ...this.state }
  }

  setBooleanOpsState(newState: Partial<BooleanOpsState>): void {
    this.state = { ...this.state, ...newState }
    this.notifyStateChange()
  }

  // 事件通知接口
  onSelectionChange(callback: (shapes: ShapeObject[]) => void): void {
    this.selectionCallbacks.push(callback)
  }

  onBooleanOperationComplete(callback: (result: BooleanResult) => void): void {
    this.operationCallbacks.push(callback)
  }

  onStateChange(callback: (state: BooleanOpsState) => void): void {
    this.stateCallbacks.push(callback)
  }

  // 私有通知方法
  private notifySelectionChange(): void {
    this.selectionCallbacks.forEach(callback => callback(this.getSelectedShapes()))
  }

  private notifyOperationComplete(result: BooleanResult): void {
    this.operationCallbacks.forEach(callback => callback(result))
  }

  private notifyStateChange(): void {
    this.stateCallbacks.forEach(callback => callback(this.getBooleanOpsState()))
  }

  // 🌟 实用工具方法
  public getOperationName(opType: 'union' | 'intersect' | 'subtract' | 'xor'): string {
    return UniversalBooleanUtils.getOperationTypeName(opType)
  }

  public getShapeTypeName(shapeType: string): string {
    return UniversalBooleanUtils.getShapeTypeName(shapeType)
  }

  public generateOperationReport(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor',
    result: BooleanResult
  ): string {
    return UniversalBooleanUtils.generateOperationReport(shape1, shape2, opType, result)
  }

  // 🌟 创建测试图形
  public createTestShapes() {
    return UniversalBooleanUtils.createTestShapes()
  }

  // 🌟 创建复杂测试场景
  public createComplexTestScenario() {
    return AdvancedBooleanUtils.createComplexTestScenario()
  }

  // 🌟 验证运算结果
  public validateResult(result: BooleanResult) {
    return StableBooleanUtils.validateResult(result)
  }
}

// 创建全局实例
export const booleanOpsManager = new BooleanOpsManager()

/**
 * 与其他组的集成接口
 */
export interface IntegrationInterface {
  // 与UI/UX组的集成
  uiIntegration: {
    getToolbarConfig(): any
    getPanelConfig(): any
  }

  // 与状态管理组的集成
  stateIntegration: {
    getStateKey(): string
    getStateData(): any
    setStateData(data: any): void
  }

  // 与撤销重做组的集成
  historyIntegration: {
    createHistoryEntry(): any
    restoreHistoryEntry(entry: any): boolean
  }
}

export default BooleanOpsManager
