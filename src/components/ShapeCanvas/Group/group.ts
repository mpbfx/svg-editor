// Group.ts

import Konva from 'konva'


// import { allElements } from '@/store/shapesState'
// ✅ 直接从你的组件管理文件导入实例
import { componentManager } from '../ShapeComponent/shapeComponent'

import { allElements, activeTool, penMode } from '@/store'


// ✅ 如果你用的是 default export，就用这句：
// import componentManager from '../ShapeComponent/shapeComponent';

export default class Group {
  private stage: Konva.Stage
  private layer: Konva.Layer
  private transformer: Konva.Transformer

  private isSelecting = false
  private selectionRect: Konva.Rect | null = null
  private selectionStart: { x: number; y: number } | null = null

  constructor(stage: Konva.Stage, layer: Konva.Layer, transformer: Konva.Transformer) {
    this.stage = stage
    this.layer = layer
    this.transformer = transformer

    this.initEvents()
    this.initComponentEvents() // 初始化组件拖拽事件
  }

  private initEvents() {
    this.stage.on('mousedown', e => {
      if (e.target !== this.stage) return

      const pos = this.stage.getPointerPosition()
      if (!pos) return


      // 当前工具为 pen 且处于创建模式时禁止启动矩形框选
      // 编辑模式下允许框选
      if (activeTool.value === 'pen' && penMode.value === 'create') return


      this.startSelection(pos)
    })

    this.stage.on('mousemove', () => {
      if (!this.isSelecting) return

      const pos = this.stage.getPointerPosition()
      if (!pos || !this.selectionRect || !this.selectionStart) return

      this.selectionRect.x(Math.min(this.selectionStart.x, pos.x))
      this.selectionRect.y(Math.min(this.selectionStart.y, pos.y))
      this.selectionRect.width(Math.abs(pos.x - this.selectionStart.x))
      this.selectionRect.height(Math.abs(pos.y - this.selectionStart.y))

      this.layer.batchDraw()
    })

    this.stage.on('mouseup', () => {
      if (this.isSelecting) {
        this.endSelection()
      }
    })

    this.stage.on('mouseleave', () => {
      if (this.isSelecting) {
        this.cancelSelection()
      }
    })
  }

  // 新增：监听组件拖拽事件（Alt + 拖拽生成实例）
  // Group.ts（仅替换 initComponentEvents 方法）

  private initComponentEvents() {
    let previewInstance: Konva.Group | null = null // 预览用的 ghost 实例
    let isDraggingWithAlt = false

    this.layer.on('dragstart', e => {
      const target = e.target as Konva.Group

      // 只对主组件生效
      if (!target.getAttr('isComponentSource')) return

      // 记录原始位置，用于判断是否是 Alt 拖拽
      const originalX = target.x()
      const originalY = target.y()

      const handleMouseMove = (e2: MouseEvent) => {
        if (e2.altKey) {
          // 阻止原始拖拽
          target.stopDrag()

          if (!isDraggingWithAlt) {
            isDraggingWithAlt = true

            // 创建预览 ghost 实例
            const componentId = target.getAttr('componentId')
            previewInstance = this.createPreviewInstance(componentId, target)

            if (previewInstance) {
              this.layer.add(previewInstance)
              this.layer.draw()
            }
          }

          // 跟随鼠标移动预览
          const pos = this.stage.getPointerPosition()
          if (pos && previewInstance) {
            previewInstance.x(pos.x)
            previewInstance.y(pos.y)
            this.layer.batchDraw()
          }
        } else {
          // 如果 Alt 松开了，取消预览
          if (previewInstance) {
            previewInstance.destroy()
            previewInstance = null
            isDraggingWithAlt = false
            this.layer.batchDraw()
          }
        }
      }

      const handleMouseUp = () => {
        // 清理事件监听
        window.removeEventListener('mousemove', handleMouseMove)
        window.removeEventListener('mouseup', handleMouseUp)

        // 如果是 Alt 拖拽，才创建真实实例
        if (isDraggingWithAlt && previewInstance) {
          const pos = this.stage.getPointerPosition()
          if (pos) {
            const componentId = target.getAttr('componentId')
            const realInstance = componentManager.createInstance(componentId, pos.x, pos.y)
            if (realInstance) {
              this.layer.add(realInstance)
            }
          }
        }

        // 销毁预览
        if (previewInstance) {
          previewInstance.destroy()
          previewInstance = null
        }

        isDraggingWithAlt = false
        try {
          const layer = this.stage?.children?.[1] as any
          const kids = (layer?.children || []).filter((_: any, index: number) => index >= 9)
          ;(allElements as any).value = kids as any
        } catch (error) {
          void error
        }
        this.layer.draw()
      }

      window.addEventListener('mousemove', handleMouseMove)
      window.addEventListener('mouseup', handleMouseUp)
    })
  }

  /**
   * 创建预览用的 ghost 实例（半透明）
   */
  private createPreviewInstance(componentId: string, sourceGroup: Konva.Group): Konva.Group | null {
    const template = componentManager.getTemplate(componentId)
    if (!template) return null

    const ghost = template.clone({
      x: sourceGroup.x(), // 初始位置跟随鼠标
      y: sourceGroup.y(),
      draggable: false,
      listening: true,
      opacity: 0.6, // 半透明
      shadowEnabled: false,
      strokeScaleEnabled: false,
      // 不显示 badge
      children: children => {
        return children.filter(child => {
          const isBadge = child instanceof Konva.Text && child.text() === '🔧'
          return !isBadge
        })
      },
    })

    // 也可以加个虚线边框表示是预览
    const border = new Konva.Rect({
      x: 0,
      y: 0,
      width: ghost.width(),
      height: ghost.height(),
      stroke: '#009688',
      strokeWidth: 2,
      dash: [6, 4],
      listening: false,
    })
    ghost.add(border)
    ghost.moveToTop()

    return ghost
  }

  private startSelection(pos: { x: number; y: number }) {
    this.isSelecting = true
    this.selectionStart = pos
    this.selectionRect = new Konva.Rect({
      x: pos.x,
      y: pos.y,
      width: 0,
      height: 0,
      fill: 'rgba(90, 180, 255, 0.1)',
      stroke: '#5CA4FF',
      strokeWidth: 2,
      dash: [8, 6],
      listening: false,
      id: 'selection-rectangle',
    })

    this.layer.add(this.selectionRect)
    this.layer.batchDraw()
  }

  private endSelection() {
    if (!this.selectionRect) return

    const rect = this.selectionRect.getClientRect()
    const nodesToSelect: Konva.Node[] = []

    const children = this.stage.children[1].children
    const realNodes = children
      .filter(child => child.id() !== 'selection-rectangle')
      .filter((child, index) => index >= 9)

    realNodes.forEach(shape => {
      if (shape.getAttr('locked') === true) {
        return
      }
      const shapeRect = shape.getClientRect()
      if (Konva.Util.haveIntersection(rect, shapeRect)) {
        nodesToSelect.push(shape)
      }
    })

    this.transformer.nodes(nodesToSelect)
    this.cleanup()
  }

  private cancelSelection() {
    this.cleanup()
  }

  private cleanup() {
    if (this.selectionRect) {
      this.selectionRect.destroy()
      this.selectionRect = null
    }
    this.isSelecting = false
    this.selectionStart = null
    this.layer.batchDraw()
  }

  /**
   * 将选中的节点组合成 Group
   */
  public groupSelected(nodes: Konva.Node[]): Konva.Group | null {
    const validShapes = nodes.filter(
      (node): node is Konva.Node => node instanceof Konva.Node && node.getAttr('locked') !== true
    )

    if (validShapes.length < 2) {
      console.log('至少需要两个元素才能组合')
      return null
    }

    let minX = Infinity,
      minY = Infinity
    let maxX = -Infinity,
      maxY = -Infinity

    validShapes.forEach(shape => {
      const rect = shape.getClientRect()
      minX = Math.min(minX, rect.x)
      minY = Math.min(minY, rect.y)
      maxX = Math.max(maxX, rect.x + rect.width)
      maxY = Math.max(maxY, rect.y + rect.height)
    })

    const groupWidth = maxX - minX
    const groupHeight = maxY - minY

    const group = new Konva.Group({
      x: minX,
      y: minY,
      draggable: true,
      name: 'group-item',
      id: `group-${Date.now()}`, // ✅ 每个 group 都有唯一 id
    })

    validShapes.forEach(shape => {
      const relativeX = shape.x() - minX
      const relativeY = shape.y() - minY

      shape.remove()
      shape.x(relativeX)
      shape.y(relativeY)

      group.add(shape)
    })

    const hitRect = new Konva.Rect({
      x: 0,
      y: 0,
      width: groupWidth,
      height: groupHeight,
      fill: 'black',
      opacity: 0,
      listening: true,
      locked: false,
      id: 'hit-rect',
    })

    group.add(hitRect)

    // ✅ 新增：点击 Group 触发 external-select 事件
    group.on('click tap', e => {
      // 防止事件冒泡（比如被 stage 的 selection 干扰）
      e.cancelBubble = true

      // 确保是点击 Group 本身或 hitRect
      if (e.target === group || e.target === hitRect) {
        const selectedNodes = this.transformer.nodes()
        const isSelected = selectedNodes.includes(group)

        // 如果还没被选中，就触发外部选中事件
        if (!isSelected) {
          const evt = new CustomEvent('external-select', {
            detail: { nodeId: group.id() },
          })
          document.dispatchEvent(evt)
        }
      }
    })

    // ✅ 保持原有的 transformer 选中逻辑
    group.on('click tap', e => {
      if (e.target === group || e.target === hitRect) {
        this.transformer.nodes([group])
        this.layer.draw()
      }
    })

    this.layer.add(group)
    this.transformer.nodes([group])
    this.layer.draw()

    return group
  }
  /**
   * 解组
   */
  public ungroup(nodes: Konva.Node[]): boolean {
    if (nodes.length !== 1) {
      console.warn('请先选中一个组合')
      return false
    }

    const group = nodes[0]
    if (!group || !(group instanceof Konva.Group)) {
      console.warn('ungroup 失败：传入的不是 Konva.Group 实例')
      return false
    }

    if (!group.hasName('group-item')) {
      console.warn('该 Group 不支持解组（缺少 name="group-item"）')
      return false
    }

    const children = [...group.getChildren()]
    const realChildren = children.filter(child => {
      if (!(child instanceof Konva.Rect)) return true
      return child.getAttr('id') !== 'hit-rect'
    })

    realChildren.forEach(child => {
      child.remove()
      const globalX = child.x() + group.x()
      const globalY = child.y() + group.y()
      child.x(globalX)
      child.y(globalY)
      child.draggable(true)
      child.listening(true)
      this.layer.add(child)
    })

    group.destroy()
    this.transformer.nodes(realChildren)
    this.layer.draw()

    console.log('🎉 解组成功！释放节点数：', realChildren.length)
    return true
  }

  /**
   * 将当前选中的 Group 转为 Component（主组件）
   */
  public makeComponent() {
    const nodes = this.transformer.nodes()
    if (nodes.length !== 1) {
      alert('请选中一个 Group 来创建组件')
      return
    }

    const group = nodes[0]
    if (!(group instanceof Konva.Group)) {
      alert('只能将 Group 转为组件')
      return
    }

    // ✅ 直接使用导入的 componentManager
    componentManager.createComponent(group)
    this.layer.draw()
  }

  public destroy() {
    this.stage.off('mousedown')
    this.stage.off('mousemove')
    this.stage.off('mouseup')
    this.stage.off('mouseleave')
    this.layer.off('dragstart')
    this.cleanup()
  }
}
