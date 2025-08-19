import { describe, it, expect, beforeEach } from 'vitest'

import { exportCanvasToSVG } from '../src/interop/export-svg'
import { elements } from '../src/store/shapesState'

describe('SVG 导出功能', () => {
  beforeEach(() => {
    elements.value = [
      {
        id: 'rect1',
        type: 'rectangle',
        attrs: { x: 10, y: 10, width: 80, height: 60 },
        style: { fill: 'red' },
        transform: { x: 10, y: 10, rotation: 0, scaleX: 1, scaleY: 1 },
        layerId: 'default-layer',
        visible: true,
      },
    ]
  })

  it('应能正确导出为标准 SVG 文件', () => {
    const svg = exportCanvasToSVG({ width: 100, height: 100 })
    expect(svg).toMatch(/<svg[\s\S]*<rect[\s\S]*fill="red"[\s\S]*<\/svg>/)
    expect(svg).toMatch(/width="100"/)
    expect(svg).toMatch(/height="100"/)
  })

  it('无可见元素时导出应为空SVG', () => {
    elements.value = []
    const svg = exportCanvasToSVG({ width: 100, height: 100 })
    expect(svg).toMatch(/<svg[\s\S]*<\/svg>/)
  })
})
