import type Konva from 'konva'

let _stage: Konva.Stage | null = null
let _layer: Konva.Layer | null = null

export function registerKonva(stage: Konva.Stage, layer: Konva.Layer) {
  _stage = stage
  _layer = layer
}
export function getKonva() {
  return { stage: _stage, layer: _layer }
}
