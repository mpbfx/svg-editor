/**
 * 组件: Canvas
 * 说明: 独立的画板组件，负责 Konva 初始化和基础事件管理
 * 职责: 画布容器、事件转发、资源管理
 * 设计: 不包含任何绘制逻辑，通过回调与上层组件通信
 */
import Konva from 'konva'
import { tag, Component } from 'omi'

/** 画布组件属性 */
interface CanvasProps {
  width?: number
  height?: number
  // 事件回调 - Canvas → 上层组件
  onMouseDown?: (pos: { x: number; y: number }, evt: MouseEvent) => void
  onMouseMove?: (pos: { x: number; y: number }, evt: MouseEvent) => void
  onMouseUp?: (pos: { x: number; y: number }, evt: MouseEvent) => void
  onContextMenu?: (pos: { x: number; y: number }, evt: MouseEvent) => void
  onMouseLeave?: () => void
  // 资源管理回调 - 上层组件 ← Canvas
  onStageReady?: (stage: Konva.Stage, layer: Konva.Layer) => void
}

@tag('canvas-board')
export default class Canvas extends Component<CanvasProps> {
  static override props = {
    width: {
      type: Number,
      changed(this: Canvas, v: number) {
        if (this.stage && typeof v === 'number' && !Number.isNaN(v)) {
          this.stage.width(v)
          this.requestDraw()
        }
      },
    },
    height: {
      type: Number,
      changed(this: Canvas, v: number) {
        if (this.stage && typeof v === 'number' && !Number.isNaN(v)) {
          this.stage.height(v)
          this.requestDraw()
        }
      },
    },
    onMouseDown: { type: Function },
    onMouseMove: { type: Function },
    onMouseUp: { type: Function },
    onContextMenu: { type: Function },
    onMouseLeave: { type: Function },
    onStageReady: { type: Function },
  }

  // Konva 实例
  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null

  static override css = `
    :host {
      display: block;
      position: relative;
    }
    .canvas-container {
      position: relative;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 4px;
      overflow: hidden;
    }
  `

  override installed() {
    this.initKonva()
  }

  override uninstall() {
    if (this.stage) {
      this.stage.destroy()
    }
  }

  /** 初始化 Konva 舞台与图层 */
  private initKonva() {
    const container = this.shadowRoot?.querySelector('.canvas-container') as HTMLDivElement
    if (!container) return

    // 创建 Stage
    this.stage = new Konva.Stage({
      container,
      width: this.props.width || 800,
      height: this.props.height || 600,
    })

    // 创建主绘制图层
    this.layer = new Konva.Layer()
    this.stage.add(this.layer)

    // 绑定基础事件
    this.bindEvents()

    // 通知上层组件画布已准备就绪
    this.props.onStageReady?.(this.stage, this.layer)
  }

  /** 绑定基础事件并转发给上层组件 */
  private bindEvents() {
    if (!this.stage) return

    // 鼠标按下事件
    this.stage.on('mousedown touchstart', e => {
      e.evt.preventDefault()
      const pos = this.stage!.getPointerPosition()
      if (pos) {
        this.props.onMouseDown?.(pos, e.evt as MouseEvent)
      }
    })

    // 鼠标移动事件
    this.stage.on('mousemove touchmove', e => {
      const pos = this.stage!.getPointerPosition()
      if (pos) {
        this.props.onMouseMove?.(pos, e.evt as MouseEvent)
      }
    })

    // 鼠标释放事件
    this.stage.on('mouseup touchend', e => {
      const pos = this.stage!.getPointerPosition()
      if (pos) {
        this.props.onMouseUp?.(pos, e.evt as MouseEvent)
      }
    })

    // 右键菜单事件
    this.stage.on('contextmenu', e => {
      const pos = this.stage!.getPointerPosition()
      if (pos) {
        this.props.onContextMenu?.(pos, e.evt as MouseEvent)
      }
    })

    // 鼠标离开画布事件
    this.stage.on('mouseleave', () => {
      this.props.onMouseLeave?.()
    })
  }

  /** 获取 Konva Stage 实例（供上层组件访问） */
  getStage(): Konva.Stage | null {
    return this.stage
  }

  /** 获取 Konva Layer 实例（供上层组件访问） */
  getLayer(): Konva.Layer | null {
    return this.layer
  }

  /** 请求重绘（供上层组件调用） */
  requestDraw() {
    if (this.layer) {
      this.layer.batchDraw()
    }
  }

  override render() {
    return (
      <div
        class="canvas-container"
        style={`width: ${this.props.width || 800}px; height: ${this.props.height || 600}px;`}
      ></div>
    )
  }
}
