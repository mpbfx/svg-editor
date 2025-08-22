import { tag, Component } from 'omi'

import cssString from '@/components/Toolbar/Text/Text.css?raw'
import { toolbarState, LocalToolType } from '@/components/Toolbar/ToolbarState'

interface TextState {
  isActive: boolean
}

@tag('text-tool')
export default class Text extends Component<Record<string, never>, TextState> {
  // 局部作用域的 css
  static css = cssString

  private unsubscribe?: () => void

  state: TextState = {
    isActive: false,
  }

  override install() {
    this.unsubscribe = toolbarState.subscribe((activeTool: LocalToolType) => {
      this.setState({ isActive: activeTool === 'text' })
    })
  }

  override uninstall() {
    this.unsubscribe?.()
  }

  handleClick = () => {
    const newTool = this.state.isActive ? null : 'text'
    toolbarState.setActiveTool(newTool)

    // 触发工具变化事件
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
        <div className={`text-tool ${isActive ? 'active' : ''}`} onClick={this.handleClick}>
          <svg
            className="icon"
            viewBox="0 0 117 117"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M9.75 9.75L107.25 9.75L107.25 107.25L9.75 107.25L9.75 9.75ZM19.5 19.5L19.5 97.5L97.5 97.5L97.5 19.5L19.5 19.5ZM53.625 41.4375L29.25 41.4375V31.6875L87.75 31.6875V41.4375L63.375 41.4375L63.375 87.75L53.625 87.75L53.625 41.4375Z"
              fill="currentColor"
              fillOpacity="0.9"
            />
          </svg>
          <span>文本</span>
          <span className="placeholder"></span>
        </div>
      </div>
    )
  }
}
