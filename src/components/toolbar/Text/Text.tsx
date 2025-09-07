import { tag, Component } from 'omi'

import cssString from '@/components/toolbar/Text/Text.css?raw'
import { toolbarState, LocalToolType } from '@/components/toolbar/ToolbarState'

interface TextState {
  isActive: boolean
}

@tag('text-tool')
export default class Text extends Component<Record<string, never>, TextState> {
  static css = cssString
  private unsubscribe?: () => void

  state: TextState = { isActive: false }

  override install() {
    // 初始同步
    const active = toolbarState.getActiveTool?.()
    this.setState({ isActive: active === 'text' })

    this.unsubscribe = toolbarState.subscribe((activeTool: LocalToolType) => {
      this.setState({ isActive: activeTool === 'text' })
    })
  }

  override uninstall() {
    this.unsubscribe?.()
  }

  handleClick = () => {
    const newTool = this.state.isActive ? null : 'text'
    toolbarState.setActiveTool(newTool as LocalToolType)

    const event = new CustomEvent('tool-changed', {
      detail: { tool: newTool },
      bubbles: true,
    })
    document.dispatchEvent(event)
  }

  override render() {
    const { isActive } = this.state

    return (
      <div className="text-tool-container">
        <button
          className={`text-tool ${isActive ? 'active' : ''}`}
          onClick={this.handleClick}
          aria-pressed={isActive ? 'true' : 'false'}
          aria-label="文本工具"
          title="文本工具 (Text)"
        >
          <svg className="icon" viewBox="0 0 117 117" xmlns="http://www.w3.org/2000/svg">
            {/* “T” 的边框式图标，简洁清晰 */}
            <path
              d="M9.75 9.75H107.25V107.25H9.75V9.75ZM19.5 19.5V97.5H97.5V19.5H19.5ZM53.625 41.4375H29.25V31.6875H87.75V41.4375H63.375V87.75H53.625V41.4375Z"
              fill="currentColor"
              fillOpacity="0.95"
            />
          </svg>
        </button>
      </div>
    )
  }
}
