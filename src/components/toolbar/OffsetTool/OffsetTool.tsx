import { tag, Component } from 'omi'

import Path from '../../ShapeCanvas/Path/path'

import cssString from '@/components/toolbar/OffsetTool/OffsetTool.css?raw'
import { toolbarState, LocalToolType } from '@/components/toolbar/ToolbarState'

interface OffsetToolState {
  isActive: boolean
  showControls: boolean
  selectedShape: any
  offsetValue: number
  hasPreview: boolean
}

@tag('offset-tool')
export default class OffsetTool extends Component<Record<string, never>, OffsetToolState> {
  static css = cssString

  private unsubscribe?: () => void
  private unsubscribeSelection?: () => void
  private unsubscribeData?: () => void

  state: OffsetToolState = {
    isActive: false,
    showControls: false,
    selectedShape: null,
    offsetValue: 0,
    hasPreview: false,
  }

  override install() {
    const currentTool = toolbarState.getActiveTool?.()
    this.setState({ isActive: currentTool === 'offset' })

    this.unsubscribe = toolbarState.subscribe((activeTool: LocalToolType) => {
      const isOffsetActive = activeTool === 'offset'
      this.setState({
        isActive: isOffsetActive,
        showControls: isOffsetActive ? this.state.showControls : false,
      })
    })

    this.unsubscribeSelection = Path.onSelectionChange(data => {
      this.setState({
        selectedShape: data,
        offsetValue: data?.pathOffset || 0,
        hasPreview: Path.hasOffsetPreview(),
      })
    })

    this.unsubscribeData = Path.onDataChange(data => {
      this.setState({
        selectedShape: data,
        offsetValue: data?.pathOffset || 0,
        hasPreview: Path.hasOffsetPreview(),
      })
    })

    document.addEventListener('click', this.handleDocumentClick)

    const selectedData = Path.getSelectedData()
    if (selectedData) {
      this.setState({
        selectedShape: selectedData,
        offsetValue: selectedData.pathOffset || 0,
        hasPreview: Path.hasOffsetPreview(),
      })
    }
  }

  override uninstall() {
    this.unsubscribe?.()
    this.unsubscribeSelection?.()
    this.unsubscribeData?.()
    document.removeEventListener('click', this.handleDocumentClick)
  }

  handleClick = async (e: Event) => {
    e.preventDefault()
    e.stopPropagation()

    if (!this.state.selectedShape) {
      alert('请先选中一个图形')
      return
    }

    let nextTool: LocalToolType = 'offset'

    if (!this.state.showControls) {
      const hasPreview = Path.hasOffsetPreview()
      const currentOffset = Path.getCurrentOffset()

      if (hasPreview) {
        this.setState({
          showControls: true,
          isActive: true,
          offsetValue: currentOffset,
          hasPreview: true,
        })
      } else {
        const success = await Path.updateSelectedData({ pathOffset: 10 })
        if (success) {
          this.setState({
            showControls: true,
            isActive: true,
            offsetValue: 10,
            hasPreview: true,
          })
        }
      }

      toolbarState.setActiveTool('offset')
      nextTool = 'offset'
    } else {
      this.setState({
        showControls: false,
        isActive: false,
      })
      toolbarState.setActiveTool(null)
      nextTool = null
    }

    const event = new CustomEvent('tool-changed', {
      detail: { tool: nextTool },
      bubbles: true,
    })
    document.dispatchEvent(event)
  }

  handleDocumentClick = (e: Event) => {
    const target = e.target as HTMLElement
    const offsetContainer = target.closest('.offset-tool-container')

    if (!offsetContainer && this.state.showControls) {
      this.setState({ showControls: false })
      if (this.state.isActive) {
        toolbarState.setActiveTool(null)
        const ev = new CustomEvent('tool-changed', { detail: { tool: null }, bubbles: true })
        document.dispatchEvent(ev)
      }
    }
  }

  handleSliderChange = (e: Event) => {
    const value = parseInt((e.target as HTMLInputElement).value)
    this.updateOffset(value)
  }

  handleInputChange = (e: Event) => {
    const value = parseInt((e.target as HTMLInputElement).value) || 0
    this.updateOffset(value)
  }

  handlePresetClick = (value: number) => {
    this.updateOffset(value)
  }

  updateOffset = async (value: number) => {
    this.setState({
      offsetValue: value,
      hasPreview: value !== 0,
    })

    if (this.state.selectedShape) {
      const success = await Path.updateSelectedData({ pathOffset: value })
      if (success) {
        this.setState({ hasPreview: Path.hasOffsetPreview() })
      }
    }
  }

  handleCommit = () => {
    if (!this.state.hasPreview) return

    const success = Path.commitOffset()
    if (success) {
      this.setState({
        hasPreview: false,
        offsetValue: 0,
        showControls: false,
        isActive: false,
      })
      toolbarState.setActiveTool(null)
      const ev = new CustomEvent('tool-changed', { detail: { tool: null }, bubbles: true })
      document.dispatchEvent(ev)
    }
  }

  handleCancel = () => {
    if (!this.state.hasPreview) return

    const success = Path.cancelOffset()
    if (success) {
      this.setState({
        hasPreview: false,
        offsetValue: 0,
        showControls: false,
        isActive: false,
      })
      toolbarState.setActiveTool(null)
      const ev = new CustomEvent('tool-changed', { detail: { tool: null }, bubbles: true })
      document.dispatchEvent(ev)
    }
  }

  override render() {
    const { isActive, showControls, selectedShape, offsetValue, hasPreview } = this.state
    const isDisabled = !selectedShape

    return (
      <div className="offset-tool-container">
        <div
          className={`offset-tool ${isActive ? 'active' : ''} ${isDisabled ? 'disabled' : ''}`}
          onClick={this.handleClick}
          title={isDisabled ? '请先选中一个图形' : '偏移工具'}
          aria-label="偏移工具"
          role="button"
        >
          {/* 更醒目的图标：实心内方块 + 外框 + 四向粗连线 & 菱形箭头 */}
          <svg className="icon" viewBox="0 0 129 129" xmlns="http://www.w3.org/2000/svg">
            {/* 外框（半透明描边，体现“原始轮廓”） */}
            <rect
              x="16"
              y="16"
              width="97"
              height="97"
              rx="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="12"
              opacity="0.45"
            />

            {/* 内块（实心高对比，体现“偏移后形状”） */}
            <rect
              x="40"
              y="40"
              width="49"
              height="49"
              rx="10"
              fill="currentColor"
              fillOpacity="0.95"
            />

            {/* 连线：从内块中心到四周，粗线条更醒目 */}
            <line
              x1="64.5"
              y1="40"
              x2="64.5"
              y2="26"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <line
              x1="64.5"
              y1="89"
              x2="64.5"
              y2="103"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <line
              x1="40"
              y1="64.5"
              x2="26"
              y2="64.5"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <line
              x1="89"
              y1="64.5"
              x2="103"
              y2="64.5"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
            />

            {/* 四向菱形箭头（填充实心，强调“向外/向内偏移”） */}
            <rect
              x="58.5"
              y="18"
              width="12"
              height="12"
              transform="rotate(45 64.5 24)"
              fill="currentColor"
            />
            <rect
              x="58.5"
              y="99"
              width="12"
              height="12"
              transform="rotate(45 64.5 105)"
              fill="currentColor"
            />
            <rect
              x="18"
              y="58.5"
              width="12"
              height="12"
              transform="rotate(45 24 64.5)"
              fill="currentColor"
            />
            <rect
              x="99"
              y="58.5"
              width="12"
              height="12"
              transform="rotate(45 105 64.5)"
              fill="currentColor"
            />
          </svg>
          {/* 仅图标，无文字 */}
        </div>

        {showControls && selectedShape && (
          <div className="offset-controls" onClick={(e: Event) => e.stopPropagation()}>
            <div className="offset-controls-row">
              <span className="offset-label">
                偏移量: {offsetValue}px
                {offsetValue > 0 ? ' 外扩' : offsetValue < 0 ? ' 内缩' : ''}
              </span>

              <input
                type="range"
                className="offset-slider"
                min="-50"
                max="100"
                step="1"
                value={offsetValue}
                onInput={this.handleSliderChange}
              />

              <input
                type="number"
                className="offset-input"
                min="-100"
                max="100"
                step="1"
                value={offsetValue}
                onInput={this.handleInputChange}
                placeholder="0"
              />
            </div>

            <div className="offset-buttons">
              <button
                className="offset-btn positive"
                onClick={() => this.handlePresetClick(10)}
                title="外扩10px"
              >
                +10
              </button>
              <button
                className="offset-btn negative"
                onClick={() => this.handlePresetClick(-5)}
                title="内缩5px"
              >
                -5
              </button>
              <button
                className="offset-btn"
                onClick={() => this.handlePresetClick(0)}
                title="重置偏移"
              >
                0
              </button>
            </div>

            {hasPreview && (
              <div className="offset-actions">
                <button
                  className="offset-action-btn commit"
                  onClick={this.handleCommit}
                  title="提交偏移：保留偏移后的图形"
                >
                  ✓ 提交
                </button>
                <button
                  className="offset-action-btn cancel"
                  onClick={this.handleCancel}
                  title="撤销偏移：保留原图形"
                >
                  ✗ 撤销
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }
}
