/** 2D 仿射矩阵 [a,b,c,d,e,f]:
 *  x' = a*x + c*y + e
 *  y' = b*x + d*y + f
 */
import Konva from 'konva'
export type Matrix = [number, number, number, number, number, number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** 浮点容差（判断“几乎相等”用） */
export const EPS = 1e-10

/** 判断两个数是否近似相等 */
export const nearlyEqual = (a: number, b: number, eps = EPS) => Math.abs(a - b) <= eps

/** 判断矩阵是否接近单位阵 */
export function isIdentity(m: Matrix, eps = EPS): boolean {
  const [a, b, c, d, e, f] = m
  return (
    nearlyEqual(a, 1, eps) &&
    nearlyEqual(b, 0, eps) &&
    nearlyEqual(c, 0, eps) &&
    nearlyEqual(d, 1, eps) &&
    nearlyEqual(e, 0, eps) &&
    nearlyEqual(f, 0, eps)
  )
}

/** 紧凑格式化数字：保留 precision 位小数，去除尾随 0 与多余小数点 */
export function formatNumber(n: number, precision = 6): string {
  const s = n.toFixed(precision)
  const trimmed = s.replace(/\.?0+$/u, '')
  return trimmed === '-0' ? '0' : trimmed
}

/** 矩阵相乘：m2 ∘ m1（先做 m1，再做 m2） */
export function multiply(m2: Matrix, m1: Matrix): Matrix {
  const [a2, b2, c2, d2, e2, f2] = m2
  const [a1, b1, c1, d1, e1, f1] = m1
  return [
    a2 * a1 + c2 * b1, // a
    b2 * a1 + d2 * b1, // b
    a2 * c1 + c2 * d1, // c
    b2 * c1 + d2 * d1, // d
    a2 * e1 + c2 * f1 + e2, // e
    b2 * e1 + d2 * f1 + f2, // f
  ]
}

/** 矩阵求逆（不可逆时返回 null） */
export function inverse(m: Matrix): Matrix | null {
  const [a, b, c, d, e, f] = m
  const det = a * d - b * c
  if (Math.abs(det) < EPS) return null
  const invDet = 1 / det
  const na = d * invDet
  const nb = -b * invDet
  const nc = -c * invDet
  const nd = a * invDet
  const ne = -(na * e + nc * f)
  const nf = -(nb * e + nd * f)
  return [na, nb, nc, nd, ne, nf]
}

/* =========================
 * 单位 / 百分比 支持（用于 transform 中的 translate/rotate(cx,cy)）
 * ========================= */
export interface LengthCtx {
  dpi?: number // 默认 96
  fontSize?: number // 默认 16
  exSize?: number // 默认 fontSize * 0.5
  vw?: number // 视口宽（% 的备选基准）
  vh?: number // 视口高
  percentBaseX?: number // x 方向 % 的基准（优先于 vw）
  percentBaseY?: number // y 方向 % 的基准（优先于 vh）
}

const DPI_DEFAULT = 96
const FONT_DEFAULT = 16

/** 将长度字符串或数字换算为 px。返回 undefined 表示无法解析。 */
export function lengthToPx(
  v: number | string | null | undefined,
  ctx: LengthCtx = {},
  axis: 'x' | 'y' = 'x'
): number | undefined {
  if (v == null) return undefined
  if (typeof v === 'number' && Number.isFinite(v)) return v
  const s = String(v).trim()
  if (!s) return undefined

  // 纯数字（无单位）
  const num = Number(s)
  if (Number.isFinite(num)) return num

  // 携带单位
  const m = s.match(/^([+-]?[\d.]+(?:e[+-]?\d+)?)\s*(px|pt|pc|in|cm|mm|q|Q|em|ex|%)$/i)
  if (!m) return undefined
  const val = Number(m[1])
  const unit = m[2].toLowerCase()
  const dpi = ctx.dpi ?? DPI_DEFAULT
  const font = ctx.fontSize ?? FONT_DEFAULT
  const ex = ctx.exSize ?? font * 0.5

  switch (unit) {
    case 'px':
      return val
    case 'pt':
      return (val * dpi) / 72 // 1pt = 1/72 in
    case 'pc':
      return (val * dpi) / 6 // 1pc = 12pt = 1/6 in
    case 'in':
      return val * dpi
    case 'cm':
      return (val * dpi) / 2.54
    case 'mm':
      return (val * dpi) / 25.4
    case 'q':
    case 'Q':
      return (val * dpi) / (25.4 * 4) // 1Q = 0.25mm
    case 'em':
      return val * font
    case 'ex':
      return val * ex
    case '%': {
      const base =
        (axis === 'x' ? ctx.percentBaseX : ctx.percentBaseY) ??
        (axis === 'x' ? ctx.vw : ctx.vh) ??
        0
      return (val / 100) * base
    }
    default:
      return undefined
  }
}

/* =========================
 * 原子矩阵构造器
 * ========================= */
export const mTranslate = (tx = 0, ty = 0): Matrix => [1, 0, 0, 1, tx, ty]
export const mScale = (sx = 1, sy = sx): Matrix => [sx, 0, 0, sy, 0, 0]
export const mRotate = (deg = 0): Matrix => {
  const r = (deg * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return [cos, sin, -sin, cos, 0, 0]
}
export const mSkewX = (deg = 0): Matrix => {
  const t = Math.tan((deg * Math.PI) / 180)
  return [1, 0, t, 1, 0, 0] // c = tan(ax)
}
export const mSkewY = (deg = 0): Matrix => {
  const t = Math.tan((deg * Math.PI) / 180)
  return [1, t, 0, 1, 0, 0] // b = tan(ay)
}

/** 解析 transform 字符串为矩阵
 *  SVG 语义：从左到右依次应用 → curr = term ∘ curr
 *  支持：matrix/translate/scale/rotate(,cx,cy)/skewX/skewY
 *  注：translate 与 rotate(cx,cy) 的长度支持单位/百分比（通过 ctx 控制基准）
 */
export function parseTransformToMatrix(str?: string | null, ctx: LengthCtx = {}): Matrix {
  if (!str || !str.trim()) return IDENTITY
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi
  let curr: Matrix = IDENTITY
  let m: RegExpExecArray | null

  while ((m = re.exec(str))) {
    const kind = m[1].toLowerCase()
    const raw = (m[2] || '').trim()
    const parts = raw.split(/[\s,]+/).filter(Boolean)

    let t: Matrix = IDENTITY
    switch (kind) {
      case 'matrix': {
        const nums = parts.map(Number).filter(n => Number.isFinite(n))
        if (nums.length >= 6) {
          const [a, b, c, d, e, f] = nums
          t = [a, b, c, d, e, f]
        }
        break
      }
      case 'translate': {
        const tx = lengthToPx(parts[0], ctx, 'x') ?? 0
        const ty = lengthToPx(parts[1], ctx, 'y') ?? 0
        t = mTranslate(tx, ty)
        break
      }
      case 'scale': {
        const sx = Number(parts[0] ?? 1)
        const sy = parts[1] != null ? Number(parts[1]) : sx
        t = mScale(sx, sy)
        break
      }
      case 'rotate': {
        const deg = Number(parts[0] ?? 0)
        const cx = parts[1] != null ? lengthToPx(parts[1], ctx, 'x') ?? 0 : undefined
        const cy = parts[2] != null ? lengthToPx(parts[2], ctx, 'y') ?? 0 : undefined
        if (cx != null && cy != null) {
          // T(cx,cy) ∘ R ∘ T(-cx,-cy)
          t = multiply(mTranslate(cx, cy), multiply(mRotate(deg), mTranslate(-cx, -cy)))
        } else {
          t = mRotate(deg)
        }
        break
      }
      case 'skewx': {
        const ax = Number(parts[0] ?? 0)
        t = mSkewX(ax)
        break
      }
      case 'skewy': {
        const ay = Number(parts[0] ?? 0)
        t = mSkewY(ay)
        break
      }
    }
    // 左乘：保持“先写先用”的 SVG 顺序
    curr = multiply(t, curr)
  }
  return curr
}

/** 矩阵 → 统一的 transform 字符串（便于保存在 attrs/style 中） */
export function matrixToString(m: Matrix, precision = 6): string {
  const [a, b, c, d, e, f] = m
  return `matrix(${formatNumber(a, precision)} ${formatNumber(b, precision)} ${formatNumber(
    c,
    precision
  )} ${formatNumber(d, precision)} ${formatNumber(e, precision)} ${formatNumber(f, precision)})`
}

/** 父子 transform 串联（先父后子），返回规范化 matrix(...) 字符串 */
export function accumulateTransform(
  parent: string,
  self: string,
  precision = 6,
  ctx: LengthCtx = {}
): string {
  const M = accumulateToMatrix(parent, self, ctx)
  return isIdentity(M) ? '' : matrixToString(M, precision)
}

/** 父子 transform 串联（先父后子），返回矩阵 */
export function accumulateToMatrix(parent: string, self: string, ctx: LengthCtx = {}): Matrix {
  const Mp = parseTransformToMatrix(parent, ctx) // 先 parent
  const Ms = parseTransformToMatrix(self, ctx) // 后 self
  return multiply(Ms, Mp) // M = Ms ∘ Mp
}

// /** 矩阵分解为 x/y/rotation/scaleX/scaleY（处理 shear 与反射） */
// export function decomposeMatrix(m: Matrix): {
//   x: number
//   y: number
//   rotation: number
//   scaleX: number
//   scaleY: number
//   shear: number
// } {
//   const [a, b, c, d, e, f] = m
//   const x = e
//   const y = f
//   const scaleX = Math.hypot(a, b) || 1
//   const rotation = (Math.atan2(b, a) * 180) / Math.PI
//   const r = Math.atan2(b, a)
//   const cos = Math.cos(r)
//   const sin = Math.sin(r)
//   const a1 = cos * a + sin * b
//   const b1 = -sin * a + cos * b
//   const c1 = cos * c + sin * d
//   const d1 = -sin * c + cos * d
//   const shear = c1 / (a1 || 1)
//   const scaleY = d1 - shear * b1
//   const det = a * d - b * c
//   const finalScaleY = det < 0 ? -scaleY : scaleY
//   return { x, y, rotation, scaleX, scaleY: finalScaleY || 0, shear }
// }

// 用 Konva 来解矩阵，拿到与 Konva 组合顺序一致的 TRS+Skew
export function decomposeForKonva(M: {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}) {
  const t = new Konva.Transform([M.a, M.b, M.c, M.d, M.e, M.f])
  // Konva 这里返回 { x,y, rotation, scaleX, scaleY, skewX, skewY }
  const d = t.decompose()
  return d
}
// 归一化“镜像反射”（避免负 scale 导致的首次翻转）
export function normalizeReflection(d: {
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
  skewX: number
  skewY: number
}) {
  const { x, y, skewX, skewY } = d

  // 用 let 接可变值，避免对 const 重新赋值
  let rot = d.rotation
  let sx = d.scaleX
  let sy = d.scaleY

  // 若存在反射（行列式<0），把负号吸收进旋转（±180°），令 scale 非负
  if (sx * sy < 0) {
    if (sx < 0) {
      sx = -sx
      rot += 180
    } else {
      sy = -sy
      rot += 180
    }
  }

  // 角度归一：映射到 (-180, 180]，一次取模更稳
  const normalizeDeg = (a: number) => {
    const x = ((((a + 180) % 360) + 360) % 360) - 180
    // 如需 (-180,180] 区间，把 -180 改成 180
    return x === -180 ? 180 : x
  }
  rot = normalizeDeg(rot)

  return { x, y, rotation: rot, scaleX: sx, scaleY: sy, skewX, skewY }
}

/** 将矩阵作用到一个点 */
export function applyToPoint(m: Matrix, x: number, y: number) {
  const [a, b, c, d, e, f] = m
  return { x: a * x + c * y + e, y: b * x + d * y + f }
}

/** 将矩阵作用到点列（polyline 的 [x0,y0,...]） */
export function applyToPoints(m: Matrix, pts: number[]) {
  const out: number[] = []
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const p = applyToPoint(m, pts[i], pts[i + 1])
    out.push(p.x, p.y)
  }
  return out
}

/** 将矩阵作用到一个矩形，返回变换后的 AABB（外包矩形） */
export function applyToRectAndGetAABB(
  m: Matrix,
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number; width: number; height: number } {
  const p1 = applyToPoint(m, x, y)
  const p2 = applyToPoint(m, x + width, y)
  const p3 = applyToPoint(m, x + width, y + height)
  const p4 = applyToPoint(m, x, y + height)
  const xs = [p1.x, p2.x, p3.x, p4.x]
  const ys = [p1.y, p2.y, p3.y, p4.y]
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/* =========================
 * Path 归一化与烘焙工具集
 * ========================= */

/** Path 词法：拆成命令与参数 */
type PathToken = { cmd: string; nums: number[] }

/** 将 d 文本解析为 tokens（保留大小写） */
function tokenizePath(d: string): PathToken[] {
  const tokens: PathToken[] = []
  if (!d) return tokens
  const re = /([a-zA-Z])|([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g
  let m: RegExpExecArray | null
  let currentCmd: string | null = null
  let currentNums: number[] = []
  while ((m = re.exec(d))) {
    const g = m[0]
    if (/^[a-zA-Z]$/.test(g)) {
      if (currentCmd) tokens.push({ cmd: currentCmd, nums: currentNums })
      currentCmd = g
      currentNums = []
    } else {
      currentNums.push(Number(g))
    }
  }
  if (currentCmd) tokens.push({ cmd: currentCmd, nums: currentNums })
  return tokens
}

/** 维护“当前点 / 子路径起点 / 上一段控制点（用于 S/T）” */
interface Cursor {
  cx: number
  cy: number
  sx: number
  sy: number
  // 最近一次二次贝塞尔的控制点（用于 T 反射）
  qx: number
  qy: number
  hasQ: boolean
  // 最近一次三次贝塞尔的控制点2（用于 S 反射）
  c2x: number
  c2y: number
  hasC: boolean
}
const newCursor = (): Cursor => ({
  cx: 0,
  cy: 0,
  sx: 0,
  sy: 0,
  qx: 0,
  qy: 0,
  hasQ: false,
  c2x: 0,
  c2y: 0,
  hasC: false,
})

/** relative→absolute，且同时做：
 *  - H/V → L
 *  - S → C（补齐首控点为对上段的反射）
 *  - T → Q（补齐控点为对上段二次控点的反射）
 *  输出只包含：M/L/C/Q/Z/A
 */
function normalizePath(d: string): PathToken[] {
  const src = tokenizePath(d)
  const out: PathToken[] = []
  const cur = newCursor()

  const take = (arr: number[], n: number) => {
    const part = arr.slice(0, n)
    arr.splice(0, n)
    return part
  }

  for (const t of src) {
    const cmd = t.cmd
    const up = cmd.toUpperCase()
    const isRel = cmd !== up
    const nums = [...t.nums]

    switch (up) {
      case 'M': {
        // M 支持多对：首对为 Move，后续对等价 L
        while (nums.length >= 2) {
          const [x0, y0] = take(nums, 2)
          const x = isRel ? cur.cx + x0 : x0
          const y = isRel ? cur.cy + y0 : y0
          out.push({ cmd: 'M', nums: [x, y] })
          cur.cx = x
          cur.cy = y
          cur.sx = x
          cur.sy = y
          // 后续批量点按 L 处理
          while (nums.length >= 2) {
            const [lx0, ly0] = take(nums, 2)
            const lx = isRel ? cur.cx + lx0 : lx0
            const ly = isRel ? cur.cy + ly0 : ly0
            out.push({ cmd: 'L', nums: [lx, ly] })
            cur.cx = lx
            cur.cy = ly
          }
          cur.hasQ = false
          cur.hasC = false
        }
        break
      }
      case 'L': {
        while (nums.length >= 2) {
          const [x0, y0] = take(nums, 2)
          const x = isRel ? cur.cx + x0 : x0
          const y = isRel ? cur.cy + y0 : y0
          out.push({ cmd: 'L', nums: [x, y] })
          cur.cx = x
          cur.cy = y
        }
        cur.hasQ = false
        cur.hasC = false
        break
      }
      case 'H': {
        // H x → L x,cy
        while (nums.length >= 1) {
          const [x0] = take(nums, 1)
          const x = isRel ? cur.cx + x0 : x0
          const y = cur.cy
          out.push({ cmd: 'L', nums: [x, y] })
          cur.cx = x
          cur.cy = y
        }
        cur.hasQ = false
        cur.hasC = false
        break
      }
      case 'V': {
        // V y → L cx,y
        while (nums.length >= 1) {
          const [y0] = take(nums, 1)
          const x = cur.cx
          const y = isRel ? cur.cy + y0 : y0
          out.push({ cmd: 'L', nums: [x, y] })
          cur.cx = x
          cur.cy = y
        }
        cur.hasQ = false
        cur.hasC = false
        break
      }
      case 'C': {
        // (x1,y1,x2,y2,x,y)*
        while (nums.length >= 6) {
          const [x1o, y1o, x2o, y2o, xo, yo] = take(nums, 6)
          const x1 = isRel ? cur.cx + x1o : x1o
          const y1 = isRel ? cur.cy + y1o : y1o
          const x2 = isRel ? cur.cx + x2o : x2o
          const y2 = isRel ? cur.cy + y2o : y2o
          const x = isRel ? cur.cx + xo : xo
          const y = isRel ? cur.cy + yo : yo
          out.push({ cmd: 'C', nums: [x1, y1, x2, y2, x, y] })
          cur.c2x = x2
          cur.c2y = y2
          cur.hasC = true
          cur.cx = x
          cur.cy = y
          cur.hasQ = false
        }
        break
      }
      case 'S': {
        // (x2,y2,x,y)*  —— 首控点为上段C的反射，否则等于当前点
        while (nums.length >= 4) {
          const [x2o, y2o, xo, yo] = take(nums, 4)
          const x2 = isRel ? cur.cx + x2o : x2o
          const y2 = isRel ? cur.cy + y2o : y2o
          const x = isRel ? cur.cx + xo : xo
          const y = isRel ? cur.cy + yo : yo
          const x1 = cur.hasC ? 2 * cur.cx - cur.c2x : cur.cx
          const y1 = cur.hasC ? 2 * cur.cy - cur.c2y : cur.cy
          out.push({ cmd: 'C', nums: [x1, y1, x2, y2, x, y] })
          cur.c2x = x2
          cur.c2y = y2
          cur.hasC = true
          cur.cx = x
          cur.cy = y
          cur.hasQ = false
        }
        break
      }
      case 'Q': {
        // (x1,y1,x,y)*
        while (nums.length >= 4) {
          const [x1o, y1o, xo, yo] = take(nums, 4)
          const x1 = isRel ? cur.cx + x1o : x1o
          const y1 = isRel ? cur.cy + y1o : y1o
          const x = isRel ? cur.cx + xo : xo
          const y = isRel ? cur.cy + yo : yo
          out.push({ cmd: 'Q', nums: [x1, y1, x, y] })
          cur.qx = x1
          cur.qy = y1
          cur.hasQ = true
          cur.cx = x
          cur.cy = y
          cur.hasC = false
        }
        break
      }
      case 'T': {
        // (x,y)* —— 控制点为上段Q控制点的反射；若无则等于当前点
        while (nums.length >= 2) {
          const [xo, yo] = take(nums, 2)
          const x = isRel ? cur.cx + xo : xo
          const y = isRel ? cur.cy + yo : yo
          const x1 = cur.hasQ ? 2 * cur.cx - cur.qx : cur.cx
          const y1 = cur.hasQ ? 2 * cur.cy - cur.qy : cur.cy
          out.push({ cmd: 'Q', nums: [x1, y1, x, y] })
          cur.qx = x1
          cur.qy = y1
          cur.hasQ = true
          cur.cx = x
          cur.cy = y
          cur.hasC = false
        }
        break
      }
      case 'A': {
        // (rx ry xAxisRotation largeArcFlag sweepFlag x y)*
        while (nums.length >= 7) {
          const [rx, ry, ang, laf, swf, xo, yo] = take(nums, 7)
          const x = isRel ? cur.cx + xo : xo
          const y = isRel ? cur.cy + yo : yo
          out.push({ cmd: 'A', nums: [rx, ry, ang, laf, swf, x, y] })
          cur.cx = x
          cur.cy = y
          cur.hasQ = false
          cur.hasC = false
        }
        break
      }
      case 'Z': {
        out.push({ cmd: 'Z', nums: [] })
        cur.cx = cur.sx
        cur.cy = cur.sy
        cur.hasQ = false
        cur.hasC = false
        break
      }
      default: {
        // 未识别命令：忽略
        break
      }
    }
  }

  return out
}

/** 判断是否为“相似变换”（旋转 + 均匀缩放 + 平移），可安全烘焙 A 弧 */
function isSimilarTransform(m: Matrix): { ok: boolean; scale: number; rotation: number } {
  // 先把 m 转成 {a,b,c,d,e,f}
  const M = Array.isArray(m) ? { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] } : (m as any)

  const raw = decomposeForKonva(M)
  const d = normalizeReflection(raw)

  // Konva 的 skewX/ skewY 单位是“度”
  const noSkew = nearlyEqual(d.skewX, 0, 1e-9) && nearlyEqual(d.skewY, 0, 1e-9)
  const uniform = nearlyEqual(d.scaleX, d.scaleY, 1e-9)

  if (noSkew && uniform) return { ok: true, scale: d.scaleX, rotation: d.rotation }
  return { ok: false, scale: 1, rotation: 0 }
}

/** applyMatrixToPathD
 * 将矩阵烘焙进 path d
 * 支持命令：M/L/C/Q/Z，A（仅相似变换下严格处理；否则保留原 A 段）
 */
export function applyMatrixToPathD(d: string, m: Matrix, precision = 6): string {
  if (!d || isIdentity(m)) return d

  // 1) 归一化：只含 M/L/C/Q/Z/A 且全部为绝对坐标，H/V/S/T 已展开
  const segs = normalizePath(d)

  const parts: string[] = []
  const write = (cmd: string, nums: number[]) => {
    parts.push(cmd + (nums.length ? ' ' + nums.map(n => formatNumber(n, precision)).join(' ') : ''))
  }

  const sim = isSimilarTransform(m)

  for (const s of segs) {
    switch (s.cmd) {
      case 'M': {
        const [x, y] = s.nums
        const p = applyToPoint(m, x, y)
        write('M', [p.x, p.y])
        break
      }
      case 'L': {
        const [x, y] = s.nums
        const p = applyToPoint(m, x, y)
        write('L', [p.x, p.y])
        break
      }
      case 'C': {
        const [x1, y1, x2, y2, x, y] = s.nums
        const p1 = applyToPoint(m, x1, y1)
        const p2 = applyToPoint(m, x2, y2)
        const p = applyToPoint(m, x, y)
        write('C', [p1.x, p1.y, p2.x, p2.y, p.x, p.y])
        break
      }
      case 'Q': {
        const [x1, y1, x, y] = s.nums
        const p1 = applyToPoint(m, x1, y1)
        const p = applyToPoint(m, x, y)
        write('Q', [p1.x, p1.y, p.x, p.y])
        break
      }
      case 'Z': {
        write('Z', [])
        break
      }
      case 'A': {
        const [rx, ry, ang, laf, swf, x, y] = s.nums
        if (sim.ok) {
          // 相似变换：半径按统一缩放，终点变换，轴角加上旋转角
          const p = applyToPoint(m, x, y)
          const newRx = rx * sim.scale
          const newRy = ry * sim.scale
          // 新的 xAxisRotation = 原角度 + 旋转角（规范到 [0,360)）
          let newAng = ang + sim.rotation
          newAng = ((newAng % 360) + 360) % 360
          write('A', [newRx, newRy, newAng, laf, swf, p.x, p.y])
        } else {
          // 一般仿射：保留 A 段原样（避免错误几何），等待上游保留 transform 或改为近似贝塞尔方案
          write('A', s.nums.slice())
        }
        break
      }
      default: {
        // 不会到这，因为 normalize 已过滤
        break
      }
    }
  }

  return parts.join(' ')
}

/** 轻量判断 path 是否闭合：有 Z，或最后点 ~ 起点 */
export function isPathClosedByGeometry(d: string, eps = 1e-6): boolean {
  if (/[zZ]/.test(d)) return true

  let x = 0,
    y = 0
  let sx = 0,
    sy = 0 // 当前子路径起点
  let hasMove = false

  // 拆 token（命令或数），兼容逗号/空格
  const tokens = d
    .replace(/,/g, ' ')
    .replace(/([AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPpQqRrSsTtUuVvWwXxYyZz])/g, ' $1 ')
    .trim()
    .split(/\s+/)

  let i = 0
  let cmd = ''
  const readNum = () => parseFloat(tokens[i++])

  while (i < tokens.length) {
    const t = tokens[i]
    if (/^[a-zA-Z]$/.test(t)) {
      cmd = t
      i++
    }
    switch (cmd) {
      case 'M': {
        const X = readNum(),
          Y = readNum()
        x = X
        y = Y
        sx = X
        sy = Y
        hasMove = true
        // 规范：额外坐标对按 L 处理
        while (i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i])) {
          const X2 = readNum(),
            Y2 = readNum()
          x = X2
          y = Y2
        }
        break
      }
      case 'm': {
        const dx = readNum(),
          dy = readNum()
        x += dx
        y += dy
        sx = x
        sy = y
        hasMove = true
        while (i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i])) {
          const dx2 = readNum(),
            dy2 = readNum()
          x += dx2
          y += dy2
        }
        break
      }
      case 'L':
      case 'T': {
        x = readNum()
        y = readNum()
        break
      }
      case 'l':
      case 't': {
        x += readNum()
        y += readNum()
        break
      }
      case 'H': {
        x = readNum()
        break
      }
      case 'h': {
        x += readNum()
        break
      }
      case 'V': {
        y = readNum()
        break
      }
      case 'v': {
        y += readNum()
        break
      }
      case 'C': {
        readNum()
        readNum()
        readNum()
        readNum()
        x = readNum()
        y = readNum()
        break
      }
      case 'c': {
        readNum()
        readNum()
        readNum()
        readNum()
        x += readNum()
        y += readNum()
        break
      }
      case 'S':
      case 'Q': {
        readNum()
        readNum()
        x = readNum()
        y = readNum()
        break
      }
      case 's':
      case 'q': {
        readNum()
        readNum()
        x += readNum()
        y += readNum()
        break
      }
      case 'A': {
        readNum()
        readNum()
        readNum()
        readNum()
        readNum()
        x = readNum()
        y = readNum()
        break
      }
      case 'a': {
        readNum()
        readNum()
        readNum()
        readNum()
        readNum()
        x += readNum()
        y += readNum()
        break
      }
      case 'Z':
      case 'z': {
        return true
      }
      default: {
        // 未知或多余 token，跳过
        i++
      }
    }
  }

  if (!hasMove) return false
  return Math.abs(x - sx) <= eps && Math.abs(y - sy) <= eps
}

/** 从 Konva.Node 计算矩阵
 *  约定：节点自身变换为 T(x,y) · R(θ) · S(sx,sy) · T(-ox,-oy)
 *  注意 multiply 的定义：multiply(m2, m1) = m2 ∘ m1
 *  所以累积时要“左乘”当前 term：m = multiply(term, m)
 */

export function matrixFromNode(node: Konva.Node, absolute = false): Matrix {
  const x = node.x() || 0
  const y = node.y() || 0
  const sx = node.scaleX?.() ?? 1
  const sy = node.scaleY?.() ?? 1
  const rot = node.rotation?.() ?? 0
  const ox = node.offsetX?.() ?? 0
  const oy = node.offsetY?.() ?? 0

  let m: Matrix = IDENTITY
  if (ox || oy) m = multiply(mTranslate(-ox, -oy), m)
  if (sx !== 1 || sy !== 1) m = multiply(mScale(sx, sy), m)
  if (rot) m = multiply(mRotate(rot), m)
  if (x || y) m = multiply(mTranslate(x, y), m)

  if (!absolute) return m

  // 若需要绝对矩阵，继续把祖先 Group/Layer 的变换乘上来（父在前、子在后）
  let p = node.getParent?.() as Konva.Node | null
  while (p && p.getClassName && p.getClassName() !== 'Stage') {
    const px = (p as any).x?.() ?? 0
    const py = (p as any).y?.() ?? 0
    const psx = (p as any).scaleX?.() ?? 1
    const psy = (p as any).scaleY?.() ?? 1
    const prot = (p as any).rotation?.() ?? 0
    const pox = (p as any).offsetX?.() ?? 0
    const poy = (p as any).offsetY?.() ?? 0

    let pm: Matrix = IDENTITY
    if (pox || poy) pm = multiply(mTranslate(-pox, -poy), pm)
    if (psx !== 1 || psy !== 1) pm = multiply(mScale(psx, psy), pm)
    if (prot) pm = multiply(mRotate(prot), pm)
    if (px || py) pm = multiply(mTranslate(px, py), pm)

    // 父在前、子在后：M = P ∘ M
    m = multiply(pm, m)
    p = p.getParent?.() as Konva.Node | null
  }
  return m
}
