import { tag, Component } from 'omi'

import cssString from '@/components/toolbar/PenTool/PenTool.css?raw'
import { toolbarState, LocalToolType } from '@/components/toolbar/ToolbarState'

interface PenToolState {
  isActive: boolean
}

@tag('pen-tool')
export default class PenTool extends Component<Record<string, never>, PenToolState> {
  static css = cssString
  private unsubscribe?: () => void

  state: PenToolState = {
    isActive: false,
  }

  override install() {
    // 同步外部工具激活态
    const activeTool = toolbarState.getActiveTool?.()
    this.setState({ isActive: activeTool === 'pen' })

    this.unsubscribe = toolbarState.subscribe((activeTool: LocalToolType) => {
      this.setState({ isActive: activeTool === 'pen' })
    })
  }

  override uninstall() {
    this.unsubscribe?.()
  }

  handleClick = () => {
    const newTool = this.state.isActive ? null : 'pen'
    toolbarState.setActiveTool(newTool as LocalToolType)

    // 广播工具切换事件（与现有体系兼容）
    const event = new CustomEvent('tool-changed', {
      detail: { tool: newTool },
      bubbles: true,
    })
    document.dispatchEvent(event)
  }

  override render() {
    const { isActive } = this.state
    return (
      <button
        className={`pen-tool ${isActive ? 'active' : ''}`}
        onClick={this.handleClick}
        aria-pressed={isActive ? 'true' : 'false'}
        aria-label="钢笔工具"
        title="钢笔工具 (Pen)"
      >
        <svg className="icon" viewBox="0 0 117 117" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M74.3129 11.7868L66.7224 25.6406C61.9774 34.3008 54.2577 40.9505 44.9903 44.3605L27.6026 50.7584L24.2536 78.3109L49.9652 52.5993L56.3881 59.0222L30.6774 84.7329L58.2185 81.3836L64.6569 63.7438C67.9923 54.6058 74.4773 46.9568 82.9466 42.1714L96.8079 34.3395L101.276 42.2478L87.415 50.0797C80.8277 53.8016 75.7838 59.7508 73.1896 66.8582L64.8422 89.7283L12.9485 96.0392L19.2555 44.151L41.8536 35.8359C49.0616 33.1837 55.0658 28.0117 58.7564 21.276L66.3469 7.4222L74.3129 11.7868Z"
            fill="currentColor"
            fillOpacity="0.95"
          />
        </svg>
      </button>
    )
  }
}
