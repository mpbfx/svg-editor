/**
 * 历史记录状态管理
 * 实现undo/redo功能
 */

import localforage from 'localforage'
import { signal, computed } from 'omi'

import { currentPage, updateCurrentPageSnapshot, updateCurrentPageHistory } from './pageState'
import { elements, selectedElementIds, layers } from './shapesState'
import { HistoryItem } from './types'

import { recordPerf } from '@/utils/localPerf'

// 配置 localForage
localforage.config({
  name: 'svgEditor',
  version: 1.0,
  storeName: 'history',
})

// 历史记录列表（从当前页面获取）
export const historyItems = computed<HistoryItem[]>(() => {
  return currentPage.value?.historyItems || []
})

// 当前历史记录索引（从当前页面获取）
export const currentHistoryIndex = computed<number>(() => {
  return currentPage.value?.currentHistoryIndex ?? -1
})

// 最大历史记录数量
export const maxHistorySize = signal<number>(100)

// 是否正在执行undo/redo操作（防止循环记录）
export const isUndoRedoing = signal<boolean>(false)

// 历史记录信息
export const historyInfo = computed(() => {
  const currentIndex = currentHistoryIndex.value
  const totalItems = historyItems.value.length
  return {
    current: currentIndex + 1,
    total: totalItems,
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
  return {
    elements: elements.value.map(el => ({ ...el })),
    selectedElementIds: [...selectedElementIds.value],
    layers: layers.value.map(layer => ({ ...layer })),
    booleanResults: booleanResults.value.map(r => ({ ...r })),
  }
}

// 应用状态快照
const applySnapshot = (snapshot: HistoryItem['snapshot']) => {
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

  // 更新当前页面的快照数据
  updateCurrentPageSnapshot(
    elements.value,
    selectedElementIds.value,
    layers.value,
    booleanResults.value
  )

  // 延迟重置标志，确保状态更新完成
  setTimeout(() => {
    isUndoRedoing.value = false
  }, 0)
}

// 添加历史记录
export const addHistoryItem = (description: string) => {
  // 如果正在执行undo/redo或批量操作，不记录历史
  if (isUndoRedoing.value) {
    return
  }

  const currentPageData = currentPage.value
  if (!currentPageData) {
    return
  }

  const snapshot = createSnapshot()

  // 获取当前页面的历史记录
  let pageHistoryItems = [...currentPageData.historyItems]
  let pageCurrentIndex = currentPageData.currentHistoryIndex

  // 清除当前位置之后的历史记录
  if (pageCurrentIndex < pageHistoryItems.length - 1) {
    pageHistoryItems = pageHistoryItems.slice(0, pageCurrentIndex + 1)
  }

  // 创建新的历史记录项
  const historyItem: HistoryItem = {
    id: `history_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    description,
    timestamp: Date.now(),
    snapshot,
  }

  // 添加到历史记录
  pageHistoryItems = [...pageHistoryItems, historyItem]
  pageCurrentIndex++

  // 限制历史记录大小
  if (pageHistoryItems.length > maxHistorySize.value) {
    pageHistoryItems = pageHistoryItems.slice(1)
    pageCurrentIndex--
  }

  // 更新页面的历史记录
  updateCurrentPageHistory(pageHistoryItems, pageCurrentIndex)
}

// 撤销操作
export const undo = (): boolean => {
  const startTime = performance.now()
  const currentPageData = currentPage.value
  if (!currentPageData || currentPageData.currentHistoryIndex <= -1) return false

  const newIndex = currentPageData.currentHistoryIndex - 1

  // 如果索引为-1，恢复到初始状态
  if (newIndex === -1) {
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
    const historyItem = currentPageData.historyItems[newIndex]
    applySnapshot(historyItem.snapshot)
  }

  // 更新页面的当前历史索引
  updateCurrentPageHistory(currentPageData.historyItems, newIndex)

  const duration = performance.now() - startTime
  recordPerf('state.undo', duration, { historyIndex: newIndex })
  return true
}

// 重做操作
export const redo = (): boolean => {
  const startTime = performance.now()
  const currentPageData = currentPage.value
  if (
    !currentPageData ||
    currentPageData.currentHistoryIndex >= currentPageData.historyItems.length - 1
  )
    return false

  const newIndex = currentPageData.currentHistoryIndex + 1
  const historyItem = currentPageData.historyItems[newIndex]
  applySnapshot(historyItem.snapshot)

  // 更新页面的当前历史索引
  updateCurrentPageHistory(currentPageData.historyItems, newIndex)

  const duration = performance.now() - startTime
  recordPerf('state.redo', duration, { historyIndex: newIndex })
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
  const currentPageData = currentPage.value
  if (!currentPageData || index < -1 || index >= currentPageData.historyItems.length) {
    return false
  }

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
    const historyItem = currentPageData.historyItems[index]
    applySnapshot(historyItem.snapshot)
  }

  // 更新页面的当前历史索引
  updateCurrentPageHistory(currentPageData.historyItems, index)
  return true
}

// 设置最大历史记录大小
export const setMaxHistorySize = (size: number) => {
  maxHistorySize.value = Math.max(10, size)
}

// 从本地存储恢复历史记录（已废弃，由pageState管理）
export const restoreFromStorage = async (): Promise<boolean> => {
  // 现在由pageState管理页面数据，这个函数保持兼容性但不执行任何操作
  return true
}
