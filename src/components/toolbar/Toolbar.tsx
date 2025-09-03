import { tag, Component } from 'omi'

import cssString from '@/components/toolbar/Toolbar.css?raw'

interface ToolbarState {
  activeTool: string | null
}

interface ToolChangeEvent {
  detail: {
    tool: string
  }
}

@tag('toolbar-component')
export default class Toolbar extends Component<Record<string, never>, ToolbarState> {
  static css = cssString

  state: ToolbarState = {
    activeTool: null,
  }

  override install() {
    document.addEventListener('tool-changed', this.handleToolChange)
  }

  override uninstall() {
    document.removeEventListener('tool-changed', this.handleToolChange)
  }

  handleToolChange = (e: ToolChangeEvent) => {
    this.setState({ activeTool: e.detail.tool })
  }

  override render() {
    return (
      <div class="toolbar-container">
        <div className="toolbar-title">🛠️ 工具</div>
        <div className="toolbar">
          <div className="toolbar-tools">
            <move-tool></move-tool>
            <pen-tool></pen-tool>
            <shapes-tool></shapes-tool>
            <text-tool></text-tool>
            <offset-tool></offset-tool>
            <brush-tool></brush-tool>
          </div>
        </div>
      </div>
    )
  }
}
