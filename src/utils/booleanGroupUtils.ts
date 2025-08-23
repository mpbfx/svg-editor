/**
 * 布尔组工具函数
 *
 * 提供布尔组创建、转换和管理的辅助函数
 */

import { evaluationPipeline } from '../core/EvaluationPipeline'
import { elements } from '../store'
import { ElementData, BooleanOpType } from '../store/types'

/**
 * 从选中的元素创建布尔组
 */
export function createBooleanGroupFromSelection(
  operation: BooleanOpType,
  selectedElementIds?: string[],
  groupName?: string
): string | null {
  // 获取选中的元素
  let elementIds = selectedElementIds
  if (!elementIds) {
    elementIds = elements.value.filter(el => el.metadata?.selected).map(el => el.id)
  }

  if (elementIds.length < 2) {
    console.warn('创建布尔组需要至少2个元素')
    return null
  }

  // 生成组名
  const defaultName = `布尔组 (${getOperationDisplayName(operation)})`
  const finalName = groupName || defaultName

  // 创建布尔组
  try {
    const groupId = evaluationPipeline.createBooleanGroup(elementIds, operation, finalName)

    // 通知创建成功
    dispatchBooleanGroupEvent('created', groupId)

    console.log(`✅ 成功创建布尔组: ${finalName}`, { groupId, elementIds })
    return groupId
  } catch (error) {
    console.error('创建布尔组失败:', error)
    return null
  }
}

/**
 * 从现有布尔运算结果创建布尔组
 */
export function createBooleanGroupFromResult(
  sourceElementIds: string[],
  operation: BooleanOpType,
  resultPathData?: string
): string | null {
  if (sourceElementIds.length < 2) {
    return null
  }

  try {
    const groupId = evaluationPipeline.createBooleanGroup(
      sourceElementIds,
      operation,
      `布尔组 (${getOperationDisplayName(operation)})`
    )

    // 如果有结果数据，预设到缓存中
    if (resultPathData) {
      const group = evaluationPipeline.getBooleanGroup(groupId)
      if (group) {
        // 这里可能需要访问私有方法，实际应用中可能需要调整API
        console.log('预设结果数据到布尔组缓存')
      }
    }

    dispatchBooleanGroupEvent('created', groupId)
    return groupId
  } catch (error) {
    console.error('从结果创建布尔组失败:', error)
    return null
  }
}

/**
 * 获取可用于布尔运算的元素
 */
export function getAvailableElementsForBoolean(): ElementData[] {
  return elements.value.filter(element => {
    // 过滤出支持布尔运算的元素类型
    const supportedTypes = ['rectangle', 'circle', 'path', 'polygon']

    return (
      supportedTypes.includes(element.type) && element.visible !== false && element.locked !== true
    )
  })
}

/**
 * 检查元素是否支持布尔运算
 */
export function isElementSupportedForBoolean(element: ElementData): boolean {
  const supportedTypes = ['rectangle', 'circle', 'ellipse', 'path', 'polygon', 'line']

  return (
    supportedTypes.includes(element.type) && element.visible !== false && element.locked !== true
  )
}

/**
 * 获取布尔运算操作的显示名称
 */
export function getOperationDisplayName(operation: BooleanOpType): string {
  const names: Record<BooleanOpType, string> = {
    union: '并集',
    intersect: '交集',
    subtract: '差集',
    xor: '异或',
  }
  return names[operation] || operation
}

/**
 * 获取布尔运算操作的图标
 */
export function getOperationIcon(operation: BooleanOpType): string {
  const icons: Record<BooleanOpType, string> = {
    union: '∪',
    intersect: '∩',
    subtract: '−',
    xor: '⊕',
  }
  return icons[operation] || '?'
}

/**
 * 获取布尔运算操作的描述
 */
export function getOperationDescription(operation: BooleanOpType): string {
  const descriptions: Record<BooleanOpType, string> = {
    union: '合并所有选中的图形',
    intersect: '保留图形重叠的部分',
    subtract: '从第一个图形中减去其他图形',
    xor: '保留图形不重叠的部分',
  }
  return descriptions[operation] || ''
}

/**
 * 验证布尔组创建参数
 */
export function validateBooleanGroupParams(
  elementIds: string[],
  operation: BooleanOpType
): { valid: boolean; error?: string } {
  if (elementIds.length < 2) {
    return { valid: false, error: '至少需要选择2个图形' }
  }

  const validOperations: BooleanOpType[] = ['union', 'intersect', 'subtract', 'xor']
  if (!validOperations.includes(operation)) {
    return { valid: false, error: '无效的布尔运算类型' }
  }

  // 检查元素是否存在
  const availableElements = elements.value.map(el => el.id)
  const missingElements = elementIds.filter(id => !availableElements.includes(id))

  if (missingElements.length > 0) {
    return {
      valid: false,
      error: `以下元素不存在: ${missingElements.join(', ')}`,
    }
  }

  // 检查元素类型支持
  const unsupportedElements = elementIds.filter(id => {
    const element = elements.value.find(el => el.id === id)
    return element && !isElementSupportedForBoolean(element)
  })

  if (unsupportedElements.length > 0) {
    return {
      valid: false,
      error: `以下元素不支持布尔运算: ${unsupportedElements.join(', ')}`,
    }
  }

  return { valid: true }
}

/**
 * 获取推荐的布尔运算操作
 */
export function getRecommendedOperations(elementIds: string[]): BooleanOpType[] {
  if (elementIds.length < 2) {
    return []
  }

  // 基于选中元素的特征推荐操作
  const recommendations: BooleanOpType[] = ['union'] // 默认推荐并集

  // 如果只有两个元素，推荐更多操作
  if (elementIds.length === 2) {
    recommendations.push('subtract', 'intersect', 'xor')
  }

  return recommendations
}

/**
 * 生成唯一的布尔组名称
 */
export function generateUniqueBooleanGroupName(operation: BooleanOpType, prefix?: string): string {
  const baseName = prefix || `布尔组 (${getOperationDisplayName(operation)})`
  const existingGroups = evaluationPipeline.getAllBooleanGroups()
  const existingNames = existingGroups.map(group => group.name)

  if (!existingNames.includes(baseName)) {
    return baseName
  }

  // 生成带编号的名称
  let counter = 1
  let uniqueName = `${baseName} ${counter}`

  while (existingNames.includes(uniqueName)) {
    counter++
    uniqueName = `${baseName} ${counter}`
  }

  return uniqueName
}

/**
 * 发送布尔组相关事件
 */
export function dispatchBooleanGroupEvent(
  eventType: 'created' | 'updated' | 'deleted' | 'evaluated',
  groupId: string,
  data?: any
) {
  const event = new CustomEvent(`boolean-group-${eventType}`, {
    detail: { groupId, data, timestamp: Date.now() },
  })

  document.dispatchEvent(event)
}

/**
 * 批量创建布尔组
 */
export function createMultipleBooleanGroups(
  groups: Array<{
    elementIds: string[]
    operation: BooleanOpType
    name?: string
  }>
): { successful: string[]; failed: Array<{ error: string; params: any }> } {
  const results = {
    successful: [] as string[],
    failed: [] as Array<{ error: string; params: any }>,
  }

  groups.forEach(groupParams => {
    const validation = validateBooleanGroupParams(groupParams.elementIds, groupParams.operation)

    if (!validation.valid) {
      results.failed.push({
        error: validation.error || '未知错误',
        params: groupParams,
      })
      return
    }

    const groupId = createBooleanGroupFromSelection(
      groupParams.operation,
      groupParams.elementIds,
      groupParams.name
    )

    if (groupId) {
      results.successful.push(groupId)
    } else {
      results.failed.push({
        error: '创建失败',
        params: groupParams,
      })
    }
  })

  return results
}

/**
 * 导出布尔组配置
 */
export function exportBooleanGroupConfig(groupId: string) {
  const group = evaluationPipeline.getBooleanGroup(groupId)
  if (!group) {
    return null
  }

  return {
    id: group.id,
    name: group.name,
    operation: group.operation,
    sourceElementIds: group.sourceElementIds,
    visible: group.visible,
    locked: group.locked,
    expanded: group.expanded,
    createdAt: group.getData().metadata.createdAt,
    computeStats: group.computeStats,
  }
}

/**
 * 导入布尔组配置
 */
export function importBooleanGroupConfig(config: any): string | null {
  try {
    const validation = validateBooleanGroupParams(config.sourceElementIds, config.operation)

    if (!validation.valid) {
      console.error('导入布尔组配置验证失败:', validation.error)
      return null
    }

    const groupId = createBooleanGroupFromSelection(
      config.operation,
      config.sourceElementIds,
      config.name
    )

    if (groupId) {
      const group = evaluationPipeline.getBooleanGroup(groupId)
      if (group) {
        // 恢复状态
        group.visible = config.visible ?? true
        group.locked = config.locked ?? false
        group.expanded = config.expanded ?? true
      }
    }

    return groupId
  } catch (error) {
    console.error('导入布尔组配置失败:', error)
    return null
  }
}
