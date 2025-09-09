import { tag, Component } from 'omi'

import Path from '../../ShapeCanvas/Path/path'

import cssString from '@/components/toolbar/OffsetTool/OffsetTool.css?raw'
import { toolbarState, LocalToolType } from '@/components/toolbar/ToolbarState'

interface OffsetToolState {
  isActive: boolean
  showControls: boolean
  selectedShape: any
  offsetValue: number
  hasPreview: boolean
}

@tag('offset-tool')
export default class OffsetTool extends Component<Record<string, never>, OffsetToolState> {
  static css = cssString

  private unsubscribe?: () => void
  private unsubscribeSelection?: () => void
  private unsubscribeData?: () => void
  private portalContainer?: HTMLDivElement
  private isDragging = false
  private dragOffset = { x: 0, y: 0 }
  private panelPosition = { x: 0, y: 0 }

  state: OffsetToolState = {
    isActive: false,
    showControls: false,
    selectedShape: null,
    offsetValue: 0,
    hasPreview: false,
  }

  override install() {
    const currentTool = toolbarState.getActiveTool?.()
    this.setState({ isActive: currentTool === 'offset' })

    this.unsubscribe = toolbarState.subscribe((activeTool: LocalToolType) => {
      const isOffsetActive = activeTool === 'offset'
      this.setState({
        isActive: isOffsetActive,
        showControls: isOffsetActive ? this.state.showControls : false,
      })
    })

    this.unsubscribeSelection = Path.onSelectionChange(data => {
      this.setState({
        selectedShape: data,
        offsetValue: data?.pathOffset || 0,
        hasPreview: Path.hasOffsetPreview(),
      })
    })

    this.unsubscribeData = Path.onDataChange(data => {
      this.setState({
        selectedShape: data,
        offsetValue: data?.pathOffset || 0,
        hasPreview: Path.hasOffsetPreview(),
      })
    })

    document.addEventListener('click', this.handleDocumentClick)

    const selectedData = Path.getSelectedData()
    if (selectedData) {
      this.setState({
        selectedShape: selectedData,
        offsetValue: selectedData.pathOffset || 0,
        hasPreview: Path.hasOffsetPreview(),
      })
    }
  }

  override uninstall() {
    this.unsubscribe?.()
    this.unsubscribeSelection?.()
    this.unsubscribeData?.()
    document.removeEventListener('click', this.handleDocumentClick)
    // 清理拖拽事件监听器
    document.removeEventListener('mousemove', this.handleDragMove)
    document.removeEventListener('mouseup', this.handleDragEnd)
    this.destroyPortal()
  }

  private createPortal() {
    if (!this.portalContainer) {
      this.portalContainer = document.createElement('div')
      this.portalContainer.id = 'offset-tool-portal'
      this.portalContainer.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 2147483647;
      `
      document.body.appendChild(this.portalContainer)
    }
    return this.portalContainer
  }

  private destroyPortal() {
    if (this.portalContainer && this.portalContainer.parentNode) {
      this.portalContainer.parentNode.removeChild(this.portalContainer)
      this.portalContainer = undefined
    }
  }

  private getOffsetToolPosition() {
    // 如果已经有存储的位置，使用存储的位置
    if (this.panelPosition.x !== 0 || this.panelPosition.y !== 0) {
      return {
        top: this.panelPosition.y,
        left: this.panelPosition.x,
      }
    }

    // 查找偏移工具按钮的位置
    const offsetToolButton = document.querySelector('.offset-tool')
    if (offsetToolButton) {
      const rect = offsetToolButton.getBoundingClientRect()
      const position = {
        top: rect.bottom + 8, // 在按钮下方8px
        left: rect.left,
      }
      // 存储初始位置
      this.panelPosition = { x: position.left, y: position.top }
      return position
    }
    // 默认位置
    const defaultPosition = { top: 100, left: 80 }
    this.panelPosition = { x: defaultPosition.left, y: defaultPosition.top }
    return defaultPosition
  }

  private handleDragStart = (e: MouseEvent) => {
    const target = e.target as HTMLElement

    // 如果点击的是交互元素，不启动拖拽
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'BUTTON' ||
      target.closest('input') ||
      target.closest('button')
    ) {
      return
    }

    this.isDragging = true
    const panel = document.getElementById('offset-controls-panel')
    if (panel) {
      const rect = panel.getBoundingClientRect()
      this.dragOffset = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      }
    }
    document.addEventListener('mousemove', this.handleDragMove)
    document.addEventListener('mouseup', this.handleDragEnd)
    e.preventDefault()
  }

  private handleDragMove = (e: MouseEvent) => {
    if (!this.isDragging) return

    const newX = e.clientX - this.dragOffset.x
    const newY = e.clientY - this.dragOffset.y

    // 限制在窗口范围内
    const maxX = window.innerWidth - 300 // 弹窗宽度
    const maxY = window.innerHeight - 200 // 估计弹窗高度

    const constrainedX = Math.max(0, Math.min(newX, maxX))
    const constrainedY = Math.max(0, Math.min(newY, maxY))

    // 更新位置
    this.panelPosition = { x: constrainedX, y: constrainedY }

    const panel = document.getElementById('offset-controls-panel')
    if (panel) {
      panel.style.left = `${constrainedX}px`
      panel.style.top = `${constrainedY}px`
    }
  }

  private handleDragEnd = () => {
    this.isDragging = false
    document.removeEventListener('mousemove', this.handleDragMove)
    document.removeEventListener('mouseup', this.handleDragEnd)
  }

  private renderControlsToPortal() {
    const portal = this.createPortal()
    const { offsetValue, hasPreview } = this.state

    if (this.state.showControls && this.state.selectedShape) {
      const position = this.getOffsetToolPosition()
      const sliderId = `offset-slider-${Date.now()}`
      const inputId = `offset-input-${Date.now()}`

      portal.innerHTML = `
        <div id="offset-controls-panel" style="
          position: fixed;
          top: ${position.top}px;
          left: ${position.left}px;
          width: 300px;
          height: auto;
          background: white;
          border: 1px solid #e0e0e0;
          border-radius: 8px;
          padding: 12px;
          pointer-events: auto;
          z-index: 2147483647;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
          cursor: move;
          user-select: none;
        ">
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
            <span style="color: #333; font-size: 12px; min-width: 80px;">
              Offset: ${offsetValue}px ${
                offsetValue > 0 ? 'outward' : offsetValue < 0 ? 'inward' : ''
              }
            </span>
            <input type="range" min="-50" max="100" step="1" value="${offsetValue}" 
                   id="${sliderId}"
                   style="
                     flex: 1; 
                     height: 4px; 
                     background: #E9D5FF; 
                     border-radius: 2px; 
                     outline: none;
                     -webkit-appearance: none;
                     appearance: none;
                     cursor: pointer;
                   ">
            <input type="number" min="-100" max="100" step="1" value="${offsetValue}" 
                   id="${inputId}"
                   style="
                     width: 50px; 
                     padding: 2px 4px; 
                     border: 1px solid #ccc; 
                     border-radius: 3px; 
                     font-size: 11px;
                     text-align: center;
                   ">
          </div>
          <div style="display: flex; gap: 4px; justify-content: center;">
            <button id="preset-10" style="
              padding: 4px 8px; 
              background: white; 
              color: #333; 
              border: 1px solid #ccc; 
              border-radius: 4px; 
              font-size: 11px;
              cursor: pointer;
            ">+10</button>
            <button id="preset-minus5" style="
              padding: 4px 8px; 
              background: white; 
              color: #333; 
              border: 1px solid #ccc; 
              border-radius: 4px; 
              font-size: 11px;
              cursor: pointer;
            ">-5</button>
            ${
              hasPreview
                ? `
              <button id="commit-btn" style="
                padding: 4px 8px; 
                background: white; 
                color: #333; 
                border: 1px solid #ccc; 
                border-radius: 4px; 
                font-size: 11px;
                cursor: pointer;
                margin-left: 8px;
                transition: all 0.2s ease;
              ">✓</button>
              <button id="cancel-btn" style="
                padding: 4px 8px; 
                background: white; 
                color: #333; 
                border: 1px solid #ccc; 
                border-radius: 4px; 
                font-size: 11px;
                cursor: pointer;
                transition: all 0.2s ease;
              ">✕</button>
            `
                : ''
            }
          </div>
        </div>
        <style>
          input[type="range"]::-webkit-slider-thumb {
            -webkit-appearance: none;
            appearance: none;
            width: 16px;
            height: 16px;
            background: #8B5CF6;
            border-radius: 50%;
            cursor: pointer;
          }
          input[type="range"]::-moz-range-thumb {
            width: 16px;
            height: 16px;
            background: #8B5CF6;
            border-radius: 50%;
            cursor: pointer;
            border: none;
          }
          input[type="range"]::-webkit-slider-track {
            background: #E9D5FF;
            height: 4px;
            border-radius: 2px;
          }
          input[type="range"]::-moz-range-track {
            background: #E9D5FF;
            height: 4px;
            border-radius: 2px;
            border: none;
          }
          #commit-btn:hover, #cancel-btn:hover {
            background: #8B5CF6 !important;
            color: white !important;
            border-color: #8B5CF6 !important;
          }
          #offset-controls-panel input, #offset-controls-panel button {
            cursor: pointer !important;
          }
          #offset-controls-panel input[type="range"] {
            cursor: pointer !important;
          }
        </style>
      `

      // 添加事件监听器
      setTimeout(() => {
        const slider = document.getElementById(sliderId) as HTMLInputElement
        const numberInput = document.getElementById(inputId) as HTMLInputElement

        if (slider) {
          // 使用防抖处理，避免频繁触发
          let sliderTimeout: number | null = null

          const handleSliderChange = (e: Event) => {
            const value = parseInt((e.target as HTMLInputElement).value)

            // 立即更新UI显示
            this.updatePortalDisplay(value)

            // 立即更新画布中的偏移效果
            this.setState({ offsetValue: value, hasPreview: value !== 0 })
            if (this.state.selectedShape) {
              Path.updateSelectedData({ pathOffset: value }).then(success => {
                if (success) {
                  this.setState({ hasPreview: Path.hasOffsetPreview() })
                }
              })
            }

            // 清除之前的定时器
            if (sliderTimeout) {
              clearTimeout(sliderTimeout)
            }

            // 延迟检查是否需要重新渲染Portal（只为了按钮状态）
            sliderTimeout = setTimeout(() => {
              const currentHasPreview = value !== 0
              const currentHasButtons = !!document.getElementById('commit-btn')
              if (currentHasPreview !== currentHasButtons) {
                this.renderControlsToPortal()
              }
            }, 100) as any
          }

          slider.addEventListener('input', handleSliderChange)
          slider.addEventListener('change', e => {
            // 在change事件中立即应用最终值
            const value = parseInt((e.target as HTMLInputElement).value)
            if (sliderTimeout) {
              clearTimeout(sliderTimeout)
            }
            this.updateOffset(value)
          })
        }

        if (numberInput) {
          numberInput.addEventListener('input', e => {
            const value = parseInt((e.target as HTMLInputElement).value) || 0
            this.updateOffset(value)
          })
          numberInput.addEventListener('change', e => {
            const value = parseInt((e.target as HTMLInputElement).value) || 0
            this.updateOffset(value)
          })
        }

        // 预设按钮
        document
          .getElementById('preset-10')
          ?.addEventListener('click', () => this.handlePresetClick(10))
        document
          .getElementById('preset-minus5')
          ?.addEventListener('click', () => this.handlePresetClick(-5))

        // 提交和取消按钮
        document.getElementById('commit-btn')?.addEventListener('click', () => this.handleCommit())
        document.getElementById('cancel-btn')?.addEventListener('click', () => this.handleCancel())

        // 拖拽功能 - 整个弹窗都可以拖拽
        const panel = document.getElementById('offset-controls-panel')
        if (panel) {
          panel.addEventListener('mousedown', this.handleDragStart)
        }
      }, 0)
    } else {
      portal.innerHTML = ''
    }
  }

  handleClick = async (e: Event) => {
    e.preventDefault()
    e.stopPropagation()

    if (!this.state.selectedShape) {
      alert('请先选中一个图形')
      return
    }

    let nextTool: LocalToolType = 'offset'

    if (!this.state.showControls) {
      const hasPreview = Path.hasOffsetPreview()
      const currentOffset = Path.getCurrentOffset()

      if (hasPreview) {
        this.setState({
          showControls: true,
          isActive: true,
          offsetValue: currentOffset,
          hasPreview: true,
        })
      } else {
        const success = await Path.updateSelectedData({ pathOffset: 10 })
        if (success) {
          this.setState({
            showControls: true,
            isActive: true,
            offsetValue: 10,
            hasPreview: true,
          })
        }
      }

      toolbarState.setActiveTool('offset')
      nextTool = 'offset'
      setTimeout(() => this.renderControlsToPortal(), 0) // 延迟渲染到Portal
    } else {
      this.setState({
        showControls: false,
        isActive: false,
      })
      toolbarState.setActiveTool(null)
      nextTool = null
      setTimeout(() => this.renderControlsToPortal(), 0) // 清空Portal
    }

    const event = new CustomEvent('tool-changed', {
      detail: { tool: nextTool },
      bubbles: true,
    })
    document.dispatchEvent(event)
  }

  handleDocumentClick = (e: Event) => {
    const target = e.target as HTMLElement
    const offsetContainer = target.closest('.offset-tool-container')
    const offsetControlsPanel = target.closest('#offset-controls-panel')

    if (!offsetContainer && !offsetControlsPanel && this.state.showControls) {
      this.setState({ showControls: false })
      if (this.state.isActive) {
        toolbarState.setActiveTool(null)
        const ev = new CustomEvent('tool-changed', { detail: { tool: null }, bubbles: true })
        document.dispatchEvent(ev)
      }
    }
  }

  handleSliderChange = (e: Event) => {
    const value = parseInt((e.target as HTMLInputElement).value)
    this.updateOffset(value)
  }

  handleInputChange = (e: Event) => {
    const value = parseInt((e.target as HTMLInputElement).value) || 0
    this.updateOffset(value)
  }

  handlePresetClick = async (value: number) => {
    // 预设按钮点击时，直接更新并重新渲染Portal
    this.setState({
      offsetValue: value,
      hasPreview: value !== 0,
    })

    if (this.state.selectedShape) {
      const success = await Path.updateSelectedData({ pathOffset: value })
      if (success) {
        this.setState({ hasPreview: Path.hasOffsetPreview() })
      }
    }

    // 预设按钮点击后重新渲染Portal，确保按钮状态正确
    setTimeout(() => this.renderControlsToPortal(), 0)
  }

  updateOffset = async (value: number) => {
    this.setState({
      offsetValue: value,
      hasPreview: value !== 0,
    })

    if (this.state.selectedShape) {
      const success = await Path.updateSelectedData({ pathOffset: value })
      if (success) {
        this.setState({ hasPreview: Path.hasOffsetPreview() })
      }
    }

    // 立即更新Portal显示
    this.updatePortalDisplay(value)

    // 检查是否需要重新渲染Portal（为了按钮状态）
    const hasPreview = value !== 0
    const currentHasButtons = !!document.getElementById('commit-btn')
    if (hasPreview !== currentHasButtons) {
      setTimeout(() => this.renderControlsToPortal(), 0)
    }
  }

  private updatePortalDisplay(value: number) {
    // 更新显示文本
    const offsetLabel = document.querySelector('#offset-controls-panel span')
    if (offsetLabel) {
      offsetLabel.textContent = `Offset: ${value}px ${
        value > 0 ? 'outward' : value < 0 ? 'inward' : ''
      }`
    }

    // 同步所有输入控件的值（但不触发事件）
    const slider = document.querySelector(
      '#offset-controls-panel input[type="range"]'
    ) as HTMLInputElement
    const numberInput = document.querySelector(
      '#offset-controls-panel input[type="number"]'
    ) as HTMLInputElement

    if (slider && slider.value !== value.toString()) {
      slider.value = value.toString()
    }

    if (numberInput && numberInput.value !== value.toString()) {
      numberInput.value = value.toString()
    }

    // 不在这里检查按钮状态，由调用方决定是否需要重新渲染
  }

  handleCommit = () => {
    if (!this.state.hasPreview) return

    const success = Path.commitOffset()
    if (success) {
      this.setState({
        hasPreview: false,
        offsetValue: 0,
        showControls: false,
        isActive: false,
      })
      toolbarState.setActiveTool(null)
      const ev = new CustomEvent('tool-changed', { detail: { tool: null }, bubbles: true })
      document.dispatchEvent(ev)
      // 清空Portal
      setTimeout(() => this.renderControlsToPortal(), 0)
    }
  }

  handleCancel = () => {
    if (!this.state.hasPreview) return

    const success = Path.cancelOffset()
    if (success) {
      this.setState({
        hasPreview: false,
        offsetValue: 0,
        showControls: false,
        isActive: false,
      })
      toolbarState.setActiveTool(null)
      const ev = new CustomEvent('tool-changed', { detail: { tool: null }, bubbles: true })
      document.dispatchEvent(ev)
      // 清空Portal
      setTimeout(() => this.renderControlsToPortal(), 0)
    }
  }

  override render() {
    const { isActive, selectedShape } = this.state
    const isDisabled = !selectedShape

    return (
      <div className="offset-tool-container">
        <div
          className={`offset-tool ${isActive ? 'active' : ''} ${isDisabled ? 'disabled' : ''}`}
          onClick={this.handleClick}
          title={isDisabled ? '请先选中一个图形' : '偏移工具'}
          aria-label="偏移工具"
          role="button"
        >
          {/* 更醒目的图标：实心内方块 + 外框 + 四向粗连线 & 菱形箭头 */}
          <svg className="icon" viewBox="0 0 129 129" xmlns="http://www.w3.org/2000/svg">
            {/* 外框（半透明描边，体现“原始轮廓”） */}
            <rect
              x="16"
              y="16"
              width="97"
              height="97"
              rx="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="12"
              opacity="0.45"
            />

            {/* 内块（实心高对比，体现“偏移后形状”） */}
            <rect
              x="40"
              y="40"
              width="49"
              height="49"
              rx="10"
              fill="currentColor"
              fillOpacity="0.95"
            />

            {/* 连线：从内块中心到四周，粗线条更醒目 */}
            <line
              x1="64.5"
              y1="40"
              x2="64.5"
              y2="26"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <line
              x1="64.5"
              y1="89"
              x2="64.5"
              y2="103"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <line
              x1="40"
              y1="64.5"
              x2="26"
              y2="64.5"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <line
              x1="89"
              y1="64.5"
              x2="103"
              y2="64.5"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
            />

            {/* 四向菱形箭头（填充实心，强调“向外/向内偏移”） */}
            <rect
              x="58.5"
              y="18"
              width="12"
              height="12"
              transform="rotate(45 64.5 24)"
              fill="currentColor"
            />
            <rect
              x="58.5"
              y="99"
              width="12"
              height="12"
              transform="rotate(45 64.5 105)"
              fill="currentColor"
            />
            <rect
              x="18"
              y="58.5"
              width="12"
              height="12"
              transform="rotate(45 24 64.5)"
              fill="currentColor"
            />
            <rect
              x="99"
              y="58.5"
              width="12"
              height="12"
              transform="rotate(45 105 64.5)"
              fill="currentColor"
            />
          </svg>
          {/* 仅图标，无文字 */}
        </div>

        {/* 控制面板现在通过Portal渲染到body */}
      </div>
    )
  }
}
