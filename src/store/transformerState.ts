// Transformer 状态管理
// 基于 Omi Signal 的响应式状态管理，专门管理图形变换控制状态

import { signal, computed, effect } from 'omi'

import { ShapeObject } from '@/types'

// === 基础状态 Signal ===

// 当前被 Transformer 选中的图形
export const transformerSelectedShape = signal<ShapeObject | null>(null)

// 🔥 修复：添加多图形跟踪支持（用于群体变换的布尔运算）
export const transformerSelectedShapes = signal<ShapeObject[]>([])

// Transformer 是否处于活跃状态
export const isTransformerActive = signal(false)

// 当前变换模式
export const transformMode = signal<'idle' | 'dragging' | 'scaling' | 'rotating' | 'transforming'>(
  'idle'
)

// Transformer 配置选项
export const transformerConfig = signal({
  keepRatio: false, // 是否保持宽高比
  enabledAnchors: [
    // 启用的控制点
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
    'top-center',
    'bottom-center',
    'left-center',
    'right-center',
  ],
  rotateEnabled: true, // 是否启用旋转
  rotateAnchorOffset: 60, // 旋转手柄距离
  borderEnabled: true, // 是否显示边框
  minWidth: 10, // 最小宽度
  minHeight: 10, // 最小高度
})

// 变换历史记录
export const transformHistory = signal<
  Array<{
    shapeId: string
    action: 'transform' | 'drag' | 'scale' | 'rotate'
    beforeState: Partial<ShapeObject>
    afterState: Partial<ShapeObject>
    timestamp: number
  }>
>([])

// 🚀 实时同步相关状态
export const isRealtimeSyncEnabled = signal(true) // 是否启用实时同步
export const realtimeSyncFrequency = signal(20) // 🔥 性能优化：降低默认同步频率从60fps到20fps
export const lastSyncTimestamp = signal(0) // 最后同步时间戳

// === 计算属性 (Computed) ===

// 是否有图形被 Transformer 选中
export const hasTransformerSelection = computed(() => {
  return transformerSelectedShape.value !== null || transformerSelectedShapes.value.length > 0
})

// 🔥 新增：transformer选中的图形数量
export const transformerSelectionCount = computed(() => {
  return transformerSelectedShapes.value.length || (transformerSelectedShape.value ? 1 : 0)
})

// 当前选中图形的ID
export const transformerSelectedShapeId = computed(() => {
  return transformerSelectedShape.value?.id || null
})

// Transformer 状态文本
export const transformerStatusText = computed(() => {
  const shape = transformerSelectedShape.value

  if (!shape) {
    return '未选择图形进行变换'
  }

  switch (transformMode.value) {
    case 'dragging':
      return `正在拖拽图形: ${shape.id}`
    case 'scaling':
      return `正在缩放图形: ${shape.id}`
    case 'rotating':
      return `正在旋转图形: ${shape.id}`
    case 'transforming':
      return `正在变换图形: ${shape.id}`
    default:
      return `已选择图形: ${shape.id}，可以拖拽、缩放、旋转`
  }
})

// 变换历史记录数量
export const transformHistoryCount = computed(() => {
  return transformHistory.value.length
})

// 是否可以执行撤销操作
export const canUndoTransform = computed(() => {
  return transformHistory.value.length > 0
})

// === Action 函数 ===

// 选择单个图形进行变换
export const selectShapeForTransform = (shape: ShapeObject) => {
  console.log('🎯 选择单个图形进行变换:', shape.id)

  transformerSelectedShape.value = shape
  transformerSelectedShapes.value = [shape] // 同时更新多图形状态
  isTransformerActive.value = true
  transformMode.value = 'idle'
}

// 🔥 新增：选择多个图形进行变换
export const selectShapesForTransform = (shapes: ShapeObject[]) => {
  console.log(
    '🎯 选择多个图形进行变换:',
    shapes.map(s => s.id)
  )

  transformerSelectedShapes.value = [...shapes]
  // 为了向后兼容，设置第一个图形为主选中图形
  transformerSelectedShape.value = shapes.length > 0 ? shapes[0] : null
  isTransformerActive.value = true
  transformMode.value = 'idle'
}

// 清除 Transformer 选择
export const clearTransformerSelection = () => {
  console.log('🧹 清除 Transformer 选择')

  transformerSelectedShape.value = null
  transformerSelectedShapes.value = [] // 🔥 同时清除多图形状态
  isTransformerActive.value = false
  transformMode.value = 'idle'
}

// 更新变换模式
export const setTransformMode = (
  mode: 'idle' | 'dragging' | 'scaling' | 'rotating' | 'transforming'
) => {
  transformMode.value = mode
}

// 开始变换操作
export const startTransform = (action: 'drag' | 'scale' | 'rotate') => {
  const shape = transformerSelectedShape.value
  if (!shape) return

  console.log('🔄 开始变换操作:', action, shape.id)

  // 保存变换前状态
  const beforeState: Partial<ShapeObject> = {
    x: shape.x,
    y: shape.y,
    rotation: shape.rotation,
    scaleX: shape.scaleX,
    scaleY: shape.scaleY,
    width: shape.width,
    height: shape.height,
  }

  // 设置变换模式
  switch (action) {
    case 'drag':
      setTransformMode('dragging')
      break
    case 'scale':
      setTransformMode('scaling')
      break
    case 'rotate':
      setTransformMode('rotating')
      break
  }

  return beforeState
}

// 完成变换操作
export const completeTransform = (updatedShape: ShapeObject, beforeState: Partial<ShapeObject>) => {
  console.log('✅ 完成变换操作:', updatedShape.id)

  // 更新选中图形状态
  transformerSelectedShape.value = updatedShape

  // 记录到历史
  const historyEntry = {
    shapeId: updatedShape.id,
    action:
      transformMode.value === 'dragging'
        ? ('drag' as const)
        : transformMode.value === 'scaling'
        ? ('scale' as const)
        : transformMode.value === 'rotating'
        ? ('rotate' as const)
        : ('transform' as const),
    beforeState,
    afterState: {
      x: updatedShape.x,
      y: updatedShape.y,
      rotation: updatedShape.rotation,
      scaleX: updatedShape.scaleX,
      scaleY: updatedShape.scaleY,
      width: updatedShape.width,
      height: updatedShape.height,
    },
    timestamp: Date.now(),
  }

  // 添加到历史记录
  transformHistory.value = [...transformHistory.value, historyEntry]

  // 限制历史记录数量
  if (transformHistory.value.length > 50) {
    transformHistory.value = transformHistory.value.slice(-50)
  }

  // 重置变换模式
  setTransformMode('idle')
}

// 更新 Transformer 配置
export const updateTransformerConfig = (config: Partial<typeof transformerConfig.value>) => {
  transformerConfig.value = { ...transformerConfig.value, ...config }
}

// === 工具函数 ===

// 检查图形是否被 Transformer 选中
export const isShapeSelectedByTransformer = (shapeId: string): boolean => {
  return transformerSelectedShape.value?.id === shapeId
}

// 获取当前选中图形的变换信息
export const getTransformInfo = () => {
  const shape = transformerSelectedShape.value
  if (!shape) return null

  return {
    id: shape.id,
    type: shape.type,
    position: { x: shape.x, y: shape.y },
    rotation: shape.rotation || 0,
    scale: { x: shape.scaleX || 1, y: shape.scaleY || 1 },
    size: { width: shape.width, height: shape.height },
  }
}

// 检查是否可以进行变换操作
export const canTransform = (): boolean => {
  return hasTransformerSelection.value && transformMode.value === 'idle'
}

// 获取变换历史记录中的特定条目
export const getTransformHistoryItem = (index: number) => {
  return transformHistory.value[index] || null
}

// 清除变换历史记录
export const clearTransformHistory = () => {
  transformHistory.value = []
}

// 撤销最后一次变换（预留接口）
export const undoLastTransform = () => {
  const lastEntry = transformHistory.value[transformHistory.value.length - 1]
  if (!lastEntry) return null

  console.log('↩️ 撤销变换:', lastEntry.shapeId, lastEntry.action)

  // 移除最后一条历史记录
  transformHistory.value = transformHistory.value.slice(0, -1)

  return lastEntry
}

// === 副作用处理 ===

// 自动保存变换历史到本地存储
const disposeTransformHistoryEffect = effect(() => {
  if (transformHistory.value.length > 0) {
    localStorage.setItem('svg-editor-transform-history', JSON.stringify(transformHistory.value))
  }
})

// 从本地存储恢复变换历史
export const loadTransformHistoryFromStorage = () => {
  try {
    const stored = localStorage.getItem('svg-editor-transform-history')
    if (stored) {
      const history = JSON.parse(stored)
      transformHistory.value = history
      console.log('📥 从本地存储恢复变换历史:', history.length, '条记录')
    }
  } catch (error) {
    console.error('❌ 恢复变换历史失败:', error)
  }
}

// 监听 Transformer 状态变化，输出调试信息
const disposeTransformerDebugEffect = effect(() => {
  const shape = transformerSelectedShape.value
  const mode = transformMode.value
  const active = isTransformerActive.value

  console.log('🔄 Transformer 状态变化:', {
    selectedShape: shape?.id || 'none',
    mode,
    active,
    timestamp: new Date().toISOString(),
  })
})

// 清理函数（在应用卸载时调用）
export const disposeTransformerState = () => {
  disposeTransformHistoryEffect()
  disposeTransformerDebugEffect()
}

// === 开发调试工具 ===

// 获取完整的 Transformer 状态快照
export const getTransformerStateSnapshot = () => {
  return {
    selectedShape: transformerSelectedShape.value,
    isActive: isTransformerActive.value,
    mode: transformMode.value,
    config: transformerConfig.value,
    historyCount: transformHistory.value.length,
    timestamp: new Date().toISOString(),
  }
}

// 🚀 实时同步控制函数

// 启用/禁用实时同步
export const setRealtimeSyncEnabled = (enabled: boolean) => {
  isRealtimeSyncEnabled.value = enabled
  console.log('🚀 实时同步', enabled ? '已启用' : '已禁用')
}

// 设置同步频率
export const setRealtimeSyncFrequency = (fps: number) => {
  // 🔥 性能优化：限制频率范围更保守，降低默认频率
  const clampedFps = Math.max(1, Math.min(30, fps)) // 从120降低到30，更保守
  realtimeSyncFrequency.value = clampedFps
  console.log('🚀 设置实时同步频率:', clampedFps, 'fps')
}

// 更新最后同步时间戳
export const updateLastSyncTimestamp = () => {
  lastSyncTimestamp.value = Date.now()
}

// 检查是否应该执行实时同步
export const shouldPerformRealtimeSync = (): boolean => {
  if (!isRealtimeSyncEnabled.value) return false

  const now = Date.now()
  const syncInterval = 1000 / realtimeSyncFrequency.value // 转换为毫秒间隔

  return now - lastSyncTimestamp.value >= syncInterval
}

// 获取实时同步配置信息
export const getRealtimeSyncInfo = () => {
  return {
    enabled: isRealtimeSyncEnabled.value,
    frequency: realtimeSyncFrequency.value,
    interval: 1000 / realtimeSyncFrequency.value,
    lastSync: lastSyncTimestamp.value,
    timeSinceLastSync: Date.now() - lastSyncTimestamp.value,
  }
}

// 重置所有 Transformer 状态
export const resetTransformerState = () => {
  console.log('🔄 重置所有 Transformer 状态')

  clearTransformerSelection()
  clearTransformHistory()

  // 重置实时同步状态
  isRealtimeSyncEnabled.value = true
  realtimeSyncFrequency.value = 60
  lastSyncTimestamp.value = 0

  transformerConfig.value = {
    keepRatio: false,
    enabledAnchors: [
      'top-left',
      'top-right',
      'bottom-left',
      'bottom-right',
      'top-center',
      'bottom-center',
      'left-center',
      'right-center',
    ],
    rotateEnabled: true,
    rotateAnchorOffset: 60,
    borderEnabled: true,
    minWidth: 10,
    minHeight: 10,
  }
}
