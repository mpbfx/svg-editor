import { Component } from 'omi'

import { StatusBar } from '@/components/examples/StatusBar'
import { ZoomEffect } from '@/components/examples/ZoomEffect'
import { initializeStore } from '@/store'

class App extends Component {
  override install() {
    // 初始化全局状态管理
    initializeStore()
  }

  override render() {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="container mx-auto px-4 py-8">
          <header className="text-center mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">SVG编辑器</h1>
            <p className="text-gray-600">基于 Omi 的在线SVG编辑器</p>
          </header>

          <main className="bg-white rounded-lg shadow-md p-6">
            <div className="mb-6">
              <h2 className="text-xl font-semibold text-gray-800 mb-4">状态管理验证</h2>
              <p className="text-gray-600 mb-4">以下是状态管理功能的演示：</p>

              {/* 状态栏组件示例 */}
              <div className="bg-gray-100 p-4 rounded-lg mb-4">
                <h3 className="text-lg font-medium text-gray-700 mb-2">缩放控制示例</h3>
                <StatusBar />
              </div>

              {/* 副作用处理组件 */}
              <ZoomEffect />

              <div className="bg-blue-50 p-4 rounded-lg">
                <h3 className="text-lg font-medium text-blue-700 mb-2">验证说明</h3>
                <ul className="text-blue-600 text-sm space-y-1">
                  <li>• 点击 +/- 按钮测试缩放功能</li>
                  <li>• 打开浏览器控制台查看副作用日志</li>
                  <li>• 刷新页面验证localStorage持久化</li>
                </ul>
              </div>
            </div>

            <div className="border-t pt-6">
              <p className="text-gray-600 text-center">项目脚手架已完成 ✅</p>
            </div>
          </main>
        </div>
      </div>
    )
  }
}

export default App
