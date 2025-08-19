import { tag, Component } from 'omi'

import './LayerPanel'
import cssString from './PropertyPanel.css?raw'

import group from '@/components/ShapeCanvas/Group/group'
import Path, { PathData } from '@/components/ShapeCanvas/Path/path'
import { allElements } from '@/store/shapesState'
import { transformerSelectedShape } from '@/store/transformerState'

interface PropertyPanelState {
  selectedShape: PathData | null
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
  private unsubscribeSelection?: () => void
  private unsubscribeData?: () => void
  state: PropertyPanelState = {
    selectedShape: null,
  }
  override install() {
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
    }
  }

  private handleNumberInput =
    (key: keyof Pick<PathData, 'x' | 'y' | 'width' | 'height' | 'rotation' | 'strokeWidth'>) =>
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
    const d = (data.data || '').replace(/\s+/g, ' ').trim().toUpperCase()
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

  override render() {
    return (
      <div class="property-panel border-l border-gray-200 bg-white w-80 flex flex-col h-full">
        <div class="flex-1 overflow-y-auto">
          {/* 图形属性 */}
          <div class="properties-section border-b border-gray-100 pb-4">
            {this.state.selectedShape ? this.renderShapeProperties() : this.renderCanvasSettings()}
          </div>
          {/* 测试按钮 */}
          {this.renderTextButton()}
          {/* 图层面板（始终显示在下方） */}
          <div class="layers-section mt-2 pt-2">
            <layer-panel
              layers={allElements.value}
              onLayerSelect={this.handleLayerSelect}
              onLayerToggleVisibility={this.handleLayerToggleVisibility}
              onLayerToggleLock={this.handleLayerToggleLock}
            />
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
