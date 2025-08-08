/**
 * 选择操作相关命令
 */

import { Command, EditorState } from '../types'

// 选择元素命令
export const selectElementsCommand: Command<string[]> = {
  id: 'select-elements',
  name: '选择元素',
  description: '选择一个或多个元素',
  category: 'selection',

  execute(state: EditorState, elementIds: string[]): EditorState {
    // 过滤出存在的元素ID
    const validIds = elementIds.filter(id => state.elements.some(el => el.id === id))

    return {
      ...state,
      selectedElementIds: validIds,
    }
  },

  validate(elementIds: string[]): boolean {
    return Array.isArray(elementIds) && elementIds.every(id => typeof id === 'string')
  },
}

// 清空选择命令
export const clearSelectionCommand: Command<void> = {
  id: 'clear-selection',
  name: '清空选择',
  description: '清空所有选中的元素',
  category: 'selection',

  execute(state: EditorState): EditorState {
    return {
      ...state,
      selectedElementIds: [],
    }
  },
}

// 全选命令
export const selectAllCommand: Command<void> = {
  id: 'select-all',
  name: '全选',
  description: '选择所有元素',
  category: 'selection',

  execute(state: EditorState): EditorState {
    const visibleElementIds = state.elements.filter(el => el.visible !== false).map(el => el.id)

    return {
      ...state,
      selectedElementIds: visibleElementIds,
    }
  },

  canExecute(state: EditorState): boolean {
    return state.elements.length > 0
  },
}

// 反选命令
export const invertSelectionCommand: Command<void> = {
  id: 'invert-selection',
  name: '反选',
  description: '反选当前选择',
  category: 'selection',

  execute(state: EditorState): EditorState {
    const allElementIds = state.elements.map(el => el.id)
    const selectedSet = new Set(state.selectedElementIds)
    const invertedIds = allElementIds.filter(id => !selectedSet.has(id))

    return {
      ...state,
      selectedElementIds: invertedIds,
    }
  },

  canExecute(state: EditorState): boolean {
    return state.elements.length > 0
  },
}

// 选择下一个元素命令
export const selectNextElementCommand: Command<void> = {
  id: 'select-next-element',
  name: '选择下一个元素',
  description: '选择下一个元素',
  category: 'selection',

  execute(state: EditorState): EditorState {
    if (state.elements.length === 0) {
      return state
    }

    const currentIndex =
      state.selectedElementIds.length > 0
        ? state.elements.findIndex(el => el.id === state.selectedElementIds[0])
        : -1

    const nextIndex = (currentIndex + 1) % state.elements.length
    const nextElementId = state.elements[nextIndex].id

    return {
      ...state,
      selectedElementIds: [nextElementId],
    }
  },

  canExecute(state: EditorState): boolean {
    return state.elements.length > 0
  },
}

// 选择上一个元素命令
export const selectPrevElementCommand: Command<void> = {
  id: 'select-prev-element',
  name: '选择上一个元素',
  description: '选择上一个元素',
  category: 'selection',

  execute(state: EditorState): EditorState {
    if (state.elements.length === 0) {
      return state
    }

    const currentIndex =
      state.selectedElementIds.length > 0
        ? state.elements.findIndex(el => el.id === state.selectedElementIds[0])
        : 0

    const prevIndex = currentIndex <= 0 ? state.elements.length - 1 : currentIndex - 1
    const prevElementId = state.elements[prevIndex].id

    return {
      ...state,
      selectedElementIds: [prevElementId],
    }
  },

  canExecute(state: EditorState): boolean {
    return state.elements.length > 0
  },
}

// 导出所有选择命令
export const selectionCommands = [
  selectElementsCommand,
  clearSelectionCommand,
  selectAllCommand,
  invertSelectionCommand,
  selectNextElementCommand,
  selectPrevElementCommand,
]
