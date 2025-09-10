import { toPathDIfNeeded } from './shape-normalize'
import { extractStyleRules, computeNodeStyle } from './style'
import { accumulateTransform } from './transform'
import { ParseOptions, ImportResult, Shape, StyleMap } from './types'

import {
  parseSvgGradients,
  resolveSvgPaint,
  type GradientStyle,
  type GradMap,
} from '@/utils/svg-parser/svgGradients'

type DrawableTag =
  | 'svg'
  | 'g'
  | 'path'
  | 'rect'
  | 'circle'
  | 'ellipse'
  | 'line'
  | 'polyline'
  | 'polygon'
  | 'defs'
  | 'clipPath'
  | 'marker'
  | 'linearGradient'
  | 'radialGradient'
  | 'text'

export function parseSVGString(svgText: string, opts: ParseOptions = {}): ImportResult {
  const idGen = opts.generateId ?? (() => `shape_${Math.random().toString(36).slice(2)}`)
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml')
  const svg = doc.documentElement

  const warnings: string[] = []
  const out: Shape[] = []

  if (!svg || svg.tagName.toLowerCase() !== 'svg') {
    warnings.push('Root is not <svg>')
    return { shapes: [], warnings, meta: {} }
  }

  const styleRules = extractStyleRules(doc)

  // 解析 <defs> 渐变
  const gradMap: GradMap = parseSvgGradients(svg)

  const meta = {
    viewBox: svg.getAttribute('viewBox'),
    width: svg.getAttribute('width'),
    height: svg.getAttribute('height'),
  }

  dfs(svg, {}, '', styleRules, gradMap, out, warnings, idGen, opts)

  return { shapes: out, warnings, meta }
}

function dfs(
  el: Element,
  parentStyle: StyleMap,
  parentTransform: string,
  styleRules: ReturnType<typeof extractStyleRules>,
  gradMap: GradMap,
  out: Shape[],
  warnings: string[],
  idGen: () => string,
  opts: ParseOptions = {}
): void {
  const tag = el.tagName.toLowerCase() as DrawableTag

  const curStyle = computeNodeStyle(el, parentStyle, styleRules)
  const curXf = accumulateTransform(parentTransform, el.getAttribute('transform') ?? '')

  if (!opts?.acceptInvisible) {
    if (curStyle.display === 'none' || curStyle.visibility === 'hidden') return
  }

  if (tag === 'g' || tag === 'svg') {
    for (const child of Array.from(el.children)) {
      dfs(child, curStyle, curXf, styleRules, gradMap, out, warnings, idGen, opts)
    }
    return
  }

  // 解析填充/描边（把渐变对象放 style，纯色/空放 attrs）
  const fillResolved = resolveSvgPaint(curStyle.fill ?? el.getAttribute('fill'), gradMap) as
    | string
    | GradientStyle
    | null
    | undefined

  const strokeResolved = resolveSvgPaint(curStyle.stroke ?? el.getAttribute('stroke'), gradMap) as
    | string
    | GradientStyle
    | null
    | undefined

  const commonAttrs: Record<string, any> = {
    strokeWidth: toNumber(curStyle['stroke-width'] ?? el.getAttribute('stroke-width')),
    opacity: toNumber(curStyle.opacity ?? el.getAttribute('opacity')),
    ...(opts.keepTransform && curXf ? { transform: curXf } : {}),
  }
  const commonStyle: Record<string, any> = {}
  // 读取 vector-effect（关键：把 non-scaling-stroke 映射为 Konva 语义）
  const veRaw = (curStyle['vector-effect'] ?? el.getAttribute('vector-effect'))?.trim()
  if (veRaw === 'non-scaling-stroke') {
    // 这里放在 style 里，后面 shapeToElement 会并过去；渲染 Konva 时据此还原
    commonStyle.strokeScaleEnabled = false
  }
  if (fillResolved !== undefined) {
    if (fillResolved && typeof fillResolved === 'object' && 'type' in fillResolved) {
      commonStyle.fill = fillResolved // 渐变对象
    } else {
      commonAttrs.fill = fillResolved // 颜色字符串或 null
    }
  }
  if (strokeResolved !== undefined) {
    if (strokeResolved && typeof strokeResolved === 'object' && 'type' in strokeResolved) {
      commonStyle.stroke = strokeResolved
    } else {
      commonAttrs.stroke = strokeResolved
    }
  }
  const hasStroke =
    (commonAttrs.stroke != null && commonAttrs.stroke !== 'none') ||
    (commonStyle.stroke != null && commonStyle.stroke !== 'none')

  if (hasStroke && commonAttrs.strokeWidth == null) {
    commonAttrs.strokeWidth = 1
  }
  // normalizeToPath：把能转的图元都转 path（不写 x/y；平移依然通过 transform）
  if (opts.normalizeToPath) {
    if (
      tag === 'path' ||
      tag === 'rect' ||
      tag === 'circle' ||
      tag === 'ellipse' ||
      tag === 'line' ||
      tag === 'polyline' ||
      tag === 'polygon'
    ) {
      const { d, extra } = toPathDIfNeeded(el, tag, true)
      if (!d) {
        warnings.push(`Skip <${tag}>: cannot derive path data.`)
        return
      }
      const shape: Shape = {
        id: el.getAttribute('id') || idGen(),
        type: 'path',
        attrs: { d, ...extra, ...commonAttrs },
      }
      if (Object.keys(commonStyle).length) (shape as any).style = commonStyle
      out.push(shape)
    }
    return
  }

  // 原生图元分支
  switch (tag) {
    case 'path': {
      const d = (el.getAttribute('d') || '').trim()
      if (!d) {
        warnings.push('Skip <path>: empty d.')
        return
      }
      const shape: Shape = {
        id: el.getAttribute('id') || idGen(),
        type: 'path',
        attrs: { d, ...commonAttrs }, // 不再写 x:0,y:0
      }
      if (Object.keys(commonStyle).length) (shape as any).style = commonStyle
      out.push(shape)
      return
    }

    case 'rect': {
      const x = toNumber(el.getAttribute('x')) ?? 0
      const y = toNumber(el.getAttribute('y')) ?? 0
      const width = toNonNeg(el.getAttribute('width'))
      const height = toNonNeg(el.getAttribute('height'))
      let rx = toNonNeg(el.getAttribute('rx'))
      let ry = toNonNeg(el.getAttribute('ry'))
      if (rx == null && ry != null) rx = ry
      if (ry == null && rx != null) ry = rx
      if (width != null && height != null && rx != null && ry != null) {
        rx = Math.min(rx, width / 2)
        ry = Math.min(ry, height / 2)
      }
      const shape: Shape = {
        id: el.getAttribute('id') || idGen(),
        type: 'rect',
        attrs: {
          x,
          y,
          width,
          height,
          ...(rx != null ? { rx } : {}),
          ...(ry != null ? { ry } : {}),
          ...commonAttrs,
        },
      }
      if (Object.keys(commonStyle).length) (shape as any).style = commonStyle
      out.push(shape)
      return
    }

    case 'circle': {
      const cx = toNumber(el.getAttribute('cx')) ?? 0
      const cy = toNumber(el.getAttribute('cy')) ?? 0
      const r = toNonNeg(el.getAttribute('r'))
      const shape: Shape = {
        id: el.getAttribute('id') || idGen(),
        type: 'circle',
        attrs: { cx, cy, r, ...commonAttrs }, // 注意：使用 cx/cy/r（不要写成 x/y/radius）
      }
      if (Object.keys(commonStyle).length) (shape as any).style = commonStyle
      out.push(shape)
      return
    }

    case 'ellipse': {
      // 统一转 path；不写 x/y，避免与后续锚点合并产生重复位移
      const { d, extra } = toPathDIfNeeded(el, 'ellipse', true)
      if (!d) {
        warnings.push('Skip <ellipse>: convert failed.')
        return
      }
      const shape: Shape = {
        id: el.getAttribute('id') || idGen(),
        type: 'path',
        attrs: {
          d,
          __source: 'ellipse',
          __cx: toNumber(el.getAttribute('cx')),
          __cy: toNumber(el.getAttribute('cy')),
          __rx: toNumber(el.getAttribute('rx')),
          __ry: toNumber(el.getAttribute('ry')),
          ...extra,
          ...commonAttrs,
        },
      }
      if (Object.keys(commonStyle).length) (shape as any).style = commonStyle
      out.push(shape)
      return
    }

    case 'line': {
      const x1 = toNumber(el.getAttribute('x1')) ?? 0
      const y1 = toNumber(el.getAttribute('y1')) ?? 0
      const x2 = toNumber(el.getAttribute('x2')) ?? 0
      const y2 = toNumber(el.getAttribute('y2')) ?? 0
      const shape: Shape = {
        id: el.getAttribute('id') || idGen(),
        type: 'line',
        attrs: { x1, y1, x2, y2, ...commonAttrs }, // 不再写 x:0,y:0
      }
      if (Object.keys(commonStyle).length) (shape as any).style = commonStyle
      out.push(shape)
      return
    }

    case 'polyline': {
      const nums = parsePoints(el.getAttribute('points') || '')
      if (nums.length < 4) {
        warnings.push('Skip <polyline>: invalid points.')
        return
      }
      const shape: Shape = {
        id: el.getAttribute('id') || idGen(),
        type: 'line',
        attrs: { points: nums, ...commonAttrs }, // 仅 points
      }
      if (Object.keys(commonStyle).length) (shape as any).style = commonStyle
      out.push(shape)
      return
    }

    case 'polygon': {
      const nums = parsePoints(el.getAttribute('points') || '')
      if (nums.length < 4) {
        warnings.push('Skip <polygon>: invalid points.')
        return
      }
      const d = buildPolygonPathD(nums)
      const shape: Shape = {
        id: el.getAttribute('id') || idGen(),
        type: 'path',
        attrs: { d, ...commonAttrs }, // 直接 path
      }
      if (Object.keys(commonStyle).length) (shape as any).style = commonStyle
      out.push(shape)
      return
    }

    case 'text': {
      const x = toNumber(el.getAttribute('x')) ?? 0
      const y = toNumber(el.getAttribute('y')) ?? 0
      const textContent = Array.from(el.childNodes)
        .map(n => n.textContent ?? '')
        .join('')
      const shape: Shape = {
        id: el.getAttribute('id') || idGen(),
        type: 'text',
        attrs: {
          x,
          y,
          text: textContent,
          fontSize: toNumber(curStyle['font-size'] ?? el.getAttribute('font-size')),
          fontFamily: curStyle['font-family'] ?? el.getAttribute('font-family') ?? 'sans-serif',
          fontWeight: curStyle['font-weight'] ?? el.getAttribute('font-weight') ?? 'normal',
          textAnchor: (curStyle['text-anchor'] ?? el.getAttribute('text-anchor') ?? 'start') as
            | 'start'
            | 'middle'
            | 'end',
          ...commonAttrs, // transform 等在这里一次性并入
        },
      }
      // 文本涂装
      if (Object.keys(commonStyle).length) (shape as any).style = commonStyle
      else if (
        commonAttrs.fill !== undefined ||
        commonAttrs.stroke !== undefined ||
        commonAttrs.opacity !== undefined
      ) {
        Object.assign(shape.attrs, {
          ...(commonAttrs.fill !== undefined ? { fill: commonAttrs.fill } : {}),
          ...(commonAttrs.stroke !== undefined ? { stroke: commonAttrs.stroke } : {}),
          ...(commonAttrs.opacity !== undefined ? { opacity: commonAttrs.opacity } : {}),
        })
      }
      out.push(shape)
      return
    }

    default:
      return
  }
}

// 解析 <polyline>/<polygon> 的 points
function parsePoints(raw: string): number[] {
  const trimmed = raw.trim()
  if (!trimmed) return []
  return trimmed
    .replace(/,/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(s => Number(s))
    .filter(n => Number.isFinite(n))
}

// polygon ➝ path.d
function buildPolygonPathD(nums: number[]): string {
  const pairs: Array<[number, number]> = []
  for (let i = 0; i < nums.length; i += 2) {
    const x = nums[i]
    const y = nums[i + 1]
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pairs.push([x, y])
    }
  }
  if (pairs.length === 0) return ''
  const [x0, y0] = pairs[0]
  const tail = pairs
    .slice(1)
    .map(([x, y]) => `L ${x} ${y}`)
    .join(' ')
  return `M ${x0} ${y0} ${tail} Z`.trim()
}

// 通用数值解析
function toNumber(v?: string | null): number | undefined {
  if (v == null) return undefined
  const n = Number(String(v).replace(/px$/u, ''))
  return Number.isFinite(n) ? n : undefined
}

// 非负长度解析
function toNonNeg(v?: string | null): number | undefined {
  if (v == null) return undefined
  const n = Number(String(v).trim().replace(/px$/i, ''))
  if (!Number.isFinite(n)) return undefined
  return Math.max(0, n)
}
