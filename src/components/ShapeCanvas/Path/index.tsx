// App.tsx
import Konva from 'konva'
import { Component, tag } from 'omi'

import Group from '../Group/group'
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
  locked: false,
  visible: true,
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
    visible: true,
  },
  locked: false,
  visible: true,
}

// 圆形（使用椭圆近似，基准宽60高52）
const CIRCLE_SHAPE = {
  id: 'circle-1',
  type: 'path',
  attrs: {
    d: 'M30,26 m-30,0 a30,26 0 1,0 60,0 a30,26 0 1,0 -60,0',
    fill: 'lightgreen',
    stroke: 'green',
    strokeWidth: 3,
    shadowColor: 'rgba(0,0,0,0.2)',
    shadowBlur: 4,
  },
  locked: false,
  visible: true,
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
  locked: false,
  visible: true,
}

type AppState = Record<never, never>

@tag('svg-layout')
export default class App extends Component<AppState> {
  stage: Konva.Stage | null = null
  layer: Konva.Layer | null = null
  transformer: Konva.Transformer | null = null
  group: Group | null = null
  private unsubscribeSelection: (() => void) | null = null
  /**
   * 初始化 Konva 画布
   */
  private initKonva(container: HTMLDivElement) {
    // 防止重复初始化
    if (this.stage) return

    this.stage = new Konva.Stage({
      container: container as HTMLDivElement,
      width: 1000,
      height: 1000,
    })

    this.layer = new Konva.Layer()
    this.stage.add(this.layer)

    this.transformer = new Konva.Transformer()
    this.layer.add(this.transformer)

    // 初始化 Path 模块
    Path.setup(this.layer, this.transformer, this.stage)
    this.group = new Group(this.stage, this.layer, this.transformer)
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
      this.group?.destroy()
    }
  }

  public hand() {
    if (!this.stage) return
    const layer0 = this.stage.children[0] as any
    if (!layer0) return
    const children = layer0.children as Konva.Node[]

    const realNodes = children
      .filter(child => child.id() !== 'selection-rectangle') // 排除 selectionRect
      .filter((_, index) => index !== 0) // 排除第一个元素

    console.log('图中的节点：', realNodes)

    // ✅ 提取所有叶子节点（包括嵌套在 Group 中的）
    const allShapes = this.flattenNodes(realNodes)
    console.log('所有可编辑图形节点：', allShapes)
  }

  /**
   * 递归遍历节点树，提取所有符合条件的子节点
   * @param nodes Konva.Node 数组
   * @returns 扁平化的 Konva.Node 数组
   */
  private flattenNodes(nodes: Konva.Node[]): Konva.Node[] {
    const result: Konva.Node[] = []

    nodes.forEach(node => {
      // 如果是 Group，递归处理其子节点
      if (node instanceof Konva.Group) {
        const groupChildren = node.getChildren()

        // 递归提取子节点
        const nestedShapes = this.flattenNodes(groupChildren)
        result.push(...nestedShapes)
      }
      // 如果是普通图形（Path, Rect, Circle 等），直接加入
      else if (node instanceof Konva.Shape) {
        // ✅ 可选：过滤 locked 或 name
        if (node.getAttr('locked') === true) return
        if (node.getAttr('name') !== 'custom-path') return

        result.push(node)
      }
      // 其他类型如 Text、Label 等也可按需处理
      else {
        // 非 Shape 非 Group 的节点，比如透明 Rect 遮罩
        // 可根据需要过滤
        if (node.getAttr('locked') !== true) {
          result.push(node)
        }
      }
    })

    return result
  }

  private alignSelected(type: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') {
    if (!this.transformer || !this.layer) return
    const nodes = this.transformer.nodes()
    if (nodes.length < 2) {
      alert('请至少选中两个图形进行对齐')
      return
    }

    const pathNodes = nodes.filter(
      n => n instanceof Konva.Path && n.name() === 'custom-path'
    ) as Konva.Path[]
    const beforeList = Path.capturePathData(pathNodes)

    // 获取每个节点的包围盒（相对于 layer）
    const rects = nodes.map(n => n.getClientRect({ relativeTo: this.layer! }))

    const minLeft = Math.min(...rects.map(r => r.x))
    const maxRight = Math.max(...rects.map(r => r.x + r.width))
    const minTop = Math.min(...rects.map(r => r.y))
    const maxBottom = Math.max(...rects.map(r => r.y + r.height))

    const centerX = (minLeft + maxRight) / 2
    const centerY = (minTop + maxBottom) / 2

    const horizontalTypes = ['left', 'center', 'right']
    const verticalTypes = ['top', 'middle', 'bottom']

    nodes.forEach((node, idx) => {
      const rect = rects[idx]

      // 目标位置默认为当前 rect 的位置（保证未改变的轴不会被移动）
      let desiredRectX = rect.x
      let desiredRectY = rect.y

      // 仅在水平对齐类型时计算目标 X
      if (type === 'left') {
        desiredRectX = minLeft
      } else if (type === 'center') {
        desiredRectX = centerX - rect.width / 2
      } else if (type === 'right') {
        desiredRectX = maxRight - rect.width
      }

      // 仅在垂直对齐类型时计算目标 Y
      if (type === 'top') {
        desiredRectY = minTop
      } else if (type === 'middle') {
        desiredRectY = centerY - rect.height / 2
      } else if (type === 'bottom') {
        desiredRectY = maxBottom - rect.height
      }

      // 只在对应轴需要对齐时应用位移
      const deltaX = horizontalTypes.includes(type) ? desiredRectX - rect.x : 0
      const deltaY = verticalTypes.includes(type) ? desiredRectY - rect.y : 0

      if (deltaX !== 0) node.x(node.x() + deltaX)
      if (deltaY !== 0) node.y(node.y() + deltaY)
    })

    // 重新绘制并通知数据变化
    this.layer.draw()
    const afterList = Path.capturePathData(pathNodes)
    Path.recordBatchUpdate(beforeList, afterList)
    // 如果 Path 有向外同步数据的方法，可在此调用（例如 Path.emitDataChange 或类似）
  }

  // 新增：等间距水平分布（在第一个与最后一个之间均分间隙，只改 X）
  private distributeHorizontalSpacing() {
    if (!this.transformer || !this.layer) return
    const nodes = this.transformer.nodes()
    if (nodes.length < 3) {
      alert('至少需要 3 个图形才能等间距分布')
      return
    }

    const pathNodes = nodes.filter(
      n => n instanceof Konva.Path && n.name() === 'custom-path'
    ) as Konva.Path[]
    const beforeList = Path.capturePathData(pathNodes)

    const rects = nodes.map(n => n.getClientRect({ relativeTo: this.layer! }))
    // 关联并按左边界排序
    const pairs = nodes
      .map((n, i) => ({ node: n, rect: rects[i] }))
      .sort((a, b) => a.rect.x - b.rect.x)

    const totalWidth = pairs.reduce((s, p) => s + p.rect.width, 0)
    const startX = pairs[0].rect.x
    const endX = pairs[pairs.length - 1].rect.x + pairs[pairs.length - 1].rect.width
    const available = endX - startX - totalWidth
    const gap = available / (pairs.length - 1)

    let cursor = startX
    pairs.forEach(p => {
      const desiredRectX = cursor
      const deltaX = desiredRectX - p.rect.x
      p.node.x(p.node.x() + deltaX)
      cursor += p.rect.width + gap
    })

    this.layer.draw()
    const afterList = Path.capturePathData(pathNodes)
    Path.recordBatchUpdate(beforeList, afterList)
  }

  // 新增：等间距垂直分布（在第一个与最后一个之间均分间隙，只改 Y）
  private distributeVerticalSpacing() {
    if (!this.transformer || !this.layer) return
    const nodes = this.transformer.nodes()
    if (nodes.length < 3) {
      alert('至少需要 3 个图形才能等间距分布')
      return
    }

    const pathNodes = nodes.filter(
      n => n instanceof Konva.Path && n.name() === 'custom-path'
    ) as Konva.Path[]
    const beforeList = Path.capturePathData(pathNodes)

    const rects = nodes.map(n => n.getClientRect({ relativeTo: this.layer! }))
    // 关联并按上边界排序
    const pairs = nodes
      .map((n, i) => ({ node: n, rect: rects[i] }))
      .sort((a, b) => a.rect.y - b.rect.y)

    const totalHeight = pairs.reduce((s, p) => s + p.rect.height, 0)
    const startY = pairs[0].rect.y
    const endY = pairs[pairs.length - 1].rect.y + pairs[pairs.length - 1].rect.height
    const available = endY - startY - totalHeight
    const gap = available / (pairs.length - 1)

    let cursor = startY
    pairs.forEach(p => {
      const desiredRectY = cursor
      const deltaY = desiredRectY - p.rect.y
      p.node.y(p.node.y() + deltaY)
      cursor += p.rect.height + gap
    })

    this.layer.draw()
    const afterList = Path.capturePathData(pathNodes)
    Path.recordBatchUpdate(beforeList, afterList)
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
                    const closed = Path.closeOpenPath();
                    if (closed) {
                      alert('已自动闭合为多边形！');
                    } else {
                      alert('当前图形已闭合或无选中路径');
                    }
                  }}
                  className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600 transition"
                >
                  自动闭合为多边形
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
                onClick={() => {}}
                className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 transition"
              >
                move工具
              </button>
              <button
                onClick={() => {
                  if (this.transformer && this.group) {
                    const nodes = this.transformer.nodes()
                    console.log('当前选中的节点：', nodes)
                    this.group.groupSelected(nodes)
                  }
                }}
                className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 transition"
              >
                组合为group
              </button>
              <button
                onClick={() => {
                  console.log('当前选中的节点：', this.transformer.nodes())
                  this.group.ungroup(
                    this.transformer.nodes().filter(node => node.attrs?.id !== 'hit-rect')
                  )
                }}
                className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 transition"
              >
                拆分group
              </button>
              <button
                onClick={() => {
                  this.hand()
                }}
                className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 transition"
              >
                查看全局
              </button>
              <button
                onClick={() => {
                  const success = Path.updateSelectedData({
                    locked: true,
                  })
                  console.log(success)

                  if (!success) alert('请先选中一个图形')
                }}
                className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 transition"
              >
                锁定
              </button>
              <button
                onClick={() => {
                  const success = Path.updateSelectedData({
                    visible: false,
                  })
                  console.log(success)

                  if (!success) alert('请先选中一个图形')
                }}
                className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 transition"
              >
                隐藏
              </button>

              <button
                onClick={() => this.alignSelected('left')}
                className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600 transition"
              >
                左对齐
              </button>
              <button
                onClick={() => this.alignSelected('center')}
                className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600 transition"
              >
                水平居中
              </button>
              <button
                onClick={() => this.alignSelected('right')}
                className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600 transition"
              >
                右对齐
              </button>
              <button
                onClick={() => this.alignSelected('top')}
                className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600 transition"
              >
                顶部对齐
              </button>
              <button
                onClick={() => this.alignSelected('middle')}
                className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600 transition"
              >
                垂直居中
              </button>
              <button
                onClick={() => this.alignSelected('bottom')}
                className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600 transition"
              >
                底部对齐
              </button>

              <button
                onClick={() => this.alignSelected('bottom')}
                className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600 transition"
              >
                底部对齐
              </button>

              {/* 等间距分布按钮 */}
              <button
                onClick={() => this.distributeHorizontalSpacing()}
                className="bg-indigo-500 text-white px-4 py-2 rounded hover:bg-indigo-600 transition"
              >
                等间距水平
              </button>
              <button
                onClick={() => this.distributeVerticalSpacing()}
                className="bg-indigo-500 text-white px-4 py-2 rounded hover:bg-indigo-600 transition"
              >
                等间距垂直
              </button>
              <button
                onClick={() => Path.undo()}
                className="bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600 transition"
              >
                撤销 (Ctrl+Z)
              </button>
              <button
                onClick={() => Path.redo()}
                className="bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600 transition"
              >
                重做 (Ctrl+Y)
              </button>
              <button
                onClick={() => Path.deleteSelected()}
                className="bg-rose-500 text-white px-4 py-2 rounded hover:bg-rose-600 transition"
              >
                删除 (Del)
              </button>
              <button
                onClick={() => {
                  const success = Path.updateSelectedData({
                    pathOffset: 10,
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
                    pathOffset: -5,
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
                    pathOffset: 15,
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

                  this.initKonva(el as HTMLDivElement)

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
    this.unsubscribeSelection = Path.onSelectionChange(() => {
      // 可在此同步侧边栏
    })
  }
}
