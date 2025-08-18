/**
 * Worker 管理器 - 统一管理 Boolean Worker 通信
 */

import { WorkerMessage, WorkerResponse } from './algorithms/types';

export class WorkerManager {
  private worker: Worker | null = null;
  private messageId = 0;
  private pendingRequests = new Map<string, {
    resolve: (result: any) => void;
    reject: (error: any) => void;
  }>();

  constructor() {
    this.initWorker();
  }

  private initWorker() {
    try {
      // 使用 Vite 的动态导入语法创建 Worker
      this.worker = new Worker(
        new URL('../workers/boolean.worker.ts', import.meta.url),
        { type: 'module' }
      );

      this.worker.onmessage = (event) => {
        this.handleWorkerMessage(event.data);
      };

      this.worker.onerror = (error) => {
        console.error('Worker error:', error);
        this.rejectAllPending(error);
      };

      console.log('✅ Worker Manager initialized');
    } catch (error) {
      console.error('❌ Failed to initialize worker:', error);
    }
  }

  private handleWorkerMessage(response: WorkerResponse) {
    const { id, type, payload } = response;

    const pending = this.pendingRequests.get(id);
    if (!pending) {
      console.warn('Received response for unknown request:', id);
      return;
    }

    switch (type) {
      case 'result':
        pending.resolve(payload);
        this.pendingRequests.delete(id);
        break;

      case 'progress':
        // 可以发送进度事件到UI
        this.dispatchProgressEvent(id, payload);
        break;

      case 'error':
        pending.reject(new Error(payload.message));
        this.pendingRequests.delete(id);
        break;
    }
  }

  private dispatchProgressEvent(id: string, progress: any) {
    // 发送自定义进度事件
    window.dispatchEvent(new CustomEvent('worker-progress', {
      detail: { id, progress }
    }));
  }

  private rejectAllPending(error: any) {
    for (const [id, pending] of this.pendingRequests) {
      pending.reject(error);
    }
    this.pendingRequests.clear();
  }

  /**
   * 发送布尔运算请求到 Worker
   */
  async computeBoolean(request: {
    pathA: any[];
    pathB: any[];
    operation: 'union' | 'intersection' | 'difference' | 'exclusion';
    mode: 'realtime' | 'precision';
  }): Promise<any> {
    if (!this.worker) {
      throw new Error('Worker not initialized');
    }

    const id = `bool_${++this.messageId}`;
    
    const message: WorkerMessage = {
      id,
      type: 'compute',
      payload: request
    };

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });
      this.worker!.postMessage(message);
      
      // 30秒超时
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error('Worker request timeout'));
        }
      }, 30000);
    });
  }

  /**
   * 批量处理请求
   */
  async batchCompute(requests: any[]): Promise<any> {
    if (!this.worker) {
      throw new Error('Worker not initialized');
    }

    const id = `batch_${++this.messageId}`;
    
    const message: BooleanWorkerMessage = {
      id,
      type: 'batch',
      payload: { operations: requests }
    };

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });
      this.worker!.postMessage(message);
    });
  }

  /**
   * 取消所有进行中的请求
   */
  cancelAll() {
    if (this.worker) {
      const message: BooleanWorkerMessage = {
        id: 'cancel_all',
        type: 'cancel',
        payload: {}
      };
      this.worker.postMessage(message);
    }
    this.rejectAllPending(new Error('Cancelled'));
  }

  /**
   * 销毁 Worker
   */
  destroy() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.rejectAllPending(new Error('Worker destroyed'));
  }
}

// 单例实例
export const workerManager = new WorkerManager();
