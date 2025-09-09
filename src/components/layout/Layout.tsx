import { tag, Component, createRef } from 'omi'

import '../canvas/Canvas'
import '@/components/panels/LayerPanel/LayerPanel'
import '@/components/panels/HistoryPanel/HistoryPanel'
import '@/components/panels/PageSelector/PageSelector'
import { Path } from '@/components/ShapeCanvas/Path/path'
import { setRightPanel } from '@/store'
import { allElements } from '@/store/shapesState'
// import { convertElementsToLayers } from '@/utils/element-utils'

interface LayoutState {
  activePanel: 'properties' | 'import-export' | 'boolean-ops' | 'layer'
  showDemo: boolean
}
const elementHistory: Map<string, { prefix: string; suffix: number }> = new Map()
const prefixMaxSuffix: Map<string, number> = new Map()

@tag('svg-layout')
export default class Layout extends (Component as any) {
  state: LayoutState = {
    activePanel: 'properties',
    showDemo: false,
  }
  canvasRef = createRef()

  // 事件监听器引用
  private layerPanelUpdateHandler?: (event: any) => void

  // ====== Tab 配置（统一渲染 Tab 与内容）======
  // Legacy tabs (pre-aria). Kept only for reference; not used.
  private OLD_TABS_DO_NOT_USE: any[] = [
    {
      key: 'properties',
      // label: '属性',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.5"
            d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4"
          />
        </svg>
      ),
    },
    {
      key: 'import-export',
      //  label: '导入导出',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.5"
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
          />
        </svg>
      ),
    },
    {
      key: 'boolean-ops',
      // label: '布尔运算',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.5"
            d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011-1V7.414l-5.707 5.707a1 1 0 01-1.414 0L3 7.414V9a1 1 0 01-1 1H1a2 2 0 110-4h1a1 1 0 001-1V4a2 2 0 114 0z"
          />
        </svg>
      ),
    },
    {
      key: 'layer',
      // label: '图层',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.5"
            d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
          />
        </svg>
      ),
    },
  ]

  installed() {
    // 监听HistoryPanel的事件
    this.host?.addEventListener('history-item-selected', this.handleHistoryItemSelected)
    this.host?.addEventListener('history-panel-toggled', this.handleHistoryPanelToggled)

    // 监听图层面板更新事件（仅当激活“图层”页时刷新）
    const handleLayerPanelUpdate = (_event: any) => {
      if (this.state.activePanel === 'layer') this.update()
    }
    document.addEventListener('layer-panel-update', handleLayerPanelUpdate)
    this.layerPanelUpdateHandler = handleLayerPanelUpdate
  }

  uninstalled() {
    this.host?.removeEventListener('history-item-selected', this.handleHistoryItemSelected)
    this.host?.removeEventListener('history-panel-toggled', this.handleHistoryPanelToggled)
    if (this.layerPanelUpdateHandler) {
      document.removeEventListener('layer-panel-update', this.layerPanelUpdateHandler)
    }
  }

  handleHistoryItemSelected = (_event: CustomEvent) => this.setState({ showDemo: true })
  handleHistoryPanelToggled = (_event: CustomEvent) => {}

  handlePanelChange = (panel: LayoutState['activePanel']) => {
    this.state.activePanel = panel
    this.update()
    setRightPanel(panel)
    if (panel === 'properties') this.refreshPropertyPanelSelection()
  }

  // 新增：刷新属性面板选择状态
  private refreshPropertyPanelSelection = () => {
    const stage = (window as any).globalStage
    if (stage && stage.children[1]) {
      const targetLayer = stage.children[1]
      const transformer = targetLayer.findOne('Transformer')
      if (transformer && transformer.nodes && transformer.nodes().length > 0) {
        const selectedNode = transformer.nodes()[0]
        Path.setSelectedShape(selectedNode)
      }
    }
  }

  // 图层事件（占位）
  handleLayerSelect = (_layerId: string) => {}
  handleLayerToggleVisibility = (_layerId: string, _visible: boolean) => {}
  handleLayerToggleLock = (_layerId: string, _locked: boolean) => {}

  // ===== 将 ElementData 转 Layer（保持原逻辑）=====
  convertElementsToLayers(elements: any[]): any[] {
    if (!elements || elements.length === 0) return []
    elements.forEach(element => {
      const elementId = element.id
      if (elementHistory.has(elementId)) return
      const name = element.name || element.id
      const match = name.match(/^([a-zA-Z]+)-/)
      const prefix = match ? match[1] : 'Path'
      const currentMax = prefixMaxSuffix.get(prefix) || 0
      const newSuffix = currentMax + 1
      elementHistory.set(elementId, { prefix, suffix: newSuffix })
      prefixMaxSuffix.set(prefix, newSuffix)
    })

    const reversedElements = [...elements].reverse()
    const layerGroups = new Map<string, any[]>()
    reversedElements.forEach(element => {
      const layerId = element.layerId || 'default-layer'
      if (!layerGroups.has(layerId)) layerGroups.set(layerId, [])
      layerGroups.get(layerId)!.push(element)
    })

    const layers: any[] = []
    layerGroups.forEach(groupElements => {
      const layerElements = groupElements.map(element => {
        const { prefix, suffix } = elementHistory.get(element.id)!
        const newName = `${prefix} ${suffix}`
        return {
          attrs: {
            id: element.id,
            name: newName,
            image: element.image || null,
            x: element.transform?.x || 0,
            y: element.transform?.y || 0,
            width: element.attrs?.width || 0,
            height: element.attrs?.height || 0,
            fill: element.attrs?.fill || '#000000',
            stroke: element.attrs?.stroke || 'transparent',
            strokeWidth: element.attrs?.strokeWidth || 0,
            locked: element.locked || false,
            visible: element.visible !== false,
            opacity: element.style?.opacity ? parseFloat(element.style.opacity) : 1,
          },
          className: element.type || 'path',
          children: element.children ? this.convertElementsToLayers(element.children) : [],
        }
      })
      layers.push(...layerElements)
    })
    return layers
  }

  // ====== Tab 配置（仅图标 + 无可见标签）======
  private TABS: Array<{
    key: LayoutState['activePanel']
    icon: any
    aria: string // 仅无障碍名称，不在界面显示
  }> = [
    {
      key: 'properties',
      aria: '属性',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.5"
            d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4"
          />
        </svg>
      ),
    },
    {
      key: 'import-export',
      aria: '导入导出',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.5"
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
          />
        </svg>
      ),
    },
    {
      key: 'boolean-ops',
      aria: '布尔运算',
      // 🆕 新布尔图标：方形 + 圆形相交（描边风格）
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <rect x="4" y="7" width="8" height="8" rx="1" ry="1" stroke-width="1.5" />
          <circle cx="15" cy="12" r="4" stroke-width="1.5" />
        </svg>
      ),
    },
    {
      key: 'layer',
      aria: '图层',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.5"
            d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
          />
        </svg>
      ),
    },
  ]

  // 统一渲染 Tab 按钮（移除可见 label 与 title）
  private renderTabButton = (key: LayoutState['activePanel'], icon: any, aria: string) => {
    const active = this.state.activePanel === key
    return (
      <button
        class={`tab-btn ${active ? 'active' : ''}`}
        onClick={() => this.handlePanelChange(key)}
        aria-label={aria} // 仅用于无障碍，不显示文本
      >
        <span class="tab-icon">{icon}</span>
        {/* 不再渲染可见标签 */}
        {active && <div class="tab-underline" />}
      </button>
    )
  }

  // 统一渲染内容
  private renderPanelBody = () => {
    const key = this.state.activePanel
    return (
      <div class="panel-content">
        {key === 'properties' && <property-panel style="height:100%;"></property-panel>}
        {key === 'import-export' && (
          <div style="height:100%;">
            <import-export-panel style="height:100%;"></import-export-panel>
          </div>
        )}
        {key === 'boolean-ops' && (
          <div style="height:100%;">
            <boolean-ops-panel style="height:100%;"></boolean-ops-panel>
          </div>
        )}
        {key === 'layer' && (
          <div style="height:100%;">
            <layer-panel
              layers={this.convertElementsToLayers(allElements.value)}
              onLayerSelect={this.handleLayerSelect}
              onLayerToggleVisibility={this.handleLayerToggleVisibility}
              onLayerToggleLock={this.handleLayerToggleLock}
              onCombineLayer={(blendMode: any) =>
                this.canvasRef.current?.combineLayer(blendMode.detail.blendMode)
              }
              onGroup-selected={() => this.canvasRef.current?.groupSelected()}
              onUngroup={() => this.canvasRef.current?.ungroup()}
              onMoveUp={layer => this.canvasRef.current?.moveUp(layer)}
              onMoveDown={layer => this.canvasRef.current?.moveDown(layer)}
              onMoveToBottom={layer => this.canvasRef.current?.moveToBottom(layer)}
              onMoveToTop={layer => this.canvasRef.current?.moveToTop(layer)}
              onUpdateLayer={() => this.canvasRef.current?.undateLayer()}
              onMakeComponent={() => this.canvasRef.current?.makeComponent()}
              style="height:100%;"
            />
          </div>
        )}
      </div>
    )
  }

  // 添加切换demo显示的方法
  toggleDemo = () => this.setState({ showDemo: !this.state.showDemo })

  render() {
    return (
      <div style="display:flex;flex-direction:column;min-height:100vh;height:100vh;overflow:hidden;background:#fff;">
        <style>{`
/* 整页不出现右侧滚动条 */
html, body { height:100%; overflow:hidden; }
body::-webkit-scrollbar { width:0; height:0; }
body { scrollbar-width:none; }

/* 顶部右侧小控件 */
.right-tools{ display:flex; align-items:center; margin-left:auto; justify-content:flex-end; gap:8px; }
.tool{ display:flex; align-items:center; gap:8px; }
.header-divider{ width:1px; height:20px; background:var(--color-border-primary); flex:0 0 auto; }

/* 右侧面板：统一头与内容样式 */
.right-pane{ width:300px; background:#ffffff; border-left:1px solid #e5e7eb; display:flex; flex-direction:column; border-radius:12px; box-shadow:-2px 0 8px rgba(0,0,0,.06); overflow:hidden; overscroll-behavior:contain; min-height:0; height:calc(100vh - 44px); }

/* Tabs（统一） */
.tabs{ display:flex; background:#fff; border-bottom:1px solid #e5e7eb; flex-shrink:0; }
.tab-btn{ flex:1; padding:12px 16px; border:none; background:#f9fafb; color:#6b7280; font-size:13px; font-weight:500; cursor:pointer; transition:all .2s ease; display:flex; align-items:center; justify-content:center; gap:6px; position:relative; }
.tab-btn.active{ background:#fff; color:#374151; }
.tab-btn:hover{ background:#f3f4f6; }
.tab-icon{ width:18px; height:18px; display:inline-flex; }
.tab-underline{ position:absolute; bottom:0; left:0; right:0; height:2px; background:#64748b; }

/* 统一的内容容器：保证四页大小一致 */
.panel-content{ flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden; }

/* 左栏 */
.left-rail{ width:72px; background:#fff; border-right:1px solid #e5e7eb; display:flex; flex-direction:column; align-items:stretch; margin:0; padding:0; border-radius:0; box-shadow:none; overflow:visible; z-index:1; min-height:0; max-height:calc(100vh - 44px); }

/* 可选：隐藏面板内置触发器 */
page-selector::part(trigger), history-panel::part(trigger){ display:none; }
        `}</style>

        {/* 顶部工具栏 */}
        <header style="background:var(--color-bg-primary);border-bottom:1px solid var(--color-border-primary);padding:6px 8px;display:flex;align-items:center;height:44px;">
          {/* 左侧品牌区 */}
          <div style="display:flex; align-items:center; gap:12px;">
            <div style="width:40px; height:40px; display:flex; align-items:center; justify-content:center; border-radius:10px; background:linear-gradient(135deg,#8b5cf6 0%, #7c3aed 100%); box-shadow:0 4px 12px rgba(139,92,246,.25); position:relative; overflow:hidden;">
              <svg
                style="width:20px; height:20px; color:#fff; position:relative; z-index:1;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zM21 5a2 2 0 00-2-2h-4a2 2 0 00-2 2v12a4 4 0 004 4h4a2 2 0 002-2V5z"
                />
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M15 9l-6 6m0-6l6 6"
                />
              </svg>
              <div style="position:absolute; top:-10px; right:-10px; width:20px; height:20px; border-radius:50%; background:rgba(255,255,255,.1);"></div>
            </div>
            <span style="font-size:18px; font-weight:700; background:linear-gradient(135deg,#8b5cf6 0%, #7c3aed 100%); -webkit-background-clip:text; -webkit-text-fill-color:transparent; letter-spacing:.8px; user-select:none; text-shadow:0 2px 6px rgba(124,58,237,.25);">
              SVG Editor
            </span>
          </div>

          {/* 右侧快捷入口 */}
          <div class="right-tools">
            <div class="tool" title="历史记录">
              <div class="header-chip">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
              </div>
              <history-panel external-trigger></history-panel>
            </div>

            <div class="tool" title="页面">
              <div class="header-chip">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="1.5"
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                </svg>
              </div>
              <page-selector external-trigger></page-selector>
            </div>

            <div class="header-divider"></div>
          </div>
        </header>

        {/* 主体：左中右 */}
        <main style="display:flex; flex-direction:row; flex:1; min-height:0; background:#fff;">
          {/* 左侧工具栏 */}
          <aside class="left-rail">
            <toolbar-component></toolbar-component>
          </aside>

          {/* 画布 */}
          <section style="flex:1; background:#fff; position:relative; margin:0; border-radius:0; box-shadow:none; overflow:hidden; z-index:1;">
            <svg-canvas ref={this.canvasRef}></svg-canvas>
          </section>

          {/* 右侧统一面板 */}
          <aside class="right-pane" onScroll={(e: Event) => e.stopPropagation()}>
            <div class="tabs">
              {this.TABS.map(t => this.renderTabButton(t.key, t.icon, t.aria))}
            </div>

            {/* 内容（统一容器，四页大小一致） */}
            {this.renderPanelBody()}
          </aside>
        </main>
      </div>
    )
  }
}
