// 示例：使用BooleanOpsInterface的标准化方式
import { tag, Component } from 'omi'
import { booleanOpsManager } from '@/components/BooleanOps/BooleanOpsInterface'
import { ShapeObject } from '@/types'

@tag('boolean-ops-interface-demo')
export default class BooleanOpsInterfaceDemo extends Component {
  state = {
    message: '使用标准化接口',
    selectedShapes: [] as ShapeObject[],
  }

  override installed() {
    // 方式3: 使用标准化接口监听状态变化
    
    // 监听选择变化
    booleanOpsManager.onSelectionChange((shapes) => {
      console.log('接口监听到选择变化:', shapes)
      this.state.selectedShapes = shapes
      this.state.message = `已选择 ${shapes.length} 个图形`
      this.update()
    })

    // 监听布尔运算完成
    booleanOpsManager.onBooleanOperationComplete((result) => {
      console.log('接口监听到运算完成:', result)
      this.state.message = result.success ? '运算成功!' : `运算失败: ${result.error}`
      this.update()
    })
  }

  // 执行布尔运算 - 使用接口方法
  performBooleanOp = async (opType: 'union' | 'intersect' | 'subtract' | 'xor') => {
    const shapes = booleanOpsManager.getSelectedShapes()
    
    if (shapes.length !== 2) {
      this.state.message = '请选择两个图形'
      this.update()
      return
    }

    this.state.message = '正在执行运算...'
    this.update()

    // 使用标准化接口执行布尔运算
    const result = await booleanOpsManager.performBooleanOperation(
      shapes[0], 
      shapes[1], 
      opType
    )

    console.log('运算结果:', result)
  }

  // 清除选择 - 使用接口方法
  clearSelection = () => {
    booleanOpsManager.clearSelection()
    // 状态会通过onSelectionChange自动更新
  }

  // 获取接口状态
  getInterfaceState = () => {
    const state = booleanOpsManager.getBooleanOpsState()
    console.log('接口状态:', state)
    this.state.message = `状态: 选中${state.selectedShapes.length}个图形, 可运算:${state.canPerformBoolean}`
    this.update()
  }

  override render() {
    const interfaceState = booleanOpsManager.getBooleanOpsState()
    
    return (
      <div>
        <h2>布尔运算 - 标准化接口</h2>
        
        <div>
          <p>消息: {this.state.message}</p>
          <p>接口选中: {interfaceState.selectedShapes.length} 个图形</p>
          <p>可执行运算: {interfaceState.canPerformBoolean ? '是' : '否'}</p>
          <p>正在处理: {interfaceState.isProcessing ? '是' : '否'}</p>
        </div>

        <div>
          <button 
            disabled={!interfaceState.canPerformBoolean}
            onClick={() => this.performBooleanOp('union')}
          >
            并集
          </button>
          <button 
            disabled={!interfaceState.canPerformBoolean}
            onClick={() => this.performBooleanOp('intersect')}
          >
            交集
          </button>
          <button onClick={this.clearSelection}>清除选择</button>
          <button onClick={this.getInterfaceState}>获取状态</button>
        </div>

        {/* 显示最后的运算结果 */}
        {interfaceState.lastOperation.result && (
          <div>
            <h3>最后运算结果:</h3>
            <pre>{JSON.stringify(interfaceState.lastOperation, null, 2)}</pre>
          </div>
        )}
      </div>
    )
  }
}