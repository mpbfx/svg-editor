/**
 * 页面状态管理
 * 实现多页面画布功能，每个页面独立存储状态和历史记录
 */

import localforage from 'localforage'
import { signal, computed } from 'omi'

import { BooleanResultSnapshot } from './historyState'
import { ElementData, LayerData, HistoryItem } from './types'

// 页面数据结构
export interface PageData {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  // 当前状态快照
  currentSnapshot: {
    elements: ElementData[]
    selectedElementIds: string[]
    layers: LayerData[]
    booleanResults: BooleanResultSnapshot[]
  }
  // 历史记录
  historyItems: HistoryItem[]
  currentHistoryIndex: number
}

// 配置页面相关的 localForage
localforage.config({
  name: 'svgEditor',
  version: 1.0,
  storeName: 'pages',
})

// 当前所有页面
export const pages = signal<PageData[]>([])

// 当前激活的页面ID
export const currentPageId = signal<string>('')

// 当前页面数据
export const currentPage = computed(() => {
  return pages.value.find(page => page.id === currentPageId.value)
})

// 创建默认页面
const createDefaultPage = (): PageData => {
  const now = Date.now()
  return {
    id: `page_${now}_${Math.random().toString(36).substr(2, 9)}`,
    name: '页面 1',
    createdAt: now,
    updatedAt: now,
    currentSnapshot: {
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
      booleanResults: [],
    },
    historyItems: [],
    currentHistoryIndex: -1,
  }
}

// 创建新页面
export const createPage = (name?: string): PageData => {
  const now = Date.now()
  const pageCount = pages.value.length + 1
  const newPage: PageData = {
    id: `page_${now}_${Math.random().toString(36).substr(2, 9)}`,
    name: name || `页面 ${pageCount}`,
    createdAt: now,
    updatedAt: now,
    currentSnapshot: {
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
      booleanResults: [],
    },
    historyItems: [],
    currentHistoryIndex: -1,
  }

  pages.value = [...pages.value, newPage]
  savePagesToPersistent()
  return newPage
}

// 删除页面
export const deletePage = (pageId: string): boolean => {
  if (pages.value.length <= 1) {
    return false // 至少保留一个页面
  }

  const pageIndex = pages.value.findIndex(page => page.id === pageId)
  if (pageIndex === -1) {
    return false
  }

  pages.value = pages.value.filter(page => page.id !== pageId)

  // 如果删除的是当前页面，切换到第一个页面
  if (currentPageId.value === pageId) {
    currentPageId.value = pages.value[0]?.id || ''
  }

  savePagesToPersistent()
  return true
}

// 重命名页面
export const renamePage = (pageId: string, newName: string): boolean => {
  const pageIndex = pages.value.findIndex(page => page.id === pageId)
  if (pageIndex === -1) {
    return false
  }

  const updatedPages = [...pages.value]
  updatedPages[pageIndex] = {
    ...updatedPages[pageIndex],
    name: newName,
    updatedAt: Date.now(),
  }
  pages.value = updatedPages
  savePagesToPersistent()
  return true
}

// 切换到指定页面
export const switchToPage = (pageId: string): boolean => {
  const targetPage = pages.value.find(page => page.id === pageId)
  if (!targetPage) {
    return false
  }

  currentPageId.value = pageId
  return true
}

// 更新当前页面的快照数据
export const updateCurrentPageSnapshot = (
  elements: ElementData[],
  selectedElementIds: string[],
  layers: LayerData[],
  booleanResults: BooleanResultSnapshot[]
) => {
  const currentPageData = currentPage.value
  if (!currentPageData) {
    return
  }

  const pageIndex = pages.value.findIndex(page => page.id === currentPageId.value)
  if (pageIndex === -1) {
    return
  }

  const updatedPages = [...pages.value]
  updatedPages[pageIndex] = {
    ...updatedPages[pageIndex],
    currentSnapshot: {
      elements: elements.map(el => ({ ...el })),
      selectedElementIds: [...selectedElementIds],
      layers: layers.map(layer => ({ ...layer })),
      booleanResults: booleanResults.map(r => ({ ...r })),
    },
    updatedAt: Date.now(),
  }
  pages.value = updatedPages
  savePagesToPersistent()
}

// 更新当前页面的历史记录
export const updateCurrentPageHistory = (historyItems: HistoryItem[], currentIndex: number) => {
  const currentPageData = currentPage.value
  if (!currentPageData) {
    return
  }

  const pageIndex = pages.value.findIndex(page => page.id === currentPageId.value)
  if (pageIndex === -1) {
    return
  }

  const updatedPages = [...pages.value]
  updatedPages[pageIndex] = {
    ...updatedPages[pageIndex],
    historyItems: historyItems.map(item => ({ ...item })),
    currentHistoryIndex: currentIndex,
    updatedAt: Date.now(),
  }
  pages.value = updatedPages
  savePagesToPersistent()
}

// 保存页面数据到持久化存储
const savePagesToPersistent = async () => {
  try {
    const data = {
      pages: pages.value,
      currentPageId: currentPageId.value,
      timestamp: Date.now(),
    }
    await localforage.setItem('svg-editor-pages', data)
  } catch (error) {
    console.warn('保存页面数据失败:', error)
  }
}

// 从持久化存储恢复页面数据
export const restorePagesFromStorage = async (): Promise<boolean> => {
  try {
    const data = await localforage.getItem<{
      pages: PageData[]
      currentPageId: string
      timestamp: number
    }>('svg-editor-pages')

    if (data && data.pages && Array.isArray(data.pages) && data.pages.length > 0) {
      pages.value = data.pages
      currentPageId.value = data.currentPageId || data.pages[0]?.id || ''
      return true
    }

    // 如果没有数据或数据无效，创建默认页面
    const defaultPage = createDefaultPage()
    pages.value = [defaultPage]
    currentPageId.value = defaultPage.id
    savePagesToPersistent()
    return true
  } catch (error) {
    console.warn('恢复页面数据失败:', error)
    // 创建默认页面
    const defaultPage = createDefaultPage()
    pages.value = [defaultPage]
    currentPageId.value = defaultPage.id
    savePagesToPersistent()
    return false
  }
}

// 获取页面列表（用于UI显示）
export const pageList = computed(() => {
  return pages.value.map(page => ({
    id: page.id,
    name: page.name,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    isCurrent: page.id === currentPageId.value,
    elementCount: page.currentSnapshot.elements.length,
    historyCount: page.historyItems.length,
  }))
})

// 初始化页面系统
export const initializePages = async () => {
  const restored = await restorePagesFromStorage()
  if (!restored) {
    console.log('页面系统初始化完成，创建了默认页面')
  } else {
    console.log(`页面系统初始化完成，恢复了 ${pages.value.length} 个页面`)
  }
}
