import Konva from 'konva'
import { Component } from 'omi'

import { addElement, setSelectedElements, executeWithHistory } from '../../../store'
import * as brushState from '../../../store/brushState'

import { toPairs, toQPath, simplifyDP } from './utils'

import { applyCursor } from '@/utils/cursor'

export class BrushEngine extends Component {
  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null
  private drawRoot: Konva.Container | null = null
  private active = false
  private drawing = false

  // Drawing artifacts
  private points: number[] = []
  private lastPointerPosition?: { x: number; y: number }
  private currentDrawingObject: Konva.Node | null = null // Can be Line or Group

  private onCanvasReady = (
    e: CustomEvent<{ stage: Konva.Stage; layer: Konva.Layer; root?: Konva.Container }>
  ) => {
    this.stage = e.detail.stage
    this.layer = e.detail.layer
    this.drawRoot = e.detail.root || this.layer
  }

  private getLocalPointer() {
    if (!this.stage || !this.drawRoot) return null
    const pos = this.stage.getPointerPosition()
    if (!pos) return null
    const t = this.drawRoot.getAbsoluteTransform().copy().invert()
    return t.point(pos)
  }

  override installed() {
    document.addEventListener('canvas-ready', this.onCanvasReady as EventListener)
    document.addEventListener('tool-changed', this.onToolChanged as EventListener)
    // No longer listen to brush-config-changed, using signals now
  }

  override uninstall() {
    document.removeEventListener('canvas-ready', this.onCanvasReady as EventListener)
    document.removeEventListener('tool-changed', this.onToolChanged as EventListener)
    this.detachEvents()
  }

  override render() {
    return null // No UI
  }

  private onToolChanged = (e: CustomEvent<{ tool: string }>) => {
    const next = e.detail.tool === 'brush'
    if (next === this.active) return
    this.active = next
    if (this.active) {
      this.attachEvents()
      try {
        if (this.stage) applyCursor(this.stage.container(), 'pencil')
      } catch {}
    } else {
      this.stop(true) // Cancel any ongoing drawing
      this.detachEvents()
      try {
        if (this.stage) applyCursor(this.stage.container(), 'default')
      } catch {}
    }
  }

  private attachEvents() {
    this.stage?.on('pointerdown', this.onDown)
    this.stage?.on('pointermove', this.onMove)
    this.stage?.on('pointerup pointercancel', this.onUp)
    try {
      if (this.stage) applyCursor(this.stage.container(), 'pencil')
    } catch {}
  }

  private detachEvents() {
    this.stage?.off('pointerdown', this.onDown)
    this.stage?.off('pointermove', this.onMove)
    this.stage?.off('pointerup pointercancel', this.onUp)
    try {
      if (this.stage) applyCursor(this.stage.container(), 'default')
    } catch {}
  }

  private onDown = (ev: Konva.KonvaEventObject<PointerEvent>) => {
    if (!this.active || !this.drawRoot) return
    const pos = this.getLocalPointer()
    if (!pos) return
    ev.evt.preventDefault()

    this.drawing = true
    this.points = [pos.x, pos.y]
    this.lastPointerPosition = pos

    const type = brushState.brushType.value
    switch (type) {
      case 'spray':
        this.currentDrawingObject = new Konva.Group()
        this.drawRoot.add(this.currentDrawingObject)
        this.addSprayDots(pos)
        break
      case 'marker':
      case 'calligraphy': {
        this.currentDrawingObject = new Konva.Group() // Calligraphy will be a group of lines
        this.drawRoot.add(this.currentDrawingObject)
        break
      }
      default:
        const line = new Konva.Line({
          points: this.points.slice(),
          stroke: brushState.brushColor.value,
          strokeWidth: brushState.brushWidth.value,
          opacity: brushState.brushOpacity.value,
          lineCap: 'round',
          lineJoin: 'round',
          tension: 0.1, // A little tension for smoother lines
          listening: false,
        })
        if (type === 'marker') {
          line.shadowColor(brushState.brushMarkerShadowColor.value)
          line.shadowBlur(brushState.brushMarkerShadowBlur.value)
          line.shadowOpacity(0.8)
        }
        this.currentDrawingObject = line
        this.drawRoot.add(this.currentDrawingObject)
        break
    }
    this.drawRoot.getLayer()?.batchDraw()
  }

  private onMove = (ev: Konva.KonvaEventObject<PointerEvent>) => {
    if (!this.active || !this.drawing || !this.drawRoot) return
    const pos = this.getLocalPointer()
    if (!pos) return
    ev.evt.preventDefault()

    const lastPos = this.lastPointerPosition || pos
    const dx = pos.x - lastPos.x
    const dy = pos.y - lastPos.y
    const dist = Math.sqrt(dx * dx + dy * dy)
    if (dist < 2) return // Threshold to reduce point density

    this.lastPointerPosition = pos
    this.points.push(pos.x, pos.y)

    const type = brushState.brushType.value
    switch (type) {
      case 'spray':
        this.addSprayDots(pos)
        break
      case 'calligraphy': {
        const group = this.currentDrawingObject as Konva.Group
        const minWidth = brushState.brushCalligraphyMinStrokeWidth.value
        const maxWidth = brushState.brushCalligraphyMaxStrokeWidth.value
        // Speed is inversely proportional to width. Clamp speed for stable width calculation.
        const speed = Math.min(dist, 20)
        const width = maxWidth - (maxWidth - minWidth) * (speed / 20)

        group.add(
          new Konva.Line({
            points: [lastPos.x, lastPos.y, pos.x, pos.y],
            stroke: brushState.brushColor.value,
            strokeWidth: width,
            lineCap: 'round',
            listening: false,
          })
        )
        break
      }
      case 'marker':
      case 'basic':
      default:
        ;(this.currentDrawingObject as Konva.Line).points(this.points)
        break
    }
    this.drawRoot.getLayer()?.batchDraw()
  }

  private addSprayDots(pos: { x: number; y: number }) {
    const group = this.currentDrawingObject as Konva.Group
    const density = brushState.brushAirbrushDensity.value * 20 // Scale density
    const radius = brushState.brushAirbrushSpread.value
    const dotSize = brushState.brushAirbrushDotSize.value

    for (let i = 0; i < density; i++) {
      const angle = Math.random() * 2 * Math.PI
      const r = Math.random() * radius
      const x = pos.x + r * Math.cos(angle)
      const y = pos.y + r * Math.sin(angle)
      group.add(
        new Konva.Circle({
          x,
          y,
          radius: Math.random() * dotSize + 1,
          fill: brushState.brushColor.value,
          opacity: Math.random() * brushState.brushOpacity.value * 0.5,
          listening: false,
        })
      )
    }
  }

  private onUp = () => {
    if (!this.active || !this.drawing) return
    this.stop(false)
  }

  private stop(cancel: boolean) {
    this.drawing = false
    if (!this.drawRoot || !this.currentDrawingObject) return

    if (cancel || this.points.length < 2) {
      this.currentDrawingObject.destroy()
      this.reset()
      this.drawRoot.getLayer()?.batchDraw()
      return
    }

    const id = `brush-${Date.now().toString(36)}-${Math.random().toString(16).slice(2)}`
    const type = brushState.brushType.value

    const commonAttrs = {
      brushType: type,
      color: brushState.brushColor.value,
      opacity: brushState.brushOpacity.value,
    }

    let elementData

    if (type === 'spray') {
      const finalPoints = (this.currentDrawingObject as Konva.Group).children
        .map(c => [c.x(), c.y()])
        .flat()
      elementData = {
        attrs: {
          ...commonAttrs,
          points: finalPoints,
          dotSize: brushState.brushAirbrushDotSize.value,
          spread: brushState.brushAirbrushSpread.value,
        },
      }
    } else if (type === 'calligraphy') {
      const segments = (this.currentDrawingObject as Konva.Group).children.map(line => ({
        points: (line as Konva.Line).points(),
        width: (line as Konva.Line).strokeWidth(),
      }))
      elementData = {
        attrs: {
          ...commonAttrs,
          // 将复杂的segments对象序列化为字符串以适配AttrValue类型
          segments: JSON.stringify(segments),
        },
      }
    } else {
      const raw = toPairs(this.points)
      const simplified = simplifyDP(raw, 0.5)
      const d = toQPath(simplified)

      // 确保路径数据不为空
      if (!d || d.trim() === '' || this.points.length < 4) {
        console.warn('笔刷路径数据为空或点数据不足，取消绘制')
        this.currentDrawingObject.destroy()
        this.reset()
        this.drawRoot.getLayer()?.batchDraw()
        return
      }

      let specificAttrs: Record<string, any> = { strokeWidth: brushState.brushWidth.value }
      if (type === 'marker') {
        specificAttrs = {
          ...specificAttrs,
          shadowBlur: brushState.brushMarkerShadowBlur.value,
          shadowColor: brushState.brushMarkerShadowColor.value,
          feather: brushState.brushMarkerFeather.value,
        }
      }

      elementData = {
        attrs: {
          ...commonAttrs,
          ...specificAttrs,
          d,
          fill: 'transparent',
        },
      }
    }

    // 使用executeWithHistory包装笔刷绘制，添加到历史记录
    executeWithHistory(`绘制${type}笔刷`, () => {
      addElement({
        id,
        type: 'brush',
        name: `${type}-brush`,
        ...elementData,
        style: {
          opacity: commonAttrs.opacity, // 直接使用数字，不转换为字符串
        },
        transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
        layerId: this.layer?.id() || 'default-layer',
        locked: false,
        visible: true,
      })

      setSelectedElements([id])
    })

    this.currentDrawingObject.destroy()
    this.reset()
    this.drawRoot.getLayer()?.batchDraw()
  }

  private reset() {
    this.points = []
    this.lastPointerPosition = undefined
    this.currentDrawingObject = null
  }
}
