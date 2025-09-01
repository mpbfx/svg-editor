/**
 * 性能监控工具类
 */

export class PerformanceMonitor {
  private fpsCounter = 0
  private lastFpsTime = performance.now()
  private animationFrameId?: number

  constructor() {
    this.startFPSMonitoring()
    this.startLongTaskMonitoring()
    this.startMemoryMonitoring()
  }

  private startFPSMonitoring() {
    const measureFPS = () => {
      const now = performance.now()
      this.fpsCounter++

      if (now - this.lastFpsTime >= 1000) {
        const fps = Math.round((this.fpsCounter * 1000) / (now - this.lastFpsTime))
        const frameTime = 1000 / fps

        console.log(`[FPS监控] ${fps} FPS, 帧时间: ${frameTime.toFixed(1)}ms`)

        if (fps < 30) {
          console.warn(`[低FPS警告] ${fps.toFixed(1)} FPS`)
        }

        this.fpsCounter = 0
        this.lastFpsTime = now
      }

      this.animationFrameId = requestAnimationFrame(measureFPS)
    }

    this.animationFrameId = requestAnimationFrame(measureFPS)
  }

  private startLongTaskMonitoring() {
    if ('PerformanceObserver' in window) {
      try {
        const observer = new PerformanceObserver(list => {
          list.getEntries().forEach((entry: any) => {
            if (entry.duration > 50) {
              console.warn(`[长任务阻塞] ${entry.duration.toFixed(2)}ms`, entry)
            }
          })
        })

        observer.observe({ entryTypes: ['longtask'] })
      } catch (error) {
        console.warn('长任务监控不可用:', error)
      }
    }
  }

  private startMemoryMonitoring() {
    if ('memory' in performance) {
      setInterval(() => {
        const memory = (performance as any).memory
        const used = memory.usedJSHeapSize
        const total = memory.totalJSHeapSize
        const limit = memory.jsHeapSizeLimit

        console.log(
          `[内存监控] 使用: ${this.formatMemory(used)}, 总量: ${this.formatMemory(
            total
          )}, 限制: ${this.formatMemory(limit)}`
        )
      }, 5000)
    }
  }

  private formatMemory(bytes: number): string {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  recordBooleanOperation(
    operation: string,
    duration: number,
    inputComplexity: number,
    outputComplexity: number,
    cacheHit: boolean = false
  ) {
    console.log(
      `[布尔运算] ${operation}: 耗时=${duration.toFixed(
        2
      )}ms, 输入=${inputComplexity}, 输出=${outputComplexity}, 缓存=${cacheHit ? '命中' : '未命中'}`
    )

    if (duration > 500) {
      console.error(`[性能问题] 运算耗时 ${duration.toFixed(2)}ms 超过500ms阈值`)
    } else if (duration > 300) {
      console.warn(`[性能警告] 运算耗时 ${duration.toFixed(2)}ms 超过300ms警告阈值`)
    }
  }
}

export const performanceMonitor = new PerformanceMonitor()
