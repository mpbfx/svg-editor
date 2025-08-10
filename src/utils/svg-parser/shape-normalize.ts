export interface PathAnchor {
  x: number
  y: number
}

export interface PathConvertResult {
  d: string
  anchor: PathAnchor
  extra: Record<string, unknown>
}

export function toPathDIfNeeded(el: Element, tag: string, normalize?: boolean): PathConvertResult {
  if (tag === 'path') {
    return { d: el.getAttribute('d') || '', anchor: { x: 0, y: 0 }, extra: {} }
  }

  // ========= 非归一化：保持原语义，不为非 path 形状生成 d =========
  if (!normalize) {
    switch (tag) {
      case 'rect': {
        const x = num(el.getAttribute('x')) || 0
        const y = num(el.getAttribute('y')) || 0
        const w = num(el.getAttribute('width')) || 0
        const h = num(el.getAttribute('height')) || 0
        return {
          d: '', // 非归一化：不要给 rect 生成 d
          anchor: { x, y },
          extra: { width: w, height: h },
        }
      }
      case 'circle': {
        const cx = num(el.getAttribute('cx')) || 0
        const cy = num(el.getAttribute('cy')) || 0
        const r = num(el.getAttribute('r')) || 0
        return {
          d: '', // 非归一化：不要给 circle 生成 d
          anchor: { x: cx, y: cy },
          extra: { radius: r },
        }
      }
      case 'ellipse': {
        const cx = num(el.getAttribute('cx')) || 0
        const cy = num(el.getAttribute('cy')) || 0
        const rx = num(el.getAttribute('rx')) || 0
        const ry = num(el.getAttribute('ry')) || 0
        return {
          d: '', // 非归一化：不要给 ellipse 生成 d
          anchor: { x: cx, y: cy },
          extra: { rx, ry },
        }
      }
      case 'line': {
        const x1 = num(el.getAttribute('x1')) || 0
        const y1 = num(el.getAttribute('y1')) || 0
        const x2 = num(el.getAttribute('x2')) || 0
        const y2 = num(el.getAttribute('y2')) || 0
        return {
          d: '', // 非归一化：不要给 line 生成 d
          anchor: { x: x1, y: y1 },
          extra: { x2, y2 },
        }
      }
      case 'polyline': {
        const pts = polyPointsToArray(el.getAttribute('points'))
        return {
          d: '', // 非归一化：polyline 只保留 points
          anchor: pts[0] ? { x: pts[0].x, y: pts[0].y } : { x: 0, y: 0 },
          extra: { points: pts.flatMap(p => [p.x, p.y]) },
        }
      }
      case 'polygon': {
        const pts = polyPointsToArray(el.getAttribute('points'))
        return {
          // 唯一例外：即使非归一化也转成闭合 path，维持“面”语义
          d: polylineToPathD(pts, true),
          anchor: pts[0] ? { x: pts[0].x, y: pts[0].y } : { x: 0, y: 0 },
          extra: {},
        }
      }
      default:
        // 其它标签统一走默认返回
        break
    }
  }

  // ========= 归一化：全部形状输出 path.d =========
  switch (tag) {
    case 'rect': {
      const x = num(el.getAttribute('x')) || 0
      const y = num(el.getAttribute('y')) || 0
      const w = num(el.getAttribute('width')) || 0
      const h = num(el.getAttribute('height')) || 0
      return {
        d: rectToPathD(x, y, w, h, num(el.getAttribute('rx')), num(el.getAttribute('ry'))),
        anchor: { x, y },
        extra: {},
      }
    }
    case 'circle': {
      const cx = num(el.getAttribute('cx')) || 0
      const cy = num(el.getAttribute('cy')) || 0
      const r = num(el.getAttribute('r')) || 0
      return {
        d: circleToPathD(cx, cy, r),
        anchor: { x: cx, y: cy },
        extra: {},
      }
    }
    case 'ellipse': {
      const cx = num(el.getAttribute('cx')) || 0
      const cy = num(el.getAttribute('cy')) || 0
      const rx = num(el.getAttribute('rx')) || 0
      const ry = num(el.getAttribute('ry')) || 0
      return {
        d: ellipseToPathD(cx, cy, rx, ry),
        anchor: { x: cx, y: cy },
        extra: {},
      }
    }
    case 'line': {
      const x1 = num(el.getAttribute('x1')) || 0
      const y1 = num(el.getAttribute('y1')) || 0
      const x2 = num(el.getAttribute('x2')) || 0
      const y2 = num(el.getAttribute('y2')) || 0
      return {
        d: lineToPathD(x1, y1, x2, y2),
        anchor: { x: x1, y: y1 },
        extra: {},
      }
    }
    case 'polyline':
    case 'polygon': {
      const pts = polyPointsToArray(el.getAttribute('points'))
      return {
        d: polylineToPathD(pts, tag === 'polygon'),
        anchor: pts[0] ? { x: pts[0].x, y: pts[0].y } : { x: 0, y: 0 },
        extra: {},
      }
    }
    default:
      break
  }

  // 未覆盖的标签：返回空路径
  return { d: '', anchor: { x: 0, y: 0 }, extra: {} }
}

/* ========================= Helpers ========================= */

function rectToPathD(x: number, y: number, w: number, h: number, rx?: number, ry?: number): string {
  // 简化：无圆角
  if (!rx && !ry) return `M${x},${y}h${w}v${h}h${-w}z`
  // 圆角（可按需润色）
  rx = rx || 0
  ry = ry || 0
  return `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${
    y + h - ry
  }A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${
    y + ry
  }A${rx},${ry} 0 0 1 ${x + rx},${y}Z`
}

function circleToPathD(cx: number, cy: number, r: number): string {
  if (!isFinite(r) || r <= 0) return ''
  const sx = cx - r
  const sy = cy
  // 两段 A 弧闭合：避免离散近似
  return `M${sx},${sy}A${r},${r} 0 1 0 ${cx + r},${cy}A${r},${r} 0 1 0 ${sx},${sy}Z`
}

function ellipseToPathD(cx: number, cy: number, rx: number, ry: number): string {
  if (!isFinite(rx) || !isFinite(ry) || rx <= 0 || ry <= 0) return ''
  const sx = cx - rx
  const sy = cy
  return `M${sx},${sy}A${rx},${ry} 0 1 0 ${cx + rx},${cy}A${rx},${ry} 0 1 0 ${sx},${sy}Z`
}

function lineToPathD(x1: number, y1: number, x2: number, y2: number): string {
  return `M${x1},${y1}L${x2},${y2}`
}

function polylineToPathD(pts: Array<{ x: number; y: number }>, close: boolean): string {
  if (!pts.length) return ''
  const head = `M${pts[0].x},${pts[0].y}`
  const rest = pts
    .slice(1)
    .map(p => `L${p.x},${p.y}`)
    .join('')
  return close ? `${head}${rest}Z` : `${head}${rest}`
}

function polyPointsToArray(raw: string | null): Array<{ x: number; y: number }> {
  if (!raw) return []
  const nums = raw
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter(n => !Number.isNaN(n))
  const out: Array<{ x: number; y: number }> = []
  for (let i = 0; i + 1 < nums.length; i += 2) out.push({ x: nums[i], y: nums[i + 1] })
  return out
}

function num(v: string | null): number | undefined {
  return v == null ? undefined : Number(v)
}
