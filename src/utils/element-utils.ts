// 全局变量：保存所有已处理过的元素命名记录（id -> {prefix, suffix}）
export const elementHistory: Map<string, { prefix: string; suffix: number }> = new Map()
export const prefixMaxSuffix: Map<string, number> = new Map()

/**
 * 将元素转换为图层格式并统一命名
 * @param elements 元素数组
 * @returns 转换后的图层数组
 */
export function convertElementsToLayers(elements: any[]): any[] {
  if (!elements || elements.length === 0) {
    return []
  }

  // 步骤1：先处理所有元素，更新历史记录（仅处理新元素）
  elements.forEach(element => {
    const elementId = element.id
    // 如果是已处理过的元素，直接跳过
    if (elementHistory.has(elementId)) {
      return
    }

    // console.log(element)

    // 提取前缀（如 "circle-123" -> "circle"）
    const name = element.name || element.id
    const match = name.match(/^([a-zA-Z]+)-/)
    const prefix = match ? match[1] : 'Path'

    // 计算当前前缀的最大计数（新元素的后缀 = 最大计数 + 1）
    const currentMax = prefixMaxSuffix.get(prefix) || 0
    const newSuffix = currentMax + 1

    // 保存到历史记录
    elementHistory.set(elementId, { prefix, suffix: newSuffix })
    // 更新前缀的最大计数
    prefixMaxSuffix.set(prefix, newSuffix)
  })

  // 步骤2：将元素数组倒置（新元素显示在最前面）
  const reversedElements = [...elements].reverse()

  // 步骤3：按图层ID分组
  const layerGroups = new Map<string, any[]>()
  reversedElements.forEach(element => {
    const layerId = element.layerId || 'default-layer'
    if (!layerGroups.has(layerId)) {
      layerGroups.set(layerId, [])
    }
    layerGroups.get(layerId)!.push(element)
  })

  // 步骤4：生成图层（使用历史记录中的命名）
  const layers: any[] = []
  layerGroups.forEach((groupElements, layerId) => {
    const layerElements = groupElements.map(element => {
      // 从历史记录中获取命名信息（必存在，因为步骤1已处理）
      const { prefix, suffix } = elementHistory.get(element.id)!
      const newName = `${prefix} ${suffix}`

      return {
        attrs: {
          id: element.id,
          name: newName, // 使用历史记录中的命名（旧元素不变，新元素递增）
          image: element.image || null,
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
        // 子元素递归处理（同样保留历史命名）
        children: element.children ? convertElementsToLayers(element.children) : [],
      }
    })

    layers.push(...layerElements)
  })
  console.log(layers)

  return layers
}

/**
 * 获取元素的显示名称（类型+编号）
 * @param element 元素对象
 * @returns 格式化的显示名称
 */
// export function getElementDisplayName(element: any): string {
//   if (!element || !element.id) return '';

//   // 如果已有处理记录，直接使用
//   if (elementHistory.has(element.id)) {
//     const { prefix, suffix } = elementHistory.get(element.id)!;
//     return `${prefix} ${suffix}`;
//   }
//   // 否则返回原始名称或ID
//   return element.name || element.id;
// }

// /**
//  * 获取元素的显示名称（类型+编号）
//  * @param element 元素对象
//  * @returns 格式化的显示名称
//  */
// export function getElementDisplayName(element: any): string {
//   if (!element || !element.id) return '';

//   // 1. 如果已有处理记录，直接使用（最高效）
//   if (elementHistory.has(element.id)) {
//     const { prefix, suffix } = elementHistory.get(element.id)!;
//     return `${prefix} ${suffix}`;
//   }

//   // 2. 没有记录，只处理这一个元素（包装为数组）
//   convertElementsToLayers([element]);

//   // 3. 处理后再次检查
//   if (elementHistory.has(element.id)) {
//     const { prefix, suffix } = elementHistory.get(element.id)!;
//     return `${prefix} ${suffix}`;
//   }

//   // 4. 如果还是没有（极少情况），应急处理
//   const name = element.name || element.id;
//   const match = name.match(/^([a-zA-Z]+)-/);
//   const prefix = match ? match[1] : 'Path';

//   // 计算当前前缀的最大计数
//   const currentMax = prefixMaxSuffix.get(prefix) || 0;
//   const newSuffix = currentMax + 1;

//   // 保存到历史记录
//   elementHistory.set(element.id, { prefix, suffix: newSuffix });
//   // 更新前缀的最大计数
//   prefixMaxSuffix.set(prefix, newSuffix);

//   return `${prefix} ${newSuffix}`;
// }

/**
 * 获取元素的显示名称（类型+编号）
 * @param idOrElement 元素id字符串或完整元素对象
 * @param element 可选的元素对象(如果第一个参数是id)
 * @returns 格式化的显示名称
 */
export function getElementDisplayName(idOrElement: string | any, element?: any): string {
  // 处理不同的参数情况
  let id: string
  let actualElement: any = null

  // 确定id和元素对象
  if (typeof idOrElement === 'string') {
    // 第一个参数是id字符串
    id = idOrElement
    actualElement = element || null
  } else {
    // 第一个参数是元素对象
    if (!idOrElement || !idOrElement.id) return ''
    id = idOrElement.id
    actualElement = idOrElement
  }

  // 1. 如果已有处理记录，直接使用（最高效）
  if (elementHistory.has(id)) {
    const { prefix, suffix } = elementHistory.get(id)!
    return `${prefix} ${suffix}`
  }

  // 如果只有id没有元素对象，我们无法进一步处理
  if (!actualElement) {
    return id // 返回原始id
  }

  // 2. 没有记录，处理这一个元素（包装为数组）
  convertElementsToLayers([actualElement])

  // 3. 处理后再次检查
  if (elementHistory.has(id)) {
    const { prefix, suffix } = elementHistory.get(id)!
    return `${prefix} ${suffix}`
  }

  // 4. 如果还是没有（极少情况），应急处理
  const name = actualElement.name || id
  const match = name.match(/^([a-zA-Z]+)-/)
  const prefix = match ? match[1] : 'Path'

  // 计算当前前缀的最大计数
  const currentMax = prefixMaxSuffix.get(prefix) || 0
  const newSuffix = currentMax + 1

  // 保存到历史记录
  elementHistory.set(id, { prefix, suffix: newSuffix })
  // 更新前缀的最大计数
  prefixMaxSuffix.set(prefix, newSuffix)

  return `${prefix} ${newSuffix}`
}
