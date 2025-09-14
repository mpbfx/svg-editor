/**
 * 页面切换管理器
 * 实现页面间的状态保存和恢复
 */

import { booleanResults } from './historyState'
import {
  currentPage,
  switchToPage as switchToPageState,
  updateCurrentPageSnapshot,
  initializePages,
  pages,
  currentPageId,
  deletePage as deletePageStore,
} from './pageState'
import { elements, selectedElementIds, layers } from './shapesState'

// 页面切换前保存当前状态
const saveCurrentPageState = () => {
  const currentPageData = currentPage.value
  if (currentPageData) {
    // 保存当前画布状态到页面
    updateCurrentPageSnapshot(
      elements.value,
      selectedElementIds.value,
      layers.value,
      booleanResults.value
    )
  }
}

// 恢复目标页面的状态
const restorePageState = (pageId: string) => {
  const targetPage = currentPage.value
  if (targetPage && targetPage.id === pageId) {
    // 恢复页面状态到画布
    elements.value = targetPage.currentSnapshot.elements.map(el => ({ ...el }))
    selectedElementIds.value = [...targetPage.currentSnapshot.selectedElementIds]
    layers.value = targetPage.currentSnapshot.layers.map(layer => ({ ...layer }))

    // 恢复布尔运算结果
    const nextResults = targetPage.currentSnapshot.booleanResults || []
    const prevResults = booleanResults.value

    const prevIdSet = new Set(prevResults.map(r => r.id))
    const nextIdSet = new Set(nextResults.map(r => r.id))

    // 需要移除的结果
    const toRemove = prevResults.filter(r => !nextIdSet.has(r.id))
    toRemove.forEach(r => {
      const removeEvent = new CustomEvent('remove-boolean-result', { detail: { id: r.id } })
      document.dispatchEvent(removeEvent)
    })

    // 需要新增的结果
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

    // 同步布尔结果
    booleanResults.value = nextResults.map(r => ({ ...r }))

    // 发送页面切换事件
    const event = new CustomEvent('page-switched', {
      detail: { pageId, pageName: targetPage.name },
    })
    document.dispatchEvent(event)
  }
}

// 页面切换的主要API
export const switchToPage = (pageId: string): boolean => {
  const currentPageData = currentPage.value

  // 如果切换到当前页面，不做任何操作
  if (currentPageData && currentPageData.id === pageId) {
    return true
  }

  // 保存当前页面状态
  saveCurrentPageState()

  // 切换页面状态
  const success = switchToPageState(pageId)
  if (success) {
    // 恢复目标页面状态
    restorePageState(pageId)
  }

  return success
}

// 删除页面（若删除当前页面，则先切换到相邻页面再删除，避免覆盖状态）
export const deletePageAndSwitch = (pageId: string): boolean => {
  const pageArray = pages.value
  if (!Array.isArray(pageArray) || pageArray.length <= 1) return false

  const indexToDelete = pageArray.findIndex(p => p.id === pageId)
  if (indexToDelete === -1) return false

  // 如果删除的是当前页面，先切换到相邻页面并恢复其状态
  if (currentPageId.value === pageId) {
    const neighbor = pageArray[indexToDelete + 1] || pageArray[indexToDelete - 1]
    if (neighbor) {
      switchToPage(neighbor.id)
    }
  }

  return deletePageStore(pageId)
}

// 自动保存当前页面状态（用于实时保存）
export const autoSaveCurrentPage = () => {
  saveCurrentPageState()
}

// 初始化页面管理器
export const initializePageManager = async () => {
  await initializePages()

  // 🔥 重置变换状态，确保页面刷新后防抖机制正常工作
  const { evaluationPipeline } = await import('../core/EvaluationPipeline')
  evaluationPipeline.resetTransformingState()

  // 如果有当前页面，恢复其状态
  const currentPageData = currentPage.value
  if (currentPageData) {
    restorePageState(currentPageData.id)
  }
}
