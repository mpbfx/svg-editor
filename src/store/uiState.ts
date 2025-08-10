/**
 * UI状态管理
 */

import { signal, computed } from 'omi'

import { Point, Size, ToolType } from './types'

// 当前选择的工具
export const activeTool = signal<ToolType>('select')

// 画布缩放级别（1 = 100%）
export const zoomLevel = signal<number>(1)

// 画布平移位置
export const panPosition = signal<Point>({ x: 0, y: 0 })

// 画布尺寸
export const canvasSize = signal<Size>({ width: 800, height: 600 })

// 侧边栏状态
export const leftSidebarVisible = signal<boolean>(true)
export const rightSidebarVisible = signal<boolean>(true)

// 工具栏状态
export const toolbarVisible = signal<boolean>(true)

// 状态栏显示
export const statusBarVisible = signal<boolean>(true)

// 当前主题
export const currentTheme = signal<'light' | 'dark'>('light')

// 网格设置
export const gridSettings = signal<{
  enabled: boolean
  size: number
  color: string
  opacity: number
  snapToGrid: boolean
}>({
  enabled: false,
  size: 20,
  color: '#e0e0e0',
  opacity: 0.5,
  snapToGrid: false,
})

// 缩放百分比字符串（用于UI显示）
export const zoomPercentage = computed(() => {
  return `${Math.round(zoomLevel.value * 100)}%`
})

// 画布中心点
export const canvasCenter = computed(() => {
  return {
    x: canvasSize.value.width / 2,
    y: canvasSize.value.height / 2,
  }
})

// 视口变换矩阵（用于坐标转换）
export const viewportTransform = computed(() => {
  const zoom = zoomLevel.value
  const pan = panPosition.value
  return {
    scale: zoom,
    translateX: pan.x,
    translateY: pan.y,
  }
})

// 是否处于全屏模式
export const isFullscreen = computed(() => {
  return !leftSidebarVisible.value && !rightSidebarVisible.value && !toolbarVisible.value
})

// 工具选择
export const setActiveTool = (toolName: ToolType) => {
  activeTool.value = toolName
}

// 缩放控制
export const setZoom = (level: number) => {
  // 限制缩放范围：10% - 1600%
  const clampedLevel = Math.max(0.1, Math.min(level, 16))
  zoomLevel.value = clampedLevel
}

export const zoomIn = () => {
  setZoom(zoomLevel.value * 1.25)
}

export const zoomOut = () => {
  setZoom(zoomLevel.value / 1.25)
}

export const zoomToFit = () => {
  // 这里需要根据实际内容计算合适的缩放级别
  // 暂时设置为100%
  setZoom(1)
}

export const zoomToActualSize = () => {
  setZoom(1)
}

// 平移控制
export const setPan = (position: Point) => {
  panPosition.value = { ...position }
}

export const panBy = (deltaX: number, deltaY: number) => {
  const current = panPosition.value
  setPan({
    x: current.x + deltaX,
    y: current.y + deltaY,
  })
}

export const resetView = () => {
  setZoom(1)
  setPan({ x: 0, y: 0 })
}

// 画布尺寸控制
export const setCanvasSize = (size: Size) => {
  canvasSize.value = { ...size }
}

// 侧边栏控制
export const toggleLeftSidebar = () => {
  leftSidebarVisible.value = !leftSidebarVisible.value
}

export const toggleRightSidebar = () => {
  rightSidebarVisible.value = !rightSidebarVisible.value
}

export const setLeftSidebarVisible = (visible: boolean) => {
  leftSidebarVisible.value = visible
}

export const setRightSidebarVisible = (visible: boolean) => {
  rightSidebarVisible.value = visible
}

// 工具栏控制
export const toggleToolbar = () => {
  toolbarVisible.value = !toolbarVisible.value
}

export const setToolbarVisible = (visible: boolean) => {
  toolbarVisible.value = visible
}

// 状态栏控制
export const toggleStatusBar = () => {
  statusBarVisible.value = !statusBarVisible.value
}

export const setStatusBarVisible = (visible: boolean) => {
  statusBarVisible.value = visible
}

// 主题切换
export const setTheme = (theme: 'light' | 'dark') => {
  currentTheme.value = theme
}

export const toggleTheme = () => {
  setTheme(currentTheme.value === 'light' ? 'dark' : 'light')
}

// 全屏模式
export const enterFullscreen = () => {
  setLeftSidebarVisible(false)
  setRightSidebarVisible(false)
  setToolbarVisible(false)
}

export const exitFullscreen = () => {
  setLeftSidebarVisible(true)
  setRightSidebarVisible(true)
  setToolbarVisible(true)
}

export const toggleFullscreen = () => {
  if (isFullscreen.value) {
    exitFullscreen()
  } else {
    enterFullscreen()
  }
}

// 网格控制
export const toggleGrid = () => {
  gridSettings.value = {
    ...gridSettings.value,
    enabled: !gridSettings.value.enabled,
  }
}

export const setGridSize = (size: number) => {
  gridSettings.value = {
    ...gridSettings.value,
    size: Math.max(1, size),
  }
}

export const toggleSnapToGrid = () => {
  gridSettings.value = {
    ...gridSettings.value,
    snapToGrid: !gridSettings.value.snapToGrid,
  }
}

// 屏幕坐标转画布坐标
export const screenToCanvas = (screenPoint: Point): Point => {
  const transform = viewportTransform.value
  return {
    x: (screenPoint.x - transform.translateX) / transform.scale,
    y: (screenPoint.y - transform.translateY) / transform.scale,
  }
}

// 画布坐标转屏幕坐标
export const canvasToScreen = (canvasPoint: Point): Point => {
  const transform = viewportTransform.value
  return {
    x: canvasPoint.x * transform.scale + transform.translateX,
    y: canvasPoint.y * transform.scale + transform.translateY,
  }
}

// 网格吸附
export const snapToGrid = (point: Point): Point => {
  if (!gridSettings.value.snapToGrid) {
    return point
  }

  const gridSize = gridSettings.value.size
  return {
    x: Math.round(point.x / gridSize) * gridSize,
    y: Math.round(point.y / gridSize) * gridSize,
  }
}
