import { getKonva } from './export-context'
import { exportStageToSVG } from './export-konva-svg'

import type { ElementData, Transform } from '@/store/types'

import { elements } from '@/store'

/* ---------------------------------- 基础 ---------------------------------- */

// ElementData.type → SVG 标签（仅用于 store 回退导出）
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
    case 'text':
      return 'text'
    default:
      return 'g'
  }
}

// 文本转义（<text> 内使用）
function escapeXML(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// 安全读取 attrs 上的字符串属性（无 any）
function getAttrStr(attrs: ElementData['attrs'], key: string): string | undefined {
  if (attrs && typeof attrs === 'object') {
    const rec: Record<string, unknown> = attrs as Record<string, unknown>
    const v = rec[key]
    if (typeof v === 'string') return v
  }
  return undefined
}

/* ----------------------------- 矩阵与几何工具 ----------------------------- */
// —— 仅用于 store 回退导出 —— //
type Mat = { a: number; b: number; c: number; d: number; e: number; f: number }

const I: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
const T = (tx: number, ty: number): Mat => ({ a: 1, b: 0, c: 0, d: 1, e: tx, f: ty })
const S = (sx: number, sy: number): Mat => ({ a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 })
const R = (deg: number): Mat => {
  const r = (deg * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 }
}

// 乘法（m1 ∘ m2：先应用 m2，再应用 m1）
function mul(m1: Mat, m2: Mat): Mat {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e,
    f: m1.b * m2.e + m1.d * m2.f + m1.f,
  }
}

// 用“原点”为枢轴重建交互 TRS（和 Konva 默认 offset(0,0) 一致）
function matrixFromTransformOrigin(t: Transform): Mat {
  let M = I
  if (t.scaleX !== 1 || t.scaleY !== 1) M = mul(S(t.scaleX, t.scaleY), M)
  if (t.rotation) M = mul(R(t.rotation), M)
  if (t.x || t.y) M = mul(T(t.x, t.y), M)
  return M
}

// 与 metadata.matrix 合成：Mfinal = Mmeta ∘ Mtrs（mul(Mmeta, Mtrs)）
function getFinalTransformString(el: ElementData): string {
  const EPS = 1e-9
  const t = el.transform
  const Mtrs = matrixFromTransformOrigin(t)

  const m = (el as any).metadata?.matrix as Partial<Mat> | undefined
  let M: Mat = Mtrs
  if (m && Number.isFinite(m.a!) && Number.isFinite(m.d!)) {
    const Mmeta: Mat = {
      a: m.a as number,
      b: (m as any).b ?? 0,
      c: (m as any).c ?? 0,
      d: m.d as number,
      e: (m as any).e ?? 0,
      f: (m as any).f ?? 0,
    }
    M = mul(Mmeta, Mtrs)
  }

  const isId = (mm: Mat) =>
    Math.abs(mm.a - 1) < EPS &&
    Math.abs(mm.d - 1) < EPS &&
    Math.abs(mm.b) < EPS &&
    Math.abs(mm.c) < EPS &&
    Math.abs(mm.e) < EPS &&
    Math.abs(mm.f) < EPS

  if (isId(M)) return ''
  const f = (n: number) => (Math.abs(n) < EPS ? 0 : +n.toFixed(6))
  return `matrix(${f(M.a)} ${f(M.b)} ${f(M.c)} ${f(M.d)} ${f(M.e)} ${f(M.f)})`
}

/* ------------------------------ BBox 工具 ------------------------------ */

// 精确版 path bbox：优先用 DOM getBBox，退化到简版
function getPathBBox(d: string): { minX: number; minY: number; maxX: number; maxY: number } {
  if (typeof document !== 'undefined') {
    try {
      const svgNS = 'http://www.w3.org/2000/svg'
      const svg = document.createElementNS(svgNS, 'svg')
      svg.setAttribute('width', '0')
      svg.setAttribute('height', '0')
      svg.style.position = 'absolute'
      svg.style.visibility = 'hidden'
      svg.style.pointerEvents = 'none'
      svg.style.opacity = '0'
      const path = document.createElementNS(svgNS, 'path')
      path.setAttribute('d', d)
      svg.appendChild(path)
      document.body.appendChild(svg)
      const { x, y, width, height } = path.getBBox()
      document.body.removeChild(svg)
      return { minX: x, minY: y, maxX: x + width, maxY: y + height }
    } catch {
      // fallthrough
    }
  }

  // 极简降级（仅 M/L/H/V）
  const cmds = d.match(/[MmLlHhVv][^MmLlHhVv]*/g)
  if (!cmds) return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  let x = 0,
    y = 0
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const cmd of cmds) {
    const t = cmd[0]
    const args = cmd
      .slice(1)
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter(n => !Number.isNaN(n))
    switch (t) {
      case 'M':
      case 'L':
        x = args[0] ?? x
        y = args[1] ?? y
        break
      case 'm':
      case 'l':
        x += args[0] ?? 0
        y += args[1] ?? 0
        break
      case 'H':
        x = args[0] ?? x
        break
      case 'h':
        x += args[0] ?? 0
        break
      case 'V':
        y = args[0] ?? y
        break
      case 'v':
        y += args[0] ?? 0
        break
      default:
        break
    }
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return { minX, minY, maxX, maxY }
}

/* ----------------------- 本地几何/中心/变换字符串 ----------------------- */

// 与 Konva 默认一致：大多数形状绕 (0,0) 变换
function getElementCenterForTransform(_el: ElementData): { cx: number; cy: number } {
  return { cx: 0, cy: 0 }
}

function getElementLocalBBox(el: ElementData): {
  minX: number
  minY: number
  maxX: number
  maxY: number
} {
  switch (el.type) {
    case 'rectangle': {
      const w = Number(el.attrs.width) || 0
      const h = Number(el.attrs.height) || 0
      return { minX: 0, minY: 0, maxX: w, maxY: h }
    }
    case 'circle': {
      const r = Number(el.attrs.radius) || 0
      return { minX: -r, minY: -r, maxX: r, maxY: r }
    }
    case 'line': {
      const p = Array.isArray(el.attrs.points) ? el.attrs.points : []
      const x1 = Number(p[0]) || 0
      const y1 = Number(p[1]) || 0
      const x2 = Number(p[2]) || 0
      const y2 = Number(p[3]) || 0
      return {
        minX: Math.min(x1, x2),
        minY: Math.min(y1, y2),
        maxX: Math.max(x1, x2),
        maxY: Math.max(y1, y2),
      }
    }
    case 'path': {
      const d = getAttrStr(el.attrs, 'd') ?? getAttrStr(el.attrs, 'data') ?? ''
      return getPathBBox(d)
    }
    default:
      return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  }
}

// 仅用于数学估算（无 DOM 时）
function getElementTransformedBBox(el: ElementData): {
  minX: number
  minY: number
  maxX: number
  maxY: number
} {
  const { minX, minY, maxX, maxY } = getElementLocalBBox(el)
  const { cx, cy } = getElementCenterForTransform(el)
  const t = el.transform

  const deg2rad = (deg: number) => (deg * Math.PI) / 180

  const apply = (x: number, y: number): { x: number; y: number } => {
    let px = x - cx
    let py = y - cy
    px *= t.scaleX
    py *= t.scaleY
    if (t.rotation) {
      const r = deg2rad(t.rotation)
      const cos = Math.cos(r)
      const sin = Math.sin(r)
      const rx = cos * px - sin * py
      const ry = sin * px + cos * py
      px = rx
      py = ry
    }
    px += cx + t.x
    py += cy + t.y
    return { x: px, y: py }
  }

  const P = [apply(minX, minY), apply(maxX, minY), apply(minX, maxY), apply(maxX, maxY)]
  return {
    minX: Math.min(P[0].x, P[1].x, P[2].x, P[3].x),
    minY: Math.min(P[0].y, P[1].y, P[2].y, P[3].y),
    maxX: Math.max(P[0].x, P[1].x, P[2].x, P[3].x),
    maxY: Math.max(P[0].y, P[1].y, P[2].y, P[3].y),
  }
}

/* ----------------------------- 渐变（回退路径） ----------------------------- */

/** store 回退路径的渐变类型（使用 objectBoundingBox 归一化坐标 0..1） */
type Stop = { offset: number; color: string; opacity?: number }

type LinearGradientStyle = {
  type: 'linear'
  x1: number
  y1: number
  x2: number
  y2: number
  stops: Stop[]
  spreadMethod?: 'pad' | 'reflect' | 'repeat'
}

type RadialGradientStyle = {
  type: 'radial'
  cx: number
  cy: number
  r: number
  fx?: number
  fy?: number
  fr?: number // SVG2；若目标环境不支持，将通过偏移 stops 近似
  stops: Stop[]
  spreadMethod?: 'pad' | 'reflect' | 'repeat'
}

type GradientStyle = LinearGradientStyle | RadialGradientStyle

// 收集与去重
const gradDefs2: string[] = []
const gradCache2 = new Map<string, string>() // key -> id

function rgbaOf(c: string): { c: string; a?: number } {
  const m = c.match(/rgba?\(([^)]+)\)/i)
  if (m) {
    const parts = m[1].split(',').map(s => s.trim())
    if (parts.length === 4) {
      return { c: `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`, a: +parts[3] }
    }
  }
  if (/^#([0-9a-f]{8})$/i.test(c)) {
    const hex = c.slice(1)
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    const a = parseInt(hex.slice(6, 8), 16) / 255
    return { c: `rgb(${r}, ${g}, ${b})`, a }
  }
  return { c }
}

function emitLinear(g: LinearGradientStyle, id: string) {
  const sm = g.spreadMethod ? ` spreadMethod="${g.spreadMethod}"` : ''
  const stops = g.stops
    .map(s => {
      const { c, a } = rgbaOf(s.color)
      const op = s.opacity ?? a
      return `    <stop offset="${Math.round(s.offset * 100)}%" stop-color="${c}"${
        op != null ? ` stop-opacity="${+op.toFixed(4)}"` : ''
      } />`
    })
    .join('\n')
  return `<linearGradient id="${id}" gradientUnits="objectBoundingBox" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"${sm}>
${stops}
  </linearGradient>`
}

function emitRadial(g: RadialGradientStyle, id: string) {
  const sm = g.spreadMethod ? ` spreadMethod="${g.spreadMethod}"` : ''
  const frAttr = g.fr != null ? ` fr="${g.fr}"` : ''
  const cx = g.cx,
    cy = g.cy,
    fx = g.fx ?? g.cx,
    fy = g.fy ?? g.cy
  const stops = g.stops
    .map(s => {
      const { c, a } = rgbaOf(s.color)
      const op = s.opacity ?? a
      return `    <stop offset="${Math.round(s.offset * 100)}%" stop-color="${c}"${
        op != null ? ` stop-opacity="${+op.toFixed(4)}"` : ''
      } />`
    })
    .join('\n')
  return `<radialGradient id="${id}" gradientUnits="objectBoundingBox" cx="${cx}" cy="${cy}" r="${g.r}" fx="${fx}" fy="${fy}"${frAttr}${sm}>
${stops}
  </radialGradient>`
}

function registerGradient2(g: GradientStyle): string {
  const key = JSON.stringify(g)
  const hit = gradCache2.get(key)
  if (hit) return hit
  const id = `sg${gradCache2.size + 1}`
  gradCache2.set(key, id)
  if (g.type === 'linear') gradDefs2.push(emitLinear(g, id))
  else gradDefs2.push(emitRadial(g, id))
  return id
}

/* ------------------------------ 元素 → 片段（回退） ------------------------------ */

function elementToSVGString_WithGrad(el: ElementData): string {
  if (!el.visible) return ''
  const tag = mapElementTypeToSVG(el.type)
  const attrs: string[] = []
  let innerText: string | null = null

  attrs.push(`id="${el.id}"`)

  switch (el.type) {
    case 'rectangle': {
      attrs.push(`x="0"`, `y="0"`)
      attrs.push(`width="${Number(el.attrs.width) || 0}"`)
      attrs.push(`height="${Number(el.attrs.height) || 0}"`)
      const rx = (el.attrs as any).rx
      const ry = (el.attrs as any).ry
      if (rx !== undefined) attrs.push(`rx="${rx}"`)
      if (ry !== undefined) attrs.push(`ry="${ry}"`)
      break
    }
    case 'circle': {
      attrs.push(`cx="0"`, `cy="0"`)
      attrs.push(`r="${Number(el.attrs.radius) || 0}"`)
      break
    }
    case 'line': {
      const p = Array.isArray(el.attrs.points) ? el.attrs.points : []
      if (p.length >= 4) {
        attrs.push(`x1="${p[0]}"`, `y1="${p[1]}"`, `x2="${p[2]}"`, `y2="${p[3]}"`)
      }
      break
    }
    case 'path': {
      const d = getAttrStr(el.attrs, 'd') ?? getAttrStr(el.attrs, 'data') ?? ''
      attrs.push(`d="${d}"`)
      break
    }
    case 'text': {
      attrs.push(`x="0"`, `y="0"`)
      const ta = (el.attrs as any).textAnchor
      if (ta) attrs.push(`text-anchor="${ta}"`)
      const fs = (el.attrs as any).fontSize
      if (fs != null) attrs.push(`font-size="${fs}"`)
      const ff = (el.attrs as any).fontFamily
      if (ff) attrs.push(`font-family="${ff}"`)
      const fw = (el.attrs as any).fontWeight
      if (fw) attrs.push(`font-weight="${fw}"`)
      const t = (el.attrs as any).text
      innerText = typeof t === 'string' ? t : ''
      break
    }
  }

  const transform = getFinalTransformString(el)
  if (transform) attrs.push(`transform="${transform}"`)

  // ——— 新增：支持 style.fill / style.stroke 为渐变对象 ———
  const style = (el.style ?? {}) as ElementData['style'] & {
    fill?: string | GradientStyle
    stroke?: string | GradientStyle
    strokeWidth?: number
    opacity?: number
  }

  // fill
  if (style.fill && typeof style.fill === 'object' && 'type' in style.fill) {
    // 线/折线若非闭合，SVG fill 无意义；但 store 的 line 就是 <line>，不闭合，允许显式 none
    const gid = registerGradient2(style.fill as GradientStyle)
    // 对开放 line，仍然允许写 fill（不会影响几何），如需强制 none 可按需判断 el.type==='line'
    attrs.push(`fill="url(#${gid})"`)
  } else if (style.fill !== undefined) {
    attrs.push(`fill="${style.fill}"`)
  }

  // stroke
  if (style.stroke && typeof style.stroke === 'object' && 'type' in style.stroke) {
    const gid = registerGradient2(style.stroke as GradientStyle)
    attrs.push(`stroke="url(#${gid})"`)
  } else if (style.stroke !== undefined) {
    attrs.push(`stroke="${style.stroke}"`)
  }

  if (style.strokeWidth !== undefined) attrs.push(`stroke-width="${style.strokeWidth}"`)
  if (style.opacity !== undefined) attrs.push(`opacity="${style.opacity}"`)

  if (tag === 'text') {
    return `<text ${attrs.join(' ')}>${escapeXML(innerText ?? '')}</text>`
  }
  return `<${tag} ${attrs.join(' ')} />`
}

/* --------------------------- 量盒（DOM 精确版） --------------------------- */

function computeSceneBBoxFromMarkup(
  markup: string
): { x: number; y: number; width: number; height: number } | null {
  if (typeof document === 'undefined') return null
  const svgNS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(svgNS, 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.style.position = 'absolute'
  svg.style.visibility = 'hidden'
  svg.style.pointerEvents = 'none'
  svg.style.opacity = '0'
  svg.innerHTML = `<g>${markup}</g>`
  document.body.appendChild(svg)
  try {
    const g = svg.firstChild as SVGGElement
    const b = g.getBBox()
    return { x: b.x, y: b.y, width: Math.max(1, b.width), height: Math.max(1, b.height) }
  } catch {
    return null
  } finally {
    document.body.removeChild(svg)
  }
}

// 无 DOM 时的退化估算
function computeSceneBBoxMath(
  els: ElementData[]
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  let any = false
  for (const el of els) {
    const b = getElementTransformedBBox(el)
    if (
      !Number.isFinite(b.minX) ||
      !Number.isFinite(b.minY) ||
      !Number.isFinite(b.maxX) ||
      !Number.isFinite(b.maxY)
    ) {
      continue
    }
    minX = Math.min(minX, b.minX)
    minY = Math.min(minY, b.minY)
    maxX = Math.max(maxX, b.maxX)
    maxY = Math.max(maxY, b.maxY)
    any = true
  }
  return any ? { minX, minY, maxX, maxY } : null
}

/* ---------------------------------- 导出 ---------------------------------- */
/**
 * 导出 SVG（与画布一致）：
 * 1) 如果通过 getKonva() 能拿到 stage/layer，将使用严格的“基于 Konva 的导出”，输出与画布显示 1:1。
 * 2) 否则，回退到 store-based 导出（使用元素的 transform/metadata），并支持渐变 <defs>。
 */
export function exportCanvasToSVG(
  options: {
    width?: number
    height?: number
    viewBox?: string
    includeInvisible?: boolean // 对 Konva 导出默认为 true（忽略虚拟化隐藏）
    padding?: number
  } = {}
): string {
  const { width = 800, height = 600, viewBox, includeInvisible = true, padding = 0 } = options

  // —— 路径 A：Konva —— //
  const { stage, layer } = getKonva()
  if (stage) {
    try {
      // exportStageToSVG 会自己计算 viewBox 并去除 stage 的平移缩放，保证与画布一致
      const effectiveLayer =
        layer ?? (stage.getLayers?.()[1] || stage.getLayers?.()[0] || undefined)
      return exportStageToSVG(stage, effectiveLayer, {
        width,
        height,
        includeInvisible, // 默认 true：避免因为虚拟化 visible(false) 而“丢图”
      })
    } catch (e) {
      console.warn('[export-svg] 基于 Konva 的导出失败，切回 store 回退导出。', e)
    }
  }

  // —— 路径 B：Store 回退 —— //
  // 重置回退路径的渐变收集
  gradDefs2.length = 0
  gradCache2.clear()

  const toExport = elements.value.filter(el => includeInvisible || el.visible)
  const parts = toExport.map(elementToSVGString_WithGrad).filter(Boolean)
  const inner = parts.join('')

  // 指定 viewBox 则不自适应
  if (viewBox) {
    return [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg"`,
      `     width="${width}"`,
      `     height="${height}"`,
      `     viewBox="${viewBox}">`,
      ...(gradDefs2.length ? [`  <defs>`, ...gradDefs2.map(s => `    ${s}`), `  </defs>`] : []),
      ...parts.map(s => `  ${s}`),
      `</svg>`,
    ].join('\n')
  }

  // 自适应场景范围（优先 DOM 精确版）。注意：<defs> 不影响 getBBox。
  const domBox = computeSceneBBoxFromMarkup(inner)
  const bbox = domBox
    ? {
        minX: domBox.x,
        minY: domBox.y,
        maxX: domBox.x + domBox.width,
        maxY: domBox.y + domBox.height,
      }
    : computeSceneBBoxMath(toExport)

  if (!bbox) {
    const vb = `0 0 ${width} ${height}`
    return [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg"`,
      `     width="${width}"`,
      `     height="${height}"`,
      `     viewBox="${vb}">`,
      ...(gradDefs2.length ? [`  <defs>`, ...gradDefs2.map(s => `    ${s}`), `  </defs>`] : []),
      `</svg>`,
    ].join('\n')
  }

  // 可选留白
  let { minX, minY, maxX, maxY } = bbox
  minX -= padding
  minY -= padding
  maxX += padding
  maxY += padding

  const vbW = Math.max(1, maxX - minX)
  const vbH = Math.max(1, maxY - minY)

  // 关键：viewBox 直接用实际范围，不再包 <g translate(...)>
  const vb = `${minX} ${minY} ${vbW} ${vbH}`

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg"`,
    `     width="${width}"`,
    `     height="${height}"`,
    `     viewBox="${vb}">`,
    ...(gradDefs2.length ? [`  <defs>`, ...gradDefs2.map(s => `    ${s}`), `  </defs>`] : []),
    ...parts.map(s => `  ${s}`),
    `</svg>`,
  ].join('\n')
}

/* ------------------------------- 下载 / 复制 ------------------------------- */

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
