import type { ElementData, Transform } from '@/store/types'

import { elements } from '@/store'

// 将ElementData.type转换为SVG标签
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

// 工具：解析 path d 并计算 bbox
function getPathBBox(d: string): { minX: number; minY: number; maxX: number; maxY: number } {
  const cmds = d.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g)
  if (!cmds) return { minX: 0, minY: 0, maxX: 0, maxY: 0 }

  let x = 0,
    y = 0
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity

  cmds.forEach(cmd => {
    const type = cmd[0]
    const args = cmd
      .slice(1)
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter(n => !isNaN(n))
    switch (type) {
      case 'M':
      case 'L':
        x = args[0] || 0
        y = args[1] || 0
        break
      case 'H':
        x = args[0] || 0
        break
      case 'V':
        y = args[0] || 0
        break
      // 对于复杂曲线可扩展
    }
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  })

  return { minX, minY, maxX, maxY }
}

// 将Transform转换为SVG transform字符串
function transformToSVGString(transform: Transform, element?: ElementData): string {
  const parts: string[] = []

  if (!element) {
    // 如果没有元素信息，直接返回平移+缩放+旋转的基础 transform
    if (transform.x !== 0 || transform.y !== 0) {
      parts.push(`translate(${transform.x}, ${transform.y})`)
    }
    if (transform.rotation !== 0) {
      parts.push(`rotate(${transform.rotation})`)
    }
    if (transform.scaleX !== 1 || transform.scaleY !== 1) {
      parts.push(`scale(${transform.scaleX}, ${transform.scaleY})`)
    }
    return parts.join(' ')
  }

  // 计算元素中心点
  let cx = 0,
    cy = 0
  if (element.type === 'rectangle') {
    const w = Number(element.attrs.width) || 0
    const h = Number(element.attrs.height) || 0
    cx = w / 2
    cy = h / 2
  } else if (element.type === 'circle') {
    const r = Number(element.attrs.radius) || 0
    cx = r
    cy = r
  } else if (element.type === 'path') {
    const dStr = typeof element.attrs.d === 'string' ? element.attrs.d : ''
    const bbox = getPathBBox(dStr)
    cx = (bbox.minX + bbox.maxX) / 2
    cy = (bbox.minY + bbox.maxY) / 2
  }

  // 先平移到最终位置
  if (transform.x !== 0 || transform.y !== 0) {
    parts.push(`translate(${transform.x}, ${transform.y})`)
  }

  // 如果有旋转或缩放，就围绕中心点
  if (transform.rotation !== 0 || transform.scaleX !== 1 || transform.scaleY !== 1) {
    // 平移到中心点
    parts.push(`translate(${cx}, ${cy})`)

    // 旋转
    if (transform.rotation !== 0) {
      parts.push(`rotate(${transform.rotation})`)
    }

    // 缩放
    if (transform.scaleX !== 1 || transform.scaleY !== 1) {
      parts.push(`scale(${transform.scaleX}, ${transform.scaleY})`)
    }

    // 平移回原点
    parts.push(`translate(${-cx}, ${-cy})`)
  }

  return parts.join(' ')
}

// 调试辅助
function debugTransform(element: ElementData) {
  const transformStr = transformToSVGString(element.transform, element)
  console.log(
    `[SVG Export] Element ID=${element.id}, type=${element.type}, transform=`,
    element.transform,
    '=>',
    transformStr
  )
}

// 转换成SVG元素
function elementToSVGString(element: ElementData): string {
  if (!element.visible) return ''

  const tagName = mapElementTypeToSVG(element.type)
  const attrs: string[] = []
  attrs.push(`id="${element.id}"`)

  switch (element.type) {
    case 'rectangle':
      attrs.push(`x="0"`)
      attrs.push(`y="0"`)
      attrs.push(`width="${element.attrs.width || 0}"`)
      attrs.push(`height="${element.attrs.height || 0}"`)
      if (element.attrs.rx) attrs.push(`rx="${element.attrs.rx}"`)
      if (element.attrs.ry) attrs.push(`ry="${element.attrs.ry}"`)
      break
    case 'circle':
      attrs.push(`cx="0"`)
      attrs.push(`cy="0"`)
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

  debugTransform(element)
  const transformStr = transformToSVGString(element.transform, element)
  if (transformStr) {
    attrs.push(`transform="${transformStr}"`)
  }

  if (element.style.fill !== undefined) attrs.push(`fill="${element.style.fill}"`)
  if (element.style.stroke !== undefined) attrs.push(`stroke="${element.style.stroke}"`)
  if (element.style.strokeWidth !== undefined)
    attrs.push(`stroke-width="${element.style.strokeWidth}"`)
  if (element.style.opacity !== undefined) attrs.push(`opacity="${element.style.opacity}"`)

  return `<${tagName} ${attrs.join(' ')} />`
}

// 导出SVG
export function exportCanvasToSVG(
  options: { width?: number; height?: number; viewBox?: string; includeInvisible?: boolean } = {}
): string {
  const {
    width = 800,
    height = 600,
    viewBox = `0 0 ${width} ${height}`,
    includeInvisible = false,
  } = options

  const visibleElements = elements.value.filter(el => includeInvisible || el.visible)
  const elementStrings = visibleElements.map(elementToSVGString).filter(s => s.length > 0)

  const svgContent = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg"`,
    `     width="${width}"`,
    `     height="${height}"`,
    `     viewBox="${viewBox}">`,
    ...elementStrings.map(s => `  ${s}`),
    `</svg>`,
  ].join('\n')

  return svgContent
}

// 下载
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

// 复制
export async function copySVGToClipboard(
  options?: Parameters<typeof exportCanvasToSVG>[0]
): Promise<boolean> {
  try {
    const svgContent = exportCanvasToSVG(options)
    await navigator.clipboard.writeText(svgContent)
    return true
  } catch (error) {
    console.error('Failed to copy SVG to clipboard:', error)
    return false
  }
}
