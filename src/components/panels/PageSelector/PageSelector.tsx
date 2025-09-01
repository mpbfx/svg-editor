import { tag, Component } from 'omi'

import { switchToPage } from '@/store/pageManager'
import { pageList, createPage, deletePage, renamePage } from '@/store/pageState'

interface PageSelectorState {
  isDropdownOpen: boolean
  isRenaming: string | null
  newPageName: string
}

@tag('page-selector')
export default class PageSelector extends Component<any, PageSelectorState> {
  static css = `
    .page-selector {
      position: relative;
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 14px;
      color: #333333;
    }

    .page-dropdown {
      position: relative;
    }

    .page-current {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      background-color: #ffffff;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      cursor: pointer;
      transition: all 0.2s;
      min-width: 120px;
    }

    .page-current:hover {
      background-color: #f9fafb;
      border-color: #9ca3af;
    }

    .page-current.open {
      border-color: #3b82f6;
      box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.1);
    }

    .page-name {
      flex: 1;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .dropdown-arrow {
      transition: transform 0.2s;
      color: #6b7280;
      font-size: 12px;
    }

    .dropdown-arrow.open {
      transform: rotate(180deg);
    }

    .page-dropdown-menu {
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      background-color: #ffffff;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
      z-index: 50;
      max-height: 200px;
      overflow-y: auto;
      margin-top: 2px;
    }

    .page-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      cursor: pointer;
      transition: background-color 0.2s;
      border-bottom: 1px solid #f3f4f6;
    }

    .page-item:hover {
      background-color: #f8fafc;
    }

    .page-item.current {
      background-color: #dbeafe;
      font-weight: 500;
    }

    .page-item:last-child {
      border-bottom: none;
    }

    .page-item-icon {
      font-size: 14px;
      color: #6b7280;
    }

    .page-item-name {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .page-item-actions {
      display: flex;
      gap: 4px;
      opacity: 0;
      transition: opacity 0.2s;
    }

    .page-item:hover .page-item-actions {
      opacity: 1;
    }

    .page-item-btn {
      background: none;
      border: none;
      cursor: pointer;
      padding: 2px;
      font-size: 12px;
      color: #6b7280;
      border-radius: 3px;
      transition: all 0.2s;
    }

    .page-item-btn:hover {
      background-color: rgba(0, 0, 0, 0.05);
      color: #374151;
    }

    .page-item-btn.delete:hover {
      background-color: rgba(239, 68, 68, 0.1);
      color: #dc2626;
    }

    .create-page-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      background-color: #f0f9ff;
      border: 1px solid #bae6fd;
      border-radius: 6px;
      cursor: pointer;
      transition: all 0.2s;
      font-size: 13px;
      color: #0369a1;
      font-weight: 500;
    }

    .create-page-btn:hover {
      background-color: #e0f2fe;
      border-color: #7dd3fc;
    }

    .rename-input {
      flex: 1;
      background: none;
      border: none;
      outline: none;
      font-size: 14px;
      font-family: inherit;
      color: inherit;
    }

    .page-meta {
      font-size: 11px;
      color: #9ca3af;
      margin-left: auto;
    }
  `

  state: PageSelectorState = {
    isDropdownOpen: false,
    isRenaming: null,
    newPageName: '',
  }

  handleClickOutside = (e: MouseEvent) => {
    const target = e.target as Element
    const host = this.host
    if (host && !host.contains(target)) {
      this.setState({
        isDropdownOpen: false,
        isRenaming: null,
        newPageName: '',
      })
    }
  }

  installed() {
    document.addEventListener('click', this.handleClickOutside)
  }

  uninstalled() {
    document.removeEventListener('click', this.handleClickOutside)
  }

  toggleDropdown = () => {
    this.setState({
      isDropdownOpen: !this.state.isDropdownOpen,
      isRenaming: null,
      newPageName: '',
    })
  }

  selectPage = (pageId: string) => {
    if (switchToPage(pageId)) {
      this.setState({
        isDropdownOpen: false,
        isRenaming: null,
        newPageName: '',
      })
    }
  }

  createNewPage = () => {
    const newPage = createPage()
    switchToPage(newPage.id)
    this.setState({
      isDropdownOpen: false,
      isRenaming: null,
      newPageName: '',
    })
  }

  startRename = (pageId: string, currentName: string, e: Event) => {
    e.stopPropagation()
    this.setState({
      isRenaming: pageId,
      newPageName: currentName,
    })
    // 焦点到输入框
    setTimeout(() => {
      const input = this.host?.querySelector('.rename-input') as HTMLInputElement
      if (input) {
        input.focus()
        input.select()
      }
    }, 0)
  }

  confirmRename = (pageId: string) => {
    if (this.state.newPageName.trim()) {
      renamePage(pageId, this.state.newPageName.trim())
    }
    this.setState({
      isRenaming: null,
      newPageName: '',
    })
  }

  cancelRename = () => {
    this.setState({
      isRenaming: null,
      newPageName: '',
    })
  }

  deletePage = (pageId: string, e: Event) => {
    e.stopPropagation()
    if (pageList.value.length <= 1) {
      alert('至少需要保留一个页面')
      return
    }
    if (confirm('确定要删除这个页面吗？删除后无法恢复。')) {
      deletePage(pageId)
    }
  }

  handleRenameKeyDown = (e: KeyboardEvent, pageId: string) => {
    if (e.key === 'Enter') {
      this.confirmRename(pageId)
    } else if (e.key === 'Escape') {
      this.cancelRename()
    }
  }

  handleRenameInput = (e: Event) => {
    const input = e.target as HTMLInputElement
    this.setState({ newPageName: input.value })
  }

  render() {
    const currentPageData = pageList.value.find(p => p.isCurrent)
    const currentPageName = currentPageData?.name || '未知页面'

    return (
      <div class="page-selector">
        <div class="page-dropdown">
          <div
            class={`page-current ${this.state.isDropdownOpen ? 'open' : ''}`}
            onClick={this.toggleDropdown}
          >
            <span class="page-name">{currentPageName}</span>
            <span class={`dropdown-arrow ${this.state.isDropdownOpen ? 'open' : ''}`}>▼</span>
          </div>

          {this.state.isDropdownOpen && (
            <div class="page-dropdown-menu">
              {pageList.value.map(page => (
                <div
                  key={page.id}
                  class={`page-item ${page.isCurrent ? 'current' : ''}`}
                  onClick={() => this.selectPage(page.id)}
                >
                  <span class="page-item-icon">📄</span>
                  {this.state.isRenaming === page.id ? (
                    <input
                      type="text"
                      class="rename-input"
                      value={this.state.newPageName}
                      onInput={this.handleRenameInput}
                      onKeyDown={(e: KeyboardEvent) => this.handleRenameKeyDown(e, page.id)}
                      onBlur={() => this.confirmRename(page.id)}
                      onClick={(e: Event) => e.stopPropagation()}
                    />
                  ) : (
                    <>
                      <span class="page-item-name">{page.name}</span>
                      <span class="page-meta">
                        {page.elementCount}个元素 • {page.historyCount}条历史
                      </span>
                      <div class="page-item-actions">
                        <button
                          class="page-item-btn"
                          title="重命名"
                          onClick={(e: Event) => this.startRename(page.id, page.name, e)}
                        >
                          ✎
                        </button>
                        {pageList.value.length > 1 && (
                          <button
                            class="page-item-btn delete"
                            title="删除"
                            onClick={(e: Event) => this.deletePage(page.id, e)}
                          >
                            🗑
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <button class="create-page-btn" onClick={this.createNewPage} title="创建新页面">
          <span>+</span>
          <span>新页面</span>
        </button>
      </div>
    )
  }
}
