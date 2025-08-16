import { tag, Component, effect } from 'omi'

import cssString from './PropertyPanel.css?raw'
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

interface Shape {
  id: string | number
  type: string
  [key: string]: string | number | boolean | undefined
}

interface PropertyPanelState {
  selectedShape: Shape | null
  penState: {
    points: any[]
    completedPaths: any[]
    closed: boolean
    mode: 'create' | 'edit'
    selectedPointIndex: number | null
    isDrawing: boolean
    strokeWidth: number
    dashPreset: 'solid' | 'dashed' | 'dotted'
    handlesSymmetryMode: 'full' | 'angle' | 'length' | 'independent'
  } | null
}

@tag('property-panel')
export default class PropertyPanel extends Component {
  static css = cssString

  state: PropertyPanelState = {
    selectedShape: null,
    penState: null,
  }

  private disposePenEffect?: () => void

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
        dashPreset: penDashPreset.value,
        handlesSymmetryMode: penHandlesSymmetryMode.value,
      }
      this.update()
    })
  }

  override uninstall() {
    this.disposePenEffect?.()
  }

render() {
    const isPenActive = globalActiveTool.value === 'pen'
    return (
      <div class="property-panel">
        {/* 属性内容区域 */}
        <div class="panel-content">
          {isPenActive
            ? this.renderPenProperties()
            : this.state.selectedShape
            ? this.renderShapeProperties()
            : this.renderCanvasSettings()}
        </div>
      </div>
    )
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
