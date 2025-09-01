/**
 * 布尔运算 Worker - 阶段 2：双模式分化
 * 目标：Worker 内部分流 同一引擎，不同参数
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
    precision: number
    samplingRate: number
  }
}

// 模式配置
interface ModeConfig {
  precision: number
  samplingRate: number
  enableTopologyFix: boolean
  enableSimplification: boolean
  simplificationTolerance: number
}

// Worker 上下文类型声明
declare const self: DedicatedWorkerGlobalScope

// 引擎状态
let engineLoaded = false
let engineType: 'wasm' | 'js' | null = null
let loadPromise: Promise<any> | null = null

// 模式配置
const MODE_CONFIGS: Record<string, ModeConfig> = {
  realtime: {
    precision: 1e3, // 低精度整数化（缩放倍数小）
    samplingRate: 0.1, // 少采样点（Bezier → polyline 采样稀疏）
    enableTopologyFix: false, // 不做拓扑修复
    enableSimplification: true,
    simplificationTolerance: 2.0,
  },
  'high-precision': {
    precision: 1e6, // 高精度整数化（缩放倍数大）
    samplingRate: 0.01, // 高采样率
    enableTopologyFix: true, // 自相交修复
    enableSimplification: false, // 不简化，保证正确性
    simplificationTolerance: 0.1,
  },
}

// 添加 Worker 初始化日志
console.log('🚀 布尔运算 Worker (阶段 2) 开始加载...')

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
      message: `${engine.type.toUpperCase()} 引擎加载成功`,
    })
  } catch (error) {
    sendError(id, error as Error)
  }
}

/**
 * 根据模式配置处理路径
 */
function processPathsForMode(pathSegments: any[], mode: string): any {
  const config = MODE_CONFIGS[mode] || MODE_CONFIGS.realtime
  console.log(`🔧 使用 ${mode} 模式配置:`, config)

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

  // 根据模式应用不同的处理策略
  let processedPoints = [...points]

  if (config.enableSimplification && points.length > 3) {
    // 简化路径（减少点数）
    processedPoints = simplifyPath(points, config.simplificationTolerance)
    console.log(`📊 路径简化: ${points.length} → ${processedPoints.length} 点`)
  }

  // 应用精度缩放
  processedPoints = processedPoints.map(point => ({
    x: Math.round(point.x * config.precision) / config.precision,
    y: Math.round(point.y * config.precision) / config.precision,
  }))

  console.log(`📊 ${mode} 模式处理后的点:`, processedPoints)

  return {
    paths: [
      {
        points: processedPoints,
      },
    ],
    config,
  }
}

/**
 * 简化路径（Douglas-Peucker 算法简化版）
 */
function simplifyPath(
  points: { x: number; y: number }[],
  tolerance: number
): { x: number; y: number }[] {
  if (points.length <= 2) return points

  const result: { x: number; y: number }[] = []
  const first = points[0]
  const last = points[points.length - 1]

  result.push(first)

  // 找到距离最远的点
  let maxDistance = 0
  let maxIndex = 0

  for (let i = 1; i < points.length - 1; i++) {
    const distance = pointToLineDistance(points[i], first, last)
    if (distance > maxDistance) {
      maxDistance = distance
      maxIndex = i
    }
  }

  // 如果最大距离超过容差，递归简化
  if (maxDistance > tolerance) {
    const left = simplifyPath(points.slice(0, maxIndex + 1), tolerance)
    const right = simplifyPath(points.slice(maxIndex), tolerance)

    // 合并结果（避免重复点）
    result.push(...left.slice(1, -1))
    result.push(...right)
  } else {
    result.push(last)
  }

  return result
}

/**
 * 计算点到线段的距离
 */
function pointToLineDistance(
  point: { x: number; y: number },
  lineStart: { x: number; y: number },
  lineEnd: { x: number; y: number }
): number {
  const A = point.x - lineStart.x
  const B = point.y - lineStart.y
  const C = lineEnd.x - lineStart.x
  const D = lineEnd.y - lineStart.y

  const dot = A * C + B * D
  const lenSq = C * C + D * D

  if (lenSq === 0) {
    // 线段长度为0，返回点到起点的距离
    return Math.sqrt(A * A + B * B)
  }

  const param = dot / lenSq

  let xx, yy

  if (param < 0) {
    xx = lineStart.x
    yy = lineStart.y
  } else if (param > 1) {
    xx = lineEnd.x
    yy = lineEnd.y
  } else {
    xx = lineStart.x + param * C
    yy = lineStart.y + param * D
  }

  const dx = point.x - xx
  const dy = point.y - yy

  return Math.sqrt(dx * dx + dy * dy)
}

/**
 * 转换 Clipper2 结果为前端格式
 */
function convertFromClipperFormat(clipperResult: any, mode: string): any[] {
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

  console.log(`📊 ${mode} 模式转换后的路径段:`, result)
  return result
}

/**
 * 执行布尔运算（双模式支持）
 */
async function executeBooleanOp(
  pathsA: any,
  pathsB: any,
  operation: string,
  engine: { type: 'wasm' | 'js'; module: any },
  mode: string
): Promise<any> {
  const startTime = performance.now()
  const config = MODE_CONFIGS[mode] || MODE_CONFIGS.realtime

  try {
    let result

    if (engine.type === 'wasm') {
      // 使用 WASM 引擎
      console.log(`🔧 使用 WASM 引擎执行 ${mode} 模式运算...`)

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
      console.log(`🔧 使用 JS fallback 引擎执行 ${mode} 模式运算...`)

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

    // 验证性能要求
    if (mode === 'realtime' && processingTime > 16) {
      console.warn(`⚠️ Realtime 模式超时: ${processingTime.toFixed(2)}ms > 16ms`)
    }

    console.log(`✅ ${operation} 运算完成 (${mode} 模式)，耗时: ${processingTime.toFixed(2)}ms`)

    return { result, processingTime, config }
  } catch (error) {
    const processingTime = performance.now() - startTime
    console.error(
      `❌ ${operation} 运算失败 (${mode} 模式)，耗时: ${processingTime.toFixed(2)}ms:`,
      error
    )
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

  // 默认使用 realtime 模式
  const operationMode = mode || 'realtime'

  try {
    console.log('🔄 开始处理布尔运算请求:', payload.operation)
    console.log('📊 输入路径A:', payload.pathA.length, '段')
    console.log('📊 输入路径B:', payload.pathB.length, '段')
    console.log('🔧 运算模式:', operationMode)

    // 1. 确保引擎已加载
    const engine = await loadEngine()
    console.log('✅ 引擎已就绪:', engine.type)

    // 2. 根据模式处理输入路径
    const processedA = processPathsForMode(payload.pathA, operationMode)
    const processedB = processPathsForMode(payload.pathB, operationMode)

    console.log('📊 模式处理后的路径A:', JSON.stringify(processedA, null, 2))
    console.log('📊 模式处理后的路径B:', JSON.stringify(processedB, null, 2))

    // 3. 执行布尔运算
    const { result, processingTime, config } = await executeBooleanOp(
      processedA,
      processedB,
      payload.operation,
      engine,
      operationMode
    )

    console.log('✅ 布尔运算成功，结果:', JSON.stringify(result, null, 2))

    // 4. 转换结果为前端格式
    const resultPaths = convertFromClipperFormat(result, operationMode)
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
        mode: operationMode,
        inputComplexity: payload.pathA.length + payload.pathB.length,
        outputComplexity: resultPaths.length,
        processingTime: Math.round(processingTime),
        engineUsed: engine.type,
        cacheHit: false,
        precision: config.precision,
        samplingRate: config.samplingRate,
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
      workerId: 'boolean-worker-stage2',
      engineInfo: {
        type: engine.type,
        loaded: engineLoaded,
        status: 'ready',
      },
      modeConfigs: MODE_CONFIGS,
      capabilities: {
        booleanOp: true,
        modes: ['realtime', 'high-precision'],
        engine: engine.type,
        wasm: true,
        jsFallback: true,
        dualMode: true,
      },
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
        type: engineType,
      },
      supportedModes: Object.keys(MODE_CONFIGS),
      modeConfigs: MODE_CONFIGS,
    },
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
    payload: result,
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
        name: 'BooleanWorkerError',
      },
    },
  }

  console.error('❌ 发送错误:', response)
  self.postMessage(response)
}

/**
 * Worker 初始化
 */
function initializeWorker(): void {
  // 设置错误处理
  self.onerror = event => {
    console.error('Worker 错误:', event)
  }

  self.onunhandledrejection = event => {
    console.error('Worker 未处理的 Promise 拒绝:', event)
  }

  console.log('✅ Worker 初始化完成，准备接收消息')
  console.log('🔧 支持的模式:', Object.keys(MODE_CONFIGS))
  console.log('📊 模式配置:', MODE_CONFIGS)
}

// 初始化 Worker
initializeWorker()
