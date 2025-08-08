/**
 * 画布操作相关命令
 */

import { Command, EditorState, Point, Size } from '../types'

// 设置缩放命令
export const setZoomCommand: Command<number> = {
  id: 'set-zoom',
  name: '设置缩放',
  description: '设置画布缩放级别',
  category: 'canvas',

  execute(state: EditorState, zoom: number): EditorState {
    return {
      ...state,
      zoom: Math.max(0.1, Math.min(10, zoom)),
    }
  },

  validate(zoom: number): boolean {
    return typeof zoom === 'number' && zoom > 0
  },

  // 缩放命令支持合并
  merge(prevExecution) {
    return {
      ...prevExecution,
      description: '调整缩放',
    }
  },
}

// 设置平移命令
export const setPanCommand: Command<Point> = {
  id: 'set-pan',
  name: '设置平移',
  description: '设置画布平移位置',
  category: 'canvas',

  execute(state: EditorState, pan: Point): EditorState {
    return {
      ...state,
      pan: { ...pan },
    }
  },

  validate(pan: Point): boolean {
    return typeof pan === 'object' && typeof pan.x === 'number' && typeof pan.y === 'number'
  },

  // 平移命令支持合并
  merge(prevExecution) {
    return {
      ...prevExecution,
      description: '调整视图位置',
    }
  },
}

// 设置画布尺寸命令
export const setCanvasSizeCommand: Command<Size> = {
  id: 'set-canvas-size',
  name: '设置画布尺寸',
  description: '设置画布的宽度和高度',
  category: 'canvas',

  execute(state: EditorState, size: Size): EditorState {
    return {
      ...state,
      canvasSize: { ...size },
      document: {
        ...state.document,
        updatedAt: Date.now(),
      },
    }
  },

  validate(size: Size): boolean {
    return (
      typeof size === 'object' &&
      typeof size.width === 'number' &&
      typeof size.height === 'number' &&
      size.width > 0 &&
      size.height > 0
    )
  },
}

// 重置视图命令
export const resetViewCommand: Command<void> = {
  id: 'reset-view',
  name: '重置视图',
  description: '重置缩放和平移到默认状态',
  category: 'canvas',

  execute(state: EditorState): EditorState {
    return {
      ...state,
      zoom: 1,
      pan: { x: 0, y: 0 },
    }
  },
}

// 适应画布命令
export const fitToCanvasCommand: Command<void> = {
  id: 'fit-to-canvas',
  name: '适应画布',
  description: '调整视图以适应画布内容',
  category: 'canvas',

  execute(state: EditorState): EditorState {
    if (state.elements.length === 0) {
      return state
    }

    // 计算所有元素的边界框
    let minX = Infinity,
      minY = Infinity
    let maxX = -Infinity,
      maxY = -Infinity

    state.elements.forEach(element => {
      const x = element.transform?.x || 0
      const y = element.transform?.y || 0
      const width = element.attrs.width || 100
      const height = element.attrs.height || 100

      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x + width)
      maxY = Math.max(maxY, y + height)
    })

    const contentWidth = maxX - minX
    const contentHeight = maxY - minY
    const contentCenterX = (minX + maxX) / 2
    const contentCenterY = (minY + maxY) / 2

    // 计算合适的缩放级别
    const canvasWidth = state.canvasSize.width
    const canvasHeight = state.canvasSize.height
    const scaleX = canvasWidth / contentWidth
    const scaleY = canvasHeight / contentHeight
    const scale = Math.min(scaleX, scaleY, 1) * 0.9 // 留一些边距

    return {
      ...state,
      zoom: scale,
      pan: {
        x: canvasWidth / 2 - contentCenterX * scale,
        y: canvasHeight / 2 - contentCenterY * scale,
      },
    }
  },

  canExecute(state: EditorState): boolean {
    return state.elements.length > 0
  },
}

// 切换网格命令
export const toggleGridCommand: Command<void> = {
  id: 'toggle-grid',
  name: '切换网格',
  description: '显示或隐藏网格',
  category: 'canvas',

  execute(state: EditorState): EditorState {
    return {
      ...state,
      grid: {
        ...state.grid,
        enabled: !state.grid.enabled,
      },
    }
  },
}

// 设置网格大小命令
export const setGridSizeCommand: Command<number> = {
  id: 'set-grid-size',
  name: '设置网格大小',
  description: '设置网格的大小',
  category: 'canvas',

  execute(state: EditorState, size: number): EditorState {
    return {
      ...state,
      grid: {
        ...state.grid,
        size: Math.max(1, size),
      },
    }
  },

  validate(size: number): boolean {
    return typeof size === 'number' && size > 0
  },
}

// 切换网格吸附命令
export const toggleSnapToGridCommand: Command<void> = {
  id: 'toggle-snap-to-grid',
  name: '切换网格吸附',
  description: '启用或禁用网格吸附',
  category: 'canvas',

  execute(state: EditorState): EditorState {
    return {
      ...state,
      grid: {
        ...state.grid,
        snapToGrid: !state.grid.snapToGrid,
      },
    }
  },
}

// 导出所有画布命令
export const canvasCommands = [
  setZoomCommand,
  setPanCommand,
  setCanvasSizeCommand,
  resetViewCommand,
  fitToCanvasCommand,
  toggleGridCommand,
  setGridSizeCommand,
  toggleSnapToGridCommand,
]
