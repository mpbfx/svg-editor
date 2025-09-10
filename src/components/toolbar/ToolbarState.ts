// 工具栏状态管理 - 与全局状态系统集成
import type { ToolType } from '@/store/types'

import { setActiveTool as setGlobalActiveTool, activeTool as globalActiveTool } from '@/store'

export type { ToolType } from '@/store/types'

// 工具栏本地工具类型（兼容旧版本）
export type LocalToolType =
  | 'move'
  | 'hand'
  | 'canvas-pan'
  | 'pen'
  | 'shapes'
  | 'rectangle'
  | 'circle'
  | 'triangle'
  | 'line'
  | 'text'
  | 'offset'
  | 'brush' // <-- Add brush here
  | null

/** 本地 -> 全局 */
const mapLocalToGlobal = (tool: LocalToolType): ToolType => {
  switch (tool) {
    case 'move':
      return 'select'
    case 'hand':
      return 'select' // 手动工具映射为选择工具
    case 'canvas-pan':
      return 'select' // 移动画布工具映射为选择工具
    case 'shapes':
    case 'rectangle':
      return 'rectangle'
    case 'circle':
      return 'circle'
    case 'triangle':
      return 'triangle'
    case 'line':
      return 'line'
    case 'pen':
      return 'pen'
    case 'text':
      return 'text'
    case 'brush': // <-- Add brush case
      return 'brush'
    case 'offset':
      // 偏移工具依赖选择态
      return 'select'
    case null:
    default:
      // 无激活，则回退为全局的“select”态（画布空闲/选择态）
      return 'select'
  }
}

/** 全局 -> 本地（用于初始化/外部切换时的回显） */
const mapGlobalToLocal = (tool: ToolType): LocalToolType => {
  switch (tool) {
    case 'select':
      // 这里选择返回 null，让 UI 不高亮任何一个；如果你想默认高亮移动，可返回 'move'
      return null
    case 'rectangle':
      // 当全局为矩形，我们回显为 shapes 子项中的 rectangle
      return 'rectangle'
    case 'circle':
      return 'circle'
    case 'triangle':
      return 'triangle'
    case 'line':
      return 'line'
    case 'pen':
      return 'pen'
    case 'text':
      return 'text'
    default:
      return null
  }
}

class ToolbarState {
  private currentTool: LocalToolType = null
  private listeners: Set<(tool: LocalToolType) => void> = new Set()

  constructor() {
    //  初始化：从全局读取，避免一上来就强行设 'move' 导致“多选中”
    const g = globalActiveTool?.value as ToolType | undefined
    this.currentTool = g ? mapGlobalToLocal(g) : null
    // 不在构造器里 notify，避免在应用挂载早期触发多余渲染
  }

  /** 设置本地与全局的当前工具（允许 null） */
  setActiveTool(tool: LocalToolType) {
    if (this.currentTool === tool) {
      // 即使没变也广播一次给监听者，有些 UI 需要依赖这次通知刷新（比如关闭下拉等）
      this.notifyListeners(tool, /*force*/ true)
      return
    }

    this.currentTool = tool

    // 无论是否为 null，都同步到全局（null 映射为 'select'）
    const globalTool = mapLocalToGlobal(tool)
    setGlobalActiveTool(globalTool)

    this.notifyListeners(tool)
  }

  /** 清空激活工具（回到默认/选择态） */
  clearActiveTool() {
    this.setActiveTool(null)
  }

  /** 仅用于外部（全局）主动切换时同步回显（可按需使用） */
  syncFromGlobal(tool: ToolType) {
    const local = mapGlobalToLocal(tool)
    if (local !== this.currentTool) {
      this.currentTool = local
      this.notifyListeners(local)
    }
  }

  getActiveTool(): LocalToolType {
    return this.currentTool
  }

  /** 返回全局的原生工具类型（只读） */
  getGlobalActiveTool(): ToolType {
    return (globalActiveTool?.value as ToolType) ?? 'select'
  }

  subscribe(listener: (tool: LocalToolType) => void) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notifyListeners(tool: LocalToolType, force = false) {
    // 通知内部订阅者
    this.listeners.forEach(fn => fn(tool))

    // 触发全局事件，供 Canvas/Toolbar 等无 store 依赖的旧组件监听
    // 允许 detail.tool 为 null；开启冒泡，便于外层容器捕获
    const event = new CustomEvent('tool-changed', {
      detail: { tool },
      bubbles: true,
    })
    document.dispatchEvent(event)
  }
}

export const toolbarState = new ToolbarState()
