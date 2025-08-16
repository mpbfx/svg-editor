/**
 * 性能监控模块 - 数据埋点与分析
 * 
 * 功能：
 * 1. 运算性能统计
 * 2. 错误率监控
 * 3. 缓存命中率追踪
 * 4. 实时性能告警
 */

import { BooleanOperationType, ProcessingMode, PerformanceMetrics } from './types';

export class BooleanMetrics {
  private stats: PerformanceMetrics = {
    totalOperations: 0,
    averageTime: 0,
    cacheHitRate: 0,
    errorRate: 0,
    operationStats: {
      union: { count: 0, averageTime: 0, errorCount: 0 },
      intersection: { count: 0, averageTime: 0, errorCount: 0 },
      difference: { count: 0, averageTime: 0, errorCount: 0 },
      exclusion: { count: 0, averageTime: 0, errorCount: 0 }
    },
    modeStats: {
      realtime: { count: 0, averageTime: 0, errorCount: 0 },
      precision: { count: 0, averageTime: 0, errorCount: 0 }
    }
  };

  private totalTime = 0;
  private totalCacheRequests = 0;
  private cacheHits = 0;
  private totalErrors = 0;

  // 性能阈值配置
  private readonly PERFORMANCE_THRESHOLDS = {
    realtime: {
      maxTime: 16.67, // 60fps = 16.67ms per frame
      warningTime: 12
    },
    precision: {
      maxTime: 100,   // 100ms for precision mode
      warningTime: 50
    }
  };

  /**
   * 记录操作性能
   */
  recordOperation(
    operation: BooleanOperationType,
    mode: ProcessingMode,
    duration: number,
    resultComplexity: number
  ): void {
    // 更新总体统计
    this.stats.totalOperations++;
    this.totalTime += duration;
    this.stats.averageTime = this.totalTime / this.stats.totalOperations;

    // 更新操作类型统计
    const opStats = this.stats.operationStats[operation];
    const oldTotal = opStats.count * opStats.averageTime;
    opStats.count++;
    opStats.averageTime = (oldTotal + duration) / opStats.count;

    // 更新模式统计
    const modeStats = this.stats.modeStats[mode];
    const oldModeTotal = modeStats.count * modeStats.averageTime;
    modeStats.count++;
    modeStats.averageTime = (oldModeTotal + duration) / modeStats.count;

    // 性能告警检查
    this.checkPerformanceThresholds(operation, mode, duration);

    // 记录复杂度相关指标
    this.recordComplexityMetrics(operation, mode, resultComplexity, duration);
  }

  /**
   * 记录缓存命中
   */
  recordCacheHit(operation: BooleanOperationType, mode: ProcessingMode): void {
    this.totalCacheRequests++;
    this.cacheHits++;
    this.updateCacheHitRate();
  }

  /**
   * 记录缓存未命中
   */
  recordCacheMiss(operation: BooleanOperationType, mode: ProcessingMode): void {
    this.totalCacheRequests++;
    this.updateCacheHitRate();
  }

  /**
   * 记录错误
   */
  recordError(operation: BooleanOperationType, mode: ProcessingMode, error: Error): void {
    this.totalErrors++;
    this.stats.errorRate = this.totalErrors / this.stats.totalOperations;

    // 更新操作类型错误统计
    this.stats.operationStats[operation].errorCount++;

    // 更新模式错误统计
    this.stats.modeStats[mode].errorCount++;

    // 错误日志记录
    this.logError(operation, mode, error);

    // 错误率告警检查
    this.checkErrorThresholds();
  }

  /**
   * 获取当前统计数据
   */
  getStats(): PerformanceMetrics {
    return { ...this.stats };
  }

  /**
   * 获取实时性能摘要
   */
  getPerformanceSummary(): {
    isHealthy: boolean;
    issues: string[];
    recommendations: string[];
  } {
    const issues: string[] = [];
    const recommendations: string[] = [];

    // 检查实时模式性能
    const realtimeStats = this.stats.modeStats.realtime;
    if (realtimeStats.averageTime > this.PERFORMANCE_THRESHOLDS.realtime.maxTime) {
      issues.push(`实时模式平均用时 ${realtimeStats.averageTime.toFixed(2)}ms 超过阈值`);
      recommendations.push('考虑提高简化程度或优化预处理参数');
    }

    // 检查错误率
    if (this.stats.errorRate > 0.002) { // 0.2%
      issues.push(`错误率 ${(this.stats.errorRate * 100).toFixed(3)}% 过高`);
      recommendations.push('检查输入数据质量和算法稳定性');
    }

    // 检查缓存效率
    if (this.stats.cacheHitRate < 0.3 && this.totalCacheRequests > 100) {
      issues.push(`缓存命中率 ${(this.stats.cacheHitRate * 100).toFixed(1)}% 偏低`);
      recommendations.push('优化缓存策略或增加缓存容量');
    }

    return {
      isHealthy: issues.length === 0,
      issues,
      recommendations
    };
  }

  /**
   * 重置统计数据
   */
  reset(): void {
    this.stats = {
      totalOperations: 0,
      averageTime: 0,
      cacheHitRate: 0,
      errorRate: 0,
      operationStats: {
        union: { count: 0, averageTime: 0, errorCount: 0 },
        intersection: { count: 0, averageTime: 0, errorCount: 0 },
        difference: { count: 0, averageTime: 0, errorCount: 0 },
        exclusion: { count: 0, averageTime: 0, errorCount: 0 }
      },
      modeStats: {
        realtime: { count: 0, averageTime: 0, errorCount: 0 },
        precision: { count: 0, averageTime: 0, errorCount: 0 }
      }
    };

    this.totalTime = 0;
    this.totalCacheRequests = 0;
    this.cacheHits = 0;
    this.totalErrors = 0;
  }

  /**
   * 导出性能报告
   */
  exportReport(): string {
    const report = {
      timestamp: new Date().toISOString(),
      summary: this.getPerformanceSummary(),
      detailed: this.stats,
      thresholds: this.PERFORMANCE_THRESHOLDS
    };

    return JSON.stringify(report, null, 2);
  }

  /**
   * 更新缓存命中率
   */
  private updateCacheHitRate(): void {
    this.stats.cacheHitRate = this.totalCacheRequests > 0 
      ? this.cacheHits / this.totalCacheRequests 
      : 0;
  }

  /**
   * 检查性能阈值
   */
  private checkPerformanceThresholds(
    operation: BooleanOperationType,
    mode: ProcessingMode,
    duration: number
  ): void {
    const threshold = this.PERFORMANCE_THRESHOLDS[mode];
    
    if (duration > threshold.maxTime) {
      console.warn(
        `⚠️ 性能告警: ${operation} (${mode}) 用时 ${duration.toFixed(2)}ms 超过阈值 ${threshold.maxTime}ms`
      );
    } else if (duration > threshold.warningTime) {
      console.info(
        `⚡ 性能提醒: ${operation} (${mode}) 用时 ${duration.toFixed(2)}ms 接近阈值`
      );
    }
  }

  /**
   * 记录复杂度相关指标
   */
  private recordComplexityMetrics(
    operation: BooleanOperationType,
    mode: ProcessingMode,
    resultComplexity: number,
    duration: number
  ): void {
    // 可以在这里记录复杂度与性能的关系
    // 用于后续的性能预测和优化建议
    
    const complexityPerformanceRatio = duration / Math.max(resultComplexity, 1);
    
    // 存储到内部指标中（可扩展）
    if (!this.stats.operationStats[operation]) {
      return;
    }
    
    // 可以添加更多复杂度相关的统计
  }

  /**
   * 错误日志记录
   */
  private logError(operation: BooleanOperationType, mode: ProcessingMode, error: Error): void {
    const errorInfo = {
      timestamp: new Date().toISOString(),
      operation,
      mode,
      message: error.message,
      stack: error.stack
    };

    console.error('布尔运算错误:', errorInfo);
    
    // 在生产环境中，这里可以发送到监控系统
    // analytics.track('boolean_operation_error', errorInfo);
  }

  /**
   * 检查错误率阈值
   */
  private checkErrorThresholds(): void {
    if (this.stats.errorRate > 0.005) { // 0.5% 严重告警
      console.error(
        `🚨 严重告警: 错误率 ${(this.stats.errorRate * 100).toFixed(3)}% 超过严重阈值`
      );
    } else if (this.stats.errorRate > 0.002) { // 0.2% 一般告警
      console.warn(
        `⚠️ 错误告警: 错误率 ${(this.stats.errorRate * 100).toFixed(3)}% 超过告警阈值`
      );
    }
  }

  /**
   * 获取操作分布统计
   */
  getOperationDistribution(): Record<BooleanOperationType, number> {
    const total = this.stats.totalOperations;
    if (total === 0) {
      return {
        union: 0,
        intersection: 0,
        difference: 0,
        exclusion: 0
      };
    }

    return {
      union: this.stats.operationStats.union.count / total,
      intersection: this.stats.operationStats.intersection.count / total,
      difference: this.stats.operationStats.difference.count / total,
      exclusion: this.stats.operationStats.exclusion.count / total
    };
  }

  /**
   * 获取模式分布统计
   */
  getModeDistribution(): Record<ProcessingMode, number> {
    const total = this.stats.totalOperations;
    if (total === 0) {
      return {
        realtime: 0,
        precision: 0
      };
    }

    return {
      realtime: this.stats.modeStats.realtime.count / total,
      precision: this.stats.modeStats.precision.count / total
    };
  }
}
