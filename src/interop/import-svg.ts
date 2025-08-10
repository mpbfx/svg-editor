import type { ElementData, Transform } from '@/store'
import type { Shape, ParseOptions } from '@/utils/svg-parser/types'

import { executeWithHistory, addElement } from '@/store'
import { parseSVGString } from '@/utils/svg-parser'

// 1) Shape.type -> ElementData.type
function mapType(t: Shape['type']): ElementData['type'] | null {
  if (t === 'rect') return 'rectangle'
  if (t === 'circle') return 'circle'
  if (t === 'line') return 'line'
  if (t === 'path') return 'path'
  return null // 其他类型（如尚未支持）暂不导入
}

// 2) 解析 transform（支持 translate/scale/rotate/matrix）
function parseTransformString(s?: string): Transform {
  const out: Transform = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }
  if (!s || !s.trim()) return out

  // matrix(a b c d e f)
  s.replace(
    /matrix\(\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\)/g,
    (_m, A, B, C, D, E, F) => {
      const a = +A,
        b = +B,
        c = +C,
        d = +D,
        e = +E,
        f = +F
      const scaleX = Math.hypot(a, b) || 1
      const rotation = (Math.atan2(b, a) * 180) / Math.PI
      const det = a * d - b * c
      const scaleY = det / scaleX || 1
      out.x += e
      out.y += f
      out.scaleX *= scaleX
      out.scaleY *= scaleY
      out.rotation += rotation
      return ''
    }
  )

  // translate(tx, ty?)
  s.replace(/translate\(\s*([-\d.]+)(?:[ ,]\s*([-\d.]+))?\s*\)/g, (_m, TX, TY) => {
    out.x += +TX
    out.y += +(TY ?? 0)
    return ''
  })

  // scale(sx, sy?)
  s.replace(/scale\(\s*([-\d.]+)(?:[ ,]\s*([-\d.]+))?\s*\)/g, (_m, SX, SY) => {
    const sx = +SX,
      sy = +(SY ?? SX)
    out.scaleX *= sx
    out.scaleY *= sy
    return ''
  })

  // rotate(angle[, cx, cy]) —— 这里忽略旋转中心（如需高保真，可后续补偿）
  s.replace(/rotate\(\s*([-\d.]+)(?:[ ,]\s*([-\d.]+)\s*,?\s*([-\d.]+))?\s*\)/g, (_m, A) => {
    out.rotation += +A
    return ''
  })

  return out
}

// 3) Shape -> ElementData（对齐 ElementData 结构）
function shapeToElement(shape: Shape, layerId: string): ElementData | null {
  const type = mapType(shape.type)
  if (!type) return null
  const a = shape.attrs || {}

  // transform
  const t = parseTransformString(typeof a.transform === 'string' ? a.transform : undefined)
  const transform: Transform = {
    x: (typeof a.x === 'number' ? a.x : Number(a.x)) + t.x || 0,
    y: (typeof a.y === 'number' ? a.y : Number(a.y)) + t.y || 0,
    rotation: t.rotation,
    scaleX: t.scaleX,
    scaleY: t.scaleY,
  }

  // style（只允许标量）
  const toPrimitive = (v: unknown) =>
    typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : undefined

  const style: ElementData['style'] = {}
  const fill = toPrimitive(a.fill)
  if (fill !== undefined) style.fill = fill
  const stroke = toPrimitive(a.stroke)
  if (stroke !== undefined) style.stroke = stroke
  const sw = toPrimitive(a.strokeWidth)
  if (sw !== undefined) style.strokeWidth = sw
  const op = toPrimitive(a.opacity)
  if (op !== undefined) style.opacity = op

  // attrs（允许数组）
  let attrs: ElementData['attrs'] = {}
  if (type === 'rectangle') {
    const rx = Number.isFinite(+a.rx!) ? +a.rx! : undefined
    const ry = Number.isFinite(+a.ry!) ? +a.ry! : undefined
    attrs = {
      width: +a.width! || 0,
      height: +a.height! || 0,
      ...(rx != null ? { rx } : {}),
      ...(ry != null ? { ry } : {}),
    }
  } else if (type === 'circle') {
    attrs = { radius: +a.radius! || 0 }
  } else if (type === 'line') {
    attrs = { points: Array.isArray(a.points) ? a.points : [] }
  } else if (type === 'path') {
    attrs = { d: typeof a.d === 'string' ? a.d : '' }
  }

  return {
    id: shape.id,
    type,
    name: shape.id,
    attrs,
    style,
    transform,
    layerId,
    visible: true,
    locked: false,
    metadata: {},
  }
}

// 4) 入口：导入 SVG 文本到 Store（一次历史记录）
export function importSVGTextIntoStore(
  svgText: string,
  parserOpts: ParseOptions = {
    keepTransform: true,
    normalizeToPath: false,
    acceptInvisible: false,
  },
  layerId = 'default-layer'
) {
  const { shapes, warnings, meta } = parseSVGString(svgText, parserOpts)

  executeWithHistory('导入 SVG', () => {
    shapes.forEach(s => {
      const el = shapeToElement(s, layerId)
      if (el) addElement(el)
    })
  })

  return { count: shapes.length, meta, warnings }
}
