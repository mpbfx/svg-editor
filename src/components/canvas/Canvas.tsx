import Konva from 'konva'
import { tag, Component, effect } from 'omi'

import Group from '../ShapeCanvas/Group/group'
import Path from '../ShapeCanvas/Path/path'

import type { ElementData } from '@/store/types'
import type { ShapeObject } from '@/types'

import cssString from '@/components/canvas/Canvas.css?raw'
import { applyPaintToKonva } from '@/components/canvas/paint'
import { registerKonva } from '@/interop/export-context'
import {
  elements,
  updateElement,
  setSelectedShapes as setBooleanSelectedShapes,
  clearBooleanSelection,
  addElement,
  penStartEditFromNodeById,
  deleteElements,
  activeTool,
  penMode,
  executeWithHistory,
} from '@/store'
import { setSelectedElements, allElements, moveElements } from '@/store/shapesState'
import { createBooleanResultTransformer } from '@/utils/boolean-ops/booleanResultTransformer'
import { applyCursor } from '@/utils/cursor'
import { isPathClosedByGeometry } from '@/utils/svg-parser/transform'
interface Shape {
  type: string
  startX: number
  startY: number
  endX: number
  endY: number
  id: number
  isSquare?: boolean
  text?: string
  fontSize?: number
  fontFamily?: string
}

interface ToolChangeEvent {
  detail: {
    tool: string
  }
}

type KonvaNodeWithProps = Konva.Node & {
  width?: () => number
  height?: () => number
  radius?: () => number
  radiusX?: () => number
  radiusY?: () => number
  data?: () => unknown
}

type TransformBox = {
  x: number
  y: number
  width: number
  height: number
  rotation?: number
}

type TransformData = {
  x?: number
  y?: number
  scaleX?: number
  scaleY?: number
  rotation?: number
  // 可选的扩展字段
  startPosition?: { x: number; y: number }
  width?: number
  height?: number
  bounds?: { x: number; y: number; width: number; height: number }
}

type TestShape = {
  type: string
  x?: number
  y?: number
  width?: number
  height?: number
  fill?: string
  stroke?: string
  strokeWidth?: number
  [key: string]: unknown
}

type ComponentWithShadowRoot = Component<unknown> & {
  shadowRoot?: ShadowRoot | null
}

type KonvaPathWithTransformer = Konva.Path & {
  booleanTransformer?: unknown
}

interface CanvasState {
  currentTool: string
  isDrawing: boolean
  shapes: Shape[]
  selectedShapeId: number | null
  isDragging: boolean
  dragOffset: { x: number; y: number }
  isEditingText: boolean
  textInput: {
    x: number
    y: number
    text: string
    fontSize: number
    fontFamily: string
  } | null
  // 新增：键盘状态和交互辅助
  isShiftPressed: boolean
  isCtrlPressed: boolean
  isAltPressed: boolean
  // 辅助线和吸附
  alignmentGuides: AlignmentGuide[]
  snapTargets: SnapTarget[]
  showGuides: boolean
}

interface AlignmentGuide {
  id: string
  type: 'horizontal' | 'vertical'
  position: number
  bounds: { start: number; end: number }
  relatedShapes: string[]
}

interface SnapTarget {
  id: string
  type: 'edge' | 'center' | 'corner'
  position: { x: number; y: number }
  shapeId: string
  threshold: number
}

// 吸附信息接口
interface SnapInfo {
  horizontal?: {
    dragPoint: { x: number; y: number; type: string }
    snapPoint: { x: number; y: number; type: string; shapeId: string }
    distance: number
    offsetY: number
    axis: string
    isGoldenRatio?: boolean
    goldenRatio?: number
  }
  vertical?: {
    dragPoint: { x: number; y: number; type: string }
    snapPoint: { x: number; y: number; type: string; shapeId: string }
    distance: number
    offsetX: number
    axis: string
    isGoldenRatio?: boolean
    goldenRatio?: number
  }
  hasHorizontal: boolean
  hasVertical: boolean
  hasGoldenRatio?: boolean
}

// 吸附点类型
interface SnapPoint {
  x: number
  y: number
  type: string
  shapeId: string
}

@tag('svg-canvas')
export default class Canvas extends Component<Record<string, never>, CanvasState> {
  // 局部作用域的 css
  static css = cssString

  private canvasRef: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private startX: number = 0
  private startY: number = 0
  private toolChangeHandler: ((e: ToolChangeEvent) => void) | null = null
  private resizeHandler: (() => void) | null = null
  private addTestShapesHandler: ((e: CustomEvent) => void) | null = null
  private booleanResultHandler: ((e: CustomEvent) => void) | null = null
  private applyBooleanResultsHandler: ((e: CustomEvent) => void) | null = null
  private toggleSnapHandler: ((e: CustomEvent) => void) | null = null
  private toggleGuidesHandler: ((e: CustomEvent) => void) | null = null
  private clearSelectionHandler: ((e: CustomEvent) => void) | null = null
  private clearResultHandler: ((e: CustomEvent) => void) | null = null
  private resetSceneHandler: ((e: CustomEvent) => void) | null = null
  private addRandomShapeHandler: ((e: CustomEvent) => void) | null = null
  private removeBooleanResultHandler: ((e: CustomEvent) => void) | null = null
  private booleanGroupResultHandler: ((e: CustomEvent) => void) | null = null
  private booleanGroupResultHideHandler: ((e: CustomEvent) => void) | null = null
  private nodeMap: Map<string, Konva.Shape> = new Map()
  private toggleGoldenRatioHandler: ((e: CustomEvent) => void) | null = null

  private eventListenersSetup: boolean = false // 防止重复注册事件监听器

  // 🔥 性能优化：节流控制相关
  private throttleTimeouts: Map<string, number> = new Map()
  private readonly THROTTLE_DELAY = 50 // 从16ms增加到50ms，降低更新频率到20fps

  // 约束和吸附常量
  private readonly MIN_SHAPE_SIZE = 20 // 最小形状尺寸
  private readonly SNAP_THRESHOLD = 10 // 吸附阈值（像素）
  private readonly ANGLE_SNAP_THRESHOLD = 15 // 角度吸附阈值（度数）
  private readonly SPECIAL_ANGLES = [
    0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330,
  ] // 特殊角度

  // 黄金比例常量
  private readonly GOLDEN_RATIOS = [0.382, 0.5, 0.618] // 黄金比例点
  private readonly GOLDEN_RATIO_PRIMARY = 0.618 // 黄金比例主要值
  private readonly GOLDEN_RATIO_SECONDARY = 0.382 // 黄金比例次要值
  private readonly GOLDEN_RATIO_CENTER = 0.5 // 中心点

  // 辅助线和吸附图层
  private guidesLayer: Konva.Layer | null = null
  private guideLines: Konva.Group | null = null
  // rulers
  private topRulerCanvas: HTMLCanvasElement | null = null
  private leftRulerCanvas: HTMLCanvasElement | null = null
  private rulerWidth = 20
  private enableRulers = true
  private toggleRulersHandler: ((e: CustomEvent) => void) | null = null
  // 记录在手形工具下临时禁用可拖拽的节点
  private handDisabledDraggableIds: Set<string> = new Set()
  private keyboardEventsBound = false
  private snapEnabled = false // 是否启用吸附
  private goldenRatioEnabled = false // 是否启用黄金比例吸附

  state: CanvasState = {
    currentTool: 'move',
    isDrawing: false,
    shapes: [],
    selectedShapeId: null,
    isDragging: false,
    dragOffset: { x: 0, y: 0 },
    // 无限画布初始状态
    scale: 1,
    panX: 0,
    panY: 0,
    isPanning: false,
    lastPanPoint: null,
    // 键盘状态
    isShiftPressed: false,
    isCtrlPressed: false,
    isAltPressed: false,
    // 辅助线和吸附
    alignmentGuides: [],
    snapTargets: [],
    showGuides: false,
  }

  stage: Konva.Stage | null = null
  layer: Konva.Layer | null = null
  transformer: Konva.Transformer | null = null
  private backgroundImagesGroup: Konva.Group | null = null
  private importBgHandler: ((e: CustomEvent) => void) | null = null
  // 多选拖拽：记录每个被选中节点的起始位置
  private multiDragStartPositions: Map<string, { x: number; y: number }> | null = null
  private suppressNextPlacement = false //结束编辑时默认退出文本工具
  private reconcile(next: ElementData[]) {
    if (!this.layer) return

    const DEBUG_RECONCILE = false
    if (DEBUG_RECONCILE && next.length > 0) {
      console.log('🎨 Canvas reconcile 第一个元素:', next[0])
    }

    const nextIds = new Set(next.map(e => e.id))

    // 1) 删除：Konva 上有但 store 里没有的
    for (const [id, node] of this.nodeMap) {
      if (!nextIds.has(id)) {
        DEBUG_RECONCILE && console.log('🎨 Canvas reconcile 删除节点:', id)
        node.destroy()
        this.nodeMap.delete(id)
      }
    }

    // 2) 新增 / 更新
    for (const el of next) {
      DEBUG_RECONCILE &&
        console.log('🎨 Canvas reconcile 处理元素:', el.id, el.type, 'attrs:', el.attrs)

      const node = this.nodeMap.get(el.id)
      if (!node) {
        DEBUG_RECONCILE && console.log('🎨 Canvas reconcile 创建新节点:', el.id, el.type)
        const created = this.createNode(el)
        applyPaintToKonva(created, {
          fill: el.style?.fill ?? (el.attrs as any)?.fill,
          stroke: el.style?.stroke ?? (el.attrs as any)?.stroke,
          strokeWidth: el.style?.strokeWidth ?? (el.attrs as any)?.strokeWidth,
          opacity: el.style?.opacity ?? (el.attrs as any)?.opacity,
        })
        if (created) {
          DEBUG_RECONCILE && console.log('🎨 Canvas reconcile 节点创建成功，添加到layer:', el.id)

          // 如果是图片类型且标记为背景图，添加到背景图片组
          if (el.type === 'image' && el.metadata?.isBackground) {
            this.backgroundImagesGroup?.add(created)
            DEBUG_RECONCILE && console.log('🎨 Canvas reconcile 图片节点添加到背景组:', el.id)
          } else {
            this.layer!.add(created)
          }

          this.backgroundImagesGroup?.moveToBottom()
          this.nodeMap.set(el.id, created)
          this.undateLayer() // 更新图层
        } else {
          console.error('🎨 Canvas reconcile 节点创建失败:', el.id, el.type)
        }
      } else {
        DEBUG_RECONCILE && console.log('🎨 Canvas reconcile 更新现有节点:', el.id, '类型:', el.type)
        if (el.type === 'path') {
          DEBUG_RECONCILE &&
            console.log('🎨 Canvas reconcile Path节点更新详情:', {
              id: el.id,
              attrs: el.attrs,
              transform: el.transform,
              visible: el.visible,
              style: el.style,
            })
          applyPaintToKonva(node, {
            fill: el.style?.fill ?? (el.attrs as any)?.fill,
            stroke: el.style?.stroke ?? (el.attrs as any)?.stroke,
            strokeWidth: el.style?.strokeWidth ?? (el.attrs as any)?.strokeWidth,
            opacity: el.style?.opacity ?? (el.attrs as any)?.opacity,
          })
          // 验证path数据的有效性
          const pathData = el.attrs?.d || el.attrs?.data
          if (DEBUG_RECONCILE && pathData) {
            console.log('🎨 Canvas reconcile Path数据验证:', {
              data: pathData,
              length: pathData.length,
              isEmpty: !pathData.trim(),
              hasValidCommands: /^[MLHVCSQTAZ\s\d.-]+$/i.test(pathData),
            })
          }
        } else if (el.type === 'rectangle') {
          DEBUG_RECONCILE &&
            console.log('🎨 Canvas reconcile Rectangle节点详情:', {
              id: el.id,
              attrs: el.attrs,
              transform: el.transform,
              visible: el.visible,
              style: el.style,
              width: el.attrs?.width,
              height: el.attrs?.height,
              x: el.attrs?.x,
              y: el.attrs?.y,
            })
        }
        this.applyElementToNode(node, el) // 属性/样式/变换的更新
      }
    }

    // 验证实际渲染的节点
    if (this.layer) {
      const renderedNodes = this.layer.getChildren(node => node.hasName('shape'))
      DEBUG_RECONCILE &&
        console.log('🎨 Canvas reconcile 实际渲染的节点数量:', renderedNodes.length)
      renderedNodes.forEach(node => {
        DEBUG_RECONCILE &&
          console.log('🎨 Canvas reconcile 渲染节点:', {
            id: node.id(),
            type: node.getClassName(),
            visible: node.visible(),
            position: { x: node.x(), y: node.y() },
            scale: { x: node.scaleX(), y: node.scaleY() },
            rotation: node.rotation(),
            opacity: node.opacity(),
          })

        // 对于Path节点，添加额外的验证
        if (DEBUG_RECONCILE && node instanceof Konva.Path) {
          console.log('🎨 Canvas reconcile Path节点渲染详情:', {
            id: node.id(),
            data: node.data(),
            dataLength: node.data().length,
            stroke: node.stroke(),
            strokeWidth: node.strokeWidth(),
            fill: node.fill(),
            bounds: node.getClientRect(),
          })
        }

        // 对于Rectangle节点，添加额外的验证
        if (DEBUG_RECONCILE && node instanceof Konva.Rect) {
          console.log('🎨 Canvas reconcile Rectangle节点渲染详情:', {
            id: node.id(),
            width: node.width(),
            height: node.height(),
            stroke: node.stroke(),
            strokeWidth: node.strokeWidth(),
            fill: node.fill(),
            bounds: node.getClientRect(),
            position: { x: node.x(), y: node.y() },
            scale: { x: node.scaleX(), y: node.scaleY() },
          })
        }
      })
    }

    this.layer.draw()
    this.undateLayer() // 确保图层同步更新
  }
  private num(v: unknown, fallback = 0): number {
    const n = typeof v === 'string' ? Number(v) : (v as number)
    return Number.isFinite(n) ? (n as number) : fallback
  }
  private firstNum(...vals: Array<unknown>): number | undefined {
    for (const v of vals) {
      const n = typeof v === 'string' ? Number(v) : (v as number)
      if (Number.isFinite(n)) return n as number
    }
    return undefined
  }
  private createNode(el: ElementData): Konva.Shape | null {
    let node: Konva.Node | null = null
    //this.undateLayer()
    const elementType = String(el.type).toLowerCase()
    switch (elementType) {
      case 'rectangle': {
        const a = el.attrs ?? {}
        const t = el.transform ?? {}

        // 位置优先取 transform，其次 attrs.x/attrs.y
        const x = this.firstNum(t.x, a.x, 0) ?? 0
        const y = this.firstNum(t.y, a.y, 0) ?? 0

        const width = this.num(a.width, 0)
        const height = this.num(a.height, 0)
        const rx = Math.max(this.num((a as any).rx, 0), this.num((a as any).ry, 0))

        // 默认样式兜底
        const stroke = (a as any).stroke ?? '#000000'
        const fill = (a as any).fill ?? 'transparent'
        const strokeWidth = this.num((a as any).strokeWidth, 1)

        node = new Konva.Rect({
          id: el.id,
          name: 'shape',
          x,
          y,
          rotation: this.num(t.rotation, 0),
          scaleX: this.num(t.scaleX, 1),
          scaleY: this.num(t.scaleY, 1),
          width,
          height,
          cornerRadius: rx,
          stroke,
          fill,
          strokeWidth,
          draggable: true,
          visible: el.visible !== false,
          listening: el.locked ? false : true,
        })
        break
      }

      case 'circle': {
        const a = el.attrs ?? {}
        const t = el.transform ?? {}

        // 兼容 radius | r；位置兼容 transform.x/y | attrs.x/y | attrs.cx/cy
        const radius = this.firstNum((a as any).radius, (a as any).r, 0) ?? 0
        const x = this.firstNum(t.x, a.x, (a as any).cx, 0) ?? 0
        const y = this.firstNum(t.y, a.y, (a as any).cy, 0) ?? 0

        node = new Konva.Circle({
          id: el.id,
          name: 'shape',
          x,
          y,
          rotation: this.num(t.rotation, 0),
          scaleX: this.num(t.scaleX, 1),
          scaleY: this.num(t.scaleY, 1),
          radius,
          ...this.styleToKonva(el.style),
          draggable: true,
          visible: el.visible !== false,
          listening: el.locked ? false : true,
        })
        break
      }

      case 'line': {
        const a = el.attrs ?? {}
        const t = el.transform ?? {}

        const x = this.firstNum(t.x, a.x, 0) ?? 0
        const y = this.firstNum(t.y, a.y, 0) ?? 0

        node = new Konva.Line({
          id: el.id,
          name: 'shape',
          x,
          y,
          rotation: this.num(t.rotation, 0),
          scaleX: this.num(t.scaleX, 1),
          scaleY: this.num(t.scaleY, 1),
          points: (a.points ?? []) as number[],
          ...this.styleToKonva(el.style),
          draggable: true,
          visible: el.visible !== false,
          listening: el.locked ? false : true,
        })
        break
      }
      case 'path': {
        const t = el.transform ?? {}
        const a = el.attrs ?? {}

        const pathData = String(a.data ?? a.d ?? '')
        if (!pathData || pathData.trim() === '') {
          return null
        }

        const pathNode = new Konva.Path({
          id: el.id,
          name: 'shape',
          draggable: true,
          x: Number(t.x ?? 0),
          y: Number(t.y ?? 0),
          scaleX: Number(t.scaleX ?? 1),
          scaleY: Number(t.scaleY ?? 1),
          rotation: Number(t.rotation ?? 0),
          data: pathData,
          stroke: a.stroke || '#000000',
          strokeWidth: Number(a.strokeWidth ?? 1),
          fill: a.fill || 'transparent',
          visible: el.visible !== false,
          listening: el.locked ? false : true,
        })

        // 在创建时立即同步pen元数据到node attrs
        try {
          const meta = (el as any).metadata || {}

          if (meta.penPoints) {
            const pts =
              typeof meta.penPoints === 'string' ? JSON.parse(meta.penPoints) : meta.penPoints
            ;(pathNode as any).setAttrs({ penPoints: pts })
          }
          if (meta.penClosed != null) {
            const closed =
              typeof meta.penClosed === 'string' ? meta.penClosed === 'true' : !!meta.penClosed
            ;(pathNode as any).setAttr('penClosed', closed)

            if (!closed) {
              pathNode.hitStrokeWidth(Math.max(20, Number(a.strokeWidth || 2) * 3))
            }
          }
          if (meta.penCompletedPaths) {
            const cps =
              typeof meta.penCompletedPaths === 'string'
                ? JSON.parse(meta.penCompletedPaths)
                : meta.penCompletedPaths
            ;(pathNode as any).setAttr('penCompletedPaths', cps)
          }
        } catch (error) {
          // ignore metadata sync errors
        }

        pathNode.on('dblclick', () => {
          penStartEditFromNodeById(el.id)
        })

        this.bindDragEvents(pathNode)
        return pathNode
      }
      case 'brush': {
        const t = el.transform ?? {}
        const a = el.attrs ?? {}
        const brushType = a.brushType as brushState.BrushType

        let brushNode: Konva.Group | Konva.Path

        switch (brushType) {
          case 'spray': {
            const group = new Konva.Group({
              id: el.id,
              name: 'shape',
              draggable: true,
              x: Number(t.x ?? 0),
              y: Number(t.y ?? 0),
              scaleX: Number(t.scaleX ?? 1),
              scaleY: Number(t.scaleY ?? 1),
              rotation: Number(t.rotation ?? 0),
              visible: el.visible !== false,
              listening: el.locked ? false : true,
            })

            const points = (a.points || []) as number[]
            for (let i = 0; i < points.length; i += 2) {
              group.add(
                new Konva.Circle({
                  x: points[i],
                  y: points[i + 1],
                  radius: Math.random() * (Number(a.dotSize) || 2) + 1,
                  fill: (a.color as string) || '#000000',
                  opacity: Math.random() * (Number(a.opacity) || 1) * 0.5,
                  listening: false,
                })
              )
            }
            brushNode = group
            break
          }
          case 'calligraphy': {
            const group = new Konva.Group({
              id: el.id,
              name: 'shape',
              draggable: true,
              x: Number(t.x ?? 0),
              y: Number(t.y ?? 0),
              scaleX: Number(t.scaleX ?? 1),
              scaleY: Number(t.scaleY ?? 1),
              rotation: Number(t.rotation ?? 0),
              visible: el.visible !== false,
              listening: el.locked ? false : true,
            })

            const segments = (a.segments || []) as { points: number[]; width: number }[]
            segments.forEach(seg => {
              group.add(
                new Konva.Line({
                  points: seg.points,
                  stroke: (a.color as string) || '#000000',
                  strokeWidth: seg.width,
                  lineCap: 'round',
                  listening: false,
                })
              )
            })
            brushNode = group
            break
          }
          case 'marker':
          case 'basic':
          default: {
            const path = new Konva.Path({
              id: el.id,
              name: 'shape',
              draggable: true,
              x: Number(t.x ?? 0),
              y: Number(t.y ?? 0),
              scaleX: Number(t.scaleX ?? 1),
              scaleY: Number(t.scaleY ?? 1),
              rotation: Number(t.rotation ?? 0),
              data: (a.d as string) || '',
              stroke: (a.color as string) || '#000000',
              strokeWidth: Number(a.strokeWidth ?? 1),
              opacity: Number(a.opacity ?? 1),
              fill: 'transparent',
              lineCap: 'round',
              lineJoin: 'round',
              visible: el.visible !== false,
              listening: el.locked ? false : true,
            })

            if (brushType === 'marker') {
              path.shadowColor((a.shadowColor as string) || '#000000')
              path.shadowBlur(Number(a.shadowBlur ?? 10))
              path.shadowOpacity(0.8)
            }

            brushNode = path
            break
          }
        }

        this.bindDragEvents(brushNode)
        return brushNode
      }
      case 'text': {
        const t = el.transform ?? {}
        const a = el.attrs ?? {}

        // 规范化 fontStyle：把 weight/style 合并成 Konva 认可的字符串
        const fw = String((a as any).fontWeight ?? 'normal').toLowerCase() // normal | bold | 100..900
        const fs = String((a as any).fontStyle ?? 'normal').toLowerCase() // normal | italic
        const weightToken = fw === 'bold' || Number(fw) >= 600 ? 'bold' : 'normal'
        const styleToken = fs === 'italic' || fs === 'oblique' ? 'italic' : 'normal'
        const fontStyle: Konva.FontStyle =
          weightToken === 'bold' && styleToken === 'italic'
            ? 'bold italic'
            : weightToken === 'bold'
            ? 'bold'
            : styleToken === 'italic'
            ? 'italic'
            : 'normal'

        // 文本可视化兜底（空串→给占位，确保看得见/点得到）
        const textContent = String((a as any).text ?? '').trim()
        const textFallback = textContent.length ? textContent : '双击编辑文字'
        const width = (a as any).width != null ? Number((a as any).width) : 160
        const height = (a as any).height != null ? Number((a as any).height) : 40
        const fillColor = (el.style?.fill ?? (a as any).fill ?? '#111') as string
        node = new Konva.Text({
          id: el.id,
          name: 'shape',
          x: Number((t as any).x ?? 0),
          y: Number((t as any).y ?? 0),
          rotation: Number((t as any).rotation ?? 0),
          scaleX: Number((t as any).scaleX ?? 1),
          scaleY: Number((t as any).scaleY ?? 1),
          text: textFallback,
          fontSize: Number((a as any).fontSize ?? 16),
          fontFamily: String((a as any).fontFamily ?? 'Arial'),
          fontStyle,
          width,
          height,
          // 先应用公共样式（不让它把 fill 设成 transparent）
          ...(this.styleToKonva ? this.styleToKonva(el.style) : {}),
          // 显式把 fill 设回文本颜色，避免被 styleToKonva 覆盖
          fill: fillColor,
          // 可选：让文本更容易点中/换行表现更友好
          wrap: (a as any).wrap ?? 'word',
          align: (a as any).align ?? 'left',
          verticalAlign: (a as any).verticalAlign ?? 'top',
          padding: Number((a as any).padding ?? 2),
          draggable: true,
          visible: el.visible !== false,
          listening: el.locked ? false : true,
        })
        break
      }
      case 'image': {
        // 从历史记录恢复图片时，需要重新创建Image对象
        const img = new Image()
        const src = String(el.attrs.src ?? '')

        if (!src) {
          console.warn('🎨 Canvas: Image节点缺少src属性，跳过创建:', el.id)
          return null
        }

        // 创建一个1x1的透明图片作为占位符，避免broken状态
        const placeholderCanvas = document.createElement('canvas')
        placeholderCanvas.width = 1
        placeholderCanvas.height = 1
        const placeholderCtx = placeholderCanvas.getContext('2d')
        placeholderCtx?.clearRect(0, 0, 1, 1) // 透明像素

        // 创建Konva.Image节点，先使用占位符图片
        const t = el.transform ?? {}
        const imageNode = new Konva.Image({
          id: el.id,
          name: 'shape',
          x: Number((t as any).x ?? 0),
          y: Number((t as any).y ?? 0),
          rotation: Number((t as any).rotation ?? 0),
          scaleX: Number((t as any).scaleX ?? 1),
          scaleY: Number((t as any).scaleY ?? 1),
          width: Number(el.attrs.width ?? 0),
          height: Number(el.attrs.height ?? 0),
          image: placeholderCanvas, // 使用占位符避免broken状态
          draggable: true,
          visible: false, // 先隐藏，加载成功后再显示
          listening: el.locked ? false : true,
        })

        // 设置自定义属性
        imageNode.setAttr('src', src)
        imageNode.setAttr('isBackground', el.metadata?.isBackground || false)
        imageNode.setAttr('locked', el.locked || false)

        // 异步加载真正的图片
        img.onload = () => {
          console.log('🎨 Canvas: 图片加载成功:', src)
          imageNode.image(img)
          imageNode.visible(el.visible !== false) // 恢复可见性
          this.layer?.draw()
        }

        img.onerror = err => {
          console.error('🎨 Canvas: 图片加载失败:', src, err)
          // 尝试使用备用的blob URL（如果有的话）
          const originalBlobUrl = el.metadata?.originalBlobUrl
          if (originalBlobUrl && originalBlobUrl !== src) {
            console.log('🎨 Canvas: 尝试使用备用URL重新加载图片:', originalBlobUrl)
            const fallbackImg = new Image()
            fallbackImg.onload = () => {
              console.log('🎨 Canvas: 备用URL加载成功:', originalBlobUrl)
              imageNode.image(fallbackImg)
              imageNode.visible(el.visible !== false) // 恢复可见性
              this.layer?.draw()
            }
            fallbackImg.onerror = () => {
              console.error('🎨 Canvas: 备用URL也加载失败，图片将保持隐藏')
              // 图片加载完全失败，保持隐藏状态，使用占位符
            }
            fallbackImg.src = String(originalBlobUrl)
          } else {
            console.error('🎨 Canvas: 没有可用的备用URL，图片将保持隐藏')
            // 没有备用URL，保持隐藏状态
          }
        }

        // 开始加载图片
        img.src = src

        node = imageNode
        break
      }
      default:
        return null
    }

    // ……switch 之后通用绑定：避免 Path 被重复写回
    if (!(node instanceof Konva.Path)) {
      node.on('dragend transformend', () => {
        const updated = this.readNodeTransform(node!)
        updateElement(el.id, { transform: updated })
      })
    }

    this.bindDragEvents(node)

    return node
  }

  private styleToKonva(style?: ElementData['style']) {
    const s = style ?? {}
    const out: Record<string, unknown> = {}
    if (s.fill != null) out.fill = s.fill
    if (s.stroke != null) out.stroke = s.stroke
    if (s.strokeWidth != null) out.strokeWidth = Number(s.strokeWidth)
    if (s.opacity != null) out.opacity = Number(s.opacity)
    return out
  }
  private readNodeTransform(node: Konva.Shape) {
    return {
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      scaleX: node.scaleX(),
      scaleY: node.scaleY(),
    }
  }

  private applyElementToNode(node: Konva.Shape, el: ElementData) {
    if (!node || !(node instanceof Konva.Shape)) return

    // 1) 变换 / 可见 / 交互
    const t: any = el.transform || {}
    const toFinite = (v: any, d: number) => {
      const n = Number(v)
      return Number.isFinite(n) ? n : d
    }
    const posX = toFinite(t.x, 0)
    const posY = toFinite(t.y, 0)
    const rot = toFinite(t.rotation, 0)
    const sx = toFinite(t.scaleX, 1)
    const sy = toFinite(t.scaleY, 1)
    node.position({ x: posX, y: posY })
    node.rotation(rot)
    node.scale({ x: sx, y: sy })
    node.visible(el.visible !== false)
    node.listening(!el.locked)
    if ((node as any).draggable) (node as any).draggable(!el.locked)

    // 2) 几何 & 文本（这些会影响 objectBoundingBox，必须先更新）
    if (node instanceof Konva.Rect) {
      node.width(Number(el.attrs.width ?? node.width()))
      node.height(Number(el.attrs.height ?? node.height()))
      const r = Math.max(Number((el.attrs as any).rx ?? 0), Number((el.attrs as any).ry ?? 0))
      ;(node as any).cornerRadius(r)
    } else if (node instanceof Konva.Circle) {
      node.radius(Number(el.attrs.radius ?? node.radius()))
    } else if (node instanceof Konva.Ellipse) {
      node.radiusX(Number((el.attrs as any).radiusX ?? node.radiusX()))
      node.radiusY(Number((el.attrs as any).radiusY ?? node.radiusY()))
    } else if (node instanceof Konva.Line) {
      node.points((el.attrs.points ?? (node as Konva.Line).points()) as number[])
    } else if (node instanceof Konva.Path) {
      const a: any = el.attrs ?? {}
      const newData = String(a.d ?? a.data ?? (node as Konva.Path).data())
      node.data(newData)

      // 同步 pen 元数据（可选）
      try {
        const meta = (el as any).metadata || {}
        if (meta.penPoints) {
          const pts =
            typeof meta.penPoints === 'string' ? JSON.parse(meta.penPoints) : meta.penPoints
          ;(node as any).setAttrs({ penPoints: pts })
        }
        if (meta.penClosed != null) {
          const closed =
            typeof meta.penClosed === 'string' ? meta.penClosed === 'true' : !!meta.penClosed
          ;(node as any).setAttr('penClosed', closed)
        }
        if (meta.penCompletedPaths) {
          const cps =
            typeof meta.penCompletedPaths === 'string'
              ? JSON.parse(meta.penCompletedPaths)
              : meta.penCompletedPaths
          ;(node as any).setAttr('penCompletedPaths', cps)
        }
      } catch {
        /* ignore */
      }
    } else if (node instanceof Konva.Text) {
      const a: any = el.attrs ?? {}

      // 文字内容
      if (a.text !== undefined) node.text(String(a.text))

      // 字体族 / 字号
      if (a.fontFamily) node.fontFamily(String(a.fontFamily))
      if (a.fontSize != null) node.fontSize(Number(a.fontSize))

      // 规范化 fontStyle：把 fontWeight + fontStyle 合成 Konva 认可的字符串
      const fwRaw = String(a.fontWeight ?? '').toLowerCase() // "normal" | "bold" | "100..900"
      const fsRaw = String(a.fontStyle ?? '').toLowerCase() // "normal" | "italic" | "oblique"
      const weightToken = fwRaw === 'bold' || Number(fwRaw) >= 600 ? 'bold' : 'normal'
      const styleToken = fsRaw === 'italic' || fsRaw === 'oblique' ? 'italic' : 'normal'
      const fontStyle: Konva.FontStyle =
        weightToken === 'bold' && styleToken === 'italic'
          ? 'bold italic'
          : weightToken === 'bold'
          ? 'bold'
          : styleToken === 'italic'
          ? 'italic'
          : 'normal'
      node.fontStyle(fontStyle)

      // 文本布局与命中区域（非常关键：没有宽高时很难点到）
      if (a.width != null) node.width(Number(a.width))
      if (a.height != null) node.height(Number(a.height))
      if (a.align) node.align(String(a.align)) // 'left' | 'center' | 'right'
      if (a.verticalAlign) node.verticalAlign(String(a.verticalAlign)) // 'top' | 'middle' | 'bottom'
      if (a.wrap) node.wrap(String(a.wrap)) // 'word' | 'char' | 'none'
      if (a.padding != null) node.padding(Number(a.padding))
      if (a.lineHeight != null) node.lineHeight(Number(a.lineHeight))
      if (a.ellipsis != null) node.ellipsis(Boolean(a.ellipsis))
    }

    // 3) 统一构造「涂装」对象（优先 style，回退 attrs；'none' → null）
    const s: any = el.style ?? {}
    const a: any = el.attrs ?? {}
    const normalize = (v: any) => (v === 'none' ? null : v)

    const paint: ElementPaintStyle = {
      // 支持：纯色(string|null) 或 渐变对象({ type:'linear'|'radial', ... })
      fill: s.fill !== undefined ? normalize(s.fill) : normalize(a.fill),
      stroke: s.stroke !== undefined ? normalize(s.stroke) : normalize(a.stroke),
      strokeWidth:
        s.strokeWidth !== undefined
          ? Number(s.strokeWidth)
          : a.strokeWidth != null
          ? Number(a.strokeWidth)
          : undefined,
      opacity:
        s.opacity !== undefined
          ? Number(s.opacity)
          : a.opacity != null
          ? Number(a.opacity)
          : undefined,
    }

    // 4) 未闭合的形状默认不填充（避免 Konva 对折线/开放 path 的 fill 造成视觉问题）
    if (node instanceof Konva.Line && (node as Konva.Line).closed?.() === false) {
      paint.fill = null
    }
    if (node instanceof Konva.Path) {
      const data = (node as Konva.Path).data?.() || ''
      const penClosed = (node as any).getAttr?.('penClosed')
      const isClosed = penClosed === true || isPathClosedByGeometry(data)
      if (!isClosed) {
        // 仅当未显式提供 fill（style/attrs 均未设置）时，才将开放路径设为透明
        if (paint.fill === undefined) {
          paint.fill = 'transparent'
        }
        // 设置较大的点击检测宽度，使非闭合路径更容易被点击
        ;(node as Konva.Path).hitStrokeWidth(Math.max(20, (paint.strokeWidth || 2) * 3))
      }

      // 根据元素属性中的渐变配置，自动恢复/应用渐变（支持线性/径向）
      // 说明：属性面板会把渐变参数写入 attrs.*，这里据此构造梯度样式
      try {
        const aAny: any = a
        const gType = String(aAny?.gradientType || 'none')
        const gColors = Array.isArray(aAny?.gradientColors)
          ? (aAny.gradientColors as string[])
          : undefined

        if (gType !== 'none' && gColors && gColors.length >= 2) {
          let gradient: any = null
          if (gType === 'linear') {
            const hasCustomPoints =
              aAny.gradientStartX != null ||
              aAny.gradientStartY != null ||
              aAny.gradientEndX != null ||
              aAny.gradientEndY != null

            let x1 = 0,
              y1 = 0,
              x2 = 1,
              y2 = 0
            if (hasCustomPoints) {
              x1 = Number(aAny.gradientStartX ?? 0)
              y1 = Number(aAny.gradientStartY ?? 0)
              x2 = Number(aAny.gradientEndX ?? 1)
              y2 = Number(aAny.gradientEndY ?? 0)
            } else {
              const angle = Number(aAny.gradientAngle ?? 0)
              const rad = (angle * Math.PI) / 180
              const dx = Math.cos(rad) * 0.5
              const dy = Math.sin(rad) * 0.5
              x1 = 0.5 - dx
              y1 = 0.5 - dy
              x2 = 0.5 + dx
              y2 = 0.5 + dy
            }
            const stops = [
              { offset: 0, color: gColors[0] },
              { offset: 1, color: gColors[gColors.length - 1] },
            ]
            gradient = { type: 'linear', x1, y1, x2, y2, stops }
          } else if (gType === 'radial') {
            const cx = Number(aAny.gradientCenterX ?? 0.5)
            const cy = Number(aAny.gradientCenterY ?? 0.5)
            const r = Number(aAny.gradientRadius ?? 0.5)
            const stops = [
              { offset: 0, color: gColors[0] },
              { offset: 1, color: gColors[gColors.length - 1] },
            ]
            gradient = { type: 'radial', cx, cy, r, stops }
          }

          if (gradient) {
            if (isClosed) {
              paint.fill = gradient
            } else {
              paint.stroke = gradient
            }
          }
        }
      } catch {
        // ignore gradient recovery errors
      }
    }

    // 5) 一次性把涂装应用给 Konva（内部会清理/设置 fillLinearGradient* / fillRadialGradient* 等）
    applyPaintToKonva(node, paint)

    // 6) 其它非涂装样式
    if (a.dash) (node as any).dash(a.dash)
    if (a.lineCap) (node as any).lineCap(a.lineCap)
    if (a.lineJoin) (node as any).lineJoin(a.lineJoin)
    if (a.miterLimit != null) (node as any).miterLimit(Number(a.miterLimit))
    if (a.strokeScaleEnabled === false) (node as any).strokeScaleEnabled(false)
  }

  private handleStageResize = () => {
    if (!this.stage) return
    const container = this.stage.container() as HTMLDivElement
    const rect = container.getBoundingClientRect()

    // 只有变化才更新，避免多余重绘
    if (rect.width !== this.stage.width() || rect.height !== this.stage.height()) {
      this.stage.width(Math.floor(rect.width))
      this.stage.height(Math.floor(rect.height))
      this.layer?.batchDraw()
      this.guidesLayer?.batchDraw()
      this.drawRulers()
    }
  }

  /**
   * 创建心形路径
   */
  private createHeartPath(cx: number, cy: number, size: number): string {
    // 使心形路径相对于(0,0)，便于Konva.Path正确定位
    const x = cx - size
    const y = cy - size / 2
    return `M ${x + size / 2} ${y + size / 4}
            C ${x + size / 2} ${y}, ${x} ${y}, ${x} ${y + size / 4}
            C ${x} ${y + size / 2}, ${x + size / 4} ${y + (3 * size) / 4}, ${x + size / 2} ${
              y + size
            }
            C ${x + (3 * size) / 4} ${y + (3 * size) / 4}, ${x + size} ${y + size / 2}, ${
              x + size
            } ${y + size / 4}
            C ${x + size} ${y}, ${x + size / 2} ${y}, ${x + size / 2} ${y + size / 4} Z`
  }

  /**
   * 创建箭头路径
   */
  private createArrowPath(x: number, y: number, width: number, height: number): string {
    const shaftHeight = height * 0.4
    const headWidth = width * 0.3
    const headHeight = height * 0.6

    const shaftY = y + (height - shaftHeight) / 2
    const headX = x + width - headWidth
    const headY = y + (height - headHeight) / 2

    return `M ${x} ${shaftY}
            L ${headX} ${shaftY}
            L ${headX} ${headY}
            L ${x + width} ${y + height / 2}
            L ${headX} ${headY + headHeight}
            L ${headX} ${shaftY + shaftHeight}
            L ${x} ${shaftY + shaftHeight}
            Z`
  }
  /**
   * 更新选择状态并通知布尔运算面板
   */
  private updateSelectionStatus(selectedNodes: Konva.Node[]) {
    // 先组装当前选中的图形信息
    const shapeObjs = selectedNodes.map(node => this.extractShapeInfo(node))
    this.undateLayer()
    console.log(selectedNodes)

    // 创建自定义事件，通知布尔运算面板选择状态变化
    const event = new CustomEvent('selection-changed', {
      detail: {
        selectedShapes: shapeObjs,

        canPerformBoolean: selectedNodes.length === 2,
        selectedShapeCount: selectedNodes.length,
      },
    })
    document.dispatchEvent(event)

    // 同步到布尔运算全局状态（用于在切换到布尔面板时保留选择）

    if (shapeObjs.length > 0) {
      setBooleanSelectedShapes(shapeObjs as unknown as ShapeObject[])
    } else {
      clearBooleanSelection()
    }

    // 暂时注释掉，避免类型错误
    /*
    if (selectedNodes.length > 0) {
      const shapeObjects = selectedNodes.map(node => this.extractShapeInfo(node))
      setSelectedShapes(shapeObjects)
    } else {
      clearBooleanSelection()
    }
    */

    // 🔥 选择状态变化时的处理
    if (selectedNodes.length >= 2) {
      console.log('🔄 选中图形变化，触发重新计算...')
      this.triggerShapeChangeRecalculation(selectedNodes.map(node => this.extractShapeInfo(node)))
    } else {
      // 🔥 当选中图形少于2个时，清除高亮效果

      this.clearShapeBuilderHighlights()

      // 清空检测到的区域数据
      this.detectedRegions = []

      // 清理图形变化监听器
      this.cleanupShapeChangeListeners()
    }

    // 标尺高亮更新
    this.drawRulers()

    // 选择状态更新
    // 通知Path模块选择状态变化（供属性面板使用）
    const selectedShape = selectedNodes.length === 1 ? (selectedNodes[0] as Konva.Path) : null
    console.log(
      `🎯 Canvas.updateSelectionStatus: 选中节点数量=${selectedNodes.length}，selectedShape=`,
      selectedShape
    )
    console.log(`🎯 Canvas.updateSelectionStatus: 即将调用 Path.setSelectedShape`)
    Path.setSelectedShape(selectedShape)

    // 为所有选中的图形保存原始路径数据（支持多选偏移）
    selectedNodes.forEach(node => {
      if (node.hasName && node.hasName('shape')) {
        const pathId = node.id() || (node as any)._id.toString()
        console.log(`🎯 为图形 ${pathId} 准备路径数据`)
        Path.prepareShapePathData(node as Konva.Shape)
      }
    })

    console.log(`🎯 Canvas.updateSelectionStatus: Path.setSelectedShape 调用完成`)
  }

  /**
   * 从Konva节点提取图形信息
   */
  private extractShapeInfo(node: Konva.Node) {
    console.log('🔄 extractShapeInfo函数转换前node:', node)
    const className = node.getClassName()
    const id = node.id()

    // 提取图形信息

    console.log('node', node) // 移除干扰日志

    if (id.includes('diamond')) {
      console.log('� 菱形节点详细调试:', {
        className: className,
        x: node.x(),
        y: node.y(),
        width: (node as KonvaNodeWithProps).width
          ? (node as KonvaNodeWithProps).width()
          : 'undefined',
        height: (node as KonvaNodeWithProps).height
          ? (node as KonvaNodeWithProps).height()
          : 'undefined',
        data: (node as KonvaNodeWithProps).data ? (node as KonvaNodeWithProps).data() : 'undefined',
        getClientRect: node.getClientRect ? node.getClientRect() : 'undefined',
      })
    }

    const baseInfo = {
      id: id,
      x: node.x(),
      y: node.y(),
      width: (node as KonvaNodeWithProps).width ? (node as KonvaNodeWithProps).width() : 0,
      height: (node as KonvaNodeWithProps).height ? (node as KonvaNodeWithProps).height() : 0,
      radius: (node as KonvaNodeWithProps).radius ? (node as KonvaNodeWithProps).radius() : 0,
      radiusX: (node as KonvaNodeWithProps).radiusX ? (node as KonvaNodeWithProps).radiusX() : 0,
      radiusY: (node as KonvaNodeWithProps).radiusY ? (node as KonvaNodeWithProps).radiusY() : 0,
      // 提取变换属性
      rotation: node.rotation(),
      scaleX: node.scaleX(),
      scaleY: node.scaleY(),
    }

    // 根据ID和className推断实际的图形类型
    let shapeType = className.toLowerCase()
    // 获取路径数据
    let pathData = (node as KonvaNodeWithProps).data ? (node as KonvaNodeWithProps).data() : ''

    // 优先检查className，特别是Path类型
    if (className === 'Path') {
      // 对于Path类型，从ID推断具体的图形类型
      if (id.includes('diamond')) {
        shapeType = 'diamond'
      } else if (id.includes('heart')) {
        shapeType = 'heart'
      } else if (id.includes('arrow')) {
        shapeType = 'arrow'
      } else if (id.includes('rect') && !id.includes('test')) {
        const width = 60 * Math.abs(node.scaleX())
        const height = 52 * Math.abs(node.scaleY())
        baseInfo.width = width
        baseInfo.height = height
        shapeType = 'rect'
        pathData = `M0 0 H${width} V${height} H0 Z`
        baseInfo.scaleX = 1
        baseInfo.scaleY = 1
      } else if (id.includes('circle') && !id.includes('test')) {
        const rx = 30 * Math.abs(node.scaleX())
        const ry = 26 * Math.abs(node.scaleY())

        // 默认：未旋转的椭圆（中心在 node.x()+rx, node.y()+ry）
        shapeType = 'ellipse'
        pathData = `M${rx} 0 A${rx} ${ry} 0 1,0 ${rx - 0.01} 0 Z`
        baseInfo.radius = { x: rx, y: ry }
        baseInfo.radiusX = rx
        baseInfo.radiusY = ry
        baseInfo.x = node.x() + rx
        baseInfo.y = node.y() + ry
        baseInfo.scaleX = 1
        baseInfo.scaleY = 1

        // 处理旋转：将旋转烘焙到 pathData，避免后续再次旋转
        let rotation = node.attrs.rotation || 0
        if (isNaN(rotation)) rotation = 0
        // 归一化到 [0,360)
        if (rotation < 0) rotation = 360 + (rotation % 360)

        if (Math.abs(rotation % 360) >= 0.01) {
          // 将类型改为 path，并把旋转角度烘焙到坐标
          shapeType = 'path'
          baseInfo.rotation = 0
          baseInfo.scaleX = 1
          baseInfo.scaleY = 1

          const theta = (rotation * Math.PI) / 180
          const cos = Math.cos(theta)
          const sin = Math.sin(theta)

          // 以左上角(0,0)为原点，未旋转的圆心为 (rx, ry)
          const cx = rx
          const cy = ry

          // 旋转后的圆心，用于视觉核验（最终 x/y 保持为节点的平移量）
          const cxRot = cx * cos - cy * sin
          const cyRot = cx * sin + cy * cos

          // 采样多边形近似旋转后的椭圆（相对左上角坐标系）
          const n = 24
          let d = ''
          for (let i = 0; i <= n; i++) {
            const t = (2 * Math.PI * i) / n + (3 * Math.PI) / 2
            const ex = cx + rx * Math.cos(t - Math.PI / 2) // 从 (rx,0) 起点等价写法
            const ey = cy + ry * Math.sin(t - Math.PI / 2)
            const exRot = ex * cos - ey * sin
            const eyRot = ex * sin + ey * cos
            // 将路径坐标平移，使旋转后的圆心成为局部原点(0,0)
            const lx = exRot - cxRot
            const ly = eyRot - cyRot
            if (i === 0) d = `M${lx.toFixed(6)} ${ly.toFixed(6)}`
            else d += ` L${lx.toFixed(6)} ${ly.toFixed(6)}`
          }
          d += ' Z'
          pathData = d

          // 重要：此时 pathData 已包含旋转后的绝对局部坐标
          // x/y 只承担平移，不再进行旋转
          // 将全局平移设置为“左上角 + 旋转后圆心偏移”，从而把局部(0,0)对齐到真实圆心
          baseInfo.x = node.x() + cxRot
          baseInfo.y = node.y() + cyRot
        }
      } else if (id.includes('triangle') && !id.includes('test')) {
        shapeType = 'triangle'
        const width = 60 * Math.abs(node.scaleX())
        const height = 52 * Math.abs(node.scaleY())
        baseInfo.width = width + 90
        baseInfo.height = height + 78
        pathData = `M${width / 2} 0 L${width} ${height} L0 ${height} Z`
        baseInfo.x = node.x() + width / 2
        baseInfo.y = node.y() + (height * 2) / 3
        baseInfo.scaleX = 1
        baseInfo.scaleY = 1
      } else {
        shapeType = 'path'
      }

      // 对于复杂图形（Path类型），需要从创建时的原始参数中获取几何信息
      if (shapeType === 'diamond' || shapeType === 'heart' || shapeType === 'arrow') {
        let originalInfo = baseInfo

        // 尝试从路径边界框计算几何信息
        const bbox = node.getClientRect()

        // Path类型图形调试

        // 强制使用边界框信息计算坐标
        // 强制使用边界框计算坐标
        originalInfo = {
          ...baseInfo,
          x: bbox.x + bbox.width / 2, // 中心点坐标
          y: bbox.y + bbox.height / 2,
          width: bbox.width,
          height: bbox.height,
        }
        // 边界框计算结果

        // 识别的图形类型

        const result = { ...originalInfo, type: shapeType, pathData }
        console.log('✅ extractShapeInfo函数转换后result(path类型):', result)
        return result
      } else {
        // 其他Path类型
        const otherPathResult = { ...baseInfo, type: shapeType, pathData }
        console.log('✅ extractShapeInfo函数转换后result(其他path类型):', otherPathResult)
        return otherPathResult
      }
    }

    // 特殊图形类型的识别（非Path类型）
    if (id.includes('triangle')) {
      shapeType = 'triangle'
    } else if (id.includes('pentagon')) {
      shapeType = 'pentagon'
    } else if (id.includes('hexagon')) {
      shapeType = 'hexagon'
    } else if (id.includes('star')) {
      shapeType = 'star'
    } else if (id.includes('ellipse')) {
      shapeType = 'ellipse'
    } else if (className === 'RegularPolygon') {
      // 根据边数判断多边形类型
      const sides = (node as KonvaNodeWithProps & { sides?: () => number }).sides
        ? (node as KonvaNodeWithProps & { sides?: () => number }).sides()
        : 3
      if (sides === 3) shapeType = 'triangle'
      else if (sides === 5) shapeType = 'pentagon'
      else if (sides === 6) shapeType = 'hexagon'
      else shapeType = 'polygon'
    }

    // 识别的图形类型

    // 🔥 修复：为所有图形类型生成pathData，确保布尔组能正常工作
    pathData = ''

    try {
      // 根据图形类型生成对应的pathData
      if (className === 'Circle') {
        // 圆形：生成椭圆路径
        const radius = baseInfo.radius || Math.min(baseInfo.width, baseInfo.height) / 2
        const cx = radius
        const cy = radius
        pathData = `M${cx},${cy} m-${radius},0 a${radius},${radius} 0 1,0 ${
          radius * 2
        },0 a${radius},${radius} 0 1,0 -${radius * 2},0`
      } else if (className === 'Rect') {
        // 矩形：生成矩形路径
        const width = baseInfo.width || 60
        const height = baseInfo.height || 52
        pathData = `M0 0 H${width} V${height} H0 Z`
      } else if (className === 'Ellipse') {
        // 椭圆：生成椭圆路径
        const radiusX = baseInfo.radiusX || baseInfo.width / 2 || 30
        const radiusY = baseInfo.radiusY || baseInfo.height / 2 || 26
        const cx = radiusX
        const cy = radiusY
        pathData = `M${cx},${cy} m-${radiusX},0 a${radiusX},${radiusY} 0 1,0 ${
          radiusX * 2
        },0 a${radiusX},${radiusY} 0 1,0 -${radiusX * 2},0`
      } else if (className === 'RegularPolygon') {
        // 正多边形：生成多边形路径
        const sides = (node as KonvaNodeWithProps & { sides?: () => number }).sides
          ? (node as KonvaNodeWithProps & { sides?: () => number }).sides()
          : 3
        const radius = Math.min(baseInfo.width, baseInfo.height) / 2 || 30
        const points = []
        for (let i = 0; i < sides; i++) {
          const angle = (i * 2 * Math.PI) / sides - Math.PI / 2
          const x = radius + radius * Math.cos(angle)
          const y = radius + radius * Math.sin(angle)
          points.push(`${x} ${y}`)
        }
        pathData = `M${points[0]} L${points.slice(1).join(' L')} Z`
      }

      console.log(`🔧 为${shapeType}图形生成pathData:`, pathData)
    } catch (error) {
      console.warn(`⚠️ 为${shapeType}生成pathData失败:`, error)
      pathData = ''
    }

    const finalResult = { ...baseInfo, type: shapeType, pathData }
    console.log('✅ extractShapeInfo函数转换后result(最终):', finalResult)
    return finalResult
  }

  backgroundLayer: Konva.Layer | null = null

  // 虚拟化渲染相关
  private visibilityUpdateTimer: number | null = null
  private readonly VISIBILITY_UPDATE_DELAY = 16 // 约60fps

  // 导航相关
  private navigationKeyHandler: ((e: KeyboardEvent) => void) | null = null
  /**
   * 初始化 Konva 画布
   */
  private initKonva(container: HTMLElement) {
    // 防止重复初始化
    if (this.stage) return

    // 获取容器尺寸，支持自适应
    const containerRect = container.getBoundingClientRect()
    const width = containerRect.width || window.innerWidth - 100
    const height = containerRect.height || window.innerHeight - 200

    this.stage = new Konva.Stage({
      container: container as HTMLDivElement,
      width,
      height,
      draggable: false, // 禁用stage默认拖拽，我们自己实现
    })

    // 暴露stage实例和allElements到全局，供LayerPanel访问
    ;(window as any).globalStage = this.stage
    ;(window as any).allElements = allElements
    ;(window as any).__canvasSetLocked = (node: Konva.Node, locked: boolean) => {
      this.setNodeLocked(node, locked)
    }

    // 🔥 新增：暴露Canvas实例到全局，供布尔组访问
    ;(window as any).globalCanvasInstance = this
    // 创建背景层（网格）
    this.backgroundLayer = new Konva.Layer()
    this.stage.add(this.backgroundLayer)
    this.createGridBackground()

    this.layer = new Konva.Layer()
    // 背景图分组（承载所有背景图片节点）
    this.backgroundImagesGroup = new Konva.Group({
      id: 'background-images-group',
      name: 'background-group',
    })
    this.layer.add(this.backgroundImagesGroup)
    // 永远放在最底层（在 main layer 内部的最下方）
    this.backgroundImagesGroup.moveToBottom()

    this.stage.add(this.layer)

    // 创建辅助线图层（在主图层之上）
    this.guidesLayer = new Konva.Layer({ id: 'guides-layer' })
    this.stage.add(this.guidesLayer)

    // 创建辅助线组
    this.guideLines = new Konva.Group()
    this.guidesLayer.add(this.guideLines)

    this.transformer = new Konva.Transformer({
      // 启用缩放和旋转约束
      enabledAnchors: [
        'top-left',
        'top-center',
        'top-right',
        'middle-right',
        'middle-left',
        'bottom-left',
        'bottom-center',
        'bottom-right',
      ],
      // 自定义变换控制
      boundBoxFunc: (oldBox, newBox) => this.constrainTransform(oldBox, newBox),
      rotateAnchorOffset: 60,
      anchorSize: 8,
      borderDash: [3, 3],
    })
    // 将 Transformer 放到 guidesLayer，以确保永远在图形之上
    this.guidesLayer.add(this.transformer)
    this.transformer.moveToTop()

    // 绑定Transformer事件监听
    this.bindTransformerEvents()

    // 绑定键盘事件
    this.bindKeyboardEvents()

    // 钢笔创建模式下全局禁止其他图形拖拽
    this.stage.on('dragstart', e => {
      try {
        if (activeTool.value === 'pen' && penMode.value === 'create') {
          const target = e.target as Konva.Node
          if (target && target !== this.stage) {
            target.stopDrag()
            ;(e as any).cancelBubble = true
          }
        }
      } catch (err) {
        // noop
      }
    })
    // 添加复制粘贴功能
    this.bindCopyPasteEvents()

    // 添加点击事件监听器
    this.stage.on('click tap', e => {
      // 手形工具：不进行任何选择操作
      if (this.state.currentTool === 'hand') {
        ;(e as any).cancelBubble = true
        return
      }
      // console.log(`🎯 Stage点击事件触发，目标:`, e.target.getClassName(), e.target.id())

      // 如果点击的是舞台本身，取消选择
      if (e.target === this.stage) {
        // console.log(`🎯 点击了舞台背景，清除选择`)

        this.transformer!.nodes([])
        this.layer!.draw()
        // 通知布尔运算面板更新选择状态
        this.updateSelectionStatus([])
        return
      }

      // 如果点击的是图形，处理选择
      if (e.target.className === 'Path' || e.target.hasName('shape')) {
        const currentNodes = this.transformer!.nodes()
        const clickedNode = e.target

        // console.log(`🎯 点击了图形:`, clickedNode.id(), `当前选中数量: ${currentNodes.length}`)

        // 检查是否已经选中了这个图形
        const isAlreadySelected = currentNodes.includes(clickedNode)
        // console.log(`🎯 图形是否已选中: ${isAlreadySelected}`)

        // 检查Ctrl/Cmd键状态 - 使用多种方式确保准确性
        const isMultiSelectMode = e.evt.ctrlKey || e.evt.metaKey || this.state.isCtrlPressed
        // console.log(
        //   `🎯 多选模式检查: e.evt.ctrlKey=${e.evt.ctrlKey}, e.evt.metaKey=${e.evt.metaKey}, state.isCtrlPressed=${this.state.isCtrlPressed}, 结果=${isMultiSelectMode}`
        // )

        if (isMultiSelectMode) {
          // Ctrl/Cmd + 点击：多选模式
          // console.log(
          //   `🎯 多选模式详细检查: 已选中=${isAlreadySelected}, 当前数量=${currentNodes.length}`
          // )

          if (isAlreadySelected && currentNodes.length > 1) {
            // 只有在多选状态下才取消选择单个图形
            const newNodes = currentNodes.filter(node => node !== clickedNode)
            // console.log(`🎯 从多选中移除图形，剩余节点数: ${newNodes.length}`)
            this.transformer!.nodes(newNodes)
            this.updateSelectionStatus(newNodes)
          } else if (isAlreadySelected && currentNodes.length === 1) {
            // 如果只选中了一个图形，Ctrl+点击保持选中状态
            // console.log(`🎯 单选状态下Ctrl+点击同一图形，保持选中状态`)
            // 不做任何改变，保持当前选择
          } else if (!isAlreadySelected) {
            // 添加到选择
            const newNodes = [...currentNodes, clickedNode]
            console.log(
              `🎯 添加新图形到选择，从 ${currentNodes.length} 个增加到 ${newNodes.length} 个`
            )
            console.log(
              `🎯 选中的图形ID列表:`,
              newNodes.map(node => node.id())
            )
            this.transformer!.nodes(newNodes)
            this.updateSelectionStatus(newNodes)
          } else {
            console.log(`🎯 多选模式未处理的情况`)
          }
        } else {
          // 普通点击：只选择当前图形
          // console.log(`🎯 普通选择模式，选择单个节点`)

          this.transformer!.nodes([clickedNode])
          this.updateSelectionStatus([clickedNode])
        }

        this.layer!.draw()
      }
    })

    // 支持外部请求选择某个节点
    document.addEventListener('external-select', (ev: Event) => {
      const ce = ev as CustomEvent<{ nodeId: string }>
      const nodeId = ce?.detail?.nodeId
      if (!nodeId || !this.layer || !this.transformer) return
      const node = this.layer.findOne(`#${nodeId}`)
      if (node) {
        if (node instanceof Konva.Shape) this.bindDragEvents(node)
        this.transformer.nodes([node])
        this.layer.draw()
        this.updateSelectionStatus([node])
      }
    })
    document.addEventListener('layer-action', this._onLayerAction)
    // 初始化 Path 模块
    Path.setup(this.layer, this.transformer, this.stage)

    this.group = new Group(this.stage, this.layer, this.transformer)

    // 添加鼠标事件监听器
    this.stage.on('mousedown', this.handleKonvaMouseDown)
    // 在舞台级别监听拖拽以保障任何节点拖动时都刷新标尺
    this.stage.on('dragmove', () => this.drawRulers())
    this.stage.on('dragend', () => this.drawRulers())

    // 添加无限画布相关事件监听器
    this.setupInfiniteCanvasEvents()

    // 添加导航快捷键
    this.setupNavigationShortcuts()

    this.layer.draw()
    // 通知如钢笔画布已就绪
    const readyEvent = new CustomEvent('canvas-ready', {
      detail: { stage: this.stage, layer: this.layer },
    })
    document.dispatchEvent(readyEvent)
    registerKonva(this.stage!, this.layer!)
    // rulers: listen for toggle events and initial draw
    this.toggleRulersHandler = (e: CustomEvent) => {
      const detail = (e as any).detail || {}
      const enabled = typeof detail.enabled === 'boolean' ? detail.enabled : !this.enableRulers
      this.enableRulers = enabled
      this.drawRulers()
    }
    document.addEventListener('toggle-rulers', this.toggleRulersHandler as EventListener)
    this.drawRulers()
    // console.log('✅ Konva 初始化完成')
  }

  private generateUniqueId(originalId: string): string {
    const prefix = originalId.split('-')[0] // 提取原始 ID 的前缀，如 "circle"
    return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
  }
  private bindCopyPasteEvents() {
    document.addEventListener('keydown', e => {
      // 检查是否按下 Ctrl/Cmd（用于复制和粘贴）
      const isCtrlOrCmd = e.ctrlKey || e.metaKey

      // 复制 (Ctrl/Cmd + C)
      if (isCtrlOrCmd && (e.key === 'c' || e.key === 'C')) {
        const selectedNodes = this.transformer!.nodes()
        if (selectedNodes.length === 0) {
          console.log('📋 无选中图形，无法复制')
          return
        }

        // 存储复制的节点数据
        this.copiedNodes = selectedNodes.map(node => {
          const clone = node.clone({
            id: this.generateUniqueId(node.id()), // 使用带前缀的唯一 ID
            x: node.x() + 20,
            y: node.y() + 20,
          })
          return clone
        })
        console.log(`📋 复制了 ${this.copiedNodes.length} 个图形`)
      }

      // 粘贴 (Ctrl/Cmd + V)
      if (isCtrlOrCmd && (e.key === 'v' || e.key === 'V')) {
        if (!this.copiedNodes || this.copiedNodes.length === 0) {
          console.log('📋 无复制内容，无法粘贴')
          return
        }

        // 将复制的节点添加到图层
        const newNodes = this.copiedNodes.map(node => {
          const clone = node.clone({
            id: this.generateUniqueId(node.id()), // 再次确保新 ID
            x: node.x() + 20,
            y: node.y() + 20,
          })
          this.layer!.add(clone)
          console.log(`📋 粘贴图形: ${clone.id()}`)
          return clone
        })

        // 更新 transformer 和选择状态
        this.transformer!.nodes(newNodes)
        this.updateSelectionStatus(newNodes)
        this.layer!.draw()
        console.log(`📋 粘贴了 ${newNodes.length} 个图形`)
      }

      // 删除 (Delete 键)
      if (e.key === 'Delete') {
        const selectedNodes = this.transformer!.nodes()
        if (selectedNodes.length === 0) {
          console.log('🗑️ 无选中图形，无法删除')
          return
        }

        // 移除选中的节点
        selectedNodes.forEach(node => {
          console.log(`🗑️ 删除图形: ${node.id()}`)
          node.destroy() // 从图层中移除节点
        })

        // 清空 transformer 选择
        this.transformer!.nodes([])
        this.updateSelectionStatus([])
        this.layer!.draw()
        console.log(`🗑️ 删除了 ${selectedNodes.length} 个图形`)
      }
    })
  }
  // 工具：根据舞台尺寸做 contain 缩放（可选）
  private fitImageSizeToStage(img: HTMLImageElement) {
    if (!this.stage) return { width: img.width, height: img.height, x: 0, y: 0 }
    const maxW = this.stage.width()
    const maxH = this.stage.height()
    const scale = Math.min(maxW / img.width, maxH / img.height, 1)
    const w = Math.round(img.width * scale)
    const h = Math.round(img.height * scale)
    // 居中放置
    const x = Math.round((maxW - w) / 2)
    const y = Math.round((maxH - h) / 2)
    return { width: w, height: h, x, y }
  }
  // 核心：从 File 导入背景图
  public importBackgroundImageFromFile(file: File, fit: 'contain' | 'none' = 'contain') {
    return new Promise<void>((resolve, reject) => {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => {
        try {
          const id = `bg-${Date.now()}-${Math.random().toString(16).slice(2)}`
          const size =
            fit === 'contain'
              ? this.fitImageSizeToStage(img)
              : { width: img.width, height: img.height, x: 0, y: 0 }

          // 使用历史记录包装导入操作
          executeWithHistory(`导入图片 ${file.name}`, () => {
            // 创建图片元素数据，传递图片对象用于base64转换
            const imageElement = this.createImageElementData(id, url, size, file.name, img)

            // 添加到状态管理系统
            addElement(imageElement)

            // 创建Konva图片对象用于渲染
            const konvaImage = new Konva.Image({
              id,
              name: 'shape',
              image: img,
              x: size.x,
              y: size.y,
              width: size.width,
              height: size.height,
              draggable: true, // 默认可拖拽
              visible: true,
              listening: true,
            })
            // 自定义属性存一下源（用于图层面板/回显）
            konvaImage.setAttr('src', url)
            konvaImage.setAttr('isBackground', true)
            konvaImage.setAttr('locked', false)
            // 绑定已有的拖拽同步逻辑
            this.bindDragEvents(konvaImage)

            // 加入背景分组
            this.backgroundImagesGroup?.add(konvaImage)
            // 确保分组在最底层（即使后续有其他 add 操作）
            this.backgroundImagesGroup?.moveToBottom()

            // 重绘并同步到面板
            this.layer?.draw()
            this.undateLayer() // 刷新 allElements -> 触发 layer-panel-update
          })

          resolve()
        } catch (err) {
          reject(err)
        }
      }
      img.onerror = reject
      img.src = url
    })
  }

  // 将图片转换为base64格式
  private imageToBase64(img: HTMLImageElement): string {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    ctx?.drawImage(img, 0, 0)
    return canvas.toDataURL('image/png')
  }

  // 创建图片元素数据
  private createImageElementData(
    id: string,
    src: string,
    size: { x: number; y: number; width: number; height: number },
    fileName: string,
    img?: HTMLImageElement
  ) {
    // 如果提供了图片对象，尝试转换为base64以确保持久性
    const persistentSrc = img ? this.imageToBase64(img) : src

    return {
      id,
      type: 'image' as const,
      name: fileName,
      attrs: {
        src: persistentSrc,
        width: size.width,
        height: size.height,
      },
      style: {
        opacity: 1,
      },
      transform: {
        x: size.x,
        y: size.y,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      layerId: 'default-layer',
      visible: true,
      locked: false,
      metadata: {
        isBackground: true,
        originalFileName: fileName,
        originalBlobUrl: src, // 保留原始blob URL作为备用
      },
    }
  }

  // 设置无限画布事件监听器
  private setupInfiniteCanvasEvents() {
    if (!this.stage) return

    // 鼠标滚轮：默认垂直平移；按住 Ctrl/Cmd + 滚轮 才缩放
    this.stage.on('wheel', e => {
      e.evt.preventDefault()
      const withCtrl = e.evt.ctrlKey || e.evt.metaKey

      if (withCtrl) {
        // 缩放
        const oldScale = this.stage!.scaleX()
        const pointer = this.stage!.getPointerPosition()!
        const mousePointTo = {
          x: (pointer.x - this.stage!.x()) / oldScale,
          y: (pointer.y - this.stage!.y()) / oldScale,
        }
        const scaleBy = 1.1
        const direction = e.evt.deltaY > 0 ? -1 : 1
        const newScale = direction > 0 ? oldScale * scaleBy : oldScale / scaleBy
        const clampedScale = Math.max(0.1, Math.min(5, newScale))
        this.stage!.scale({ x: clampedScale, y: clampedScale })
        const newPos = {
          x: pointer.x - mousePointTo.x * clampedScale,
          y: pointer.y - mousePointTo.y * clampedScale,
        }
        this.stage!.position(newPos)
        this.updateState({ scale: clampedScale, panX: newPos.x, panY: newPos.y })
      } else {
        // 垂直平移
        const deltaY = e.evt.deltaY || 0
        const newPos = {
          x: this.stage!.x(),
          y: this.stage!.y() - deltaY,
        }
        this.stage!.position(newPos)
        this.updateState({ panX: newPos.x, panY: newPos.y })
      }

      // 可见性、网格与刻度同步更新
      this.throttledUpdateVisibility()
      this.createGridBackground()
      this.drawRulers()
    })

    // 空格键 + 鼠标拖拽平移
    let spacePressed = false

    window.addEventListener('keydown', e => {
      if (e.code === 'Space' && !spacePressed) {
        spacePressed = true
        applyCursor(this.stage!.container(), 'grab')
      }
    })

    window.addEventListener('keyup', e => {
      if (e.code === 'Space') {
        spacePressed = false
        applyCursor(this.stage!.container(), this.state.currentTool === 'hand' ? 'grab' : 'default')
        this.updateState({ isPanning: false, lastPanPoint: null })
      }
    })

    // 鼠标拖拽平移（当按住空格键时）
    this.stage.on('mousedown', e => {
      if (spacePressed || this.state.currentTool === 'hand') {
        // 阻止 shape 自身拖拽在手形下触发
        if (
          e.target &&
          e.target !== this.stage &&
          typeof (e.target as any).draggable === 'function'
        ) {
          ;(e.target as any).draggable(false)
          this.handDisabledDraggableIds.add(e.target.id())
        }
        this.updateState({
          isPanning: true,
          lastPanPoint: this.stage!.getPointerPosition(),
        })
        applyCursor(this.stage!.container(), 'grabbing')
      }
    })

    this.stage.on('mousemove', _e => {
      if (this.state.isPanning && this.state.lastPanPoint) {
        const currentPoint = this.stage!.getPointerPosition()!
        const dx = currentPoint.x - this.state.lastPanPoint.x
        const dy = currentPoint.y - this.state.lastPanPoint.y

        const newPos = {
          x: this.stage!.x() + dx,
          y: this.stage!.y() + dy,
        }

        this.stage!.position(newPos)
        this.updateState({
          panX: newPos.x,
          panY: newPos.y,
          lastPanPoint: currentPoint,
        })

        // 触发虚拟化渲染更新
        this.throttledUpdateVisibility()
        // 更新网格背景
        this.createGridBackground()
        // 平移时同步更新刻度尺
        this.drawRulers()
      }
    })

    this.stage.on('mouseup', () => {
      if (this.state.isPanning) {
        this.updateState({ isPanning: false, lastPanPoint: null })
        applyCursor(
          this.stage!.container(),
          spacePressed || this.state.currentTool === 'hand' ? ('grab' as any) : 'default'
        )
        this.drawRulers()
      }
      // 在手形下，释放后恢复目标节点的拖拽状态（仅恢复之前禁用的）
      if (this.state.currentTool === 'hand' && this.handDisabledDraggableIds.size > 0) {
        const layer = this.layer || (this.stage!.children?.[1] as Konva.Layer)
        const children = (layer?.children || []).filter(
          (child: Konva.Node) => child !== this.transformer
        )
        children.forEach((child: any) => {
          if (this.handDisabledDraggableIds.has(child.id())) {
            if (typeof child.draggable === 'function') child.draggable(true)
          }
        })
        this.handDisabledDraggableIds.clear()
      }
    })
  }

  // ---- ruler implementation ----
  private getStageScale(): number {
    return this.stage ? this.stage.scaleX() : 1
  }
  private getStagePosition(): { x: number; y: number } {
    return this.stage ? this.stage.position() : { x: 0, y: 0 }
  }
  private getViewportSize(): { width: number; height: number } {
    if (!this.stage) return { width: 0, height: 0 }
    return { width: this.stage.width(), height: this.stage.height() }
  }
  private getStepByZoom(zoom: number): number {
    const steps = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000]
    const step = 50 / Math.max(zoom, 0.0001)
    for (let i = 0; i < steps.length; i++) if (steps[i] >= step) return steps[i]
    return steps[0]
  }
  private nearestPixel(v: number): number {
    return Math.round(v) + 0.5
  }
  private drawRulers() {
    if (!this.enableRulers) return
    const top = this.topRulerCanvas
    const left = this.leftRulerCanvas
    if (!top && !left) return
    const { width: vpW, height: vpH } = this.getViewportSize()
    const scale = this.getStageScale()
    const pos = this.getStagePosition()

    if (top) {
      const dpr = window.devicePixelRatio || 1
      const cssH = this.rulerWidth
      top.width = Math.max(1, Math.floor(vpW * dpr))
      top.height = Math.max(1, Math.floor(cssH * dpr))
      top.style.width = vpW + 'px'
      top.style.height = cssH + 'px'
      const ctx = top.getContext('2d')!
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // background
      ctx.clearRect(0, 0, vpW, cssH)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, vpW, cssH)
      // border bottom
      ctx.strokeStyle = '#e6e6e6'
      ctx.beginPath()
      ctx.moveTo(0, cssH + 0.5)
      ctx.lineTo(vpW, cssH + 0.5)
      ctx.stroke()
      ctx.closePath()
      // selection highlight bands (draw before ticks so ticks stay on top)
      try {
        if (this.transformer && this.transformer.nodes().length) {
          const rects = this.transformer
            .nodes()
            .map(n => n.getClientRect({ skipTransform: false, relativeTo: this.layer! }))
          const intervals: Array<[number, number]> = rects.map(bb => [bb.x, bb.x + bb.width])
          intervals.sort((a, b) => a[0] - b[0])
          const merged: Array<[number, number]> = []
          for (const it of intervals) {
            if (!merged.length || it[0] > merged[merged.length - 1][1])
              merged.push([...it] as [number, number])
            else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], it[1])
          }
          ctx.fillStyle = '#F0E8FD'
          for (const [minX, maxX] of merged) {
            // map from stage coordinates to viewport coordinates
            const x1 = minX * scale + pos.x
            const x2 = maxX * scale + pos.x
            ctx.fillRect(x1, 0, Math.max(0, x2 - x1), cssH)
          }
        }
      } catch {}
      // ticks
      const stepScene = this.getStepByZoom(scale)
      const viewMinXScene = -pos.x / Math.max(scale, 0.0001)
      const viewMaxXScene = (vpW - pos.x) / Math.max(scale, 0.0001)
      const start = Math.floor(viewMinXScene / stepScene) * stepScene
      const end = Math.ceil(viewMaxXScene / stepScene) * stepScene
      const minor = Math.max(2, Math.floor(stepScene / 10))
      const markSize = 6
      const majorSize = 10
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.font = '10px system-ui, -apple-system, Segoe UI, Roboto, Arial'
      ctx.fillStyle = '#666'
      ctx.strokeStyle = '#c1c1c1'
      // minor ticks
      for (let xScene = start; xScene <= end; xScene += stepScene / minor) {
        const isMajor = Math.abs(xScene % stepScene) < 1e-6
        const xView = xScene * scale + pos.x
        const px = this.nearestPixel(xView)
        ctx.beginPath()
        ctx.moveTo(px, cssH - (isMajor ? majorSize : markSize))
        ctx.lineTo(px, cssH)
        ctx.stroke()
        ctx.closePath()
        if (isMajor) {
          ctx.fillText(String(Math.round(xScene)), xView, cssH - majorSize - 2)
        }
      }
    }

    if (left) {
      const dpr = window.devicePixelRatio || 1
      const cssW = this.rulerWidth
      left.width = Math.max(1, Math.floor(cssW * dpr))
      left.height = Math.max(1, Math.floor(vpH * dpr))
      left.style.width = cssW + 'px'
      left.style.height = vpH + 'px'
      const ctx = left.getContext('2d')!
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // background
      ctx.clearRect(0, 0, cssW, vpH)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, cssW, vpH)
      // border right
      ctx.strokeStyle = '#e6e6e6'
      ctx.beginPath()
      ctx.moveTo(cssW + 0.5, 0)
      ctx.lineTo(cssW + 0.5, vpH)
      ctx.stroke()
      ctx.closePath()
      // selection highlight bands (draw before ticks so ticks stay on top)
      try {
        if (this.transformer && this.transformer.nodes().length) {
          const rects = this.transformer
            .nodes()
            .map(n => n.getClientRect({ skipTransform: false, relativeTo: this.layer! }))
          const intervals: Array<[number, number]> = rects.map(bb => [bb.y, bb.y + bb.height])
          intervals.sort((a, b) => a[0] - b[0])
          const merged: Array<[number, number]> = []
          for (const it of intervals) {
            if (!merged.length || it[0] > merged[merged.length - 1][1])
              merged.push([...it] as [number, number])
            else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], it[1])
          }
          ctx.fillStyle = '#F0E8FD'
          for (const [minY, maxY] of merged) {
            // map from stage coordinates to viewport coordinates
            const y1 = minY * scale + pos.y
            const y2 = maxY * scale + pos.y
            ctx.fillRect(0, y1, cssW, Math.max(0, y2 - y1))
          }
        }
      } catch {}
      // ticks
      const stepScene = this.getStepByZoom(scale)
      const viewMinYScene = -pos.y / Math.max(scale, 0.0001)
      const viewMaxYScene = (vpH - pos.y) / Math.max(scale, 0.0001)
      const start = Math.floor(viewMinYScene / stepScene) * stepScene
      const end = Math.ceil(viewMaxYScene / stepScene) * stepScene
      const minor = Math.max(2, Math.floor(stepScene / 10))
      const markSize = 6
      const majorSize = 10
      ctx.textAlign = 'center'
      ctx.font = '10px system-ui, -apple-system, Segoe UI, Roboto, Arial'
      ctx.fillStyle = '#666'
      ctx.strokeStyle = '#c1c1c1'
      for (let yScene = start; yScene <= end; yScene += stepScene / minor) {
        const isMajor = Math.abs(yScene % stepScene) < 1e-6
        const yView = yScene * scale + pos.y
        const py = this.nearestPixel(yView)
        ctx.beginPath()
        ctx.moveTo(cssW - (isMajor ? majorSize : markSize), py)
        ctx.lineTo(cssW, py)
        ctx.stroke()
        ctx.closePath()
        if (isMajor) {
          ctx.save()
          // Move text further left to avoid overlap with toolbar
          ctx.translate(cssW - majorSize, yView)
          ctx.rotate(-Math.PI / 2)
          ctx.fillText(String(Math.round(yScene)), 0, -2)
          ctx.restore()
        }
      }
    }
  }
  // 统一设置节点锁定/解锁（适用于 Image/Path/Rect/Group 等）
  private setNodeLocked(node: Konva.Node, locked: boolean) {
    node.setAttr('locked', locked)

    // 1) 不能拖拽
    if ((node as any).draggable) (node as any).draggable(!locked)

    // 2) 不参与任何命中（点击/hover/transform 选择）
    node.listening(!locked)

    // 3) 如果已在 Transformer 里，锁定时把它移除
    if (locked && this.transformer) {
      const cur = this.transformer.nodes()
      const next = cur.filter(n => n !== node)
      if (next.length !== cur.length) {
        this.transformer.nodes(next)
        this.layer?.draw()
      }
    }

    // 4) 可选：为性能关闭完美命中（不是必须）
    // node.perfectDrawEnabled(!locked)

    node.getLayer()?.batchDraw()
    //5)同步到全局状态，防止后续reconcile覆盖锁定状态
    try {
      updateElement(node.id(), { locked })
      this.undateLayer()
    } catch {
      // ignore optional store sync errors
    }
  }

  // 将Konva图形同步到全局状态（完整版）
  private syncKonvaToGlobalState(konvaNode: Konva.Node) {
    // ========= helpers =========
    const num = (v: any, d = 0) => {
      const n = Number(v)
      return Number.isFinite(n) ? n : d
    }
    const mapKonvaType = (cls: string): ElementData['type'] => {
      const k = String(cls || '').toLowerCase()
      switch (k) {
        case 'text':
          return 'text'
        case 'rect':
          return 'rectangle'
        case 'circle':
          return 'circle'
        case 'ellipse':
          return 'ellipse'
        case 'line':
          return 'line'
        case 'path':
          return 'path'
        case 'image':
          return 'image'
        case 'group':
          return 'group'
        default:
          return 'group'
      }
    }

    // ========= 1) 统一 ID =========
    let elementId = konvaNode.id()
    if (!elementId) {
      elementId = `node_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      konvaNode.id(elementId)
    }

    // ========= 2) 类型映射 =========
    const className = (konvaNode as any).getClassName?.() ?? (konvaNode as any).className ?? ''
    const type = mapKonvaType(className)

    // ========= 3) 变换（走 API）=========
    const tx = num((konvaNode as any).x?.())
    const ty = num((konvaNode as any).y?.())
    const sx = num((konvaNode as any).scaleX?.(), 1)
    const sy = num((konvaNode as any).scaleY?.(), 1)
    const rot = num((konvaNode as any).rotation?.())

    // ========= 4) 分类型抽取 attrs/style =========
    let attrs: Record<string, any> = {}
    let style: Record<string, any> = {}

    if (type === 'text' && konvaNode instanceof Konva.Text) {
      const node = konvaNode as Konva.Text
      attrs = {
        text: node.text(),
        fontSize: num(node.fontSize(), 16),
        fontFamily: String(node.fontFamily() || 'Arial'),
        // 拆分 fontStyle 方便面板使用
        fontWeight: /bold/i.test(node.fontStyle()) ? 'bold' : 'normal',
        fontStyle: /italic/i.test(node.fontStyle()) ? 'italic' : 'normal',
        width: num(node.width(), 160),
        height: num(node.height(), 40),
        align: (node.align?.() as any) ?? 'left',
        verticalAlign: (node.verticalAlign?.() as any) ?? 'top',
        wrap: (node.wrap?.() as any) ?? 'word',
        padding: num(node.padding?.(), 2),
        lineHeight: num(node.lineHeight?.(), 1.2),
      }
      style = {
        fill: String(node.fill() || '#111'),
        opacity: num(node.opacity(), 1),
        ...(node.stroke?.() ? { stroke: String(node.stroke()) } : {}),
        ...(Number(node.strokeWidth?.()) ? { strokeWidth: num(node.strokeWidth()) } : {}),
      }
    } else if (type === 'rectangle' && konvaNode instanceof Konva.Rect) {
      const node = konvaNode as Konva.Rect
      attrs = {
        width: num(node.width(), 0),
        height: num(node.height(), 0),
        rx: (node as any).cornerRadius?.() ?? 0,
      }
      style = {
        fill: node.fill?.() ?? null,
        stroke: node.stroke?.() ?? null,
        strokeWidth: num(node.strokeWidth?.(), 1),
        opacity: num(node.opacity?.(), 1),
      }
    } else if (type === 'circle' && konvaNode instanceof Konva.Circle) {
      const node = konvaNode as Konva.Circle
      attrs = { radius: num(node.radius(), 0) }
      style = {
        fill: node.fill?.() ?? null,
        stroke: node.stroke?.() ?? null,
        strokeWidth: num(node.strokeWidth?.(), 1),
        opacity: num(node.opacity?.(), 1),
      }
    } else if (type === 'ellipse' && konvaNode instanceof Konva.Ellipse) {
      const node = konvaNode as Konva.Ellipse
      attrs = {
        radiusX: num(node.radiusX?.(), 0),
        radiusY: num(node.radiusY?.(), 0),
      }
      style = {
        fill: node.fill?.() ?? null,
        stroke: node.stroke?.() ?? null,
        strokeWidth: num(node.strokeWidth?.(), 1),
        opacity: num(node.opacity?.(), 1),
      }
    } else if (type === 'line' && konvaNode instanceof Konva.Line) {
      const node = konvaNode as Konva.Line
      const closed = typeof node.closed === 'function' ? !!node.closed() : false
      attrs = {
        points: node.points(),
        closed,
        lineCap: (node as any).lineCap?.(),
        lineJoin: (node as any).lineJoin?.(),
        dash: (node as any).dash?.(),
        miterLimit: num((node as any).miterLimit?.(), undefined as any),
      }
      style = {
        stroke: node.stroke?.() ?? '#000',
        strokeWidth: num(node.strokeWidth?.(), 1),
        opacity: num(node.opacity?.(), 1),
        fill: closed ? node.fill?.() ?? null : null, // 开放折线默认不填充
      }
    } else if (type === 'path' && konvaNode instanceof Konva.Path) {
      const node = konvaNode as Konva.Path
      attrs = {
        d: String(node.data?.() || ''),
        // 如有自定义笔信息，同步
        penClosed: (node as any).getAttr?.('penClosed'),
        penPoints: (node as any).getAttr?.('penPoints'),
        penCompletedPaths: (node as any).getAttr?.('penCompletedPaths'),
      }
      style = {
        fill: node.fill?.() ?? null,
        stroke: node.stroke?.() ?? '#000',
        strokeWidth: num(node.strokeWidth?.(), 1),
        opacity: num(node.opacity?.(), 1),
      }
    } else if (type === 'image' && konvaNode instanceof Konva.Image) {
      const node = konvaNode as Konva.Image
      attrs = {
        width: num(node.width(), 0),
        height: num(node.height(), 0),
        src: (node as any).getAttr?.('src') ?? '',
      }
      style = { opacity: num(node.opacity?.(), 1) }
    } else {
      // group 或其它兜底
      style = { opacity: num((konvaNode as any).opacity?.(), 1) }
    }

    // ========= 5) 组装 ElementData =========
    const elementData: ElementData = {
      id: elementId,
      type,
      name: (konvaNode as any).name?.() || type,
      attrs,
      style,
      transform: { x: tx, y: ty, scaleX: sx, scaleY: sy, rotation: rot, skewX: 0, skewY: 0 },
      children: [],
      parentId: null,
      layerId: this.layer?.id?.() || 'default-layer',
      locked: !!(konvaNode as any).listening?.() === false, // 简易推断
      visible: (konvaNode as any).visible?.() ?? true,
      metadata: {},
    }

    // ========= 6) upsert =========
    const idx = elements.value.findIndex(el => el.id === elementId)
    if (idx === -1) {
      addElement(elementData) // 新增（通常会自动选中）
      setSelectedElements?.([elementId]) // 若不自动选中，手动选中
    } else {
      updateElement(elementId, elementData) // 更新
      setSelectedElements?.([elementId])
    }

    // ========= 7) 重绘 =========
    this.layer?.batchDraw()
  }

  handleKonvaMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    this.drawRulers()
    if (!this.stage) return
    // 如果是文本工具，创建文本
    if (this.state.currentTool === 'text') {
      const pos = this.stage.getPointerPosition()
      if (pos) {
        this.createTextAtPosition(pos.x, pos.y)
      }
      return
    }

    // 如果是移动工具，处理选择逻辑（手形禁用选择）
    if (this.state.currentTool === 'move') {
      const target = e.target
      if (target === this.stage) {
        // 点击空白区域，取消选择
        this.transformer?.nodes([])
        this.layer?.draw()
        // 同步更新全局状态
        setSelectedElements([])
        this.undateLayer() // 确保图层更新
        this.drawRulers()
      } else if (
        target.name() === 'editable-text' ||
        target.name() === 'custom-path' ||
        target.name() === 'text-element' ||
        target.className === 'Text'
      ) {
        // 选中文本或路径
        this.transformer?.nodes([target])
        this.layer?.draw()
        // 同步更新全局状态
        this.syncKonvaToGlobalState(target)
        this.undateLayer() // 确保图层更新
      }
      return
    }
    if (this.state.currentTool === 'hand') return
    // 手形工具：禁用其它点击逻辑（避免出现选择框/选中图形）
    if (this.state.currentTool === 'hand') {
      return
    }
  }
  // 将Konva节点转换为ElementData格式（修订版：统一类型映射、补齐各类型关键几何/文本字段、兼容半径/圆角/points）
  private convertKonvaNodesToElementData(nodes: Konva.Node[]): any[] {
    // 把 Konva 的类名映射为 store 里的 type
    const typeMap: Record<string, string> = {
      Rect: 'rectangle',
      Line: 'line',
      Path: 'path',
      Circle: 'circle',
      Ellipse: 'ellipse',
      Text: 'text',
      Image: 'image',
      Group: 'group',
      Star: 'star',
      RegularPolygon: 'polygon',
    }

    return nodes.map(node => {
      const className = node.getClassName()
      const mappedType = typeMap[className] ?? className.toLowerCase()

      const scaleX = node.scaleX()
      const scaleY = node.scaleY()
      const isShape = 'fill' in node && 'stroke' in node && 'strokeWidth' in node

      // ---- 递归处理 Group 子节点 ----
      let children: any[] = []
      if (className === 'Group' && (node as any).children) {
        const realChildren = (node as any).children.filter((c: Konva.Node) => {
          const id = c.id()
          return id !== 'hit-rect' && id !== 'selection-rectangle' && id !== 'transformer'
        })
        children = this.convertKonvaNodesToElementData(realChildren as Konva.Node[])
      }

      // ---- 宽高的默认兜底（部分节点没有 width/height 方法）----
      let width = 60 * Math.abs(scaleX)
      let height = 52 * Math.abs(scaleY)
      if ((node as any).width && (node as any).height) {
        width = (node as any).width() * Math.abs(scaleX)
        height = (node as any).height() * Math.abs(scaleY)
      }

      // ---- Image 专用：带回 src 等 ----
      if (className === 'Image') {
        const src = node.getAttr('src') || ''
        return {
          id: node.id(),
          type: 'image',
          name: node.id(),
          attrs: {
            id: node.id(),
            name: node.id(),
            x: node.x(),
            y: node.y(),
            width,
            height,
            src,
            locked: node.getAttr('locked') || false,
            visible: node.visible() !== false,
            opacity: node.opacity() || 1,
          },
          className: 'image',
          style: { opacity: node.opacity() || 1 },
          transform: {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            scaleX,
            scaleY,
          },
          layerId: 'default-layer',
          locked: node.getAttr('locked') || false,
          visible: node.visible() !== false,
          children,
        }
      }

      // ---- Text 专用：带回文本与字体信息 ----
      if (className === 'Text') {
        const t = node as Konva.Text
        const styleStr = t.fontStyle()
        return {
          id: node.id(),
          type: 'text',
          className,
          attrs: {
            x: node.x(),
            y: node.y(),
            width,
            height,
            text: t.text(),
            fontSize: t.fontSize(),
            fontFamily: t.fontFamily(),
            fontWeight: /bold/i.test(styleStr) ? 'bold' : 'normal',
            fontStyle: /italic/i.test(styleStr) ? 'italic' : 'normal',
            fill: t.fill() || '#000000',
            stroke: t.stroke() || 'transparent',
            strokeWidth: t.strokeWidth() ?? 0,
            locked: node.getAttr('locked') || false,
            visible: node.visible() !== false,
            opacity: t.opacity() ?? 1,
          },
          style: { opacity: t.opacity() ?? 1 },
          transform: {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            scaleX,
            scaleY,
            skewX: (node as any).skewX?.() ?? 0,
            skewY: (node as any).skewY?.() ?? 0,
          },
          layerId: 'default-layer',
          locked: node.getAttr('locked') || false,
          visible: node.visible() !== false,
          children,
        }
      }

      // ---- Circle 专用：带回 radius（创建时用 radius）----
      if (className === 'Circle') {
        const c = node as Konva.Circle
        const r = c.radius()
        return {
          id: node.id(),
          type: 'circle',
          name: node.id(),
          attrs: {
            id: node.id(),
            name: node.id(),
            x: node.x(),
            y: node.y(),
            // 仍保留 width/height 给面板，但创建时我们会使用 radius
            width: r * 2 * Math.abs(scaleX),
            height: r * 2 * Math.abs(scaleY),
            radius: r,
            fill: (c as any).fill?.() || '#000000',
            stroke: (c as any).stroke?.() || 'transparent',
            strokeWidth: (c as any).strokeWidth?.() || 0,
            locked: node.getAttr('locked') || false,
            visible: node.visible() !== false,
            opacity: node.opacity() || 1,
          },
          className: 'circle',
          style: { opacity: node.opacity() || 1 },
          transform: {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            scaleX,
            scaleY,
          },
          layerId: 'default-layer',
          locked: node.getAttr('locked') || false,
          visible: node.visible() !== false,
          children,
        }
      }

      // ---- Ellipse 专用：带回 radiusX / radiusY----
      if (className === 'Ellipse') {
        const e = node as Konva.Ellipse
        const rx = e.radiusX()
        const ry = e.radiusY()
        return {
          id: node.id(),
          type: 'ellipse',
          name: node.id(),
          attrs: {
            id: node.id(),
            name: node.id(),
            x: node.x(),
            y: node.y(),
            width: rx * 2 * Math.abs(scaleX),
            height: ry * 2 * Math.abs(scaleY),
            radiusX: rx,
            radiusY: ry,
            fill: (e as any).fill?.() || '#000000',
            stroke: (e as any).stroke?.() || 'transparent',
            strokeWidth: (e as any).strokeWidth?.() || 0,
            locked: node.getAttr('locked') || false,
            visible: node.visible() !== false,
            opacity: node.opacity() || 1,
          },
          className: 'ellipse',
          style: { opacity: node.opacity() || 1 },
          transform: {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            scaleX,
            scaleY,
          },
          layerId: 'default-layer',
          locked: node.getAttr('locked') || false,
          visible: node.visible() !== false,
          children,
        }
      }

      // ---- Line 专用：带回 points ----
      if (className === 'Line') {
        const l = node as Konva.Line
        return {
          id: node.id(),
          type: 'line',
          name: node.id(),
          attrs: {
            id: node.id(),
            name: node.id(),
            x: node.x(),
            y: node.y(),
            width,
            height,
            points: l.points(),
            fill: (l as any).fill?.() ?? 'transparent',
            stroke: (l as any).stroke?.() || '#000000',
            strokeWidth: (l as any).strokeWidth?.() || 1,
            locked: node.getAttr('locked') || false,
            visible: node.visible() !== false,
            opacity: node.opacity() || 1,
          },
          className: 'line',
          style: { opacity: node.opacity() || 1 },
          transform: {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            scaleX,
            scaleY,
          },
          layerId: 'default-layer',
          locked: node.getAttr('locked') || false,
          visible: node.visible() !== false,
          children,
        }
      }

      // ---- Rect 专用：带回圆角（rx/ry）----
      if (className === 'Rect') {
        const r = node as Konva.Rect
        const cr = r.cornerRadius()
        const corner =
          typeof cr === 'number'
            ? { rx: cr, ry: cr }
            : Array.isArray(cr) && cr.length
            ? { rx: cr[0], ry: cr[0] }
            : {}
        return {
          id: node.id(),
          type: 'rectangle',
          name: node.id(),
          attrs: {
            id: node.id(),
            name: node.id(),
            x: node.x(),
            y: node.y(),
            width,
            height,
            ...corner,
            fill: (r as any).fill?.() || '#000000',
            stroke: (r as any).stroke?.() || 'transparent',
            strokeWidth: (r as any).strokeWidth?.() || 0,
            locked: node.getAttr('locked') || false,
            visible: node.visible() !== false,
            opacity: node.opacity() || 1,
          },
          className: 'rectangle',
          style: { opacity: node.opacity() || 1 },
          transform: {
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            scaleX,
            scaleY,
          },
          layerId: 'default-layer',
          locked: node.getAttr('locked') || false,
          visible: node.visible() !== false,
          children,
        }
      }

      // ---- 默认分支（包含 Path 等）：尽量带回通用样式；Path 额外返回 d ----
      return {
        id: node.id(),
        type: mappedType,
        name: node.id(),
        attrs: {
          id: node.id(),
          name: node.id(),
          x: node.x(),
          y: node.y(),
          width,
          height,
          fill: isShape ? (node as any).fill?.() || '#000000' : '#000000',
          stroke: isShape ? (node as any).stroke?.() || 'transparent' : 'transparent',
          strokeWidth: isShape ? (node as any).strokeWidth?.() || 0 : 0,
          locked: node.getAttr('locked') || false,
          visible: node.visible() !== false,
          opacity: node.opacity() || 1,
          ...(className === 'Path' ? { d: (node as Konva.Path).data() } : {}),
        },
        className: mappedType,
        style: { opacity: node.opacity() || 1 },
        transform: {
          x: node.x(),
          y: node.y(),
          rotation: node.rotation(),
          scaleX,
          scaleY,
        },
        layerId: 'default-layer',
        locked: node.getAttr('locked') || false,
        visible: node.visible() !== false,
        children,
      }
    })
  }

  groupSelected() {
    this.group.groupSelected(this.transformer.nodes())
    this.undateLayer()
  }
  ungroup() {
    this.group.ungroup(this.transformer.nodes())

    this.undateLayer()

    if (this.stage && this.stage.children[1]) {
      const konvaNodes = this.stage.children[1].children.filter(child => {
        const id = child.id()
        // 过滤系统节点 & 钢笔 overlay
        if (id === 'selection-rectangle' || id === 'hit-rect' || id === 'transformer') return false
        if (child.getAttr('penOverlay') === true) return false
        // 其它节点都要（包括 background-images-group 及其子节点）
        return true
      })
      // 只有当有节点时才更新allElements，避免覆盖钢笔工具的更新
      if (konvaNodes.length > 0) {
        allElements.value = this.convertKonvaNodesToElementData(konvaNodes)

        // 触发图层面板更新
        const layerPanelUpdateEvent = new CustomEvent('layer-panel-update', {
          detail: { elements: allElements.value },
        })
        document.dispatchEvent(layerPanelUpdateEvent)
      }
    }
  }
  setSelectedPath(shape: Konva.Path | null) {
    Path.setSelectedPath(shape.detail)

    const evt = new CustomEvent('external-select', { detail: { nodeId: shape.detail.id() } })
    document.dispatchEvent(evt)
  }
  private getSelectedNode(): Konva.Node | null {
    const t = this.transformer?.nodes?.()[0]
    if (t) return t
    if (this.currentSelectedId && this.stage) {
      return this.stage.findOne('#' + this.currentSelectedId) as Konva.Node
    }
    return null
  }

  // 🔥 防止循环调用的标记
  private static isExtractingKonvaData = false

  /**
   * 🔥 新增：批量获取Konva节点并提取图形数据
   * 用于布尔组实时获取最新的图形数据
   */
  public getKonvaNodesData(nodeIds: string[]): any[] {
    // 🔥 防止循环调用
    if (Canvas.isExtractingKonvaData) {
      console.warn('🚫 检测到循环调用，跳过Konva节点数据提取')
      return []
    }

    if (!this.stage || !this.layer) {
      console.warn('🚫 Canvas未初始化，无法获取Konva节点数据')
      return []
    }

    try {
      Canvas.isExtractingKonvaData = true
      const nodesData: any[] = []

      for (const nodeId of nodeIds) {
        try {
          // 在主图层中查找节点
          const node = this.stage.findOne('#' + nodeId) as Konva.Node

          if (node) {
            // 使用现有的extractShapeInfo方法提取数据
            const shapeData = this.extractShapeInfo(node)

            // 添加额外的元数据
            const enhancedData = {
              ...shapeData,
            }

            nodesData.push(enhancedData)

            console.log(`✅ 成功提取Konva节点数据: ${nodeId}`, {
              type: shapeData.type,
              position: { x: shapeData.x, y: shapeData.y },
              size: { width: shapeData.width, height: shapeData.height },
              hasPathData: !!shapeData.pathData,
            })
          } else {
            console.warn(`⚠️ 未找到Konva节点: ${nodeId}`)
          }
        } catch (error) {
          console.error(`❌ 提取Konva节点数据失败: ${nodeId}`, error)
        }
      }

      console.log(`🔄 批量提取Konva节点数据完成: ${nodesData.length}/${nodeIds.length}`)
      return nodesData
    } finally {
      // 🔥 确保总是重置标记，避免死锁
      Canvas.isExtractingKonvaData = false
    }
  }

  /**
   * 🔥 新增：获取单个Konva节点数据
   */
  public getKonvaNodeData(nodeId: string): any | null {
    const result = this.getKonvaNodesData([nodeId])
    return result.length > 0 ? result[0] : null
  }
  private _onLayerAction = (e: any) => {
    const t = e?.detail?.type
    if (t === 'moveUp') this.moveUp()
    else if (t === 'moveDown') this.moveDown()
    else if (t === 'moveToTop') this.moveToTop()
    else if (t === 'moveToBottom') this.moveToBottom()
  }
  moveUp() {
    const n = this.getSelectedNode()
    if (!n) return
    n.moveUp()

    this.updateLayer()
  }
  moveDown() {
    const n = this.getSelectedNode()
    if (!n) return
    n.moveDown()

    this.updateLayer()
  }
  moveToTop() {
    const n = this.getSelectedNode()
    if (!n) return
    n.moveToTop()

    this.updateLayer()
  }
  moveToBottom() {
    const n = this.getSelectedNode()
    if (!n) return
    n.moveToBottom()

    this.updateLayer()
  }

  updateLayer = this.undateLayer
  // ✅ 统一的图层列表刷新：首帧拿不到节点时自动下一帧重试；永远包含背景分组
  undateLayer() {
    // 保护：必须有 stage 和主绘制层
    if (!this.stage) return

    // 主绘制层：优先 this.layer；否则回退到 stage.children[1]
    const mainLayer =
      this.layer || ((this.stage.children && this.stage.children[1]) as Konva.Layer | undefined)
    if (!mainLayer) return

    // 背景分组：永远压到底部，并强制可见
    this.backgroundImagesGroup?.moveToBottom()

    // 过滤系统节点 & 钢笔覆盖层（不要用索引截断）
    const konvaNodes = (mainLayer.children || []).filter((child: Konva.Node) => {
      const id = typeof child.id === 'function' ? child.id() : ''
      // 系统/内部节点
      if (id === 'selection-rectangle' || id === 'hit-rect' || id === 'transformer') return false
      // 钢笔编辑覆盖物
      if (child.getAttr && child.getAttr('penOverlay') === true) return false
      if (child.getAttr && child.getAttr('penEditingHidden') === true) return false
      // 其它节点都要（包括 background-images-group 及其子节点；递归在 convert 里完成）
      return true
    })

    // ⚠️ 关键：这一帧可能还没挂到节点树，别清空面板；下一帧再试，避免空快照覆盖
    if (konvaNodes.length === 0) {
      requestAnimationFrame(() => this.undateLayer())
      return
    }

    // 递归转换（会把 Group 的子节点带上）
    const convertedElements = this.convertKonvaNodesToElementData(konvaNodes as any)

    // --- 智能去重（按 id）---
    const map = new Map<string, any>()
    for (const el of convertedElements) {
      if (!el?.id) continue
      const exist = map.get(el.id)
      if (!exist || (el.name && !exist.name)) map.set(el.id, el)
    }
    const uniqueElements = Array.from(map.values())

    // 同步到全局 & 通知图层面板
    allElements.value = uniqueElements
    document.dispatchEvent(
      new CustomEvent('layer-panel-update', { detail: { elements: uniqueElements } })
    )
  }

  makeComponent() {
    this.group.makeComponent()
  }
  combineLayer(blendMode: string) {
    this.group.combineLayer(blendMode)
    this.undateLayer()
  }

  /**
   * 约束变换：最小尺寸限制和Shift键保持比例
   */
  private constrainTransform(oldBox: TransformBox, newBox: TransformBox) {
    const minSize = this.MIN_SHAPE_SIZE

    // 应用最小尺寸限制
    if (newBox.width < minSize) {
      newBox.width = minSize
    }
    if (newBox.height < minSize) {
      newBox.height = minSize
    }

    // 如果按住Shift键，保持宽高比
    if (this.state.isShiftPressed) {
      const aspectRatio = oldBox.width / oldBox.height

      // 根据改变更大的维度来调整另一个维度
      if (Math.abs(newBox.width - oldBox.width) > Math.abs(newBox.height - oldBox.height)) {
        // 宽度变化更大，根据宽度调整高度
        newBox.height = newBox.width / aspectRatio
      } else {
        // 高度变化更大，根据高度调整宽度
        newBox.width = newBox.height * aspectRatio
      }
    }

    return newBox
  }

  /**
   * 绑定键盘事件监听
   */
  private bindKeyboardEvents() {
    if (this.keyboardEventsBound) return

    const handleKeyDown = (e: KeyboardEvent) => {
      const updates: Partial<CanvasState> = {}

      if (e.key === 'Shift' && !this.state.isShiftPressed) {
        updates.isShiftPressed = true
      }
      if ((e.key === 'Control' || e.key === 'Meta') && !this.state.isCtrlPressed) {
        updates.isCtrlPressed = true
      }
      if (e.key === 'Alt' && !this.state.isAltPressed) {
        updates.isAltPressed = true
      }

      if (Object.keys(updates).length > 0) {
        // console: reduce noise
        this.setState(updates)
      }

      // Delete/Backspace 删除当前选中的 Konva 节点，并同步到 elements，确保 reconcile 不再恢复
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.transformer && this.layer) {
        const nodes = this.transformer.nodes()
        if (nodes && nodes.length > 0) {
          e.preventDefault()
          const ids = nodes.map(n => n.id()).filter(Boolean) as string[]
          // 从 Konva 层移除节点
          nodes.forEach(n => n.destroy())
          this.layer.draw()
          // 从全局 elements 移除，避免下一轮 reconcile 恢复
          if (ids.length > 0) deleteElements(ids)
          // 清空 Transformer 选择
          this.transformer.nodes([])
          this.updateSelectionStatus([])
        }
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      const updates: Partial<CanvasState> = {}

      if (e.key === 'Shift' && this.state.isShiftPressed) {
        updates.isShiftPressed = false
      }
      if ((e.key === 'Control' || e.key === 'Meta') && this.state.isCtrlPressed) {
        updates.isCtrlPressed = false
      }
      if (e.key === 'Alt' && this.state.isAltPressed) {
        updates.isAltPressed = false
      }

      if (Object.keys(updates).length > 0) {
        console.log(`⌨️ 键盘释放事件，更新状态:`, updates)
        this.setState(updates)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('keyup', handleKeyUp)

    this.keyboardEventsBound = true
  }
  /**
   * 绑定Transformer事件监听器
   */
  private bindTransformerEvents() {
    if (!this.transformer) return

    // 绑定Transformer事件监听器

    // 🔥 变换开始事件 - 多图形支持
    this.transformer.on('transformstart', () => {
      const nodes = this.transformer!.nodes()
      if (nodes.length > 0) {
        // console.log(`🔄 Transformer: 开始变换 (${nodes.length}个图形)`)

        // 🔥 为每个图形触发变换开始事件
        nodes.forEach((node, index) => {
          const shape = node as Konva.Shape

          if (process.env.NODE_ENV === 'development') {
            // console.log(`🔄 处理图形变换开始 [${index + 1}/${nodes.length}]:`, {
            //   id: shape.id(),
            //   type: shape.getClassName(),
            // })
          }

          // 触发自定义事件
          this.dispatchTransformEvent('transformstart', shape, {
            x: shape.x(),
            y: shape.y(),
            scaleX: shape.scaleX(),
            scaleY: shape.scaleY(),
            rotation: this.normalizeAngle(shape.rotation()),
          })
        })
      }
    })

    // 变换进行中事件 - 实时监听变换数据变化
    this.transformer.on('transform', () => {
      const nodes = this.transformer!.nodes()
      if (nodes.length > 0) {
        const primaryShape = nodes[0] as Konva.Shape

        // 只对主图形应用角度吸附（性能优化）
        const activeAnchor = this.transformer!.getActiveAnchor()
        if (this.state.isShiftPressed && activeAnchor === 'rotater') {
          const currentRotation = primaryShape.rotation()
          const normalizedCurrentRotation = this.normalizeAngle(currentRotation)
          const snappedRotation = this.snapToAngle(currentRotation)
          const angularDistance = this.getAngularDistance(
            normalizedCurrentRotation,
            snappedRotation
          )

          console.log('🔄 Transformer: 角度吸附', {
            currentRotation,
            normalizedCurrentRotation,
            snappedRotation,
            angularDistance,
            threshold: this.ANGLE_SNAP_THRESHOLD,
            willApply: angularDistance <= this.ANGLE_SNAP_THRESHOLD,
          })

          if (angularDistance <= this.ANGLE_SNAP_THRESHOLD) {
            const currentX = primaryShape.x()
            const currentY = primaryShape.y()
            const bounds = primaryShape.getClientRect()
            const centerX = bounds.x + bounds.width / 2
            const centerY = bounds.y + bounds.height / 2

            console.log('🔄 旋转前状态:', {
              x: currentX,
              y: currentY,
              centerX,
              centerY,
              rotation: currentRotation,
            })

            primaryShape.rotation(snappedRotation)
            const newBounds = primaryShape.getClientRect()
            const newCenterX = newBounds.x + newBounds.width / 2
            const newCenterY = newBounds.y + newBounds.height / 2

            // 计算位移偏差并修正
            const offsetX = centerX - newCenterX
            const offsetY = centerY - newCenterY

            primaryShape.x(currentX + offsetX)
            primaryShape.y(currentY + offsetY)

            console.log('✅ 角度已吸附并修正位置:', {
              rotation: snappedRotation,
              offsetX,
              offsetY,
              finalX: primaryShape.x(),
              finalY: primaryShape.y(),
            })
          }
        }

        // 应用位置吸附（仅主图形）
        if (!activeAnchor || activeAnchor === '') {
          this.applyPositionSnapping(primaryShape)
        }

        // 更新辅助线（仅基于主图形）
        this.updateAlignmentGuides(primaryShape)

        // 🔥 性能优化：使用节流批量处理多图形变换事件
        this.throttle(
          'multi-transform',
          () => {
            nodes.forEach((node, index) => {
              const shape = node as Konva.Shape
              const clientRect = shape.getClientRect()
              const transformData = {
                x: shape.x(),
                y: shape.y(),
                scaleX: shape.scaleX(),
                scaleY: shape.scaleY(),
                rotation: this.normalizeAngle(shape.rotation()),
                width: shape.width ? shape.width() * Math.abs(shape.scaleX()) : undefined,
                height: shape.height ? shape.height() * Math.abs(shape.scaleY()) : undefined,
                bounds: {
                  x: clientRect.x,
                  y: clientRect.y,
                  width: clientRect.width,
                  height: clientRect.height,
                },
              }

              if (process.env.NODE_ENV === 'development' && index === 0) {
                // console.log(`🔄 处理${nodes.length}个图形的变换事件`)
              }

              // 为每个图形触发实时变换事件
              this.dispatchTransformEvent('transform', shape, transformData)
            })
          },
          20
        ) // 20ms节流，50fps更新频率，平衡响应和性能
      }
    })

    // 变换结束事件 - 最终变换结果（多图形支持）
    this.transformer.on('transformend', () => {
      const nodes = this.transformer!.nodes()
      if (nodes.length > 0) {
        // console.log(`✅ Transformer: 变换结束 (${nodes.length}个图形)`)

        // 🔥 修复：处理所有图形的最终变换结果
        nodes.forEach((node, index) => {
          const shape = node as Konva.Shape
          // 获取最终变换数据，包括边界框信息
          const finalClientRect = shape.getClientRect()
          const finalTransform = {
            x: shape.x(),
            y: shape.y(),
            scaleX: shape.scaleX(),
            scaleY: shape.scaleY(),
            rotation: this.normalizeAngle(shape.rotation()),
            width: shape.width ? shape.width() * Math.abs(shape.scaleX()) : undefined,
            height: shape.height ? shape.height() * Math.abs(shape.scaleY()) : undefined,
            // 添加最终边界框数据
            bounds: {
              x: finalClientRect.x,
              y: finalClientRect.y,
              width: finalClientRect.width,
              height: finalClientRect.height,
            },
          }

          if (process.env.NODE_ENV === 'development') {
            console.log(`✅ 处理图形变换结束 [${index + 1}/${nodes.length}]:`, {
              id: shape.id(),
              finalTransform,
            })
          }

          // 为每个图形触发变换结束事件
          this.dispatchTransformEvent('transformend', shape, finalTransform)
        })

        // 清除辅助线
        this.clearAlignmentGuides()

        // 重绘画布以确保显示最新状态
        this.layer?.draw()
      }
    })
  }

  /**
   * 规范化角度到0-360度范围
   */
  private normalizeAngle(angle: number): number {
    // 将角度规范化到0-360度范围
    let normalized = angle % 360
    if (normalized < 0) {
      normalized += 360
    }
    return normalized
  }

  /**
   * 计算两个角度之间的最短距离（考虑环形特性）
   */
  private getAngularDistance(angle1: number, angle2: number): number {
    const diff = Math.abs(angle1 - angle2)
    return Math.min(diff, 360 - diff)
  }

  /**
   * 角度吸附：将角度吸附到最近的特殊角度
   */
  private snapToAngle(angle: number): number {
    console.log('🔄 Transformer: 角度吸附传入的值', {
      angle,
      normalizedAngle: this.normalizeAngle(angle),
    })
    // 将角度规范化到0-360度范围
    const normalizedAngle = this.normalizeAngle(angle)
    console.log('🔄 Transformer: 角度吸附规范化后的值', {
      normalizedAngle,
    })
    // 找到最近的特殊角度（使用环形距离计算）
    let closestAngle = this.SPECIAL_ANGLES[0]
    let minDistance = this.getAngularDistance(normalizedAngle, closestAngle)

    for (const specialAngle of this.SPECIAL_ANGLES) {
      const distance = this.getAngularDistance(normalizedAngle, specialAngle)
      console.log('🔄 Transformer: 角度吸附计算距离', {
        normalizedAngle,
        specialAngle,
        distance,
        isCloser: distance < minDistance,
      })
      if (distance < minDistance) {
        minDistance = distance
        closestAngle = specialAngle
      }
    }

    console.log('🎯 角度吸附结果:', {
      input: normalizedAngle,
      closest: closestAngle,
      distance: minDistance,
      threshold: this.ANGLE_SNAP_THRESHOLD,
      willSnap: minDistance <= this.ANGLE_SNAP_THRESHOLD,
    })

    return closestAngle
  }

  /**
   * 获取黄金比例位置
   */
  private getGoldenRatioPositions(bbox: { x: number; y: number; width: number; height: number }) {
    return {
      horizontal: {
        primary: bbox.x + bbox.width * this.GOLDEN_RATIO_PRIMARY,
        secondary: bbox.x + bbox.width * this.GOLDEN_RATIO_SECONDARY,
        center: bbox.x + bbox.width * this.GOLDEN_RATIO_CENTER,
      },
      vertical: {
        primary: bbox.y + bbox.height * this.GOLDEN_RATIO_PRIMARY,
        secondary: bbox.y + bbox.height * this.GOLDEN_RATIO_SECONDARY,
        center: bbox.y + bbox.height * this.GOLDEN_RATIO_CENTER,
      },
      // 添加相对比例信息，便于计算
      ratios: {
        primary: this.GOLDEN_RATIO_PRIMARY,
        secondary: this.GOLDEN_RATIO_SECONDARY,
        center: this.GOLDEN_RATIO_CENTER,
      },
    }
  }

  /**
   * 检查黄金比例吸附
   */
  private checkGoldenRatioSnap(
    movingBBox: { x: number; y: number; width: number; height: number },
    targetBBox: { x: number; y: number; width: number; height: number },
    snapThreshold: number = this.SNAP_THRESHOLD
  ) {
    const movingGolden = this.getGoldenRatioPositions(movingBBox)
    const targetGolden = this.getGoldenRatioPositions(targetBBox)
    const snapPoints: Array<{
      point: SnapPoint
      type: 'golden-ratio'
      ratio: number
      axis: 'horizontal' | 'vertical'
    }> = []

    // 检查水平方向的黄金比例吸附
    this.GOLDEN_RATIOS.forEach(ratio => {
      const ratioKey = ratio === 0.618 ? 'primary' : ratio === 0.382 ? 'secondary' : 'center'

      // 移动元素的黄金比例点与目标元素边界的吸附
      const movingRatioX = movingBBox.x + movingBBox.width * ratio
      if (Math.abs(movingRatioX - targetBBox.x) < snapThreshold) {
        snapPoints.push({
          point: {
            x: targetBBox.x,
            y: targetBBox.y,
            type: `golden-${ratioKey}`,
            shapeId: 'target',
          },
          type: 'golden-ratio',
          ratio,
          axis: 'vertical',
        })
      }
      if (Math.abs(movingRatioX - (targetBBox.x + targetBBox.width)) < snapThreshold) {
        snapPoints.push({
          point: {
            x: targetBBox.x + targetBBox.width,
            y: targetBBox.y,
            type: `golden-${ratioKey}`,
            shapeId: 'target',
          },
          type: 'golden-ratio',
          ratio,
          axis: 'vertical',
        })
      }

      // 移动元素边界与目标元素黄金比例点的吸附
      const targetRatioX = targetBBox.x + targetBBox.width * ratio
      if (Math.abs(movingBBox.x - targetRatioX) < snapThreshold) {
        snapPoints.push({
          point: {
            x: targetRatioX,
            y: targetBBox.y,
            type: `golden-${ratioKey}`,
            shapeId: 'target',
          },
          type: 'golden-ratio',
          ratio,
          axis: 'vertical',
        })
      }
      if (Math.abs(movingBBox.x + movingBBox.width - targetRatioX) < snapThreshold) {
        snapPoints.push({
          point: {
            x: targetRatioX,
            y: targetBBox.y,
            type: `golden-${ratioKey}`,
            shapeId: 'target',
          },
          type: 'golden-ratio',
          ratio,
          axis: 'vertical',
        })
      }
    })

    // 检查垂直方向的黄金比例吸附
    this.GOLDEN_RATIOS.forEach(ratio => {
      const ratioKey = ratio === 0.618 ? 'primary' : ratio === 0.382 ? 'secondary' : 'center'

      // 移动元素的黄金比例点与目标元素边界的吸附
      const movingRatioY = movingBBox.y + movingBBox.height * ratio
      if (Math.abs(movingRatioY - targetBBox.y) < snapThreshold) {
        snapPoints.push({
          point: {
            x: targetBBox.x,
            y: targetBBox.y,
            type: `golden-${ratioKey}`,
            shapeId: 'target',
          },
          type: 'golden-ratio',
          ratio,
          axis: 'horizontal',
        })
      }
      if (Math.abs(movingRatioY - (targetBBox.y + targetBBox.height)) < snapThreshold) {
        snapPoints.push({
          point: {
            x: targetBBox.x,
            y: targetBBox.y + targetBBox.height,
            type: `golden-${ratioKey}`,
            shapeId: 'target',
          },
          type: 'golden-ratio',
          ratio,
          axis: 'horizontal',
        })
      }

      // 移动元素边界与目标元素黄金比例点的吸附
      const targetRatioY = targetBBox.y + targetBBox.height * ratio
      if (Math.abs(movingBBox.y - targetRatioY) < snapThreshold) {
        snapPoints.push({
          point: {
            x: targetBBox.x,
            y: targetRatioY,
            type: `golden-${ratioKey}`,
            shapeId: 'target',
          },
          type: 'golden-ratio',
          ratio,
          axis: 'horizontal',
        })
      }
      if (Math.abs(movingBBox.y + movingBBox.height - targetRatioY) < snapThreshold) {
        snapPoints.push({
          point: {
            x: targetBBox.x,
            y: targetRatioY,
            type: `golden-${ratioKey}`,
            shapeId: 'target',
          },
          type: 'golden-ratio',
          ratio,
          axis: 'horizontal',
        })
      }
    })

    return snapPoints
  }

  /**
   * 获取所有图形的吸附点信息
   */
  private getSnapPoints(): SnapPoint[] {
    const snapPoints: SnapPoint[] = []
    if (!this.layer) return snapPoints

    // 遍历所有图形
    this.layer.find('.shape').forEach(shape => {
      if (shape instanceof Konva.Shape) {
        const rect = shape.getClientRect()
        const shapeId = shape.id()

        // 添加图形的关键点
        snapPoints.push(
          // 四个角点
          { x: rect.x, y: rect.y, type: 'corner-tl', shapeId },
          { x: rect.x + rect.width, y: rect.y, type: 'corner-tr', shapeId },
          { x: rect.x, y: rect.y + rect.height, type: 'corner-bl', shapeId },
          { x: rect.x + rect.width, y: rect.y + rect.height, type: 'corner-br', shapeId },

          // 中心点
          { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, type: 'center', shapeId },

          // 边中点
          { x: rect.x + rect.width / 2, y: rect.y, type: 'edge-top', shapeId },
          { x: rect.x + rect.width / 2, y: rect.y + rect.height, type: 'edge-bottom', shapeId },
          { x: rect.x, y: rect.y + rect.height / 2, type: 'edge-left', shapeId },
          { x: rect.x + rect.width, y: rect.y + rect.height / 2, type: 'edge-right', shapeId }
        )

        // 添加黄金比例吸附点（如果启用）
        if (this.goldenRatioEnabled) {
          const goldenPositions = this.getGoldenRatioPositions(rect)

          // 水平黄金比例点
          this.GOLDEN_RATIOS.forEach(ratio => {
            const ratioKey = ratio === 0.618 ? 'primary' : ratio === 0.382 ? 'secondary' : 'center'
            const x = rect.x + rect.width * ratio

            snapPoints.push(
              // 垂直线上的黄金比例点
              { x, y: rect.y, type: `golden-${ratioKey}-top`, shapeId },
              { x, y: rect.y + rect.height, type: `golden-${ratioKey}-bottom`, shapeId },
              { x, y: rect.y + rect.height / 2, type: `golden-${ratioKey}-center`, shapeId }
            )
          })

          // 垂直黄金比例点
          this.GOLDEN_RATIOS.forEach(ratio => {
            const ratioKey = ratio === 0.618 ? 'primary' : ratio === 0.382 ? 'secondary' : 'center'
            const y = rect.y + rect.height * ratio

            snapPoints.push(
              // 水平线上的黄金比例点
              { x: rect.x, y, type: `golden-${ratioKey}-left`, shapeId },
              { x: rect.x + rect.width, y, type: `golden-${ratioKey}-right`, shapeId },
              { x: rect.x + rect.width / 2, y, type: `golden-${ratioKey}-center`, shapeId }
            )
          })
        }

        // 对于特定图形类型，添加额外的吸附点
        if (shape instanceof Konva.Circle) {
          const centerX = shape.x()
          const centerY = shape.y()
          const radius = shape.radius()

          // 圆形的顶点（上下左右）
          snapPoints.push(
            { x: centerX, y: centerY - radius, type: 'circle-top', shapeId },
            { x: centerX, y: centerY + radius, type: 'circle-bottom', shapeId },
            { x: centerX - radius, y: centerY, type: 'circle-left', shapeId },
            { x: centerX + radius, y: centerY, type: 'circle-right', shapeId }
          )

          // 添加圆形的黄金比例点
          if (this.goldenRatioEnabled) {
            this.GOLDEN_RATIOS.forEach(ratio => {
              const ratioKey =
                ratio === 0.618 ? 'primary' : ratio === 0.382 ? 'secondary' : 'center'
              const radiusRatio = radius * ratio

              snapPoints.push(
                {
                  x: centerX,
                  y: centerY - radiusRatio,
                  type: `golden-circle-${ratioKey}-top`,
                  shapeId,
                },
                {
                  x: centerX,
                  y: centerY + radiusRatio,
                  type: `golden-circle-${ratioKey}-bottom`,
                  shapeId,
                },
                {
                  x: centerX - radiusRatio,
                  y: centerY,
                  type: `golden-circle-${ratioKey}-left`,
                  shapeId,
                },
                {
                  x: centerX + radiusRatio,
                  y: centerY,
                  type: `golden-circle-${ratioKey}-right`,
                  shapeId,
                }
              )
            })
          }
        } else if (shape instanceof Konva.Ellipse) {
          const centerX = shape.x()
          const centerY = shape.y()
          const radiusX = shape.radiusX()
          const radiusY = shape.radiusY()

          // 椭圆的顶点
          snapPoints.push(
            { x: centerX, y: centerY - radiusY, type: 'ellipse-top', shapeId },
            { x: centerX, y: centerY + radiusY, type: 'ellipse-bottom', shapeId },
            { x: centerX - radiusX, y: centerY, type: 'ellipse-left', shapeId },
            { x: centerX + radiusX, y: centerY, type: 'ellipse-right', shapeId }
          )

          // 添加椭圆的黄金比例点
          if (this.goldenRatioEnabled) {
            this.GOLDEN_RATIOS.forEach(ratio => {
              const ratioKey =
                ratio === 0.618 ? 'primary' : ratio === 0.382 ? 'secondary' : 'center'
              const radiusXRatio = radiusX * ratio
              const radiusYRatio = radiusY * ratio

              snapPoints.push(
                {
                  x: centerX,
                  y: centerY - radiusYRatio,
                  type: `golden-ellipse-${ratioKey}-top`,
                  shapeId,
                },
                {
                  x: centerX,
                  y: centerY + radiusYRatio,
                  type: `golden-ellipse-${ratioKey}-bottom`,
                  shapeId,
                },
                {
                  x: centerX - radiusXRatio,
                  y: centerY,
                  type: `golden-ellipse-${ratioKey}-left`,
                  shapeId,
                },
                {
                  x: centerX + radiusXRatio,
                  y: centerY,
                  type: `golden-ellipse-${ratioKey}-right`,
                  shapeId,
                }
              )
            })
          }
        }
      }
    })

    return snapPoints
  }

  /**
   * 计算对齐信息（独立于吸附功能，用于辅助线显示）
   */
  private calculateAlignmentInfo(
    draggedShape: Konva.Shape,
    newPos: { x: number; y: number }
  ): SnapInfo | null {
    const draggedRect = draggedShape.getClientRect()
    const draggedPoints = [
      // 被拖拽图形的关键点（相对于新位置）
      {
        x: newPos.x + draggedRect.x - draggedShape.x(),
        y: newPos.y + draggedRect.y - draggedShape.y(),
        type: 'drag-tl',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width - draggedShape.x(),
        y: newPos.y + draggedRect.y - draggedShape.y(),
        type: 'drag-tr',
      },
      {
        x: newPos.x + draggedRect.x - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height - draggedShape.y(),
        type: 'drag-bl',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height - draggedShape.y(),
        type: 'drag-br',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width / 2 - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height / 2 - draggedShape.y(),
        type: 'drag-center',
      },
      // 添加边中点
      {
        x: newPos.x + draggedRect.x + draggedRect.width / 2 - draggedShape.x(),
        y: newPos.y + draggedRect.y - draggedShape.y(),
        type: 'drag-top',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width / 2 - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height - draggedShape.y(),
        type: 'drag-bottom',
      },
      {
        x: newPos.x + draggedRect.x - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height / 2 - draggedShape.y(),
        type: 'drag-left',
      },
      {
        x: newPos.x + draggedRect.x + draggedRect.width - draggedShape.x(),
        y: newPos.y + draggedRect.y + draggedRect.height / 2 - draggedShape.y(),
        type: 'drag-right',
      },
    ]

    const snapPoints = this.getSnapPoints().filter(point => point.shapeId !== draggedShape.id())

    // 分别检查水平和垂直吸附
    let bestHorizontalSnap: SnapInfo['horizontal'] | undefined = undefined
    let bestVerticalSnap: SnapInfo['vertical'] | undefined = undefined
    let minHorizontalDistance = this.SNAP_THRESHOLD
    let minVerticalDistance = this.SNAP_THRESHOLD

    // 查找水平吸附（Y轴对齐）
    for (const dragPoint of draggedPoints) {
      for (const snapPoint of snapPoints) {
        const horizontalDistance = Math.abs(dragPoint.y - snapPoint.y)

        if (horizontalDistance < minHorizontalDistance) {
          minHorizontalDistance = horizontalDistance
          const isGoldenPoint = snapPoint.type.includes('golden-')
          let goldenRatio: number | undefined

          if (isGoldenPoint) {
            if (snapPoint.type.includes('primary')) goldenRatio = this.GOLDEN_RATIO_PRIMARY
            else if (snapPoint.type.includes('secondary')) goldenRatio = this.GOLDEN_RATIO_SECONDARY
            else if (snapPoint.type.includes('center')) goldenRatio = this.GOLDEN_RATIO_CENTER
          }

          bestHorizontalSnap = {
            dragPoint,
            snapPoint,
            distance: horizontalDistance,
            offsetY: snapPoint.y - dragPoint.y,
            axis: 'horizontal',
            isGoldenRatio: isGoldenPoint,
            goldenRatio,
          }
        }
      }
    }

    // 查找垂直吸附（X轴对齐）
    for (const dragPoint of draggedPoints) {
      for (const snapPoint of snapPoints) {
        const verticalDistance = Math.abs(dragPoint.x - snapPoint.x)

        if (verticalDistance < minVerticalDistance) {
          minVerticalDistance = verticalDistance
          const isGoldenPoint = snapPoint.type.includes('golden-')
          let goldenRatio: number | undefined

          if (isGoldenPoint) {
            if (snapPoint.type.includes('primary')) goldenRatio = this.GOLDEN_RATIO_PRIMARY
            else if (snapPoint.type.includes('secondary')) goldenRatio = this.GOLDEN_RATIO_SECONDARY
            else if (snapPoint.type.includes('center')) goldenRatio = this.GOLDEN_RATIO_CENTER
          }

          bestVerticalSnap = {
            dragPoint,
            snapPoint,
            distance: verticalDistance,
            offsetX: snapPoint.x - dragPoint.x,
            axis: 'vertical',
            isGoldenRatio: isGoldenPoint,
            goldenRatio,
          }
        }
      }
    }

    // 返回对齐信息
    if (bestHorizontalSnap || bestVerticalSnap) {
      const hasGoldenRatio = !!(
        bestHorizontalSnap?.isGoldenRatio || bestVerticalSnap?.isGoldenRatio
      )

      return {
        horizontal: bestHorizontalSnap,
        vertical: bestVerticalSnap,
        hasHorizontal: !!bestHorizontalSnap,
        hasVertical: !!bestVerticalSnap,
        hasGoldenRatio,
      }
    }

    return null
  }

  /**
   * 计算优化的吸附位置
   */
  private calculateSnapPosition(
    draggedShape: Konva.Shape,
    newPos: { x: number; y: number }
  ): { x: number; y: number; snapped: boolean; snapInfo?: SnapInfo } {
    // 总是计算对齐信息，用于辅助线显示
    const alignmentInfo = this.calculateAlignmentInfo(draggedShape, newPos)

    // 如果吸附功能关闭，只返回对齐信息，不进行位置调整
    if (!this.snapEnabled) {
      return {
        x: newPos.x,
        y: newPos.y,
        snapped: false,
        snapInfo: alignmentInfo || undefined,
      }
    }

    // 吸附功能开启时，进行位置调整
    if (alignmentInfo) {
      let finalX = newPos.x
      let finalY = newPos.y

      if (alignmentInfo.horizontal) {
        finalY = newPos.y + alignmentInfo.horizontal.offsetY
      }
      if (alignmentInfo.vertical) {
        finalX = newPos.x + alignmentInfo.vertical.offsetX
      }

      return {
        x: finalX,
        y: finalY,
        snapped: true,
        snapInfo: alignmentInfo,
      }
    }

    return { x: newPos.x, y: newPos.y, snapped: false }
  }

  /**
   * 位置吸附：将图形位置吸附到其他图形的边界、中心或顶点
   */
  private applyPositionSnapping(currentShape: Konva.Shape) {
    const currentPos = { x: currentShape.x(), y: currentShape.y() }
    const snapResult = this.calculateSnapPosition(currentShape, currentPos)

    // 只有当吸附功能开启且确实发生了吸附时才调整位置
    if (this.snapEnabled && snapResult.snapped) {
      currentShape.x(snapResult.x)
      currentShape.y(snapResult.y)

      console.log('🎯 位置已吸附:', {
        from: currentPos,
        to: { x: snapResult.x, y: snapResult.y },
        snapInfo: snapResult.snapInfo,
      })
    }

    // 无论吸附是否开启，都显示辅助线（如果辅助线功能开启）
    if (this.state.showGuides && snapResult.snapInfo) {
      this.showGuideLines(snapResult.snapInfo)
    }
  }
  /**
   * 显示优化的辅助线
   */
  private showGuideLines(snapInfo: SnapInfo) {
    if (!this.guideLines || !snapInfo || !this.state.showGuides) return

    this.clearAlignmentGuides()

    const stageWidth = this.stage?.width() || 1000
    const stageHeight = this.stage?.height() || 500

    // 显示水平辅助线（当有水平吸附时）
    if (snapInfo.hasHorizontal && snapInfo.horizontal) {
      const isGolden = snapInfo.horizontal.isGoldenRatio
      const lineColor = isGolden ? '#FFD700' : '#3b82f6' // 金色 vs 蓝色
      const lineWidth = isGolden ? 2 : 1
      const opacity = isGolden ? 0.9 : 0.8

      const horizontalLine = new Konva.Line({
        points: [0, snapInfo.horizontal.snapPoint.y, stageWidth, snapInfo.horizontal.snapPoint.y],
        stroke: lineColor,
        strokeWidth: lineWidth,
        dash: isGolden ? [8, 3] : [5, 5], // 黄金比例用更显著的虚线
        opacity,
        name: isGolden ? 'golden-horizontal-guide' : 'horizontal-guide',
      })
      this.guideLines.add(horizontalLine)

      // 添加吸附点指示器
      const snapIndicator = new Konva.Circle({
        x: snapInfo.horizontal.snapPoint.x,
        y: snapInfo.horizontal.snapPoint.y,
        radius: isGolden ? 4 : 3, // 黄金比例用更大的指示器
        fill: lineColor,
        opacity,
        name: 'snap-indicator',
      })
      this.guideLines.add(snapIndicator)

      // 对于黄金比例，添加比例标识
      if (isGolden && snapInfo.horizontal.goldenRatio) {
        const ratioText = new Konva.Text({
          x: snapInfo.horizontal.snapPoint.x + 10,
          y: snapInfo.horizontal.snapPoint.y - 15,
          text: `φ ${(snapInfo.horizontal.goldenRatio * 100).toFixed(1)}%`,
          fontSize: 12,
          fill: lineColor,
          opacity: opacity,
          name: 'golden-ratio-label',
        })
        this.guideLines.add(ratioText)
      }
    }

    // 显示垂直辅助线（当有垂直吸附时）
    if (snapInfo.hasVertical && snapInfo.vertical) {
      const isGolden = snapInfo.vertical.isGoldenRatio
      const lineColor = isGolden ? '#FFD700' : '#3b82f6' // 金色 vs 蓝色
      const lineWidth = isGolden ? 2 : 1
      const opacity = isGolden ? 0.9 : 0.8

      const verticalLine = new Konva.Line({
        points: [snapInfo.vertical.snapPoint.x, 0, snapInfo.vertical.snapPoint.x, stageHeight],
        stroke: lineColor,
        strokeWidth: lineWidth,
        dash: isGolden ? [8, 3] : [5, 5], // 黄金比例用更显著的虚线
        opacity,
        name: isGolden ? 'golden-vertical-guide' : 'vertical-guide',
      })
      this.guideLines.add(verticalLine)

      // 添加吸附点指示器
      const snapIndicator = new Konva.Circle({
        x: snapInfo.vertical.snapPoint.x,
        y: snapInfo.vertical.snapPoint.y,
        radius: isGolden ? 4 : 3, // 黄金比例用更大的指示器
        fill: lineColor,
        opacity,
        name: 'snap-indicator',
      })
      this.guideLines.add(snapIndicator)

      // 对于黄金比例，添加比例标识
      if (isGolden && snapInfo.vertical.goldenRatio) {
        const ratioText = new Konva.Text({
          x: snapInfo.vertical.snapPoint.x + 10,
          y: snapInfo.vertical.snapPoint.y + 5,
          text: `φ ${(snapInfo.vertical.goldenRatio * 100).toFixed(1)}%`,
          fontSize: 12,
          fill: lineColor,
          opacity: opacity,
          name: 'golden-ratio-label',
        })
        this.guideLines.add(ratioText)
      }
    }

    // 如果是黄金比例吸附，添加额外的视觉效果
    if (snapInfo.hasGoldenRatio) {
      console.log('🌟 黄金比例吸附已激活')
    }

    this.guidesLayer?.draw()
  }

  /**
   * 更新对齐辅助线（兼容旧版本调用）
   */
  private updateAlignmentGuides(currentShape: Konva.Shape) {
    if (!this.guidesLayer || !this.state.showGuides) return

    // 独立计算对齐信息用于辅助线显示
    const currentPos = { x: currentShape.x(), y: currentShape.y() }
    const alignmentInfo = this.calculateAlignmentInfo(currentShape, currentPos)

    if (alignmentInfo) {
      this.showGuideLines(alignmentInfo)
    } else {
      this.clearAlignmentGuides()
    }
  }

  /**
   * 清除所有辅助线
   */
  private clearAlignmentGuides() {
    if (!this.guideLines) return

    this.guideLines.destroyChildren()
    this.guidesLayer?.draw()
  }

  /**
   * 切换吸附功能开关
   */
  public toggleSnap(enabled?: boolean) {
    this.snapEnabled = enabled !== undefined ? enabled : !this.snapEnabled

    // 注意：不再在这里清除辅助线，辅助线的显示独立于吸附功能

    // 吸附功能切换
    return this.snapEnabled
  }

  /**
   * 切换黄金比例吸附功能开关
   */
  public toggleGoldenRatio(enabled?: boolean) {
    this.goldenRatioEnabled = enabled !== undefined ? enabled : !this.goldenRatioEnabled

    // 如果禁用黄金比例功能，清除所有黄金比例相关的辅助线
    if (!this.goldenRatioEnabled && this.guideLines) {
      this.guideLines.find('.golden-horizontal-guide').forEach(line => line.destroy())
      this.guideLines.find('.golden-vertical-guide').forEach(line => line.destroy())
      this.guideLines.find('.golden-ratio-label').forEach(label => label.destroy())
      this.guidesLayer?.draw()
    }

    console.log(`🌟 黄金比例吸附功能已${this.goldenRatioEnabled ? '启用' : '禁用'}`)
    return this.goldenRatioEnabled
  }

  /**
   * 节流函数 - 控制事件触发频率
   */
  private throttle(key: string, func: () => void, delay: number = this.THROTTLE_DELAY) {
    // 清除之前的定时器
    const existingTimeout = this.throttleTimeouts.get(key)
    if (existingTimeout) {
      clearTimeout(existingTimeout)
    }

    // 设置新的定时器
    const timeout = setTimeout(func, delay) as unknown as number
    this.throttleTimeouts.set(key, timeout)
  }

  /**
   * 获取Path类型图形的当前路径数据
   */
  private getCurrentPathData(shape: Konva.Shape): string | null {
    if (shape.getClassName() === 'Path') {
      const pathShape = shape as Konva.Path
      const originalData = pathShape.data()

      if (!originalData) return null

      // 检查是否需要变换
      const hasTransform =
        shape.x() !== 0 ||
        shape.y() !== 0 ||
        shape.scaleX() !== 1 ||
        shape.scaleY() !== 1 ||
        shape.rotation() !== 0

      if (!hasTransform) {
        return originalData
      }

      // 应用变换矩阵到路径数据
      try {
        // 基础的路径变换 - 这里可以进一步增强
        const transformedData = this.transformPathData(originalData, {
          x: shape.x(),
          y: shape.y(),
          scaleX: shape.scaleX(),
          scaleY: shape.scaleY(),
          rotation: shape.rotation(),
        })
        console.log('路径数据已变换:', transformedData)

        return transformedData
      } catch (error) {
        console.warn('路径数据变换失败，返回原始数据:', error)
        return originalData
      }
    }
    return null
  }

  /**
   * 应用变换矩阵到路径数据
   * 简化实现 - 主要处理位移变换
   */
  private transformPathData(
    pathData: string,
    transform: {
      x: number
      y: number
      scaleX: number
      scaleY: number
      rotation: number
    }
  ): string {
    // 这是一个简化的实现，主要处理位移
    // 实际应用中需要更完整的SVG路径变换算法

    if (
      transform.x === 0 &&
      transform.y === 0 &&
      transform.scaleX === 1 &&
      transform.scaleY === 1 &&
      transform.rotation === 0
    ) {
      return pathData
    }

    // 基础的坐标偏移处理
    // 更复杂的缩放和旋转变换需要完整的矩阵计算
    let transformedData = pathData

    // 简单的位移处理 - 这里可以扩展为完整的矩阵变换
    if (transform.x !== 0 || transform.y !== 0) {
      // 注意：这是一个简化的实现
      // 实际应用应该使用proper SVG path transformation
      transformedData = pathData.replace(/([ML])\s*([\d.-]+)\s*([\d.-]+)/g, (_, command, x, y) => {
        const newX = parseFloat(x) + transform.x
        const newY = parseFloat(y) + transform.y
        return `${command} ${newX} ${newY}`
      })
    }

    return transformedData
  }

  /**
   * 发送Transformer变换事件（增强版）
   */
  // 原来：private dispatchTransformEvent(eventType: string, shape: Konva.Shape, transformData: TransformData) {
  private dispatchTransformEvent = (
    eventType: string,
    shape: Konva.Shape,
    transformData: TransformData
  ) => {
    const shapeId = shape.id()
    const shapeType = shape.getClassName()

    const extendedTransformData = {
      ...transformData,
      position: { x: shape.x(), y: shape.y() },
      scale: { x: shape.scaleX(), y: shape.scaleY() },
      rotation: this.normalizeAngle(shape.rotation()),
      bounds: shape.getClientRect(),
      pathData: this.getCurrentPathData(shape),
      transform: shape.getTransform(),
      absoluteTransform: shape.getAbsoluteTransform(),
    }

    // —— 写回 store —— //
    const commit = () => {
      // 防御：即使将来改动，也避免再崩
      const fn = (this as any).commitTransformToStore
      if (typeof fn === 'function') fn(shape)

      // 在图形变换结束时，自动更新元素状态并记录历史
      if (eventType === 'transformend' || eventType === 'dragend') {
        // 异步调用，但不等待结果
        this.updateElementTransformAndHistory(shape, transformData).catch(error => {
          console.error('🎨 Canvas: 更新元素变换历史失败:', error)
        })
      }
    }

    if (eventType === 'transform' || eventType === 'dragmove') {
      this.throttle(`store-live-${shapeId}`, commit, 60)
    }
    if (eventType === 'transformend' || eventType === 'dragend') {
      commit()
    }

    // 🔥 修复：在图形变换结束时派发shape-change-detected事件，通知布尔组重新计算
    if (eventType === 'dragend' || eventType === 'transformend') {
      // 获取变换后的图形信息
      const shapeInfo = this.extractShapeInfo(shape)

      // 派发shape-change-detected事件，触发布尔组重新计算
      const shapeChangeEvent = new CustomEvent('shape-change-detected', {
        detail: {
          shapes: [shapeInfo],
          timestamp: Date.now(),
          triggerType: eventType === 'dragend' ? 'shape-drag' : 'shape-transform',
          sourceEvent: eventType,
        },
      })
      document.dispatchEvent(shapeChangeEvent)

      console.log(`🔄 Canvas: 派发图形变化事件 [${eventType}]`, {
        shapeId,
        triggerType: eventType === 'dragend' ? 'shape-drag' : 'shape-transform',
        position: { x: shape.x(), y: shape.y() },
      })
    }

    const event = new CustomEvent(`transformer-${eventType}`, {
      detail: {
        shapeId,
        shapeType,
        transform: extendedTransformData,
        shape,
        timestamp: Date.now(),
      },
    })

    if (eventType === 'transform') {
      this.throttle(`transform-${shapeId}`, () => {
        document.dispatchEvent(event)
        this.onTransformChange?.(eventType, shape, extendedTransformData)
        // 实时通知 Path 系统，以便属性面板更新 x/y/宽高
        try {
          Path.notifyDataChange?.()
        } catch {}
      })
    } else {
      document.dispatchEvent(event)
      this.onTransformChange?.(eventType, shape, extendedTransformData)
      // 结束事件也触发一次，确保最终数值同步
      try {
        Path.notifyDataChange?.()
      } catch {}
    }

    this.throttle(`log-${eventType}-${shapeId}`, () => {
      console.log(`🔄 Transform ${eventType}:`, {
        id: shapeId,
        type: shapeType,
        position: extendedTransformData.position,
        scale: extendedTransformData.scale,
        rotation: `${extendedTransformData.rotation.toFixed(1)}°`,
        bounds: extendedTransformData.bounds,
      })
    })
  }

  /**
   *  Transformer变换回调函数（可选）
   */
  private onTransformChange?(
    eventType: string,
    shape: Konva.Shape,
    transformData: TransformData
  ): void

  /**
   * 更新元素变换状态并记录历史
   */
  private async updateElementTransformAndHistory(shape: Konva.Shape, transformData: TransformData) {
    const shapeId = shape.id()

    // 查找对应的元素数据
    const element = elements.value.find(el => el.id === shapeId)
    if (!element) {
      console.warn('🎨 Canvas: 未找到要更新的元素:', shapeId)
      return
    }

    // 更新元素的变换属性
    const updatedTransform = {
      x: transformData.x,
      y: transformData.y,
      rotation: transformData.rotation,
      scaleX: transformData.scaleX,
      scaleY: transformData.scaleY,
    }

    // 检查变换是否有实际变化
    const hasTransformChange =
      element.transform.x !== updatedTransform.x ||
      element.transform.y !== updatedTransform.y ||
      element.transform.rotation !== updatedTransform.rotation ||
      element.transform.scaleX !== updatedTransform.scaleY ||
      element.transform.scaleY !== updatedTransform.scaleY

    if (hasTransformChange) {
      console.log('🎨 Canvas: 检测到图形变换，更新状态并记录历史:', {
        id: shapeId,
        oldTransform: element.transform,
        newTransform: updatedTransform,
      })

      // 更新元素状态
      updateElement(shapeId, { transform: updatedTransform })

      // 记录历史
      const { addHistoryItem } = await import('@/store/historyState')
      addHistoryItem(`移动图形: ${shapeId}`)
    }
  }

  /**
   * 更新元素属性并记录历史
   */
  private async updateElementPropertyAndHistory(
    elementId: string,
    property: string,
    oldValue: any,
    newValue: any
  ) {
    // 查找对应的元素数据
    const element = elements.value.find(el => el.id === elementId)
    if (!element) {
      console.warn('🎨 Canvas: 未找到要更新的元素:', elementId)
      return
    }

    console.log('🎨 Canvas: 检测到属性变化，更新状态并记录历史:', {
      id: elementId,
      property,
      oldValue,
      newValue,
    })

    // 根据属性类型更新元素状态
    let updateData: any = {}

    switch (property) {
      case 'x':
      case 'y':
        // 位置变化更新transform
        updateData = {
          transform: {
            ...element.transform,
            [property]: newValue,
          },
        }
        break
      case 'width':
      case 'height':
        // 尺寸变化更新attrs
        updateData = {
          attrs: {
            ...element.attrs,
            [property]: newValue,
          },
        }
        break
      case 'fill':
      case 'stroke':
      case 'strokeWidth':
        // 样式变化更新attrs
        updateData = {
          attrs: {
            ...element.attrs,
            [property]: newValue,
          },
        }
        break
      case 'opacity':
        // 透明度变化更新style
        updateData = {
          style: {
            ...element.style,
            opacity: newValue,
          },
        }
        break
      case 'rotation':
        // 旋转变化更新transform
        updateData = {
          transform: {
            ...element.transform,
            rotation: newValue,
          },
        }
        break
    }

    if (Object.keys(updateData).length > 0) {
      // 更新元素状态
      updateElement(elementId, updateData)

      // 记录历史
      const { addHistoryItem } = await import('@/store/historyState')
      addHistoryItem(`修改${property}: ${elementId}`)
    }
  }

  /**
   * 设置Transformer变换监听回调
   */
  public setTransformCallback(
    callback: (eventType: string, shape: Konva.Shape, transformData: TransformData) => void
  ) {
    this.onTransformChange = callback
  }

  /**
   * 获取当前选中的图形变换信息
   */
  public getCurrentTransformInfo() {
    const nodes = this.transformer?.nodes()
    if (!nodes || nodes.length === 0) {
      return null
    }

    const shape = nodes[0] as Konva.Shape
    return {
      shapeId: shape.id(),
      shapeType: shape.getClassName(),
      transform: {
        x: shape.x(),
        y: shape.y(),
        scaleX: shape.scaleX(),
        scaleY: shape.scaleY(),
        rotation: this.normalizeAngle(shape.rotation()),
        width: shape.width ? shape.width() * Math.abs(shape.scaleX()) : undefined,
        height: shape.height ? shape.height() * Math.abs(shape.scaleY()) : undefined,
      },
      shape: shape,
    }
  }

  /**
   * 获取图形的边界框信息
   */
  public getShapeBounds(shape?: Konva.Shape) {
    const targetShape = shape || (this.transformer?.nodes()[0] as Konva.Shape)
    if (!targetShape) return null

    const clientRect = targetShape.getClientRect()
    return {
      x: clientRect.x,
      y: clientRect.y,
      width: clientRect.width,
      height: clientRect.height,
      rotation: this.normalizeAngle(targetShape.rotation()),
    }
  }

  /**
   * 检查是否有图形正在变换
   */
  public isTransforming(): boolean {
    return this.transformer?.nodes().length > 0
  }

  /**
   * 清除Transformer选择
   */
  public clearTransformerSelection() {
    if (this.transformer) {
      this.transformer.nodes([])
      this.layer?.draw()
    }
  }

  /**
   * 为图形绑定拖拽事件，支持位置变化的实时同步
   */
  private bindDragEvents(shape: Konva.Shape) {
    // avoid duplicate bindings
    if ((shape as any).__rulerDragBound) return
    ;(shape as any).__rulerDragBound = true
    // 拖拽开始事件
    shape.on('dragstart', e => {
      const target = e.target as Konva.Shape
      // 开始拖拽

      // 若当前存在多选，则缓存所有选中节点的起始位置
      const selectedNodes = this.transformer?.nodes() || []
      if (selectedNodes.length > 1) {
        const map = new Map<string, { x: number; y: number }>()
        selectedNodes.forEach(n => map.set(n.id(), { x: n.x(), y: n.y() }))
        this.multiDragStartPositions = map
      } else {
        this.multiDragStartPositions = null
      }

      // 发送拖拽开始事件
      this.dispatchTransformEvent('dragstart', target, {
        x: target.x(),
        y: target.y(),
        startPosition: { x: target.x(), y: target.y() },
      })
    })

    // 拖拽中事件 - 实时同步位置变化
    shape.on('dragmove', e => {
      const target = e.target as Konva.Shape

      // 应用位置吸附
      this.applyPositionSnapping(target)

      // 更新辅助线
      this.updateAlignmentGuides(target)

      // 同步更新标尺（随选中元素位置移动高亮）
      this.drawRulers()

      // 使用节流来控制更新频率
      this.throttle(`dragmove-${target.id()}`, () => {
        const currentTransform = {
          x: target.x(),
          y: target.y(),
          scaleX: target.scaleX(),
          scaleY: target.scaleY(),
          rotation: this.normalizeAngle(target.rotation()),
        }

        // 发送拖拽中事件，包含完整的变换信息
        this.dispatchTransformEvent('dragmove', target, currentTransform)
      })
    })

    // 拖拽结束事件
    shape.on('dragend', e => {
      const target = e.target as Konva.Shape
      // 拖拽结束

      // 清除辅助线
      this.clearAlignmentGuides()

      const finalTransform = {
        x: target.x(),
        y: target.y(),
        scaleX: target.scaleX(),
        scaleY: target.scaleY(),
        rotation: this.normalizeAngle(target.rotation()),
      }

      // 若为多选拖拽：将位移增量写回所有选中元素（防止 reconcile 回滚）
      const selectedNodes = this.transformer?.nodes() || []
      if (this.multiDragStartPositions && selectedNodes.length > 1) {
        const start = this.multiDragStartPositions.get(target.id())
        if (start) {
          const dx = finalTransform.x - start.x
          const dy = finalTransform.y - start.y
          if (dx || dy) {
            const ids = selectedNodes.map(n => n.id()).filter(id => id !== target.id())
            if (ids.length) moveElements(ids, dx, dy)
          }
        }
        this.multiDragStartPositions = null
      }

      // 发送拖拽结束事件
      this.dispatchTransformEvent('dragend', target, finalTransform)
      // 最终更新标尺
      this.drawRulers()
    })

    // 已绑定拖拽事件
  }

  installed() {
    // 延迟初始化，确保DOM完全渲染
    setTimeout(() => {
      this.initCanvas()
      // 获取容器元素
      const container = (this as ComponentWithShadowRoot).shadowRoot?.querySelector('#container')
      if (container) {
        this.initKonva(container)
        // this.on('group-selected', (nodes: Konva.Node[]) => this.group.groupSelected(nodes))
      }

      this.setupEventListeners()
      this.setupKonvaUpdateListener()
      this.setupResizeListener()

      effect(() => {
        console.log('🎨 Canvas effect 触发，elements变化:', elements.value.length, '个元素')
        this.reconcile(elements.value) // 核心：把 store 与 Konva 同步
      })
    }, 100)
  }

  // 设置Konva节点更新监听器
  private setupKonvaUpdateListener() {
    this.konvaUpdateHandler = (e: CustomEvent) => {
      const { elementId, property, value } = e.detail
      this.updateKonvaNodeProperty(elementId, property, value)
    }
    document.addEventListener('update-konva-node', this.konvaUpdateHandler)
  }

  // 设置窗口大小变化监听器
  private setupResizeListener() {
    const resizeHandler = () => {
      if (this.stage) {
        const container = this.stage.container()
        const containerRect = container.getBoundingClientRect()
        const width = containerRect.width
        const height = containerRect.height

        this.stage.width(width)
        this.stage.height(height)
        this.stage.draw()
      }
    }

    window.addEventListener('resize', resizeHandler)

    // 保存引用以便清理
    this.resizeHandler = resizeHandler
  }

  // 更新状态的辅助方法
  private updateState(newState: Partial<CanvasState>) {
    this.setState({
      ...this.state,
      ...newState,
    })
    this.undateLayer()
  }

  /**
   * 清除所有选择
   */
  private clearSelection() {
    this.transformer!.nodes([])
    this.updateSelectionStatus([])
    this.layer!.draw()
  }

  /**
   * 全选所有图形
   */
  private selectAll() {
    if (!this.layer) return

    const allShapes = this.layer.getChildren(node => node.hasName('shape'))
    console.log(`🎯 全选操作，找到 ${allShapes.length} 个图形`)

    this.transformer!.nodes(allShapes)
    this.updateSelectionStatus(allShapes)
    this.layer.draw()
  }

  /**
   * 测试多选：选择前两个图形
   */
  private testMultiSelect() {
    if (!this.layer) return

    const allShapes = this.layer.getChildren(node => node.hasName('shape'))
    if (allShapes.length >= 2) {
      const firstTwo = [allShapes[0], allShapes[1]]
      console.log(
        `🎯 测试多选，选择前两个图形:`,
        firstTwo.map(s => s.id())
      )

      this.transformer!.nodes(firstTwo)
      this.updateSelectionStatus(firstTwo)
      this.layer.draw()
    } else {
      console.log(`🎯 画布上的图形少于2个，无法测试多选`)
    }
  }

  // 虚拟化渲染：获取当前视口范围
  private getViewportBounds() {
    if (!this.stage) return null

    const scale = this.stage.scaleX()
    const stagePos = this.stage.position()
    const stageWidth = this.stage.width()
    const stageHeight = this.stage.height()

    return {
      x: -stagePos.x / scale,
      y: -stagePos.y / scale,
      width: stageWidth / scale,
      height: stageHeight / scale,
    }
  }

  // 检查图形是否在视口内
  private isNodeInViewport(node: Konva.Node) {
    const viewport = this.getViewportBounds()
    if (!viewport) return true

    // 使用与 viewport 一致的坐标系（layer 局部坐标）计算可见性
    const nodeBox = node.getClientRect({ relativeTo: this.layer! })

    // 添加一些边距以提前加载即将进入视口的元素
    const margin = 100

    return !(
      nodeBox.x + nodeBox.width < viewport.x - margin ||
      nodeBox.x > viewport.x + viewport.width + margin ||
      nodeBox.y + nodeBox.height < viewport.y - margin ||
      nodeBox.y > viewport.y + viewport.height + margin
    )
  }
  // 虚拟化不要隐藏整个背景分组
  private updateNodeVisibility() {
    if (!this.layer) return

    const children = this.layer.getChildren()
    children.forEach(child => {
      if (child === this.transformer) return
      if (child.getAttr('penEditingHidden') === true) return
      if (child.getAttr('penOverlay') === true) return

      // ✅ 背景分组：分组与子图片都"不参与虚拟化隐藏"
      if (child === this.backgroundImagesGroup || child.hasName('background-group')) {
        if (!child.visible()) child.visible(true)
        ;(child as Konva.Group).getChildren().forEach(imgNode => {
          if (!imgNode.visible()) imgNode.visible(true)
        })
        return
      }

      // 其它节点正常虚拟化
      const shouldBeVisible = this.isNodeInViewport(child)
      if (child.visible() !== shouldBeVisible) {
        child.visible(shouldBeVisible)
      }
    })

    this.layer.batchDraw()
  }

  // 节流的可见性更新
  private throttledUpdateVisibility = () => {
    if (this.visibilityUpdateTimer) {
      clearTimeout(this.visibilityUpdateTimer)
    }

    this.visibilityUpdateTimer = window.setTimeout(() => {
      this.updateNodeVisibility()
      this.visibilityUpdateTimer = null
    }, this.VISIBILITY_UPDATE_DELAY)
  }

  // 设置导航快捷键
  private setupNavigationShortcuts() {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!this.stage) return

      // 处理选择相关的快捷键
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        this.selectAll()
        return
      }

      // 测试多选：Ctrl+2 选择前两个图形
      if ((e.ctrlKey || e.metaKey) && e.key === '2') {
        e.preventDefault()
        this.testMultiSelect()
        return
      }

      // 处理Escape键清除选择
      if (e.key === 'Escape') {
        e.preventDefault()
        this.clearSelection()
        return
      }

      // 只处理导航相关的快捷键，避免干扰多选
      const isNavigationShortcut =
        (e.ctrlKey || e.metaKey) && ['0', '1', '+', '=', '-'].includes(e.key)

      if (!isNavigationShortcut) return

      // Ctrl/Cmd + 0: 重置视图到原点
      if (e.key === '0') {
        e.preventDefault()
        this.resetView()
      }

      // Ctrl/Cmd + 1: 适应所有内容

      if ((e.ctrlKey || e.metaKey) && e.key === '1') {
        e.preventDefault()
        this.fitToContent()
      }

      // Ctrl/Cmd + +: 放大

      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
        e.preventDefault()
        this.zoomIn()
      }

      // Ctrl/Cmd + -: 缩小

      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault()
        this.zoomOut()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    // 保存引用以便清理
    this.navigationKeyHandler = handleKeyDown
  }

  // 重置视图到原点
  private resetView() {
    if (!this.stage) return

    this.stage.scale({ x: 1, y: 1 })
    this.stage.position({ x: 0, y: 0 })
    this.updateState({ scale: 1, panX: 0, panY: 0 })

    this.throttledUpdateVisibility()
    this.createGridBackground()
  }

  // 适应所有内容
  private fitToContent() {
    if (!this.stage || !this.layer) return

    const children = this.layer.getChildren().filter(child => child !== this.transformer)
    if (children.length === 0) {
      this.resetView()
      return
    }

    // 计算所有内容的边界框
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity

    children.forEach(child => {
      const box = child.getClientRect()
      minX = Math.min(minX, box.x)
      minY = Math.min(minY, box.y)
      maxX = Math.max(maxX, box.x + box.width)
      maxY = Math.max(maxY, box.y + box.height)
    })

    const contentWidth = maxX - minX
    const contentHeight = maxY - minY
    const contentCenterX = minX + contentWidth / 2
    const contentCenterY = minY + contentHeight / 2

    const stageWidth = this.stage.width()
    const stageHeight = this.stage.height()

    // 计算合适的缩放比例，留一些边距
    const scaleX = (stageWidth * 0.8) / contentWidth
    const scaleY = (stageHeight * 0.8) / contentHeight
    const scale = Math.min(scaleX, scaleY, 1) // 不超过100%

    // 计算居中位置
    const x = stageWidth / 2 - contentCenterX * scale
    const y = stageHeight / 2 - contentCenterY * scale

    this.stage.scale({ x: scale, y: scale })
    this.stage.position({ x, y })
    this.updateState({ scale, panX: x, panY: y })

    this.throttledUpdateVisibility()
    this.createGridBackground()
  }

  // 放大
  private zoomIn() {
    if (!this.stage) return

    const oldScale = this.stage.scaleX()
    const newScale = Math.min(oldScale * 1.2, 5)

    const stageWidth = this.stage.width()
    const stageHeight = this.stage.height()
    const centerX = stageWidth / 2
    const centerY = stageHeight / 2

    const mousePointTo = {
      x: (centerX - this.stage.x()) / oldScale,
      y: (centerY - this.stage.y()) / oldScale,
    }

    const newPos = {
      x: centerX - mousePointTo.x * newScale,
      y: centerY - mousePointTo.y * newScale,
    }

    this.stage.scale({ x: newScale, y: newScale })
    this.stage.position(newPos)
    this.updateState({ scale: newScale, panX: newPos.x, panY: newPos.y })

    this.throttledUpdateVisibility()
    this.createGridBackground()
  }

  // 缩小
  private zoomOut() {
    if (!this.stage) return

    const oldScale = this.stage.scaleX()
    const newScale = Math.max(oldScale / 1.2, 0.1)

    const stageWidth = this.stage.width()
    const stageHeight = this.stage.height()
    const centerX = stageWidth / 2
    const centerY = stageHeight / 2

    const mousePointTo = {
      x: (centerX - this.stage.x()) / oldScale,
      y: (centerY - this.stage.y()) / oldScale,
    }

    const newPos = {
      x: centerX - mousePointTo.x * newScale,
      y: centerY - mousePointTo.y * newScale,
    }

    this.stage.scale({ x: newScale, y: newScale })
    this.stage.position(newPos)
    this.updateState({ scale: newScale, panX: newPos.x, panY: newPos.y })

    this.throttledUpdateVisibility()
    this.createGridBackground()
  }

  // 创建网格背景
  private createGridBackground() {
    if (!this.backgroundLayer || !this.stage) return

    this.backgroundLayer.destroyChildren()

    const gridSize = 20
    const viewport = this.getViewportBounds()
    if (!viewport) return

    // 扩展网格范围以覆盖整个视口
    const startX = Math.floor(viewport.x / gridSize) * gridSize - gridSize
    const endX = Math.ceil((viewport.x + viewport.width) / gridSize) * gridSize + gridSize
    const startY = Math.floor(viewport.y / gridSize) * gridSize - gridSize
    const endY = Math.ceil((viewport.y + viewport.height) / gridSize) * gridSize + gridSize

    // 创建垂直线
    for (let x = startX; x <= endX; x += gridSize) {
      const line = new Konva.Line({
        points: [x, startY, x, endY],
        stroke: '#e0e0e0',
        strokeWidth: 0.5,
        listening: false, // 不响应事件
      })
      this.backgroundLayer.add(line)
    }

    // 创建水平线
    for (let y = startY; y <= endY; y += gridSize) {
      const line = new Konva.Line({
        points: [startX, y, endX, y],
        stroke: '#e0e0e0',
        strokeWidth: 0.5,
        listening: false, // 不响应事件
      })
      this.backgroundLayer.add(line)
    }

    // 添加原点标记
    const originX = new Konva.Line({
      points: [-10, 0, 10, 0],
      stroke: '#ff0000',
      strokeWidth: 2,
      listening: false,
    })
    const originY = new Konva.Line({
      points: [0, -10, 0, 10],
      stroke: '#ff0000',
      strokeWidth: 2,
      listening: false,
    })

    this.backgroundLayer.add(originX)
    this.backgroundLayer.add(originY)
    this.backgroundLayer.draw()
  }
  // 更新Konva节点属性
  private updateKonvaNodeProperty(elementId: string, property: string, value: string) {
    if (!this.layer) return

    // 先更新Store中的数据，确保数据同步
    const element = elements.value.find(el => el.id === elementId)
    if (element) {
      let updateData: any = {}
      const numValue = parseFloat(value) || 0

      // 根据属性类型构建更新数据
      switch (property) {
        case 'x':
        case 'y':
          updateData = {
            transform: {
              ...element.transform,
              [property]: numValue,
            },
          }
          break
        case 'width':
        case 'height':
          updateData = {
            attrs: {
              ...element.attrs,
              [property]: numValue,
            },
          }
          break
        case 'fill':
        case 'stroke':
        case 'strokeWidth':
          // 样式变化更新attrs - 这是关键修复点
          updateData = {
            attrs: {
              ...element.attrs,
              [property]: property === 'strokeWidth' ? numValue : value,
            },
          }
          break
        case 'opacity':
          updateData = {
            style: {
              ...element.style,
              opacity: numValue,
            },
          }
          break
        case 'rotation':
          updateData = {
            transform: {
              ...element.transform,
              rotation: numValue,
            },
          }
          break
      }

      // 更新Store数据
      if (Object.keys(updateData).length > 0) {
        updateElement(elementId, updateData)
        console.log('🎨 Canvas: 同步更新Store数据:', {
          elementId,
          property,
          value,
          updateData,
        })
      }
    }

    // 然后更新Konva节点显示
    Path.updateSelectedData({ [property]: value })
    // 查找对应的Konva节点 - 精确匹配elementId
    const nodes = this.layer.find(node => {
      return node.id() === elementId
    })

    if (nodes.length === 0) {
      // 未找到ID为 ${elementId} 的Konva节点
      return
    }

    const node = nodes[0]
    const numValue = parseFloat(value) || 0

    // 记录属性变化前的值，用于历史记录
    let oldValue: any = null
    let hasPropertyChange = false

    switch (property) {
      case 'x':
        oldValue = node.x()
        hasPropertyChange = oldValue !== numValue
        node.x(numValue)
        break
      case 'y':
        oldValue = node.y()
        hasPropertyChange = oldValue !== numValue
        node.y(numValue)
        break
      case 'width':
        if (node.className === 'Text') {
          // 文本节点通过fontSize控制大小
          oldValue = node.fontSize()
          hasPropertyChange = oldValue !== numValue
          node.fontSize(numValue)
        } else if (node.className === 'Path' && node.name() === 'custom-path') {
          // Path图形通过scaleX控制宽度（原始宽度为60）
          const originalWidth = 60
          const currentScaleX = node.scaleX()
          const newScaleX = (currentScaleX < 0 ? -1 : 1) * (numValue / originalWidth)
          oldValue = node.width()
          hasPropertyChange = oldValue !== numValue
          node.scaleX(newScaleX)
        } else {
          oldValue = node.width()
          hasPropertyChange = oldValue !== numValue
          node.width(numValue)
        }
        break
      case 'height':
        if (node.className === 'Text') {
          // 文本节点不处理height
        } else if (node.className === 'Path' && node.name() === 'custom-path') {
          // Path图形通过scaleY控制高度（原始高度为52）
          const originalHeight = 52
          const currentScaleY = node.scaleY()
          const newScaleY = (currentScaleY < 0 ? -1 : 1) * (numValue / originalHeight)
          oldValue = node.height()
          hasPropertyChange = oldValue !== numValue
          node.scaleY(newScaleY)
        } else {
          oldValue = node.height()
          hasPropertyChange = oldValue !== numValue
          node.height(numValue)
        }
        break
      case 'fill':
        oldValue = node.fill()
        hasPropertyChange = oldValue !== value
        node.fill(value)
        break
      case 'stroke':
        oldValue = node.stroke()
        hasPropertyChange = oldValue !== value
        node.stroke(value)
        break
      case 'strokeWidth':
        oldValue = node.strokeWidth()
        hasPropertyChange = oldValue !== numValue
        node.strokeWidth(numValue)
        break
      // case 'opacity':
      //   oldValue = node.opacity()
      //   hasPropertyChange = oldValue !== numValue / 100
      //   node.opacity(numValue / 100)
      //   break
      case 'rotation':
        oldValue = node.rotation()
        hasPropertyChange = oldValue !== numValue
        node.rotation(numValue)
        break
    }

    this.layer.draw()

    // 如果有属性变化，更新元素状态并记录历史
    if (hasPropertyChange) {
      // 异步调用，但不等待结果
      this.updateElementPropertyAndHistory(elementId, property, oldValue, value).catch(error => {
        console.error('🎨 Canvas: 更新元素属性历史失败:', error)
      })
    }
  }

  initCanvas = () => {
    const canvas = (this as ComponentWithShadowRoot).shadowRoot?.querySelector(
      '#container .konvajs-content canvas'
    ) as HTMLCanvasElement
    if (canvas) {
      this.canvasRef = canvas
      this.ctx = canvas.getContext('2d')
      this.resizeCanvas()
    }
  }

  resizeCanvas = () => {
    if (!this.canvasRef || !this.ctx) return

    // 获取容器尺寸（需要减去刻度尺的空间）
    const container = this.canvasRef.parentElement
    if (container) {
      const rect = container.getBoundingClientRect()
      const newWidth = Math.floor(rect.width)
      const newHeight = Math.floor(rect.height)

      // 只有当尺寸真正发生变化时才调整
      if (this.canvasRef.width !== newWidth || this.canvasRef.height !== newHeight) {
        // 设置新的画布尺寸
        this.canvasRef.width = newWidth
        this.canvasRef.height = newHeight

        // 重新设置画布样式
        this.ctx.strokeStyle = '#000000'
        this.ctx.lineWidth = 2

        // 重绘所有形状
        this.redrawCanvas()

        // 重绘图层
        this.layer?.draw()
      }
    }
  }
  setupEventListeners = () => {
    // 防止重复注册事件监听器
    if (this.eventListenersSetup) {
      console.log('⚠️ 事件监听器已设置，跳过重复注册')
      return
    }

    console.log('🔧 开始设置事件监听器')

    // 监听工具栏变化
    this.toolChangeHandler = (e: ToolChangeEvent) => {
      // 在切换工具时停止绘制模式
      if (
        e.detail.tool !== 'shapes' &&
        e.detail.tool !== 'rectangle' &&
        e.detail.tool !== 'circle' &&
        e.detail.tool !== 'triangle' &&
        e.detail.tool !== 'line'
      ) {
        Path.stopDrawing()
      }
      this.state.currentTool = e.detail.tool
      // 手形工具：进入时清除选择并使用抓手光标；其他工具恢复默认光标
      if (this.stage) {
        if (this.state.currentTool === 'hand') {
          this.transformer?.nodes([])
          this.updateSelectionStatus([])
          applyCursor(this.stage.container(), 'grab')
          // 禁用所有 shape 的拖拽，防止在手形下移动图形
          const layer = this.layer || (this.stage.children?.[1] as Konva.Layer)
          const children = (layer?.children || []).filter(
            (child: Konva.Node) => child !== this.transformer
          )
          children.forEach((child: any) => {
            if (typeof child.draggable === 'function' && child.draggable()) {
              child.draggable(false)
              this.handDisabledDraggableIds.add(child.id())
            }
          })
        } else {
          applyCursor(this.stage.container(), 'default')
          // 恢复被禁用拖拽
          if (this.handDisabledDraggableIds.size > 0) {
            const layer = this.layer || (this.stage.children?.[1] as Konva.Layer)
            const children = (layer?.children || []).filter(
              (child: Konva.Node) => child !== this.transformer
            )
            children.forEach((child: any) => {
              if (this.handDisabledDraggableIds.has(child.id())) {
                if (typeof child.draggable === 'function') child.draggable(true)
              }
            })
            this.handDisabledDraggableIds.clear()
          }
        }
      }
    }
    document.addEventListener('tool-changed', this.toolChangeHandler as EventListener)

    // 监听添加测试图形事件
    this.addTestShapesHandler = (e: CustomEvent<{ shapes: TestShape[] }>) => {
      const testShapes = e.detail.shapes
      // Canvas接收到添加图形事件

      if (!this.layer) {
        console.error('❌ Konva layer 未初始化')
        return
      }

      // 在 Konva 上创建图形
      testShapes.forEach((shape: TestShape) => {
        if (shape.type === 'rect') {
          const rect = new Konva.Rect({
            id: shape.id,
            x: shape.x,
            y: shape.y,
            width: shape.width,
            height: shape.height,
            stroke: '#3b82f6',
            strokeWidth: 2,
            fill: 'rgba(59, 130, 246, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(rect) // 绑定拖拽事件
          this.layer!.add(rect)
        } else if (shape.type === 'circle') {
          const circle = new Konva.Circle({
            id: shape.id,
            x: shape.x + shape.radius,
            y: shape.y + shape.radius,
            radius: shape.radius,
            stroke: '#3b82f6',
            strokeWidth: 2,
            fill: 'rgba(59, 130, 246, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(circle) // 绑定拖拽事件
          this.layer!.add(circle)
        } else if (shape.type === 'ellipse') {
          const ellipse = new Konva.Ellipse({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            radiusX: shape.width / 2,
            radiusY: shape.height / 2,
            stroke: '#06b6d4',
            strokeWidth: 2,
            fill: 'rgba(6, 182, 212, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(ellipse) // 绑定拖拽事件
          this.layer!.add(ellipse)
        } else if (shape.type === 'triangle') {
          const triangle = new Konva.RegularPolygon({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            sides: 3,
            radius: Math.min(shape.width, shape.height) / 2,
            stroke: '#ef4444',
            strokeWidth: 2,
            fill: 'rgba(239, 68, 68, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(triangle) // 绑定拖拽事件
          this.layer!.add(triangle)
        } else if (shape.type === 'pentagon') {
          const pentagon = new Konva.RegularPolygon({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            sides: 5,
            radius: Math.min(shape.width, shape.height) / 2,
            stroke: '#f59e0b',
            strokeWidth: 2,
            fill: 'rgba(245, 158, 11, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(pentagon) // 绑定拖拽事件
          this.layer!.add(pentagon)
        } else if (shape.type === 'hexagon') {
          const hexagon = new Konva.RegularPolygon({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            sides: 6,
            radius: Math.min(shape.width, shape.height) / 2,
            stroke: '#10b981',
            strokeWidth: 2,
            fill: 'rgba(16, 185, 129, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(hexagon) // 绑定拖拽事件
          this.layer!.add(hexagon)
        } else if (shape.type === 'star') {
          const star = new Konva.Star({
            id: shape.id,
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
            numPoints: 5,
            innerRadius: shape.width / 4,
            outerRadius: shape.width / 2,
            stroke: '#8b5cf6',
            strokeWidth: 2,
            fill: 'rgba(139, 92, 246, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(star) // 绑定拖拽事件
          this.layer!.add(star)
        } else if (shape.type === 'heart') {
          // 创建心形路径 - 修正位置计算
          const heartPath = this.createHeartPath(shape.width / 2, shape.height / 2, shape.width / 2)
          const heart = new Konva.Path({
            id: shape.id,
            x: shape.x, // 设置正确的x位置
            y: shape.y, // 设置正确的y位置
            data: heartPath,
            stroke: '#ec4899',
            strokeWidth: 2,
            fill: 'rgba(236, 72, 153, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(heart) // 绑定拖拽事件
          this.layer!.add(heart)
        } else if (shape.type === 'diamond') {
          // 创建菱形路径 - 修正位置计算
          const cx = shape.width / 2
          const cy = shape.height / 2
          const w = shape.width / 2
          const h = shape.height / 2
          const diamondPath = `M ${cx} ${cy - h} L ${cx + w} ${cy} L ${cx} ${cy + h} L ${
            cx - w
          } ${cy} Z`
          const diamond = new Konva.Path({
            id: shape.id,
            x: shape.x, // 设置正确的x位置
            y: shape.y, // 设置正确的y位置
            data: diamondPath,
            stroke: '#f97316',
            strokeWidth: 2,
            fill: 'rgba(249, 115, 22, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(diamond) // 绑定拖拽事件
          this.layer!.add(diamond)
        } else if (shape.type === 'arrow') {
          // 创建箭头路径 - 修正位置计算
          const arrowPath = this.createArrowPath(0, 0, shape.width, shape.height)
          const arrow = new Konva.Path({
            id: shape.id,
            x: shape.x, // 设置正确的x位置
            y: shape.y, // 设置正确的y位置
            data: arrowPath,
            stroke: '#6366f1',
            strokeWidth: 2,
            fill: 'rgba(99, 102, 241, 0.1)',
            draggable: true,
            name: 'shape',
          })
          this.bindDragEvents(arrow) // 绑定拖拽事件
          this.layer!.add(arrow)
        }
      })
      this.undateLayer()
      // 重绘 Konva 层
      this.layer!.draw()

      // 测试图形已创建
    }
    document.addEventListener('add-test-shapes', this.addTestShapesHandler)

    // 监听布尔运算结果事件
    this.booleanResultHandler = (e: CustomEvent) => {
      const resultShape = e.detail.resultShape
      // Canvas接收到布尔运算结果

      if (!this.layer) {
        console.error('❌ Konva layer 未初始化')
        return
      }

      let resultNode: Konva.Shape

      if (resultShape.type === 'path' && resultShape.pathData) {
        // 对于路径类型，使用 Konva.Path 来保持精确性
        console.log('🎨 创建精确的路径结果图形')
        console.log('🎨 pathData:', resultShape.pathData)
        console.log('🎨 原始坐标:', resultShape.x, resultShape.y)

        // 对于 path 类型，x, y 应该设为 0，因为 pathData 已经包含了绝对坐标
        resultNode = new Konva.Path({
          id: resultShape.id || `boolean-result-${Date.now()}`,
          x: 0, // 设为 0，因为 pathData 包含绝对坐标
          y: 0, // 设为 0，因为 pathData 包含绝对坐标
          data: resultShape.pathData, // 使用原始的 pathData
          stroke: '#10b981',
          strokeWidth: 3,
          fill: 'rgba(16, 185, 129, 0.2)',
          draggable: true,
          name: 'shape boolean-result', // 结果用于选择/清除
          shapeType: 'boolean-result', // 标识为布尔运算结果
          // 存储原始路径数据以支持变换
          originalPathData: resultShape.pathData,
        })

        // 创建专门的布尔结果变换器
        const booleanTransformer = createBooleanResultTransformer(resultNode as Konva.Path)

        // 将变换器存储在节点上，以便后续清理
        ;(resultNode as KonvaPathWithTransformer).booleanTransformer = booleanTransformer

        // 绑定拖拽事件
        this.bindDragEvents(resultNode)
      } else {
        // 对于其他类型，使用矩形作为后备
        console.log('🎨 创建矩形结果图形')
        resultNode = new Konva.Rect({
          id: resultShape.id || `boolean-result-${Date.now()}`,
          x: resultShape.x,
          y: resultShape.y,
          width: resultShape.width,
          height: resultShape.height,
          stroke: '#10b981',
          strokeWidth: 3,
          fill: 'rgba(16, 185, 129, 0.2)',
          draggable: true,
          name: 'shape boolean-result', // 结果用于选择/清除
          shapeType: 'boolean-result', // 标识为布尔运算结果
        })

        // 为矩形图形添加变换事件监听
        resultNode.on('transform', () => {
          console.log('🔄 矩形结果正在变换')
        })

        resultNode.on('transformend', () => {
          console.log('✅ 矩形结果变换完成')
        })

        // 绑定拖拽事件
        this.bindDragEvents(resultNode)
      }

      this.layer!.add(resultNode)
      this.layer!.draw()
      console.log('✅ 布尔运算结果已显示在画布上')
    }
    document.addEventListener(
      'boolean-operation-result',
      this.booleanResultHandler as EventListener
    )

    // 监听历史应用：批量应用布尔结果
    this.applyBooleanResultsHandler = (e: CustomEvent) => {
      const { results } = e.detail as { results: Array<{ id: string; pathData: string }> }
      if (!this.layer) return
      results.forEach(r => {
        const node = new Konva.Path({
          id: r.id,
          x: 0,
          y: 0,
          data: r.pathData,
          stroke: '#10b981',
          strokeWidth: 3,
          fill: 'rgba(16, 185, 129, 0.2)',
          draggable: true,
          name: 'shape boolean-result',
          shapeType: 'boolean-result',
          originalPathData: r.pathData,
        })
        this.bindDragEvents(node)
        this.layer!.add(node)
      })
      this.layer.draw()
    }
    document.addEventListener(
      'apply-boolean-results',
      this.applyBooleanResultsHandler as EventListener
    )

    // 监听移除单个布尔结果事件（用于只撤销最后一个）
    this.removeBooleanResultHandler = (e: CustomEvent) => {
      const { id } = e.detail as { id: string }
      if (!this.layer || !id) return
      const node = this.layer.findOne(`#${id}`)
      if (node) {
        node.destroy()
        this.layer.draw()
      }
    }
    document.addEventListener(
      'remove-boolean-result',
      this.removeBooleanResultHandler as EventListener
    )

    // 监听清除选择事件
    this.clearSelectionHandler = () => {
      console.log('🧹 Canvas接收到清除选择事件')

      if (this.transformer) {
        this.transformer.nodes([])
        this.layer!.draw()
        this.updateSelectionStatus([])
        console.log('✅ 已清除所有选择')
      }
    }
    document.addEventListener('clear-selection', this.clearSelectionHandler as EventListener)

    // 监听清除结果事件
    this.clearResultHandler = () => {
      console.log('🗑️ Canvas接收到清除结果事件')

      if (this.layer) {
        this.layer.find('.boolean-result').forEach(shape => shape.destroy())
        this.layer.draw()
        console.log('✅ 已清除所有布尔运算结果')
      }
    }
    document.addEventListener('clear-result', this.clearResultHandler as EventListener)

    // 监听重置场景事件
    this.resetSceneHandler = () => {
      console.log('🔄 Canvas接收到重置场景事件')

      if (this.layer) {
        // 清除所有结果图形
        this.layer.find('.boolean-result').forEach(shape => shape.destroy())

        // 重置所有图形位置到初始状态
        const initialPositions = [
          { id: 'test-rect-1', x: 100, y: 100 },
          { id: 'test-circle-1', x: 200, y: 120 },
          { id: 'test-triangle-1', x: 300, y: 100 },
          { id: 'test-star-1', x: 400, y: 100 },
        ]

        initialPositions.forEach(({ id, x, y }) => {
          const shape = this.layer!.find(`#${id}`)[0]
          if (shape) {
            shape.x(x)
            shape.y(y)
            shape.rotation(0)
            shape.scaleX(1)
            shape.scaleY(1)
          }
        })

        this.layer.draw()
        console.log('✅ 场景已重置')
      }
    }
    document.addEventListener('reset-scene', this.resetSceneHandler as EventListener)

    // 监听添加随机图形事件
    this.addRandomShapeHandler = (e: CustomEvent) => {
      const { shape } = e.detail
      console.log('🎲 Canvas接收到添加随机图形事件:', shape)

      if (!this.layer) {
        console.error('❌ Konva layer 未初始化')
        return
      }

      let konvaShape: Konva.Shape

      if (shape.type === 'rect') {
        konvaShape = new Konva.Rect({
          id: shape.id,
          x: shape.x,
          y: shape.y,
          width: shape.width,
          height: shape.height,
          stroke: shape.color,
          strokeWidth: 2,
          fill: shape.color + '20',
          draggable: true,
          name: 'shape',
        })
      } else {
        konvaShape = new Konva.Circle({
          id: shape.id,
          x: shape.x,
          y: shape.y,
          radius: shape.radius,
          stroke: shape.color,
          strokeWidth: 2,
          fill: shape.color + '20',
          draggable: true,
          name: 'shape',
        })
      }

      this.bindDragEvents(konvaShape) // 绑定拖拽事件
      this.layer.add(konvaShape)

      this.layer!.draw()
      this.undateLayer()

      console.log('✅ 随机图形已添加到画布')
    }
    document.addEventListener('add-random-shape', this.addRandomShapeHandler as EventListener)

    // 监听吸附功能切换事件
    this.toggleSnapHandler = (e: CustomEvent) => {
      const { enabled } = e.detail
      console.log('🎯 Canvas接收到吸附切换事件:', enabled)

      const result = this.toggleSnap(enabled)
      console.log(`✅ 吸附功能已${result ? '启用' : '禁用'}`)
    }
    document.addEventListener('toggle-snap', this.toggleSnapHandler)

    // 监听辅助线切换事件
    this.toggleGuidesHandler = (e: CustomEvent) => {
      const { enabled } = e.detail
      console.log('📏 Canvas接收到辅助线切换事件:', enabled)

      this.state.showGuides = enabled

      if (!enabled) {
        // 如果禁用辅助线，清除所有现有的辅助线
        this.clearAlignmentGuides()
      }

      console.log(`✅ 辅助线显示已${enabled ? '启用' : '禁用'}`)
    }
    document.addEventListener('toggle-guides', this.toggleGuidesHandler)

    // 监听黄金比例切换事件
    this.toggleGoldenRatioHandler = (e: CustomEvent) => {
      const { enabled } = e.detail
      console.log('🌟 Canvas接收到黄金比例切换事件:', enabled)

      const result = this.toggleGoldenRatio(enabled)
      console.log(`✅ 黄金比例功能已${result ? '启用' : '禁用'}`)
    }
    document.addEventListener('toggle-golden-ratio', this.toggleGoldenRatioHandler)

    // 监听布尔组结果事件
    this.booleanGroupResultHandler = (e: CustomEvent) => {
      const { groupId, groupName, pathData, operation, visible, enabled } = e.detail
      console.log(
        '🖼️ Canvas接收到布尔组结果:',
        { groupId, groupName, operation, pathData },
        e.detail
      )

      if (visible && enabled) {
        this.displayBooleanGroupResult(groupId, groupName, pathData, operation)
      } else {
        this.hideBooleanGroupResult(groupId)
      }
    }
    document.addEventListener('boolean-group-result', this.booleanGroupResultHandler)

    // 🔥 新增：监听布尔组结果隐藏/删除事件
    this.booleanGroupResultHideHandler = (e: CustomEvent) => {
      const { groupId, action } = e.detail
      console.log(`🧹 Canvas接收到布尔组清理请求:`, { groupId, action })

      // 清理画布上的布尔组结果显示
      this.hideBooleanGroupResult(groupId)

      if (action === 'delete') {
        console.log(`✅ 布尔组 ${groupId} 的画布结果已清理（删除操作）`)
      }
    }
    document.addEventListener('boolean-group-result-hide', this.booleanGroupResultHideHandler)

    // 监听新组件实例创建事件，并触发图层更新
    document.addEventListener('undatelayer', () => {
      this.undateLayer()
    })

    // 监听来自图层面板的选择事件
    document.addEventListener('select-shape-on-canvas', (e: CustomEvent) => {
      const { nodeId } = e.detail
      if (!nodeId || !this.layer || !this.transformer) return

      const nodeToSelect = this.layer.findOne('#' + nodeId)

      if (nodeToSelect) {
        this.transformer.nodes([nodeToSelect])
        this.layer.draw()

        // 通知选择状态变化，确保属性面板能够获取到选中的图形
        this.updateSelectionStatus([nodeToSelect])

        // 通知Path模块选择状态变化（供属性面板使用）
        Path.setSelectedShape(nodeToSelect as Konva.Shape)
      }
    })

    // 🔥 添加Shape Builder悬停探测事件监听器
    document.addEventListener('enable-shape-builder-hover', this.enableShapeBuilderHoverHandler)
    document.addEventListener('disable-shape-builder-hover', this.disableShapeBuilderHoverHandler)
    document.addEventListener(
      'highlight-shape-builder-region',
      this.highlightShapeBuilderRegionHandler
    )
    document.addEventListener('shape-builder-hover', this.shapeBuilderHoverHandler)
    document.addEventListener('update-detected-regions', this.updateDetectedRegionsHandler)

    // 监听窗口resize事件，使用防抖
    let resizeTimeout: number
    this.resizeHandler = () => {
      clearTimeout(resizeTimeout)
      resizeTimeout = setTimeout(() => {
        this.resizeCanvas()
      }, 100)
    }
    window.addEventListener('resize', this.resizeHandler)

    this.importBgHandler = (e: CustomEvent) => {
      const files: FileList | File[] = e.detail?.files
      if (!files || (files as any).length === 0) return
      const arr = Array.from(files as any as File[])
      // 串行或并行都可。这里并行。
      Promise.all(arr.map(f => this.importBackgroundImageFromFile(f, 'contain'))).catch(err =>
        console.error('导入背景图失败：', err)
      )
    }
    document.addEventListener(
      'import-background-image-files',
      this.importBgHandler as EventListener
    )

    // 标记事件监听器已设置
    this.eventListenersSetup = true
    console.log('✅ 事件监听器设置完成')
  }

  // ===== Shape Builder悬停探测方法 =====

  // 启用Shape Builder悬停探测
  private enableShapeBuilderHoverHandler = (e: CustomEvent) => {
    const { enabled, shapes, mode, highlightConfig } = e.detail
    console.log('🔍 Canvas接收到启用Shape Builder悬停探测:', {
      enabled,
      shapesCount: shapes?.length,
      mode,
      highlightConfig,
    })

    if (enabled && this.stage) {
      // 启用鼠标移动监听
      this.stage.on('mousemove', this.handleShapeBuilderMouseMove)

      // 存储高亮配置和当前选中的图形
      this.highlightConfig = highlightConfig
      this.currentSelectedShapes = shapes || []

      // 🔥 监听图形变化事件
      this.setupShapeChangeListeners()

      // 🔥 设置Canvas数据提取监听器
      this.setupCanvasExtractListener()

      console.log('✅ Shape Builder悬停探测已启用，等待区域数据...')
    }
  }

  // 禁用Shape Builder悬停探测
  private disableShapeBuilderHoverHandler = (e: CustomEvent) => {
    const { enabled, clearHighlights } = e.detail
    console.log('🔍 Canvas接收到禁用Shape Builder悬停探测:', { enabled, clearHighlights })

    if (this.stage) {
      // 禁用鼠标移动监听
      this.stage.off('mousemove', this.handleShapeBuilderMouseMove)

      // 🔥 清理图形变化监听器
      this.cleanupShapeChangeListeners()

      // 清除所有高亮
      if (clearHighlights) {
        this.clearShapeBuilderHighlights()
      }

      // 🔥 清空所有相关状态
      this.currentSelectedShapes = []
      this.detectedRegions = []
      this.highlightConfig = null

      console.log('✅ Shape Builder悬停探测已禁用，所有状态已清理')
    }
  }

  // 高亮显示Shape Builder区域
  private highlightShapeBuilderRegionHandler = (e: CustomEvent) => {
    const { region, enabled, highlightStyle } = e.detail
    console.log('🎯 Canvas接收到高亮Shape Builder区域:', { region, enabled, highlightStyle })

    if (enabled && region && this.layer) {
      this.showShapeBuilderHighlight(region, highlightStyle)
    } else {
      this.clearShapeBuilderHighlights()
    }
  }

  // 处理Shape Builder悬停事件
  private shapeBuilderHoverHandler = (e: CustomEvent) => {
    const { x, y } = e.detail
    console.log('🖱️ Canvas接收到Shape Builder悬停事件:', { x, y })

    // 这里可以添加额外的悬停处理逻辑
  }

  // 🔥 性能优化：节流鼠标移动事件
  private mouseMoveThrottleTimer: number | null = null
  private lastMousePosition = { x: 0, y: 0 }
  private lastHighlightedRegion: any = null

  // 处理鼠标移动事件 - 性能优化版
  private handleShapeBuilderMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!this.stage) return

    const pos = this.stage.getPointerPosition()
    if (!pos) return

    // 🔥 节流处理：限制检测频率
    if (this.mouseMoveThrottleTimer) {
      clearTimeout(this.mouseMoveThrottleTimer)
    }

    this.mouseMoveThrottleTimer = window.setTimeout(() => {
      // 检查鼠标位置是否发生显著变化
      const dx = Math.abs(pos.x - this.lastMousePosition.x)
      const dy = Math.abs(pos.y - this.lastMousePosition.y)

      if (dx > 5 || dy > 5) {
        // 只有移动超过5像素才检测
        this.lastMousePosition = { x: pos.x, y: pos.y }
        this.detectAndHighlightRegion(pos.x, pos.y)
      }
    }, 16) // 约60fps的检测频率

    // 发送悬停事件到面板（也进行节流）
    if (!this.hoverEventThrottleTimer) {
      this.hoverEventThrottleTimer = window.setTimeout(() => {
        const hoverEvent = new CustomEvent('shape-builder-hover', {
          detail: { x: pos.x, y: pos.y },
        })
        document.dispatchEvent(hoverEvent)
        this.hoverEventThrottleTimer = null
      }, 50) // 20fps的事件发送频率
    }
  }

  private hoverEventThrottleTimer: number | null = null

  // 🔥 性能优化：区域检测缓存
  private regionDetectionCache = new Map<string, any>()
  private cacheHitCount = 0
  private cacheMissCount = 0

  // 🔥 实时检测并高亮区域（性能优化版）
  private detectAndHighlightRegion(x: number, y: number) {
    // 从面板获取预计算的区域数据
    const detectedRegions = this.getDetectedRegionsFromPanel()

    if (!detectedRegions || detectedRegions.length === 0) {
      return
    }

    // 🔥 性能优化：减少日志输出
    if (this.debugMode) {
      console.log(`🔍 检测鼠标位置 (${x}, ${y})，区域数量: ${detectedRegions.length}`)
    }

    // 🔥 缓存键：鼠标位置和区域数量
    const cacheKey = `${Math.round(x / 5)}_${Math.round(y / 5)}_${detectedRegions.length}`

    // 检查缓存
    if (this.regionDetectionCache.has(cacheKey)) {
      this.cacheHitCount++
      const cachedResult = this.regionDetectionCache.get(cacheKey)

      // 如果缓存的结果与当前高亮相同，跳过处理
      if (this.lastHighlightedRegion && this.lastHighlightedRegion.id === cachedResult?.id) {
        return
      }

      this.lastHighlightedRegion = cachedResult
      if (cachedResult) {
        if (this.debugMode) {
          console.log('🎯 使用缓存找到悬停区域:', cachedResult.description)
        }
        this.showShapeBuilderHighlight(cachedResult)
      } else {
        this.clearShapeBuilderHighlights()
      }
      return
    }

    this.cacheMissCount++

    // 🔥 快速边界框预筛选
    const candidateRegions = detectedRegions.filter(region => {
      if (!region.bounds) return false
      const bounds = region.bounds
      return (
        x >= bounds.x &&
        x <= bounds.x + bounds.width &&
        y >= bounds.y &&
        y <= bounds.y + bounds.height
      )
    })

    if (candidateRegions.length === 0) {
      this.regionDetectionCache.set(cacheKey, null)
      this.lastHighlightedRegion = null
      this.clearShapeBuilderHighlights()
      return
    }

    // 🔥 找到鼠标位置所在的区域（优先选择最小的闭合块）
    const hoveredRegion = this.findBestRegionAtPoint(x, y, candidateRegions)

    // 缓存结果
    this.regionDetectionCache.set(cacheKey, hoveredRegion)

    // 限制缓存大小
    if (this.regionDetectionCache.size > 200) {
      const firstKey = this.regionDetectionCache.keys().next().value
      this.regionDetectionCache.delete(firstKey)
    }

    if (hoveredRegion) {
      if (this.debugMode) {
        console.log('🎯 找到悬停区域:', hoveredRegion.description)
      }
      this.lastHighlightedRegion = hoveredRegion
      this.showShapeBuilderHighlight(hoveredRegion)
    } else {
      this.lastHighlightedRegion = null
      this.clearShapeBuilderHighlights()
    }
  }
  // 🔥 找到最佳匹配区域（修复版 - 最小闭合块）
  private findBestRegionAtPoint(x: number, y: number, regions: any[]) {
    let bestRegion = null
    let minShapes = Infinity

    if (this.debugMode) {
      console.log(`🔍 在 ${regions.length} 个区域中查找点 (${x}, ${y})`)
    }

    // 🔥 修复：找到参与图形数量最少的区域（最小的闭合块）
    for (const region of regions) {
      // 兼容新旧数据结构
      const participatingShapes = region.participatingShapes || region.shapes?.length || 0
      const description = region.description || `区域${region.id}`

      if (this.debugMode) {
        console.log(
          `🔍 检查区域: ${description}, 参与图形: ${participatingShapes}, 操作: ${region.operation}`
        )
      }

      if (this.isPointInRegion(x, y, region)) {
        if (this.debugMode) {
          console.log(
            `✅ 点 (${x}, ${y}) 在区域 ${description} 内，参与图形数: ${participatingShapes}`
          )
        }

        // 🔥 优先选择参与图形数量最少的区域（最小闭合块）
        if (participatingShapes < minShapes) {
          minShapes = participatingShapes
          bestRegion = region
          if (this.debugMode) {
            console.log(`🎯 更新最佳区域: ${description} (参与图形数: ${participatingShapes})`)
          }
        }
      } else {
        if (this.debugMode) {
          console.log(`❌ 点 (${x}, ${y}) 不在区域 ${description} 内`)
        }
      }
    }

    if (bestRegion) {
      const finalDescription = bestRegion.description || `区域${bestRegion.id}`
      const finalParticipatingShapes =
        bestRegion.participatingShapes || bestRegion.shapes?.length || 0
      if (this.debugMode) {
        console.log(
          `🎯 最终选择最小闭合块: ${finalDescription} (参与图形数: ${finalParticipatingShapes})`
        )
      }
    } else {
      if (this.debugMode) {
        console.log(`❌ 未找到任何匹配的区域`)
      }
    }

    return bestRegion
  }

  // 🔥 存储检测到的区域数据
  private detectedRegions: any[] = []

  // 🔥 存储高亮配置
  private highlightConfig: any = null

  // 🔥 存储当前选中的图形信息，用于检测变化
  private currentSelectedShapes: any[] = []

  // 🔥 更新检测到的区域数据
  private updateDetectedRegionsHandler = (e: CustomEvent) => {
    const { regions, enabled, fromCache, computationTime } = e.detail
    console.log('🔄 Canvas接收到检测区域更新:', {
      regionsCount: regions?.length,
      enabled,
      fromCache,
      computationTime: computationTime ? `${computationTime.toFixed(2)}ms` : 'N/A',
    })

    this.detectedRegions = regions || []

    // 🔥 添加详细的区域数据日志
    if (regions && regions.length > 0) {
      console.log('🔍 接收到的区域数据详情:')
      regions.forEach((region, index) => {
        console.log(`  区域${index + 1}:`, {
          id: region.id,
          description: region.description,
          shapes: region.shapes,
          operation: region.operation,
          bounds: region.bounds,
          hasPathData: !!region.pathData,
          pathDataLength: region.pathData?.length || 0,
        })
      })
    }

    // 🔥 当区域数据更新时，清除旧的检测缓存
    if (!fromCache) {
      this.regionDetectionCache.clear()
      this.cacheHitCount = 0
      this.cacheMissCount = 0
      console.log('🧹 区域数据更新，清除检测缓存')
    }
  }

  // 🔥 设置图形变化监听器
  private setupShapeChangeListeners = () => {
    if (!this.stage) return

    // 监听图形变换事件
    this.stage.on('dragmove', this.handleShapeChange)
    this.stage.on('dragend', this.handleShapeChange)
    this.stage.on('transform', this.handleShapeChange)
    this.stage.on('transformend', this.handleShapeChange)

    // 监听图形属性变化事件
    this.stage.on('change', this.handleShapeChange)

    // 🔥 移除会导致冲突的鼠标事件监听
    // this.stage.on('mouseover', this.handleShapeChange)  // 移除 - 会与悬停检测冲突
    // this.stage.on('mouseout', this.handleShapeChange)   // 移除 - 会与悬停检测冲突

    // 监听图层变化
    if (this.layer) {
      this.layer.on('add', this.handleShapeChange)
      this.layer.on('remove', this.handleShapeChange)
    }

    console.log('🔍 图形变化监听器已设置（优化版）')
  }

  // 🔥 修复：响应BooleanGroup请求Canvas实时图形数据
  private canvasExtractHandler = ((e: CustomEvent) => {
    const { requestedIds, callback } = e.detail

    if (!requestedIds || !callback || !this.layer) {
      return
    }

    console.log('🔍 Canvas接收到图形数据提取请求:', requestedIds)

    // 从Canvas图层中提取请求的图形数据
    const elements: any[] = []

    for (const requestedId of requestedIds) {
      // 在Canvas图层中查找对应ID的图形
      const shape = this.layer.findOne(`#${requestedId}`) as Konva.Shape

      if (shape && shape.id()) {
        // 提取图形信息
        const elementData = this.extractShapeInfo(shape)
        elements.push(elementData)

        console.log(`✅ 提取图形数据: ${shape.id()}`, {
          type: elementData.type,
          position: { x: elementData.x, y: elementData.y },
          size: { width: elementData.width, height: elementData.height },
          hasPathData: !!elementData.pathData,
        })
      } else {
        console.warn(`⚠️ 未找到图形: ${requestedId}`)
      }
    }

    // 同步返回提取的数据
    callback(elements)

    console.log(`🔧 Canvas返回 ${elements.length} 个图形的实时数据`)
  }) as EventListener

  private setupCanvasExtractListener = () => {
    document.addEventListener('extract-canvas-elements', this.canvasExtractHandler)
  }

  // 🔥 清理图形变化监听器
  private cleanupShapeChangeListeners = () => {
    if (!this.stage) return

    this.stage.off('dragmove', this.handleShapeChange)
    this.stage.off('dragend', this.handleShapeChange)
    this.stage.off('transform', this.handleShapeChange)
    this.stage.off('transformend', this.handleShapeChange)
    this.stage.off('change', this.handleShapeChange)

    // 🔥 清理增强的监听器（已移除冲突的鼠标事件）
    // this.stage.off('mouseover', this.handleShapeChange)  // 已移除
    // this.stage.off('mouseout', this.handleShapeChange)   // 已移除

    // 清理图层监听器
    if (this.layer) {
      this.layer.off('add', this.handleShapeChange)
      this.layer.off('remove', this.handleShapeChange)
    }

    // 🔥 清理Canvas数据提取监听器
    document.removeEventListener('extract-canvas-elements', this.canvasExtractHandler)

    console.log('🔍 图形变化监听器已清理（优化版）')
  }

  // 🔥 触发图形变化重新计算
  private triggerShapeChangeRecalculation = (shapes: any[]) => {
    if (shapes && shapes.length >= 2) {
      console.log('🔄 触发图形变化重新计算:', { shapesCount: shapes.length })

      // 通知面板重新计算区域
      const changeEvent = new CustomEvent('shape-change-detected', {
        detail: {
          shapes: shapes,
          timestamp: Date.now(),
          triggerType: 'selection-change', // 标记触发类型
        },
      })
      document.dispatchEvent(changeEvent)
    }
  }

  // 🔥 监听图形变化，触发重新计算
  private handleShapeChange = () => {
    // 🔥 修复：优先使用选中的图形，如果没有选中图形，则检查所有图形
    let shapesToNotify: any[] = []

    if (this.currentSelectedShapes.length > 0) {
      // 有选中图形时，只通知选中的图形变化
      shapesToNotify = this.currentSelectedShapes
      console.log('🔄 检测到选中图形变化，触发重新计算...', {
        选中图形数: shapesToNotify.length,
        变化图形IDs: shapesToNotify.map((s: any) => s.id),
      })
    } else {
      // 没有选中图形时，获取所有图形（可能是程序化变化）
      const allShapes =
        this.layer?.children?.filter(
          child =>
            child !== this.transformer &&
            child.getClassName() !== 'Group' &&
            child.id() && // 只包含有ID的图形
            !child.id().startsWith('boolean-group-') // 🔥 排除布尔组结果，避免循环依赖
        ) || []

      if (allShapes.length > 0) {
        // 提取图形信息
        shapesToNotify = allShapes.map(shape => this.extractShapeInfo(shape as Konva.Shape))

        console.log('🔄 检测到图形变化（无选中），触发重新计算...', {
          总图形数: allShapes.length,
          变化图形IDs: shapesToNotify.map(s => s.id),
        })
      }
    }

    if (shapesToNotify.length > 0) {
      // 通知面板重新计算区域
      const changeEvent = new CustomEvent('shape-change-detected', {
        detail: {
          shapes: shapesToNotify,

          timestamp: Date.now(),
          triggerType: 'property-change', // 标记触发类型
        },
      })
      document.dispatchEvent(changeEvent)
    }
  }

  // 🔥 从存储中获取检测到的区域
  private getDetectedRegionsFromPanel(): any[] {
    return this.detectedRegions
  }

  // 🔥 在指定点查找区域
  private findRegionAtPoint(x: number, y: number, regions: any[]) {
    for (const region of regions) {
      if (this.isPointInRegion(x, y, region)) {
        console.log(`✅ 点 (${x}, ${y}) 在区域 ${region.description} 内`)
        return region
      }
    }
    console.log(`❌ 点 (${x}, ${y}) 不在任何区域内`)
    return null
  }

  // 🔥 检查点是否在区域内（简化版）
  private isPointInRegion(x: number, y: number, region: any) {
    if (!region.bounds) return false

    // 使用边界框检测（更可靠）
    const bounds = region.bounds
    const inBounds =
      x >= bounds.x &&
      x <= bounds.x + bounds.width &&
      y >= bounds.y &&
      y <= bounds.y + bounds.height

    if (!inBounds) {
      console.log(`❌ 点 (${x}, ${y}) 不在边界框内:`, bounds)
      return false
    }

    // 🔥 如果通过了边界框检测，进行简单的路径检测
    return this.isPointInPathSimple(x, y, region.pathData)
  }
  // 🔥 简化的路径内点检测（优化版）
  private isPointInPathSimple(x: number, y: number, pathData: string): boolean {
    try {
      // 检查路径数据是否有效
      if (!pathData || pathData.trim() === '') {
        if (this.debugMode) {
          console.warn('路径数据为空')
        }
        return false
      }

      // 简单的路径检测：检查是否包含有效的路径命令
      const validCommands = ['M', 'L', 'C', 'Q', 'Z', 'm', 'l', 'c', 'q', 'z']
      const hasValidCommands = validCommands.some(cmd => pathData.includes(cmd))

      if (!hasValidCommands) {
        if (this.debugMode) {
          console.warn('路径数据不包含有效命令:', pathData)
        }
        return false
      }

      // 🔥 使用更精确的路径检测
      // 创建临时SVG元素来检测点是否在路径内
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('width', '1000')
      svg.setAttribute('height', '1000')
      svg.style.position = 'absolute'
      svg.style.left = '-9999px'
      svg.style.top = '-9999px'

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', pathData)
      path.setAttribute('fill', 'black')
      svg.appendChild(path)
      document.body.appendChild(svg)

      // 使用isPointInFill方法检测
      const point = svg.createSVGPoint()
      point.x = x
      point.y = y

      const isInside = path.isPointInFill(point)

      // 清理临时元素
      document.body.removeChild(svg)

      if (this.debugMode) {
        console.log(`🔍 路径检测结果: ${isInside ? '✅ 在路径内' : '❌ 不在路径内'}`)
      }
      return isInside
    } catch (error) {
      if (this.debugMode) {
        console.warn('路径检测失败，回退到边界框检测:', error)
      }
      // 如果检测失败，使用更保守的策略：只在边界框中心区域返回true
      return false
    }
  }

  // 🔥 性能优化：高亮元素缓存
  private highlightPath: Konva.Path | null = null
  private debugMode = true // 调试模式开关 - 临时开启用于调试

  // 显示Shape Builder高亮（性能优化版）
  private showShapeBuilderHighlight(region: any) {
    if (!this.layer || !region.pathData) {
      if (this.debugMode) {
        console.warn('无法显示高亮：layer或pathData为空', {
          layer: !!this.layer,
          pathData: !!region.pathData,
        })
      }
      return
    }

    try {
      // 🔥 优化：重用高亮元素，避免频繁创建和删除
      if (!this.highlightPath) {
        this.highlightPath = new Konva.Path({
          id: 'shape-builder-highlight',
          name: 'shape-builder-highlight',
          draggable: false,
          listening: false,
          zIndex: 1000,
        })
        this.layer.add(this.highlightPath)
        if (this.debugMode) {
          console.log('🎯 创建新的高亮路径元素')
        }
      }

      // 🔥 根据参与图形数量自动设置高亮样式
      const participatingShapes = region.participatingShapes || region.shapes?.length || 0
      let highlightStyle: any

      if (participatingShapes === 1) {
        // 独有区域：蓝色高亮
        highlightStyle = {
          fill: 'rgba(59, 130, 246, 0.6)',
          stroke: '#3b82f6',
          strokeWidth: 2,
          opacity: 0.8,
        }
      } else if (participatingShapes === 2) {
        // 两图形交集：红色高亮
        highlightStyle = {
          fill: 'rgba(239, 68, 68, 0.6)',
          stroke: '#ef4444',
          strokeWidth: 3,
          opacity: 0.8,
        }
      } else {
        // 多图形交集：紫色高亮
        highlightStyle = {
          fill: 'rgba(139, 92, 246, 0.6)',
          stroke: '#8b5cf6',
          strokeWidth: 4,
          opacity: 0.9,
        }
      }

      // 更新高亮元素的属性
      this.highlightPath.setAttrs({
        data: region.pathData,
        fill: highlightStyle.fill,
        stroke: highlightStyle.stroke,
        strokeWidth: highlightStyle.strokeWidth,
        opacity: highlightStyle.opacity,
        visible: true,
      })

      // 🔥 强制重绘图层
      this.layer.batchDraw()

      if (this.debugMode) {
        console.log('🎯 Shape Builder高亮已显示:', region.description, {
          participatingShapes: participatingShapes,
          highlightStyle: highlightStyle,
        })
      }
    } catch (error) {
      console.error('更新高亮路径失败:', error, { region: region })
    }
  }

  // 清除Shape Builder高亮（修复版）
  private clearShapeBuilderHighlights() {
    if (!this.layer) return

    // 🔥 优化：使用缓存的高亮元素
    if (this.highlightPath) {
      this.highlightPath.setAttrs({ visible: false })
      this.layer.batchDraw()
      console.log('🧹 Shape Builder高亮已清除')
    }
  }

  // ===== 布尔组结果显示方法 =====

  private displayBooleanGroupResult(
    groupId: string,
    groupName: string,
    pathData: string,
    operation: string
  ) {
    try {
      if (!this.layer || !pathData) {
        console.warn('无法显示布尔组结果：layer或pathData为空')
        return
      }

      // 移除现有的布尔组结果（如果存在）
      this.hideBooleanGroupResult(groupId)

      // 创建新的路径形状来显示布尔组结果
      const path = new Konva.Path({
        id: `boolean-group-${groupId}`,
        data: pathData,
        fill: 'rgba(59, 130, 246, 0.3)', // 半透明蓝色填充
        stroke: '#3b82f6', // 蓝色边框
        strokeWidth: 2,
        name: 'boolean-group-result',
        draggable: false,
        listening: false, // 不响应鼠标事件，避免与源图形交互冲突
      })

      // 添加到图层
      this.layer.add(path)
      this.layer.draw()

      console.log(`✅ 布尔组结果已显示: ${groupName}`)
    } catch (error) {
      console.error('显示布尔组结果失败:', error)
    }
  }

  private hideBooleanGroupResult(groupId: string) {
    try {
      if (!this.layer) {
        console.warn('无法隐藏布尔组结果：layer为空')
        return
      }

      const existingResult = this.layer.findOne(`#boolean-group-${groupId}`)
      if (existingResult) {
        existingResult.destroy()
        this.layer.draw()
        console.log(`🙈 布尔组结果已隐藏: ${groupId}`)
      }
    } catch (error) {
      console.error('隐藏布尔组结果失败:', error)
    }
  }

  uninstall() {
    if (this.toggleRulersHandler) {
      document.removeEventListener('toggle-rulers', this.toggleRulersHandler as EventListener)
    }
    // 清理事件监听器
    if (this.toolChangeHandler) {
      document.removeEventListener('tool-changed', this.toolChangeHandler)
    }
    if (this.addTestShapesHandler) {
      document.removeEventListener('add-test-shapes', this.addTestShapesHandler)
    }
    if (this.booleanResultHandler) {
      document.removeEventListener('boolean-operation-result', this.booleanResultHandler)
    }
    if (this.clearSelectionHandler) {
      document.removeEventListener('clear-selection', this.clearSelectionHandler)
    }
    if (this.clearResultHandler) {
      document.removeEventListener('clear-result', this.clearResultHandler)
    }
    if (this.resetSceneHandler) {
      document.removeEventListener('reset-scene', this.resetSceneHandler)
    }
    if (this.addRandomShapeHandler) {
      document.removeEventListener('add-random-shape', this.addRandomShapeHandler)
    }
    if (this.toggleSnapHandler) {
      document.removeEventListener('toggle-snap', this.toggleSnapHandler)
    }
    if (this.toggleGuidesHandler) {
      document.removeEventListener('toggle-guides', this.toggleGuidesHandler)
    }
    if (this.toggleGoldenRatioHandler) {
      document.removeEventListener('toggle-golden-ratio', this.toggleGoldenRatioHandler)
    }
    if (this.removeBooleanResultHandler) {
      document.removeEventListener(
        'remove-boolean-result',
        this.removeBooleanResultHandler as EventListener
      )
    }
    if (this.booleanGroupResultHandler) {
      document.removeEventListener('boolean-group-result', this.booleanGroupResultHandler)
    }
    if (this.booleanGroupResultHideHandler) {
      document.removeEventListener('boolean-group-result-hide', this.booleanGroupResultHideHandler)
    }

    // 🔥 清理Shape Builder悬停探测事件监听器
    if (this.enableShapeBuilderHoverHandler) {
      document.removeEventListener(
        'enable-shape-builder-hover',
        this.enableShapeBuilderHoverHandler
      )
    }
    if (this.disableShapeBuilderHoverHandler) {
      document.removeEventListener(
        'disable-shape-builder-hover',
        this.disableShapeBuilderHoverHandler
      )
    }
    if (this.highlightShapeBuilderRegionHandler) {
      document.removeEventListener(
        'highlight-shape-builder-region',
        this.highlightShapeBuilderRegionHandler
      )
    }
    if (this.shapeBuilderHoverHandler) {
      document.removeEventListener('shape-builder-hover', this.shapeBuilderHoverHandler)
    }
    if (this.updateDetectedRegionsHandler) {
      document.removeEventListener('update-detected-regions', this.updateDetectedRegionsHandler)
    }

    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler)
    }
    if (this.konvaUpdateHandler) {
      document.removeEventListener('update-konva-node', this.konvaUpdateHandler as EventListener)
    }
    if (this.navigationKeyHandler) {
      window.removeEventListener('keydown', this.navigationKeyHandler)
    }
    document.removeEventListener('layer-action', this._onLayerAction)
    // 清理虚拟化渲染定时器
    if (this.visibilityUpdateTimer) {
      clearTimeout(this.visibilityUpdateTimer)
      this.visibilityUpdateTimer = null
    }

    // 清理Konva相关资源
    if (this.stage) {
      this.stage.destroy()
      this.stage = null
      this.layer = null
      this.transformer = null
      this.backgroundLayer = null
    }

    // 重置事件监听器设置标志
    this.eventListenersSetup = false
  }

  handleMouseDown = (e: MouseEvent) => {
    console.log(this.stage)
    if (!this.canvasRef || !this.ctx || !this.stage) return

    const pos = this.stage.getPointerPosition()
    if (!pos) return

    this.startX = pos.x
    this.startY = pos.y

    // 如果是移动工具，检查是否点击了形状
    if (this.state.currentTool === 'move') {
      const clickedShape =
        this.getShapeAtPoint(this.startX, this.startY) < console.log('选中', this.state.currentTool)

      if (clickedShape) {
        Object.assign(this.state, {
          selectedShapeId: clickedShape.id,
          isDragging: true,
          dragOffset: {
            x: this.startX - clickedShape.startX,
            y: this.startY - clickedShape.startY,
          },
        })
        // 状态已更新
        this.undateLayer()
      } else {
        this.state.selectedShapeId = null
        // 状态已更新
        this.undateLayer()
      }
      return
    }
    this.undateLayer()
    this.state.isDrawing = true
    // 状态已更新

    if (this.state.currentTool === 'shapes' || this.state.currentTool === 'rectangle') {
      this.ctx.beginPath()
    } else if (this.state.currentTool === 'circle') {
      this.ctx.beginPath()
    } else if (this.state.currentTool === 'line') {
      this.ctx.beginPath()
      this.ctx.moveTo(this.startX, this.startY)
    } else if (this.state.currentTool === 'pen') {
      this.ctx.beginPath()
      this.ctx.moveTo(this.startX, this.startY)
    }
    this.undateLayer()
  }

  handleMouseMove = (e: MouseEvent) => {
    if (!this.canvasRef || !this.ctx || !this.stage) return

    // 使用Konva的getPointerPosition获取考虑缩放和平移的正确坐标
    const pos = this.stage.getPointerPosition()
    if (!pos) return

    const currentX = pos.x
    const currentY = pos.y

    // 如果正在拖拽形状
    if (this.state.isDragging && this.state.selectedShapeId) {
      const newX = currentX - this.state.dragOffset.x
      const newY = currentY - this.state.dragOffset.y

      // 更新形状位置
      const updatedShapes = this.state.shapes.map(shape => {
        if (shape.id === this.state.selectedShapeId) {
          if (shape.type === 'text') {
            // 文本元素只需要更新起始位置
            return {
              ...shape,
              startX: newX,
              startY: newY,
            }
          } else {
            // 其他形状需要保持宽高
            const width = shape.endX - shape.startX
            const height = shape.endY - shape.startY
            return {
              ...shape,
              startX: newX,
              startY: newY,
              endX: newX + width,
              endY: newY + height,
            }
          }
        }
        return shape
      })

      this.state.shapes = updatedShapes
      this.undateLayer()
      // 状态已更新
      this.redrawCanvas()

      return
    }

    if (!this.state.isDrawing) return

    // 清除画布并重绘所有形状
    this.redrawCanvas()

    // 绘制当前正在创建的形状
    this.ctx.strokeStyle = '#000000'
    this.ctx.lineWidth = 2

    if (this.state.currentTool === 'shapes' || this.state.currentTool === 'rectangle') {
      let width = currentX - this.startX
      let height = currentY - this.startY

      // 按住Shift键绘制正方形
      if (e.shiftKey) {
        const size = Math.min(Math.abs(width), Math.abs(height))
        width = width >= 0 ? size : -size
        height = height >= 0 ? size : -size
      }

      this.ctx.strokeRect(this.startX, this.startY, width, height)
    } else if (this.state.currentTool === 'circle') {
      const radius = Math.sqrt(
        Math.pow(currentX - this.startX, 2) + Math.pow(currentY - this.startY, 2)
      )
      this.ctx.beginPath()
      this.ctx.arc(this.startX, this.startY, radius, 0, 2 * Math.PI)
      this.ctx.stroke()
    } else if (this.state.currentTool === 'triangle') {
      // 绘制三角形
      const width = currentX - this.startX
      const height = currentY - this.startY

      this.ctx.beginPath()
      this.ctx.moveTo(this.startX + width / 2, this.startY) // 顶点
      this.ctx.lineTo(this.startX, this.startY + height) // 左下角
      this.ctx.lineTo(this.startX + width, this.startY + height) // 右下角
      this.ctx.closePath()
      this.ctx.stroke()
    } else if (this.state.currentTool === 'line') {
      this.ctx.beginPath()
      this.ctx.moveTo(this.startX, this.startY)
      this.ctx.lineTo(currentX, currentY)
      this.ctx.stroke()
    } else if (this.state.currentTool === 'pen') {
      this.ctx.lineTo(currentX, currentY)
      this.ctx.stroke()
      this.ctx.beginPath()
      this.ctx.moveTo(currentX, currentY)
    }

    this.undateLayer()
  }
  handleMouseUp = (e: MouseEvent) => {
    // 如果正在拖拽，结束拖拽
    if (this.state.isDragging) {
      this.state.isDragging = false
      // 状态已更新
      return
    }

    if (!this.state.isDrawing || !this.canvasRef || !this.ctx || !this.stage) return

    // 使用Konva的getPointerPosition获取考虑缩放和平移的正确坐标
    const pos = this.stage.getPointerPosition()
    if (!pos) return

    let endX = pos.x
    let endY = pos.y

    // 如果是形状工具且按住Shift键，创建正方形
    if (
      (this.state.currentTool === 'shapes' || this.state.currentTool === 'rectangle') &&
      e.shiftKey
    ) {
      const width = endX - this.startX
      const height = endY - this.startY
      const size = Math.min(Math.abs(width), Math.abs(height))
      endX = this.startX + (width >= 0 ? size : -size)
      endY = this.startY + (height >= 0 ? size : -size)
    }

    // 保存形状到状态
    const shapeType = this.state.currentTool === 'shapes' ? 'rectangle' : this.state.currentTool

    // 对于pen工具，不需要保存形状，因为已经直接绘制到画布上了
    if (this.state.currentTool !== 'pen') {
      const newShape = {
        type: shapeType,
        startX: this.startX,
        startY: this.startY,
        endX: endX,
        endY: endY,
        id: Date.now(),
        isSquare:
          (this.state.currentTool === 'shapes' || this.state.currentTool === 'rectangle') &&
          e.shiftKey,
      }

      Object.assign(this.state, {
        isDrawing: false,
        shapes: [...this.state.shapes, newShape],
      })
      // 状态已更新
      this.undateLayer()
    } else {
      this.state.isDrawing = false
      // 状态已更新
      this.undateLayer()
    }
    this.undateLayer()
  }

  // 只在没有输入框/不在编辑时才允许新建
  createTextAtPosition = (x: number, y: number) => {
    if (this.state.isEditingText) return
    if (this.suppressNextPlacement) {
      this.suppressNextPlacement = false
      return
    }
    if (document.getElementById('omi-text-editor')) return

    const text = new Konva.Text({
      x,
      y,
      text: '编辑文字',
      fontSize: 16,
      fontFamily: 'Arial',
      fill: 'black',
      name: 'text-element',
      draggable: true,
      width: 160,
      height: 40,
    })

    //  必须先添加到图层
    this.layer.add(text)
    text.moveToTop()
    this.layer?.batchDraw()

    // ✅ 立刻同步到全局（避免后续事件把“未入库”的节点清掉）
    this.syncKonvaToGlobalState?.(text)

    // 进入编辑
    this.editTextNode(text)

    // 只给这个节点绑定一次
    text.off('dblclick')
    text.on('dblclick', () => this.editTextNode(text))

    // 选中
    this.transformer?.nodes([text])
    this.layer?.batchDraw()
  }

  private exitTextTool = () => {
    toolbarState.setActiveTool(null as any)
    document.dispatchEvent(
      new CustomEvent('tool-changed', { detail: { tool: null }, bubbles: true })
    )
  }

  private eatNextPlacement = () => {
    this.suppressNextPlacement = true
    setTimeout(() => (this.suppressNextPlacement = false), 0)
  }

  createTextInput = (x: number, y: number) => {
    // 如果已经在编辑文本，先完成当前编辑
    if (this.state.isEditingText && this.state.textInput) {
      this.finishTextInput()
    }

    Object.assign(this.state, {
      isEditingText: true,
      textInput: {
        x: x,
        y: y,
        text: '',
        fontSize: 16,
        fontFamily: 'Arial',
      },
    })
    // 立刻在画布上放一个输入框
    //this.undateLayer()
  }

  finishTextInput = () => {
    // 同时收尾 DOM 输入框
    const el = document.getElementById('omi-text-editor')
    if (el) el.remove()
    Object.assign(this.state, { isEditingText: false, textInput: null })
    this.layer?.batchDraw()
  }

  editTextNode = (textNode: Konva.Text) => {
    if (!this.stage) return
    if (this.state.isEditingText) return
    this.state.isEditingText = true

    // 清理旧的输入框
    document.getElementById('omi-text-editor')?.remove()

    // 记录并暂时禁用拖拽，隐藏节点避免“重影”
    const prevNodeDraggable = textNode.draggable()
    const prevStageDraggable = (this.stage as any).draggable?.() ?? false
    textNode.draggable(false)
    ;(this.stage as any).draggable?.(false)
    textNode.visible(false)
    this.layer?.batchDraw()

    // 计算位置 / 变换
    const stageBox = this.stage.container().getBoundingClientRect()
    const absPos = textNode.getAbsolutePosition()
    const absScale = textNode.getAbsoluteScale?.() ?? {
      x: this.stage.scaleX(),
      y: this.stage.scaleY(),
    }
    const rotation = textNode.getAbsoluteRotation?.() ?? textNode.rotation()

    // 创建 textarea
    const pad = 4
    const input = document.createElement('textarea')
    input.id = 'omi-text-editor'
    input.value = textNode.text()

    // 尺寸（给个合理的命中区域）
    const baseW = Math.max(120, textNode.width() || textNode.getClientRect().width)
    const baseH = Math.max(32, textNode.height() || textNode.getClientRect().height)

    Object.assign(input.style, {
      position: 'absolute',
      top: `${stageBox.top + absPos.y}px`,
      left: `${stageBox.left + absPos.x}px`,
      transformOrigin: 'top left',
      transform: `scale(${absScale.x}, ${absScale.y}) rotate(${rotation}deg)`,
      width: `${baseW + pad * 2}px`,
      height: `${baseH + pad * 2}px`,
      fontSize: `${textNode.fontSize()}px`,
      fontFamily: textNode.fontFamily(),
      fontWeight: /bold/i.test(textNode.fontStyle()) ? 'bold' : 'normal',
      fontStyle: /italic/i.test(textNode.fontStyle()) ? 'italic' : 'normal',
      lineHeight: String(textNode.lineHeight?.() ?? 1.2),
      color: String(textNode.fill() || '#111'),
      padding: `${pad}px`,
      margin: '0',
      border: '2px solid #007bff',
      borderRadius: '4px',
      background: 'white',
      outline: 'none',
      zIndex: '9999',
      minWidth: '120px',
      resize: 'none',
      whiteSpace: 'pre-wrap',
      overflow: 'hidden',
    } as CSSStyleDeclaration)

    // 事件与清理
    const place = () => {
      const box = this.stage!.container().getBoundingClientRect()
      input.style.top = `${box.top + absPos.y}px`
      input.style.left = `${box.left + absPos.x}px`
      // 缩放/旋转变化时，一般重新进入编辑或在外部触发即可
    }

    const cleanup = () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      this.stage?.off('dragend.scaleend', place)
    }

    const endEditState = () => {
      this.state.isEditingText = false
    }
    // 阻止事件穿透到舞台，避免提交瞬间又触发一次放置
    // 阻止穿透保持
    ;['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'wheel'].forEach(
      evt => {
        input.addEventListener(evt, ev => ev.stopPropagation(), { capture: true })
      }
    )

    const finish = () => {
      // 吃掉下一次点击，避免又建一个文本
      this.suppressNextPlacement = true
      setTimeout(() => (this.suppressNextPlacement = false), 0)
      // 退出文字工具（如果你希望回到 move）
      this.exitTextTool()
    }

    const commit = () => {
      try {
        const val = input.value
        textNode.text(val || ' ')
        textNode.visible(true)
        textNode.draggable(prevNodeDraggable)
        ;(this.stage as any).draggable?.(prevStageDraggable)
        this.layer?.batchDraw()
      } finally {
        input.remove()
        cleanup()
        this.state.isEditingText = false
      }

      // ✅ 先同步到全局，避免退出工具后被 reconcile 清掉
      this.syncKonvaToGlobalState?.(textNode)

      // 再退出工具 / 防抖
      finish()

      this.transformer?.nodes([textNode])
      this.layer?.batchDraw()
    }

    const cancel = () => {
      try {
        textNode.visible(true)
        textNode.draggable(prevNodeDraggable)
        ;(this.stage as any).draggable?.(prevStageDraggable)
        this.layer?.batchDraw()
      } finally {
        input.remove()
        cleanup()
        this.state.isEditingText = false
      }
      // 取消不需要同步文本内容，但依然退出工具并防抖
      finish()
    }

    // 自适应高度
    const autoGrow = () => {
      input.style.height = 'auto'
      input.style.height = `${Math.max(baseH + pad * 2, input.scrollHeight)}px`
    }

    input.addEventListener('input', autoGrow)
    input.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        commit()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        cancel()
      }
    })
    input.addEventListener('blur', commit)

    // 附加到 DOM、聚焦
    document.body.appendChild(input)
    requestAnimationFrame(() => {
      input.focus()
      input.select()
      autoGrow()
    })

    // 位置刷新（窗口滚动/尺寸变化/舞台操作结束）
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    this.stage.on('dragend.scaleend', place)
  }

  handleTextInputChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    if (this.state.textInput) {
      this.state.textInput!.text = target.value
      // 状态已更新
    }
  }

  handleTextInputKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      this.finishTextInput()
    } else if (e.key === 'Escape') {
      Object.assign(this.state, { isEditingText: false, textInput: null })
      // 状态已更新
    }
  }

  getShapeAtPoint = (x: number, y: number) => {
    // 从后往前检查（最新绘制的形状在最上层）
    for (let i = this.state.shapes.length - 1; i >= 0; i--) {
      const shape = this.state.shapes[i]

      if (shape.type === 'rectangle') {
        const minX = Math.min(shape.startX, shape.endX)
        const maxX = Math.max(shape.startX, shape.endX)
        const minY = Math.min(shape.startY, shape.endY)
        const maxY = Math.max(shape.startY, shape.endY)

        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          return shape
        }
      } else if (shape.type === 'circle') {
        const radius = Math.sqrt(
          Math.pow(shape.endX - shape.startX, 2) + Math.pow(shape.endY - shape.startY, 2)
        )
        const distance = Math.sqrt(Math.pow(x - shape.startX, 2) + Math.pow(y - shape.startY, 2))

        if (distance <= radius) {
          return shape
        }
      } else if (shape.type === 'triangle') {
        // 三角形点击检测（简单的边界框检测）
        const minX = Math.min(shape.startX, shape.endX)
        const maxX = Math.max(shape.startX, shape.endX)
        const minY = Math.min(shape.startY, shape.endY)
        const maxY = Math.max(shape.startY, shape.endY)

        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          return shape
        }
      } else if (shape.type === 'line') {
        // 简单的线条点击检测（在线条附近5像素内）
        const tolerance = 5
        const lineLength = Math.sqrt(
          Math.pow(shape.endX - shape.startX, 2) + Math.pow(shape.endY - shape.startY, 2)
        )

        if (lineLength === 0) continue

        const t = Math.max(
          0,
          Math.min(
            1,
            ((x - shape.startX) * (shape.endX - shape.startX) +
              (y - shape.startY) * (shape.endY - shape.startY)) /
              (lineLength * lineLength)
          )
        )

        const projX = shape.startX + t * (shape.endX - shape.startX)
        const projY = shape.startY + t * (shape.endY - shape.startY)
        const distance = Math.sqrt(Math.pow(x - projX, 2) + Math.pow(y - projY, 2))

        if (distance <= tolerance) {
          return shape
        }
      } else if (shape.type === 'text') {
        // 文本点击检测（简单的边界框检测）
        if (!this.ctx) continue

        this.ctx.font = `${shape.fontSize || 16}px ${shape.fontFamily || 'Arial'}`
        const textMetrics = this.ctx.measureText(shape.text || '')
        const textWidth = textMetrics.width
        const textHeight = shape.fontSize || 16

        if (
          x >= shape.startX &&
          x <= shape.startX + textWidth &&
          y >= shape.startY - textHeight &&
          y <= shape.startY
        ) {
          return shape
        }
      }
    }
    return null
  }

  redrawCanvas = () => {
    if (!this.canvasRef || !this.ctx) return

    // 清除画布
    this.ctx.clearRect(0, 0, this.canvasRef.width, this.canvasRef.height)

    // 重绘所有保存的形状
    this.state.shapes.forEach(shape => {
      const isSelected = shape.id === this.state.selectedShapeId

      // 设置样式
      this.ctx!.strokeStyle = isSelected ? '#dc3545' : '#000000'
      this.ctx!.lineWidth = isSelected ? 3 : 2

      if (shape.type === 'rectangle') {
        const width = shape.endX - shape.startX
        const height = shape.endY - shape.startY
        this.ctx!.strokeRect(shape.startX, shape.startY, width, height)
      } else if (shape.type === 'circle') {
        const radius = Math.sqrt(
          Math.pow(shape.endX - shape.startX, 2) + Math.pow(shape.endY - shape.startY, 2)
        )
        this.ctx!.beginPath()
        this.ctx!.arc(shape.startX, shape.startY, radius, 0, 2 * Math.PI)
        this.ctx!.stroke()
      } else if (shape.type === 'triangle') {
        const width = shape.endX - shape.startX
        const height = shape.endY - shape.startY

        this.ctx!.beginPath()
        this.ctx!.moveTo(shape.startX + width / 2, shape.startY) // 顶点
        this.ctx!.lineTo(shape.startX, shape.startY + height) // 左下角
        this.ctx!.lineTo(shape.startX + width, shape.startY + height) // 右下角
        this.ctx!.closePath()
        this.ctx!.stroke()
      } else if (shape.type === 'line') {
        this.ctx!.beginPath()
        this.ctx!.moveTo(shape.startX, shape.startY)
        this.ctx!.lineTo(shape.endX, shape.endY)
        this.ctx!.stroke()
      } else if (shape.type === 'text') {
        // 绘制文本
        this.ctx!.font = `${shape.fontSize || 16}px ${shape.fontFamily || 'Arial'}`
        this.ctx!.fillStyle = isSelected ? '#dc3545' : '#000000'
        this.ctx!.fillText(shape.text || '', shape.startX, shape.startY)

        // 如果选中，绘制文本边界框
        if (isSelected) {
          const textMetrics = this.ctx!.measureText(shape.text || '')
          const textWidth = textMetrics.width
          const textHeight = shape.fontSize || 16
          this.ctx!.strokeStyle = '#dc3545'
          this.ctx!.lineWidth = 1
          this.ctx!.strokeRect(shape.startX, shape.startY - textHeight, textWidth, textHeight)
        }
      }
    })
    this.undateLayer()
  }

  renderRulerMarks = (isHorizontal: boolean, length: number) => {
    const marks = []
    const step = 10 // 每10像素一个小刻度
    const majorStep = 50 // 每50像素一个大刻度

    for (let i = 0; i <= length; i += step) {
      const isMajor = i % majorStep === 0
      const markStyle = isHorizontal
        ? {
            left: `${i}px`,
            top: isMajor ? '20px' : '22px',
            width: '1px',
            height: isMajor ? '10px' : '6px',
          }
        : {
            left: isMajor ? '20px' : '22px',
            top: `${i}px`,
            width: isMajor ? '10px' : '6px',
            height: '1px',
          }

      marks.push(
        <div
          key={`mark-${i}`}
          className={`ruler-mark ${isMajor ? 'major' : ''}`}
          style={markStyle}
        ></div>
      )

      // 添加数字标签（仅大刻度）
      if (isMajor && i > 0) {
        const numberStyle = isHorizontal
          ? {
              left: `${i - 8}px`,
              top: '2px',
            }
          : {
              left: '2px',
              top: `${i - 6}px`,
            }

        marks.push(
          <div key={`number-${i}`} className="ruler-number" style={numberStyle}>
            {i}
          </div>
        )
      }
    }

    return marks
  }

  render() {
    const canvasWidth = this.canvasRef?.width || 800
    const canvasHeight = this.canvasRef?.height || 600

    return (
      <div className="canvas-container">
        {/* 左上角 */}
        <div className="ruler-corner corner-tl"></div>

        {/* 顶部刻度尺 */}
        <div className="ruler ruler-top" style={{ position: 'relative' }}>
          <canvas
            ref={el => {
              if (el) {
                this.topRulerCanvas = el
                this.drawRulers()
              }
            }}
            style={{ width: '100%', height: '100%', display: this.enableRulers ? 'block' : 'none' }}
          />
        </div>

        {/* 右上角 */}
        <div className="ruler-corner corner-tr"></div>

        {/* 左侧刻度尺 */}
        <div className="ruler ruler-left" style={{ position: 'relative' }}>
          <canvas
            ref={el => {
              if (el) {
                this.leftRulerCanvas = el
                this.drawRulers()
              }
            }}
            style={{ width: '100%', height: '100%', display: this.enableRulers ? 'block' : 'none' }}
          />
        </div>

        {/* 画布 */}
        {/* <canvas
          onMouseDown={this.handleMouseDown}
          onMouseMove={this.handleMouseMove}
          onMouseUp={this.handleMouseUp}
        ></canvas> */}
        {/* konvas画布 */}
        <div
          id="container"
          ref={el => {
            if (el && !this.stage) {
              this.initKonva(el)
            }
          }}
          className="bg-gray-50 border border-gray-300"
          style={{
            outline: 'none',
            position: 'relative',
            overflow: 'hidden',
            width: '100%',
            height: 'calc(100vh - 200px)', // 自适应高度，减去工具栏等空间
            minHeight: '400px',
          }}
        ></div>

        {/* 右侧刻度尺（隐藏，仅保留上、左）*/}
        <div className="ruler ruler-right" style={{ position: 'relative', display: 'none' }}></div>

        {/* 左下角 */}
        <div className="ruler-corner corner-bl"></div>

        {/* 底部刻度尺（隐藏，仅保留上、左）*/}
        <div className="ruler ruler-bottom" style={{ position: 'relative', display: 'none' }}></div>

        {/* 右下角 */}
        <div className="ruler-corner corner-br"></div>

        {/* 文本输入框 */}
        {this.state.isEditingText && this.state.textInput && (
          <input
            type="text"
            className="text-input"
            style={{
              position: 'absolute',
              left: `${this.state.textInput.x + 30}px`, // 考虑左侧刻度尺的宽度
              top: `${this.state.textInput.y - this.state.textInput.fontSize + 30}px`, // 考虑顶部刻度尺的高度
              fontSize: `${this.state.textInput.fontSize}px`,
              fontFamily: this.state.textInput.fontFamily,
              border: '1px solid #007bff',
              background: 'transparent',
              outline: 'none',
              minWidth: '100px',
              zIndex: 1000,
            }}
            value={this.state.textInput.text}
            onChange={this.handleTextInputChange}
            onKeyDown={this.handleTextInputKeyDown}
            onBlur={this.finishTextInput}
            autoFocus
          />
        )}
      </div>
    )
  }
}
