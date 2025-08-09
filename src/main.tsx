import { render, define } from 'omi'

import '@/styles/index.css'
import App from '@/App'
import MoveTool from '@/components/toolbar/MoveTool/MoveTool'
import PenTool from '@/components/toolbar/PenTool/PenTool'
import Shapes from '@/components/toolbar/Shapes/Shapes'
import Text from '@/components/toolbar/Text/Text'
import Toolbar from '@/components/toolbar/Toolbar'

// 定义组件
define('svg-editor-app', App)
define('move-tool', MoveTool)
define('pen-tool', PenTool)
define('shapes-tool', Shapes)
define('text-tool', Text)
define('toolbar-component', Toolbar)

// 渲染主应用
const mountNode = document.getElementById('app')
if (!mountNode) {
  throw new Error('Root element #app not found')
}
render(<svg-editor-app></svg-editor-app>, mountNode)
