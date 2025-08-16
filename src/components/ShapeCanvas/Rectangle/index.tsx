// src/components/ShapeCanvas/index.tsx
import { tag, WeElement } from 'omi'
import '@/components/ShapeCanvas/shapes/Rectangle/RectangleTool'
import '@/components/ShapeCanvas/shapes/Rectangle/Rectangle'

@tag('shape-canvas')
export default class ShapeCanvas extends WeElement {
  static css = `
    .canvas-container {
      display: flex;
      height: 600px;
    }
    .tool-panel {
      width: 240px;
      background: #f9fafb;
      padding: 16px;
    }
    .drawing-area {
      flex: 1;
      padding: 16px;
    }
  `

  render() {
    return (
      <div class="canvas-container">
        <div class="tool-panel">
          <rectangle-tool></rectangle-tool>
        </div>
        <div class="drawing-area">
          <rectangle-shape></rectangle-shape>7
        </div>
      </div>
    )
  }
}
