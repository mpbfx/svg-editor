import Konva from 'konva'

import type { ElementData, AttrValue } from '@/store/types'

import { addElement, selectedElements, updateElement, selectElement } from '@/store/shapesState'

/**
 * 启动拖拽绘制圆形（需在画布组件中调用）
 * @param stage Konva.Stage 实例
 * @param layer Konva.Layer 实例
 * @param baseAttrs 预设的样式属性
 */
export function startCircleDrawing(
  stage: Konva.Stage,
  layer: Konva.Layer,
  baseAttrs: Partial<ElementData['attrs']> = {}
) {
  let isDrawing = false
  let startX = 0
  let startY = 0
  let previewCircle: Konva.Circle | null = null

  const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (e.evt.button !== 0) return
    isDrawing = true
    // 使用 getRelativePointerPosition 获取相对于 stage 的坐标
    const pos = stage.getRelativePointerPosition()
    if (!pos) return

    startX = pos.x
    startY = pos.y
    previewCircle = new Konva.Circle({
      x: startX,
      y: startY,
      radius: 1,
      fill: typeof baseAttrs.fill === 'string' ? baseAttrs.fill : 'orange',
      stroke: typeof baseAttrs.stroke === 'string' ? baseAttrs.stroke : 'orange',
      strokeWidth: typeof baseAttrs.strokeWidth === 'number' ? baseAttrs.strokeWidth : 2,
      name: 'preview-circle',
      opacity: 0.5,
      dash: [6, 4],
    })
    layer.add(previewCircle)
    layer.draw()
  }

  const handleMouseMove = () => {
    if (!isDrawing || !previewCircle) return
    const pos = stage.getRelativePointerPosition()
    if (!pos) return

    const dx = pos.x - startX
    const dy = pos.y - startY
    const r = Math.sqrt(dx * dx + dy * dy)

    previewCircle.radius(Math.max(1, r))
    
    layer.batchDraw()
  }

  const handleMouseUp = () => {
    if (!isDrawing || !previewCircle) return
    isDrawing = false

    const element: ElementData = {
      id: `circle_${Date.now()}`,
      type: 'circle',
      attrs: {
        cx: startX,
        cy: startY,
        r: previewCircle.radius(),
        fill: typeof baseAttrs.fill === 'string' ? baseAttrs.fill : 'orange',
        stroke: typeof baseAttrs.stroke === 'string' ? baseAttrs.stroke : 'orange',
        strokeWidth: typeof baseAttrs.strokeWidth === 'number' ? baseAttrs.strokeWidth : 2,
      },
      style: {
        fill: typeof baseAttrs.fill === 'string' ? baseAttrs.fill : 'orange',
        stroke: typeof baseAttrs.stroke === 'string' ? baseAttrs.stroke : 'orange',
        strokeWidth: typeof baseAttrs.strokeWidth === 'number' ? baseAttrs.strokeWidth : 2,
      },
      transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 },
      layerId: 'default-layer',
    }

    addElement(element)
    selectElement(element.id)

    previewCircle.destroy()
    layer.draw()

    // 解绑事件
    stage.off('mousedown', handleMouseDown)
    stage.off('mousemove', handleMouseMove)
    stage.off('mouseup', handleMouseUp)
  }

  // 绑定事件
  stage.on('mousedown', handleMouseDown)
  stage.on('mousemove', handleMouseMove)
  stage.on('mouseup', handleMouseUp)
}

/**
 * 获取当前选中的圆形数据（用于侧边栏显示）
 */
export function getSelectedCircle(): ElementData | null {
  // 从全局状态中找第一个选中的 circle
  return selectedElements.value.find(el => el.type === 'circle') || null
}

/**
 * 更新选中圆形属性（如侧边栏表单变更时调用）
 * @param attrs 要更新的属性
 * @returns 是否更新成功
 */
export function updateSelectedCircle(attrs: Partial<ElementData['attrs']>): boolean {
  const selected = selectedElements.value[0] // 假设只支持单选
  if (!selected || selected.type !== 'circle') return false

  const circleNode = findKonvaCircleById(selected.id)
  if (!circleNode) return false

  // 更新 Konva 实例
  if (attrs.cx !== undefined) circleNode.x(Number(attrs.cx))
  if (attrs.cy !== undefined) circleNode.y(Number(attrs.cy))
  if (attrs.r !== undefined) circleNode.radius(Number(attrs.r))
  if (attrs.fill !== undefined) circleNode.fill(String(attrs.fill))
  if (attrs.stroke !== undefined) circleNode.stroke(String(attrs.stroke))
  if (attrs.strokeWidth !== undefined && typeof attrs.strokeWidth === 'number') {
    circleNode.strokeWidth(attrs.strokeWidth)
  }

  // 更新全局状态（过滤掉 undefined，避免类型 AttrValue | undefined）
  const nextAttrs: Record<string, AttrValue> = { ...selected.attrs }
  Object.entries(attrs).forEach(([key, value]) => {
    if (value !== undefined) {
      nextAttrs[key] = value as AttrValue
    }
  })

  updateElement(selected.id, { attrs: nextAttrs })

  // 重绘
  circleNode.getLayer()?.batchDraw()

  return true
}

/**
 * 根据 ID 查找 Konva.Circle 实例
 * @param id 元素 ID
 * @returns Konva.Circle 实例或 null
 */
function findKonvaCircleById(id: string): Konva.Circle | null {
  const layoutElement = document.querySelector('svg-layout') as { stage?: Konva.Stage } | null
  if (!layoutElement?.stage) return null
  return layoutElement.stage.findOne(`#${id}`) as Konva.Circle | null
}
