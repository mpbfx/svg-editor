// ========================================
// Store 统一出口
// ========================================

// 1. 导出规范示例模块
export * from './uiState'

// 2. 布尔运算状态管理模块
export * from './booleanState'

// 3. 业务组实现的其他模块
export * from './shapesState' // 图形状态管理
export * from './historyState' // 历史记录管理
export * from './penState' // 钢笔工具状态
export * from './panelState' // 面板状态管理
// export * from './panelState'       // 面板状态管理
// export * from './toolState'        // 工具状态管理
// export * from './canvasState'      // 画布状态管理

// 4. 初始化函数示例
import { effect } from 'omi'

import { loadBooleanHistoryFromStorage } from './booleanState'
import { zoomLevel } from './uiState'

export const initializeStore = () => {
  // 示例：从 localStorage 恢复用户偏好的缩放级别
  const savedZoom = localStorage.getItem('user-preferred-zoom')
  if (savedZoom) {
    zoomLevel.value = Number(savedZoom)
  }

  // 示例：监听缩放级别变化并保存到 localStorage
  effect(() => {
    localStorage.setItem('user-preferred-zoom', String(zoomLevel.value))
  })

  // 加载布尔运算历史记录
  loadBooleanHistoryFromStorage()

  console.log('Store initialized successfully')
}

// 5. 重置函数示例
export const resetStore = () => {
  // 示例：重置所有状态到初始值
  zoomLevel.value = 1
  console.log('Store reset completed')
}

// ========================================
// 使用说明：
// 1. 通过统一出口导入所有状态
// 2. 在应用启动时调用 initializeStore()
// 3. 根据需要调用 resetStore()
// 4. 业务组实现其他模块后取消注释
// ========================================
