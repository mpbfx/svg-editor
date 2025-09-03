// 入口：把 SVG 文本解析为 Shape[] → 映射为 ElementData → 一次性写入 Store（带历史）
import type { ElementData, Transform } from '@/store/types'
import type { Matrix } from '@/utils/svg-parser/transform'
import type { Shape, ParseOptions } from '@/utils/svg-parser/types'

import { convertPathDataToPenModel } from '@/components/toolbar/PenTool/Pen/path-import'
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
// ---------- 辅助类型 ----------
type AttrsMap = Record<string, unknown>

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

const toNum = (v: unknown): number | undefined => {
  if (isFiniteNumber(v)) return v
  if (typeof v === 'string') {
    const n = Number(v.trim().replace(/px$/i, ''))
    return Number.isFinite(n) ? n : undefined
  }
  return undefined
}

const toPrimitive = (v: unknown): string | number | boolean | undefined => {
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v
  return undefined
}

const getString = (a: AttrsMap, key: string): string | undefined => {
  const v = a[key]
  return typeof v === 'string' ? v : undefined
}

const getNumber = (a: AttrsMap, key: string): number | undefined => toNum(a[key])

// 解析 text-anchor，只允许 'start' | 'middle' | 'end'
const getTextAnchor = (a: AttrsMap, key: string): 'start' | 'middle' | 'end' => {
  const v = a[key]
  return v === 'middle' || v === 'end' ? v : 'start'
}

// points 解析：允许 number[] 或 字符串数字数组
const getPoints = (a: AttrsMap): number[] => {
  const raw = a.points
  if (!Array.isArray(raw)) return []
  const out: number[] = []
  for (const v of raw) {
    const n = toNum(v)
    if (n !== undefined) out.push(n)
  }
  return out
}

// ---------- 主函数：严格类型版 ----------
function shapeToElement(shape: Shape, layerId: string): ElementData | null {
  const type = mapType(shape.type)
  if (!type) return null

  const a: AttrsMap = shape.attrs ?? {}

  // 1) 位姿：把 transform 分解的平移与几何锚点合并
  const { transform: t0, matrix } = buildTransformFromAttr(a)

  // 基础几何锚点（rect/text 使用 x/y；circle 后面会改）
  let anchorX = getNumber(a, 'x') ?? 0
  let anchorY = getNumber(a, 'y') ?? 0

  // circle：cx,cy,r -> 左上角(cx-r, cy-r)
  if (type === 'circle') {
    const r = getNumber(a, 'radius') ?? getNumber(a, 'r') ?? 0
    const cx = getNumber(a, 'cx') ?? 0
    const cy = getNumber(a, 'cy') ?? 0
    if (cx || cy) {
      anchorX = cx - r
      anchorY = cy - r
    }
  }

  const transform: Transform = {
    x: anchorX + t0.x,
    y: anchorY + t0.y,
    rotation: t0.rotation,
    scaleX: t0.scaleX,
    scaleY: t0.scaleY,
  }

  // 2) 样式：同时兼容 strokeWidth 与 'stroke-width'
  const style: ElementData['style'] = {}
  const opacity = toPrimitive(a.opacity)
  if (typeof opacity === 'number') style.opacity = opacity

  // 3) 几何 attrs（位置统一在 transform，不重复写 x/y）
  let attrs: ElementData['attrs'] = {}

  switch (type) {
    case 'rectangle': {
      const rx = getNumber(a, 'rx')
      const ry = getNumber(a, 'ry')
      attrs = {
        width: getNumber(a, 'width') ?? 0,
        height: getNumber(a, 'height') ?? 0,
        ...(rx !== undefined ? { rx } : {}),
        ...(ry !== undefined ? { ry } : {}),
        fill: toPrimitive(a.fill), // fill 移动到 attrs
        stroke: toPrimitive(a.stroke), // stroke 移动到 attrs
        strokeWidth: toPrimitive(a.strokeWidth) ?? toPrimitive(a['stroke-width']),
      }
      break
    }
    case 'circle': {
      const radius = getNumber(a, 'radius') ?? getNumber(a, 'r') ?? 0
      attrs = { radius, fill: toPrimitive(a.fill), stroke: toPrimitive(a.stroke) }
      break
    }
    case 'line': {
      const pts = getPoints(a)
      if (pts.length === 0) {
        const x1 = getNumber(a, 'x1') ?? 0
        const y1 = getNumber(a, 'y1') ?? 0
        const x2 = getNumber(a, 'x2') ?? 0
        const y2 = getNumber(a, 'y2') ?? 0
        attrs = {
          points: [x1, y1, x2, y2],
          fill: toPrimitive(a.fill),
          stroke: toPrimitive(a.stroke),
        }
      } else {
        attrs = { points: pts, fill: toPrimitive(a.fill), stroke: toPrimitive(a.stroke) }
      }
      break
    }
    case 'path': {
      const d = getString(a, 'd') ?? ''
      attrs = { d, fill: toPrimitive(a.fill), stroke: toPrimitive(a.stroke) }
      break
    }
    case 'text': {
      const text = getString(a, 'text') ?? ''
      const fontSize = getNumber(a, 'fontSize')
      const fontFamily = getString(a, 'fontFamily')
      const fontWeight = getString(a, 'fontWeight')
      const textAnchor = getTextAnchor(a, 'textAnchor')
      attrs = {
        text,
        textAnchor,
        ...(fontSize !== undefined ? { fontSize } : {}),
        ...(fontFamily !== undefined ? { fontFamily } : {}),
        ...(fontWeight !== undefined ? { fontWeight } : {}),
        fill: toPrimitive(a.fill), // fill 移动到 attrs
        stroke: toPrimitive(a.stroke), // stroke 移动到 attrs
      }
      break
    }
  }

  // 4) metadata：放置 bbox / 椭圆半径 / 完整矩阵等“附加信息”
  const metadata: ElementData['metadata'] = {}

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
      if (!el) continue

      // Attach pen-edit metadata for path elements to enable editing on import
      if (el.type === 'path') {
        const d = String(el.attrs?.d ?? '')
        if (d.trim()) {
          try {
            const compound = convertPathDataToPenModel(d)
            if (compound.length > 1) {
              el.metadata = {
                ...(el.metadata || {}),
                penCompletedPaths: JSON.stringify(
                  compound.map(cp => ({ points: cp.points, closed: cp.closed }))
                ),
              }
            } else if (compound.length === 1) {
              const single = compound[0]
              el.metadata = {
                ...(el.metadata || {}),
                penPoints: JSON.stringify(single.points),
                penClosed: String(!!single.closed),
              }
            }
          } catch {
            // gracefully ignore parse failures
          }
        }
      }

      addElement(el)
      imported++
    }
  })

  // 返回“实际导入数”，并附带忽略数量（方便 UI 提示：成功 X，忽略 Y）
  return { count: imported, ignored: shapes.length - imported, meta, warnings }
}
