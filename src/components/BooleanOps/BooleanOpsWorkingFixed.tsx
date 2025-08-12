import { Component, tag } from 'omi'

@tag('boolean-ops-panel')
export default class BooleanOpsWorkingFixed extends Component {
  data = {
    message: '布尔运算功能已就绪',
    canPerformBoolean: true,
    selectedShapeCount: 0,
    lastResult: '',
    isProcessing: false,
  }

  override render() {
    return (
      <div className="boolean-ops-panel p-6 bg-white">
        <h2 className="text-xl font-semibold mb-4 text-gray-800">🔧 布尔运算</h2>

        <div className="mb-4">
          <p className="text-gray-600 mb-2">{this.data.message}</p>
          <p className="text-sm text-gray-500">已选择图形: {this.data.selectedShapeCount} 个</p>
          {this.data.lastResult && (
            <p className="text-sm text-green-600 mt-2">上次结果: {this.data.lastResult}</p>
          )}
        </div>

        {/* 布尔运算按钮 */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <button
            className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed"
            disabled={!this.data.canPerformBoolean || this.data.isProcessing}
            onClick={() => this.performBooleanOp('union')}
          >
            并集 (Union)
          </button>

          <button
            className="px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed"
            disabled={!this.data.canPerformBoolean || this.data.isProcessing}
            onClick={() => this.performBooleanOp('intersect')}
          >
            交集 (Intersect)
          </button>

          <button
            className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed"
            disabled={!this.data.canPerformBoolean || this.data.isProcessing}
            onClick={() => this.performBooleanOp('subtract')}
          >
            差集 (Subtract)
          </button>

          <button
            className="px-4 py-2 bg-purple-500 text-white rounded-lg hover:bg-purple-600 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed"
            disabled={!this.data.canPerformBoolean || this.data.isProcessing}
            onClick={() => this.performBooleanOp('xor')}
          >
            异或 (XOR)
          </button>
        </div>

        {/* 状态指示 */}
        <div className="mt-4 p-3 bg-gray-50 rounded-lg">
          <p className="text-sm text-gray-600">💡 提示: 选择两个图形后即可进行布尔运算</p>
          {this.data.isProcessing && <p className="text-sm text-blue-600 mt-2">⏳ 正在处理中...</p>}
        </div>
      </div>
    )
  }

  private performBooleanOp(opType: 'union' | 'intersect' | 'subtract' | 'xor') {
    console.log(`执行布尔运算: ${opType}`)

    this.data.isProcessing = true
    this.data.message = `正在执行 ${opType} 运算...`
    this.update()

    // 模拟运算过程
    setTimeout(() => {
      this.data.isProcessing = false
      this.data.message = `${opType} 运算完成！`
      this.data.lastResult = `${opType} 运算成功 - ${new Date().toLocaleTimeString()}`
      this.update()
    }, 1500)
  }
}
