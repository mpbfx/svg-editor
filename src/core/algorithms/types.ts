/**
 * 单引擎双模式布尔运算系统 - 类型定义
 */

// 布尔运算类型
export type BooleanOperationType = 'union' | 'intersection' | 'difference' | 'exclusion'

// 处理模式
export type ProcessingMode = 'realtime' | 'precision'

// 引擎类型
export type EngineType = 'vatti' | 'auto' | 'clipper2' | 'mock'

// 路径分段类型
export interface PathSegment {
  type: 'M' | 'L' | 'Q' | 'C' | 'Z'
  points: number[]
  originalIndex?: number
}

// 多边形点
export interface Point {
  x: number
  y: number
}

// 多边形路径
export interface Polygon {
  points: Point[]
  closed: boolean
  holes?: Polygon[]
}

// 布尔运算结果
export interface BooleanResult {
  success: boolean
  paths: PathSegment[]
  polygons: Polygon[]
  metadata: {
    operation: BooleanOperationType
    mode: ProcessingMode
    inputComplexity: number
    outputComplexity: number
    processingTime: number
    engineUsed: EngineType
    cacheHit: boolean
  }
  error?: {
    code: string
    message: string
    details?: any
  }
}

// 预处理配置
export interface PreprocessConfig {
  mode: ProcessingMode
  toleranceLevel: number
  maxSegments: number
  curveFlatness: number
  integerScale: number
}

// 后处理配置
export interface PostprocessConfig {
  mode: ProcessingMode
  simplificationLevel: number
  topologyRepair: boolean
  pathOptimization: boolean
}

// Vatti 引擎配置
export interface VattiConfig {
  mode: ProcessingMode
  precision: number
  strictlySimple: boolean
  preserveCollinear: boolean
  reverseSolution: boolean
}

// 缓存项
export interface CacheItem {
  result: BooleanResult
  timestamp: number
  accessCount: number
  size: number
}

// 性能指标
export interface PerformanceMetrics {
  totalOperations: number
  averageTime: number
  cacheHitRate: number
  errorRate: number
  operationStats: Record<
    BooleanOperationType,
    {
      count: number
      averageTime: number
      errorCount: number
    }
  >
  modeStats: Record<
    ProcessingMode,
    {
      count: number
      averageTime: number
      errorCount: number
    }
  >
}

// 错误类型
export class BooleanOperationError extends Error {
  constructor(
    public code: string,
    message: string,
    public operation?: BooleanOperationType,
    public mode?: ProcessingMode,
    public details?: any
  ) {
    super(message)
    this.name = 'BooleanOperationError'
  }
}

// 数据复杂度分析
export interface ComplexityAnalysis {
  segmentCount: number
  curveCount: number
  intersectionEstimate: number
  memoryEstimate: number
  timeEstimate: number
  recommendedEngine: EngineType
  recommendedMode: ProcessingMode
}

// Worker 消息类型
export interface WorkerMessage {
  id: string
  type: 'compute' | 'batch' | 'cancel'
  payload: {
    pathA?: PathSegment[]
    pathB?: PathSegment[]
    operation?: BooleanOperationType
    mode?: ProcessingMode
    preserveDetail?: boolean
    simplificationTolerance?: number
    operations?: Array<{
      pathA: PathSegment[]
      pathB: PathSegment[]
      operation: BooleanOperationType
      mode: ProcessingMode
    }>
  }
}

export interface WorkerResponse {
  id: string
  type: 'result' | 'error' | 'progress'
  payload: {
    result?: BooleanResult | BooleanResult[]
    error?: BooleanOperationError
    progress?: number
  }
}

// Konva 集成类型
export interface KonvaShapeData {
  id: string
  type: 'path' | 'rect' | 'circle' | 'ellipse' | 'polygon'
  pathData?: string
  bounds: {
    x: number
    y: number
    width: number
    height: number
  }
  transform?: {
    x: number
    y: number
    scaleX: number
    scaleY: number
    rotation: number
    skewX: number
    skewY: number
  }
}

// 历史记录类型
export interface BooleanHistoryItem {
  id: string
  timestamp: number
  operation: BooleanOperationType
  mode: ProcessingMode
  inputShapes: KonvaShapeData[]
  resultShapes: KonvaShapeData[]
  metadata: BooleanResult['metadata']
}
