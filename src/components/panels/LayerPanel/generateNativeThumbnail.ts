import Konva from 'konva'

/**
 * 原生极简图层缩略图生成器（TDD 初始占位）
 * 设计目标：不使用深拷贝、不使用多余画布、直接通过原生 toDataURL() 生成热区截图。
 * @param shapes Konva 节点数组
 * @param thumbSize 缩略图的最大可用边长（例如 32）
 * @param padding 生成缩略图的留白边距（例如 2）
 * @returns {string | null} 缩略图的 Base64 编码数据
 */
export function generateNativeThumbnail(
  shapes: Konva.Node[],
  thumbSize = 32,
  padding = 2
): string | null {
  if (!shapes || shapes.length === 0) return null

  // 1. 获取所有选中图形包裹并集的边界框 (Bounding Box)
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity

  shapes.forEach(shape => {
    // getClientRect() 会返回相对于舞台的实际尺寸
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

  // 2. 算出去掉 Padding 之后的实际内容最大边长
  const innerSize = thumbSize - padding * 2

  // 计算恰当的像素比，使更长的一边也能完整塞进边长为innerSize的小方块里去
  let pixelRatio = Math.min(innerSize / contentWidth, innerSize / contentHeight) || 1
  if (pixelRatio > 4) pixelRatio = 4 // 控制溢出防守

  // 3. 计算在原生尺度下，为了塞下 Padding，裁切框还需要往外扩张多少原生长度
  const paddingInNativeLength = padding / pixelRatio

  // 4. 对包含这些 Shape 的最上级共同节点原生调用 `toDataURL`！
  try {
    const targetNode = shapes[0]

    // 【性能魔法】：将区域对准、使用 pixelRatio 在底层 C++ Canvas 直接进行画面缩样与光栅化
    return targetNode.toDataURL({
      x: minX - paddingInNativeLength,
      y: minY - paddingInNativeLength,
      width: contentWidth + paddingInNativeLength * 2,
      height: contentHeight + paddingInNativeLength * 2,
      pixelRatio: pixelRatio,
    })
  } catch (error) {
    console.warn('Native Thumbnail Generation Failed:', error)
    return null
  }
}
