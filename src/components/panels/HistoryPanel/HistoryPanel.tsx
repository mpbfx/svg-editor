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
      width: 280px;
      background-color: #ffffff;
      display: flex;
      flex-direction: column;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 14px;
      color: #333333;
      border-radius: 4px;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
      position: relative;
      z-index: 10;
      max-height: 60px;
      transition: max-height 0.3s ease;
    }

    .history-panel.expanded {
      max-height: 500px;
    }

    .panel-header {
      padding: 8px 12px;
      border-bottom: 1px solid #f3f4f6;
      font-weight: 600;
      font-size: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }


    .history-list {
      flex: 1;
      overflow-y: auto;
      max-height: 320px;
      padding: 4px 0;
      position: absolute;
      width: 100%;
      background-color: white;
    }

    .history-item {
      padding: 8px 12px;
      cursor: pointer;
      border-bottom: 1px solid #f3f4f6;
      transition: background-color 0.2s;
      display: flex;
      align-items: center;
      justify-content: space-between;
      position: relative;
      min-height: 40px;
    }

    .history-item-content {
      display: flex;
      align-items: center;
      flex: 1;
    }

    .history-item:hover {
      background-color: #f8fafc;
    }

    .history-item.active {
      background-color: #dbeafe;
      font-weight: 500;
    }

    .history-index {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background-color: #e0e7ff;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-right: 8px;
      font-size: 10px;
    }

    .history-item.active .history-index {
      background-color: #8b5cf6;
      color: white;
    }

    .empty-history {
      padding: 12px;
      text-align: center;
      color: #94a3b8;
      font-size: 12px;
    }

    .clear-history {
      padding: 12px;
      border-top: 1px solid #f3f4f6;
    }

    .clear-btn {
      width: 100%;
      padding: 6px;
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      cursor: pointer;
      color: #64748b;
      transition: all 0.2s;
      font-size: 12px;
    }

    .clear-btn:hover {
      background-color: #f1f5f9;
      border-color: #cbd5e1;
    }

    .header-title {
      display: flex;
      align-items: center;
    }

    .header-actions {
      display: flex;
      gap: 4px;
    }

    .header-btn {
      background: none;
      border: none;
      cursor: pointer;
      font-size: 16px;
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 4px;
      color: #64748b;
    }

    .header-btn:hover {
      background-color: #f1f5f9;
    }

    .delete-btn {
      background: none;
      border: none;
      cursor: pointer;
      color: #ef4444;
      padding: 2px 6px;
      border-radius: 3px;
      font-size: 12px;
      transition: all 0.2s;
      opacity: 0;
      margin-left: 8px;
    }

    .history-item:hover .delete-btn {
      opacity: 1;
    }

    .delete-btn:hover {
      background-color: #fee2e2;
      color: #dc2626;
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

  render() {
    return (
      <div class={`history-panel ${this.state.isPanelOpen ? 'expanded' : ''}`}>
        <div>
          <div class="panel-header">
            <div class="header-title">
              <svg
                fill="none"
                stroke="#8b5cf6"
                viewBox="0 0 24 24"
                style="width: 16px; height: 16px; margin-right: 6px;"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="1.5"
                  d="M11 17l-5-5m0 0l5-5m-5 5h12"
                />
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="1.5"
                  d="M3 12a9 9 0 1018 0 9 9 0 00-18 0z"
                />
              </svg>
              <span>历史记录</span>
            </div>
            <div class="header-actions">
              <button class="header-btn" onClick={this.togglePanel}>
                {this.state.isPanelOpen ? '−' : '+'}
              </button>
            </div>
          </div>

          {this.state.isPanelOpen && (
            <div class="history-list">
              {historyItems.value.length === 0 ? (
                <div class="empty-history">暂无历史记录</div>
              ) : (
                [...historyItems.value].reverse().map((item, reversedIndex) => {
                  const index = historyItems.value.length - 1 - reversedIndex
                  return (
                    <div
                      class={`history-item ${currentHistoryIndex.value === index ? 'active' : ''}`}
                    >
                      <div
                        class="history-item-content"
                        onClick={() => this.handleJumpToHistory(index)}
                      >
                        <div class="history-index">{index + 1}</div>
                        <div
                          class="history-description"
                          style="font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: normal; word-break: break-word; line-height: 1.3; max-height: 2.6em;"
                        >
                          {item.description}
                        </div>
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
                <div class="history-index">●</div>
                <div
                  class="history-description"
                  style="font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: normal; word-break: break-word; line-height: 1.3; max-height: 2.6em;"
                >
                  初始状态
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }
}
