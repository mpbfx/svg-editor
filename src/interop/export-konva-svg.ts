import Konva from 'konva'

/* ---------------------- 基础矩阵与数值工具 ---------------------- */

type Mat = [number, number, number, number, number, number] // [a,b,c,d,e,f]

const mul = (m1: Mat, m2: Mat): Mat => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
]

const inv = (m: Mat): Mat => {
  const [a, b, c, d, e, f] = m
  const det = a * d - b * c || 1
  const ia = d / det
  const ib = -b / det
  const ic = -c / det
  const id = a / det
  const ie = -(ia * e + ic * f)
  const iff = -(ib * e + id * f)
  return [ia, ib, ic, id, ie, iff]
}

const f6 = (n: number) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(6))

/** 从 Konva.Transform 拿 [a,b,c,d,e,f] */
function tm(t: Konva.Transform): Mat {
  const m = t.getMatrix()
  return [m[0], m[1], m[2], m[3], m[4], m[5]]
}

/** 取 node 相对“设计坐标系（stage 去掉平移/缩放）”的矩阵 */
function nodeLocalMatrix(node: Konva.Node, stage: Konva.Stage): Mat {
  const abs = tm(node.getAbsoluteTransform())
  const stageAbs = tm(stage.getAbsoluteTransform()) // 包含平移/缩放
  return mul(inv(stageAbs), abs)
}

/** 把矩阵应用到点 */
const apply = (m: Mat, x: number, y: number) => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
})

/** transform="matrix(...)" 字符串 */
const matrixAttr = (m: Mat) =>
  `matrix(${f6(m[0])} ${f6(m[1])} ${f6(m[2])} ${f6(m[3])} ${f6(m[4])} ${f6(m[5])})`

/* ---------------------- 自包围盒（本地几何） ---------------------- */

interface HasSelfRect {
  getSelfRect(): { x: number; y: number; width: number; height: number }
}

/** 取 node 本地几何的自包围盒（不含任何变换） */
function selfRect(node: Konva.Node) {
  // 优先使用 getSelfRect（Path/Text/大部分 Shape 都有）
  if ('getSelfRect' in node) {
    const r = (node as unknown as HasSelfRect).getSelfRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  }
  // 兜底：常见几何
  if (node instanceof Konva.Rect) return { x: 0, y: 0, w: node.width(), h: node.height() }
  if (node instanceof Konva.Circle)
    return { x: -node.radius(), y: -node.radius(), w: node.radius() * 2, h: node.radius() * 2 }
  if (node instanceof Konva.Ellipse)
    return {
      x: -node.radiusX(),
      y: -node.radiusY(),
      w: node.radiusX() * 2,
      h: node.radiusY() * 2,
    }
  if (node instanceof Konva.Line) {
    const pts = node.points()
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    for (let i = 0; i < pts.length; i += 2) {
      minX = Math.min(minX, pts[i])
      maxX = Math.max(maxX, pts[i])
      minY = Math.min(minY, pts[i + 1])
      maxY = Math.max(maxY, pts[i + 1])
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
  }
  return { x: 0, y: 0, w: 0, h: 0 }
}

/* --------------------------- 绘制样式导出 --------------------------- */

/** 导出绘制样式；如 skipFill/skipStroke 为 true，则跳过相应属性（给渐变让位） */
function paintAttrs(
  shape: Konva.Shape,
  opts?: { skipFill?: boolean; skipStroke?: boolean }
): string[] {
  const s: string[] = []
  const id = shape.id()
  if (id) s.push(`id="${id}"`)

  // fill
  if (!opts?.skipFill) {
    const fill = shape.fill()
    // 只有闭合的 Line 才让 fill 生效；其它 Shape 按原样
    if (fill != null && (shape as Konva.Line).closed?.()) {
      s.push(`fill="${fill}"`)
    } else if (!(shape instanceof Konva.Line)) {
      if (fill != null) s.push(`fill="${fill}"`)
    }
  }

  // stroke
  if (!opts?.skipStroke) {
    const stroke = shape.stroke()
    if (stroke != null) s.push(`stroke="${stroke}"`)
  }

  const sw = shape.strokeWidth()
  if (sw != null) s.push(`stroke-width="${sw}"`)

  const dash = shape.dash?.() as number[] | undefined
  if (dash && dash.length) s.push(`stroke-dasharray="${dash.join(' ')}"`)

  const lc = (shape as Konva.Line).lineCap?.()
  if (lc) s.push(`stroke-linecap="${lc}"`)
  const lj = (shape as Konva.Line).lineJoin?.()
  if (lj) s.push(`stroke-linejoin="${lj}"`)
  const ml = (shape as Konva.Line).miterLimit?.()
  if (typeof ml === 'number') s.push(`stroke-miterlimit="${ml}"`)

  // Konva 的 strokeScaleEnabled(false) ≈ SVG 的 non-scaling-stroke
  const sse = shape.strokeScaleEnabled?.()
  if (sse === false) s.push(`vector-effect="non-scaling-stroke"`)

  const op = shape.opacity()
  if (op != null) s.push(`opacity="${op}"`)

  return s
}

/* --------------------------- 渐变支持（fill） --------------------------- */

type Stop = { offset: number; color: string; opacity?: number }
type LinGrad = { kind: 'linear'; x1: number; y1: number; x2: number; y2: number; stops: Stop[] }
type RadGrad = {
  kind: 'radial'
  cx: number
  cy: number
  r: number
  fx: number
  fy: number
  fr?: number
  stops: Stop[]
}
type Grad = LinGrad | RadGrad

const gradDefs: string[] = []
const gradCache = new Map<string, string>() // key -> id

const rgbaOf = (c: string): { c: string; a?: number } => {
  // 提取 rgba 的 alpha；其他格式按原样输出颜色即可
  const m = c.match(/rgba?\(([^)]+)\)/i)
  if (m) {
    const parts = m[1].split(',').map(s => s.trim())
    if (parts.length === 4) {
      return {
        c: `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`,
        a: +parts[3],
      }
    }
  }
  // #RRGGBBAA -> rgb + a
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

function gradKey(g: Grad) {
  return JSON.stringify(g)
}
function nextGradId() {
  return `g${gradCache.size + 1}`
}

function emitLinear(g: LinGrad, id: string) {
  const stops = g.stops
    .map(s => {
      const { c, a } = rgbaOf(s.color)
      const op = s.opacity ?? a
      return `    <stop offset="${Math.round(s.offset * 100)}%" stop-color="${c}"${
        op != null ? ` stop-opacity="${+op.toFixed(4)}"` : ''
      } />`
    })
    .join('\n')
  return `<linearGradient id="${id}" gradientUnits="objectBoundingBox" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}">
${stops}
  </linearGradient>`
}

function emitRadial(g: RadGrad, id: string) {
  const stops = g.stops
    .map(s => {
      const { c, a } = rgbaOf(s.color)
      const op = s.opacity ?? a
      return `    <stop offset="${Math.round(s.offset * 100)}%" stop-color="${c}"${
        op != null ? ` stop-opacity="${+op.toFixed(4)}"` : ''
      } />`
    })
    .join('\n')
  const frAttr = g.fr != null ? ` fr="${g.fr}"` : ''
  return `<radialGradient id="${id}" gradientUnits="objectBoundingBox" cx="${g.cx}" cy="${g.cy}" r="${g.r}" fx="${g.fx}" fy="${g.fy}"${frAttr}>
${stops}
  </radialGradient>`
}

function registerGradient(g: Grad): string {
  const key = gradKey(g)
  const cached = gradCache.get(key)
  if (cached) return cached
  const id = nextGradId()
  gradCache.set(key, id)
  gradDefs.push(g.kind === 'linear' ? emitLinear(g, id) : emitRadial(g, id))
  return id
}

// 归一化到 objectBoundingBox：把 (px,py) 从节点自包围盒 r 映射到 [0,1]
function norm(r: { x: number; y: number; w: number; h: number }, px: number, py: number) {
  const nx = r.w ? (px - r.x) / r.w : 0
  const ny = r.h ? (py - r.y) / r.h : 0
  return { x: +nx.toFixed(6), y: +ny.toFixed(6) }
}

/** 尝试从 Konva.Shape 提取 fill 渐变；返回 url(#id) 或 null */
function collectFillGradientIfAny(
  node: Konva.Shape,
  r: { x: number; y: number; w: number; h: number }
): string | null {
  // 线性
  const lStops = (node as any).fillLinearGradientColorStops?.() as (number | string)[] | undefined
  if (lStops && lStops.length >= 4) {
    const sp = (node as any).fillLinearGradientStartPoint?.() ?? { x: 0, y: 0 }
    const ep = (node as any).fillLinearGradientEndPoint?.() ?? { x: r.w, y: 0 }
    const n1 = norm(r, sp.x, sp.y)
    const n2 = norm(r, ep.x, ep.y)
    const stops: Stop[] = []
    for (let i = 0; i < lStops.length - 1; i += 2) {
      stops.push({ offset: +lStops[i], color: String(lStops[i + 1]) })
    }
    const id = registerGradient({
      kind: 'linear',
      x1: n1.x,
      y1: n1.y,
      x2: n2.x,
      y2: n2.y,
      stops,
    })
    return `url(#${id})`
  }

  // 径向（Konva: startPoint+startRadius -> focal；endPoint+endRadius -> 圆心与半径）
  const rStops = (node as any).fillRadialGradientColorStops?.() as (number | string)[] | undefined
  if (rStops && rStops.length >= 4) {
    const sp = (node as any).fillRadialGradientStartPoint?.() ?? { x: 0, y: 0 }
    const ep = (node as any).fillRadialGradientEndPoint?.() ?? { x: r.w / 2, y: r.h / 2 }
    const sr = +((node as any).fillRadialGradientStartRadius?.() ?? 0)
    const er = +((node as any).fillRadialGradientEndRadius?.() ?? Math.max(r.w, r.h) / 2)

    const nf = norm(r, sp.x, sp.y)
    const nc = norm(r, ep.x, ep.y)
    const rr = er ? +(er / Math.max(r.w, r.h)).toFixed(6) : 0
    const fr = er ? +Math.max(0, Math.min(1, sr / er)).toFixed(6) : undefined

    // 把 Konva 的 stops 平移到 [fr,1] 区间近似实现“内半径”
    const stops: Stop[] = []
    for (let i = 0; i < rStops.length - 1; i += 2) {
      const off = +rStops[i]
      const mapped = fr != null ? fr + (1 - fr) * off : off
      stops.push({ offset: +mapped.toFixed(6), color: String(rStops[i + 1]) })
    }

    const id = registerGradient({
      kind: 'radial',
      cx: nc.x,
      cy: nc.y,
      r: rr,
      fx: nf.x,
      fy: nf.y,
      fr,
      stops,
    })
    return `url(#${id})`
  }

  return null
}

/* --------------------------- 节点转 SVG 片段 --------------------------- */

function nodeToSVG(node: Konva.Node, m: Mat): string {
  if (!(node instanceof Konva.Shape)) return ''

  // 自包围盒
  const r = selfRect(node as Konva.Shape)

  // 尝试取 fill 渐变
  const fillUrl = collectFillGradientIfAny(node as Konva.Shape, r)

  const common = (extra: string, opts?: { skipFill?: boolean; skipStroke?: boolean }) => {
    const attrs = paintAttrs(node as Konva.Shape, { skipFill: !!fillUrl, ...opts })
    attrs.push(`transform="${matrixAttr(m)}"`)
    if (fillUrl) attrs.push(`fill="${fillUrl}"`)
    if (extra) attrs.push(extra)
    return attrs.join(' ')
  }

  // Path
  if (node instanceof Konva.Path) {
    const d = node.data() || ''
    return `<path ${common(`d="${d.replace(/"/g, '&quot;')}"`)} />`
  }

  // 基础几何
  if (node instanceof Konva.Rect) {
    return `<rect x="0" y="0" width="${node.width()}" height="${node.height()}" ${common('')} />`
  }

  if (node instanceof Konva.Circle) {
    return `<circle cx="0" cy="0" r="${node.radius()}" ${common('')} />`
  }

  if (node instanceof Konva.Ellipse) {
    return `<ellipse cx="0" cy="0" rx="${node.radiusX()}" ry="${node.radiusY()}" ${common('')} />`
  }

  if (node instanceof Konva.Line) {
    const pts = node.points()
    const closed = node.closed?.() === true
    const ptsStr = pts.join(' ')
    if (closed) {
      return `<polygon points="${ptsStr}" ${common('')} />`
    }
    // 开放线路径不填充（无论是否存在 fillUrl）
    const attrs = common('', {})
    const noFill = /(^|\s)fill=/.test(attrs)
      ? attrs.replace(/fill="[^"]*"/, 'fill="none"')
      : `${attrs} fill="none"`
    return `<polyline points="${ptsStr}" ${noFill} />`
  }

  if (node instanceof Konva.Text) {
    // Konva.Text 以左上为 (0,0)，这里把 y 设为 fontSize 以接近基线（简单近似）
    const fontSize = node.fontSize()
    const fontFamily = node.fontFamily()
    const fontStyle = (node as any).fontStyle?.() ?? undefined
    const textAnchor =
      node.align?.() === 'center' ? 'middle' : node.align?.() === 'right' ? 'end' : 'start'

    const extra: string[] = [
      `x="0"`,
      `y="${fontSize}"`,
      `font-size="${fontSize}"`,
      `font-family="${fontFamily}"`,
      `text-anchor="${textAnchor}"`,
    ]
    if (fontStyle) extra.push(`font-weight="${fontStyle}"`)

    const content = (node.text() || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')

    return `<text ${common(extra.join(' '))}>${content}</text>`
  }

  // RegularPolygon
  if (node instanceof Konva.RegularPolygon) {
    const sides = node.sides()
    const radius = node.radius()
    // 以 -90° 为起始角，使一个顶点朝上
    const pts: string[] = []
    for (let i = 0; i < sides; i++) {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / sides
      const x = radius * Math.cos(ang)
      const y = radius * Math.sin(ang)
      pts.push(`${f6(x)} ${f6(y)}`)
    }
    return `<polygon points="${pts.join(' ')}" ${common('')} />`
  }

  // Star
  if (node instanceof Konva.Star) {
    const n = node.numPoints()
    const r1 = node.innerRadius()
    const r2 = node.outerRadius()
    const pts: string[] = []
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 === 0 ? r2 : r1
      const ang = -Math.PI / 2 + (i * Math.PI) / n
      pts.push(`${f6(r * Math.cos(ang))} ${f6(r * Math.sin(ang))}`)
    }
    return `<polygon points="${pts.join(' ')}" ${common('')} />`
  }

  // 其它类型暂不导出
  return ''
}

/* --------------------------- 过滤可导出节点 --------------------------- */

function isInTransformer(node: Konva.Node): boolean {
  return Boolean(node.findAncestor(n => n instanceof Konva.Transformer))
}

/** 过滤出可导出的 Shape 节点，避免依赖 name */
function collectShapeNodes(layer: Konva.Layer, includeInvisible: boolean): Konva.Shape[] {
  const nodes = layer.find(n => n instanceof Konva.Shape) as Konva.Shape[]
  return nodes.filter(n => {
    // 过滤编辑类/覆盖类
    const penOverlay = n.getAttr('penOverlay') === true
    const penEditingHidden = n.getAttr('penEditingHidden') === true
    if (penOverlay || penEditingHidden) return false
    if (isInTransformer(n)) return false
    if (!includeInvisible && !n.visible()) return false
    return true
  })
}

/* --------------------------- 导出（严格 1:1） --------------------------- */

export function exportStageToSVG(
  stage: Konva.Stage,
  layer?: Konva.Layer,
  opts: {
    width?: number
    height?: number
    includeInvisible?: boolean // 默认 true：忽略 node.visible()（修复虚拟化导致“丢图”）
  } = {}
) {
  const { width = 800, height = 600, includeInvisible = true } = opts

  const candidate =
    layer ||
    (stage.getChildren(n => n instanceof Konva.Layer)[1] as Konva.Layer) ||
    stage.getLayers()[0]
  if (!candidate) throw new Error('No layer to export')

  // 清空渐变收集（多次导出时保持独立）
  gradDefs.length = 0
  gradCache.clear()

  // 1) 收集节点（按类型，不看 name）
  const nodes = collectShapeNodes(candidate, includeInvisible)

  // 2) 生成片段 + 计算全局量盒
  const pieces: string[] = []
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity

  for (const node of nodes) {
    const M = nodeLocalMatrix(node, stage)

    // 自包围盒四角 -> 世界坐标
    const r = selfRect(node)
    const p1 = apply(M, r.x, r.y)
    const p2 = apply(M, r.x + r.w, r.y)
    const p3 = apply(M, r.x, r.y + r.h)
    const p4 = apply(M, r.x + r.w, r.y + r.h)
    const xs = [p1.x, p2.x, p3.x, p4.x]
    const ys = [p1.y, p2.y, p3.y, p4.y]

    minX = Math.min(minX, ...xs)
    minY = Math.min(minY, ...ys)
    maxX = Math.max(maxX, ...xs)
    maxY = Math.max(maxY, ...ys)

    const frag = nodeToSVG(node, M)
    if (frag) pieces.push(frag)
  }

  if (!isFinite(minX)) {
    // 没有节点
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet"></svg>`
  }

  // 3) 统一把内容平移到原点（避免 viewBox 出现负值）
  const vbW = Math.max(1, maxX - minX)
  const vbH = Math.max(1, maxY - minY)
  const translate = `matrix(1 0 0 1 ${f6(-minX)} ${f6(-minY)})`

  const svg = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${f6(
      vbW
    )} ${f6(vbH)}" preserveAspectRatio="xMidYMid meet">`,
    ...(gradDefs.length ? [`  <defs>`, ...gradDefs.map(s => `    ${s}`), `  </defs>`] : []),
    `  <g transform="${translate}">`,
    ...pieces.map(s => `    ${s}`),
    `  </g>`,
    `</svg>`,
  ].join('\n')

  return svg
}

export function downloadStageSVG(stage: Konva.Stage, layer?: Konva.Layer, filename = 'canvas.svg') {
  const svg = exportStageToSVG(stage, layer)
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}
