import { tag, Component } from 'omi'

import cssString from '@/components/toolbar/Toolbar.css?raw'

interface ToolbarState {
  activeTool: string | null
}

// removed unused ToolChangeEvent interface to satisfy linter

@tag('toolbar-component')
export default class Toolbar extends Component<any> {
  static override css = cssString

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
      { tag: 'brush', node: <brush-tool></brush-tool> },
    ]

    return (
      <div class="toolbar-container">
        <div className="toolbar">
          <div className="toolbar-tools">
            {tools.map(t => (
              <div
                className={`tool-item ${this.state.activeTool === t.tag ? 'active' : ''}`}
                data-tool={t.tag}
              >
                {t.node}
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }
}
