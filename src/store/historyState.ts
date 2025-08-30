/**
 * 历史记录状态管理
 * 实现undo/redo功能
 */

import localforage from 'localforage'
import { signal, computed, effect } from 'omi'

import { elements, selectedElementIds, layers } from './shapesState'
import { HistoryItem } from './types'

import { recordPerf } from '@/utils/localPerf'

// 配置 localForage
localforage.config({
  name: 'svgEditor',
  version: 1.0,
  storeName: 'history',
})

// 历史记录列表
export const historyItems = signal<HistoryItem[]>([])

// 当前历史记录索引（-1表示没有历史记录）
export const currentHistoryIndex = signal<number>(-1)

// 最大历史记录数量
export const maxHistorySize = signal<number>(100)

// 是否正在执行undo/redo操作（防止循环记录）
export const isUndoRedoing = signal<boolean>(false)

// 历史记录信息
export const historyInfo = computed(() => {
  return {
    current: currentHistoryIndex.value + 1,
    total: historyItems.value.length,
  }
})
// ================================
// 布尔结果集中管理
// ================================
export type BooleanResultSnapshot = { id: string; pathData: string }
export const booleanResults = signal<BooleanResultSnapshot[]>([])

// 添加布尔运算结果，并记录历史
export const addBooleanResult = (pathData: string): string => {
  const id = `boolean-result-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  booleanResults.value = [...booleanResults.value, { id, pathData }]

  // 向画布发送事件，立即展示
  const event = new CustomEvent('boolean-operation-result', {
    detail: { resultShape: { id, type: 'path', x: 0, y: 0, width: 0, height: 0, pathData } },
  })
  document.dispatchEvent(event)

  addHistoryItem('布尔运算：结果新增')
  return id
}

// 清除所有布尔结果，并记录历史
export const clearBooleanResults = () => {
  booleanResults.value = []
  const event = new CustomEvent('clear-result')
  document.dispatchEvent(event)
  addHistoryItem('清除布尔运算结果')
}
// 历史记录列表（用于UI显示）
export const historyList = computed(() => {
  return historyItems.value.map((item, index) => ({
    id: item.id,
    description: item.description,
    timestamp: item.timestamp,
    isCurrent: index === currentHistoryIndex.value,
    canJumpTo: true,
  }))
})

// 创建状态快照
const createSnapshot = () => {
  const snapshot = {
    elements: elements.value.map(el => ({ ...el })),
    selectedElementIds: [...selectedElementIds.value],
    layers: layers.value.map(layer => ({ ...layer })),
    booleanResults: booleanResults.value.map(r => ({ ...r })),
  }

  // 添加快照创建时的详细日志
  console.log('🔄 创建快照，元素详情:')
  snapshot.elements.forEach((el, index) => {
    if (el.type === 'path') {
      console.log(`🔄 快照元素 ${index} (path):`, {
        id: el.id,
        hasStroke: el.attrs?.stroke !== undefined,
        hasFill: el.attrs?.fill !== undefined,
        stroke: el.attrs?.stroke,
        fill: el.attrs?.fill,
        strokeWidth: el.attrs?.strokeWidth,
        attrsKeys: Object.keys(el.attrs || {}),
        styleKeys: Object.keys(el.style || {}),
      })
    }
  })

  return snapshot
}

// 应用状态快照
const applySnapshot = (snapshot: HistoryItem['snapshot']) => {
  console.log('🔄 应用状态快照，元素数量:', snapshot.elements.length)
  if (snapshot.elements.length > 0) {
    console.log('🔄 快照中的第一个元素:', snapshot.elements[0])
  }

  // 添加更详细的快照内容日志
  snapshot.elements.forEach((el, index) => {
    console.log(`🔄 快照元素 ${index}:`, {
      id: el.id,
      type: el.type,
      attrs: el.attrs,
      transform: el.transform,
    })
  })

  isUndoRedoing.value = true

  elements.value = snapshot.elements.map(el => ({ ...el }))
  selectedElementIds.value = [...snapshot.selectedElementIds]
  layers.value = snapshot.layers.map(layer => ({ ...layer }))

  // 应用布尔结果到画布（仅对差异进行增删，保留既有结果的变换/位置）
  const nextResults = snapshot.booleanResults || []
  const prevResults = booleanResults.value

  const prevIdSet = new Set(prevResults.map(r => r.id))
  const nextIdSet = new Set(nextResults.map(r => r.id))

  // 需要移除的结果（在当前有但目标没有）
  const toRemove = prevResults.filter(r => !nextIdSet.has(r.id))
  toRemove.forEach(r => {
    const removeEvent = new CustomEvent('remove-boolean-result', { detail: { id: r.id } })
    document.dispatchEvent(removeEvent)
  })

  // 需要新增的结果（在目标有但当前没有）
  const toAdd = nextResults.filter(r => !prevIdSet.has(r.id))
  toAdd.forEach(r => {
    const addEvent = new CustomEvent('boolean-operation-result', {
      detail: {
        resultShape: {
          id: r.id,
          type: 'path',
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          pathData: r.pathData,
        },
      },
    })
    document.dispatchEvent(addEvent)
  })

  // 同步信号为目标结果列表
  booleanResults.value = nextResults.map(r => ({ ...r }))

  // 延迟重置标志，确保状态更新完成
  setTimeout(() => {
    isUndoRedoing.value = false

    // 添加状态验证日志
    console.log('🔄 快照应用完成，当前状态验证:')
    console.log('🔄 elements数量:', elements.value.length)
    console.log(
      '🔄 elements内容:',
      elements.value.map(el => ({ id: el.id, type: el.type }))
    )
    console.log('🔄 selectedElementIds:', selectedElementIds.value)
  }, 0)
}

// 添加历史记录
export const addHistoryItem = (description: string) => {
  // 如果正在执行undo/redo或批量操作，不记录历史
  if (isUndoRedoing.value) {
    console.log('🔄 跳过历史记录：正在执行undo/redo操作')
    return
  }

  const snapshot = createSnapshot()
  console.log('🔄 添加历史记录:', description, '元素数量:', snapshot.elements.length)

  // 清除当前位置之后的历史记录
  if (currentHistoryIndex.value < historyItems.value.length - 1) {
    historyItems.value = historyItems.value.slice(0, currentHistoryIndex.value + 1)
  }

  // 创建新的历史记录项
  const historyItem: HistoryItem = {
    id: `history_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    description,
    timestamp: Date.now(),
    snapshot,
  }

  // 添加到历史记录
  historyItems.value = [...historyItems.value, historyItem]
  currentHistoryIndex.value++

  // 限制历史记录大小
  if (historyItems.value.length > maxHistorySize.value) {
    historyItems.value = historyItems.value.slice(1)
    currentHistoryIndex.value--
  }

  console.log(
    '🔄 历史记录添加完成，当前索引:',
    currentHistoryIndex.value,
    '总数:',
    historyItems.value.length
  )
}

// 撤销操作
export const undo = (): boolean => {
  const startTime = performance.now()
  console.log(
    '🔄 执行撤销操作，当前索引:',
    currentHistoryIndex.value,
    '历史记录总数:',
    historyItems.value.length
  )

  if (currentHistoryIndex.value <= -1) {
    console.log('🔄 无法撤销：已经是初始状态')
    return false
  }

  currentHistoryIndex.value--

  // 如果索引为-1，恢复到初始状态
  if (currentHistoryIndex.value === -1) {
    console.log('🔄 恢复到初始状态')
    applySnapshot({
      elements: [],
      selectedElementIds: [],
      layers: [
        {
          id: 'default-layer',
          name: '图层 1',
          visible: true,
          locked: false,
          opacity: 1,
          order: 0,
          children: [],
        },
      ],
    })
  } else {
    const historyItem = historyItems.value[currentHistoryIndex.value]
    console.log(
      '🔄 恢复到历史记录:',
      historyItem.description,
      '元素数量:',
      historyItem.snapshot.elements.length
    )
    applySnapshot(historyItem.snapshot)
  }

  const duration = performance.now() - startTime
  recordPerf('state.undo', duration, { historyIndex: currentHistoryIndex.value })
  return true
}

// 重做操作
export const redo = (): boolean => {
  const startTime = performance.now()
  if (currentHistoryIndex.value >= historyItems.value.length - 1) return false
  currentHistoryIndex.value++
  const historyItem = historyItems.value[currentHistoryIndex.value]
  applySnapshot(historyItem.snapshot)
  const duration = performance.now() - startTime
  recordPerf('state.redo', duration, { historyIndex: currentHistoryIndex.value })
  return true
}

// 执行可撤销的操作
export const executeWithHistory = <T>(description: string, operation: () => T): T => {
  const result = operation()
  addHistoryItem(description)
  return result
}

// 跳转到指定历史记录
export const jumpToHistory = (index: number): boolean => {
  if (index < -1 || index >= historyItems.value.length) {
    return false
  }

  currentHistoryIndex.value = index

  if (index === -1) {
    applySnapshot({
      elements: [],
      selectedElementIds: [],
      layers: [
        {
          id: 'default-layer',
          name: '图层 1',
          visible: true,
          locked: false,
          opacity: 1,
          order: 0,
          children: [],
        },
      ],
    })
  } else {
    const historyItem = historyItems.value[index]
    applySnapshot(historyItem.snapshot)
  }
  return true
}

// 设置最大历史记录大小
export const setMaxHistorySize = (size: number) => {
  maxHistorySize.value = Math.max(10, size)

  // 如果当前历史记录超过限制，进行裁剪
  if (historyItems.value.length > maxHistorySize.value) {
    const excess = historyItems.value.length - maxHistorySize.value
    historyItems.value = historyItems.value.slice(excess)
    currentHistoryIndex.value = Math.max(-1, currentHistoryIndex.value - excess)
  }
}

// 自动保存历史记录到本地存储
effect(() => {
  try {
    const data = {
      items: historyItems.value,
      currentIndex: currentHistoryIndex.value,
      timestamp: Date.now(),
    }
    localforage.setItem('svg-editor-history', data)
  } catch {
    // 静默处理存储失败
  }
})

// 从本地存储恢复历史记录
export const restoreFromStorage = async (): Promise<boolean> => {
  try {
    const data = await localforage.getItem<{
      items: HistoryItem[]
      currentIndex: number
      timestamp: number
    }>('svg-editor-history')

    if (data) {
      if (data.items && Array.isArray(data.items)) {
        historyItems.value = data.items
        currentHistoryIndex.value = data.currentIndex ?? -1
        return true
      }
    }
    return false
  } catch {
    return false
  }
}
