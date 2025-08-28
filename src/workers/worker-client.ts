/**
 * Worker 客户端接口 - 主线程与 Worker 通信的桥梁
 */

// 消息类型定义
export interface WorkerMessage {
  id: string
  type: 'booleanOp' | 'test' | 'ping'
  mode?: 'realtime' | 'high-precision'
  payload: any
}

export interface WorkerResponse {
  id: string
  type: 'result' | 'error' | 'pong'
  payload: any
}

// 布尔运算参数
export interface BooleanOpParams {
  pathA: any[]
  pathB: any[]
  operation: 'union' | 'intersection' | 'difference' | 'exclusion'
  mode?: 'realtime' | 'high-precision'
}

// 布尔运算结果
export interface BooleanOpResult {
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

/**
 * Worker 客户端类
 */
export class WorkerClient {
  private worker: Worker | null = null
  private messageHandlers = new Map<string, { resolve: Function; reject: Function; timeout: NodeJS.Timeout }>()
  private messageIdCounter = 0

  constructor(workerScript: string) {
    this.initializeWorker(workerScript)
  }

  /**
   * 初始化 Worker
   */
  private initializeWorker(workerScript: string): void {
    try {
      this.worker = new Worker(workerScript, { type: 'module' })
      
      // 设置消息处理器
      this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        this.handleWorkerMessage(event.data)
      }

      // 设置错误处理器
      this.worker.onerror = (error) => {
        console.error('Worker 错误:', error)
        this.rejectAllPendingMessages('Worker 错误')
      }

      console.log('✅ Worker 客户端初始化成功')
    } catch (error) {
      console.error('❌ Worker 客户端初始化失败:', error)
      throw error
    }
  }

  /**
   * 处理来自 Worker 的消息
   */
  private handleWorkerMessage(response: WorkerResponse): void {
    const { id, type, payload } = response
    const handler = this.messageHandlers.get(id)

    if (handler) {
      // 清除超时定时器
      clearTimeout(handler.timeout)
      
      // 从处理器映射中移除
      this.messageHandlers.delete(id)

      if (type === 'error') {
        handler.reject(new Error(payload.error?.message || 'Worker 错误'))
      } else {
        handler.resolve(payload)
      }
    } else {
      console.warn('⚠️ 收到未处理的消息:', response)
    }
  }

  /**
   * 拒绝所有待处理的消息
   */
  private rejectAllPendingMessages(reason: string): void {
    for (const [id, handler] of this.messageHandlers) {
      clearTimeout(handler.timeout)
      handler.reject(new Error(reason))
    }
    this.messageHandlers.clear()
  }

  /**
   * 发送消息到 Worker
   */
  private sendMessage(message: WorkerMessage, timeoutMs: number = 5000): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('Worker 未初始化'))
        return
      }

      // 设置超时
      const timeout = setTimeout(() => {
        this.messageHandlers.delete(message.id)
        reject(new Error(`消息超时: ${message.type}`))
      }, timeoutMs)

      // 存储处理器
      this.messageHandlers.set(message.id, { resolve, reject, timeout })

      // 发送消息
      this.worker!.postMessage(message)
    })
  }

  /**
   * 生成唯一消息ID
   */
  private generateMessageId(): string {
    return `msg_${Date.now()}_${++this.messageIdCounter}`
  }

  /**
   * 测试 Worker 连接
   */
  async ping(): Promise<any> {
    const message: WorkerMessage = {
      id: this.generateMessageId(),
      type: 'ping',
      payload: {}
    }

    return this.sendMessage(message, 3000)
  }

  /**
   * 测试 Worker 功能
   */
  async test(payload: any = {}): Promise<any> {
    const message: WorkerMessage = {
      id: this.generateMessageId(),
      type: 'test',
      payload
    }

    return this.sendMessage(message, 5000)
  }

  /**
   * 执行布尔运算
   */
  async booleanOp(params: BooleanOpParams): Promise<BooleanOpResult> {
    const message: WorkerMessage = {
      id: this.generateMessageId(),
      type: 'booleanOp',
      mode: params.mode || 'realtime',
      payload: {
        pathA: params.pathA,
        pathB: params.pathB,
        operation: params.operation
      }
    }

    return this.sendMessage(message, 10000)
  }

  /**
   * 销毁 Worker
   */
  destroy(): void {
    if (this.worker) {
      // 拒绝所有待处理的消息
      this.rejectAllPendingMessages('Worker 被销毁')
      
      // 终止 Worker
      this.worker.terminate()
      this.worker = null
      
      console.log('✅ Worker 客户端已销毁')
    }
  }

  /**
   * 检查 Worker 状态
   */
  isReady(): boolean {
    return this.worker !== null
  }
}

/**
 * 创建 Worker 客户端的工厂函数
 */
export function createWorkerClient(workerScript: string): WorkerClient {
  return new WorkerClient(workerScript)
}
