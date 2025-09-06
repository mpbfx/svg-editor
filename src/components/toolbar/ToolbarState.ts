// 工具栏状态管理 - 与全局状态系统集成
import { setActiveTool, activeTool } from '@/store'
import { ToolType } from '@/store/types'

export type { ToolType } from '@/store/types'

// 工具栏本地工具类型（兼容旧版本）
export type LocalToolType =
  | 'move'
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

// 本地工具类型映射到全局状态工具类型
const mapLocalToolType = (tool: LocalToolType): ToolType => {
  switch (tool) {
    case 'move':
      return 'select'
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
      return 'select' // 偏移工具映射为选择工具，因为需要先选中图形
    default:
      return 'select'
  }
}

class ToolbarState {
  private currentTool: LocalToolType = null
  private listeners: Set<(tool: LocalToolType) => void> = new Set()

  constructor() {
    // 初始化时设置默认工具
    this.setActiveTool('move')
  }

  setActiveTool(tool: LocalToolType) {
    if (this.currentTool !== tool) {
      this.currentTool = tool

      // 同步到全局状态
      if (tool) {
        setActiveTool(mapLocalToolType(tool))
      }

      this.notifyListeners()
    }
  }

  getActiveTool(): LocalToolType {
    return this.currentTool
  }

  subscribe(listener: (tool: LocalToolType) => void) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notifyListeners() {
    this.listeners.forEach(listener => listener(this.currentTool))

    // 触发全局事件，供Canvas等组件监听
    const event = new CustomEvent('tool-changed', {
      detail: { tool: this.currentTool },
    })
    document.dispatchEvent(event)
  }

  // 获取全局状态的当前工具
  getGlobalActiveTool(): ToolType {
    return activeTool.value
  }
}

export const toolbarState = new ToolbarState()
