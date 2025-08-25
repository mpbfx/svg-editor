// Group.ts

import Konva from 'konva'

import { activeTool } from '@/store'
import { penMode } from '@/store/penState'
// import { allElements } from '@/store/shapesState'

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
    // console.log(this.stage.children[0].children)
    const children = this.stage.children[1].children
    const realNodes = children
      .filter(child => child.id() !== 'selection-rectangle') // 排除 selectionRect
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
    console.log(this.stage)
  }
  /**
   * 将传入的节点数组组合成一个可拖拽的 Group
   * @param nodes Konva.Node[] - 要组合的节点（通常来自 this.transformer.nodes()）
   * @returns Konva.Group | null - 成功返回 Group，失败返回 null
   */
  public groupSelected(nodes: Konva.Node[]): Konva.Group | null {
    const validShapes = nodes.filter(
      (node): node is Konva.Node => node instanceof Konva.Node && node.getAttr('locked') !== true
    )

    if (validShapes.length < 2) {
      console.log(validShapes)

      console.log('至少需要两个元素才能组合')

      return null
    }

    let minX = Infinity,
      minY = Infinity
    let maxX = -Infinity,
      maxY = -Infinity

    // 计算包围盒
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
      id: `group-${Date.now()}`,
    })

    // ✅ 步骤1：添加子节点（保持 draggable, listening 不变）
    validShapes.forEach(shape => {
      const relativeX = shape.x() - minX
      const relativeY = shape.y() - minY

      shape.remove()
      shape.x(relativeX)
      shape.y(relativeY)

      // 🔁 保留原来的 draggable 和事件
      // shape.draggable(true); // 原样保留
      // shape.listening(true); // 不关闭！

      group.add(shape)
    })

    // ✅ 步骤2：添加“透明蒙层”拦截点击
    const hitRect = new Konva.Rect({
      x: 0,
      y: 0,
      width: groupWidth,
      height: groupHeight,
      fill: 'black',
      opacity: 0, // 完全透明
      listening: true, // 但它能接收事件
      locked: false,
      id: 'hit-rect',
    })

    group.add(hitRect)

    // ✅ 步骤3：绑定点击事件到 Group
    group.on('click tap', e => {
      // 防止子节点事件冒泡干扰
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
/**
 /**
 * 将 transformer 选中的 Group 解组
 * @param nodes - transformer.nodes()
 * @returns boolean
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

    if (children.length === 0) {
      group.destroy()
      this.transformer.nodes([])
      this.layer.draw()
      return true
    }

    // ✅ 过滤掉“幽灵矩形”：透明黑色 Rect，且没有 name/id（很可能是包围盒）
    const realChildren = children.filter(child => {
      // 不是 Rect，直接保留
      if (!(child instanceof Konva.Rect)) {
        return true
      }

      const attrs = child.getAttrs()

      // 判断是否是“幽灵背景矩形”
      const isGhostRect = attrs.id === 'hit-rect'
      return !isGhostRect // 过滤掉它
    })

    // ✅ 释放“真实”的子节点
    realChildren.forEach(child => {
      child.remove()

      // 恢复全局坐标
      const globalX = child.x() + group.x()
      const globalY = child.y() + group.y()
      child.x(globalX)
      child.y(globalY)

      // 恢复功能
      child.draggable(true)
      child.listening(true)

      // 添加回图层
      this.layer.add(child)
    })

    // ✅ 销毁 Group
    group.destroy()

    // ✅ 更新 Transformer：只选中“真实”的子节点
    this.transformer.nodes(realChildren)

    // ✅ 重绘
    this.layer.draw()

    console.log('🎉 解组成功！释放节点数：', realChildren.length)
    return true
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

  public destroy() {
    this.stage.off('mousedown')
    this.stage.off('mousemove')
    this.stage.off('mouseup')
    this.stage.off('mouseleave')
    this.cleanup()
  }
}
