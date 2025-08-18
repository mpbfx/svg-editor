import Konva from 'konva'
import { tag, Component } from 'omi'

import PathProcessPanel from '../PathProcessPanel'

import {
  performBatchBooleanOperation,
  performPrecisionBooleanOperation,
} from '@/service/boolean-ops'
import { booleanOpShortcutManager } from '@/service/shortcuts'
import { isSimplificationEnabled, simplificationTolerance } from '@/store/uiState'
import { BooleanOpType, BooleanResult } from '@/types'

// 引入新的单引擎双模式系统
import { booleanOps } from '../../../core/algorithms'
import { BooleanOperationType, ProcessingMode, BooleanResult as NewBooleanResult } from '../../../core/algorithms/types'
import { KonvaBridge } from '../../../core/canvas/konva-bridge'
// 引入 Worker 管理器
import { workerManager } from '../../../core/worker-manager'

interface TransformData {
  position: { x: number; y: number }
  scale: { x: number; y: number }
  rotation: number
  bounds: { x: number; y: number; width: number; height: number }
  pathData?: string
}

interface ResultShapeData {
  id?: string
  type?: string
  x?: number
  y?: number
  width?: number
  height?: number
  pathData?: string
  operationType?: string
  inputShapes?: unknown[]
  timestamp?: number
}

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
  selectedShapes: Konva.Shape[] // 添加选中的图形数组
  history: string[]
  historyIndex: number
  lastBooleanResult: BooleanResult | null
  // 变换数据
  currentTransformData: TransformData | null
  isTransforming: boolean
  selectedShapeId: string | null
  // 吸附和辅助线控制
  snapEnabled: boolean
  guidesEnabled: boolean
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
  }>
  // 新增：单引擎双模式支持
  processingMode: ProcessingMode
  showPreview: boolean
  newBooleanResult: NewBooleanResult | null
  performanceStats: {
    realtimeAvgTime: number
    precisionAvgTime: number
    cacheHitRate: number
    errorRate: number
  }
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
    history: [],
    historyIndex: -1,
    lastBooleanResult: null,
    // 初始化变换数据
    currentTransformData: null,
    isTransforming: false,
    selectedShapeId: null,
    // 初始化吸附和辅助线状态
    snapEnabled: true,
    guidesEnabled: true,
    // 初始化性能监控数据
    isOperating: false,
    operationStartTime: null,
    lastOperationDuration: null,
    operationHistory: [],
    // 新增：单引擎双模式状态
    processingMode: 'realtime',
    showPreview: true,
    newBooleanResult: null,
    performanceStats: {
      realtimeAvgTime: 0,
      precisionAvgTime: 0,
      cacheHitRate: 0,
      errorRate: 0
    }
  }

  private keydownHandler?: (e: KeyboardEvent) => void
  private konvaBridge?: KonvaBridge

  // 事件监听器
  private selectionChangeHandler: ((e: CustomEvent) => void) | null = null
  private transformEventListener: ((e: CustomEvent) => void) | null = null

  /**
   * 新增：初始化 Konva 桥接器
   */
  initializeKonvaBridge(layer: Konva.Layer) {
    this.konvaBridge = new KonvaBridge(layer)
  }

  /**
   * 新增：更新性能统计
   */
  updatePerformanceStats = () => {
    const metrics = booleanOps.getMetrics()
    this.state.performanceStats = {
      realtimeAvgTime: metrics.modeStats.realtime.averageTime,
      precisionAvgTime: metrics.modeStats.precision.averageTime,
      cacheHitRate: metrics.cacheHitRate,
      errorRate: metrics.errorRate
    }
    this.update()
  }

  /**
   * 新增：使用 Worker 执行布尔运算（演示 UI→Worker→Store→Canvas 链路）
   */
  performWorkerBooleanOp = async (operation: BooleanOperationType) => {
    const { selectedShapes } = this.state
    if (selectedShapes.length < 2) {
      this.state.message = '请至少选择两个图形进行布尔运算'
      this.update()
      return
    }

    if (!this.konvaBridge) {
      this.state.message = 'Konva 桥接器未初始化'
      this.update()
      return
    }

    this.state.isOperating = true
    this.state.operationStartTime = performance.now()
    this.state.message = `正在使用 Worker 执行${operation}运算...`
    this.update()

    try {
      // 提取路径数据
      const pathA = this.konvaBridge.extractPathFromShape(selectedShapes[0])
      const pathB = this.konvaBridge.extractPathFromShape(selectedShapes[1])

      // 🔥 关键：使用 Worker 进行计算
      const result = await workerManager.computeBoolean({
        pathA,
        pathB, 
        operation,
        mode: this.state.processingMode || 'realtime'
      })

      console.log('🎯 Worker 计算结果:', result)

      if (result && result.success) {
        // 更新 Store（模拟）
        this.state.lastBooleanResult = {
          success: true,
          pathData: result.paths?.[0] || '',
          operationType: operation,
          inputShapes: selectedShapes,
          timestamp: Date.now()
        }

        // 渲染到 Canvas
        if (result.paths && result.paths.length > 0) {
          this.konvaBridge.renderPreview({
            success: true,
            paths: result.paths,
            polygons: result.polygons || [],
            metadata: result.metadata || {}
          }, {
            fill: 'rgba(50, 205, 50, 0.4)',
            stroke: '#32cd32',
            strokeWidth: 3,
            opacity: 0.9
          })
        }

        this.state.message = `✅ Worker 布尔运算完成: ${operation} (${(performance.now() - this.state.operationStartTime).toFixed(2)}ms)`
      } else {
        throw new Error(result?.error || '未知错误')
      }

    } catch (error) {
      console.error('❌ Worker 布尔运算失败:', error)
      this.state.message = `❌ Worker 运算失败: ${error instanceof Error ? error.message : '未知错误'}`
    } finally {
      this.state.isOperating = false
      this.update()
    }
  }

  /**
   * 新增：执行单引擎双模式布尔运算
   */
  performNewBooleanOp = async (operation: BooleanOperationType) => {
    const { selectedShapes } = this.state
    if (selectedShapes.length < 2) {
      this.state.message = '请至少选择两个图形进行布尔运算'
      this.update()
      return
    }

    if (!this.konvaBridge) {
      this.state.message = 'Konva 桥接器未初始化'
      this.update()
      return
    }

    this.state.isOperating = true
    this.state.operationStartTime = performance.now()
    this.state.message = `正在执行${operation}运算...`
    this.update()

    try {
      // 提取路径数据
      const pathA = this.konvaBridge.extractPathFromShape(selectedShapes[0])
      const pathB = this.konvaBridge.extractPathFromShape(selectedShapes[1])

      let result: NewBooleanResult

      if (this.state.processingMode === 'realtime') {
        // 实时预览模式
        result = await booleanOps.previewOperation(pathA, pathB, operation)
        
        if (this.state.showPreview && result.success) {
          this.konvaBridge.renderPreview(result, {
            fill: 'rgba(0, 150, 255, 0.3)',
            stroke: '#0096ff',
            strokeWidth: 2,
            opacity: 0.8
          })
        }
      } else {
        // 精确确认模式
        result = await booleanOps.confirmOperation(pathA, pathB, operation)
        
        if (result.success) {
          // 应用到画布
          this.konvaBridge.applyResult(result, selectedShapes)
        }
      }

      // 记录操作完成时间
      const endTime = performance.now()
      const duration = this.state.operationStartTime ? endTime - this.state.operationStartTime : 0
      
      this.state.lastOperationDuration = duration
      this.state.isOperating = false
      this.state.operationStartTime = null
      this.state.newBooleanResult = result

      // 更新性能统计
      this.updatePerformanceStats()

      if (result.success) {
        let message = `${operation}运算完成！`
        message += ` (${duration.toFixed(0)}ms)`
        if (result.metadata.cacheHit) {
          message += ' [缓存命中]'
        }
        
        this.state.message = message
        
        if (this.state.processingMode === 'precision') {
          // 精确模式完成后自动清除选择
          this.clearSelection()
        }
      } else {
        this.state.message = `${operation}运算失败: ${result.error?.message || '未知错误'}`
      }

      this.update()

    } catch (error) {
      this.state.isOperating = false
      this.state.operationStartTime = null
      
      const errorMsg = error instanceof Error ? error.message : '未知错误'
      this.state.message = `运算失败: ${errorMsg}`
      this.update()
    }
  }

  /**
   * 新增：确认预览结果
   */
  confirmPreview = async () => {
    if (!this.konvaBridge || !this.state.newBooleanResult || this.state.selectedShapes.length < 2) {
      return
    }

    this.state.isOperating = true
    this.state.message = '正在确认预览结果...'
    this.update()

    try {
      // 提取路径数据
      const pathA = this.konvaBridge.extractPathFromShape(this.state.selectedShapes[0])
      const pathB = this.konvaBridge.extractPathFromShape(this.state.selectedShapes[1])

      // 执行精确运算
      const operation = this.state.newBooleanResult.metadata.operation
      const result = await booleanOps.confirmOperation(pathA, pathB, operation)

      if (result.success) {
        // 应用到画布
        this.konvaBridge.applyResult(result, this.state.selectedShapes)
        this.state.message = '预览结果已确认并应用'
        this.clearSelection()
      } else {
        this.state.message = `确认失败: ${result.error?.message || '未知错误'}`
      }

    } catch (error) {
      this.state.message = `确认失败: ${error instanceof Error ? error.message : '未知错误'}`
    }

    this.state.isOperating = false
    this.state.processingMode = 'realtime' // 重置为实时模式
    this.update()
  }

  /**
   * 新增：取消预览
   */
  cancelPreview = () => {
    if (this.konvaBridge) {
      this.konvaBridge.clearPreview()
    }
    this.state.newBooleanResult = null
    this.state.message = '预览已取消'
    this.update()
  }

  /**
   * 新增：切换处理模式
   */
  toggleProcessingMode = () => {
    const newMode: ProcessingMode = this.state.processingMode === 'realtime' ? 'precision' : 'realtime'
    this.state.processingMode = newMode
    this.state.message = `切换到${newMode === 'realtime' ? '实时预览' : '精确'}模式`
    
    if (newMode === 'precision' && this.konvaBridge) {
      // 切换到精确模式时清除预览
      this.konvaBridge.clearPreview()
    }
    
    this.update()
  }

  /**
   * 新增：切换预览显示
   */
  togglePreview = () => {
    this.state.showPreview = !this.state.showPreview
    this.state.message = `预览显示已${this.state.showPreview ? '开启' : '关闭'}`
    
    if (!this.state.showPreview && this.konvaBridge) {
      this.konvaBridge.clearPreview()
    }
    
    this.update()
  }

  // 布尔运算操作
  performBooleanOp = async (operationType: BooleanOpType) => {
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

    try {
      let result: BooleanResult
      if (selectedShapes.length > 2) {
        // 批量布尔运算
        result = await performBatchBooleanOperation(selectedShapes, operationType)
      } else {
        // 两个图形的布尔运算
        result = await performPrecisionBooleanOperation(
          selectedShapes[0],
          selectedShapes[1],
          operationType
        )
      }

      const endTime = performance.now()
      const duration = this.state.operationStartTime ? endTime - this.state.operationStartTime : 0
      this.state.lastOperationDuration = duration
      this.state.isOperating = false
      this.state.operationStartTime = null

      this.state.operationHistory.unshift({
        operation: `${this.getOperationName(operationType)} (x${selectedShapes.length})`,
        duration: duration,
        timestamp: Date.now(),
        complexityScore: result.complexityScore,
        timeout: result.timeout,
      })

      if (this.state.operationHistory.length > 10) {
        this.state.operationHistory = this.state.operationHistory.slice(0, 10)
      }

      if (result.success && result.resultShape) {
        this.createResultShape(result.resultShape)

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
        error: errorMsg,
        operationType: operationType,
        inputShapes: [],
        timestamp: Date.now(),
      }
      this.update()
    }
  }

  // 创建结果图形
  private createResultShape = (resultShape: ResultShapeData) => {
    // 直接使用原始的布尔运算结果，保持精确性
    const preciseResultShape = {
      id: resultShape.id || `result-${Date.now()}`,
      type: 'path', // 布尔运算结果应该是路径类型
      x: resultShape.x || 0,
      y: resultShape.y || 0,
      width: resultShape.width || 100,
      height: resultShape.height || 100,
      pathData: resultShape.pathData || '', // 保持原始的 pathData
      selected: false,
      // 添加更多精确属性
      operationType: resultShape.operationType,
      inputShapes: resultShape.inputShapes,
      timestamp: resultShape.timestamp,
    }

    // 触发画布更新，显示结果图形
    const event = new CustomEvent('boolean-operation-result', {
      detail: { resultShape: preciseResultShape },
    })
    document.dispatchEvent(event)
  }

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
    this.state.message = '已清除结果'
    this.update()

    // 触发自定义事件，通知画布清除结果
    const event = new CustomEvent('clear-result')
    document.dispatchEvent(event)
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
    if (this.state.historyIndex > 0) {
      this.state.historyIndex = this.state.historyIndex - 1
      this.state.message = '已撤销'
      this.update()
    }
  }

  // 重做
  redo = () => {
    if (this.state.historyIndex < this.state.history.length - 1) {
      this.state.historyIndex = this.state.historyIndex + 1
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
    return (
      <div style="padding: 16px; height: 100%; overflow-y: auto;">
        <h2 style="font-size: 18px; font-weight: 600; margin-bottom: 16px; color: #1f2937;">
          🔧 布尔运算 - 完整版
        </h2>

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
            历史记录: {this.state.history.length} 个快照 | 位置: {this.state.historyIndex + 1} /{' '}
            {this.state.history.length}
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

          {/* Worker 演示按钮 */}
          <button
            style="padding: 10px; border-radius: 6px; border: none; font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.2s; background: #10b981; color: white; margin-top: 8px; width: 100%;"
            onClick={() => {
              this.performWorkerBooleanOp('union')
            }}
          >
            🔥 Worker 演示 (UI→Worker→Canvas)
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
              启用路径简化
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
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px;">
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
              <div style="display: flex; align-items: center; gap: 4px;">
                <span
                  style={`width: 6px; height: 6px; border-radius: 50%; background: ${
                    this.state.guidesEnabled ? '#3b82f6' : '#9ca3af'
                  };`}
                ></span>
                <span style="font-weight: 500;">辅助线:</span> 显示对齐辅助线和吸附点指示器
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
                this.state.historyIndex > 0
                  ? 'background: #3b82f6; color: white; hover:background: #2563eb'
                  : 'background: #e5e7eb; color: #9ca3af; cursor: not-allowed'
              }`}
              disabled={this.state.historyIndex <= 0}
              onClick={this.undo}
            >
              ↩️ 撤销
            </button>

            <button
              style={`padding: 8px 12px; border-radius: 6px; border: none; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.2s; ${
                this.state.historyIndex < this.state.history.length - 1
                  ? 'background: #3b82f6; color: white; hover:background: #2563eb'
                  : 'background: #e5e7eb; color: #9ca3af; cursor: not-allowed'
              }`}
              disabled={this.state.historyIndex >= this.state.history.length - 1}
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
