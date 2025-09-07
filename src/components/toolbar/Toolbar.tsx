import { tag, Component } from 'omi'

import cssString from '@/components/toolbar/Toolbar.css?raw'

@tag('toolbar-component')
export default class Toolbar extends Component {
  static css = cssString

  override render() {
    return (
      <div class="toolbar-container">
        <div className="toolbar">
          <div className="toolbar-tools">
            <move-tool></move-tool>
            <shapes-tool></shapes-tool>
            <pen-tool></pen-tool>
            <brush-tool></brush-tool>
            <text-tool></text-tool>
            <offset-tool></offset-tool>
          </div>
        </div>
      </div>
    )
  }
}
