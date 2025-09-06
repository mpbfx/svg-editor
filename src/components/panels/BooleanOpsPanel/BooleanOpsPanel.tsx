import Konva from 'konva'
import { tag, Component } from 'omi'

import { BooleanGroup } from '../../../core/BooleanGroup'
import { evaluationPipeline } from '../../../core/EvaluationPipeline'
import PathProcessPanel from '../PathProcessPanel'

import { booleanOps } from '@/core/algorithms'
import {
  performBatchBooleanOperation,
  performPrecisionBooleanOperation,
} from '@/service/booleanOps.ts'
import { booleanOpShortcutManager } from '@/service/shortcuts'
import {
  addBooleanResult,
  clearBooleanResults,
  undo as storeUndo,
  redo as storeRedo,
  historyInfo,
  elements,
  applyCleanToSelectedShapes,
} from '@/store'
import { selectedShapes as booleanSelectedShapes } from '@/store/booleanState'
import { PipelineStats, EvaluationResult } from '@/store/types'
import { isSimplificationEnabled, simplificationTolerance } from '@/store/uiState'
import { BooleanOpType, BooleanResult } from '@/types'
import { performanceMonitor } from '@/utils/performance-monitor'

// 与 service/booleanOps.ts 中 ExtractedShapeInfo 对齐的轻量类型声明
type ExtractedShapeInfo = {
  id: string
  type: string
  x: number
  y: number
  width?: number
  height?: number
  radius?: number
  radiusX?: number
  radiusY?: number
  rotation?: number
  scaleX?: number
  scaleY?: number
  pathData?: string
}

interface TransformData {
  position: { x: number; y: number }
  scale: { x: number; y: number }
  rotation: number
  bounds: { x: number; y: number; width: number; height: number }
  pathData?: string
}

// 布尔结果图形数据由 historyState 管理

type RandomShape = {
  id: string
  type: 'rect' | 'circle'
  x: number
  y: number
  color: string
} & ({ type: 'rect'; width: number; height: number } | { type: 'circle'; radius: number })

interface BooleanOpsPanelState {
  message: string
  canPerformBoolean: boolean
  selectedShapeCount: number
  initialized: boolean
  konvaShapes: Map<string, Konva.Shape>
  selectedShapes: any[] // 保存从Canvas提取的选中图形信息（结构化数据）
  lastBooleanResult: BooleanResult | null
  // 变换数据
  currentTransformData: TransformData | null
  isTransforming: boolean
  selectedShapeId: string | null
  // 吸附和辅助线控制
  snapEnabled: boolean
  guidesEnabled: boolean
  goldenRatioEnabled: boolean
  // 性能监控数据
  isOperating: boolean
  operationStartTime: number | null
  lastOperationDuration: number | null
  operationHistory: Array<{
    operation: string
    duration: number
    timestamp: number
    complexityScore?: number
    timeout?: boolean
    workerTime?: number
    wasmTime?: number
    uiTime?: number
  }>
  // 实时性能指标
  fps: number
  frameTime: number
  memoryUsage?: number
  // 缓存命中闪烁提示
  cacheHitFlash?: boolean

  // 布尔组管理
  booleanGroups: BooleanGroup[]
  pipelineStats: PipelineStats | null
  selectedGroupId: string | null
  expandedGroups: Set<string>
  showGroupStats: boolean
  activeTab: 'operations' | 'groups' | 'shapeBuilder'

  // Shape Builder 相关状态
  isShapeBuilderActive: boolean
  shapeBuilderMode: 'merge' | 'split' | null
  shapeBuilderShapes: any[] // 形状生成器中的图形
  shapeBuilderResult: any | null // 形状生成器结果
  // 悬停探测相关状态
  hoverDetectionEnabled: boolean
  hoveredRegion: {
    id: string
    type: 'minimal-block'
    shapes: string[] // 涉及的图形ID
    pathData: string
    bounds: { x: number; y: number; width: number; height: number }
    description: string
    participatingShapes: number
  } | null
  detectedRegions: Array<{
    id: string
    type: 'minimal-block'
    shapes: string[]
    pathData: string
    bounds: { x: number; y: number; width: number; height: number }
    description: string
    participatingShapes: number
  }>
  // tolerance: number // 容差
}

@tag('boolean-ops-panel')
export default class BooleanOpsPanel extends Component<BooleanOpsPanelState> {
  static override css = `
   :root,
:host {
  --fg-bright: #9747FF;
  --fg-bright-600: #7D30F2;
  --fg-bright-100: #F0E7FF;
  --ring: rgba(151, 71, 255, .18);

  --text: #1f2328;
  --muted: #6b7280;
  --line: #e6e8ee;

  --elev-1: 0 1px 2px rgba(16,24,40,.05);
  --elev-2: 0 6px 16px rgba(17,24,39,.06);
}

/* ===== 基础动画（低干扰） ===== */
@keyframes pulse {
  0%, 100% { opacity: 1;   transform: scale(1); }
  50%      { opacity: .65; transform: scale(0.995); }
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Loading / 指示：更克制的紫色呼吸 */
.transform-indicator {
  animation: pulse 2.2s ease-in-out infinite;
  will-change: opacity, transform;
}

/* 可复用转圈（用于 inline svg/icon） */
.is-spinning {
  animation: spin 1s linear infinite;
}

/* ===== 数据卡片：层级与悬停 ===== */
.transform-data-card {
  transition: box-shadow .2s ease, transform .08s ease, border-color .2s ease, background-color .2s ease;
  box-shadow: var(--elev-1), var(--elev-2);
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 12px;
}
.transform-data-card:hover {
  box-shadow: 0 4px 8px rgba(16,24,40,.10), 0 10px 24px rgba(17,24,39,.10);
  transform: translateY(-1px);
}

/* 当前激活：统一到主题紫 */
.transform-active {
  border-color: #d9c7ff !important;
  background-color: var(--fg-bright-100) !important;
  box-shadow: 0 0 0 3px var(--ring) !important;
}

/* 数值字体与变化提示 */
.transform-value {
  font-family: ui-monospace, SFMono-Regular, SF Mono, Menlo, Monaco, "Cascadia Code",
               "Roboto Mono", Consolas, "Liberation Mono", "Courier New", monospace;
  transition: color .18s ease, background-color .18s ease;
}
.transform-value.changed {
  color: var(--fg-bright);
  background: rgba(151,71,255,.06);
  border-radius: 6px;
  padding: 2px 4px;
}

/* ===== 性能 / 骨架 Shimmer（更柔和） ===== */
@keyframes shimmer {
  0%   { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}
.performance-shimmer {
  --shimmer-base: #F6F7FB;
  --shimmer-mid : #ECEEF6;
  background: linear-gradient(90deg,
              var(--shimmer-base) 0%,
              var(--shimmer-mid) 50%,
              var(--shimmer-base) 100%);
  background-size: 200% 100%;
  animation: shimmer 1.6s ease-in-out infinite;
  border-radius: 8px;
}

/* ===== Shape Builder 按钮：主次区分、禁用与焦点 ===== */
.shape-builder-btn {
  margin: 6px;
  padding: 8px 12px;
  background: var(--fg-bright);
  color: #fff;
  border: 1px solid var(--fg-bright);
  border-radius: 8px;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: background .15s ease, border-color .15s ease, box-shadow .15s ease, transform .04s ease, opacity .15s ease;
}
.shape-builder-btn:hover   { background: var(--fg-bright-600); border-color: var(--fg-bright-600); }
.shape-builder-btn:active  { transform: translateY(.5px); }
.shape-builder-btn:focus-visible { outline: none; box-shadow: 0 0 0 3px var(--ring); }

.shape-builder-btn.secondary {
  background: #fff;
  color: var(--text);
  border-color: var(--line);
}
.shape-builder-btn.secondary:hover { border-color: #d7dbeb; background: #fafbff; }

.shape-builder-btn.disabled,
.shape-builder-btn[disabled] {
  cursor: not-allowed;
  opacity: .55;
  background: #cfd4dc;
  border-color: #cfd4dc;
  color: #fff;
}

.shape-builder-btn.active {
  background: var(--fg-bright-600);
  border-color: var(--fg-bright-600);
  box-shadow: 0 0 0 3px var(--ring);
}

/* 如果按钮里有图标（svg），保持对齐与当前色 */
.shape-builder-btn svg {
  width: 14px; height: 14px;
  stroke: currentColor; fill: none;
}

/* ===== 细节优化 ===== */
/* 小标签/徽记 */
.badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 6px;
  border-radius: 999px;
  border: 1px solid #e7e3ff;
  background: #f7f4ff;
  color: #3b2f86;
  font-size: 11px;
}

/* 面板小标题 */
.subtle-title {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  letter-spacing: .2px;
}

/* Reduced motion 支持 */
@media (prefers-reduced-motion: reduce) {
  .transform-indicator,
  .is-spinning,
  .performance-shimmer {
    animation: none !important;
  }
  .transform-data-card,
  .shape-builder-btn,
  .transform-value {
    transition: none !important;
  }
}

    /* 主题令牌：沿用 Figma 亮紫 */
:host, .bool-panel {
  --primary: #9747FF;
  --primary-600: #7D30F2;
  --ring: rgba(151, 71, 255, .18);

  --text: #1f2937;
  --muted: #6b7280;
  --line: #e5e7eb;
  --card: #ffffff;
  --bg: #fbfcfe;

  --shadow: 0 1px 2px rgba(16,24,40,.05), 0 6px 16px rgba(17,24,39,.06);
  color: var(--text);
  font: 12px/1.5 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei";
}

/* 容器（滚动、阻尼） */
.bool-panel{
  padding: 12px 16px 16px;
  height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
  background: var(--bg);
}

/* 工具栏 */
.toolbar{
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0 12px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 12px;
}
.title{
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: .2px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
}
.title .ico{
  color: var(--primary);
  display: inline-flex;
}

/* 按钮 */
.actions{ display: flex; gap: 8px; }

.btn{
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text);
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background .15s ease, border-color .15s ease, box-shadow .15s ease, transform .04s ease;
}
.btn-ico{ line-height: 0; }

.btn-primary{
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}
.btn-primary:hover{ background: var(--primary-600); border-color: var(--primary-600); }
.btn-primary:active{ transform: translateY(.5px); }
.btn-primary:focus{ box-shadow: 0 0 0 3px var(--ring); outline: none; }

.btn-disabled{
  background: #cfd4dc;
  color: #ffffff;
  border-color: #cfd4dc;
  cursor: not-allowed;
  opacity: .9;
}

/* 列表包裹（预留间距） */
.list-wrap{ margin-top: 10px; }

/* 空状态卡片 */
.empty-card{
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: var(--shadow);
  padding: 32px 20px;
  display: grid;
  place-items: center;
  gap: 6px;
  text-align: center;
}
.empty-ico{ color: var(--primary); opacity: .9; }
.empty-title{ font-size: 13px; font-weight: 700; color: var(--text); }
.empty-sub{ font-size: 12px; color: #94a3b8; }

  `
  state: BooleanOpsPanelState = {
    message: '布尔运算面板已加载',
    canPerformBoolean: false,
    selectedShapeCount: 0,
    initialized: false,
    konvaShapes: new Map(),
    selectedShapes: [], // 初始化选中的图形数组
    lastBooleanResult: null,
    // 初始化变换数据
    currentTransformData: null,
    isTransforming: false,
    selectedShapeId: null,
    // 初始化吸附和辅助线状态
    snapEnabled: true,
    guidesEnabled: true,
    goldenRatioEnabled: true,
    // 初始化性能监控数据
    isOperating: false,
    operationStartTime: null,
    lastOperationDuration: null,
    operationHistory: [],
    // 初始化实时性能指标
    fps: 60,
    frameTime: 16.67,
    memoryUsage: undefined,
    cacheHitFlash: false, // 新增：缓存命中闪烁状态

    // 初始化布尔组管理
    booleanGroups: [],
    pipelineStats: null,
    selectedGroupId: null,
    expandedGroups: new Set(),
    showGroupStats: false,
    activeTab: 'operations',

    // 初始化形状生成器相关状态
    isShapeBuilderActive: false,
    shapeBuilderMode: null,
    shapeBuilderShapes: [],
    shapeBuilderResult: null,
    // 初始化悬停探测相关状态
    hoverDetectionEnabled: false,
    hoveredRegion: null,
    detectedRegions: [],
  }

  private keydownHandler?: (e: KeyboardEvent) => void
  // 新增：布尔运算模式（realtime/high-precision）
  private booleanMode: 'realtime' | 'high-precision' = 'high-precision'

  // 新增：路径细节保留选项

  // 新增：模式切换下拉框事件
  private handleModeChange = (e: Event) => {
    const value = (e.target as HTMLSelectElement).value as 'realtime' | 'high-precision'
    this.booleanMode = value
    this.update()
  }

  // 新增：路径细节保留切换事件

  // 事件监听器
  private selectionChangeHandler: ((e: CustomEvent) => void) | null = null
  private transformEventListener: ((e: CustomEvent) => void) | null = null
  private lastSelectionUpdate: number = 0

  // 布尔组管理相关监听器
  private statsUnsubscribe: (() => void) | null = null
  private taskCompleteUnsubscribe: (() => void) | null = null
  private updateTimer: number | null = null

  private fpsCounter = 0
  private lastFpsTime = performance.now()
  private frameCount = 0
  private performanceObserver?: PerformanceObserver
  private performanceUpdateTimer?: number

  // 🚀 阶段1集成：转换图形数据为 Worker 需要的 PathSegment 格式
  private convertShapeToPath(shape: any): any[] {
    console.log('🔄 转换图形为 PathSegment 格式:', shape)

    // 根据图形类型生成正确的 PathSegment 数组
    if (shape.type === 'rect') {
      const x = shape.x || 0
      const y = shape.y || 0
      const width = shape.width || 50
      const height = shape.height || 50

      console.log('📐 生成矩形 PathSegment:', { x, y, width, height })

      return [
        { type: 'M', points: [x, y] },
        { type: 'L', points: [x + width, y] },
        { type: 'L', points: [x + width, y + height] },
        { type: 'L', points: [x, y + height] },
        { type: 'Z', points: [] },
      ]
    } else if (shape.type === 'circle') {
      const x = shape.x || 0
      const y = shape.y || 0
      const radius = shape.radius || 25

      console.log('📐 生成圆形 PathSegment:', { x, y, radius })

      // 生成近似的圆形路径（8个点）
      const points = []
      for (let i = 0; i <= 8; i++) {
        const angle = (i * Math.PI * 2) / 8
        const px = x + radius * Math.cos(angle)
        const py = y + radius * Math.sin(angle)
        points.push([px, py])
      }

      return [
        { type: 'M', points: points[0] },
        ...points.slice(1).map(p => ({ type: 'L', points: p })),
        { type: 'Z', points: [] },
      ]
    }

    // 默认返回简单矩形路径
    console.log('📐 使用默认矩形 PathSegment')
    return [
      { type: 'M', points: [0, 0] },
      { type: 'L', points: [50, 0] },
      { type: 'L', points: [50, 50] },
      { type: 'L', points: [0, 50] },
      { type: 'Z', points: [] },
    ]
  }

  // 🚀 阶段0集成：映射操作类型
  private mapOperationType(
    operationType: BooleanOpType
  ): 'union' | 'intersection' | 'difference' | 'exclusion' {
    switch (operationType) {
      case 'union':
        return 'union'
      case 'intersect':
        return 'intersection'
      case 'subtract':
        return 'difference'
      case 'xor':
        return 'exclusion'
      default:
        return 'union'
    }
  }

  // 🚀 阶段0集成：转换 Worker 结果为 BooleanResult 格式
  private convertWorkerResultToBooleanResult(
    workerResult: any,
    operationType: BooleanOpType,
    inputShapes: any[]
  ): BooleanResult {
    console.log('🔄 转换 Worker 结果:', workerResult)

    if (workerResult && workerResult.success) {
      const pathData = this.convertPathsToSVGPath(workerResult.paths)
      console.log('📐 转换后的 SVG 路径:', pathData)

      const result: BooleanResult = {
        success: true,
        pathData: pathData,
        operationType: operationType,
        inputShapes: inputShapes,
        timestamp: Date.now(),
        complexityScore: workerResult.metadata?.outputComplexity || 1,
        timeout: false,
        cacheHit: !!workerResult.metadata?.cacheHit, // 新增：缓存命中标志
      }

      console.log('✅ 转换后的 BooleanResult:', result)
      return result
    } else {
      console.error('❌ Worker 结果转换失败:', workerResult)
      return {
        success: false,
        pathData: '',
        error: workerResult?.error || 'Worker 计算失败',
        operationType: operationType,
        inputShapes: inputShapes,
        timestamp: Date.now(),
      }
    }
  }

  // 🚀 阶段0集成：转换路径数组为 SVG 路径字符串
  private convertPathsToSVGPath(paths: any[]): string {
    console.log('🔄 转换路径数组:', paths)

    if (!paths || !Array.isArray(paths)) {
      console.warn('⚠️ 路径数据无效:', paths)
      return ''
    }

    const svgPath = paths
      .map(segment => {
        // 检查 segment 和 points 是否有效
        if (!segment || !segment.points || !Array.isArray(segment.points)) {
          console.warn('⚠️ 无效的路径段:', segment)
          return ''
        }

        if (segment.type === 'M') {
          // 确保有足够的点且坐标有效
          if (segment.points.length >= 2) {
            const x = segment.points[0]
            const y = segment.points[1]
            if (x !== undefined && y !== undefined && !isNaN(x) && !isNaN(y)) {
              return `M ${x} ${y}`
            } else {
              console.warn('⚠️ M 段坐标无效:', segment.points)
              return ''
            }
          } else {
            console.warn('⚠️ M 段点数不足:', segment.points)
            return ''
          }
        } else if (segment.type === 'L') {
          // 确保有足够的点且坐标有效
          if (segment.points.length >= 2) {
            const x = segment.points[0]
            const y = segment.points[1]
            if (x !== undefined && y !== undefined && !isNaN(x) && !isNaN(y)) {
              return `L ${x} ${y}`
            } else {
              console.warn('⚠️ L 段坐标无效:', segment.points)
              return ''
            }
          } else {
            console.warn('⚠️ L 段点数不足:', segment.points)
            return ''
          }
        } else if (segment.type === 'Z') {
          return 'Z'
        }
        console.warn('⚠️ 未知路径段类型:', segment.type)
        return ''
      })
      .filter(part => part !== '') // 过滤掉空的部分
      .join(' ')

    console.log('📐 生成的 SVG 路径:', svgPath)
    return svgPath
  }

  // 布尔运算操作
  performBooleanOp = async (
    operationType: BooleanOpType,
    createAsGroup: boolean = true
  ): Promise<string | null> => {
    console.log('🚀 开始布尔运算:', operationType, '模式:', this.booleanMode)
    console.log('📊 选中的图形数量:', this.state.selectedShapes.length)

    const { selectedShapes } = this.state
    if (selectedShapes.length < 2) {
      this.state.message = '请至少选择两个图形进行布尔运算'
      this.update()
      return null
    }

    if (!operationType) {
      this.state.message = '不支持的操作类型'
      this.update()
      return null
    }

    // 如果选择创建布尔组，直接创建并返回
    if (createAsGroup) {
      return this.createBooleanGroupFromOperation(operationType)
    }

    // 性能监控开始
    const operationStartTime = performance.now()
    const memoryBefore = this.getMemoryUsage()

    // 计算输入复杂度
    const inputComplexity = this.calculateInputComplexity(selectedShapes)

    console.log(`🚀 [布尔运算开始] ${operationType}, 输入复杂度: ${inputComplexity}`)
    console.log(`💾 [内存使用] 运算前: ${this.formatMemory(memoryBefore)}`)

    this.state.isOperating = true
    this.state.operationStartTime = operationStartTime
    this.state.message = `正在执行${this.getOperationName(operationType)}运算... (${
      selectedShapes.length
    }个图形, ${this.booleanMode === 'realtime' ? '极速模式' : '高精度模式'})`
    this.update()

    // 性能监控标记
    const uiStartTime = performance.now()
    const workerStartTime: number = 0
    const workerEndTime: number = 0

    try {
      let result: BooleanResult
      // selectedShapes 已经是提取过的图形信息，不需要再次提取
      const extractedShapes = selectedShapes

      // 🔥 修复：根据选择的模式调用不同的算法
      if (this.booleanMode === 'realtime') {
        console.log('⚡ 使用实时模式执行布尔运算')
        // 转换为 PathSegment 格式
        const pathA = this.convertShapeToPathSegments(extractedShapes[0])
        const pathB = this.convertShapeToPathSegments(extractedShapes[1])

        // 调用实时预览模式
        const newResult = await booleanOps.previewOperation(
          pathA,
          pathB,
          this.mapOperationType(operationType)
        )

        // 转换为兼容的 BooleanResult 格式
        result = {
          success: newResult.success,
          pathData: this.pathsToPathData(newResult.paths),
          operationType: operationType,
          inputShapes: extractedShapes,
          timestamp: Date.now(),
          timeout: false,
          complexityScore: newResult.metadata?.inputComplexity || 0,
          cacheHit: newResult.metadata?.cacheHit || false,
        }
      } else {
        console.log('🎯 使用高精度模式执行布尔运算')
        // 高精度模式使用原有逻辑
        if (selectedShapes.length > 2) {
          // 批量布尔运算
          result = await performBatchBooleanOperation(extractedShapes, operationType)
        } else {
          // 两个图形的布尔运算
          result = await performPrecisionBooleanOperation(
            extractedShapes[0],
            extractedShapes[1],
            operationType
          )
        }
      }

      const endTime = performance.now()
      const duration = this.state.operationStartTime ? endTime - this.state.operationStartTime : 0
      const workerTime = workerStartTime && workerEndTime ? workerEndTime - workerStartTime : 0
      const uiTime = uiStartTime && endTime ? endTime - uiStartTime : 0

      // 性能监控结束
      const memoryAfter = this.getMemoryUsage()
      const memoryDelta = memoryAfter - memoryBefore
      const outputComplexity = this.calculateOutputComplexity(result)

      // 记录性能指标
      performanceMonitor.recordBooleanOperation(
        operationType,
        duration,
        inputComplexity,
        outputComplexity,
        result.cacheHit || false
      )

      console.log(`✅ [布尔运算完成] ${operationType}`)
      console.log(`⏱️ [运算耗时] ${duration.toFixed(2)}ms`)
      console.log(`📊 [复杂度] 输入: ${inputComplexity}, 输出: ${outputComplexity}`)
      console.log(`💾 [内存变化] ${this.formatMemory(memoryDelta)}`)
      console.log(`💾 [缓存] ${result.cacheHit ? '命中 ✅' : '未命中 ❌'}`)

      // 性能警告
      if (duration > 500) {
        console.error(`🚨 [性能问题] 运算耗时 ${duration.toFixed(2)}ms 超过500ms阈值`)
      } else if (duration > 300) {
        console.warn(`⚠️ [性能警告] 运算耗时 ${duration.toFixed(2)}ms 超过300ms警告阈值`)
      }

      this.state.lastOperationDuration = duration
      this.state.isOperating = false
      this.state.operationStartTime = null

      // 检查缓存命中
      const isCacheHit = result.cacheHit || false
      if (isCacheHit) {
        this.triggerCacheHitFlash()
      }

      this.state.operationHistory.unshift({
        operation: `${this.getOperationName(operationType)} (x${selectedShapes.length}, ${
          this.booleanMode
        })`,
        duration: duration,
        timestamp: Date.now(),
        complexityScore: result.complexityScore,
        timeout: result.timeout,
        workerTime: workerTime,
        wasmTime: workerTime * 0.8, // 估算 WASM 时间（Worker 时间的 80%）
        uiTime: uiTime,
      })

      if (this.state.operationHistory.length > 10) {
        this.state.operationHistory = this.state.operationHistory.slice(0, 10)
      }

      // 🔥 修复：正确处理空结果和有效结果
      if (result.success) {
        // 修复：检查 pathData 而不是 paths
        const isEmpty = (result as any).isEmpty || !result.pathData

        if (isEmpty) {
          // 🔥 空结果处理 - 不显示图形，但给用户提示
          const emptyMessage =
            (result as any).message ||
            `${this.getOperationName(operationType)}运算完成，但结果为空（图形不相交或完全消除）`
          this.state.message = emptyMessage
          this.state.lastBooleanResult = result
          this.update()
          this.clearSelection()
          return null
        } else {
          // 🔥 有效结果处理
          // 直接使用 pathData
          const pathData = result.pathData

          // 交由 historyState 管理布尔结果与历史
          try {
            const resultId = addBooleanResult(pathData)
          } catch (error) {
            console.error('添加布尔结果失败:', error)
            // 如果 addBooleanResult 失败，直接发送事件到Canvas
            const event = new CustomEvent('boolean-operation-result', {
              detail: {
                resultShape: {
                  id: `boolean-result-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                  type: 'path',
                  x: 0,
                  y: 0,
                  width: 0,
                  height: 0,
                  pathData: pathData,
                },
              },
            })
            document.dispatchEvent(event)
          }

          // 🆕 自动创建布尔组用于非破坏式编辑
          const groupId = this.createBooleanGroupFromShapes(
            operationType,
            selectedShapes,
            `布尔组 - ${this.getOperationName(operationType)}`
          )

          let message = `${this.getOperationName(operationType)}运算完成！`
          if (groupId) {
            message += ` 已自动创建布尔组用于实时编辑。`
          }

          message += ` (${duration.toFixed(0)}ms, ${
            this.booleanMode === 'realtime' ? '极速模式' : '高精度模式'
          })`

          if (result.timeout) {
            message += ` (超时简化)`
          }
          if (result.complexityScore !== undefined) {
            message += ` 复杂度: ${result.complexityScore.toFixed(1)}`
          }
          if (isCacheHit) {
            message += ` ⚡ 缓存命中`
          }

          this.state.message = message
          this.state.lastBooleanResult = result

          // 如果成功创建布尔组，自动切换到布尔组标签页
          if (groupId) {
            this.state.activeTab = 'groups'
            this.state.selectedGroupId = groupId
            this.state.expandedGroups = new Set([...this.state.expandedGroups, groupId])
            this.setupBooleanGroupListeners()
            this.loadBooleanGroups()
          }

          this.update()
          this.clearSelection()
          return groupId
        }
      } else {
        console.error('❌ 布尔运算失败:', result.error)
        let errorMessage = `${this.getOperationName(operationType)}运算失败: ${
          result.error || '未知错误'
        }`
        if (result.timeout) {
          errorMessage += ` (${duration.toFixed(0)}ms - 超时)`
        }
        this.state.message = errorMessage
        this.state.lastBooleanResult = result
        this.update()
        return null
      }
    } catch (error) {
      this.state.isOperating = false
      this.state.operationStartTime = null

      const errorMsg = error instanceof Error ? error.message : '未知错误'
      this.state.message = `运算失败: ${errorMsg}`
      this.state.lastBooleanResult = {
        success: false,
        pathData: '',
        error: errorMsg,
        operationType: operationType,
        inputShapes: [],
        timestamp: Date.now(),
      }
      this.update()
      return null
    }
  }

  // 🔥 新增：转换图形为 PathSegment 格式
  private convertShapeToPathSegments(shape: any): any[] {
    console.log('🔄 转换图形为 PathSegment 格式:', shape)

    // 根据图形类型生成正确的 PathSegment 数组
    if (shape.type === 'rect') {
      const x = shape.x || 0
      const y = shape.y || 0
      const width = shape.width || 50
      const height = shape.height || 50

      console.log('📐 生成矩形 PathSegment:', { x, y, width, height })

      return [
        { type: 'M', points: [x, y] },
        { type: 'L', points: [x + width, y] },
        { type: 'L', points: [x + width, y + height] },
        { type: 'L', points: [x, y + height] },
        { type: 'Z', points: [] },
      ]
    } else if (shape.type === 'circle') {
      const x = shape.x || 0
      const y = shape.y || 0
      const radius = shape.radius || 25

      console.log('📐 生成圆形 PathSegment:', { x, y, radius })

      // 生成近似的圆形路径（8个点）
      const points = []
      for (let i = 0; i <= 8; i++) {
        const angle = (i * Math.PI * 2) / 8
        const px = x + radius * Math.cos(angle)
        const py = y + radius * Math.sin(angle)
        points.push([px, py])
      }

      return [
        { type: 'M', points: points[0] },
        ...points.slice(1).map(p => ({ type: 'L', points: p })),
        { type: 'Z', points: [] },
      ]
    }

    // 默认返回简单矩形路径
    console.log('📐 使用默认矩形 PathSegment')
    return [
      { type: 'M', points: [0, 0] },
      { type: 'L', points: [50, 0] },
      { type: 'L', points: [50, 50] },
      { type: 'L', points: [0, 50] },
      { type: 'Z', points: [] },
    ]
  }

  // 🔥 新增：将 PathSegment 数组转换为 SVG pathData 字符串
  private pathsToPathData(paths: any[]): string {
    if (!paths || paths.length === 0) return ''

    let pathData = ''
    for (const segment of paths) {
      switch (segment.type) {
        case 'M':
          pathData += `M ${segment.points[0]} ${segment.points[1]} `
          break
        case 'L':
          pathData += `L ${segment.points[0]} ${segment.points[1]} `
          break
        case 'Q':
          pathData += `Q ${segment.points[0]} ${segment.points[1]} ${segment.points[2]} ${segment.points[3]} `
          break
        case 'C':
          pathData += `C ${segment.points[0]} ${segment.points[1]} ${segment.points[2]} ${segment.points[3]} ${segment.points[4]} ${segment.points[5]} `
          break
        case 'Z':
          pathData += 'Z '
          break
      }
    }
    return pathData.trim()
  }

  // 结果图形创建逻辑由 historyState 管理

  // 生成测试图形
  generateTestShapes = () => {
    this.state.message = '正在生成测试图形...'
    this.update()

    // 创建测试图形数据 - 包含更多任意图形类型
    const testShapes = [
      {
        id: 'test-rect-1',
        type: 'rect',
        x: 50,
        y: 50,
        width: 80,
        height: 60,
        selected: false,
      },
      {
        id: 'test-circle-1',
        type: 'circle',
        x: 180,
        y: 80,
        radius: 40,
        selected: false,
      },
      {
        id: 'test-ellipse-1',
        type: 'ellipse',
        x: 300,
        y: 50,
        width: 90,
        height: 60,
        selected: false,
      },
      {
        id: 'test-triangle-1',
        type: 'triangle',
        x: 450,
        y: 50,
        width: 60,
        height: 60,
        selected: false,
      },
      {
        id: 'test-pentagon-1',
        type: 'pentagon',
        x: 50,
        y: 150,
        width: 60,
        height: 60,
        selected: false,
      },
      {
        id: 'test-hexagon-1',
        type: 'hexagon',
        x: 150,
        y: 150,
        width: 60,
        height: 60,
        selected: false,
      },
      {
        id: 'test-star-1',
        type: 'star',
        x: 250,
        y: 150,
        width: 60,
        height: 60,
        selected: false,
      },
      {
        id: 'test-heart-1',
        type: 'heart',
        x: 350,
        y: 150,
        width: 60,
        height: 60,
        selected: false,
      },
      {
        id: 'test-diamond-1',
        type: 'diamond',
        x: 450,
        y: 150,
        width: 60,
        height: 60,
        selected: false,
      },
      {
        id: 'test-arrow-1',
        type: 'arrow',
        x: 550,
        y: 150,
        width: 80,
        height: 40,
        selected: false,
      },
    ]

    // 触发自定义事件，通知画布添加测试图形
    const event = new CustomEvent('add-test-shapes', {
      detail: { shapes: testShapes },
    })
    document.dispatchEvent(event)

    this.state.message =
      '已生成任意图形测试集：矩形、圆形、椭圆、三角形、五边形、六边形、星形、心形、菱形、箭头 (共10种基本图形类型，支持任意图形的并集、交集、差集、异或布尔运算)'
    this.update()
  }

  // 清除选择
  clearSelection = () => {
    try {
      this.state.message = '已清除所有选择'
      this.update()

      // 触发自定义事件，通知画布清除选择
      const event = new CustomEvent('clear-selection')
      document.dispatchEvent(event)
    } catch {
      this.state.message = '清除选择失败'
      this.update()
    }
  }

  // 清除结果
  clearResult = () => {
    clearBooleanResults()
    this.state.message = '已清除结果'
    this.update()
  }

  // 重置场景
  resetScene = () => {
    this.clearSelection()
    this.clearResult()
    this.state.message = '场景已重置'
    this.update()

    // 触发自定义事件，通知画布重置场景
    const event = new CustomEvent('reset-scene')
    document.dispatchEvent(event)
  }

  // 添加随机图形
  addRandomShape = () => {
    const shapeType = Math.random() > 0.5 ? 'rect' : 'circle'
    const colors = ['#F59E0B', '#8B5CF6', '#06B6D4', '#F97316']
    const color = colors[Math.floor(Math.random() * colors.length)]

    const x = 50 + Math.random() * 600
    const y = 50 + Math.random() * 400

    let shape: RandomShape
    const id = `random-${Date.now()}`

    if (shapeType === 'rect') {
      const width = 80 + Math.random() * 120
      const height = 60 + Math.random() * 100

      shape = {
        id,
        type: 'rect',
        x,
        y,
        width,
        height,
        color,
      }
    } else {
      const radius = 40 + Math.random() * 60

      shape = {
        id,
        type: 'circle',
        x,
        y,
        radius,
        color,
      }
    }

    // 触发自定义事件，通知画布添加随机图形
    const event = new CustomEvent('add-random-shape', {
      detail: { shape },
    })
    document.dispatchEvent(event)

    this.state.message = `已添加随机${shapeType === 'rect' ? '矩形' : '圆形'}`
    this.update()
  }

  // 撤销
  undo = () => {
    const ok = storeUndo()
    if (ok) {
      this.state.message = '已撤销'
      this.update()
    }
  }

  // 重做
  redo = () => {
    const ok = storeRedo()
    if (ok) {
      this.state.message = '已重做'
      this.update()
    }
  }

  // 切换吸附功能
  toggleSnap = () => {
    const newSnapState = !this.state.snapEnabled
    this.state.snapEnabled = newSnapState
    this.state.message = `移动吸附功能已${newSnapState ? '开启' : '关闭'}`
    this.update()

    // 通知Canvas组件切换吸附功能
    const event = new CustomEvent('toggle-snap', {
      detail: { enabled: newSnapState },
    })
    document.dispatchEvent(event)
  }

  // 切换辅助线功能
  toggleGuides = () => {
    const newGuidesState = !this.state.guidesEnabled
    this.state.guidesEnabled = newGuidesState
    this.state.message = `辅助线显示已${newGuidesState ? '开启' : '关闭'}`
    this.update()

    // 通知Canvas组件切换辅助线显示
    const event = new CustomEvent('toggle-guides', {
      detail: { enabled: newGuidesState },
    })
    document.dispatchEvent(event)
  }

  // 切换黄金比例功能
  toggleGoldenRatio = () => {
    const newGoldenRatioState = !this.state.goldenRatioEnabled
    this.state.goldenRatioEnabled = newGoldenRatioState
    this.state.message = `黄金比例吸附已${newGoldenRatioState ? '开启' : '关闭'}`
    this.update()

    // 通知Canvas组件切换黄金比例功能
    const event = new CustomEvent('toggle-golden-ratio', {
      detail: { enabled: newGoldenRatioState },
    })
    document.dispatchEvent(event)
  }

  // 获取操作名称
  private getOperationName(opType: string): string {
    const names: Record<string, string> = {
      union: '并集',
      intersect: '交集',
      subtract: '差集',
      xor: '异或',
    }
    return names[opType] || opType
  }

  // ===== 布尔组管理方法 =====

  private setupBooleanGroupListeners() {
    // 监听管线统计更新
    this.statsUnsubscribe = evaluationPipeline.onStatsUpdate(stats => {
      this.state.pipelineStats = stats
      this.update()
    })

    // 监听任务完成
    this.taskCompleteUnsubscribe = evaluationPipeline.onTaskComplete(result => {
      this.handleTaskComplete(result)
    })

    // 定期刷新组列表
    this.updateTimer = window.setInterval(() => {
      this.loadBooleanGroups()
    }, 1000)
  }

  private loadBooleanGroups() {
    const groups = evaluationPipeline.getAllBooleanGroups()
    this.state.booleanGroups = groups
    this.update()
  }

  private handleTaskComplete(result: EvaluationResult) {
    console.log('任务完成:', result)
    // 🔥 修复：避免无限循环 - 只在必要时更新UI
    // 移除自动调用 loadBooleanGroups()，改为手动触发更新
    this.update()
  }

  private createBooleanGroup = () => {
    if (this.state.selectedShapes.length < 2) {
      this.state.message = '至少需要选择2个图形才能创建布尔组'
      this.update()
      return
    }

    // 直接使用选中的图形数据创建布尔组
    const groupId = this.createBooleanGroupFromShapes(
      'union', // 默认使用并集
      this.state.selectedShapes,
      '新建布尔组'
    )

    if (groupId) {
      this.state.selectedGroupId = groupId
      this.state.expandedGroups = new Set([...this.state.expandedGroups, groupId])
      this.state.message = '布尔组创建成功！'
      this.update()
    } else {
      this.state.message = '布尔组创建失败'
      this.update()
    }
  }

  private deleteGroup = (groupId: string) => {
    if (confirm('确定要删除这个布尔组吗？')) {
      // 获取布尔组信息用于日志记录
      const group = evaluationPipeline.getBooleanGroup(groupId)
      const groupName = group?.name || `组 ${groupId}`

      // 删除布尔组数据
      evaluationPipeline.deleteBooleanGroup(groupId)

      // 🔥 关键修复：通知画布清理对应的布尔结果显示
      this.hideBooleanGroupResultOnCanvas(groupId, 'delete')

      // 更新UI状态
      this.state.selectedGroupId =
        this.state.selectedGroupId === groupId ? null : this.state.selectedGroupId
      this.state.message = `✅ 布尔组"${groupName}"已删除，画布结果已清理`
      this.update()

      console.log(`🗑️ 布尔组已删除: ${groupName} (${groupId})`)
    }
  }

  // 通知画布隐藏/删除布尔组结果的显示
  private hideBooleanGroupResultOnCanvas = (
    groupId: string,
    action: 'hide' | 'delete' = 'hide'
  ) => {
    try {
      // 发送自定义事件通知画布清理布尔组结果
      const event = new CustomEvent('boolean-group-result-hide', {
        detail: {
          groupId: groupId,
          action: action, // 'hide' 表示临时隐藏，'delete' 表示删除操作
        },
      })

      document.dispatchEvent(event)

      const actionText = action === 'delete' ? '清理' : '隐藏'
      console.log(`🧹 已发送${actionText}画布结果的通知: ${groupId}`)
    } catch (error) {
      console.error('清理画布布尔组结果失败:', error)
    }
  }

  private toggleGroupExpansion = (groupId: string) => {
    const expanded = new Set(this.state.expandedGroups)
    if (expanded.has(groupId)) {
      expanded.delete(groupId)
    } else {
      expanded.add(groupId)
    }
    this.state.expandedGroups = expanded
    this.update()
  }

  private selectGroup = (groupId: string) => {
    this.state.selectedGroupId = groupId
    this.update()
  }

  private changeOperation = (groupId: string, operation: BooleanOpType) => {
    const group = evaluationPipeline.getBooleanGroup(groupId)
    if (group) {
      group.operation = operation
      this.state.message = `已更改为${this.getOperationName(operation)}运算`

      // 🔥 修复：运算类型更改后立即触发重新计算
      console.log(`🔄 运算类型更改为${this.getOperationName(operation)}，触发重新计算`)
      evaluationPipeline.scheduleEvaluation(groupId, 'high')

      this.update()
    }
  }

  private toggleVisibility = (groupId: string) => {
    const group = evaluationPipeline.getBooleanGroup(groupId)
    if (group) {
      group.visible = !group.visible
      this.state.message = `布尔组${group.visible ? '显示' : '隐藏'}`

      // 🔥 新增：手动触发画布显示状态更新
      if (group.visible && group.resultCache) {
        // 显示布尔组结果
        this.displayBooleanGroupResultOnCanvas(
          groupId,
          group.name,
          group.resultCache,
          group.operation
        )
      } else {
        // 隐藏布尔组结果
        this.hideBooleanGroupResultOnCanvas(groupId, 'hide')
      }

      this.update()
    }
  }

  // 显示布尔组结果到画布
  private displayBooleanGroupResultOnCanvas = (
    groupId: string,
    groupName: string,
    pathData: string,
    operation: string
  ) => {
    try {
      // 发送显示布尔组结果的事件
      const event = new CustomEvent('boolean-group-result', {
        detail: {
          groupId: groupId,
          groupName: groupName,
          pathData: pathData,
          operation: operation,
          visible: true,
          enabled: true,
        },
      })

      document.dispatchEvent(event)

      console.log(`🖼️ 已发送显示布尔组结果的通知: ${groupName}`)
    } catch (error) {
      console.error('显示布尔组结果失败:', error)
    }
  }

  private toggleLock = (groupId: string) => {
    const group = evaluationPipeline.getBooleanGroup(groupId)
    if (group) {
      group.locked = !group.locked
      this.state.message = `布尔组${group.locked ? '锁定' : '解锁'}`
      this.update()
    }
  }

  private toggleEnabled = (groupId: string) => {
    const group = evaluationPipeline.getBooleanGroup(groupId)
    if (group) {
      group.enabled = !group.enabled
      this.state.message = `布尔组实时计算已${group.enabled ? '启用' : '禁用'}`

      // 🔥 新增：根据启用状态更新画布显示
      if (group.enabled) {
        // 启用时，立即触发计算
        evaluationPipeline.scheduleEvaluation(groupId, 'high')

        // 如果有缓存结果且可见，立即显示
        if (group.visible && group.resultCache) {
          this.displayBooleanGroupResultOnCanvas(
            groupId,
            group.name,
            group.resultCache,
            group.operation
          )
        }
      } else {
        // 禁用时，隐藏画布结果
        this.hideBooleanGroupResultOnCanvas(groupId, 'hide')
      }

      this.update()
    }
  }

  private getStatusIcon(status: string): string {
    const icons: Record<string, string> = {
      clean: '✅',
      dirty: '🔄',
      computing: '⚡',
      error: '❌',
    }
    return icons[status] || '❓'
  }

  // 将图形类型转换为 ElementData 支持的类型
  private convertShapeTypeToElementType(shapeType: string): string {
    // 根据原始图形类型映射到 ElementData 支持的类型
    const typeMap: Record<string, string> = {
      rect: 'rectangle',
      circle: 'circle',
      ellipse: 'circle', // 椭圆也映射为 circle，通过 radiusX/radiusY 区分
      line: 'line',
      path: 'path',
      // 复杂图形统一映射为 path
      triangle: 'path',
      pentagon: 'path',
      hexagon: 'path',
      star: 'path',
      heart: 'path',
      diamond: 'path',
      arrow: 'path',
      polygon: 'path',
    }

    return typeMap[shapeType] || 'path'
  }

  // 从布尔运算操作创建布尔组
  private createBooleanGroupFromOperation(operation: BooleanOpType): string | null {
    const operationNames = {
      union: '并集',
      intersect: '交集',
      subtract: '差集',
      xor: '异或',
    }

    const groupName = `布尔组 (${operationNames[operation]})`
    const groupId = this.createBooleanGroupFromShapes(
      operation,
      this.state.selectedShapes,
      groupName
    )

    if (groupId) {
      this.state.message = `已创建${operationNames[operation]}布尔组，实时计算已启用！`
      this.state.selectedGroupId = groupId
      this.state.expandedGroups = new Set([...this.state.expandedGroups, groupId])

      // 切换到布尔组标签页
      this.state.activeTab = 'groups'
      this.setupBooleanGroupListeners()
      this.loadBooleanGroups()
      this.update()
    } else {
      this.state.message = `创建${operationNames[operation]}布尔组失败`
      this.update()
    }

    return groupId
  }

  // 已移除 createBooleanGroupDirectly 方法，现在使用传统布尔运算

  // 从选中的图形直接创建布尔组
  private createBooleanGroupFromShapes(
    operation: BooleanOpType,
    shapes: any[], // 这里实际接收的是已经提取过的图形信息
    groupName?: string
  ): string | null {
    try {
      // shapes 已经是提取过的图形信息，不需要再次调用 extractShapeInfo
      const shapeInfos = shapes

      // 转换为 ElementData 格式
      const elementDataList = shapeInfos.map((shapeInfo, index) => {
        // 保留原始图形类型，不统一转换为 path
        const originalType = shapeInfo.type
        const elementType = this.convertShapeTypeToElementType(originalType)

        const elementData: any = {
          id: shapeInfo.id,
          type: elementType,
          name: `元素 ${index + 1}`,
          attrs: {
            // 根据图形类型设置不同的属性
            ...(originalType === 'path' && shapeInfo.pathData && { d: shapeInfo.pathData }),
            width: shapeInfo.width,
            height: shapeInfo.height,
            radius: shapeInfo.radius,
            radiusX: shapeInfo.radiusX,
            radiusY: shapeInfo.radiusY,
          },
          style: {
            fill: '#3b82f6',
            stroke: '#1e40af',
            strokeWidth: 2,
          },
          transform: {
            x: shapeInfo.x,
            y: shapeInfo.y,
            rotation: shapeInfo.rotation,
            scaleX: shapeInfo.scaleX,
            scaleY: shapeInfo.scaleY,
          },
          layerId: 'default-layer',
          visible: true,
          locked: false,
          metadata: {
            originalType: originalType,
          },
        }
        return elementData
      })

      console.log('🔧 创建布尔组，元素数据:', elementDataList)

      // 创建布尔组并直接传入元素数据
      const groupId = evaluationPipeline.createBooleanGroupWithData(
        elementDataList,
        operation,
        groupName || '新建布尔组'
      )

      return groupId
    } catch (error) {
      console.error('创建布尔组失败:', error)
      return null
    }
  }

  override render() {
    return (
      <div style="display: flex; flex-direction: column; height: 100%; min-height: 0;">
        {/* 标签页切换 */}
        <div style="display: flex; border-bottom: 1px solid var(--color-border-primary); background: var(--color-bg-secondary);">
          <button
            style={`flex: 1; padding: 12px 16px; border: none; background: ${
              this.state.activeTab === 'operations' ? 'var(--color-bg-primary)' : 'transparent'
            }; color: ${
              this.state.activeTab === 'operations'
                ? 'var(--color-text-primary)'
                : 'var(--color-text-secondary)'
            }; font-size: 13px; font-weight: 500; cursor: pointer; border-bottom: 2px solid ${
              this.state.activeTab === 'operations' ? 'var(--color-accent)' : 'transparent'
            }; transition: all 0.15s ease;`}
            onClick={() => {
              this.state.activeTab = 'operations'
              this.update()
            }}
          >
            <svg
              style="width: 16px; height: 16px; margin-right: 6px;"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011-1V7.414l-5.707 5.707a1 1 0 01-1.414 0L3 7.414V9a1 1 0 01-1 1H1a2 2 0 110-4h1a1 1 0 001-1V4a2 2 0 114 0z"
              />
            </svg>
            布尔运算
          </button>
          <button
            style={`flex: 1; padding: 12px 16px; border: none; background: ${
              this.state.activeTab === 'groups' ? 'var(--color-bg-primary)' : 'transparent'
            }; color: ${
              this.state.activeTab === 'groups'
                ? 'var(--color-text-primary)'
                : 'var(--color-text-secondary)'
            }; font-size: 13px; font-weight: 500; cursor: pointer; border-bottom: 2px solid ${
              this.state.activeTab === 'groups' ? 'var(--color-accent)' : 'transparent'
            }; transition: all 0.15s ease;`}
            onClick={() => {
              this.state.activeTab = 'groups'
              this.setupBooleanGroupListeners()
              this.loadBooleanGroups()
              this.update()
            }}
          >
            <svg
              style="width: 16px; height: 16px; margin-right: 6px;"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
              />
            </svg>
            布尔组
          </button>
          {/* <button
            style={`flex: 1; padding: 12px 16px; border: none; background: ${
              this.state.activeTab === 'shapeBuilder' ? '#ffffff' : 'transparent'
            }; color: ${
              this.state.activeTab === 'shapeBuilder' ? '#1f2937' : '#6b7280'
            }; font-size: 13px; font-weight: 500; cursor: pointer; border-bottom: 2px solid ${
              this.state.activeTab === 'shapeBuilder' ? '#3b82f6' : 'transparent'
            }; transition: all 0.15s ease;`}
            onClick={() => {
              this.state.activeTab = 'shapeBuilder'
              // this.setupShapeBuilderListeners()
              // this.loadShapeBuilder()
              this.update()
            }}
          >
            ⚙️ 形状生成器
          </button> */}
        </div>

        {/* 标签页内容 */}
        <div
          style="flex: 1; overflow: hidden; overscroll-behavior: contain; min-height: 0;"
          onWheel={e => e.stopPropagation()}
          onScroll={e => e.stopPropagation()}
        >
          {this.state.activeTab === 'operations' && this.renderOperationsTab()}
          {this.state.activeTab === 'groups' && this.renderGroupsTab()}
          {/* {this.state.activeTab === 'shapeBuilder' && this.renderShapeBuilderTab()} */}
        </div>
      </div>
    )
  }

  private renderOperationsTab() {
    // 模式切换下拉框
    const modeSelect = (
      <div class="mode-select-container">
        <div class="mode-select-label">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
          模式
        </div>
        <select
          value={this.booleanMode}
          onChange={this.handleModeChange}
          class="mode-select-dropdown"
        >
          <option value="realtime">Realtime（极速）</option>
          <option value="high-precision">High-Precision（高精度）</option>
        </select>
      </div>
    )

    return (
      <div
        style="padding: 16px; height: 100%; overflow-y: auto; overscroll-behavior: contain;"
        onWheel={e => e.stopPropagation()}
        onScroll={e => e.stopPropagation()}
      >
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
          <h2 style="font-size: 18px; font-weight: 600; color: #1f2937; margin: 0; display: flex; align-items: center;">
            <svg
              style="width: 20px; height: 20px; margin-right: 8px; color: #64748b;"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011-1V7.414l-5.707 5.707a1 1 0 01-1.414 0L3 7.414V9a1 1 0 01-1 1H1a2 2 0 110-4h1a1 1 0 001-1V4a2 2 0 114 0z"
              />
            </svg>
            布尔运算
          </h2>
        </div>

        {/* 模式切换下拉框 */}
        {modeSelect}

        {/* 缓存命中提示 */}
        {this.state.cacheHitFlash && (
          <div
            style={{
              background: '#e5e7eb',
              color: '#6b7280',
              borderRadius: '6px',
              padding: '6px 16px',
              marginBottom: '12px',
              fontWeight: 500,
              fontSize: '15px',
              textAlign: 'center',
              animation: 'cache-flash 1s linear',
              boxShadow: '0 0 8px 0 #d1d5db',
            }}
          >
            <svg
              style="width: 16px; height: 16px; margin-right: 6px; color: #10b981;"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13 10V3L4 14h7v7l9-11h-7z"
              />
            </svg>
            命中缓存，极速返回
          </div>
        )}
        <style>{`
          @keyframes cache-flash {
            0% { opacity: 1; }
            20% { opacity: 0.5; }
            40% { opacity: 1; }
            60% { opacity: 0.5; }
            80% { opacity: 1; }
            100% { opacity: 0.7; }
          }
          @keyframes spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
          .mode-select-container {
            margin-bottom: var(--space-3);
            display: flex;
            align-items: center;
            gap: var(--space-2);
            padding: var(--space-2) var(--space-3);
            background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
            border-radius: var(--radius-lg);
            border: 1px solid #e2e8f0;
            box-shadow: var(--shadow-sm);
          }
          .mode-select-label {
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-semibold);
            color: #374151;
            display: flex;
            align-items: center;
            gap: var(--space-1);
          }
          .mode-select-label svg {
            color: var(--color-accent);
          }
          .mode-select-dropdown {
            padding: var(--space-2) var(--space-3);
            border-radius: var(--radius-md);
            border: 1px solid #cbd5e1;
            background-color: #ffffff;
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-medium);
            color: #374151;
            cursor: pointer;
            transition: all 0.2s ease;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
            min-width: 140px;
            outline: none;
          }
          .mode-select-dropdown:hover {
            border-color: #8b5cf6;
            box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.1);
          }
          .mode-select-dropdown:focus {
            border-color: #8b5cf6;
            box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.1);
          }
        `}</style>
        {/* 路径处理信息面板 */}
        <PathProcessPanel />

        {/* 性能监控显示 */}
        <div style="background: var(--color-bg-secondary); border: 1px solid var(--color-border-primary); padding: var(--space-3); border-radius: var(--radius-md); margin-bottom: var(--space-4);">
          <div style="display: flex; align-items: center; margin-bottom: 8px;">
            <h3 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); color: var(--color-text-primary); margin: 0; flex-grow: 1; display: flex; align-items: center;">
              <svg
                style="width: 18px; height: 18px; margin-right: 6px; color: var(--color-accent);"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                />
              </svg>
              性能监控
            </h3>
            {this.state.isOperating && (
              <span style="font-size: var(--font-size-xs); color: var(--color-accent); animation: pulse 2s infinite; display: flex; align-items: center;">
                <svg
                  style="width: 12px; height: 12px; margin-right: 4px; animation: spin 1s linear infinite;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                运算中...
              </span>
            )}
          </div>

          {/* 当前操作状态 */}
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); margin-bottom: var(--space-2);">
            <div style="background: var(--color-bg-primary); padding: var(--space-2); border-radius: var(--radius-sm); border: 1px solid var(--color-border-primary);">
              <div style="font-size: var(--font-size-xs); color: var(--color-text-secondary); font-weight: var(--font-weight-semibold);">
                当前状态
              </div>
              <div style="font-size: var(--font-size-base); color: var(--color-text-primary);">
                {this.state.isOperating ? '运算中' : '空闲'}
              </div>
            </div>
            <div style="background: var(--color-bg-primary); padding: var(--space-2); border-radius: var(--radius-sm); border: 1px solid var(--color-border-primary);">
              <div style="font-size: var(--font-size-xs); color: var(--color-text-secondary); font-weight: var(--font-weight-semibold);">
                上次耗时
              </div>
              <div style="font-size: var(--font-size-base); color: var(--color-text-primary);">
                {this.state.lastOperationDuration !== null
                  ? `${this.state.lastOperationDuration.toFixed(0)}ms`
                  : '无数据'}
              </div>
            </div>
          </div>

          {/* 实时性能指标 */}
          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: var(--space-2); margin-bottom: var(--space-2);">
            <div style="background: var(--color-bg-primary); padding: var(--space-2); border-radius: var(--radius-sm); border: 1px solid var(--color-border-primary);">
              <div style="font-size: var(--font-size-xs); color: var(--color-text-secondary); font-weight: var(--font-weight-semibold);">
                FPS
              </div>
              <div style="font-size: var(--font-size-base); color: var(--color-text-primary);">
                {this.state.fps}
              </div>
            </div>
            <div style="background: var(--color-bg-primary); padding: var(--space-2); border-radius: var(--radius-sm); border: 1px solid var(--color-border-primary);">
              <div style="font-size: var(--font-size-xs); color: var(--color-text-secondary); font-weight: var(--font-weight-semibold);">
                帧时间
              </div>
              <div style="font-size: var(--font-size-base); color: var(--color-text-primary);">
                {this.state.frameTime.toFixed(1)}ms
              </div>
            </div>
            <div style="background: var(--color-bg-primary); padding: var(--space-2); border-radius: var(--radius-sm); border: 1px solid var(--color-border-primary);">
              <div style="font-size: var(--font-size-xs); color: var(--color-text-secondary); font-weight: var(--font-weight-semibold);">
                内存
              </div>
              <div style="font-size: var(--font-size-base); color: var(--color-text-primary);">
                {this.state.memoryUsage ? `${this.state.memoryUsage.toFixed(1)}MB` : 'N/A'}
              </div>
            </div>
          </div>

          {/* 最近操作历史 */}
          {this.state.operationHistory.length > 0 && (
            <div style="margin-top: var(--space-2);">
              <div style="font-size: var(--font-size-xs); color: var(--color-text-secondary); font-weight: var(--font-weight-semibold); margin-bottom: var(--space-1);">
                最近操作记录:
              </div>
              <div style="max-height: 120px; overflow-y: auto; background: var(--color-bg-primary); border-radius: var(--radius-sm); border: 1px solid var(--color-border-primary); padding: var(--space-2);">
                {this.state.operationHistory.slice(0, 5).map((record, index) => {
                  const timeColor = record.timeout
                    ? '#dc2626'
                    : record.duration > 300
                    ? '#f59e0b'
                    : '#059669'
                  const complexityColor =
                    record.complexityScore && record.complexityScore > 70
                      ? '#dc2626'
                      : record.complexityScore && record.complexityScore > 40
                      ? '#f59e0b'
                      : '#059669'

                  return (
                    <div
                      key={index}
                      style="display: flex; justify-content: space-between; align-items: center; padding: 2px 0; border-bottom: 1px solid #f3f4f6;"
                    >
                      <span style="font-size: 11px; color: #6b7280; flex: 1;">
                        {record.operation}
                      </span>
                      <div style="display: flex; align-items: center; gap: 4px;">
                        <span style={`font-size: 11px; color: ${timeColor}; font-weight: 500;`}>
                          {record.duration.toFixed(0)}ms
                          {record.timeout && ' (超时)'}
                        </span>
                        {record.workerTime && (
                          <span style="font-size: 10px; color: #3b82f6;">
                            W:{record.workerTime.toFixed(0)}ms
                          </span>
                        )}
                        {record.wasmTime && (
                          <span style="font-size: 10px; color: #8b5cf6;">
                            C:{record.wasmTime.toFixed(0)}ms
                          </span>
                        )}
                        {record.complexityScore !== undefined && (
                          <span style={`font-size: 10px; color: ${complexityColor};`}>
                            复杂度: {record.complexityScore.toFixed(0)}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* 变换数据展示区域 */}
        {this.state.currentTransformData && (
          <div
            class={`transform-data-card ${this.state.isTransforming ? 'transform-active' : ''}`}
            style="background: #f0f9ff; border: 1px solid #0ea5e9; border-radius: 8px; margin-bottom: 16px; padding: 12px;"
          >
            <div style="display: flex; align-items: center; margin-bottom: 8px;">
              <h3 style="font-size: 16px; font-weight: 600; color: #0c4a6e; margin: 0; flex-grow: 1;">
                📊 变换数据
              </h3>
              {this.state.isTransforming && (
                <span class="transform-indicator" style="font-size: 12px; color: #0ea5e9;">
                  <svg
                    style="width: 12px; height: 12px; margin-right: 4px; animation: spin 1s linear infinite;"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                    />
                  </svg>
                  变换中
                </span>
              )}
            </div>

            {/* 位置信息 */}
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
              <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #bae6fd;">
                <div style="font-size: 11px; color: #0284c7; font-weight: 600;">位置 X</div>
                <div class="transform-value" style="font-size: 14px; color: #0c4a6e;">
                  {this.state.currentTransformData.position.x.toFixed(1)}px
                </div>
              </div>
              <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #bae6fd;">
                <div style="font-size: 11px; color: #0284c7; font-weight: 600;">位置 Y</div>
                <div class="transform-value" style="font-size: 14px; color: #0c4a6e;">
                  {this.state.currentTransformData.position.y.toFixed(1)}px
                </div>
              </div>
            </div>

            {/* 缩放信息 */}
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
              <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #bae6fd;">
                <div style="font-size: 11px; color: #0284c7; font-weight: 600;">缩放 X</div>
                <div class="transform-value" style="font-size: 14px; color: #0c4a6e;">
                  {this.state.currentTransformData.scale.x.toFixed(3)}
                </div>
              </div>
              <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #bae6fd;">
                <div style="font-size: 11px; color: #0284c7; font-weight: 600;">缩放 Y</div>
                <div class="transform-value" style="font-size: 14px; color: #0c4a6e;">
                  {this.state.currentTransformData.scale.y.toFixed(3)}
                </div>
              </div>
            </div>

            {/* 旋转角度 */}
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
              <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #bae6fd;">
                <div style="font-size: 11px; color: #0284c7; font-weight: 600;">角度 (度)</div>
                <div class="transform-value" style="font-size: 14px; color: #0c4a6e;">
                  {this.state.currentTransformData.rotation.toFixed(3)}°
                </div>
              </div>
              <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #bae6fd;">
                <div style="font-size: 11px; color: #0284c7; font-weight: 600;">角度 (弧度)</div>
                <div class="transform-value" style="font-size: 14px; color: #0c4a6e;">
                  {((this.state.currentTransformData.rotation * 180) / Math.PI).toFixed(1)}
                </div>
              </div>
            </div>

            {/* 边界框信息 */}
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
              <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #bae6fd;">
                <div style="font-size: 11px; color: #0284c7; font-weight: 600;">边界宽度</div>
                <div class="transform-value" style="font-size: 14px; color: #0c4a6e;">
                  {this.state.currentTransformData.bounds.width.toFixed(1)}px
                </div>
              </div>
              <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #bae6fd;">
                <div style="font-size: 11px; color: #0284c7; font-weight: 600;">边界高度</div>
                <div class="transform-value" style="font-size: 14px; color: #0c4a6e;">
                  {this.state.currentTransformData.bounds.height.toFixed(1)}px
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 统一性能监控面板 - 已隐藏 */}
        <div style="margin-bottom: 20px; padding: 12px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; display: none;">
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px; color: #374151;">
            📊 统一性能监控
          </h3>

          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: 8px; margin-bottom: 12px;">
            <div style="background: white; padding: 8px; border-radius: 6px; border: 1px solid #e2e8f0;">
              <div style="font-size: 11px; color: #64748b; font-weight: 600;">状态</div>
              <div
                style={`font-size: 14px; font-weight: 600; ${
                  this.state.isOperating ? 'color: #f59e0b;' : 'color: #10b981;'
                }`}
              >
                {this.state.isOperating ? (
                  <>
                    <svg
                      style="width: 12px; height: 12px; margin-right: 4px; animation: spin 1s linear infinite;"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                    运算中
                  </>
                ) : (
                  <>
                    <svg
                      style="width: 12px; height: 12px; margin-right: 4px; color: #10b981;"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    空闲
                  </>
                )}
              </div>
            </div>
            <div style="background: white; padding: 8px; border-radius: 6px; border: 1px solid #e2e8f0;">
              <div style="font-size: 11px; color: #64748b; font-weight: 600;">FPS</div>
              <div
                style={`font-size: 14px; font-weight: 600; ${
                  this.state.fps < 30
                    ? 'color: #ef4444;'
                    : this.state.fps < 50
                    ? 'color: #f59e0b;'
                    : 'color: #10b981;'
                }`}
              >
                {this.state.fps}
              </div>
            </div>
            <div style="background: white; padding: 8px; border-radius: 6px; border: 1px solid #e2e8f0;">
              <div style="font-size: 11px; color: #64748b; font-weight: 600;">上次耗时</div>
              <div
                style={`font-size: 14px; font-weight: 600; ${
                  this.state.lastOperationDuration && this.state.lastOperationDuration > 500
                    ? 'color: #ef4444;'
                    : this.state.lastOperationDuration && this.state.lastOperationDuration > 300
                    ? 'color: #f59e0b;'
                    : 'color: #10b981;'
                }`}
              >
                {this.state.lastOperationDuration
                  ? `${this.state.lastOperationDuration.toFixed(1)}ms`
                  : '-'}
              </div>
            </div>
            <div style="background: white; padding: 8px; border-radius: 6px; border: 1px solid #e2e8f0;">
              <div style="font-size: 11px; color: #64748b; font-weight: 600;">内存使用</div>
              <div style="font-size: 14px; font-weight: 600; color: #374151;">
                {this.state.memoryUsage ? `${this.state.memoryUsage.toFixed(1)}MB` : 'N/A'}
              </div>
            </div>
          </div>

          {/* 操作历史 */}
          {this.state.operationHistory.length > 0 && (
            <div style="margin-bottom: 12px;">
              <div style="font-size: 11px; color: #64748b; font-weight: 600; margin-bottom: 6px;">
                最近操作
              </div>
              <div style="max-height: 120px; overflow-y: auto;">
                {this.state.operationHistory.slice(0, 3).map((op, index) => (
                  <div
                    key={index}
                    style="background: white; padding: 6px 8px; border-radius: 4px; margin-bottom: 4px; border: 1px solid #e2e8f0; font-size: 12px;"
                  >
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                      <span style="color: #374151;">{op.operation}</span>
                      <span
                        style={`font-weight: 600; ${
                          op.duration > 500
                            ? 'color: #ef4444;'
                            : op.duration > 300
                            ? 'color: #f59e0b;'
                            : 'color: #10b981;'
                        }`}
                      >
                        {op.duration.toFixed(1)}ms
                      </span>
                    </div>
                    {op.complexityScore && (
                      <div style="font-size: 10px; color: #64748b; margin-top: 2px;">
                        复杂度: {op.complexityScore.toFixed(1)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style="font-size: 12px; color: #64748b; text-align: center;">
            所有性能数据已整合到统一监控系统中，详细日志请查看控制台
          </div>
        </div>

        {/* 布尔运算按钮 */}
        <div style="margin-bottom: var(--space-5);">
          <h3 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); margin-bottom: var(--space-3); color: var(--color-text-primary);">
            布尔运算操作
          </h3>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2);">
            <button
              style={`padding: var(--space-3); border-radius: var(--radius-lg); border: 2px solid; background: white; font-size: var(--font-size-base); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.2s; display: flex; flex-direction: column; align-items: center; gap: var(--space-1); ${
                this.state.canPerformBoolean
                  ? 'border-color: #10b981; color: #10b981; box-shadow: 0 2px 8px rgba(16, 185, 129, 0.15);'
                  : 'border-color: var(--color-border-primary); color: var(--color-text-tertiary); cursor: not-allowed'
              }`}
              onMouseEnter={e => {
                if (this.state.canPerformBoolean) {
                  e.currentTarget.style.borderColor = '#059669'
                  e.currentTarget.style.backgroundColor = 'rgba(16, 185, 129, 0.1)'
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(16, 185, 129, 0.25)'
                  e.currentTarget.style.transform = 'translateY(-1px)'
                }
              }}
              onMouseLeave={e => {
                if (this.state.canPerformBoolean) {
                  e.currentTarget.style.borderColor = '#10b981'
                  e.currentTarget.style.backgroundColor = 'white'
                  e.currentTarget.style.boxShadow = '0 2px 8px rgba(16, 185, 129, 0.15)'
                  e.currentTarget.style.transform = 'translateY(0)'
                }
              }}
              disabled={!this.state.canPerformBoolean}
              onClick={() => this.performBooleanOp('union', false)}
              title="并集 (Union)"
            >
              <svg
                style="width: 20px; height: 20px; color: currentColor;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v16m8-8H4"
                />
              </svg>
              <span style="font-size: var(--font-size-sm);">并集</span>
            </button>

            <button
              style={`padding: var(--space-3); border-radius: var(--radius-lg); border: 2px solid; background: white; font-size: var(--font-size-base); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.2s; display: flex; flex-direction: column; align-items: center; gap: var(--space-1); ${
                this.state.canPerformBoolean
                  ? 'border-color: #06b6d4; color: #06b6d4; box-shadow: 0 2px 8px rgba(6, 182, 212, 0.15);'
                  : 'border-color: var(--color-border-primary); color: var(--color-text-tertiary); cursor: not-allowed'
              }`}
              onMouseEnter={e => {
                if (this.state.canPerformBoolean) {
                  e.currentTarget.style.borderColor = '#0891b2'
                  e.currentTarget.style.backgroundColor = 'rgba(6, 182, 212, 0.1)'
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(6, 182, 212, 0.25)'
                  e.currentTarget.style.transform = 'translateY(-1px)'
                }
              }}
              onMouseLeave={e => {
                if (this.state.canPerformBoolean) {
                  e.currentTarget.style.borderColor = '#06b6d4'
                  e.currentTarget.style.backgroundColor = 'white'
                  e.currentTarget.style.boxShadow = '0 2px 8px rgba(6, 182, 212, 0.15)'
                  e.currentTarget.style.transform = 'translateY(0)'
                }
              }}
              disabled={!this.state.canPerformBoolean}
              onClick={() => this.performBooleanOp('intersect', false)}
              title="交集 (Intersect)"
            >
              <svg
                style="width: 20px; height: 20px; color: currentColor;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <circle cx="8" cy="8" r="3" />
                <circle cx="16" cy="16" r="3" />
                <path d="M8 8l8 8" />
              </svg>
              <span style="font-size: var(--font-size-sm);">交集</span>
            </button>

            <button
              style={`padding: var(--space-3); border-radius: var(--radius-lg); border: 2px solid; background: white; font-size: var(--font-size-base); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.2s; display: flex; flex-direction: column; align-items: center; gap: var(--space-1); ${
                this.state.canPerformBoolean
                  ? 'border-color: #f59e0b; color: #f59e0b; box-shadow: 0 2px 8px rgba(245, 158, 11, 0.15);'
                  : 'border-color: var(--color-border-primary); color: var(--color-text-tertiary); cursor: not-allowed'
              }`}
              onMouseEnter={e => {
                if (this.state.canPerformBoolean) {
                  e.currentTarget.style.borderColor = '#d97706'
                  e.currentTarget.style.backgroundColor = 'rgba(245, 158, 11, 0.1)'
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(245, 158, 11, 0.25)'
                  e.currentTarget.style.transform = 'translateY(-1px)'
                }
              }}
              onMouseLeave={e => {
                if (this.state.canPerformBoolean) {
                  e.currentTarget.style.borderColor = '#f59e0b'
                  e.currentTarget.style.backgroundColor = 'white'
                  e.currentTarget.style.boxShadow = '0 2px 8px rgba(245, 158, 11, 0.15)'
                  e.currentTarget.style.transform = 'translateY(0)'
                }
              }}
              disabled={!this.state.canPerformBoolean}
              onClick={() => this.performBooleanOp('subtract', false)}
              title="差集 (Subtract)"
            >
              <svg
                style="width: 20px; height: 20px; color: currentColor;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M20 12H4m8-8v16m8-8a8 8 0 01-8 8 8 8 0 01-8-8 8 8 0 018-8"
                />
              </svg>
              <span style="font-size: var(--font-size-sm);">差集</span>
            </button>

            <button
              style={`padding: var(--space-3); border-radius: var(--radius-lg); border: 2px solid; background: white; font-size: var(--font-size-base); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.2s; display: flex; flex-direction: column; align-items: center; gap: var(--space-1); ${
                this.state.canPerformBoolean
                  ? 'border-color: #8b5cf6; color: #8b5cf6; box-shadow: 0 2px 8px rgba(139, 92, 246, 0.15);'
                  : 'border-color: var(--color-border-primary); color: var(--color-text-tertiary); cursor: not-allowed'
              }`}
              onMouseEnter={e => {
                if (this.state.canPerformBoolean) {
                  e.currentTarget.style.borderColor = '#7c3aed'
                  e.currentTarget.style.backgroundColor = 'rgba(139, 92, 246, 0.1)'
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(139, 92, 246, 0.25)'
                  e.currentTarget.style.transform = 'translateY(-1px)'
                }
              }}
              onMouseLeave={e => {
                if (this.state.canPerformBoolean) {
                  e.currentTarget.style.borderColor = '#8b5cf6'
                  e.currentTarget.style.backgroundColor = 'white'
                  e.currentTarget.style.boxShadow = '0 2px 8px rgba(139, 92, 246, 0.15)'
                  e.currentTarget.style.transform = 'translateY(0)'
                }
              }}
              disabled={!this.state.canPerformBoolean}
              onClick={() => this.performBooleanOp('xor', false)}
              title="异或 (XOR)"
            >
              <svg
                style="width: 20px; height: 20px; color: currentColor;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <circle cx="8" cy="8" r="3" />
                <circle cx="16" cy="16" r="3" />
                <path d="M11 5l8 8M5 11l8 8" />
              </svg>
              <span style="font-size: var(--font-size-sm);">异或</span>
            </button>
          </div>
          <div style="margin-top: var(--space-2); font-size: var(--font-size-xs); color: var(--color-text-secondary);">
            提示：按 Ctrl/Cmd 的同时按 U / I / S / X 可触发并集 / 交集 / 差集 / 异或
          </div>
        </div>

        {/* Path Cleanup Section */}
        <div style="margin-bottom: 20px;">
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px; color: #374151;">
            路径工具
          </h3>
          <div style="display: grid; grid-template-columns: 1fr; gap: 8px;">
            <button
              style={`padding: var(--space-3); border-radius: var(--radius-md); border: none; font-size: var(--font-size-base); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.2s; ${
                this.state.selectedShapeCount > 0
                  ? 'background: #8b5cf6; color: white; hover:background: #7c3aed'
                  : 'background: #e5e7eb; color: #9ca3af; cursor: not-allowed'
              }`}
              disabled={this.state.selectedShapeCount === 0}
              onClick={() => applyCleanToSelectedShapes(this.state.selectedShapes)}
            >
              清理路径 (消除自相交)
            </button>
          </div>
          <div style="margin-top: 8px; font-size: 12px; color: #6b7280;">
            提示：用于修复导入的或复杂的自相交路径。
          </div>
        </div>

        {/* 状态显示 */}
        <div style="background: var(--color-bg-secondary); padding: var(--space-3); border-radius: var(--radius-md); margin-bottom: var(--space-4); border: 1px solid var(--color-border-primary);">
          <div style="font-size: var(--font-size-base); color: var(--color-text-secondary); margin-bottom: var(--space-2);">
            当前状态
          </div>
          <div style="font-size: var(--font-size-lg); color: var(--color-text-primary); font-weight: 500;">
            {this.state.message}
          </div>
          <div style="font-size: var(--font-size-base); color: var(--color-text-secondary); margin-top: var(--space-1);">
            已选择: {this.state.selectedShapeCount} 个图形 (调试: canPerformBoolean=
            {this.state.canPerformBoolean ? 'true' : 'false'})
          </div>
          <div style="font-size: var(--font-size-xs); color: var(--color-text-secondary); margin-top: var(--space-1);">
            历史记录: {historyInfo.value.total} 个快照 | 位置: {historyInfo.value.current} /{' '}
            {historyInfo.value.total}
          </div>
        </div>

        {/* 路径简化控制 */}
        <div style="margin-bottom: 20px;">
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px; color: #374151;">
            路径简化
          </h3>
          <div style="display: flex; align-items: center; margin-bottom: 8px;">
            <input
              type="checkbox"
              id="simplification-toggle"
              checked={isSimplificationEnabled.value}
              onChange={e => {
                const target = e.target as HTMLInputElement
                isSimplificationEnabled.value = target.checked
              }}
              style="margin-right: 8px;"
            />
            <label for="simplification-toggle" style="font-size: 14px; color: #374151;">
              启用路径简化 (影响所有布尔运算)
            </label>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <input
              type="range"
              min="0"
              max="10"
              step="0.1"
              value={simplificationTolerance.value}
              onInput={e => {
                const target = e.target as HTMLInputElement
                simplificationTolerance.value = parseFloat(target.value)
              }}
              disabled={!isSimplificationEnabled.value}
              style="width: 100%;"
            />
            <span style="font-size: 14px; color: #374151; min-width: 40px;">
              {simplificationTolerance.value.toFixed(1)}
            </span>
          </div>
        </div>

        {/* 辅助功能控制 */}
        <div style="margin-bottom: var(--space-5);">
          <h3 style="font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); margin-bottom: var(--space-3); color: var(--color-text-primary); display: flex; align-items: center;">
            <svg
              style="width: 18px; height: 18px; margin-right: var(--space-2); color: var(--color-accent);"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13 10V3L4 14h7v7l9-11h-7z"
              />
            </svg>
            辅助功能
          </h3>
          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: var(--space-2); margin-bottom: var(--space-3);">
            <button
              style={`padding: var(--space-3); border-radius: var(--radius-md); border: 1px solid var(--color-border-primary); font-size: var(--font-size-base); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.2s; ${
                this.state.snapEnabled
                  ? 'background: var(--color-accent); color: var(--color-text-inverse); box-shadow: var(--shadow-sm);'
                  : 'background: var(--color-bg-primary); color: var(--color-text-secondary);'
              }`}
              onClick={this.toggleSnap}
            >
              <div style="display: flex; align-items: center; justify-content: center; gap: var(--space-1);">
                <svg
                  style="width: 16px; height: 16px; color: currentColor;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M17.657 16.657l-4.243 4.243a2 2 0 01-2.827 0l-4.244-4.243a3 3 0 010-4.243l1.414-1.414a2 2 0 012.828 0l1.415 1.414a2 2 0 002.828 0l1.414-1.414a3 3 0 014.243 0l1.414 1.414a3 3 0 010 4.243z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12l2 2 4-4"
                  />
                </svg>
                <span style="font-size: var(--font-size-sm);">
                  {this.state.snapEnabled ? '吸附: 开' : '吸附: 关'}
                </span>
              </div>
            </button>

            <button
              style={`padding: var(--space-3); border-radius: var(--radius-md); border: 1px solid var(--color-border-primary); font-size: var(--font-size-base); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.2s; ${
                this.state.guidesEnabled
                  ? 'background: var(--color-accent); color: var(--color-text-inverse); box-shadow: var(--shadow-sm);'
                  : 'background: var(--color-bg-primary); color: var(--color-text-secondary);'
              }`}
              onClick={this.toggleGuides}
            >
              <div style="display: flex; align-items: center; justify-content: center; gap: var(--space-1);">
                <svg
                  style="width: 16px; height: 16px; color: currentColor;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M17 3v2a2 2 0 01-2 2H5a2 2 0 00-2 2v6a2 2 0 002 2h2M17 21v-2a2 2 0 012-2h4a2 2 0 002-2V9a2 2 0 00-2-2h-2"
                  />
                </svg>
                <span style="font-size: var(--font-size-sm);">
                  {this.state.guidesEnabled ? '辅助线: 开' : '辅助线: 关'}
                </span>
              </div>
            </button>

            <button
              style={`padding: var(--space-3); border-radius: var(--radius-md); border: 1px solid var(--color-border-primary); font-size: var(--font-size-base); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.2s; ${
                this.state.goldenRatioEnabled
                  ? 'background: var(--color-accent); color: var(--color-text-inverse); box-shadow: var(--shadow-sm);'
                  : 'background: var(--color-bg-primary); color: var(--color-text-secondary);'
              }`}
              onClick={this.toggleGoldenRatio}
              title="黄金比例吸附 (0.382, 0.618)"
            >
              <div style="display: flex; align-items: center; justify-content: center; gap: var(--space-1);">
                <svg
                  style="width: 16px; height: 16px; color: currentColor;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"
                  />
                </svg>
                <span style="font-size: var(--font-size-sm);">
                  {this.state.goldenRatioEnabled ? '黄金: 开' : '黄金: 关'}
                </span>
              </div>
            </button>
          </div>

          {/* 功能说明 */}
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; margin-bottom: 8px;">
            <div style="font-size: 12px; color: #64748b; line-height: 1.4;">
              <div style="display: flex; align-items: center; gap: 4px; margin-bottom: 4px;">
                <span
                  style={`width: 6px; height: 6px; border-radius: 50%; background: ${
                    this.state.snapEnabled ? '#10b981' : '#9ca3af'
                  };`}
                ></span>
                <span style="font-weight: 500;">移动吸附:</span>{' '}
                拖拽时自动吸附到其他图形的边界、中心点
              </div>
              <div style="display: flex; align-items: center; gap: 4px; margin-bottom: 4px;">
                <span
                  style={`width: 6px; height: 6px; border-radius: 50%; background: ${
                    this.state.guidesEnabled ? '#3b82f6' : '#9ca3af'
                  };`}
                ></span>
                <span style="font-weight: 500;">辅助线:</span> 显示对齐辅助线和吸附点指示器
              </div>
              <div style="display: flex; align-items: center; gap: 4px;">
                <span
                  style={`width: 6px; height: 6px; border-radius: 50%; background: ${
                    this.state.goldenRatioEnabled ? '#fbbf24' : '#9ca3af'
                  };`}
                ></span>
                <span style="font-weight: 500;">黄金比例:</span> 按黄金比例 (38.2%, 61.8%) 智能吸附
              </div>
            </div>
          </div>
        </div>

        {/* 工具按钮 - 已隐藏 */}
        <div style="margin-bottom: 20px; display: none;">
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px; color: #374151;">
            工具操作
          </h3>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <button
              style="padding: 10px; border-radius: 6px; border: 1px solid #d1d5db; background: white; color: #374151; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; hover:background: #f9fafb;"
              onClick={this.generateTestShapes}
            >
              🎨 生成测试图形
            </button>

            <button
              style="padding: var(--space-3); border-radius: var(--radius-md); border: 1px solid var(--color-border-primary); background: white; color: #7c3aed; font-size: var(--font-size-base); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.2s; hover:background: rgba(139, 92, 246, 0.1);"
              onClick={this.clearSelection}
            >
              <svg
                style="width: 14px; height: 14px; margin-right: var(--space-2); color: currentColor;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
              清除选择
            </button>

            <button
              style="padding: 10px; border-radius: 6px; border: 1px solid #d1d5db; background: white; color: #374151; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; hover:background: #f9fafb;"
              onClick={this.clearResult}
            >
              <svg
                style="width: 14px; height: 14px; margin-right: 6px;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
              清除结果
            </button>

            <button
              style="padding: 10px; border-radius: 6px; border: 1px solid #d1d5db; background: white; color: #374151; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; hover:background: #f9fafb;"
              onClick={this.resetScene}
            >
              <svg
                style="width: 14px; height: 14px; margin-right: 6px;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              重置场景
            </button>

            <button
              style="padding: 10px; border-radius: 6px; border: 1px solid #d1d5db; background: white; color: #374151; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; hover:background: #f9fafb;"
              onClick={this.addRandomShape}
            >
              <svg
                style="width: 14px; height: 14px; margin-right: 6px;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 6v6m0 0v6m0-6h6m-6 0H6"
                />
              </svg>
              添加随机图形
            </button>
          </div>
        </div>

        {/* 变换功能说明 - 已隐藏 */}
        <div style="margin-bottom: 20px; padding: 12px; background: #f0f9ff; border: 1px solid #0284c7; border-radius: 6px; display: none;">
          <h4 style="font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #0c4a6e;">
            🔄 变换功能说明
          </h4>
          <div style="font-size: 12px; color: #0369a1; line-height: 1.4;">
            <p style="margin: 4px 0;">• 布尔运算结果图形支持完整的变换操作</p>
            <p style="margin: 4px 0;">• 点击图形显示变换控制器(缩放和旋转)</p>
            <p style="margin: 4px 0;">• 拖拽图形进行移动</p>
            <p style="margin: 4px 0;">• 拖拽角点进行缩放</p>
            <p style="margin: 4px 0;">• 拖拽旋转控制点进行旋转</p>
            <p style="margin: 4px 0;">• 路径图形保持高精度变换</p>
          </div>
        </div>

        {/* 历史操作 - 已隐藏 */}
        <div style="margin-bottom: 20px; display: none;">
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px; color: #374151;">
            历史操作
          </h3>
          <div style="display: flex; gap: 8px;">
            <button
              style={`padding: 8px 12px; border-radius: 6px; border: none; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                historyInfo.value.current > 0
                  ? 'background: #3b82f6; color: white; hover:background: #2563eb'
                  : 'background: #e5e7eb; color: #9ca3af; cursor: not-allowed'
              }`}
              disabled={historyInfo.value.current < 1}
              onClick={this.undo}
            >
              <svg
                style="width: 14px; height: 14px; margin-right: 6px;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6"
                />
              </svg>
              撤销
            </button>

            <button
              style={`padding: 8px 12px; border-radius: 6px; border: none; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                historyInfo.value.current < historyInfo.value.total
                  ? 'background: #3b82f6; color: white; hover:background: #2563eb'
                  : 'background: #e5e7eb; color: #9ca3af; cursor: not-allowed'
              }`}
              disabled={historyInfo.value.current >= historyInfo.value.total}
              onClick={this.redo}
            >
              <svg
                style="width: 14px; height: 14px; margin-right: 6px;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 10h-10a8 8 0 00-8 8v2M21 10l-6 6m6-6l-6-6"
                />
              </svg>
              重做
            </button>
          </div>
        </div>

        {/* 运算结果显示 - 已隐藏 */}
        {/* {false && (
          <div style="margin-bottom: 20px; background: white; border: 1px solid #d1d5db; border-radius: 8px; padding: 12px;">
            <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 8px; color: #374151;">
              运算结果
            </h3>
            <div
              style={`p-3 rounded-lg ${
                this.state.lastBooleanResult.success
                  ? 'background: #f0fdf4; border: 1px solid #bbf7d0'
                  : 'background: #fef2f2; border: 1px solid #fecaca'
              }`}
            >
              <div style="display: flex; align-items: center; margin-bottom: 8px;">
                <span
                  style={`width: 8px; height: 8px; border-radius: 50%; margin-right: 8px; ${
                    this.state.lastBooleanResult.success
                      ? 'background: #22c55e'
                      : 'background: #ef4444'
                  }`}
                ></span>
                <span style="font-weight: 600; font-size: 14px;">
                  {this.state.lastBooleanResult.success ? '运算成功' : '运算失败'}
                </span>
              </div>

              <div style="font-size: 12px; color: #6b7280;">
                <p style="margin: 2px 0;">
                  <span style="font-weight: 500;">操作类型:</span>{' '}
                  {this.getOperationName(this.state.lastBooleanResult.operationType || '')}
                </p>
                <p style="margin: 2px 0;">
                  <span style="font-weight: 500;">输入图形:</span>{' '}
                  {this.state.lastBooleanResult.inputShapes?.length || 0} 个
                </p>
                {this.state.lastBooleanResult.error && (
                  <p style="margin: 2px 0; color: #ef4444;">
                    <span style="font-weight: 500;">错误信息:</span>{' '}
                    {this.state.lastBooleanResult.error}
                  </p>
                )}
                <p style="margin: 2px 0;">
                  <span style="font-weight: 500;">时间:</span>{' '}
                  {new Date(
                    this.state.lastBooleanResult.timestamp || Date.now()
                  ).toLocaleTimeString()}
                </p>
              </div>
            </div>
          </div>
        )} */}

        {/* 消息显示 - 已隐藏 */}
        <div style="background: #f0f9ff; border: 1px solid #bae6fd; padding: 12px; border-radius: 8px; margin-bottom: 16px; display: none;">
          <div style="font-size: 14px; color: #0369a1;">💡 {this.state.message}</div>
        </div>

        {/* 使用说明 - 已隐藏 */}
        <div style="padding: 12px; background: #fef3c7; border: 1px solid #fbbf24; border-radius: 8px; margin-bottom: 16px; display: none;">
          <h4 style="font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #92400e;">
            📖 使用说明 - 任意图形布尔运算
          </h4>
          <div style="font-size: 12px; color: #92400e; line-height: 1.4;">
            <p style="margin: 4px 0;">
              • <strong>支持图形类型:</strong>{' '}
              矩形、圆形、椭圆、三角形、五边形、六边形、星形、心形、菱形、箭头、自定义路径
            </p>
            <p style="margin: 4px 0;">
              • <strong>选择图形:</strong> 点击任意两个图形进行选择（显示金色边框）
            </p>
            <p style="margin: 4px 0;">
              • <strong>多选支持:</strong> 按住Ctrl/Cmd键可以选择多个图形
            </p>
            <p style="margin: 4px 0;">
              • <strong>传统运算:</strong>{' '}
              点击并集、交集、差集、异或按钮执行传统布尔运算，生成绿色结果图形
            </p>
            <p style="margin: 4px 0;">
              • <strong>快捷键:</strong> Ctrl+U=并集，Ctrl+I=交集，Ctrl+S=差集，Ctrl+X=异或
            </p>
            <p style="margin: 4px 0;">
              • <strong>布尔组:</strong> 在"布尔组"标签页点击"新建组"创建非破坏性布尔组
            </p>
            <p style="margin: 4px 0;">
              • <strong>并集(Union):</strong> 合并两个图形，移除重叠边界，形成一个完整形状
            </p>
            <p style="margin: 4px 0;">
              • <strong>交集(Intersect):</strong> 精确计算重叠部分，支持复杂形状相交
            </p>
            <p style="margin: 4px 0;">
              • <strong>差集(Subtract):</strong> 从第一个图形中精确切除第二个图形的重叠部分
            </p>
            <p style="margin: 4px 0;">
              • <strong>异或(XOR):</strong> 保留非重叠部分，去除交集区域，形成镂空效果
            </p>
            <p style="margin: 4px 0;">
              • <strong>连续运算:</strong> 绿色结果图形可以被选择，用于后续的布尔运算
            </p>
          </div>
        </div>

        {/* 高级功能说明 - 已隐藏 */}
        <div style="padding: 12px; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; display: none;">
          <h4 style="font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #065f46;">
            ✨ 高级功能
          </h4>
          <div style="font-size: 12px; color: #065f46; line-height: 1.4;">
            <p style="margin: 4px 0;">
              • <strong>智能转换:</strong> 自动将复杂图形转换为多边形进行布尔运算
            </p>
            <p style="margin: 4px 0;">
              • <strong>精度控制:</strong> 支持高精度几何计算，确保结果准确
            </p>
            <p style="margin: 4px 0;">
              • <strong>路径保持:</strong> 运算结果保持为SVG路径格式，支持导出
            </p>
            <p style="margin: 4px 0;">
              • <strong>历史记录:</strong> 支持撤销/重做操作，方便实验不同组合
            </p>
            <p style="margin: 4px 0;">
              • <strong>实时预览:</strong> 选择图形时实时显示是否可以进行布尔运算
            </p>
            <p style="margin: 4px 0;">
              • <strong>批量测试:</strong> 可以生成多种图形类型进行快速测试
            </p>
            <p style="margin: 4px 0;">
              • <strong>错误处理:</strong> 智能处理无效的几何形状和运算异常
            </p>
            <p style="margin: 4px 0;">
              • <strong>性能优化:</strong> 针对大型复杂图形进行了运算优化
            </p>
            <p style="margin: 4px 0;">
              • <strong>布尔组:</strong> 非破坏性布尔组支持实时更新和动态编辑
            </p>
          </div>
        </div>
      </div>
    )
  }

  private renderGroupsTab() {
    const { booleanGroups } = this.state

    return (
      <div
        class="bool-panel"
        onWheel={e => e.stopPropagation()}
        onScroll={e => e.stopPropagation()}
      >
        {/* 头部工具栏 */}
        <div class="toolbar">
          <h3 class="title">
            <span class="ico">
              {/* folder-line icon */}
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
              </svg>
            </span>
            布尔组管理
          </h3>

          <div class="actions">
            <button
              class={`btn ${this.state.canPerformBoolean ? 'btn-primary' : 'btn-disabled'}`}
              onClick={this.createBooleanGroup}
              disabled={!this.state.canPerformBoolean}
              title={this.state.canPerformBoolean ? '创建布尔组' : '请先选择至少 2 个图形'}
            >
              <span class="btn-ico" aria-hidden="true">
                {/* plus icon */}
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              新建组
            </button>
          </div>
        </div>

        {/* 组列表 */}
        <div class="list-wrap">
          {booleanGroups.length === 0 ? (
            <div class="empty-card" role="status" aria-live="polite">
              <div class="empty-ico" aria-hidden="true">
                <svg
                  width="56"
                  height="56"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                >
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                </svg>
              </div>
              <div class="empty-title">暂无布尔组</div>
              <div class="empty-sub">选择多个图形后点击「新建组」创建</div>
            </div>
          ) : (
            booleanGroups.map(group => this.renderGroupItem(group))
          )}
        </div>
      </div>
    )
  }

  private renderGroupItem(group: BooleanGroup) {
    const isSelected = this.state.selectedGroupId === group.id
    const isExpanded = this.state.expandedGroups.has(group.id)
    const stats = group.computeStats

    return (
      <div
        key={group.id}
        style={`margin-bottom: var(--space-2); border: 1px solid ${
          isSelected ? 'var(--color-accent)' : 'var(--color-border-primary)'
        }; border-radius: var(--radius-lg); background: ${
          isSelected ? 'var(--color-bg-secondary)' : 'var(--color-bg-primary)'
        }; transition: all 0.2s ease; border-left: 4px solid ${this.getGroupStatusColor(
          group.status
        )};`}
      >
        {/* 组头部 */}
        <div
          style="display: flex; align-items: center; padding: var(--space-3); cursor: pointer; transition: background 0.15s ease;"
          onClick={() => this.selectGroup(group.id)}
        >
          <button
            style="margin-right: var(--space-2); padding: 2px 6px; border: none; background: transparent; color: var(--color-text-secondary); font-size: var(--font-size-xs); cursor: pointer; transition: color 0.15s ease;"
            onClick={e => {
              e.stopPropagation()
              this.toggleGroupExpansion(group.id)
            }}
          >
            {isExpanded ? '▼' : '▶'}
          </button>

          <span style="margin-right: var(--space-2); font-size: var(--font-size-lg);">
            {this.getStatusIcon(group.status)}
          </span>

          <span style="flex: 1; font-weight: var(--font-weight-medium); color: var(--color-text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
            {group.name}
          </span>

          <div style="display: flex; gap: var(--space-1);">
            <button
              style={`padding: var(--space-1) var(--space-2); border: none; border-radius: var(--radius-sm); background: ${
                group.enabled ? '#10b981' : 'var(--color-text-secondary)'
              }; color: white; font-size: var(--font-size-xs); font-weight: var(--font-weight-medium); cursor: pointer; transition: all 0.15s ease; min-width: 28px;`}
              onClick={e => {
                e.stopPropagation()
                this.toggleEnabled(group.id)
              }}
              title={group.enabled ? '禁用实时计算' : '启用实时计算'}
            >
              {group.enabled ? (
                <svg
                  style="width: 12px; height: 12px;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M13 10V3L4 14h7v7l9-11h-7z"
                  />
                </svg>
              ) : (
                <svg
                  style="width: 12px; height: 12px;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              )}
            </button>

            <button
              style="padding: 4px 6px; border: none; border-radius: 4px; background: transparent; color: #6b7280; font-size: 14px; cursor: pointer; transition: all 0.15s ease;"
              onClick={e => {
                e.stopPropagation()
                this.toggleVisibility(group.id)
              }}
              title={group.visible ? '隐藏' : '显示'}
            >
              {group.visible ? (
                <svg
                  style="width: 12px; height: 12px;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                  />
                </svg>
              ) : (
                <svg
                  style="width: 12px; height: 12px;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21"
                  />
                </svg>
              )}
            </button>

            <button
              style="padding: 4px 6px; border: none; border-radius: 4px; background: transparent; color: #6b7280; font-size: 14px; cursor: pointer; transition: all 0.15s ease;"
              onClick={e => {
                e.stopPropagation()
                this.deleteGroup(group.id)
              }}
              title="删除"
            >
              <svg
                style="width: 12px; height: 12px;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
            </button>
          </div>
        </div>

        {/* 展开内容 */}
        {isExpanded && (
          <div style="padding: 16px; border-top: 1px solid #f3f4f6; background: #f8fafc;">
            {/* 操作类型选择 */}
            <div style="margin-bottom: 16px;">
              <label style="display: block; font-size: 12px; font-weight: 600; color: #374151; margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.5px;">
                布尔运算:
              </label>
              <select
                value={group.operation}
                onChange={e =>
                  this.changeOperation(
                    group.id,
                    (e.target as HTMLSelectElement).value as BooleanOpType
                  )
                }
                style="width: 100%; padding: 6px 8px; border: 1px solid #d1d5db; border-radius: 4px; background: white; font-size: 13px; color: #1f2937; cursor: pointer;"
              >
                <option value="union">并集 (∪)</option>
                <option value="intersect">差集 (-)</option>
                <option value="subtract">交集 (∩)</option>
                <option value="xor">异或 (⊕)</option>
              </select>
            </div>

            {/* 源元素列表 */}
            <div style="margin-bottom: 16px;">
              <div style="font-size: 12px; font-weight: 600; color: #374151; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px;">
                源元素:
              </div>
              <div style="max-height: 120px; overflow-y: auto; border: 1px solid #e5e7eb; border-radius: 4px; background: white;">
                {group.sourceElementIds.map(elementId => (
                  <div
                    key={elementId}
                    style="display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid #f3f4f6; font-size: 13px;"
                  >
                    <span style="font-size: 14px; color: #6b7280;">📐</span>
                    <span style="font-family: 'Monaco', 'Menlo', monospace; color: #374151; font-size: 12px;">
                      {elementId}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 性能信息 */}
            <div style="margin-bottom: 16px;">
              <div style="font-size: 12px; font-weight: 600; color: #374151; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px;">
                性能统计:
              </div>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; background: white; border-radius: 4px; font-size: 12px;">
                  <span style="color: #6b7280; font-weight: 500;">计算次数:</span>
                  <span style="color: #1f2937; font-weight: 600; font-family: 'Monaco', 'Menlo', monospace;">
                    {stats.computeCount}
                  </span>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; background: white; border-radius: 4px; font-size: 12px;">
                  <span style="color: #6b7280; font-weight: 500;">上次耗时:</span>
                  <span style="color: #1f2937; font-weight: 600; font-family: 'Monaco', 'Menlo', monospace;">
                    {stats.lastComputeTime.toFixed(2)}ms
                  </span>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; background: white; border-radius: 4px; font-size: 12px;">
                  <span style="color: #6b7280; font-weight: 500;">平均耗时:</span>
                  <span style="color: #1f2937; font-weight: 600; font-family: 'Monaco', 'Menlo', monospace;">
                    {stats.averageComputeTime.toFixed(2)}ms
                  </span>
                </div>
              </div>
            </div>

            {/* 生成操作 */}
            <div style="margin-bottom: 16px;">
              <div style="font-size: 12px; font-weight: 600; color: #374151; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px;">
                操作:
              </div>
              <div style="display: flex; gap: 8px;">
                <button
                  style={`flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 10px 12px; border: 1px solid #10b981; border-radius: 6px; background: ${
                    group.status === 'clean' ? '#10b981' : '#9ca3af'
                  }; color: white; font-size: 13px; font-weight: 500; cursor: ${
                    group.status === 'clean' ? 'pointer' : 'not-allowed'
                  }; transition: all 0.2s ease;`}
                  onClick={e => {
                    e.stopPropagation()
                    this.generateBooleanResult(group.id)
                  }}
                  disabled={group.status !== 'clean'}
                  title={
                    group.status === 'clean'
                      ? group.resultCache && group.resultCache.trim() !== ''
                        ? '将布尔组结果生成为新图形'
                        : '布尔运算结果为空，但可以生成空图形'
                      : '请等待布尔组计算完成'
                  }
                >
                  <span>✨</span>
                  <span>生成图形</span>
                </button>
              </div>
              <div style="font-size: 11px; color: #6b7280; margin-top: 4px; text-align: center;">
                将当前布尔运算结果生成为独立图形，并添加到历史记录中
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  // 🔥 新增：更新布尔组状态，确保UI及时响应
  private updateBooleanGroupsState = () => {
    try {
      // 获取最新的布尔组列表
      const currentGroups = evaluationPipeline.getAllBooleanGroups()

      // 检查是否有状态变化
      let hasChanges = false

      // 检查组数量变化
      if (currentGroups.length !== this.state.booleanGroups.length) {
        hasChanges = true
      } else {
        // 检查每个组的状态是否有变化
        for (let i = 0; i < currentGroups.length; i++) {
          const currentGroup = currentGroups[i]
          const stateGroup = this.state.booleanGroups[i]

          if (
            !stateGroup ||
            currentGroup.status !== stateGroup.status ||
            currentGroup.operation !== stateGroup.operation ||
            currentGroup.visible !== stateGroup.visible ||
            currentGroup.enabled !== stateGroup.enabled ||
            currentGroup.resultCache !== stateGroup.resultCache
          ) {
            hasChanges = true
            break
          }
        }
      }

      // 如果有变化，更新状态并重新渲染
      if (hasChanges) {
        this.state.booleanGroups = currentGroups
        this.update()
        console.log('🔄 布尔组状态已更新', {
          groupCount: currentGroups.length,
          statuses: currentGroups.map(g => `${g.name}: ${g.status}`),
        })
      }
    } catch (error) {
      console.error('❌ 更新布尔组状态失败:', error)
    }
  }

  private generateBooleanResult = (groupId: string) => {
    try {
      const group = evaluationPipeline.getBooleanGroup(groupId)
      if (!group) {
        this.state.message = '❌ 找不到指定的布尔组'
        this.update()
        return
      }

      // 检查布尔组是否完成计算
      if (group.status !== 'clean') {
        this.state.message = '⚠️ 布尔组尚未完成计算，请等待计算完成'
        this.update()
        return
      }

      // 获取当前结果的路径数据（允许为空）
      const pathData = group.resultCache || ''
      const isEmpty = pathData.trim().length === 0

      if (isEmpty) {
        console.log('ℹ️ 布尔组结果为空，将生成空图形作为占位符')
      }

      // 构建简化的 inputShapes 数组（用于显示目的）
      const inputShapes = group.sourceElementIds.map(id => ({
        id: id,
        type: 'rect' as const,
        x: 0,
        y: 0,
        width: 50,
        height: 50,
        selected: false,
        // 其他必需的属性使用默认值
        radius: 0,
        radiusX: 0,
        radiusY: 0,
        pathData: '',
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      }))

      // 构建 BooleanResult 对象，格式与传统布尔运算结果一致
      const booleanResult: BooleanResult = {
        success: true,
        pathData: isEmpty ? '' : pathData, // 空结果时使用空字符串
        operationType: group.operation,
        inputShapes: inputShapes,
        timestamp: Date.now(),
        resultShape: {
          id: `boolean-group-result-${group.id}-${Date.now()}`,
          type: 'path', // 统一使用path类型
          pathData: isEmpty ? '' : pathData,
          x: isEmpty ? 100 : 0,
          y: isEmpty ? 100 : 0,
          width: isEmpty ? 200 : 0,
          height: isEmpty ? 30 : 0,
          selected: false,
          radius: 0,
          radiusX: 0,
          radiusY: 0,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          // 为空结果添加特殊标记
          ...(isEmpty && {
            metadata: {
              isEmpty: true,
              emptyMessage: `${this.getOperationName(group.operation)}结果为空`,
              isPlaceholder: true,
            },
            fill: '#6b7280',
          }),
        },
      }

      // 添加到历史栈
      addBooleanResult(pathData)

      // 更新最后的布尔结果以便UI显示
      this.state.lastBooleanResult = booleanResult

      // 显示成功消息
      const operationName = this.getOperationName(group.operation)
      this.state.message = isEmpty
        ? `✅ 已从布尔组"${group.name}"生成${operationName}空结果占位符并添加到历史记录中`
        : `✅ 已从布尔组"${group.name}"生成${operationName}结果图形并添加到历史记录中`

      // 可选：自动切换到操作标签页以查看结果
      this.state.activeTab = 'operations'

      this.update()

      console.log(`✅ 已生成布尔组结果图形:`, {
        groupId: group.id,
        groupName: group.name,
        operation: group.operation,
        pathDataLength: pathData.length,
        resultId: booleanResult.resultShape?.id,
      })
    } catch (error) {
      console.error('生成布尔结果失败:', error)
      this.state.message = `❌ 生成图形失败: ${error instanceof Error ? error.message : '未知错误'}`
      this.update()
    }
  }

  private getGroupStatusColor(status: string): string {
    const colors: Record<string, string> = {
      clean: '#10b981',
      dirty: '#fbbf24',
      computing: '#3b82f6',
      error: '#ef4444',
    }
    return colors[status] || '#9ca3af'
  }

  // 检查图形是否参与任何布尔组
  private isShapeInAnyBooleanGroup(shapeId: string): boolean {
    try {
      const allGroups = evaluationPipeline.getAllBooleanGroups()
      return allGroups.some(group => group.sourceElementIds.includes(shapeId))
    } catch (error) {
      console.error('检查图形布尔组参与状态失败:', error)
      return false
    }
  }

  // 从变换数据创建ElementData
  private createElementDataFromTransform(shapeId: string, transform: any): any | null {
    try {
      // 🔥 关键修复：从现有布尔组中查找原始的ElementData
      const originalElementData = this.findOriginalElementData(shapeId)

      if (originalElementData) {
        // 🔥 修复：对复杂形状确保变换数据的完整性和准确性
        const originalType = originalElementData.metadata?.originalType || originalElementData.type

        // 构建完整的变换数据，确保所有必需的属性都存在
        const completeTransform = {
          x:
            transform.position?.x !== undefined
              ? transform.position.x
              : originalElementData.transform.x,
          y:
            transform.position?.y !== undefined
              ? transform.position.y
              : originalElementData.transform.y,
          rotation:
            transform.rotation !== undefined
              ? transform.rotation
              : originalElementData.transform.rotation,
          scaleX:
            transform.scale?.x !== undefined
              ? transform.scale.x
              : originalElementData.transform.scaleX,
          scaleY:
            transform.scale?.y !== undefined
              ? transform.scale.y
              : originalElementData.transform.scaleY,
        }

        // 🔥 针对复杂形状（心形、菱形、箭头）额外同步边界框数据和坐标
        const updatedAttrs = { ...originalElementData.attrs }
        const updatedTransform = { ...completeTransform }

        if (['heart', 'diamond', 'arrow'].includes(originalType) && transform.bounds) {
          // 使用实时变换的边界框数据更新尺寸属性
          updatedAttrs.width = transform.bounds.width
          updatedAttrs.height = transform.bounds.height

          // 🔥 关键修复：对于复杂形状，使用边界框中心作为几何中心坐标
          // 而不是使用可能有误的 transform.position 坐标
          const geometricCenterX = transform.bounds.x + transform.bounds.width / 2
          const geometricCenterY = transform.bounds.y + transform.bounds.height / 2

          updatedTransform.x = geometricCenterX
          updatedTransform.y = geometricCenterY

          console.log(`🔧 复杂形状 ${originalType} 同步边界框数据和几何中心:`, {
            originalSize: {
              width: originalElementData.attrs.width,
              height: originalElementData.attrs.height,
            },
            newSize: { width: transform.bounds.width, height: transform.bounds.height },
            boundsRect: transform.bounds,
            originalPosition: { x: completeTransform.x, y: completeTransform.y },
            geometricCenter: { x: geometricCenterX, y: geometricCenterY },
          })
        }

        // 使用原始数据，只更新变换相关属性
        const updatedElementData = {
          ...originalElementData, // 保持原始的 type、metadata 等
          attrs: updatedAttrs, // 更新属性，包括可能的边界框变化
          transform: updatedTransform, // 使用修正后的变换数据
          metadata: {
            ...originalElementData.metadata,
            lastModified: Date.now(),
            source: 'transform-event',
            transformVersion: Date.now(), // 添加变换版本，用于调试
          },
        }

        console.log(`📝 从原始数据更新变换: ${shapeId}`, {
          originalType: originalType,
          type: originalElementData.type,
          oldTransform: originalElementData.transform,
          newTransform: updatedElementData.transform,
          hasAttrUpdates: Object.keys(updatedAttrs).some(
            key => updatedAttrs[key] !== originalElementData.attrs[key]
          ),
          coordinateSystemFix: ['heart', 'diamond', 'arrow'].includes(originalType),
        })

        return updatedElementData
      } else {
        // 如果找不到原始数据，使用推断方式（兜底方案）
        console.warn(`⚠️ 无法找到图形 ${shapeId} 的原始数据，使用推断方式`)
        return this.createElementDataFromTransformFallback(shapeId, transform)
      }
    } catch (error) {
      console.error('创建ElementData失败:', error)
      return null
    }
  }

  // 查找原始的ElementData（从布尔组中）
  private findOriginalElementData(shapeId: string): any | null {
    try {
      const allGroups = evaluationPipeline.getAllBooleanGroups()

      for (const group of allGroups) {
        if (group.sourceElementIds.includes(shapeId)) {
          // 尝试从布尔组的源元素中获取
          const sourceElement = group.getSourceElement(shapeId)
          if (sourceElement) {
            return sourceElement
          }
        }
      }

      // 如果布尔组中没有，尝试从全局状态获取
      const allElements = elements.value
      const element = allElements.find(el => el.id === shapeId)
      if (element) {
        return element
      }

      return null
    } catch (error) {
      console.error('查找原始ElementData失败:', error)
      return null
    }
  }

  // 兜底方案：从变换数据推断创建ElementData
  private createElementDataFromTransformFallback(shapeId: string, transform: any): any {
    // 从shape ID判断图形类型（基于测试数据的命名模式）
    let shapeType = 'rect'
    let originalType = 'rect'
    let attrs: any = {
      width: transform.bounds?.width || 60,
      height: transform.bounds?.height || 60,
    }

    if (shapeId.includes('rect')) {
      shapeType = originalType = 'rect'
      attrs = {
        width: transform.bounds?.width || 80,
        height: transform.bounds?.height || 60,
      }
    } else if (shapeId.includes('circle')) {
      shapeType = originalType = 'circle'
      const radius = Math.min(transform.bounds?.width || 80, transform.bounds?.height || 80) / 2
      attrs = {
        radius: radius,
      }
    } else if (shapeId.includes('ellipse')) {
      shapeType = originalType = 'ellipse'
      attrs = {
        width: transform.bounds?.width || 90,
        height: transform.bounds?.height || 60,
        radiusX: (transform.bounds?.width || 90) / 2,
        radiusY: (transform.bounds?.height || 60) / 2,
      }
    } else if (transform.pathData) {
      // 如果有路径数据，使用path类型
      shapeType = originalType = 'path'
      attrs = {
        d: transform.pathData,
        width: transform.bounds?.width || 60,
        height: transform.bounds?.height || 60,
      }
    }

    // 创建ElementData格式的数据
    const elementData = {
      id: shapeId,
      type: shapeType,
      name: `图形 ${shapeId}`,
      attrs: attrs,
      style: {
        fill: '#3b82f6',
        stroke: '#1e40af',
        strokeWidth: 2,
      },
      transform: {
        x: transform.position?.x || 0,
        y: transform.position?.y || 0,
        rotation: transform.rotation || 0,
        scaleX: transform.scale?.x || 1,
        scaleY: transform.scale?.y || 1,
      },
      layerId: 'default-layer',
      visible: true,
      locked: false,
      metadata: {
        originalType: originalType, // 🔥 确保设置 originalType
        lastModified: Date.now(),
        source: 'transform-event-fallback',
      },
    }

    console.log(`📝 推断方式创建ElementData: ${shapeId}`, {
      detectedType: shapeType,
      originalType: originalType,
      attrs: attrs,
      transform: elementData.transform,
    })

    return elementData
  }

  override installed() {
    // 面板安装时，先用全局布尔选择状态初始化一次，避免从其他面板切换进来显示为0
    const shapes = (booleanSelectedShapes.value as unknown as ExtractedShapeInfo[]) || []
    this.state.selectedShapes = shapes
    this.state.selectedShapeCount = shapes.length
    this.state.canPerformBoolean = shapes.length >= 2
    if (shapes.length >= 2) {
      this.state.message = `已选择 ${shapes.length} 个图形，可以进行布尔运算！`
    }
    this.update()

    // 监听选择状态变化
    this.selectionChangeHandler = (e: CustomEvent) => {
      console.log('🔍 BooleanOpsPanel.selectionChangeHandler - 接收到事件:', e)
      console.log('🔍 BooleanOpsPanel.selectionChangeHandler - 事件详情:', e.detail)
      console.log('🔍 BooleanOpsPanel.selectionChangeHandler - 当前时间戳:', Date.now())

      const { selectedShapes, selectedShapeCount, canPerformBoolean } = e.detail
      console.log('🔍 BooleanOpsPanel.selectionChangeHandler - 解析的数据:', {
        selectedShapes,
        selectedShapeCount,
        canPerformBoolean,
      })

      // 添加防抖逻辑，避免快速连续的事件覆盖
      const now = Date.now()
      if (this.lastSelectionUpdate && now - this.lastSelectionUpdate < 50) {
        console.log('🔍 BooleanOpsPanel.selectionChangeHandler - 忽略快速连续事件')
        return
      }
      this.lastSelectionUpdate = now

      this.state.canPerformBoolean = selectedShapeCount >= 2
      this.state.selectedShapeCount = selectedShapeCount
      this.state.selectedShapes = selectedShapes || [] // 保存选中的图形数据

      console.log('🔍 BooleanOpsPanel.selectionChangeHandler - 更新后的状态:', {
        canPerformBoolean: this.state.canPerformBoolean,
        selectedShapeCount: this.state.selectedShapeCount,
        selectedShapesCount: this.state.selectedShapes.length,
      })

      // 如果选择了单个图形，保存其ID用于变换监听
      if (selectedShapeCount === 1 && selectedShapes && selectedShapes.length > 0) {
        this.state.selectedShapeId = selectedShapes[0].id // 直接访问 id 属性
      } else {
        this.state.selectedShapeId = null
        this.state.currentTransformData = null
        this.state.isTransforming = false
      }

      // 🔥 选中图形变化时的处理
      if (
        selectedShapeCount >= 2 &&
        this.state.isShapeBuilderActive &&
        this.state.hoverDetectionEnabled
      ) {
        console.log('🔄 选中图形变化，立即重新计算区域...')
        this.state.message = `🔄 选中图形已更新，正在重新计算最小闭合块...`
        this.update()

        // 异步重新计算，避免阻塞UI
        setTimeout(() => {
          this.precomputeRegions()
        }, 100)
      } else if (selectedShapeCount < 2 && this.state.hoverDetectionEnabled) {
        // 🔥 当选中图形少于2个时，禁用悬停探测并清除状态
        console.log('🔄 选中图形少于2个，禁用悬停探测')
        this.state.hoverDetectionEnabled = false
        this.state.detectedRegions = []
        this.state.hoveredRegion = null

        // 通知Canvas清除高亮
        const event = new CustomEvent('disable-shape-builder-hover', {
          detail: {
            enabled: false,
            clearHighlights: true,
          },
        })
        document.dispatchEvent(event)

        this.state.message =
          selectedShapeCount === 1
            ? '已选择1个图形，请再选择至少1个图形进行布尔运算'
            : '请选择至少两个图形进行布尔运算'
      } else {
        this.state.message =
          selectedShapeCount >= 2
            ? `已选择 ${selectedShapeCount} 个图形，可以进行布尔运算！`
            : selectedShapeCount === 1
            ? '已选择1个图形，请再选择至少1个图形进行布尔运算'
            : '请选择至少两个图形进行布尔运算'
      }
      this.update()
    }

    // 🔥 优化变换事件处理 - 配合智能去抖
    this.transformEventListener = (e: CustomEvent) => {
      const { shapeId, transform } = e.detail

      // 规范化变换数据格式
      const normalizedTransform = {
        position: {
          x: transform.x !== undefined ? transform.x : transform.position?.x || 0,
          y: transform.y !== undefined ? transform.y : transform.position?.y || 0,
        },
        scale: {
          x: transform.scaleX !== undefined ? transform.scaleX : transform.scale?.x || 1,
          y: transform.scaleY !== undefined ? transform.scaleY : transform.scale?.y || 1,
        },
        rotation: transform.rotation || 0,
        bounds: transform.bounds || {
          x: transform.x || transform.position?.x || 0,
          y: transform.y || transform.position?.y || 0,
          width: transform.width || 60,
          height: transform.height || 60,
        },
        pathData: transform.pathData,
      }

      // UI显示更新（轻量）
      if (this.state.selectedShapeId && this.state.selectedShapeId === shapeId) {
        this.state.currentTransformData = normalizedTransform
        this.state.isTransforming = e.type.includes('transform') && !e.type.includes('transformend')
        this.update()
      }

      // 🔥 性能优化：布尔组实时更新
      if (shapeId && normalizedTransform && this.isShapeInAnyBooleanGroup(shapeId)) {
        // 🔥 标记元素变换状态给EvaluationPipeline
        const isTransforming = e.type.includes('transform') && !e.type.includes('transformend')
        evaluationPipeline.markElementTransforming(shapeId, isTransforming)

        const elementData = this.createElementDataFromTransform(shapeId, normalizedTransform)
        if (elementData) {
          // 🔥 性能优化：减少日志输出
          if (!isTransforming) {
            console.log(`🔄 图形 ${shapeId} 变换完成，更新布尔组`)
          }

          // 通知评估管道（智能去抖处理）
          evaluationPipeline.notifyElementChange(shapeId, elementData)
        }
      }
    }

    // 绑定事件监听器
    console.log('🔍 BooleanOpsPanel.constructor - 绑定 selection-changed 事件监听器')
    document.addEventListener('selection-changed', this.selectionChangeHandler as EventListener)

    // 监听键盘快捷键（U/I/S/X）
    this.keydownHandler = (e: KeyboardEvent) => {
      // 避免在输入框、文本域等场景触发
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      const isEditable = target && (target as HTMLElement).isContentEditable
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || isEditable) return

      const key = e.key.toLowerCase()
      const booleanOpType = booleanOpShortcutManager.getOperationByKey(
        key,
        e.ctrlKey,
        e.metaKey,
        e.shiftKey,
        e.altKey
      )

      // 阻止浏览器默认行为（尤其是 Ctrl+S）
      e.preventDefault()

      // 仅在可执行布尔运算时触发
      if (this.state.canPerformBoolean && booleanOpType) {
        this.performBooleanOp(booleanOpType, false)
      }
    }
    document.addEventListener('keydown', this.keydownHandler)

    document.addEventListener('transformer-transform', this.transformEventListener as EventListener)
    document.addEventListener(
      'transformer-transformstart',
      this.transformEventListener as EventListener
    )
    document.addEventListener(
      'transformer-transformend',
      this.transformEventListener as EventListener
    )
    document.addEventListener('transformer-dragmove', this.transformEventListener as EventListener)
    document.addEventListener('transformer-dragstart', this.transformEventListener as EventListener)
    document.addEventListener('transformer-dragend', this.transformEventListener as EventListener)

    // 监听Shape Builder悬停事件
    document.addEventListener('shape-builder-hover', this.handleHoverEvent as EventListener)

    // 🔥 监听图形变化事件，用于实时重新计算区域
    document.addEventListener(
      'shape-change-detected',
      this.handleShapeChangeDetected as EventListener
    )

    // 🔥 设置定时器定期更新布尔组状态，确保UI及时响应状态变化
    this.updateTimer = window.setInterval(() => {
      this.updateBooleanGroupsState()
    }, 100) // 每100ms检查一次状态变化
  }

  override install() {
    console.log('🔍 BooleanOpsPanel.install - 组件已安装')
    // 启动性能监控
    this.startPerformanceMonitoring()
  }

  override uninstall() {
    // 停止性能监控
    this.stopPerformanceMonitoring()

    // 清理事件监听器
    if (this.selectionChangeHandler) {
      document.removeEventListener(
        'selection-changed',
        this.selectionChangeHandler as EventListener
      )
    }

    if (this.keydownHandler) {
      document.removeEventListener('keydown', this.keydownHandler)
    }

    if (this.transformEventListener) {
      document.removeEventListener(
        'transformer-transform',
        this.transformEventListener as EventListener
      )
      document.removeEventListener(
        'transformer-transformstart',
        this.transformEventListener as EventListener
      )
      document.removeEventListener(
        'transformer-transformend',
        this.transformEventListener as EventListener
      )
      document.removeEventListener(
        'transformer-dragmove',
        this.transformEventListener as EventListener
      )
      document.removeEventListener(
        'transformer-dragstart',
        this.transformEventListener as EventListener
      )
      document.removeEventListener(
        'transformer-dragend',
        this.transformEventListener as EventListener
      )
    }

    // 清理布尔组相关监听器
    if (this.statsUnsubscribe) {
      this.statsUnsubscribe()
      this.statsUnsubscribe = null
    }

    if (this.taskCompleteUnsubscribe) {
      this.taskCompleteUnsubscribe()
      this.taskCompleteUnsubscribe = null
    }

    // 🔥 清理状态更新定时器
    if (this.updateTimer) {
      window.clearInterval(this.updateTimer)
      this.updateTimer = null
    }

    // 清理Shape Builder悬停事件监听器
    document.removeEventListener('shape-builder-hover', this.handleHoverEvent as EventListener)
    document.removeEventListener(
      'shape-change-detected',
      this.handleShapeChangeDetected as EventListener
    )
  }

  // private setupShapeBuilderListeners() {
  //   // 监听形状生成器事件
  //   this.shapeBuilderChangeHandler = (e: CustomEvent) => {
  //     const { shapes, result } = e.detail
  //     this.state.shapeBuilderShapes = shapes
  //     this.state.shapeBuilderResult = result
  //     this.update()
  //   }

  //   document.addEventListener(
  //     'shape-builder-change',
  //     this.shapeBuilderChangeHandler as EventListener
  //   )
  // }

  // 初始化形状生成器数据
  private loadShapeBuilder() {
    //对选中的图形进行切分成最小块并缓存
  }

  // 打开/关闭形状生成器
  private toggleShapeBuilder = () => {
    this.state.isShapeBuilderActive = !this.state.isShapeBuilderActive
    // 要切换为激活状态时，必须选择多个图形
    if (this.state.isShapeBuilderActive) {
      //初始化形状生成器
      this.loadShapeBuilder()
      // 自动启用悬停探测
      this.enableHoverDetection()
    } else {
      // 退出形状生成器时清空状态
      this.state.shapeBuilderShapes = []
      this.state.shapeBuilderResult = null
      // 禁用悬停探测
      this.disableHoverDetection()
    }
    this.update()
  }

  // 启用悬停探测
  private enableHoverDetection = () => {
    this.state.hoverDetectionEnabled = true
    this.state.detectedRegions = []

    // 🔥 通知画布启用悬停探测，准备在图形上高亮
    const event = new CustomEvent('enable-shape-builder-hover', {
      detail: {
        enabled: true,
        shapes: this.state.selectedShapes,
        mode: this.state.shapeBuilderMode,
        // 传递高亮配置
        highlightConfig: {
          fill: 'rgba(239, 68, 68, 0.6)', // 红色半透明填充
          stroke: '#ef4444', // 红色边框
          strokeWidth: 3, // 粗边框
          opacity: 0.8, // 透明度
          animation: 'pulse', // 脉冲动画效果
        },
      },
    })
    document.dispatchEvent(event)

    // 预计算所有可能的区域
    this.precomputeRegions()

    this.state.message = '🔍 悬停探测已启用，在图形上移动鼠标查看高亮的最小区域'
    this.update()
  }

  // 禁用悬停探测
  private disableHoverDetection = () => {
    this.state.hoverDetectionEnabled = false
    this.state.hoveredRegion = null
    this.state.detectedRegions = []

    // 🔥 通知画布禁用悬停探测，清除所有高亮
    const event = new CustomEvent('disable-shape-builder-hover', {
      detail: {
        enabled: false,
        clearHighlights: true, // 清除所有高亮
      },
    })
    document.dispatchEvent(event)

    this.state.message = '悬停探测已禁用，图形高亮已清除'
    this.update()
  }

  // 🔥 性能优化：区域计算缓存
  private regionComputationCache = new Map<string, any>()
  private computationStartTime = 0

  // 🔥 性能优化：异步计算队列
  private computationQueue: Array<() => Promise<void>> = []
  private isComputing = false

  // 预计算最小闭合块区域（性能优化版）
  private precomputeRegions = async () => {
    if (this.state.selectedShapes.length < 2) return

    // 🔥 立即显示加载状态
    this.state.message = '🔄 正在计算区域...'
    this.update()

    // 🔥 将计算任务加入队列
    this.computationQueue.push(async () => {
      await this.performRegionComputation()
    })

    // 🔥 如果当前没有在计算，开始处理队列
    if (!this.isComputing) {
      this.processComputationQueue()
    }
  }

  // 🔥 处理计算队列
  private async processComputationQueue() {
    if (this.isComputing || this.computationQueue.length === 0) return

    this.isComputing = true

    while (this.computationQueue.length > 0) {
      const task = this.computationQueue.shift()
      if (task) {
        try {
          await task()
        } catch (error) {
          console.error('计算任务失败:', error)
        }
      }
    }

    this.isComputing = false
  }

  // 🔥 执行区域计算
  private async performRegionComputation() {
    this.computationStartTime = performance.now()
    const shapes = this.state.selectedShapes

    // 🔥 生成缓存键
    const cacheKey = shapes
      .map(s => `${s.id || 'unknown'}_${s.x || 0}_${s.y || 0}_${s.width || 0}_${s.height || 0}`)
      .join('|')

    // 检查缓存
    if (this.regionComputationCache.has(cacheKey)) {
      const cachedResult = this.regionComputationCache.get(cacheKey)
      this.state.detectedRegions = cachedResult

      // 发送缓存的结果
      const regionsEvent = new CustomEvent('update-detected-regions', {
        detail: {
          regions: cachedResult,
          enabled: this.state.hoverDetectionEnabled,
          fromCache: true,
        },
      })
      document.dispatchEvent(regionsEvent)

      console.log('🚀 使用缓存的区域计算结果，耗时: 0ms')
      this.state.message = '✅ 区域计算完成（缓存）'
      this.update()
      return
    }

    try {
      console.log('🔍 开始计算最小闭合块，选中图形数量:', shapes.length)

      // 🔥 优化：限制计算复杂度，分批处理
      const maxShapes = Math.min(shapes.length, 4) // 最多处理4个图形
      const shapesToProcess = shapes.slice(0, maxShapes)

      // 🔥 第一步：快速计算简单交集（2个图形）
      const simpleIntersections = await this.computeSimpleIntersections(shapesToProcess)

      // 🔥 立即发送简单结果，提供即时反馈
      if (simpleIntersections.length > 0) {
        this.sendPartialResults(simpleIntersections, '简单交集')
      }

      // 🔥 第二步：计算复杂交集（3个或更多图形）
      const complexIntersections = await this.computeComplexIntersections(shapesToProcess)

      // 🔥 第三步：计算独有区域
      const uniqueRegions = await this.computeUniqueRegions(shapesToProcess)

      // 🔥 合并所有结果
      const allResults = [...simpleIntersections, ...complexIntersections, ...uniqueRegions]

      // 🔥 过滤和排序
      const filteredResults = this.filterMinimalBlocks(allResults)

      // 缓存结果
      this.regionComputationCache.set(cacheKey, filteredResults)

      // 限制缓存大小
      if (this.regionComputationCache.size > 20) {
        const firstKey = this.regionComputationCache.keys().next().value
        if (firstKey !== undefined) {
          this.regionComputationCache.delete(firstKey)
        }
      }

      this.state.detectedRegions = filteredResults

      const computationTime = performance.now() - this.computationStartTime
      console.log(
        `🔍 预计算完成: ${filteredResults.length} 个有效区域，耗时: ${computationTime.toFixed(2)}ms`
      )

      // 🔥 发送最终结果
      const regionsEvent = new CustomEvent('update-detected-regions', {
        detail: {
          regions: filteredResults,
          enabled: this.state.hoverDetectionEnabled,
          computationTime: computationTime,
        },
      })
      document.dispatchEvent(regionsEvent)

      this.state.message = `✅ 区域计算完成 (${
        filteredResults.length
      }个区域, ${computationTime.toFixed(0)}ms)`
      this.update()
    } catch (error) {
      console.error('预计算区域失败:', error)
      this.state.message = '❌ 区域计算失败'
      this.update()
    }
  }

  // 🔥 计算简单交集（2个图形）
  private async computeSimpleIntersections(shapes: any[]) {
    const intersections: any[] = []

    for (let i = 0; i < shapes.length; i++) {
      for (let j = i + 1; j < shapes.length; j++) {
        const shape1 = shapes[i]
        const shape2 = shapes[j]

        try {
          const intersectionResult = await this.computeBooleanRegion('intersect', [shape1, shape2])
          if (intersectionResult && intersectionResult.pathData) {
            intersections.push({
              id: `intersection-${shape1.id}-${shape2.id}`,
              shapes: [shape1.id || 'unknown', shape2.id || 'unknown'],
              pathData: intersectionResult.pathData,
              bounds: intersectionResult.bounds,
              operation: 'intersection',
              description: `${shape1.id}∩${shape2.id}`,
            })
          }
        } catch (error) {
          console.warn(`❌ 计算 ${shape1.id} 和 ${shape2.id} 的交集失败:`, error)
        }
      }
    }

    return intersections
  }

  // 🔥 计算复杂交集（3个或更多图形）
  private async computeComplexIntersections(shapes: any[]) {
    if (shapes.length < 3) return []

    const intersections: any[] = []

    // 计算所有图形的交集
    try {
      const allIntersectionResult = await this.computeBooleanRegion('intersect', shapes)
      if (allIntersectionResult && allIntersectionResult.pathData) {
        intersections.push({
          id: `all-intersection`,
          shapes: shapes.map(s => s.id || 'unknown'),
          pathData: allIntersectionResult.pathData,
          bounds: allIntersectionResult.bounds,
          operation: 'all-intersection',
          description: `所有图形交集`,
        })
      }
    } catch (error) {
      console.warn(`❌ 计算所有图形交集失败:`, error)
    }

    return intersections
  }

  // 🔥 发送部分结果
  private sendPartialResults(regions: any[], type: string) {
    const validRegions = regions.filter(
      region =>
        region.pathData &&
        region.pathData.trim() !== '' &&
        region.bounds &&
        region.bounds.width > 0 &&
        region.bounds.height > 0
    )

    if (validRegions.length > 0) {
      // 🔥 确保区域数据包含所有必要字段
      const processedRegions = validRegions.map(region => ({
        ...region,
        participatingShapes: region.shapes?.length || 0,
        type: 'minimal-block',
      }))

      const regionsEvent = new CustomEvent('update-detected-regions', {
        detail: {
          regions: processedRegions,
          enabled: this.state.hoverDetectionEnabled,
          isPartial: true,
          type: type,
        },
      })
      document.dispatchEvent(regionsEvent)
      console.log(`🚀 发送${type}结果: ${processedRegions.length}个区域`)

      // 🔥 调试：显示区域详情
      processedRegions.forEach((region, index) => {
        console.log(`  区域${index + 1}:`, {
          id: region.id,
          description: region.description,
          shapes: region.shapes,
          participatingShapes: region.participatingShapes,
          bounds: region.bounds,
          hasPathData: !!region.pathData,
        })
      })
    }
  }

  // 计算布尔运算区域
  private computeBooleanRegion = async (
    operation: 'intersect' | 'union' | 'xor',
    shapes: any[]
  ) => {
    try {
      let result: any

      if (shapes.length === 2) {
        result = await performPrecisionBooleanOperation(shapes[0], shapes[1], operation)
      } else {
        result = await performBatchBooleanOperation(shapes, operation)
      }

      if (result.success && result.pathData) {
        return {
          pathData: result.pathData,
          bounds: result.resultShape
            ? {
                x: result.resultShape.x || 0,
                y: result.resultShape.y || 0,
                width: result.resultShape.width || 0,
                height: result.resultShape.height || 0,
              }
            : { x: 0, y: 0, width: 0, height: 0 },
        }
      }
      return null
    } catch (error) {
      console.error('计算布尔区域失败:', error)
      return null
    }
  }

  // 处理悬停事件
  private handleHoverEvent = (event: CustomEvent) => {
    if (!this.state.hoverDetectionEnabled) return

    const { x, y } = event.detail
    const hoveredRegion = this.findRegionAtPoint(x, y)

    this.state.hoveredRegion = hoveredRegion

    // 🔥 通知画布在图形上高亮显示悬停区域
    const highlightEvent = new CustomEvent('highlight-shape-builder-region', {
      detail: {
        region: hoveredRegion,
        enabled: !!hoveredRegion,
        // 传递高亮样式信息
        highlightStyle: {
          fill: 'rgba(239, 68, 68, 0.6)', // 红色半透明填充
          stroke: '#ef4444', // 红色边框
          strokeWidth: 3, // 粗边框
          opacity: 0.8, // 透明度
        },
      },
    })
    document.dispatchEvent(highlightEvent)

    this.update()
  }

  // 🔥 处理图形变化事件，重新计算区域
  private handleShapeChangeDetected = (e: CustomEvent) => {
    const { shapes, timestamp, triggerType = 'unknown' } = e.detail
    console.log('🔄 面板接收到图形变化事件:', {
      shapesCount: shapes?.length,
      timestamp,
      triggerType,
    })

    // 如果悬停探测已启用，重新计算区域
    if (this.state.hoverDetectionEnabled && shapes && shapes.length >= 2) {
      console.log(`🔄 图形发生变化 (${triggerType})，重新计算最小闭合块...`)

      // 更新选中的图形数据
      this.state.selectedShapes = shapes

      // 重新预计算区域
      this.precomputeRegions()

      // 根据触发类型显示不同的消息
      const triggerMessages: Record<string, string> = {
        'selection-change': '🔄 选中图形已更新，重新计算最小闭合块完成',
        'property-change': '🔄 图形属性已更新，重新计算最小闭合块完成',
        unknown: '🔄 图形已更新，重新计算最小闭合块完成',
      }

      this.state.message = triggerMessages[triggerType] || triggerMessages['unknown']
      this.update()
    }
  }

  // 在指定点查找区域
  private findRegionAtPoint = (x: number, y: number) => {
    for (const region of this.state.detectedRegions) {
      if (this.isPointInRegion(x, y, region)) {
        return region
      }
    }
    return null
  }

  // 检查点是否在区域内
  private isPointInRegion = (x: number, y: number, region: any) => {
    // 简单的边界框检查
    const bounds = region.bounds
    if (
      x >= bounds.x &&
      x <= bounds.x + bounds.width &&
      y >= bounds.y &&
      y <= bounds.y + bounds.height
    ) {
      // 这里可以添加更精确的路径内点检测
      return true
    }
    return false
  }

  // 应用悬停区域
  private applyHoveredRegion = () => {
    if (!this.state.hoveredRegion) return

    const region = this.state.hoveredRegion

    // 创建结果图形
    const resultShape = {
      id: `shape-builder-result-${Date.now()}`,
      type: 'path' as const,
      pathData: region.pathData,
      x: region.bounds.x,
      y: region.bounds.y,
      width: region.bounds.width,
      height: region.bounds.height,
      selected: false,
      radius: 0,
      radiusX: 0,
      radiusY: 0,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    }

    // 添加到历史记录
    addBooleanResult(region.pathData)

    this.state.shapeBuilderResult = {
      pathData: region.pathData,
      resultShape: resultShape,
      operationType: region.type,
      description: region.description,
    }

    this.state.message = `✅ 已应用区域: ${region.description}`
    this.update()
  }

  // private applyShapeBuilderResult = () => {
  //   if (!this.state.shapeBuilderResult) return

  //   // 通知画布应用形状生成器结果
  //   const event = new CustomEvent('apply-shape-builder', {
  //     detail: { result: this.state.shapeBuilderResult },
  //   })
  //   document.dispatchEvent(event)

  //   this.state.message = '形状生成器结果已应用'
  //   this.update()
  // }

  private renderShapeBuilderTab() {
    return (
      <div
        style="padding: 16px; height: 100%; overflow-y: auto; overscroll-behavior: contain;"
        onWheel={e => e.stopPropagation()}
        onScroll={e => e.stopPropagation()}
      >
        {/* 形状生成器控制面板 */}
        <div style="display: flex; align-items: center; justify-content: space-between; padding: 16px 0; border-bottom: 1px solid #e5e7eb; margin-bottom: 16px;">
          <h3 style="margin: 0; font-size: 18px; font-weight: 600; color: #1f2937;">
            ⚙️ 形状生成器
          </h3>
          <div style="display: flex; gap: 8px;">
            <button
              style={`padding: 8px 12px; border-radius: 6px; border: 1px solid ${
                this.state.isShapeBuilderActive ? '#3b82f6' : '#d1d5db'
              }; background: ${this.state.isShapeBuilderActive ? '#3b82f6' : 'white'}; color: ${
                this.state.isShapeBuilderActive ? 'white' : '#374151'
              }; font-size: 12px; font-weight: 500;cursor: ${
                this.state.selectedShapeCount < 2 ? 'not-allowed' : 'pointer'
              };; transition: all 0.2s ease;`}
              // 当选择图形数小于 2 时禁用
              disabled={this.state.selectedShapeCount < 2}
              onClick={this.toggleShapeBuilder}
            >
              {this.state.isShapeBuilderActive ? '退出' : '激活'}
            </button>
          </div>
        </div>

        {this.state.isShapeBuilderActive && (
          <div>
            {/* 悬停探测控制 - 已隐藏 */}
            <div style="margin-bottom: 16px; display: none;">
              <h4 style="font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #374151;">
                🔍 画布实时高亮探测
              </h4>
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                <button
                  style={`padding: 8px 12px; border-radius: 6px; border: 1px solid ${
                    this.state.hoverDetectionEnabled ? '#10b981' : '#d1d5db'
                  }; background: ${
                    this.state.hoverDetectionEnabled ? '#10b981' : 'white'
                  }; color: ${
                    this.state.hoverDetectionEnabled ? 'white' : '#374151'
                  }; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.2s;`}
                  onClick={() => {
                    if (this.state.hoverDetectionEnabled) {
                      this.disableHoverDetection()
                    } else {
                      this.enableHoverDetection()
                    }
                  }}
                >
                  {this.state.hoverDetectionEnabled ? '🔍 探测中' : '🔍 启用探测'}
                </button>
                <span style="font-size: 12px; color: #6b7280;">
                  已检测到 {this.state.detectedRegions.length} 个最小闭合块
                </span>
              </div>

              {/* 当前悬停区域显示 */}
              {this.state.hoveredRegion && (
                <div style="background: #f0f9ff; border: 1px solid #0ea5e9; border-radius: 6px; padding: 12px; margin-bottom: 12px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                    <h5 style="font-size: 13px; font-weight: 600; color: #0c4a6e; margin: 0;">
                      🎯 当前悬停区域
                    </h5>
                    <button
                      style="padding: 4px 8px; border-radius: 4px; border: 1px solid #0ea5e9; background: #0ea5e9; color: white; font-size: 11px; cursor: pointer;"
                      onClick={this.applyHoveredRegion}
                    >
                      应用
                    </button>
                  </div>
                  <div style="font-size: 12px; color: #0369a1;">
                    <div style="margin-bottom: 4px;">
                      <strong>类型:</strong>{' '}
                      {this.state.hoveredRegion.type === 'minimal-block'
                        ? `最小闭合块 (${this.state.hoveredRegion.participatingShapes}个图形)`
                        : '未知区域'}
                    </div>
                    <div style="margin-bottom: 4px;">
                      <strong>涉及图形:</strong> {this.state.hoveredRegion.shapes.join(', ')}
                    </div>
                    <div>
                      <strong>位置:</strong> ({this.state.hoveredRegion.bounds.x.toFixed(0)},{' '}
                      {this.state.hoveredRegion.bounds.y.toFixed(0)})
                    </div>
                  </div>
                </div>
              )}

              {/* 当前悬停状态显示 */}
              <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px;">
                <h5 style="font-size: 13px; font-weight: 600; color: #374151; margin: 0 0 8px 0;">
                  🎯 实时高亮状态
                </h5>
                <div style="font-size: 12px; color: #6b7280; line-height: 1.4;">
                  <p style="margin: 4px 0;">• 在画布上的图形区域移动鼠标</p>
                  <p style="margin: 4px 0;">• 系统会自动高亮显示最小闭合块</p>
                  <p style="margin: 4px 0;">• 高亮区域会显示红色边框和半透明填充</p>
                  <p style="margin: 4px 0;">• 点击"应用"按钮将高亮区域生成为新图形</p>
                </div>
              </div>
            </div>

            {/* 模式选择 */}
            <div style="margin-bottom: 16px;">
              <h4 style="font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #374151;">
                模式选择
              </h4>
              <div style="display: flex; gap: 8px;">
                <button
                  style={`flex: 1; padding: 10px; border-radius: 6px; border: 1px solid ${
                    this.state.shapeBuilderMode === 'merge' ? '#3b82f6' : '#d1d5db'
                  }; background: ${
                    this.state.shapeBuilderMode === 'merge' ? '#eff6ff' : 'white'
                  }; color: #374151; font-size: 13px; font-weight: 500; cursor: pointer;`}
                  onClick={() => {
                    this.state.shapeBuilderMode = 'merge'
                    this.update()
                  }}
                >
                  合并模式
                </button>
                <button
                  style={`flex: 1; padding: 10px; border-radius: 6px; border: 1px solid ${
                    this.state.shapeBuilderMode === 'split' ? '#3b82f6' : '#d1d5db'
                  }; background: ${
                    this.state.shapeBuilderMode === 'split' ? '#eff6ff' : 'white'
                  }; color: #374151; font-size: 13px; font-weight: 500; cursor: pointer;`}
                  onClick={() => {
                    this.state.shapeBuilderMode = 'split'
                    this.update()
                  }}
                >
                  分割模式
                </button>
              </div>
            </div>

            {/* ToDo：容差设置 */}
            {/* {this.state.shapeBuilderMode && (
              <div style="margin-bottom: 16px;">
                <h4 style="font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #374151;">
                  容差设置
                <div style="margin-bottom: 12px;">
                  <label style="display: block; font-size: 12px; color: #6b7280; margin-bottom: 4px;">
                    容差: {this.state.tolerance.toFixed(1)}
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="10"
                    step="0.1"
                    value={this.state.shapeBuilderOptions.tolerance}
                    onInput={e => {
                      this.state.shapeBuilderOptions.tolerance = parseFloat(e.target.value)
                      this.update()
                    }}
                    style="width: 100%;"
                  />
                </div>
              </div>
            )} */}

            {/* ToDo:结果预览 */}
            {this.state.shapeBuilderResult && (
              <div style="margin-bottom: 16px;">
                <h4 style="font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #374151;">
                  结果预览
                </h4>
                <div style="background: #f3f4f6; padding: 12px; border-radius: 8px;">
                  <div style="font-size: 13px; color: #6b7280; margin-bottom: 8px;">
                    已生成形状，点击下方按钮应用结果
                  </div>
                  <button
                    style="width: 100%; padding: 10px; border-radius: 6px; border: none; background: #10b981; color: white; font-size: 14px; font-weight: 500; cursor: pointer;"
                    //onClick={this.applyShapeBuilderResult}
                  >
                    应用结果
                  </button>
                </div>
              </div>
            )}

            {/* 使用说明 - 已隐藏 */}
            <div style="padding: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; display: none;">
              <h4 style="font-size: 14px; font-weight: 600; margin-bottom: 8px; color: #1f2937;">
                📖 使用说明 - 画布实时高亮
              </h4>
              <div style="font-size: 12px; color: #6b7280; line-height: 1.4;">
                <p style="margin: 4px 0;">
                  • <strong>选择图形</strong>: 选择多个重叠的图形（如三个相交的圆）
                </p>
                <p style="margin: 4px 0;">
                  • <strong>激活工具</strong>: 切换到"形状生成器"标签页，点击"激活"按钮
                </p>
                <p style="margin: 4px 0;">
                  • <strong>启用探测</strong>: 点击"🔍 启用探测"按钮
                </p>
                <p style="margin: 4px 0;">
                  • <strong>实时高亮</strong>: 在画布上的图形区域移动鼠标，自动高亮显示最小闭合块
                </p>
                <p style="margin: 4px 0;">
                  • <strong>最小闭合块</strong>: 高亮显示A∩B、B∩C、A∩B∩C等最小交集区域
                </p>
                <p style="margin: 4px 0;">
                  • <strong>快速应用</strong>: 点击"应用"按钮将高亮区域生成为新图形
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  // 🔥 生成所有可能的图形组合
  private generateShapeCombinations(shapes: any[]): any[][] {
    const combinations: any[][] = []

    // 生成2到shapes.length的所有组合
    for (let size = 2; size <= shapes.length; size++) {
      this.generateCombinationsOfSize(shapes, size, [], 0, combinations)
    }

    return combinations
  }

  // 🔥 生成指定大小的组合
  private generateCombinationsOfSize(
    shapes: any[],
    size: number,
    current: any[],
    start: number,
    result: any[][]
  ) {
    if (current.length === size) {
      result.push([...current])
      return
    }

    for (let i = start; i < shapes.length; i++) {
      current.push(shapes[i])
      this.generateCombinationsOfSize(shapes, size, current, i + 1, result)
      current.pop()
    }
  }

  // 🔥 计算每个图形的独有区域
  private async computeUniqueRegions(shapes: any[]) {
    const uniqueRegions: any[] = []

    for (let i = 0; i < shapes.length; i++) {
      const currentShape = shapes[i]
      const otherShapes = shapes.filter((_, index) => index !== i)

      console.log(`🔍 计算图形 ${currentShape.id} 的独有区域`)

      try {
        // 🔥 使用差集操作计算独有区域
        let uniqueRegion = currentShape

        for (const otherShape of otherShapes) {
          // 先计算交集
          const intersectionResult = await this.computeBooleanRegion('intersect', [
            uniqueRegion,
            otherShape,
          ])
          if (intersectionResult && intersectionResult.pathData) {
            // 如果有交集，使用XOR来模拟差集
            const xorResult = await this.computeBooleanRegion('xor', [
              uniqueRegion,
              intersectionResult,
            ])
            if (xorResult && xorResult.pathData) {
              uniqueRegion = xorResult
            }
          }
        }

        if (uniqueRegion && uniqueRegion.pathData) {
          uniqueRegions.push({
            id: `unique-${currentShape.id}`,
            shapes: [currentShape.id || 'unknown'],
            pathData: uniqueRegion.pathData,
            bounds: uniqueRegion.bounds,
            operation: 'unique',
            description: `仅${currentShape.id}`,
          })
          console.log(`✅ 添加独有区域: 仅${currentShape.id}`)
        }
      } catch (error) {
        console.warn(`❌ 计算独有区域失败: ${currentShape.id}`, error)
      }
    }

    return uniqueRegions
  }

  // 🔥 过滤真正的最小闭合块
  private filterMinimalBlocks(blocks: any[]) {
    if (blocks.length === 0) return blocks

    // 按参与图形数量排序（参与图形越少，块越小）
    const sortedBlocks = [...blocks].sort((a, b) => {
      const aShapes = a.shapes?.length || 0
      const bShapes = b.shapes?.length || 0
      return aShapes - bShapes
    })

    // 过滤掉空的或无效的块
    const validBlocks = sortedBlocks.filter(
      block =>
        block.pathData &&
        block.pathData.trim() !== '' &&
        block.bounds &&
        block.bounds.width > 0 &&
        block.bounds.height > 0
    )

    // 过滤掉重复的块
    const uniqueBlocks = validBlocks.filter((block, index, self) => {
      return index === self.findIndex(b => b.id === block.id)
    })

    console.log(`🔍 最小块过滤: 原始${blocks.length}个 -> 有效${uniqueBlocks.length}个`)

    return uniqueBlocks
  }

  // 新增：性能监控相关方法
  private startPerformanceMonitoring() {
    // 启动FPS监控
    this.updateFPS()

    // 启动内存监控
    this.updateMemoryUsage()

    // 启动定期性能更新
    this.performanceUpdateTimer = window.setInterval(() => {
      this.updateMemoryUsage()
    }, 2000) // 每2秒更新一次内存使用
  }

  private stopPerformanceMonitoring() {
    if (this.performanceUpdateTimer) {
      clearInterval(this.performanceUpdateTimer)
      this.performanceUpdateTimer = undefined
    }
  }

  private updateFPS() {
    this.frameCount++
    const currentTime = performance.now()

    if (currentTime - this.lastFpsTime >= 1000) {
      // 每秒更新一次FPS
      this.state.fps = Math.round((this.frameCount * 1000) / (currentTime - this.lastFpsTime))
      this.state.frameTime = 1000 / this.state.fps

      this.frameCount = 0
      this.lastFpsTime = currentTime

      this.update()
    }

    // 继续下一帧
    requestAnimationFrame(() => this.updateFPS())
  }

  private updateMemoryUsage() {
    if ('memory' in performance) {
      const memory = (performance as any).memory
      this.state.memoryUsage = memory.usedJSHeapSize / (1024 * 1024) // 转换为MB
      this.update()
    }
  }

  private triggerCacheHitFlash() {
    this.state.cacheHitFlash = true
    this.update()

    // 1秒后关闭闪烁效果
    setTimeout(() => {
      this.state.cacheHitFlash = false
      this.update()
    }, 1000)
  }

  // 性能监控辅助方法
  private getMemoryUsage(): number {
    if ('memory' in performance) {
      return (performance as any).memory.usedJSHeapSize
    }
    return 0
  }

  private calculateInputComplexity(shapes: any[]): number {
    let complexity = 0
    shapes.forEach(shape => {
      if (shape.pathData) {
        // 简单估算：路径长度作为复杂度指标
        complexity += shape.pathData.length
      } else if (shape.type === 'rect') {
        complexity += 4 // 矩形4个点
      } else if (shape.type === 'circle') {
        complexity += 32 // 圆形约32个点
      }
    })
    return complexity
  }

  private calculateOutputComplexity(result: BooleanResult): number {
    if (result.pathData) {
      // 简单估算：路径长度作为复杂度指标
      return result.pathData.length
    }
    return 0
  }

  private formatMemory(bytes: number): string {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }
}
