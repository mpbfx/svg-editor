// 入口：把 SVG 文本解析为 Shape[] → 映射为 ElementData → 一次性写入 Store（带历史）
import type { ElementData, Transform } from '@/store/types'
import type { Shape, ParseOptions } from '@/utils/svg-parser/types'

import { convertPathDataToPenModel } from '@/components/toolbar/PenTool/Pen/path-import'
import { executeWithHistory, addElement } from '@/store'
import { parseSVGString } from '@/utils/svg-parser'
import {
  parseTransformToMatrix,
  decomposeForKonva,
  normalizeReflection,
} from '@/utils/svg-parser/transform'

// ---------- 辅助 ----------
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

// 解析 transform，返回：1) 可用于 Konva 的 TRS ；2) 完整矩阵 6 项（用于精准推锚点）
function parseTransformAttrDetailed(a: AttrsMap): {
  trs: Transform
  mat: { a: number; b: number; c: number; d: number; e: number; f: number } | null
} {
  const raw = typeof a.transform === 'string' ? a.transform : ''
  if (!raw.trim()) {
    return {
      trs: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }, // 如有 skew 字段就补 0
      mat: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
    }
  }
  try {
    const M = parseTransformToMatrix(raw) as any
    // 允许 object / array 两种返回
    const a11 = Number.isFinite(M?.a) ? M.a : Array.isArray(M) ? M[0] : 1
    const a21 = Number.isFinite(M?.b) ? M.b : Array.isArray(M) ? M[1] : 0
    const a12 = Number.isFinite(M?.c) ? M.c : Array.isArray(M) ? M[2] : 0
    const a22 = Number.isFinite(M?.d) ? M.d : Array.isArray(M) ? M[3] : 1
    const tx = Number.isFinite(M?.e) ? M.e : Array.isArray(M) ? M[4] : 0
    const ty = Number.isFinite(M?.f) ? M.f : Array.isArray(M) ? M[5] : 0

    const decomposed = normalizeReflection(
      decomposeForKonva({ a: a11, b: a21, c: a12, d: a22, e: tx, f: ty })
    )
    const { x, y, rotation, scaleX, scaleY, skewX, skewY } = decomposed

    return {
      trs: { x, y, rotation, scaleX, scaleY /* skewX, skewY */ } as Transform,
      mat: { a: a11, b: a21, c: a12, d: a22, e: tx, f: ty },
    }
  } catch {
    return {
      trs: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 },
      mat: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
    }
  }
}

// 用完整矩阵的线性部分精确“推”锚点，得到新的平移
function applyAnchorWithFullMatrix(
  mat: { a: number; b: number; c: number; d: number; e: number; f: number },
  ax = 0,
  ay = 0
): { x: number; y: number } {
  if (!Number.isFinite(ax)) ax = 0
  if (!Number.isFinite(ay)) ay = 0
  const dx = mat.a * ax + mat.c * ay
  const dy = mat.b * ax + mat.d * ay
  return { x: mat.e + dx, y: mat.f + dy }
}

// ---------- 主函数：把解析层 Shape → 渲染/状态层 ElementData ----------
//
// 前提：parseSVGString 使用 normalizeToPath:true，所有几何都已是 path，且 attrs 提供：
//   - d: 已归一化的路径数据（局部坐标，以锚点为原点）
//   - x/y: 锚点（例如 rect 的 (x,y)、circle 的派生锚点等）
//   - transform: 祖先累积的 transform 字符串（若有）
//
// 我们：
//   1) 读 d；2) 读锚点 ax,ay；3) 解析 transform 得到 TRS 和完整矩阵；
//   4) 用完整矩阵线性部分把锚点“推”到世界坐标，设为最终平移；
//   5) 旋转/缩放仍用分解得到的 rotation/scaleX/scaleY（方向已验证不会颠倒）。
//
function shapeToElement(shape: Shape, layerId: string): ElementData | null {
  const a: AttrsMap = shape.attrs ?? {}

  const d = getString(a, 'd') ?? ''
  if (!d) return null

  const ax = getNumber(a, 'x') ?? 0
  const ay = getNumber(a, 'y') ?? 0

  const { trs, mat } = parseTransformAttrDetailed(a)
  const xy = mat ? applyAnchorWithFullMatrix(mat, ax, ay) : { x: ax, y: ay }

  const transform: Transform = {
    x: xy.x,
    y: xy.y,
    rotation: trs.rotation,
    scaleX: trs.scaleX,
    scaleY: trs.scaleY,
  }

  // 样式（支持渐变对象）
  const style: ElementData['style'] = { ...(shape as any).style }
  const op = (a as any).opacity
  if (typeof op === 'number') style.opacity = op
  else if (typeof op === 'string') {
    const n = Number(op)
    if (Number.isFinite(n)) style.opacity = n
  }

  const strokeWidth = toPrimitive((a as any).strokeWidth) ?? toPrimitive((a as any)['stroke-width'])

  const attrs: ElementData['attrs'] = {
    d,
    fill: toPrimitive((a as any).fill),
    stroke: toPrimitive((a as any).stroke),
    ...(strokeWidth !== undefined ? { strokeWidth } : {}),
  }

  return {
    id: shape.id,
    type: 'path',
    name: shape.id,
    attrs,
    style,
    transform,
    layerId,
    visible: true,
    locked: false,
    metadata: {
      originalType: (shape as any).type,
      // 如需调试可暂存原 transform 字符串
      // originalTransform: typeof a.transform === 'string' ? a.transform : undefined,
    },
  }
}

// 公开入口：批量导入（按一次历史记录打包）
export function importSVGTextIntoStore(
  svgText: string,
  // 关键：保留 transform 字符串 + 统一 path，才能给到上面“精确推锚点”的信息
  parserOpts: ParseOptions = {
    keepTransform: true,
    normalizeToPath: true,
    acceptInvisible: false,
  },
  layerId = 'default-layer'
) {
  const { shapes, warnings, meta } = parseSVGString(svgText, parserOpts)

  // 处理viewBox
  const viewBoxTransform = { x: 0, y: 0, scaleX: 1, scaleY: 1 }

  if (meta && meta.viewBox) {
    try {
      // viewBox格式: "x y width height"
      const viewBox = meta.viewBox.split(/\s+/).map(Number)
      if (viewBox.length === 4) {
        const [minX, minY, vbWidth, vbHeight] = viewBox

        // 如果viewBox不是从(0,0)开始，需要调整所有元素的坐标
        if (minX !== 0 || minY !== 0) {
          viewBoxTransform.x = -minX
          viewBoxTransform.y = -minY
        }

        // 如果有width/height属性，可能需要应用缩放
        if (meta.width && meta.height) {
          const svgWidth = parseFloat(meta.width)
          const svgHeight = parseFloat(meta.height)

          if (svgWidth && svgHeight && vbWidth && vbHeight) {
            viewBoxTransform.scaleX = svgWidth / vbWidth
            viewBoxTransform.scaleY = svgHeight / vbHeight
          }
        }
      }
    } catch (e) {
      console.warn('解析viewBox出错:', e)
    }
  }

  let imported = 0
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

  return { count: imported, ignored: shapes.length - imported, meta, warnings }
}
