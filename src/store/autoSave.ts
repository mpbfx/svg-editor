/**
 * 自动保存机制
 * 监听画布状态变化并自动保存到当前页面
 */

import { effect } from 'omi'

import { booleanResults, isUndoRedoing } from './historyState'
import { autoSaveCurrentPage } from './pageManager'
import { elements, selectedElementIds, layers } from './shapesState'

// 防抖延迟
let saveTimeout: NodeJS.Timeout | null = null

// 自动保存函数（带防抖）
const debouncedAutoSave = () => {
  if (saveTimeout) {
    clearTimeout(saveTimeout)
  }

  saveTimeout = setTimeout(() => {
    // 如果正在执行undo/redo操作，不触发自动保存
    if (!isUndoRedoing.value) {
      autoSaveCurrentPage()
    }
  }, 500) // 500ms防抖
}

// 监听elements变化
effect(() => {
  elements.value // 触发依赖收集
  debouncedAutoSave()
})

// 监听selectedElementIds变化
effect(() => {
  selectedElementIds.value // 触发依赖收集
  debouncedAutoSave()
})

// 监听layers变化
effect(() => {
  layers.value // 触发依赖收集
  debouncedAutoSave()
})

// 监听booleanResults变化
effect(() => {
  booleanResults.value // 触发依赖收集
  debouncedAutoSave()
})

export const initAutoSave = () => {
  console.log('自动保存系统已启动')
}
