// stores/shapeStore.ts
// 全局状态管理 - 遵循统一规范

interface Shape {
  id: string
  type: 'rect' | 'circle' | 'line' | 'path'
  attrs: {
    x: number
    y: number
    width?: number
    height?: number
    radius?: number
    points?: number[] // 折线
    d?: string // path
    [key: string]: string | number | number[] | undefined
  }
}

interface StoreState {
  shapes: Shape[]
  selectedId: string | null
  tool: 'select' | 'rect' | 'circle' | 'line' | 'pen'
  history: Shape[][] // undo/redo 用
  redoStack: Shape[][]
}

class ShapeStore {
  private state: StoreState = {
    shapes: [],
    selectedId: null,
    tool: 'select',
    history: [],
    redoStack: [],
  }

  private listeners: Set<(state: StoreState) => void> = new Set()

  // 获取当前状态
  getState(): StoreState {
    return { ...this.state }
  }

  // 订阅状态变化
  subscribe(listener: (state: StoreState) => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  // 通知所有监听器
  private notifyListeners() {
    this.listeners.forEach(listener => listener(this.getState()))
  }

  // 保存历史记录
  private saveToHistory() {
    this.state.history.push([...this.state.shapes])
    this.state.redoStack = [] // 清空重做栈

    // 限制历史记录数量
    if (this.state.history.length > 50) {
      this.state.history.shift()
    }
  }

  // 设置工具
  setTool(tool: StoreState['tool']) {
    this.state.tool = tool
    this.notifyListeners()
  }

  // 添加形状
  addShape(shape: Shape) {
    this.saveToHistory()
    this.state.shapes.push(shape)
    this.state.selectedId = shape.id
    this.notifyListeners()
  }

  // 更新形状
  updateShape(id: string, newAttrs: Partial<Shape['attrs']>) {
    const shapeIndex = this.state.shapes.findIndex(shape => shape.id === id)
    if (shapeIndex !== -1) {
      this.saveToHistory()
      this.state.shapes[shapeIndex].attrs = {
        ...this.state.shapes[shapeIndex].attrs,
        ...newAttrs,
      }
      this.notifyListeners()
    }
  }

  // 删除形状
  deleteShape(id: string) {
    this.saveToHistory()
    this.state.shapes = this.state.shapes.filter(shape => shape.id !== id)
    if (this.state.selectedId === id) {
      this.state.selectedId = null
    }
    this.notifyListeners()
  }

  // 选择形状
  selectShape(id: string | null) {
    this.state.selectedId = id
    this.notifyListeners()
  }

  // 撤销
  undo() {
    if (this.state.history.length > 0) {
      this.state.redoStack.push([...this.state.shapes])
      this.state.shapes = this.state.history.pop()!
      this.notifyListeners()
    }
  }

  // 重做
  redo() {
    if (this.state.redoStack.length > 0) {
      this.state.history.push([...this.state.shapes])
      this.state.shapes = this.state.redoStack.pop()!
      this.notifyListeners()
    }
  }

  // 清空所有形状
  clearShapes() {
    this.saveToHistory()
    this.state.shapes = []
    this.state.selectedId = null
    this.notifyListeners()
  }

  // 获取选中的形状
  getSelectedShape(): Shape | null {
    if (!this.state.selectedId) return null
    return this.state.shapes.find(shape => shape.id === this.state.selectedId) || null
  }

  // 生成唯一ID
  generateId(): string {
    return `shape_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  }
}

// 创建全局实例
const shapeStore = new ShapeStore()

// 导出 useStore hook
export const useStore = () => {
  const state = shapeStore.getState()

  return {
    // 状态
    shapes: state.shapes,
    selectedId: state.selectedId,
    tool: state.tool,
    history: state.history,
    redoStack: state.redoStack,

    // 方法
    setTool: (tool: StoreState['tool']) => shapeStore.setTool(tool),
    addShape: (shape: Shape) => shapeStore.addShape(shape),
    updateShape: (id: string, newAttrs: Partial<Shape['attrs']>) =>
      shapeStore.updateShape(id, newAttrs),
    deleteShape: (id: string) => shapeStore.deleteShape(id),
    selectShape: (id: string | null) => shapeStore.selectShape(id),
    undo: () => shapeStore.undo(),
    redo: () => shapeStore.redo(),
    clearShapes: () => shapeStore.clearShapes(),
    getSelectedShape: () => shapeStore.getSelectedShape(),
    generateId: () => shapeStore.generateId(),

    // 订阅状态变化
    subscribe: (listener: (state: StoreState) => void) => shapeStore.subscribe(listener),
  }
}

// 导出类型
export type { Shape, StoreState }
export { shapeStore }
