import { render, define } from 'omi'

import '@/styles/index.css'
import PenTool from './components/Toolbar/PenTool/Pen/index.tsx'

import App from '@/components/App.tsx'
import BooleanOpsPanel from '@/components/panels/BooleanOpsPanel/BooleanOpsPanel.tsx'
import ImportExportPanel from '@/components/panels/ImportExportPanel/ImportExportPanel.tsx'
import PropertyPanel from '@/components/panels/PropertyPanel/PropertyPanel.tsx'
import PerfPanel from '@/components/PerfPanel.tsx'
import MoveTool from '@/components/Toolbar/MoveTool/MoveTool.tsx'
import OffsetTool from '@/components/Toolbar/OffsetTool/OffsetTool.tsx'
import Shapes from '@/components/Toolbar/Shapes/Shapes.tsx'
import Text from '@/components/Toolbar/Text/Text.tsx'
import Toolbar from '@/components/Toolbar/Toolbar.tsx'

// 定义组件 - 添加重复定义检查
if (!customElements.get('svg-editor-app')) {
  define('svg-editor-app', App as any)
}
if (!customElements.get('move-tool')) {
  define('move-tool', MoveTool as any)
}
if (!customElements.get('pen-tool')) {
  define('pen-tool', PenTool as any)
}
if (!customElements.get('shapes-tool')) {
  define('shapes-tool', Shapes as any)
}
if (!customElements.get('text-tool')) {
  define('text-tool', Text)
}
if (!customElements.get('offset-tool')) {
  define('offset-tool', OffsetTool)
}
if (!customElements.get('toolbar-component')) {
  define('toolbar-component', Toolbar as any)
}
if (!customElements.get('property-panel')) {
  define('property-panel', PropertyPanel as any)
}
if (!customElements.get('import-export-panel')) {
  define('import-export-panel', ImportExportPanel as any)
}
if (!customElements.get('boolean-ops-panel')) {
  define('boolean-ops-panel', BooleanOpsPanel as any)
}
if (!customElements.get('perf-panel')) {
  define('perf-panel', PerfPanel as any)
}
// 渲染主应用
render(<svg-editor-app></svg-editor-app>, document.getElementById('app')!)
