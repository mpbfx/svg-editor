import { render, define } from 'omi'

import '@/styles/index.css'
import App from '@/components/App'

// 定义组件 - 添加重复定义检查
if (!customElements.get('svg-editor-app')) {
  define('svg-editor-app', App)
}

// 渲染主应用
render(<svg-editor-app></svg-editor-app>, document.getElementById('app')!)
