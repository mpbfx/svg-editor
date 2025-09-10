/**
 * Convert SVG path data (d) to PenTool editing model.
 * - Outputs subpaths as CompletedPath[] (points + closed flag)
 * - Supports commands: M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, Z/z
 * - Arcs (A/a) are converted to one or more cubic Bezier segments preserving geometry
 *
 * Note on Pen model:
 * - Each anchor is a PathPoint. For cubic segments, the previous point holds cp2 (outgoing),
 *   and the current point holds cp1 (incoming). generateSVGPathFromPoints uses prev.cp2 and curr.cp1.
 */

import { generatePointId } from './pen-path'

import type { CompletedPath, PathPoint } from './types'

/**
 * Convert a single SVG elliptical arc command to one or more cubic Bezier segments.
 * Implementation adapted from SVG spec (F.6.5) and common a2c algorithms.
 */
function arcToCubicCurves(
  x0: number,
  y0: number,
  rx: number,
  ry: number,
  xAxisRotation: number,
  largeArcFlag: boolean,
  sweepFlag: boolean,
  x1: number,
  y1: number
): Array<{ x1: number; y1: number; x2: number; y2: number; x: number; y: number }> {
  // Handle degenerate cases
  if (x0 === x1 && y0 === y1) return []
  rx = Math.abs(rx)
  ry = Math.abs(ry)
  if (rx === 0 || ry === 0) return []

  // Convert rotation to radians and normalize
  const phi = (xAxisRotation * Math.PI) / 180
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)

  // Step 1: Compute (x1', y1')
  const dx2 = (x0 - x1) / 2
  const dy2 = (y0 - y1) / 2
  const xPrime = cosPhi * dx2 + sinPhi * dy2
  const yPrime = -sinPhi * dx2 + cosPhi * dy2

  // Ensure radii are large enough
  let rxSq = rx * rx
  let rySq = ry * ry
  const xPrimeSq = xPrime * xPrime
  const yPrimeSq = yPrime * yPrime

  // Correct radii if necessary
  const radiiCheck = xPrimeSq / rxSq + yPrimeSq / rySq
  if (radiiCheck > 1) {
    const scale = Math.sqrt(radiiCheck)
    rx *= scale
    ry *= scale
    rxSq = rx * rx
    rySq = ry * ry
  }

  // Step 2: Compute (cx', cy')
  const sign = largeArcFlag === sweepFlag ? -1 : 1
  const sq = Math.max(
    0,
    (rxSq * rySq - rxSq * yPrimeSq - rySq * xPrimeSq) / (rxSq * yPrimeSq + rySq * xPrimeSq)
  )
  const coef = sign * Math.sqrt(sq)
  const cxPrime = (coef * (rx * yPrime)) / ry
  const cyPrime = (coef * -(ry * xPrime)) / rx

  // Step 3: Compute (cx, cy)
  const cx = cosPhi * cxPrime - sinPhi * cyPrime + (x0 + x1) / 2
  const cy = sinPhi * cxPrime + cosPhi * cyPrime + (y0 + y1) / 2

  // Step 4: Compute start and end angles
  const vectorU = { x: (xPrime - cxPrime) / rx, y: (yPrime - cyPrime) / ry }
  const vectorV = { x: (-xPrime - cxPrime) / rx, y: (-yPrime - cyPrime) / ry }

  function angle(u: { x: number; y: number }, v: { x: number; y: number }) {
    const dot = u.x * v.x + u.y * v.y
    const len = Math.sqrt(u.x * u.x + u.y * u.y) * Math.sqrt(v.x * v.x + v.y * v.y)
    let ang = Math.acos(Math.min(Math.max(dot / len, -1), 1))
    if (u.x * v.y - u.y * v.x < 0) ang = -ang
    return ang
  }

  const theta1 = angle({ x: 1, y: 0 }, vectorU)
  let deltaTheta = angle(vectorU, vectorV)
  if (!sweepFlag && deltaTheta > 0) deltaTheta -= 2 * Math.PI
  if (sweepFlag && deltaTheta < 0) deltaTheta += 2 * Math.PI

  // Split into segments of <= 90 degrees
  const segments = Math.ceil(Math.abs(deltaTheta) / (Math.PI / 2))
  const delta = deltaTheta / segments

  const result: Array<{ x1: number; y1: number; x2: number; y2: number; x: number; y: number }> = []

  for (let s = 0; s < segments; s++) {
    const th0 = theta1 + s * delta
    const th1 = th0 + delta
    // Approximate arc segment with cubic Bezier
    // Formula from: https://www.w3.org/TR/SVG/implnote.html#ArcConversionEndpointToCenter
    const t = (4 / 3) * Math.tan((th1 - th0) / 4)

    const x1u = Math.cos(th0)
    const y1u = Math.sin(th0)
    const x2u = Math.cos(th1)
    const y2u = Math.sin(th1)

    const e1x = rx * (x1u - t * y1u)
    const e1y = ry * (y1u + t * x1u)
    const e2x = rx * (x2u + t * y2u)
    const e2y = ry * (y2u - t * x2u)

    const p2x = rx * x2u
    const p2y = ry * y2u

    // Rotate back by phi and translate by center
    const cp1x = cosPhi * e1x - sinPhi * e1y + cx
    const cp1y = sinPhi * e1x + cosPhi * e1y + cy
    const cp2x = cosPhi * e2x - sinPhi * e2y + cx
    const cp2y = sinPhi * e2x + cosPhi * e2y + cy
    const p2absx = cosPhi * p2x - sinPhi * p2y + cx
    const p2absy = sinPhi * p2x + cosPhi * p2y + cy

    result.push({ x1: cp1x, y1: cp1y, x2: cp2x, y2: cp2y, x: p2absx, y: p2absy })
  }

  return result
}

interface ParseState {
  x: number
  y: number
  subpaths: Array<{ points: PathPoint[]; closed: boolean }>
  currentPoints: PathPoint[] | null
  // For smooth commands
  lastCubicCp2: { x: number; y: number } | null
  lastQuadCp: { x: number; y: number } | null
  startX: number
  startY: number
}

function createAnchor(x: number, y: number, type: 'M' | 'L' | 'C'): PathPoint {
  return { x, y, type, id: generatePointId() }
}

function reflect(point: { x: number; y: number } | null, around: { x: number; y: number }) {
  if (!point) return { x: around.x, y: around.y }
  return { x: around.x * 2 - point.x, y: around.y * 2 - point.y }
}

function ensureCurrentSubpath(state: ParseState) {
  if (!state.currentPoints) state.currentPoints = []
}

function pushSubpathIfAny(state: ParseState) {
  if (state.currentPoints && state.currentPoints.length > 0) {
    state.subpaths.push({ points: state.currentPoints, closed: false })
    state.currentPoints = null
  }
}

function addMoveTo(state: ParseState, x: number, y: number) {
  // Starting a new subpath closes previous one implicitly (open)
  pushSubpathIfAny(state)
  state.currentPoints = []
  const m = createAnchor(x, y, 'M')
  state.currentPoints.push(m)
  state.x = x
  state.y = y
  state.startX = x
  state.startY = y
  state.lastCubicCp2 = null
  state.lastQuadCp = null
}

function addLineTo(state: ParseState, x: number, y: number) {
  ensureCurrentSubpath(state)
  const l = createAnchor(x, y, 'L')
  state.currentPoints!.push(l)
  state.x = x
  state.y = y
  state.lastCubicCp2 = null
  state.lastQuadCp = null
}

function addCubicTo(
  state: ParseState,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x: number,
  y: number
) {
  ensureCurrentSubpath(state)
  const pts = state.currentPoints!
  // Set cp2 on previous point
  if (pts.length > 0) {
    const prev = pts[pts.length - 1]
    prev.cp2 = { x: x1, y: y1 }
  }
  // Create current point with cp1
  const c = createAnchor(x, y, 'C')
  c.cp1 = { x: x2, y: y2 }
  pts.push(c)
  state.x = x
  state.y = y
  state.lastCubicCp2 = { x: x2, y: y2 }
  state.lastQuadCp = null
}

function addQuadraticAsCubic(state: ParseState, qx: number, qy: number, x: number, y: number) {
  // Convert quadratic Q(P0, Q1, P2) to cubic C(P0, C1, C2, P2):
  // C1 = P0 + 2/3*(Q1 - P0), C2 = P2 + 2/3*(Q1 - P2)
  const p0 = { x: state.x, y: state.y }
  const c1 = { x: p0.x + (2 / 3) * (qx - p0.x), y: p0.y + (2 / 3) * (qy - p0.y) }
  const c2 = { x: x + (2 / 3) * (qx - x), y: y + (2 / 3) * (qy - y) }
  addCubicTo(state, c1.x, c1.y, c2.x, c2.y, x, y)
  state.lastQuadCp = { x: qx, y: qy }
}

function closeSubpath(state: ParseState) {
  if (!state.currentPoints || state.currentPoints.length === 0) return
  // Mark current subpath closed and finalize it
  state.subpaths.push({ points: state.currentPoints, closed: true })
  state.currentPoints = null
  state.lastCubicCp2 = null
  state.lastQuadCp = null
  // Current pen position becomes start of (potential) next subpath per spec
  state.x = state.startX
  state.y = state.startY
}

function toNumbers(params: string): number[] {
  if (!params) return []
  // Robust SVG number tokenizer: supports no-separator negatives and exponents
  const re = /[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g
  const matches = params.match(re)
  if (!matches) return []
  const nums: number[] = []
  for (const m of matches) {
    const v = Number(m)
    if (Number.isFinite(v)) nums.push(v)
  }
  return nums
}

function parseCommands(d: string): Array<{ cmd: string; nums: number[] }> {
  const list: Array<{ cmd: string; nums: number[] }> = []
  const regex = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g
  let m: RegExpExecArray | null
  while ((m = regex.exec(d)) !== null) {
    const cmd = m[1]
    const nums = toNumbers(m[2] || '')
    list.push({ cmd, nums })
  }
  return list
}

export function convertPathDataToPenModel(d: string): CompletedPath[] {
  const commands = parseCommands(d)
  const state: ParseState = {
    x: 0,
    y: 0,
    subpaths: [],
    currentPoints: null,
    lastCubicCp2: null,
    lastQuadCp: null,
    startX: 0,
    startY: 0,
  }

  for (const { cmd, nums } of commands) {
    const isRel = cmd === cmd.toLowerCase()
    const c = cmd.toUpperCase()
    let i = 0

    switch (c) {
      case 'M': {
        while (i + 1 < nums.length) {
          let x = nums[i++]
          let y = nums[i++]
          if (isRel) {
            x += state.x
            y += state.y
          }
          if (!state.currentPoints) {
            addMoveTo(state, x, y)
          } else {
            // Per spec, multiple pairs after M are treated as L
            addLineTo(state, x, y)
          }
        }
        break
      }

      case 'L': {
        while (i + 1 < nums.length) {
          let x = nums[i++]
          let y = nums[i++]
          if (isRel) {
            x += state.x
            y += state.y
          }
          addLineTo(state, x, y)
        }
        break
      }

      case 'H': {
        while (i < nums.length) {
          let x = nums[i++]
          if (isRel) x += state.x
          addLineTo(state, x, state.y)
        }
        break
      }

      case 'V': {
        while (i < nums.length) {
          let y = nums[i++]
          if (isRel) y += state.y
          addLineTo(state, state.x, y)
        }
        break
      }

      case 'C': {
        while (i + 5 < nums.length) {
          let x1 = nums[i++]
          let y1 = nums[i++]
          let x2 = nums[i++]
          let y2 = nums[i++]
          let x = nums[i++]
          let y = nums[i++]
          if (isRel) {
            x1 += state.x
            y1 += state.y
            x2 += state.x
            y2 += state.y
            x += state.x
            y += state.y
          }
          addCubicTo(state, x1, y1, x2, y2, x, y)
        }
        break
      }

      case 'S': {
        while (i + 3 < nums.length) {
          // First control point is reflection of previous cubic cp2
          const refl = reflect(state.lastCubicCp2, { x: state.x, y: state.y })
          let x2 = nums[i++]
          let y2 = nums[i++]
          let x = nums[i++]
          let y = nums[i++]
          if (isRel) {
            x2 += state.x
            y2 += state.y
            x += state.x
            y += state.y
          }
          addCubicTo(state, refl.x, refl.y, x2, y2, x, y)
        }
        break
      }

      case 'Q': {
        while (i + 3 < nums.length) {
          let qx = nums[i++]
          let qy = nums[i++]
          let x = nums[i++]
          let y = nums[i++]
          if (isRel) {
            qx += state.x
            qy += state.y
            x += state.x
            y += state.y
          }
          addQuadraticAsCubic(state, qx, qy, x, y)
        }
        break
      }

      case 'T': {
        while (i + 1 < nums.length) {
          // Control point is reflection of last Q control point
          const q1 = reflect(state.lastQuadCp, { x: state.x, y: state.y })
          let x = nums[i++]
          let y = nums[i++]
          if (isRel) {
            x += state.x
            y += state.y
          }
          addQuadraticAsCubic(state, q1.x, q1.y, x, y)
        }
        break
      }

      case 'A': {
        // Convert elliptical arc(s) to cubic Bezier segment(s)
        while (i + 6 < nums.length) {
          const rx = nums[i++]
          const ry = nums[i++]
          const xAxisRotation = nums[i++]
          const largeArc = nums[i++]
          const sweep = nums[i++]
          let x = nums[i++]
          let y = nums[i++]
          if (isRel) {
            x += state.x
            y += state.y
          }

          const segments = arcToCubicCurves(
            state.x,
            state.y,
            rx,
            ry,
            xAxisRotation,
            !!largeArc,
            !!sweep,
            x,
            y
          )
          if (!segments || segments.length === 0) {
            // Fallback to line if arc is degenerate
            addLineTo(state, x, y)
          } else {
            for (const seg of segments) {
              addCubicTo(state, seg.x1, seg.y1, seg.x2, seg.y2, seg.x, seg.y)
            }
          }
        }
        break
      }

      case 'Z': {
        closeSubpath(state)
        break
      }
    }
  }

  // Flush open subpath
  pushSubpathIfAny(state)

  // Normalize: ensure each subpath starts with 'M'
  const completed: CompletedPath[] = state.subpaths.map(sp => ({
    points: normalizeSubpath(sp.points),
    closed: sp.closed,
  }))

  return completed
}

function normalizeSubpath(points: PathPoint[]): PathPoint[] {
  if (points.length === 0) return points
  // First must be 'M'
  if (points[0].type !== 'M') {
    const first = points[0]
    const m: PathPoint = { ...first, type: 'M' }
    return [m, ...points.slice(1)]
  }
  return points
}
