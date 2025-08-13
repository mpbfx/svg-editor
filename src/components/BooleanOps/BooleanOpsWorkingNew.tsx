import Konva from 'konva'
import { Component, tag } from 'omi'
import { ShapeObject } from '@/types'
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
  isShapeSelected
} from '@/store'
import { PrecisionBooleanUtils } from '@/utils/boolean-ops/precisionBooleanUtils'

@tag('boolean-ops-working')
class BooleanOpsWorking extends Component {
  data = {
    message: '准备初始化...',
    initialized: false,
    konvaShapes: new Map<string, Konva.Shape>(),
    history: [] as string[],
    historyIndex: -1,
  }

  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null
  private transformer: Konva.Transformer | null = null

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
              <div className={`p-4 rounded-lg ${
                lastBooleanResult.value.success ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'
              }`}>
                <div className="flex items-center mb-2">
                  <span className={`w-2 h-2 rounded-full mr-2 ${
                    lastBooleanResult.value.success ? 'bg-green-500' : 'bg-red-500'
                  }`}></span>
                  <span className="font-semibold">
                    {lastBooleanResult.value.success ? '运算成功' : '运算失败'}
                  </span>
                </div>
                
                <div className="text-sm space-y-1">
                  <p><span className="font-medium">操作类型:</span> {this.getOperationName(lastBooleanResult.value.operationType!)}</p>
                  <p><span className="font-medium">输入图形:</span> {lastBooleanResult.value.inputShapes?.length || 0} 个</p>
                  {lastBooleanResult.value.error && (
                    <p className="text-red-600"><span className="font-medium">错误信息:</span> {lastBooleanResult.value.error}</p>
                  )}
                  <p><span className="font-medium">时间:</span> {new Date(lastBooleanResult.value.timestamp!).toLocaleTimeString()}</p>
                </div>
              </div>
            </div>
          )}

          {/* 操作按钮 */}
          <div className="bg-white rounded-lg shadow-md p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4">操作</h2>
            <div className="flex gap-4">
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
          </div>

          {/* 使用说明 */}
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-semibold mb-4">使用说明 - 任意图形布尔运算</h2>
            <div className="text-sm text-gray-600 space-y-2">
              <p>• <strong>支持图形类型:</strong> 矩形、圆形、椭圆、多边形、星形、心形、线段、自定义路径</p>
              <p>• <strong>选择图形:</strong> 点击任意两个图形进行选择（显示金色边框）</p>
              <p>• <strong>并集(Union):</strong> 真正合并两个图形，形成一个完整形状</p>
              <p>• <strong>交集(Intersect):</strong> 精确计算重叠部分，支持复杂形状</p>
              <p>• <strong>差集(Subtract):</strong> 从第一个图形中精确切除第二个图形</p>
              <p>• <strong>异或(XOR):</strong> 保留非重叠部分，去除交集区域</p>
              <p>• <strong>几何精确:</strong> 使用polygon-clipping库进行真正的几何运算</p>
              <p>• <strong>复杂形状支持:</strong> 星形、心形等复杂路径会被转换为多边形处理</p>
              <p>• <strong>曲线处理:</strong> 贝塞尔曲线、弧线会被分段为直线近似处理</p>
              <p>• <strong>结果显示:</strong> 绿色图形为精确运算结果</p>
              <p>• <strong>连续运算:</strong> 绿色结果图形可以被选择，用于后续的布尔运算</p>
              <p>• <strong>测试建议:</strong> 尝试选择不同类型的图形组合，如圆形与星形、椭圆与多边形等</p>
              <p>• <strong>拖拽调整:</strong> 可以拖拽图形到不同位置，测试不同重叠情况下的布尔运算</p>
            </div>
            <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-sm text-yellow-800">
                <strong>⚠️ 重要提示:</strong> 如果布尔运算结果为空，可能是因为两个图形没有重叠（如交集运算）或者图形位置不合适。
                请尝试拖拽图形使其重叠，或选择合适的运算类型。
              </p>
            </div>
            <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-sm text-blue-800">
                <strong>✨ 新功能:</strong> 现在支持任意图形的布尔运算！包括椭圆、正多边形、星形、心形等复杂图形。
                所有图形都会被转换为高精度多边形进行几何运算。
              </p>
            </div>
            <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-lg">
              <p className="text-sm text-green-800">
                <strong>✅ 精确运算:</strong> 这是真正的几何布尔运算，能产生精确的图形切割效果。
                复杂图形会被转换为高密度多边形进行精确计算，结果完全符合数学几何学原理。
              </p>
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
    
    // 保存图形引用
    this.data.konvaShapes.set('sample-rect1', rect1)
    this.data.konvaShapes.set('sample-circle1', circle1)
    this.data.konvaShapes.set('sample-ellipse1', ellipse1)
    this.data.konvaShapes.set('sample-polygon1', polygon1)
    this.data.konvaShapes.set('sample-star', star)
    this.data.konvaShapes.set('sample-heart', heart)
    this.data.konvaShapes.set('sample-line1', line1)

    this.layer.draw()
    
    console.log('🎨 已创建多种图形类型用于测试任意图形布尔运算')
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

  private bindEvents() {
    if (!this.stage) return

    this.stage.on('click', e => {
      const clickedOnEmpty = e.target === this.stage
      if (clickedOnEmpty) {
        this.clearAllSelections()
        return
      }

      const clickedShape = e.target
      if (clickedShape.hasName('shape')) {
        this.toggleShapeSelectionLocal(clickedShape as Konva.Shape)
      } else if (clickedShape.hasName('result-shape')) {
        // 🔧 修复：结果图形也应该能被选择用于布尔运算
        this.toggleResultShapeSelection(clickedShape as Konva.Shape)
      }
    })
  }

  private toggleShapeSelectionLocal(shape: Konva.Shape) {
    const shapeObject = this.konvaShapeToShapeObject(shape)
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
        currentSelectionCount: selectedShapeCount.value
      })
      
      if (isSelected) {
        // 如果已选中，则取消选择
        toggleShapeSelection(shapeObject)  // 🔧 修复：从选择状态中移除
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
    this.data.konvaShapes.forEach((shape) => {
      this.updateShapeVisualState(shape)
    })
    
    // 🔧 新增：更新结果图形的视觉状态
    if (this.layer) {
      const resultShapes = this.layer.find('.result-shape')
      resultShapes.forEach((shape) => {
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
      keepRatio: false,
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
      rotateEnabled: true,
      boundBoxFunc: (oldBox, newBox) => {
        if (newBox.width < 5 || newBox.height < 5) {
          return oldBox
        }
        return newBox
      },
    })

    this.layer.add(this.transformer)
    this.layer.draw()
  }

  private selectWithTransformer(shape: Konva.Shape) {
    if (!this.transformer) return

    this.transformer.nodes([shape])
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

    // 自动选择新创建的结果图形
    this.selectWithTransformer(resultShape)

    this.layer.draw()
  }

  private clearAllSelections() {
    clearSelection()
    this.updateAllShapeVisualStates()
    
    if (this.transformer) {
      this.transformer.nodes([])
    }
    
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
      opType 
    })

    // 使用精确的布尔运算库
    const result = PrecisionBooleanUtils.performPrecisionBooleanOperation(shape1, shape2, opType)
    
    console.log('✅ 精确布尔运算完成:', result)
    
    return result
  }

  private konvaShapeToShapeObject(shape: Konva.Shape): ShapeObject {
    const baseProps = {
      id: shape.id(),
      x: shape.x(),
      y: shape.y(),
      selected: false,
    }

    if (shape instanceof Konva.Rect) {
      return {
        ...baseProps,
        type: 'rect' as const,
        width: shape.width(),
        height: shape.height(),
      }
    } else if (shape instanceof Konva.Circle) {
      return {
        ...baseProps,
        type: 'circle' as const,
        radius: shape.radius(),
      }
    } else if (shape instanceof Konva.Ellipse) {
      return {
        ...baseProps,
        type: 'ellipse' as const,
        radiusX: shape.radiusX(),
        radiusY: shape.radiusY(),
      }
    } else if (shape instanceof Konva.RegularPolygon) {
      // 将正多边形转换为多边形点数组
      const sides = (shape as any).sides()
      const radius = (shape as any).radius()
      const points: number[] = []
      
      for (let i = 0; i < sides; i++) {
        const angle = (2 * Math.PI * i) / sides - Math.PI / 2
        const x = shape.x() + radius * Math.cos(angle)
        const y = shape.y() + radius * Math.sin(angle)
        points.push(x, y)
      }
      
      return {
        ...baseProps,
        type: 'polygon' as const,
        points,
      }
    } else if (shape instanceof Konva.Path) {
      const clientRect = shape.getClientRect()
      return {
        ...baseProps,
        type: 'path' as const,
        width: clientRect.width,
        height: clientRect.height,
        pathData: shape.data(),
      }
    } else if (shape instanceof Konva.Line) {
      const points = shape.points()
      return {
        ...baseProps,
        type: 'line' as const,
        points,
      }
    }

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
      'union': '并集',
      'intersect': '交集',
      'subtract': '差集',
      'xor': '异或',
    }
    return names[opType] || opType
  }
}

export default BooleanOpsWorking
