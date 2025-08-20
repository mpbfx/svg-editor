// App.tsx
import Konva from 'konva'
import { Component, tag } from 'omi'

import Path from '../Path/path'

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
    d: 'M0 0 H60 V52 H0 Z',
    fill: 'blue',
    stroke: 'darkblue',
    strokeWidth: 3,
    shadowColor: 'rgba(0,0,0,0.2)',
    shadowBlur: 4,
  },
}

// 圆形（使用椭圆近似，基准宽60高52）
const CIRCLE_SHAPE = {
  id: 'circle-1',
  type: 'path',
  attrs: {
    d: 'M30 0 A30 26 0 1 0 29.99 0 Z',
    fill: 'lightgreen',
    stroke: 'green',
    strokeWidth: 3,
    shadowColor: 'rgba(0,0,0,0.2)',
    shadowBlur: 4,
  },
}

// 线段（基准对角线，从原点到 60x52）
const LINE_SHAPE = {
  id: 'line-1',
  type: 'path',
  attrs: {
    d: 'M0 0 L60 52',
    fill: 'transparent',
    stroke: '#333',
    strokeWidth: 3,
    shadowColor: 'rgba(0,0,0,0.2)',
    shadowBlur: 0,
  },
}

// 多段线（折线形状，用于测试新的胶囊轮廓逻辑）
const POLYLINE_SHAPE = {
  id: 'polyline-1',
  type: 'path',
  attrs: {
    d: 'M0 26 L30 0 L60 26 L30 52',
    fill: 'transparent',
    stroke: '#8b5cf6',
    strokeWidth: 3,
    shadowColor: 'rgba(0,0,0,0.2)',
    shadowBlur: 0,
  },
}

type AppState = Record<never, never>

@tag('svg-layout')
export default class App extends Component<AppState> {
  stage: Konva.Stage | null = null
  layer: Konva.Layer | null = null
  transformer: Konva.Transformer | null = null
  private unsubscribeSelection: (() => void) | null = null
  /**
   * 初始化 Konva 画布
   */
  private initKonva(container: HTMLDivElement) {
    // 防止重复初始化
    if (this.stage) return

    this.stage = new Konva.Stage({
      container,
      width: 1000,
      height: 500,
    })

    this.layer = new Konva.Layer()
    this.stage.add(this.layer)

    this.transformer = new Konva.Transformer()
    this.layer.add(this.transformer)

    // 初始化 Path 模块
    Path.setup(this.layer, this.transformer, this.stage)

    this.layer.draw()
    console.log('✅ Konva 初始化完成')
  }

  /**
   * 销毁 Konva 实例，释放资源
   */
  private destroyKonva() {
    if (this.stage) {
      this.stage.destroy()
      this.stage = null
      this.layer = null
      this.transformer = null
    }
  }

  override render() {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="container mx-auto px-4 py-8">
          <main className="bg-white rounded-lg shadow-md p-6">
            <div className="flex gap-2 mb-4">
              <button
                onClick={() => {
                  if (!Path.startDrawing) return
                  Path.startDrawing(RECTANGLE_SHAPE)
                }}
                className="bg-gray-700 text-white px-4 py-2 rounded hover:bg-gray-800 transition"
              >
                画矩形（拖拽创建）
              </button>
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
                  if (!Path.startDrawing) return
                  Path.startDrawing(CIRCLE_SHAPE)
                }}
                className="bg-emerald-500 text-white px-4 py-2 rounded hover:bg-emerald-600 transition"
              >
                画圆（拖拽创建）
              </button>
              <button
                onClick={() => {
                  if (!Path.startDrawing) return
                  Path.startDrawing(LINE_SHAPE)
                }}
                className="bg-slate-500 text-white px-4 py-2 rounded hover:bg-slate-600 transition"
              >
                画线段（拖拽创建）
              </button>
              <button
                onClick={() => {
                  if (!Path.startDrawing) return
                  Path.startDrawing(POLYLINE_SHAPE)
                }}
                className="bg-purple-500 text-white px-4 py-2 rounded hover:bg-purple-600 transition"
              >
                画多段线（拖拽创建）
              </button>
              <button
                onClick={() => {
                  const data = Path.getSelectedData()
                  if (data) {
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
              <button
                onClick={() => {
                  const success = Path.updateSelectedData({
                    offset: 10,
                  })
                  if (!success) alert('请先选中一个图形')
                }}
                className="bg-orange-500 text-white px-4 py-2 rounded hover:bg-orange-600 transition"
              >
                创建外扩图形 +10px
              </button>
              <button
                onClick={() => {
                  const success = Path.updateSelectedData({
                    offset: -5,
                  })
                  if (!success) alert('请先选中一个图形')
                }}
                className="bg-red-500 text-white px-4 py-2 rounded hover:bg-red-600 transition"
              >
                创建内缩图形 -5px
              </button>
              <button
                onClick={() => {
                  const success = Path.updateSelectedData({
                    offset: 15,
                  })
                  if (!success) alert('请先选中一个图形')
                }}
                className="bg-purple-500 text-white px-4 py-2 rounded hover:bg-purple-600 transition"
              >
                创建外扩图形 +15px
              </button>
            </div>

            <div
              id="container"
              ref={(el: HTMLDivElement) => {
                if (el && !this.stage) {
                  this.initKonva(el)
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

  /**
   * 组件卸载时清理资源
   */
  override uninstall() {
    // 取消订阅
    if (this.unsubscribeSelection) {
      this.unsubscribeSelection()
      this.unsubscribeSelection = null
    }
    this.destroyKonva()
  }

  /**
   * 组件安装时订阅选中变化（示例）
   */
  override install() {
    // 订阅 Path 的选中变化，实际项目可在此同步到侧边栏状态
    this.unsubscribeSelection = Path.onSelectionChange(_data => {
      // 这里仅示例打印。侧边栏可通过事件或全局状态接收并展示。
      // console.log('选中变化', _data)
    })
  }
}
