import { describe, it, expect } from 'vitest'

import { UniversalBooleanUtils } from '../src/utils/boolean-ops/universalBooleanUtils'

import type { ShapeObject, BooleanOpType } from '../src/types'

// 简单矩形和圆形 ShapeObject 示例
const rect: ShapeObject = {
  id: 'rect1',
  type: 'rect',
  x: 100,
  y: 100,
  width: 80,
  height: 60,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  selected: false,
}

const circle: ShapeObject = {
  id: 'circle1',
  type: 'circle',
  x: 130,
  y: 120,
  radius: 40,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  selected: false,
}

describe('布尔运算', () => {
  it('应能正确执行并集操作', async () => {
    const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
      rect,
      circle,
      'union' as BooleanOpType
    )
    expect(result.success).toBe(true)
    expect(result.pathData).toMatch(/^M/) // pathData 应以 M 开头
    expect(result.operationType).toBe('union')
  })

  it('应能正确执行交集操作', async () => {
    const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
      rect,
      circle,
      'intersect' as BooleanOpType
    )
    expect(result.success).toBe(true)
    expect(result.pathData).toMatch(/^M/)
    expect(result.operationType).toBe('intersect')
  })

  it('应能正确执行差集操作', async () => {
    const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
      rect,
      circle,
      'subtract' as BooleanOpType
    )
    expect(result.success).toBe(true)
    expect(result.pathData).toMatch(/^M/)
    expect(result.operationType).toBe('subtract')
  })

  it('输入无效时应返回失败', async () => {
    const invalidShape = { id: 'bad', type: 'unknown' } as any
    const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
      invalidShape,
      circle,
      'union' as BooleanOpType
    )
    expect(result.success).toBe(false)
    expect(result.error).toBeDefined()
  })

  it('两个无交集图形交集应为空', async () => {
    const rect2: ShapeObject = { ...rect, x: 1000, y: 1000, id: 'rect2' }
    const result = await UniversalBooleanUtils.performUniversalBooleanOperation(
      rect,
      rect2,
      'intersect' as BooleanOpType
    )
    expect(result.success).toBe(false)
    expect(result.pathData.length === 0 || /^M\s*$/i.test(result.pathData)).toBe(true)
  })
})
