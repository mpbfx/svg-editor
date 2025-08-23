import { tag, Component } from 'omi'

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

  // 获取图层图标
  // getLayerIcon(className: string) {
  //   const icons = {
  //     Group: (
  //       <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
  //         <path
  //           stroke-linecap="round"
  //           stroke-linejoin="round"
  //           stroke-width="2"
  //           d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
  //         />
  //       </svg>
  //     ),
  //     Path: (
  //       <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
  //         <path
  //           stroke-linecap="round"
  //           stroke-linejoin="round"
  //           stroke-width="2"
  //           d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
  //         />
  //       </svg>
  //     ),
  //     Rect: (
  //       <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
  //         <rect x="3" y="3" width="18" height="18" rx="2" ry="2" stroke-width="2" />
  //       </svg>
  //     ),
  //     Circle: (
  //       <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
  //         <circle cx="12" cy="12" r="9" stroke-width="2" />
  //       </svg>
  //     ),
  //     Text: (
  //       <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
  //         <path
  //           stroke-linecap="round"
  //           stroke-linejoin="round"
  //           stroke-width="2"
  //           d="M4 6h16M4 12h8m-8 6h16"
  //         />
  //       </svg>
  //     ),
  //   }

  //   // 默认返回 Rect 图标（可改为根据 className 动态返回）
  //   return icons[className] || icons.Rect
  // }

  // 获取图层显示名称
  getLayerName(layer: Layer) {
    if (
      layer.attrs.name &&
      layer.attrs.name !== 'custom-path' &&
      layer.attrs.name !== 'group-item'
    ) {
      return layer.attrs.name
    }
    if (layer.attrs.id) {
      return layer.attrs.id
    }
    return layer.className
  }

  // 获取图层ID
  getLayerId(layer: Layer, index: number) {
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
  selectLayer = (layerId: string) => {
    this.selectedLayerId = layerId
    this.props.onLayerSelect?.(layerId)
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
  toggleLock = (layerId: string, layer: Layer) => {
    const newLocked = !layer.attrs.locked
    console.log('切换锁定状态:', layerId, '从', layer.attrs.locked, '到', newLocked)

    // 在Canvas中找到对应的Konva节点并更新其锁定状态
    const stage = (window as any).globalStage
    if (stage && stage.children[1]) {
      const targetLayer = stage.children[1]
      const targetNode = targetLayer.findOne('#' + layerId)
      if (targetNode) {
        targetNode.draggable(!newLocked)
        console.log('✅ 已更新Konva节点锁定状态:', layerId, newLocked)
      } else {
        console.log('❌ 未找到Konva节点:', layerId)
      }
    }

    // 更新图层数据
    layer.attrs.locked = newLocked
    this.props.onLayerToggleLock?.(layerId, newLocked)
    this.update()
  }

  // 渲染可见性按钮
  renderVisibilityButton(layer: Layer, layerId: string) {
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
  renderLockButton(layer: Layer, layerId: string) {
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
  renderLayerItem(layer: Layer, depth = 0, index = 0): any {
    const hasChildren = layer.children && layer.children.length > 0
    const layerId = this.getLayerId(layer, index)
    const layerName = this.getLayerName(layer)
    // const icon = this.getLayerIcon(layer.className)
    const isSelected = this.selectedLayerId === layerId
    const isExpanded = this.expandedLayers.has(layerId)
    const isLocked = layer.attrs.locked || false
    const isVisible = layer.attrs.visible !== false

    const indentClass = depth > 0 ? `indent-${Math.min(depth, 6)}` : ''
    let itemClass = `layer-item ${indentClass}`

    if (isSelected) itemClass += ' selected'
    if (isLocked) itemClass += ' locked'
    if (!isVisible) itemClass += ' hidden'

    const layerElement = (
      <div class={itemClass} onClick={() => this.selectLayer(layerId)}>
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
          <span class={`layer-name ${layer.className === 'Group' ? 'group' : ''}`}>
            {layerName}
            {layer.className === 'Group' ? (
              <span class="layer-count">({layer.children?.length || 0})</span>
            ) : null}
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
      const childrenElements = layer
        .children!.filter(child => child.attrs?.id !== 'hit-rect') // 👈 过滤掉 id 为 'hit-rect' 的子图层
        .flatMap((child, childIndex) => this.renderLayerItem(child, depth + 1, childIndex))

      elements.push(
        <div class={`children-container ${isExpanded ? 'expanded' : ''}`}>{childrenElements}</div>
      )
    }

    return elements
  }

  render() {
    const layers = this.props.layers || []

    return (
      <div class="layers-container">
        {/* Header */}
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
}
