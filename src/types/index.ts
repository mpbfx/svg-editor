// 绕过 eslint 的 any 声明检查。后面尽量将 any 替换成更具体的类型

// 布尔运算类型
export type BooleanOpType = 'union' | 'intersect' | 'subtract' | 'xor'

// 图形对象接口
export interface ShapeObject {
  id: string
  type:
    | 'rect'
    | 'circle'
    | 'path'
    | 'polygon'
    | 'line'
    | 'ellipse'
    | 'triangle'
    | 'pentagon'
    | 'hexagon'
    | 'star'
    | 'heart'
    | 'diamond'
    | 'arrow'
  pathData?: string
  x: number
  y: number
  width?: number
  height?: number
  radius?: number
  radiusX?: number
  radiusY?: number
  points?: number[]
  selected: boolean
  rotation?: number
  scaleX?: number
  scaleY?: number
  stroke?: string
  strokeWidth?: number
  fill?: string
  opacity?: number
  visible?: boolean
  locked?: boolean
  // 为后续联调预留的属性
  groupId?: string
  layerId?: string
  zIndex?: number
  metadata?: Record<string, any>
}

// 布尔运算结果
export interface BooleanResult {
  success: boolean
  pathData: string
  error?: string
  resultShape?: ShapeObject
  operationType: BooleanOpType
  inputShapes: ShapeObject[]
  timestamp: number
  // 超时降级相关字段
  timeout?: boolean
  duration?: number
  complexityScore?: number

  cacheHit?: boolean // 新增：缓存命中标志

}

// 选择状态
export interface SelectionState {
  selectedShapes: ShapeObject[]
  isMultiSelect: boolean
  canPerformBooleanOp: boolean
  selectionMode: 'single' | 'multiple' | 'lasso'
}

// Transformer状态
export interface TransformerState {
  isActive: boolean
  selectedNodes: any[]
  transformMode: 'resize' | 'rotate' | 'move' | 'skew'
  enabledAnchors: string[]
  keepRatio: boolean
  boundBoxFunc?: (oldBox: any, newBox: any) => any
}

// 画布状态
export interface CanvasState {
  width: number
  height: number
  zoom: number
  pan: { x: number; y: number }
  grid: {
    enabled: boolean
    size: number
    color: string
  }
  snap: {
    enabled: boolean
    tolerance: number
  }
}

// 工具状态
export interface ToolState {
  currentTool: 'select' | 'boolean' | 'pen' | 'shape' | 'text'
  booleanMode: BooleanOpType | null
  isDrawing: boolean
  isEditing: boolean
}

// 历史记录接口（为Undo/Redo组预留）
export interface HistoryState {
  id: string
  type: 'create' | 'delete' | 'modify' | 'boolean' | 'transform'
  shapes: ShapeObject[]
  timestamp: number
  description: string
  canUndo: boolean
  canRedo: boolean
}

// 全局状态接口（为状态管理组预留）
export interface GlobalState {
  canvas: CanvasState
  tool: ToolState
  selection: SelectionState
  transformer: TransformerState
  history: HistoryState
  // 为其他组预留的接口
  ui: {
    toolbar: {
      visible: boolean
      position: 'top' | 'left' | 'right' | 'bottom'
    }
    propertyPanel: {
      visible: boolean
      position: 'left' | 'right'
    }
    layers: {
      visible: boolean
      position: 'left' | 'right'
    }
  }
  settings: {
    theme: 'light' | 'dark'
    language: 'zh-CN' | 'en-US'
    autoSave: boolean
    snapToGrid: boolean
  }
}

// 事件接口（为组件间通信预留）
export interface CanvasEvent {
  type:
    | 'shape-selected'
    | 'shape-deselected'
    | 'shape-modified'
    | 'boolean-operation'
    | 'tool-changed'
  data: any
  timestamp: number
}

// 导入导出接口（为导入导出组预留）
export interface ExportOptions {
  format: 'svg' | 'png' | 'jpg'
  width?: number
  height?: number
  backgroundColor?: string
  includeMetadata?: boolean
}

export interface ImportOptions {
  format: 'svg' | 'json'
  mergeWithExisting?: boolean
  centerOnCanvas?: boolean
  scaleToFit?: boolean
}
