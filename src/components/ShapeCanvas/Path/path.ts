// components/Path.ts
import Konva from 'konva'

import { PathOffsetUtils } from '@/utils/pathOffset'

interface Shape {
  id: string
  type: string
  attrs: {
    d?: string
    fill?: string
    stroke?: string
    strokeWidth?: number
    [key: string]: unknown
  }
}

// ✅ 新增：定义导出的数据结构
export interface PathData {
  id: string
  x: number
  y: number
  width: number // 实际宽度（基于缩放）
  height: number // 实际高度
  rotation: number
  scaleX: number
  scaleY: number
  offset: number

  fill: string | CanvasGradient
  stroke: string | CanvasGradient
  strokeWidth: number
  opacity: number
  data: string // SVG path data
}

export class Path {
  private static layer: Konva.Layer | null = null
  private static transformer: Konva.Transformer | null = null
  private static stage: Konva.Stage | null = null
  private static currentTool: 'draw' | 'select' | null = 'select' // 默认选择模式

  // ✅ 新增：保存当前选中的图形实例
  private static selectedShape: Konva.Path | null = null

  // ✅ 新增：保存原始路径数据（用于offset计算）
  private static originalPathData = new Map<string, string>()

  // ✅ 新增：保存偏移路径图形实例
  private static offsetPaths = new Map<string, Konva.Path>()

  // ✅ 新增：订阅/通知机制（供侧边栏使用）
  private static selectionListeners: Set<(data: PathData | null) => void> = new Set()
  private static dataChangeListeners: Set<(data: PathData) => void> = new Set()

  /**
   * 订阅选中图形变化
   */
  static onSelectionChange(listener: (data: PathData | null) => void): () => void {
    this.selectionListeners.add(listener)
    return () => this.selectionListeners.delete(listener)
  }

  /**
   * 订阅图形数据变化（位置、尺寸、样式等被更新时）
   */
  static onDataChange(listener: (data: PathData) => void): () => void {
    this.dataChangeListeners.add(listener)
    return () => this.dataChangeListeners.delete(listener)
  }

  private static emitSelectionChange() {
    const data = this.getSelectedData()
    // 回调方式
    this.selectionListeners.forEach(cb => {
      try {
        cb(data)
      } catch (error) {
        console.error('Selection change listener error:', error)
      }
    })
    // 事件总线方式（可选用）
    document.dispatchEvent(
      new CustomEvent('path:selection-change', {
        detail: data,
      })
    )
  }

  private static emitDataChange() {
    const data = this.getSelectedData()
    if (!data) return
    // 回调方式
    this.dataChangeListeners.forEach(cb => {
      try {
        cb(data)
      } catch (error) {
        console.error('Data change listener error:', error)
      }
    })
    // 事件总线方式（可选用）
    document.dispatchEvent(
      new CustomEvent('path:data-change', {
        detail: data,
      })
    )
  }
  // 初始化方法
  static setup(layer: Konva.Layer, transformer: Konva.Transformer, stage: Konva.Stage) {
    this.layer = layer
    this.transformer = transformer
    this.stage = stage

    // 不再处理点击选择，让 Canvas 统一处理多选逻辑
    // Path 模块只负责同步状态和属性面板更新

    // ✅ 兼容外部（如钢笔/Canvas）触发的选择事件
    document.addEventListener('external-select', (ev: Event) => {
      const ce = ev as CustomEvent<{ nodeId: string }>
      const nodeId = ce?.detail?.nodeId
      if (!nodeId || !this.layer || !this.transformer) return
      const node = this.layer.findOne(`#${nodeId}`)
      if (node && node instanceof Konva.Path) {
        this.transformer.nodes([node])
        this.selectedShape = node
        this.bindEvents(node)
        this.emitSelectionChange()
        this.layer.draw()
      }
    })
  }

  /*
    启动交互式创建：点击按钮后，拖拽生成

   */
  static startDrawing(shape: Shape) {
    if (!this.layer || !this.stage) return

    // ✅ 1. 如果已经在绘制模式，先退出，防止重复进入
    if (this.currentTool === 'draw') {
      // console.log('⚠️ 已在绘制模式，忽略重复点击')
      return
    }

    this.currentTool = 'draw'
    this.stage.container().style.cursor = 'crosshair'
    document.body.style.cursor = 'crosshair'

    // console.log('🎯 进入绘制模式：请在画布上点击并拖拽', this.currentTool)

    // ✅ 2. 定义事件处理器
    const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.evt.button !== 0) return

      const pos = this.stage!.getPointerPosition()!
      const startX = pos.x
      const startY = pos.y

      const previewPath = new Konva.Path({
        id: shape.id,
        x: startX,
        y: startY,
        data: shape.attrs.d || '',
        fill: shape.attrs.fill || 'lightblue',
        stroke: shape.attrs.stroke || 'blue',
        strokeWidth: shape.attrs.strokeWidth || 2,
        // 保持笔画粗细在缩放过程中不变
        strokeScaleEnabled: false,
        opacity: 0.7,
        dash: [6, 4],
        scaleX: 0.1,
        scaleY: 0.1,
        name: 'preview-path',
      })

      // 设置offset初始值
      ;(previewPath as any).offset = 0

      // 保存原始路径数据
      const pathId = shape.id || previewPath._id.toString()
      this.originalPathData.set(pathId, shape.attrs.d || '')

      this.layer!.add(previewPath)
      this.layer!.draw()

      const handleMouseMove = () => {
        const currentPos = this.stage!.getPointerPosition()!
        const dx = currentPos.x - startX
        const dy = currentPos.y - startY

        const scaleX = Math.abs(dx) < 1 ? 0.1 : dx / 60
        const scaleY = Math.abs(dy) < 1 ? 0.1 : dy / 52

        previewPath.scaleX(scaleX)
        previewPath.scaleY(scaleY)
        this.layer!.draw()
      }

      const handleMouseUp = () => {
        // const finalScaleX = previewPath.scaleX()
        // const finalScaleY = previewPath.scaleY()

        previewPath
          .dash([])
          .opacity(1)
          .draggable(true)
          // 再次确保最终图形笔画不随缩放改变
          .strokeScaleEnabled(false)
          .name('shape') // ✅ 使用shape名称，让Canvas统一处理选择
          .off('mousedown mousemove mouseup')

        this.bindEvents(previewPath)
        this.transformer?.nodes([previewPath])
        this.selectedShape = previewPath // ✅ 创建后自动设为选中

        this.layer!.draw()
        // 通知选中变化
        this.emitSelectionChange()
        // ✅ 清理当前拖拽事件
        this.stage!.off('mousedown', handleMouseDown)
        this.stage!.off('mousemove', handleMouseMove)
        this.stage!.off('mouseup', handleMouseUp)

        // ✅ 重置状态
        this.stage!.container().style.cursor = 'default'
        document.body.style.cursor = 'default'
        this.currentTool = 'select'
      }

      this.stage!.on('mousemove', handleMouseMove)
      this.stage!.on('mouseup', handleMouseUp)
    }

    // ✅ 3. 绑定 mousedown —— 但先解绑防止重复
    this.stage.off('mousedown', handleMouseDown)
    this.stage.on('mousedown', handleMouseDown)
  }

  private static bindEvents(path: Konva.Path) {
    path.off('dragstart dragmove transform')

    // 开始拖拽时，若未被选中，则通知 Canvas 进行选择并附加 Transformer
    path.on('dragstart', () => {
      if (!this.transformer) return
      const nodes = this.transformer.nodes()
      const alreadySelected = nodes.includes(path)
      if (!alreadySelected) {
        const evt = new CustomEvent('external-select', { detail: { nodeId: path.id() } })
        document.dispatchEvent(evt)
      }
    })

    path.on('dragmove', () => {
      // console.log(`📍 ${path.id()} 移动到:`, path.x().toFixed(2), path.y().toFixed(2))
      this.emitDataChange()
    })

    path.on('transform', () => {
      // console.log(`🔄 ${path.id()} 变换:`, {
      //   rotation: path.rotation().toFixed(2),
      //   scaleX: path.scaleX().toFixed(2),
      //   scaleY: path.scaleY().toFixed(2),
      // })
      path.getLayer()?.batchDraw()
      this.emitDataChange()
    })
  }

  // ✅ 新增：对外暴露当前选中图形的数据
  static getSelectedData(): PathData | null {
    if (!this.selectedShape) return null

    const shape = this.selectedShape
    const scaleX = shape.scaleX()
    const scaleY = shape.scaleY()

    // 根据原始 path 尺寸（宽60，高52）计算实际宽高
    return {
      id: shape.id() || shape._id.toString(), // 防止无id
      x: shape.x(),
      y: shape.y(),
      width: 60 * Math.abs(scaleX),
      height: 52 * Math.abs(scaleY),
      rotation: shape.rotation(),
      scaleX: scaleX,
      scaleY: scaleY,
      offset: (shape as any).offset || 0, // 获取offset属性，默认为0

      // Konva 的 fill/stroke 可能为 string 或 CanvasGradient
      fill: (shape.fill() as unknown as string | CanvasGradient) || '',
      stroke: (shape.stroke() as unknown as string | CanvasGradient) || '',
      strokeWidth: shape.strokeWidth(),
      opacity: shape.opacity(),
      data: shape.data(), // 返回 SVG path d 属性
    }
  }
  static updateSelectedData(updates: Partial<PathData>): boolean {
    if (!this.selectedShape) {
      // console.warn('❌ 没有选中任何图形，无法更新')
      return false
    }

    const shape = this.selectedShape

    // 执行更新（只更新传入的字段）
    if (updates.x !== undefined) shape.x(updates.x)
    if (updates.y !== undefined) shape.y(updates.y)
    if (updates.rotation !== undefined) shape.rotation(updates.rotation)
    if (updates.fill !== undefined) shape.fill(updates.fill)
    if (updates.stroke !== undefined) shape.stroke(updates.stroke)
    if (updates.strokeWidth !== undefined) shape.strokeWidth(updates.strokeWidth)
    if (updates.opacity !== undefined) shape.opacity(updates.opacity)

    // 特别注意：width / height 是通过 scaleX/scaleY 控制的
    // 原始 path 宽60 高52，所以我们要反推 scale
    if (updates.width !== undefined && typeof updates.width === 'number') {
      const originalWidth = 60
      const currentScaleX = shape.scaleX()
      const newScaleX = (currentScaleX < 0 ? -1 : 1) * (updates.width / originalWidth)
      shape.scaleX(newScaleX)
    }
    if (updates.height !== undefined && typeof updates.height === 'number') {
      const originalHeight = 52
      const currentScaleY = shape.scaleY()
      const newScaleY = (currentScaleY < 0 ? -1 : 1) * (updates.height / originalHeight)
      shape.scaleY(newScaleY)
    }

    // 如果更新了 data（SVG路径），支持动态修改形状
    if (updates.data !== undefined) {
      shape.data(updates.data)
    }

    // 处理offset属性
    if (updates.offset !== undefined) {
      const newOffset = updates.offset
      const oldOffset = (shape as any).offset || 0

      // 更新offset值
      ;(shape as any).offset = newOffset

      // 如果offset发生变化，重新计算路径
      if (newOffset !== oldOffset) {
        this.applyPathOffset(shape, newOffset)
      }
    }

    // 注意：现在不再维护偏移路径预览，因为我们直接创建新的实体图形
    // 如果用户想要基于当前图形再次生成偏移，需要重新调用偏移功能

    // 触发重绘
    shape.getLayer()?.batchDraw()

    // console.log('✅ 图形已更新:', updates)
    this.emitDataChange()
    return true
  }

  /**
   * 应用路径偏移 - 创建偏移预览图形，保留原图形
   * @param shape 原始图形
   * @param offset 偏移量
   * @param isPreview 是否为预览模式（默认true）
   * @returns 新创建的图形实例（仅在非预览模式下）
   */
  private static applyPathOffset(
    shape: Konva.Path,
    offset: number,
    isPreview: boolean = true
  ): Konva.Path | undefined {
    try {
      const pathId = shape.id() || shape._id.toString()
      const originalPath = this.originalPathData.get(pathId)

      if (!originalPath) {
        console.warn('未找到原始路径数据，无法应用偏移')
        return
      }

      // 移除旧的偏移路径
      this.removeOffsetPath(pathId)

      // 获取原始图形的描边宽度
      const strokeWidth = shape.strokeWidth() || 0

      // 计算偏移路径数据
      let offsetPathData = PathOffsetUtils.offsetPath(originalPath, offset, strokeWidth)

      console.log(
        `🔍 偏移计算: offset=${offset}, strokeWidth=${strokeWidth}, 预览模式=${isPreview}, 原始路径=${originalPath.slice(
          0,
          50
        )}...`
      )

      if (offset === 0) {
        // 偏移为0时，移除预览图形并恢复原图形
        console.log('🗑️ 偏移为0，移除预览图形并恢复原图形')

        // 检查当前是否是偏移图形
        const currentOriginalShapeId = (shape as any).originalShapeId
        if (currentOriginalShapeId) {
          // 当前是偏移图形，需要删除它并恢复原图形
          const realOriginalShape = this.layer?.findOne(`#${currentOriginalShapeId}`)
          if (realOriginalShape && realOriginalShape instanceof Konva.Path) {
            // 恢复原图形状态
            realOriginalShape.draggable(true)
            realOriginalShape.listening(true)
            realOriginalShape.name('shape')

            // 恢复原始填充色
            const originalFill = (realOriginalShape as any).originalFill
            if (originalFill !== undefined) {
              realOriginalShape.fill(originalFill)
            }

            // 确保原图形在正确的层级
            realOriginalShape.moveToTop()

            // 选中原图形
            this.transformer?.nodes([realOriginalShape])
            this.selectedShape = realOriginalShape

            // 删除偏移图形
            shape.destroy()
            this.removeOffsetPath(currentOriginalShapeId)

            // 触发事件
            this.emitSelectionChange()
          }
        }
        return undefined
      }

      if (isPreview) {
        // 预览模式：创建可编辑的偏移图形，原图形变为显示状态
        console.log('👁️ 创建可编辑的偏移图形')

        let actualOriginalShape = shape
        let actualOriginalPath = originalPath
        let actualOriginalPathId = pathId

        // 检查当前图形是否已经是偏移图形
        const currentOriginalShapeId = (shape as any).originalShapeId
        if (currentOriginalShapeId) {
          // 如果当前选中的是偏移图形，需要找到真正的原图形
          console.log('🔍 当前选中的是偏移图形，寻找真正的原图形')

          const realOriginalShape = this.layer?.findOne(`#${currentOriginalShapeId}`)
          if (realOriginalShape && realOriginalShape instanceof Konva.Path) {
            actualOriginalShape = realOriginalShape
            actualOriginalPathId = currentOriginalShapeId
            actualOriginalPath =
              this.originalPathData.get(actualOriginalPathId) || actualOriginalPath

            // 删除当前的偏移图形
            shape.destroy()
            this.removeOffsetPath(currentOriginalShapeId)

            console.log('🗑️ 删除旧的偏移图形，基于原图形重新创建')
          }
        }

        // 重新计算基于真正原图形的偏移路径
        if (actualOriginalPath !== offsetPathData) {
          const strokeWidth = actualOriginalShape.strokeWidth() || 0
          offsetPathData = PathOffsetUtils.offsetPath(actualOriginalPath, offset, strokeWidth)
        }

        // 1. 保存原图形的原始填充色并设置为透明
        let originalFill = actualOriginalShape.fill()
        if (actualOriginalShape.name() !== 'original-shape') {
          // 保存原始填充色
          ;(actualOriginalShape as any).originalFill = originalFill

          // 将原图形设置为不可选择状态
          actualOriginalShape.draggable(false)
          actualOriginalShape.listening(false)
          actualOriginalShape.fill('transparent') // 设置填充为透明，只保留边框
          actualOriginalShape.name('original-shape') // 标记为原图形
        } else {
          // 如果已经是原图形状态，从保存的数据中获取原始填充
          originalFill = (actualOriginalShape as any).originalFill || originalFill
        }

        // 确保原图形在最上层显示
        actualOriginalShape.moveToTop()

        // 2. 创建可编辑的偏移图形
        // 计算原图形的高度值（基于缩放后的实际高度）
        const originalHeight = 52 * Math.abs(actualOriginalShape.scaleY())
        // 判断原图形是否是圆形
        const isCircle = PathOffsetUtils.isCirclePath(actualOriginalPath)

        const offsetShape = new Konva.Path({
          id: `${actualOriginalPathId}_offset_${Date.now()}`,
          x: actualOriginalShape.x(),
          y: actualOriginalShape.y() + (isCircle ? originalHeight : 0), // Y坐标加上原图形的高度值
          data: offsetPathData,
          fill: originalFill, // 继承原图形的原始填充色
          stroke: actualOriginalShape.stroke(), // 继承原图形的描边
          strokeWidth: actualOriginalShape.strokeWidth(), // 继承原图形的描边宽度
          opacity: actualOriginalShape.opacity(), // 使用原图形的透明度
          scaleX: actualOriginalShape.scaleX(),
          scaleY: actualOriginalShape.scaleY(),
          rotation: actualOriginalShape.rotation(),
          name: 'shape', // 正常图形名称，可被选择
          draggable: true, // 可拖拽
          listening: true, // 可响应鼠标事件
        })

        // 设置偏移属性
        ;(offsetShape as any).offset = offset
        ;(offsetShape as any).originalShapeId = actualOriginalPathId

        // 为偏移图形绑定事件
        this.bindEvents(offsetShape)

        // 添加到图层
        this.layer!.add(offsetShape)

        // 确保原图形始终在偏移图形之上
        actualOriginalShape.moveToTop()

        // 4. 选中新的偏移图形
        this.transformer?.nodes([offsetShape])
        this.selectedShape = offsetShape

        // 保存偏移图形引用
        this.offsetPaths.set(actualOriginalPathId, offsetShape)

        // 保存偏移图形的原始路径数据
        const offsetShapeId = offsetShape.id() || offsetShape._id.toString()
        this.originalPathData.set(offsetShapeId, actualOriginalPath)

        console.log(`✅ 创建可编辑偏移图形: offset=${offset}, 基于真正的原图形`)

        // 触发选择变化事件
        this.emitSelectionChange()

        return undefined
      } else {
        // 非预览模式：创建实体图形
        console.log('🆕 创建新的偏移实体图形')

        const newShape = new Konva.Path({
          id: `${pathId}_offset_${Date.now()}`,
          x: shape.x(),
          y: shape.y(),
          data: offsetPathData,
          fill: shape.fill(),
          stroke: shape.stroke(),
          strokeWidth: shape.strokeWidth(),
          opacity: shape.opacity(),
          scaleX: shape.scaleX(),
          scaleY: shape.scaleY(),
          rotation: shape.rotation(),
          name: 'shape',
          draggable: true,
          listening: true,
        })

        // 为新图形绑定事件
        this.bindEvents(newShape)

        // 保存新图形的原始路径数据
        const newPathId = newShape.id() || newShape._id.toString()
        this.originalPathData.set(newPathId, originalPath)

        // 设置新图形的offset属性
        ;(newShape as any).offset = offset

        // 添加到图层
        this.layer!.add(newShape)

        console.log(`✅ 创建偏移实体图形: offset=${offset}, 新图形ID=${newPathId}`)

        return newShape
      }
    } catch (error) {
      console.error('应用路径偏移失败:', error)
      return undefined
    }
  }

  /**
   * 移除偏移路径（现在主要用于清理，因为我们创建实体图形而不是预览）
   */
  private static removeOffsetPath(pathId: string) {
    const existingOffsetPath = this.offsetPaths.get(pathId)
    if (existingOffsetPath) {
      existingOffsetPath.destroy()
      this.offsetPaths.delete(pathId)
      console.log(`🗑️ 移除旧的偏移路径: ${pathId}_offset`)
    }
  }

  /**
   * 设置选中的图形（供Canvas调用）
   */
  static setSelectedShape(shape: Konva.Path | null) {
    this.selectedShape = shape

    // 如果选中了图形且没有保存原始路径数据，保存当前路径作为原始路径
    if (shape) {
      const pathId = shape.id() || shape._id.toString()
      if (!this.originalPathData.has(pathId)) {
        const currentPath = shape.data()
        if (currentPath) {
          this.originalPathData.set(pathId, currentPath)
          console.log(`📁 保存原始路径数据: ${pathId}`)
        }
      }

      // 确保offset属性存在
      if ((shape as any).offset === undefined) {
        ;(shape as any).offset = 0
      }
      // 注意：现在不再自动恢复偏移路径预览，因为我们直接创建实体图形
    }

    this.emitSelectionChange()
  }

  /**
   * 提交偏移：将偏移图形转换为新的原图形
   */
  static commitOffset(): boolean {
    if (!this.selectedShape) {
      console.warn('❌ 没有选中图形，无法提交偏移')
      return false
    }

    // 当前选中的应该是偏移图形
    const originalShapeId = (this.selectedShape as any).originalShapeId

    if (!originalShapeId) {
      console.warn('❌ 当前选中的不是偏移图形，无法提交')
      return false
    }

    try {
      // 查找原图形
      const originalShape = this.layer?.findOne(`#${originalShapeId}`)

      if (originalShape) {
        // 删除原图形
        originalShape.destroy()

        // 清理原图形的数据
        this.originalPathData.delete(originalShapeId)
      }

      // 将当前偏移图形转换为新的原图形
      const currentOffsetShape = this.selectedShape

      // 清理偏移相关的属性，使其成为正常的原图形
      ;(currentOffsetShape as any).originalShapeId = undefined
      ;(currentOffsetShape as any).offset = 0

      // 保存新的原图形的路径数据供未来偏移使用
      const newShapeId = currentOffsetShape.id() || currentOffsetShape._id.toString()
      const currentPathData = currentOffsetShape.data()
      this.originalPathData.set(newShapeId, currentPathData)

      // 清理偏移引用
      this.offsetPaths.delete(originalShapeId)

      // 触发重绘和事件
      this.layer?.batchDraw()
      this.emitDataChange()

      console.log(`✅ 偏移已提交: 偏移图形已转换为新的原图形`)
      return true
    } catch (error) {
      console.error('提交偏移失败:', error)
      return false
    }
  }

  /**
   * 撤销偏移：删除偏移图形，恢复原图形
   */
  static cancelOffset(): boolean {
    if (!this.selectedShape) {
      console.warn('❌ 没有选中图形，无法撤销偏移')
      return false
    }

    // 当前选中的应该是偏移图形
    const offsetShapeId = this.selectedShape.id() || this.selectedShape._id.toString()
    const originalShapeId = (this.selectedShape as any).originalShapeId

    if (!originalShapeId) {
      console.warn('❌ 当前选中的不是偏移图形，无法撤销')
      return false
    }

    try {
      // 查找原图形
      const originalShape = this.layer?.findOne(`#${originalShapeId}`)

      if (originalShape) {
        // 恢复原图形的正常状态
        originalShape.draggable(true)
        originalShape.listening(true)
        originalShape.name('shape') // 恢复正常名称

        // 恢复原始填充色
        const originalFill = (originalShape as any).originalFill
        if (originalFill !== undefined) {
          ;(originalShape as Konva.Path).fill(originalFill)
        }

        // 确保原图形在正确的层级
        originalShape.moveToTop()

        // 选中原图形
        this.transformer?.nodes([originalShape])

        // 删除偏移图形
        this.selectedShape.destroy()

        // 更新选中的图形引用
        this.selectedShape = originalShape as Konva.Path
      } else {
        // 如果找不到原图形，直接删除偏移图形
        this.selectedShape.destroy()
        this.selectedShape = null as any
      }

      // 清理偏移图形的数据
      this.originalPathData.delete(offsetShapeId)
      this.offsetPaths.delete(originalShapeId)

      // 触发重绘和事件
      this.layer?.batchDraw()
      this.emitSelectionChange()

      console.log(`✅ 偏移已撤销: 删除偏移图形，恢复原图形`)
      return true
    } catch (error) {
      console.error('撤销偏移失败:', error)
      return false
    }
  }

  /**
   * 检查是否有偏移预览
   */
  static hasOffsetPreview(): boolean {
    if (!this.selectedShape) return false

    // 检查当前选中的图形是否是偏移图形
    const originalShapeId = (this.selectedShape as any).originalShapeId
    return !!originalShapeId
  }

  /**
   * 获取当前偏移值
   */
  static getCurrentOffset(): number {
    if (!this.selectedShape) return 0

    // 如果当前选中的是偏移图形，直接返回其offset属性
    return (this.selectedShape as any).offset || 0
  }

  /**
   * 清理图形相关的所有数据（在图形删除时调用）
   */
  static cleanupShape(pathId: string) {
    // 移除原始路径数据
    this.originalPathData.delete(pathId)

    // 移除偏移路径
    this.removeOffsetPath(pathId)

    console.log(`🧹 清理图形数据: ${pathId}`)
  }
}

export default Path
