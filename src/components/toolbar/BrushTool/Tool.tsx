import { tag, Component, effect } from 'omi'

import cssString from './Brush.css?raw'

import { activeTool, setActiveTool } from '@/store/uiState'

type State = { isActive: boolean }

@tag('brush-tool')
export default class BrushTool extends Component<Record<string, never>, State> {
  static css = cssString

  private dispose?: () => void
  state: State = { isActive: false }

  override install() {
    // 跟随全局工具状态
    this.dispose = effect(() => {
      this.setState({ isActive: activeTool.value === 'brush' })
    })
  }
  override uninstall() {
    this.dispose?.()
  }

  private handleClick = () => {
    const willActive = !this.state.isActive
    // 设置全局工具（未激活->激活为 brush；再次点击回落到 select）
    setActiveTool(willActive ? 'brush' : 'select')

    // 通知其他模块（保持与现有生态兼容）
    document.dispatchEvent(
      new CustomEvent('tool-changed', {
        detail: { tool: willActive ? 'brush' : 'select' },
        bubbles: true,
      })
    )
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
          title="笔刷（点击切换，右键快速设置）"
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
