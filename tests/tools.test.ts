import { describe, it, expect, beforeEach } from 'vitest'

import { updateSelectedCircle } from '../src/components/ShapeCanvas/Circle/drawCircle'
import { Path } from '../src/components/ShapeCanvas/Path/path'
import { rectState } from '../src/components/ShapeCanvas/Rectangle/Rectangle'

describe('图形与钢笔工具', () => {
  describe('矩形工具', () => {
    beforeEach(() => {
      rectState.value = {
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
      }
    })

    it('应能切换矩形工具状态', () => {
      rectState.value.isDrawing = true
      expect(rectState.value.isDrawing).toBe(true)
      rectState.value.isDrawing = false
      expect(rectState.value.isDrawing).toBe(false)
    })

    it('应能修改矩形属性', () => {
      rectState.value.fill = '#ff0000'
      rectState.value.width = 100
      expect(rectState.value.fill).toBe('#ff0000')
      expect(rectState.value.width).toBe(100)
    })
  })

  describe('圆形工具', () => {
    it('updateSelectedCircle 输入无选中元素时返回 false', () => {
      // 由于依赖 DOM，直接测试逻辑分支
      const result = updateSelectedCircle({ r: 50 })
      expect(result).toBe(false)
    })
  })

  describe('路径工具', () => {
    it('onSelectionChange 订阅和取消订阅', () => {
      let called = false
      const unsub = Path.onSelectionChange(data => {
        called = true
        expect(data).toBeNull()
      })
      // 主动触发所有监听器
      Path['selectionListeners'].forEach(fn => fn(null))
      expect(called).toBe(true)
      unsub()
      // 取消订阅后不再触发
      called = false
      Path['selectionListeners'].forEach(fn => fn(null))
      expect(called).toBe(false)
    })
  })
})
