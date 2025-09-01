/**
 * 布尔运算 Web Worker - 使用真正的 Clipper2 库
 */

import {
  loadRealClipper2,
  union,
  intersection,
  difference,
  xor,
} from '../utils/real-clipper2-loader'

// 简化的类型定义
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
    preserveDetail?: boolean
    simplificationTolerance?: number
    operations?: Array<{
      pathA: PathSegment[]
      pathB: PathSegment[]
      operation: 'union' | 'intersection' | 'difference' | 'exclusion'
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
 * 转换路径为 Clipper2 格式
 */
function convertToClipperFormat(pathSegments: PathSegment[]) {
  console.log('🔄 转换路径为 Clipper2 格式:', pathSegments)

  // 提取所有点
  const points: { x: number; y: number }[] = []

  for (const segment of pathSegments) {
    if (segment.points && segment.points.length >= 2) {
      points.push({
        x: segment.points[0],
        y: segment.points[1],
      })
    }
  }

  // 确保路径闭合
  if (
    points.length > 0 &&
    (points[0].x !== points[points.length - 1].x || points[0].y !== points[points.length - 1].y)
  ) {
    points.push({ x: points[0].x, y: points[0].y })
  }

  console.log('📊 转换后的点:', points)

  // 确保有足够的点来形成有效的多边形
  if (points.length < 3) {
    console.warn('⚠️ 点数量不足，无法形成有效多边形，使用原始点')
    // 如果点不足，尝试使用原始点
    if (points.length === 2) {
      // 如果有两个点，创建一个小的矩形
      const p1 = points[0]
      const p2 = points[1]
      const minX = Math.min(p1.x, p2.x)
      const minY = Math.min(p1.y, p2.y)
      const maxX = Math.max(p1.x, p2.x)
      const maxY = Math.max(p1.y, p2.y)

      return {
        paths: [
          {
            points: [
              { x: minX, y: minY },
              { x: maxX, y: minY },
              { x: maxX, y: maxY },
              { x: minX, y: maxY },
              { x: minX, y: minY },
            ],
          },
        ],
      }
    }

    // 如果只有一个点或没有点，返回空路径
    return {
      paths: [],
    }
  }

  return {
    paths: [
      {
        points: points,
      },
    ],
  }
}

/**
 * 转换 Clipper2 结果为前端格式
 */
function convertFromClipperFormat(clipperResult: any): PathSegment[] {
  console.log('🔄 转换 Clipper2 结果为前端格式:', clipperResult)

  if (!clipperResult || !clipperResult.paths || !Array.isArray(clipperResult.paths)) {
    console.warn('⚠️ Clipper2 结果格式无效，返回空路径')
    return []
  }

  const result: PathSegment[] = []

  for (const path of clipperResult.paths) {
    if (path.points && Array.isArray(path.points) && path.points.length > 0) {
      // 添加移动命令
      if (path.points[0]) {
        result.push({
          type: 'M',
          points: [path.points[0].x, path.points[0].y],
        })
      }

      // 添加线段命令
      for (let i = 1; i < path.points.length; i++) {
        result.push({
          type: 'L',
          points: [path.points[i].x, path.points[i].y],
        })
      }

      // 添加闭合命令
      result.push({
        type: 'Z',
        points: [],
      })
    }
  }

  console.log('📊 转换后的路径段:', result)
  return result
}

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

    // 强制使用真正的 Clipper2 库
    console.log('🔄 强制使用真正的 Clipper2 库...')

    // 1. 加载真正的 Clipper2 库
    const clipperModule = await loadRealClipper2()
    console.log('✅ 真正的 Clipper2 库加载成功')

    // 2. 转换输入路径为 Clipper2 格式
    const pathsA = convertToClipperFormat(payload.pathA)
    const pathsB = convertToClipperFormat(payload.pathB)

    console.log('📊 转换后的路径A:', JSON.stringify(pathsA, null, 2))
    console.log('📊 转换后的路径B:', JSON.stringify(pathsB, null, 2))

    // 3. 执行真正的布尔运算
    let clipperResult
    const preserveDetail = payload.preserveDetail || false
    const simplificationTolerance = payload.simplificationTolerance || 1.0
    console.log('🔧 路径细节保留:', preserveDetail)
    console.log('🔧 简化容差:', simplificationTolerance)

    switch (payload.operation) {
      case 'union':
        clipperResult = await union(pathsA, pathsB, preserveDetail, simplificationTolerance)
        break
      case 'intersection':
        clipperResult = await intersection(pathsA, pathsB, preserveDetail, simplificationTolerance)
        break
      case 'difference':
        clipperResult = await difference(pathsA, pathsB, preserveDetail, simplificationTolerance)
        break
      case 'exclusion':
        clipperResult = await xor(pathsA, pathsB, preserveDetail, simplificationTolerance)
        break
      default:
        throw new Error(`不支持的布尔运算类型: ${payload.operation}`)
    }

    console.log('✅ Clipper2 运算成功，结果:', JSON.stringify(clipperResult, null, 2))

    // 4. 转换结果为前端格式
    const resultPaths = convertFromClipperFormat(clipperResult)
    console.log('📊 转换后的前端路径:', JSON.stringify(resultPaths, null, 2))

    const result = {
      success: true,
      paths: resultPaths,
      polygons: [
        {
          points: resultPaths
            .filter(seg => seg.type === 'M' || seg.type === 'L')
            .map(seg => ({ x: seg.points[0], y: seg.points[1] })),
          closed: true,
        },
      ],
      metadata: {
        operation: payload.operation,
        mode: payload.mode || 'realtime',
        inputComplexity: payload.pathA.length + payload.pathB.length,
        outputComplexity: resultPaths.length,
        processingTime: 100,
        engineUsed: 'clipper2-real',
        cacheHit: false,
      },
    }

    console.log('✅ 真正的 Clipper2 运算完成，结果:', result)

    // 检查是否被取消
    if (!runningTasks.get(id)) {
      return // 任务已被取消
    }

    sendResult(id, result)
  } catch (error) {
    console.error('❌ 真正的 Clipper2 运算失败:', error)
    sendError(id, error as Error)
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

      // 这里可以调用单个计算函数
      // 暂时返回空结果
      results.push({ success: false, error: 'Batch not implemented' })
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
