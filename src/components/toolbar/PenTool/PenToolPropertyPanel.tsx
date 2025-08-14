/**
 * 组件: PenToolPropertyPanel
 * 说明: 钢笔工具的属性面板，负责工具设置和状态显示
 * 职责: UI控制面板、用户交互，不包含核心绘制逻辑
 */
import { tag, Component } from 'omi'

// 导入类型定义（与PenTool共享）
interface PathPoint {
  x: number
  y: number
  type: 'M' | 'L' | 'C'
  cp1?: { x: number; y: number }
  cp2?: { x: number; y: number }
  id: string
  handlesSymmetryMode?: 'full' | 'angle' | 'length' | 'independent'
}

interface CompletedPath {
  points: PathPoint[]
  closed: boolean
}

type ToolMode = 'create' | 'edit'

/** 属性面板组件的属性接口 */
interface PenToolPropertyPanelProps {
  // 状态属性
  mode: ToolMode
  pathPoints: PathPoint[]
  selectedPointIndex: number | null
  pathClosed: boolean
  isDrawing: boolean
  strokeWidth: number
  dashPreset: 'solid' | 'dashed' | 'dotted'
  completedPaths: CompletedPath[]
  handlesSymmetryMode: 'full' | 'angle' | 'length' | 'independent'
  // 操作回调
  onNewPath?: () => void
  onToggleMode?: () => void
  onDeleteSelectedNode?: () => void
  onTogglePointType?: (index: number) => void
  onCloseOpenPath?: () => void
  onClearPath?: () => void
  onStrokeWidthChange?: (width: number) => void
  onDashPresetChange?: (preset: 'solid' | 'dashed' | 'dotted') => void
  onHandlesSymmetryModeChange?: (mode: 'full' | 'angle' | 'length' | 'independent') => void
}

@tag('pen-tool-property-panel')
export default class PenToolPropertyPanel extends Component<PenToolPropertyPanelProps> {
  static override props = {
    mode: { type: String },
    pathPoints: { type: Array },
    selectedPointIndex: { type: Number },
    pathClosed: { type: Boolean },
    isDrawing: { type: Boolean },
    strokeWidth: { type: Number },
    dashPreset: { type: String },
    completedPaths: { type: Array },
    handlesSymmetryMode: { type: String },
  }

  static override css = `
    :host {
      display: block;
    }
    .property-panel {
      padding: 12px;
      background: #f9fafb;
      border-bottom: 1px solid #e5e7eb;
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .property-panel button {
      padding: 6px 12px;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      background: #ffffff;
      color: #374151;
      cursor: pointer;
      font-size: 14px;
      transition: all 0.2s ease;
    }
    .property-panel button:hover {
      background: #f3f4f6;
      border-color: #9ca3af;
    }
    .property-panel button.active {
      background: #2563eb;
      color: #ffffff;
      border-color: #2563eb;
    }
    .property-panel button:disabled {
      background: #f9fafb;
      color: #9ca3af;
      cursor: not-allowed;
      border-color: #e5e7eb;
    }
    .property-panel .separator {
      width: 1px;
      height: 24px;
      background: #e5e7eb;
      margin: 0 4px;
    }
    .property-panel .form-group {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .property-panel .form-group label {
      font-size: 12px;
      color: #6b7280;
    }
    .property-panel .form-group input,
    .property-panel .form-group select {
      padding: 4px 6px;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      font-size: 14px;
    }
    .property-panel .form-group input {
      width: 64px;
    }
    .property-panel .form-group select {
      padding: 6px 8px;
    }
    .status {
      margin-left: auto;
      color: #6b7280;
      font-size: 12px;
    }
  `

  private handleNewPath = () => {
    this.props.onNewPath?.()
  }

  private handleToggleMode = () => {
    this.props.onToggleMode?.()
  }

  private handleDeleteSelectedNode = () => {
    this.props.onDeleteSelectedNode?.()
  }

  private handleTogglePointType = () => {
    const selectedIndex = this.props.selectedPointIndex
    if (selectedIndex !== null) {
      this.props.onTogglePointType?.(selectedIndex)
    }
  }

  private handleCloseOpenPath = () => {
    this.props.onCloseOpenPath?.()
  }

  private handleClearPath = () => {
    this.props.onClearPath?.()
  }

  private handleStrokeWidthChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = Math.max(1, Math.min(24, Number(target.value) || 1))
    this.props.onStrokeWidthChange?.(value)
  }

  private handleDashPresetChange = (e: Event) => {
    const select = e.target as HTMLSelectElement
    const value = select.value as 'solid' | 'dashed' | 'dotted'
    this.props.onDashPresetChange?.(value)
  }

  private handleSymmetryModeChange = (e: Event) => {
    const select = e.target as HTMLSelectElement
    const value = select.value as 'full' | 'angle' | 'length' | 'independent'
    this.props.onHandlesSymmetryModeChange?.(value)
  }

  override render() {
    const {
      mode,
      pathPoints,
      selectedPointIndex,
      pathClosed,
      isDrawing,
      strokeWidth,
      dashPreset,
      completedPaths,
    } = this.props

    return (
      <div class="property-panel">
        {/* 模式控制 */}
        <button
          class={mode === 'create' && !isDrawing ? 'active' : ''}
          onclick={this.handleNewPath}
          title="新建路径 (Ctrl+N)"
        >
          新建路径
        </button>

        <button
          class={mode === 'edit' && !isDrawing ? 'active' : ''}
          onclick={this.handleToggleMode}
          disabled={pathPoints.length === 0 && completedPaths.length === 0}
          title="切换编辑/创建模式"
        >
          {mode === 'create' ? '编辑模式' : '创建模式'}
        </button>

        <div class="separator"></div>

        {/* 线条样式 */}
        <div class="form-group">
          <label>宽度</label>
          <input
            type="number"
            min="1"
            max="24"
            value={strokeWidth}
            oninput={this.handleStrokeWidthChange}
          />
        </div>

        <div class="form-group">
          <label>样式</label>
          <select value={dashPreset} onchange={this.handleDashPresetChange}>
            <option value="solid">实线</option>
            <option value="dashed">虚线</option>
            <option value="dotted">点线</option>
          </select>
        </div>

        <div class="separator"></div>

        {/* 控制柄对称模式 */}
        <div class="form-group">
          <label>控制柄对称</label>
          <select
            value={this.props.handlesSymmetryMode || 'full'}
            onchange={this.handleSymmetryModeChange}
            title="选择控制柄的对称行为"
          >
            <option value="full">完全对称</option>
            <option value="angle">角度对称</option>
            <option value="length">长度对称</option>
            <option value="independent">完全独立</option>
          </select>
        </div>

        <div class="separator"></div>

        {/* 编辑模式专用工具 */}
        {mode === 'edit' && !isDrawing && (
          <div style="display: flex; gap: 8px; align-items: center;">
            <button
              onclick={this.handleDeleteSelectedNode}
              disabled={selectedPointIndex === null}
              title="删除选中节点 (Delete)"
            >
              删除节点
            </button>

            <button
              onclick={this.handleTogglePointType}
              disabled={selectedPointIndex === null}
              title="切换节点类型"
            >
              {selectedPointIndex !== null && pathPoints[selectedPointIndex]?.type === 'C'
                ? '转为直线'
                : '转为曲线'}
            </button>

            <button
              onclick={this.handleCloseOpenPath}
              disabled={pathPoints.length < 3}
              title="开启/关闭路径"
            >
              {pathClosed ? '打开路径' : '关闭路径'}
            </button>

            <div class="separator"></div>
          </div>
        )}

        <button onclick={this.handleClearPath} title="清除所有点">
          清除
        </button>

        <div class="status">
          模式: {isDrawing ? '绘制中' : mode === 'create' ? '创建' : '编辑'} | 路径点:{' '}
          {pathPoints.length} |
          {selectedPointIndex !== null ? ` 选中: ${selectedPointIndex}` : ' 未选中'} |
          {pathClosed ? ' 已关闭' : ' 开放路径'}
        </div>
      </div>
    )
  }
}
