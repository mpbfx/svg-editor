export type GradientUnit = 'objectBoundingBox' | 'userSpaceOnUse'
export type Stop = { offset: number; color: string; opacity?: number }

export type LinearGradientStyle = {
  type: 'linear'
  x1: number
  y1: number
  x2: number
  y2: number
  stops: Stop[]
  units?: GradientUnit // 默认为 objectBoundingBox
}

export type RadialGradientStyle = {
  type: 'radial'
  cx: number
  cy: number
  r: number
  fx?: number
  fy?: number
  fr?: number
  stops: Stop[]
  units?: GradientUnit // 默认为 objectBoundingBox
}

export type GradientStyle = LinearGradientStyle | RadialGradientStyle
export type GradMap = Record<string, GradientStyle>

function num(a: string | null | undefined, def = 0) {
  if (a == null) return def
  const v = parseFloat(a)
  return Number.isFinite(v) ? v : def
}
function pctOrNum(a: string | null | undefined, def = 0) {
  if (a == null) return def
  const s = a.trim()
  if (s.endsWith('%')) return parseFloat(s) / 100
  const v = parseFloat(s)
  return Number.isFinite(v) ? v : def
}

function readStop(el: Element): Stop {
  // stop-color / stop-opacity 也可能在 style="stop-color:#xxx;stop-opacity:0.5"
  const styleText = el.getAttribute('style') || ''
  const styleMap = new Map<string, string>()
  styleText.split(';').forEach(decl => {
    const [k, v] = decl.split(':')
    if (k && v) styleMap.set(k.trim(), v.trim())
  })

  const color = el.getAttribute('stop-color') || styleMap.get('stop-color') || '#000' // 默认色

  const opAttr = el.getAttribute('stop-opacity') ?? styleMap.get('stop-opacity')
  const opacity = opAttr != null ? Math.max(0, Math.min(1, parseFloat(opAttr))) : undefined

  const offRaw = el.getAttribute('offset') || '0'
  const offset = pctOrNum(offRaw, 0)
  return { offset, color, opacity }
}

function inheritFromHref(el: Element): Element | null {
  const href = el.getAttribute('href') || el.getAttribute('xlink:href') // 兼容老属性
  if (!href || !href.startsWith('#')) return null
  const id = href.slice(1)
  const root = el.ownerDocument || document
  return root.getElementById(id)
}

export function parseSvgGradients(root: Element): GradMap {
  const map: GradMap = {}
  const grads = root.querySelectorAll('linearGradient, radialGradient')
  grads.forEach(g => {
    const id = g.getAttribute('id') || ''
    if (!id) return

    // 处理继承：<linearGradient href="#base"> ... </linearGradient>
    let base: Element | null = null
    const hrefEl = inheritFromHref(g)
    if (hrefEl) base = hrefEl

    const units =
      (g.getAttribute('gradientUnits') as GradientUnit) || // userSpaceOnUse | objectBoundingBox
      (base?.getAttribute('gradientUnits') as GradientUnit) ||
      'objectBoundingBox'

    if (g.tagName === 'linearGradient') {
      const x1 = num(g.getAttribute('x1') ?? base?.getAttribute('x1'), 0)
      const y1 = num(g.getAttribute('y1') ?? base?.getAttribute('y1'), 0)
      const x2 = num(g.getAttribute('x2') ?? base?.getAttribute('x2'), 1)
      const y2 = num(g.getAttribute('y2') ?? base?.getAttribute('y2'), 0)
      const stops: Stop[] = []

      const baseStops = base?.querySelectorAll('stop') || ([] as any)
      baseStops && baseStops.forEach((s: Element) => stops.push(readStop(s)))
      g.querySelectorAll('stop').forEach(s => stops.push(readStop(s)))

      map[id] = { type: 'linear', x1, y1, x2, y2, stops, units }
    } else {
      const cx = num(g.getAttribute('cx') ?? base?.getAttribute('cx'), 0.5)
      const cy = num(g.getAttribute('cy') ?? base?.getAttribute('cy'), 0.5)
      const r = num(g.getAttribute('r') ?? base?.getAttribute('r'), 0.5)
      const fx = g.getAttribute('fx') ?? base?.getAttribute('fx')
      const fy = g.getAttribute('fy') ?? base?.getAttribute('fy')
      const fr = g.getAttribute('fr') ?? base?.getAttribute('fr')
      const stops: Stop[] = []

      const baseStops = base?.querySelectorAll('stop') || ([] as any)
      baseStops && baseStops.forEach((s: Element) => stops.push(readStop(s)))
      g.querySelectorAll('stop').forEach(s => stops.push(readStop(s)))

      map[id] = {
        type: 'radial',
        cx,
        cy,
        r,
        fx: fx != null ? num(fx) : undefined,
        fy: fy != null ? num(fy) : undefined,
        fr: fr != null ? num(fr) : undefined,
        stops,
        units,
      }
    }
  })
  return map
}

// 将 fill/stroke 的取值解析为 颜色字符串 or 渐变对象（url(#id)）
export function resolveSvgPaint(
  raw: string | null | undefined,
  gradMap: GradMap
): string | GradientStyle | null | undefined {
  if (raw == null) return undefined
  const v = raw.trim()
  if (v === '' || v === 'none') return null
  const m = v.match(/^url\(#([^)]+)\)\s*$/)
  if (!m) return v // 普通颜色
  const id = m[1]
  return gradMap[id] // 可能为 undefined（坏引用）
}
