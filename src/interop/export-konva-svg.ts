// export-konva-svg.ts
import Konva from 'konva'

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
  const ia = d / det,
    ib = -b / det,
    ic = -c / det,
    id = a / det
  const ie = -(ia * e + ic * f),
    if_ = -(ib * e + id * f)
  return [ia, ib, ic, id, ie, if_]
}
const f6 = (n: number) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(6))

/** 从 Konva.Transform 拿 [a,b,c,d,e,f] */
function tm(t: Konva.Transform): Mat {
  const m = t.getMatrix()
  return [m[0], m[1], m[2], m[3], m[4], m[5]]
}

/** 取 node 相对“设计坐标系（stage 去掉平移/缩放）”的矩阵 */
function nodeLocalMatrix(node: Konva.Node, stage: Konva.Stage): Mat {
  const abs = tm((node as any).getAbsoluteTransform())
  const stageAbs = tm(stage.getAbsoluteTransform()) // 包含平移/缩放
  return mul(inv(stageAbs), abs)
}

/** 取 node 本地几何的自包围盒（不含任何变换） */
function selfRect(node: Konva.Node) {
  const any: any = node
  if (typeof any.getSelfRect === 'function') {
    const r = any.getSelfRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  }
  // 兜底：常见几何
  if (node instanceof Konva.Rect) return { x: 0, y: 0, w: node.width(), h: node.height() }
  if (node instanceof Konva.Circle)
    return { x: -node.radius(), y: -node.radius(), w: node.radius() * 2, h: node.radius() * 2 }
  if (node instanceof Konva.Line) {
    const pts = (node as Konva.Line).points()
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

/** 把矩阵应用到点 */
const apply = (m: Mat, x: number, y: number) => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
})

/** 生成单个节点的 SVG 片段（严格按 Konva 的本地几何 + 矩阵） */
function nodeToSVG(node: Konva.Node, m: Mat): string {
  const style: any = node
  const common = (extra: string) => {
    const s: string[] = []
    if (style.fill != null) s.push(`fill="${style.fill()}"`)
    if (style.stroke != null) s.push(`stroke="${style.stroke()}"`)
    if (style.strokeWidth != null) s.push(`stroke-width="${style.strokeWidth()}"`)
    if (style.opacity != null) s.push(`opacity="${style.opacity()}"`)
    s.push(
      `transform="matrix(${f6(m[0])} ${f6(m[1])} ${f6(m[2])} ${f6(m[3])} ${f6(m[4])} ${f6(m[5])})"`
    )
    return `${extra} ${s.join(' ')}`
  }

  if (node instanceof Konva.Path) {
    const d = (node as Konva.Path).data() || ''
    return `<path d="${d}" ${common('')} />`
  }
  if (node instanceof Konva.Rect) {
    return `<rect x="0" y="0" width="${node.width()}" height="${node.height()}" ${common('')} />`
  }
  if (node instanceof Konva.Circle) {
    return `<circle cx="0" cy="0" r="${node.radius()}" ${common('')} />`
  }
  if (node instanceof Konva.Line) {
    const pts = (node as Konva.Line).points().join(' ')
    // Konva 的 Line 既可当 polyline 也可闭合为 polygon，这里保持 polyline 语义（fill 照样生效）
    return `<polyline points="${pts}" ${common('')} />`
  }
  if (node instanceof Konva.Text) {
    // Konva 的 Text 在本地几何上以 (0,0) 为左上
    const n = node as Konva.Text
    const s = `font-size="${n.fontSize()}" font-family="${n.fontFamily()}"`
    const text = (n.text() || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    return `<text x="0" y="${n.fontSize()}" ${common(s)}>${text}</text>`
  }
  // 其它类型先不导
  return ''
}

/** 导出：严格按画布视觉（去掉 stage 的平移/缩放），忽略可见性开关 */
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

  const srcLayer =
    layer ||
    (stage.getChildren(n => n instanceof Konva.Layer)[1] as Konva.Layer) ||
    stage.getLayers()[0]
  if (!srcLayer) throw new Error('No layer to export')

  // 1) 收集候选节点（你的画布里业务图形统一 name='shape' / 'text-element' / 'custom-path' / 'boolean-result'）
  const nodes = srcLayer.find(
    n =>
      n.hasName?.('shape') ||
      n.hasName?.('text-element') ||
      n.hasName?.('custom-path') ||
      n.hasName?.('boolean-result')
  ) as Konva.Node[]

  // 2) 生成片段 + 计算全局量盒
  const pieces: string[] = []
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity

  for (const node of nodes) {
    if (!includeInvisible && !node.visible()) continue

    const M = nodeLocalMatrix(node, stage)
    // 自包围盒四角 -> 世界坐标
    const r = selfRect(node)
    const p1 = apply(M, r.x, r.y)
    const p2 = apply(M, r.x + r.w, r.y)
    const p3 = apply(M, r.x, r.y + r.h)
    const p4 = apply(M, r.x + r.w, r.y + r.h)

    const xs = [p1.x, p2.x, p3.x, p4.x],
      ys = [p1.y, p2.y, p3.y, p4.y]
    minX = Math.min(minX, ...xs)
    minY = Math.min(minY, ...ys)
    maxX = Math.max(maxX, ...xs)
    maxY = Math.max(maxY, ...ys)

    pieces.push(nodeToSVG(node, M))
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
