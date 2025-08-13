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
  // 使用椭圆近似，基准宽60高52，方便与 Path 模块的缩放计算对齐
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
  // 基准对角线，从原点到(60,52)，方便按 dx/dy 缩放成任意角度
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
    if (this.state.isActive) {
      // 如果已激活，则取消激活
      toolbarState.setActiveTool(null)
      const event = new CustomEvent('tool-changed', {
        detail: { tool: null },
        bubbles: true,
      })
      document.dispatchEvent(event)
    } else {
      // 如果未激活，则激活并默认使用矩形
      const defaultShape = this.state.selectedShape
      toolbarState.setActiveTool(defaultShape as LocalToolType)

      // 触发工具变化事件
      const event = new CustomEvent('tool-changed', {
        detail: { tool: defaultShape },
        bubbles: true,
      })
      document.dispatchEvent(event)

      // 默认启动矩形绘制
      const shapeData = SHAPE_DEFINITIONS[defaultShape as keyof typeof SHAPE_DEFINITIONS]
      if (shapeData) {
        Path.startDrawing(shapeData)
      }
    }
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

  // 根据选中的形状返回对应的SVG图标
  getShapeIcon = (shapeType: string) => {
    switch (shapeType) {
      case 'rectangle':
        return (
          <path
            d="M10.7493 10.7493H118.249V118.249H10.7493V10.7493ZM21.4993 21.4993V107.499H107.499V21.4993H21.4993Z"
            fill="currentColor"
            fillOpacity="0.9"
          />
        )
      case 'circle':
        return (
          <circle
            cx="58.5"
            cy="58.5"
            r="48"
            stroke="currentColor"
            strokeWidth="10"
            fill="none"
            fillOpacity="0.9"
          />
        )
      case 'triangle':
        return (
          <path
            d="M58.5 10 L108.5 100 L8.5 100 Z"
            stroke="currentColor"
            strokeWidth="10"
            fill="none"
            fillOpacity="0.9"
          />
        )
      case 'line':
        return (
          <line
            x1="10"
            y1="107"
            x2="107"
            y2="10"
            stroke="currentColor"
            strokeWidth="10"
            fillOpacity="0.9"
          />
        )
      default:
        return (
          <path
            d="M10.7493 10.7493H118.249V118.249H10.7493V10.7493ZM21.4993 21.4993V107.499H107.499V21.4993H21.4993Z"
            fill="currentColor"
            fillOpacity="0.9"
          />
        )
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
          <span>图形</span>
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
                <rect
                  x="3"
                  y="6"
                  width="18"
                  height="12"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
              </svg>
              <span>矩形</span>
            </div>
            <div className="dropdown-item" onClick={() => this.handleShapeSelect('circle')}>
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" fill="none" />
              </svg>
              <span>圆形</span>
            </div>
            <div className="dropdown-item" onClick={() => this.handleShapeSelect('triangle')}>
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2 L22 20 L2 20 Z" stroke="currentColor" strokeWidth="2" fill="none" />
              </svg>
              <span>三角形</span>
            </div>
            <div className="dropdown-item" onClick={() => this.handleShapeSelect('line')}>
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <line x1="3" y1="21" x2="21" y2="3" stroke="currentColor" strokeWidth="2" />
              </svg>
              <span>直线</span>
            </div>
          </div>
        )}
      </div>
    )
  }
}
