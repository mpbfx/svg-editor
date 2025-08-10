import { render, define } from 'omi'

import '@/styles/index.css'
import App from '@/components/App'
import PropertyPanel from '@/components/panels/PropertyPanel'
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
define('property-panel', PropertyPanel)

// 渲染主应用
render(<svg-editor-app></svg-editor-app>, document.getElementById('app'))
