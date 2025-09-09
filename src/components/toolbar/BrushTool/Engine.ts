import Konva from 'konva'
import { Component } from 'omi'

import { addElement, setSelectedElements } from '../../../store'
import * as brushState from '../../../store/brushState'

import { toPairs, toQPath, simplifyDP } from './utils'

import type { PathPoint } from '@/components/toolbar/PenTool/Pen/types'

import { convertPathDataToPenModel } from '@/components/toolbar/PenTool/Pen/path-import'
import { transformPathPoints } from '@/components/toolbar/PenTool/Pen/pen-geometry'
import { generateSVGPathFromPoints } from '@/components/toolbar/PenTool/Pen/pen-path'
import { setBrushEditorInstance } from '@/store/brushEditState'
import { addHistoryItem } from '@/store/historyState'
import { updateElement } from '@/store/shapesState'
import { applyCursor } from '@/utils/cursor'

export class BrushEngine extends Component {
  private stage: Konva.Stage | null = null
  private layer: Konva.Layer | null = null
  private drawRoot: Konva.Container | null = null
  private active = false
  private drawing = false
  private editing = false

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
    // expose instance for edit mode
    setBrushEditorInstance(this)
  }

  override uninstall() {
    document.removeEventListener('canvas-ready', this.onCanvasReady as EventListener)
    document.removeEventListener('tool-changed', this.onToolChanged as EventListener)
    this.detachEvents()
    setBrushEditorInstance(null)
  }

  override render() {
    return null // No UI
  }

  // ===== Edit Mode APIs =====
  public startEditFromNodeById(nodeId: string) {
    if (!this.layer) return
    const node = this.layer.findOne<Konva.Path>(`#${nodeId}`)
    if (node && node.getClassName && node.getClassName() === 'Path') {
      this.startEditFromNode(node)
    }
  }

  private editingNode: Konva.Path | null = null
  private editPoints: PathPoint[] = []
  private editClosed = false
  private editOverlayGroup: Konva.Group | null = null
  private editPreviewPath: Konva.Path | null = null
  private anchorCircles: Konva.Circle[] = []
  private anchorGroup: Konva.Group | null = null
  private handlePointsGroup: Konva.Group | null = null
  private handleLinesGroup: Konva.Group | null = null
  private selectedAnchorIndex: number | null = null
  private selectedCp1Shape: Konva.RegularPolygon | null = null
  private selectedCp2Shape: Konva.RegularPolygon | null = null
  private selectedCp1Line: Konva.Line | null = null
  private selectedCp2Line: Konva.Line | null = null
  private keydownHandler?: (e: KeyboardEvent) => void

  private startEditFromNode(node: Konva.Path) {
    if (!this.layer) return
    // stop drawing interactions while editing
    this.detachEvents()

    // hide original
    this.editingNode = node
    node.setAttr('brushEditingHidden', true)
    node.visible(false)
    node.getLayer()?.draw()

    // parse path data to editable points (convert Q/S/etc to cubic model)
    let cps = [] as { points: PathPoint[]; closed: boolean }[]
    try {
      const d = String((node as any).data?.() || '')
      if (d && d.trim()) cps = convertPathDataToPenModel(d)
    } catch {}
    if (!cps || cps.length === 0) {
      // nothing to edit
      node.setAttr('brushEditingHidden', false)
      node.visible(true)
      this.layer.draw()
      this.editingNode = null
      this.ensureDrawingEvents()
      return
    }

    const first = cps[0]

    // transform node-local points to layer-local positions
    const adjustedTransform = this.layer
      .getAbsoluteTransform()
      .copy()
      .invert()
      .multiply(node.getAbsoluteTransform())

    this.editPoints = transformPathPoints(first.points, adjustedTransform)
    this.editClosed = !!first.closed

    // suika风格：降低点密度，避免锚点过多（保留有控制柄的点，直线点按阈值抽稀）
    this.editPoints = this.thinPathPoints(this.editPoints, 8)
    this.editing = true

    // build overlay UI
    this.buildEditOverlay()
    this.updateEditOverlay()

    // handle keys: Enter commit, Esc cancel
    this.keydownHandler = (e: KeyboardEvent) => {
      if (!this.editing) return
      if (e.key === 'Enter') {
        this.finishEdit(true)
      } else if (e.key === 'Escape') {
        this.finishEdit(false)
      }
    }
    document.addEventListener('keydown', this.keydownHandler)
  }

  private ensureDrawingEvents() {
    if (this.active) this.attachEvents()
    try {
      if (this.stage) applyCursor(this.stage.container(), this.active ? 'pencil' : 'default')
    } catch {}
  }

  private buildEditOverlay() {
    if (!this.layer) return
    // clear previous
    this.disposeEditOverlay()

    const overlay = new Konva.Group({ name: 'brush-edit-overlay' })
    this.layer.add(overlay)
    overlay.moveToTop()

    // preview path（参考钢笔样式）
    this.editPreviewPath = new Konva.Path({
      data: generateSVGPathFromPoints(this.editPoints, this.editClosed),
      stroke: '#a4a4a4',
      strokeWidth: Math.max(1, (this.editingNode?.strokeWidth() || 1) + 1),
      fill: 'transparent',
      lineCap: 'round',
      lineJoin: 'round',
      listening: false,
    })
    overlay.add(this.editPreviewPath)

    // groups for handles
    this.handleLinesGroup = new Konva.Group({ listening: false })
    this.handlePointsGroup = new Konva.Group({})
    this.anchorGroup = new Konva.Group({})
    overlay.add(this.handleLinesGroup)
    overlay.add(this.handlePointsGroup)
    overlay.add(this.anchorGroup)

    this.editOverlayGroup = overlay
    this.anchorCircles = []
    this.selectedAnchorIndex = null
    this.disposeSelectedHandles()

    // create anchors and handle visuals
    this.editPoints.forEach((pt, i) => {
      // anchor
      const anchor = new Konva.Circle({
        x: pt.x,
        y: pt.y,
        radius: 4,
        fill: '#ffffff',
        stroke: '#1592fe',
        strokeWidth: 1,
        strokeScaleEnabled: false,
        draggable: false,
      })
      // 大命中圈，提升可点中性
      const anchorHit = new Konva.Circle({
        x: pt.x,
        y: pt.y,
        radius: 10,
        fill: '#000000',
        opacity: 0.001,
        listening: true,
        draggable: true,
      })
      anchorHit.on('mousedown', () => {
        this.selectedAnchorIndex = i
        this.updateAnchorVisuals()
        this.renderSelectedHandles()
      })
      anchorHit.on('dragmove', () => {
        const pos = anchorHit.position()
        pt.x = pos.x
        pt.y = pos.y
        anchor.position(pos)
        this.updateEditOverlay()
      })
      this.anchorGroup!.add(anchor)
      this.anchorGroup!.add(anchorHit)
      this.anchorCircles.push(anchor)
    })

    // 同步缩放，保持抓手/控制柄在屏幕恒定大小
    this.resyncOverlayScales()
    this.attachStageScaleSync()
    this.layer.draw()
  }

  private updateEditOverlay() {
    if (!this.editOverlayGroup) return
    // update preview path
    if (this.editPreviewPath) {
      this.editPreviewPath.data(generateSVGPathFromPoints(this.editPoints, this.editClosed))
    }
    // update anchors and handles
    this.editPoints.forEach((pt, i) => {
      const anchor = this.anchorCircles[i]
      if (anchor) {
        anchor.position({ x: pt.x, y: pt.y })
      }
    })

    // update selected handles visuals
    if (this.selectedAnchorIndex !== null) {
      const i = this.selectedAnchorIndex
      const pt = this.editPoints[i]
      const anchor = this.anchorCircles[i]
      if (anchor) anchor.position({ x: pt.x, y: pt.y })
      // 同步命中圈位置
      const hit = this.anchorGroup?.getChildren()[i * 2 + 1] as Konva.Circle | undefined
      if (hit) hit.position({ x: pt.x, y: pt.y })
      if (pt.cp1) {
        this.selectedCp1Shape?.position({ x: pt.cp1.x, y: pt.cp1.y })
        this.selectedCp1Line?.points([pt.x, pt.y, pt.cp1.x, pt.cp1.y])
      }
      if (pt.cp2) {
        this.selectedCp2Shape?.position({ x: pt.cp2.x, y: pt.cp2.y })
        this.selectedCp2Line?.points([pt.x, pt.y, pt.cp2.x, pt.cp2.y])
      }
    }
    this.resyncOverlayScales()
    this.editOverlayGroup.getLayer()?.draw()
  }

  private disposeEditOverlay() {
    this.editOverlayGroup?.destroy()
    this.editOverlayGroup = null
    this.editPreviewPath = null
    this.anchorCircles = []
    this.anchorGroup = null
    this.handlePointsGroup = null
    this.handleLinesGroup = null
    this.disposeSelectedHandles()
    if (this.keydownHandler) {
      document.removeEventListener('keydown', this.keydownHandler)
      this.keydownHandler = undefined
    }
  }

  private finishEdit(commit: boolean) {
    if (!this.layer || !this.editingNode) {
      this.disposeEditOverlay()
      this.editing = false
      this.ensureDrawingEvents()
      return
    }

    if (commit) {
      // convert layer-local points back to node-local
      const layerAbs = this.layer.getAbsoluteTransform().copy()
      const nodeAbs = this.editingNode.getAbsoluteTransform().copy()
      const layerToNode = nodeAbs.copy().invert().multiply(layerAbs)

      const relativePoints = this.editPoints.map(p => {
        const rp = layerToNode.point({ x: p.x, y: p.y })
        const cp1 = p.cp1 ? layerToNode.point({ x: p.cp1.x, y: p.cp1.y }) : undefined
        const cp2 = p.cp2 ? layerToNode.point({ x: p.cp2.x, y: p.cp2.y }) : undefined
        return { ...p, x: rp.x, y: rp.y, cp1, cp2 }
      })
      const updatedPathData = generateSVGPathFromPoints(relativePoints, this.editClosed)

      this.editingNode.data(updatedPathData)
      try {
        updateElement(this.editingNode.id(), {
          attrs: {
            ...(this.editingNode as any).attrs,
            d: updatedPathData,
          } as any,
        })
      } catch {}

      addHistoryItem('编辑笔刷路径')
    }

    // restore original node visibility
    try {
      this.editingNode.setAttr('brushEditingHidden', false)
      this.editingNode.visible(true)
      this.layer.draw()
    } catch {}

    // cleanup
    this.disposeEditOverlay()
    this.editingNode = null
    this.editPoints = []
    this.editClosed = false
    this.editing = false
    this.ensureDrawingEvents()
  }

  // suika风格：保持抓手与控制柄恒定屏幕大小
  private getInverseStageScale(node?: Konva.Node | null): { x: number; y: number } {
    const target = node || this.editOverlayGroup
    const parent = (target as any)?.getParent?.()
    const absScale = parent?.getAbsoluteScale?.() ?? (target as any)?.getAbsoluteScale?.()
    const sx = absScale?.x ?? 1
    const sy = absScale?.y ?? sx
    const invX = sx > 0 ? 1 / sx : 1
    const invY = sy > 0 ? 1 / sy : 1
    return { x: invX, y: invY }
  }

  private resyncOverlayScales() {
    if (!this.editOverlayGroup) return
    // 锚点
    this.anchorCircles.forEach(c => {
      if (c) c.scale(this.getInverseStageScale(c))
    })
    // 控制柄（菱形）仅选中时
    if (this.selectedCp1Shape)
      this.selectedCp1Shape.scale(this.getInverseStageScale(this.selectedCp1Shape))
    if (this.selectedCp2Shape)
      this.selectedCp2Shape.scale(this.getInverseStageScale(this.selectedCp2Shape))
  }

  private attachStageScaleSync() {
    const layer = this.layer
    const stage = layer?.getStage?.()
    if (!stage) return
    stage.off('scaleXChange.brushEdit scaleYChange.brushEdit wheel.brushEdit')
    const sync = () => this.resyncOverlayScales()
    stage.on('scaleXChange.brushEdit scaleYChange.brushEdit wheel.brushEdit', sync)
  }

  // 简化路径点：保留有控制柄的点；直线点按最小距离抽稀（像素阈值）
  private thinPathPoints(points: PathPoint[], minDist: number): PathPoint[] {
    if (!points || points.length <= 2) return points
    const kept: PathPoint[] = []
    let lastKept = points[0]
    kept.push({ ...lastKept })
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i]
      const next = points[i + 1]
      if (p.cp1 || p.cp2 || p.type === 'M') {
        kept.push({ ...p })
        lastKept = p
        continue
      }
      const dx = p.x - lastKept.x
      const dy = p.y - lastKept.y
      const d = Math.sqrt(dx * dx + dy * dy)
      const v1x = p.x - lastKept.x
      const v1y = p.y - lastKept.y
      const v2x = next.x - p.x
      const v2y = next.y - p.y
      const dot = v1x * v2x + v1y * v2y
      const len1 = Math.sqrt(v1x * v1x + v1y * v1y) || 1
      const len2 = Math.sqrt(v2x * v2x + v2y * v2y) || 1
      const cos = Math.max(-1, Math.min(1, dot / (len1 * len2)))
      const angle = Math.acos(cos) * (180 / Math.PI)
      const notCollinear = angle > 10 // 小于10°视为趋近于直线
      if (d >= minDist && notCollinear) {
        kept.push({ ...p })
        lastKept = p
      }
    }
    kept.push({ ...points[points.length - 1] })
    if (kept.length > 0 && kept[0].type !== 'M') kept[0] = { ...kept[0], type: 'M' }
    return kept
  }

  private updateAnchorVisuals() {
    this.anchorCircles.forEach((anchor, idx) => {
      const isSelected = this.selectedAnchorIndex === idx
      const radius = isSelected ? 5.5 : 4
      anchor.radius(radius)
      anchor.fill(isSelected ? '#1592fe' : '#ffffff')
      anchor.stroke(isSelected ? '#ffffff' : '#1592fe')
      anchor.strokeWidth(isSelected ? 1.5 : 1)
    })
  }

  private disposeSelectedHandles() {
    this.selectedCp1Shape?.destroy()
    this.selectedCp2Shape?.destroy()
    this.selectedCp1Line?.destroy()
    this.selectedCp2Line?.destroy()
    this.selectedCp1Shape = null
    this.selectedCp2Shape = null
    this.selectedCp1Line = null
    this.selectedCp2Line = null
  }

  private renderSelectedHandles() {
    if (!this.handlePointsGroup || !this.handleLinesGroup) return
    this.disposeSelectedHandles()
    if (this.selectedAnchorIndex === null) return
    const idx = this.selectedAnchorIndex
    const pt = this.editPoints[idx]
    // cp1
    if (pt.cp1) {
      this.selectedCp1Line = new Konva.Line({
        points: [pt.x, pt.y, pt.cp1.x, pt.cp1.y],
        stroke: '#a4a4a4',
        strokeWidth: 1,
        strokeScaleEnabled: false,
        dash: [5, 5],
        dashEnabled: true,
      })
      this.handleLinesGroup.add(this.selectedCp1Line)
      const cp1Group = new Konva.Group({ x: pt.cp1.x, y: pt.cp1.y, draggable: true })
      this.selectedCp1Shape = new Konva.RegularPolygon({
        x: 0,
        y: 0,
        sides: 4,
        radius: 5,
        rotation: 45,
        fill: '#ffffff',
        stroke: '#1592fe',
        strokeWidth: 1,
        strokeScaleEnabled: false,
        listening: false,
      })
      const cp1Hit = new Konva.Circle({ x: 0, y: 0, radius: 10, fill: '#000000', opacity: 0.001 })
      cp1Group.on('dragmove', () => {
        const pos = cp1Group.position()
        if (!pt.cp1) pt.cp1 = { x: 0, y: 0 }
        pt.cp1.x = pos.x
        pt.cp1.y = pos.y
        this.updateEditOverlay()
      })
      cp1Group.add(this.selectedCp1Shape)
      cp1Group.add(cp1Hit)
      this.handlePointsGroup.add(cp1Group)
    }
    // cp2
    if (pt.cp2) {
      this.selectedCp2Line = new Konva.Line({
        points: [pt.x, pt.y, pt.cp2.x, pt.cp2.y],
        stroke: '#a4a4a4',
        strokeWidth: 1,
        strokeScaleEnabled: false,
        dash: [5, 5],
        dashEnabled: true,
      })
      this.handleLinesGroup.add(this.selectedCp2Line)
      const cp2Group = new Konva.Group({ x: pt.cp2.x, y: pt.cp2.y, draggable: true })
      this.selectedCp2Shape = new Konva.RegularPolygon({
        x: 0,
        y: 0,
        sides: 4,
        radius: 5,
        rotation: 45,
        fill: '#ffffff',
        stroke: '#1592fe',
        strokeWidth: 1,
        strokeScaleEnabled: false,
        listening: false,
      })
      const cp2Hit = new Konva.Circle({ x: 0, y: 0, radius: 10, fill: '#000000', opacity: 0.001 })
      cp2Group.on('dragmove', () => {
        const pos = cp2Group.position()
        if (!pt.cp2) pt.cp2 = { x: 0, y: 0 }
        pt.cp2.x = pos.x
        pt.cp2.y = pos.y
        this.updateEditOverlay()
      })
      cp2Group.add(this.selectedCp2Shape)
      cp2Group.add(cp2Hit)
      this.handlePointsGroup.add(cp2Group)
    }
    this.resyncOverlayScales()
    this.editOverlayGroup?.getLayer()?.draw()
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
    if (!this.active || !this.drawRoot || this.editing) return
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
          // store as JSON string to satisfy AttrValue type
          segments: JSON.stringify(segments),
        },
      }
    } else {
      const raw = toPairs(this.points)
      const simplified = simplifyDP(raw, 0.5)
      const d = toQPath(simplified)

      const specificAttrs: Record<string, number | string> = {
        strokeWidth: brushState.brushWidth.value,
      }
      if (type === 'marker') {
        specificAttrs.shadowBlur = brushState.brushMarkerShadowBlur.value
        specificAttrs.shadowColor = brushState.brushMarkerShadowColor.value
        specificAttrs.feather = brushState.brushMarkerFeather.value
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

    addElement({
      id,
      type: 'brush',
      name: `${type}-brush`,
      ...elementData,
      style: { opacity: String(commonAttrs.opacity) },
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
      layerId: this.layer?.id() || 'default-layer',
      locked: false,
      visible: true,
    })

    setSelectedElements([id])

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
