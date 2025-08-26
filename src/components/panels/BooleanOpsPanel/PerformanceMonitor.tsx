import { Component, tag } from 'omi'

@tag('performance-monitor')
export default class PerformanceMonitor extends Component {
  private fpsCounter = 0
  private lastFpsTime = performance.now()
  private animationFrameId?: number

  install() {
    this.startFPSMonitoring()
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

  private stopFPSMonitoring() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId)
    }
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

  render() {
    return (
      <div class="performance-monitor">
        <h3>📊 性能监控</h3>
        <p>性能数据已启动，请查看控制台输出</p>
      </div>
    )
  }
}
