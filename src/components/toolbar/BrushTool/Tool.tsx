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
    // Follow the global tool state
    this.dispose = effect(() => {
      this.setState({ isActive: activeTool.value === 'brush' })
    })
  }
  override uninstall() {
    this.dispose?.()
  }

  private handleClick = () => {
    const willActive = !this.state.isActive
    // Set the global tool
    setActiveTool(willActive ? 'brush' : 'select') // Use 'select' as a default when deactivating
    // The 'tool-changed' event is likely still needed for other parts of the app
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
        <div
          className={`brush-tool ${isActive ? 'active' : ''}`}
          onClick={this.handleClick}
          onContextmenu={this.openQuickPanel}
          title="笔刷（点击切换，右键快速设置）"
          role="button"
          aria-pressed={isActive ? 'true' : 'false'}
        >
          {/* 图标和文案结构与 Text 按钮一致 */}
          <svg
            className="icon"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M14.6 3.4a2.6 2.6 0 0 1 3.7 0l2.4 2.4a2.6 2.6 0 0 1 0 3.7l-7.2 7.2c-.5.5-1.2.9-1.9 1.1l-3.1.9.9-3.1c.2-.7.6-1.4 1.1-1.9l7.2-7.2Z"
              fill="currentColor"
              fillOpacity="0.95"
            />
            {/* 轻微涂抹（描边） */}
            <path
              d="M4 20c2.8 0 4.6-1.8 4.6-4.6"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span>笔刷</span>
          <span className="placeholder"></span>
        </div>

        {/* 无 UI 的引擎保持挂载（它自己根据 tool-changed 启停） */}
        <brush-engine></brush-engine>
      </div>
    )
  }
}
