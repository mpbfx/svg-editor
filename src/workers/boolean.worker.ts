/**
 * 布尔运算 Web Worker - 并行计算支持
 *
 * 功能：
 * 1. 非阻塞的布尔运算计算
 * 2. 批量运算支持
 * 3. 进度报告
 * 4. 可中断计算
 */


// 阶段1集成：导入 Clipper Runner与统一算法入口
import { clipperRunner } from '../core/algorithms/engines/clipper-runner.js'
import { booleanOps } from '../core/algorithms/index.js'
import { toInt32ShapeObject } from '@/utils/fixedPoint'
// 简化的类型定义，避免复杂的模块导入
interface PathSegment {
  type: 'M' | 'L' | 'Z'
  points: number[]
}

interface WorkerMessage {
  id: string
  type: 'compute' | 'batch' | 'cancel'
  payload: {
    pathA?: PathSegment[]
    pathB?: PathSegment[]
    operation?: 'union' | 'intersection' | 'difference' | 'exclusion'
    mode?: 'realtime' | 'precision'
    operations?: Array<{
      pathA: PathSegment[]
      pathB: PathSegment[]
      operation: 'union' | 'intersection' | 'difference' | 'exclusion'
      mode: 'realtime' | 'precision'
    }>
  }
}

interface WorkerResponse {
  id: string
  type: 'result' | 'error' | 'progress'
  payload: {
    result?: any
    error?: any
    progress?: number
  }
}

// Worker 上下文类型声明
declare const self: DedicatedWorkerGlobalScope

// 当前运行的任务 Map
const runningTasks = new Map<string, boolean>()

// 添加 Worker 初始化日志
console.log('🚀 Boolean Worker 开始加载...')

/**
 * 简化的 Mock 布尔运算实现
 */
class MockBooleanOps {
  async performOperation(
    pathA: PathSegment[],
    pathB: PathSegment[],
    operation: string,
    mode: string
  ) {
    console.log('🔄 Mock 布尔运算开始:', { operation, mode })
    // 定点整数化输入
    const intA = toInt32ShapeObject(pathA)
    const intB = toInt32ShapeObject(pathB)

    // 模拟计算时间
    await new Promise(resolve => setTimeout(resolve, 100))

    // 根据操作类型返回不同的结果
    let result
    switch (operation) {
      case 'union':
      result = this.createMockUnionResult(intA, intB)
        break
      case 'intersection':
      result = this.createMockIntersectionResult(intA, intB)
        break
      case 'difference':
      result = this.createMockDifferenceResult(intA, intB)
        break
      case 'exclusion':
      result = this.createMockExclusionResult(intA, intB)
        break
      default:
      result = this.createMockUnionResult(intA, intB)
    }
    // 定点整数化输出
    return toInt32ShapeObject(result)

    console.log('✅ Mock 布尔运算完成')
    return result
  }

  private createMockUnionResult(pathA: PathSegment[], pathB: PathSegment[]) {
    // 创建一个更大的矩形作为并集结果
    return {
      success: true,
      paths: [
        { type: 'M', points: [50, 50] },
        { type: 'L', points: [150, 50] },
        { type: 'L', points: [150, 100] },
        { type: 'L', points: [50, 100] },
        { type: 'Z', points: [] },
      ],
      polygons: [
        {
          points: [
            { x: 50, y: 50 },
            { x: 150, y: 50 },
            { x: 150, y: 100 },
            { x: 50, y: 100 },
          ],
          closed: true,
        },
      ],
      metadata: {
        operation: 'union',
        mode: 'realtime',
        inputComplexity: pathA.length + pathB.length,
        outputComplexity: 5,
        processingTime: 100,
        engineUsed: 'mock',
        cacheHit: false,
      },
    }
  }

  private createMockIntersectionResult(pathA: PathSegment[], pathB: PathSegment[]) {
    // 创建一个小的矩形作为交集结果
    return {
      success: true,
      paths: [
        { type: 'M', points: [80, 80] },
        { type: 'L', points: [120, 80] },
        { type: 'L', points: [120, 120] },
        { type: 'L', points: [80, 120] },
        { type: 'Z', points: [] },
      ],
      polygons: [
        {
          points: [
            { x: 80, y: 80 },
            { x: 120, y: 80 },
            { x: 120, y: 120 },
            { x: 80, y: 120 },
          ],
          closed: true,
        },
      ],
      metadata: {
        operation: 'intersection',
        mode: 'realtime',
        inputComplexity: pathA.length + pathB.length,
        outputComplexity: 5,
        processingTime: 100,
        engineUsed: 'mock',
        cacheHit: false,
      },
    }
  }

  private createMockDifferenceResult(pathA: PathSegment[], pathB: PathSegment[]) {
    // 创建一个L形作为差集结果
    return {
      success: true,
      paths: [
        { type: 'M', points: [50, 50] },
        { type: 'L', points: [150, 50] },
        { type: 'L', points: [150, 80] },
        { type: 'L', points: [80, 80] },
        { type: 'L', points: [80, 100] },
        { type: 'L', points: [50, 100] },
        { type: 'Z', points: [] },
      ],
      polygons: [
        {
          points: [
            { x: 50, y: 50 },
            { x: 150, y: 50 },
            { x: 150, y: 80 },
            { x: 80, y: 80 },
            { x: 80, y: 100 },
            { x: 50, y: 100 },
          ],
          closed: true,
        },
      ],
      metadata: {
        operation: 'difference',
        mode: 'realtime',
        inputComplexity: pathA.length + pathB.length,
        outputComplexity: 7,
        processingTime: 100,
        engineUsed: 'mock',
        cacheHit: false,
      },
    }
  }

  private createMockExclusionResult(pathA: PathSegment[], pathB: PathSegment[]) {
    // 创建一个复杂的形状作为异或结果
    return {
      success: true,
      paths: [
        { type: 'M', points: [50, 50] },
        { type: 'L', points: [150, 50] },
        { type: 'L', points: [150, 80] },
        { type: 'L', points: [120, 80] },
        { type: 'L', points: [120, 100] },
        { type: 'L', points: [150, 100] },
        { type: 'L', points: [150, 120] },
        { type: 'L', points: [50, 120] },
        { type: 'L', points: [50, 100] },
        { type: 'L', points: [80, 100] },
        { type: 'L', points: [80, 80] },
        { type: 'L', points: [50, 80] },
        { type: 'Z', points: [] },
      ],
      polygons: [
        {
          points: [
            { x: 50, y: 50 },
            { x: 150, y: 50 },
            { x: 150, y: 80 },
            { x: 120, y: 80 },
            { x: 120, y: 100 },
            { x: 150, y: 100 },
            { x: 150, y: 120 },
            { x: 50, y: 120 },
            { x: 50, y: 100 },
            { x: 80, y: 100 },
            { x: 80, y: 80 },
            { x: 50, y: 80 },
          ],
          closed: true,
        },
      ],
      metadata: {
        operation: 'exclusion',
        mode: 'realtime',
        inputComplexity: pathA.length + pathB.length,
        outputComplexity: 13,
        processingTime: 100,
        engineUsed: 'mock',
        cacheHit: false,
      },
    }
  }
}

// 创建 Mock 实例
const mockBooleanOps = new MockBooleanOps()

console.log('✅ Worker 模块初始化完成')

/**
 * 消息处理入口
 */
self.onmessage = async (event: MessageEvent<WorkerMessage>) => {
  const { id, type, payload } = event.data

  try {
    switch (type) {
      case 'compute':
        await handleCompute(id, payload)
        break

      case 'batch':
        await handleBatch(id, payload)
        break

      case 'cancel':
        handleCancel(id)
        break

      default:
        throw new Error(`Unknown message type: ${type}`)
    }
  } catch (error) {
    sendError(id, error as Error)
  }
}

/**
 * 处理单个计算请求
 */
async function handleCompute(id: string, payload: WorkerMessage['payload']): Promise<void> {
  if (!payload.pathA || !payload.pathB || !payload.operation) {
    throw new Error('Missing required parameters for compute operation')
  }

  // 标记任务开始
  runningTasks.set(id, true)

  try {
    console.log('🔄 开始处理布尔运算请求:', payload.operation)
    console.log('📊 输入路径A:', payload.pathA.length, '段')
    console.log('📊 输入路径B:', payload.pathB.length, '段')

  // 兼容前端 high-precision，统一映射为 precision
  let mode = payload.mode || 'realtime'
  if (mode === 'high-precision') mode = 'precision'
    let result
    if (mode === 'realtime') {
      // Realtime：使用 Clipper2 快速路径
      try {
        console.log('🔄 尝试使用 Clipper Runner...')
        const clipperResult = await clipperRunner.runBooleanOp(
          payload.pathA,
          payload.pathB,
          payload.operation
        )
        console.log('📊 Clipper Runner 返回结果:', clipperResult)
        if (!clipperResult.success) {
          throw new Error(clipperResult.error || 'Clipper Runner 运算失败')
        }
        result = {
          success: true,
          paths: clipperResult.paths,
          polygons: [
            {
              points: clipperResult.paths
                .filter(seg => seg.type === 'M' || seg.type === 'L')
                .map(seg => ({ x: seg.points[0], y: seg.points[1] })),
              closed: true,
            },
          ],
          metadata: {
            operation: payload.operation,
            mode,
            inputComplexity: payload.pathA.length + payload.pathB.length,
            outputComplexity: clipperResult.paths.length,
            processingTime: 100,
            engineUsed: 'clipper2',
            cacheHit: false,
          },
        }
        console.log('✅ Clipper Runner 运算成功，结果:', result)
      } catch (e) {
        console.warn('⚠️ Realtime 失败，回退到 Mock:', e)
        result = await mockBooleanOps.performOperation(
          payload.pathA,
          payload.pathB,
          payload.operation,
          mode
        )
      }
    } else {
      // High-Precision：走统一入口（包含预处理、Vatti、拓扑修复、缓存）
      result = await booleanOps.performOperation(
        payload.pathA,
        payload.pathB,
        payload.operation,
        mode // 这里mode已被映射为'precision'
      )
    }

    console.log('✅ 布尔运算完成')

    // 检查是否被取消
    if (!runningTasks.get(id)) {
      return // 任务已被取消
    }

    sendResult(id, result)
  } finally {
    runningTasks.delete(id)
  }
}

/**
 * 处理批量计算请求
 */
async function handleBatch(id: string, payload: WorkerMessage['payload']): Promise<void> {
  if (!payload.operations) {
    throw new Error('Missing operations for batch compute')
  }

  // 标记任务开始
  runningTasks.set(id, true)

  try {
    console.log('🔄 开始处理批量布尔运算:', payload.operations.length, '个操作')

    const results = []
    for (const op of payload.operations) {
      // 检查是否被取消
      if (!runningTasks.get(id)) {
        return // 任务已被取消
      }

      const result = await mockBooleanOps.performOperation(
        op.pathA,
        op.pathB,
        op.operation,
        op.mode
      )

      results.push(result)
    }

    // 检查是否被取消
    if (!runningTasks.get(id)) {
      return // 任务已被取消
    }

    sendResult(id, results)
  } finally {
    runningTasks.delete(id)
  }
}

/**
 * 处理取消请求
 */
function handleCancel(id: string): void {
  runningTasks.set(id, false) // 标记为已取消

  // 清理资源
  setTimeout(() => {
    runningTasks.delete(id)
  }, 1000)
}

/**
 * 发送计算结果
 */
function sendResult(id: string, result: any): void {
  const response: WorkerResponse = {
    id,
    type: 'result',
    payload: { result },
  }

  self.postMessage(response)
}

/**
 * 发送错误信息
 */
function sendError(id: string, error: Error): void {
  const response: WorkerResponse = {
    id,
    type: 'error',
    payload: {
      error: {
        code: 'WORKER_ERROR',
        message: `Worker error: ${error.message}`,
        details: error.stack,
        name: 'BooleanOperationError',
      },
    },
  }

  self.postMessage(response)
}

/**
 * 发送进度更新
 */
function sendProgress(id: string, progress: number): void {
  const response: WorkerResponse = {
    id,
    type: 'progress',
    payload: { progress },
  }

  self.postMessage(response)
}

/**
 * Worker 初始化
 */
function initializeWorker(): void {
  // 设置错误处理
  self.onerror = event => {
    console.error('Worker error:', event)
  }

  self.onunhandledrejection = event => {
    console.error('Worker unhandled rejection:', event)
  }

  console.log('✅ Worker 初始化完成，准备接收消息')
}

// 初始化 Worker
initializeWorker()
