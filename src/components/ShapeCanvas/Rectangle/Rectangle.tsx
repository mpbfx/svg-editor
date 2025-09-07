// src/components/ShapeCanvas/shapes/Rectangle.tsx
import Konva from 'konva'
import { tag, WeElement } from 'omi'
import { signal } from 'omi'

import { currentTool } from '@/stores/shapeStore'

export const rectState = signal({
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  fill: 'transparent',
  stroke: '#1e293b',
  strokeWidth: 2,
  isSelected: false,
  isDrawing: false,
  rotation: 0,
})

@tag('rectangle-shape')
export default class Rectangle extends WeElement {
  stage: Konva.Stage | null = null
  layer: Konva.Layer | null = null
  rect: Konva.Rect | null = null
  transformer: Konva.Transformer | null = null
  startPos = { x: 0, y: 0 }

  installed() {
    this.initKonva()
    rectState.subscribe(() => this.updateRect())
    document.addEventListener('click', this.handleStageClick)
    document.addEventListener('keydown', this.handleKeyDown)
  }

  uninstalled() {
    document.removeEventListener('click', this.handleStageClick)
    document.removeEventListener('keydown', this.handleKeyDown)
    if (this.stage) {
      this.stage.destroy()
    }
  }

  handleStageClick = (e: MouseEvent) => {
    if (!this.stage) return

    const pos = this.stage.getPointerPosition()
    if (!pos) return

    const clickedOnEmpty = this.stage.getIntersection(pos) === undefined

    if (clickedOnEmpty) {
      rectState.value = { ...rectState.value, isSelected: false }
      if (currentTool.value === 'rect' && !rectState.value.isDrawing) {
        currentTool.value = 'select'
      }
    }
  }

  handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (rectState.value.isDrawing) {
        rectState.value = { ...rectState.value, isDrawing: false }
        if (this.rect) {
          this.rect.remove()
          this.rect = null
        }
      } else if (rectState.value.isSelected) {
        rectState.value = { ...rectState.value, isSelected: false }
      } else if (currentTool.value === 'rect') {
        currentTool.value = 'select'
      }
    }
  }

  initKonva() {
    const container = this.shadowRoot?.querySelector('#konva-container') as HTMLDivElement
    if (!container) return

    this.stage = new Konva.Stage({
      container,
      width: container.clientWidth,
      height: container.clientHeight,
    })

    this.layer = new Konva.Layer()
    this.stage.add(this.layer)

    this.transformer = new Konva.Transformer({
      nodes: [],
      anchorSize: 10,
      borderStroke: '#4f46e5',
      anchorStroke: 'pink',
      anchorCornerRadius: 5,
      anchorStyle: 'circle',
      rotateEnabled: true,
      boundBoxFunc: (oldBox, newBox) => {
        newBox.width = Math.max(30, newBox.width)
        newBox.height = Math.max(30, newBox.height)
        return newBox
      },
      anchorDragBoundFunc: (oldPos, newPos, type) => {
        if (!this.rect) return newPos

        const rectX = this.rect.x()
        const rectY = this.rect.y()
        const width = this.rect.width()
        const height = this.rect.height()

        switch (type) {
          case 'top-left':
            return {
              x: Math.min(newPos.x, rectX + width - 30),
              y: Math.min(newPos.y, rectY + height - 30),
            }
          case 'top-center':
            return {
              x: rectX + width / 2,
              y: Math.min(newPos.y, rectY + height - 30),
            }
          case 'top-right':
            return {
              x: Math.max(newPos.x, rectX + 30),
              y: Math.min(newPos.y, rectY + height - 30),
            }
          case 'middle-left':
            return {
              x: Math.min(newPos.x, rectX + width - 30),
              y: rectY + height / 2,
            }
          case 'middle-right':
            return {
              x: Math.max(newPos.x, rectX + 30),
              y: rectY + height / 2,
            }
          case 'bottom-left':
            return {
              x: Math.min(newPos.x, rectX + width - 30),
              y: Math.max(newPos.y, rectY + 30),
            }
          case 'bottom-center':
            return {
              x: rectX + width / 2,
              y: Math.max(newPos.y, rectY + 30),
            }
          case 'bottom-right':
            return {
              x: Math.max(newPos.x, rectX + 30),
              y: Math.max(newPos.y, rectY + 30),
            }
          default:
            return newPos
        }
      },
      rotationSnaps: [0, 45, 90, 135, 180, 225, 270, 315],
      rotationSnapTolerance: 5,
    })
    this.layer.add(this.transformer)

    this.stage.on('mousedown touchstart', e => {
      const raw = this.stage?.getPointerPosition()
      if (!raw) return
      const tr = this.stage!.getAbsoluteTransform().copy()
      tr.invert()
      const pos = tr.point(raw)

      if (currentTool.value !== 'rect') {
        const shape = this.stage?.getIntersection(pos)
        if (shape && shape.name() === 'rect') {
          this.rect = shape as Konva.Rect
          rectState.value = {
            ...rectState.value,
            isSelected: true,
            x: this.rect.x(),
            y: this.rect.y(),
            width: this.rect.width(),
            height: this.rect.height(),
            rotation: this.rect.rotation(),
          }
          this.setupRectEvents()
        }
        return
      }

      e.evt.preventDefault()
      this.startPos = { x: pos.x, y: pos.y }

      // 创建新矩形时重置旋转状态
      rectState.value = {
        ...rectState.value,
        isDrawing: true,
        rotation: 0, // 关键修改：重置旋转角度
      }

      this.rect = new Konva.Rect({
        x: pos.x,
        y: pos.y,
        width: 0,
        height: 0,
        fill: rectState.value.fill,
        stroke: rectState.value.stroke,
        strokeWidth: rectState.value.strokeWidth,
        draggable: true,
        name: 'rect',
        rotation: 0, // 关键修改：确保新矩形从0度开始
      })

      this.setupRectEvents()
      this.layer?.add(this.rect)
    })

    this.stage.on('mousemove touchmove', () => {
      if (!rectState.value.isDrawing || !this.rect) return

      const raw = this.stage?.getPointerPosition()
      if (!raw) return
      const tr = this.stage!.getAbsoluteTransform().copy()
      tr.invert()
      const pos = tr.point(raw)

      this.rect.setAttrs({
        width: Math.abs(pos.x - this.startPos.x),
        height: Math.abs(pos.y - this.startPos.y),
        x: Math.min(pos.x, this.startPos.x),
        y: Math.min(pos.y, this.startPos.y),
      })

      this.layer?.batchDraw()
    })

    this.stage.on('mouseup touchend', () => {
      if (!rectState.value.isDrawing || !this.rect) return

      rectState.value = {
        ...rectState.value,
        isDrawing: false,
        isSelected: true,
        x: this.rect.x(),
        y: this.rect.y(),
        width: this.rect.width(),
        height: this.rect.height(),
        rotation: this.rect.rotation(), // 保持实际旋转角度
      }

      currentTool.value = 'select'
    })

    currentTool.subscribe(async tool => {
      if (!this.stage) return

      const container = this.stage.container()
      if (!container) return

      const { applyCursor } = await import('@/utils/cursor')
      applyCursor(container, tool === 'rect' ? 'crosshair' : 'default')
    })
  }

  setupRectEvents() {
    if (!this.rect || !this.transformer || !this.layer) return

    this.rect.off('click')
    this.rect.off('dragmove')
    this.rect.off('transform')

    this.rect.on('click', () => {
      rectState.value = { ...rectState.value, isSelected: true }
    })

    this.rect.on('dragmove', () => {
      if (this.rect) {
        rectState.value = {
          ...rectState.value,
          x: this.rect.x(),
          y: this.rect.y(),
          rotation: this.rect.rotation(),
        }
      }
    })

    this.transformer.on('transformend', () => {
      if (!this.rect) return
      rectState.value = {
        ...rectState.value,
        x: this.rect.x(),
        y: this.rect.y(),
        width: this.rect.width() * this.rect.scaleX(),
        height: this.rect.height() * this.rect.scaleY(),
        rotation: this.rect.rotation(),
      }
      this.rect.scaleX(1)
      this.rect.scaleY(1)
    })

    this.rect.on('transform', () => {
      if (this.rect) {
        rectState.value = {
          ...rectState.value,
          rotation: this.rect.rotation(),
        }
      }
    })
  }

  updateRect() {
    if (!this.layer || !this.transformer) return

    if (!this.rect && rectState.value.width > 0 && rectState.value.height > 0) {
      this.rect = new Konva.Rect({
        x: rectState.value.x,
        y: rectState.value.y,
        width: rectState.value.width,
        height: rectState.value.height,
        fill: rectState.value.fill,
        stroke: rectState.value.stroke,
        strokeWidth: rectState.value.strokeWidth,
        rotation: rectState.value.rotation,
        draggable: true,
        name: 'rect',
      })
      this.layer.add(this.rect)
      this.setupRectEvents()
    }

    if (this.rect) {
      this.rect.setAttrs({
        x: rectState.value.x,
        y: rectState.value.y,
        width: rectState.value.width,
        height: rectState.value.height,
        fill: rectState.value.fill,
        stroke: rectState.value.stroke,
        strokeWidth: rectState.value.strokeWidth,
        rotation: rectState.value.rotation,
      })

      if (rectState.value.isSelected) {
        this.transformer.nodes([this.rect])
        this.rect.draggable(true)
      } else {
        this.transformer.nodes([])
        this.rect.draggable(false)
      }
    }

    this.layer.batchDraw()
  }

  render() {
    return (
      <div
        id="konva-container"
        style={{
          width: '100%',
          height: '100%',
          border: '1px solid #e5e7eb',
          background: '#fff',
        }}
      ></div>
    )
  }
}
