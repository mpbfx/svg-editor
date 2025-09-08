import { tag, Component, createRef } from 'omi'

import '../canvas/Canvas'
import '@/components/panels/LayerPanel/LayerPanel'
import '@/components/panels/HistoryPanel/HistoryPanel'
import '@/components/panels/PageSelector/PageSelector'
import { Path } from '@/components/ShapeCanvas/Path/path'
import { setRightPanel } from '@/store'
import { allElements } from '@/store/shapesState'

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

  installed() {
    // 监听HistoryPanel的事件
    this.host?.addEventListener('history-item-selected', this.handleHistoryItemSelected)
    this.host?.addEventListener('history-panel-toggled', this.handleHistoryPanelToggled)
    // 监听图层面板更新事件
    const handleLayerPanelUpdate = (_event: any) => {
      if (this.state.activePanel === 'layer') {
        this.update()
      }
    }

    document.addEventListener('layer-panel-update', handleLayerPanelUpdate)

    // 保存事件监听器引用以便清理
    this.layerPanelUpdateHandler = handleLayerPanelUpdate
  }

  uninstalled() {
    // 移除HistoryPanel事件监听
    this.host?.removeEventListener('history-item-selected', this.handleHistoryItemSelected)
    this.host?.removeEventListener('history-panel-toggled', this.handleHistoryPanelToggled)
    // 清理图层面板事件监听器
    if (this.layerPanelUpdateHandler) {
      document.removeEventListener('layer-panel-update', this.layerPanelUpdateHandler)
    }
  }

  handleHistoryItemSelected = (_event: CustomEvent) => {
    // 当用户点击历史记录项时显示demo区域
    this.setState({ showDemo: true })
  }

  handleHistoryPanelToggled = (_event: CustomEvent) => {
    // 可以根据需要处理面板展开/收起事件
    // 这里我们暂时不做什么特殊处理
  }

  handlePanelChange = (panel: LayoutState['activePanel']) => {
    this.state.activePanel = panel
    this.update()
    setRightPanel(panel) // 合并 feature 的全局 store 调用

    // 当切换到属性面板时，主动获取当前选中的图形
    if (panel === 'properties') {
      this.refreshPropertyPanelSelection()
    }
  }

  // 新增：刷新属性面板选择状态
  private refreshPropertyPanelSelection = () => {
    // 获取当前Canvas中选中的图形
    const stage = (window as any).globalStage
    if (stage && stage.children[1]) {
      const targetLayer = stage.children[1]
      const transformer = targetLayer.findOne('Transformer')

      if (transformer && transformer.nodes && transformer.nodes().length > 0) {
        const selectedNode = transformer.nodes()[0]

        // 通知Path模块更新选择状态
        Path.setSelectedShape(selectedNode)
      }
    }
  }

  // 图层选择处理函数
  handleLayerSelect = (_layerId: string) => {
    // 这里可以添加图层选择的逻辑
  }

  // 图层可见性切换处理函数
  handleLayerToggleVisibility = (_layerId: string, _visible: boolean) => {
    // 这里可以添加图层可见性切换的逻辑
  }

  // 图层锁定切换处理函数
  handleLayerToggleLock = (_layerId: string, _locked: boolean) => {
    // 这里可以添加图层锁定切换的逻辑
  }

  // 将ElementData转换为Layer格式
  // 全局变量：保存所有已处理过的元素命名记录（id -> {prefix, suffix}）
  // 放在函数外部，确保多次次调用函数都能访问到相同的历史记录

  convertElementsToLayers(elements: any[]): any[] {
    if (!elements || elements.length === 0) {
      return []
    }

    // 步骤1：先处理所有元素，更新历史记录（仅处理新元素）
    elements.forEach(element => {
      const elementId = element.id
      // 如果是已处理过的元素，直接跳过
      if (elementHistory.has(elementId)) {
        return
      }

      // 提取前缀（如 "circle-123" -> "circle"）
      const name = element.name || element.id
      const match = name.match(/^([a-zA-Z]+)-/)
      const prefix = match ? match[1] : 'Path'

      // 计算当前前缀的最大计数（新元素的后缀 = 最大计数 + 1）
      const currentMax = prefixMaxSuffix.get(prefix) || 0
      const newSuffix = currentMax + 1

      // 保存到历史记录
      elementHistory.set(elementId, { prefix, suffix: newSuffix })
      // 更新前缀的最大计数
      prefixMaxSuffix.set(prefix, newSuffix)
    })

    // 步骤2：将元素数组倒置（新元素显示在最前面）
    const reversedElements = [...elements].reverse()

    // 步骤3：按图层ID分组
    const layerGroups = new Map<string, any[]>()
    reversedElements.forEach(element => {
      const layerId = element.layerId || 'default-layer'
      if (!layerGroups.has(layerId)) {
        layerGroups.set(layerId, [])
      }
      layerGroups.get(layerId)!.push(element)
    })

    // 步骤4：生成图层（使用历史记录中的命名）
    const layers: any[] = []
    layerGroups.forEach((groupElements, _layerId) => {
      const layerElements = groupElements.map(element => {
        // 从历史记录中获取命名信息（必存在，因为步骤1已处理）
        const { prefix, suffix } = elementHistory.get(element.id)!
        const newName = `${prefix} ${suffix}`

        return {
          attrs: {
            id: element.id,
            name: newName, // 使用历史记录中的命名（旧元素不变，新元素递增）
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
          // 子元素递归处理（同样保留历史命名）
          children: element.children ? this.convertElementsToLayers(element.children) : [],
        }
      })

      layers.push(...layerElements)
    })

    return layers
  }

  // 添加切换demo显示的方法
  toggleDemo = () => {
    this.setState({ showDemo: !this.state.showDemo })
  }

  render() {
    return (
      <div style="display:flex;flex-direction:column;min-height:100vh;background:#fff;">
        <style>
          {`
  .right-tools{
    display:flex; align-items:center; margin-left:auto; justify-content:flex-end;
    gap:8px; /* 统一组间距，分割线两侧也各是8px */
  }
  .tool{
    display:flex; align-items:center; gap:8px; /* 组内：chip 与面板触发器间距 */
  }
  .header-divider{
    width:1px; height:20px; background:var(--color-border-primary);
    flex:0 0 auto;
  }
  /* 可选：隐藏面板内置触发器，避免一组出现两个按钮 */
  page-selector::part(trigger),
  history-panel::part(trigger){ display:none; }
`}
        </style>

        {/* Kindle风格简约顶部工具栏 */}
        <header style="background:var(--color-bg-primary);border-bottom:1px solid var(--color-border-primary);padding:6px 8px;display:flex;align-items:center;height:44px;">
          {/* 左侧品牌区 - Logo + 标题 */}
          <div style="display: flex; align-items: center; gap: 12px;">
            {/* Logo */}
            <div style="width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; border-radius: 10px; background: linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%); box-shadow: 0 4px 12px rgba(139, 92, 246, 0.25); position: relative; overflow: hidden;">
              <svg
                style="width: 20px; height: 20px; color: #ffffff; position: relative; z-index: 1;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zM21 5a2 2 0 00-2-2h-4a2 2 0 00-2 2v12a4 4 0 004 4h4a2 2 0 002-2V5z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 9l-6 6m0-6l6 6"
                />
              </svg>
              <div style="position: absolute; top: -10px; right: -10px; width: 20px; height: 20px; border-radius: 50%; background: rgba(255, 255, 255, 0.1);"></div>
            </div>

            {/* 标题文字 */}
            <span
              style="
    font-size: 18px;
    font-weight: 700;
    background: linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    letter-spacing: 0.8px;
    user-select: none;
    text-shadow: 0 2px 6px rgba(124, 58, 237, 0.25);
  "
            >
              SVG Editor
            </span>
          </div>

          {/* 右侧所有功能区 */}
          <div class="right-tools">
            {/* 组1：历史记录 */}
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
            {/* 组2：页面 */}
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

        {/* 主体区域：左中右三栏布局 */}
        <main style="display:flex;flex-direction:row;flex:1;min-height:0;background:#fff;">
          {/* 左侧工具栏 - 优雅设计 */}
          <aside
            class="left-rail"
            style="width:72px;background:#fff;border-right:1px solid #e5e7eb;display:flex;flex-direction:column;align-items:stretch;margin:0;padding:0;border-radius:0;box-shadow:none;overflow:visible;z-index:1;min-height:0;max-height:calc(100vh - 44px);"
          >
            <toolbar-component></toolbar-component>
          </aside>

          {/* 中间画布区域 */}
          <section style="flex:1;background:#fff;position:relative;margin:0;border-radius:0;box-shadow:none;overflow:hidden;z-index:1;">
            <svg-canvas ref={this.canvasRef}></svg-canvas>
          </section>

          {/* 右侧属性面板 */}
          <aside
            style="width:300px;background-color:#ffffff;border-left:1px solid #e5e7eb;display:flex;flex-direction:column;border-radius:12px;box-shadow:-2px 0 8px rgba(0,0,0,.06);overflow:hidden;z-index:1;overscroll-behavior:contain;min-height:0;height:calc(100vh - 44px);"
            onScroll={(e: Event) => e.stopPropagation()}
          >
            {/* Kindle风格简约标签页设计 */}
            <div style="display: flex; background-color: #ffffff; border-bottom: 1px solid #e5e7eb; flex-shrink: 0;">
              <button
                style={`flex: 1; padding: 12px 16px; border: none; background: ${
                  this.state.activePanel === 'properties' ? '#ffffff' : '#f9fafb'
                }; color: ${
                  this.state.activePanel === 'properties' ? '#374151' : '#6b7280'
                }; font-size: 13px; font-weight: 500; cursor: pointer; transition: all 0.2s ease; display: flex; align-items: center; justify-content: center; gap: 6px; position: relative;`}
                onClick={() => this.handlePanelChange('properties')}
                title="属性"
              >
                <svg
                  style="width: 18px; height: 18px;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 100 4m0-4v2m0-6V4"
                  />
                </svg>
                {this.state.activePanel === 'properties' && (
                  <div style="position: absolute; bottom: 0; left: 0; right: 0; height: 2px; background-color: #64748b;"></div>
                )}
              </button>
              <button
                style={`flex: 1; padding: 12px 16px; border: none; background: ${
                  this.state.activePanel === 'import-export' ? '#ffffff' : '#f9fafb'
                }; color: ${
                  this.state.activePanel === 'import-export' ? '#374151' : '#6b7280'
                }; font-size: 13px; font-weight: 500; cursor: pointer; transition: all 0.2s ease; display: flex; align-items: center; justify-content: center; gap: 6px; position: relative;`}
                onClick={() => this.handlePanelChange('import-export')}
                title="导入导出"
              >
                <svg
                  style="width: 18px; height: 18px;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                  />
                </svg>
                {this.state.activePanel === 'import-export' && (
                  <div style="position: absolute; bottom: 0; left: 0; right: 0; height: 2px; background-color: #64748b;"></div>
                )}
              </button>
              <button
                style={`flex: 1; padding: 12px 16px; border: none; background: ${
                  this.state.activePanel === 'boolean-ops' ? '#ffffff' : '#f9fafb'
                }; color: ${
                  this.state.activePanel === 'boolean-ops' ? '#374151' : '#6b7280'
                }; font-size: 13px; font-weight: 500; cursor: pointer; transition: all 0.2s ease; display: flex; align-items: center; justify-content: center; gap: 6px; position: relative;`}
                onClick={() => this.handlePanelChange('boolean-ops')}
                title="布尔运算"
              >
                <svg
                  style="width: 18px; height: 18px;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011-1V7.414l-5.707 5.707a1 1 0 01-1.414 0L3 7.414V9a1 1 0 01-1 1H1a2 2 0 110-4h1a1 1 0 001-1V4a2 2 0 114 0z"
                  />
                </svg>
                {this.state.activePanel === 'boolean-ops' && (
                  <div style="position: absolute; bottom: 0; left: 0; right: 0; height: 2px; background-color: #64748b;"></div>
                )}
              </button>
              <button
                style={`flex: 1; padding: 12px 16px; border: none; background: ${
                  this.state.activePanel === 'layer' ? '#ffffff' : '#f9fafb'
                }; color: ${
                  this.state.activePanel === 'layer' ? '#374151' : '#6b7280'
                }; font-size: 13px; font-weight: 500; cursor: pointer; transition: all 0.2s ease; display: flex; align-items: center; justify-content: center; gap: 6px; position: relative;`}
                onClick={() => this.setState({ activePanel: 'layer' })}
                title="图层"
              >
                <svg
                  style="width: 18px; height: 18px;"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                  />
                </svg>
                {this.state.activePanel === 'layer' && (
                  <div style="position: absolute; bottom: 0; left: 0; right: 0; height: 2px; background-color: #64748b;"></div>
                )}
              </button>
            </div>

            {/* 面板内容区域 */}
            <div style="flex: 1; overflow: hidden; min-height: 0; display: flex; flex-direction: column; max-height: calc(100vh - 56px - 32px - 48px);">
              {this.state.activePanel === 'properties' && <property-panel></property-panel>}
              {this.state.activePanel === 'import-export' && (
                <div style="flex: 1; min-height: 0;  min-width: 0; overflow: hidden;">
                  <import-export-panel style="height:100%;"></import-export-panel>
                </div>
              )}
              {this.state.activePanel === 'boolean-ops' && (
                <div style="flex: 1; min-height: 0;">
                  <boolean-ops-panel></boolean-ops-panel>
                </div>
              )}
              {this.state.activePanel === 'layer' && (
                <div style="flex: 1; min-height: 0;">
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
                  />
                </div>
              )}
            </div>
          </aside>
        </main>
        {/* <perf-panel /> */}
      </div>
    )
  }
}
