import Konva from 'konva'
import { tag, Component } from 'omi'

import PathProcessPanel from '../PathProcessPanel'

import {
  performBatchBooleanOperation,
  performPrecisionBooleanOperation,
} from '@/service/booleanOps.ts'
import { workerManager } from '@/core/worker-manager.js'
import { booleanOpShortcutManager } from '@/service/shortcuts'
import {
  addBooleanResult,
  clearBooleanResults,
  undo as storeUndo,
  redo as storeRedo,
  historyInfo,
} from '@/store'
import { selectedShapes as booleanSelectedShapes } from '@/store/booleanState'
import { isSimplificationEnabled, simplificationTolerance } from '@/store/uiState'
import { BooleanOpType, BooleanResult } from '@/types'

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

}

@tag('boolean-ops-panel')
export default class BooleanOpsPanel extends Component<BooleanOpsPanelState> {
  static override css = `
    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.5; }
    }
    
    @keyframes spin {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(360deg); }
    }
    
    .transform-indicator {
      animation: pulse 2s infinite;
    }
    
    .transform-data-card {
      transition: all 0.3s ease;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    }
    
    .transform-data-card:hover {
      box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
    }
    
    .transform-value {
      font-family: 'SF Mono', Monaco, 'Cascadia Code', 'Roboto Mono', Consolas, 'Courier New', monospace;
      transition: color 0.2s ease;
    }
    
    .transform-active {
      border-color: #0ea5e9 !important;
      background-color: #f0f9ff !important;
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.5; }
    }

    @keyframes shimmer {
      0% { background-position: -200px 0; }
      100% { background-position: 200px 0; }
    }

    .performance-shimmer {
      background: linear-gradient(90deg, #fef3c7 0%, #fbbf24 50%, #fef3c7 100%);
      background-size: 200px 100%;
      animation: shimmer 2s infinite;
    }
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
  }

  private keydownHandler?: (e: KeyboardEvent) => void
  // 新增：布尔运算模式（realtime/high-precision）
  private booleanMode: 'realtime' | 'high-precision' = 'realtime'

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

  // 性能监控相关
  private fpsCounter = 0
  private lastFpsTime = performance.now()
  private frameCount = 0
  private performanceObserver?: PerformanceObserver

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
  performBooleanOp = async (operationType: BooleanOpType) => {
    console.log('🚀 开始布尔运算:', operationType)
    console.log('📊 选中的图形数量:', this.state.selectedShapes.length)

    const { selectedShapes } = this.state
    if (selectedShapes.length < 2) {
      this.state.message = '请至少选择两个图形进行布尔运算'
      this.update()
      return
    }

    if (!operationType) {
      this.state.message = '不支持的操作类型'
      this.update()
      return
    }

    this.state.isOperating = true
    this.state.operationStartTime = performance.now()
    this.state.message = `正在执行${this.getOperationName(operationType)}运算... (${
      selectedShapes.length
    }个图形)`
    this.update()

    // 性能监控标记
    const uiStartTime = performance.now()
    let workerStartTime: number = 0
    let workerEndTime: number = 0

    try {
      let result: BooleanResult

      // 🚀 阶段0集成：优先使用新的 WASM 系统
      if (selectedShapes.length === 2) {
        // 两个图形的布尔运算 - 优先使用新的 WASM 系统
        try {
          console.log('🚀 阶段0：优先使用新的 WASM 系统')
          console.log('📊 选中图形数据:', selectedShapes)
          
          // 尝试使用新的 WASM 系统
          result = await performPrecisionBooleanOperation(
            selectedShapes[0],
            selectedShapes[1],
            operationType
          )
          console.log('✅ 新 WASM 系统运算完成')
        } catch (wasmError) {
          console.warn('⚠️ 新 WASM 系统失败，回退到 Worker 系统:', wasmError)
          
          try {
            // 回退到 Worker + Clipper Runner 系统
            console.log('🚀 阶段1：使用 Worker + Clipper Runner 系统')

            // 先测试 Worker 是否可用
            if (typeof workerManager === 'undefined') {
              throw new Error('Worker Manager 未定义')
            }

            console.log('✅ Worker Manager 可用:', workerManager)

            // 转换图形数据为 Worker 需要的格式
            const pathA = this.convertShapeToPath(selectedShapes[0])
            const pathB = this.convertShapeToPath(selectedShapes[1])

            console.log('📐 转换后的路径A:', pathA)
            console.log('📐 转换后的路径B:', pathB)

            // 调用 Worker（这里会使用 Clipper Runner）
            const mode = this.booleanMode
            console.log('🔄 准备调用 workerManager.computeBoolean...')
            console.log('📤 发送给 Worker 的数据:', {
              pathA: pathA,
              pathB: pathB,
              operation: this.mapOperationType(operationType),
              mode,
              preserveDetail: isSimplificationEnabled.value, // 当勾选时启用路径简化
              simplificationTolerance: simplificationTolerance.value, // 传递简化容差值
            })

            // 记录 Worker 开始时间
            workerStartTime = performance.now()
            const workerResult = await workerManager.computeBoolean({
              pathA: pathA,
              pathB: pathB,
              operation: this.mapOperationType(operationType),
              mode,
              preserveDetail: isSimplificationEnabled.value, // 当勾选时启用路径简化
              simplificationTolerance: simplificationTolerance.value, // 传递简化容差值
            })
            const workerEndTime = performance.now()

            console.log('✅ Worker + Clipper Runner 返回结果:', workerResult)

            // 转换 Worker 结果为 BooleanResult 格式
            result = this.convertWorkerResultToBooleanResult(
              workerResult,
              operationType,
              selectedShapes
            )

            // 新增：缓存命中时触发闪烁提示
            if (result.cacheHit) {
              this.state.cacheHitFlash = true
              this.update()
              setTimeout(() => {
                this.state.cacheHitFlash = false
                this.update()
              }, 1000)
            }

            console.log('🎯 阶段1 新系统运算完成')
          } catch (workerError) {
            console.warn('⚠️ Worker + Clipper Runner 失败，回退到旧系统:', workerError)
            console.error('❌ 错误详情:', workerError)
            if (workerError instanceof Error) {
              console.error('❌ 错误堆栈:', workerError.stack)
              console.error('❌ 错误名称:', workerError.name)
              console.error('❌ 错误消息:', workerError.message)
            }

            // 回退到旧的布尔运算实现
            console.log('🔄 回退到旧系统: performPrecisionBooleanOperation')
            result = await performPrecisionBooleanOperation(
              selectedShapes[0],
              selectedShapes[1],
              operationType
            )
            console.log('✅ 旧系统运算完成')
          }
        }
      } else if (selectedShapes.length > 2) {
        // 批量布尔运算 - 暂时使用本地计算
        result = await performBatchBooleanOperation(selectedShapes, operationType)
      } else {
        throw new Error('需要至少两个图形进行布尔运算')
      }

      const endTime = performance.now()
      const duration = this.state.operationStartTime ? endTime - this.state.operationStartTime : 0
      const workerTime = workerStartTime && workerEndTime ? workerEndTime - workerStartTime : 0
      const uiTime = uiStartTime && endTime ? endTime - uiStartTime : 0

      this.state.lastOperationDuration = duration
      this.state.isOperating = false
      this.state.operationStartTime = null

      this.state.operationHistory.unshift({
        operation: `${this.getOperationName(operationType)} (x${selectedShapes.length})`,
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

      if (result.success && result.pathData) {
        // 🚀 阶段0集成：交由 historyState 管理布尔结果与历史
        console.log('🎯 准备添加布尔结果到 Store:', result.pathData)
        addBooleanResult(result.pathData)

        let message = `${this.getOperationName(operationType)}运算完成！`
        if (result.timeout) {
          message += ` (${duration.toFixed(0)}ms - 超时简化)`
        } else {
          message += ` (${duration.toFixed(0)}ms)`
        }
        if (result.complexityScore !== undefined) {
          message += ` 复杂度: ${result.complexityScore.toFixed(1)}`
        }

        this.state.message = message
        this.state.lastBooleanResult = result
        this.update()
        this.clearSelection()

        console.log('✅ 布尔运算成功完成，结果已添加到 Store')
      } else {
        console.error('❌ 布尔运算失败:', result.error)
        let errorMessage = `${this.getOperationName(operationType)}运算失败: ${result.error}`
        if (result.timeout) {
          errorMessage += ` (${duration.toFixed(0)}ms - 超时)`
        }
        this.state.message = errorMessage
        this.state.lastBooleanResult = result
        this.update()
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
    }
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

  override render() {
    // 模式切换下拉框
    const modeSelect = (
      <div style={{ marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <label style={{ fontWeight: 500 }}>布尔运算模式：</label>
        <select
          value={this.booleanMode}
          onChange={this.handleModeChange}
          style={{ padding: '2px 8px', borderRadius: '4px', border: '1px solid #ccc' }}
        >
          <option value="realtime">Realtime（极速）</option>
          <option value="high-precision">High-Precision（高精度）</option>
        </select>
      </div>
    )
    return (
      <div style="padding: 16px; height: 100%; overflow-y: auto;">
        <h2 style="font-size: 18px; font-weight: 600; margin-bottom: 16px; color: #1f2937;">
          🔧 布尔运算 - 完整版
        </h2>

        {/* WASM 测试按钮 */}
        <div style="background: #e0f2fe; border: 1px solid #0288d1; padding: 12px; border-radius: 8px; margin-bottom: 16px;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
            <h3 style="font-size: 16px; font-weight: 600; color: #0277bd; margin: 0;">
              🧪 WASM 测试
            </h3>
            <div style="display: flex; gap: 8px;">
              <button
                onClick={this.testWasm}
                style={{
                  background: '#0288d1',
                  color: 'white',
                  border: 'none',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                测试 WASM
              </button>
              <button
                onClick={this.testWorker}
                style={{
                  background: '#f59e0b',
                  color: 'white',
                  border: 'none',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                测试 Worker
              </button>
              <button
                onClick={this.testSimplification}
                style={{
                  background: '#10b981',
                  color: 'white',
                  border: 'none',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                测试简化
              </button>
            </div>
          </div>
          <div style="font-size: 14px; color: #0277bd;">
            测试 Clipper2 WASM 模块和 Worker 是否能正常工作
          </div>
        </div>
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
            ⚡ 命中缓存，极速返回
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
        `}</style>
        {modeSelect}
        {/* 路径处理信息面板 */}
        <PathProcessPanel />

        {/* 状态显示 */}
        <div style="background: #f3f4f6; padding: 12px; border-radius: 8px; margin-bottom: 16px;">
          <div style="font-size: 14px; color: #6b7280; margin-bottom: 8px;">当前状态</div>
          <div style="font-size: 16px; color: #1f2937; font-weight: 500;">{this.state.message}</div>
          <div style="font-size: 14px; color: #6b7280; margin-top: 4px;">
            已选择: {this.state.selectedShapeCount} 个图形
          </div>
          <div style="font-size: 12px; color: #6b7280; margin-top: 2px;">
            历史记录: {historyInfo.value.total} 个快照 | 位置: {historyInfo.value.current} /{' '}
            {historyInfo.value.total}
          </div>
        </div>

        {/* 性能监控显示 */}
        <div style="background: #fef3c7; border: 1px solid #f59e0b; padding: 12px; border-radius: 8px; margin-bottom: 16px;">
          <div style="display: flex; align-items: center; margin-bottom: 8px;">
            <h3 style="font-size: 16px; font-weight: 600; color: #92400e; margin: 0; flex-grow: 1;">
              ⚡ 性能监控
            </h3>
            {this.state.isOperating && (
              <span style="font-size: 12px; color: #f59e0b; animation: pulse 2s infinite;">
                🔄 运算中...
              </span>
            )}
          </div>

          {/* 当前操作状态 */}
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
            <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #fbbf24;">
              <div style="font-size: 11px; color: #92400e; font-weight: 600;">当前状态</div>
              <div style="font-size: 14px; color: #92400e;">
                {this.state.isOperating ? '运算中' : '空闲'}
              </div>
            </div>
            <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #fbbf24;">
              <div style="font-size: 11px; color: #92400e; font-weight: 600;">上次耗时</div>
              <div style="font-size: 14px; color: #92400e;">
                {this.state.lastOperationDuration !== null
                  ? `${this.state.lastOperationDuration.toFixed(0)}ms`
                  : '无数据'}
              </div>
            </div>
          </div>

          {/* 实时性能指标 */}
          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 8px;">
            <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #fbbf24;">
              <div style="font-size: 11px; color: #92400e; font-weight: 600;">FPS</div>
              <div style="font-size: 14px; color: #92400e;">{this.state.fps}</div>
            </div>
            <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #fbbf24;">
              <div style="font-size: 11px; color: #92400e; font-weight: 600;">帧时间</div>
              <div style="font-size: 14px; color: #92400e;">
                {this.state.frameTime.toFixed(1)}ms
              </div>
            </div>
            <div style="background: white; padding: 6px 8px; border-radius: 4px; border: 1px solid #fbbf24;">
              <div style="font-size: 11px; color: #92400e; font-weight: 600;">内存</div>
              <div style="font-size: 14px; color: #92400e;">
                {this.state.memoryUsage ? `${this.state.memoryUsage.toFixed(1)}MB` : 'N/A'}
              </div>
            </div>
          </div>

          {/* 最近操作历史 */}
          {this.state.operationHistory.length > 0 && (
            <div style="margin-top: 8px;">
              <div style="font-size: 12px; color: #92400e; font-weight: 600; margin-bottom: 4px;">
                最近操作记录:
              </div>
              <div style="max-height: 120px; overflow-y: auto; background: white; border-radius: 4px; padding: 6px;">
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
                  🔄 变换中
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

        {/* 测试按钮 */}
        <div style="margin-bottom: 16px;">
          <button
            style="padding: 8px 16px; border-radius: 6px; border: 1px solid #d1d5db; background: #10b981; color: white; font-size: 14px; font-weight: 500; cursor: pointer;"
            onClick={() => {
              this.state.message = '测试按钮工作正常！'
              this.update()
            }}
          >
            🧪 测试按钮
          </button>


        </div>



        {/* 布尔运算按钮 */}
        <div style="margin-bottom: 20px;">
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px; color: #374151;">
            布尔运算操作
          </h3>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
            <button
              style={`padding: 10px; border-radius: 6px; border: none; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                this.state.canPerformBoolean
                  ? 'background: #3b82f6; color: white; hover:background: #2563eb'
                  : 'background: #e5e7eb; color: #9ca3af; cursor: not-allowed'
              }`}
              disabled={!this.state.canPerformBoolean}
              onClick={() => this.performBooleanOp('union')}
            >
              并集
            </button>

            <button
              style={`padding: 10px; border-radius: 6px; border: none; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                this.state.canPerformBoolean
                  ? 'background: #f59e0b; color: white; hover:background: #d97706'
                  : 'background: #e5e7eb; color: #9ca3af; cursor: not-allowed'
              }`}
              disabled={!this.state.canPerformBoolean}
              onClick={this.performBooleanOp.bind(this, 'intersect')}
            >
              交集
            </button>

            <button
              style={`padding: 10px; border-radius: 6px; border: none; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                this.state.canPerformBoolean
                  ? 'background: #ef4444; color: white; hover:background: #dc2626'
                  : 'background: #e5e7eb; color: #9ca3af; cursor: not-allowed'
              }`}
              disabled={!this.state.canPerformBoolean}
              onClick={this.performBooleanOp.bind(this, 'subtract')}
            >
              差集
            </button>

            <button
              style={`padding: 10px; border-radius: 6px; border: none; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                this.state.canPerformBoolean
                  ? 'background: #8b5cf6; color: white; hover:background: #7c3aed'
                  : 'background: #e5e7eb; color: #9ca3af; cursor: not-allowed'
              }`}
              disabled={!this.state.canPerformBoolean}
              onClick={this.performBooleanOp.bind(this, 'xor')}
            >
              异或
            </button>
          </div>
          <div style="margin-top: 8px; font-size: 12px; color: #6b7280;">
            提示：按 ctrl/meta 的同时按 U / I / S / X 可触发并集 / 交集 / 差集 / 异或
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
        <div style="margin-bottom: 20px;">
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 12px; color: #374151;">
            🎯 辅助功能
          </h3>
          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 12px;">
            <button
              style={`padding: 10px 12px; border-radius: 6px; border: 1px solid ${
                this.state.snapEnabled ? '#10b981' : '#d1d5db'
              }; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                this.state.snapEnabled
                  ? 'background: #10b981; color: white; box-shadow: 0 2px 4px rgba(16, 185, 129, 0.2);'
                  : 'background: white; color: #6b7280;'
              }`}
              onClick={this.toggleSnap}
            >
              <div style="display: flex; align-items: center; justify-content: center; gap: 4px;">
                <span>🧲</span>
                <span style="font-size: 13px;">
                  {this.state.snapEnabled ? '吸附: 开' : '吸附: 关'}
                </span>
              </div>
            </button>

            <button
              style={`padding: 10px 12px; border-radius: 6px; border: 1px solid ${
                this.state.guidesEnabled ? '#3b82f6' : '#d1d5db'
              }; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                this.state.guidesEnabled
                  ? 'background: #3b82f6; color: white; box-shadow: 0 2px 4px rgba(59, 130, 246, 0.2);'
                  : 'background: white; color: #6b7280;'
              }`}
              onClick={this.toggleGuides}
            >
              <div style="display: flex; align-items: center; justify-content: center; gap: 4px;">
                <span>📏</span>
                <span style="font-size: 13px;">
                  {this.state.guidesEnabled ? '辅助线: 开' : '辅助线: 关'}
                </span>
              </div>
            </button>

            <button
              style={`padding: 10px 12px; border-radius: 6px; border: 1px solid ${
                this.state.goldenRatioEnabled ? '#fbbf24' : '#d1d5db'
              }; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                this.state.goldenRatioEnabled
                  ? 'background: #fbbf24; color: white; box-shadow: 0 2px 4px rgba(251, 191, 36, 0.2);'
                  : 'background: white; color: #6b7280;'
              }`}
              onClick={this.toggleGoldenRatio}
              title="黄金比例吸附 (0.382, 0.618)"
            >
              <div style="display: flex; align-items: center; justify-content: center; gap: 4px;">
                <span>🌟</span>
                <span style="font-size: 13px;">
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

        {/* 工具按钮 */}
        <div style="margin-bottom: 20px;">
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
              style="padding: 10px; border-radius: 6px; border: 1px solid #d1d5db; background: white; color: #374151; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; hover:background: #f9fafb;"
              onClick={this.clearSelection}
            >
              🧹 清除选择
            </button>

            <button
              style="padding: 10px; border-radius: 6px; border: 1px solid #d1d5db; background: white; color: #374151; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; hover:background: #f9fafb;"
              onClick={this.clearResult}
            >
              🗑️ 清除结果
            </button>

            <button
              style="padding: 10px; border-radius: 6px; border: 1px solid #d1d5db; background: white; color: #374151; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; hover:background: #f9fafb;"
              onClick={this.resetScene}
            >
              🔄 重置场景
            </button>

            <button
              style="padding: 10px; border-radius: 6px; border: 1px solid #d1d5db; background: white; color: #374151; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; hover:background: #f9fafb;"
              onClick={this.addRandomShape}
            >
              🎲 添加随机图形
            </button>
          </div>
        </div>

        {/* 变换功能说明 */}
        <div style="margin-bottom: 20px; padding: 12px; background: #f0f9ff; border: 1px solid #0284c7; border-radius: 6px;">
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

        {/* 历史操作 */}
        <div style="margin-bottom: 20px;">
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
              ↩️ 撤销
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
              ↪️ 重做
            </button>
          </div>
        </div>

        {/* 运算结果显示 */}
        {this.state.lastBooleanResult && (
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
        )}

        {/* 消息显示 */}
        <div style="background: #f0f9ff; border: 1px solid #bae6fd; padding: 12px; border-radius: 8px; margin-bottom: 16px;">
          <div style="font-size: 14px; color: #0369a1;">💡 {this.state.message}</div>
        </div>

        {/* 使用说明 */}
        <div style="padding: 12px; background: #fef3c7; border: 1px solid #fbbf24; border-radius: 8px; margin-bottom: 16px;">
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
              • <strong>快捷键:</strong> U=并集，I=交集，S=差集，X=异或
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
              • <strong>几何精确:</strong> 使用polygon-clipping库进行真正的几何运算
            </p>
            <p style="margin: 4px 0;">
              • <strong>复杂形状支持:</strong> 星形、心形、箭头等复杂路径会被转换为多边形处理
            </p>
            <p style="margin: 4px 0;">
              • <strong>结果显示:</strong> 绿色图形为精确运算结果，保持精确的路径数据
            </p>
            <p style="margin: 4px 0;">
              • <strong>连续运算:</strong> 绿色结果图形可以被选择，用于后续的布尔运算
            </p>
            <p style="margin: 4px 0;">
              • <strong>任意组合:</strong> 任意两种图形类型都可以进行布尔运算
            </p>
          </div>
        </div>

        {/* 高级功能说明 */}
        <div style="padding: 12px; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px;">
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
          </div>
        </div>
      </div>
    )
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
      const { selectedShapes, selectedShapeCount } = e.detail

      this.state.canPerformBoolean = selectedShapeCount >= 2
      this.state.selectedShapeCount = selectedShapeCount
      this.state.selectedShapes = selectedShapes || [] // 保存选中的图形数据

      // 如果选择了单个图形，保存其ID用于变换监听
      if (selectedShapeCount === 1 && selectedShapes && selectedShapes.length > 0) {
        this.state.selectedShapeId = selectedShapes[0].id
      } else {
        this.state.selectedShapeId = null
        this.state.currentTransformData = null
        this.state.isTransforming = false
      }

      this.state.message =
        selectedShapeCount >= 2
          ? `已选择 ${selectedShapeCount} 个图形，可以进行布尔运算！`
          : selectedShapeCount === 1
          ? '已选择1个图形，请再选择至少1个图形进行布尔运算'
          : '请选择至少两个图形进行布尔运算'
      this.update()
    }

    // 监听变换事件
    this.transformEventListener = (e: CustomEvent) => {
      const { shapeId, transform } = e.detail

      // 只处理当前选中图形的变换事件
      if (this.state.selectedShapeId && this.state.selectedShapeId === shapeId) {
        this.state.currentTransformData = {
          position: transform.position,
          scale: transform.scale,
          rotation: transform.rotation,
          bounds: transform.bounds,
          pathData: transform.pathData,
        }

        // 设置变换状态
        this.state.isTransforming = e.type.includes('transform') && !e.type.includes('transformend')

        this.update()
      }
    }

    // 绑定事件监听器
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
        this.performBooleanOp(booleanOpType)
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

    // 初始化性能监控
    this.initializePerformanceMonitoring()
  }

  /**
   * 初始化性能监控
   */
  private initializePerformanceMonitoring() {
    // FPS 监控
    const updateFPS = () => {
      this.frameCount++
      const now = performance.now()
      if (now - this.lastFpsTime >= 1000) {
        this.state.fps = Math.round((this.frameCount * 1000) / (now - this.lastFpsTime))
        this.state.frameTime = 1000 / this.state.fps
        this.frameCount = 0
        this.lastFpsTime = now
        this.update()
      }
      requestAnimationFrame(updateFPS)
    }
    requestAnimationFrame(updateFPS)

    // 内存使用监控（如果支持）
    if ('memory' in performance) {
      setInterval(() => {
        this.state.memoryUsage = (performance as any).memory.usedJSHeapSize / 1024 / 1024
        this.update()
      }, 2000)
    }
  }

  /**
   * 测试 WASM 模块
   */
  private async testWasm() {
    try {
      console.log('🧪 开始测试 WASM...')

      // 导入测试函数
      const { testClipperWasm } = await import('@/utils/clipper-wasm')

      // 执行测试
      const result = await testClipperWasm()

      // 显示结果
      alert(`WASM 测试结果: ${result}`)
      console.log('✅ WASM 测试完成:', result)
    } catch (error) {
      console.error('❌ WASM 测试失败:', error)
      alert(`WASM 测试失败: ${error.message}`)
    }
  }

  /**
   * 测试路径简化功能
   */
  private async testSimplification() {
    try {
      console.log('🧪 开始测试路径简化...')
      console.log('🔧 当前简化设置:', {
        enabled: isSimplificationEnabled.value,
        tolerance: simplificationTolerance.value,
      })

      // 检查 Worker Manager 是否可用
      if (typeof workerManager === 'undefined') {
        throw new Error('Worker Manager 未定义')
      }

      // 创建高密度测试数据
      const testPathA = []
      const testPathB = []

      // 生成一个有很多点的矩形
      for (let i = 0; i <= 100; i += 2) {
        testPathA.push({ type: 'L', points: [i, 0] })
      }
      for (let i = 0; i <= 100; i += 2) {
        testPathA.push({ type: 'L', points: [100, i] })
      }
      for (let i = 100; i >= 0; i -= 2) {
        testPathA.push({ type: 'L', points: [i, 100] })
      }
      for (let i = 100; i >= 0; i -= 2) {
        testPathA.push({ type: 'L', points: [0, i] })
      }

      testPathA.unshift({ type: 'M', points: [0, 0] })
      testPathA.push({ type: 'Z', points: [] })

      // 生成另一个有很多点的矩形
      for (let i = 0; i <= 80; i += 2) {
        testPathB.push({ type: 'L', points: [50 + i, 50] })
      }
      for (let i = 0; i <= 80; i += 2) {
        testPathB.push({ type: 'L', points: [130, 50 + i] })
      }
      for (let i = 80; i >= 0; i -= 2) {
        testPathB.push({ type: 'L', points: [50 + i, 130] })
      }
      for (let i = 80; i >= 0; i -= 2) {
        testPathB.push({ type: 'L', points: [50, 50 + i] })
      }

      testPathB.unshift({ type: 'M', points: [50, 50] })
      testPathB.push({ type: 'Z', points: [] })

      console.log('📊 测试数据点数:', {
        pathA: testPathA.length,
        pathB: testPathB.length,
      })

      // 调用 Worker
      const result = await workerManager.computeBoolean({
        pathA: testPathA,
        pathB: testPathB,
        operation: 'union',
        mode: 'realtime',
        preserveDetail: isSimplificationEnabled.value,
        simplificationTolerance: simplificationTolerance.value,
      })

      console.log('✅ 简化测试结果:', result)

      // 显示结果
      if (result && result.success) {
        const totalPaths = result.paths?.length || 0
        const totalPoints =
          result.paths?.reduce((sum, path) => sum + (path.points?.length || 0), 0) || 0
        alert(
          `简化测试成功！\n路径数: ${totalPaths}\n总点数: ${totalPoints}\n简化启用: ${isSimplificationEnabled.value}\n容差值: ${simplificationTolerance.value}`
        )
      } else {
        alert(`简化测试失败: ${result?.error || '未知错误'}`)
      }
    } catch (error) {
      console.error('❌ 简化测试失败:', error)
      alert(`简化测试失败: ${error.message}`)
    }
  }

  /**
   * 测试 Worker 模块
   */
  private async testWorker() {
    try {
      console.log('🧪 开始测试 Worker...')

      // 检查 Worker Manager 是否可用
      if (typeof workerManager === 'undefined') {
        throw new Error('Worker Manager 未定义')
      }

      console.log('✅ Worker Manager 可用:', workerManager)

      // 创建测试数据 - 使用更多点来测试简化效果
      const testPathA = [
        { type: 'M', points: [0, 0] },
        { type: 'L', points: [20, 0] },
        { type: 'L', points: [40, 0] },
        { type: 'L', points: [60, 0] },
        { type: 'L', points: [80, 0] },
        { type: 'L', points: [100, 0] },
        { type: 'L', points: [100, 20] },
        { type: 'L', points: [100, 40] },
        { type: 'L', points: [100, 60] },
        { type: 'L', points: [100, 80] },
        { type: 'L', points: [100, 100] },
        { type: 'L', points: [80, 100] },
        { type: 'L', points: [60, 100] },
        { type: 'L', points: [40, 100] },
        { type: 'L', points: [20, 100] },
        { type: 'L', points: [0, 100] },
        { type: 'L', points: [0, 80] },
        { type: 'L', points: [0, 60] },
        { type: 'L', points: [0, 40] },
        { type: 'L', points: [0, 20] },
        { type: 'L', points: [0, 0] },
        { type: 'Z', points: [] },
      ]

      const testPathB = [
        { type: 'M', points: [50, 50] },
        { type: 'L', points: [70, 50] },
        { type: 'L', points: [90, 50] },
        { type: 'L', points: [110, 50] },
        { type: 'L', points: [130, 50] },
        { type: 'L', points: [150, 50] },
        { type: 'L', points: [150, 70] },
        { type: 'L', points: [150, 90] },
        { type: 'L', points: [150, 110] },
        { type: 'L', points: [150, 130] },
        { type: 'L', points: [150, 150] },
        { type: 'L', points: [130, 150] },
        { type: 'L', points: [110, 150] },
        { type: 'L', points: [90, 150] },
        { type: 'L', points: [70, 150] },
        { type: 'L', points: [50, 150] },
        { type: 'L', points: [50, 130] },
        { type: 'L', points: [50, 110] },
        { type: 'L', points: [50, 90] },
        { type: 'L', points: [50, 70] },
        { type: 'L', points: [50, 50] },
        { type: 'Z', points: [] },
      ]

      console.log('📤 发送测试数据给 Worker:', {
        pathA: testPathA,
        pathB: testPathB,
        operation: 'union',
        mode: 'realtime',
        preserveDetail: isSimplificationEnabled.value, // 当勾选时启用路径简化
        simplificationTolerance: simplificationTolerance.value, // 传递简化容差值
      })

      // 调用 Worker
      const result = await workerManager.computeBoolean({
        pathA: testPathA,
        pathB: testPathB,
        operation: 'union',
        mode: 'realtime',
        preserveDetail: isSimplificationEnabled.value, // 当勾选时启用路径简化
        simplificationTolerance: simplificationTolerance.value, // 传递简化容差值
      })

      console.log('✅ Worker 返回结果:', result)

      // 显示结果
      if (result && result.success) {
        alert(`Worker 测试成功！结果路径数: ${result.paths?.length || 0}`)
      } else {
        alert(`Worker 测试失败: ${result?.error || '未知错误'}`)
      }
    } catch (error) {
      console.error('❌ Worker 测试失败:', error)
      alert(`Worker 测试失败: ${error.message}`)
    }
  }



  override uninstall() {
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
  }
}
