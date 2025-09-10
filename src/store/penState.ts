import { signal, computed } from 'omi'

import type {
  PathPoint,
  CompletedPath,
  ToolMode,
  EditSubMode,
  DragState,
  HoverPreviewPoint,
  HoveredPathIndex,
  DashPreset,
  HandlesSymmetryMode,
} from '@/components/toolbar/PenTool/Pen/types'

export const penPathPoints = signal<PathPoint[]>([])
export const penCompletedPaths = signal<CompletedPath[]>([])
export const penMode = signal<ToolMode>('create')
export const penEditSubMode = signal<EditSubMode>('normal')
export const penSelectedPointIndex = signal<number | null>(null)
export const penDragState = signal<DragState>({ mode: 'none' })
export const penIsDrawing = signal<boolean>(false)
export const penPathClosed = signal<boolean>(false)
export const penPreviewPoint = signal<{ x: number; y: number } | null>(null)

export const penHandlesSymmetryMode = signal<HandlesSymmetryMode>('independent')
export const penHoveredPathIndex = signal<HoveredPathIndex | null>(null)
export const penHoverPreviewPoint = signal<HoverPreviewPoint | null>(null)

export const penStrokeWidth = signal<number>(1)
export const penDashPreset = signal<DashPreset>('solid')

// 默认样式（用于创建模式作为全局默认，不应被编辑模式改写）
export const penDefaultStrokeWidth = signal<number>(1)
export const penDefaultDashPreset = signal<DashPreset>('solid')

export const penDashArray = computed<number[]>(() => {
  switch (penDashPreset.value) {
    case 'dashed':
      return [8, 4]
    case 'dotted':
      return [2, 4]
    default:
      return []
  }
})

// 多选：锚点与控制柄
export const penSelectedAnchors = signal<number[]>([])
export const penSelectedHandles = signal<{ index: number; controlType: 'cp1' | 'cp2' }[]>([])

let currentPenInstance: any | null = null
export const setPenToolInstance = (inst: any | null) => {
  currentPenInstance = inst
}

export const setPenStrokeWidth = (width: number | string) => {
  const numeric = typeof width === 'string' ? Number(width) : width
  const clamped = Math.max(1, Math.min(24, Math.floor(Number(numeric) || 1)))
  // 优先让当前 Pen 实例处理（根据模式决定是否写默认值）
  if (currentPenInstance?.setStrokeWidth) {
    currentPenInstance.setStrokeWidth(clamped)
  } else {
    // 没有实例时，直接更新当前值与默认值
    penStrokeWidth.value = clamped
    penDefaultStrokeWidth.value = clamped
  }
}

export const setPenDashPreset = (preset: DashPreset | string) => {
  const v = preset as DashPreset
  if (v === 'solid' || v === 'dashed' || v === 'dotted') {
    if (currentPenInstance?.setDashPreset) {
      currentPenInstance.setDashPreset(v)
    } else {
      penDashPreset.value = v
      penDefaultDashPreset.value = v
    }
  }
}

export const setPenHandlesSymmetryMode = (mode: HandlesSymmetryMode | string) => {
  const v = mode as HandlesSymmetryMode
  if (v === 'full' || v === 'angle' || v === 'length' || v === 'independent') {
    penHandlesSymmetryMode.value = v
  }
}

// 优先设置选中点/指定点的对称模式；如果外部未选中点，请调用 setPenHandlesSymmetryMode 以更新全局默认
export const penSetPointHandlesSymmetryMode = (
  mode: HandlesSymmetryMode | string,
  pointIndex?: number
) => {
  const v = mode as HandlesSymmetryMode
  if (v === 'full' || v === 'angle' || v === 'length' || v === 'independent') {
    currentPenInstance?.setPointHandlesSymmetryMode?.(v, pointIndex)
  }
}

export const penNewPath = () => currentPenInstance?.newPath?.()
export const penToggleMode = () => currentPenInstance?.toggleMode?.()
export const penToggleEditSubMode = () => {
  if (penEditSubMode.value === 'normal') {
    penEditSubMode.value = 'add-point'
  } else {
    penEditSubMode.value = 'normal'
  }
  // 触发光标更新
  currentPenInstance?.updateCursorForEditSubMode?.()
}

export const penSetEditSubMode = (mode: EditSubMode) => {
  penEditSubMode.value = mode
  // 触发光标更新
  currentPenInstance?.updateCursorForEditSubMode?.()
}
export const penDeleteSelectedNode = () => currentPenInstance?.deleteSelectedNode?.()
export const penTogglePointType = (index?: number) =>
  currentPenInstance?.togglePointType?.(
    typeof index === 'number' ? index : currentPenInstance?.selectedPointIndex?.value
  )
export const penCloseOpenPath = () => currentPenInstance?.closeOpenPath?.()
export const penClearPath = () => currentPenInstance?.clearPath?.()

// 载入外部节点数据进入编辑模式
export const penLoadForEditing = (points: PathPoint[], closed: boolean) =>
  currentPenInstance?.loadForEditing?.(points, closed)

// 通过节点ID触发进入编辑模式（供 Canvas/Path 双击调用）
export const penStartEditFromNodeById = (nodeId: string) => {
  // 如果PenTool实例存在但layer还没有初始化，延迟执行
  if (currentPenInstance && !(currentPenInstance as any).layer) {
    // 最多等待500ms，每50ms检查一次
    let attempts = 0
    const maxAttempts = 10
    const checkAndExecute = () => {
      const hasLayer = !!(currentPenInstance as any)?.layer

      if (hasLayer) {
        currentPenInstance?.startEditFromNodeById?.(nodeId)
      } else if (attempts < maxAttempts) {
        attempts++
        setTimeout(checkAndExecute, 50)
      }
    }
    setTimeout(checkAndExecute, 50)
  } else if (currentPenInstance) {
    currentPenInstance?.startEditFromNodeById?.(nodeId)
  }
}
