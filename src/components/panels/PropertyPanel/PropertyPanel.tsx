import { tag, Component } from 'omi'

import cssString from './PropertyPanel.css?raw'

import Path, { PathData } from '@/components/ShapeCanvas/Path/path'

interface PropertyPanelState {
  selectedShape: PathData | null
}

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

          {/* 图层面板（始终显示在下方） */}
          <div class="layers-section mt-2 pt-2">{this.renderLayerPanel()}</div>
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
  private renderLayerPanel() {
    // 模拟图层数据（替换为你的实际图层状态）
    const mockLayers = [
      { id: 'layer-1', name: '背景', visible: true, locked: false, opacity: 1, order: 0 },
      { id: 'layer-2', name: '文字', visible: true, locked: false, opacity: 0.8, order: 1 },
      { id: 'layer-3', name: '装饰', visible: false, locked: true, order: 2 },
    ]

    const activeId = 'layer-2' // 模拟当前激活图层

    return (
      <div>
        <div class="layers-header">
          <h3 class="layers-title">图层</h3>
          <button class="btn btn-small" onClick={() => console.log('新建图层')}>
            新建
          </button>
        </div>

        <ul class="layers-list">
          {mockLayers
            .sort((a, b) => b.order - a.order)
            .map(layer => (
              <li key={layer.id}>
                <div
                  class={`layer-item ${layer.id === activeId ? 'active' : ''}`}
                  onClick={() => console.log('激活图层', layer.id)}
                >
                  {/* 可见性 */}
                  <button
                    class="layer-toggle"
                    onClick={e => {
                      e.stopPropagation()
                      console.log('切换可见性', layer.id)
                    }}
                  >
                    {layer.visible ? '👁️' : '🚫'}
                  </button>

                  {/* 名称 */}
                  <span class="layer-name">{layer.name}</span>

                  {/* 锁定 */}
                  <button
                    class="layer-lock"
                    onClick={e => {
                      e.stopPropagation()
                      console.log('切换锁定', layer.id)
                    }}
                  >
                    {layer.locked ? '🔒' : '🔓'}
                  </button>

                  {/* 删除 */}
                  <button
                    class="layer-delete"
                    onClick={e => {
                      e.stopPropagation()
                      if (layer.id !== 'layer-1') {
                        console.log('删除图层', layer.id)
                      }
                    }}
                  >
                    🗑️
                  </button>
                </div>
              </li>
            ))}
        </ul>
      </div>
    )
  }
}
