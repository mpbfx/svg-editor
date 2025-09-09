import { tag, Component } from 'omi'

import cssString from './Brush.css?raw'

import { toolbarState, LocalToolType } from '@/components/toolbar/ToolbarState'

type State = { isActive: boolean }

@tag('brush-tool')
export default class BrushTool extends Component<Record<string, never>, State> {
  static css = cssString

  private unsubscribe?: () => void
  state: State = { isActive: false }

  override install() {
    // Subscribe to the local toolbar state
    this.unsubscribe = toolbarState.subscribe((activeTool: LocalToolType) => {
      this.setState({ isActive: activeTool === 'brush' })
    })
    // Set initial state
    this.setState({ isActive: toolbarState.getActiveTool() === 'brush' })
  }

  override uninstall() {
    this.unsubscribe?.()
  }

  private handleClick = () => {
    const newTool = this.state.isActive ? null : 'brush'
    toolbarState.setActiveTool(newTool as LocalToolType)
  }

  // 右键“快速设置”（示例改粗细）
  private openQuickPanel = (e: MouseEvent) => {
    e.preventDefault()
    document.dispatchEvent(new CustomEvent('brush-config-changed', { detail: { width: 6 } }))
  }

  override render() {
    const { isActive } = this.state
    return (
      <div className="brush-tool-container">
        <button
          className={`brush-tool ${isActive ? 'active' : ''}`}
          onClick={this.handleClick}
          onContextmenu={this.openQuickPanel}
          title="笔刷"
          role="button"
          aria-pressed={isActive ? 'true' : 'false'}
          aria-label="笔刷工具"
        >
          {/* 更醒目、实心 + 轻描的画笔图标（仅图标、无文字） */}
          <svg
            className="icon"
            viewBox="0 0 129 129"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* 笔头主体（实心） */}
            <path
              d="M85.5 14.5c4.6-4.6 12-4.6 16.6 0l12.4 12.4c4.6 4.6 4.6 12 0 16.6l-36 36c-2.5 2.5-5.6 4.3-9 5.2l-18.2 5.3 5.3-18.2c0.9-3.4 2.7-6.5 5.2-9l36-36Z"
              fill="currentColor"
              fillOpacity="0.95"
            />
            {/* 轻微涂抹（描边，和主体形成对比） */}
            <path
              d="M18 111c14.8 0 24.5-9.7 24.5-24.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              strokeLinecap="round"
            />
          </svg>
        </button>

        {/* 引擎保持挂载（内部根据 tool-changed 自行启停） */}
        <brush-engine></brush-engine>
      </div>
    )
  }
}
