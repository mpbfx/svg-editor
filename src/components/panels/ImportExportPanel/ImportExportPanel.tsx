import { tag, Component } from 'omi'

import cssString from './ImportExportPanel.css?raw'

import { exportCanvasToSVG, downloadSVG, copySVGToClipboard } from '@/interop/export-svg'
import { importSVGTextIntoStore } from '@/interop/import-svg'
import { elements } from '@/store'

interface ImportExportPanelState {
  importText: string
  isImporting: boolean
  importResult: string
  exportOptions: {
    width: number
    height: number
    includeInvisible: boolean
  }

  exporting: {
    downloading: boolean
    copying: boolean
    previewing: boolean
  }
}

@tag('import-export-panel')
export default class ImportExportPanel extends Component<
  Record<string, never>,
  ImportExportPanelState
> {
  static css = cssString
  state: ImportExportPanelState = {
    importText: '',
    isImporting: false,
    importResult: '',
    exportOptions: {
      width: 800,
      height: 600,
      includeInvisible: false,
    },
    exporting: { downloading: false, copying: false, previewing: false }, // NEW
  }

  // 处理文件选择
  handleFileSelect = (e: Event) => {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    if (file && file.type === 'image/svg+xml') {
      const reader = new FileReader()
      reader.onload = event => {
        const content = event.target?.result as string
        this.setState({ importText: content })
      }
      reader.readAsText(file)
    } else if (file) {
      this.setState({ importResult: '请选择有效的SVG文件' })
    }
  }

  // 导入SVG
  handleImport = async () => {
    if (!this.state.importText.trim()) {
      this.setState({ importResult: '请输入SVG内容或选择文件' })
      return
    }

    this.setState({ isImporting: true, importResult: '' })

    try {
      const result = importSVGTextIntoStore(this.state.importText)
      const message = `成功导入 ${result.count} 个元素`
      if (result.warnings.length > 0) {
        this.setState({
          importResult: `${message}\n警告: ${result.warnings.join(', ')}`,
          importText: '',
        })
      } else {
        this.setState({
          importResult: message,
          importText: '',
        })
      }
    } catch (error) {
      console.error('SVG 导入失败 ->', error)
      if (error instanceof Error) console.error(error.stack)
      this.setState({
        importResult: `导入失败: ${error instanceof Error ? error.message : '未知错误'}`,
      })
    } finally {
      this.setState({ isImporting: false })
    }
  }

  // 导出为SVG文件
  handleExportFile = () => {
    if (elements.value.length === 0) {
      alert('画布为空，无法导出')
      return
    }
    this.setState({ exporting: { ...this.state.exporting, downloading: true } }) // NEW
    try {
      const filename = `canvas-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.svg`
      downloadSVG(filename, this.state.exportOptions)
    } finally {
      this.setState({ exporting: { ...this.state.exporting, downloading: false } }) // NEW
    }
  }

  // 复制SVG到剪贴板
  handleCopyToClipboard = async () => {
    if (elements.value.length === 0) {
      alert('画布为空，无法复制')
      return
    }
    this.setState({ exporting: { ...this.state.exporting, copying: true } }) // NEW
    try {
      const success = await copySVGToClipboard(this.state.exportOptions)
      alert(success ? 'SVG已复制到剪贴板' : '复制失败，请重试')
    } finally {
      this.setState({ exporting: { ...this.state.exporting, copying: false } }) // NEW
    }
  }

  // 预览SVG代码
  handlePreviewSVG = () => {
    if (elements.value.length === 0) {
      alert('画布为空，无法预览')
      return
    }
    this.setState({ exporting: { ...this.state.exporting, previewing: true } }) // NEW
    try {
      const svgContent = exportCanvasToSVG(this.state.exportOptions)
      // 去掉 XML 声明（只删第一行的 <?xml ...?>）
      const inlineSVG = svgContent.replace(/^\s*<\?xml[^>]*\?>\s*/, '')
      const newWindow = window.open('', '_blank')
      if (newWindow) {
        newWindow.document.write(`
    <html>
      <head><title>SVG预览</title></head>
      <body>
        <h3>SVG代码预览</h3>
        <textarea readonly style="width:100%;height:300px;font-family:monospace;">${svgContent}</textarea>
        <h3>SVG渲染预览</h3>
        <div style="border:1px solid #ccc;padding:20px;">
          ${inlineSVG}
        </div>
      </body>
    </html>
  `)
        newWindow.document.close()
      }
    } finally {
      this.setState({ exporting: { ...this.state.exporting, previewing: false } }) // NEW
    }
  }

  render() {
    return (
      <div class="import-export-panel">
        <div class="panel-content">
          <div class="properties-container">
            {/* 导入区域 */}
            <div class="property-group">
              <div class="group-title">📥 导入 SVG</div>

              <div class="import-section">
                <div class="property-row">
                  <div class="property-item full-width">
                    <label class="property-label">选择文件</label>
                    <input
                      type="file"
                      accept=".svg,image/svg+xml"
                      class="file-input"
                      onChange={this.handleFileSelect}
                    />
                  </div>
                </div>

                <div class="divider">
                  <span class="divider-text">或</span>
                </div>

                <div class="property-row">
                  <div class="property-item full-width">
                    <label class="property-label">粘贴 SVG 代码</label>
                    <textarea
                      class="svg-textarea"
                      placeholder="在此粘贴 SVG 代码..."
                      value={this.state.importText}
                      onInput={e =>
                        this.setState({ importText: (e.target as HTMLTextAreaElement).value })
                      }
                    />
                  </div>
                </div>

                <div class="property-row">
                  <button
                    class={`action-button import-button ${this.state.isImporting ? 'loading' : ''}`}
                    onClick={this.handleImport}
                    disabled={this.state.isImporting}
                  >
                    {this.state.isImporting ? '⏳ 导入中...' : '📥 导入 SVG'}
                  </button>
                </div>

                {this.state.importResult && (
                  <div class="property-row">
                    <div class="import-result">{this.state.importResult}</div>
                  </div>
                )}
              </div>
            </div>

            {/* 导出区域 */}
            <div class="property-group">
              <div class="group-title">📤 导出 SVG</div>

              <div class="export-section">
                <div class="property-row">
                  <div class="property-item">
                    <label class="property-label">画布宽度</label>
                    <input
                      type="number"
                      class="property-input"
                      min="1"
                      max="10000"
                      value={this.state.exportOptions.width}
                      onInput={e =>
                        this.setState({
                          exportOptions: {
                            ...this.state.exportOptions,
                            width: parseInt((e.target as HTMLInputElement).value) || 800,
                          },
                        })
                      }
                    />
                  </div>
                  <div class="property-item">
                    <label class="property-label">画布高度</label>
                    <input
                      type="number"
                      class="property-input"
                      min="1"
                      max="10000"
                      value={this.state.exportOptions.height}
                      onInput={e =>
                        this.setState({
                          exportOptions: {
                            ...this.state.exportOptions,
                            height: parseInt((e.target as HTMLInputElement).value) || 600,
                          },
                        })
                      }
                    />
                  </div>
                </div>

                <div class="property-row">
                  <div class="toggle-container">
                    <label class="toggle-label">
                      <input
                        type="checkbox"
                        class="toggle-input"
                        checked={this.state.exportOptions.includeInvisible}
                        onChange={e =>
                          this.setState({
                            exportOptions: {
                              ...this.state.exportOptions,
                              includeInvisible: (e.target as HTMLInputElement).checked,
                            },
                          })
                        }
                      />
                      <span class="toggle-slider"></span>
                      <span class="toggle-text">包含隐藏元素</span>
                    </label>
                  </div>
                </div>

                <div class="export-actions">
                  <div class="button-grid">
                    <button
                      class={`action-button import-button ${
                        this.state.exporting.downloading ? 'loading' : ''
                      }`}
                      onClick={this.handleExportFile}
                      disabled={this.state.exporting.downloading}
                    >
                      {this.state.exporting.downloading ? '⏳ 下载中...' : '💾 下载文件'}
                    </button>

                    <button
                      class={`action-button import-button ${
                        this.state.exporting.copying ? 'loading' : ''
                      }`}
                      onClick={this.handleCopyToClipboard}
                      disabled={this.state.exporting.copying}
                    >
                      {this.state.exporting.copying ? '⏳ 复制中...' : '📋 复制代码'}
                    </button>

                    <button
                      class={`action-button import-button ${
                        this.state.exporting.previewing ? 'loading' : ''
                      }`}
                      onClick={this.handlePreviewSVG}
                      disabled={this.state.exporting.previewing}
                    >
                      {this.state.exporting.previewing ? '⏳ 预览中...' : '👁️ 预览'}
                    </button>
                  </div>
                </div>

                <div class="export-info">
                  <div class="info-card">
                    <span class="info-icon">📊</span>
                    <span class="info-text">当前画布包含 {elements.value.length} 个元素</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }
}
