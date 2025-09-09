import type Konva from 'konva'

let currentBrushEditorInstance: {
  layer?: Konva.Layer | null
  startEditFromNodeById?: (nodeId: string) => void
} | null = null

export const setBrushEditorInstance = (inst: any | null) => {
  currentBrushEditorInstance = inst
}

export const brushStartEditFromNodeById = (nodeId: string) => {
  if (!currentBrushEditorInstance) return

  if (currentBrushEditorInstance && !(currentBrushEditorInstance as any).layer) {
    let attempts = 0
    const maxAttempts = 10
    const checkAndExecute = () => {
      const hasLayer = !!(currentBrushEditorInstance as any)?.layer
      if (hasLayer) {
        currentBrushEditorInstance?.startEditFromNodeById?.(nodeId)
      } else if (attempts < maxAttempts) {
        attempts++
        setTimeout(checkAndExecute, 50)
      }
    }
    setTimeout(checkAndExecute, 50)
  } else {
    currentBrushEditorInstance?.startEditFromNodeById?.(nodeId)
  }
}
