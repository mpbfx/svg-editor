// 入口：把 SVG 文本解析为 Shape[] → 映射为 ElementData → 一次性写入 Store（带历史）
import type { ElementData, Transform } from '@/store/types'
import type { Matrix } from '@/utils/svg-parser/transform'
import type { Shape, ParseOptions } from '@/utils/svg-parser/types'

import { executeWithHistory, addElement } from '@/store'
import { parseSVGString } from '@/utils/svg-parser'
import { parseTransformToMatrix, decomposeMatrix } from '@/utils/svg-parser/transform'

// Shape.type → ElementData.type 映射
function mapType(t: Shape['type']): ElementData['type'] | null {
  if (t === 'rect') return 'rectangle'
  if (t === 'circle') return 'circle'
  if (t === 'line') return 'line'
  if (t === 'path') return 'path'
  if (t === 'text') return 'text'
  return null
}

// 把字符串/带 px 的值转 number；非法返回 undefined（不影响默认值兜底）
function toNum(v: unknown): number | undefined {
  if (v == null) return undefined
  const s = String(v).trim().replace(/px$/i, '')
  const n = Number(s)
  return Number.isFinite(n) ? n : undefined
}

// 解析 transform 属性 → 计算 2D 仿射矩阵 → 分解得到 (x, y, rotation, scale)
function buildTransformFromAttr(a: Record<string, unknown>): {
  transform: Transform
  matrix: Matrix | null
} {
  const raw = typeof a.transform === 'string' ? a.transform : ''
  if (!raw.trim()) {
    return { transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }, matrix: null }
  }
  const M = parseTransformToMatrix(raw)
  const { x, y, rotation, scaleX, scaleY } = decomposeMatrix(M)
  return { transform: { x, y, rotation, scaleX, scaleY }, matrix: M }
}

// 将解析层的 Shape → 渲染/状态层的 ElementData（统一收口）
function shapeToElement(shape: Shape, layerId: string): ElementData | null {
  const type = mapType(shape.type)
  if (!type) return null

  const a = shape.attrs ?? {}

  // 1) 位姿：把 transform 分解出的平移 + 几何锚点 (attrs.x/y) 合并进 transform.x/y
  const { transform: t0, matrix } = buildTransformFromAttr(a)
  const ax = toNum(a.x) ?? 0
  const ay = toNum(a.y) ?? 0
  const transform: Transform = {
    x: ax + t0.x,
    y: ay + t0.y,
    rotation: t0.rotation,
    scaleX: t0.scaleX,
    scaleY: t0.scaleY,
  }

  // 2) 样式：只保留标量，避免把数组/对象放进 style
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

  // 3) 图形几何/内容 attrs（注意：位置统一在 transform，不再重复 x/y）
  let attrs: ElementData['attrs'] = {}

  if (type === 'rectangle') {
    const rx = toNum(a.rx),
      ry = toNum(a.ry)
    attrs = {
      width: toNum(a.width) ?? 0,
      height: toNum(a.height) ?? 0,
      ...(rx != null ? { rx } : {}),
      ...(ry != null ? { ry } : {}),
    }
  } else if (type === 'circle') {
    attrs = { radius: toNum(a.radius) ?? 0 }
  } else if (type === 'line') {
    const ptsRaw = Array.isArray(a.points) ? a.points : []
    const pts = (ptsRaw as unknown[])
      .map(v => Number(v))
      .filter(n => Number.isFinite(n)) as number[]
    attrs = { points: pts }
  } else if (type === 'path') {
    attrs = { d: typeof a.d === 'string' ? a.d : '' }
  } else if (type === 'text') {
    const text = typeof a.text === 'string' ? a.text : ''
    const fontSize = toNum(a.fontSize) // number | undefined
    const fontFamily = typeof a.fontFamily === 'string' ? a.fontFamily : undefined
    const fontWeight = typeof a.fontWeight === 'string' ? a.fontWeight : undefined
    const textAnchor = a.textAnchor === 'middle' || a.textAnchor === 'end' ? a.textAnchor : 'start'

    attrs = {
      text,
      textAnchor, // 永远是 'start' | 'middle' | 'end'
      ...(fontSize != null ? { fontSize } : {}), // 只有定义了才写入
      ...(fontFamily != null ? { fontFamily } : {}),
      ...(fontWeight != null ? { fontWeight } : {}),
    }
  }

  // 4) metadata：放置 bbox / 椭圆半径 / 完整矩阵等“附加信息”
  const metadata: ElementData['metadata'] = {}

  // ellipse→path：把 rx/ry 保存在 metadata.ellipseR，供 bbox 计算与 UI 使用
  const src = a['__source' as keyof typeof a]
  if (shape.type === 'path' && typeof src === 'string' && src === 'ellipse') {
    const rx = toNum(a['__rx' as keyof typeof a])
    const ry = toNum(a['__ry' as keyof typeof a])
    if (rx != null && ry != null) {
      metadata.source = 'ellipse'
      metadata.ellipseR = { rx, ry }
    }
  }

  if (matrix) {
    metadata.matrix = matrix // 可选：若后续不用，可不存，减小状态体积
  }

  return {
    id: shape.id,
    type,
    name: shape.id, // 默认名：用 id 填充（UI 可二次重命名）
    attrs,
    style,
    transform,
    layerId,
    visible: true,
    locked: false,
    metadata,
  }
}

// 公开入口：批量导入（按一次历史记录打包）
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

  let imported = 0 //  实际导入计数（避免“解析数”与“落库数”不一致）
  executeWithHistory('导入 SVG', () => {
    for (const s of shapes) {
      const el = shapeToElement(s, layerId)
      if (el) {
        addElement(el)
        imported++
      }
    }
  })

  // 返回“实际导入数”，并附带忽略数量（方便 UI 提示：成功 X，忽略 Y）
  return { count: imported, ignored: shapes.length - imported, meta, warnings }
}
