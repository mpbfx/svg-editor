import { ShapeObject, SelectionState } from '../types'

export class SelectionManager {
  private selectedShapes: ShapeObject[] = []
  private listeners: Array<() => void> = []

  // 添加状态变化监听器
  addListener(listener: () => void) {
    this.listeners.push(listener)
  }

  // 移除监听器
  removeListener(listener: () => void) {
    const index = this.listeners.indexOf(listener)
    if (index > -1) {
      this.listeners.splice(index, 1)
    }
  }

  // 通知所有监听器
  private notifyListeners() {

    this.listeners.forEach(listener => listener());

    // Dispatch a global event for other components to listen to
    const event = new CustomEvent('selection-changed', {
      detail: {
        selectedShapes: this.getState().selectedShapes,
        selectedShapeCount: this.getState().selectionCount,
      },
    });
    document.dispatchEvent(event);

  }

  // 选择单个图形
  selectShape(shape: ShapeObject) {
    const exists = this.selectedShapes.find(s => s.id === shape.id)
    if (!exists) {
      this.selectedShapes.push({ ...shape, selected: true })
      this.notifyListeners()
    }
  }

  // 取消选择单个图形
  deselectShape(shapeId: string) {
    this.selectedShapes = this.selectedShapes.filter(s => s.id !== shapeId)
    this.notifyListeners()
  }

  // 清除所有选择
  clearSelection() {
    this.selectedShapes = []
    this.notifyListeners()
  }

  // 切换选择状态
  toggleShapeSelection(shape: ShapeObject) {
    const exists = this.selectedShapes.find(s => s.id === shape.id)
    if (exists) {
      this.selectedShapes = this.selectedShapes.filter(s => s.id !== shape.id)
    } else {
      this.selectedShapes.push({ ...shape, selected: true })
    }
    this.notifyListeners()
  }

  // 多选图形
  selectMultipleShapes(shapes: ShapeObject[]) {
    this.selectedShapes = shapes.map(shape => ({ ...shape, selected: true }))
    this.notifyListeners()
  }

  // 检查图形是否被选中
  isShapeSelected(shapeId: string): boolean {
    return this.selectedShapes.some(shape => shape.id === shapeId)
  }

  // 获取选择状态
  getSelectionState(): SelectionState {
    return {
      selectedShapes: [...this.selectedShapes],
      isMultiSelect: this.selectedShapes.length > 1,
      canPerformBooleanOp: this.selectedShapes.length === 2,
    }
  }

  // 更新选中图形的属性
  updateSelectedShape(shapeId: string, updates: Partial<ShapeObject>) {
    this.selectedShapes = this.selectedShapes.map(shape =>
      shape.id === shapeId ? { ...shape, ...updates } : shape
    )
    this.notifyListeners()
  }

  // 获取状态
  getState() {
    return {
      selectedShapes: this.selectedShapes,
      isMultiSelect: this.selectedShapes.length > 1,
      canPerformBooleanOp: this.selectedShapes.length === 2,
      selectionCount: this.selectedShapes.length,
      hasSelection: this.selectedShapes.length > 0,
    }
  }
}

// 创建全局实例
export const selectionManager = new SelectionManager()
