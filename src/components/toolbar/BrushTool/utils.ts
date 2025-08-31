export type Pt = { x: number; y: number }

export function toPairs(a: number[]): Pt[] {
  const r: Pt[] = []
  for (let i = 0; i < a.length; i += 2) r.push({ x: a[i], y: a[i + 1] })
  return r
}

export function toLPath(pts: Pt[]) {
  if (!pts.length) return ''
  const [p0, ...rest] = pts
  return `M ${p0.x} ${p0.y}` + rest.map(p => ` L ${p.x} ${p.y}`).join('')
}

export function toQPath(pts: Pt[]) {
  if (pts.length < 2) return ''
  if (pts.length === 2) return `M ${pts[0].x} ${pts[0].y} L ${pts[1].x} ${pts[1].y}`
  let d = `M ${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const c = pts[i],
      n = pts[i + 1],
      mx = (c.x + n.x) / 2,
      my = (c.y + n.y) / 2
    d += ` Q ${c.x} ${c.y} ${mx} ${my}`
  }
  const last = pts[pts.length - 1]
  d += ` T ${last.x} ${last.y}`
  return d
}

function dpMax(pts: Pt[]) {
  const dist = (p: Pt, a: Pt, b: Pt) => {
    const A = p.x - a.x,
      B = p.y - a.y,
      C = b.x - a.x,
      D = b.y - a.y
    const dot = A * C + B * D
    const len = C * C + D * D || 1e-6
    let t = dot / len
    t = Math.max(0, Math.min(1, t))
    const x = a.x + t * C,
      y = a.y + t * D
    return Math.hypot(p.x - x, p.y - y)
  }
  let maxDist = -1,
    index = 0
  const a = pts[0],
    b = pts[pts.length - 1]
  for (let i = 1; i < pts.length - 1; i++) {
    const d = dist(pts[i], a, b)
    if (d > maxDist) {
      maxDist = d
      index = i
    }
  }
  return { index, maxDist }
}

export function simplifyDP(pts: Pt[], eps: number): Pt[] {
  if (pts.length <= 2) return pts
  const { index, maxDist } = dpMax(pts)
  if (maxDist > eps) {
    const left = simplifyDP(pts.slice(0, index + 1), eps)
    const right = simplifyDP(pts.slice(index), eps)
    return left.slice(0, -1).concat(right)
  }
  return [pts[0], pts[pts.length - 1]]
}
