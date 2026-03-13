/**
 * @vitest-environment jsdom
 */
import Konva from 'konva'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { generateNativeThumbnail } from '../src/components/panels/LayerPanel/generateNativeThumbnail'

describe('Layer Thumbnail Native Generation', () => {
  let stageSpy: ReturnType<typeof vi.spyOn>
  let layerSpy: ReturnType<typeof vi.spyOn>

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('🔴 RED: should generate a thumbnail dataURL without creating extra stages or deep clones', () => {
    // 模拟原画板中的图形，我们只需独立实例化节点，绕过 JSDOM 没有 Canvas 的报错
    const rect = new Konva.Rect({
      x: 10,
      y: 10,
      width: 100,
      height: 100,
      fill: 'red',
    })

    // 防止 getClientRect 获取不到 stage 报错，我们 mock 掉 getClientRect
    vi.spyOn(rect, 'getClientRect').mockReturnValue({ x: 10, y: 10, width: 100, height: 100 })

    // 现在监听，确保新函数执行期间没有额外创建
    const stageSpy = vi.spyOn(Konva, 'Stage')
    const layerSpy = vi.spyOn(Konva, 'Layer')

    // 我们要求：使用原生的区域截图（利用 node.toDataURL 配合边界框截获画面）
    // 为了断言，这里 Mock 一下 Konva 的 toDataURL 方法
    const toDataUrlSpy = vi
      .spyOn(rect, 'toDataURL')
      .mockReturnValue('data:image/png;base64,mock-data-url')

    // 调用新方法
    const shapes = [rect]
    const dataUrl = generateNativeThumbnail(shapes, 32, 2)

    // 断言 1: 能产出正确的 base64 字符串（不为 null，并且等于被 mock 的那段）
    expect(dataUrl).toBe('data:image/png;base64,mock-data-url')

    // 断言 2: 原生快照功能应该调用 toDataURL 并且传入 x, y, width, height, pixelRatio 去裁切边界，而不是去深拷贝整个实例！
    // 这里的参数应该是由客户端根据 BoundingBox 和缩略图比例精度计算出来的
    expect(toDataUrlSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        x: expect.any(Number),
        y: expect.any(Number),
        width: expect.any(Number),
        height: expect.any(Number),
        pixelRatio: expect.any(Number),
      })
    )

    // 断言 3: 绝对不能生造额外的画布或者图层阶段！杜绝内存泄露
    expect(stageSpy).not.toHaveBeenCalled()
    expect(layerSpy).not.toHaveBeenCalled()
  })
})
