/**
 * 元素操作相关命令
 */

import { Command, EditorState, ElementData } from '../types'

// 添加元素命令
export const addElementCommand: Command<ElementData> = {
  id: 'add-element',
  name: '添加元素',
  description: '添加新元素到画布',
  category: 'element',

  execute(state: EditorState, element: ElementData): EditorState {
    return {
      ...state,
      elements: [...state.elements, element],
      selectedElementIds: [element.id],
      document: {
        ...state.document,
        updatedAt: Date.now(),
      },
    }
  },

  validate(element: ElementData): boolean {
    return !!(element && element.id && element.type)
  },

  canExecute(state: EditorState, element: ElementData): boolean {
    // 检查元素ID是否已存在
    return !state.elements.some(el => el.id === element.id)
  },
}

// 删除元素命令
export const deleteElementCommand: Command<string> = {
  id: 'delete-element',
  name: '删除元素',
  description: '删除指定元素',
  category: 'element',

  execute(state: EditorState, elementId: string): EditorState {
    return {
      ...state,
      elements: state.elements.filter(el => el.id !== elementId),
      selectedElementIds: state.selectedElementIds.filter(id => id !== elementId),
      document: {
        ...state.document,
        updatedAt: Date.now(),
      },
    }
  },

  validate(elementId: string): boolean {
    return typeof elementId === 'string' && elementId.length > 0
  },

  canExecute(state: EditorState, elementId: string): boolean {
    return state.elements.some(el => el.id === elementId)
  },
}

// 更新元素命令
export const updateElementCommand: Command<{ id: string; updates: Partial<ElementData> }> = {
  id: 'update-element',
  name: '更新元素',
  description: '更新元素属性',
  category: 'element',

  execute(state: EditorState, { id, updates }): EditorState {
    return {
      ...state,
      elements: state.elements.map(el => (el.id === id ? { ...el, ...updates } : el)),
      document: {
        ...state.document,
        updatedAt: Date.now(),
      },
    }
  },

  validate({ id, updates }): boolean {
    return typeof id === 'string' && id.length > 0 && typeof updates === 'object'
  },

  canExecute(state: EditorState, { id }): boolean {
    return state.elements.some(el => el.id === id)
  },

  // 支持命令合并（用于连续的属性更新）
  merge(prevExecution) {
    const prevPayload = prevExecution.payload as { id: string; updates: Partial<ElementData> }
    return {
      ...prevExecution,
      payload: {
        id: prevPayload.id,
        updates: { ...prevPayload.updates },
      },
    }
  },
}

// 移动元素命令
export const moveElementCommand: Command<{ id: string; x: number; y: number }> = {
  id: 'move-element',
  name: '移动元素',
  description: '移动元素位置',
  category: 'element',

  execute(state: EditorState, { id, x, y }): EditorState {
    return {
      ...state,
      elements: state.elements.map(el =>
        el.id === id
          ? {
              ...el,
              transform: {
                ...el.transform,
                x,
                y,
              },
            }
          : el
      ),
      document: {
        ...state.document,
        updatedAt: Date.now(),
      },
    }
  },

  validate({ id, x, y }): boolean {
    return typeof id === 'string' && typeof x === 'number' && typeof y === 'number'
  },

  canExecute(state: EditorState, { id }): boolean {
    return state.elements.some(el => el.id === id)
  },

  // 移动命令支持合并
  merge(prevExecution) {
    return {
      ...prevExecution,
      description: '移动元素',
    }
  },
}

// 复制元素命令
export const duplicateElementCommand: Command<string> = {
  id: 'duplicate-element',
  name: '复制元素',
  description: '复制指定元素',
  category: 'element',

  execute(state: EditorState, elementId: string): EditorState {
    const element = state.elements.find(el => el.id === elementId)
    if (!element) {
      return state
    }

    const duplicatedElement: ElementData = {
      ...element,
      id: `${element.id}_copy_${Date.now()}`,
      transform: {
        ...element.transform,
        x: (element.transform?.x || 0) + 20,
        y: (element.transform?.y || 0) + 20,
      },
    }

    return {
      ...state,
      elements: [...state.elements, duplicatedElement],
      selectedElementIds: [duplicatedElement.id],
      document: {
        ...state.document,
        updatedAt: Date.now(),
      },
    }
  },

  validate(elementId: string): boolean {
    return typeof elementId === 'string' && elementId.length > 0
  },

  canExecute(state: EditorState, elementId: string): boolean {
    return state.elements.some(el => el.id === elementId)
  },
}

// 导出所有元素命令
export const elementCommands = [
  addElementCommand,
  deleteElementCommand,
  updateElementCommand,
  moveElementCommand,
  duplicateElementCommand,
]
