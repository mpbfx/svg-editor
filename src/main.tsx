import { render, define } from 'omi'

import '@/styles/index.css'
import App from '@/App'

// 定义组件
define('svg-editor-app', App)

// 渲染主应用
const mountNode = document.getElementById('app')
if (!mountNode) {
  throw new Error('Root element #app not found')
}
render(<svg-editor-app></svg-editor-app>, mountNode)
