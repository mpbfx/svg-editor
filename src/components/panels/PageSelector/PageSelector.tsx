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
      font-size: 13px;
      color: #202124;
    }

    .page-dropdown {
      position: relative;
    }

    .page-current {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      background-color: #ffffff;
      border: 1px solid #dadce0;
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.2s ease;
      min-width: 140px;
      box-shadow: 0 1px 3px rgba(60, 64, 67, 0.08);
      font-weight: 500;
    }

    .page-current:hover {
      background-color: #f8f9fa;
      border-color: #bdc1c6;
      box-shadow: 0 2px 6px rgba(60, 64, 67, 0.12);
    }

    .page-current.open {
      border-color: #64748b;
      box-shadow: 0 0 0 3px rgba(100, 116, 139, 0.1);
    }

    .page-name {
      flex: 1;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #202124;
    }

    .dropdown-arrow {
      transition: transform 0.2s ease;
      color: #5f6368;
      font-size: 12px;
      font-weight: bold;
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
      border: 1px solid #dadce0;
      border-radius: 8px;
      box-shadow: 0 8px 16px rgba(0, 0, 0, 0.12);
      z-index: 1000;
      max-height: 240px;
      overflow-y: auto;
      margin-top: 4px;
    }

    .page-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      cursor: pointer;
      transition: all 0.15s ease;
      border-bottom: 1px solid #f1f3f4;
      position: relative;
    }

    .page-item:hover {
      background-color: #f8f9fa;
    }

    .page-item.current {
      background-color: #f3f4f6;
      border-left: 3px solid #64748b;
      padding-left: 11px;
    }

    .page-item.current:hover {
      background-color: #e5e7eb;
    }

    .page-item:last-child {
      border-bottom: none;
    }

    .page-item-icon {
      width: 16px;
      height: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #5f6368;
      font-size: 14px;
      transition: color 0.15s ease;
    }

    .page-item:hover .page-item-icon {
      color: #64748b;
    }

    .page-item.current .page-item-icon {
      color: #64748b;
    }

    .page-item-name {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 450;
      color: #202124;
      transition: color 0.15s ease;
    }

    .page-item:hover .page-item-name {
      color: #64748b;
    }

    .page-item.current .page-item-name {
      color: #64748b;
    }

    .page-item-actions {
      display: flex;
      gap: 4px;
      opacity: 0;
      transition: opacity 0.2s ease;
      margin-left: auto;
    }

    .page-item:hover .page-item-actions {
      opacity: 1;
    }

    .page-item-btn {
      background: none;
      border: none;
      cursor: pointer;
      padding: 4px;
      font-size: 12px;
      color: #5f6368;
      border-radius: 4px;
      transition: all 0.15s ease;
      width: 20px;
      height: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .page-item-btn:hover {
      background-color: #e5e7eb;
      color: #64748b;
    }

    .page-item-btn.delete:hover {
      background-color: #fce8e6;
      color: #d93025;
    }

    .create-page-btn {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      background-color: #64748b;
      border: 1px solid #64748b;
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.2s ease;
      font-size: 13px;
      color: #ffffff;
      font-weight: 500;
      box-shadow: 0 1px 3px rgba(100, 116, 139, 0.3);
    }

    .create-page-btn:hover {
      background-color: #475569;
      border-color: #475569;
      box-shadow: 0 2px 6px rgba(100, 116, 139, 0.4);
      transform: translateY(-1px);
    }

    .create-page-btn:active {
      transform: translateY(0);
      box-shadow: 0 1px 2px rgba(100, 116, 139, 0.2);
    }

    .create-page-btn svg {
      width: 14px;
      height: 14px;
    }

    .rename-input {
      flex: 1;
      background: none;
      border: none;
      outline: none;
      font-size: 13px;
      font-family: inherit;
      color: inherit;
      font-weight: 450;
    }

    .page-meta {
      font-size: 11px;
      color: #9aa0a6;
      margin-left: auto;
      font-weight: 400;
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
                  <div class="page-item-icon">
                    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M14 2H6C4.89543 2 4 2.89543 4 4V20C4 21.1046 4.89543 22 6 22H18C19.1046 22 20 21.1046 20 20V8L14 2Z"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M14 2V8H20"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M16 13H8"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M16 17H8"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M10 9H8"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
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
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path
              d="M12 4V20M20 12H4"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>新页面</span>
        </button>
      </div>
    )
  }
}
