// 工具栏状态管理 - 与全局状态系统集成
import { useStore } from '@/stores/shapeStore'

export type ToolType =
  | 'move'
  | 'pen'
  | 'shapes'
  | 'rectangle'
  | 'circle'
  | 'triangle'
  | 'line'
  | 'text'
  | null

// 工具类型映射到全局状态工具类型
const mapToolType = (tool: ToolType): 'select' | 'rect' | 'circle' | 'line' | 'pen' => {
  switch (tool) {
    case 'move':
      return 'select'
    case 'shapes':
    case 'rectangle':
      return 'rect'
    case 'circle':
      return 'circle'
    case 'triangle':
    case 'line':
      return 'line'
    case 'pen':
      return 'pen'
    case 'text':
      return 'line' // 临时映射，后续可扩展
    default:
      return 'select'
  }
}

class ToolbarState {
  private activeTool: ToolType = null
  private listeners: Set<(tool: ToolType) => void> = new Set()
  private store = useStore()

  constructor() {
    // 初始化时设置默认工具
    this.setActiveTool('move')
  }

  setActiveTool(tool: ToolType) {
    if (this.activeTool !== tool) {
      this.activeTool = tool

      // 同步到全局状态
      if (tool) {
        this.store.setTool(mapToolType(tool))
      }

      this.notifyListeners()
    }
  }

  getActiveTool(): ToolType {
    return this.activeTool
  }

  subscribe(listener: (tool: ToolType) => void) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notifyListeners() {
    this.listeners.forEach(listener => listener(this.activeTool))

    // 触发全局事件，供Canvas等组件监听
    const event = new CustomEvent('tool-changed', {
      detail: { tool: this.activeTool },
    })
    document.dispatchEvent(event)
  }

  // 获取全局状态的引用
  getGlobalStore() {
    return this.store
  }
}

export const toolbarState = new ToolbarState()
