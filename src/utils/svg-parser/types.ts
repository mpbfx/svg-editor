interface Shape {
  id: string
  type: 'rect' | 'circle' | 'line' | 'path' | 'text'
  attrs: {
    x: number
    y: number
    rx?: number
    ry?: number
    width?: number
    height?: number
    radius?: number
    points?: number[] // 折线
    d?: string // path
    text?: string // 文本内容（textContent 合并 <tspan>）
    fontSize?: number // 解析 font-size
    fontFamily?: string // 解析 font-family
    fontWeight?: string // 解析 font-weight
    textAnchor?: 'start' | 'middle' | 'end' // 解析 text-anchor
    fill?: string // 文本填充色（与图形保持一致命名）
    // 可继续扩展：letterSpacing/opacity/dx/dy/dominantBaseline 等
    [key: string]: string | number | number[] | undefined
  }
}

// 统一样式字典（CSS 声明值以字符串形式进入解析层，后续再落库/渲染时做转换）
export type StyleMap = Record<string, string | undefined>

// 解析选项
export interface ParseOptions {
  /** 生成 id（默认: shape_xxx） */
  generateId?: () => string
  /** 是否将非 <path> 的几何归一为 path（例如 rect/circle -> d） */
  normalizeToPath?: boolean
  /** 是否把 transform 原样挂到 attrs.transform（用于后续渲染层消费） */
  keepTransform?: boolean
  /** display:none / visibility:hidden 是否仍然接受（默认 false 过滤） */
  acceptInvisible?: boolean
}

// 文件级元信息
export interface ImportMeta {
  viewBox?: string | null
  width?: string | null
  height?: string | null
}

// 解析结果（shapes 可直接塞入 shapeStore）
export interface ImportResult {
  shapes: Shape[]
  warnings: string[]
  meta: ImportMeta
}

/**
 * 可选：若解析实现内部需要“attrs”的静态类型提示，
 * 用下面的别名拿到 store 中的 attrs 类型，而不是重新定义：
 */
export type ShapeAttrs = Shape['attrs']

// 可选：便于外部只引入本文件时也能拿到 Shape 类型
export type { Shape }
