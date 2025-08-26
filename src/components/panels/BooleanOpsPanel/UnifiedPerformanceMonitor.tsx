import { Component, tag } from 'omi'

@tag('unified-performance-monitor')
export default class UnifiedPerformanceMonitor extends Component {
  private fpsCounter = 0
  private lastFpsTime = performance.now()
  private animationFrameId?: number

  install() {
    this.startFPSMonitoring()
    this.startMemoryMonitoring()
    this.startLongTaskMonitoring()
  }

  uninstall() {
    this.stopFPSMonitoring()
  }

  private startFPSMonitoring() {
    const measureFPS = () => {
      const now = performance.now()
      this.fpsCounter++

      if (now - this.lastFpsTime >= 1000) {
        const fps = Math.round((this.fpsCounter * 1000) / (now - this.lastFpsTime))
        const frameTime = 1000 / fps

        console.log(`[统一性能监控] FPS: ${fps}, 帧时间: ${frameTime.toFixed(1)}ms`)

        if (fps < 30) {
          console.warn(`[统一性能监控] 低FPS警告: ${fps.toFixed(1)} FPS`)
        }

        this.fpsCounter = 0
        this.lastFpsTime = now
      }

      this.animationFrameId = requestAnimationFrame(measureFPS)
    }

    this.animationFrameId = requestAnimationFrame(measureFPS)
  }

  private stopFPSMonitoring() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId)
    }
  }

  private startMemoryMonitoring() {
    if ('memory' in performance) {
      setInterval(() => {
        const memory = (performance as any).memory
        const usedMB = (memory.usedJSHeapSize / (1024 * 1024)).toFixed(1)
        console.log(`[统一性能监控] 内存使用: ${usedMB} MB`)
      }, 5000)
    }
  }

  private startLongTaskMonitoring() {
    if ('PerformanceObserver' in window) {
      try {
        const observer = new PerformanceObserver(list => {
          list.getEntries().forEach((entry: any) => {
            if (entry.duration > 50) {
              console.warn(`[统一性能监控] 长任务阻塞: ${entry.duration.toFixed(2)}ms`)
            }
          })
        })

        observer.observe({ entryTypes: ['longtask'] })
      } catch (error) {
        console.warn('长任务监控不可用:', error)
      }
    }
  }

  render() {
    return (
      <div class="unified-performance-monitor">
        <div class="monitor-header">
          <h3>📊 统一性能监控</h3>
          <div class="header-controls">
            <button class="control-btn">📊</button>
            <button class="control-btn">🗑️</button>
            <button class="control-btn">📥</button>
          </div>
        </div>

        <div class="monitor-content">
          <p>统一性能监控已启动，请查看控制台输出</p>
          <p>所有性能数据已整合到统一监控系统中</p>
        </div>
      </div>
    )
  }
}
