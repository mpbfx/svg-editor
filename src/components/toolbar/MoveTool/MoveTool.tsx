import { tag, Component } from 'omi'

import cssString from '@/components/toolbar/MoveTool/MoveTool.css?raw'
import { toolbarState, LocalToolType } from '@/components/toolbar/ToolbarState'
import { recordPerf } from '@/utils/localPerf'

interface MoveToolState {
  isActive: boolean
  showDropdown: boolean
  selectedTool: 'move' | 'hand' | 'canvas-pan'
}

@tag('move-tool')
export default class MoveTool extends Component<Record<string, never>, MoveToolState> {
  static css = cssString
  private unsubscribe?: () => void

  state: MoveToolState = {
    isActive: false,
    showDropdown: false,
    selectedTool: 'move',
  }

  override install() {
    const currentTool = toolbarState.getActiveTool()
    const isMoveToolActive = ['move', 'hand', 'canvas-pan'].includes(currentTool || '')
    this.setState({
      isActive: isMoveToolActive,
      selectedTool: isMoveToolActive ? (currentTool as 'move' | 'hand' | 'canvas-pan') : 'move',
    })
    this.unsubscribe = toolbarState.subscribe((activeTool: LocalToolType) => {
      const isMoveToolActive = ['move', 'hand', 'canvas-pan'].includes(activeTool || '')
      this.setState({
        isActive: isMoveToolActive,
        selectedTool: isMoveToolActive
          ? (activeTool as 'move' | 'hand' | 'canvas-pan')
          : this.state.selectedTool,
      })
    })
    document.addEventListener('click', this.handleDocumentClick)
  }

  override uninstall() {
    this.unsubscribe?.()
    document.removeEventListener('click', this.handleDocumentClick)
  }

  handleClick = () => {
    const newTool = this.state.isActive ? null : this.state.selectedTool
    toolbarState.setActiveTool(newTool)
    const startTime = performance.now()
    const event = new CustomEvent('tool-changed', {
      detail: { tool: newTool },
      bubbles: true,
    })
    document.dispatchEvent(event)
    requestAnimationFrame(() => {
      const duration = performance.now() - startTime
      recordPerf('interaction.tool.switch', duration, {
        from: this.state.isActive ? this.state.selectedTool : 'other',
        to: this.state.isActive ? 'other' : this.state.selectedTool,
      })
    })
  }

  handleDropdownClick = (e: Event) => {
    e.stopPropagation()
    this.setState({ showDropdown: !this.state.showDropdown })
  }

  handleToolSelect = (tool: 'move' | 'hand' | 'canvas-pan') => {
    toolbarState.setActiveTool(tool as LocalToolType)
    const event = new CustomEvent('tool-changed', {
      detail: { tool },
      bubbles: true,
    })
    document.dispatchEvent(event)
    this.setState({ showDropdown: false, selectedTool: tool, isActive: true })
  }

  handleDocumentClick = (_e: Event) => {
    if (this.state.showDropdown) {
      this.setState({ showDropdown: false })
    }
  }

  getToolIcon = (toolType: 'move' | 'hand' | 'canvas-pan') => {
    switch (toolType) {
      case 'hand':
        return (
          <path
            d="M15.1667 34.125C15.1667 17.3724 28.7474 3.79166 45.5 3.79166C62.2526 3.79166 75.8333 17.375 75.8333 34.125V56.875C75.8333 73.6276 62.2526 87.2083 45.5 87.2083C28.7474 87.2083 15.1667 73.6276 15.1667 56.875V34.125ZM41.7083 11.6895C30.9487 13.4947 22.75 22.8524 22.75 34.125H41.7083V11.6895ZM49.2917 11.6895V34.125H68.25C68.25 22.8524 60.0513 13.4947 49.2917 11.6895ZM68.25 41.7083H22.75V56.875C22.75 69.4395 32.9355 79.625 45.5 79.625C58.0645 79.625 68.25 69.4395 68.25 56.875V41.7083Z"
            fill="currentColor"
            fillOpacity="0.95"
          />
        )
      case 'canvas-pan':
        return (
          <path
            d="M12 2L2 7L12 12L22 7L12 2ZM2 17L12 22L22 17L12 12L2 17ZM2 27L12 32L22 27L12 22L2 27Z"
            fill="currentColor"
            fillOpacity="0.9"
          />
        )
      case 'move':
      default:
        return (
          <path
            d="M5.29318 58.5L26.8125 36.9807L33.7068 43.875L23.9568 53.625H53.625V23.9568L43.875 33.7068L36.9807 26.8125L58.5 5.29324L80.0193 26.8125L73.125 33.7068L63.375 23.9568V53.625H93.0432L83.2932 43.875L90.1875 36.9807L111.707 58.5L90.1875 80.0193L83.2932 73.125L93.0432 63.375H63.375V93.0432L73.125 83.2932L80.0193 90.1875L58.5 111.707L36.9807 90.1875L43.875 83.2932L53.625 93.0432V63.375H23.9567L33.7068 73.125L26.8125 80.0193L5.29318 58.5Z"
            fill="currentColor"
            fillOpacity="0.95"
          />
        )
    }
  }

  override render() {
    const { isActive, showDropdown, selectedTool } = this.state
    return (
      <div className="move-tool-container">
        <div
          className={`move-tool ${isActive ? 'active' : ''}`}
          onClick={this.handleClick}
          role="button"
          aria-label="移动工具"
          title="移动工具 (Move)"
        >
          <svg
            className="icon"
            viewBox={
              selectedTool === 'hand'
                ? '0 0 91 91'
                : selectedTool === 'canvas-pan'
                ? '0 0 24 34'
                : '0 0 117 117'
            }
            xmlns="http://www.w3.org/2000/svg"
          >
            {this.getToolIcon(selectedTool)}
          </svg>

          <button
            className="dropdown-arrow-btn"
            title="切换工具"
            aria-label="切换工具"
            onClick={this.handleDropdownClick}
          >
            <svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg">
              <path
                d="M30 39.2105L17.6256 26.8361L21.1611 23.3006L30 32.1394L38.8388 23.3006L42.3743 26.8361L30 39.2105Z"
                fill="currentColor"
                fillOpacity="0.95"
              />
            </svg>
          </button>
        </div>

        {showDropdown && (
          <div className="dropdown-menu" role="menu">
            <button
              className={`dropdown-item ${selectedTool === 'move' ? 'selected' : ''}`}
              onClick={() => this.handleToolSelect('move')}
              title="移动"
              aria-label="移动"
            >
              <svg viewBox="0 0 117 117" xmlns="http://www.w3.org/2000/svg">
                {this.getToolIcon('move')}
              </svg>
            </button>

            <button
              className={`dropdown-item ${selectedTool === 'hand' ? 'selected' : ''}`}
              onClick={() => this.handleToolSelect('hand')}
              title="手形"
              aria-label="手形"
            >
              <svg viewBox="0 0 91 91" xmlns="http://www.w3.org/2000/svg">
                {this.getToolIcon('hand')}
              </svg>
            </button>
            <div className="dropdown-item" onClick={() => this.handleToolSelect('canvas-pan')}>
              <svg viewBox="0 0 24 34" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M12 2L2 7L12 12L22 7L12 2ZM2 17L12 22L22 17L12 12L2 17ZM2 27L12 32L22 27L12 22L2 27Z"
                  fill="currentColor"
                  fillOpacity="0.9"
                />
              </svg>
            </div>
          </div>
        )}
      </div>
    )
  }
}
