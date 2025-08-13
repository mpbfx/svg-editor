// 示例：渐进式集成状态管理到Panel
import { tag, Component } from 'omi'
import { ShapeObject } from '@/types'
import { 
  selectedShapes, 
  canPerformBoolean,
  selectedShapeCount,
  clearSelection as clearBooleanSelection 
} from '@/store'

@tag('boolean-ops-panel-enhanced')
export default class BooleanOpsPanelEnhanced extends Component {
  state = {
    message: '布尔运算面板已加载',
    // 移除重复的状态，使用状态管理的状态
  }

  // 方式2A: 混合使用 - 在现有方法中读取状态管理的值
  performBooleanOp = async (operationType: string) => {
    console.log('🎯 执行布尔运算:', operationType)
    
    // 🔧 从状态管理读取当前状态
    const canPerform = canPerformBoolean.value
    const shapes = selectedShapes.value
    const shapeCount = selectedShapeCount.value
    
    console.log('状态管理数据:', { canPerform, shapes, shapeCount })
    
    if (!canPerform) {
      this.state.message = '请先选择两个图形'
      this.update()
      return
    }
    
    // 继续您原有的布尔运算逻辑...
    this.state.message = `正在执行${operationType}...`
    this.update()
  }

  // 方式2B: 清除选择时同时更新状态管理和触发DOM事件
  clearSelection = () => {
    // 1. 更新状态管理
    clearBooleanSelection()
    
    // 2. 同时保持现有的DOM事件机制（向后兼容）
    const event = new CustomEvent('clear-selection')
    document.dispatchEvent(event)
    
    this.state.message = '已清除选择'
    this.update()
  }

  override render() {
    return (
      <div>
        <h2>布尔运算面板 - 混合模式</h2>
        
        {/* 显示状态管理的数据 */}
        <div>
          <p>已选择: {selectedShapeCount.value} 个图形</p>
          <p>可执行布尔运算: {canPerformBoolean.value ? '是' : '否'}</p>
          <p>本地消息: {this.state.message}</p>
        </div>

        <button
          disabled={!canPerformBoolean.value}
          onClick={() => this.performBooleanOp('union')}
        >
          并集运算
        </button>

        <button onClick={this.clearSelection}>
          清除选择
        </button>
      </div>
    )
  }
}