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
      // 先取出几何
      const x = toNumber(el.getAttribute('x')) ?? 0
      const y = toNumber(el.getAttribute('y')) ?? 0
      const width = toNonNeg(el.getAttribute('width'))
      const height = toNonNeg(el.getAttribute('height'))

      // 解析圆角
      let rx = toNonNeg(el.getAttribute('rx'))
      let ry = toNonNeg(el.getAttribute('ry'))

      // 只给了一个就用同值补全另一个
      if (rx == null && ry != null) rx = ry
      if (ry == null && rx != null) ry = rx

      // 夹紧到 width/2、height/2（只有在两者存在且有宽高时才做）
      if (width != null && height != null && rx != null && ry != null) {
        rx = Math.min(rx, width / 2)
        ry = Math.min(ry, height / 2)
      }

      out.push({
        id: el.getAttribute('id') || idGen(),
        type: 'rect',
        attrs: {
          x,
          y,
          width,
          height,
          ...(rx != null ? { rx } : {}),
          ...(ry != null ? { ry } : {}),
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
        attrs: {
          d,
          x: anchor.x,
          y: anchor.y,
          __source: 'ellipse',
          __cx: toNumber(el.getAttribute('cx')),
          __cy: toNumber(el.getAttribute('cy')),
          __rx: toNumber(el.getAttribute('rx')),
          __ry: toNumber(el.getAttribute('ry')),
          ...extra,
          ...common,
        },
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
          fill: curStyle.fill ?? el.getAttribute('fill') ?? '#000',
          ...(opts.keepTransform && curXf ? { transform: curXf } : {}),
        },
      }
      out.push(shape)
      return
    }

    default:
      return
  }
}

// 解析 <polyline>/<polygon> 的 points 字符串，返回纯数字数组 [x0,y0,x1,y1,...]
function parsePoints(raw: string): number[] {
  const trimmed = raw.trim()
  if (!trimmed) return []
  return trimmed
    .replace(/,/g, ' ') // 逗号统一为空格
    .split(/\s+/) // 按任意空白切分
    .filter(Boolean) // 过滤空片段
    .map(s => Number(s)) // 转为数字
    .filter(n => Number.isFinite(n)) // 仅保留有限数
}

// 把点列 [x0,y0,x1,y1,...] 拼成封闭路径的 d 字符串："M x0 y0 L x1 y1 ... Z"
function buildPolygonPathD(nums: number[]): string {
  const pairs: Array<[number, number]> = []
  for (let i = 0; i < nums.length; i += 2) {
    const x = nums[i]
    const y = nums[i + 1]
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pairs.push([x, y]) // 仅收集有效坐标对
    }
  }
  if (pairs.length === 0) return '' // 无有效点则返回空
  const [x0, y0] = pairs[0]
  const tail = pairs
    .slice(1)
    .map(([x, y]) => `L ${x} ${y}`)
    .join(' ')
  return `M ${x0} ${y0} ${tail} Z`.trim() // Z 代表闭合
}

// 通用数值解析：去掉末尾 px，转 number；失败返回 undefined（可用于 x/y 等可为负值的属性）
function toNumber(v?: string | null): number | undefined {
  if (v == null) return undefined
  const n = Number(String(v).replace(/px$/u, ''))
  return Number.isFinite(n) ? n : undefined
}

// 更稳健的长度解析：去掉 px，转 number，并夹为非负；失败返回 undefined（用于 width/height/rx/ry 等）
function toNonNeg(v?: string | null): number | undefined {
  if (v == null) return undefined
  const n = Number(String(v).trim().replace(/px$/i, ''))
  if (!Number.isFinite(n)) return undefined
  return Math.max(0, n)
}
