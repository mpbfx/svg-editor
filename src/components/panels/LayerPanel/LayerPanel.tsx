import Konva from 'konva'
import { tag, Component } from 'omi'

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
  static css = `
    /* 容器样式 */
    .layers-container {
      width: 260px;
      background-color: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
    }

    /* 头部样式 */
    .layers-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      border-bottom: 1px solid #e5e7eb;
    }

    .layers-title {
      font-size: 14px;
      font-weight: 500;
      color: #111827;
      margin: 0;
    }

    .menu-button {
      padding: 4px;
      background: none;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }

    .menu-button:hover {
      background-color: #f3f4f6;
    }

    .menu-icon {
      width: 16px;
      height: 16px;
      color: #4b5563;
    }

    /* 图层列表样式 */
    .layers-list {
      padding: 8px 0;
    }

    /* 图层项样式 */
    .layer-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 16px;
      cursor: pointer;
      transition: all 0.15s ease;
      position: relative;
    }

    .layer-item:hover {
      background-color: #f9fafb;
    }

    .layer-item.selected {
      background-color: #dbeafe;
    }

    .layer-item.locked {
      opacity: 0.6;
    }

    .layer-item.hidden {
      opacity: 0.4;
    }

    /* 图层内容区域 */
    .layer-content {
      display: flex;
      align-items: center;
      flex: 1;
      min-width: 0;
    }

    .layer-content > * {
      margin-right: 8px;
    }

    .layer-content > *:last-child {
      margin-right: 0;
    }

    /* 展开按钮 */
    .expand-button {
      padding: 2px;
      background: none;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      transition: background-color 0.15s ease;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
    }

    .expand-button:hover {
      background-color: #f3f4f6;
    }

    .expand-icon {
      width: 12px;
      height: 12px;
      color: #6b7280;
      transition: transform 0.2s ease;
    }

    .expand-icon.expanded {
      transform: rotate(90deg);
    }

    .expand-placeholder {
      width: 16px;
      height: 16px;
    }

    /* 图层图标 */
    .layer-icon {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }

    .layer-icon.group {
      color: #4b5563;
    }

    .layer-icon.path {
      color: #6b7280;
    }

    .layer-icon.rect {
      color: #6b7280;
    }

    .layer-icon.circle {
      color: #6b7280;
    }

    .layer-icon.text {
      color: #6b7280;
    }

    /* 图层名称 */
    .layer-name {
      font-size: 14px;
      color: #374151;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
    }

    .layer-name.group {
      color: #111827;
      font-weight: 500;
    }

    .layer-count {
      font-size: 12px;
      color: #9ca3af;
      margin-left: 4px;
    }

    /* 控制按钮区域 */
    .layer-controls {
      display: flex;
      align-items: center;
      opacity: 0;
      transition: opacity 0.15s ease;
    }

    .layer-controls > * {
      margin-left: 4px;
    }

    .layer-controls > *:first-child {
      margin-left: 0;
    }

    .layer-item:hover .layer-controls {
      opacity: 1;
    }

    .control-button {
      padding: 4px;
      background: none;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      transition: background-color 0.15s ease;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .control-button:hover {
      background-color: #f3f4f6;
    }

    .control-icon {
      width: 16px;
      height: 16px;
      color: #6b7280;
    }

    /* 子元素容器 */
    .children-container {
      max-height: 0;
      overflow: hidden;
      transition: max-height 0.3s ease;
    }

    .children-container.expanded {
      max-height: 1000px;
    }

    /* 缩进样式 */
    .indent-1 { margin-left: 24px; }
    .indent-2 { margin-left: 48px; }
    .indent-3 { margin-left: 72px; }
    .indent-4 { margin-left: 96px; }
    .indent-5 { margin-left: 120px; }
    .indent-6 { margin-left: 144px; }
  `

  selectedLayerId = ''
  expandedLayers: Set<string> = new Set()
  private fileInputRef: HTMLInputElement | null = null
  private renderTextButton(layerId: string, layerName: string) {
    return (
      <div>
        <div class="layers-header">
          <h3 class="layers-title">测试按钮</h3>
        </div>
        <button onClick={() => this.fileInputRef?.click()}>导入图片</button>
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
              // 清理选择（允许导入同名文件时再次触发 change）
              e.target.value = ''
            }
          }}
        />
        <button onClick={() => this.fire('group-selected')}>组合为group</button>
        <button onClick={() => this.fire('ungroup')}>解组</button>
        <div class="layers-search">
          <input
            type="text"
            placeholder="搜索图层"
            value={this.searchQuery}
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
          <button
            onClick={e => {
              e.stopPropagation()
              this.getFilteredLayers()
            }}
          >
            搜索
          </button>
          <button
            onClick={() =>
              document.dispatchEvent(
                new CustomEvent('layer-action', { detail: { type: 'moveUp' } })
              )
            }
          >
            上移一层
          </button>
          <button
            onClick={() =>
              document.dispatchEvent(
                new CustomEvent('layer-action', { detail: { type: 'moveDown' } })
              )
            }
          >
            下移一层
          </button>
          <button
            onClick={() =>
              document.dispatchEvent(
                new CustomEvent('layer-action', { detail: { type: 'moveToTop' } })
              )
            }
          >
            移动到最前
          </button>
          <button
            onClick={() =>
              document.dispatchEvent(
                new CustomEvent('layer-action', { detail: { type: 'moveToBottom' } })
              )
            }
          >
            移动到最后
          </button>

          <button onClick={() => this.fire('makeComponent')}>变为组件</button>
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
  selectLayer = (layerId: string, layer: Konva.Layer) => {
    this.selectedLayerId = layerId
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
    const node = stage?.findOne('#' + layerId) ?? null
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

  // 渲染图层项
  renderLayerItem(layer: Konva.Layer, depth = 0, index = 0): any {
    // 修复：只有当Group有真正的子元素（非hit-rect）时才认为有子元素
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

    console.log(layers)

    return (
      <div class="layers-container">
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
        <div class="layers-list">
          {layers.flatMap((layer, index) => this.renderLayerItem(layer, 0, index))}
        </div>
      </div>
    )
  }

  // 初始化（可选）
  installed() {
    this.editingLayerId = null
    this.editingLayerName = ''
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
