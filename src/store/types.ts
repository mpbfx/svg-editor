/**
 * 核心类型定义
 */

// SVG属性类型
export type SVGAttributes = {
  x?: number
  y?: number
  width?: number
  height?: number
  cx?: number
  cy?: number
  r?: number
  d?: string
  points?: string
  text?: string
  [key: string]: string | number | undefined
}

// 样式类型
export type CSSStyle = {
  fill?: string
  stroke?: string
  strokeWidth?: number
  opacity?: number
  fillOpacity?: number
  strokeOpacity?: number
  [key: string]: string | number | undefined
}

// 命令负载基础类型
export type CommandPayload = {
  elementId?: string
  layerId?: string
  position?: Point
  size?: Size
  transform?: Transform
  [key: string]: unknown
}

// 基础几何类型
export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface Transform {
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
}

// 元素类型
export type ElementType = 'rectangle' | 'circle' | 'line' | 'text' | 'path' | 'group' | 'image'

export interface ElementData {
  id: string
  type: ElementType
  name?: string
  attrs: SVGAttributes
  style: CSSStyle
  transform?: Transform
  children?: ElementData[]
  parentId?: string
  layerId: string
  locked?: boolean
  visible?: boolean
  metadata?: Record<string, unknown>
}

// 图层数据
export interface LayerData {
  id: string
  name: string
  visible: boolean
  locked: boolean
  opacity: number
  order: number
  children: string[]
}

// 编辑器状态
export interface EditorState {
  // 核心数据
  elements: ElementData[]
  selectedElementIds: string[]
  selectedTool: string

  // 画布设置
  canvasSize: Size
  zoom: number
  pan: Point

  // 图层管理
  layers: LayerData[]

  // 剪贴板
  clipboard: ElementData[]

  // 网格和参考线
  grid: {
    enabled: boolean
    size: number
    color: string
    opacity: number
    snapToGrid: boolean
  }

  guides: Array<{
    id: string
    type: 'horizontal' | 'vertical'
    position: number
    color: string
    visible: boolean
  }>

  // 文档信息
  document: {
    title: string
    createdAt: number
    updatedAt: number
  }
}

// 命令接口
export interface Command<T extends CommandPayload = CommandPayload> {
  id: string
  name: string
  description: string
  category?: string

  // 执行命令
  execute(state: EditorState, payload: T): EditorState

  // 撤销命令（可选）
  undo?(state: EditorState, payload: T, prevState: EditorState): EditorState

  // 验证命令参数
  validate?(payload: T): boolean

  // 检查是否可以执行
  canExecute?(state: EditorState, payload: T): boolean

  // 合并命令（用于优化历史记录）
  merge?(prevExecution: CommandExecution<T>): CommandExecution<T> | null
}

// 命令执行记录
export interface CommandExecution<T extends CommandPayload = CommandPayload> {
  id: string
  commandId: string
  payload: T
  timestamp: number
  prevState: EditorState
  newState: EditorState
  description: string
  merged?: boolean
}

// 状态变化事件
export interface StateChangeEvent {
  type: 'state-changed'
  prevState: EditorState
  newState: EditorState
  command?: CommandExecution
  timestamp: number
}

// Store配置
export interface StoreConfig {
  maxHistorySize?: number
  enableAutoMerge?: boolean
  mergeTimeWindow?: number
  enablePersistence?: boolean
  persistenceKey?: string
}
