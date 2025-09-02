import Konva from 'konva'
import { Component } from 'omi'

import { toPairs, toQPath, toLPath, simplifyDP } from './utils'

import type { BrushCfg } from './types'

import { addElement } from '@/store'
import { setSelectedElements } from '@/store/shapesState'

export class BrushEngine extends Component<Record<string, never>, {}> {
  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null
  private drawRoot: Konva.Container | null = null // ✅ 统一的绘制容器（与内容同坐标系）
  private active = false

  private drawing = false
  private tmpLine: Konva.Line | null = null
  private points: number[] = []
  private last?: { x: number; y: number }

  private cfg: BrushCfg = {
    color: '#111111',
    width: 4,
    opacity: 1,
    simplify: 0.6,
    smooth: true,
    pressure: true,
  }

  // ✅ 只保留一个 onCanvasReady：支持可选 root，缺省回落到 layer
  private onCanvasReady = (
    e: CustomEvent<{ stage: Konva.Stage; layer: Konva.Layer; root?: Konva.Container }>
  ) => {
    this.stage = e.detail.stage
    this.layer = e.detail.layer
    this.drawRoot = e.detail.root || this.layer
  }

  // ✅ 把舞台指针坐标转换到 drawRoot 的局部坐标
  private getLocalPointer() {
    if (!this.stage || !this.drawRoot) return null
    const pos = this.stage.getPointerPosition()
    if (!pos) return null
    const t = this.drawRoot.getAbsoluteTransform().copy()
    t.invert()
    return t.point(pos) // { x, y }，已是 drawRoot 局部坐标
  }

  installed() {
    document.addEventListener('canvas-ready', this.onCanvasReady as EventListener)
    document.addEventListener('tool-changed', this.onToolChanged as EventListener)
    document.addEventListener('brush-config-changed', this.onCfg as EventListener)
  }
  uninstall() {
    document.removeEventListener('canvas-ready', this.onCanvasReady as EventListener)
    document.removeEventListener('tool-changed', this.onToolChanged as EventListener)
    document.removeEventListener('brush-config-changed', this.onCfg as EventListener)
    this.detachEvents()
  }

  render() {
    return null
  } // 无 UI

  private onCfg = (e: CustomEvent<Partial<BrushCfg>>) => {
    this.cfg = { ...this.cfg, ...e.detail }
    if (this.tmpLine) {
      this.tmpLine.stroke(this.cfg.color)
      this.tmpLine.strokeWidth(this.cfg.width)
      this.tmpLine.opacity(this.cfg.opacity)
      this.drawRoot?.getLayer()?.batchDraw()
    }
  }

  private onToolChanged = (e: CustomEvent<{ tool: string }>) => {
    const next = e.detail.tool === 'brush'
    if (next === this.active) return
    this.active = next
    if (this.active) this.attachEvents()
    else {
      this.stop(true)
      this.detachEvents()
    }
  }

  private attachEvents() {
    if (!this.stage) return
    this.stage.on('mousedown touchstart', this.onDown)
    this.stage.on('mousemove touchmove', this.onMove)
    this.stage.on('mouseup touchend touchcancel', this.onUp)
  }
  private detachEvents() {
    if (!this.stage) return
    this.stage.off('mousedown touchstart', this.onDown)
    this.stage.off('mousemove touchmove', this.onMove)
    this.stage.off('mouseup touchend touchcancel', this.onUp)
  }

  private onDown = (ev: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (!this.active || !this.stage || !this.drawRoot) return
    const pos = this.getLocalPointer()
    if (!pos) return
    ev.cancelBubble = true

    this.drawing = true
    this.points = [pos.x, pos.y]
    this.last = { x: pos.x, y: pos.y }

    // 跟手的临时线
    this.tmpLine = new Konva.Line({
      points: this.points.slice(),
      stroke: this.cfg.color,
      strokeWidth: this.cfg.width,
      opacity: this.cfg.opacity,
      lineCap: 'round',
      lineJoin: 'round',
      tension: 0,
      listening: false,
    })
    this.tmpLine.setAttr('penOverlay', true)
    this.drawRoot.add(this.tmpLine) // ✅ 和内容同一容器
    this.drawRoot.getLayer()?.batchDraw()
  }

  private onMove = (ev: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (!this.active || !this.drawRoot || !this.drawing || !this.tmpLine) return
    const pos = this.getLocalPointer()
    if (!pos) return
    ev.cancelBubble = true

    const dx = pos.x - (this.last?.x ?? pos.x)
    const dy = pos.y - (this.last?.y ?? pos.y)
    if (dx * dx + dy * dy < 2.5 * 2.5) return

    this.last = { x: pos.x, y: pos.y }
    this.points.push(pos.x, pos.y)

    if (this.cfg.pressure && 'pressure' in (ev.evt as any)) {
      const p = (ev.evt as any).pressure || 0.5
      this.tmpLine.strokeWidth(Math.max(1, this.cfg.width * (0.5 + p)))
    }

    this.tmpLine.points(this.points)
    this.drawRoot.getLayer()?.batchDraw()
  }

  private onUp = (ev: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (!this.active || !this.drawRoot || !this.drawing) return
    ev.cancelBubble = true
    this.stop(false)
  }

  private stop(cancel: boolean) {
    if (!this.drawRoot) return
    this.drawing = false

    if (this.tmpLine) {
      this.tmpLine.destroy()
      this.tmpLine = null
    }

    if (cancel || this.points.length < 4) {
      this.points = []
      this.drawRoot.getLayer()?.batchDraw()
      return
    }

    const raw = toPairs(this.points)
    const simplified = this.cfg.simplify > 0 ? simplifyDP(raw, this.cfg.simplify) : raw
    const d = this.cfg.smooth ? toQPath(simplified) : toLPath(simplified)

    const id = `brush-${Date.now().toString(36)}-${Math.random().toString(16).slice(2)}`
    addElement({
      id,
      type: 'path',
      name: id,
      attrs: { d, stroke: this.cfg.color, strokeWidth: this.cfg.width, fill: 'transparent' },
      style: { opacity: String(this.cfg.opacity) },
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, skewX: 0, skewY: 0 },
      children: [],
      parentId: null,
      layerId: 'default-layer',
      locked: false,
      visible: true,
      metadata: { source: 'brush' },
    })
    setSelectedElements([id])

    this.points = []
    this.last = undefined
    this.drawRoot.getLayer()?.batchDraw()
  }
}
