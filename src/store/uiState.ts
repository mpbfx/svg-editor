import { signal, computed } from 'omi'

// ========================================
// 状态管理规范示例 - UI状态模块
// ========================================

// 1. 使用 signal() 创建独立的、响应式的状态单元
export const activeTool = signal<string>('select')

// 画布缩放级别，以数字表示（例如 1 代表 100%）
export const zoomLevel = signal(1)

// 控制路径简化功能是否开启，默认为 true
export const isSimplificationEnabled = signal(true)

// 控制简化的容差值，值越大，简化程度越高，默认为 5（更明显的简化效果）
export const simplificationTolerance = signal(5)

// 2. 使用 computed() 基于其他signal创建派生状态 (计算属性)
// 根据 zoomLevel 派生出用于UI展示的百分比字符串
export const zoomPercentage = computed(() => {
  return `${Math.round(zoomLevel.value * 100)}%`
})

// 3. 基础操作函数
export const setActiveTool = (toolName: string) => {
  activeTool.value = toolName
}

export const setZoom = (level: number) => {
  // 可以在Action中封装业务逻辑，如边界保护
  const clampedLevel = Math.max(0.1, Math.min(level, 16)) // 限制在10%到1600%
  zoomLevel.value = clampedLevel
}

// 4. 复合操作函数 (可以调用其他Action)
export const zoomIn = () => {
  setZoom(zoomLevel.value + 0.25)
}

export const zoomOut = () => {
  setZoom(zoomLevel.value - 0.25)
}

// ========================================
// 规范要点：
// 1. 使用 signal() 创建响应式状态
// 2. 使用 computed() 创建派生状态
// 3. 通过 .value 访问和修改状态
// 4. 封装操作函数，包含业务逻辑
// 5. 提供复合操作函数
// ========================================
