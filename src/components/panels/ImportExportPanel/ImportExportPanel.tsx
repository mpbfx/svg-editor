import { tag, Component } from 'omi'

import cssString from './ImportExportPanel.css?raw'

import { exportCanvasToSVG, downloadSVG, copySVGToClipboard } from '@/interop/export-svg'
import { importSVGTextIntoStore } from '@/interop/import-svg'
import { elements } from '@/store'
type ExportFormat = 'svg' | 'png' | 'jpeg' | 'webp'
interface ImportExportPanelState {
  importText: string
  isImporting: boolean
  importResult: string
  exportOptions: {
    width: number
    height: number
    includeInvisible: boolean
    format: ExportFormat // NEW
    quality: number // NEW (0 ~ 1，用于 jpeg/webp)
    background: string | null // NEW (仅非透明格式时可用；null 代表透明)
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
      format: 'svg',
      quality: 0.92,
      background: null,
    },
    exporting: { downloading: false, copying: false, previewing: false },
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
  private rasterizeAndDownload = async (
    svgText: string,
    {
      width,
      height,
      format,
      quality,
      background,
    }: {
      width: number
      height: number
      format: ExportFormat
      quality: number
      background: string | null
    },
    filenameBase = 'canvas'
  ) => {
    // 1) 用 Blob URL 装载 SVG
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)

    try {
      // 2) 用 <img> 载入
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = reject
        image.src = url
      })

      // 3) 画到离屏 canvas
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!

      // 非透明格式或指定了背景色时，先铺底
      const needsOpaque = format === 'jpeg'
      if (needsOpaque || background) {
        ctx.save()
        ctx.fillStyle = background || '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.restore()
      }

      // 将 SVG 图像绘制进去
      ctx.drawImage(img, 0, 0, width, height)

      // 4) toDataURL 并下载
      const mime = format === 'png' ? 'image/png' : format === 'jpeg' ? 'image/jpeg' : 'image/webp'

      const dataURL = canvas.toDataURL(mime, quality ?? 0.92)
      const a = document.createElement('a')
      a.href = dataURL
      a.download = `${filenameBase}.${format === 'jpeg' ? 'jpg' : format}`
      document.body.appendChild(a)
      a.click()
      a.remove()
    } finally {
      URL.revokeObjectURL(url)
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
  handleExportFile = async () => {
    this.setState({ exporting: { ...this.state.exporting, downloading: true } })
    try {
      const { width, height, includeInvisible, format, quality, background } =
        this.state.exportOptions

      if (format === 'svg') {
        const filename = `canvas-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.svg`
        downloadSVG(filename, { width, height, includeInvisible })
        return
      }

      // 其它位图格式：先拿 SVG 文本 -> 栅格化 -> 下载
      const svgContent = exportCanvasToSVG({ width, height, includeInvisible })
      const filenameBase = `canvas-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}`
      await this.rasterizeAndDownload(
        svgContent,
        { width, height, format, quality, background },
        filenameBase
      )
    } finally {
      this.setState({ exporting: { ...this.state.exporting, downloading: false } })
    }
  }

  // 复制SVG到剪贴板
  handleCopyToClipboard = async () => {
    // 若当前选择的是非 SVG 格式，给出提示（也可选择自动切到 SVG）
    if (this.state.exportOptions.format !== 'svg') {
      alert('复制到剪贴板目前仅支持 SVG，请将导出格式切换为 SVG。')
      return
    }
    this.setState({ exporting: { ...this.state.exporting, copying: true } })
    try {
      const success = await copySVGToClipboard(this.state.exportOptions)
      alert(success ? 'SVG已复制到剪贴板' : '复制失败，请重试')
    } finally {
      this.setState({ exporting: { ...this.state.exporting, copying: false } })
    }
  }

  // 预览SVG代码
  handlePreviewSVG = () => {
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
        <div
          class="panel-content scrollbar-thin"
          onWheel={e => e.stopPropagation()}
          onScroll={e => e.stopPropagation()}
        >
          <div class="modern-container">
            {/* 导入卡片 */}
            <div class="feature-card import-card">
              <div class="card-header">
                <div class="card-icon">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path
                      d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <h3 class="card-title">导入设计</h3>
              </div>

              <div class="card-content">
                <div class="upload-section">
                  <div
                    class="upload-zone"
                    onClick={() => this.shadowRoot?.querySelector('.file-input')?.click()}
                  >
                    <div class="upload-icon">
                      <svg viewBox="0 0 24 24" fill="none">
                        <path
                          d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <polyline
                          points="14,2 14,8 20,8"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                    <div class="upload-text">
                      <span class="upload-primary">点击选择文件</span>
                      <span class="upload-secondary">或拖拽文件到此处</span>
                    </div>
                  </div>
                  <input
                    type="file"
                    accept=".svg,image/svg+xml"
                    class="file-input"
                    onChange={this.handleFileSelect}
                  />
                </div>

                <div class="divider-section">
                  <div class="divider-line"></div>
                  <span class="divider-label">或</span>
                  <div class="divider-line"></div>
                </div>

                <div class="code-section">
                  <label class="section-label">粘贴SVG代码</label>
                  <div class="code-zone">
                    <textarea
                      class="code-textarea"
                      placeholder="在此粘贴 SVG 代码..."
                      value={this.state.importText}
                      onInput={e =>
                        this.setState({ importText: (e.target as HTMLTextAreaElement).value })
                      }
                    />
                  </div>
                </div>

                <div class="action-section">
                  <button
                    class={`primary-button compact ${this.state.isImporting ? 'loading' : ''}`}
                    onClick={this.handleImport}
                    disabled={this.state.isImporting}
                  >
                    {this.state.isImporting ? (
                      <>
                        <svg class="loading-icon" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M4 12C4 16.4183 7.58172 20 12 20C16.4183 20 20 16.4183 20 12C20 7.58172 16.4183 4 12 4"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                          <path
                            d="M12 8V12L16 16"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>导入中...</span>
                      </>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" fill="none">
                          <path
                            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>导入设计</span>
                      </>
                    )}
                  </button>
                </div>

                {this.state.importResult && (
                  <div class="result-section">
                    <div
                      class={`result-message ${
                        this.state.importResult.includes('成功') ? 'success' : 'error'
                      }`}
                    >
                      {this.state.importResult}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 导出卡片 */}
            <div class="feature-card export-card">
              <div class="card-header">
                <div class="card-icon">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path
                      d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <h3 class="card-title">导出设计</h3>
              </div>

              <div class="card-content">
                <div class="settings-section">
                  <div class="settings-grid">
                    <div class="setting-item">
                      <label class="setting-label">画布宽度</label>
                      <input
                        type="number"
                        class="setting-input"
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
                    <div class="setting-item">
                      <label class="setting-label">画布高度</label>
                      <input
                        type="number"
                        class="setting-input"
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

                  <div class="toggle-setting">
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
                  {/* 导出格式 */}
                  <div class="property-row">
                    <div class="property-item">
                      <label class="setting-label">导出格式</label>
                      <select
                        class="setting-input"
                        value={this.state.exportOptions.format}
                        onInput={e =>
                          this.setState({
                            exportOptions: {
                              ...this.state.exportOptions,
                              format: (e.target as HTMLSelectElement).value as ExportFormat,
                            },
                          })
                        }
                      >
                        <option value="svg">SVG（矢量）</option>
                        <option value="png">PNG（透明）</option>
                        <option value="jpeg">JPEG（不透明）</option>
                        <option value="webp">WebP</option>
                      </select>
                    </div>

                    {/* 质量，仅在 jpeg/webp 时可用 */}
                    {(this.state.exportOptions.format === 'jpeg' ||
                      this.state.exportOptions.format === 'webp') && (
                      <div class="property-item">
                        <label class="setting-label">
                          质量（{Math.round(this.state.exportOptions.quality * 100)}%）
                        </label>
                        <input
                          type="range"
                          min="0.5"
                          max="1"
                          step="0.01"
                          class="setting-input"
                          value={this.state.exportOptions.quality}
                          onInput={e =>
                            this.setState({
                              exportOptions: {
                                ...this.state.exportOptions,
                                quality: parseFloat((e.target as HTMLInputElement).value) || 0.92,
                              },
                            })
                          }
                        />
                      </div>
                    )}
                  </div>

                  {/* 背景色（当格式为 jpeg 或者需要不透明底时可选） */}
                  {(this.state.exportOptions.format === 'jpeg' ||
                    this.state.exportOptions.format === 'png' ||
                    this.state.exportOptions.format === 'webp') && (
                    <div class="property-row">
                      <div class="property-item">
                        <label class="setting-label">
                          背景色
                          <div class="hint-text">（为空=透明；JPEG 无透明会自动用白底或此色）</div>
                        </label>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <input
                            type="color"
                            class="setting-input"
                            value={this.state.exportOptions.background ?? '#ffffff'}
                            onInput={e =>
                              this.setState({
                                exportOptions: {
                                  ...this.state.exportOptions,
                                  background: (e.target as HTMLInputElement).value,
                                },
                              })
                            }
                            disabled={this.state.exportOptions.format === 'svg'}
                            style={{ width: '56px', padding: 0 }}
                            title="选择背景色"
                          />
                          <button
                            class="secondary-button mini"
                            onClick={() =>
                              this.setState({
                                exportOptions: { ...this.state.exportOptions, background: null },
                              })
                            }
                            title="设为透明/默认"
                          >
                            设为透明/默认
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div class="action-section">
                  <div class="action-buttons-row">
                    <button
                      class={`secondary-button mini ${
                        this.state.exporting.downloading ? 'loading' : ''
                      }`}
                      onClick={this.handleExportFile}
                      disabled={this.state.exporting.downloading}
                    >
                      {this.state.exporting.downloading ? (
                        <>
                          <svg class="loading-icon" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M4 12C4 16.4183 7.58172 20 12 20C16.4183 20 20 16.4183 20 12C20 7.58172 16.4183 4 12 4"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                            />
                            <path
                              d="M12 8V12L16 16"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>下载中...</span>
                        </>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none">
                          <path
                            d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </button>

                    <button
                      class={`secondary-button mini ${
                        this.state.exporting.copying ? 'loading' : ''
                      }`}
                      onClick={this.handleCopyToClipboard}
                      disabled={this.state.exporting.copying}
                    >
                      {this.state.exporting.copying ? (
                        <>
                          <svg class="loading-icon" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M4 12C4 16.4183 7.58172 20 12 20C16.4183 20 20 16.4183 20 12C20 7.58172 16.4183 4 12 4"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                            />
                            <path
                              d="M12 8V12L16 16"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>复制中...</span>
                        </>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none">
                          <path
                            d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </button>
                  </div>

                  <button
                    class={`primary-button compact  ${
                      this.state.exporting.previewing ? 'loading' : ''
                    }`}
                    onClick={this.handlePreviewSVG}
                    disabled={this.state.exporting.previewing}
                  >
                    {this.state.exporting.previewing ? (
                      <>
                        <svg
                          class="button-icon loading-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                        >
                          <path
                            d="M4 12C4 16.4183 7.58172 20 12 20C16.4183 20 20 16.4183 20 12C20 7.58172 16.4183 4 12 4"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                          <path
                            d="M12 8V12L16 16"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>预览中...</span>
                      </>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" fill="none">
                          <path
                            d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>预览SVG</span>
                      </>
                    )}
                  </button>
                </div>

                <div class="info-section">
                  <div class="info-notice">
                    <svg class="info-icon" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M9 12h6M9 16h6M9 8h6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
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
