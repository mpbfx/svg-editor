// src/components/ShapeCanvas/shapes/Rectangle/RectangleTool.tsx
import { tag, WeElement } from 'omi'

import { rectState } from './Rectangle'

import { currentTool } from '@/stores/shapeStore'

@tag('rectangle-tool')
export default class RectangleTool extends WeElement {
  static css = `
    .tool-btn {
      display: block;
      width: 100%;
      padding: 8px 12px;
      margin-bottom: 8px;
      background: #4f46e5;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
    }
    .color-picker {
      margin-top: 12px;
    }
    .color-label {
      display: block;
      margin-bottom: 4px;
      font-size: 14px;
    }
    .color-input {
      width: 100%;
      height: 32px;
      padding: 0;
      border: 1px solid #d1d5db;
      border-radius: 4px;
      cursor: pointer;
      margin-bottom: 12px;
    }
    .control-panel {
      margin-top: 20px;
      padding: 15px;
      background: #f9fafb;
      border-radius: 8px;
    }
    .control-group {
      margin-bottom: 10px;
    }
    .control-label {
      display: block;
      margin-bottom: 5px;
      font-size: 14px;
      color: #333;
    }
    .control-input {
      width: 100%;
      padding: 8px;
      border: 1px solid #ddd;
      border-radius: 4px;
      box-sizing: border-box;
    }
  `

  handleCreateRect = () => {
    currentTool.value = 'rect'
  }

  handleFillColorChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    rectState.value = {
      ...rectState.value,
      fill: target.value,
    }
  }

  handleStrokeColorChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    rectState.value = {
      ...rectState.value,
      stroke: target.value,
    }
  }

  handleInputChange = (property: keyof typeof rectState.value, e: Event) => {
    const target = e.target as HTMLInputElement
    const value = parseFloat(target.value) || 0

    rectState.value = {
      ...rectState.value,
      [property]: value,
    }
  }

  render() {
    return (
      <div>
        <h3>矩形工具</h3>
        <button class="tool-btn" onClick={this.handleCreateRect}>
          创建矩形
        </button>

        <div class="color-picker">
          <label class="color-label">填充颜色:</label>
          <input
            type="color"
            class="color-input"
            value={rectState.value.fill === 'transparent' ? '#ffffff' : rectState.value.fill}
            onInput={this.handleFillColorChange}
          />
          <label class="color-label">边框颜色:</label>
          <input
            type="color"
            class="color-input"
            value={rectState.value.stroke}
            onInput={this.handleStrokeColorChange}
          />
        </div>

        <div class="control-panel">
          <p>点击按钮后，在画布上拖拽绘制矩形</p>
          <h4>矩形属性</h4>
          <div class="control-group">
            <label class="control-label">X 位置:</label>
            <input
              type="number"
              class="control-input"
              value={rectState.value.x.toFixed(1)}
              onInput={e => this.handleInputChange('x', e)}
            />
          </div>
          <div class="control-group">
            <label class="control-label">Y 位置:</label>
            <input
              type="number"
              class="control-input"
              value={rectState.value.y.toFixed(1)}
              onInput={e => this.handleInputChange('y', e)}
            />
          </div>
          <div class="control-group">
            <label class="control-label">宽度:</label>
            <input
              type="number"
              class="control-input"
              value={rectState.value.width.toFixed(1)}
              onInput={e => this.handleInputChange('width', e)}
            />
          </div>
          <div class="control-group">
            <label class="control-label">高度:</label>
            <input
              type="number"
              class="control-input"
              value={rectState.value.height.toFixed(1)}
              onInput={e => this.handleInputChange('height', e)}
            />
          </div>
          <div class="control-group">
            <label class="control-label">旋转角度:</label>
            <input
              type="number"
              class="control-input"
              value={rectState.value.rotation.toFixed(1)}
              onInput={e => this.handleInputChange('rotation', e)}
            />
          </div>
        </div>
      </div>
    )
  }
}
