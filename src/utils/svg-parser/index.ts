import { toPathDIfNeeded } from './shape-normalize'
import { extractStyleRules, computeNodeStyle } from './style'
import { accumulateTransform } from './transform'

import type { StyleMap, ParseOptions, ImportResult, Shape } from './types'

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

  const meta = {
    viewBox: svg.getAttribute('viewBox'),
    width: svg.getAttribute('width'),
    height: svg.getAttribute('height'),
  }

  dfs(svg, {}, '', styleRules, out, warnings, idGen, opts)

  return { shapes: out, warnings, meta }
}

function dfs(
  el: Element,
  parentStyle: StyleMap,
  parentTransform: string,
  styleRules: ReturnType<typeof extractStyleRules>,
  out: Shape[],
  warnings: string[],
  idGen: () => string,
  opts: ParseOptions
): void {
  const tag = el.tagName.toLowerCase() as DrawableTag

  const curStyle = computeNodeStyle(el, parentStyle, styleRules)
  const curXf = accumulateTransform(parentTransform, el.getAttribute('transform') ?? '')

  if (!opts.acceptInvisible) {
    if (curStyle.display === 'none' || curStyle.visibility === 'hidden') return
  }

  if (tag === 'g' || tag === 'svg') {
    for (const child of Array.from(el.children)) {
      dfs(child, curStyle, curXf, styleRules, out, warnings, idGen, opts)
    }
    return
  }

  const common = {
    fill: curStyle.fill,
    stroke: curStyle.stroke,
    strokeWidth: toNumber(curStyle['stroke-width']),
    opacity: toNumber(curStyle.opacity),
    ...(opts.keepTransform && curXf ? { transform: curXf } : {}),
  } as const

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
      const { d, anchor, extra } = toPathDIfNeeded(el, tag, true)
      if (!d) {
        warnings.push(`Skip <${tag}>: cannot derive path data.`)
        return
      }
      out.push({
        id: el.getAttribute('id') || idGen(),
        type: 'path',
        attrs: {
          d,
          x: anchor.x,
          y: anchor.y,
          ...extra,
          ...common,
        },
      })
    }
    return
  }

  switch (tag) {
    case 'path': {
      const d = (el.getAttribute('d') || '').trim()
      if (!d) {
        warnings.push('Skip <path>: empty d.')
        return
      }
      out.push({
        id: el.getAttribute('id') || idGen(),
        type: 'path',
        attrs: { d, x: 0, y: 0, ...common },
      })
      return
    }
    case 'rect': {
      out.push({
        id: el.getAttribute('id') || idGen(),
        type: 'rect',
        attrs: {
          x: toNumber(el.getAttribute('x')) ?? 0,
          y: toNumber(el.getAttribute('y')) ?? 0,
          width: toNumber(el.getAttribute('width')),
          height: toNumber(el.getAttribute('height')),
          ...common,
        },
      })
      return
    }
    case 'circle': {
      out.push({
        id: el.getAttribute('id') || idGen(),
        type: 'circle',
        attrs: {
          x: toNumber(el.getAttribute('cx')) ?? 0,
          y: toNumber(el.getAttribute('cy')) ?? 0,
          radius: toNumber(el.getAttribute('r')),
          ...common,
        },
      })
      return
    }
    case 'ellipse': {
      const { d, anchor, extra } = toPathDIfNeeded(el, 'ellipse', true)
      if (!d) {
        warnings.push('Skip <ellipse>: convert failed.')
        return
      }
      out.push({
        id: el.getAttribute('id') || idGen(),
        type: 'path',
        attrs: { d, x: anchor.x, y: anchor.y, ...extra, ...common },
      })
      return
    }
    case 'line': {
      const x1 = toNumber(el.getAttribute('x1')) ?? 0
      const y1 = toNumber(el.getAttribute('y1')) ?? 0
      const x2 = toNumber(el.getAttribute('x2')) ?? 0
      const y2 = toNumber(el.getAttribute('y2')) ?? 0
      out.push({
        id: el.getAttribute('id') || idGen(),
        type: 'line',
        attrs: { x: 0, y: 0, points: [x1, y1, x2, y2], ...common },
      })
      return
    }
    case 'polyline':
    case 'polygon': {
      const nums = parsePoints(el.getAttribute('points') || '')
      if (nums.length < 4) {
        warnings.push(`Skip <${tag}>: invalid points.`)
        return
      }

      if (tag === 'polyline') {
        out.push({
          id: el.getAttribute('id') || idGen(),
          type: 'line',
          attrs: { x: 0, y: 0, points: nums, ...common },
        })
        return
      }

      const d = buildPolygonPathD(nums)
      out.push({
        id: el.getAttribute('id') || idGen(),
        type: 'path',
        attrs: { d, x: 0, y: 0, ...common },
      })
      return
    }
    default:
      return
  }
}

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

function toNumber(v?: string | null): number | undefined {
  if (v == null) return undefined
  const n = Number(String(v).replace(/px$/u, ''))
  return Number.isFinite(n) ? n : undefined
}
