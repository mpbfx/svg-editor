/**
 * 非破坏式布尔组核心实现
 *
 * 布尔组是一个智能容器，封装参与布尔运算的原始图形和运算逻辑，
 * 支持动态更新和非破坏性编辑。
 */

import { elements } from '../store/shapesState'
import { BooleanGroupData, BooleanOpType, BooleanGroupStatus, ElementData } from '../store/types'
// PrecisionBooleanUtils 现在通过服务层动态导入，避免循环依赖

// 简单的 ID 生成函数
function generateId(): string {
  return 'bg_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now().toString(36)
}

export class BooleanGroup {
  private data: BooleanGroupData
  private sourceElements: Map<string, ElementData> = new Map()
  private changeListeners: Set<(group: BooleanGroup) => void> = new Set()
  private evaluationPromise: Promise<string | null> | null = null

  // 🔥 性能优化：智能缓存系统
  private extractedShapesCache = new Map<string, any>() // 缓存转换后的形状数据
  private lastElementVersions = new Map<string, number>() // 跟踪元素版本

  constructor(sourceElementIds: string[], operation: BooleanOpType, name?: string) {
    this.data = {
      id: generateId(),
      name: name || `布尔组 (${this.getOperationDisplayName(operation)})`,
      type: 'boolean-group',
      operation,
      sourceElementIds: [...sourceElementIds],
      status: 'dirty',
      enabled: true, // 启用状态（控制实时更新）
      lastUpdateTime: Date.now(),
      computeCount: 0,
      expanded: true,
      visible: true,
      locked: false,
      style: {},
      transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 },
      metadata: {
        createdAt: Date.now(),
        updatedAt: Date.now(),
        computationTime: 0,
      },
    }
  }

  // ===== 公共方法 =====

  // 设置元素数据（用于直接传入元素数据的场景）
  setElementData(elementDataList: ElementData[]): void {
    this.sourceElements.clear()
    elementDataList.forEach(elementData => {
      this.sourceElements.set(elementData.id, { ...elementData })
    })

    console.log(`🔧 布尔组 ${this.data.name} 设置元素数据:`, {
      elementCount: elementDataList.length,
      elementIds: elementDataList.map(el => el.id),
    })
  }

  // ===== 公共属性访问 =====

  get id(): string {
    return this.data.id
  }

  get name(): string {
    return this.data.name
  }

  set name(value: string) {
    this.data.name = value
    this.markUpdated()
  }

  get operation(): BooleanOpType {
    return this.data.operation
  }

  set operation(value: BooleanOpType) {
    if (this.data.operation !== value) {
      this.data.operation = value
      this.data.name = `布尔组 (${this.getOperationDisplayName(value)})`
      this.markDirty()
    }
  }

  get status(): BooleanGroupStatus {
    return this.data.status
  }

  get sourceElementIds(): readonly string[] {
    return this.data.sourceElementIds
  }

  get resultCache(): string | undefined {
    return this.data.resultCache
  }

  get visible(): boolean {
    return this.data.visible
  }

  set visible(value: boolean) {
    this.data.visible = value
    this.notifyChange()
  }

  get locked(): boolean {
    return this.data.locked
  }

  set locked(value: boolean) {
    this.data.locked = value
    this.notifyChange()
  }

  get enabled(): boolean {
    return this.data.enabled
  }

  set enabled(value: boolean) {
    if (this.data.enabled !== value) {
      this.data.enabled = value
      this.notifyChange()

      // 如果启用，立即触发重新计算
      if (value && this.data.status !== 'clean') {
        this.markDirty()
      }
    }
  }

  get expanded(): boolean {
    return this.data.expanded
  }

  set expanded(value: boolean) {
    this.data.expanded = value
    this.notifyChange()
  }

  getData(): BooleanGroupData {
    return { ...this.data } // 返回副本，防止外部修改
  }

  get computeStats() {
    return {
      computeCount: this.data.computeCount,
      lastComputeTime: this.data.metadata.computationTime,
      averageComputeTime:
        this.data.computeCount > 0
          ? this.data.metadata.computationTime / this.data.computeCount
          : 0,
    }
  }

  // ===== 源元素管理 =====

  updateSourceElement(elementId: string, elementData: ElementData) {
    if (this.data.sourceElementIds.includes(elementId)) {
      const oldElement = this.sourceElements.get(elementId)

      // 检查元素是否真的发生了变化
      if (!oldElement || this.hasElementChanged(oldElement, elementData)) {
        this.sourceElements.set(elementId, { ...elementData })
        this.markDirty()
      }
    }
  }

  // 🔥 新增：仅更新元素数据，不标记为脏状态（用于变换过程中）
  updateSourceElementSilently(elementId: string, elementData: ElementData) {
    if (this.data.sourceElementIds.includes(elementId)) {
      this.sourceElements.set(elementId, { ...elementData })
    }
  }

  addSourceElement(elementId: string, elementData: ElementData) {
    if (!this.data.sourceElementIds.includes(elementId)) {
      this.data.sourceElementIds.push(elementId)
      this.sourceElements.set(elementId, { ...elementData })
      this.markDirty()
    }
  }

  getSourceElement(elementId: string): ElementData | null {
    return this.sourceElements.get(elementId) || null
  }

  removeSourceElement(elementId: string) {
    const index = this.data.sourceElementIds.indexOf(elementId)
    if (index !== -1) {
      this.data.sourceElementIds.splice(index, 1)
      this.sourceElements.delete(elementId)
      this.markDirty()
    }
  }

  // ===== 状态管理 =====

  markDirty() {
    if (this.data.status !== 'dirty') {
      this.data.status = 'dirty'
      this.notifyChange()
    }
  }

  private markComputing() {
    this.data.status = 'computing'
    this.notifyChange()
  }

  private markClean(pathData: string) {
    this.data.status = 'clean'
    this.data.resultCache = pathData
    this.data.lastUpdateTime = Date.now()
    this.data.computeCount++
    this.markUpdated()
    this.notifyChange()
  }

  private markError(error: string) {
    this.data.status = 'error'
    console.warn(`布尔组 ${this.data.name} 计算错误:`, error)
    this.notifyChange()
  }

  private markUpdated() {
    this.data.metadata.updatedAt = Date.now()
  }

  // ===== 计算与求值 =====

  // 🔥 防止循环评估的标记
  private static isEvaluating = new Set<string>()

  async evaluate(forceRecompute: boolean = false): Promise<string | null> {
    // 🔥 防止循环评估
    if (BooleanGroup.isEvaluating.has(this.data.id)) {
      console.warn(`⚠️ 布尔组 ${this.data.name} 正在评估中，跳过重复调用`)
      return this.data.resultCache || null
    }

    // 如果布尔组未启用，返回缓存的结果或 null
    if (!this.data.enabled && !forceRecompute) {
      console.log(`🚫 布尔组 ${this.data.name} 已禁用，跳过计算`)
      return this.data.resultCache || null
    }

    // 如果已经是干净状态且不强制重算，直接返回缓存
    if (!forceRecompute && this.data.status === 'clean' && this.data.resultCache) {
      return this.data.resultCache
    }

    // 如果正在计算中，返回现有的Promise
    if (this.evaluationPromise) {
      return this.evaluationPromise
    }

    // 🔥 标记开始评估
    BooleanGroup.isEvaluating.add(this.data.id)
    this.evaluationPromise = this.performEvaluation()

    try {
      const result = await this.evaluationPromise
      return result
    } finally {
      this.evaluationPromise = null
      // 🔥 清除评估标记
      BooleanGroup.isEvaluating.delete(this.data.id)
    }
  }

  private async performEvaluation(): Promise<string | null> {
    const startTime = performance.now()

    try {
      // 标记为计算中状态
      this.markComputing()

      // 获取源元素数据（优先使用本地缓存）
      const sourceElementsArray = this.getSourceElements()

      if (sourceElementsArray.length < 2) {
        throw new Error(
          `${this.getOperationDisplayName(this.data.operation)}运算需要至少2个图形，当前只有${
            sourceElementsArray.length
          }个`
        )
      }

      console.log(
        `🔄 布尔组 ${this.data.name} 开始执行${this.getOperationDisplayName(
          this.data.operation
        )}运算... (${sourceElementsArray.length}个图形)`
      )

      // 🔥 关键优化：使用智能缓存的转换系统
      const extractedShapes = sourceElementsArray.map(el => this.getOrCreateExtractedShapeInfo(el))

      console.log(`🔧 转换为ExtractedShapeInfo格式:`, {
        originalCount: sourceElementsArray.length,
        extractedCount: extractedShapes.length,
        shapeTypes: extractedShapes.map(s => s.type),
      })

      // 🔥 复用传统布尔运算的服务层
      let result: any

      try {
        // 动态导入服务层函数（避免循环依赖）
        const { performBatchBooleanOperation, performPrecisionBooleanOperation } = await import(
          '@/service/booleanOps.ts'
        )

        if (extractedShapes.length === 2) {
          // 两个图形的布尔运算
          result = await performPrecisionBooleanOperation(
            extractedShapes[0],
            extractedShapes[1],
            this.data.operation
          )
        } else if (extractedShapes.length > 2) {
          // 批量布尔运算
          result = await performBatchBooleanOperation(extractedShapes, this.data.operation)
        } else {
          throw new Error('至少需要2个图形才能执行布尔运算')
        }
      } catch (booleanError) {
        throw new Error(
          `布尔运算执行失败: ${
            booleanError instanceof Error ? booleanError.message : String(booleanError)
          }`
        )
      }

      const endTime = performance.now()
      const duration = endTime - startTime
      this.data.metadata.computationTime = duration

      // 🔥 修复：根据运算结果进行处理，正确处理空结果
      if (result.success) {
        // 🔥 检查是否为空结果
        const isEmpty = (result as any).isEmpty || !result.pathData || result.pathData.trim() === ''

        if (isEmpty) {
          // 🔥 空结果处理 - 这是正常情况，不是错误
          let emptyMessage = `${this.getOperationDisplayName(
            this.data.operation
          )}运算完成，结果为空`

          if ((result as any).message) {
            emptyMessage = (result as any).message
          }

          if (result.timeout) {
            emptyMessage += ` (${duration.toFixed(0)}ms - 超时)`
          } else {
            emptyMessage += ` (${duration.toFixed(0)}ms)`
          }

          // 更新元数据 - 空结果也算成功
          const metadata = this.data.metadata as any
          metadata.lastSuccessTime = Date.now()
          metadata.operationCount = (metadata.operationCount || 0) + 1
          metadata.isEmpty = true // 标记为空结果

          console.log(`ℹ️ 布尔组 ${this.data.name}: ${emptyMessage}`)
          this.markClean('') // 🔥 空结果时传入空字符串，表示无需显示图形
          return null
        } else {
          // 🔥 有效结果处理
          let successMessage = `${this.getOperationDisplayName(this.data.operation)}运算完成！`

          if (result.timeout) {
            successMessage += ` (${duration.toFixed(0)}ms - 超时简化)`
          } else {
            successMessage += ` (${duration.toFixed(0)}ms)`
          }

          if (result.complexityScore !== undefined) {
            successMessage += ` 复杂度: ${result.complexityScore.toFixed(1)}`
          }

          // 更新元数据
          const metadata = this.data.metadata as any
          metadata.lastSuccessTime = Date.now()
          metadata.operationCount = (metadata.operationCount || 0) + 1
          metadata.isEmpty = false

          if (result.complexityScore !== undefined) {
            metadata.lastComplexityScore = result.complexityScore
          }

          if (result.timeout) {
            metadata.lastTimeout = true
          }

          console.log(`✅ 布尔组 ${this.data.name}: ${successMessage}`)
          this.markClean(result.pathData)
          return result.pathData
        }
      } else {
        // 运算失败处理
        let errorMessage = `${this.getOperationDisplayName(this.data.operation)}运算失败: ${
          result.error
        }`

        if (result.timeout) {
          errorMessage += ` (${duration.toFixed(0)}ms - 超时)`
        }

        // 更新失败元数据
        const metadata = this.data.metadata as any
        metadata.lastErrorTime = Date.now()
        metadata.lastError = result.error
        metadata.isEmpty = false

        console.error(`❌ 布尔组 ${this.data.name}: ${errorMessage}`)
        throw new Error(errorMessage)
      }
    } catch (error) {
      const endTime = performance.now()
      const duration = endTime - startTime

      // 统一错误处理
      const errorMessage = error instanceof Error ? error.message : String(error)

      // 更新错误元数据
      const metadata = this.data.metadata as any
      metadata.lastErrorTime = Date.now()
      metadata.lastError = errorMessage
      metadata.computationTime = duration

      console.error(
        `❌ 布尔组 ${this.data.name} 计算失败 (${duration.toFixed(0)}ms):`,
        errorMessage
      )

      this.markError(errorMessage)
      return null
    }
  }

  // ===== 辅助方法 =====

  // 获取源元素数据（统一方法）
  private getSourceElements(): ElementData[] {
    // 🔥 新机制：直接从Canvas获取实时Konva节点数据
    const konvaElementsArray = this.getKonvaNodesData()
    if (konvaElementsArray.length > 0) {
      console.log(`🔧 布尔组 ${this.data.name} 使用Konva实时数据:`, {
        konvaElementCount: konvaElementsArray.length,
        elementIds: konvaElementsArray.map(el => el.id),
      })
      return konvaElementsArray
    }

    // 🔥 回退到本地缓存（如果Canvas数据不可用）
    if (this.sourceElements.size > 0) {
      const sourceElementsArray = Array.from(this.sourceElements.values())
      console.log(`⚠️ 布尔组 ${this.data.name} 使用本地缓存数据（Canvas不可用）:`, {
        localElementCount: sourceElementsArray.length,
        elementIds: sourceElementsArray.map(el => el.id),
      })
      return sourceElementsArray
    }

    // 🔥 最后的兜底：从全局状态获取
    const allElements = elements.value
    const sourceElementsArray = this.data.sourceElementIds
      .map(id => allElements.find(el => el.id === id))
      .filter((el): el is ElementData => el !== undefined)

    console.log(`🔍 布尔组 ${this.data.name} 从全局状态查找元素（兜底）:`, {
      requestedIds: this.data.sourceElementIds,
      foundElements: sourceElementsArray.length,
      allElementsCount: allElements.length,
    })
    return sourceElementsArray
  }

  // 🔥 防止循环调用的标记
  private static isGettingKonvaData = false

  // 🔥 新增：直接从Canvas获取Konva节点数据
  private getKonvaNodesData(): ElementData[] {
    // 🔥 防止循环调用
    if (BooleanGroup.isGettingKonvaData) {
      console.warn(`⚠️ 布尔组 ${this.data.name}: 检测到循环调用，跳过Konva数据获取`)
      return []
    }

    try {
      BooleanGroup.isGettingKonvaData = true

      // 获取全局Canvas实例
      const canvasInstance = (window as any).globalCanvasInstance
      if (!canvasInstance || typeof canvasInstance.getKonvaNodesData !== 'function') {
        console.warn(`⚠️ 布尔组 ${this.data.name}: 全局Canvas实例不可用`)
        return []
      }

      // 直接调用Canvas的方法获取Konva节点数据
      const konvaNodesData = canvasInstance.getKonvaNodesData(this.data.sourceElementIds)

      // 转换为ElementData格式
      const elementDataArray: ElementData[] = konvaNodesData.map((nodeData: any) => {
        const elementData: ElementData = {
          id: nodeData.id,
          type: nodeData.originalType || nodeData.type,
          attrs: {
            // 从Konva节点数据中提取属性
            width: nodeData.width,
            height: nodeData.height,
            radius: nodeData.radius,
            radiusX: nodeData.radiusX,
            radiusY: nodeData.radiusY,
            d: nodeData.pathData, // 路径数据
          },
          transform: {
            x: nodeData.x,
            y: nodeData.y,
            rotation: nodeData.rotation,
            scaleX: nodeData.scaleX,
            scaleY: nodeData.scaleY,
          },
          style: {},
          layerId: nodeData.layerId || 'main',
          metadata: {
            lastModified: nodeData.lastExtracted,
            originalType: nodeData.originalType,
            konvaClassName: nodeData.konvaClassName,
            extractedFromKonva: true, // 标记数据来源
            konvaTransform: nodeData.konvaTransform, // 保留原始Konva变换信息
          },
        }

        return elementData
      })

      if (elementDataArray.length > 0) {
        console.log(
          `✅ 布尔组 ${this.data.name} 从Konva获取到 ${elementDataArray.length} 个图形的实时数据`
        )
        return elementDataArray
      }
    } catch (error) {
      console.warn(`⚠️ 布尔组 ${this.data.name} 从Konva获取数据失败:`, error)
    } finally {
      // 🔥 确保总是重置标记，避免死锁
      BooleanGroup.isGettingKonvaData = false
    }

    return []
  }

  // 🔥 性能优化：智能缓存系统
  private getOrCreateExtractedShapeInfo(element: ElementData): any {
    const elementVersion = Number(element.metadata?.lastModified) || Date.now()
    const cachedVersion = this.lastElementVersions.get(element.id)

    // 🔥 优化：更精确的缓存键，包含关键变换参数
    const cacheKey = this.generateCacheKey(element)
    const lastCacheKey = this.lastCacheKeys?.get(element.id)

    // 检查缓存是否仍然有效（版本+几何变化双重检查）
    if (
      cachedVersion === elementVersion &&
      cacheKey === lastCacheKey &&
      this.extractedShapesCache.has(element.id)
    ) {
      return this.extractedShapesCache.get(element.id)
    }

    // 缓存失效，重新转换
    const extractedInfo = this.elementToExtractedShapeInfo(element)
    this.extractedShapesCache.set(element.id, extractedInfo)
    this.lastElementVersions.set(element.id, elementVersion)
    if (!this.lastCacheKeys) this.lastCacheKeys = new Map()
    this.lastCacheKeys.set(element.id, cacheKey)

    return extractedInfo
  }

  // 🔥 新增：缓存键和缓存键映射
  private lastCacheKeys?: Map<string, string>

  // 🔥 生成包含关键几何参数的缓存键
  private generateCacheKey(element: ElementData): string {
    const transform = element.transform
    const attrs = element.attrs

    // 关键变换参数
    const transformKey = `${transform.x.toFixed(2)}_${transform.y.toFixed(
      2
    )}_${transform.scaleX.toFixed(3)}_${transform.scaleY.toFixed(3)}_${transform.rotation.toFixed(
      3
    )}`

    // 关键属性参数（根据类型）
    let attrsKey = ''
    if (element.type === 'circle') {
      attrsKey = `${attrs.radius || 0}_${attrs.radiusX || 0}_${attrs.radiusY || 0}_${
        attrs.width || 0
      }_${attrs.height || 0}`
    } else if (element.type === 'rectangle') {
      attrsKey = `${attrs.width || 0}_${attrs.height || 0}`
    } else if (element.type === 'path') {
      // 对路径数据取哈希（简化）
      const pathData = String(attrs.d || '')
      attrsKey = `path_${pathData.length}_${pathData.slice(0, 20)}`
    }

    return `${element.type}_${transformKey}_${attrsKey}`
  }

  // 🔥 关键方法：将 ElementData 转换为 ExtractedShapeInfo 格式
  // 这样就能复用与传统布尔运算完全相同的服务层
  private elementToExtractedShapeInfo(element: ElementData): any {
    console.log('🔄 elementToExtractedShapeInfo函数转换前element:', element)
    try {
      const { type, attrs, transform, metadata } = element

      // 获取原始图形类型（如果有的话）
      const originalType = (metadata?.originalType as string) || type

      // 🔥 新增：检查是否为从Konva提取的数据
      const fromKonva = metadata?.extractedFromKonva === true

      console.log(`🔧 转换元素数据: ${element.id}`, {
        type,
        originalType,
        fromKonva,
        hasKonvaTransform: !!metadata?.konvaTransform,
      })

      // 创建与 Canvas.extractShapeInfo 相同格式的数据
      const extractedInfo: any = {
        id: element.id,
        type: originalType,
        x: transform.x,
        y: transform.y,
        width: 0,
        height: 0,
        radius: 0,
        radiusX: 0,
        radiusY: 0,
        rotation: transform.rotation || 0,
        scaleX: transform.scaleX || 1,
        scaleY: transform.scaleY || 1,
        pathData: undefined,
      }

      // 🔥 如果是从Konva提取的数据，使用更准确的变换信息
      if (fromKonva && metadata?.konvaTransform) {
        const konvaTransform = metadata.konvaTransform as any
        extractedInfo.x = konvaTransform.x
        extractedInfo.y = konvaTransform.y
        extractedInfo.rotation = konvaTransform.rotation
        extractedInfo.scaleX = konvaTransform.scaleX
        extractedInfo.scaleY = konvaTransform.scaleY

        console.log(`🔧 使用Konva变换信息: ${element.id}`, konvaTransform)
      }

      // 根据图形类型设置特定属性（与 BooleanOpsPanel 中的转换逻辑保持一致）
      switch (originalType) {
        case 'rect':
        case 'rectangle':
          extractedInfo.width = Number(attrs.width) || 60
          extractedInfo.height = Number(attrs.height) || 60
          break

        case 'circle':
          extractedInfo.radius = Number(attrs.radius) || 30
          // 为兼容性设置 width 和 height
          const diameter = extractedInfo.radius * 2
          extractedInfo.width = diameter
          extractedInfo.height = diameter
          break

        case 'ellipse':
          extractedInfo.radiusX = Number(attrs.radiusX) || Number(attrs.width) / 2 || 45
          extractedInfo.radiusY = Number(attrs.radiusY) || Number(attrs.height) / 2 || 30
          extractedInfo.width = extractedInfo.radiusX * 2
          extractedInfo.height = extractedInfo.radiusY * 2
          break

        case 'path':
          extractedInfo.pathData = attrs.d as string
          extractedInfo.width = Number(attrs.width) || 60
          extractedInfo.height = Number(attrs.height) || 60
          break

        // 🔥 复杂图形类型 - 确保精确的变换数据传递
        case 'triangle':
        case 'pentagon':
        case 'hexagon':
        case 'star':
        case 'heart':
        case 'diamond':
        case 'arrow':
          // 🔥 关键修复：确保使用最新的变换边界框数据
          extractedInfo.width = Number(attrs.width) || 80
          extractedInfo.height = Number(attrs.height) || 80

          // 🔥 保留原始尺寸信息，防止精度丢失
          if (attrs.originalWidth !== undefined) {
            extractedInfo.originalWidth = Number(attrs.originalWidth)
          }
          if (attrs.originalHeight !== undefined) {
            extractedInfo.originalHeight = Number(attrs.originalHeight)
          }

          // 如果有路径数据，也保留
          if (attrs.d) {
            extractedInfo.pathData = attrs.d as string
          }

          // 🔥 添加变换版本用于调试
          if (metadata?.transformVersion) {
            extractedInfo.transformVersion = metadata.transformVersion
            extractedInfo.lastModified = metadata.lastModified
          }

          // 🔥 标记为复杂形状，用于特殊处理
          extractedInfo.isComplexShape = true

          console.log(`🔧 复杂形状 ${originalType} 数据转换:`, {
            id: element.id,
            dimensions: { width: extractedInfo.width, height: extractedInfo.height },
            originalDimensions: {
              width: extractedInfo.originalWidth,
              height: extractedInfo.originalHeight,
            },
            transform: {
              x: extractedInfo.x,
              y: extractedInfo.y,
              rotation: extractedInfo.rotation,
              scale: { x: extractedInfo.scaleX, y: extractedInfo.scaleY },
            },
            hasPathData: !!extractedInfo.pathData,
            transformVersion: extractedInfo.transformVersion,
          })

          break

        case 'polygon':
          extractedInfo.width = Number(attrs.width) || 80
          extractedInfo.height = Number(attrs.height) || 80
          // 多边形的点数据
          if (attrs.points) {
            extractedInfo.points = Array.isArray(attrs.points) ? attrs.points : []
          }
          break

        case 'line':
          extractedInfo.width = Number(attrs.width) || 100
          extractedInfo.height = Number(attrs.height) || 2
          // 线段的点数据
          if (attrs.points) {
            extractedInfo.points = Array.isArray(attrs.points) ? attrs.points : []
          }
          extractedInfo.strokeWidth = Number(attrs.strokeWidth) || 2
          break

        default:
          // 未知类型，尝试智能处理
          extractedInfo.width = Number(attrs.width) || 60
          extractedInfo.height = Number(attrs.height) || 60
          if (attrs.d) {
            extractedInfo.pathData = attrs.d as string
          }
      }

      // 🔥 修复：确保所有图形都有pathData，特别是图形工具生成的图形
      if (!extractedInfo.pathData && attrs.d) {
        // 优先使用attrs中的路径数据（从Konva提取的数据会保存在这里）
        extractedInfo.pathData = attrs.d as string
        console.log(`🔧 从attrs.d获取pathData: ${element.id}`, extractedInfo.pathData)
      } else if (!extractedInfo.pathData && (element as any).pathData) {
        // 如果element中有pathData，直接使用
        extractedInfo.pathData = (element as any).pathData as string
        console.log(`🔧 从元素中获取pathData: ${element.id}`, extractedInfo.pathData)
      } else if (!extractedInfo.pathData) {
        // 如果没有pathData，根据图形类型生成
        extractedInfo.pathData = this.generatePathDataForShape(extractedInfo)
        console.log(`🔧 为图形生成pathData: ${element.id}`, extractedInfo.pathData)
      }

      console.log(`🔧 元素转换为ExtractedShapeInfo: ${element.id}`, {
        elementType: type,
        originalType: originalType,
        extractedType: extractedInfo.type,
        hasPathData: !!extractedInfo.pathData,
        dimensions: { width: extractedInfo.width, height: extractedInfo.height },
      })

      console.log('✅ elementToExtractedShapeInfo函数转换后extractedInfo:', extractedInfo)
      return extractedInfo
    } catch (error) {
      console.error(`转换元素失败: ${element.id}`, error)
      // 返回默认的 ExtractedShapeInfo
      return {
        id: element.id,
        type: 'rect',
        x: element.transform.x,
        y: element.transform.y,
        width: 60,
        height: 60,
        radius: 0,
        radiusX: 0,
        radiusY: 0,
        rotation: element.transform.rotation || 0,
        scaleX: element.transform.scaleX || 1,
        scaleY: element.transform.scaleY || 1,
        pathData: undefined,
      }
    }
  }

  /**
   * 为图形生成对应的pathData
   */
  private generatePathDataForShape(shapeInfo: any): string {
    const { type, width, height, radius, radiusX, radiusY } = shapeInfo

    try {
      switch (type) {
        case 'circle':
          // 圆形：生成椭圆路径
          const r = radius || Math.min(width, height) / 2 || 30
          const cx = r
          const cy = r
          return `M${cx},${cy} m-${r},0 a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 -${r * 2},0`

        case 'rect':
        case 'rectangle':
          // 矩形：生成矩形路径
          const w = width || 60
          const h = height || 52
          return `M0 0 H${w} V${h} H0 Z`

        case 'ellipse':
          // 椭圆：生成椭圆路径
          const rx = radiusX || width / 2 || 30
          const ry = radiusY || height / 2 || 26
          const centerX = rx
          const centerY = ry
          return `M${centerX},${centerY} m-${rx},0 a${rx},${ry} 0 1,0 ${
            rx * 2
          },0 a${rx},${ry} 0 1,0 -${rx * 2},0`

        case 'triangle':
          // 正三角形
          const triRadius = Math.min(width, height) / 2 || 30
          const triCenterX = triRadius
          const triCenterY = triRadius
          const p1x = triCenterX + triRadius * Math.cos(-Math.PI / 2)
          const p1y = triCenterY + triRadius * Math.sin(-Math.PI / 2)
          const p2x = triCenterX + triRadius * Math.cos(-Math.PI / 2 + (2 * Math.PI) / 3)
          const p2y = triCenterY + triRadius * Math.sin(-Math.PI / 2 + (2 * Math.PI) / 3)
          const p3x = triCenterX + triRadius * Math.cos(-Math.PI / 2 + (4 * Math.PI) / 3)
          const p3y = triCenterY + triRadius * Math.sin(-Math.PI / 2 + (4 * Math.PI) / 3)
          return `M${p1x} ${p1y} L${p2x} ${p2y} L${p3x} ${p3y} Z`

        default:
          console.warn(`⚠️ 未知图形类型，无法生成pathData: ${type}`)
          return ''
      }
    } catch (error) {
      console.error(`生成${type}的pathData失败:`, error)
      return ''
    }
  }

  private hasElementChanged(oldElement: ElementData, newElement: ElementData): boolean {
    // 检查几何属性变化
    const oldTransform = oldElement.transform
    const newTransform = newElement.transform

    if (
      oldTransform.x !== newTransform.x ||
      oldTransform.y !== newTransform.y ||
      oldTransform.rotation !== newTransform.rotation ||
      oldTransform.scaleX !== newTransform.scaleX ||
      oldTransform.scaleY !== newTransform.scaleY
    ) {
      return true
    }

    // 检查属性变化
    const oldAttrs = oldElement.attrs
    const newAttrs = newElement.attrs

    const relevantAttrs = ['width', 'height', 'radius', 'points', 'd'] // 影响形状的属性

    for (const attr of relevantAttrs) {
      if (oldAttrs[attr] !== newAttrs[attr]) {
        return true
      }
    }

    return false
  }

  // ===== 已废弃的方法（已统一使用 ExtractedShapeInfo 格式） =====
  // 注释：以下方法已被 elementToExtractedShapeInfo 替代，保留用于调试或兼容

  /*
  private elementToShapeObject(...) - 已废弃，统一使用 ExtractedShapeInfo 格式
  private validateShapeObject(...) - 已废弃，由服务层统一验证
  private convertElementTypeToShapeType(...) - 已废弃，类型映射已在 elementToExtractedShapeInfo 中处理
  */

  private getOperationDisplayName(operation: BooleanOpType): string {
    const names: Record<BooleanOpType, string> = {
      union: '并集',
      intersect: '交集',
      subtract: '差集',
      xor: '异或',
    }
    return names[operation]
  }

  // ===== 事件系统 =====

  onChange(listener: (group: BooleanGroup) => void) {
    this.changeListeners.add(listener)
    return () => this.changeListeners.delete(listener)
  }

  private notifyChange() {
    this.changeListeners.forEach(listener => {
      try {
        listener(this)
      } catch (error) {
        console.error('布尔组变化监听器错误:', error)
      }
    })
  }

  // ===== 序列化 =====

  toJSON(): BooleanGroupData {
    return { ...this.data }
  }

  static fromJSON(data: BooleanGroupData): BooleanGroup {
    const group = new BooleanGroup(data.sourceElementIds, data.operation, data.name)
    group.data = { ...data }
    return group
  }

  // ===== 清理 =====

  dispose() {
    this.changeListeners.clear()
    this.sourceElements.clear()
    // 🔥 清理所有缓存
    this.extractedShapesCache.clear()
    this.lastElementVersions.clear()
    this.lastCacheKeys?.clear()
    if (this.evaluationPromise) {
      // 如果可能，取消正在进行的计算
      this.evaluationPromise = null
    }
  }
}
