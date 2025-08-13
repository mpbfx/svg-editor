import type { ElementData, Transform } from '@/store'

import { elements } from '@/store'

// 将ElementData.type转换为SVG元素类型
function mapElementTypeToSVG(type: ElementData['type']): string {
  switch (type) {
    case 'rectangle':
      return 'rect'
    case 'circle':
      return 'circle'
    case 'line':
      return 'line'
    case 'path':
      return 'path'
    default:
      return 'g'
  }
}

// 将Transform转换为SVG transform字符串
function transformToSVGString(transform: Transform): string {
  const parts: string[] = []

  // 平移
  if (transform.x !== 0 || transform.y !== 0) {
    parts.push(`translate(${transform.x}, ${transform.y})`)
  }

  // 旋转
  if (transform.rotation !== 0) {
    parts.push(`rotate(${transform.rotation})`)
  }

  // 缩放
  if (transform.scaleX !== 1 || transform.scaleY !== 1) {
    if (transform.scaleX === transform.scaleY) {
      parts.push(`scale(${transform.scaleX})`)
    } else {
      parts.push(`scale(${transform.scaleX}, ${transform.scaleY})`)
    }
  }

  return parts.join(' ')
}

// 将ElementData转换为SVG元素字符串
function elementToSVGString(element: ElementData): string {
  if (!element.visible) return ''

  const tagName = mapElementTypeToSVG(element.type)
  const attrs: string[] = []

  // 添加id
  attrs.push(`id="${element.id}"`)

  // 添加基础属性
  switch (element.type) {
    case 'rectangle':
      attrs.push(`x="${element.transform.x}"`)
      attrs.push(`y="${element.transform.y}"`)
      attrs.push(`width="${element.attrs.width || 0}"`)
      attrs.push(`height="${element.attrs.height || 0}"`)
      if (element.attrs.rx) attrs.push(`rx="${element.attrs.rx}"`)
      if (element.attrs.ry) attrs.push(`ry="${element.attrs.ry}"`)
      break

    case 'circle':
      attrs.push(`cx="${element.transform.x}"`)
      attrs.push(`cy="${element.transform.y}"`)
      attrs.push(`r="${element.attrs.radius || 0}"`)
      break

    case 'line':
      if (Array.isArray(element.attrs.points) && element.attrs.points.length >= 4) {
        attrs.push(`x1="${element.attrs.points[0]}"`)
        attrs.push(`y1="${element.attrs.points[1]}"`)
        attrs.push(`x2="${element.attrs.points[2]}"`)
        attrs.push(`y2="${element.attrs.points[3]}"`)
      }
      break

    case 'path':
      attrs.push(`d="${element.attrs.d || ''}"`)
      break
  }

  // 添加样式属性
  if (element.style.fill !== undefined) {
    attrs.push(`fill="${element.style.fill}"`)
  }
  if (element.style.stroke !== undefined) {
    attrs.push(`stroke="${element.style.stroke}"`)
  }
  if (element.style.strokeWidth !== undefined) {
    attrs.push(`stroke-width="${element.style.strokeWidth}"`)
  }
  if (element.style.opacity !== undefined) {
    attrs.push(`opacity="${element.style.opacity}"`)
  }

  // 添加变换（除了已经应用到坐标的平移）
  const transform = { ...element.transform }
  if (element.type !== 'rectangle' && element.type !== 'circle') {
    // 对于非矩形和圆形，需要添加变换
    const transformStr = transformToSVGString(transform)
    if (transformStr) {
      attrs.push(`transform="${transformStr}"`)
    }
  } else {
    // 对于矩形和圆形，只添加旋转和缩放
    const transformStr = transformToSVGString({
      x: 0,
      y: 0,
      rotation: transform.rotation,
      scaleX: transform.scaleX,
      scaleY: transform.scaleY,
    })
    if (transformStr) {
      attrs.push(`transform="${transformStr}"`)
    }
  }

  return `<${tagName} ${attrs.join(' ')} />`
}

// 导出当前画布为SVG字符串
export function exportCanvasToSVG(
  options: {
    width?: number
    height?: number
    viewBox?: string
    includeInvisible?: boolean
  } = {}
): string {
  const {
    width = 800,
    height = 600,
    viewBox = `0 0 ${width} ${height}`,
    includeInvisible = false,
  } = options

  // 获取所有可见元素
  const visibleElements = elements.value.filter(el => includeInvisible || el.visible)

  // 生成SVG元素字符串
  const elementStrings = visibleElements.map(elementToSVGString).filter(str => str.length > 0)

  // 构建完整的SVG
  const svgContent = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg"`,
    `     width="${width}"`,
    `     height="${height}"`,
    `     viewBox="${viewBox}">`,
    ...elementStrings.map(str => `  ${str}`),
    `</svg>`,
  ].join('\n')

  return svgContent
}

// 下载SVG文件
export function downloadSVG(
  filename: string = 'canvas.svg',
  options?: Parameters<typeof exportCanvasToSVG>[0]
): void {
  const svgContent = exportCanvasToSVG(options)
  const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  URL.revokeObjectURL(url)
}

// 复制SVG到剪贴板
export async function copySVGToClipboard(
  options?: Parameters<typeof exportCanvasToSVG>[0]
): Promise<boolean> {
  try {
    const svgContent = exportCanvasToSVG(options)
    await navigator.clipboard.writeText(svgContent)
    return true
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to copy SVG to clipboard:', error)
    return false
  }
}
