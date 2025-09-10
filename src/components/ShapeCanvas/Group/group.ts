// Group.ts

import Konva from 'konva'

// import { allElements } from '@/store/shapesState'
// ✅ 直接从你的组件管理文件导入实例
import { componentManager } from '../ShapeComponent/shapeComponent'

import { activeTool, penMode } from '@/store'

// ✅ 如果你用的是 default export，就用这句：
// import componentManager from '../ShapeComponent/shapeComponent';

export default class Group {
  private stage: Konva.Stage
  private layer: Konva.Layer
  private transformer: Konva.Transformer

  private isSelecting = false
  private selectionRect: Konva.Rect | null = null
  private selectionStart: { x: number; y: number } | null = null
  private currentTool: string | null = null
  private toolChangeHandler: ((e: CustomEvent<{ tool: string | null }>) => void) | null = null

  constructor(stage: Konva.Stage, layer: Konva.Layer, transformer: Konva.Transformer) {
    this.stage = stage
    this.layer = layer
    this.transformer = transformer

    this.initEvents()
    this.initComponentEvents() // 初始化组件拖拽事件

    // 监听工具切换，记录当前工具
    this.toolChangeHandler = (e: CustomEvent<{ tool: string | null }>) => {
      this.currentTool = e.detail?.tool ?? null
      // 切到手形时，如有框选进行中则立即取消
      if (this.currentTool === 'hand') {
        this.cancelSelection()
      }
    }
    document.addEventListener('tool-changed', this.toolChangeHandler as EventListener)
  }

  private initEvents() {
    this.stage.on('mousedown', e => {
      if (e.target !== this.stage) return

      // 手形工具下禁用矩形框选
      if (this.currentTool === 'hand' || activeTool.value === 'hand') return

      const pos = this.stage.getPointerPosition()
      if (!pos) return

      // 当前工具为 pen 且处于创建模式时禁止启动矩形框选
      // 编辑模式下允许框选
      if (activeTool.value === 'pen' && penMode.value === 'create') return

      this.startSelection(pos)
    })

    this.stage.on('mousemove', () => {
      // 手形工具下禁用矩形框选
      if (this.currentTool === 'hand' || activeTool.value === 'hand') return
      if (!this.isSelecting) return

      const pos = this.stage.getPointerPosition()
      const scale = this.stage.scaleX()
      const x = (pos.x - this.stage.x()) / scale
      const y = (pos.y - this.stage.y()) / scale

      if (!pos || !this.selectionRect || !this.selectionStart) return

      this.selectionRect.x(Math.min(this.selectionStart.x, x))
      this.selectionRect.y(Math.min(this.selectionStart.y, y))
      this.selectionRect.width(Math.abs(x - this.selectionStart.x))
      this.selectionRect.height(Math.abs(y - this.selectionStart.y))

      this.layer.batchDraw()
    })

    this.stage.on('mouseup', () => {
      if (this.isSelecting) {
        this.endSelection()
      }
    })

    this.stage.on('mouseleave', () => {
      if (this.isSelecting) {
        this.cancelSelection()
      }
    })
  }

  // 新增：监听组件拖拽事件（Alt + 拖拽生成实例）
  // Group.ts（仅替换 initComponentEvents 方法）

  private initComponentEvents() {
    let previewInstance: Konva.Group | null = null // 预览用的 ghost 实例
    let isDraggingWithAlt = false

    this.layer.on('dragstart', e => {
      const target = e.target as Konva.Group

      // 只对主组件生效
      if (!target.getAttr('isComponentSource')) return

      const handleMouseMove = (e2: MouseEvent) => {
        if (e2.altKey) {
          // 阻止原始拖拽
          target.stopDrag()

          if (!isDraggingWithAlt) {
            isDraggingWithAlt = true

            // 创建预览 ghost 实例
            const componentId = target.getAttr('componentId')
            previewInstance = this.createPreviewInstance(componentId, target)

            if (previewInstance) {
              this.layer.add(previewInstance)
              this.layer.draw()
            }
          }

          // 跟随鼠标移动预览
          const pos = this.stage.getPointerPosition()
          if (pos && previewInstance) {
            previewInstance.x(pos.x)
            previewInstance.y(pos.y)
            this.layer.batchDraw()
          }
        } else {
          // 如果 Alt 松开了，取消预览
          if (previewInstance) {
            previewInstance.destroy()
            previewInstance = null
            isDraggingWithAlt = false
            this.layer.batchDraw()
          }
        }
      }

      const handleMouseUp = () => {
        // 清理事件监听
        window.removeEventListener('mousemove', handleMouseMove)
        window.removeEventListener('mouseup', handleMouseUp)

        // 如果是 Alt 拖拽，才创建真实实例
        if (isDraggingWithAlt && previewInstance) {
          const pos = this.stage.getPointerPosition()
          if (pos) {
            const componentId = target.getAttr('componentId')
            const realInstance = componentManager.createInstance(componentId, pos.x, pos.y)
            if (realInstance) {
              this.layer.add(realInstance)
              // 派发事件通知 Canvas 更新图层
              document.dispatchEvent(new CustomEvent('undatelayer'))
            }
          }
        }

        // 销毁预览
        if (previewInstance) {
          previewInstance.destroy()
          previewInstance = null
        }

        isDraggingWithAlt = false
        this.layer.draw()
      }

      window.addEventListener('mousemove', handleMouseMove)
      window.addEventListener('mouseup', handleMouseUp)
    })
  }

  /**
   * 创建预览用的 ghost 实例（半透明）
   */
  private createPreviewInstance(componentId: string, sourceGroup: Konva.Group): Konva.Group | null {
    const template = componentManager.getTemplate(componentId)
    if (!template) return null

    const ghost = template.clone({
      x: sourceGroup.x(), // 初始位置跟随鼠标
      y: sourceGroup.y(),
      draggable: false,
      listening: true,
      opacity: 0.6, // 半透明
      shadowEnabled: false,
      strokeScaleEnabled: false,
      // 不显示 badge
      children: (children: Konva.Node[]) => {
        return children.filter((child: Konva.Node) => {
          const isBadge = child instanceof Konva.Text && child.text() === '🔧'
          return !isBadge
        })
      },
    })

    // 也可以加个虚线边框表示是预览
    const border = new Konva.Rect({
      x: 0,
      y: 0,
      width: ghost.width(),
      height: ghost.height(),
      stroke: '#009688',
      strokeWidth: 2,
      dash: [6, 4],
      listening: false,
    })
    ghost.add(border)
    ghost.moveToTop()

    return ghost
  }

  private startSelection(pos: { x: number; y: number }) {
    if (this.isSelecting) return
    this.isSelecting = true
    // this.selectionStart = pos
    const scale = this.stage.scaleX()
    pos.x = (pos.x - this.stage.x()) / scale
    pos.y = (pos.y - this.stage.y()) / scale
    // const pos1 = this.stage.getPointerPosition()
    this.selectionStart = pos
    this.selectionRect = new Konva.Rect({
      x: pos.x,
      y: pos.y,
      width: 0,
      height: 0,
      fill: 'rgba(90, 180, 255, 0.1)',
      stroke: '#5CA4FF',
      strokeWidth: 2,
      dash: [8, 6],
      listening: false,
      id: 'selection-rectangle',
    })

    this.layer.add(this.selectionRect)
    this.layer.batchDraw()
  }

  private endSelection() {
    if (!this.selectionRect) return
    const rect = this.selectionRect.getClientRect()
    const nodesToSelect: Konva.Node[] = []

    // 使用主绘制层的真实子节点，过滤掉系统/覆盖节点
    const realNodes = (this.layer.getChildren?.() || (this.layer as any).children || []).filter(
      (child: Konva.Node) => {
        const id = typeof (child as any).id === 'function' ? (child as any).id() : ''
        if (id === 'selection-rectangle' || id === 'hit-rect' || id === 'transformer') return false
        if ((child as any).getAttr && (child as any).getAttr('penOverlay') === true) return false
        if ((child as any).getAttr && (child as any).getAttr('penEditingHidden') === true)
          return false
        return true
      }
    )

    realNodes.forEach((shape: Konva.Node) => {
      if (shape.getAttr('locked') === true) {
        return
      }
      const shapeRect = shape.getClientRect()
      if (Konva.Util.haveIntersection(rect, shapeRect)) {
        nodesToSelect.push(shape)
      }
    })
    console.log('endSelection nodesToSelect:', nodesToSelect)

    this.transformer.nodes(nodesToSelect)
    this.cleanup()
  }

  private cancelSelection() {
    this.cleanup()
  }

  private cleanup() {
    if (this.selectionRect) {
      this.selectionRect.destroy()
      this.selectionRect = null
    }
    this.isSelecting = false
    this.selectionStart = null
    this.layer.batchDraw()
  }
  /**
   * 将选中的节点组合成 Group
   */
  public groupSelected(nodes: Konva.Node[]): Konva.Group | null {
    console.log('🚀 [组合开始] 准备组合节点:', nodes.length)
    console.log(
      '  📋 输入节点详情:',
      nodes.map(node => ({
        id: node.id(),
        className: node.getClassName(),
        position: { x: node.x(), y: node.y() },
        locked: node.getAttr('locked'),
      }))
    )

    const validShapes = nodes.filter((node): node is Konva.Node => {
      const isValid = node instanceof Konva.Node && node.getAttr('locked') !== true
      console.log(`  📝 节点 ${node.id()} 有效性检查:`, {
        isKonvaNode: node instanceof Konva.Node,
        isLocked: node.getAttr('locked'),
        isValid,
      })
      return isValid
    })

    if (validShapes.length < 2) {
      console.warn('⚠️ [组合失败] 至少需要两个未锁定的元素才能组合')
      console.log('  当前有效节点数量:', validShapes.length)
      return null
    }

    console.log('✅ [组合检验通过] 有效节点数量:', validShapes.length)

    let minX = Infinity,
      minY = Infinity
    let maxX = -Infinity,
      maxY = -Infinity

    console.log('📐 [边界计算] 开始计算组的边界框...')
    validShapes.forEach((shape, index) => {
      const rect = shape.getClientRect()
      const scale = this.stage.scaleX()

      // console.log(`  节点 ${index} (${shape.id()}) 边界:`, {
      //   x: (rect.x- this.stage.x())/scale,
      //   y: (rect.y- this.stage.y())/scale,
      //   width: (rect.x- this.stage.x())/scale-rect.attrs.x,
      //   height: (rect.y- this.stage.y())/scale-rect.attrs.y,
      //   right: rect.x + rect.width,
      //   bottom: rect.y + rect.height,
      // })
      const x = (rect.x - this.stage.x()) / scale
      const y = (rect.y - this.stage.y()) / scale
      const width = x - rect.x
      const height = y - rect.y
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x + rect.width / scale)
      maxY = Math.max(maxY, y + rect.height / scale)
      // minX = Math.min(minX, rect.x)
      // minY = Math.min(minY, rect.y)
      // maxX = Math.max(maxX, rect.x + rect.width)
      // maxY = Math.max(maxY, rect.y + rect.height)
      console.log(x, y, width, height, minX, minY, maxX, maxY)
    })
    //     const scale = this.stage.scaleX();
    const groupWidth = maxX - minX
    const groupHeight = maxY - minY

    console.log('📊 [边界结果] 组的最终边界:', {
      left: minX,
      top: minY,
      right: maxX,
      bottom: maxY,
      width: groupWidth,
      height: groupHeight,
    })

    const groupId = `group-${Date.now()}`
    const group = new Konva.Group({
      x: minX,
      y: minY,
      draggable: true,
      name: 'group-item',
      id: groupId, // ✅ 每个 group 都有唯一 id
    })

    console.log('🆕 [创建组] 新组属性:', {
      id: groupId,
      x: minX,
      y: minY,
      draggable: true,
      name: 'group-item',
    })

    console.log('🔄 [坐标转换] 开始将子节点添加到组中...')

    validShapes.forEach((shape, index) => {
      const relativeX = shape.x() - minX
      const relativeY = shape.y() - minY

      console.log(`  处理子节点 ${index} (${shape.id()}):`, {
        原始坐标: { x: shape.x(), y: shape.y() },
        相对坐标: { x: relativeX, y: relativeY },
        转换计算: `${shape.x()} - ${minX} = ${relativeX}, ${shape.y()} - ${minY} = ${relativeY}`,
      })

      shape.remove()
      shape.x(relativeX)
      shape.y(relativeY)

      group.add(shape as Konva.Shape)

      console.log(`  ✅ 节点 ${shape.id()} 已添加到组中`)
    })

    const hitRect = new Konva.Rect({
      x: 0,
      y: 0,
      width: groupWidth,
      height: groupHeight,
      fill: 'black',
      opacity: 0,
      listening: true,
      locked: false,
      id: 'hit-rect',
    })

    group.add(hitRect)
    console.log('🎯 [碰撞检测] 已添加 hit-rect:', {
      width: groupWidth,
      height: groupHeight,
      opacity: 0,
      purpose: '用于处理组的点击事件',
    })

    // ✅ 新增：点击 Group 触发 external-select 事件
    group.on('click tap', e => {
      console.log('👆 [组点击事件] 组被点击:', {
        groupId: group.id(),
        target: e.target.getClassName(),
        targetId: e.target.id(),
      })

      // 防止事件冒泡（比如被 stage 的 selection 干扰）
      e.cancelBubble = true

      // 确保是点击 Group 本身或 hitRect
      if (e.target === group || e.target === hitRect) {
        const selectedNodes = this.transformer.nodes()
        const isSelected = selectedNodes.includes(group)

        console.log('  选中状态检查:', {
          当前选中节点数: selectedNodes.length,
          组是否已选中: isSelected,
        })

        // 如果还没被选中，就触发外部选中事件
        if (!isSelected) {
          console.log('  🔔 触发外部选中事件')
          const evt = new CustomEvent('external-select', {
            detail: { nodeId: group.id() },
          })
          document.dispatchEvent(evt)
        }
      }
    })

    // ✅ 保持原有的 transformer 选中逻辑
    group.on('click tap', e => {
      if (e.target === group || e.target === hitRect) {
        // 新增：派发全局事件，通知外部“组被选中”
        document.dispatchEvent(
          new CustomEvent('group-selected', {
            detail: { groupId: group.id() },
          })
        )
        this.transformer.nodes([group])
        this.layer.draw()
        console.log('  ✅ 组已被transformer选中')
      }
    })

    console.log('🎛️ [事件绑定] 为组设置交互事件完成')

    this.layer.add(group)
    this.transformer.nodes([group])
    this.layer.draw()

    console.log('🎉 [组合成功] 组已创建并添加到画布:', {
      groupId: groupId,
      childrenCount: validShapes.length,
      bounds: { x: minX, y: minY, width: groupWidth, height: groupHeight },
    })

    return group
  }
  /**
   * 解组
   */
  public ungroup(nodes: Konva.Node[]): boolean {
    console.log('🔓 [解组开始] 准备解组节点:', nodes.length)

    if (nodes.length !== 1) {
      console.warn('⚠️ [解组失败] 请先选中一个组合')
      console.log('  当前选中节点数量:', nodes.length)
      return false
    }

    const group = nodes[0]
    if (!group || !(group instanceof Konva.Group)) {
      console.error('❌ [解组失败] 传入的不是 Konva.Group 实例')
      console.log('  节点类型:', group?.getClassName())
      console.log('  是否为Group:', group instanceof Konva.Group)
      return false
    }

    if (!group.hasName('group-item')) {
      console.warn('⚠️ [解组失败] 该组不支持解组（缺少 name="group-item"）')
      console.log('  组的names:', group.name())
      return false
    }

    console.log('✅ [解组检验通过] 开始解组:', {
      groupId: group.id(),
      groupName: group.name(),
      position: { x: group.x(), y: group.y() },
    })

    const children = [...group.getChildren()]
    console.log('📦 [获取子节点] 组中共有子节点:', children.length)

    const realChildren = children.filter(child => {
      const isHitRect = child instanceof Konva.Rect && child.getAttr('id') === 'hit-rect'
      console.log(`  子节点 ${child.id()} 检查:`, {
        className: child.getClassName(),
        id: child.id(),
        isHitRect: isHitRect,
        keepNode: !isHitRect,
      })
      return !isHitRect
    })

    console.log('🎨 [过滤结果] 真实图形节点数量:', realChildren.length)

    console.log('🌍 [坐标还原] 开始将子节点转换回全局坐标...')

    realChildren.forEach((child, index) => {
      const globalX = child.x() + group.x()
      const globalY = child.y() + group.y()

      console.log(`  处理子节点 ${index} (${child.id()}):`, {
        组内坐标: { x: child.x(), y: child.y() },
        组坐标: { x: group.x(), y: group.y() },
        全局坐标: { x: globalX, y: globalY },
        计算过程: `${child.x()} + ${group.x()} = ${globalX}, ${child.y()} + ${group.y()} = ${globalY}`,
      })

      child.remove()
      child.x(globalX)
      child.y(globalY)
      child.draggable(true)
      child.listening(true)
      this.layer.add(child)

      console.log(`  ✅ 节点 ${child.id()} 已恢复到图层`)
    })

    console.log('🗑️ [清理组] 销毁原组对象:', group.id())
    group.destroy()

    this.transformer.nodes(realChildren)
    this.layer.draw()

    console.log('🎉 [解组成功] 释放节点数量:', realChildren.length)
    console.log(
      '  已选中的节点:',
      realChildren.map(child => child.id())
    )
    return true
  }
  public combineLayer(combine: string) {
    const nodes = this.transformer.nodes()
    if (nodes.length !== 2) {
      alert('请选择两个元素进行混合')
      return
    }

    // 1. 计算两个原图形的共同包围盒（决定混合结果的尺寸和位置）
    let minX = Infinity,
      minY = Infinity
    let maxX = -Infinity,
      maxY = -Infinity
    nodes.forEach(shape => {
      const rect = shape.getClientRect()
      minX = Math.min(minX, rect.x)
      minY = Math.min(minY, rect.y)
      maxX = Math.max(maxX, rect.x + rect.width)
      maxY = Math.max(maxY, rect.y + rect.height)
    })
    const width = maxX - minX // 原图形组合后的宽度
    const height = maxY - minY // 原图形组合后的高度

    // 2. 创建离屏 Canvas，尺寸与原图形包围盒一致
    const offscreen = document.createElement('canvas')
    offscreen.width = width
    offscreen.height = height
    const offCtx = offscreen.getContext('2d')
    if (!offCtx) {
      alert('浏览器不支持 Canvas 2D 上下文，无法混合')
      return
    }

    try {
      // 3. 清空离屏画布，并平移坐标系到包围盒相对位置
      offCtx.clearRect(0, 0, width, height)
      // 平移到包围盒左上角，让图形绘制在正确位置
      offCtx.translate(-minX, -minY)

      const sourceNode = nodes[0]
      const targetNode = nodes[1]

      // 4. 绘制目标图层（第一个图形）
      this.drawShapeToCanvas(targetNode, offCtx)
      // 5. 设置混合模式，绘制源图层（第二个图形）
      offCtx.globalCompositeOperation = combine as GlobalCompositeOperation
      this.drawShapeToCanvas(sourceNode, offCtx)

      // 6. 每次都新建 Konva.Image，不复用旧的，实现多次触发生成新图形
      const compositeImage = new Konva.Image({
        x: minX, // 与原图形包围盒位置对齐
        y: minY,
        width: width, // 尺寸和原图形包围盒一致
        height: height,
        image: offscreen,
        draggable: true,
        name: 'composite-result',
      })
      this.layer.add(compositeImage)

      this.layer.draw()
    } catch (error) {
      console.error('混合图层失败:', error)
      alert('混合过程中出现错误，请重试')
    } finally {
      offscreen.remove()
    }
  }

  // 保持 drawShapeToCanvas 方法不变（负责绘制单个图形到 Canvas）
  private drawShapeToCanvas(shape: Konva.Node, ctx: CanvasRenderingContext2D) {
    ctx.save()
    // 应用图形自身的位置、旋转、缩放变换
    ctx.translate(shape.x(), shape.y())
    ctx.rotate((shape.rotation() * Math.PI) / 180)
    ctx.scale(shape.scaleX(), shape.scaleY())

    if (shape instanceof Konva.Image) {
      const img = shape.image()
      if (img) {
        ctx.drawImage(img, 0, 0, shape.width(), shape.height())
      }
    } else if (shape instanceof Konva.Circle) {
      ctx.beginPath()
      ctx.arc(0, 0, shape.radius(), 0, Math.PI * 2)
      ctx.fillStyle = shape.fill() || 'transparent'
      ctx.globalAlpha = shape.opacity() || 1
      ctx.fill()
      if (shape.stroke()) {
        ctx.strokeStyle = shape.stroke()!
        ctx.lineWidth = shape.strokeWidth()!
        ctx.stroke()
      }
    } else if (shape instanceof Konva.Rect) {
      ctx.beginPath()
      ctx.rect(-shape.width() / 2, -shape.height() / 2, shape.width(), shape.height())
      ctx.fillStyle = shape.fill() || 'transparent'
      ctx.globalAlpha = shape.opacity() || 1
      ctx.fill()
      if (shape.stroke()) {
        ctx.strokeStyle = shape.stroke()!
        ctx.lineWidth = shape.strokeWidth()!
        ctx.stroke()
      }
    } else if (shape instanceof Konva.Path) {
      const path = new Path2D(shape.data())
      ctx.fillStyle = shape.fill() || 'transparent'
      ctx.globalAlpha = shape.opacity() || 1
      ctx.fill(path)
      if (shape.stroke()) {
        ctx.strokeStyle = shape.stroke()!
        ctx.lineWidth = shape.strokeWidth()!
        ctx.stroke(path)
      }
    } else if (shape instanceof Konva.Star) {
      const points = this.getStarPoints(
        0,
        0,
        shape.outerRadius(),
        shape.innerRadius(),
        shape.numPoints()
      )
      ctx.beginPath()
      ctx.moveTo(points[0].x, points[0].y)
      points.slice(1).forEach(point => ctx.lineTo(point.x, point.y))
      ctx.closePath()
      ctx.fillStyle = shape.fill() || 'transparent'
      ctx.globalAlpha = shape.opacity() || 1
      ctx.fill()
      if (shape.stroke()) {
        ctx.strokeStyle = shape.stroke()!
        ctx.lineWidth = shape.strokeWidth()!
        ctx.stroke()
      }
    }

    ctx.restore()
  }

  // 计算星形顶点坐标（复用原有逻辑）
  private getStarPoints(
    cx: number,
    cy: number,
    outerRadius: number,
    innerRadius: number,
    numPoints: number
  ) {
    const points: { x: number; y: number }[] = []
    const angleStep = Math.PI / numPoints
    for (let i = 0; i < 2 * numPoints; i++) {
      const radius = i % 2 === 0 ? outerRadius : innerRadius
      const angle = i * angleStep
      points.push({
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
      })
    }
    return points
  }

  /**
   * 将当前选中的 Group 转为 Component（主组件）
   */
  public makeComponent() {
    const nodes = this.transformer.nodes()
    if (nodes.length !== 1) {
      alert('请选中一个 Group 来创建组件')
      return
    }

    const group = nodes[0]
    if (!(group instanceof Konva.Group)) {
      alert('只能将 Group 转为组件')
      return
    }

    // ✅ 直接使用导入的 componentManager
    componentManager.createComponent(group)
    this.layer.draw()
  }

  public destroy() {
    this.stage.off('mousedown')
    this.stage.off('mousemove')
    this.stage.off('mouseup')
    this.stage.off('mouseleave')
    this.layer.off('dragstart')
    this.cleanup()
  }
}
