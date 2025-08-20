import { tag, Component, createRef } from 'omi'

import { setRightPanel } from '@/store'
import { allElements } from '@/store/shapesState'
import '../canvas/Canvas'
import '@/components/panels/LayerPanel/LayerPanel'

interface LayoutState {
  activePanel: 'properties' | 'import-export' | 'boolean-ops' | 'layer'
}

@tag('svg-layout')
export default class Layout extends Component<Record<string, never>, LayoutState> {
  state: LayoutState = {
    activePanel: 'properties',
  }
  canvasRef = createRef()
  override render() {
    return (
      <div style="display: flex; flex-direction: column; min-height: 100vh;">
        {/* 顶部区域 */}
        <header style="background-color:rgb(52, 88, 129); color: white; padding: 0.8rem; display: flex; align-items: center;">
          <h1 style="margin: 0; display: flex; align-items: center; font-size: 1.5rem; font-weight: 700; background: linear-gradient(135deg, #ffffff, #e3f2fd); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; text-shadow: 0 2px 4px rgba(0,0,0,0.3); letter-spacing: 0.5px;">
            ✨ SVG 编辑器
          </h1>
        </header>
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
                onClick={() => {
                  this.setState({ activePanel: 'properties' })
                  setRightPanel('properties')
                }}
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
                onClick={() => {
                  this.setState({ activePanel: 'import-export' })
                  setRightPanel('import-export')
                }}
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
                onClick={() => {
                  this.setState({ activePanel: 'boolean-ops' })
                  setRightPanel('boolean-ops')
                }}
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
              {this.state.activePanel === 'properties' && (
                <property-panel
                  onGroup-selected={() => this.canvasRef.current?.groupSelected()}
                  onUngroup={() => this.canvasRef.current?.ungroup()}
                ></property-panel>
              )}
              {this.state.activePanel === 'import-export' && (
                <import-export-panel></import-export-panel>
              )}
              {this.state.activePanel === 'boolean-ops' && <boolean-ops-panel></boolean-ops-panel>}
              {this.state.activePanel === 'layer' && (
                <layer-panel
                  layers={allElements.value}
                  onLayerSelect={this.handleLayerSelect}
                  onLayerToggleVisibility={this.handleLayerToggleVisibility}
                  onLayerToggleLock={this.handleLayerToggleLock}
                />
              )}
            </div>
          </aside>
        </main>
      </div>
    )
  }
}
