import Konva from 'konva'

/* -----------------------------------------------------------------------------
 * 类型定义：与导出路径保持一致
 * ---------------------------------------------------------------------------*/

export type GradientUnit = 'objectBoundingBox' | 'userSpaceOnUse'

export type Stop = { offset: number; color: string; opacity?: number }

export type LinearGradientStyle = {
  type: 'linear'
  x1: number
  y1: number
  x2: number
  y2: number
  stops: Stop[]
  units?: GradientUnit // 默认 objectBoundingBox
}

export type RadialGradientStyle = {
  type: 'radial'
  cx: number
  cy: number
  r: number
  fx?: number
  fy?: number
  fr?: number // 焦点半径（0..1，objectBoundingBox 下相对 endRadius）
  stops: Stop[]
  units?: GradientUnit // 默认 objectBoundingBox
}

export type GradientStyle = LinearGradientStyle | RadialGradientStyle

export type ElementPaintStyle = {
  fill?: string | GradientStyle | null
  stroke?: string | GradientStyle | null
  strokeWidth?: number
  opacity?: number
}

/* -----------------------------------------------------------------------------
 * 自包围盒（本地几何；不含任何变换）
 * ---------------------------------------------------------------------------*/

function selfRect(node: Konva.Shape) {
  if ('getSelfRect' in node) {
    const r = (
      node as any as { getSelfRect(): { x: number; y: number; width: number; height: number } }
    ).getSelfRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  }
  if (node instanceof Konva.Rect) {
    return { x: 0, y: 0, w: node.width(), h: node.height() }
  }
  if (node instanceof Konva.Circle) {
    const R = node.radius()
    return { x: -R, y: -R, w: R * 2, h: R * 2 }
  }
  if (node instanceof Konva.Ellipse) {
    const rx = node.radiusX()
    const ry = node.radiusY()
    return { x: -rx, y: -ry, w: rx * 2, h: ry * 2 }
  }
  if (node instanceof Konva.Line) {
    const pts = node.points()
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i]
      const y = pts[i + 1]
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    if (!isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
  }
  return { x: 0, y: 0, w: 0, h: 0 }
}

/* -----------------------------------------------------------------------------
 * 工具：颜色解析/合并 alpha、坐标映射、clamp
 * ---------------------------------------------------------------------------*/

function clamp01(n: number) {
  return n < 0 ? 0 : n > 1 ? 1 : n
}

function parseCssColor(color: string): { r: number; g: number; b: number; a?: number } | null {
  const s = color.trim()

  // rgba() / rgb()
  const m1 = s.match(/^rgba?\(([^)]+)\)$/i)
  if (m1) {
    const parts = m1[1].split(',').map(x => x.trim())
    const r = parseFloat(parts[0] ?? '0')
    const g = parseFloat(parts[1] ?? '0')
    const b = parseFloat(parts[2] ?? '0')
    const a = parts.length >= 4 ? parseFloat(parts[3] as string) : undefined
    if ([r, g, b].every(Number.isFinite) && (a === undefined || Number.isFinite(a))) {
      return { r, g, b, a }
    }
    return null
  }

  // #RGB / #RGBA / #RRGGBB / #RRGGBBAA
  const m2 = s.match(/^#([0-9a-f]{3,8})$/i)
  if (m2) {
    const hex = m2[1]
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16)
      const g = parseInt(hex[1] + hex[1], 16)
      const b = parseInt(hex[2] + hex[2], 16)
      return { r, g, b }
    }
    if (hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16)
      const g = parseInt(hex[1] + hex[1], 16)
      const b = parseInt(hex[2] + hex[2], 16)
      const a = parseInt(hex[3] + hex[3], 16) / 255
      return { r, g, b, a }
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16)
      const g = parseInt(hex.slice(2, 4), 16)
      const b = parseInt(hex.slice(4, 6), 16)
      return { r, g, b }
    }
    if (hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16)
      const g = parseInt(hex.slice(2, 4), 16)
      const b = parseInt(hex.slice(4, 6), 16)
      const a = parseInt(hex.slice(6, 8), 16) / 255
      return { r, g, b, a }
    }
  }

  // 其它命名色（如 'red'）或 HSL 等：不解析，返回 null
  return null
}

/** 合并外部 opacity 到颜色；若无法解析颜色则回退原色（丢失 stop-opacity） */
function mergeOpacityToColor(color: string, opacity: number): string {
  const c = parseCssColor(color)
  if (!c) return color
  const a0 = c.a == null ? 1 : c.a
  const a = clamp01(a0 * opacity)
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${+a.toFixed(4)})`
}

function toColorStops(stops: Stop[]): (number | string)[] {
  const list: (number | string)[] = []
  for (const s of stops) {
    const off = clamp01(s.offset ?? 0)
    const col = s.opacity != null ? mergeOpacityToColor(s.color, s.opacity) : s.color
    list.push(off, col)
  }
  return list
}

// 把 objectBoundingBox 的 (0..1) 映射到本地 px
function obbToPx(r: { x: number; y: number; w: number; h: number }, x01: number, y01: number) {
  return { x: r.x + (r.w || 0) * x01, y: r.y + (r.h || 0) * y01 }
}
function lengthObbToPx(r: { w: number; h: number }, len01: number) {
  const base = Math.max(r.w, r.h) || 1
  return base * len01
}

/* -----------------------------------------------------------------------------
 * 梯度清理：防止从渐变切回纯色时残留
 * ---------------------------------------------------------------------------*/

export function clearFillGradient(n?: Konva.Shape | null) {
  if (!n) return
  ;(n as any).fillLinearGradientColorStops?.(null)
  ;(n as any).fillRadialGradientColorStops?.(null)
}

export function clearStrokeGradient(n?: Konva.Shape | null) {
  if (!n) return
  ;(n as any).strokeLinearGradientColorStops?.(null)
  ;(n as any).strokeRadialGradientColorStops?.(null)
}

/* -----------------------------------------------------------------------------
 * 应用渐变到 Konva.Shape（fill / stroke）
 * ---------------------------------------------------------------------------*/

function applyGradientFill(n: Konva.Shape, g: GradientStyle) {
  const r = selfRect(n)
  clearFillGradient(n)

  if (g.type === 'linear') {
    const stops = toColorStops(g.stops)
    if (g.units === 'userSpaceOnUse') {
      ;(n as any).fillLinearGradientStartPoint?.({ x: g.x1, y: g.y1 })
      ;(n as any).fillLinearGradientEndPoint?.({ x: g.x2, y: g.y2 })
    } else {
      const p1 = obbToPx(r, g.x1, g.y1)
      const p2 = obbToPx(r, g.x2, g.y2)
      ;(n as any).fillLinearGradientStartPoint?.(p1)
      ;(n as any).fillLinearGradientEndPoint?.(p2)
    }
    ;(n as any).fillLinearGradientColorStops?.(stops)
  } else {
    const stops = toColorStops(g.stops)
    if (g.units === 'userSpaceOnUse') {
      const fp = { x: g.fx ?? g.cx, y: g.fy ?? g.cy }
      ;(n as any).fillRadialGradientStartPoint?.(fp)
      ;(n as any).fillRadialGradientEndPoint?.({ x: g.cx, y: g.cy })
      ;(n as any).fillRadialGradientStartRadius?.((g.fr ?? 0) * g.r || 0)
      ;(n as any).fillRadialGradientEndRadius?.(g.r)
    } else {
      const fp = obbToPx(r, g.fx ?? g.cx, g.fy ?? g.cy)
      const cp = obbToPx(r, g.cx, g.cy)
      const er = lengthObbToPx(r, g.r)
      const sr = er * (g.fr ?? 0)
      ;(n as any).fillRadialGradientStartPoint?.(fp)
      ;(n as any).fillRadialGradientEndPoint?.(cp)
      ;(n as any).fillRadialGradientStartRadius?.(sr)
      ;(n as any).fillRadialGradientEndRadius?.(er)
    }
    ;(n as any).fillRadialGradientColorStops?.(stops)
  }

  // 避免 fill 纯色覆盖梯度
  n.fillEnabled(true)
  ;(n as any).fill(null)
}

function applyGradientStroke(n: Konva.Shape, g: GradientStyle) {
  const r = selfRect(n)
  clearStrokeGradient(n)

  if (g.type === 'linear') {
    const stops = toColorStops(g.stops)
    if (g.units === 'userSpaceOnUse') {
      ;(n as any).strokeLinearGradientStartPoint?.({ x: g.x1, y: g.y1 })
      ;(n as any).strokeLinearGradientEndPoint?.({ x: g.x2, y: g.y2 })
    } else {
      const p1 = obbToPx(r, g.x1, g.y1)
      const p2 = obbToPx(r, g.x2, g.y2)
      ;(n as any).strokeLinearGradientStartPoint?.(p1)
      ;(n as any).strokeLinearGradientEndPoint?.(p2)
    }
    ;(n as any).strokeLinearGradientColorStops?.(stops)
  } else {
    const stops = toColorStops(g.stops)
    if (g.units === 'userSpaceOnUse') {
      const fp = { x: g.fx ?? g.cx, y: g.fy ?? g.cy }
      ;(n as any).strokeRadialGradientStartPoint?.(fp)
      ;(n as any).strokeRadialGradientEndPoint?.({ x: g.cx, y: g.cy })
      ;(n as any).strokeRadialGradientStartRadius?.((g.fr ?? 0) * g.r || 0)
      ;(n as any).strokeRadialGradientEndRadius?.(g.r)
    } else {
      const fp = obbToPx(r, g.fx ?? g.cx, g.fy ?? g.cy)
      const cp = obbToPx(r, g.cx, g.cy)
      const er = lengthObbToPx(r, g.r)
      const sr = er * (g.fr ?? 0)
      ;(n as any).strokeRadialGradientStartPoint?.(fp)
      ;(n as any).strokeRadialGradientEndPoint?.(cp)
      ;(n as any).strokeRadialGradientStartRadius?.(sr)
      ;(n as any).strokeRadialGradientEndRadius?.(er)
    }
    ;(n as any).strokeRadialGradientColorStops?.(stops)
  }

  n.strokeEnabled(true)
  ;(n as any).stroke(null)
}

/* -----------------------------------------------------------------------------
 * 对外：把样式应用到 Konva.Shape
 *  - 若 style.fill/ stroke 为对象：设置梯度并清理纯色
 *  - 若为字符串或 null：清理梯度并设置纯色/清空
 *  - 若为 undefined：保持现状（不动该通道）
 * ---------------------------------------------------------------------------*/

export function applyPaintToKonva(node: Konva.Shape, style?: ElementPaintStyle): void {
  if (!node || !(node instanceof Konva.Shape)) {
    console.warn('[applyPaintToKonva] invalid node:', node)
    return
  }
  if (!style) return

  // ---- fill ----
  if (typeof style.fill === 'object' && style.fill && 'type' in style.fill) {
    applyGradientFill(node, style.fill as GradientStyle)
  } else if (style.fill !== undefined) {
    // 明确设置为纯色或 null
    clearFillGradient(node)
    ;(node as any).fill(style.fill as any) // string | null
    if (style.fill == null) node.fillEnabled(false)
    else node.fillEnabled(true)
  }
  // 未提供 fill（undefined）则保持现状

  // ---- stroke ----
  if (typeof style.stroke === 'object' && style.stroke && 'type' in style.stroke) {
    applyGradientStroke(node, style.stroke as GradientStyle)
  } else if (style.stroke !== undefined) {
    clearStrokeGradient(node)
    ;(node as any).stroke(style.stroke as any) // string | null
    if (style.stroke == null) node.strokeEnabled(false)
    else node.strokeEnabled(true)
  }

  if (style.strokeWidth !== undefined) node.strokeWidth(style.strokeWidth)
  if (style.opacity !== undefined) node.opacity(style.opacity)
}

/* -----------------------------------------------------------------------------
 * 可选导出：工具函数（若外部需要用到）
 * ---------------------------------------------------------------------------*/
export const __internal = {
  parseCssColor,
  mergeOpacityToColor,
  toColorStops,
  selfRect,
  obbToPx,
  lengthObbToPx,
}
