// 示例：Canvas组件中集成布尔运算功能
import Konva from 'konva'
import { tag, Component } from 'omi'

import { selectedShapes, toggleShapeSelection, clearSelection } from '@/store'
import { ShapeObject } from '@/types'

@tag('canvas-boolean-integration')
export default class CanvasBooleanIntegration extends Component {
  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null

  override installed() {
    this.initCanvas()
    this.createTestShapes()
  }

  initCanvas() {
    const container = document.createElement('div')
    container.style.width = '800px'
    container.style.height = '600px'
    container.style.border = '1px solid #ccc'
    this.shadowRoot?.appendChild(container)

    this.stage = new Konva.Stage({
      container,
      width: 800,
      height: 600,
    })

    this.layer = new Konva.Layer()
    this.stage.add(this.layer)

    // 监听点击事件来选择图形
    this.bindSelectionEvents()
  }

  createTestShapes() {
    if (!this.layer) return

    // 创建测试矩形
    const rect = new Konva.Rect({
      id: 'test-rect-1',
      x: 100,
      y: 100,
      width: 100,
      height: 80,
      fill: 'rgba(59, 130, 246, 0.5)',
      stroke: '#3B82F6',
      strokeWidth: 2,
      name: 'shape',
    })

    // 创建测试圆形
    const circle = new Konva.Circle({
      id: 'test-circle-1',
      x: 200,
      y: 140,
      radius: 50,
      fill: 'rgba(239, 68, 68, 0.5)',
      stroke: '#EF4444',
      strokeWidth: 2,
      name: 'shape',
    })

    this.layer.add(rect, circle)
    this.layer.draw()
  }

  bindSelectionEvents() {
    if (!this.stage) return

    this.stage.on('click', e => {
      const target = e.target as Konva.Shape

      if (target.hasName('shape')) {
        // 方式A: 使用状态管理进行选择
        const shapeObject = this.konvaShapeToShapeObject(target)
        toggleShapeSelection(shapeObject)

        // 更新视觉状态
        this.updateShapeVisual(target)

        console.log('选择状态:', {
          selectedCount: selectedShapes.value.length,
          selectedShapes: selectedShapes.value,
        })
      } else {
        // 点击空白处清除选择
        clearSelection()
        this.updateAllShapeVisuals()
      }
    })
  }

  // 将Konva图形转换为ShapeObject
  konvaShapeToShapeObject(shape: Konva.Shape): ShapeObject {
    if (shape instanceof Konva.Rect) {
      return {
        id: shape.id(),
        type: 'rect',
        x: shape.x(),
        y: shape.y(),
        width: shape.width(),
        height: shape.height(),
        selected: false,
      }
    } else if (shape instanceof Konva.Circle) {
      return {
        id: shape.id(),
        type: 'circle',
        x: shape.x(),
        y: shape.y(),
        radius: shape.radius(),
        selected: false,
      }
    }

    throw new Error(`不支持的图形类型: ${shape.getClassName()}`)
  }

  // 更新单个图形的视觉状态
  updateShapeVisual(shape: Konva.Shape) {
    const isSelected = selectedShapes.value.some(s => s.id === shape.id())

    if (isSelected) {
      shape.stroke('#FFD700') // 金色边框表示选中
      shape.strokeWidth(4)
    } else {
      // 恢复原色
      const originalColor = shape.id().includes('rect') ? '#3B82F6' : '#EF4444'
      shape.stroke(originalColor)
      shape.strokeWidth(2)
    }

    this.layer?.draw()
  }

  // 更新所有图形的视觉状态
  updateAllShapeVisuals() {
    if (!this.layer) return

    this.layer.find('.shape').forEach(shape => {
      this.updateShapeVisual(shape as Konva.Shape)
    })
  }

  // 手动触发布尔运算（可以被Panel调用）
  triggerBooleanOperation = async (opType: 'union' | 'intersect' | 'subtract' | 'xor') => {
    const shapes = selectedShapes.value

    if (shapes.length !== 2) {
      console.warn('需要选择两个图形')
      return
    }

    console.log(`执行${opType}运算:`, shapes)

    // 这里可以调用实际的布尔运算逻辑
    // 例如使用 PrecisionBooleanUtils.performPrecisionBooleanOperation

    // 创建结果图形的示例
    this.createResultShape({
      id: `result-${Date.now()}`,
      type: 'path',
      pathData: 'M 300 200 L 400 200 L 400 300 L 300 300 Z', // 示例路径
      x: 300,
      y: 200,
    })
  }

  // 创建结果图形
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createResultShape(resultData: any) {
    if (!this.layer) return

    const resultShape = new Konva.Path({
      id: resultData.id,
      data: resultData.pathData,
      fill: 'rgba(34, 197, 94, 0.5)',
      stroke: '#22C55E',
      strokeWidth: 3,
      name: 'result-shape',
    })

    this.layer.add(resultShape)
    this.layer.draw()

    console.log('创建结果图形:', resultData)
  }

  override render() {
    return (
      <div>
        <h3>Canvas 布尔运算集成示例</h3>
        <p>选中图形数量: {selectedShapes.value.length}</p>

        <div>
          <button
            disabled={selectedShapes.value.length !== 2}
            onClick={() => this.triggerBooleanOperation('union')}
          >
            执行并集
          </button>
          <button onClick={() => clearSelection()}>清除选择</button>
        </div>

        <div>点击图形进行选择，选中图形会显示金色边框</div>
        {/* Canvas容器会在installed()中动态创建 */}
      </div>
    )
  }
}
