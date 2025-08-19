/**
 * 非破坏式布尔运算演示组件
 *
 * 展示布尔组的核心功能：
 * 1. 创建布尔组
 * 2. 动态求值
 * 3. 非破坏性编辑
 * 4. 管线性能监控
 */

import { tag, Component } from 'omi'

import { evaluationPipeline } from '../../core/EvaluationPipeline'
import { BooleanOpType, ElementData, PipelineStats } from '../../store/types'
import {
  createBooleanGroupFromSelection,
  getOperationDisplayName,
} from '../../utils/booleanGroupUtils'

interface DemoState {
  demoElements: ElementData[]
  selectedElementIds: string[]
  booleanGroups: any[]
  stats: PipelineStats | null
  logs: string[]
  currentOperation: BooleanOpType
}

@tag('boolean-group-demo')
export default class BooleanGroupDemo extends Component<any, DemoState> {
  private logContainer: HTMLElement | null = null
  private statsUnsubscribe: (() => void) | null = null

  state: DemoState = {
    demoElements: [],
    selectedElementIds: [],
    booleanGroups: [],
    stats: null,
    logs: [],
    currentOperation: 'union',
  }

  override installed() {
    this.initializeDemoElements()
    this.setupEventListeners()
    this.log('🚀 非破坏式布尔运算演示初始化完成')
  }

  override uninstall() {
    if (this.statsUnsubscribe) {
      this.statsUnsubscribe()
    }
  }

  private initializeDemoElements() {
    // 创建演示用的图形元素
    const demoElements: ElementData[] = [
      {
        id: 'demo-rect-1',
        type: 'rectangle',
        name: '矩形A',
        attrs: { width: 100, height: 80 },
        style: { fill: '#3b82f6', stroke: '#1d4ed8' },
        transform: { x: 150, y: 100, rotation: 0, scaleX: 1, scaleY: 1 },
        layerId: 'demo-layer',
        visible: true,
        locked: false,
      },
      {
        id: 'demo-circle-1',
        type: 'circle',
        name: '圆形B',
        attrs: { radius: 50 },
        style: { fill: '#ef4444', stroke: '#dc2626' },
        transform: { x: 200, y: 130, rotation: 0, scaleX: 1, scaleY: 1 },
        layerId: 'demo-layer',
        visible: true,
        locked: false,
      },
      {
        id: 'demo-rect-2',
        type: 'rectangle',
        name: '矩形C',
        attrs: { width: 80, height: 120 },
        style: { fill: '#10b981', stroke: '#059669' },
        transform: { x: 180, y: 80, rotation: 30, scaleX: 1, scaleY: 1 },
        layerId: 'demo-layer',
        visible: true,
        locked: false,
      },
    ]

    this.setState({ demoElements })
    this.log(`📐 创建了 ${demoElements.length} 个演示图形`)
  }

  private setupEventListeners() {
    // 监听管线统计
    this.statsUnsubscribe = evaluationPipeline.onStatsUpdate(stats => {
      this.setState({ stats })
    })

    // 监听任务完成
    evaluationPipeline.onTaskComplete(result => {
      if (result.success) {
        this.log(`✅ 布尔组求值成功: ${result.groupId} (${result.computeTime.toFixed(2)}ms)`)
      } else {
        this.log(`❌ 布尔组求值失败: ${result.groupId} - ${result.error}`)
      }
      this.updateBooleanGroups()
    })

    // 监听错误
    evaluationPipeline.onError(error => {
      this.log(`🚨 管线错误: ${error.message}`)
    })
  }

  private updateBooleanGroups() {
    const groups = evaluationPipeline.getAllBooleanGroups()
    this.setState({ booleanGroups: groups })
  }

  private log(message: string) {
    const timestamp = new Date().toLocaleTimeString()
    const logEntry = `[${timestamp}] ${message}`

    this.setState({
      logs: [...this.state.logs.slice(-19), logEntry], // 保留最近20条日志
    })

    // 滚动到底部
    setTimeout(() => {
      if (this.logContainer) {
        this.logContainer.scrollTop = this.logContainer.scrollHeight
      }
    }, 100)
  }

  // ===== 演示操作 =====

  private selectElement = (elementId: string, isMultiSelect: boolean = false) => {
    let selectedIds

    if (isMultiSelect) {
      selectedIds = this.state.selectedElementIds.includes(elementId)
        ? this.state.selectedElementIds.filter(id => id !== elementId)
        : [...this.state.selectedElementIds, elementId]
    } else {
      selectedIds = [elementId]
    }

    this.setState({ selectedElementIds: selectedIds })
    this.log(`🔍 选择元素: ${selectedIds.join(', ')}`)
  }

  private createBooleanGroupDemo = () => {
    if (this.state.selectedElementIds.length < 2) {
      this.log('⚠️  至少需要选择2个图形才能创建布尔组')
      return
    }

    const groupId = createBooleanGroupFromSelection(
      this.state.currentOperation,
      this.state.selectedElementIds,
      `演示${getOperationDisplayName(this.state.currentOperation)}`
    )

    if (groupId) {
      this.log(`🎯 创建布尔组成功: ${groupId}`)
      this.updateBooleanGroups()
    } else {
      this.log('❌ 布尔组创建失败')
    }
  }

  private simulateElementChange = (elementId: string) => {
    const element = this.state.demoElements.find(el => el.id === elementId)
    if (!element) return

    // 模拟元素位置变化
    const newTransform = {
      ...element.transform,
      x: element.transform.x + (Math.random() - 0.5) * 20,
      y: element.transform.y + (Math.random() - 0.5) * 20,
      rotation: element.transform.rotation + (Math.random() - 0.5) * 10,
    }

    const updatedElement = {
      ...element,
      transform: newTransform,
    }

    // 通知管线元素变化
    evaluationPipeline.notifyElementChange(elementId, updatedElement)

    // 更新本地状态
    const updatedElements = this.state.demoElements.map(el =>
      el.id === elementId ? updatedElement : el
    )
    this.setState({ demoElements: updatedElements })

    this.log(`🔄 模拟元素变化: ${elementId}`)
  }

  private clearDemo = () => {
    // 清理所有布尔组
    this.state.booleanGroups.forEach(group => {
      evaluationPipeline.deleteBooleanGroup(group.id)
    })

    this.setState({
      selectedElementIds: [],
      booleanGroups: [],
      logs: [],
    })

    this.log('🧹 演示已清理')
  }

  private runPerformanceTest = () => {
    this.log('🏃 开始性能测试...')

    const testGroups = [
      { elements: ['demo-rect-1', 'demo-circle-1'], op: 'union' as BooleanOpType },
      { elements: ['demo-rect-1', 'demo-rect-2'], op: 'intersect' as BooleanOpType },
      { elements: ['demo-circle-1', 'demo-rect-2'], op: 'subtract' as BooleanOpType },
      { elements: ['demo-rect-1', 'demo-circle-1', 'demo-rect-2'], op: 'union' as BooleanOpType },
    ]

    const createdGroups: string[] = []

    testGroups.forEach((test, index) => {
      setTimeout(() => {
        const groupId = createBooleanGroupFromSelection(
          test.op,
          test.elements,
          `测试组${index + 1}`
        )

        if (groupId) {
          createdGroups.push(groupId)
          this.log(`⚡ 创建测试组 ${index + 1}: ${getOperationDisplayName(test.op)}`)

          // 模拟元素变化来触发重新计算
          setTimeout(() => {
            test.elements.forEach(elementId => {
              this.simulateElementChange(elementId)
            })
          }, 100)
        }
      }, index * 500)
    })

    // 5秒后清理测试数据
    setTimeout(() => {
      createdGroups.forEach(groupId => {
        evaluationPipeline.deleteBooleanGroup(groupId)
      })
      this.updateBooleanGroups()
      this.log('🏁 性能测试完成，测试数据已清理')
    }, 5000)
  }

  override render() {
    const { demoElements, selectedElementIds, booleanGroups, stats } = this.state

    return (
      <div style="display: flex; height: 600px; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
        {/* 左侧控制面板 */}
        <div style="width: 300px; padding: 16px; background: #f8fafc; border-right: 1px solid #e5e7eb; overflow-y: auto;">
          <h3 style="margin: 0 0 16px 0; color: #1f2937;">🧪 布尔组演示</h3>

          {/* 演示元素 */}
          <div style="margin-bottom: 20px;">
            <h4 style="font-size: 14px; margin: 0 0 8px 0; color: #374151;">演示元素</h4>
            <div style="display: grid; gap: 8px;">
              {demoElements.map(element => (
                <div
                  key={element.id}
                  style={`
                    padding: 8px 12px;
                    border: 1px solid ${
                      selectedElementIds.includes(element.id) ? '#3b82f6' : '#d1d5db'
                    };
                    border-radius: 4px;
                    background: ${selectedElementIds.includes(element.id) ? '#eff6ff' : 'white'};
                    cursor: pointer;
                    font-size: 12px;
                  `}
                  onClick={e => this.selectElement(element.id, e.ctrlKey || e.metaKey)}
                >
                  <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span>{element.name}</span>
                    <button
                      style="padding: 2px 6px; border: none; background: #3b82f6; color: white; border-radius: 3px; font-size: 10px; cursor: pointer;"
                      onClick={e => {
                        e.stopPropagation()
                        this.simulateElementChange(element.id)
                      }}
                    >
                      变换
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 操作控制 */}
          <div style="margin-bottom: 20px;">
            <h4 style="font-size: 14px; margin: 0 0 8px 0; color: #374151;">操作控制</h4>

            <div style="margin-bottom: 12px;">
              <label style="display: block; font-size: 12px; margin-bottom: 4px; color: #6b7280;">
                布尔运算类型:
              </label>
              <select
                value={this.state.currentOperation}
                onChange={e =>
                  this.setState({
                    currentOperation: (e.target as HTMLSelectElement).value as BooleanOpType,
                  })
                }
                style="width: 100%; padding: 4px 8px; border: 1px solid #d1d5db; border-radius: 4px; font-size: 12px;"
              >
                <option value="union">并集 (∪)</option>
                <option value="intersect">交集 (∩)</option>
                <option value="subtract">差集 (-)</option>
                <option value="xor">异或 (⊕)</option>
              </select>
            </div>

            <div style="display: grid; gap: 8px;">
              <button
                onClick={this.createBooleanGroupDemo}
                disabled={selectedElementIds.length < 2}
                style={`
                  padding: 8px 12px; border: none; border-radius: 4px; font-size: 12px; cursor: pointer;
                  background: ${selectedElementIds.length >= 2 ? '#3b82f6' : '#9ca3af'};
                  color: white;
                  opacity: ${selectedElementIds.length >= 2 ? 1 : 0.6};
                `}
              >
                创建布尔组
              </button>

              <button
                onClick={this.runPerformanceTest}
                style="padding: 8px 12px; border: 1px solid #3b82f6; border-radius: 4px; background: white; color: #3b82f6; font-size: 12px; cursor: pointer;"
              >
                性能测试
              </button>

              <button
                onClick={this.clearDemo}
                style="padding: 8px 12px; border: 1px solid #ef4444; border-radius: 4px; background: white; color: #ef4444; font-size: 12px; cursor: pointer;"
              >
                清理演示
              </button>
            </div>
          </div>

          {/* 布尔组列表 */}
          <div style="margin-bottom: 20px;">
            <h4 style="font-size: 14px; margin: 0 0 8px 0; color: #374151;">
              布尔组 ({booleanGroups.length})
            </h4>
            <div style="max-height: 150px; overflow-y: auto;">
              {booleanGroups.map(group => (
                <div
                  key={group.id}
                  style="padding: 8px; margin-bottom: 4px; background: white; border: 1px solid #e5e7eb; border-radius: 4px; font-size: 11px;"
                >
                  <div style="font-weight: 500; margin-bottom: 4px;">{group.name}</div>
                  <div style="color: #6b7280;">
                    状态:{' '}
                    <span style={`color: ${group.status === 'clean' ? '#10b981' : '#ef4444'}`}>
                      {group.status}
                    </span>
                  </div>
                  <div style="color: #6b7280;">计算: {group.computeStats.computeCount}次</div>
                </div>
              ))}
            </div>
          </div>

          {/* 管线统计 */}
          {stats && (
            <div>
              <h4 style="font-size: 14px; margin: 0 0 8px 0; color: #374151;">管线统计</h4>
              <div style="font-size: 11px; color: #6b7280; line-height: 1.4;">
                <div>队列: {stats.currentQueueLength}</div>
                <div>状态: {stats.isProcessing ? '处理中' : '空闲'}</div>
                <div>完成: {stats.completedTasks}</div>
                <div>失败: {stats.failedTasks}</div>
                <div>平均: {stats.averageComputeTime.toFixed(1)}ms</div>
              </div>
            </div>
          )}
        </div>

        {/* 右侧日志面板 */}
        <div style="flex: 1; display: flex; flex-direction: column;">
          <div style="padding: 12px; background: #1f2937; color: white; font-weight: 500; font-size: 14px;">
            📋 操作日志
          </div>
          <div
            ref={el => (this.logContainer = el)}
            style="flex: 1; padding: 16px; background: #111827; color: #d1d5db; font-family: 'Monaco', monospace; font-size: 12px; line-height: 1.5; overflow-y: auto;"
          >
            {this.state.logs.length === 0 ? (
              <div style="color: #6b7280; font-style: italic;">等待操作...</div>
            ) : (
              this.state.logs.map((log, index) => (
                <div key={index} style="margin-bottom: 4px;">
                  {log}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    )
  }
}
