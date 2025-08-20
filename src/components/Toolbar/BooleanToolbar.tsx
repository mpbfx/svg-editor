import { Component } from 'omi'

import { BooleanOpType } from '../../types'

interface BooleanToolbarProps {
  onBooleanOp: (opType: BooleanOpType) => void
  canPerformOp: boolean
  isProcessing: boolean
}

class BooleanToolbar extends Component<BooleanToolbarProps> {
  render() {
    const { onBooleanOp, canPerformOp, isProcessing } = this.props

    return (
      <div className="boolean-toolbar bg-white p-4 border-b border-gray-200">
        <h3 className="text-lg font-semibold mb-3 text-gray-800">布尔运算</h3>

        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => onBooleanOp('union')}
            disabled={!canPerformOp || isProcessing}
            className={`px-4 py-2 rounded font-medium transition-colors ${
              canPerformOp && !isProcessing
                ? 'bg-blue-500 text-white hover:bg-blue-600'
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            {isProcessing ? '处理中...' : '并集'}
          </button>

          <button
            onClick={() => onBooleanOp('intersect')}
            disabled={!canPerformOp || isProcessing}
            className={`px-4 py-2 rounded font-medium transition-colors ${
              canPerformOp && !isProcessing
                ? 'bg-green-500 text-white hover:bg-green-600'
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            {isProcessing ? '处理中...' : '交集'}
          </button>

          <button
            onClick={() => onBooleanOp('subtract')}
            disabled={!canPerformOp || isProcessing}
            className={`px-4 py-2 rounded font-medium transition-colors ${
              canPerformOp && !isProcessing
                ? 'bg-red-500 text-white hover:bg-red-600'
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            {isProcessing ? '处理中...' : '差集'}
          </button>

          <button
            onClick={() => onBooleanOp('xor')}
            disabled={!canPerformOp || isProcessing}
            className={`px-4 py-2 rounded font-medium transition-colors ${
              canPerformOp && !isProcessing
                ? 'bg-purple-500 text-white hover:bg-purple-600'
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            {isProcessing ? '处理中...' : '异或'}
          </button>
        </div>

        <div className="mt-3 text-sm text-gray-600">
          {!canPerformOp && <p className="text-orange-600">⚠️ 请选择两个图形进行布尔运算</p>}
          {isProcessing && <p className="text-blue-600">🔄 正在执行布尔运算...</p>}
        </div>
      </div>
    )
  }
}

export default BooleanToolbar
