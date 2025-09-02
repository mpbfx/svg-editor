import { tag, Component } from 'omi'

import cssString from '@/components/toolbar/Toolbar.css?raw'

interface ToolbarState {
  activeTool: string | null
}

// removed unused ToolChangeEvent interface to satisfy linter

@tag('toolbar-component')
export default class Toolbar extends Component<any> {
  static css = cssString

  state: ToolbarState = {
    activeTool: null,
  }

  override install() {
    document.addEventListener('tool-changed', this.handleToolChange as any)
  }

  override uninstall() {
    document.removeEventListener('tool-changed', this.handleToolChange as any)
  }

  handleToolChange = (e: any) => {
    const tool = e?.detail?.tool
    if (tool) {
      this.state.activeTool = tool
      this.update()
    }
  }

  override render() {
    const tools = [
      { tag: 'move', node: <move-tool></move-tool> },
      { tag: 'pen', node: <pen-tool></pen-tool> },
      { tag: 'shapes', node: <shapes-tool></shapes-tool> },
      { tag: 'text', node: <text-tool></text-tool> },
      { tag: 'offset', node: <offset-tool></offset-tool> },
    ]

    return (
      <div class="toolbar-container">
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
