import Konva from 'konva'
import { tag, Component } from 'omi'

import cssString from './LayerPanel.css?raw'

import Path from '@/components/ShapeCanvas/Path/path'
import { allElements } from '@/store'

interface LayerAttrs {
  id?: string
  x?: number
  y?: number
  data?: string
  fill?: string
  stroke?: string
  strokeWidth?: number
  strokeScaleEnabled?: boolean
  dash?: number[]
  scaleX?: number
  scaleY?: number
  name?: string
  locked?: boolean
  draggable?: boolean
  visible?: boolean
  width?: number
  height?: number
  opacity?: number
}

interface Layer {
  attrs: LayerAttrs
  className: string
  children?: Layer[]
}

interface TreeLayersProps {
  layers: Layer[]
  onLayerSelect?: (layerId: string) => void
  onLayerToggleVisibility?: (layerId: string, visible: boolean) => void
  onLayerToggleLock?: (layerId: string, locked: boolean) => void
}

@tag('layer-panel')
export default class TreeLayers extends Component<TreeLayersProps> {
  static css = cssString

  selectedLayerId = ''
  selectedLayer: Konva.Layer | null = null
  expandedLayers: Set<string> = new Set()
  private fileInputRef: HTMLInputElement | null = null
  // 缓存缩略图，避免重复生成
  private thumbnailCache: Map<string, string> = new Map()
  private thumbnailPendingKeys: Set<string> = new Set()
  private thumbnailQueue: Array<{ key: string; shapes: Konva.Node[] }> = []
  private isProcessingThumb = false
  private thumbUpdateTimer: number | null = null

  private enqueueThumbnail(key: string, shapes: Konva.Node[]) {
    if (this.thumbnailCache.has(key) || this.thumbnailPendingKeys.has(key)) return
    this.thumbnailPendingKeys.add(key)
    this.thumbnailQueue.push({ key, shapes })
    this.processNextThumbnail()
  }

  private processNextThumbnail() {
    if (this.isProcessingThumb) return
    const next = this.thumbnailQueue.shift()
    if (!next) return
    this.isProcessingThumb = true

    const run = () => {
      try {
        const dataURL = this.generateLayerThumbnail(next.shapes)
        if (dataURL) {
          this.thumbnailCache.set(next.key, dataURL)
          this.scheduleThumbUpdate()
        }
      } catch (e) {
        // ignore
      } finally {
        this.thumbnailPendingKeys.delete(next.key)
        this.isProcessingThumb = false
        // 继续处理队列
        this.processNextThumbnail()
      }
    }

    const ric = (window as any).requestIdleCallback as undefined | ((cb: any) => number)
    if (typeof ric === 'function') ric(() => run())
    else requestAnimationFrame(() => setTimeout(run, 0))
  }

  private scheduleThumbUpdate() {
    if (this.thumbUpdateTimer != null) return
    this.thumbUpdateTimer = window.setTimeout(() => {
      this.thumbUpdateTimer = null
      this.update()
    }, 60)
  }
  private renderTextButton(layerId: string, layerName: string) {
    const buttonStyle = {
      padding: '8px 12px',
      borderRadius: '6px',
      border: '1px solid var(--color-border-primary)',
      fontSize: 'var(--font-size-sm)',
      fontWeight: '500',
      cursor: 'pointer',
      transition: 'all 0.15s ease',
      transform: 'translateY(0)',
      background: 'var(--color-bg-secondary)',
      color: 'var(--color-text-primary)',
      boxShadow: 'none',
    }

    const createButton = (
      text: string,
      onClick: () => void,
      colorConfig: {
        icon?: string
      }
    ) => (
      <button
        onClick={onClick}
        style={{
          // 基础样式：白色背景
          background: 'white',
          border: '1px solid #e0e0e0', // 浅灰色边框
          color: '#333', // 深灰色文字
          padding: '8px 16px',
          borderRadius: '4px',
          cursor: 'pointer',
          transition: 'all 0.3s ease', // 平滑过渡效果
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px', // 图标和文字间距
          fontSize: '12px',
        }}
        // 鼠标悬停时：显示紫色光圈
        onMouseEnter={e => {
          const target = e.currentTarget as HTMLElement
          // 紫色光圈效果（使用box-shadow）
          target.style.boxShadow =
            '0 0 0 3px rgba(139, 92, 246, 0.3), 0 0 10px rgba(139, 92, 246, 0.2)'
          target.style.borderColor = 'rgba(139, 92, 246, 0.5)' // 边框也带点紫色
        }}
        // 鼠标离开时：恢复原状
        onMouseLeave={e => {
          const target = e.currentTarget as HTMLElement
          target.style.boxShadow = 'none'
          target.style.borderColor = '#e0e0e0'
        }}
        // 点击时效果
        onMouseDown={e => {
          const target = e.currentTarget as HTMLElement
          target.style.transform = 'translateY(1px)'
        }}
        onMouseUp={e => {
          const target = e.currentTarget as HTMLElement
          target.style.transform = 'translateY(0)'
        }}
      >
        {/* 显示图标 */}
        {colorConfig.icon && <span>{colorConfig.icon}</span>}
        {text}
      </button>
    )

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div
          class="layers-header"
          style="background: var(--color-bg-secondary); border-bottom: 1px solid var(--color-border-primary);"
        >
          <h3
            class="layers-title"
            style={{
              margin: 0,
              fontSize: 'var(--font-size-sm)',
              fontWeight: '600',
              color: 'var(--color-text-primary)',
            }}
          >
            图层操作
          </h3>
        </div>

        {/* 导入图片 */}
        {createButton('导入图片', () => this.fileInputRef?.click(), {
          icon: (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
              <path d="M4 16l4-4 4 4 8-8" />
              <path d="M16 20H4a2 2 0 01-2-2V6a2 2 0 012-2h16a2 2 0 012 2v7" />
            </svg>
          ),
        })}
        <input
          type="file"
          accept="image/*"
          multiple
          style="display:none"
          ref={(el: HTMLInputElement) => (this.fileInputRef = el)}
          onChange={(e: any) => {
            const files = e.target.files
            if (files && files.length) {
              document.dispatchEvent(
                new CustomEvent('import-background-image-files', { detail: { files } })
              )
              e.target.value = ''
            }
          }}
        />

        {/* 第一组按钮 */}
        <div class="layers-search">
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
            {createButton('组合为Group', () => this.fire('group-selected'), {
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                  <path d="M10 7h4v10h-4z" />
                </svg>
              ),
            })}
            {createButton('解组', () => this.fire('ungroup'), {
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
              ),
            })}
          </div>

          {/* 第二组按钮 */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
            {createButton('上移一层', () => this.fire('moveUp'), {
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
                  <path d="M12 4l-6 6h12l-6-6z" />
                  <path d="M12 20V6" />
                </svg>
              ),
            })}
            {createButton('下移一层', () => this.fire('moveDown'), {
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
                  <path d="M12 20l6-6H6l6 6z" />
                  <path d="M12 4v14" />
                </svg>
              ),
            })}
          </div>

          {/* 第三组按钮 */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
            {createButton('最前', () => this.fire('moveToTop'), {
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
                  <path d="M12 4v16M6 4h12" />
                </svg>
              ),
            })}
            {createButton('最后', () => this.fire('moveToBottom'), {
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
                  <path d="M12 20V4M6 20h12" />
                </svg>
              ),
            })}
          </div>

          {/* 第四组按钮 */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '16px' }}>
            {createButton('变为组件', () => this.fire('makeComponent'), {
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                  <path d="M4 9h16M9 4v16" />
                </svg>
              ),
            })}
          </div>

          {/* 搜索 + 合成 + 对齐 */}
          <div
            class="layers-search"
            style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}
          >
            {/* 搜索框 */}
            <input
              type="text"
              placeholder="搜索图层"
              value={this.searchQuery}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid #d1d5db',
                fontSize: '12px',
                outline: 'none',
                transition: 'border-color 0.2s',
                minWidth: '120px',
              }}
              onFocus={e => (e.currentTarget.style.borderColor = '#8b5cf6')}
              onBlur={e => (e.currentTarget.style.borderColor = '#d1d5db')}
              onInput={e => (this.searchQuery = e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  console.log('this.searchQuery', this.searchQuery)
                } else if (e.key === 'Escape') {
                  this.searchQuery = ''
                }
              }}
              onClick={e => e.stopPropagation()}
            />
            {/* 搜索按钮 */}
            {createButton('搜索', () => this.getFilteredLayers(), {
              bg: 'linear-gradient(135deg, #8b5cf6, #7c3aed)',
              hoverBg: 'linear-gradient(135deg, #7c3aed, #6d28d9)',
              shadow: '0 2px 8px rgba(139, 92, 246, 0.3)',
              hoverShadow: '0 4px 12px rgba(139, 92, 246, 0.4)',
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
                  <circle cx="11" cy="11" r="7" />
                  <line x1="16.65" y1="16.65" x2="21" y2="21" />
                </svg>
              ),
            })}

            {/* 混合模式下拉框 */}
            <select
              class="blend-mode-select"
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid #d1d5db',
                fontSize: '12px',
                background: 'linear-gradient(135deg, #ffffff, #f9fafb)',
                color: '#374151',
                cursor: 'pointer',
                outline: 'none',
                transition: 'all 0.2s ease',
                minWidth: '140px',
              }}
              onFocus={e => {
                const target = e.currentTarget as HTMLElement
                target.style.borderColor = '#8b5cf6'
                target.style.boxShadow = '0 0 0 3px rgba(139, 92, 246, 0.1)'
              }}
              onBlur={e => {
                const target = e.currentTarget as HTMLElement
                target.style.borderColor = '#d1d5db'
                target.style.boxShadow = 'none'
              }}
            >
              <option value="multiply">正片叠底 (multiply)</option>
              <option value="screen">滤色 (screen)</option>
              <option value="overlay">叠加 (overlay)</option>
              <option value="lighten">变亮 (lighten)</option>
              <option value="darken">变暗 (darken)</option>
              <option value="color-dodge">颜色减淡</option>
              <option value="color-burn">颜色加深</option>
              <option value="hard-light">强光</option>
              <option value="soft-light">柔光</option>
              <option value="difference">差值</option>
              <option value="exclusion">排除</option>
              <option value="source-over">正常 (normal)</option>
            </select>

            {/* 按位置合成按钮 */}
            <button
              onClick={e => {
                const parentContainer = (e.target as HTMLElement).closest('.layers-search')
                if (!parentContainer) return

                const blendModeSelect = parentContainer.querySelector(
                  '.blend-mode-select'
                ) as HTMLSelectElement
                if (!blendModeSelect) return

                const blendModeValue = blendModeSelect.value
                this.fire('combineLayer', { blendMode: blendModeValue })
              }}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: 'none',
                background: 'linear-gradient(135deg, #8b5cf6, #7c3aed)',
                color: 'white',
                fontSize: '12px',
                fontWeight: '500',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(139, 92, 246, 0.3)',
                transition: 'all 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
              onMouseEnter={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(-1px)'
                target.style.boxShadow = '0 4px 12px rgba(139, 92, 246, 0.4)'
              }}
              onMouseLeave={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(0)'
                target.style.boxShadow = '0 2px 8px rgba(139, 92, 246, 0.3)'
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
                <path d="M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7h-7zM4 13h7v7H4z" />
              </svg>
              <span>按位置合成</span>
            </button>

            {/* 对齐按钮 */}
            {this.renderAlignButtons()}
          </div>
        </div>
      </div>
    )
  }

  // 搜索关键词
  private searchQuery = ''

  // 过滤后的图层列表（可缓存）
  getFilteredLayers() {
    const query = this.searchQuery.trim().toLowerCase()

    this.fire('updateLayer')
    allElements.value = allElements.value.filter(item => {
      // 假设 item 是 Konva Layer 或类似对象，有 attrs.name, attrs.id 等
      const name = item.attrs?.name?.toLowerCase() || ''
      // const id = item.attrs?.id?.toLowerCase() || ''
      // const className = item.className?.toLowerCase() || ''

      return name.includes(query)
    })
    // // 递归过滤图层（包括嵌套结构）
    // const filterLayers = layers => {
    //   return layers.filter(layer => {
    //     const matches = layer.attrs.name?.toLowerCase().includes(query)

    //     // 如果当前图层匹配，直接保留
    //     if (matches) return true

    //     // 否则检查是否有子图层匹配
    //     if (layer.children) {
    //       const filteredChildren = filterLayers(
    //         layer.children.filter(c => c.attrs?.id !== 'hit-rect')
    //       )
    //       // 如果有子项匹配，则也显示该父级（用于展开上下文）
    //       if (filteredChildren.length > 0) {
    //         // 可选：自动展开匹配的父级
    //         this.expandedLayers.add(layer.attrs.id || layer._id)
    //         return true
    //       }
    //     }

    //     return false
    //   })
    // }

    // return filterLayers(layers)
  }
  // 获取图层显示名称
  getLayerName(layer: Konva.Layer) {
    if (layer.attrs.name) {
      return layer.attrs.name
    }
    if (layer.attrs.id) {
      return layer.attrs.id
    }
    return layer.className
  }

  // 获取图层ID
  getLayerId(layer: Konva.Layer, index: number) {
    return layer.attrs.id || `${layer.className}-${index}`
  }

  // 切换展开状态
  toggleExpand = (layerId: string) => {
    if (this.expandedLayers.has(layerId)) {
      this.expandedLayers.delete(layerId)
    } else {
      this.expandedLayers.add(layerId)
    }
    this.update()
  }

  // 选择图层
  selectLayer = (layerId: string, layer: any) => {
    this.selectedLayerId = layerId
    // 只要 className === 'Group' 就赋值
    if (layer.className === 'Group') {
      this.selectedLayer = layer
    } else {
      this.selectedLayer = null
    }
    // this.props.onLayerSelect?.(layerId)
    this.fire('layer-select', layer)

    // 确保只绑定一次事件监听器
    const handleLayerSelection = (e: any) => {
      const id = e?.detail?.nodeId
      const node = this.stage?.findOne('#' + id) as Konva.Node
      if (!node) return
      this.currentSelectedId = id // 保险起见保存一下 id
      this.transformer?.nodes([node])
      node.getLayer()?.batchDraw()
      // 移除事件监听，确保只触发一次
      document.removeEventListener('select-shape-on-canvas', handleLayerSelection)
    }

    // 添加事件监听
    document.addEventListener('select-shape-on-canvas', handleLayerSelection)

    // 派发一个全局事件，让画布监听到选择变化
    document.dispatchEvent(
      new CustomEvent('select-shape-on-canvas', {
        detail: {
          nodeId: layerId,
        },
      })
    )
    this.update()
  }
  // 对齐操作
  alignGroupShapes = (type: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => {
    const group = this.selectedLayer
    if (!group || !group.children || !Array.isArray(group.children)) {
      alert('请先选中一个组再进行对齐操作！')
      return
    }
    const children =
      group.children.filter(child => child.className !== 'Rect' || child.attrs.id !== 'hit-rect') ||
      []
    if (children.length === 0) {
      alert('组内没有可对齐的图形！')
      return
    }

    // 计算边界
    const bboxes = children.map(child => child.getClientRect())
    const minX = Math.min(...bboxes.map(b => b.x))
    const maxX = Math.max(...bboxes.map(b => b.x + b.width))
    const minY = Math.min(...bboxes.map(b => b.y))
    const maxY = Math.max(...bboxes.map(b => b.y + b.height))
    const groupCenterX = (minX + maxX) / 2
    const groupCenterY = (minY + maxY) / 2

    children.forEach((child, i) => {
      const bbox = bboxes[i]
      let dx = 0,
        dy = 0
      switch (type) {
        case 'left':
          dx = minX - bbox.x
          break
        case 'center':
          dx = groupCenterX - (bbox.x + bbox.width / 2)
          break
        case 'right':
          dx = maxX - (bbox.x + bbox.width)
          break
        case 'top':
          dy = minY - bbox.y
          break
        case 'middle':
          dy = groupCenterY - (bbox.y + bbox.height / 2)
          break
        case 'bottom':
          dy = maxY - (bbox.y + bbox.height)
          break
      }
      child.x(child.x() + dx)
      child.y(child.y() + dy)
    })
    if (typeof group.getLayer === 'function') {
      group.getLayer()?.batchDraw()
    }
    this.update()
  }
  // 渲染对齐按钮，仅在选中Group时显示
  renderAlignButtons() {
    return (
      <div class="fg-card">
        <div class="fg-card-head">
          <div class="fg-title">布局操作</div>
        </div>

        <div class="align-actions">
          <button title="左对齐" onClick={() => this.alignGroupShapes('left')}>
            <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none">
              <path d="M4 4v16M4 8h14M4 16h10" />
            </svg>
            <span>左</span>
          </button>

          <button title="水平居中" onClick={() => this.alignGroupShapes('center')}>
            <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none">
              <path d="M12 4v16M6 8h12M8 16h8" />
            </svg>
            <span>水平居中</span>
          </button>

          <button title="右对齐" onClick={() => this.alignGroupShapes('right')}>
            <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none">
              <path d="M20 4v16M6 8h14M10 16h10" />
            </svg>
            <span>右</span>
          </button>

          <button title="顶对齐" onClick={() => this.alignGroupShapes('top')}>
            <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none">
              <path d="M4 4h16M8 4v10M16 4v14" />
            </svg>
            <span>上</span>
          </button>

          <button title="垂直居中" onClick={() => this.alignGroupShapes('middle')}>
            <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none">
              <path d="M4 12h16M8 6v12M16 6v12" />
            </svg>
            <span>垂直居中</span>
          </button>

          <button title="底对齐" onClick={() => this.alignGroupShapes('bottom')}>
            <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none">
              <path d="M4 20h16M8 10v10M16 6v14" />
            </svg>
            <span>下</span>
          </button>
        </div>
      </div>
    )
  }

  // 切换可见性

  toggleVisibility = (layerId: string, layer: Layer) => {
    const newVisible = !layer.attrs.visible
    console.log('切换可见性:', layerId, '从', layer.attrs.visible, '到', newVisible)

    // 在Canvas中找到对应的Konva节点并更新其可见性
    const stage = (window as any).globalStage
    if (stage && stage.children[1]) {
      const targetLayer = stage.children[1]
      const targetNode = targetLayer.findOne('#' + layerId)
      if (targetNode) {
        targetNode.visible(newVisible)
        targetLayer.batchDraw()
        console.log('✅ 已更新Konva节点可见性:', layerId, newVisible)

        // 同步更新allElements中的数据
        const { allElements } = window as any
        if (allElements && allElements.value) {
          const elementIndex = allElements.value.findIndex((el: any) => el.id === layerId)
          if (elementIndex !== -1) {
            allElements.value[elementIndex].visible = newVisible
            console.log('✅ 已同步更新allElements中的可见性状态')
          }
        }
      } else {
        console.log('❌ 未找到Konva节点:', layerId)
      }
    }

    // 更新图层数据
    layer.attrs.visible = newVisible
    this.props.onLayerToggleVisibility?.(layerId, newVisible)

    this.update()
  }

  // 切换锁定状态

  private toggleLock = (layerId: string, data: Layer) => {
    const stage = (window as any).globalStage as Konva.Stage | undefined
    const node =
      (stage?.findOne('#' + layerId) as Konva.Node) || (data as unknown as Konva.Node) || null
    const newLocked = !(data.attrs?.locked || false)

    if (node) {
      ;(window as any).__canvasSetLocked
        ? (window as any).__canvasSetLocked(node, newLocked)
        : (() => {
            node.setAttr('locked', newLocked)
            if ((node as any).draggable) (node as any).draggable(!newLocked)
            node.listening(!newLocked)
            const tr = stage?.findOne('Transformer') as Konva.Transformer
            if (newLocked && tr) {
              const next = tr.nodes().filter(n => n !== node)
              tr.nodes(next)
              tr.getLayer()?.batchDraw()
            }
            node.getLayer()?.batchDraw()
          })()
    }

    // 同步面板数据
    data.attrs = { ...(data.attrs || {}), locked: newLocked }

    // 可选：让 Canvas 重新生成 allElements
    document.dispatchEvent(new CustomEvent('undatelayer'))

    this.props.onLayerToggleLock?.(layerId, newLocked)
    this.update()
  }
  // 清除拖拽样式
  clearDragOverStyles() {
    const els = document.querySelectorAll('.layer-item.drag-over, .layer-item.dragging')
    els.forEach(el => el.classList.remove('drag-over', 'dragging'))
  }

  // 判断是否为后代节点（防止循环嵌套）
  isDescendant(parent: Konva.Node, child: Konva.Node): boolean {
    let p = child.getParent()
    while (p) {
      if (p === parent) return true
      p = p.getParent()
    }
    return false
  }

  // 处理拖拽开始事件
  handleDragStart(e: DragEvent, node: Konva.Node, uniqueId: string | number) {
    if (node.attrs.locked) {
      e.preventDefault()
      return
    }

    this.draggingInfo = { node, uniqueId }

    // 设置拖拽效果
    e.dataTransfer!.effectAllowed = 'move'
    e.dataTransfer!.setData('text/plain', String(uniqueId))

    // 添加样式
    const target = e.target as HTMLElement
    target.classList.add('dragging')
  }

  // 处理拖拽经过事件
  handleDragOver(e: DragEvent) {
    e.preventDefault()
    e.dataTransfer!.dropEffect = 'move'

    const target = e.target as HTMLElement
    if (target.classList.contains('layer-item')) {
      this.clearDragOverStyles()
      target.classList.add('drag-over')
      this.dragOverTarget = target
    }
  }

  // 处理放置事件
  handleDrop(e: DragEvent, targetLayer: Konva.Node, targetUniqueId: string | number) {
    e.preventDefault()
    this.clearDragOverStyles()

    if (!this.draggingInfo) return
    const { node: draggedNode } = this.draggingInfo

    // 防止拖到自己或后代
    if (draggedNode === targetLayer || this.isDescendant(draggedNode, targetLayer)) {
      return
    }

    // 判断是插入前面还是后面（通过鼠标位置）
    const rect = (e.target as HTMLElement).getBoundingClientRect()
    const isDropOnTopHalf = e.clientY - rect.top < rect.height / 2

    // 核心：Konva 层级操作

    // 情况 1：目标是 Group，且用户拖到下半部分 → 视为“放入 Group”
    if (targetLayer.getClassName() === 'Group' && !isDropOnTopHalf) {
      targetLayer.add(draggedNode)
      draggedNode.moveToTop() // 放入 Group 内最上层
    }
    // 情况 2：普通插入（同级）
    else {
      const parent = targetLayer.getParent()
      if (!parent) return

      const targetIndex = targetLayer.index
      const insertIndex = isDropOnTopHalf ? targetIndex : targetIndex + 1

      // 使用 Konva API 移动节点
      draggedNode.setZIndex(insertIndex)
    }

    // 更新 UI
    this.update() // 重新渲染图层面板

    // 通知外部（可选）
    this.fire('updateLayer')

    this.props.onLayersChange?.(this.props.layers)
  }

  // 渲染可见性按钮
  renderVisibilityButton(layer: Konva.Layer, layerId: string) {
    const isVisible = layer.attrs.visible !== false
    return (
      <button
        class="control-button"
        title="Toggle visibility"
        onClick={e => {
          e.stopPropagation()
          this.toggleVisibility(layerId, layer)
        }}
      >
        {isVisible ? (
          <svg class="control-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
            />
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
            />
          </svg>
        ) : (
          <svg class="control-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21"
            />
          </svg>
        )}
      </button>
    )
  }

  // 渲染锁定按钮
  renderLockButton(layer: Konva.Layer, layerId: string) {
    const isLocked = layer.attrs.locked || false
    return (
      <button
        class="control-button"
        title="Toggle lock"
        onClick={e => {
          e.stopPropagation()
          this.toggleLock(layerId, layer)
        }}
      >
        {isLocked ? (
          <svg class="control-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
        ) : (
          <svg class="control-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z"
            />
          </svg>
        )}
      </button>
    )
  }

  // 渲染图层缩略图
  renderLayerThumbnail(layer: Konva.Layer): any {
    // 首先尝试获取layer中的图形元素
    const shapes = this.getLayerShapes(layer)

    // 如果有图形，尝试生成缩略图
    if (shapes.length > 0) {
      const key = this.getLayerId(layer, 0)
      const cached = this.thumbnailCache.get(key)
      if (!cached) this.enqueueThumbnail(key, shapes)
      const url = cached || ''
      return (
        <div class="layer-thumbnail-container" data-shape-type={this.getShapeType(shapes[0])}>
          {url ? (
            <img src={url} alt="图层预览" class="layer-thumbnail" />
          ) : (
            this.getDefaultIcon(this.getShapeType(shapes[0]))
          )}
        </div>
      )
    }

    // 如果layer有image属性，显示它
    if (layer.attrs.image) {
      return (
        <div class="layer-thumbnail-container">
          <img src={layer.attrs.image} alt="图层预览" class="layer-thumbnail" />
        </div>
      )
    }

    // 没有缩略图时显示默认图标
    const shapeType = shapes.length > 0 ? this.getShapeType(shapes[0]) : 'default'
    return (
      <div class="layer-thumbnail-container" data-shape-type={shapeType}>
        {this.getDefaultIcon(shapeType)}
      </div>
    )
  }

  // 获取图层中的图形元素（解析为真实的 Konva.Node）
  getLayerShapes(layer: any): Konva.Node[] {
    const stage = (window as any).globalStage as Konva.Stage | undefined
    if (!stage) return []

    const getNodeId = (nodeLike: any): string | undefined => {
      if (!nodeLike) return undefined
      if (typeof nodeLike.id === 'function') return nodeLike.id()
      return nodeLike.attrs?.id || nodeLike.id
    }

    const isSystemNode = (node: Konva.Node): boolean => {
      const nodeId = getNodeId(node)
      return (
        nodeId === 'hit-rect' ||
        nodeId === 'selection-rectangle' ||
        nodeId === 'transformer' ||
        (node as any).attrs?.penOverlay
      )
    }

    // 优先尝试用自身 id 解析出真实节点
    const selfId = getNodeId(layer)
    if (selfId) {
      const selfNode = stage.findOne('#' + selfId) as Konva.Node | null
      if (selfNode) {
        if (selfNode.getClassName && selfNode.getClassName() === 'Group') {
          // 如果是组，返回其子节点（过滤系统节点）
          // @ts-ignore Konva typings allow children access
          const children: Konva.Node[] = (selfNode as any).getChildren
            ? (selfNode as any).getChildren((n: Konva.Node) => !isSystemNode(n))
            : ((selfNode as any).children || []).filter((n: Konva.Node) => !isSystemNode(n))
          return children
        }
        return isSystemNode(selfNode) ? [] : [selfNode]
      }
    }

    // 其次从传入的 children 中解析
    if (Array.isArray(layer.children) && layer.children.length > 0) {
      const resolved: Konva.Node[] = []
      for (const childLike of layer.children) {
        const id = getNodeId(childLike)
        if (!id) continue
        const node = stage.findOne('#' + id) as Konva.Node | null
        if (node && !isSystemNode(node)) {
          resolved.push(node)
        }
      }
      return resolved
    }

    return []
  }

  // 生成图层缩略图
  generateLayerThumbnail(shapes: Konva.Node[]): string | null {
    try {
      // 创建临时舞台
      const THUMB_SIZE = 32
      const PADDING = 2
      const tempStage = new Konva.Stage({
        container: document.createElement('div'),
        width: THUMB_SIZE,
        height: THUMB_SIZE,
      })
      const tempLayer = new Konva.Layer()
      tempStage.add(tempLayer)
      const contentGroup = new Konva.Group()
      tempLayer.add(contentGroup)

      // 计算所有图形的边界框
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity

      shapes.forEach(shape => {
        const box = shape.getClientRect()
        minX = Math.min(minX, box.x)
        minY = Math.min(minY, box.y)
        maxX = Math.max(maxX, box.x + box.width)
        maxY = Math.max(maxY, box.y + box.height)
      })

      if (minX === Infinity) return null

      const contentWidth = maxX - minX
      const contentHeight = maxY - minY

      if (contentWidth <= 0 || contentHeight <= 0) return null

      // 克隆并添加到内容组，同时清理可能的非法属性
      shapes.forEach(shape => {
        let clone: Konva.Node
        try {
          const json = shape.toJSON()
          const obj = JSON.parse(json)
          const a = (obj && obj.attrs) || {}
          const toNum = (v: any, d: number) => {
            const n = Number(v)
            return Number.isFinite(n) ? n : d
          }
          a.opacity = toNum(a.opacity, 1)
          a.scaleX = toNum(a.scaleX, 1)
          a.scaleY = toNum(a.scaleY, 1)
          a.x = toNum(a.x, 0)
          a.y = toNum(a.y, 0)
          a.rotation = toNum(a.rotation, 0)
          a.offsetX = toNum((a as any).offsetX, 0)
          a.offsetY = toNum((a as any).offsetY, 0)
          obj.attrs = a
          // 使用已清理的 JSON 创建节点，避免 clone 期间的警告
          clone = Konva.Node.create(obj) as Konva.Node
        } catch (e) {
          // 回退：使用 clone 并在克隆后清理
          clone = shape.clone()
          const coerce = (getter: () => number, setter: (n: number) => any, d: number) => {
            const v = Number(getter())
            setter(Number.isFinite(v) ? v : d)
          }
          coerce(
            () => (clone as any).getAttr('opacity'),
            n => clone.opacity(n),
            1
          )
          coerce(
            () => (clone as any).getAttr('scaleX'),
            n => clone.scaleX(n),
            1
          )
          coerce(
            () => (clone as any).getAttr('scaleY'),
            n => clone.scaleY(n),
            1
          )
          coerce(
            () => (clone as any).getAttr('x'),
            n => clone.x(n),
            0
          )
          coerce(
            () => (clone as any).getAttr('y'),
            n => clone.y(n),
            0
          )
          coerce(
            () => (clone as any).getAttr('rotation'),
            n => clone.rotation(n),
            0
          )
          coerce(
            () => (clone as any).getAttr('offsetX'),
            n => clone.offsetX(n),
            0
          )
          coerce(
            () => (clone as any).getAttr('offsetY'),
            n => clone.offsetY(n),
            0
          )
        }

        ;(contentGroup as any).add(clone)
      })

      // 统一缩放与定位内容组
      const groupBox = contentGroup.getClientRect()
      const safe = (v: any, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d)
      const w = safe(groupBox.width, 1)
      const h = safe(groupBox.height, 1)
      const gx = safe(groupBox.x, 0)
      const gy = safe(groupBox.y, 0)
      const inner = THUMB_SIZE - PADDING * 2
      const groupScale = Math.min(inner / Math.max(w, 1), inner / Math.max(h, 1)) || 1
      contentGroup.scale({ x: groupScale, y: groupScale })
      const posX = PADDING - gx * groupScale
      const posY = PADDING - gy * groupScale
      contentGroup.position({ x: safe(posX, PADDING), y: safe(posY, PADDING) })

      tempLayer.draw()
      const dataURL = tempStage.toDataURL({ pixelRatio: 1 })

      // 清理资源
      tempStage.destroy()
      return dataURL
    } catch (error) {
      console.warn('生成图层缩略图失败:', error)
      return null
    }
  }

  // 获取图形类型
  getShapeType(shape: Konva.Node): string {
    const className = shape.className
    switch (className) {
      case 'Rect':
        return 'rectangle'
      case 'Circle':
        return 'circle'
      case 'Path':
        return 'path'
      case 'Text':
        return 'text'
      case 'Line':
        return 'line'
      case 'Ellipse':
        return 'ellipse'
      default:
        return 'default'
    }
  }

  // 获取默认图标
  getDefaultIcon(shapeType: string): any {
    const iconMap = {
      rectangle: (
        <svg class="layer-thumbnail-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <rect
            x="3"
            y="3"
            width="18"
            height="18"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      ),
      circle: (
        <svg class="layer-thumbnail-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="9" stroke-width="2" />
        </svg>
      ),
      path: (
        <svg class="layer-thumbnail-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            d="M12 2L22 12L12 22L2 12Z"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      ),
      text: (
        <svg class="layer-thumbnail-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            d="M4 7V4h16v3M9 20h6M12 4v16"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      ),
      line: (
        <svg class="layer-thumbnail-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <line x1="6" y1="6" x2="18" y2="18" stroke-width="2" stroke-linecap="round" />
        </svg>
      ),
      ellipse: (
        <svg class="layer-thumbnail-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <ellipse cx="12" cy="12" rx="9" ry="6" stroke-width="2" />
        </svg>
      ),
      default: (
        <svg class="layer-thumbnail-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            d="M12 6v6m0 0v6m0-6h6m-6 0H6"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      ),
    }

    return iconMap[shapeType] || iconMap.default
  }

  // 渲染图层项
  renderLayerItem(layer: Konva.Layer, depth = 0, index = 0): any {
    // console.log('渲染图层项:', layer.attrs)

    // 筛选真正的子元素（排除 hit-rect）
    const realChildren = layer.children?.filter(child => child.attrs?.id !== 'hit-rect') || []
    const hasChildren = realChildren.length > 0
    const layerId = this.getLayerId(layer, index)
    const layerName = this.getLayerName(layer)
    const isSelected = this.selectedLayerId === layerId
    const isExpanded = this.expandedLayers.has(layerId)
    const isLocked = layer.attrs.locked || false
    const isVisible = layer.attrs.visible !== false

    const indentClass = depth > 0 ? `indent-${Math.min(depth, 6)}` : ''
    let itemClass = `layer-item ${indentClass}`

    if (isSelected) itemClass += ' selected'
    if (isLocked) itemClass += ' locked'
    if (!isVisible) itemClass += ' hidden'

    const uniqueId = layer.attrs.id || layer._id

    const layerElement = (
      <div
        class={itemClass}
        draggable={!isLocked}
        onDragStart={e => this.handleDragStart(e, layer, uniqueId)}
        onDragOver={e => this.handleDragOver(e)}
        onDrop={e => this.handleDrop(e, layer, uniqueId)}
        onClick={() => this.selectLayer(layerId, layer)}
      >
        <div class="layer-content">
          {/* 图层缩略图 */}
          {this.renderLayerThumbnail(layer)}

          {hasChildren ? (
            <button
              class="expand-button"
              onClick={e => {
                e.stopPropagation()
                this.toggleExpand(layerId)
              }}
            >
              <svg
                class={`expand-icon ${isExpanded ? 'expanded' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </button>
          ) : (
            <div class="expand-placeholder" />
          )}

          {/* 双击可编辑的 layer-name */}
          <span
            class={`layer-name ${layer.className === 'Group' ? 'group' : ''}`}
            onDblClick={e => {
              e.stopPropagation() // 阻止触发外层 click
              this.editingLayerId = layerId
              this.editingLayerName = layerName
              this.update() // 触发视图更新
            }}
          >
            {this.editingLayerId === layerId ? (
              // 编辑模式：显示输入框
              <input
                type="text"
                value={this.editingLayerName}
                onInput={e => {
                  this.editingLayerName = e.target.value
                }}
                onBlur={e => {
                  const newName = e.target.value.trim() || layerName
                  this.updateLayerName(layer, newName) // 保存
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    const newName = e.target.value.trim() || layerName
                    this.updateLayerName(layer, newName)
                  } else if (e.key === 'Escape') {
                    this.editingLayerId = null // 取消编辑
                    this.update()
                  }
                }}
                onClick={e => e.stopPropagation()}
                style={{
                  width: '100%',
                  padding: '2px 4px',
                  fontSize: 'inherit',
                  border: '1px solid #007cba',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
                ref={el => {
                  if (el && this.editingLayerId === layerId) {
                    setTimeout(() => {
                      el.focus()
                      el.select()
                    }, 0)
                  }
                }}
              />
            ) : (
              // 正常显示模式
              <span>
                {layerName}
                {layer.className === 'Group' ? (
                  <span class="layer-count">({realChildren.length})</span>
                ) : null}
              </span>
            )}
          </span>
        </div>

        <div class="layer-controls">
          {this.renderVisibilityButton(layer, layerId)}
          {this.renderLockButton(layer, layerId)}
        </div>
      </div>
    )

    const elements = [layerElement]

    // 添加子元素容器
    if (hasChildren) {
      const childrenElements = realChildren.flatMap((child, childIndex) =>
        this.renderLayerItem(child, depth + 1, childIndex)
      )

      elements.push(
        <div class={`children-container ${isExpanded ? 'expanded' : ''}`}>{childrenElements}</div>
      )
    }

    return elements
  }

  render() {
    const layers = this.props.layers || []

    return (
      <div
        class="layers-container"
        onWheel={(e: any) => e.stopPropagation()}
        onScroll={(e: any) => e.stopPropagation()}
      >
        {/* Header */}
        {this.renderTextButton()}
        <div class="layers-header">
          <h2 class="layers-title">Layers</h2>
          <button class="menu-button">
            <svg class="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
          </button>
        </div>

        {/* Layers List */}
        <div
          class="layers-list scrollbar-thin"
          onWheel={(e: any) => e.stopPropagation()}
          onScroll={(e: any) => e.stopPropagation()}
        >
          {layers.flatMap((layer, index) => this.renderLayerItem(layer, 0, index))}
        </div>
      </div>
    )
  }

  // 初始化（可选）
  installed() {
    this.editingLayerId = null
    this.editingLayerName = ''
    document.addEventListener('group-selected', (e: any) => {
      const groupId = e.detail?.groupId
      if (!groupId) return
      this.selectedLayerId = groupId
      const stage = (window as any).globalStage
      if (stage && stage.children[1]) {
        const mainLayer = stage.children[1]
        const groupNode = mainLayer.findOne(`#${groupId}`)
        if (groupNode && groupNode.getClassName() === 'Group') {
          this.selectedLayer = groupNode
        } else {
          this.selectedLayer = null
        }
      }
      this.update()
    })
  }

  // 更新图层名称的方法
  updateLayerName(layer: Konva.Layer, newName: string) {
    Path.setName(newName, layer)
    // 结束编辑状态
    this.editingLayerId = null
    this.update() // 重新渲染
  }

  moveUp(layer: Konva.Layer) {
    layer.moveUp()
  }
}
