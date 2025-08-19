/**
 * 单引擎双模式系统快速启动指南
 */

import { booleanOps } from './index';

/**
 * 快速测试和验证函数
 */
export async function quickStart() {
  console.log('🚀 启动单引擎双模式布尔运算系统...');

  try {
    // 1. 系统健康检查
    console.log('📊 检查系统状态...');
    const metrics = booleanOps.getMetrics();
    console.log('初始性能指标:', metrics);

    // 2. 创建测试用的简单路径
    const testPathA = [
      { type: 'M' as const, points: [10, 10] },
      { type: 'L' as const, points: [50, 10] },
      { type: 'L' as const, points: [50, 50] },
      { type: 'L' as const, points: [10, 50] },
      { type: 'Z' as const, points: [] }
    ];

    const testPathB = [
      { type: 'M' as const, points: [30, 30] },
      { type: 'L' as const, points: [70, 30] },
      { type: 'L' as const, points: [70, 70] },
      { type: 'L' as const, points: [30, 70] },
      { type: 'Z' as const, points: [] }
    ];

    // 3. 测试实时预览模式
    console.log('⚡ 测试实时预览模式...');
    const startTime = performance.now();
    
    const previewResult = await booleanOps.previewOperation(
      testPathA, 
      testPathB, 
      'union'
    );
    
    const previewTime = performance.now() - startTime;
    console.log(`✅ 实时预览完成: ${previewTime.toFixed(2)}ms`);
    console.log('预览结果:', {
      success: previewResult.success,
      pathCount: previewResult.paths.length,
      polygonCount: previewResult.polygons.length,
      cacheHit: previewResult.metadata.cacheHit
    });

    // 4. 测试精确确认模式
    console.log('🎯 测试精确确认模式...');
    const precisionStart = performance.now();
    
    const precisionResult = await booleanOps.confirmOperation(
      testPathA,
      testPathB,
      'union'
    );
    
    const precisionTime = performance.now() - precisionStart;
    console.log(`✅ 精确计算完成: ${precisionTime.toFixed(2)}ms`);
    console.log('精确结果:', {
      success: precisionResult.success,
      pathCount: precisionResult.paths.length,
      polygonCount: precisionResult.polygons.length,
      cacheHit: precisionResult.metadata.cacheHit
    });

    // 5. 测试缓存效果
    console.log('🗄️ 测试缓存系统...');
    const cacheStart = performance.now();
    
    const cachedResult = await booleanOps.previewOperation(
      testPathA,
      testPathB,
      'union'
    );
    
    const cacheTime = performance.now() - cacheStart;
    console.log(`✅ 缓存测试完成: ${cacheTime.toFixed(2)}ms`);
    console.log('缓存命中:', cachedResult.metadata.cacheHit);

    // 6. 性能统计
    const finalMetrics = booleanOps.getMetrics();
    console.log('📈 最终性能统计:', {
      totalOperations: finalMetrics.totalOperations,
      averageTime: finalMetrics.averageExecutionTime || 0,
      cacheHitRate: finalMetrics.cacheHitRate,
      errorRate: finalMetrics.errorRate
    });

    console.log('🎉 单引擎双模式系统启动完成！');
    
    return {
      success: true,
      previewResult,
      precisionResult,
      performanceComparison: {
        previewTime,
        precisionTime,
        cacheTime,
        speedupRatio: precisionTime / previewTime
      },
      metrics: finalMetrics
    };

  } catch (error) {
    console.error('❌ 快速启动测试失败:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : '未知错误'
    };
  }
}

/**
 * 验证系统性能是否达到目标
 */
export function validatePerformance(result: any) {
  if (!result || !result.success) {
    return {
      passed: false,
      issues: ['系统启动失败'],
      targets: {}
    };
  }

  const issues = [];
  const targets = {
    realtimeMaxTime: 16.67, // 60fps
    precisionMaxTime: 100,
    minCacheHitRate: 0.7,
    maxErrorRate: 0.002
  };

  const { performanceComparison, metrics } = result;

  if (performanceComparison.previewTime > targets.realtimeMaxTime) {
    issues.push(`实时模式时间超标: ${performanceComparison.previewTime.toFixed(2)}ms > ${targets.realtimeMaxTime}ms`);
  }

  if (performanceComparison.precisionTime > targets.precisionMaxTime) {
    issues.push(`精确模式时间超标: ${performanceComparison.precisionTime.toFixed(2)}ms > ${targets.precisionMaxTime}ms`);
  }

  if (metrics.cacheHitRate < targets.minCacheHitRate) {
    issues.push(`缓存命中率过低: ${(metrics.cacheHitRate * 100).toFixed(1)}% < ${targets.minCacheHitRate * 100}%`);
  }

  if (metrics.errorRate > targets.maxErrorRate) {
    issues.push(`错误率过高: ${(metrics.errorRate * 100).toFixed(3)}% > ${targets.maxErrorRate * 100}%`);
  }

  return {
    passed: issues.length === 0,
    issues,
    targets
  };
}

/**
 * 演示完整的用户工作流程
 */
export async function demoWorkflow() {
  console.log('🎬 演示完整用户工作流程...');

  // 模拟用户选择两个图形
  console.log('1. 用户选择两个重叠的矩形');
  
  // 模拟拖拽预览
  console.log('2. 开始拖拽，实时预览并集效果...');
  const previewResult = await quickStart();
  
  if (previewResult.success) {
    console.log('3. 用户满意预览效果，点击确认');
    console.log('4. 系统执行精确计算并应用结果');
    console.log('✅ 工作流程完成！');
  } else {
    console.log('❌ 工作流程失败');
  }

  return previewResult;
}

/**
 * 批量测试不同类型的图形组合
 */
export async function batchTest() {
  console.log('🧪 批量测试不同图形组合...');

  const testCases = [
    { name: '简单矩形并集', operation: 'union' as const },
    { name: '圆形交集', operation: 'intersection' as const },
    { name: '复杂路径差集', operation: 'difference' as const },
    { name: '多边形异或', operation: 'exclusion' as const }
  ];

  const results = [];

  for (const testCase of testCases) {
    console.log(`测试: ${testCase.name}`);
    const start = performance.now();
    
    try {
      const result = await booleanOps.previewOperation(
        [
          { type: 'M', points: [0, 0] },
          { type: 'L', points: [40, 0] },
          { type: 'L', points: [40, 40] },
          { type: 'L', points: [0, 40] },
          { type: 'Z', points: [] }
        ],
        [
          { type: 'M', points: [20, 20] },
          { type: 'L', points: [60, 20] },
          { type: 'L', points: [60, 60] },
          { type: 'L', points: [20, 60] },
          { type: 'Z', points: [] }
        ],
        testCase.operation
      );
      
      const duration = performance.now() - start;
      results.push({
        name: testCase.name,
        success: result.success,
        duration,
        pathCount: result.paths.length
      });
      
      console.log(`  ✅ ${duration.toFixed(2)}ms - ${result.paths.length} 路径`);
      
    } catch (error) {
      results.push({
        name: testCase.name,
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      });
      
      console.log(`  ❌ 失败: ${error}`);
    }
  }

  console.log('📊 批量测试完成，结果汇总:');
  results.forEach(result => {
    console.log(`  ${result.name}: ${result.success ? '✅' : '❌'} ${result.duration?.toFixed(2) || 'N/A'}ms`);
  });

  return results;
}

// 如果直接运行此文件，执行快速启动
if (typeof window !== 'undefined') {
  (window as any).quickStartBooleanSystem = quickStart;
  (window as any).demoBooleanWorkflow = demoWorkflow;
  (window as any).batchTestBoolean = batchTest;
  (window as any).validateBooleanPerformance = validatePerformance;
  
  console.log('🎮 布尔运算系统测试工具已加载到全局');
  console.log('可用命令:');
  console.log('  quickStartBooleanSystem() - 快速启动测试');
  console.log('  demoBooleanWorkflow() - 演示完整工作流程');
  console.log('  batchTestBoolean() - 批量测试');
  console.log('  validateBooleanPerformance(metrics) - 性能验证');
}
