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
      <div style="display: flex; flex-direction: column; min-height: 100vh;">
        {/* 顶部区域 */}
        <header style="background-color:rgb(52, 88, 129); color: white; padding: 0.8rem; display: flex; align-items: center; justify-content: space-between;">
          <h1 style="margin: 0; display: flex; align-items: center; font-size: 1.5rem; font-weight: 700; background: linear-gradient(135deg, #ffffff, #e3f2fd); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; text-shadow: 0 1px 2px rgba(0,0,0,0.2); letter-spacing: 0.5px;">
            ✨ SVG 编辑器
          </h1>
          <div style="display: flex; align-items: center; gap: 10px;">
            <div style="position: relative;">
              <page-selector></page-selector>
            </div>
            <div style="position: relative; width: 300px;">
              <history-panel></history-panel>
            </div>
            <button
              onClick={this.toggleDemo}
              style="background-color: #4a90e2; color: white; border: none; border-radius: 4px; padding: 6px 12px; cursor: pointer; font-size: 14px;"
            >
              {this.state.showDemo ? '隐藏演示' : '显示演示'}
            </button>
          </div>
        </header>
        {/* 演示区域 - 只在需要时显示 */}
        {this.state.showDemo && (
          <div style="padding: 10px; background-color: #f8fafc; border-bottom: 1px solid #e2e8f0;">
            <history-demo></history-demo>
          </div>
        )}
        {/* 主体区域：左中右三栏布局 */}
        <main style="display: flex; flex-direction: row; flex: 1; min-height: 0;">
          {/* 左侧工具栏 */}
          <aside style="width: 6rem; background-color:#ffffff; display: flex; flex-direction: column; align-items: center; justify-content: space-start; box-shadow: 2px 0 4px rgba(0, 0, 0, 0.05);">
            <toolbar-component></toolbar-component>
          </aside>
          {/* 中间画布 */}
          <section style="flex: 1; background-color: #ffffff; position: relative;">
            <svg-canvas ref={this.canvasRef}></svg-canvas>
          </section>
          {/* 右侧面板 */}
          <aside style="width: 16rem; background-color: #ffffff; border-left: 1px solid #e5e7eb; display: flex; flex-direction: column;">
            {/* 面板标签页 */}
            <div style="display: flex; border-bottom: 1px solid #e5e7eb; background: #f8fafc;">
              <button
                style={`flex: 1; padding: 12px 16px; border: none; background: ${
                  this.state.activePanel === 'properties' ? '#ffffff' : 'transparent'
                }; color: ${
                  this.state.activePanel === 'properties' ? '#1f2937' : '#6b7280'
                }; font-size: 13px; font-weight: 500; cursor: pointer; border-bottom: 2px solid ${
                  this.state.activePanel === 'properties' ? '#3b82f6' : 'transparent'
                }; transition: all 0.15s ease;`}
                onClick={() => this.handlePanelChange('properties')}
              >
                ⚙️ 属性
              </button>
              <button
                style={`flex: 1; padding: 12px 16px; border: none; background: ${
                  this.state.activePanel === 'import-export' ? '#ffffff' : 'transparent'
                }; color: ${
                  this.state.activePanel === 'import-export' ? '#1f2937' : '#6b7280'
                }; font-size: 13px; font-weight: 500; cursor: pointer; border-bottom: 2px solid ${
                  this.state.activePanel === 'import-export' ? '#3b82f6' : 'transparent'
                }; transition: all 0.15s ease;`}
                onClick={() => this.handlePanelChange('import-export')}
              >
                📁 导入导出
              </button>
              <button
                style={`flex: 1; padding: 12px 16px; border: none; background: ${
                  this.state.activePanel === 'boolean-ops' ? '#ffffff' : 'transparent'
                }; color: ${
                  this.state.activePanel === 'boolean-ops' ? '#1f2937' : '#6b7280'
                }; font-size: 13px; font-weight: 500; cursor: pointer; border-bottom: 2px solid ${
                  this.state.activePanel === 'boolean-ops' ? '#3b82f6' : 'transparent'
                }; transition: all 0.15s ease;`}
                onClick={() => this.handlePanelChange('boolean-ops')}
              >
                🔧 布尔运算
              </button>
              <button
                style={`flex: 1; padding: 12px 16px; border: none; background: ${
                  this.state.activePanel === 'layer' ? '#ffffff' : 'transparent'
                }; color: ${
                  this.state.activePanel === 'layer' ? '#1f2937' : '#6b7280'
                }; font-size: 13px; font-weight: 500; cursor: pointer; border-bottom: 2px solid ${
                  this.state.activePanel === 'layer' ? '#3b82f6' : 'transparent'
                }; transition: all 0.15s ease;`}
                onClick={() => this.setState({ activePanel: 'layer' })}
              >
                📁 图层
              </button>
            </div>
            {/* 面板内容 */}
            <div style="flex: 1; overflow: hidden;">
              {this.state.activePanel === 'properties' && <property-panel></property-panel>}
              {this.state.activePanel === 'import-export' && (
                <import-export-panel></import-export-panel>
              )}
              {this.state.activePanel === 'boolean-ops' && <boolean-ops-panel></boolean-ops-panel>}
              {this.state.activePanel === 'layer' && (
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
              )}
            </div>
          </aside>
        </main>
        {/* <perf-panel /> */}
      </div>
    )
  }
}
