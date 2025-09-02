import { tag, Component } from 'omi'

import { initAutoSave } from '@/store/autoSave'
import {
  historyItems,
  currentHistoryIndex,
  jumpToHistory,
  restoreFromStorage,
  deleteHistoryItem,
} from '@/store/historyState'
import { initializePageManager } from '@/store/pageManager'

interface HistoryPanelState {
  isPanelOpen: boolean
}

@tag('history-panel')
export default class HistoryPanel extends Component<any, HistoryPanelState> {
  static css = `
    .history-panel {
      width: 100%;
      background-color: #ffffff;
      display: flex;
      flex-direction: column;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 13px;
      color: #202124;
      border-radius: 8px;
      box-shadow: 0 1px 3px rgba(60, 64, 67, 0.08);
      position: relative;
      z-index: 10;
      max-height: 48px;
      transition: max-height 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      overflow: hidden;
    }

    .history-panel.expanded {
      max-height: 400px;
      box-shadow: 0 4px 12px rgba(60, 64, 67, 0.15);
      overflow-y: auto;
    }

    .panel-header {
      padding: 10px 14px;
      border-bottom: 1px solid #e8eaed;
      font-weight: 500;
      font-size: 13px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      background-color: #ffffff;
      cursor: pointer;
      border-radius: 8px 8px 0 0;
    }

    .panel-header:hover {
      background-color: #f8f9fa;
    }

    .history-dropdown-container {
      position: relative;
      background-color: #ffffff;
      border-radius: 0 0 8px 8px;
      flex: 1;
      min-height: 0; /* 允许flex子项缩小 */
    }

    .history-list {
      background-color: #ffffff;
      border-radius: 0 0 8px 8px;
      /* 移除overflow和max-height，让父容器统一处理滚动 */
    }

    .history-item {
      padding: 10px 14px;
      cursor: pointer;
      border-bottom: 1px solid #f1f3f4;
      transition: all 0.15s ease;
      display: flex;
      align-items: center;
      justify-content: space-between;
      position: relative;
      font-size: 13px;
    }

    .history-item:last-child {
      border-bottom: none;
    }

    .history-item-content {
      display: flex;
      align-items: center;
      flex: 1;
      gap: 10px;
    }

    .history-item:hover {
      background-color: #f8f9fa;
    }

    .history-item.active {
      background-color: #e3f2fd;
      border-left: 3px solid #1a73e8;
      padding-left: 11px;
      font-weight: 500;
    }

    .history-index {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background-color: #f1f3f4;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 500;
      color: #5f6368;
      flex-shrink: 0;
    }

    .history-item.active .history-index {
      background-color: #1a73e8;
      color: #ffffff;
    }

    .history-description {
      flex: 1;
      color: #202124;
      font-weight: 400;
      line-height: 1.4;
    }

    .empty-history {
      padding: 24px 14px;
      text-align: center;
      color: #9aa0a6;
      font-size: 13px;
      font-weight: 400;
    }

    .clear-history {
      padding: 12px 14px;
      border-top: 1px solid #e8eaed;
      background-color: #f8f9fa;
      border-radius: 0 0 8px 8px;
    }

    .clear-btn {
      width: 100%;
      padding: 8px 12px;
      background-color: #ffffff;
      border: 1px solid #dadce0;
      border-radius: 6px;
      cursor: pointer;
      color: #5f6368;
      transition: all 0.2s ease;
      font-size: 12px;
      font-weight: 500;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }

    .clear-btn:hover {
      background-color: #f8f9fa;
      border-color: #bdc1c6;
      color: #202124;
    }

    .header-title {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .header-actions {
      display: flex;
      gap: 4px;
    }

    .header-btn {
      background: none;
      border: none;
      cursor: pointer;
      font-size: 14px;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      color: #5f6368;
      transition: all 0.15s ease;
    }

    .header-btn:hover {
      background-color: #f1f5f9;
    }

    .delete-btn {
      background: none;
      border: none;
      cursor: pointer;
      color: #ea4335;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 12px;
      transition: all 0.15s ease;
      opacity: 0;
      margin-left: 8px;
      font-weight: 500;
    }

    .history-item:hover .delete-btn {
      opacity: 1;
    }

    .delete-btn:hover {
      background-color: #fce8e6;
      color: #d93025;
    }

    .close-dropdown-btn {
      position: absolute;
      top: 8px; /* 相对于history-dropdown-container的顶部 */
      right: 8px;
      z-index: 1002; /* 超高z-index确保始终在最顶层 */
      background: #ffffff;
      border: 1px solid #dadce0;
      cursor: pointer;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      color: #5f6368;
      transition: all 0.2s ease;
      box-shadow: 0 1px 3px rgba(60, 64, 67, 0.08);
      pointer-events: auto; /* 确保按钮可以接收点击事件 */
    }

    .close-dropdown-btn:hover {
      background-color: #f8f9fa;
      border-color: #bdc1c6;
      color: #202124;
      transform: scale(1.05);
      box-shadow: 0 2px 8px rgba(60, 64, 67, 0.15);
    }

    .close-dropdown-btn:active {
      transform: scale(0.95);
    }

    /* 简化滚动条样式 */
    .history-panel.expanded::-webkit-scrollbar {
      width: 8px;
    }

    .history-panel.expanded::-webkit-scrollbar-track {
      background: #f1f3f4;
    }

    .history-panel.expanded::-webkit-scrollbar-thumb {
      background: #dadce0;
      border-radius: 4px;
    }

    .history-panel.expanded::-webkit-scrollbar-thumb:hover {
      background: #bdc1c6;
    }
  `

  state: HistoryPanelState = {
    isPanelOpen: false,
  }

  async installed() {
    // 初始化页面管理器（会恢复页面数据和历史记录）
    await initializePageManager()
    // 初始化自动保存系统
    initAutoSave()
    // 兼容旧的恢复函数
    await restoreFromStorage()
  }

  handleJumpToHistory = (index: number) => {
    jumpToHistory(index)
    // 触发自定义事件，通知Layout显示demo区域
    const event = new CustomEvent('history-item-selected', {
      detail: { index: index },
    })
    this.host?.dispatchEvent(event)
  }

  handleDeleteHistory = (index: number, event: Event) => {
    event.stopPropagation() // 阻止事件冒泡，避免触发跳转
    if (confirm('确定要删除这条历史记录吗？')) {
      deleteHistoryItem(index)
      this.update() // 强制更新组件
    }
  }

  togglePanel = () => {
    this.state.isPanelOpen = !this.state.isPanelOpen
    this.update()

    // 触发自定义事件，通知Layout切换demo区域显示
    const event = new CustomEvent('history-panel-toggled', {
      detail: { isOpen: this.state.isPanelOpen },
    })
    this.host?.dispatchEvent(event)
  }

  closePanel = () => {
    this.state.isPanelOpen = false
    this.update()

    // 触发自定义事件，通知Layout切换demo区域显示
    const event = new CustomEvent('history-panel-toggled', {
      detail: { isOpen: false },
    })
    this.host?.dispatchEvent(event)
  }

  render() {
    return (
      <div class={`history-panel ${this.state.isPanelOpen ? 'expanded' : ''}`}>
        <div>
          <div class="panel-header">
            <div class="header-title">
              <svg
                style="width: 16px; height: 16px; color: #5f6368;"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M12 8V12L15 15M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M12 3V6M21 12H18M12 21V18M3 12H6"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span style="margin-left: 8px; font-weight: 500; color: #202124;">历史记录</span>
            </div>
            <div class="header-actions">
              <button
                class="header-btn"
                onClick={this.togglePanel}
                title={this.state.isPanelOpen ? '收起历史记录' : '展开历史记录'}
              >
                <svg
                  style="width: 14px; height: 14px;"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d={this.state.isPanelOpen ? 'M18 12H6' : 'M12 6V18M18 12H6'}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </div>

          {this.state.isPanelOpen && (
            <div class="history-dropdown-container">
              {/* 下拉框关闭按钮 - 固定在右上角 */}
              <button class="close-dropdown-btn" onClick={this.closePanel} title="关闭历史记录">
                <svg
                  style="width: 16px; height: 16px;"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M18 6L6 18M6 6L18 18"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <div class="history-list">
                {historyItems.value.length === 0 ? (
                  <div class="empty-history">暂无历史记录</div>
                ) : (
                  [...historyItems.value].reverse().map((item, reversedIndex) => {
                    const index = historyItems.value.length - 1 - reversedIndex
                    return (
                      <div
                        class={`history-item ${
                          currentHistoryIndex.value === index ? 'active' : ''
                        }`}
                      >
                        <div
                          class="history-item-content"
                          onClick={() => this.handleJumpToHistory(index)}
                        >
                          <div class="history-index">{index + 1}</div>
                          <div class="history-description">{item.description}</div>
                        </div>
                        <button
                          class="delete-btn"
                          onClick={e => this.handleDeleteHistory(index, e)}
                          title="删除历史记录"
                        >
                          ×
                        </button>
                      </div>
                    )
                  })
                )}
                {/* 初始状态 */}
                <div
                  class={`history-item ${currentHistoryIndex.value === -1 ? 'active' : ''}`}
                  onClick={() => this.handleJumpToHistory(-1)}
                >
                  <div class="history-item-content">
                    <div class="history-index">
                      <svg
                        style="width: 12px; height: 12px;"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
                      </svg>
                    </div>
                    <div class="history-description">初始状态</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }
}
