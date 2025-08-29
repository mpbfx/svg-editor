/**
 * Worker 骨架 - 阶段 0：基础消息协议和 mock 结果
 * 目标：保证 UI → Worker → 算法 mock → 返回可跑通
 */

// 标准消息协议结构
interface WorkerMessage {
  id: string
  type: 'booleanOp' | 'test' | 'ping'
  mode?: 'realtime' | 'high-precision'
  payload: any
}

interface WorkerResponse {
  id: string
  type: 'result' | 'error' | 'pong'
  payload: any
}

// Worker 上下文类型声明
declare const self: DedicatedWorkerGlobalScope

// 添加 Worker 初始化日志
console.log('🚀 Worker 骨架开始加载...')

/**
 * 消息处理入口
 */
self.onmessage = (event: MessageEvent<WorkerMessage>) => {
  const { id, type, payload, mode } = event.data

  try {
    console.log('📨 收到消息:', { id, type, mode, payload })

    switch (type) {
      case 'booleanOp':
        handleBooleanOp(id, payload, mode)
        break

      case 'test':
        handleTest(id, payload)
        break

      case 'ping':
        handlePing(id)
        break

      default:
        throw new Error(`未知消息类型: ${type}`)
    }
  } catch (error) {
    sendError(id, error as Error)
  }
}

/**
 * 处理布尔运算请求（mock 版本）
 */
function handleBooleanOp(id: string, payload: any, mode?: string): void {
  console.log('🔄 处理布尔运算请求:', { mode, payload })

  // 模拟处理时间
  setTimeout(() => {
    try {
      // 创建 mock 结果（矩形）
      const mockResult = {
        success: true,
        paths: [
          { type: 'M', points: [0, 0] },
          { type: 'L', points: [100, 0] },
          { type: 'L', points: [100, 100] },
          { type: 'L', points: [0, 100] },
          { type: 'Z', points: [] },
        ],
        polygons: [
          {
            points: [
              { x: 0, y: 0 },
              { x: 100, y: 0 },
              { x: 100, y: 100 },
              { x: 0, y: 100 },
            ],
            closed: true,
          },
        ],
        metadata: {
          operation: payload.operation || 'union',
          mode: mode || 'realtime',
          inputComplexity: 10,
          outputComplexity: 5,
          processingTime: 50,
          engineUsed: 'mock',
          cacheHit: false,
        },
      }

      console.log('✅ Mock 布尔运算完成:', mockResult)
      sendResult(id, mockResult)
    } catch (error) {
      sendError(id, error as Error)
    }
  }, 100) // 模拟 100ms 处理时间
}

/**
 * 处理测试请求
 */
function handleTest(id: string, payload: any): void {
  console.log('🧪 处理测试请求:', payload)

  const testResult = {
    success: true,
    message: 'Worker 骨架测试成功！',
    timestamp: Date.now(),
    workerId: 'skeleton-worker-v1',
    capabilities: {
      booleanOp: true,
      modes: ['realtime', 'high-precision'],
      mock: true,
    },
  }

  sendResult(id, testResult)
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
        name: 'WorkerSkeletonError',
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

  console.log('✅ Worker 骨架初始化完成，准备接收消息')
}

// 初始化 Worker
initializeWorker()
