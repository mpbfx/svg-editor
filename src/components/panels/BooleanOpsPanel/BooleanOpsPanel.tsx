import Konva from 'konva'
import { tag, Component } from 'omi'

import { BooleanGroup } from '../../../core/BooleanGroup'
import { evaluationPipeline } from '../../../core/EvaluationPipeline'
import PathProcessPanel from '../PathProcessPanel'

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
} from '@/store'
import { selectedShapes as booleanSelectedShapes } from '@/store/booleanState'
import { PipelineStats, EvaluationResult } from '@/store/types'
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
  }>

  // 布尔组管理
  booleanGroups: BooleanGroup[]
  pipelineStats: PipelineStats | null
  selectedGroupId: string | null
  expandedGroups: Set<string>
  showGroupStats: boolean
  activeTab: 'operations' | 'groups'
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

    // 初始化布尔组管理
    booleanGroups: [],
    pipelineStats: null,
    selectedGroupId: null,
    expandedGroups: new Set(),
    showGroupStats: false,
    activeTab: 'operations',
  }

  private keydownHandler?: (e: KeyboardEvent) => void

  // 事件监听器
  private selectionChangeHandler: ((e: CustomEvent) => void) | null = null
  private transformEventListener: ((e: CustomEvent) => void) | null = null

  // 布尔组管理相关监听器
  private statsUnsubscribe: (() => void) | null = null
  private taskCompleteUnsubscribe: (() => void) | null = null
  private updateTimer: number | null = null

  // 布尔运算操作
  performBooleanOp = async (
    operationType: BooleanOpType,
    createAsGroup: boolean = true
  ): Promise<string | null> => {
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

    this.state.isOperating = true
    this.state.operationStartTime = performance.now()
    this.state.message = `正在执行${this.getOperationName(operationType)}运算... (${
      selectedShapes.length
    }个图形)`
    this.update()

    try {
      let result: BooleanResult
      // selectedShapes 已经是提取过的图形信息，不需要再次提取
      const extractedShapes = selectedShapes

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

      // 🔥 修复：正确处理空结果和有效结果
      if (result.success) {
        const isEmpty = (result as any).isEmpty || !result.resultShape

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
          // 交由 historyState 管理布尔结果与历史
          addBooleanResult(result.pathData)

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
        // console.error('❌ 布尔运算失败:', result.error)
        let errorMessage = `${this.getOperationName(operationType)}运算失败: ${result.error}`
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
    this.loadBooleanGroups()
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
      <div style="display: flex; flex-direction: column; height: 100%;">
        {/* 标签页切换 */}
        <div style="display: flex; border-bottom: 1px solid #e5e7eb; background: #f8fafc;">
          <button
            style={`flex: 1; padding: 12px 16px; border: none; background: ${
              this.state.activeTab === 'operations' ? '#ffffff' : 'transparent'
            }; color: ${
              this.state.activeTab === 'operations' ? '#1f2937' : '#6b7280'
            }; font-size: 13px; font-weight: 500; cursor: pointer; border-bottom: 2px solid ${
              this.state.activeTab === 'operations' ? '#3b82f6' : 'transparent'
            }; transition: all 0.15s ease;`}
            onClick={() => {
              this.state.activeTab = 'operations'
              this.update()
            }}
          >
            🔧 布尔运算
          </button>
          <button
            style={`flex: 1; padding: 12px 16px; border: none; background: ${
              this.state.activeTab === 'groups' ? '#ffffff' : 'transparent'
            }; color: ${
              this.state.activeTab === 'groups' ? '#1f2937' : '#6b7280'
            }; font-size: 13px; font-weight: 500; cursor: pointer; border-bottom: 2px solid ${
              this.state.activeTab === 'groups' ? '#3b82f6' : 'transparent'
            }; transition: all 0.15s ease;`}
            onClick={() => {
              this.state.activeTab = 'groups'
              this.setupBooleanGroupListeners()
              this.loadBooleanGroups()
              this.update()
            }}
          >
            📁 布尔组
          </button>
        </div>

        {/* 标签页内容 */}
        <div style="flex: 1; overflow: hidden;">
          {this.state.activeTab === 'operations' && this.renderOperationsTab()}
          {this.state.activeTab === 'groups' && this.renderGroupsTab()}
        </div>
      </div>
    )
  }

  private renderOperationsTab() {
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
              onClick={() => this.performBooleanOp('union', false)}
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
              onClick={() => this.performBooleanOp('intersect', false)}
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
              onClick={() => this.performBooleanOp('subtract', false)}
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
              onClick={() => this.performBooleanOp('xor', false)}
            >
              异或
            </button>
          </div>
          <div style="margin-top: 8px; font-size: 12px; color: #6b7280;">
            提示：按 Ctrl/Cmd 的同时按 U / I / S / X 可触发并集 / 交集 / 差集 / 异或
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
      <div style="padding: 16px; height: 100%; overflow-y: auto;">
        {/* 头部工具栏 */}
        <div style="display: flex; align-items: center; justify-content: space-between; padding: 16px 0; border-bottom: 1px solid #e5e7eb; margin-bottom: 16px;">
          <h3 style="margin: 0; font-size: 18px; font-weight: 600; color: #1f2937;">
            📁 布尔组管理
          </h3>
          <div style="display: flex; gap: 8px;">
            <button
              style={`display: flex; align-items: center; gap: 6px; padding: 8px 12px; border: 1px solid #3b82f6; border-radius: 6px; background: ${
                this.state.canPerformBoolean ? '#3b82f6' : '#9ca3af'
              }; color: white; font-size: 12px; font-weight: 500; cursor: ${
                this.state.canPerformBoolean ? 'pointer' : 'not-allowed'
              }; transition: all 0.2s ease;`}
              onClick={this.createBooleanGroup}
              disabled={!this.state.canPerformBoolean}
              title={this.state.canPerformBoolean ? '创建布尔组' : '请先选择至少2个图形'}
            >
              ➕ 新建组
            </button>
          </div>
        </div>

        {/* 组列表 */}
        <div style="margin-bottom: 20px;">
          {booleanGroups.length === 0 ? (
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 20px; text-align: center; color: #6b7280; background: white; border-radius: 8px; border: 1px solid #e2e8f0;">
              <div style="font-size: 48px; margin-bottom: 16px; opacity: 0.5;">📁</div>
              <p style="margin: 8px 0;">暂无布尔组</p>
              <p style="font-size: 12px; color: #9ca3af;">选择多个图形后点击"新建组"创建</p>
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
        style={`margin-bottom: 8px; border: 1px solid ${
          isSelected ? '#3b82f6' : '#e5e7eb'
        }; border-radius: 8px; background: ${
          isSelected ? '#eff6ff' : '#ffffff'
        }; transition: all 0.2s ease; border-left: 4px solid ${this.getGroupStatusColor(
          group.status
        )};`}
      >
        {/* 组头部 */}
        <div
          style="display: flex; align-items: center; padding: 12px; cursor: pointer; transition: background 0.15s ease;"
          onClick={() => this.selectGroup(group.id)}
        >
          <button
            style="margin-right: 8px; padding: 2px 6px; border: none; background: transparent; color: #6b7280; font-size: 12px; cursor: pointer; transition: color 0.15s ease;"
            onClick={e => {
              e.stopPropagation()
              this.toggleGroupExpansion(group.id)
            }}
          >
            {isExpanded ? '▼' : '▶'}
          </button>

          <span style="margin-right: 8px; font-size: 16px;">
            {this.getStatusIcon(group.status)}
          </span>

          <span style="flex: 1; font-weight: 500; color: #1f2937; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
            {group.name}
          </span>

          <div style="display: flex; gap: 4px;">
            <button
              style={`padding: 4px 8px; border: none; border-radius: 4px; background: ${
                group.enabled ? '#10b981' : '#6b7280'
              }; color: white; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.15s ease; min-width: 28px;`}
              onClick={e => {
                e.stopPropagation()
                this.toggleEnabled(group.id)
              }}
              title={group.enabled ? '禁用实时计算' : '启用实时计算'}
            >
              {group.enabled ? '⚡' : '⏸️'}
            </button>

            <button
              style="padding: 4px 6px; border: none; border-radius: 4px; background: transparent; color: #6b7280; font-size: 14px; cursor: pointer; transition: all 0.15s ease;"
              onClick={e => {
                e.stopPropagation()
                this.toggleVisibility(group.id)
              }}
              title={group.visible ? '隐藏' : '显示'}
            >
              {group.visible ? '👁️' : '🙈'}
            </button>

            <button
              style="padding: 4px 6px; border: none; border-radius: 4px; background: transparent; color: #6b7280; font-size: 14px; cursor: pointer; transition: all 0.15s ease;"
              onClick={e => {
                e.stopPropagation()
                this.deleteGroup(group.id)
              }}
              title="删除"
            >
              🗑️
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
                <option value="intersect">交集 (∩)</option>
                <option value="subtract">差集 (-)</option>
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
                    group.status === 'clean' && group.resultCache ? '#10b981' : '#9ca3af'
                  }; color: white; font-size: 13px; font-weight: 500; cursor: ${
                    group.status === 'clean' && group.resultCache ? 'pointer' : 'not-allowed'
                  }; transition: all 0.2s ease;`}
                  onClick={e => {
                    e.stopPropagation()
                    this.generateBooleanResult(group.id)
                  }}
                  disabled={group.status !== 'clean' || !group.resultCache}
                  title={
                    group.status === 'clean' && group.resultCache
                      ? '将布尔组结果生成为新图形'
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

  private generateBooleanResult = (groupId: string) => {
    try {
      const group = evaluationPipeline.getBooleanGroup(groupId)
      if (!group) {
        this.state.message = '❌ 找不到指定的布尔组'
        this.update()
        return
      }

      // 检查布尔组是否有有效的结果
      if (group.status !== 'clean' || !group.resultCache) {
        this.state.message = '⚠️ 布尔组尚未完成计算或结果无效，请等待计算完成'
        this.update()
        return
      }

      // 获取当前结果的路径数据
      const pathData = group.resultCache
      if (!pathData || pathData.trim().length === 0) {
        this.state.message = '❌ 布尔组结果为空，无法生成图形'
        this.update()
        return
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
        pathData: pathData,
        operationType: group.operation,
        inputShapes: inputShapes,
        timestamp: Date.now(),
        resultShape: {
          id: `boolean-group-result-${group.id}-${Date.now()}`,
          type: 'path',
          pathData: pathData,
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          selected: false,
          radius: 0,
          radiusX: 0,
          radiusY: 0,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        },
      }

      // 添加到历史栈
      addBooleanResult(pathData)

      // 更新最后的布尔结果以便UI显示
      this.state.lastBooleanResult = booleanResult

      // 显示成功消息
      const operationName = this.getOperationName(group.operation)
      this.state.message = `✅ 已从布尔组"${group.name}"生成${operationName}结果图形并添加到历史记录中`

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
      const { selectedShapes, selectedShapeCount } = e.detail

      this.state.canPerformBoolean = selectedShapeCount >= 2
      this.state.selectedShapeCount = selectedShapeCount
      this.state.selectedShapes = selectedShapes || [] // 保存选中的图形数据

      // 如果选择了单个图形，保存其ID用于变换监听
      if (selectedShapeCount === 1 && selectedShapes && selectedShapes.length > 0) {
        this.state.selectedShapeId = selectedShapes[0].id // 直接访问 id 属性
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

      // 🔥 修复：规范化变换数据格式，确保position和scale属性存在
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

      // 只处理当前选中图形的变换事件（用于UI显示）
      if (this.state.selectedShapeId && this.state.selectedShapeId === shapeId) {
        this.state.currentTransformData = normalizedTransform

        // 设置变换状态
        this.state.isTransforming = e.type.includes('transform') && !e.type.includes('transformend')

        this.update()
      }

      // 🔥 新增：通知评估管道元素发生变化（用于布尔组实时更新）
      // 只有当图形参与布尔组时才进行通知，避免不必要的计算
      if (shapeId && normalizedTransform && this.isShapeInAnyBooleanGroup(shapeId)) {
        const elementData = this.createElementDataFromTransform(shapeId, normalizedTransform)
        if (elementData) {
          console.log(`🔄 图形 ${shapeId} 变化，通知评估管道更新布尔组`, {
            transformType: e.type,
            normalizedTransform: normalizedTransform,
            hasComplexShape: ['heart', 'diamond', 'arrow'].some(
              type => elementData.metadata?.originalType === type
            ),
          })
          evaluationPipeline.notifyElementChange(shapeId, elementData)
        }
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

    // 清理布尔组相关监听器
    if (this.statsUnsubscribe) {
      this.statsUnsubscribe()
      this.statsUnsubscribe = null
    }

    if (this.taskCompleteUnsubscribe) {
      this.taskCompleteUnsubscribe()
      this.taskCompleteUnsubscribe = null
    }

    if (this.updateTimer) {
      clearInterval(this.updateTimer)
      this.updateTimer = null
    }
  }
}
