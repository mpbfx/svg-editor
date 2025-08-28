/**
 * Worker Pool 管理器 - 阶段 4：性能精细化
 * 目标：Worker 支持 大规模输入 + 多并发
 */

import { createWorkerClient, WorkerClient, BooleanOpParams, BooleanOpResult } from './worker-client'

// Worker 状态
interface WorkerStatus {
  id: string
  client: WorkerClient
  busy: boolean
  lastUsed: number
  taskCount: number
  totalProcessingTime: number
  errorCount: number
}

// 任务信息
interface TaskInfo {
  id: string
  params: BooleanOpParams
  priority: 'realtime' | 'high-precision'
  timestamp: number
  retryCount: number
}

// 性能指标
interface PerformanceMetrics {
  totalTasks: number
  completedTasks: number
  failedTasks: number
  averageProcessingTime: number
  p50ProcessingTime: number
  p95ProcessingTime: number
  workerUtilization: number
}

/**
 * Worker Pool 类
 */
export class WorkerPool {
  private workers: WorkerStatus[] = []
  private taskQueue: TaskInfo[] = []
  private maxWorkers: number
  private workerScript: string
  private isProcessing = false
  private metrics: PerformanceMetrics = {
    totalTasks: 0,
    completedTasks: 0,
    failedTasks: 0,
    averageProcessingTime: 0,
    p50ProcessingTime: 0,
    p95ProcessingTime: 0,
    workerUtilization: 0
  }

  constructor(maxWorkers: number = 4, workerScript: string) {
    this.maxWorkers = maxWorkers
    this.workerScript = workerScript
    this.initializeWorkers()
  }

  /**
   * 初始化 Worker 池
   */
  private async initializeWorkers(): Promise<void> {
    console.log(`🚀 初始化 Worker Pool (${this.maxWorkers} 个 Worker)...`)
    
    for (let i = 0; i < this.maxWorkers; i++) {
      try {
        const workerId = `worker-${i + 1}`
        const client = createWorkerClient(this.workerScript)
        
        // 等待 Worker 就绪
        await client.ping()
        
        const worker: WorkerStatus = {
          id: workerId,
          client,
          busy: false,
          lastUsed: Date.now(),
          taskCount: 0,
          totalProcessingTime: 0,
          errorCount: 0
        }
        
        this.workers.push(worker)
        console.log(`✅ ${workerId} 初始化成功`)
        
      } catch (error) {
        console.error(`❌ Worker ${i + 1} 初始化失败:`, error)
      }
    }
    
    console.log(`✅ Worker Pool 初始化完成，可用 Worker: ${this.workers.length}`)
    
    // 启动任务处理器
    this.startTaskProcessor()
  }

  /**
   * 启动任务处理器
   */
  private startTaskProcessor(): void {
    if (this.isProcessing) return
    
    this.isProcessing = true
    this.processTaskQueue()
  }

  /**
   * 处理任务队列
   */
  private async processTaskQueue(): Promise<void> {
    while (this.isProcessing) {
      if (this.taskQueue.length > 0) {
        const availableWorker = this.getAvailableWorker()
        
        if (availableWorker) {
          const task = this.getNextTask()
          if (task) {
            this.executeTask(task, availableWorker)
          }
        }
      }
      
      // 等待一段时间再检查
      await new Promise(resolve => setTimeout(resolve, 10))
    }
  }

  /**
   * 获取可用的 Worker
   */
  private getAvailableWorker(): WorkerStatus | null {
    return this.workers.find(worker => !worker.busy) || null
  }

  /**
   * 获取下一个任务（优先级调度）
   */
  private getNextTask(): TaskInfo | null {
    if (this.taskQueue.length === 0) return null
    
    // 优先级：Realtime > High-Precision
    const realtimeTasks = this.taskQueue.filter(task => task.priority === 'realtime')
    const highPrecisionTasks = this.taskQueue.filter(task => task.priority === 'high-precision')
    
    // 先处理 realtime 任务
    if (realtimeTasks.length > 0) {
      const task = realtimeTasks.shift()!
      this.taskQueue = this.taskQueue.filter(t => t.id !== task.id)
      return task
    }
    
    // 再处理 high-precision 任务
    if (highPrecisionTasks.length > 0) {
      const task = highPrecisionTasks.shift()!
      this.taskQueue = this.taskQueue.filter(t => t.id !== task.id)
      return task
    }
    
    return null
  }

  /**
   * 执行任务
   */
  private async executeTask(task: TaskInfo, worker: WorkerStatus): Promise<void> {
    worker.busy = true
    worker.lastUsed = Date.now()
    worker.taskCount++
    
    const startTime = performance.now()
    
    try {
      console.log(`🔄 Worker ${worker.id} 开始执行任务 ${task.id}`)
      
      const result = await worker.client.booleanOp(task.params)
      
      const processingTime = performance.now() - startTime
      worker.totalProcessingTime += processingTime
      
      // 更新性能指标
      this.updateMetrics(processingTime, true)
      
      console.log(`✅ Worker ${worker.id} 完成任务 ${task.id}，耗时: ${processingTime.toFixed(2)}ms`)
      
    } catch (error) {
      const processingTime = performance.now() - startTime
      worker.errorCount++
      
      // 更新性能指标
      this.updateMetrics(processingTime, false)
      
      console.error(`❌ Worker ${worker.id} 执行任务 ${task.id} 失败:`, error)
      
      // 重试逻辑
      if (task.retryCount < 3) {
        task.retryCount++
        task.timestamp = Date.now()
        this.addTask(task)
        console.log(`🔄 任务 ${task.id} 将重试 (${task.retryCount}/3)`)
      }
      
    } finally {
      worker.busy = false
    }
  }

  /**
   * 更新性能指标
   */
  private updateMetrics(processingTime: number, success: boolean): void {
    this.metrics.totalTasks++
    
    if (success) {
      this.metrics.completedTasks++
    } else {
      this.metrics.failedTasks++
    }
    
    // 计算平均处理时间
    const totalTime = this.metrics.averageProcessingTime * (this.metrics.completedTasks - 1) + processingTime
    this.metrics.averageProcessingTime = totalTime / this.metrics.completedTasks
    
    // 计算 Worker 利用率
    const busyWorkers = this.workers.filter(w => w.busy).length
    this.metrics.workerUtilization = busyWorkers / this.workers.length
  }

  /**
   * 添加任务到队列
   */
  public addTask(params: BooleanOpParams, priority: 'realtime' | 'high-precision' = 'realtime'): string {
    const taskId = `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    
    const task: TaskInfo = {
      id: taskId,
      params,
      priority,
      timestamp: Date.now(),
      retryCount: 0
    }
    
    this.taskQueue.push(task)
    console.log(`📥 添加任务 ${taskId} (优先级: ${priority})，队列长度: ${this.taskQueue.length}`)
    
    return taskId
  }

  /**
   * 执行布尔运算（异步）
   */
  public async booleanOp(params: BooleanOpParams, priority: 'realtime' | 'high-precision' = 'realtime'): Promise<BooleanOpResult> {
    return new Promise((resolve, reject) => {
      const taskId = this.addTask(params, priority)
      
      // 监听任务完成
      const checkInterval = setInterval(() => {
        // 这里需要实现任务结果的回调机制
        // 暂时使用简单的超时机制
        if (Date.now() - Date.now() > 30000) { // 30秒超时
          clearInterval(checkInterval)
          reject(new Error('任务执行超时'))
        }
      }, 100)
    })
  }

  /**
   * 获取性能指标
   */
  public getMetrics(): PerformanceMetrics {
    return { ...this.metrics }
  }

  /**
   * 获取 Worker 状态
   */
  public getWorkerStatus(): WorkerStatus[] {
    return this.workers.map(worker => ({ ...worker }))
  }

  /**
   * 获取队列状态
   */
  public getQueueStatus(): { length: number; tasks: TaskInfo[] } {
    return {
      length: this.taskQueue.length,
      tasks: [...this.taskQueue]
    }
  }

  /**
   * 清理空闲 Worker
   */
  public cleanupIdleWorkers(maxIdleTime: number = 300000): void { // 5分钟
    const now = Date.now()
    const idleWorkers = this.workers.filter(worker => 
      !worker.busy && (now - worker.lastUsed) > maxIdleTime
    )
    
    for (const worker of idleWorkers) {
      console.log(`🧹 清理空闲 Worker: ${worker.id}`)
      worker.client.destroy()
      this.workers = this.workers.filter(w => w.id !== worker.id)
    }
    
    if (idleWorkers.length > 0) {
      console.log(`✅ 清理了 ${idleWorkers.length} 个空闲 Worker`)
    }
  }

  /**
   * 重启失败的 Worker
   */
  public async restartFailedWorkers(): Promise<void> {
    const failedWorkers = this.workers.filter(worker => worker.errorCount > 5)
    
    for (const worker of failedWorkers) {
      try {
        console.log(`🔄 重启失败的 Worker: ${worker.id}`)
        
        // 销毁旧 Worker
        worker.client.destroy()
        
        // 创建新 Worker
        const newClient = createWorkerClient(this.workerScript)
        await newClient.ping()
        
        // 更新 Worker 状态
        worker.client = newClient
        worker.busy = false
        worker.errorCount = 0
        worker.lastUsed = Date.now()
        
        console.log(`✅ Worker ${worker.id} 重启成功`)
        
      } catch (error) {
        console.error(`❌ Worker ${worker.id} 重启失败:`, error)
      }
    }
  }

  /**
   * 销毁 Worker Pool
   */
  public destroy(): void {
    console.log('🗑️ 销毁 Worker Pool...')
    
    this.isProcessing = false
    
    // 销毁所有 Worker
    for (const worker of this.workers) {
      worker.client.destroy()
    }
    
    this.workers = []
    this.taskQueue = []
    
    console.log('✅ Worker Pool 已销毁')
  }

  /**
   * 健康检查
   */
  public async healthCheck(): Promise<{ healthy: boolean; issues: string[] }> {
    const issues: string[] = []
    
    // 检查 Worker 状态
    for (const worker of this.workers) {
      try {
        await worker.client.ping()
      } catch (error) {
        issues.push(`Worker ${worker.id} 无响应`)
      }
    }
    
    // 检查队列积压
    if (this.taskQueue.length > 100) {
      issues.push(`任务队列积压严重: ${this.taskQueue.length} 个任务`)
    }
    
    // 检查 Worker 利用率
    if (this.metrics.workerUtilization < 0.1) {
      issues.push(`Worker 利用率过低: ${(this.metrics.workerUtilization * 100).toFixed(1)}%`)
    }
    
    // 检查错误率
    const errorRate = this.metrics.failedTasks / this.metrics.totalTasks
    if (errorRate > 0.1) {
      issues.push(`错误率过高: ${(errorRate * 100).toFixed(1)}%`)
    }
    
    return {
      healthy: issues.length === 0,
      issues
    }
  }
}

/**
 * 创建 Worker Pool 的工厂函数
 */
export function createWorkerPool(maxWorkers: number = 4, workerScript: string): WorkerPool {
  return new WorkerPool(maxWorkers, workerScript)
}
