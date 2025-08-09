/**
 * Store模块统一入口
 */

export * from './types'
export * from './uiState'
export * from './shapesState'
export * from './historyState'
export {
  // 基础状态
  activeTool,
  zoomLevel,
  panPosition,
  canvasSize,
  gridSettings,

  // 计算属性
  zoomPercentage,
  viewportTransform,

  // 操作函数
  setActiveTool,
  setZoom,
  zoomIn,
  zoomOut,
  setPan,
  resetView,
  toggleGrid,
  snapToGrid,
} from './uiState'
export {
  // 基础状态
  elements,
  selectedElementIds,
  layers,

  // 计算属性
  selectedElements,
  selectionInfo,
  elementsStats,

  // 操作函数
  addElement,
  deleteElement,
  updateElement,
  moveElement,
  moveElements,
  duplicateElement,
  selectElement,
  clearSelection,
  getElementBounds,
  getSelectionBounds,
} from './shapesState'

// 历史记录快捷导入
export {
  // 状态
  historyInfo,
  historyList,

  // 操作函数
  undo,
  redo,
  addHistoryItem,
  executeWithHistory,
} from './historyState'
