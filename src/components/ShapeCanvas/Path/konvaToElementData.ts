import Konva from 'konva'

import { ElementData, ElementType } from '@/store/types' // 导入你的类型定义

// 定义属性值和样式值的类型
type AttrValue = string | number | boolean | null
type StyleValue = string | number | boolean | null

interface Transform {
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
  skewX?: number
  skewY?: number
}

/**
 * 将Konva节点转换为ElementData结构（无需手动传入layerId和parentId）
 * @param node Konva节点对象
 * @returns 转换后的ElementData对象
 */
export function konvaToElementData(node: Konva.Node): ElementData {
  // 自动获取图层ID（从节点所属的图层中提取）
  const layer = node.getLayer()
  const layerId = layer?.id() || 'default-layer'

  // 自动获取父节点ID（从直接父节点中提取）
  const parent = node.getParent()
  const parentId = parent?.id() && parent.getClassName() !== 'Stage' ? parent.id() : undefined
  // 排除Stage作为父节点（因为Stage是最顶层容器，不算实际父节点）

  // 确定元素类型（转换为小写的类名）
  const type = node.getClassName().toLowerCase() as ElementType

  // 提取基础属性
  const baseAttrs: Record<string, AttrValue> = {
    id: node.id(),
    x: node.x(),
    y: node.y(),
    visible: node.visible(),
    opacity: node.opacity(),
    ...(node.getAttr('locked') !== undefined && { locked: node.getAttr('locked') }),
  }

  // 根据节点类型提取特定属性
  let elementAttrs = { ...baseAttrs }

  if (node instanceof Konva.Shape) {
    // 形状类节点的通用属性
    elementAttrs = {
      ...elementAttrs,
      fill: node.fill() || null,
      stroke: node.stroke() || null,
      strokeWidth: node.strokeWidth() || 0,
      strokeDasharray: node.strokeDasharray() || null,
      cornerRadius: node.getAttr('cornerRadius') || 0,
      shadowColor: node.shadowColor() || null,
      shadowBlur: node.shadowBlur() || 0,
      shadowOffsetX: node.shadowOffsetX() || 0,
      shadowOffsetY: node.shadowOffsetY() || 0,
      shadowOpacity: node.shadowOpacity() || 0,
    }

    // 路径特定属性
    if (node instanceof Konva.Path) {
      elementAttrs.d = node.data() || ''
    }

    // 矩形特定属性
    if (node instanceof Konva.Rect) {
      elementAttrs.width = node.width()
      elementAttrs.height = node.height()
      elementAttrs.cornerRadius = node.cornerRadius()
    }

    // 圆形特定属性
    if (node instanceof Konva.Circle) {
      elementAttrs.radius = node.radius()
    }

    // 椭圆特定属性
    if (node instanceof Konva.Ellipse) {
      elementAttrs.rx = node.rx()
      elementAttrs.ry = node.ry()
    }

    // 文本特定属性
    if (node instanceof Konva.Text) {
      elementAttrs.text = node.text()
      elementAttrs.fontSize = node.fontSize()
      elementAttrs.fontFamily = node.fontFamily()
      elementAttrs.fontStyle = node.fontStyle() || null
      elementAttrs.align = node.align()
      elementAttrs.verticalAlign = node.verticalAlign()
      elementAttrs.lineHeight = node.lineHeight()
    }
  }

  // 提取样式（Konva样式通常直接作为属性存在，这里映射常用样式）
  const style: Record<string, StyleValue> = {
    opacity: node.opacity(),
    cursor: node.getAttr('cursor') || null,
  }

  // 提取变换信息
  const transform: Transform = {
    x: node.x(),
    y: node.y(),
    rotation: node.rotation(),
    scaleX: node.scaleX(),
    scaleY: node.scaleY(),
    skewX: node.skewX() || 0,
    skewY: node.skewY() || 0,
  }

  // 处理子节点（主要是Group类型）
  let children: ElementData[] | undefined
  if (node instanceof Konva.Group || node instanceof Konva.Layer) {
    children = node.children
      .filter(
        child =>
          // 过滤掉内部临时节点
          !['hit-rect', 'selection-rectangle', 'transformer'].includes(child.id())
      )
      .map(child => konvaToElementData(child)) // 递归转换子节点（自动获取子节点的parentId）
  }

  // 提取元数据（自定义属性）
  const metadata: Record<string, string | number | boolean> = {}
  const customAttrs = node.getAttrs()
  Object.keys(customAttrs).forEach(key => {
    // 筛选出自定义元数据（排除Konva原生属性）
    if (!['x', 'y', 'width', 'height', 'fill', 'stroke', 'visible', 'opacity'].includes(key)) {
      const value = customAttrs[key]
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        metadata[key] = value
      }
    }
  })

  // 构建并返回ElementData对象
  return {
    id: node.id(),
    type,
    name: node.name() || undefined,
    attrs: elementAttrs,
    style,
    transform,
    children: children?.length ? children : undefined,
    parentId, // 自动获取的父节点ID
    layerId, // 自动获取的图层ID
    locked: node.getAttr('locked') || false,
    visible: node.visible() !== false,
    metadata: Object.keys(metadata).length ? metadata : undefined,
  }
}
