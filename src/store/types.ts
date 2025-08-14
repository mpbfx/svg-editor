/**
 * 核心类型定义
 */
export interface BBox {
  width: number
  height: number
}

export interface EllipseR {
  rx: number
  ry: number
}
export interface ElementMetadata {
  bbox?: BBox
  ellipseR?: EllipseR
  [key: string]: unknown // 允许将来扩展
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
  offset?: number
}

// 元素类型
export type ElementType = 'rectangle' | 'circle' | 'line' | 'text' | 'path' | 'group' | 'image'
export type Primitive = string | number | boolean
export type AttrValue = Primitive | Primitive[] // 允许数组（如 points:number[]）
export type StyleValue = Primitive // 样式依然是标量
export interface ElementData {
  id: string
  type: ElementType
  name?: string
  attrs: Record<string, AttrValue>
  style: Record<string, StyleValue>
  transform: Transform
  children?: ElementData[]
  parentId?: string
  layerId: string
  locked?: boolean
  visible?: boolean
  metadata?: ElementMetadata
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

// 网格设置
export interface GridSettings {
  enabled: boolean
  size: number
  color: string
  opacity: number
  snapToGrid: boolean
}

// 参考线数据
export interface GuideData {
  id: string
  type: 'horizontal' | 'vertical'
  position: number
  color: string
  visible: boolean
}

// 文档信息
export interface DocumentInfo {
  title: string
  createdAt: number
  updatedAt: number
}

// 历史记录项
export interface HistoryItem {
  id: string
  description: string
  timestamp: number
  // 存储状态快照的关键数据
  snapshot: {
    elements: ElementData[]
    selectedElementIds: string[]
    layers: LayerData[]
    // 画布中的布尔运算结果（用于撤销/重做）
    booleanResults?: Array<{
      id: string
      pathData: string
    }>
  }
}

// 工具类型
export type ToolType = 'select' | 'rectangle' | 'circle' | 'line' | 'text' | 'pen' | 'hand'

// 布尔运算类型
export type BooleanOpType = 'union' | 'intersect' | 'subtract' | 'xor'

// 布尔组状态
export type BooleanGroupStatus = 'clean' | 'dirty' | 'computing' | 'error'

// 布尔组数据结构
export interface BooleanGroupData {
  id: string
  name: string
  type: 'boolean-group'

  // 核心数据
  operation: BooleanOpType
  sourceElementIds: string[] // 参与运算的原始图形ID列表
  resultCache?: string // 缓存的结果路径数据

  // 状态管理
  status: BooleanGroupStatus
  enabled: boolean // 是否启用实时计算
  lastUpdateTime: number
  computeCount: number // 计算次数（性能监控）

  // 可视化属性
  expanded: boolean // 在图层面板中是否展开
  visible: boolean
  locked: boolean

  // 样式继承
  style: Record<string, StyleValue>
  transform: Transform

  // 元数据
  metadata: {
    createdAt: number
    updatedAt: number
    computationTime: number // 上次计算耗时(ms)
    originalBounds?: { x: number; y: number; width: number; height: number }
  }
}

// 依赖关系图节点
export interface DependencyNode {
  id: string
  type: 'element' | 'boolean-group'
  dependents: Set<string> // 依赖于此节点的其他节点
  dependencies: Set<string> // 此节点依赖的其他节点
  isDirty: boolean
  priority: number // 更新优先级 (0-最高, 数字越大优先级越低)
}

// 求值任务
export interface EvaluationTask {
  id: string
  groupId: string
  priority: number
  timestamp: number
  operation: BooleanOpType
  sourceElements: ElementData[]
  abortController?: AbortController // 支持任务取消
}

// 求值结果
export interface EvaluationResult {
  groupId: string
  success: boolean
  pathData?: string
  error?: string
  computeTime: number
  timestamp: number
}

// 管线统计信息
export interface PipelineStats {
  totalTasks: number
  completedTasks: number
  failedTasks: number
  averageComputeTime: number
  peakComputeTime: number
  currentQueueLength: number
  isProcessing: boolean
}
