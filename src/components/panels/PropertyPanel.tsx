import { tag, Component } from 'omi'

import cssString from './PropertyPanel.css?raw'

interface Shape {
  id: string | number
  type: string
  [key: string]: string | number | boolean | undefined
}

interface PropertyPanelState {
  selectedShape: Shape | null
}

@tag('property-panel')
export default class PropertyPanel extends Component {
  static css = cssString

  state: PropertyPanelState = {
    selectedShape: null,
  }

  render() {
    return (
      <div class="property-panel">
        {/* 属性面板标题 */}
        <div class="panel-header">
          <h3 class="panel-title">属性</h3>
        </div>

        {/* 属性内容区域 */}
        <div class="panel-content">
          {this.state.selectedShape ? this.renderShapeProperties() : this.renderCanvasSettings()}
        </div>
      </div>
    )
  }

  private renderShapeProperties() {
    return (
      <div class="properties-container">
        {/* 基础属性组 */}
        <div class="property-group">
          <div class="group-title">位置和大小</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">X</label>
              <input type="number" class="property-input" placeholder="0" />
            </div>
            <div class="property-item">
              <label class="property-label">Y</label>
              <input type="number" class="property-input" placeholder="0" />
            </div>
          </div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">宽度</label>
              <input type="number" class="property-input" placeholder="100" />
            </div>
            <div class="property-item">
              <label class="property-label">高度</label>
              <input type="number" class="property-input" placeholder="100" />
            </div>
          </div>
        </div>

        {/* 外观属性组 */}
        <div class="property-group">
          <div class="group-title">外观</div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">填充颜色</label>
              <div class="color-input-wrapper">
                <input type="color" class="color-input" value="#3b82f6" />
                <input type="text" class="color-text" value="#3b82f6" />
              </div>
            </div>
          </div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">边框颜色</label>
              <div class="color-input-wrapper">
                <input type="color" class="color-input" value="#000000" />
                <input type="text" class="color-text" value="#000000" />
              </div>
            </div>
          </div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">边框粗细</label>
              <input type="number" class="property-input" placeholder="1" min="0" />
            </div>
            <div class="property-item">
              <label class="property-label">透明度</label>
              <input type="range" class="property-slider" min="0" max="100" value="100" />
            </div>
          </div>
        </div>

        {/* 变换属性组 */}
        <div class="property-group">
          <div class="group-title">变换</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">旋转</label>
              <input type="number" class="property-input" placeholder="0" />
            </div>
            <div class="property-item">
              <label class="property-label">缩放</label>
              <input type="number" class="property-input" placeholder="100" />
            </div>
          </div>
        </div>

        {/* 操作按钮组 */}
        <div class="property-group">
          <div class="group-title">操作</div>
          <div class="button-grid">
            <button class="action-button">复制</button>
            <button class="action-button">删除</button>
            <button class="action-button">置顶</button>
            <button class="action-button">置底</button>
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

        {/* 画布设置 */}
        <div class="property-group">
          <div class="group-title">画布设置</div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">背景颜色</label>
              <div class="color-input-wrapper">
                <input type="color" class="color-input" value="#ffffff" />
                <input type="text" class="color-text" value="#ffffff" />
              </div>
            </div>
          </div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="toggle-label">
                <input type="checkbox" class="toggle-input" checked />
                <span class="toggle-slider"></span>
                显示网格
              </label>
            </div>
          </div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="toggle-label">
                <input type="checkbox" class="toggle-input" checked />
                <span class="toggle-slider"></span>
                显示标尺
              </label>
            </div>
          </div>
        </div>

        {/* 默认工具设置 */}
        <div class="property-group">
          <div class="group-title">默认设置</div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">默认填充色</label>
              <div class="color-input-wrapper">
                <input type="color" class="color-input" value="#3b82f6" />
                <input type="text" class="color-text" value="#3b82f6" />
              </div>
            </div>
          </div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">默认边框粗细</label>
              <input type="number" class="property-input" placeholder="2" />
            </div>
          </div>
        </div>
      </div>
    )
  }
}
