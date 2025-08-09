// App.tsx
import Konva from 'konva'
import { Component } from 'omi'

import Path from './ShapeCanvas/Group03Path/path'

// 三角形定义（宽60，高52）
const TRIANGLE_SHAPE = {
  id: 'triangle-1',
  type: 'path',
  attrs: {
    d: 'M30 0 L60 52 L0 52 Z',
    fill: 'blue',
    stroke: 'darkblue',
    strokeWidth: 3,
    shadowColor: 'rgba(0,0,0,0.2)',
    shadowBlur: 4,
  },
}
// 矩形定义（宽60，高52）
const RECTANGLE_SHAPE = {
  id: 'rectangle-1',
  type: 'path',
  attrs: {
    d: 'M0 0 H60 V52 H0 Z', // 从 (0,0) 开始，向右60，向下52，向左60，闭合
    fill: 'blue',
    stroke: 'darkblue',
    strokeWidth: 3,
    shadowColor: 'rgba(0,0,0,0.2)',
    shadowBlur: 4,
  },
}
type AppState = Record<never, never>

class App extends Component<AppState> {
  stage: Konva.Stage | null = null
  layer: Konva.Layer | null = null
  transformer: Konva.Transformer | null = null

  override render() {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="container mx-auto px-4 py-8">
          <header className="text-center mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">SVG编辑器</h1>
            <p className="text-gray-600">基于 Omi 的在线SVG编辑器</p>
          </header>

          <main className="bg-white rounded-lg shadow-md p-6">
            <div className="flex gap-2 mb-4">
              <button
                onClick={() => {
                  if (!Path.startDrawing) {
                    return
                  }
                  Path.startDrawing(TRIANGLE_SHAPE)
                }}
                className="bg-red-500 text-white px-4 py-2 rounded hover:bg-red-600 transition"
              >
                画三角形（拖拽创建）
              </button>
              <button
                onClick={() => {
                  const data = Path.getSelectedData()
                  if (data) {
                    // 你可以弹窗、显示在页面上、发送给后端等
                    alert(JSON.stringify(data, null, 2))
                  } else {
                    alert('当前没有选中任何图形')
                  }
                }}
                className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600 transition"
              >
                获取选中图形数据
              </button>
              <button
                onClick={() => {
                  const success = Path.updateSelectedData({
                    rotation: 45,
                  })
                  if (!success) alert('请先选中一个图形')
                }}
                className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 transition"
              >
                使图形旋转角度为 45°
              </button>
            </div>

            <div
              id="container"
              ref={el => {
                // console.log('🔴 ref 回调被触发，el:', el)
                if (el && !this.stage) {
                  // 初始化 Konva
                  this.stage = new Konva.Stage({
                    container: el,
                    width: 1000,
                    height: 500,
                  })

                  this.layer = new Konva.Layer()
                  this.stage.add(this.layer)

                  this.transformer = new Konva.Transformer()
                  this.layer.add(this.transformer)

                  // ✅ 初始化 Path 模块，传入 stage
                  Path.setup(this.layer, this.transformer, this.stage)

                  this.layer.draw()
                  // console.log('✅ Konva 初始化完成')
                }
              }}
              className="w-[1000px] h-[500px] bg-gray-50 border border-gray-300 mx-auto mt-4 cursor-default"
              style={{ outline: 'none' }}
            ></div>
          </main>
        </div>
      </div>
    )
  }

  // 组件卸载时清理
  override uninstall() {
    if (this.stage) {
      this.stage.destroy()
      this.stage = null
      this.layer = null
      this.transformer = null
    }
  }
}

export default App
