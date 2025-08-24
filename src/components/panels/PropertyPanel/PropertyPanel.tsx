import { tag, Component, effect } from 'omi'

import cssString from './PropertyPanel.css?raw'

import group from '@/components/ShapeCanvas/Group/group'
import Path, { PathData } from '@/components/ShapeCanvas/Path/path'
import {
  penPathPoints,
  penCompletedPaths,
  penPathClosed,
  penMode,
  penSelectedPointIndex,
  penIsDrawing,
  penStrokeWidth,
  penDashPreset,
  penHandlesSymmetryMode,
  setPenStrokeWidth,
  setPenDashPreset,
  setPenHandlesSymmetryMode,
  penDeleteSelectedNode,
  penTogglePointType,
  penCloseOpenPath,
  penClearPath,
  penNewPath,
  penToggleMode,
  activeTool as globalActiveTool,
} from '@/store'
import { transformerSelectedShape } from '@/store/transformerState'

interface Shape {
  id: string | number
  type: string
  [key: string]: string | number | boolean | undefined
}

interface PropertyPanelState {
  selectedShape: Shape | PathData | null
  penState: {
    points: any[]
    completedPaths: any[]
    closed: boolean
    mode: 'create' | 'edit'
    selectedPointIndex: number | null
    isDrawing: boolean
    strokeWidth: number
    pathOffset: number
    dashPreset: 'solid' | 'dashed' | 'dotted'
    handlesSymmetryMode: 'full' | 'angle' | 'length' | 'independent'
  } | null
}

const mockLayers = [
  {
    attrs: {
      id: 'rectangle-1',
      x: 4.199999999999989,
      y: 2.942307692307679,
      data: 'M0 0 H60 V52 H0 Z',
      fill: '#add8e6',
      stroke: '#0000ff',
      strokeWidth: 3,
      strokeScaleEnabled: false,
      dash: [],
      scaleX: 2.8,
      scaleY: 1.9615384615384615,
      name: 'custom-path',
      locked: false,
      draggable: true,
      visible: true,
    },
    className: 'Path',
  },
  {
    attrs: {
      x: 276.8,
      y: 235.474364060622,
      draggable: true,
      name: 'group-item',
      id: 'group-1755451336603',
    },
    className: 'Group',
    children: [
      {
        attrs: {
          id: 'rectangle-1',
          x: 4.199999999999989,
          y: 2.942307692307679,
          data: 'M0 0 H60 V52 H0 Z',
          fill: '#add8e6',
          stroke: '#0000ff',
          strokeWidth: 3,
          strokeScaleEnabled: false,
          dash: [],
          scaleX: 2.8,
          scaleY: 1.9615384615384615,
          name: 'custom-path',
          locked: false,
          draggable: true,
          visible: true,
        },
        className: 'Path',
      },
      {
        attrs: {
          id: 'rectangle-1',
          x: 260.2,
          y: 10.94230769230768,
          data: 'M0 0 H60 V52 H0 Z',
          fill: '#add8e6',
          stroke: '#0000ff',
          strokeWidth: 3,
          strokeScaleEnabled: false,
          dash: [],
          scaleX: 2.05,
          scaleY: 1.7692307692307692,
          name: 'custom-path',
          locked: false,
          draggable: true,
          visible: true,
        },
        className: 'Path',
      },
      {
        attrs: {
          width: 386.27500000000003,
          height: 107.88461538461536,
          fill: 'black',
          opacity: 0,
          locked: false,
        },
        className: 'Rect',
      },
    ],
  },
]

@tag('property-panel')
export default class PropertyPanel extends Component<Record<string, never>, PropertyPanelState> {
  static css = cssString
  private disposePenEffect?: () => void
  private unsubscribeSelection?: () => void
  private unsubscribeData?: () => void
  state: PropertyPanelState = {
    selectedShape: null,
    penState: null,
  }

  override install() {
    // 通过 store 信号实时同步钢笔状态
    this.disposePenEffect = effect(() => {
      this.state.penState = {
        points: penPathPoints.value,
        completedPaths: penCompletedPaths.value,
        closed: penPathClosed.value,
        mode: penMode.value,
        selectedPointIndex: penSelectedPointIndex.value,
        isDrawing: penIsDrawing.value,
        strokeWidth: penStrokeWidth.value,
        pathOffset: 0, // 添加默认pathOffset值
        dashPreset: penDashPreset.value,
        handlesSymmetryMode: penHandlesSymmetryMode.value,
      }
      this.update()
    })

    // 初始化时读取一次
    this.setState({ selectedShape: this.normalizeData(Path.getSelectedData()) })

    // 订阅选中变化
    this.unsubscribeSelection = Path.onSelectionChange(data => {
      this.setState({ selectedShape: this.normalizeData(data) })
    })

    // 订阅数据变化（拖拽/变换/外部更新）
    this.unsubscribeData = Path.onDataChange(data => {
      this.setState({ selectedShape: this.normalizeData(data) })
    })
  }

  override uninstall() {
    this.disposePenEffect?.()
    this.unsubscribeSelection?.()
    this.unsubscribeSelection = undefined
    this.unsubscribeData?.()
    this.unsubscribeData = undefined
  }

  private normalizeData(data: PathData | null): PathData | null {
    if (!data) return null
    return {
      ...data,
      fill: typeof data.fill === 'string' ? data.fill : '#000000',
      stroke: typeof data.stroke === 'string' ? data.stroke : '#000000',
      strokeWidth: Number.isFinite(data.strokeWidth) ? data.strokeWidth : 1,
      opacity: Number.isFinite(data.opacity) ? data.opacity : 1,
      pathOffset: Number.isFinite(data.pathOffset) ? data.pathOffset : 0,
    }
  }

  private handleNumberInput =
    (
      key: keyof Pick<
        PathData,
        'x' | 'y' | 'width' | 'height' | 'rotation' | 'strokeWidth' | 'pathOffset'
      >
    ) =>
    (e: Event) => {
      const target = e.target as HTMLInputElement
      const value = Number(target.value)
      if (!this.state.selectedShape) return
      const next = { ...this.state.selectedShape, [key]: value }
      this.setState({ selectedShape: next })
      Path.updateSelectedData({ [key]: value } as Partial<PathData>)
    }

  private handleOpacityChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const percent = Number(target.value)
    const opacity = Math.max(0, Math.min(1, percent / 100))
    if (!this.state.selectedShape) return
    const next = { ...this.state.selectedShape, opacity }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ opacity })
  }

  private handleColorChange = (key: 'fill' | 'stroke') => (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = target.value
    if (!this.state.selectedShape) return
    const next = { ...this.state.selectedShape, [key]: value }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ [key]: value } as Partial<PathData>)
  }
  private handleGroup = () => {
    group.groupSelected(transformerSelectedShape.value)
  }
  private handleUnGroup = () => {
    group.ungroup(this.transformer.nodes())
  }

  private isLineShape(data: PathData | null): boolean {
    if (!data) return false
    // 检查 data.data 是否为字符串，如果是函数则调用它
    let dataValue: string
    if (typeof data.data === 'function') {
      dataValue = data.data() || ''
    } else {
      dataValue = data.data || ''
    }

    // 确保 dataValue 是字符串
    if (typeof dataValue !== 'string') {
      return false
    }

    const d = dataValue.replace(/\s+/g, ' ').trim().toUpperCase()
    return d === 'M0 0 L60 52' || d.startsWith('M0 0 L')
  }

  private getLineLength(data: PathData): number {
    // 基于原始线段 (60,52) 与当前缩放计算
    const dx = 60 * data.scaleX
    const dy = 52 * data.scaleY
    return Math.sqrt(dx * dx + dy * dy)
  }

  private setLineLength = (e: Event) => {
    const input = e.target as HTMLInputElement
    const newLength = Number(input.value)
    const current = this.state.selectedShape
    if (!current || !this.isLineShape(current) || !Number.isFinite(newLength) || newLength <= 0)
      return
    const currentLength = this.getLineLength(current)
    if (currentLength <= 0) return
    const factor = newLength / currentLength
    // 通过同时按比例修改 width 和 height 来达到线段等比缩放
    const newWidth = current.width * factor
    const newHeight = current.height * factor
    const next = { ...current, width: newWidth, height: newHeight }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ width: newWidth, height: newHeight })
  }

  private renderPenProperties() {
    const s = this.state.penState
    return (
      <div class="properties-container">
        <div class="property-group">
          <div class="group-title">钢笔工具</div>
          <div class="property-row">
            <button class="action-button" onclick={() => penNewPath()}>
              新建路径
            </button>
            <button class="action-button" onclick={() => penToggleMode()}>
              {s?.mode === 'create' ? '编辑模式' : '创建模式'}
            </button>
          </div>
        </div>

        <div class="property-group">
          <div class="group-title">线条样式</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">宽度</label>
              <input
                type="number"
                class="property-input"
                style="width: 90px;"
                min="1"
                max="24"
                value={s?.strokeWidth ?? 1}
                oninput={(e: Event) => setPenStrokeWidth((e.target as HTMLInputElement).value)}
              />
            </div>
            <div class="property-item">
              <label class="property-label">样式</label>
              <select
                class="property-input"
                value={s?.dashPreset ?? 'solid'}
                onchange={(e: Event) => setPenDashPreset((e.target as HTMLSelectElement).value)}
              >
                <option value="solid">实线</option>
                <option value="dashed">虚线</option>
                <option value="dotted">点线</option>
              </select>
            </div>
          </div>
        </div>

        <div class="property-group">
          <div class="group-title">控制柄</div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">对称模式</label>
              <select
                class="property-input"
                value={s?.handlesSymmetryMode ?? 'full'}
                onchange={(e: Event) =>
                  setPenHandlesSymmetryMode((e.target as HTMLSelectElement).value)
                }
              >
                <option value="full">完全对称</option>
                <option value="angle">角度对称</option>
                <option value="length">长度对称</option>
                <option value="independent">完全独立</option>
              </select>
            </div>
          </div>
        </div>

        <div class="property-group">
          <div class="group-title">编辑</div>
          <div class="property-row">
            <button
              class="action-button"
              onclick={() => penDeleteSelectedNode()}
              disabled={s?.selectedPointIndex == null}
            >
              删除节点
            </button>
            <button
              class="action-button"
              onclick={() => penTogglePointType()}
              disabled={s?.selectedPointIndex == null}
            >
              {s?.selectedPointIndex != null && s?.points?.[s.selectedPointIndex]?.type === 'C'
                ? '转为直线'
                : '转为曲线'}
            </button>
          </div>
          <div class="property-row">
            <button
              class="action-button"
              onclick={() => penCloseOpenPath()}
              disabled={(s?.points?.length || 0) < 3}
            >
              {s?.closed ? '打开路径' : '关闭路径'}
            </button>
            <button class="action-button" onclick={() => penClearPath()}>
              清除
            </button>
          </div>
        </div>
      </div>
    )
  }

  override render() {
    const isPenActive = globalActiveTool.value === 'pen'
    return (
      <div>
        <div class="property-panel border-l border-gray-200 bg-white w-80 flex flex-col h-full">
          <div class="flex-1 overflow-y-auto">
            {/* 图形属性 */}
            {/* <div class="properties-section border-b border-gray-100 pb-4">
              {this.state.selectedShape
                ? this.renderShapeProperties()
                : this.renderCanvasSettings()}
            </div> */}
            {/* 测试按钮 */}
            {this.renderTextButton()}
            {/* 图层面板（始终显示在下方） */}
            {/* <div class="layers-section mt-2 pt-2">
            <layer-panel
              layers={allElements.value}
              onLayerSelect={this.handleLayerSelect}
              onLayerToggleVisibility={this.handleLayerToggleVisibility}
              onLayerToggleLock={this.handleLayerToggleLock}
            /> */}
          </div>
        </div>

        <div class="property-panel">
          <div class="panel-content">
            {isPenActive
              ? this.renderPenProperties()
              : this.state.selectedShape
              ? this.renderShapeProperties()
              : this.renderCanvasSettings()}
          </div>
        </div>
      </div>
    )
  }

  private renderShapeProperties() {
    const data = this.state.selectedShape!
    const isLine = this.isLineShape(data)
    const opacityPercent = Math.round((data.opacity ?? 1) * 100)
    const fillColor = typeof data.fill === 'string' ? data.fill : '#000000'
    const strokeColor = typeof data.stroke === 'string' ? data.stroke : '#000000'
    return (
      <div class="properties-container">
        <div class="property-group">
          <div class="property-row">
            <button
              class="action-button"
              style={{ background: '#facc15', color: '#333', marginBottom: 8 }}
              onClick={() => {
                const closed = Path.closeOpenPath?.();
                if (closed) {
                  alert('已自动闭合为多边形！');
                } else {
                  alert('当前图形已闭合或无选中路径');
                }
              }}
            >
              自动闭合为多边形
            </button>
          </div>
          <div class="group-title">位置和大小</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">X</label>
              <input
                type="number"
                class="property-input"
                value={String(Number(data.x.toFixed?.(2) ?? data.x))}
                onInput={this.handleNumberInput('x')}
              />
            </div>
            <div class="property-item">
              <label class="property-label">Y</label>
              <input
                type="number"
                class="property-input"
                value={String(Number(Number(data.y).toFixed?.(2) ?? data.y))}
                onInput={this.handleNumberInput('y')}
              />
            </div>
          </div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">宽度</label>
              <input
                type="number"
                class="property-input"
                min="0"
                value={String(Math.max(0, Math.round(data.width)))}
                onInput={this.handleNumberInput('width')}
              />
            </div>
            <div class="property-item">
              <label class="property-label">高度</label>
              <input
                type="number"
                class="property-input"
                min="0"
                value={String(Math.max(0, Math.round(data.height)))}
                onInput={this.handleNumberInput('height')}
              />
            </div>
          </div>
          {isLine && (
            <div class="property-row">
              <div class="property-item full-width">
                <label class="property-label">长度</label>
                <input
                  type="number"
                  class="property-input"
                  min="0"
                  value={String(Math.round(this.getLineLength(data)))}
                  onInput={this.setLineLength}
                />
              </div>
            </div>
          )}
        </div>
        <div class="property-group">
          <div class="group-title">外观</div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">填充颜色</label>
              <div class="color-input-wrapper">
                <input
                  type="color"
                  class="color-input"
                  value={fillColor}
                  onInput={this.handleColorChange('fill')}
                />
                <input
                  type="text"
                  class="color-text"
                  value={fillColor}
                  onInput={this.handleColorChange('fill')}
                />
              </div>
            </div>
          </div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">边框颜色</label>
              <div class="color-input-wrapper">
                <input
                  type="color"
                  class="color-input"
                  value={strokeColor}
                  onInput={this.handleColorChange('stroke')}
                />
                <input
                  type="text"
                  class="color-text"
                  value={strokeColor}
                  onInput={this.handleColorChange('stroke')}
                />
              </div>
            </div>
          </div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">边框粗细</label>
              <input
                type="number"
                class="property-input"
                min="0"
                value={String(Math.max(0, Math.round(data.strokeWidth ?? 0)))}
                onInput={this.handleNumberInput('strokeWidth')}
              />
            </div>
            <div class="property-item">
              <label class="property-label">透明度</label>
              <input
                type="range"
                class="property-slider"
                min="0"
                max="100"
                value={String(opacityPercent)}
                onInput={this.handleOpacityChange}
              />
            </div>
          </div>
        </div>

        <div class="property-group">
          <div class="group-title">变换</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">旋转</label>
              <input
                type="number"
                class="property-input"
                value={String(Math.round(data.rotation ?? 0))}
                onInput={this.handleNumberInput('rotation')}
              />
            </div>
            <div class="property-item">
              <label class="property-label">缩放X</label>
              <input
                type="number"
                class="property-input"
                disabled
                value={String(Number(data.scaleX.toFixed?.(2) ?? data.scaleX))}
              />
            </div>
          </div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">缩放Y</label>
              <input
                type="number"
                class="property-input"
                disabled
                value={String(Number(data.scaleY.toFixed?.(2) ?? data.scaleY))}
              />
            </div>
          </div>
        </div>
      </div>
    )
  }

  private renderCanvasSettings() {
    return (
      <div class="properties-container">
        <div class="empty-state">
          <div class="empty-icon">📐</div>
          <div class="empty-text">选择一个对象以编辑其属性</div>
        </div>
      </div>
    )
  }
  private renderTextButton() {
    return (
      <div>
        <div class="layers-header">
          <h3 class="layers-title">测试按钮</h3>
        </div>
        <button onClick={() => this.fire('group-selected')}>组合为group</button>
        <button onClick={() => this.fire('ungroup')}>解组</button>
      </div>
    )
  }
}
