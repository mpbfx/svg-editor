/**
 * Worker 管理器 - 统一管理 Boolean Worker 通信
 */

import { WorkerMessage, WorkerResponse } from './algorithms/types'

export class WorkerManager {
  private worker: Worker | null = null
  private messageId = 0
  private pendingRequests = new Map<
    string,
    {
      resolve: (result: any) => void
      reject: (error: any) => void
    }
  >()

  constructor() {
    this.initWorker()
  }

  private initWorker() {
    try {
      console.log('🔄 开始初始化 Worker...')
      
      // 尝试不同的 Worker 路径
      let workerUrl: URL
      try {
        workerUrl = new URL('../workers/boolean.worker.ts', import.meta.url)
        console.log('📁 Worker URL (TS):', workerUrl.href)
      } catch (error) {
        console.warn('⚠️ TS 路径失败，尝试 JS 路径')
        workerUrl = new URL('../workers/boolean.worker.js', import.meta.url)
        console.log('📁 Worker URL (JS):', workerUrl.href)
      }

      // 创建 Worker
      this.worker = new Worker(workerUrl, {
        type: 'module',
      })

      console.log('✅ Worker 实例创建成功:', this.worker)

      this.worker.onmessage = event => {
        console.log('📨 Worker 消息接收:', event.data)
        this.handleWorkerMessage(event.data)
      }

      this.worker.onerror = error => {
        console.error('❌ Worker 错误:', error)
        this.rejectAllPending(error)
      }

      console.log('✅ Worker Manager 初始化完成')
    } catch (error) {
      console.error('❌ Worker 初始化失败:', error)
      console.error('❌ 错误详情:', error)
      if (error instanceof Error) {
        console.error('❌ 错误堆栈:', error.stack)
      }
      this.worker = null
    }
  }

  private handleWorkerMessage(response: WorkerResponse) {
    const { id, type, payload } = response

    const pending = this.pendingRequests.get(id)
    if (!pending) {
      console.warn('Received response for unknown request:', id)
      return
    }

    switch (type) {
      case 'result':
        pending.resolve(payload.result)
        this.pendingRequests.delete(id)
        break

      case 'progress':
        // 可以发送进度事件到UI
        this.dispatchProgressEvent(id, payload.progress)
        break

      case 'error':
        const errorMessage = payload.error?.message || 'Unknown worker error'
        pending.reject(new Error(errorMessage))
        this.pendingRequests.delete(id)
        break

      default:
        console.warn('Unknown worker message type:', type)
        break
    }
  }

  private dispatchProgressEvent(id: string, progress: any) {
    // 发送自定义进度事件
    window.dispatchEvent(
      new CustomEvent('worker-progress', {
        detail: { id, progress },
      })
    )
  }

  private rejectAllPending(error: any) {
    for (const [id, pending] of this.pendingRequests) {
      pending.reject(error)
    }
    this.pendingRequests.clear()
  }

  /**
   * 发送布尔运算请求到 Worker
   */
  async computeBoolean(request: {
    pathA: any[]
    pathB: any[]
    operation: 'union' | 'intersection' | 'difference' | 'exclusion'
    mode: 'realtime' | 'precision'
    preserveDetail?: boolean
    simplificationTolerance?: number
  }): Promise<any> {
    if (!this.worker) {
      throw new Error('Worker not initialized')
    }

    // 检查 Worker 状态（简化检查）
    if (!this.worker) {
      console.warn('Worker 不存在，重新初始化...')
      this.initWorker()
      if (!this.worker) {
        throw new Error('Worker 初始化失败')
      }
    }

    const id = `bool_${++this.messageId}`

    const message: WorkerMessage = {
      id,
      type: 'compute',
      payload: request,
    }

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject })
      this.worker!.postMessage(message)

      // 30秒超时
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id)
          reject(new Error('Worker request timeout'))
        }
      }, 30000)
    })
  }

  /**
   * 批量处理请求
   */
  async batchCompute(requests: any[]): Promise<any> {
    if (!this.worker) {
      throw new Error('Worker not initialized')
    }

    const id = `batch_${++this.messageId}`

    const message: WorkerMessage = {
      id,
      type: 'batch',
      payload: { operations: requests },
    }

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject })
      this.worker!.postMessage(message)
    })
  }

  /**
   * 取消所有进行中的请求
   */
  cancelAll() {
    if (this.worker) {
      const message: WorkerMessage = {
        id: 'cancel_all',
        type: 'cancel',
        payload: {},
      }
      this.worker.postMessage(message)
    }
    this.rejectAllPending(new Error('Cancelled'))
  }

  /**
   * 销毁 Worker
   */
  destroy() {
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
    this.rejectAllPending(new Error('Worker destroyed'))
  }
}

// 单例实例
export const workerManager = new WorkerManager()
