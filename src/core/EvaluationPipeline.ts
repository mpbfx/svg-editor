/**
 * 动态求值管线 (Dynamic Evaluation Pipeline)
 *
 * 负责管理布尔组的依赖关系、更新调度和增量计算，
 * 实现高性能的非破坏式布尔运算系统。
 */

import {
  DependencyNode,
  EvaluationTask,
  EvaluationResult,
  PipelineStats,
  ElementData,
  BooleanOpType,
} from '../store/types'

import { BooleanGroup } from './BooleanGroup'

export class EvaluationPipeline {
  // 依赖关系图
  private dependencyGraph = new Map<string, DependencyNode>()

  // 布尔组管理
  private booleanGroups = new Map<string, BooleanGroup>()

  // 任务队列 (优先级队列)
  private taskQueue: EvaluationTask[] = []

  // 状态管理
  private isProcessing = false
  private frameId: number | null = null
  private abortController: AbortController | null = null

  // 性能统计
  private stats: PipelineStats = {
    totalTasks: 0,
    completedTasks: 0,
    failedTasks: 0,
    averageComputeTime: 0,
    peakComputeTime: 0,
    currentQueueLength: 0,
    isProcessing: false,
  }

  // 🔥 性能优化：针对实时同步调整配置参数
  private readonly config = {
    maxConcurrentTasks: 3, // 恢复并发任务数，提升响应速度
    frameTimeLimit: 16, // 16ms - 恢复到16ms，保持流畅
    queueSizeLimit: 20, // 进一步降低队列，避免积压
    retryAttempts: 1, // 保持快速失败
    debounceTime: 50, // 🔥 显著降低去抖时间到50ms，提升实时响应
  }

  // 去抖定时器
  private debounceTimers = new Map<string, number>()

  // 事件监听器
  private listeners = {
    taskComplete: new Set<(result: EvaluationResult) => void>(),
    statsUpdate: new Set<(stats: PipelineStats) => void>(),
    error: new Set<(error: Error) => void>(),
  }

  constructor() {
    // 启动管线处理循环
    this.startProcessingLoop()
    this.setupShapeChangeListener()
  }

  // 🔥 防止循环处理的标记
  private static isProcessingShapeChange = false
  private lastShapeChangeTimestamp = 0

  // 🔥 修复：监听图形变化事件，触发相关布尔组的重新计算
  private setupShapeChangeListener() {
    document.addEventListener('shape-change-detected', ((e: CustomEvent) => {
      const { shapes, timestamp, triggerType = 'property-change' } = e.detail

      // 🔥 防止循环处理
      if (EvaluationPipeline.isProcessingShapeChange) {
        console.warn('⚠️ EvaluationPipeline正在处理图形变化，跳过重复事件')
        return
      }

      // 🔥 防抖：相同时间戳的事件只处理一次
      if (timestamp === this.lastShapeChangeTimestamp) {
        console.log('⚪ 跳过重复的图形变化事件')
        return
      }
      this.lastShapeChangeTimestamp = timestamp

      EvaluationPipeline.isProcessingShapeChange = true

      console.log('🔄 EvaluationPipeline接收到图形变化事件:', {
        shapes,
        shapesCount: shapes?.length,
        timestamp,
        triggerType,
      })

      // 🔥 特殊处理：对于变换结束事件，强制清除变换状态并触发计算
      const isTransformEndEvent = triggerType === 'shape-drag' || triggerType === 'shape-transform'
      if (isTransformEndEvent) {
        console.log('✅ 检测到变换结束事件，强制清除变换状态')
        // 清除所有相关图形的变换状态
        if (shapes && Array.isArray(shapes)) {
          shapes.forEach((shape: any) => {
            if (shape.id) {
              this.markElementTransforming(shape.id, false)
            }
          })
        }
      }

      if (!shapes || !Array.isArray(shapes)) {
        EvaluationPipeline.isProcessingShapeChange = false
        return
      }

      // 提取变化图形的ID和数据
      const changedShapes = shapes.filter((shape: any) => shape.id)
      const changedShapeIds = changedShapes.map((shape: any) => shape.id)

      if (changedShapeIds.length === 0) {
        EvaluationPipeline.isProcessingShapeChange = false
        return
      }

      console.log('🔍 检测到图形变化:', changedShapeIds)

      // 🔥 修复：首先更新布尔组中的源元素数据
      for (const shape of changedShapes) {
        const shapeId = shape.id

        // 为每个变化的图形创建ElementData格式的数据
        const elementData: ElementData = {
          id: shapeId,
          type: shape.type || 'path',
          attrs: shape.attrs || {},
          transform: {
            x: shape.x || 0,
            y: shape.y || 0,
            rotation: shape.rotation || 0,
            scaleX: shape.scaleX || 1,
            scaleY: shape.scaleY || 1,
          },
          style: shape.style || {},
          layerId: shape.layerId || 'main',
          metadata: {
            lastModified: timestamp,
            originalType: shape.originalType || shape.type,
          },
        }

        console.log(`🔄 更新图形数据: ${shapeId}`, {
          type: elementData.type,
          position: { x: elementData.transform.x, y: elementData.transform.y },
          scale: { x: elementData.transform.scaleX, y: elementData.transform.scaleY },
        })

        // 🔥 修复：使用 notifyElementChange 而不是直接调用 processElementChange
        // 这样可以利用变换状态检查和防抖机制
        this.notifyElementChange(shapeId, elementData)
      }

      // 找出包含这些图形的布尔组，并检查是否真的需要重新计算
      const affectedGroupIds = new Set<string>()

      console.log(`🔍 检查 ${this.booleanGroups.size} 个布尔组的依赖关系`)

      for (const [groupId, group] of this.booleanGroups) {
        // 检查布尔组的源元素是否包含变化的图形
        const sourceElementIds = group.sourceElementIds
        const matchingElements = changedShapeIds.filter(shapeId =>
          sourceElementIds.includes(shapeId)
        )

        if (matchingElements.length > 0) {
          // 🔥 新增：只有启用的布尔组才需要重新计算
          if (group.enabled) {
            affectedGroupIds.add(groupId)
            console.log(`🎯 布尔组 ${group.name} 包含变化的图形:`, {
              groupId,
              sourceElements: sourceElementIds,
              changedElements: matchingElements,
              currentStatus: group.status,
              enabled: group.enabled,
            })
          } else {
            console.log(`⚪ 布尔组 ${group.name} 已禁用，跳过重新计算`, {
              changedElements: matchingElements,
            })
          }
        } else {
          console.log(`⚪ 布尔组 ${group.name} 不包含变化的图形`, {
            sourceElements: sourceElementIds,
            changedElements: changedShapeIds,
          })
        }
      }

      // 触发受影响布尔组的重新计算
      for (const groupId of affectedGroupIds) {
        const group = this.booleanGroups.get(groupId)
        if (group) {
          console.log(`⚡ 调度布尔组 ${group.name} 重新计算（当前状态: ${group.status}）`)
          this.scheduleEvaluation(groupId, 'high')
        }
      }

      if (affectedGroupIds.size > 0) {
        console.log(`✅ 共触发 ${affectedGroupIds.size} 个布尔组的重新计算`)
      } else {
        console.log(`🔵 没有布尔组需要重新计算`)
      }

      // 🔥 重置处理标记
      EvaluationPipeline.isProcessingShapeChange = false
    }) as EventListener)

    console.log('🔍 EvaluationPipeline图形变化监听器已设置')
  }

  // ===== 布尔组管理 =====

  createBooleanGroup(
    sourceElementIds: string[],
    operation: 'union' | 'intersect' | 'subtract' | 'xor',
    name?: string,
    enabled: boolean = true
  ): string {
    const group = new BooleanGroup(sourceElementIds, operation, name)
    const groupId = group.id

    // 确保新创建的组默认启用
    group.enabled = enabled

    this.booleanGroups.set(groupId, group)

    // 建立依赖关系
    this.addDependencyNode(groupId, 'boolean-group', sourceElementIds)

    // 监听组变化
    group.onChange(() => {
      this.scheduleEvaluation(groupId, 'medium')
    })

    // 立即调度求值（新创建的布尔组总是需要计算）
    this.scheduleEvaluationForced(groupId, 'high')

    console.log(`📊 创建布尔组: ${group.name} (ID: ${groupId})`)

    return groupId
  }

  createBooleanGroupWithData(
    elementDataList: ElementData[],
    operation: BooleanOpType,
    name?: string,
    enabled: boolean = true
  ): string {
    const sourceElementIds = elementDataList.map(el => el.id)
    const group = new BooleanGroup(sourceElementIds, operation, name)

    // 确保新创建的组默认启用
    group.enabled = enabled

    // 直接设置元素数据到布尔组
    group.setElementData(elementDataList)

    const groupId = group.id
    this.booleanGroups.set(groupId, group)

    // 建立依赖关系
    this.addDependencyNode(groupId, 'boolean-group', sourceElementIds)

    // 监听组变化
    group.onChange(() => {
      this.scheduleEvaluation(groupId, 'medium')
    })

    // 立即调度求值（新创建的布尔组总是需要计算）
    this.scheduleEvaluationForced(groupId, 'high')

    console.log(`📊 创建布尔组（带数据）: ${group.name} (ID: ${groupId})`)

    return groupId
  }

  getBooleanGroup(groupId: string): BooleanGroup | null {
    return this.booleanGroups.get(groupId) || null
  }

  deleteBooleanGroup(groupId: string): boolean {
    const group = this.booleanGroups.get(groupId)
    if (!group) return false

    // 清理依赖关系
    this.removeDependencyNode(groupId)

    // 取消相关任务
    this.cancelTasksForGroup(groupId)

    // 清理组
    group.dispose()
    this.booleanGroups.delete(groupId)

    console.log(`🗑️  删除布尔组: ${groupId}`)

    return true
  }

  getAllBooleanGroups(): BooleanGroup[] {
    return Array.from(this.booleanGroups.values())
  }

  // ===== 元素更新处理 =====

  notifyElementChange(elementId: string, elementData: ElementData) {
    // 🔥 性能优化：变换过程中跳过布尔运算，仅在变换结束时计算
    const isTransformActive = this.isElementTransforming(elementId)

    // 🔥 调试信息：显示当前变换状态
    console.log(
      `📊 notifyElementChange: ${elementId}, 变换状态: ${
        isTransformActive ? '进行中' : '已结束'
      }, 当前变换中的元素: [${Array.from(this.transformingElements).join(', ')}]`
    )

    if (isTransformActive) {
      // 变换过程中，仅更新元素数据但不触发布尔运算
      console.log(`🔄 变换中，跳过布尔运算: ${elementId}`)
      this.updateElementDataOnly(elementId, elementData)
      return
    }

    // 🔥 智能去抖处理 - 仅在变换结束后生效
    const existingTimer = this.debounceTimers.get(elementId)
    if (existingTimer) {
      clearTimeout(existingTimer)
      console.log(`🔄 清除已有的去抖定时器: ${elementId}`)
    }

    // 变换结束后使用较长的去抖时间确保稳定
    const debounceTime = this.config.debounceTime // 使用默认的50ms

    const timer = window.setTimeout(() => {
      console.log(`✅ 变换结束，开始布尔运算: ${elementId}`)
      this.processElementChange(elementId, elementData)
      this.debounceTimers.delete(elementId)
    }, debounceTime)

    this.debounceTimers.set(elementId, timer)
    console.log(`⏰ 设置去抖定时器: ${elementId}, 延迟: ${debounceTime}ms`)
  }

  // 🔥 新增：检查元素是否正在变换中
  private transformingElements = new Set<string>()
  private isElementTransforming(elementId: string): boolean {
    return this.transformingElements.has(elementId)
  }

  // 🔥 新增：标记元素变换状态
  public markElementTransforming(elementId: string, isTransforming: boolean) {
    if (isTransforming) {
      this.transformingElements.add(elementId)
      console.log(
        `🔄 标记元素开始变换: ${elementId}, 当前变换中的元素: [${Array.from(
          this.transformingElements
        ).join(', ')}]`
      )
    } else {
      this.transformingElements.delete(elementId)
      console.log(
        `✅ 标记元素结束变换: ${elementId}, 当前变换中的元素: [${Array.from(
          this.transformingElements
        ).join(', ')}]`
      )
    }
  }

  // 🔥 新增：重置变换状态（用于页面刷新或状态重置时）
  public resetTransformingState() {
    console.log(`🔄 重置变换状态，清理 ${this.transformingElements.size} 个变换中的元素`)
    this.transformingElements.clear()
  }

  // 🔥 新增：获取当前变换状态（用于调试）
  public getTransformingElements(): string[] {
    return Array.from(this.transformingElements)
  }

  // 🔥 新增：测试方法 - 验证防抖机制是否正常工作
  public testDebouncePerformance(elementId: string, testCount: number = 10) {
    console.log(`🧪 开始测试防抖性能，元素: ${elementId}, 测试次数: ${testCount}`)

    let actualProcessCount = 0
    const originalProcessElementChange = this.processElementChange.bind(this)

    // 临时替换 processElementChange 来计数
    this.processElementChange = (id: string, data: ElementData) => {
      actualProcessCount++
      console.log(`📊 实际处理次数: ${actualProcessCount}`)
      return originalProcessElementChange(id, data)
    }

    // 创建测试元素数据
    const testElementData: ElementData = {
      id: elementId,
      type: 'rectangle',
      name: '测试元素',
      attrs: { width: 100, height: 100 },
      style: { fill: '#ff0000' },
      transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 },
      layerId: 'test-layer',
      visible: true,
      locked: false,
      metadata: {},
    }

    // 模拟快速连续的变换事件
    for (let i = 0; i < testCount; i++) {
      const updatedData = {
        ...testElementData,
        transform: {
          ...testElementData.transform,
          x: i * 10,
          y: i * 5,
        },
      }
      this.notifyElementChange(elementId, updatedData)
    }

    // 等待去抖完成后恢复原方法并报告结果
    setTimeout(() => {
      this.processElementChange = originalProcessElementChange
      console.log(`🧪 测试完成！期望处理次数: 1, 实际处理次数: ${actualProcessCount}`)
      console.log(`🧪 防抖效果: ${actualProcessCount === 1 ? '✅ 正常' : '❌ 异常'}`)
    }, this.config.debounceTime + 100)
  }

  // 🔥 新增：仅更新元素数据，不触发布尔运算
  private updateElementDataOnly(elementId: string, elementData: ElementData) {
    // 更新相关布尔组的源元素数据，但不触发重新计算
    this.booleanGroups.forEach(group => {
      if (group.sourceElementIds.includes(elementId)) {
        group.updateSourceElementSilently(elementId, elementData)
      }
    })
  }

  private processElementChange(elementId: string, elementData: ElementData) {
    const node = this.dependencyGraph.get(elementId)
    if (!node) {
      // 创建新的元素节点
      this.addDependencyNode(elementId, 'element', [])
      return
    }

    // 标记节点为脏
    node.isDirty = true

    // 更新相关布尔组的源元素
    node.dependents.forEach(dependentId => {
      const group = this.booleanGroups.get(dependentId)
      if (group) {
        group.updateSourceElement(elementId, elementData)
      }
    })

    // 传播脏标记到所有依赖节点
    this.propagateDirtyFlag(elementId)
  }

  // ===== 依赖关系管理 =====

  private addDependencyNode(
    nodeId: string,
    type: 'element' | 'boolean-group',
    dependencies: string[]
  ) {
    // 计算优先级
    const priority =
      type === 'element'
        ? 0
        : Math.max(
            ...dependencies.map(depId => {
              const depNode = this.dependencyGraph.get(depId)
              return depNode ? depNode.priority + 1 : 1
            })
          )

    const node: DependencyNode = {
      id: nodeId,
      type,
      dependents: new Set(),
      dependencies: new Set(dependencies),
      isDirty: true,
      priority,
    }

    this.dependencyGraph.set(nodeId, node)

    // 更新依赖节点的dependents
    dependencies.forEach(depId => {
      let depNode = this.dependencyGraph.get(depId)
      if (!depNode) {
        // 如果依赖节点不存在，创建一个占位符
        depNode = {
          id: depId,
          type: 'element',
          dependents: new Set(),
          dependencies: new Set(),
          isDirty: false,
          priority: 0,
        }
        this.dependencyGraph.set(depId, depNode)
      }
      depNode.dependents.add(nodeId)
    })
  }

  private removeDependencyNode(nodeId: string) {
    const node = this.dependencyGraph.get(nodeId)
    if (!node) return

    // 清理对其他节点的引用
    node.dependencies.forEach(depId => {
      const depNode = this.dependencyGraph.get(depId)
      if (depNode) {
        depNode.dependents.delete(nodeId)
      }
    })

    // 清理其他节点对此节点的引用
    node.dependents.forEach(dependentId => {
      const dependentNode = this.dependencyGraph.get(dependentId)
      if (dependentNode) {
        dependentNode.dependencies.delete(nodeId)
      }
    })

    this.dependencyGraph.delete(nodeId)
  }

  private propagateDirtyFlag(nodeId: string) {
    const visited = new Set<string>()
    const queue = [nodeId]

    while (queue.length > 0) {
      const currentId = queue.shift()!
      if (visited.has(currentId)) continue

      visited.add(currentId)
      const node = this.dependencyGraph.get(currentId)
      if (!node) continue

      // 标记所有依赖此节点的节点为脏
      node.dependents.forEach(dependentId => {
        const dependentNode = this.dependencyGraph.get(dependentId)
        if (dependentNode && !dependentNode.isDirty) {
          dependentNode.isDirty = true
          queue.push(dependentId)

          // 如果是布尔组，调度求值任务
          if (dependentNode.type === 'boolean-group') {
            this.scheduleEvaluation(dependentId, this.getPriorityByLevel(dependentNode.priority))
          }
        }
      })
    }
  }

  // ===== 任务调度 =====

  // 强制调度求值（不检查当前状态，用于新建布尔组）
  private scheduleEvaluationForced(groupId: string, priority: 'high' | 'medium' | 'low') {
    const group = this.booleanGroups.get(groupId)
    if (!group) return

    // 强制标记为脏状态
    const node = this.dependencyGraph.get(groupId)
    if (node) {
      node.isDirty = true
    }
    group.markDirty()

    console.log(`🚀 强制调度布尔组 ${group.name} 求值（优先级: ${priority}）`)

    // 直接创建任务，不检查现有任务
    const task: EvaluationTask = {
      id: `${groupId}_${Date.now()}`,
      groupId,
      priority: this.getPriorityValue(priority),
      timestamp: Date.now(),
      operation: group.operation,
      sourceElements: group.sourceElementIds.map(id => {
        return {} as ElementData
      }),
    }

    this.taskQueue.push(task)
    this.sortTaskQueue()
    this.updateStats()

    console.log(`📋 强制调度任务: ${groupId}, 队列长度: ${this.taskQueue.length}`)

    // 启动处理循环（如果尚未运行）
    if (!this.isProcessing) {
      this.startProcessingLoop()
    }
  }

  scheduleEvaluation(groupId: string, priority: 'high' | 'medium' | 'low') {
    const group = this.booleanGroups.get(groupId)
    if (!group) return

    // 🔥 修复：只有在真正需要重新计算时才标记为脏状态
    const node = this.dependencyGraph.get(groupId)

    // 检查是否真的需要重新计算
    const needsRecomputation = node?.isDirty || group.status === 'dirty' || group.status === 'error'

    if (needsRecomputation) {
      // 标记依赖节点为脏
      if (node) {
        node.isDirty = true
        console.log(`🔄 标记依赖节点为脏: ${groupId}`)
      }

      // 只有在需要时才标记布尔组为脏状态
      if (group.status !== 'dirty') {
        group.markDirty()
        console.log(`🔄 布尔组 ${group.name} 标记为脏状态（需要重新计算）`)
      }
    } else {
      console.log(`⚪ 布尔组 ${group.name} 状态为 ${group.status}，跳过重复调度`)
    }

    // 检查是否已有相同组的任务在队列中
    const existingTaskIndex = this.taskQueue.findIndex(task => task.groupId === groupId)
    if (existingTaskIndex !== -1) {
      // 更新优先级（取较高优先级）
      const existingTask = this.taskQueue[existingTaskIndex]
      const newPriorityValue = this.getPriorityValue(priority)
      if (newPriorityValue < existingTask.priority) {
        existingTask.priority = newPriorityValue
        existingTask.timestamp = Date.now()
        // 重新排序队列
        this.sortTaskQueue()
      }
      console.log(`🔄 更新现有任务优先级: ${groupId}`)
      return
    }

    // 如果不需要重新计算且队列中没有任务，直接返回
    if (!needsRecomputation) {
      console.log(`✅ 布尔组 ${group.name} 状态为 ${group.status}，无需调度新任务`)
      return
    }

    // 创建新任务
    const task: EvaluationTask = {
      id: `${groupId}_${Date.now()}`,
      groupId,
      priority: this.getPriorityValue(priority),
      timestamp: Date.now(),
      operation: group.operation,
      sourceElements: group.sourceElementIds.map(id => {
        // 这里需要从实际的元素存储中获取数据
        // 暂时返回空数组，实际应用中需要注入元素获取函数
        return {} as ElementData
      }),
    }

    this.taskQueue.push(task)
    this.sortTaskQueue()
    this.updateStats()

    console.log(
      `📋 新调度任务: ${groupId}, 优先级: ${priority}, 队列长度: ${this.taskQueue.length}`
    )

    // 启动处理循环（如果尚未运行）
    if (!this.isProcessing) {
      this.startProcessingLoop()
    }
  }

  private sortTaskQueue() {
    this.taskQueue.sort((a, b) => {
      // 先按优先级排序（数值越小优先级越高）
      if (a.priority !== b.priority) {
        return a.priority - b.priority
      }
      // 优先级相同时按时间排序（越新越优先）
      return b.timestamp - a.timestamp
    })
  }

  private getPriorityValue(priority: 'high' | 'medium' | 'low'): number {
    const values = { high: 0, medium: 10, low: 20 }
    return values[priority]
  }

  private getPriorityByLevel(level: number): 'high' | 'medium' | 'low' {
    if (level <= 1) return 'high'
    if (level <= 3) return 'medium'
    return 'low'
  }

  // ===== 处理循环 =====

  private startProcessingLoop() {
    if (this.isProcessing) return

    this.isProcessing = true
    this.stats.isProcessing = true

    const processFrame = (timestamp: number) => {
      const frameStartTime = performance.now()
      let processedTasks = 0

      while (
        this.taskQueue.length > 0 &&
        performance.now() - frameStartTime < this.config.frameTimeLimit &&
        processedTasks < this.config.maxConcurrentTasks
      ) {
        const task = this.taskQueue.shift()!
        this.processTask(task)
        processedTasks++
      }

      // 更新统计
      this.updateStats()

      // 继续处理或停止循环
      if (this.taskQueue.length > 0) {
        this.frameId = requestAnimationFrame(processFrame)
      } else {
        this.isProcessing = false
        this.stats.isProcessing = false
        this.frameId = null
      }
    }

    this.frameId = requestAnimationFrame(processFrame)
  }

  private async processTask(task: EvaluationTask) {
    const startTime = performance.now()

    try {
      const group = this.booleanGroups.get(task.groupId)
      if (!group) {
        throw new Error(`布尔组不存在: ${task.groupId}`)
      }

      // 🔥 防止无限循环：检查任务是否已被处理
      const node = this.dependencyGraph.get(task.groupId)
      if (node && !node.isDirty) {
        console.log(`⚠️ 跳过已处理的任务: ${task.groupId}`)
        return
      }

      // 执行求值
      const pathData = await group.evaluate()
      const endTime = performance.now()
      const computeTime = endTime - startTime

      // 创建结果
      const result: EvaluationResult = {
        groupId: task.groupId,
        success: pathData !== null,
        pathData: pathData || undefined,
        computeTime,
        timestamp: Date.now(),
      }

      // 更新统计
      this.stats.completedTasks++
      this.stats.averageComputeTime =
        (this.stats.averageComputeTime * (this.stats.completedTasks - 1) + computeTime) /
        this.stats.completedTasks
      this.stats.peakComputeTime = Math.max(this.stats.peakComputeTime, computeTime)

      // 清理脏标记
      if (node) {
        node.isDirty = false
      }

      // 通知结果
      this.notifyTaskComplete(result)

      // 🔥 修复：如果布尔组可见且结果有效，在画布上显示结果
      // 对于空结果，不显示图形但仍然通知完成
      if (group.visible) {
        if (result.pathData) {
          this.displayBooleanResult(group, result.pathData)
        } else {
          // 空结果时隐藏之前可能存在的结果图形
          this.hideBooleanResult(group)
        }
      }

      console.log(`✅ 布尔组求值完成: ${group.name} (${computeTime.toFixed(2)}ms)`)
    } catch (error) {
      const computeTime = performance.now() - startTime

      const result: EvaluationResult = {
        groupId: task.groupId,
        success: false,
        error: error instanceof Error ? error.message : String(error),
        computeTime,
        timestamp: Date.now(),
      }

      this.stats.failedTasks++

      this.notifyTaskComplete(result)
      this.notifyError(error instanceof Error ? error : new Error(String(error)))

      console.error(`❌ 布尔组求值失败: ${task.groupId}`, error)
    }
  }

  private cancelTasksForGroup(groupId: string) {
    this.taskQueue = this.taskQueue.filter(task => task.groupId !== groupId)
    this.updateStats()
  }

  // 🔥 紧急停止所有任务
  clearAllTasks() {
    this.taskQueue = []
    this.isProcessing = false
    this.stats.isProcessing = false
    if (this.frameId) {
      cancelAnimationFrame(this.frameId)
      this.frameId = null
    }
    this.updateStats()
    console.log('🚨 已清空所有任务队列')
  }

  // ===== 统计信息 =====

  private updateStats() {
    this.stats.totalTasks =
      this.stats.completedTasks + this.stats.failedTasks + this.taskQueue.length
    this.stats.currentQueueLength = this.taskQueue.length

    // 通知统计更新
    this.listeners.statsUpdate.forEach(listener => {
      try {
        listener({ ...this.stats })
      } catch (error) {
        console.error('统计信息监听器错误:', error)
      }
    })
  }

  getStats(): PipelineStats {
    return { ...this.stats }
  }

  // ===== 事件系统 =====

  onTaskComplete(listener: (result: EvaluationResult) => void) {
    this.listeners.taskComplete.add(listener)
    return () => this.listeners.taskComplete.delete(listener)
  }

  onStatsUpdate(listener: (stats: PipelineStats) => void) {
    this.listeners.statsUpdate.add(listener)
    return () => this.listeners.statsUpdate.delete(listener)
  }

  onError(listener: (error: Error) => void) {
    this.listeners.error.add(listener)
    return () => this.listeners.error.delete(listener)
  }

  private notifyTaskComplete(result: EvaluationResult) {
    this.listeners.taskComplete.forEach(listener => {
      try {
        listener(result)
      } catch (error) {
        console.error('任务完成监听器错误:', error)
      }
    })
  }

  private notifyError(error: Error) {
    this.listeners.error.forEach(listener => {
      try {
        listener(error)
      } catch (error) {
        console.error('错误监听器错误:', error)
      }
    })
  }

  // 在画布上显示布尔组结果
  private displayBooleanResult(group: BooleanGroup, pathData: string) {
    try {
      // 发送自定义事件通知画布显示布尔结果
      const event = new CustomEvent('boolean-group-result', {
        detail: {
          groupId: group.id,
          groupName: group.name,
          pathData: pathData,
          operation: group.operation,
          visible: group.visible,
          enabled: group.enabled,
        },
      })

      document.dispatchEvent(event)

      console.log(`🖼️ 布尔组结果已发送到画布: ${group.name}`)
    } catch (error) {
      console.error('显示布尔组结果失败:', error)
    }
  }

  // 🔥 新增：隐藏布尔组结果
  private hideBooleanResult(group: BooleanGroup) {
    try {
      const event = new CustomEvent('boolean-group-result-hide', {
        detail: {
          groupId: group.id,
          groupName: group.name,
          reason: 'empty-result', // 表示因为空结果而隐藏
        },
      })

      document.dispatchEvent(event)
      console.log(`🙈 布尔组结果已隐藏（空结果）: ${group.name}`)
    } catch (error) {
      console.error('隐藏布尔组结果失败:', error)
    }
  }

  // ===== 调试和监控 =====

  getDependencyGraph() {
    const graph: Record<string, any> = {}
    this.dependencyGraph.forEach((node, id) => {
      graph[id] = {
        ...node,
        dependents: Array.from(node.dependents),
        dependencies: Array.from(node.dependencies),
      }
    })
    return graph
  }

  getQueueSnapshot() {
    return this.taskQueue.map(task => ({
      ...task,
      sourceElements: `${task.sourceElements.length} elements`,
    }))
  }

  // ===== 清理 =====

  dispose() {
    // 停止处理循环
    if (this.frameId) {
      cancelAnimationFrame(this.frameId)
      this.frameId = null
    }

    // 清理去抖定时器
    this.debounceTimers.forEach(timer => clearTimeout(timer))
    this.debounceTimers.clear()

    // 清理布尔组
    this.booleanGroups.forEach(group => group.dispose())
    this.booleanGroups.clear()

    // 清理依赖图
    this.dependencyGraph.clear()

    // 清理任务队列
    this.taskQueue.length = 0

    // 清理监听器
    Object.values(this.listeners).forEach(listenerSet => listenerSet.clear())

    this.isProcessing = false
  }
}

// 全局实例
export const evaluationPipeline = new EvaluationPipeline()
