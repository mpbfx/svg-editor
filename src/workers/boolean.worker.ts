/**
 * 布尔运算 Web Worker - 并行计算支持
 * 
 * 功能：
 * 1. 非阻塞的布尔运算计算
 * 2. 批量运算支持
 * 3. 进度报告
 * 4. 可中断计算
 */

import { booleanOps } from '../core/algorithms';
import { WorkerMessage, WorkerResponse, BooleanOperationError } from '../core/algorithms/types';

// Worker 上下文类型声明
declare const self: DedicatedWorkerGlobalScope;

// 当前运行的任务 Map
const runningTasks = new Map<string, boolean>();

/**
 * 消息处理入口
 */
self.onmessage = async (event: MessageEvent<WorkerMessage>) => {
  const { id, type, payload } = event.data;

  try {
    switch (type) {
      case 'compute':
        await handleCompute(id, payload);
        break;
        
      case 'batch':
        await handleBatch(id, payload);
        break;
        
      case 'cancel':
        handleCancel(id);
        break;
        
      default:
        throw new Error(`Unknown message type: ${type}`);
    }
  } catch (error) {
    sendError(id, error as Error);
  }
};

/**
 * 处理单个计算请求
 */
async function handleCompute(id: string, payload: WorkerMessage['payload']): Promise<void> {
  if (!payload.pathA || !payload.pathB || !payload.operation) {
    throw new Error('Missing required parameters for compute operation');
  }

  // 标记任务开始
  runningTasks.set(id, true);

  try {
    const result = await booleanOps.performOperation(
      payload.pathA,
      payload.pathB,
      payload.operation,
      payload.mode || 'realtime'
    );

    // 检查是否被取消
    if (!runningTasks.get(id)) {
      return; // 任务已被取消
    }

    sendResult(id, result);
  } finally {
    runningTasks.delete(id);
  }
}

/**
 * 处理批量计算请求
 */
async function handleBatch(id: string, payload: WorkerMessage['payload']): Promise<void> {
  if (!payload.operations || !Array.isArray(payload.operations)) {
    throw new Error('Missing or invalid operations array for batch operation');
  }

  // 标记任务开始
  runningTasks.set(id, true);

  try {
    const operations = payload.operations;
    const results = [];
    
    for (let i = 0; i < operations.length; i++) {
      // 检查是否被取消
      if (!runningTasks.get(id)) {
        return; // 任务已被取消
      }

      const op = operations[i];
      
      // 发送进度更新
      sendProgress(id, (i / operations.length) * 100);

      const result = await booleanOps.performOperation(
        op.pathA,
        op.pathB,
        op.operation,
        op.mode
      );

      results.push(result);
    }

    // 检查是否被取消
    if (!runningTasks.get(id)) {
      return; // 任务已被取消
    }

    sendResult(id, results);
  } finally {
    runningTasks.delete(id);
  }
}

/**
 * 处理取消请求
 */
function handleCancel(id: string): void {
  runningTasks.set(id, false); // 标记为已取消
  
  // 清理资源
  setTimeout(() => {
    runningTasks.delete(id);
  }, 1000);
}

/**
 * 发送计算结果
 */
function sendResult(id: string, result: any): void {
  const response: WorkerResponse = {
    id,
    type: 'result',
    payload: { result }
  };
  
  self.postMessage(response);
}

/**
 * 发送错误信息
 */
function sendError(id: string, error: Error): void {
  const booleanError = error instanceof BooleanOperationError 
    ? error 
    : new BooleanOperationError(
        'WORKER_ERROR',
        `Worker error: ${error.message}`,
        undefined,
        undefined,
        error
      );

  const response: WorkerResponse = {
    id,
    type: 'error',
    payload: { error: booleanError }
  };
  
  self.postMessage(response);
}

/**
 * 发送进度更新
 */
function sendProgress(id: string, progress: number): void {
  const response: WorkerResponse = {
    id,
    type: 'progress',
    payload: { progress }
  };
  
  self.postMessage(response);
}

/**
 * Worker 初始化
 */
function initializeWorker(): void {
  // 设置错误处理
  self.onerror = (event) => {
    console.error('Worker error:', event);
  };

  self.onunhandledrejection = (event) => {
    console.error('Worker unhandled rejection:', event);
  };

  // 发送就绪信号
  self.postMessage({
    id: 'init',
    type: 'ready',
    payload: {}
  });
}

// 初始化 Worker
initializeWorker();
