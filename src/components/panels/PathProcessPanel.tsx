import { Component, tag } from 'omi'

interface PathProcessInfo {
  hasProcessing: boolean
  warnings: string[]
  errors: string[]
  originalPath?: string
  processedPath?: string
  autoClosedPaths: number
  filteredCommands: number
}

interface PathProcessPanelState {
  processInfo: PathProcessInfo | null
  isExpanded: boolean
}

/**
 * 路径处理信息面板组件
 * 显示路径自动闭合、非法命令过滤等处理信息
 * 基于 Omi 框架规范
 */
@tag('path-process-panel')
export default class PathProcessPanel extends Component {
  static override css = `
    .path-process-panel {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      margin-bottom: 16px;
      overflow: hidden;
      transition: all 0.2s ease;
    }
    
    .panel-header {
      padding: 12px 16px;
      background: #f1f5f9;
      border-bottom: 1px solid #e2e8f0;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: between;
      font-weight: 600;
      color: #334155;
      user-select: none;
    }
    
    .panel-header:hover {
      background: #e2e8f0;
    }
    
    .header-title {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
    }
    
    .expand-icon {
      font-size: 12px;
      transition: transform 0.2s ease;
    }
    
    .expand-icon.expanded {
      transform: rotate(90deg);
    }
    
    .panel-content {
      padding: 4px;
      display: none;
    }
    
    .panel-content.expanded {
      display: block;
    }
    
    .info-section {
      margin-bottom: 16px;
    }
    
    .info-section:last-child {
      margin-bottom: 0;
    }
    
    .section-title {
      font-size: 14px;
      font-weight: 600;
      color: #475569;
      margin-bottom: 8px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    
    .warning-list, .error-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    
    .warning-item {
      padding: 6px 12px;
      background: #fef3c7;
      border: 1px solid #f59e0b;
      border-radius: 4px;
      margin-bottom: 4px;
      font-size: 12px;
      color: #92400e;
      line-height: 1.4;
    }
    
    .error-item {
      padding: 6px 12px;
      background: #fee2e2;
      border: 1px solid #ef4444;
      border-radius: 4px;
      margin-bottom: 4px;
      font-size: 12px;
      color: #b91c1c;
      line-height: 1.4;
    }
    
    .stats-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    
    .stat-item {
      padding: 8px 12px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      text-align: center;
    }
    
    .stat-value {
      font-size: 16px;
      font-weight: 600;
      color: #059669;
      display: block;
    }
    
    .stat-label {
      font-size: 11px;
      color: #6b7280;
      margin-top: 2px;
    }
    
    .path-preview {
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 4px;
      padding: 8px;
      font-family: 'Courier New', monospace;
      font-size: 11px;
      color: #374151;
      max-height: 100px;
      overflow-y: auto;
      word-break: break-all;
      line-height: 1.3;
    }
    
    .no-processing {
      text-align: center;
      padding: 20px;
      color: #6b7280;
      font-size: 14px;
    }
    
    .status-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      border-radius: 12px;
      font-size: 10px;
      font-weight: 500;
    }
    
    .status-success {
      background: #ede9fe;
      color: #7c3aed;
    }
    
    .status-warning {
      background: #fef3c7;
      color: #92400e;
    }
    
    .status-error {
      background: #fee2e2;
      color: #b91c1c;
    }
      .header-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #1f2328;
}

.header-title .header-ico {
  width: 16px;
  height: 16px;
  color: #9747ff; /* Figma 紫 */
  flex: 0 0 auto;
}

  `

  state: PathProcessPanelState = {
    processInfo: null,
    isExpanded: false,
  }

  private processInfoHandler: ((e: CustomEvent) => void) | null = null

  override install() {
    // 监听路径处理信息更新事件
    this.processInfoHandler = (e: CustomEvent) => {
      console.log('PathProcessPanel接收到处理信息:', e.detail)
      this.state.processInfo = e.detail
      this.update()
    }

    document.addEventListener('path-process-info', this.processInfoHandler)
  }

  override uninstall() {
    if (this.processInfoHandler) {
      document.removeEventListener('path-process-info', this.processInfoHandler)
    }
  }

  toggleExpanded = () => {
    this.state.isExpanded = !this.state.isExpanded
    this.update()
  }

  getStatusInfo() {
    const info = this.state.processInfo
    if (!info) return { type: 'success', text: '无需处理' }

    if (info.errors.length > 0) {
      return { type: 'error', text: `${info.errors.length}个错误` }
    }

    if (info.warnings.length > 0) {
      return { type: 'warning', text: `${info.warnings.length}个警告` }
    }

    if (info.hasProcessing) {
      return { type: 'success', text: '已优化' }
    }

    return { type: 'success', text: '正常' }
  }

  override render() {
    const { processInfo, isExpanded } = this.state
    const statusInfo = this.getStatusInfo()

    return (
      <div class="path-process-panel">
        <div class="panel-header" onClick={this.toggleExpanded}>
          <div class="header-title">
            <svg
              class="header-ico"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M4 18c4-8 12-8 16 0"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <circle cx="4" cy="18" r="2" fill="currentColor" />
              <circle cx="20" cy="18" r="2" fill="currentColor" />
            </svg>
            <span>路径处理信息</span>
            <span class={`status-badge status-${statusInfo.type}`}>{statusInfo.text}</span>
          </div>
          <span class={`expand-icon ${isExpanded ? 'expanded' : ''}`}>▶</span>
        </div>

        <div class={`panel-content ${isExpanded ? 'expanded' : ''}`}>
          {!processInfo ? (
            <div class="no-processing">暂无路径处理信息</div>
          ) : (
            <div>
              {/* 统计信息 */}
              {processInfo.hasProcessing && (
                <div class="info-section">
                  <div class="section-title"> 处理统计</div>
                  <div class="stats-grid">
                    <div class="stat-item">
                      <span class="stat-value">{processInfo.autoClosedPaths}</span>
                      <div class="stat-label">自动闭合路径</div>
                    </div>
                    <div class="stat-item">
                      <span class="stat-value">{processInfo.filteredCommands}</span>
                      <div class="stat-label">过滤命令</div>
                    </div>
                  </div>
                </div>
              )}

              {/* 警告信息 */}
              {processInfo.warnings.length > 0 && (
                <div class="info-section">
                  <div class="section-title"> 处理警告 ({processInfo.warnings.length})</div>
                  <ul class="warning-list">
                    {processInfo.warnings.map((warning, index) => (
                      <li key={index} class="warning-item">
                        {warning}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 错误信息 */}
              {processInfo.errors.length > 0 && (
                <div class="info-section">
                  <div class="section-title"> 处理错误 ({processInfo.errors.length})</div>
                  <ul class="error-list">
                    {processInfo.errors.map((error, index) => (
                      <li key={index} class="error-item">
                        {error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 路径预览 */}
              {processInfo.processedPath && (
                <div class="info-section">
                  <div class="section-title"> 处理后路径预览</div>
                  <div class="path-preview">
                    {processInfo.processedPath.length > 200
                      ? processInfo.processedPath.substring(0, 200) + '...'
                      : processInfo.processedPath}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }
}
