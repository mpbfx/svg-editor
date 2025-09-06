export type GradientUnit = 'objectBoundingBox' | 'userSpaceOnUse'
export type SpreadMethod = 'pad' | 'reflect' | 'repeat'
export type Stop = { offset: number; color: string; opacity?: number }

/** SVG/Canvas 2D 变换矩阵（扁平）:
 * [ a c e ]
 * [ b d f ]  => 存成 [a,b,c,d,e,f]
 * [ 0 0 1 ]
 */
export type Mat2D = [a: number, b: number, c: number, d: number, e: number, f: number]

export type LinearGradientStyle = {
  type: 'linear'
  x1: number
  y1: number
  x2: number
  y2: number
  stops: Stop[]
  units?: GradientUnit // 默认 objectBoundingBox
  gradientTransform?: Mat2D // 可选：解析自 gradientTransform
  spreadMethod?: SpreadMethod // 可选：解析自 spreadMethod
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
  units?: GradientUnit // 默认 objectBoundingBox
  gradientTransform?: Mat2D
  spreadMethod?: SpreadMethod
}

export type GradientStyle = LinearGradientStyle | RadialGradientStyle
export type GradMap = Record<string, GradientStyle>

/* =========================================================
 * 数值解析工具
 * =======================================================*/

/** 解析普通数字（可带 px），失败返回默认值 */
function num(a: string | null | undefined, def = 0) {
  if (a == null) return def
  const v = parseFloat(String(a).replace(/px$/i, ''))
  return Number.isFinite(v) ? v : def
}

/** 百分比或数字：如 "50%" -> 0.5；"0.25" -> 0.25；失败返回默认值 */
function pctOrNum(a: string | null | undefined, def = 0) {
  if (a == null) return def
  const s = a.trim()
  if (/%$/.test(s)) {
    const v = parseFloat(s.slice(0, -1))
    return Number.isFinite(v) ? v / 100 : def
  }
  const v = parseFloat(s)
  return Number.isFinite(v) ? v : def
}

/** 根据 gradientUnits 选择解析策略：
 *  - objectBoundingBox：支持百分比（转 0~1 比例数）
 *  - userSpaceOnUse：按普通数值解析（像素语义）
 */
function readCoord(
  g: Element,
  key: string,
  base: Element | null,
  def: number,
  units: GradientUnit
): number {
  const raw = g.getAttribute(key) ?? base?.getAttribute(key)
  return units === 'objectBoundingBox' ? pctOrNum(raw, def) : num(raw, def)
}

/* =========================================================
 * <stop> 解析（含 style="stop-color;stop-opacity"）
 * =======================================================*/

function readStop(el: Element): Stop {
  // 解析 style 内联声明
  const styleText = el.getAttribute('style') || ''
  const styleMap = new Map<string, string>()
  styleText.split(';').forEach(decl => {
    const [k, v] = decl.split(':')
    if (k && v) styleMap.set(k.trim(), v.trim())
  })

  const color = el.getAttribute('stop-color') || styleMap.get('stop-color') || '#000'
  const opAttr = el.getAttribute('stop-opacity') ?? styleMap.get('stop-opacity')
  const opacity = opAttr != null ? Math.max(0, Math.min(1, parseFloat(opAttr))) : undefined

  // offset 支持百分比
  const offRaw = el.getAttribute('offset') || '0'
  const offset = pctOrNum(offRaw, 0)

  return { offset, color, opacity }
}

/* =========================================================
 * href 继承：<linearGradient href="#base">...</linearGradient>
 * =======================================================*/

function inheritFromHref(el: Element): Element | null {
  const href = el.getAttribute('href') || el.getAttribute('xlink:href')
  if (!href || !href.startsWith('#')) return null
  const id = href.slice(1)
  const root = el.ownerDocument || document
  return root.getElementById(id)
}

/* =========================================================
 * 变换解析（SVG transform 字符串 -> Mat2D）
 * 支持：matrix(a b c d e f) / translate(tx[,ty]) / scale(sx[,sy])
 *      rotate(angle[,cx cy]) / skewX(a) / skewY(a)
 * 角度单位：度（deg）
 * 组合顺序：按 SVG 规范从左到右依次应用（右乘）
 * =======================================================*/

const I: Mat2D = [1, 0, 0, 1, 0, 0]

/** 矩阵乘法：返回 a * b */
function matMul(a: Mat2D, b: Mat2D): Mat2D {
  const [a0, a1, a2, a3, a4, a5] = a
  const [b0, b1, b2, b3, b4, b5] = b
  return [
    a0 * b0 + a2 * b1, // a
    a1 * b0 + a3 * b1, // b
    a0 * b2 + a2 * b3, // c
    a1 * b2 + a3 * b3, // d
    a0 * b4 + a2 * b5 + a4, // e
    a1 * b4 + a3 * b5 + a5, // f
  ]
}

const toRad = (deg: number) => (deg * Math.PI) / 180

function mTranslate(tx = 0, ty = 0): Mat2D {
  return [1, 0, 0, 1, tx, ty]
}
function mScale(sx = 1, sy = sx): Mat2D {
  return [sx, 0, 0, sy, 0, 0]
}
function mRotate(angleDeg = 0): Mat2D {
  const r = toRad(angleDeg)
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return [cos, sin, -sin, cos, 0, 0]
}
function mSkewX(angleDeg = 0): Mat2D {
  const t = Math.tan(toRad(angleDeg))
  return [1, 0, t, 1, 0, 0]
}
function mSkewY(angleDeg = 0): Mat2D {
  const t = Math.tan(toRad(angleDeg))
  return [1, t, 0, 1, 0, 0]
}

/** 解析 matrix(a b c d e f) */
function mFromMatrixArgs(args: number[]): Mat2D {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = args
  return [a, b, c, d, e, f]
}

/** 解析 transform 字符串为矩阵 */
export function parseTransformString(str?: string | null): Mat2D | undefined {
  if (!str) return undefined
  const re = /([a-zA-Z]+)\s*\(([^)]+)\)/g
  let m: RegExpExecArray | null
  let cur: Mat2D = I

  while ((m = re.exec(str))) {
    const name = m[1].trim()
    // 支持空格或逗号分隔
    const args = m[2]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(v => parseFloat(v))

    let t: Mat2D | undefined
    switch (name) {
      case 'matrix':
        t = mFromMatrixArgs(args)
        break
      case 'translate': {
        const [tx = 0, ty = 0] = args
        t = mTranslate(tx, ty)
        break
      }
      case 'scale': {
        const [sx = 1, sy = sx] = args
        t = mScale(sx, sy)
        break
      }
      case 'rotate': {
        // rotate(a) 或 rotate(a, cx, cy)
        const [a = 0, cx = 0, cy = 0] = args
        if (cx === 0 && cy === 0) {
          t = mRotate(a)
        } else {
          // T(cx,cy) * R(a) * T(-cx,-cy)
          t = matMul(matMul(mTranslate(cx, cy), mRotate(a)), mTranslate(-cx, -cy))
        }
        break
      }
      case 'skewX':
        t = mSkewX(args[0] || 0)
        break
      case 'skewY':
        t = mSkewY(args[0] || 0)
        break
      default:
        // 未知指令，忽略
        break
    }
    if (t) {
      // **右乘**：按出现顺序依次应用
      cur = matMul(cur, t)
    }
  }
  return cur
}

/* =========================================================
 * 渐变解析
 * =======================================================*/

/** 安全读取 spreadMethod，非法值回退 'pad' */
function readSpreadMethod(g: Element, base?: Element | null): SpreadMethod {
  const v = (g.getAttribute('spreadMethod') || base?.getAttribute('spreadMethod') || 'pad') as
    | SpreadMethod
    | string
  return v === 'pad' || v === 'reflect' || v === 'repeat' ? v : 'pad'
}

export function parseSvgGradients(root: Element): GradMap {
  const map: GradMap = {}
  const grads = root.querySelectorAll('linearGradient, radialGradient')

  grads.forEach(g => {
    const id = g.getAttribute('id') || ''
    if (!id) return

    // 处理 href 继承
    const base = inheritFromHref(g)

    // gradientUnits
    const units =
      (g.getAttribute('gradientUnits') as GradientUnit) ||
      (base?.getAttribute('gradientUnits') as GradientUnit) ||
      'objectBoundingBox'

    // gradientTransform：字符串 -> 矩阵
    const gtRaw = g.getAttribute('gradientTransform') ?? base?.getAttribute('gradientTransform')
    const gradientTransform = parseTransformString(gtRaw)

    // spreadMethod
    const spreadMethod = readSpreadMethod(g, base)

    if (g.tagName === 'linearGradient') {
      // 线性渐变端点（根据 units 选择解析策略）
      const x1 = readCoord(g, 'x1', base, 0, units)
      const y1 = readCoord(g, 'y1', base, 0, units)
      const x2 = readCoord(g, 'x2', base, 1, units)
      const y2 = readCoord(g, 'y2', base, 0, units)

      // 收集 stop，遵循：先继承 base，再叠加自身（后者顺序在后）
      const stops: Stop[] = []
      const baseStops = base?.querySelectorAll('stop') || ([] as any)
      baseStops && baseStops.forEach((s: Element) => stops.push(readStop(s)))
      g.querySelectorAll('stop').forEach(s => stops.push(readStop(s)))

      map[id] = {
        type: 'linear',
        x1,
        y1,
        x2,
        y2,
        stops,
        units,
        ...(gradientTransform ? { gradientTransform } : {}),
        ...(spreadMethod ? { spreadMethod } : {}),
      }
    } else {
      // 径向渐变
      const cx = readCoord(g, 'cx', base, 0.5, units)
      const cy = readCoord(g, 'cy', base, 0.5, units)
      const r = readCoord(g, 'r', base, 0.5, units)

      // 焦点 fx/fy 与半径 fr：未给出时按规范默认 fx=cx，fy=cy，fr=0
      // 这里分三步：优先取当前 -> 取基类 -> 回退默认
      const fxAttr = g.getAttribute('fx') ?? base?.getAttribute('fx')
      const fyAttr = g.getAttribute('fy') ?? base?.getAttribute('fy')
      const frAttr = g.getAttribute('fr') ?? base?.getAttribute('fr')

      const fx = fxAttr != null ? readCoord(g, 'fx', base, cx, units) : cx
      const fy = fyAttr != null ? readCoord(g, 'fy', base, cy, units) : cy
      const fr = frAttr != null ? readCoord(g, 'fr', base, 0, units) : 0

      const stops: Stop[] = []
      const baseStops = base?.querySelectorAll('stop') || ([] as any)
      baseStops && baseStops.forEach((s: Element) => stops.push(readStop(s)))
      g.querySelectorAll('stop').forEach(s => stops.push(readStop(s)))

      map[id] = {
        type: 'radial',
        cx,
        cy,
        r,
        fx,
        fy,
        fr,
        stops,
        units,
        ...(gradientTransform ? { gradientTransform } : {}),
        ...(spreadMethod ? { spreadMethod } : {}),
      }
    }
  })

  return map
}

/* =========================================================
 * 颜色/渐变解析（fill/stroke）：
 *   - 普通颜色字符串直接返回
 *   - 'none' -> null
 *   - 'url(#id)' -> 对应的 GradientStyle（从 GradMap 查）
 * =======================================================*/

export function resolveSvgPaint(
  raw: string | null | undefined,
  gradMap: GradMap
): string | GradientStyle | null | undefined {
  if (raw == null) return undefined
  const v = raw.trim()
  if (v === '' || v === 'none') return null

  // 匹配 url(#id)
  const m = v.match(/^url\(#([^)]+)\)\s*$/)
  if (!m) return v // 普通颜色（如 #RRGGBB / rgba(...) / currentColor 等）

  const id = m[1]
  return gradMap[id] // 可能 undefined（坏引用），调用方可据此告警
}
