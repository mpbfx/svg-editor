/* eslint-disable @typescript-eslint/no-require-imports */
import { describe, it, expect, beforeEach } from 'vitest'

import { ShapeObject } from '../../types'
import { performBooleanOperationSync, canPerformBooleanOperation } from '../booleanUtils'

describe('booleanUtils', () => {
  let shape1: ShapeObject
  let shape2: ShapeObject

  beforeEach(() => {
    shape1 = {
      id: '1',
      type: 'rect',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      selected: false,
    }

    shape2 = {
      id: '2',
      type: 'circle',
      x: 50,
      y: 50,
      radius: 50,
      selected: false,
    }
  })

  describe('performBooleanOperationSync', () => {
    it('应该能够执行并集运算', () => {
      const result = performBooleanOperationSync(shape1, shape2, 'union')
      expect(result.success).toBe(true)
      expect(result.pathData).toBeTruthy()
    })

    it('应该能够执行交集运算', () => {
      const result = performBooleanOperationSync(shape1, shape2, 'intersect')
      expect(result.success).toBe(true)
      expect(result.pathData).toBeTruthy()
    })

    it('应该能够执行差集运算', () => {
      const result = performBooleanOperationSync(shape1, shape2, 'subtract')
      expect(result.success).toBe(true)
      expect(result.pathData).toBeTruthy()
    })

    it('应该能够执行异或运算', () => {
      const result = performBooleanOperationSync(shape1, shape2, 'xor')
      expect(result.success).toBe(true)
      expect(result.pathData).toBeTruthy()
    })
  })

  describe('canPerformBooleanOperation', () => {
    it('应该能够验证两个有效图形可以执行布尔运算', () => {
      const result = canPerformBooleanOperation(shape1, shape2)
      expect(result).toBe(true)
    })

    it('应该拒绝无效的图形', () => {
      const invalidShape = {
        id: '3',
        type: 'rect',
        x: 0,
        y: 0,
        selected: false,
      } as ShapeObject

      const result = canPerformBooleanOperation(shape1, invalidShape)
      expect(result).toBe(false)
    })
  })
})

describe('BooleanManager', () => {
  it('应该能够创建实例', () => {
    const { booleanManager } = require('../booleanManager')
    expect(booleanManager).toBeDefined()
  })
})

describe('SelectionManager', () => {
  it('应该能够创建实例', () => {
    const { selectionManager } = require('../selectionManager')
    expect(selectionManager).toBeDefined()
  })
})

describe('TransformerManager', () => {
  it('应该能够创建实例', () => {
    const { transformerManager } = require('../transformerManager')
    expect(transformerManager).toBeDefined()
  })
})
