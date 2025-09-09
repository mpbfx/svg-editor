import Konva from 'konva'
import { Component, tag } from 'omi'

import {
  selectedShapes,
  canPerformBoolean,
  booleanStatusText,
  selectedShapeCount,
  lastBooleanResult,
  setSelectedShapes,
  clearSelection,
  startBooleanOperation,
  completeBooleanOperation,
  failBooleanOperation,
  toggleShapeSelection,
  isShapeSelected,
} from '@/store'
import {
  transformerSelectedShape, // 🔥 新增：多图形状态
  selectShapeForTransform,
  selectShapesForTransform, // 🔥 新增：多图形选择支持
  clearTransformerSelection,
  startTransform,
  setTransformMode,
  isShapeSelectedByTransformer,
  isRealtimeSyncEnabled,
  shouldPerformRealtimeSync,
  updateLastSyncTimestamp,
  getRealtimeSyncInfo,
  setRealtimeSyncEnabled,
  setRealtimeSyncFrequency,
  realtimeSyncFrequency,
} from '@/store/transformerState'
import { ShapeObject } from '@/types'
import { PrecisionBooleanUtils } from '@/utils/boolean-ops/precisionBooleanUtils'

// 吸附信息接口
interface SnapInfo {
  horizontal?: {
    dragPoint: { x: number; y: number; type: string }
    snapPoint: { x: number; y: number; type: string; shapeId: string }
    distance: number
    offsetY: number
    axis: string
  }
  vertical?: {
    dragPoint: { x: number; y: number; type: string }
    snapPoint: { x: number; y: number; type: string; shapeId: string }
    distance: number
    offsetX: number
    axis: string
  }
  hasHorizontal: boolean
  hasVertical: boolean
}

@tag('boolean-ops-working')
class BooleanOpsWorking extends Component {
  // 🚀 实时同步性能优化
  private realtimeSyncThrottle: number | null = null

  // 🔥 DOM更新节流
  private domUpdateThrottle: number | null = null
  private readonly DOM_UPDATE_DELAY = 100 // DOM更新延迟100ms
  data = {
    message: '准备初始化...',
    initialized: false,
    konvaShapes: new Map<string, Konva.Shape>(),
    history: [] as string[],
    historyIndex: -1,
    // 🚀 实时同步数据展示
    realtimeSyncData: {
      lastSyncTime: '',
      syncCount: 0,
      currentShape: null as ShapeObject | null,
      transformData: {
        position: { x: 0, y: 0 },
        scale: { x: 1, y: 1 },
        rotation: 0,
        skew: { x: 0, y: 0 },
      },
      geometryData: {
        type: '',
        originalSize: '',
        transformedSize: '',
        convertedTo: '',
        pointsCount: 0,
      },
      performanceData: {
        avgSyncTime: 0,
        lastSyncDuration: 0,
        syncFrequency: 60,
      },
    },
  }

  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null
  private transformer: Konva.Transformer | null = null

  // 吸附系统相关属性
  private snapLayer: Konva.Layer | null = null
  private guideLines: Konva.Group | null = null
  private snapThreshold = 10 // 吸附阈值（像素）
  private snapEnabled = true // 是否启用吸附

  override render() {
    console.log('🎯 BooleanOpsWorking render')

    if (!this.data.initialized) {
      setTimeout(() => {
        this.initStage()
      }, 100)
    }

    return (
      <div className="boolean-ops-working p-8 bg-gray-100 min-h-screen">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-3xl font-bold text-gray-800 mb-6">布尔运算演示 - 完整版</h1>

          {/* 布尔运算按钮 */}
          <div className="bg-white rounded-lg shadow-md p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4">布尔运算</h2>
            <div className="flex flex-wrap gap-4">
              <button
                className={`px-6 py-3 rounded-lg border-2 transition-all ${
                  canPerformBoolean.value
                    ? 'bg-blue-500 text-white border-blue-500 hover:bg-blue-600'
                    : 'bg-gray-200 text-gray-400 border-gray-200 cursor-not-allowed'
                }`}
                disabled={!canPerformBoolean.value}
                onClick={() => this.performBooleanOp('union')}
              >
                并集(Union)
              </button>

              <button
                className={`px-6 py-3 rounded-lg border-2 transition-all ${
                  canPerformBoolean.value
                    ? 'bg-orange-500 text-white border-orange-500 hover:bg-orange-600'
                    : 'bg-gray-200 text-gray-400 border-gray-200 cursor-not-allowed'
                }`}
                disabled={!canPerformBoolean.value}
                onClick={() => this.performBooleanOp('intersect')}
              >
                交集(Intersect)
              </button>

              <button
                className={`px-6 py-3 rounded-lg border-2 transition-all ${
                  canPerformBoolean.value
                    ? 'bg-red-500 text-white border-red-500 hover:bg-red-600'
                    : 'bg-gray-200 text-gray-400 border-gray-200 cursor-not-allowed'
                }`}
                disabled={!canPerformBoolean.value}
                onClick={() => this.performBooleanOp('subtract')}
              >
                差集(Subtract)
              </button>

              <button
                className={`px-6 py-3 rounded-lg border-2 transition-all ${
                  canPerformBoolean.value
                    ? 'bg-purple-500 text-white border-purple-500 hover:bg-purple-600'
                    : 'bg-gray-200 text-gray-400 border-gray-200 cursor-not-allowed'
                }`}
                disabled={!canPerformBoolean.value}
                onClick={() => this.performBooleanOp('xor')}
              >
                异或(XOR)
              </button>
            </div>
          </div>

          {/* 状态信息 */}
          <div className="bg-white rounded-lg shadow-md p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4">状态信息</h2>
            <p className="text-gray-600 mb-4">{this.data.message}</p>
            <div className="text-sm text-gray-500 space-y-2">
              <p>选中图形: {selectedShapeCount.value}</p>
              <p>可以执行布尔运算: {canPerformBoolean.value ? '是' : '否'}</p>
              <p>初始化状态: {this.data.initialized ? '已初始化' : '未初始化'}</p>
              <p>历史记录: {this.data.history.length} 个快照</p>
              <p>
                当前历史位置: {this.data.historyIndex + 1} / {this.data.history.length}
              </p>
            </div>
            <div className="mt-4 p-3 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-700">{booleanStatusText.value}</p>
            </div>
          </div>

          {/* 运算结果显示 */}
          {lastBooleanResult.value && (
            <div className="bg-white rounded-lg shadow-md p-6 mb-6">
              <h2 className="text-xl font-semibold mb-4">运算结果</h2>
              <div
                className={`p-4 rounded-lg ${
                  lastBooleanResult.value.success
                    ? 'bg-green-50 border border-green-200'
                    : 'bg-red-50 border border-red-200'
                }`}
              >
                <div className="flex items-center mb-2">
                  <span
                    className={`w-2 h-2 rounded-full mr-2 ${
                      lastBooleanResult.value.success ? 'bg-green-500' : 'bg-red-500'
                    }`}
                  ></span>
                  <span className="font-semibold">
                    {lastBooleanResult.value.success ? '运算成功' : '运算失败'}
                  </span>
                </div>

                <div className="text-sm space-y-1">
                  <p>
                    <span className="font-medium">操作类型:</span>{' '}
                    {this.getOperationName(lastBooleanResult.value.operationType!)}
                  </p>
                  <p>
                    <span className="font-medium">输入图形:</span>{' '}
                    {lastBooleanResult.value.inputShapes?.length || 0} 个
                  </p>
                  {lastBooleanResult.value.error && (
                    <p className="text-red-600">
                      <span className="font-medium">错误信息:</span> {lastBooleanResult.value.error}
                    </p>
                  )}
                  <p>
                    <span className="font-medium">时间:</span>{' '}
                    {new Date(lastBooleanResult.value.timestamp!).toLocaleTimeString()}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 操作按钮 */}
          <div className="bg-white rounded-lg shadow-md p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4">操作</h2>
            <div className="flex flex-wrap gap-4 mb-4">
              <button
                className="bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600"
                onClick={() => this.clearAllSelections()}
              >
                清除选择
              </button>
              <button
                className="bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600"
                onClick={() => this.clearResult()}
              >
                清除结果
              </button>
              <button
                className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600"
                onClick={() => this.resetScene()}
              >
                重置场景
              </button>
              <button
                className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600"
                onClick={() => this.addRandomShape()}
              >
                添加随机图形
              </button>
              <button
                className={`px-4 py-2 rounded ${
                  this.data.historyIndex > 0
                    ? 'bg-blue-500 hover:bg-blue-600 text-white'
                    : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                }`}
                disabled={this.data.historyIndex <= 0}
                onClick={() => this.undo()}
              >
                撤销
              </button>
              <button
                className={`px-4 py-2 rounded ${
                  this.data.historyIndex < this.data.history.length - 1
                    ? 'bg-blue-500 hover:bg-blue-600 text-white'
                    : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                }`}
                disabled={this.data.historyIndex >= this.data.history.length - 1}
                onClick={() => this.redo()}
              >
                重做
              </button>
            </div>

            {/* 🚀 实时同步控制 */}
            <div className="border-t pt-4">
              <h3 className="text-sm font-semibold mb-3 text-gray-700">🚀 实时同步控制</h3>
              <div className="flex flex-wrap gap-3 items-center">
                <button
                  className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                    isRealtimeSyncEnabled.value
                      ? 'bg-green-500 text-white hover:bg-green-600'
                      : 'bg-red-500 text-white hover:bg-red-600'
                  }`}
                  onClick={() => this.toggleRealtimeSync()}
                >
                  {isRealtimeSyncEnabled.value ? '🟢 已启用' : '🔴 已禁用'}
                </button>

                <div className="flex items-center space-x-2">
                  <label className="text-xs text-gray-600">频率:</label>
                  <select
                    className="text-xs border rounded px-2 py-1"
                    value={realtimeSyncFrequency.value}
                    onChange={e =>
                      this.changeSyncFrequency(parseInt((e.target as HTMLSelectElement).value))
                    }
                  >
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                    <option value={90}>90 fps</option>
                    <option value={120}>120 fps</option>
                  </select>
                </div>

                <button
                  className="px-3 py-1 bg-blue-500 text-white text-sm rounded hover:bg-blue-600"
                  onClick={() => this.showSyncInfo()}
                >
                  📊 同步信息
                </button>

                <button
                  className="px-3 py-1 bg-gray-500 text-white text-sm rounded hover:bg-gray-600"
                  onClick={() => this.clearSyncData()}
                >
                  🧹 清除数据
                </button>
              </div>
            </div>

            {/* 吸附系统控制 */}
            <div className="border-t pt-4">
              <h3 className="text-sm font-semibold mb-3 text-gray-700">🧲 拖拽吸附系统</h3>
              <div className="flex flex-wrap gap-3 items-center">
                <button
                  className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                    this.snapEnabled
                      ? 'bg-green-500 text-white hover:bg-green-600'
                      : 'bg-red-500 text-white hover:bg-red-600'
                  }`}
                  onClick={() => this.toggleSnapEnabled()}
                >
                  {this.snapEnabled ? '🟢 已启用' : '🔴 已禁用'}
                </button>

                <div className="flex items-center space-x-2">
                  <label className="text-xs text-gray-600">吸附阈值:</label>
                  <select
                    className="text-xs border rounded px-2 py-1"
                    value={this.snapThreshold}
                    onChange={e =>
                      this.changeSnapThreshold(parseInt((e.target as HTMLSelectElement).value))
                    }
                  >
                    <option value={5}>5 像素</option>
                    <option value={10}>10 像素</option>
                    <option value={15}>15 像素</option>
                    <option value={20}>20 像素</option>
                  </select>
                </div>

                <div className="text-xs text-gray-600 bg-gray-50 px-2 py-1 rounded">
                  <span className="font-medium">功能:</span> 独立水平/垂直轴吸附 | 红色单线辅助定位
                </div>
              </div>
            </div>
          </div>

          {/* 使用说明 */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-semibold mb-4">使用说明 - 任意图形布尔运算</h2>
            <div className="text-sm text-gray-600 space-y-2">
              <p>
                • <strong>支持图形类型:</strong>{' '}
                矩形、圆形、椭圆、多边形、星形、心形、线段、自定义路径
              </p>
              <p>
                • <strong>选择图形:</strong> ctrl+点击进行多选任意两个图形进行选择（显示金色边框）
              </p>
              <p>
                • <strong>并集(Union):</strong> 真正合并两个图形，形成一个完整形状
              </p>
              <p>
                • <strong>交集(Intersect):</strong> 精确计算重叠部分，支持复杂形状
              </p>
              <p>
                • <strong>差集(Subtract):</strong> 从第一个图形中精确切除第二个图形
              </p>
              <p>
                • <strong>异或(XOR):</strong> 保留非重叠部分，去除交集区域
              </p>
              <p>
                • <strong>几何精确:</strong> 使用polygon-clipping库进行真正的几何运算
              </p>
              <p>
                • <strong>复杂形状支持:</strong> 星形、心形等复杂路径会被转换为多边形处理
              </p>
              <p>
                • <strong>曲线处理:</strong> 贝塞尔曲线、弧线会被分段为直线近似处理
              </p>
              <p>
                • <strong>结果显示:</strong> 绿色图形为精确运算结果
              </p>
              <p>
                • <strong>连续运算:</strong> 绿色结果图形可以被选择，用于后续的布尔运算
              </p>
              <p>
                • <strong>测试建议:</strong>{' '}
                尝试选择不同类型的图形组合，如圆形与星形、椭圆与多边形等
              </p>
              <p>
                • <strong>拖拽调整:</strong> 可以拖拽图形到不同位置，测试不同重叠情况下的布尔运算
              </p>
              <p>
                • <strong>变换控制:</strong> 单击图形进入Transformer模式，可拖拽、缩放、旋转
              </p>
              <p>
                • <strong>双击操作:</strong> 双击图形快速进入变换模式，显示变换控制器
              </p>
              <p>
                • <strong>🧲 智能吸附:</strong> 拖拽时自动吸附到其他图形的边界和顶点
              </p>
              <p>
                • <strong>独立轴吸附:</strong> 支持水平线和垂直线独立吸附，显示对应的红色辅助线
              </p>
              <p>
                • <strong>吸附控制:</strong> 可启用/禁用吸附功能，调节吸附敏感度(5-20像素)
              </p>
              <p>
                • <strong>实时同步:</strong> 变换过程中Path数据实时更新，确保布尔运算的精确性
              </p>
              <p>
                • <strong>同步控制:</strong> 可启用/禁用实时同步，调节同步频率(30-120fps)
              </p>
              <p>
                • <strong>⚠️ 目前问题:</strong>{' '}
                如果先对星形和心形进行旋转和缩放，再进行布尔运算，结果不准确
              </p>
            </div>
            <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-sm text-yellow-800">
                <strong>⚠️ 重要提示:</strong>{' '}
                如果布尔运算结果为空，可能是因为两个图形没有重叠（如交集运算）或者图形位置不合适。
                请尝试拖拽图形使其重叠，或选择合适的运算类型。
              </p>
            </div>
            <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-sm text-blue-800">
                <strong>✨ 新功能:</strong>{' '}
                现在支持任意图形的布尔运算！包括椭圆、正多边形、星形、心形等复杂图形。
                所有图形都会被转换为高精度多边形进行几何运算。
              </p>
            </div>
            <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-lg">
              <p className="text-sm text-green-800">
                <strong>✅ 精确运算:</strong> 这是真正的几何布尔运算，能产生精确的图形切割效果。
                复杂图形会被转换为高密度多边形进行精确计算，结果完全符合数学几何学原理。
              </p>
            </div>

            {/* 🚀 实时同步状态显示 */}
            <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-blue-800">🚀 Transformer 实时同步</h3>
                <div className="flex items-center space-x-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isRealtimeSyncEnabled.value ? 'bg-green-500' : 'bg-gray-400'
                    }`}
                  ></span>
                  <span className="text-xs text-blue-700">
                    {isRealtimeSyncEnabled.value ? '已启用' : '已禁用'}
                  </span>
                </div>
              </div>

              {/* 🔄 变换数据 - 横排显示 */}
              {this.data.realtimeSyncData.syncCount > 0 ? (
                <div className="flex items-center justify-between bg-white rounded px-3 py-2 border">
                  <div className="flex items-center space-x-1">
                    <span className="text-xs font-medium text-gray-600">📍</span>
                    <span className="text-xs text-gray-700">位置:</span>
                    <span className="text-xs font-mono text-blue-600">
                      ({this.data.realtimeSyncData.transformData.position.x},{' '}
                      {this.data.realtimeSyncData.transformData.position.y})
                    </span>
                  </div>

                  <div className="flex items-center space-x-1">
                    <span className="text-xs font-medium text-gray-600">🔍</span>
                    <span className="text-xs text-gray-700">缩放:</span>
                    <span className="text-xs font-mono text-green-600">
                      ({this.data.realtimeSyncData.transformData.scale.x},{' '}
                      {this.data.realtimeSyncData.transformData.scale.y})
                    </span>
                  </div>

                  <div className="flex items-center space-x-1">
                    <span className="text-xs font-medium text-gray-600">🔄</span>
                    <span className="text-xs text-gray-700">旋转:</span>
                    <span className="text-xs font-mono text-purple-600">
                      {this.data.realtimeSyncData.transformData.rotation}°
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center bg-gray-50 rounded px-3 py-2 border">
                  <span className="text-xs text-gray-500">等待变换操作...</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  private initStage() {
    console.log('=== BooleanOpsWorking initStage 开始 ===')

    let container = document.getElementById('boolean-ops-working-konva')

    if (!container) {
      container = document.createElement('div')
      container.id = 'boolean-ops-working-konva'
      container.style.width = '800px'
      container.style.height = '600px'
      container.style.border = '2px solid #3B82F6'
      container.style.margin = '20px auto'
      container.style.backgroundColor = 'white'
      container.style.borderRadius = '8px'
      document.body.appendChild(container)
    }

    try {
      this.stage = new Konva.Stage({
        container: container as HTMLDivElement,
        width: 800,
        height: 600,
      })

      this.layer = new Konva.Layer()
      this.stage.add(this.layer)

      // 创建吸附层（在主层之上）
      this.createSnapLayer()

      this.addSampleShapes()
      this.createTransformer()
      this.bindEvents()

      this.data.message = 'Konva初始化完成！点击图形进行选择'
      this.data.initialized = true
      this.update()
    } catch (error) {
      console.error('🎯 Konva初始化失败:', error)
      this.data.message = `Konva初始化失败: ${error}`
      this.update()
    }
  }

  private addSampleShapes() {
    if (!this.layer) return

    // 创建更多样化的测试图形来展示任意图形布尔运算

    // 矩形 - 蓝色
    const rect1 = new Konva.Rect({
      id: 'sample-rect1',
      x: 150,
      y: 120,
      width: 160,
      height: 120,
      fill: 'rgba(59, 130, 246, 0.4)',
      stroke: '#3B82F6',
      strokeWidth: 2,
      name: 'shape',
      draggable: true,
    })

    // 圆形 - 红色
    const circle1 = new Konva.Circle({
      id: 'sample-circle1',
      x: 250,
      y: 180,
      radius: 80,
      fill: 'rgba(239, 68, 68, 0.4)',
      stroke: '#EF4444',
      strokeWidth: 2,
      name: 'shape',
      draggable: true,
    })

    // 椭圆 - 绿色
    const ellipse1 = new Konva.Ellipse({
      id: 'sample-ellipse1',
      x: 400,
      y: 150,
      radiusX: 80,
      radiusY: 50,
      fill: 'rgba(34, 197, 94, 0.4)',
      stroke: '#22C55E',
      strokeWidth: 2,
      name: 'shape',
      draggable: true,
    })

    // 多边形（六边形）- 紫色
    const polygon1 = new Konva.RegularPolygon({
      id: 'sample-polygon1',
      x: 550,
      y: 180,
      sides: 6,
      radius: 60,
      fill: 'rgba(168, 85, 247, 0.4)',
      stroke: '#A855F7',
      strokeWidth: 2,
      name: 'shape',
      draggable: true,
    })

    // 星形路径 - 橙色（调整位置使其与心形部分重叠）
    const starPath = this.createStarPath(150, 350, 50, 5)
    const star = new Konva.Path({
      id: 'sample-star',
      data: starPath,
      fill: 'rgba(249, 115, 22, 0.4)',
      stroke: '#F97316',
      strokeWidth: 2,
      name: 'shape',
      draggable: true,
    })

    // 心形路径 - 粉色（调整位置使其与星形部分重叠）
    const heartPath = this.createHeartPath(280, 350, 40)
    const heart = new Konva.Path({
      id: 'sample-heart',
      data: heartPath,
      fill: 'rgba(236, 72, 153, 0.4)',
      stroke: '#EC4899',
      strokeWidth: 2,
      name: 'shape',
      draggable: true,
    })

    // 线段（扩展为矩形）- 青色
    const line1 = new Konva.Rect({
      id: 'sample-line1',
      x: 500,
      y: 340,
      width: 100,
      height: 20,
      fill: 'rgba(6, 182, 212, 0.4)',
      stroke: '#06B6D4',
      strokeWidth: 2,
      name: 'shape',
      draggable: true,
    })

    this.layer.add(rect1, circle1, ellipse1, polygon1, star, heart, line1)

    // 🚀 为所有图形绑定拖拽事件以支持位置变化的实时同步
    const shapes = [rect1, circle1, ellipse1, polygon1, star, heart, line1]
    shapes.forEach(shape => {
      this.bindShapeDragEvents(shape)
    })

    // 保存图形引用
    this.data.konvaShapes.set('sample-rect1', rect1)
    this.data.konvaShapes.set('sample-circle1', circle1)
    this.data.konvaShapes.set('sample-ellipse1', ellipse1)
    this.data.konvaShapes.set('sample-polygon1', polygon1)
    this.data.konvaShapes.set('sample-star', star)
    this.data.konvaShapes.set('sample-heart', heart)
    this.data.konvaShapes.set('sample-line1', line1)

    this.layer.draw()

    console.log('🎨 已创建多种图形类型用于测试任意图形布尔运算，并绑定拖拽事件')
  }

  // 创建星形路径
  private createStarPath(centerX: number, centerY: number, radius: number, points: number): string {
    const outerRadius = radius
    const innerRadius = radius * 0.4
    let path = ''

    for (let i = 0; i < points * 2; i++) {
      const angle = (i * Math.PI) / points
      const r = i % 2 === 0 ? outerRadius : innerRadius
      const x = centerX + r * Math.cos(angle - Math.PI / 2)
      const y = centerY + r * Math.sin(angle - Math.PI / 2)

      if (i === 0) {
        path += `M ${x} ${y}`
      } else {
        path += ` L ${x} ${y}`
      }
    }

    path += ' Z'
    return path
  }

  // 创建心形路径
  private createHeartPath(centerX: number, centerY: number, size: number): string {
    const x = centerX
    const y = centerY
    const s = size

    return `M ${x} ${y + s * 0.3} 
            C ${x - s * 0.5} ${y - s * 0.3}, ${x - s} ${y - s * 0.1}, ${x - s * 0.5} ${y + s * 0.1}
            C ${x - s * 0.3} ${y + s * 0.3}, ${x} ${y + s * 0.6}, ${x} ${y + s}
            C ${x} ${y + s * 0.6}, ${x + s * 0.3} ${y + s * 0.3}, ${x + s * 0.5} ${y + s * 0.1}
            C ${x + s} ${y - s * 0.1}, ${x + s * 0.5} ${y - s * 0.3}, ${x} ${y + s * 0.3} Z`
  }
  private toggleShapeSelectionWithTransformer(clickedNode: Konva.Node) {
    const currentNodes = this.transformer!.nodes()
    const isAlreadySelected = currentNodes.some(node => node === clickedNode)

    let newNodes
    if (isAlreadySelected) {
      newNodes = currentNodes.filter(node => node !== clickedNode)
    } else {
      newNodes = [...currentNodes, clickedNode]
    }

    this.transformer!.nodes(newNodes)
    this.updateSelectionStatus(newNodes)
    this.layer!.draw()
  }

  private bindEvents() {
    if (!this.stage) return

    this.stage.on('click', e => {
      const clickedOnEmpty = e.target === this.stage
      if (clickedOnEmpty) {
        this.clearAllSelections()
        // 清除 Transformer 选择
        if (this.transformer) {
          this.transformer.nodes([])
          this.layer?.draw()
        }
        return
      }

      const clickedShape = e.target as Konva.Shape

      // 🔧 增强：支持 Ctrl 多选和 Transformer 单选
      const isCtrlPressed = e.evt.ctrlKey || e.evt.metaKey
      if (clickedShape.hasName('shape') || clickedShape.hasName('result-shape')) {
        if (isCtrlPressed) {
          this.toggleShapeSelectionWithTransformer(clickedShape)
        } else {
          this.selectShapeWithTransformer(clickedShape)
        }
      }
    })

    // 🔧 添加双击事件：快速进入变换模式
    this.stage.on('dblclick', e => {
      const clickedShape = e.target as Konva.Shape
      if (clickedShape.hasName('shape') || clickedShape.hasName('result-shape')) {
        this.selectWithTransformer(clickedShape)
        this.data.message = `双击选择: ${clickedShape.id()}，进入变换模式`
        this.update()
      }
    })
  }

  // 🔧 新增：单选图形并使用 Transformer
  private selectShapeWithTransformer(shape: Konva.Shape) {
    console.log('🎯 单选图形进入Transformer模式:', shape.id())

    // 清除之前的布尔运算选择状态
    clearSelection()

    // 转换为 ShapeObject 并选择到 Transformer 状态
    const shapeObject = this.konvaShapeToShapeObject(shape)
    selectShapeForTransform(shapeObject)

    // 重置所有图形的视觉状态
    this.updateAllShapeVisualStates()

    // 使用 Transformer 选择当前图形
    this.selectWithTransformer(shape)

    // 更新图形的视觉状态为 Transformer 选中状态
    shape.stroke('#4285f4')
    shape.strokeWidth(2)

    this.layer?.draw()
  }

  private toggleShapeSelectionLocal(shape: Konva.Shape) {
    // 清除 Transformer 选择状态
    clearTransformerSelection()

    // 清除 Transformer 控制器
    if (this.transformer) {
      this.transformer.nodes([])
    }

    const shapeObject = this.konvaShapeToShapeObject(shape)
    console.log('🔄 切换图形选择状态 (布尔运算模式):', shape.id(), shapeObject)
    toggleShapeSelection(shapeObject)

    // 更新视觉状态
    this.updateShapeVisualState(shape)
    this.layer?.draw()
    this.update()
  }

  // 🔧 新增：处理结果图形的选择
  private toggleResultShapeSelection(shape: Konva.Shape) {
    try {
      // 将结果图形转换为可选择的图形对象
      const shapeObject = this.konvaShapeToShapeObject(shape)

      // 检查是否已经在选择列表中
      const isSelected = isShapeSelected(shape.id())

      console.log('🎯 切换结果图形选择:', {
        id: shape.id(),
        type: shapeObject.type,
        isSelected,
        currentSelectionCount: selectedShapeCount.value,
      })

      if (isSelected) {
        // 如果已选中，则取消选择
        toggleShapeSelection(shapeObject) // 🔧 修复：从选择状态中移除
        this.updateResultShapeVisualState(shape, false)
      } else {
        // 如果未选中，则添加到选择
        if (selectedShapeCount.value < 2) {
          toggleShapeSelection(shapeObject)
          this.updateResultShapeVisualState(shape, true)
        } else {
          console.warn('⚠️ 已选择两个图形，无法再选择更多')
          this.data.message = '已选择两个图形，请先清除选择或执行布尔运算'
        }
      }

      this.layer?.draw()
      this.update()
    } catch (error) {
      console.error('❌ 结果图形选择失败:', error)
      this.data.message = '结果图形选择失败'
      this.update()
    }
  }

  private updateShapeVisualState(shape: Konva.Shape) {
    const isSelected = isShapeSelected(shape.id())

    if (isSelected) {
      shape.stroke('#FFD700')
      shape.strokeWidth(4)
    } else {
      const originalColor = this.getOriginalShapeColor(shape.id())
      shape.stroke(originalColor)
      shape.strokeWidth(2)
    }
  }

  // 🔧 新增：更新结果图形的视觉状态
  private updateResultShapeVisualState(shape: Konva.Shape, isSelected: boolean) {
    if (isSelected) {
      // 选中状态：金色边框
      shape.stroke('#FFD700')
      shape.strokeWidth(4)
    } else {
      // 未选中状态：恢复原始绿色边框
      shape.stroke('#22C55E')
      shape.strokeWidth(3)
    }
  }

  private updateAllShapeVisualStates() {
    // 更新原始图形的视觉状态
    this.data.konvaShapes.forEach(shape => {
      this.updateShapeVisualState(shape)
    })

    // 🔧 新增：更新结果图形的视觉状态
    if (this.layer) {
      const resultShapes = this.layer.find('.result-shape')
      resultShapes.forEach(shape => {
        const konvaShape = shape as Konva.Shape
        const isSelected = isShapeSelected(konvaShape.id())
        this.updateResultShapeVisualState(konvaShape, isSelected)
      })
    }

    this.layer?.draw()
  }

  private getOriginalShapeColor(shapeId: string): string {
    const colorMap: Record<string, string> = {
      'sample-rect1': '#3B82F6',
      'sample-circle1': '#EF4444',
      'sample-rect2': '#22C55E',
      'sample-circle2': '#A855F7',
    }
    return colorMap[shapeId] || '#6B7280'
  }

  private createTransformer() {
    if (!this.layer) return

    this.transformer = new Konva.Transformer({
      nodes: [],
      keepRatio: false, // 允许自由缩放
      enabledAnchors: [
        'top-left',
        'top-right',
        'bottom-left',
        'bottom-right',
        'top-center',
        'bottom-center',
        'left-center',
        'right-center',
      ],
      rotateEnabled: true, // 启用旋转
      rotateAnchorOffset: 60, // 旋转手柄距离
      borderEnabled: true, // 显示边框
      borderStroke: '#4285f4',
      borderStrokeWidth: 1,
      borderDash: [4, 4],
      anchorFill: '#4285f4',
      anchorStroke: '#1a73e8',
      anchorStrokeWidth: 1,
      anchorSize: 8,
      anchorCornerRadius: 2,
      // 限制最小尺寸
      boundBoxFunc: (oldBox, newBox) => {
        if (newBox.width < 10 || newBox.height < 10) {
          return oldBox
        }
        return newBox
      },
    })

    // 🔧 绑定 Transformer 事件
    this.bindTransformerEvents()

    this.layer.add(this.transformer)
    this.layer.draw()
  }

  // 创建吸附层和辅助线系统
  private createSnapLayer() {
    if (!this.stage) return

    this.snapLayer = new Konva.Layer()
    this.stage.add(this.snapLayer)

    // 创建辅助线组
    this.guideLines = new Konva.Group()
    this.snapLayer.add(this.guideLines)

    console.log('✅ 吸附层创建完成')
  }

  // 获取所有图形的吸附点信息
  private getSnapPoints(): Array<{ x: number; y: number; type: string; shapeId: string }> {
    const snapPoints: Array<{ x: number; y: number; type: string; shapeId: string }> = []

    if (!this.layer) return snapPoints

    // 遍历所有图形
    this.layer.children.forEach(child => {
      if (child instanceof Konva.Shape && child.hasName('shape')) {
        const rect = child.getClientRect()
        const shapeId = child.id()

        // 添加图形的关键点
        snapPoints.push(
          // 四个角点
          { x: rect.x, y: rect.y, type: 'corner-tl', shapeId },
          { x: rect.x + rect.width, y: rect.y, type: 'corner-tr', shapeId },
          { x: rect.x, y: rect.y + rect.height, type: 'corner-bl', shapeId },
          { x: rect.x + rect.width, y: rect.y + rect.height, type: 'corner-br', shapeId },

          // 中心点
          { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, type: 'center', shapeId },

          // 边中点
          { x: rect.x + rect.width / 2, y: rect.y, type: 'edge-top', shapeId },
          { x: rect.x + rect.width / 2, y: rect.y + rect.height, type: 'edge-bottom', shapeId },
          { x: rect.x, y: rect.y + rect.height / 2, type: 'edge-left', shapeId },
          { x: rect.x + rect.width, y: rect.y + rect.height / 2, type: 'edge-right', shapeId }
        )

        // 对于特定图形类型，添加额外的吸附点
        if (child instanceof Konva.Circle) {
          const centerX = child.x()
          const centerY = child.y()
          const radius = child.radius()

          // 圆形的顶点（上下左右）
          snapPoints.push(
            { x: centerX, y: centerY - radius, type: 'circle-top', shapeId },
            { x: centerX, y: centerY + radius, type: 'circle-bottom', shapeId },
            { x: centerX - radius, y: centerY, type: 'circle-left', shapeId },
            { x: centerX + radius, y: centerY, type: 'circle-right', shapeId }
          )
        } else if (child instanceof Konva.Ellipse) {
          const centerX = child.x()
          const centerY = child.y()
          const radiusX = child.radiusX()
          const radiusY = child.radiusY()

          // 椭圆的顶点
          snapPoints.push(
            { x: centerX, y: centerY - radiusY, type: 'ellipse-top', shapeId },
            { x: centerX, y: centerY + radiusY, type: 'ellipse-bottom', shapeId },
            { x: centerX - radiusX, y: centerY, type: 'ellipse-left', shapeId },
            { x: centerX + radiusX, y: centerY, type: 'ellipse-right', shapeId }
          )
        }
      }
    })

    return snapPoints
  }

  // 计算吸附位置
  private calculateSnapPosition(
    draggedShape: Konva.Shape,
    newPos: { x: number; y: number }
  ): { x: number; y: number; snapped: boolean; snapInfo?: SnapInfo } {
    if (!this.snapEnabled) {
      return { x: newPos.x, y: newPos.y, snapped: false }
    }

    const draggedRect = draggedShape.getClientRect()
    const draggedPoints = [
      // 被拖拽图形的关键点（相对于新位置）
      {
        x: newPos.x + draggedRect.x - draggedShape.x(),
        y: newPos.y + draggedRect.y - draggedShape.y(),
        type: 'drag-tl',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width - draggedShape.x(),
        y: newPos.y + draggedRect.y - draggedShape.y(),
        type: 'drag-tr',
      },
      {
        x: newPos.x + draggedRect.x - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height - draggedShape.y(),
        type: 'drag-bl',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height - draggedShape.y(),
        type: 'drag-br',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width / 2 - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height / 2 - draggedShape.y(),
        type: 'drag-center',
      },
      // 添加边中点
      {
        x: newPos.x + draggedRect.x + draggedRect.width / 2 - draggedShape.x(),
        y: newPos.y + draggedRect.y - draggedShape.y(),
        type: 'drag-top',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width / 2 - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height - draggedShape.y(),
        type: 'drag-bottom',
      },
      {
        x: newPos.x + draggedRect.x - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height / 2 - draggedShape.y(),
        type: 'drag-left',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height / 2 - draggedShape.y(),
        type: 'drag-right',
      },
    ]

    const snapPoints = this.getSnapPoints().filter(point => point.shapeId !== draggedShape.id())

    // 分别检查水平和垂直吸附
    let bestHorizontalSnap: SnapInfo['horizontal'] | undefined = undefined
    let bestVerticalSnap: SnapInfo['vertical'] | undefined = undefined
    let minHorizontalDistance = this.snapThreshold
    let minVerticalDistance = this.snapThreshold

    // 查找水平吸附（Y轴对齐）
    for (const dragPoint of draggedPoints) {
      for (const snapPoint of snapPoints) {
        const horizontalDistance = Math.abs(dragPoint.y - snapPoint.y)

        if (horizontalDistance < minHorizontalDistance) {
          minHorizontalDistance = horizontalDistance
          bestHorizontalSnap = {
            dragPoint,
            snapPoint,
            distance: horizontalDistance,
            offsetY: snapPoint.y - dragPoint.y,
            axis: 'horizontal',
          }
        }
      }
    }

    // 查找垂直吸附（X轴对齐）
    for (const dragPoint of draggedPoints) {
      for (const snapPoint of snapPoints) {
        const verticalDistance = Math.abs(dragPoint.x - snapPoint.x)

        if (verticalDistance < minVerticalDistance) {
          minVerticalDistance = verticalDistance
          bestVerticalSnap = {
            dragPoint,
            snapPoint,
            distance: verticalDistance,
            offsetX: snapPoint.x - dragPoint.x,
            axis: 'vertical',
          }
        }
      }
    }

    // 应用吸附
    let finalX = newPos.x
    let finalY = newPos.y
    let snapInfo: SnapInfo | undefined = undefined

    if (bestHorizontalSnap || bestVerticalSnap) {
      if (bestHorizontalSnap) {
        finalY = newPos.y + bestHorizontalSnap.offsetY
      }
      if (bestVerticalSnap) {
        finalX = newPos.x + bestVerticalSnap.offsetX
      }

      snapInfo = {
        horizontal: bestHorizontalSnap,
        vertical: bestVerticalSnap,
        hasHorizontal: !!bestHorizontalSnap,
        hasVertical: !!bestVerticalSnap,
      }

      return {
        x: finalX,
        y: finalY,
        snapped: true,
        snapInfo,
      }
    }

    return { x: newPos.x, y: newPos.y, snapped: false }
  }

  // 显示辅助线
  private showGuideLines(snapInfo: SnapInfo) {
    if (!this.guideLines || !snapInfo) return

    this.clearGuideLines()

    const stageWidth = this.stage?.width() || 800
    const stageHeight = this.stage?.height() || 600

    // 显示水平辅助线（当有水平吸附时）
    if (snapInfo.hasHorizontal && snapInfo.horizontal) {
      const horizontalLine = new Konva.Line({
        points: [0, snapInfo.horizontal.snapPoint.y, stageWidth, snapInfo.horizontal.snapPoint.y],
        stroke: '#ff6b6b',
        strokeWidth: 1,
        dash: [5, 5],
        opacity: 0.8,
        name: 'horizontal-guide',
      })
      this.guideLines.add(horizontalLine)
    }

    // 显示垂直辅助线（当有垂直吸附时）
    if (snapInfo.hasVertical && snapInfo.vertical) {
      const verticalLine = new Konva.Line({
        points: [snapInfo.vertical.snapPoint.x, 0, snapInfo.vertical.snapPoint.x, stageHeight],
        stroke: '#ff6b6b',
        strokeWidth: 1,
        dash: [5, 5],
        opacity: 0.8,
        name: 'vertical-guide',
      })
      this.guideLines.add(verticalLine)
    }

    this.snapLayer?.draw()
  }

  // 清除辅助线
  private clearGuideLines() {
    if (!this.guideLines) return

    this.guideLines.destroyChildren()
    this.snapLayer?.draw()
  }

  //图形变换后的数据变化
  private bindTransformerEvents() {
    if (!this.transformer) return

    // 🔧 变换开始事件
    this.transformer.on('transformstart', () => {
      console.log('🔄 Transformer: 开始变换')

      const nodes = this.transformer!.nodes()
      if (nodes.length > 0) {
        // 开始变换，保存变换前状态
        startTransform('scale') // 默认为scale，实际会根据操作类型调整
        setTransformMode('transforming')
      }

      this.data.message = '正在变换图形...'
      this.update()
    })

    // 🔧 变换进行中事件 - 实时同步Path数据（多图形支持）
    this.transformer.on('transform', () => {
      const nodes = this.transformer!.nodes()
      if (nodes.length > 0) {
        if (process.env.NODE_ENV === 'development') {
          console.log(`🔄 Transformer: 变换中 (${nodes.length}个图形)`)
        }

        // 🔥 修复：处理所有被变换的图形，但使用性能优化的节流
        nodes.forEach((node, index) => {
          const shape = node as Konva.Shape

          if (process.env.NODE_ENV === 'development') {
            console.log(`🔄 处理图形 [${index + 1}/${nodes.length}]:`, {
              id: shape.id(),
              x: shape.x(),
              y: shape.y(),
              scaleX: shape.scaleX(),
              scaleY: shape.scaleY(),
              rotation: shape.rotation(),
            })
          }

          // 🚀 实时同步每个图形的Path数据（使用节流优化）
          this.syncTransformedShapeDataRealtime(shape)
        })
      }
    })

    // 🔧 变换结束事件 - 重要：同步数据状态
    this.transformer.on('transformend', () => {
      console.log('✅ Transformer: 变换结束')

      // 同步更新图形数据状态
      this.syncTransformedShapeData()

      this.data.message = '图形变换完成'
      this.update()
    })
  }

  // 🚀 为图形绑定拖拽事件以捕获位置变化
  private bindShapeDragEvents(shape: Konva.Shape) {
    // 🔧 拖拽开始事件
    shape.on('dragstart', () => {
      console.log('🔄 Shape: 开始拖拽', shape.id())
      setTransformMode('dragging')
      this.data.message = '正在拖拽图形...'
      this.update()
    })

    // 🔧 拖拽进行中事件 - 支持吸附功能
    shape.on('dragmove', () => {
      const currentPos = { x: shape.x(), y: shape.y() }

      // 计算吸附位置
      const snapResult = this.calculateSnapPosition(shape, currentPos)

      if (snapResult.snapped) {
        // 应用吸附位置
        shape.x(snapResult.x)
        shape.y(snapResult.y)

        // 显示辅助线
        if (snapResult.snapInfo) {
          this.showGuideLines(snapResult.snapInfo)
        }

        console.log('🧲 Shape: 吸附拖拽', {
          id: shape.id(),
          originalPos: currentPos,
          snappedPos: { x: snapResult.x, y: snapResult.y },
          horizontalSnap:
            snapResult.snapInfo?.hasHorizontal && snapResult.snapInfo.horizontal
              ? {
                  type: snapResult.snapInfo.horizontal.snapPoint.type,
                  y: snapResult.snapInfo.horizontal.snapPoint.y,
                }
              : null,
          verticalSnap:
            snapResult.snapInfo?.hasVertical && snapResult.snapInfo.vertical
              ? {
                  type: snapResult.snapInfo.vertical.snapPoint.type,
                  x: snapResult.snapInfo.vertical.snapPoint.x,
                }
              : null,
        })
      } else {
        // 清除辅助线
        this.clearGuideLines()

        console.log('🔄 Shape: 自由拖拽', {
          id: shape.id(),
          x: shape.x(),
          y: shape.y(),
        })
      }

      // 🚀 实时同步Path数据（包括位置变化）
      this.syncTransformedShapeDataRealtime(shape)
    })

    // 🔧 拖拽结束事件
    shape.on('dragend', () => {
      console.log('✅ Shape: 拖拽结束', shape.id())

      // 清除辅助线
      this.clearGuideLines()

      // 同步更新图形数据状态
      this.syncTransformedShapeData()

      this.data.message = '图形拖拽完成'
      this.update()
    })
  }

  // 🚀 实时同步变换中的图形Path数据（使用状态管理的节流控制）
  private syncTransformedShapeDataRealtime(transformedNode: Konva.Shape) {
    // 🔧 检查是否启用实时同步
    if (!isRealtimeSyncEnabled.value) {
      console.log('🚀 实时同步已禁用，跳过同步')
      return
    }

    // 🔧 使用状态管理的节流控制
    if (!shouldPerformRealtimeSync()) {
      // 如果已有节流任务，清除它
      if (this.realtimeSyncThrottle) {
        clearTimeout(this.realtimeSyncThrottle)
      }

      const syncInfo = getRealtimeSyncInfo()
      const remainingTime = syncInfo.interval - syncInfo.timeSinceLastSync

      // 设置新的节流任务
      this.realtimeSyncThrottle = window.setTimeout(
        () => {
          this.performRealtimeSync(transformedNode)
          this.realtimeSyncThrottle = null
        },
        Math.max(0, remainingTime)
      )

      return
    }

    // 立即执行同步
    this.performRealtimeSync(transformedNode)
  }

  // 执行实时同步的核心逻辑
  private performRealtimeSync(transformedNode: Konva.Shape) {
    const syncStartTime = performance.now()

    // 更新状态管理中的同步时间戳
    updateLastSyncTimestamp()
    const shapeId = transformedNode.id()

    try {
      // 🔧 实时转换为 ShapeObject 以获取最新的Path数据
      const realtimeShapeObject = this.konvaShapeToShapeObject(transformedNode)

      const syncInfo = getRealtimeSyncInfo()

      // 收集同步数据用于展示
      this.updateSyncDataDisplay(transformedNode, realtimeShapeObject, syncStartTime)

      // 🔥 性能优化：生产环境下减少日志输出
      if (process.env.NODE_ENV === 'development') {
        console.log('🚀 实时同步Path数据:', {
          shapeId,
          type: realtimeShapeObject.type,
          hasTransform: {
            scale:
              Math.abs(transformedNode.scaleX()) !== 1 || Math.abs(transformedNode.scaleY()) !== 1,
            rotation: Math.abs(transformedNode.rotation()) > 0.001,
            position: transformedNode.x() !== 0 || transformedNode.y() !== 0,
          },
          syncFrequency: syncInfo.frequency + 'fps',
          timestamp: syncInfo.lastSync,
        })
      }

      // 🔥 修复：正确处理多图形的实时状态更新
      let transformerUpdated = false
      let booleanUpdated = false

      // 如果是 Transformer 选中的图形，更新第一个图形为主图形（保持向后兼容）
      if (isShapeSelectedByTransformer(shapeId)) {
        transformerSelectedShape.value = realtimeShapeObject
        transformerUpdated = true
      }

      // 如果是布尔运算选中的图形，更新布尔运算状态
      if (isShapeSelected(shapeId)) {
        const currentSelected = selectedShapes.value
        const updatedSelected = currentSelected.map(shape =>
          shape.id === shapeId ? realtimeShapeObject : shape
        )
        setSelectedShapes(updatedSelected)
        booleanUpdated = true
      }

      // 仅开发环境输出日志
      if (process.env.NODE_ENV === 'development' && (transformerUpdated || booleanUpdated)) {
        console.log('🚀 已实时更新图形数据:', {
          shapeId,
          transformerUpdated,
          booleanUpdated,
        })
      }

      // 🔥 性能优化：批量更新UI，减少DOM操作频率
      if (this.data.message !== `实时同步: ${realtimeShapeObject.type}`) {
        this.data.message = `实时同步: ${realtimeShapeObject.type}`
        // 使用节流的DOM更新
        this.scheduleDOMUpdate()
      }
    } catch (error) {
      console.warn('⚠️ 实时同步Path数据失败:', error)
      // 实时同步失败不应该中断变换操作，只是记录警告
    }
  }

  // 🔥 节流的DOM更新方法
  private scheduleDOMUpdate() {
    if (this.domUpdateThrottle) {
      clearTimeout(this.domUpdateThrottle)
    }

    this.domUpdateThrottle = window.setTimeout(() => {
      this.update()
      this.domUpdateThrottle = null
    }, this.DOM_UPDATE_DELAY)
  }

  // 🔧 同步变换后的图形数据（多图形支持）
  private syncTransformedShapeData() {
    const nodes = this.transformer?.nodes()
    if (!nodes || nodes.length === 0) return

    console.log(`📊 开始同步 ${nodes.length} 个变换图形的数据`)

    const updatedShapeObjects: ShapeObject[] = []
    const transformerShapeIds: string[] = []
    const booleanShapeIds: string[] = []

    // 处理所有被变换的图形
    nodes.forEach((node, index) => {
      const transformedNode = node as Konva.Shape
      const shapeId = transformedNode.id()

      try {
        // 获取变换后的属性
        const transformedAttrs = {
          x: transformedNode.x(),
          y: transformedNode.y(),
          scaleX: transformedNode.scaleX(),
          scaleY: transformedNode.scaleY(),
          rotation: transformedNode.rotation(),
          skewX: transformedNode.skewX(),
          skewY: transformedNode.skewY(),
        }

        if (process.env.NODE_ENV === 'development') {
          console.log(`📊 同步图形数据 [${index + 1}/${nodes.length}]:`, {
            shapeId,
            ...transformedAttrs,
          })
        }

        // 转换为 ShapeObject
        const updatedShapeObject = this.konvaShapeToShapeObject(transformedNode)
        updatedShapeObjects.push(updatedShapeObject)

        // 收集需要更新的图形ID
        if (isShapeSelectedByTransformer(shapeId)) {
          transformerShapeIds.push(shapeId)
        }
        if (isShapeSelected(shapeId)) {
          booleanShapeIds.push(shapeId)
        }
      } catch (error) {
        console.error(`❌ 同步图形 ${shapeId} 数据失败:`, error)
      }
    })

    // 批量更新 Transformer 状态
    if (transformerShapeIds.length > 0) {
      const transformerShapes = updatedShapeObjects.filter(shape =>
        transformerShapeIds.includes(shape.id)
      )

      if (transformerShapes.length > 0) {
        // 使用多图形更新函数
        selectShapesForTransform(transformerShapes)

        if (process.env.NODE_ENV === 'development') {
          console.log(`✅ 已更新 ${transformerShapes.length} 个 Transformer 图形`)
        }
      }
    }

    // 批量更新布尔运算状态
    if (booleanShapeIds.length > 0) {
      const currentSelected = selectedShapes.value
      const updatedSelected = currentSelected.map(shape => {
        const updatedShape = updatedShapeObjects.find(updated => updated.id === shape.id)
        return updatedShape || shape
      })
      setSelectedShapes(updatedSelected)

      if (process.env.NODE_ENV === 'development') {
        console.log(`✅ 已同步 ${booleanShapeIds.length} 个布尔运算图形的变换数据`)
      }
    }

    // 更新UI状态
    this.data.message = `${updatedShapeObjects.length}个图形变换完成`
    this.scheduleDOMUpdate()

    // 保存到历史记录
    this.saveToHistory('transform', `变换 ${updatedShapeObjects.length} 个图形`)
  }

  private selectWithTransformer(shape: Konva.Shape) {
    if (!this.transformer) return

    console.log('🎯 选择图形使用Transformer:', shape.id())

    // 选择图形
    this.transformer.nodes([shape])

    // 更新消息
    this.data.message = `已选择图形: ${shape.id()}，可以拖拽、缩放、旋转`
    this.update()

    this.layer?.draw()
  }

  private createResultShape(shapeData: ShapeObject) {
    if (!this.layer) return

    // 清除之前的结果
    this.layer.find('.result-shape').forEach(shape => shape.destroy())

    let resultShape: Konva.Shape

    if (shapeData.type === 'path' && shapeData.pathData) {
      resultShape = new Konva.Path({
        id: shapeData.id,
        data: shapeData.pathData,
        fill: 'rgba(34, 197, 94, 0.3)',
        stroke: '#22C55E',
        strokeWidth: 3,
        name: 'result-shape',
        draggable: true,
      })
    } else if (shapeData.type === 'rect') {
      resultShape = new Konva.Rect({
        id: shapeData.id,
        x: shapeData.x,
        y: shapeData.y,
        width: shapeData.width!,
        height: shapeData.height!,
        fill: 'rgba(34, 197, 94, 0.3)',
        stroke: '#22C55E',
        strokeWidth: 3,
        name: 'result-shape',
        draggable: true,
      })
    } else if (shapeData.type === 'circle') {
      resultShape = new Konva.Circle({
        id: shapeData.id,
        x: shapeData.x,
        y: shapeData.y,
        radius: shapeData.radius!,
        fill: 'rgba(34, 197, 94, 0.3)',
        stroke: '#22C55E',
        strokeWidth: 3,
        name: 'result-shape',
        draggable: true,
      })
    } else {
      console.warn('不支持的结果图形类型:', shapeData.type)
      return
    }

    this.layer.add(resultShape)

    // 🚀 为结果图形绑定拖拽事件
    this.bindShapeDragEvents(resultShape)

    // 自动选择新创建的结果图形
    this.selectWithTransformer(resultShape)

    this.layer.draw()
  }

  // 🔧 保存操作到历史记录
  private saveToHistory(action: string, description: string) {
    const timestamp = new Date().toISOString()
    const historyEntry = `${timestamp}: ${action} - ${description}`

    this.data.history.push(historyEntry)
    this.data.historyIndex = this.data.history.length - 1

    // 限制历史记录数量
    if (this.data.history.length > 50) {
      this.data.history.shift()
      this.data.historyIndex--
    }

    console.log('📝 保存历史记录:', historyEntry)
  }

  private clearAllSelections() {
    console.log('🧹 清除所有选择')

    // 清除布尔运算选择
    clearSelection()

    // 清除 Transformer 选择状态
    clearTransformerSelection()

    // 清除 Transformer 控制器
    if (this.transformer) {
      this.transformer.nodes([])
    }

    // 重置所有图形视觉状态
    this.updateAllShapeVisualStates()

    this.data.message = '已清除所有选择'
    this.update()
  }

  private clearResult() {
    if (!this.layer) return

    this.layer.find('.result-shape').forEach(shape => shape.destroy())
    this.layer.draw()

    this.data.message = '已清除结果'
    this.update()
  }

  private resetScene() {
    this.clearAllSelections()
    this.clearResult()

    // 重置图形位置
    const positions = [
      { id: 'sample-rect1', x: 100, y: 100 },
      { id: 'sample-circle1', x: 200, y: 150 },
      { id: 'sample-rect2', x: 400, y: 200 },
      { id: 'sample-circle2', x: 450, y: 250 },
    ]

    positions.forEach(({ id, x, y }) => {
      const shape = this.data.konvaShapes.get(id)
      if (shape) {
        shape.x(x)
        shape.y(y)
        shape.rotation(0)
        shape.scaleX(1)
        shape.scaleY(1)
      }
    })

    this.layer?.draw()
    this.data.message = '场景已重置'
    this.update()
  }

  private addRandomShape() {
    if (!this.layer) return

    const shapeType = Math.random() > 0.5 ? 'rect' : 'circle'
    const colors = ['#F59E0B', '#8B5CF6', '#06B6D4', '#F97316']
    const color = colors[Math.floor(Math.random() * colors.length)]

    const x = 50 + Math.random() * 600
    const y = 50 + Math.random() * 400

    let shape: Konva.Shape
    const id = `random-${Date.now()}`

    if (shapeType === 'rect') {
      const width = 80 + Math.random() * 120
      const height = 60 + Math.random() * 100

      shape = new Konva.Rect({
        id,
        x,
        y,
        width,
        height,
        fill: color + '50',
        stroke: color,
        strokeWidth: 2,
        name: 'shape',
        draggable: true,
      })
    } else {
      const radius = 40 + Math.random() * 60

      shape = new Konva.Circle({
        id,
        x,
        y,
        radius,
        fill: color + '50',
        stroke: color,
        strokeWidth: 2,
        name: 'shape',
        draggable: true,
      })
    }

    this.layer.add(shape)

    // 🚀 为新创建的图形绑定拖拽事件
    this.bindShapeDragEvents(shape)

    this.data.konvaShapes.set(id, shape)
    this.layer.draw()

    this.data.message = `已添加随机${shapeType === 'rect' ? '矩形' : '圆形'}`
    this.update()
  }

  private async performBooleanOp(opType: 'union' | 'intersect' | 'subtract' | 'xor') {
    if (!canPerformBoolean.value) {
      this.data.message = '无法执行布尔运算：请先选择两个图形'
      this.update()
      return
    }

    try {
      startBooleanOperation(opType)
      this.data.message = `正在执行${this.getOperationName(opType)}运算...`
      this.update()

      const shapes = selectedShapes.value
      console.log('🔧 开始精确布尔运算:', { opType, shapes })

      // 使用精确的布尔运算算法
      const result = await this.performPrecisionBooleanOperation(shapes[0], shapes[1], opType)

      if (result.success && result.resultShape) {
        console.log('✅ 布尔运算成功，创建结果图形:', result)
        this.createResultShape(result.resultShape)
        completeBooleanOperation(result)
        this.data.message = `${this.getOperationName(opType)}运算完成！查看绿色结果图形`

        // 🔧 修复：布尔运算完成后自动清除选择，为下次运算做准备
        this.clearAllSelections()
      } else {
        console.error('❌ 布尔运算失败:', result.error)
        failBooleanOperation(result.error || '布尔运算失败')
        this.data.message = `${this.getOperationName(opType)}运算失败: ${result.error}`
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : '未知错误'
      console.error('❌ 布尔运算异常:', error)
      failBooleanOperation(errorMsg)
      this.data.message = `运算失败: ${errorMsg}`
    }

    this.update()
  }

  private async performPrecisionBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ) {
    // 模拟计算时间
    await new Promise(resolve => setTimeout(resolve, 300))

    console.log('🔧 执行精确布尔运算:', {
      shape1: { type: shape1.type, x: shape1.x, y: shape1.y },
      shape2: { type: shape2.type, x: shape2.x, y: shape2.y },
      opType,
    })

    // 使用精确的布尔运算库

    const result = await PrecisionBooleanUtils.performPrecisionBooleanOperation(
      shape1,
      shape2,
      opType
    )

    console.log('✅ 精确布尔运算完成:', result)

    return result
  }

  /**
   * 🔧 将椭圆转换为多边形点（处理旋转和缩放）
   */
  private getEllipseAsPolygonPoints(
    shape: Konva.Ellipse | Konva.Circle,
    segments: number = 64
  ): number[] {
    const points: number[] = []
    const transform = shape.getTransform()

    let radiusX: number, radiusY: number

    if (shape instanceof Konva.Circle) {
      const radius = shape.radius()
      radiusX = radius
      radiusY = radius
    } else {
      radiusX = shape.radiusX()
      radiusY = shape.radiusY()
    }

    console.log('🔄 椭圆/圆形转多边形:', {
      type: shape instanceof Konva.Circle ? 'circle' : 'ellipse',
      radiusX,
      radiusY,
      rotation: shape.rotation() + '°',
      scale: { x: shape.scaleX(), y: shape.scaleY() },
      segments,
    })

    for (let i = 0; i < segments; i++) {
      const angle = (2 * Math.PI * i) / segments

      // 椭圆上的点（相对于中心）
      const x = radiusX * Math.cos(angle)
      const y = radiusY * Math.sin(angle)

      // 🔧 使用Konva变换矩阵确保一致性
      const point = transform.point({ x, y })
      points.push(point.x, point.y)
    }

    return points
  }

  /**
   * 🔧 计算矩形旋转后的四个顶点坐标
   */
  private getRectTransformedPoints(shape: Konva.Rect): number[] {
    const width = shape.width()
    const height = shape.height()

    // 🔧 使用Konva内置的变换方法确保一致性
    const transform = shape.getTransform()

    // 矩形的四个顶点（相对于矩形的左上角原点）
    const corners = [
      [0, 0], // 左上
      [width, 0], // 右上
      [width, height], // 右下
      [0, height], // 左下
    ]

    const transformedPoints: number[] = []

    corners.forEach(([x, y]) => {
      // 🔧 使用Konva的变换矩阵来确保旋转方向正确
      const point = transform.point({ x, y })
      transformedPoints.push(point.x, point.y)
    })

    console.log('🔧 矩形变换调试:', {
      originalSize: { width, height },
      rotation: shape.rotation() + '°',
      transformMatrix: transform.m,
      transformedPoints: transformedPoints.length / 2 + ' points',
    })

    return transformedPoints
  }

  private konvaShapeToShapeObject(shape: Konva.Shape): ShapeObject {
    console.log('🔄 konvaShapeToShapeObject函数转换前shape:', shape)
    // 🔧 获取完整的变换属性
    const transform = shape.getTransform()
    const absolutePos = shape.getAbsolutePosition()

    const baseProps = {
      id: shape.id(),
      x: absolutePos.x, // 使用绝对位置
      y: absolutePos.y, // 使用绝对位置
      selected: false,
      // 🔧 包含变换属性
      scaleX: shape.scaleX(),
      scaleY: shape.scaleY(),
      rotation: shape.rotation(),
      skewX: shape.skewX(),
      skewY: shape.skewY(),
    }

    console.log('🔧 计算图形变换数据:', {
      id: shape.id(),
      basicPosition: { x: shape.x(), y: shape.y() },
      absolutePosition: absolutePos,
      scale: { x: shape.scaleX(), y: shape.scaleY() },
      rotation: shape.rotation(),
      transform: transform.m,
    })

    if (shape instanceof Konva.Rect) {
      // 🔧 矩形：处理完整的变换（缩放+旋转）
      const originalWidth = shape.width()
      const originalHeight = shape.height()
      const rotation = shape.rotation()

      // 检查是否有旋转
      if (Math.abs(rotation) < 0.001) {
        // 🔲 无旋转：保持矩形
        console.log('🔲 矩形无旋转，保持矩形:', { originalWidth, originalHeight })
        return {
          ...baseProps,
          type: 'rect' as const,
          width: originalWidth * Math.abs(shape.scaleX()), // 考虑缩放
          height: originalHeight * Math.abs(shape.scaleY()), // 考虑缩放
          originalWidth,
          originalHeight,
        }
      } else {
        // 🔄 有旋转：转换为多边形
        const transformedPoints = this.getRectTransformedPoints(shape)
        console.log('🔄 矩形有旋转，转换为多边形:', {
          rotation: rotation,
          originalSize: { width: originalWidth, height: originalHeight },
          transformedPoints: transformedPoints.length / 2 + ' points',
        })
        return {
          ...baseProps,
          type: 'polygon' as const,
          points: transformedPoints,
          sides: 4, // 矩形是4边形
          originalWidth,
          originalHeight,
          wasRect: true, // 标记原来是矩形
        }
      }
    } else if (shape instanceof Konva.Circle) {
      // 🔧 圆形：检查是否需要转换（考虑缩放和旋转）
      const originalRadius = shape.radius()
      const scaleX = Math.abs(shape.scaleX())
      const scaleY = Math.abs(shape.scaleY())
      const rotation = shape.rotation()

      // 检查是否为等比缩放
      const isUniformScale = Math.abs(scaleX - scaleY) < 0.001 // 允许微小误差
      const hasRotation = Math.abs(rotation) > 0.001

      if (isUniformScale && !hasRotation) {
        // 🔵 等比缩放且无旋转：保持圆形
        console.log('🔵 圆形等比缩放无旋转，保持圆形:', {
          originalRadius,
          scale: scaleX,
        })
        return {
          ...baseProps,
          type: 'circle' as const,
          radius: originalRadius * scaleX, // 使用统一缩放
          originalRadius,
        }
      } else if (isUniformScale && hasRotation) {
        // 🔵 等比缩放但有旋转：仍保持圆形（旋转对圆形无影响）
        console.log('🔵 圆形等比缩放有旋转，保持圆形:', {
          originalRadius,
          scale: scaleX,
          rotation: rotation + '°',
        })
        return {
          ...baseProps,
          type: 'circle' as const,
          radius: originalRadius * scaleX,
          originalRadius,
          // 旋转对圆形无影响，但保留在baseProps中
        }
      } else if (!isUniformScale && !hasRotation) {
        // 🔄 非等比缩放无旋转：转换为椭圆
        console.log('🔄 圆形非等比缩放无旋转，转换为椭圆:', {
          originalRadius,
          scaleX,
          scaleY,
          newRadiusX: originalRadius * scaleX,
          newRadiusY: originalRadius * scaleY,
        })
        return {
          ...baseProps,
          type: 'ellipse' as const,
          radiusX: originalRadius * scaleX,
          radiusY: originalRadius * scaleY,
          originalRadius,
        }
      } else {
        // 🔄 非等比缩放且有旋转：转换为多边形
        console.log('🔄 圆形非等比缩放有旋转，转换为多边形:', {
          originalRadius,
          scaleX,
          scaleY,
          rotation: rotation + '°',
        })
        const transformedPoints = this.getEllipseAsPolygonPoints(shape)
        return {
          ...baseProps,
          type: 'polygon' as const,
          points: transformedPoints,
          sides: 64, // 圆形用64边形近似
          originalRadius,
          wasCircle: true, // 标记原来是圆形
        }
      }
    } else if (shape instanceof Konva.Ellipse) {
      // 🔧 椭圆：处理完整的变换（缩放+旋转），检查是否变成圆形或需要转为多边形
      const originalRadiusX = shape.radiusX()
      const originalRadiusY = shape.radiusY()
      const scaleX = Math.abs(shape.scaleX())
      const scaleY = Math.abs(shape.scaleY())
      const rotation = shape.rotation()
      const hasRotation = Math.abs(rotation) > 0.001

      const newRadiusX = originalRadiusX * scaleX
      const newRadiusY = originalRadiusY * scaleY

      // 检查变换后是否接近圆形
      const isNearCircle = Math.abs(newRadiusX - newRadiusY) < 0.001

      if (isNearCircle && !hasRotation) {
        // 🔵 变换后接近圆形且无旋转：转换为圆形
        const averageRadius = (newRadiusX + newRadiusY) / 2
        console.log('🔵 椭圆变换后接近圆形无旋转，转换为圆形:', {
          originalRadiusX,
          originalRadiusY,
          newRadius: averageRadius,
        })
        return {
          ...baseProps,
          type: 'circle' as const,
          radius: averageRadius,
          originalRadiusX,
          originalRadiusY,
        }
      } else if (isNearCircle && hasRotation) {
        //  变换后接近圆形但有旋转：转换为圆形（旋转对圆形无影响）
        const averageRadius = (newRadiusX + newRadiusY) / 2
        console.log('椭圆变换后接近圆形有旋转，转换为圆形:', {
          originalRadiusX,
          originalRadiusY,
          newRadius: averageRadius,
          rotation: rotation + '°',
        })
        return {
          ...baseProps,
          type: 'circle' as const,
          radius: averageRadius,
          originalRadiusX,
          originalRadiusY,
          // 旋转对圆形无影响
        }
      } else if (!hasRotation) {
        // 🔄 椭圆无旋转：保持椭圆
        console.log('🔄 椭圆缩放后仍为椭圆无旋转:', {
          originalRadiusX,
          originalRadiusY,
          newRadiusX,
          newRadiusY,
        })
        return {
          ...baseProps,
          type: 'ellipse' as const,
          radiusX: newRadiusX,
          radiusY: newRadiusY,
          originalRadiusX,
          originalRadiusY,
        }
      } else {
        // 🔄 椭圆有旋转：转换为多边形以正确处理旋转
        console.log('🔄 椭圆有旋转，转换为多边形:', {
          originalRadiusX,
          originalRadiusY,
          newRadiusX,
          newRadiusY,
          rotation: rotation + '°',
        })
        const transformedPoints = this.getEllipseAsPolygonPoints(shape)
        return {
          ...baseProps,
          type: 'polygon' as const,
          points: transformedPoints,
          sides: 64, // 椭圆用64边形近似
          originalRadiusX,
          originalRadiusY,
          wasEllipse: true, // 标记原来是椭圆
        }
      }
    } else if (shape instanceof Konva.RegularPolygon) {
      // 🔧 正多边形：处理完整的变换（非等比缩放+旋转）
      const polygon = shape as Konva.RegularPolygon & { sides(): number; radius(): number }
      const sides = polygon.sides()
      const originalRadius = polygon.radius()
      const scaleX = shape.scaleX()
      const scaleY = shape.scaleY()
      const rotation = shape.rotation()

      const points: number[] = []
      const centerX = absolutePos.x
      const centerY = absolutePos.y

      // 检查是否为等比缩放
      const isUniformScale = Math.abs(Math.abs(scaleX) - Math.abs(scaleY)) < 0.001

      if (isUniformScale && Math.abs(rotation) < 0.001) {
        // 🔹 等比缩放且无旋转：简化计算
        const effectiveRadius = originalRadius * Math.abs(scaleX)
        console.log('🔹 正多边形等比缩放无旋转:', { sides, originalRadius, effectiveRadius })

        for (let i = 0; i < sides; i++) {
          const angle = (2 * Math.PI * i) / sides - Math.PI / 2
          const x = centerX + effectiveRadius * Math.cos(angle)
          const y = centerY + effectiveRadius * Math.sin(angle)
          points.push(x, y)
        }
      } else {
        // 🔄 复杂变换：逐点计算变换后的坐标
        console.log('🔄 正多边形复杂变换:', {
          sides,
          originalRadius,
          scaleX,
          scaleY,
          rotation: rotation + '°',
          isUniformScale,
        })

        // 🔧 使用Konva的变换矩阵确保一致性
        const transform = shape.getTransform()

        for (let i = 0; i < sides; i++) {
          // 原始顶点位置（相对于中心，但需要转换为相对于shape原点）
          const baseAngle = (2 * Math.PI * i) / sides - Math.PI / 2
          const originalX = originalRadius * Math.cos(baseAngle)
          const originalY = originalRadius * Math.sin(baseAngle)

          // 🔧 使用Konva变换矩阵
          const point = transform.point({ x: originalX, y: originalY })
          points.push(point.x, point.y)
        }
      }

      return {
        ...baseProps,
        type: 'polygon' as const,
        points,
        sides,
        originalRadius,
        isUniformScale,
        // 保留变换信息用于调试
        effectiveScaleX: Math.abs(scaleX),
        effectiveScaleY: Math.abs(scaleY),
      }
    } else if (shape instanceof Konva.Path) {
      // 🔧 路径：获取变换后的边界框
      const clientRect = shape.getClientRect()

      console.log('🔧 路径变换调试:', {
        pathData: shape.data(),
        width: clientRect.width,
        height: clientRect.height,
      })
      return {
        ...baseProps,
        type: 'path' as const,
        width: clientRect.width,
        height: clientRect.height,
        pathData: shape.data(),
        // 使用边界框的中心作为位置
        // x: clientRect.x + clientRect.width / 2,
        // y: clientRect.y + clientRect.height / 2,
      }
    } else if (shape instanceof Konva.Line) {
      // 🔧 线条：使用Konva变换矩阵计算变换后的点坐标
      const originalPoints = shape.points()
      const transformedPoints: number[] = []
      const transform = shape.getTransform()

      console.log('🔧 线条变换调试:', {
        originalPointsCount: originalPoints.length / 2,
        rotation: shape.rotation() + '°',
        scale: { x: shape.scaleX(), y: shape.scaleY() },
      })

      // 🔧 使用Konva变换矩阵确保一致性
      for (let i = 0; i < originalPoints.length; i += 2) {
        const x = originalPoints[i]
        const y = originalPoints[i + 1]

        const point = transform.point({ x, y })
        transformedPoints.push(point.x, point.y)
      }

      return {
        ...baseProps,
        type: 'line' as const,
        points: transformedPoints,
        originalPoints,
      }
    }

    console.log('✅ konvaShapeToShapeObject函数转换失败，不支持的图形类型:', shape.getClassName())
    throw new Error(`❌ 不支持的图形类型: ${shape.getClassName()}`)
  }

  private undo() {
    if (this.data.historyIndex > 0) {
      this.data.historyIndex--
      this.data.message = '已撤销'
      this.update()
    }
  }

  private redo() {
    if (this.data.historyIndex < this.data.history.length - 1) {
      this.data.historyIndex++
      this.data.message = '已重做'
      this.update()
    }
  }

  private getOperationName(opType: string): string {
    const names: Record<string, string> = {
      union: '并集',
      intersect: '交集',
      subtract: '差集',
      xor: '异或',
    }
    return names[opType] || opType
  }

  // 🚀 更新同步数据展示
  private updateSyncDataDisplay(
    transformedNode: Konva.Shape,
    shapeObject: ShapeObject,
    syncStartTime: number
  ) {
    const syncEndTime = performance.now()
    const syncDuration = syncEndTime - syncStartTime

    // 更新同步计数和时间
    this.data.realtimeSyncData.syncCount++
    this.data.realtimeSyncData.lastSyncTime = new Date().toLocaleTimeString()

    // 更新当前图形信息
    this.data.realtimeSyncData.currentShape = {
      ...shapeObject,
      originalType: transformedNode.getClassName().replace('Konva.', ''),
    } as ShapeObject & { originalType: string }

    // 更新变换数据
    this.data.realtimeSyncData.transformData = {
      position: {
        x: Math.round(transformedNode.x() * 100) / 100,
        y: Math.round(transformedNode.y() * 100) / 100,
      },
      scale: {
        x: Math.round(transformedNode.scaleX() * 1000) / 1000,
        y: Math.round(transformedNode.scaleY() * 1000) / 1000,
      },
      rotation: Math.round(transformedNode.rotation() * 100) / 100,
      skew: {
        x: Math.round(transformedNode.skewX() * 1000) / 1000,
        y: Math.round(transformedNode.skewY() * 1000) / 1000,
      },
    }

    // 更新几何数据
    this.updateGeometryData(transformedNode, shapeObject)

    // 更新性能数据
    this.data.realtimeSyncData.performanceData.lastSyncDuration =
      Math.round(syncDuration * 100) / 100
    this.data.realtimeSyncData.performanceData.syncFrequency = realtimeSyncFrequency.value

    // 计算平均同步时间
    const avgTime = this.data.realtimeSyncData.performanceData.avgSyncTime
    this.data.realtimeSyncData.performanceData.avgSyncTime =
      Math.round(
        ((avgTime * (this.data.realtimeSyncData.syncCount - 1) + syncDuration) /
          this.data.realtimeSyncData.syncCount) *
          100
      ) / 100
  }

  // 🔧 更新几何数据
  private updateGeometryData(transformedNode: Konva.Shape, shapeObject: ShapeObject) {
    const originalType = transformedNode.getClassName().replace('Konva.', '')

    // 原始尺寸
    let originalSize = ''
    if (originalType === 'Rect') {
      const rect = transformedNode as Konva.Rect
      originalSize = `${rect.width()}×${rect.height()}`
    } else if (originalType === 'Circle') {
      const circle = transformedNode as Konva.Circle
      originalSize = `r=${circle.radius()}`
    } else if (originalType === 'Ellipse') {
      const ellipse = transformedNode as Konva.Ellipse
      originalSize = `${ellipse.radiusX()}×${ellipse.radiusY()}`
    }

    // 变换后尺寸
    let transformedSize = ''
    if (shapeObject.type === 'rect' && shapeObject.width && shapeObject.height) {
      transformedSize = `${Math.round(shapeObject.width * 100) / 100}×${
        Math.round(shapeObject.height * 100) / 100
      }`
    } else if (shapeObject.type === 'circle' && shapeObject.radius) {
      transformedSize = `r=${Math.round(shapeObject.radius * 100) / 100}`
    } else if (shapeObject.type === 'ellipse' && shapeObject.radiusX && shapeObject.radiusY) {
      transformedSize = `${Math.round(shapeObject.radiusX * 100) / 100}×${
        Math.round(shapeObject.radiusY * 100) / 100
      }`
    } else if (shapeObject.type === 'polygon' && shapeObject.points) {
      transformedSize = `${shapeObject.points.length / 2 || 0}点`
    }

    // 类型转换信息
    let convertedTo = ''
    if (originalType.toLowerCase() !== shapeObject.type) {
      convertedTo = `${originalType} → ${shapeObject.type}`
      if (shapeObject.wasRect) convertedTo += ' (旋转)'
      if (shapeObject.wasCircle) convertedTo += ' (非等比缩放)'
      if (shapeObject.wasEllipse) convertedTo += ' (旋转)'
    }

    this.data.realtimeSyncData.geometryData = {
      type: shapeObject.type,
      originalSize,
      transformedSize,
      convertedTo,
      pointsCount: shapeObject.points ? shapeObject.points.length / 2 : 0,
    }
  }

  // 🚀 实时同步控制方法
  private toggleRealtimeSync() {
    const newState = !isRealtimeSyncEnabled.value
    setRealtimeSyncEnabled(newState)
    this.data.message = `实时同步已${newState ? '启用' : '禁用'}`
    this.update()
  }

  private changeSyncFrequency(fps: number) {
    setRealtimeSyncFrequency(fps)
    this.data.message = `实时同步频率已设置为 ${fps} fps`
    this.update()
  }

  // 吸附系统控制方法
  private toggleSnapEnabled() {
    this.snapEnabled = !this.snapEnabled
    if (!this.snapEnabled) {
      this.clearGuideLines()
    }
    this.data.message = `吸附功能已${this.snapEnabled ? '启用' : '禁用'}`
    this.update()
  }

  private changeSnapThreshold(threshold: number) {
    this.snapThreshold = threshold
    this.data.message = `吸附阈值已设置为 ${threshold} 像素`
    this.update()
  }

  private showSyncInfo() {
    const syncInfo = getRealtimeSyncInfo()
    const info = `
📊 实时同步信息:
• 启用状态: ${syncInfo.enabled ? '已启用' : '已禁用'}
• 同步频率: ${syncInfo.frequency} fps
• 同步间隔: ${syncInfo.interval.toFixed(1)} ms
• 上次同步: ${syncInfo.lastSync > 0 ? new Date(syncInfo.lastSync).toLocaleTimeString() : '从未同步'}
• 距上次同步: ${syncInfo.timeSinceLastSync.toFixed(0)} ms
• 总同步次数: ${this.data.realtimeSyncData.syncCount}
• 平均耗时: ${this.data.realtimeSyncData.performanceData.avgSyncTime} ms
    `.trim()

    alert(info)
    console.log('🚀 实时同步详细信息:', syncInfo)
  }

  private clearSyncData() {
    // 重置同步数据
    this.data.realtimeSyncData = {
      lastSyncTime: '',
      syncCount: 0,
      currentShape: null,
      transformData: {
        position: { x: 0, y: 0 },
        scale: { x: 1, y: 1 },
        rotation: 0,
        skew: { x: 0, y: 0 },
      },
      geometryData: {
        type: '',
        originalSize: '',
        transformedSize: '',
        convertedTo: '',
        pointsCount: 0,
      },
      performanceData: {
        avgSyncTime: 0,
        lastSyncDuration: 0,
        syncFrequency: realtimeSyncFrequency.value,
      },
    }

    this.data.message = '同步数据已清除'
    this.update()
    console.log('🧹 同步数据已清除')
  }

  // 🚀 组件销毁时的清理工作
  beforeUnmount() {
    console.log('🔧 BooleanOpsWorking 组件即将销毁，执行清理工作')

    // 🚀 清理实时同步节流任务
    if (this.realtimeSyncThrottle) {
      clearTimeout(this.realtimeSyncThrottle)
      this.realtimeSyncThrottle = null
      console.log('🧹 已清理实时同步节流任务')
    }

    // 清理 Konva 对象
    if (this.transformer) {
      this.transformer.destroy()
      this.transformer = null
      console.log('🧹 已清理Transformer')
    }

    // 清理吸附系统
    if (this.guideLines) {
      this.guideLines.destroy()
      this.guideLines = null
      console.log('🧹 已清理辅助线')
    }
    if (this.snapLayer) {
      this.snapLayer.destroy()
      this.snapLayer = null
      console.log('🧹 已清理吸附层')
    }

    if (this.layer) {
      this.layer.destroy()
      this.layer = null
      console.log('🧹 已清理Layer')
    }
    if (this.stage) {
      this.stage.destroy()
      this.stage = null
      console.log('🧹 已清理Stage')
    }

    // 清理图形引用
    this.data.konvaShapes.clear()

    console.log('✅ BooleanOpsWorking 组件清理完成')
  }
}

export default BooleanOpsWorking
