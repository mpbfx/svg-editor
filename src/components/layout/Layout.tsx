import { tag, Component, createRef } from 'omi'

import '../canvas/Canvas'
import '@/components/panels/LayerPanel/LayerPanel'
import '@/components/panels/HistoryPanel/HistoryPanel'
import '@/components/panels/PageSelector/PageSelector'
import '@/components/testing/HistoryDemo'
import { Path } from '@/components/ShapeCanvas/Path/path'
import { setRightPanel } from '@/store'
import { allElements } from '@/store/shapesState'

interface LayoutState {
  activePanel: 'properties' | 'import-export' | 'boolean-ops' | 'layer'
  showDemo: boolean
}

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
  convertElementsToLayers(elements: any[]): any[] {
    if (!elements || elements.length === 0) {
      return []
    }
    // 按图层ID分组
    const layerGroups = new Map<string, any[]>()

    elements.forEach(element => {
      const layerId = element.layerId || 'default-layer'
      if (!layerGroups.has(layerId)) {
        layerGroups.set(layerId, [])
      }
      layerGroups.get(layerId)!.push(element)
    })

    // 转换为Layer格式
    const layers: any[] = []
    layerGroups.forEach((groupElements, layerId) => {
      const layerElements = groupElements.map(element => ({
        attrs: {
          id: element.id,
          name: element.name || element.id,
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
      }))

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
          .left-rail { --tool-gap:0; }
          .left-rail toolbar-component{ display:flex; flex-direction:column; align-items:stretch; height:100%; gap:var(--tool-gap); }
          .left-rail toolbar-component > *{ flex:1 1 0; min-height:0; }
          .left-rail toolbar-component button,
          .left-rail toolbar-component .tool,
          .left-rail toolbar-component .tool-btn{ width:100%; height:100%; border-radius:0; padding:0; }
        `}
        </style>
        {/* Kindle风格简约顶部工具栏 */}
        <header style="background:var(--color-bg-primary);border-bottom:1px solid var(--color-border-primary);padding:6px 8px;display:flex;align-items:center;height:44px;">
          {/* 左侧品牌区 - 仅保留Logo */}
          <div style="display: flex; align-items: center; gap: 16px;">
            {/* 醒目Logo设计 */}
            <div style="width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; border-radius: 10px; background: linear-gradient(135deg, #64748b 0%, #475569 100%); box-shadow: 0 4px 12px rgba(100, 116, 139, 0.25); position: relative; overflow: hidden;">
              <svg
                style="width: 20px; height: 20px; color: #ffffff; position: relative; z-index: 1;"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                {/* 醒目SVG编辑器图标 */}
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
              {/* 装饰性背景图案 */}
              <div style="position: absolute; top: -10px; right: -10px; width: 20px; height: 20px; border-radius: 50%; background: rgba(255, 255, 255, 0.1);"></div>
            </div>
          </div>

          {/* 右侧所有功能区 - 整合所有工具到右侧 */}
          <div style="display: flex; align-items: center; gap: 12px; margin-left: auto; justify-content: flex-end;">
            {/* 页面选择器（仅保留一个触发 UI：胶囊 chip） */}
            <div style="position: relative; display: flex; align-items: center; gap: 12px;">
              <div class="header-chip" title="页面">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="1.5"
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                </svg>
              </div>
              <page-selector></page-selector>
            </div>

            {/* 分割线 */}
            <div class="header-divider"></div>

            {/* 历史记录（仅保留一个触发 UI：胶囊 chip） */}
            <div style="position: relative; display: flex; align-items: center; gap: 12px;">
              <div class="header-chip" title="历史记录">
                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="1.5"
                    d="M12 8v4l3 3"
                  />
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="1.5"
                    d="M12 3a9 9 0 100 18 9 9 0 000-18z"
                  />
                </svg>
              </div>
              <history-panel></history-panel>
            </div>

            {/* 演示按钮 */}
            <button class="header-btn" onClick={this.toggleDemo}>
              {this.state.showDemo ? '隐藏演示' : '显示演示'}
            </button>
          </div>
        </header>

        {/* 演示区域 - 只在需要时显示 */}
        {this.state.showDemo && (
          <div style="padding: 12px 16px; background-color: #f9fafb; border-bottom: 1px solid #e5e7eb;">
            <history-demo></history-demo>
          </div>
        )}

        {/* 主体区域：左中右三栏布局 */}
        <main style="display:flex;flex-direction:row;flex:1;min-height:0;background:#fff;">
          {/* 左侧工具栏 - 优雅设计 */}
          <aside
            class="left-rail"
            style="width:72px;background:#fff;border-right:1px solid #e5e7eb;display:flex;flex-direction:column;align-items:stretch;margin:0;padding:0;border-radius:0;box-shadow:none;overflow:hidden;z-index:1;min-height:0;max-height:calc(100vh - 44px);"
          >
            <toolbar-component></toolbar-component>
          </aside>

          {/* 中间画布区域 */}
          <section style="flex:1;background:#fff;position:relative;margin:0;border-radius:0;box-shadow:none;overflow:hidden;z-index:1;">
            <svg-canvas ref={this.canvasRef}></svg-canvas>
          </section>

          {/* 右侧属性面板 */}
          <aside
            style="width: 300px; background-color: #ffffff; border-left: 1px solid #e5e7eb; display: flex; flex-direction: column; margin: 16px 16px 16px 0; border-radius: 12px; box-shadow: -2px 0 8px rgba(0, 0, 0, 0.06); overflow: hidden; z-index: 1; overscroll-behavior: contain; min-height: 0; max-height: calc(100vh - 56px - 32px);"
            onWheel={(e: WheelEvent) => e.stopPropagation()}
            onScroll={(e: Event) => e.stopPropagation()}
          >
            {/* Kindle风格简约标签页设计 */}
            <div style="display: flex; background-color: #ffffff; border-bottom: 1px solid #e5e7eb;">
              <button
                style={`flex: 1; padding: 12px 16px; border: none; background: ${
                  this.state.activePanel === 'properties' ? '#ffffff' : '#f9fafb'
                }; color: ${
                  this.state.activePanel === 'properties' ? '#374151' : '#6b7280'
                }; font-size: 13px; font-weight: 500; cursor: pointer; transition: all 0.2s ease; display: flex; align-items: center; justify-content: center; gap: 6px; position: relative;`}
                onClick={() => this.handlePanelChange('properties')}
              >
                <svg
                  style="width: 14px; height: 14px;"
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
                属性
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
              >
                <svg
                  style="width: 14px; height: 14px;"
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
                导入导出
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
              >
                <svg
                  style="width: 14px; height: 14px;"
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
                布尔运算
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
              >
                <svg
                  style="width: 14px; height: 14px;"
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
                图层
                {this.state.activePanel === 'layer' && (
                  <div style="position: absolute; bottom: 0; left: 0; right: 0; height: 2px; background-color: #64748b;"></div>
                )}
              </button>
            </div>

            {/* 面板内容区域 */}
            <div style="flex: 1; overflow: hidden; min-height: 0; display: flex; flex-direction: column;">
              {this.state.activePanel === 'properties' && <property-panel></property-panel>}
              {this.state.activePanel === 'import-export' && (
                <import-export-panel></import-export-panel>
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
