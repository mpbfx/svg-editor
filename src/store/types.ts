/**
 * 核心类型定义
 */

// 基础几何类型
export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface Transform {
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
  offset?: number
}

// 元素类型
export type ElementType = 'rectangle' | 'circle' | 'line' | 'text' | 'path' | 'group' | 'image'
export type Primitive = string | number | boolean
export type AttrValue = Primitive | Primitive[] // 允许数组（如 points:number[]）
export type StyleValue = Primitive // 样式依然是标量
export interface ElementData {
  id: string
  type: ElementType
  name?: string
  attrs: Record<string, AttrValue>
  style: Record<string, StyleValue>
  transform: Transform
  children?: ElementData[]
  parentId?: string
  layerId: string
  locked?: boolean
  visible?: boolean
  metadata?: Record<string, string | number | boolean>
}

// 图层数据
export interface LayerData {
  id: string
  name: string
  visible: boolean
  locked: boolean
  opacity: number
  order: number
  children: string[]
}

// 网格设置
export interface GridSettings {
  enabled: boolean
  size: number
  color: string
  opacity: number
  snapToGrid: boolean
}

// 参考线数据
export interface GuideData {
  id: string
  type: 'horizontal' | 'vertical'
  position: number
  color: string
  visible: boolean
}

// 文档信息
export interface DocumentInfo {
  title: string
  createdAt: number
  updatedAt: number
}

// 历史记录项
export interface HistoryItem {
  id: string
  description: string
  timestamp: number
  // 存储状态快照的关键数据
  snapshot: {
    elements: ElementData[]
    selectedElementIds: string[]
    layers: LayerData[]
    // 画布中的布尔运算结果（用于撤销/重做）
    booleanResults?: Array<{
      id: string
      pathData: string
    }>
  }
}

// 工具类型
export type ToolType = 'select' | 'rectangle' | 'circle' | 'line' | 'text' | 'pen' | 'hand'
