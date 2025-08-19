import { render, define } from 'omi'

import '@/styles/index.css'
import App from '@/components/App'
import BooleanOpsPanel from '@/components/panels/BooleanOpsPanel/BooleanOpsPanel'
import ImportExportPanel from '@/components/panels/ImportExportPanel/ImportExportPanel'
import PropertyPanel from '@/components/panels/PropertyPanel/PropertyPanel'
import MoveTool from '@/components/Toolbar/MoveTool/MoveTool'
import OffsetTool from '@/components/Toolbar/OffsetTool/OffsetTool'
import PenTool from '@/components/Toolbar/PenTool/Pen'
import Shapes from '@/components/Toolbar/Shapes/Shapes'
import Text from '@/components/Toolbar/Text/Text'
import Toolbar from '@/components/Toolbar/Toolbar'

// 定义组件 - 添加重复定义检查
if (!customElements.get('svg-editor-app')) {
  define('svg-editor-app', App)
}
if (!customElements.get('move-tool')) {
  define('move-tool', MoveTool)
}
if (!customElements.get('pen-tool')) {
  define('pen-tool', PenTool)
}
if (!customElements.get('shapes-tool')) {
  define('shapes-tool', Shapes)
}
if (!customElements.get('text-tool')) {
  define('text-tool', Text)
}
if (!customElements.get('offset-tool')) {
  define('offset-tool', OffsetTool)
}
if (!customElements.get('toolbar-component')) {
  define('toolbar-component', Toolbar)
}
if (!customElements.get('property-panel')) {
  define('property-panel', PropertyPanel)
}
if (!customElements.get('import-export-panel')) {
  define('import-export-panel', ImportExportPanel)
}
if (!customElements.get('boolean-ops-panel')) {
  define('boolean-ops-panel', BooleanOpsPanel)
}
// 渲染主应用
render(<svg-editor-app></svg-editor-app>, document.getElementById('app'))
