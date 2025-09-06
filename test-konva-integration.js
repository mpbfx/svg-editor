/**
 * 布尔组Konva集成测试脚本
 * 测试布尔组直接从Canvas获取Konva节点数据的新机制
 */

// 测试Canvas数据提取功能
function testCanvasDataExtraction() {
  console.log('🧪 开始测试Canvas数据提取功能...')

  // 检查全局Canvas实例是否可用
  if (window.globalCanvasInstance) {
    console.log('✅ 全局Canvas实例可用')

    // 测试获取单个节点数据
    if (typeof window.globalCanvasInstance.getKonvaNodeData === 'function') {
      console.log('✅ getKonvaNodeData方法存在')
    } else {
      console.error('❌ getKonvaNodeData方法不存在')
    }

    // 测试批量获取节点数据
    if (typeof window.globalCanvasInstance.getKonvaNodesData === 'function') {
      console.log('✅ getKonvaNodesData方法存在')
    } else {
      console.error('❌ getKonvaNodesData方法不存在')
    }
  } else {
    console.error('❌ 全局Canvas实例不可用')
  }
}

// 测试布尔组数据获取机制
function testBooleanGroupDataAccess() {
  console.log('🧪 开始测试布尔组数据获取机制...')

  // 模拟创建一个布尔组来测试数据获取
  try {
    // 检查EvaluationPipeline是否可用
    if (window.globalEvaluationPipeline) {
      console.log('✅ 全局EvaluationPipeline可用')

      // 这里可以添加更多的测试逻辑
      console.log('📝 建议手动测试：')
      console.log('1. 创建两个图形')
      console.log('2. 创建布尔组')
      console.log('3. 移动其中一个图形')
      console.log('4. 观察布尔组是否自动重新计算')
    } else {
      console.warn('⚠️ 全局EvaluationPipeline不可用，无法进行完整测试')
    }
  } catch (error) {
    console.error('❌ 测试布尔组数据获取失败:', error)
  }
}

// 测试事件流
function testEventFlow() {
  console.log('🧪 开始测试事件流...')

  // 监听shape-change-detected事件
  let eventCount = 0
  const eventListener = event => {
    eventCount++
    console.log(`📡 接收到第${eventCount}个shape-change-detected事件:`, {
      shapesCount: event.detail.shapes?.length,
      triggerType: event.detail.triggerType,
      timestamp: event.detail.timestamp,
    })
  }

  document.addEventListener('shape-change-detected', eventListener)

  console.log('✅ 已设置事件监听器，请手动移动图形来测试')

  // 10秒后移除监听器
  setTimeout(() => {
    document.removeEventListener('shape-change-detected', eventListener)
    console.log(`🏁 测试结束，共接收到${eventCount}个事件`)
  }, 10000)
}

// 性能测试
function testPerformance() {
  console.log('🧪 开始性能测试...')

  if (!window.globalCanvasInstance) {
    console.error('❌ Canvas实例不可用，无法进行性能测试')
    return
  }

  // 模拟获取多个节点的数据
  const testIds = ['test-rect-1', 'test-circle-1', 'test-path-1']

  const startTime = performance.now()
  const data = window.globalCanvasInstance.getKonvaNodesData(testIds)
  const endTime = performance.now()

  console.log(`⚡ 性能测试结果:`, {
    requestedIds: testIds.length,
    foundData: data.length,
    duration: `${(endTime - startTime).toFixed(2)}ms`,
    averagePerNode: `${((endTime - startTime) / Math.max(data.length, 1)).toFixed(2)}ms`,
  })
}

// 主测试函数
function runIntegrationTests() {
  console.log('🚀 开始布尔组Konva集成测试...')

  testCanvasDataExtraction()
  testBooleanGroupDataAccess()
  testEventFlow()
  testPerformance()

  console.log('✅ 集成测试完成，请查看控制台输出结果')
}

// 在控制台中运行测试
if (typeof window !== 'undefined') {
  window.runBooleanGroupIntegrationTests = runIntegrationTests
  console.log('💡 在浏览器控制台中运行 runBooleanGroupIntegrationTests() 来开始测试')
} else {
  // Node.js环境下的测试
  runIntegrationTests()
}
