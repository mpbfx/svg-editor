/** 2D 仿射矩阵 [a,b,c,d,e,f]:
 *  x' = a*x + c*y + e
 *  y' = b*x + d*y + f
 */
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

/** 原子矩阵构造器 */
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
 */
export function parseTransformToMatrix(str?: string | null): Matrix {
  if (!str || !str.trim()) return IDENTITY
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi
  let curr: Matrix = IDENTITY
  let m: RegExpExecArray | null
  while ((m = re.exec(str))) {
    const kind = m[1].toLowerCase()
    const nums = (m[2] || '')
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number)
      .filter(n => Number.isFinite(n))

    let t: Matrix = IDENTITY
    switch (kind) {
      case 'matrix': {
        if (nums.length >= 6) {
          const [a, b, c, d, e, f] = nums
          t = [a, b, c, d, e, f]
        }
        break
      }
      case 'translate': {
        const [tx = 0, ty = 0] = nums
        t = mTranslate(tx, ty)
        break
      }
      case 'scale': {
        const [sx = 1, sy = sx] = nums
        t = mScale(sx, sy)
        break
      }
      case 'rotate': {
        const [deg = 0, cx, cy] = nums
        if (Number.isFinite(cx) && Number.isFinite(cy)) {
          t = multiply(mTranslate(cx!, cy!), multiply(mRotate(deg), mTranslate(-cx!, -cy!)))
        } else {
          t = mRotate(deg)
        }
        break
      }
      case 'skewx': {
        const [ax = 0] = nums
        t = mSkewX(ax)
        break
      }
      case 'skewy': {
        const [ay = 0] = nums
        t = mSkewY(ay)
        break
      }
    }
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
export function accumulateTransform(parent: string, self: string, precision = 6): string {
  const M = accumulateToMatrix(parent, self)
  return isIdentity(M) ? '' : matrixToString(M, precision)
}

/** 父子 transform 串联（先父后子），返回矩阵 */
export function accumulateToMatrix(parent: string, self: string): Matrix {
  const Mp = parseTransformToMatrix(parent) // 先 parent
  const Ms = parseTransformToMatrix(self) // 后 self
  return multiply(Ms, Mp) // M = Ms ∘ Mp
}

/** 矩阵分解为 x/y/rotation/scaleX/scaleY（处理 shear 与反射） */
export function decomposeMatrix(m: Matrix): {
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
  shear: number
} {
  const [a, b, c, d, e, f] = m
  const x = e
  const y = f
  const scaleX = Math.hypot(a, b) || 1
  const rotation = (Math.atan2(b, a) * 180) / Math.PI
  const r = Math.atan2(b, a)
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const a1 = cos * a + sin * b
  const b1 = -sin * a + cos * b
  const c1 = cos * c + sin * d
  const d1 = -sin * c + cos * d
  const shear = c1 / (a1 || 1)
  const scaleY = d1 - shear * b1
  const det = a * d - b * c
  const finalScaleY = det < 0 ? -scaleY : scaleY
  return { x, y, rotation, scaleX, scaleY: finalScaleY || 0, shear }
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
          if (out.length === 0 || cur.cx !== cur.sx || cur.cy !== cur.sy) {
            out.push({ cmd: 'M', nums: [x, y] })
          } else {
            out.push({ cmd: 'M', nums: [x, y] })
          }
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
  const { rotation, scaleX, scaleY, shear } = decomposeMatrix(m)
  const noShear = Math.abs(shear) < 1e-9
  const uniform = Math.abs(scaleX - scaleY) < 1e-9
  if (noShear && uniform) return { ok: true, scale: scaleX, rotation }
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
          // 新的 xAxisRotation = 原角度 + 旋转角（保持在 [-180,180) 或 [0,360) 任选）
          let newAng = ang + sim.rotation
          // 规范到 [0,360)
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
