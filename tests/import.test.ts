import { describe, it, expect, beforeEach } from 'vitest'

import { importSVGTextIntoStore } from '../src/interop/import-svg'
import { elements } from '../src/store/shapesState'

const simpleSVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="100" height="100" xmlns="http://www.w3.org/2000/svg">
  <rect x="10" y="10" width="80" height="60" fill="red" />
</svg>`

describe('SVG 导入功能', () => {
  beforeEach(() => {
    elements.value = []
  })

  it('应能正确导入标准 SVG 文件', () => {
    const result = importSVGTextIntoStore(simpleSVG)
    expect(result.count).toBe(1)
    expect(elements.value.length).toBe(1)
    expect(elements.value[0].type).toBe('rectangle')
    expect(elements.value[0].style.fill).toBe('red')
  })

  it('遇到无效SVG应返回0个元素', () => {
    const badSVG = '<svg><badtag></badtag></svg>'
    const result = importSVGTextIntoStore(badSVG)
    expect(result.count).toBe(0)
    expect(elements.value.length).toBe(0)
  })
})
