// 布尔运算状态管理
// 基于 Omi Signal 的响应式状态管理规范

import { signal, computed, effect } from 'omi'
import { ShapeObject, BooleanResult } from '@/types'

// === 基础状态 Signal ===

// 当前选中的图形
export const selectedShapes = signal<ShapeObject[]>([])

// 布尔运算处理状态
export const isProcessing = signal(false)

// 最近的布尔运算结果
export const lastBooleanResult = signal<BooleanResult | null>(null)

// 当前激活的布尔运算类型
export const activeBooleanOperation = signal<'union' | 'intersect' | 'subtract' | 'xor' | null>(null)

// 布尔运算历史记录
export const booleanHistory = signal<BooleanResult[]>([])

// === 计算属性 (Computed) ===

// 是否可以执行布尔运算 (需要选择两个图形)
export const canPerformBoolean = computed(() => {
  return selectedShapes.value.length === 2 && !isProcessing.value
})

// 选中图形数量
export const selectedShapeCount = computed(() => {
  return selectedShapes.value.length
})

// 布尔运算状态文本
export const booleanStatusText = computed(() => {
  if (isProcessing.value) {
    return `正在执行${activeBooleanOperation.value}运算...`
  }
  
  if (selectedShapes.value.length === 0) {
    return '请选择两个图形进行布尔运算'
  }
  
  if (selectedShapes.value.length === 1) {
    return '请再选择一个图形'
  }
  
  if (selectedShapes.value.length === 2) {
    return '已选择两个图形，可以执行布尔运算'
  }
  
  return '选择的图形过多，请重新选择'
})

// 历史记录数量
export const historyCount = computed(() => {
  return booleanHistory.value.length
})

// === Action 函数 ===

// 设置选中图形
export const setSelectedShapes = (shapes: ShapeObject[]) => {
  selectedShapes.value = shapes
}

// 添加选中图形
export const addSelectedShape = (shape: ShapeObject) => {
  if (selectedShapes.value.length < 2 && !selectedShapes.value.find(s => s.id === shape.id)) {
    selectedShapes.value = [...selectedShapes.value, shape]
  }
}

// 移除选中图形
export const removeSelectedShape = (shapeId: string) => {
  selectedShapes.value = selectedShapes.value.filter(shape => shape.id !== shapeId)
}

// 清除选择
export const clearBooleanSelection = () => {
  selectedShapes.value = []
}

// 开始布尔运算
export const startBooleanOperation = (opType: 'union' | 'intersect' | 'subtract' | 'xor') => {
  if (!canPerformBoolean.value) {
    throw new Error('无法执行布尔运算：请先选择两个图形')
  }
  
  isProcessing.value = true
  activeBooleanOperation.value = opType
}

// 完成布尔运算
export const completeBooleanOperation = (result: BooleanResult) => {
  lastBooleanResult.value = result
  isProcessing.value = false
  activeBooleanOperation.value = null
  
  // 添加到历史记录
  booleanHistory.value = [...booleanHistory.value, result]
  
  // 限制历史记录数量
  if (booleanHistory.value.length > 20) {
    booleanHistory.value = booleanHistory.value.slice(-20)
  }
}

// 失败布尔运算
export const failBooleanOperation = (error: string) => {
  const errorResult: BooleanResult = {
    success: false,
    pathData: '',
    error,
    operationType: activeBooleanOperation.value || 'union',
    inputShapes: selectedShapes.value,
    timestamp: Date.now(),
  }
  
  completeBooleanOperation(errorResult)
}

// 清除结果
export const clearBooleanResult = () => {
  lastBooleanResult.value = null
}

// 清除历史记录
export const clearBooleanHistory = () => {
  booleanHistory.value = []
}

// 获取历史记录中的特定结果
export const getBooleanHistoryItem = (index: number): BooleanResult | null => {
  return booleanHistory.value[index] || null
}

// === 副作用处理 ===

// 自动保存到本地存储
const disposeBooleanHistoryEffect = effect(() => {
  if (booleanHistory.value.length > 0) {
    localStorage.setItem('svg-editor-boolean-history', JSON.stringify(booleanHistory.value))
  }
})

// 从本地存储恢复历史记录
export const loadBooleanHistoryFromStorage = () => {
  try {
    const saved = localStorage.getItem('svg-editor-boolean-history')
    if (saved) {
      const history = JSON.parse(saved)
      if (Array.isArray(history)) {
        booleanHistory.value = history
      }
    }
  } catch (error) {
    console.warn('加载布尔运算历史记录失败:', error)
  }
}

// 调试用：监听选择变化
const disposeSelectionEffect = effect(() => {
  console.log('🔵 布尔运算选择变化:', selectedShapes.value.length, '个图形')
  console.log('🔵 可执行布尔运算:', canPerformBoolean.value)
})

// 导出清理函数
export const cleanupBooleanState = () => {
  disposeBooleanHistoryEffect()
  disposeSelectionEffect()
}

// === 工具函数 ===

// 检查图形是否已选中
export const isShapeSelected = (shapeId: string): boolean => {
  return selectedShapes.value.some(shape => shape.id === shapeId)
}

// 切换图形选择状态
export const toggleShapeSelection = (shape: ShapeObject) => {
  if (isShapeSelected(shape.id)) {
    removeSelectedShape(shape.id)
  } else {
    addSelectedShape(shape)
  }
}

// 获取当前选择的图形类型统计
export const getSelectedShapeTypes = () => {
  const types = selectedShapes.value.map(shape => shape.type)
  const counts: Record<string, number> = {}
  
  types.forEach(type => {
    counts[type] = (counts[type] || 0) + 1
  })
  
  return counts
}

// 验证是否可以执行特定的布尔运算
export const canPerformSpecificBoolean = (opType: 'union' | 'intersect' | 'subtract' | 'xor'): boolean => {
  if (!canPerformBoolean.value) return false
  
  // 这里可以添加特定运算的额外验证逻辑
  // 例如：某些图形类型组合可能不支持特定运算
  const shapeTypes = getSelectedShapeTypes()
  
  // 示例：所有运算都支持，但可以根据需要添加限制
  console.log(`验证${opType}运算，图形类型:`, shapeTypes)
  
  return true
}