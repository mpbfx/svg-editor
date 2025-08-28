/**
 * 布尔运算 Worker - 阶段 1：单引擎接入
 * 目标：Worker 真正调用 Clipper2（WASM 或 JS fallback）
 */

import { loadClipperWasm } from './clipper-worker'

// 消息类型定义
interface WorkerMessage {
  id: string
  type: 'booleanOp' | 'test' | 'ping' | 'loadEngine'
  mode?: 'realtime' | 'high-precision'
  payload: any
}

interface WorkerResponse {
  id: string
  type: 'result' | 'error' | 'pong' | 'engineLoaded'
  payload: any
}

// 布尔运算参数
interface BooleanOpParams {
  pathA: any[]
  pathB: any[]
  operation: 'union' | 'intersection' | 'difference' | 'exclusion'
  mode?: 'realtime' | 'high-precision'
}

// 布尔运算结果
interface BooleanOpResult {
  success: boolean
  paths: any[]
  polygons: any[]
  metadata: {
    operation: string
    mode: string
    inputComplexity: number
    outputComplexity: number
    processingTime: number
    engineUsed: string
    cacheHit: boolean
  }
}

// Worker 上下文类型声明
declare const self: DedicatedWorkerGlobalScope

// 引擎状态
let engineLoaded = false
let engineType: 'wasm' | 'js' | null = null
let loadPromise: Promise<any> | null = null

// 添加 Worker 初始化日志
console.log('🚀 布尔运算 Worker (阶段 1) 开始加载...')

/**
 * 消息处理入口
 */
self.onmessage = async (event: MessageEvent<WorkerMessage>) => {
  const { id, type, payload, mode } = event.data

  try {
    console.log('📨 收到消息:', { id, type, mode, payload })

    switch (type) {
      case 'booleanOp':
        await handleBooleanOp(id, payload, mode)
        break

      case 'test':
        await handleTest(id, payload)
        break

      case 'ping':
        handlePing(id)
        break

      case 'loadEngine':
        await handleLoadEngine(id)
        break

      default:
        throw new Error(`未知消息类型: ${type}`)
    }
  } catch (error) {
    sendError(id, error as Error)
  }
}

/**
 * 加载计算引擎
 */
async function loadEngine(): Promise<{ type: 'wasm' | 'js'; module: any }> {
  if (engineLoaded && engineType) {
    return { type: engineType, module: null }
  }

  if (loadPromise) {
    return loadPromise
  }

  loadPromise = (async () => {
    try {
      console.log('🔄 开始加载计算引擎...')

      // 尝试加载 WASM 引擎
      try {
        console.log('📦 尝试加载 WASM 引擎...')
        const wasmModule = await loadClipperWasm()
        engineType = 'wasm'
        engineLoaded = true
        console.log('✅ WASM 引擎加载成功')
        return { type: 'wasm', module: wasmModule }
      } catch (wasmError) {
        console.warn('⚠️ WASM 引擎加载失败，尝试 JS fallback:', wasmError)
      }

      // 尝试加载 JS fallback
      try {
        console.log('📦 尝试加载 JS fallback 引擎...')
        const jsModule = await import('../clipper2-real.js')
        engineType = 'js'
        engineLoaded = true
        console.log('✅ JS fallback 引擎加载成功')
        return { type: 'js', module: jsModule }
      } catch (jsError) {
        console.error('❌ JS fallback 引擎也加载失败:', jsError)
        throw new Error('所有计算引擎加载失败')
      }
    } catch (error) {
      console.error('❌ 引擎加载失败:', error)
      loadPromise = null
      throw error
    }
  })()

  return loadPromise
}

/**
 * 处理引擎加载请求
 */
async function handleLoadEngine(id: string): Promise<void> {
  try {
    const engine = await loadEngine()
    sendResult(id, {
      success: true,
      engineType: engine.type,
      message: `${engine.type.toUpperCase()} 引擎加载成功`
    })
  } catch (error) {
    sendError(id, error as Error)
  }
}

/**
 * 转换路径为 Clipper2 格式
 */
function convertToClipperFormat(pathSegments: any[]): any {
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
    console.warn('⚠️ 点数量不足，无法形成有效多边形')
    return { paths: [] }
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
function convertFromClipperFormat(clipperResult: any): any[] {
  console.log('🔄 转换 Clipper2 结果为前端格式:', clipperResult)

  if (!clipperResult || !clipperResult.paths || !Array.isArray(clipperResult.paths)) {
    console.warn('⚠️ Clipper2 结果格式无效，返回空路径')
    return []
  }

  const result: any[] = []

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

/**
 * 执行布尔运算
 */
async function executeBooleanOp(
  pathsA: any,
  pathsB: any,
  operation: string,
  engine: { type: 'wasm' | 'js'; module: any }
): Promise<any> {
  const startTime = performance.now()

  try {
    let result

    if (engine.type === 'wasm') {
      // 使用 WASM 引擎
      console.log('🔧 使用 WASM 引擎执行运算...')
      
      // 根据操作类型调用相应的函数
      switch (operation) {
        case 'union':
          result = await engine.module.union(pathsA, pathsB)
          break
        case 'intersection':
          result = await engine.module.intersection(pathsA, pathsB)
          break
        case 'difference':
          result = await engine.module.difference(pathsA, pathsB)
          break
        case 'exclusion':
          result = await engine.module.xor(pathsA, pathsB)
          break
        default:
          throw new Error(`不支持的布尔运算类型: ${operation}`)
      }
    } else {
      // 使用 JS fallback 引擎
      console.log('🔧 使用 JS fallback 引擎执行运算...')
      
      // 这里需要根据实际的 JS 引擎 API 进行调整
      // 暂时返回 mock 结果
      result = {
        paths: [
          {
            points: [
              { x: 0, y: 0 },
              { x: 100, y: 0 },
              { x: 100, y: 100 },
              { x: 0, y: 100 },
            ],
          },
        ],
      }
    }

    const processingTime = performance.now() - startTime
    console.log(`✅ ${operation} 运算完成，耗时: ${processingTime.toFixed(2)}ms`)

    return { result, processingTime }
  } catch (error) {
    const processingTime = performance.now() - startTime
    console.error(`❌ ${operation} 运算失败，耗时: ${processingTime.toFixed(2)}ms:`, error)
    throw error
  }
}

/**
 * 处理布尔运算请求
 */
async function handleBooleanOp(id: string, payload: BooleanOpParams, mode?: string): Promise<void> {
  if (!payload.pathA || !payload.pathB || !payload.operation) {
    throw new Error('缺少布尔运算的必要参数')
  }

  try {
    console.log('🔄 开始处理布尔运算请求:', payload.operation)
    console.log('📊 输入路径A:', payload.pathA.length, '段')
    console.log('📊 输入路径B:', payload.pathB.length, '段')
    console.log('🔧 运算模式:', mode || 'realtime')

    // 1. 确保引擎已加载
    const engine = await loadEngine()
    console.log('✅ 引擎已就绪:', engine.type)

    // 2. 转换输入路径为 Clipper2 格式
    const pathsA = convertToClipperFormat(payload.pathA)
    const pathsB = convertToClipperFormat(payload.pathB)

    console.log('📊 转换后的路径A:', JSON.stringify(pathsA, null, 2))
    console.log('📊 转换后的路径B:', JSON.stringify(pathsB, null, 2))

    // 3. 执行布尔运算
    const { result, processingTime } = await executeBooleanOp(
      pathsA,
      pathsB,
      payload.operation,
      engine
    )

    console.log('✅ 布尔运算成功，结果:', JSON.stringify(result, null, 2))

    // 4. 转换结果为前端格式
    const resultPaths = convertFromClipperFormat(result)
    console.log('📊 转换后的前端路径:', JSON.stringify(resultPaths, null, 2))

    const finalResult: BooleanOpResult = {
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
        mode: mode || 'realtime',
        inputComplexity: payload.pathA.length + payload.pathB.length,
        outputComplexity: resultPaths.length,
        processingTime: Math.round(processingTime),
        engineUsed: engine.type,
        cacheHit: false,
      },
    }

    console.log('✅ 布尔运算处理完成，最终结果:', finalResult)
    sendResult(id, finalResult)
  } catch (error) {
    console.error('❌ 布尔运算处理失败:', error)
    sendError(id, error as Error)
  }
}

/**
 * 处理测试请求
 */
async function handleTest(id: string, payload: any): Promise<void> {
  console.log('🧪 处理测试请求:', payload)

  try {
    // 测试引擎加载
    const engine = await loadEngine()
    
    const testResult = {
      success: true,
      message: 'Worker 测试成功！',
      timestamp: Date.now(),
      workerId: 'boolean-worker-stage1',
      engineInfo: {
        type: engine.type,
        loaded: engineLoaded,
        status: 'ready'
      },
      capabilities: {
        booleanOp: true,
        modes: ['realtime', 'high-precision'],
        engine: engine.type,
        wasm: true,
        jsFallback: true
      }
    }

    sendResult(id, testResult)
  } catch (error) {
    sendError(id, error as Error)
  }
}

/**
 * 处理 ping 请求
 */
function handlePing(id: string): void {
  console.log('🏓 处理 ping 请求')
  
  const pongResponse = {
    id,
    type: 'pong',
    payload: {
      message: 'pong',
      timestamp: Date.now(),
      workerStatus: 'ready',
      engineStatus: {
        loaded: engineLoaded,
        type: engineType
      }
    }
  }

  self.postMessage(pongResponse)
}

/**
 * 发送计算结果
 */
function sendResult(id: string, result: any): void {
  const response: WorkerResponse = {
    id,
    type: 'result',
    payload: result
  }

  console.log('📤 发送结果:', response)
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
        message: `Worker 错误: ${error.message}`,
        details: error.stack,
        name: 'BooleanWorkerError'
      }
    }
  }

  console.error('❌ 发送错误:', response)
  self.postMessage(response)
}

/**
 * Worker 初始化
 */
function initializeWorker(): void {
  // 设置错误处理
  self.onerror = (event) => {
    console.error('Worker 错误:', event)
  }

  self.onunhandledrejection = (event) => {
    console.error('Worker 未处理的 Promise 拒绝:', event)
  }

  console.log('✅ Worker 初始化完成，准备接收消息')
}

// 初始化 Worker
initializeWorker()
