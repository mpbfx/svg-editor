/**
 * 性能埋点系统 - 面试级别的业务能力展示
 * 展示：数据埋点、业务分析、用户行为追踪、A/B测试等高级技术
 */
export class PerformanceAnalytics {
  private static instance: PerformanceAnalytics
  private eventQueue: AnalyticsEvent[] = []
  private sessionId: string
  private userId?: string
  private experimentGroups: Map<string, string> = new Map()

  static getInstance(): PerformanceAnalytics {
    if (!PerformanceAnalytics.instance) {
      PerformanceAnalytics.instance = new PerformanceAnalytics()
    }
    return PerformanceAnalytics.instance
  }

  constructor() {
    this.sessionId = this.generateSessionId()
    this.initializeExperimentGroups()
    this.startPeriodicFlush()
  }

  /**
   * 核心埋点方法 - 记录布尔运算性能事件
   * 面试重点：展示埋点设计思路、数据模型、业务价值
   */
  trackBooleanOperation(event: BooleanOperationEvent): void {
    const analyticsEvent: AnalyticsEvent = {
      eventType: 'boolean_operation',
      timestamp: Date.now(),
      sessionId: this.sessionId,
      userId: this.userId,
      properties: {
        // 基础性能指标
        operationType: event.operationType,
        duration: event.duration,
        fps: event.fps,
        memoryDelta: event.memoryDelta,
        longTaskCount: event.longTaskCount,

        // 业务指标
        inputComplexity: event.inputComplexity,
        outputComplexity: event.outputComplexity,
        success: event.success,
        errorType: event.errorType,

        // 用户行为指标
        userExperience: this.calculateUserExperience(event),
        performanceScore: this.calculatePerformanceScore(event),

        // 实验分组
        experimentGroup: this.getExperimentGroup('boolean_optimization'),

        // 环境信息
        browser: this.getBrowserInfo(),
        deviceType: this.getDeviceType(),
        networkType: this.getNetworkType(),
      },
    }

    this.eventQueue.push(analyticsEvent)
    this.checkQueueSize()
  }

  /**
   * 用户行为埋点 - 展示用户交互分析能力
   */
  trackUserInteraction(event: UserInteractionEvent): void {
    const analyticsEvent: AnalyticsEvent = {
      eventType: 'user_interaction',
      timestamp: Date.now(),
      sessionId: this.sessionId,
      userId: this.userId,
      properties: {
        interactionType: event.type,
        targetElement: event.target,
        interactionDuration: event.duration,
        performanceImpact: event.performanceImpact,

        // 用户意图分析
        userIntent: this.analyzeUserIntent(event),
        completionRate: this.calculateCompletionRate(event),

        // 转化漏斗分析
        funnelStage: this.getFunnelStage(event),
        conversionProbability: this.calculateConversionProbability(event),
      },
    }

    this.eventQueue.push(analyticsEvent)
  }

  /**
   * 性能异常埋点 - 展示错误监控和预警能力
   */
  trackPerformanceAnomaly(event: PerformanceAnomalyEvent): void {
    const analyticsEvent: AnalyticsEvent = {
      eventType: 'performance_anomaly',
      timestamp: Date.now(),
      sessionId: this.sessionId,
      userId: this.userId,
      properties: {
        anomalyType: event.type,
        severity: event.severity,
        impact: event.impact,

        // 异常分析
        rootCause: this.analyzeRootCause(event),
        affectedUsers: event.affectedUsers,
        businessImpact: this.calculateBusinessImpact(event),

        // 预警信息
        alertLevel: this.determineAlertLevel(event),
        autoRecovery: event.autoRecovery,
        manualIntervention: event.manualIntervention,
      },
    }

    this.eventQueue.push(analyticsEvent)
    this.triggerAlertIfNeeded(event)
  }

  /**
   * 业务转化埋点 - 展示业务价值分析能力
   */
  trackBusinessConversion(event: BusinessConversionEvent): void {
    const analyticsEvent: AnalyticsEvent = {
      eventType: 'business_conversion',
      timestamp: Date.now(),
      sessionId: this.sessionId,
      userId: this.userId,
      properties: {
        conversionType: event.type,
        conversionValue: event.value,
        performanceContext: event.performanceContext,

        // 业务分析
        revenueImpact: this.calculateRevenueImpact(event),
        userLifetimeValue: this.calculateUserLTV(event),
        retentionProbability: this.calculateRetentionProbability(event),

        // 归因分析
        attributionSource: this.getAttributionSource(event),
        performanceContribution: this.calculatePerformanceContribution(event),
      },
    }

    this.eventQueue.push(analyticsEvent)
  }

  /**
   * 计算用户体验分数 - 展示量化分析能力
   */
  private calculateUserExperience(event: BooleanOperationEvent): number {
    const weights = {
      duration: 0.4,
      fps: 0.3,
      memory: 0.2,
      errors: 0.1,
    }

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
   * 计算性能分数 - 展示技术评估能力
   */
  private calculatePerformanceScore(event: BooleanOperationEvent): number {
    const baseline = {
      duration: 300, // ms
      fps: 50,
      memory: 50 * 1024 * 1024, // 50MB
      complexity: 1000,
    }

    const durationRatio = Math.min(1, baseline.duration / event.duration)
    const fpsRatio = Math.min(1, event.fps / baseline.fps)
    const memoryRatio = Math.max(0, 1 - event.memoryDelta / baseline.memory)
    const complexityRatio = Math.min(1, baseline.complexity / event.inputComplexity)

    return ((durationRatio + fpsRatio + memoryRatio + complexityRatio) / 4) * 100
  }

  /**
   * 分析用户意图 - 展示用户行为分析能力
   */
  private analyzeUserIntent(event: UserInteractionEvent): string {
    const patterns = {
      rapid_clicks: event.duration < 100 && event.type === 'click',
      exploration: event.duration > 2000 && event.type === 'hover',
      efficiency: event.duration < 500 && event.performanceImpact < 0.1,
      frustration: event.duration > 5000 || event.performanceImpact > 0.5,
    }

    if (patterns.frustration) return 'frustration'
    if (patterns.efficiency) return 'efficiency'
    if (patterns.exploration) return 'exploration'
    if (patterns.rapid_clicks) return 'rapid_clicks'

    return 'normal'
  }

  /**
   * 计算完成率 - 展示业务分析能力
   */
  private calculateCompletionRate(event: UserInteractionEvent): number {
    const completionFactors = {
      performanceThreshold: event.performanceImpact < 0.3,
      durationThreshold: event.duration < 2000,
      userEngagement: event.type !== 'abandon',
    }

    const positiveFactors = Object.values(completionFactors).filter(Boolean).length
    return (positiveFactors / Object.keys(completionFactors).length) * 100
  }

  /**
   * 获取漏斗阶段 - 展示转化漏斗分析能力
   */
  private getFunnelStage(event: UserInteractionEvent): string {
    const funnelStages = {
      awareness: event.type === 'page_view',
      interest: event.type === 'hover' || event.type === 'scroll',
      consideration: event.type === 'click' && event.target.includes('button'),
      action: event.type === 'submit' || event.type === 'purchase',
      retention: event.type === 'return_visit',
    }

    for (const [stage, condition] of Object.entries(funnelStages)) {
      if (condition) return stage
    }

    return 'unknown'
  }

  /**
   * 计算转化概率 - 展示预测分析能力
   */
  private calculateConversionProbability(event: UserInteractionEvent): number {
    const baseProbability = 0.1
    const multipliers = {
      performance: event.performanceImpact < 0.2 ? 1.5 : 0.8,
      engagement: event.duration > 1000 ? 1.3 : 0.9,
      intent: this.analyzeUserIntent(event) === 'efficiency' ? 1.4 : 1.0,
    }

    return Math.min(
      1,
      baseProbability * multipliers.performance * multipliers.engagement * multipliers.intent
    )
  }

  /**
   * 分析根本原因 - 展示问题诊断能力
   */
  private analyzeRootCause(event: PerformanceAnomalyEvent): string {
    const rootCausePatterns = {
      memory_leak: event.type === 'memory_spike' && event.memoryDelta > 100 * 1024 * 1024,
      algorithm_complexity: event.type === 'slow_operation' && event.inputComplexity > 10000,
      browser_limitation: event.type === 'fps_drop' && event.fps < 30,
      network_issue: event.type === 'timeout' && event.networkLatency > 5000,
      user_behavior: event.type === 'rapid_operations' && event.operationCount > 10,
    }

    for (const [cause, condition] of Object.entries(rootCausePatterns)) {
      if (condition) return cause
    }

    return 'unknown'
  }

  /**
   * 计算业务影响 - 展示业务价值分析能力
   */
  private calculateBusinessImpact(event: PerformanceAnomalyEvent): number {
    const impactFactors = {
      userCount: event.affectedUsers,
      duration: event.duration / 1000, // 转换为秒
      severity: event.severity === 'critical' ? 3 : event.severity === 'high' ? 2 : 1,
      conversionRate: 0.05, // 假设5%的转化率
    }

    return (
      impactFactors.userCount *
      impactFactors.duration *
      impactFactors.severity *
      impactFactors.conversionRate
    )
  }

  /**
   * 确定告警级别 - 展示运维能力
   */
  private determineAlertLevel(event: PerformanceAnomalyEvent): string {
    const severity = event.severity
    const impact = event.impact
    const affectedUsers = event.affectedUsers

    if (severity === 'critical' || impact > 1000 || affectedUsers > 1000) {
      return 'p0'
    } else if (severity === 'high' || impact > 100 || affectedUsers > 100) {
      return 'p1'
    } else if (severity === 'medium' || impact > 10 || affectedUsers > 10) {
      return 'p2'
    } else {
      return 'p3'
    }
  }

  /**
   * 计算收入影响 - 展示商业分析能力
   */
  private calculateRevenueImpact(event: BusinessConversionEvent): number {
    const baseRevenue = event.value
    const performanceMultiplier = event.performanceContext > 0.8 ? 1.2 : 0.8
    const userLTV = this.calculateUserLTV(event)

    return baseRevenue * performanceMultiplier * userLTV
  }

  /**
   * 计算用户生命周期价值 - 展示用户价值分析能力
   */
  private calculateUserLTV(event: BusinessConversionEvent): number {
    const avgOrderValue = event.value
    const purchaseFrequency = 2.5 // 假设平均购买频率
    const customerLifespan = 2 // 假设客户生命周期2年
    const retentionRate = 0.7 // 假设70%留存率

    return avgOrderValue * purchaseFrequency * customerLifespan * retentionRate
  }

  /**
   * 计算留存概率 - 展示用户行为预测能力
   */
  private calculateRetentionProbability(event: BusinessConversionEvent): number {
    const baseRetention = 0.3
    const performanceMultiplier = event.performanceContext > 0.9 ? 1.3 : 0.7
    const conversionValue = event.value > 100 ? 1.2 : 1.0

    return Math.min(1, baseRetention * performanceMultiplier * conversionValue)
  }

  /**
   * 获取归因来源 - 展示营销分析能力
   */
  private getAttributionSource(event: BusinessConversionEvent): string {
    const sources = {
      organic: event.performanceContext > 0.9,
      paid: event.performanceContext < 0.7,
      referral: event.performanceContext > 0.8 && event.performanceContext < 0.9,
      direct: event.performanceContext > 0.7 && event.performanceContext < 0.8,
    }

    for (const [source, condition] of Object.entries(sources)) {
      if (condition) return source
    }

    return 'unknown'
  }

  /**
   * 计算性能贡献度 - 展示ROI分析能力
   */
  private calculatePerformanceContribution(event: BusinessConversionEvent): number {
    const performanceThreshold = 0.8
    const contribution =
      event.performanceContext > performanceThreshold
        ? (event.performanceContext - performanceThreshold) / (1 - performanceThreshold)
        : 0

    return Math.max(0, Math.min(1, contribution))
  }

  /**
   * 初始化实验分组 - 展示A/B测试能力
   */
  private initializeExperimentGroups(): void {
    const experiments = {
      boolean_optimization: ['control', 'experiment_a', 'experiment_b'],
      ui_optimization: ['control', 'new_ui'],
      algorithm_optimization: ['control', 'wasm', 'web_worker'],
    }

    for (const [experiment, groups] of Object.entries(experiments)) {
      const randomIndex = Math.floor(Math.random() * groups.length)
      this.experimentGroups.set(experiment, groups[randomIndex])
    }
  }

  /**
   * 获取实验分组 - 展示实验设计能力
   */
  private getExperimentGroup(experiment: string): string {
    return this.experimentGroups.get(experiment) || 'control'
  }

  /**
   * 获取浏览器信息 - 展示环境分析能力
   */
  private getBrowserInfo(): string {
    const userAgent = navigator.userAgent
    if (userAgent.includes('Chrome')) return 'chrome'
    if (userAgent.includes('Firefox')) return 'firefox'
    if (userAgent.includes('Safari')) return 'safari'
    if (userAgent.includes('Edge')) return 'edge'
    return 'unknown'
  }

  /**
   * 获取设备类型 - 展示设备适配能力
   */
  private getDeviceType(): string {
    const userAgent = navigator.userAgent
    if (/Mobile|Android|iPhone|iPad/.test(userAgent)) return 'mobile'
    if (/Tablet|iPad/.test(userAgent)) return 'tablet'
    return 'desktop'
  }

  /**
   * 获取网络类型 - 展示网络分析能力
   */
  private getNetworkType(): string {
    if ('connection' in navigator) {
      const connection = (navigator as any).connection
      return connection.effectiveType || 'unknown'
    }
    return 'unknown'
  }

  /**
   * 生成会话ID - 展示用户追踪能力
   */
  private generateSessionId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
  }

  /**
   * 检查队列大小 - 展示性能优化能力
   */
  private checkQueueSize(): void {
    if (this.eventQueue.length > 100) {
      this.flushEvents()
    }
  }

  /**
   * 定期刷新事件 - 展示数据管理能力
   */
  private startPeriodicFlush(): void {
    setInterval(() => {
      if (this.eventQueue.length > 0) {
        this.flushEvents()
      }
    }, 30000) // 每30秒刷新一次
  }

  /**
   * 刷新事件队列 - 展示数据处理能力
   */
  private flushEvents(): void {
    const events = [...this.eventQueue]
    this.eventQueue = []

    // 模拟发送到分析服务器
    this.sendToAnalyticsServer(events)
  }

  /**
   * 发送到分析服务器 - 展示后端集成能力
   */
  private sendToAnalyticsServer(events: AnalyticsEvent[]): void {
    // 实际项目中这里会发送到真实的分析服务器
    console.log('[Analytics] Sending events to server:', events.length)

    // 模拟网络请求
    fetch('/api/analytics/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events }),
    }).catch(error => {
      console.error('[Analytics] Failed to send events:', error)
      // 失败时重新加入队列
      this.eventQueue.unshift(...events)
    })
  }

  /**
   * 触发告警 - 展示监控告警能力
   */
  private triggerAlertIfNeeded(event: PerformanceAnomalyEvent): void {
    const alertLevel = this.determineAlertLevel(event)

    if (alertLevel === 'p0' || alertLevel === 'p1') {
      this.sendAlert({
        level: alertLevel,
        message: `Performance anomaly detected: ${event.type}`,
        details: event,
        timestamp: Date.now(),
      })
    }
  }

  /**
   * 发送告警 - 展示运维集成能力
   */
  private sendAlert(alert: Alert): void {
    // 实际项目中这里会发送到告警系统
    console.error('[Alert]', alert)

    // 模拟发送到告警系统
    fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(alert),
    }).catch(error => {
      console.error('[Alert] Failed to send alert:', error)
    })
  }

  /**
   * 设置用户ID - 展示用户管理能力
   */
  setUserId(userId: string): void {
    this.userId = userId
  }

  /**
   * 获取分析报告 - 展示数据分析能力
   */
  getAnalyticsReport(): AnalyticsReport {
    const events = this.eventQueue
    const totalEvents = events.length

    const report: AnalyticsReport = {
      totalEvents,
      eventTypes: this.countEventTypes(events),
      performanceMetrics: this.calculatePerformanceMetrics(events),
      userBehavior: this.analyzeUserBehavior(events),
      businessImpact: this.calculateBusinessImpact(events),
      recommendations: this.generateRecommendations(events),
    }

    return report
  }

  /**
   * 统计事件类型 - 展示数据统计能力
   */
  private countEventTypes(events: AnalyticsEvent[]): Record<string, number> {
    return events.reduce(
      (acc, event) => {
        acc[event.eventType] = (acc[event.eventType] || 0) + 1
        return acc
      },
      {} as Record<string, number>
    )
  }

  /**
   * 计算性能指标 - 展示指标计算能力
   */
  private calculatePerformanceMetrics(events: AnalyticsEvent[]): PerformanceMetrics {
    const booleanEvents = events.filter(e => e.eventType === 'boolean_operation')

    if (booleanEvents.length === 0) {
      return {
        avgDuration: 0,
        avgFPS: 0,
        avgMemoryDelta: 0,
        successRate: 0,
      }
    }

    const durations = booleanEvents.map(e => e.properties.duration)
    const fpsValues = booleanEvents.map(e => e.properties.fps)
    const memoryDeltas = booleanEvents.map(e => e.properties.memoryDelta)
    const successCount = booleanEvents.filter(e => e.properties.success).length

    return {
      avgDuration: durations.reduce((a, b) => a + b, 0) / durations.length,
      avgFPS: fpsValues.reduce((a, b) => a + b, 0) / fpsValues.length,
      avgMemoryDelta: memoryDeltas.reduce((a, b) => a + b, 0) / memoryDeltas.length,
      successRate: (successCount / booleanEvents.length) * 100,
    }
  }

  /**
   * 分析用户行为 - 展示行为分析能力
   */
  private analyzeUserBehavior(events: AnalyticsEvent[]): UserBehaviorAnalysis {
    const interactionEvents = events.filter(e => e.eventType === 'user_interaction')

    return {
      totalInteractions: interactionEvents.length,
      avgInteractionDuration:
        interactionEvents.reduce((sum, e) => sum + e.properties.interactionDuration, 0) /
        interactionEvents.length,
      mostCommonIntent: this.getMostCommonValue(interactionEvents, 'userIntent'),
      completionRate:
        interactionEvents.reduce((sum, e) => sum + e.properties.completionRate, 0) /
        interactionEvents.length,
    }
  }

  /**
   * 计算业务影响 - 展示业务分析能力
   */
  private calculateBusinessImpact(events: AnalyticsEvent[]): BusinessImpactAnalysis {
    const conversionEvents = events.filter(e => e.eventType === 'business_conversion')

    return {
      totalConversions: conversionEvents.length,
      totalRevenue: conversionEvents.reduce((sum, e) => sum + e.properties.conversionValue, 0),
      avgConversionValue:
        conversionEvents.reduce((sum, e) => sum + e.properties.conversionValue, 0) /
        conversionEvents.length,
      avgRetentionProbability:
        conversionEvents.reduce((sum, e) => sum + e.properties.retentionProbability, 0) /
        conversionEvents.length,
    }
  }

  /**
   * 生成建议 - 展示优化建议能力
   */
  private generateRecommendations(events: AnalyticsEvent[]): string[] {
    const recommendations: string[] = []
    const performanceMetrics = this.calculatePerformanceMetrics(events)

    if (performanceMetrics.avgDuration > 500) {
      recommendations.push('考虑优化布尔运算算法或使用Web Workers')
    }

    if (performanceMetrics.avgFPS < 50) {
      recommendations.push('优化UI渲染性能，减少主线程阻塞')
    }

    if (performanceMetrics.avgMemoryDelta > 100 * 1024 * 1024) {
      recommendations.push('检查内存泄漏，优化内存使用')
    }

    if (performanceMetrics.successRate < 95) {
      recommendations.push('提高错误处理机制，增加用户反馈')
    }

    return recommendations
  }

  /**
   * 获取最常见值 - 展示数据统计能力
   */
  private getMostCommonValue(events: AnalyticsEvent[], property: string): string {
    const values = events.map(e => e.properties[property]).filter(Boolean)
    const counts = values.reduce(
      (acc, value) => {
        acc[value] = (acc[value] || 0) + 1
        return acc
      },
      {} as Record<string, number>
    )

    return Object.entries(counts).sort(([, a], [, b]) => b - a)[0]?.[0] || 'unknown'
  }
}

// 类型定义
interface AnalyticsEvent {
  eventType: string
  timestamp: number
  sessionId: string
  userId?: string
  properties: Record<string, any>
}

interface BooleanOperationEvent {
  operationType: string
  duration: number
  fps: number
  memoryDelta: number
  longTaskCount: number
  inputComplexity: number
  outputComplexity: number
  success: boolean
  errorType?: string
}

interface UserInteractionEvent {
  type: string
  target: string
  duration: number
  performanceImpact: number
}

interface PerformanceAnomalyEvent {
  type: string
  severity: 'low' | 'medium' | 'high' | 'critical'
  impact: number
  affectedUsers: number
  duration: number
  memoryDelta?: number
  fps?: number
  inputComplexity?: number
  operationCount?: number
  networkLatency?: number
  autoRecovery: boolean
  manualIntervention: boolean
}

interface BusinessConversionEvent {
  type: string
  value: number
  performanceContext: number
}

interface Alert {
  level: string
  message: string
  details: any
  timestamp: number
}

interface AnalyticsReport {
  totalEvents: number
  eventTypes: Record<string, number>
  performanceMetrics: PerformanceMetrics
  userBehavior: UserBehaviorAnalysis
  businessImpact: BusinessImpactAnalysis
  recommendations: string[]
}

interface PerformanceMetrics {
  avgDuration: number
  avgFPS: number
  avgMemoryDelta: number
  successRate: number
}

interface UserBehaviorAnalysis {
  totalInteractions: number
  avgInteractionDuration: number
  mostCommonIntent: string
  completionRate: number
}

interface BusinessImpactAnalysis {
  totalConversions: number
  totalRevenue: number
  avgConversionValue: number
  avgRetentionProbability: number
}

export const performanceAnalytics = PerformanceAnalytics.getInstance()
