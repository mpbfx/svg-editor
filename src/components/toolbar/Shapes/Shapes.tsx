import { tag, Component } from 'omi'

import Path from '../../ShapeCanvas/Path/path'

import cssString from '@/components/toolbar/Shapes/Shapes.css?raw'
import { toolbarState, LocalToolType } from '@/components/toolbar/ToolbarState'

interface ShapesState {
  isActive: boolean
  showDropdown: boolean
  selectedShape: string
}

const RECTANGLE_SHAPE = {
  id: 'rectangle',
  name: 'rectangle',
  type: 'path',
  attrs: {
    d: 'M0 0 H60 V52 H0 Z',
    fill: '#add8e6',
    stroke: '#0000ff',
    strokeWidth: 3,
  },
}

const CIRCLE_SHAPE = {
  id: 'circle',
  name: 'circle',
  type: 'path',
  attrs: {
    d: 'M30,26 m-30,0 a30,26 0 1,0 60,0 a30,26 0 1,0 -60,0',
    fill: '#90ee90',
    stroke: '#008000',
    strokeWidth: 3,
  },
}

const LINE_SHAPE = {
  id: 'line',
  name: 'line',
  type: 'path',
  attrs: {
    d: 'M0 0 L60 52',
    fill: '#000000',
    stroke: '#333333',
    strokeWidth: 3,
  },
}

const TRIANGLE_SHAPE = {
  id: 'triangle',
  name: 'triangle',
  type: 'path',
  attrs: {
    d: 'M30 0 L60 52 L0 52 Z',
    fill: '#0000ff',
    stroke: '#00008b',
    strokeWidth: 3,
    shadowColor: 'rgba(0,0,0,0.2)',
    shadowBlur: 4,
  },
}

@tag('shapes-tool')
export default class Shapes extends Component<Record<string, never>, ShapesState> {
  // 局部作用域的 css
  static css = cssString

  private unsubscribe?: () => void

  state: ShapesState = {
    isActive: false,
    showDropdown: false,
    selectedShape: 'rectangle',
  }

  override install() {
    // 立即检查当前状态
    const currentTool = toolbarState.getActiveTool()
    const isShapeTool = ['shapes', 'rectangle', 'circle', 'triangle', 'line'].includes(
      currentTool || ''
    )
    this.setState({
      isActive: isShapeTool,
      selectedShape: isShapeTool && currentTool !== 'shapes' ? currentTool : 'rectangle',
    })

    // 订阅状态变化
    this.unsubscribe = toolbarState.subscribe((activeTool: LocalToolType) => {
      const isShapeToolActive = ['shapes', 'rectangle', 'circle', 'triangle', 'line'].includes(
        activeTool || ''
      )
      this.setState({
        isActive: isShapeToolActive,
        selectedShape:
          isShapeToolActive && activeTool !== 'shapes' ? activeTool : this.state.selectedShape,
      })
    })

    // 添加文档点击事件监听器
    document.addEventListener('click', this.handleDocumentClick)
  }

  override uninstall() {
    this.unsubscribe?.()
    // 移除文档点击事件监听器
    document.removeEventListener('click', this.handleDocumentClick)
  }

  handleClick = () => {
    const newTool = this.state.isActive ? null : 'shapes'
    toolbarState.setActiveTool(newTool as LocalToolType)

    // 触发工具变化事件
    const event = new CustomEvent('tool-changed', {
      detail: { tool: newTool },
      bubbles: true,
    })
    document.dispatchEvent(event)
  }

  handleDropdownClick = (e: Event) => {
    e.stopPropagation() // 阻止事件冒泡，避免触发主按钮的点击事件
    this.setState({ showDropdown: !this.state.showDropdown })
  }

  handleShapeSelect = (shapeType: string) => {
    // 设置选中的形状类型
    toolbarState.setActiveTool(shapeType as LocalToolType)

    // 触发工具变化事件，包含形状类型信息
    const event = new CustomEvent('tool-changed', {
      detail: { tool: shapeType },
      bubbles: true,
    })
    document.dispatchEvent(event)

    const shape =
      shapeType === 'rectangle'
        ? RECTANGLE_SHAPE
        : shapeType === 'circle'
        ? CIRCLE_SHAPE
        : shapeType === 'line'
        ? LINE_SHAPE
        : TRIANGLE_SHAPE
    Path.startDrawing(shape)

    // 更新选中的形状并关闭下拉列表
    this.setState({
      showDropdown: false,
      selectedShape: shapeType,
    })
  }

  // 点击外部关闭下拉列表
  handleDocumentClick = (_e: Event) => {
    if (this.state.showDropdown) {
      this.setState({ showDropdown: false })
    }
  }

  // ► 更醒目的实心图标（保持 117 视窗）
  getShapeIcon = (shapeType: string) => {
    switch (shapeType) {
      case 'rectangle':
        return (
          <rect
            x="18"
            y="18"
            width="81"
            height="81"
            rx="6"
            fill="currentColor"
            fillOpacity="0.95"
          />
        )
      case 'circle':
        return <circle cx="58.5" cy="58.5" r="40" fill="currentColor" fillOpacity="0.95" />
      case 'triangle':
        return <path d="M58.5 18 L100 99 H17 Z" fill="currentColor" fillOpacity="0.95" />
      case 'line':
        // 用旋转矩形代替细线，更显眼
        return (
          <rect
            x="25"
            y="54"
            width="72"
            height="10"
            rx="3"
            transform="rotate(-45 25 54)"
            fill="currentColor"
            fillOpacity="0.95"
          />
        )
      default:
        return (
          <rect
            x="18"
            y="18"
            width="81"
            height="81"
            rx="6"
            fill="currentColor"
            fillOpacity="0.95"
          />
        )
    }
  }

  // 下拉里的小图标（同样改为实心，去掉文字）
  getDropdownIcon = (shapeType: string) => {
    switch (shapeType) {
      case 'rectangle':
        return <rect x="3" y="5" width="18" height="14" rx="2" fill="currentColor" />
      case 'circle':
        return <circle cx="12" cy="12" r="8" fill="currentColor" />
      case 'triangle':
        return <path d="M12 5 L20 19 H4 Z" fill="currentColor" />
      case 'line':
        return (
          <rect
            x="5"
            y="11"
            width="14"
            height="2.5"
            rx="1.25"
            transform="rotate(-45 5 11)"
            fill="currentColor"
          />
        )
      default:
        return <rect x="3" y="5" width="18" height="14" rx="2" fill="currentColor" />
    }
  }

  override render() {
    const { isActive, showDropdown, selectedShape } = this.state

    return (
      <div className="shapes-tool-container">
        <div className={`shapes-tool ${isActive ? 'active' : ''}`} onClick={this.handleClick}>
          <svg
            className="icon"
            viewBox="0 0 117 117"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {this.getShapeIcon(selectedShape)}
          </svg>

          {/* 去掉“图形”文字，只保留图标与箭头 */}
          <svg
            viewBox="0 0 60 60"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="dropdown-arrow"
            onClick={this.handleDropdownClick}
          >
            <path
              d="M30 39.2105L17.6256 26.8361L21.1611 23.3006L30 32.1394L38.8388 23.3006L42.3743 26.8361L30 39.2105Z"
              fill="currentColor"
              fillOpacity="0.9"
            />
          </svg>
        </div>

        {showDropdown && (
          <div className="dropdown-menu">
            <div className="dropdown-item" onClick={() => this.handleShapeSelect('rectangle')}>
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                {this.getDropdownIcon('rectangle')}
              </svg>
              {/* 去掉文字 */}
            </div>
            <div className="dropdown-item" onClick={() => this.handleShapeSelect('circle')}>
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                {this.getDropdownIcon('circle')}
              </svg>
            </div>
            <div className="dropdown-item" onClick={() => this.handleShapeSelect('triangle')}>
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                {this.getDropdownIcon('triangle')}
              </svg>
            </div>
            <div className="dropdown-item" onClick={() => this.handleShapeSelect('line')}>
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                {this.getDropdownIcon('line')}
              </svg>
            </div>
          </div>
        )}
      </div>
    )
  }
}
