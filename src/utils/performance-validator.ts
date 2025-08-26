/**
 * 性能数据验证器 - 确保监控数据的准确性
 * 通过多维度交叉验证，提供可信的性能指标
 */
export class PerformanceValidator {
  private static instance: PerformanceValidator
  private validationHistory: ValidationRecord[] = []

  static getInstance(): PerformanceValidator {
    if (!PerformanceValidator.instance) {
      PerformanceValidator.instance = new PerformanceValidator()
    }
    return PerformanceValidator.instance
  }

  /**
   * 交叉验证性能数据
   */
  validatePerformanceData(metrics: PerformanceMetrics): ValidationResult {
    const validations = [
      this.validateTimeConsistency(metrics),
      this.validateMemoryConsistency(metrics),
      this.validateFPSConsistency(metrics),
      this.validateComplexityCorrelation(metrics),
    ]

    const isValid = validations.every(v => v.isValid)
    const confidence = this.calculateConfidence(validations)

    const result: ValidationResult = {
      isValid,
      confidence,
      warnings: validations.filter(v => !v.isValid).map(v => v.warning),
      recommendations: this.generateRecommendations(validations),
    }

    this.validationHistory.push({
      timestamp: Date.now(),
      metrics,
      result,
    })

    return result
  }

  /**
   * 验证时间一致性
   */
  private validateTimeConsistency(metrics: PerformanceMetrics): ValidationCheck {
    const { operationDuration, fps, longTaskCount } = metrics

    // 时间逻辑验证
    if (operationDuration < 0) {
      return { isValid: false, warning: '操作耗时不能为负数' }
    }

    // FPS与耗时相关性验证
    if (operationDuration > 100 && fps > 58) {
      return {
        isValid: false,
        warning: '高耗时操作但FPS异常高，可能存在测量误差',
      }
    }

    // 长任务与总耗时关系验证
    const expectedLongTaskTime = longTaskCount * 50 // 假设每个长任务至少50ms
    if (operationDuration < expectedLongTaskTime * 0.8) {
      return {
        isValid: false,
        warning: '长任务数量与总耗时不匹配',
      }
    }

    return { isValid: true }
  }

  /**
   * 验证内存一致性
   */
  private validateMemoryConsistency(metrics: PerformanceMetrics): ValidationCheck {
    const { memoryBefore, memoryAfter, memoryDelta } = metrics

    // 内存变化逻辑验证
    const calculatedDelta = memoryAfter - memoryBefore
    const deltaDifference = Math.abs(calculatedDelta - memoryDelta)

    if (deltaDifference > 1024 * 1024) {
      // 1MB容差
      return {
        isValid: false,
        warning: `内存差值计算不一致: 计算值=${calculatedDelta}, 记录值=${memoryDelta}`,
      }
    }

    // 内存使用合理性验证
    if (memoryAfter > 2 * 1024 * 1024 * 1024) {
      // 2GB
      return {
        isValid: false,
        warning: '内存使用超过2GB，可能存在内存泄漏',
      }
    }

    return { isValid: true }
  }

  /**
   * 验证FPS一致性
   */
  private validateFPSConsistency(metrics: PerformanceMetrics): ValidationCheck {
    const { fps } = metrics

    // FPS范围验证
    if (fps < 0 || fps > 120) {
      return {
        isValid: false,
        warning: `FPS值异常: ${fps}，正常范围应为0-120`,
      }
    }

    // FPS稳定性验证（基于历史数据）
    const recentFPS = this.validationHistory.slice(-5).map(record => record.metrics.fps)

    if (recentFPS.length > 0) {
      const avgFPS = recentFPS.reduce((a, b) => a + b, 0) / recentFPS.length
      const fpsVariance = Math.abs(fps - avgFPS)

      if (fpsVariance > 30) {
        return {
          isValid: false,
          warning: `FPS波动过大: 当前=${fps}, 平均=${avgFPS.toFixed(1)}`,
        }
      }
    }

    return { isValid: true }
  }

  /**
   * 验证复杂度相关性
   */
  private validateComplexityCorrelation(metrics: PerformanceMetrics): ValidationCheck {
    const { inputComplexity, outputComplexity, operationDuration } = metrics

    // 复杂度与耗时相关性验证
    const expectedDuration = inputComplexity * 0.1 + outputComplexity * 0.05 // 简单估算
    const durationRatio = operationDuration / expectedDuration

    if (durationRatio > 10) {
      return {
        isValid: false,
        warning: `耗时与复杂度不匹配: 实际耗时=${operationDuration}ms, 预期耗时=${expectedDuration.toFixed(
          1
        )}ms`,
      }
    }

    return { isValid: true }
  }

  /**
   * 计算数据可信度
   */
  private calculateConfidence(validations: ValidationCheck[]): number {
    const validCount = validations.filter(v => v.isValid).length
    return (validCount / validations.length) * 100
  }

  /**
   * 生成优化建议
   */
  private generateRecommendations(validations: ValidationCheck[]): string[] {
    const recommendations: string[] = []

    validations.forEach(validation => {
      if (!validation.isValid) {
        switch (validation.warning) {
          case '操作耗时不能为负数':
            recommendations.push('检查性能计时器实现，确保使用performance.now()')
            break
          case '高耗时操作但FPS异常高':
            recommendations.push('验证FPS测量逻辑，检查requestAnimationFrame使用')
            break
          case '内存差值计算不一致':
            recommendations.push('检查内存测量时机，确保前后测量在同一执行上下文')
            break
          case 'FPS波动过大':
            recommendations.push('考虑使用移动平均算法平滑FPS数据')
            break
        }
      }
    })

    return recommendations
  }

  /**
   * 获取验证历史统计
   */
  getValidationStats(): ValidationStats {
    const total = this.validationHistory.length
    const valid = this.validationHistory.filter(r => r.result.isValid).length
    const avgConfidence =
      this.validationHistory.reduce((sum, r) => sum + r.result.confidence, 0) / total

    return {
      totalValidations: total,
      validRate: (valid / total) * 100,
      averageConfidence: avgConfidence,
      commonIssues: this.getCommonIssues(),
    }
  }

  private getCommonIssues(): string[] {
    const allWarnings = this.validationHistory.flatMap(r => r.result.warnings).filter(w => w)

    const warningCounts = allWarnings.reduce(
      (acc, warning) => {
        acc[warning] = (acc[warning] || 0) + 1
        return acc
      },
      {} as Record<string, number>
    )

    return Object.entries(warningCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([warning]) => warning)
  }
}

// 类型定义
interface PerformanceMetrics {
  operationDuration: number
  fps: number
  memoryBefore: number
  memoryAfter: number
  memoryDelta: number
  longTaskCount: number
  inputComplexity: number
  outputComplexity: number
}

interface ValidationCheck {
  isValid: boolean
  warning?: string
}

interface ValidationResult {
  isValid: boolean
  confidence: number
  warnings: string[]
  recommendations: string[]
}

interface ValidationRecord {
  timestamp: number
  metrics: PerformanceMetrics
  result: ValidationResult
}

interface ValidationStats {
  totalValidations: number
  validRate: number
  averageConfidence: number
  commonIssues: string[]
}

export const performanceValidator = PerformanceValidator.getInstance()
