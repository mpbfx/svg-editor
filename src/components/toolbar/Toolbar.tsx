import { tag, Component } from 'omi'

import cssString from '@/components/toolbar/Toolbar.css?raw'
import { toolbarState, LocalToolType } from '@/components/toolbar/ToolbarState'

interface ToolbarState {
  activeTool: LocalToolType | null
}

@tag('toolbar-component')
export default class Toolbar extends Component<any> {
  static css = cssString
  state: ToolbarState = { activeTool: null }
  private unsubscribe?: () => void

  override install() {
    // ✅ 以 store 为单一真相源
    this.state.activeTool = toolbarState.getActiveTool?.() ?? null
    this.unsubscribe = toolbarState.subscribe((active: LocalToolType | null) => {
      this.setState({ activeTool: active ?? null })
    })

    // 仍兼容自定义事件（来自老代码）
    document.addEventListener('tool-changed', this.handleToolChange as any)
  }

  override uninstall() {
    this.unsubscribe?.()
    document.removeEventListener('tool-changed', this.handleToolChange as any)
  }

  handleToolChange = (e: CustomEvent) => {
    // ✅ 不再忽略 null/空字符串
    const tool = (e?.detail?.tool ?? null) as LocalToolType | null
    this.setState({ activeTool: tool })
  }

  override render() {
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
