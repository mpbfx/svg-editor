import { tag, Component } from 'omi'

import Path from '../../ShapeCanvas/Path/path'

import cssString from '@/components/Toolbar/OffsetTool/OffsetTool.css?raw'
import { toolbarState, LocalToolType } from '@/components/toolbar/ToolbarState'

interface OffsetToolState {
  isActive: boolean
  showControls: boolean
  selectedShape: any
  offsetValue: number
  hasPreview: boolean // 是否有偏移预览
}

@tag('offset-tool')
export default class OffsetTool extends Component<Record<string, never>, OffsetToolState> {
  static css = cssString

  private unsubscribe?: () => void
  private unsubscribeSelection?: () => void
  private unsubscribeData?: () => void

  state: OffsetToolState = {
    isActive: false,
    showControls: false,
    selectedShape: null,
    offsetValue: 0,
    hasPreview: false,
  }

  override install() {
    console.log('🔧 偏移工具组件已安装')
    // 检查当前工具状态
    const currentTool = toolbarState.getActiveTool()
    this.setState({
      isActive: currentTool === 'offset',
    })

    // 订阅工具状态变化
    this.unsubscribe = toolbarState.subscribe((activeTool: LocalToolType) => {
      console.log('🔧 工具状态变化', { activeTool, isOffset: activeTool === 'offset' })
      const isOffsetActive = activeTool === 'offset'
      this.setState({
        isActive: isOffsetActive,
        // 只有当工具被外部取消激活时，才隐藏控制器
        showControls: isOffsetActive ? this.state.showControls : false,
      })
    })

    // 订阅图形选中变化
    this.unsubscribeSelection = Path.onSelectionChange(data => {
      this.setState({
        selectedShape: data,
        offsetValue: data?.offset || 0,
        hasPreview: Path.hasOffsetPreview(),
      })
    })

    // 订阅图形数据变化
    this.unsubscribeData = Path.onDataChange(data => {
      this.setState({
        selectedShape: data,
        offsetValue: data?.offset || 0,
        hasPreview: Path.hasOffsetPreview(),
      })
    })

    // 添加文档点击事件监听器
    document.addEventListener('click', this.handleDocumentClick)

    // 初始化选中图形数据
    const selectedData = Path.getSelectedData()
    if (selectedData) {
      this.setState({
        selectedShape: selectedData,
        offsetValue: selectedData.offset || 0,
        hasPreview: Path.hasOffsetPreview(),
      })
    }
  }

  override uninstall() {
    this.unsubscribe?.()
    this.unsubscribeSelection?.()
    this.unsubscribeData?.()
    document.removeEventListener('click', this.handleDocumentClick)
  }

  handleClick = (e: Event) => {
    e.preventDefault()
    e.stopPropagation()

    console.log('🔧 偏移工具按钮被点击', {
      selectedShape: this.state.selectedShape,
      isActive: this.state.isActive,
      showControls: this.state.showControls,
    })

    if (!this.state.selectedShape) {
      alert('请先选中一个图形')
      return
    }

    if (!this.state.showControls) {
      // 检查是否已经有偏移图形
      const hasPreview = Path.hasOffsetPreview()
      const currentOffset = Path.getCurrentOffset()

      if (hasPreview) {
        // 如果已经有偏移图形，直接显示控制器
        console.log('🔧 检测到偏移图形，显示控制器')
        this.setState({
          showControls: true,
          isActive: true,
          offsetValue: currentOffset,
          hasPreview: true,
        })
      } else {
        // 首次点击：创建外扩10px的新图形并显示控制器
        console.log('🔧 首次点击，创建外扩10px图形')

        const success = Path.updateSelectedData({ offset: 10 })
        if (success) {
          // 设置状态显示控制器
          this.setState(
            {
              showControls: true,
              isActive: true,
              offsetValue: 10,
              hasPreview: true,
            },
            () => {
              console.log('🔧 创建图形完成，控制器已显示')
            }
          )
        } else {
          console.warn('🔧 创建偏移图形失败')
        }
      }

      // 同步到工具栏状态
      toolbarState.setActiveTool('offset')
    } else {
      // 再次点击：隐藏控制器
      console.log('🔧 再次点击，隐藏控制器')
      this.setState({
        showControls: false,
        isActive: false,
      })
      toolbarState.setActiveTool(null)
    }

    // 触发工具变化事件
    const event = new CustomEvent('tool-changed', {
      detail: { tool: this.state.isActive ? null : 'offset' },
      bubbles: true,
    })
    document.dispatchEvent(event)
  }

  // 点击外部关闭控制器
  handleDocumentClick = (e: Event) => {
    const target = e.target as HTMLElement
    const offsetContainer = target.closest('.offset-tool-container')

    if (!offsetContainer && this.state.showControls) {
      this.setState({ showControls: false })
      if (this.state.isActive) {
        toolbarState.setActiveTool(null)
      }
    }
  }

  handleSliderChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = parseInt(target.value)
    this.updateOffset(value)
  }

  handleInputChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = parseInt(target.value) || 0
    this.updateOffset(value)
  }

  handlePresetClick = (value: number) => {
    this.updateOffset(value)
  }

  updateOffset = (value: number) => {
    this.setState({
      offsetValue: value,
      hasPreview: value !== 0, // 当偏移值不为0时，应该有预览
    })

    if (this.state.selectedShape) {
      const success = Path.updateSelectedData({ offset: value })
      if (!success) {
        console.warn('更新偏移失败')
      } else {
        // 更新预览状态
        this.setState({ hasPreview: Path.hasOffsetPreview() })
      }
    }
  }

  // 提交偏移：保留偏移后的图形，删除原图形
  handleCommit = () => {
    if (!this.state.hasPreview) {
      console.warn('没有偏移预览，无法提交')
      return
    }

    const success = Path.commitOffset()
    if (success) {
      console.log('✅ 偏移已提交')
      this.setState({
        hasPreview: false,
        offsetValue: 0,
        showControls: false,
        isActive: false,
      })
      // 关闭偏移工具
      toolbarState.setActiveTool(null)
    } else {
      console.warn('❌ 提交偏移失败')
    }
  }

  // 撤销偏移：保留原图形，删除偏移预览
  handleCancel = () => {
    if (!this.state.hasPreview) {
      console.warn('没有偏移预览，无法撤销')
      return
    }

    const success = Path.cancelOffset()
    if (success) {
      console.log('✅ 偏移已撤销')
      this.setState({
        hasPreview: false,
        offsetValue: 0,
        showControls: false,
        isActive: false,
      })
      // 关闭偏移工具
      toolbarState.setActiveTool(null)
    } else {
      console.warn('❌ 撤销偏移失败')
    }
  }

  override render() {
    const { isActive, showControls, selectedShape, offsetValue, hasPreview } = this.state

    // 如果没有选中图形，工具显示为禁用状态
    const isDisabled = !selectedShape

    console.log('🔧 OffsetTool render()', {
      isActive,
      showControls,
      selectedShape: !!selectedShape,
      offsetValue,
      hasPreview,
    })

    return (
      <div className="offset-tool-container">
        <div
          className={`offset-tool ${isActive ? 'active' : ''} ${isDisabled ? 'disabled' : ''}`}
          onClick={this.handleClick}
          onMouseDown={() => console.log('🔧 鼠标按下')}
          onMouseUp={() => console.log('🔧 鼠标抬起')}
          title={isDisabled ? '请先选中一个图形' : '偏移工具'}
        >
          <svg className="icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect
              x="7"
              y="7"
              width="10"
              height="10"
              stroke="currentColor"
              strokeWidth="1.5"
              fill="none"
            />
            <rect
              x="4"
              y="4"
              width="16"
              height="16"
              stroke="currentColor"
              strokeWidth="1"
              fill="none"
              opacity="0.5"
            />
          </svg>
          <span>偏移</span>
        </div>

        {showControls && selectedShape && (
          <div className="offset-controls" onClick={(e: Event) => e.stopPropagation()}>
            <div className="offset-controls-row">
              <span className="offset-label">
                偏移量: {offsetValue}px
                {offsetValue > 0 ? ' 外扩' : offsetValue < 0 ? ' 内缩' : ''}
              </span>

              <input
                type="range"
                className="offset-slider"
                min="-50"
                max="100"
                step="1"
                value={offsetValue}
                onInput={this.handleSliderChange}
              />

              <input
                type="number"
                className="offset-input"
                min="-100"
                max="100"
                step="1"
                value={offsetValue}
                onInput={this.handleInputChange}
                placeholder="0"
              />
            </div>

            <div className="offset-buttons">
              <button
                className="offset-btn positive"
                onClick={() => this.handlePresetClick(10)}
                title="外扩10px"
              >
                +10
              </button>
              <button
                className="offset-btn negative"
                onClick={() => this.handlePresetClick(-5)}
                title="内缩5px"
              >
                -5
              </button>
              <button
                className="offset-btn"
                onClick={() => this.handlePresetClick(0)}
                title="重置偏移"
              >
                0
              </button>
            </div>

            {/* 提交和撤销按钮 */}
            {hasPreview && (
              <div className="offset-actions">
                <button
                  className="offset-action-btn commit"
                  onClick={this.handleCommit}
                  title="提交偏移：保留偏移后的图形"
                >
                  ✓ 提交
                </button>
                <button
                  className="offset-action-btn cancel"
                  onClick={this.handleCancel}
                  title="撤销偏移：保留原图形"
                >
                  ✗ 撤销
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }
}
