/**
 * 核心埋点系统 - 面试级别的技术展示
 * 展示：数据埋点、业务分析、用户行为追踪、A/B测试
 */
export class AnalyticsCore {
  private static instance: AnalyticsCore
  private eventQueue: AnalyticsEvent[] = []
  private sessionId: string

  static getInstance(): AnalyticsCore {
    if (!AnalyticsCore.instance) {
      AnalyticsCore.instance = new AnalyticsCore()
    }
    return AnalyticsCore.instance
  }

  constructor() {
    this.sessionId = this.generateSessionId()
    this.startPeriodicFlush()
  }

  /**
   * 核心埋点方法 - 记录布尔运算性能事件
   */
  trackBooleanOperation(event: BooleanOperationEvent): void {
    const analyticsEvent: AnalyticsEvent = {
      eventType: 'boolean_operation',
      timestamp: Date.now(),
      sessionId: this.sessionId,
      properties: {
        operationType: event.operationType,
        duration: event.duration,
        fps: event.fps,
        memoryDelta: event.memoryDelta,
        inputComplexity: event.inputComplexity,
        outputComplexity: event.outputComplexity,
        success: event.success,
        userExperience: this.calculateUserExperience(event),
        performanceScore: this.calculatePerformanceScore(event),
      },
    }

    this.eventQueue.push(analyticsEvent)
    this.checkQueueSize()
  }

  /**
   * 用户行为埋点
   */
  trackUserInteraction(event: UserInteractionEvent): void {
    const analyticsEvent: AnalyticsEvent = {
      eventType: 'user_interaction',
      timestamp: Date.now(),
      sessionId: this.sessionId,
      properties: {
        interactionType: event.type,
        duration: event.duration,
        performanceImpact: event.performanceImpact,
        userIntent: this.analyzeUserIntent(event),
        completionRate: this.calculateCompletionRate(event),
      },
    }

    this.eventQueue.push(analyticsEvent)
  }

  /**
   * 计算用户体验分数
   */
  private calculateUserExperience(event: BooleanOperationEvent): number {
    const weights = { duration: 0.4, fps: 0.3, memory: 0.2, errors: 0.1 }
    const durationScore = Math.max(0, 100 - event.duration / 10)
    const fpsScore = Math.min(100, event.fps * 2)
    const memoryScore = Math.max(0, 100 - event.memoryDelta / (1024 * 1024))
    const errorScore = event.success ? 100 : 0

    return (
      durationScore * weights.duration +
      fpsScore * weights.fps +
      memoryScore * weights.memory +
      errorScore * weights.errors
    )
  }

  /**
   * 计算性能分数
   */
  private calculatePerformanceScore(event: BooleanOperationEvent): number {
    const baseline = { duration: 300, fps: 50, memory: 50 * 1024 * 1024 }
    const durationRatio = Math.min(1, baseline.duration / event.duration)
    const fpsRatio = Math.min(1, event.fps / baseline.fps)
    const memoryRatio = Math.max(0, 1 - event.memoryDelta / baseline.memory)

    return ((durationRatio + fpsRatio + memoryRatio) / 3) * 100
  }

  /**
   * 分析用户意图
   */
  private analyzeUserIntent(event: UserInteractionEvent): string {
    if (event.duration < 100) return 'rapid_clicks'
    if (event.duration > 2000) return 'exploration'
    if (event.performanceImpact < 0.1) return 'efficiency'
    if (event.duration > 5000) return 'frustration'
    return 'normal'
  }

  /**
   * 计算完成率
   */
  private calculateCompletionRate(event: UserInteractionEvent): number {
    const factors = {
      performance: event.performanceImpact < 0.3,
      duration: event.duration < 2000,
      engagement: event.type !== 'abandon',
    }
    const positiveFactors = Object.values(factors).filter(Boolean).length
    return (positiveFactors / Object.keys(factors).length) * 100
  }

  private generateSessionId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
  }

  private checkQueueSize(): void {
    if (this.eventQueue.length > 100) {
      this.flushEvents()
    }
  }

  private startPeriodicFlush(): void {
    setInterval(() => {
      if (this.eventQueue.length > 0) {
        this.flushEvents()
      }
    }, 30000)
  }

  private flushEvents(): void {
    const events = [...this.eventQueue]
    this.eventQueue = []
    console.log('[Analytics] Sending events:', events.length)
    // 实际项目中发送到分析服务器
  }

  getAnalyticsReport(): AnalyticsReport {
    const events = this.eventQueue
    return {
      totalEvents: events.length,
      eventTypes: this.countEventTypes(events),
      performanceMetrics: this.calculatePerformanceMetrics(events),
      recommendations: this.generateRecommendations(events),
    }
  }

  private countEventTypes(events: AnalyticsEvent[]): Record<string, number> {
    return events.reduce(
      (acc, event) => {
        acc[event.eventType] = (acc[event.eventType] || 0) + 1
        return acc
      },
      {} as Record<string, number>
    )
  }

  private calculatePerformanceMetrics(events: AnalyticsEvent[]): PerformanceMetrics {
    const booleanEvents = events.filter(e => e.eventType === 'boolean_operation')
    if (booleanEvents.length === 0) return { avgDuration: 0, avgFPS: 0, successRate: 0 }

    const durations = booleanEvents.map(e => e.properties.duration)
    const fpsValues = booleanEvents.map(e => e.properties.fps)
    const successCount = booleanEvents.filter(e => e.properties.success).length

    return {
      avgDuration: durations.reduce((a, b) => a + b, 0) / durations.length,
      avgFPS: fpsValues.reduce((a, b) => a + b, 0) / fpsValues.length,
      successRate: (successCount / booleanEvents.length) * 100,
    }
  }

  private generateRecommendations(events: AnalyticsEvent[]): string[] {
    const recommendations: string[] = []
    const metrics = this.calculatePerformanceMetrics(events)

    if (metrics.avgDuration > 500) recommendations.push('优化布尔运算算法')
    if (metrics.avgFPS < 50) recommendations.push('优化UI渲染性能')
    if (metrics.successRate < 95) recommendations.push('提高错误处理机制')

    return recommendations
  }
}

// 类型定义
interface AnalyticsEvent {
  eventType: string
  timestamp: number
  sessionId: string
  properties: Record<string, any>
}

interface BooleanOperationEvent {
  operationType: string
  duration: number
  fps: number
  memoryDelta: number
  inputComplexity: number
  outputComplexity: number
  success: boolean
}

interface UserInteractionEvent {
  type: string
  duration: number
  performanceImpact: number
}

interface AnalyticsReport {
  totalEvents: number
  eventTypes: Record<string, number>
  performanceMetrics: PerformanceMetrics
  recommendations: string[]
}

interface PerformanceMetrics {
  avgDuration: number
  avgFPS: number
  successRate: number
}

export const analyticsCore = AnalyticsCore.getInstance()
