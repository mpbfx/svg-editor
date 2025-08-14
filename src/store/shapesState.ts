/**
 * 图形状态管理
 */

import { signal, computed } from 'omi'

import { ElementData, LayerData } from './types'

export const allElements = signal<ElementData[]>([])
// 所有图形元素
export const elements = signal<ElementData[]>([])

// 选中的元素ID列表
export const selectedElementIds = signal<string[]>([])

// 图层列表
export const layers = signal<LayerData[]>([
  {
    id: 'default-layer',
    name: '图层 1',
    visible: true,
    locked: false,
    opacity: 1,
    order: 0,
    children: [],
  },
])

// 当前活动图层ID
export const activeLayerId = signal<string>('default-layer')

// 选中的元素对象列表
export const selectedElements = computed(() => {
  const elementMap = new Map(elements.value.map(el => [el.id, el]))
  return selectedElementIds.value.map(id => elementMap.get(id)).filter(Boolean) as ElementData[]
})

// 可见的元素列表
export const visibleElements = computed(() => {
  return elements.value.filter(element => {
    const layer = layers.value.find(l => l.id === element.layerId)
    return element.visible !== false && layer?.visible !== false
  })
})

// 当前活动图层
export const activeLayer = computed(() => {
  return layers.value.find(layer => layer.id === activeLayerId.value)
})

// 选择状态信息
export const selectionInfo = computed(() => {
  const selected = selectedElements.value
  return {
    count: selected.length,
    hasSelection: selected.length > 0,
    isSingleSelection: selected.length === 1,
    isMultipleSelection: selected.length > 1,
    types: [...new Set(selected.map(el => el.type))],
  }
})

// 图层树结构（按order排序）
export const layerTree = computed(() => {
  return [...layers.value].sort((a, b) => a.order - b.order)
})

// 元素统计信息
export const elementsStats = computed(() => {
  const stats = elements.value.reduce(
    (acc, element) => {
      acc[element.type] = (acc[element.type] || 0) + 1
      return acc
    },
    {} as Record<string, number>
  )

  return {
    total: elements.value.length,
    byType: stats,
    selected: selectedElementIds.value.length,
  }
})

// 添加元素
export const addElement = (element: ElementData) => {
  // 确保元素有有效的图层ID
  if (!element.layerId) {
    element.layerId = activeLayerId.value
  }

  // 确保元素有默认的transform
  if (!element.transform) {
    element.transform = {
      x: 0,
      y: 0,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    }
  }

  elements.value = [...elements.value, element]

  // 自动选中新添加的元素
  setSelectedElements([element.id])
}

// 删除元素
export const deleteElement = (elementId: string) => {
  elements.value = elements.value.filter(el => el.id !== elementId)

  // 从选择中移除
  setSelectedElements(selectedElementIds.value.filter(id => id !== elementId))
}

// 删除多个元素
export const deleteElements = (elementIds: string[]) => {
  const idsSet = new Set(elementIds)
  elements.value = elements.value.filter(el => !idsSet.has(el.id))

  // 清空选择
  clearSelection()
}

// 更新元素
export const updateElement = (elementId: string, updates: Partial<ElementData>) => {
  elements.value = elements.value.map(el => (el.id === elementId ? { ...el, ...updates } : el))
}

// 批量更新元素
export const updateElements = (updates: Array<{ id: string; data: Partial<ElementData> }>) => {
  const updateMap = new Map(updates.map(u => [u.id, u.data]))

  elements.value = elements.value.map(el => {
    const update = updateMap.get(el.id)
    return update ? { ...el, ...update } : el
  })
}

// 复制元素
export const duplicateElement = (elementId: string) => {
  const element = elements.value.find(el => el.id === elementId)
  if (!element) return null

  const duplicated: ElementData = {
    ...element,
    id: `${element.id}_copy_${Date.now()}`,
    transform: {
      ...element.transform,
      x: element.transform.x + 20,
      y: element.transform.y + 20,
    },
  }

  addElement(duplicated)
  return duplicated
}

// 移动元素到指定位置
export const moveElement = (elementId: string, x: number, y: number) => {
  const element = elements.value.find(el => el.id === elementId)
  if (!element) return

  updateElement(elementId, {
    transform: {
      ...element.transform,
      x,
      y,
    },
  })
}

// 移动多个元素
export const moveElements = (elementIds: string[], deltaX: number, deltaY: number) => {
  const updates = elementIds
    .map(id => {
      const element = elements.value.find(el => el.id === id)
      if (!element) return null

      return {
        id,
        data: {
          transform: {
            ...element.transform,
            x: element.transform.x + deltaX,
            y: element.transform.y + deltaY,
          },
        },
      }
    })
    .filter(Boolean) as Array<{ id: string; data: Partial<ElementData> }>

  updateElements(updates)
}

// 设置选中的元素
export const setSelectedElements = (elementIds: string[]) => {
  // 过滤出存在的元素ID
  const validIds = elementIds.filter(id => elements.value.some(el => el.id === id))
  selectedElementIds.value = validIds
}

// 选择单个元素
export const selectElement = (elementId: string) => {
  setSelectedElements([elementId])
}

// 添加到选择
export const addToSelection = (elementId: string) => {
  if (!selectedElementIds.value.includes(elementId)) {
    selectedElementIds.value = [...selectedElementIds.value, elementId]
  }
}

// 从选择中移除
export const removeFromSelection = (elementId: string) => {
  selectedElementIds.value = selectedElementIds.value.filter(id => id !== elementId)
}

// 切换选择状态
export const toggleSelection = (elementId: string) => {
  if (selectedElementIds.value.includes(elementId)) {
    removeFromSelection(elementId)
  } else {
    addToSelection(elementId)
  }
}

// 清空选择
export const clearSelection = () => {
  selectedElementIds.value = []
}

// 全选
export const selectAll = () => {
  const visibleIds = visibleElements.value.map(el => el.id)
  setSelectedElements(visibleIds)
}

// 反选
export const invertSelection = () => {
  const allIds = elements.value.map(el => el.id)
  const selectedSet = new Set(selectedElementIds.value)
  const invertedIds = allIds.filter(id => !selectedSet.has(id))
  setSelectedElements(invertedIds)
}

// 添加图层
export const addLayer = (name: string = '新图层') => {
  const newLayer: LayerData = {
    id: `layer_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    name,
    visible: true,
    locked: false,
    opacity: 1,
    order: layers.value.length,
    children: [],
  }

  layers.value = [...layers.value, newLayer]
  setActiveLayer(newLayer.id)
  return newLayer
}

// 删除图层
export const deleteLayer = (layerId: string) => {
  if (layerId === 'default-layer') {
    return
  }

  // 删除图层中的所有元素
  const elementsInLayer = elements.value.filter(el => el.layerId === layerId)
  deleteElements(elementsInLayer.map(el => el.id))

  // 删除图层
  layers.value = layers.value.filter(layer => layer.id !== layerId)

  // 如果删除的是当前活动图层，切换到默认图层
  if (activeLayerId.value === layerId) {
    setActiveLayer('default-layer')
  }
}

// 重命名图层
export const renameLayer = (layerId: string, newName: string) => {
  layers.value = layers.value.map(layer =>
    layer.id === layerId ? { ...layer, name: newName } : layer
  )
}

// 设置活动图层
export const setActiveLayer = (layerId: string) => {
  if (layers.value.some(layer => layer.id === layerId)) {
    activeLayerId.value = layerId
  }
}

// 切换图层可见性
export const toggleLayerVisibility = (layerId: string) => {
  layers.value = layers.value.map(layer =>
    layer.id === layerId ? { ...layer, visible: !layer.visible } : layer
  )
}

// 切换图层锁定状态
export const toggleLayerLock = (layerId: string) => {
  layers.value = layers.value.map(layer =>
    layer.id === layerId ? { ...layer, locked: !layer.locked } : layer
  )
}

// 调整图层顺序
export const reorderLayer = (layerId: string, newOrder: number) => {
  layers.value = layers.value.map(layer =>
    layer.id === layerId ? { ...layer, order: newOrder } : layer
  )
}

// 根据ID获取元素
export const getElementById = (elementId: string): ElementData | undefined => {
  return elements.value.find(el => el.id === elementId)
}

// 根据类型获取元素
export const getElementsByType = (type: string): ElementData[] => {
  return elements.value.filter(el => el.type === type)
}

// 根据图层ID获取元素
export const getElementsByLayer = (layerId: string): ElementData[] => {
  return elements.value.filter(el => el.layerId === layerId)
}

// 检查元素是否被选中
export const isElementSelected = (elementId: string): boolean => {
  return selectedElementIds.value.includes(elementId)
}

// 检查是否有选择
export const hasSelection = (): boolean => {
  return selectedElementIds.value.length > 0
}

// 获取元素边界框
// 获取元素边界框（考虑缩放；旋转外包见下方可选段）
export const getElementBounds = (elementId: string) => {
  const el = getElementById(elementId)
  if (!el) return null

  const { x, y, scaleX = 1, scaleY = 1, rotation = 0 } = el.transform
  const { width: w0, height: h0 } = _calcLocalSize(el)

  // 先处理缩放
  let width = Math.abs(w0 * scaleX)
  let height = Math.abs(h0 * scaleY)

  // （可选）粗略处理旋转后的外包：绕 (x,y) 旋转 rotation 度
  if (rotation) {
    const rad = (rotation * Math.PI) / 180
    const cos = Math.abs(Math.cos(rad))
    const sin = Math.abs(Math.sin(rad))
    const wRot = width * cos + height * sin
    const hRot = width * sin + height * cos
    width = wRot
    height = hRot
  }

  return {
    x,
    y,
    width,
    height,
    right: x + width,
    bottom: y + height,
    centerX: x + width / 2,
    centerY: y + height / 2,
  }
}

// 获取选中元素的整体边界框
export const getSelectionBounds = () => {
  const selected = selectedElements.value
  if (selected.length === 0) return null

  let minX = Infinity,
    minY = Infinity
  let maxX = -Infinity,
    maxY = -Infinity

  selected.forEach(el => {
    const b = getElementBounds(el.id)
    if (!b) return
    minX = Math.min(minX, b.x)
    minY = Math.min(minY, b.y)
    maxX = Math.max(maxX, b.x + b.width)
    maxY = Math.max(maxY, b.y + b.height)
  })

  if (!Number.isFinite(minX)) return null

  const width = maxX - minX
  const height = maxY - minY

  return {
    x: minX,
    y: minY,
    width,
    height,
    right: maxX,
    bottom: maxY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  }
}

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

// 计算元素在“自身局部坐标系”下的宽高（不含平移；旋转外包在 getElementBounds 再处理）
function _calcLocalSize(el: ElementData): { width: number; height: number } {
  switch (el.type) {
    case 'rectangle': {
      const w = Number(el.attrs.width) || 0
      const h = Number(el.attrs.height) || 0
      return { width: w, height: h }
    }
    case 'circle': {
      const r = Number(el.attrs.radius) || 0
      return { width: 2 * r, height: 2 * r }
    }
    case 'line': {
      const pts = (el.attrs.points as number[]) || []
      if (pts.length < 4) return { width: 0, height: 0 }
      const xs = pts.filter((_, i) => i % 2 === 0)
      const ys = pts.filter((_, i) => i % 2 === 1)
      const w = Math.max(...xs) - Math.min(...xs)
      const h = Math.max(...ys) - Math.min(...ys)
      return { width: w, height: h }
    }
    case 'path': {
      const bbox = el.metadata?.bbox
      if (bbox && isFiniteNum(bbox.width) && isFiniteNum(bbox.height)) {
        return { width: bbox.width, height: bbox.height }
      }
      const er = el.metadata?.ellipseR
      if (er && isFiniteNum(er.rx) && isFiniteNum(er.ry)) {
        return { width: 2 * er.rx, height: 2 * er.ry }
      }
      return { width: 0, height: 0 }
    }
    default:
      return { width: 0, height: 0 }
  }
}
