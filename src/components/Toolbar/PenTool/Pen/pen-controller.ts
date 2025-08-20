/**
 * PenController - 钢笔工具交互控制器
 * 负责处理鼠标事件、键盘事件、拖拽逻辑、节点编辑等交互行为
 * 通过 PenContext 接口与 PenTool 主组件协作
 */

// Geometry functions
import { mirrorAround, computeFirstControl, calculateControlPoints } from './pen-geometry'
// Path functions
import { splitCurveSegment, generatePointId } from './pen-path'

import type {
  PenContext,
  PathPoint,
  ControlInfo,
  ModifierKeys,
  HandlesSymmetryMode,
  HoverPreviewPoint,
} from './types'

// =============== 画布事件处理 ===============

/** 处理来自画布的鼠标按下事件 */
export function handleCanvasMouseDown(
  ctx: PenContext,
  _pos: { x: number; y: number },
  evt: MouseEvent
) {
  evt.preventDefault()
  const stagePos = ctx.stage?.getPointerPosition()
  if (!stagePos) return

  // 将舞台坐标转换为图层局部坐标，保证与 pathPoints 同一坐标系
  const pos = ctx.layer
    ? ctx.layer.getAbsoluteTransform().copy().invert().point(stagePos)
    : stagePos

  if (ctx.mode.value === 'create' || ctx.isDrawing.value) {
    handleCreateModeMouseDown(ctx, pos, evt)
  } else {
    handleEditModeMouseDown(ctx, pos, null, evt)
  }
}

/** 处理来自画布的鼠标移动事件 */
export function handleCanvasMouseMove(
  ctx: PenContext,
  _pos: { x: number; y: number },
  evt: MouseEvent
) {
  const stagePos = ctx.stage?.getPointerPosition()
  if (!stagePos) return

  // 转换为图层坐标
  const pos = ctx.layer
    ? ctx.layer.getAbsoluteTransform().copy().invert().point(stagePos)
    : stagePos

  if (ctx.mode.value === 'create' || ctx.isDrawing.value) {
    handleCreateModeMouseMove(ctx, pos)
  } else {
    handleEditModeMouseMove(ctx, pos, evt)
  }

  // 非编辑或正在拖拽/绘制时，清除预览点与悬浮段
  const isEdit = ctx.mode.value === 'edit'
  const notDragging = ctx.dragState.value.mode === 'none'
  const notDrawing = !ctx.isDrawing.value
  const shouldKeepHover = isEdit && notDragging && notDrawing
  if (!shouldKeepHover) {
    ctx.clearPathHover()
  }
}

/** 处理来自画布的鼠标释放事件 */
export function handleCanvasMouseUp(
  ctx: PenContext,
  _pos: { x: number; y: number },
  evt: MouseEvent
) {
  const stagePos = ctx.stage?.getPointerPosition()
  if (!stagePos) return

  // 转换为图层坐标
  const pos = ctx.layer
    ? ctx.layer.getAbsoluteTransform().copy().invert().point(stagePos)
    : stagePos

  if (ctx.mode.value === 'create' || ctx.isDrawing.value) {
    handleCreateModeMouseUp(ctx, pos, evt)
  } else {
    handleEditModeMouseUp(ctx, pos, evt)
  }
}

/** 处理来自画布的右键菜单事件 */
export function handleCanvasContextMenu(
  ctx: PenContext,
  _pos: { x: number; y: number },
  evt: MouseEvent
) {
  if (ctx.isDrawing.value) {
    evt.preventDefault()
    finishPath(ctx)
  }
}

/** 处理来自画布的鼠标离开事件 */
export function handleCanvasMouseLeave(ctx: PenContext) {
  ctx.clearPathHover()
}

// =============== 创建模式事件 ===============

function handleCreateModeMouseDown(
  ctx: PenContext,
  pos: { x: number; y: number },
  _evt: MouseEvent
) {
  const points = ctx.pathPoints.value

  // 命中检测：是否点击现有点
  const clickedPointIndex = findClickedPoint(ctx, pos)

  if (clickedPointIndex !== -1) {
    if (ctx.isDrawing.value) {
      const lastIndex = points.length - 1
      const subStartIndex = getCurrentSubpathStartIndex(points)
      if (clickedPointIndex === lastIndex) {
        // 点击当前点：结束当前子路径（保持创建模式，不移入完成集合）
        ctx.isDrawing.value = false
        if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)
        ctx.clearPathHover()
        ctx.selectedPointIndex.value = null
        if (ctx.subpathBreakPending) ctx.subpathBreakPending.value = true
        ctx.requestDraw()
        ctx.emitPathUpdated()
        return
      }
      const subpathLength = lastIndex - subStartIndex + 1
      if (clickedPointIndex === subStartIndex && subpathLength >= 3) {
        // 点击当前子路径的起点：闭合当前整条路径
        closePath(ctx)
        return
      }
      if (clickedPointIndex > subStartIndex && subpathLength >= 3) {
        // 点击当前子路径中的任意中间点：智能连接到起点并闭合
        closePath(ctx)
        return
      }
      // 其他情况：结束当前子路径
      ctx.isDrawing.value = false
      if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)
      ctx.clearPathHover()
      ctx.selectedPointIndex.value = null
      if (ctx.subpathBreakPending) ctx.subpathBreakPending.value = true
      ctx.requestDraw()
      ctx.emitPathUpdated()
      return
    }
  }

  // 点击空白：
  // 1) 若 ESC 触发了子路径断开，则不开启保存，仅标记被消费
  // 2) 否则如果已有有效路径且未在绘制，则将当前路径保存到完成集合，并清空以开启新路径
  if (!ctx.isDrawing.value) {
    if (ctx.subpathBreakPending?.value) {
      // 消费标记，仅用于下一次点击
      ctx.subpathBreakPending.value = false
      // 不保存到完成集合；保留已存在的 pathPoints（将在下方起点逻辑中自动以 M 开启新子路径）
    } else if (ctx.pathClosed.value || ctx.pathPoints.value.length > 1) {
      // 保存当前路径到已完成路径集合
      if (ctx.pathPoints.value.length > 0) {
        ctx.completedPaths.value = [
          ...ctx.completedPaths.value,
          { points: [...ctx.pathPoints.value], closed: ctx.pathClosed.value },
        ]
      }
      // 清空为新路径
      ctx.pathPoints.value = []
      ctx.pathClosed.value = false
      ctx.selectedPointIndex.value = null
    }
  }

  // 隐藏预览线：拖拽创建把手时不显示到下一点的预览
  if (ctx.shapes?.previewLine) {
    ctx.shapes.previewLine.visible(false)
    ctx.requestDraw()
  }

  // 创建新锚点
  const updatedPoints = ctx.pathPoints.value
  const startingNewSubpath = !ctx.isDrawing.value
  const lastPoint = updatedPoints.length > 0 ? updatedPoints[updatedPoints.length - 1] : null
  const shouldCreateCurve = !!(lastPoint && lastPoint.cp2)

  let newPoint: PathPoint

  if (startingNewSubpath) {
    // 即使已有历史路径点，只要当前不在绘制流程，就以 M 开启新的子路径
    newPoint = {
      x: pos.x,
      y: pos.y,
      type: 'M',
      id: generatePointId(),
    }
  } else if (updatedPoints.length === 0) {
    newPoint = {
      x: pos.x,
      y: pos.y,
      type: 'M',
      id: generatePointId(),
    }
  } else if (shouldCreateCurve) {
    // 曲线点：与预览线控制逻辑一致
    const controlPoints = calculateControlPoints(lastPoint!, pos)

    // 计算入射控制点（初始贴近终点，后续拖拽对称生成）
    let cp1: { x: number; y: number }

    if (controlPoints) {
      // 预览终点控制退化为终点；初始 cp1 贴近终点，避免强弯
      cp1 = { x: pos.x, y: pos.y }
    } else {
      // 无前置控制柄：使用默认控制点
      cp1 = {
        x: pos.x - (pos.x - lastPoint!.x) * 0.33,
        y: pos.y - (pos.y - lastPoint!.y) * 0.33,
      }
    }

    newPoint = {
      x: pos.x,
      y: pos.y,
      type: 'C',
      cp1: cp1,
      id: generatePointId(),
    }
  } else {
    newPoint = {
      x: pos.x,
      y: pos.y,
      type: 'L',
      id: generatePointId(),
    }
  }

  // 设置拖拽状态
  ctx.dragState.value = {
    mode: 'creating_curve',
    isCreatingNewPoint: true,
    startPos: pos,
    currentPos: pos,
  }

  ctx.isDrawing.value = true
  ctx.pathPoints.value = [...updatedPoints, newPoint]

  ctx.updateVisualization()
}

function handleCreateModeMouseMove(ctx: PenContext, pos: { x: number; y: number }) {
  const dragState = ctx.dragState.value

  if (dragState.mode === 'creating_curve' && dragState.isCreatingNewPoint) {
    handleCurveCreation(ctx, pos)
  } else if (ctx.isDrawing.value) {
    updatePreview(ctx, pos)
  }
}

function handleCreateModeMouseUp(ctx: PenContext, pos: { x: number; y: number }, _evt: MouseEvent) {
  const dragState = ctx.dragState.value

  if (dragState.mode === 'creating_curve' && dragState.isCreatingNewPoint) {
    finalizeCurveCreation(ctx, pos)
  }

  // 鼠标释放后，若仍处于绘制流程，则立刻更新预览线（无需等待鼠标移动）
  if (ctx.isDrawing.value) {
    updatePreview(ctx, pos)
  }

  ctx.dragState.value = { mode: 'none' }
  // 拖拽流程结束后再重建段命中，避免拖拽过程反复销毁/创建
  ctx.scheduleRebuildSegmentHitShapes()
}

// =============== 编辑模式事件 ===============

function handleEditModeMouseDown(
  ctx: PenContext,
  pos: { x: number; y: number },
  _target: unknown,
  evt: MouseEvent
) {
  // 检查是否点击在控制点上
  const controlInfo = findClickedControl(ctx, pos)
  if (controlInfo) {
    startControlDrag(ctx, controlInfo, pos)
    return
  }

  // 检查是否点击在路径点上
  const pointIndex = findClickedPoint(ctx, pos)
  if (pointIndex !== -1) {
    selectPoint(ctx, pointIndex, evt.shiftKey)
    startPointDrag(ctx, pointIndex, pos)
    return
  }

  // 若当前存在段中点预览，则优先插入新点
  if (ctx.hoverPreviewPoint.value) {
    addPointAtPosition(ctx, ctx.hoverPreviewPoint.value)
    return
  }

  // 点击在空白处 - 清除选择
  clearSelection(ctx)
}

function handleEditModeMouseMove(ctx: PenContext, pos: { x: number; y: number }, evt?: MouseEvent) {
  const dragState = ctx.dragState.value

  if (dragState.mode === 'point' && dragState.pointIndex !== undefined) {
    updatePointPosition(ctx, dragState.pointIndex, pos)
  } else if (
    dragState.mode === 'control' &&
    dragState.pointIndex !== undefined &&
    dragState.controlType
  ) {
    // 检测修饰键状态
    const modifierKeys: ModifierKeys = {
      shift: evt?.shiftKey || false,
      alt: evt?.altKey || false,
      cmd: evt?.metaKey || evt?.ctrlKey || false,
    }

    const anchorPoint = ctx.pathPoints.value[dragState.pointIndex]
    const pointSymmetryMode = anchorPoint?.handlesSymmetryMode ?? ctx.handlesSymmetryMode.value

    updateControlPosition(
      ctx,
      dragState.pointIndex,
      dragState.controlType,
      pos,
      pointSymmetryMode,
      modifierKeys
    )
  }
}

function handleEditModeMouseUp(ctx: PenContext, _pos: { x: number; y: number }, _evt: MouseEvent) {
  ctx.dragState.value = { mode: 'none' }
  ctx.scheduleRebuildSegmentHitShapes()
}

// =============== 辅助检测函数 ===============

/**
 * 根据图层绝对缩放计算屏幕一致的命中容差（返回图层坐标系下的距离阈值）。
 * 例如：当图层被缩小到 0.5 时，容差翻倍；当放大到 2 时，容差减半。
 */
function getEffectiveClickTolerance(ctx: PenContext): number {
  const base = ctx.CLICK_TOLERANCE
  const layer = ctx.layer
  if (!layer) return base
  const abs = layer.getAbsoluteTransform()
  const origin = abs.point({ x: 0, y: 0 })
  const unitX = abs.point({ x: 1, y: 0 })
  const unitY = abs.point({ x: 0, y: 1 })
  const scaleX = Math.hypot(unitX.x - origin.x, unitX.y - origin.y)
  const scaleY = Math.hypot(unitY.x - origin.x, unitY.y - origin.y)
  const scale = Math.max(scaleX, scaleY) || 1
  return base / scale
}

function findClickedPoint(ctx: PenContext, pos: { x: number; y: number }): number {
  const points = ctx.pathPoints.value
  const tol = getEffectiveClickTolerance(ctx)
  for (let i = 0; i < points.length; i++) {
    const point = points[i]
    const distance = Math.hypot(pos.x - point.x, pos.y - point.y)
    if (distance <= tol) return i
  }
  return -1
}

function findClickedControl(ctx: PenContext, pos: { x: number; y: number }): ControlInfo | null {
  const points = ctx.pathPoints.value
  const tol = getEffectiveClickTolerance(ctx)
  for (let i = 0; i < points.length; i++) {
    const point = points[i]
    if (point.cp1) {
      const distance = Math.hypot(pos.x - point.cp1.x, pos.y - point.cp1.y)
      if (distance <= tol) {
        return { pointIndex: i, controlType: 'cp1' }
      }
    }
    if (point.cp2) {
      const distance = Math.hypot(pos.x - point.cp2.x, pos.y - point.cp2.y)
      if (distance <= tol) {
        return { pointIndex: i, controlType: 'cp2' }
      }
    }
  }
  return null
}

// =============== 曲线创建逻辑 ===============

function handleCurveCreation(ctx: PenContext, pos: { x: number; y: number }) {
  const points = ctx.pathPoints.value
  if (points.length === 0) return

  const lastPointIndex = points.length - 1
  const lastPoint = points[lastPointIndex]
  const dragStart = ctx.dragState.value.startPos
  if (!dragStart) return

  const dx = pos.x - dragStart.x
  const dy = pos.y - dragStart.y

  const dragDistance = Math.hypot(dx, dy)
  if (dragDistance < 5) {
    return
  }

  // 曲线创建逻辑：创建对称的控制柄（钢笔工具按下并拖动时）
  const updatedPoints = [...points]

  // 计算控制柄长度，基于拖拽距离（不限制最大长度）
  const controlLength = Math.max(dragDistance, 1) // 最小长度1px，确保控制柄可见
  const angle = Math.atan2(dy, dx)

  if (lastPoint.type === 'M') {
    // 新子路径的首个点：保留为 M，创建双向对称控制柄（符合标准钢笔工具行为）
    updatedPoints[lastPointIndex] = {
      ...lastPoint,
      cp1: {
        x: lastPoint.x - Math.cos(angle) * controlLength,
        y: lastPoint.y - Math.sin(angle) * controlLength,
      },
      cp2: {
        x: lastPoint.x + Math.cos(angle) * controlLength,
        y: lastPoint.y + Math.sin(angle) * controlLength,
      },
    }
  } else {
    // 普通情况：当前锚点设置为曲线点，并创建两侧对称把手
    updatedPoints[lastPointIndex] = {
      ...lastPoint,
      type: 'C',
      cp1: {
        x: lastPoint.x - Math.cos(angle) * controlLength,
        y: lastPoint.y - Math.sin(angle) * controlLength,
      },
      cp2: {
        x: lastPoint.x + Math.cos(angle) * controlLength,
        y: lastPoint.y + Math.sin(angle) * controlLength,
      },
    }
  }

  ctx.pathPoints.value = updatedPoints
  ctx.updateVisualization()
}

function finalizeCurveCreation(ctx: PenContext, _pos: { x: number; y: number }) {
  ctx.updateVisualization()
}

// =============== 预览线更新 ===============

/** 生成预览线点序列（Konva.Line） */
function createBezierPreviewPoints(
  startPoint: PathPoint,
  endPos: { x: number; y: number }
): number[] {
  const controlPoints = calculateControlPoints(startPoint, endPos)
  if (!controlPoints) {
    return [startPoint.x, startPoint.y, endPos.x, endPos.y]
  }
  return [
    startPoint.x,
    startPoint.y,
    controlPoints.startControl.x,
    controlPoints.startControl.y,
    endPos.x,
    endPos.y, // 预览阶段无 cp1，终点控制退化为终点
    endPos.x,
    endPos.y,
  ]
}

/** 获取当前子路径的起点索引（最后一个 M 的位置） */
function getCurrentSubpathStartIndex(points: PathPoint[]): number {
  if (points.length === 0) return 0
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].type === 'M') return i
  }
  return 0
}

function updatePreview(ctx: PenContext, pos: { x: number; y: number }) {
  const points = ctx.pathPoints.value
  if (points.length === 0 || !ctx.isDrawing.value) {
    if (ctx.shapes?.previewLine) {
      ctx.shapes?.previewLine.visible(false)
      ctx.requestDraw()
    }
    return
  }

  const lastPoint = points[points.length - 1]
  const subStartIndex = getCurrentSubpathStartIndex(points)

  if (ctx.shapes?.previewLine) {
    // 检查是否接近起点
    const tol = getEffectiveClickTolerance(ctx)
    const isClosingHover =
      points.length >= 2 &&
      Math.hypot(pos.x - points[subStartIndex].x, pos.y - points[subStartIndex].y) <= tol * 1.5

    // 智能连接：检查是否接近任何中间点（索引 > 0），如果是则视为要连接到起点
    let shouldConnectToStart = false
    if (points.length >= 3) {
      const lastIndex = points.length - 1 // 排除当前点（最后一个点）
      for (let i = Math.max(subStartIndex + 1, 1); i < lastIndex; i++) {
        const distance = Math.hypot(pos.x - points[i].x, pos.y - points[i].y)
        if (distance <= tol * 1.5) {
          shouldConnectToStart = true
          break
        }
      }
    }

    if (isClosingHover || shouldConnectToStart) {
      // 连接到起点（无论是悬停在起点还是中间点）
      const firstPoint = points[subStartIndex]
      const firstControl = computeFirstControl(lastPoint, firstPoint)
      const endControl = firstPoint.cp1
        ? { x: firstPoint.cp1.x, y: firstPoint.cp1.y }
        : { x: firstPoint.x, y: firstPoint.y }
      const shouldUseBezier = !!(lastPoint.cp2 || firstPoint.cp1)

      if (shouldUseBezier) {
        ctx.shapes?.previewLine.points([
          lastPoint.x,
          lastPoint.y,
          firstControl.x,
          firstControl.y,
          endControl.x,
          endControl.y,
          firstPoint.x,
          firstPoint.y,
        ])
        ctx.shapes?.previewLine.bezier(true)
      } else {
        ctx.shapes?.previewLine.points([lastPoint.x, lastPoint.y, firstPoint.x, firstPoint.y])
        ctx.shapes?.previewLine.bezier(false)
      }

      ctx.shapes?.previewLine.stroke('#94a3b8')
      ctx.shapes?.previewLine.dash([5, 5])
    } else if (lastPoint.cp2) {
      // 使用Konva内置贝塞尔曲线功能
      const previewPoints = createBezierPreviewPoints(lastPoint, pos)
      ctx.shapes?.previewLine.points(previewPoints)
      ctx.shapes?.previewLine.bezier(true) // 启用Konva贝塞尔曲线
      ctx.shapes?.previewLine.stroke('#94a3b8') // 恢复默认颜色
      ctx.shapes?.previewLine.dash([5, 5])
    } else {
      // 直线预览
      ctx.shapes?.previewLine.points([lastPoint.x, lastPoint.y, pos.x, pos.y])
      ctx.shapes?.previewLine.bezier(false) // 使用直线
      ctx.shapes?.previewLine.stroke('#94a3b8') // 恢复默认颜色
      ctx.shapes?.previewLine.dash([5, 5])
    }

    // 仅当数据变化时才触发可见与重绘
    if (!ctx.shapes?.previewLine.visible()) ctx.shapes?.previewLine.visible(true)
    ctx.requestDraw()
  }
}

// =============== 编辑操作 ===============

function selectPoint(ctx: PenContext, index: number, addToSelection: boolean = false) {
  if (addToSelection) {
    // TODO: 实现多选逻辑
  } else {
    ctx.selectedPointIndex.value = index
  }
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

function clearSelection(ctx: PenContext) {
  ctx.selectedPointIndex.value = null
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

function startPointDrag(ctx: PenContext, pointIndex: number, pos: { x: number; y: number }) {
  ctx.dragState.value = {
    mode: 'point',
    pointIndex,
    startPos: pos,
  }
  // 拖拽开始：暂停命中段重建
}

function startControlDrag(
  ctx: PenContext,
  controlInfo: ControlInfo,
  pos: { x: number; y: number }
) {
  ctx.dragState.value = {
    mode: 'control',
    pointIndex: controlInfo.pointIndex,
    controlType: controlInfo.controlType,
    startPos: pos,
  }
  // 拖拽开始：暂停命中段重建
}

function updatePointPosition(ctx: PenContext, pointIndex: number, pos: { x: number; y: number }) {
  const points = ctx.pathPoints.value
  const updatedPoints = [...points]
  const currentPoint = updatedPoints[pointIndex]

  // 计算锚点位移
  const deltaX = pos.x - currentPoint.x
  const deltaY = pos.y - currentPoint.y

  // 更新锚点，同时保持控制柄相对位置
  updatedPoints[pointIndex] = {
    ...currentPoint,
    x: pos.x,
    y: pos.y,
    // 若存在控制柄，同步位移
    cp1: currentPoint.cp1
      ? {
          x: currentPoint.cp1.x + deltaX,
          y: currentPoint.cp1.y + deltaY,
        }
      : currentPoint.cp1,
    cp2: currentPoint.cp2
      ? {
          x: currentPoint.cp2.x + deltaX,
          y: currentPoint.cp2.y + deltaY,
        }
      : currentPoint.cp2,
  }

  ctx.pathPoints.value = updatedPoints
  ctx.updateVisualization()
}

function updateControlPosition(
  ctx: PenContext,
  pointIndex: number,
  controlType: 'cp1' | 'cp2',
  pos: { x: number; y: number },
  symmetryMode: HandlesSymmetryMode = 'full',
  modifierKeys: ModifierKeys = {}
) {
  const points = ctx.pathPoints.value
  const updatedPoints = [...points]
  const anchor = updatedPoints[pointIndex]

  // 被拖拽的控制柄
  const draggedControl = { x: pos.x, y: pos.y }
  const otherControlType = controlType === 'cp1' ? 'cp2' : 'cp1'
  const currentOtherControl = anchor[otherControlType]

  let newOtherControl: { x: number; y: number } | undefined

  // 根据对称模式和修饰键决定对侧控制柄的行为
  if (modifierKeys.alt) {
    // Alt键：完全独立，不更新对侧
    symmetryMode = 'independent'
  }

  switch (symmetryMode) {
    case 'full':
      // 完全对称：角度和长度都镜像
      newOtherControl = mirrorAround(anchor, draggedControl)
      break

    case 'angle':
      // 角度对称，长度不对称：保持当前对侧长度，但角度镜像
      if (currentOtherControl) {
        const currentLength = Math.hypot(
          currentOtherControl.x - anchor.x,
          currentOtherControl.y - anchor.y
        )
        const dragAngle = Math.atan2(draggedControl.y - anchor.y, draggedControl.x - anchor.x)
        const mirrorAngle = dragAngle + Math.PI
        newOtherControl = {
          x: anchor.x + Math.cos(mirrorAngle) * currentLength,
          y: anchor.y + Math.sin(mirrorAngle) * currentLength,
        }
      } else {
        // 如果对侧不存在，回退到完全对称
        newOtherControl = mirrorAround(anchor, draggedControl)
      }
      break

    case 'length':
      // 长度对称，角度不对称：保持当前对侧角度，但长度匹配
      if (currentOtherControl) {
        const dragLength = Math.hypot(draggedControl.x - anchor.x, draggedControl.y - anchor.y)
        const currentAngle = Math.atan2(
          currentOtherControl.y - anchor.y,
          currentOtherControl.x - anchor.x
        )
        newOtherControl = {
          x: anchor.x + Math.cos(currentAngle) * dragLength,
          y: anchor.y + Math.sin(currentAngle) * dragLength,
        }
      } else {
        // 如果对侧不存在，回退到完全对称
        newOtherControl = mirrorAround(anchor, draggedControl)
      }
      break

    case 'independent':
      // 完全独立：不更新对侧控制柄
      newOtherControl = currentOtherControl
      break
  }

  // 应用修饰键的额外约束
  let finalDraggedControl = draggedControl
  if (modifierKeys.shift) {
    // Shift键：锁定到45度角
    const angle = Math.atan2(draggedControl.y - anchor.y, draggedControl.x - anchor.x)
    const length = Math.hypot(draggedControl.x - anchor.x, draggedControl.y - anchor.y)
    const snapAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4)
    finalDraggedControl = {
      x: anchor.x + Math.cos(snapAngle) * length,
      y: anchor.y + Math.sin(snapAngle) * length,
    }
  }

  // 更新点状态
  const nextPointState = {
    ...anchor,
    type: 'C' as const,
    [controlType]: finalDraggedControl,
    [otherControlType]: newOtherControl,
    // 记录当前的对称模式
    handlesSymmetryMode: symmetryMode,
  }

  updatedPoints[pointIndex] = nextPointState
  ctx.pathPoints.value = updatedPoints
  ctx.updateVisualization()
}

/** 在指定位置添加新的点 */
function addPointAtPosition(ctx: PenContext, previewPoint: HoverPreviewPoint) {
  const { pathIndex, segmentIndex, x, y, t } = previewPoint

  if (pathIndex === -1) {
    // 在当前编辑路径中添加点
    const currentPoints = [...ctx.pathPoints.value]
    const isClosingSegment =
      segmentIndex === currentPoints.length - 1 && ctx.pathClosed.value && currentPoints.length > 2
    const { newPoints } = splitCurveSegment(currentPoints, segmentIndex, x, y, t, isClosingSegment)

    ctx.pathPoints.value = newPoints

    // 选中新添加的点
    ctx.selectedPointIndex.value = segmentIndex + 1
  } else {
    // 在已完成路径中添加点
    const completedPaths = [...ctx.completedPaths.value]
    const targetPath = completedPaths[pathIndex]
    const isClosingSegment =
      segmentIndex === targetPath.points.length - 1 &&
      targetPath.closed &&
      targetPath.points.length > 2
    const { newPoints } = splitCurveSegment(
      targetPath.points,
      segmentIndex,
      x,
      y,
      t,
      isClosingSegment
    )

    completedPaths[pathIndex] = {
      ...targetPath,
      points: newPoints,
    }

    ctx.completedPaths.value = completedPaths

    // 进入编辑模式并选中新添加的点
    ctx.mode.value = 'edit'
    ctx.selectedPointIndex.value = segmentIndex + 1

    // 将编辑路径设置为当前编辑状态
    ctx.pathPoints.value = newPoints

    // 从已完成路径中移除（因为现在在编辑）
    completedPaths.splice(pathIndex, 1)
    ctx.completedPaths.value = completedPaths
  }

  // 清除悬浮状态
  ctx.hoverPreviewPoint.value = null
  ctx.hoveredPathIndex.value = null

  // 更新显示
  ctx.updateVisualization()
  ctx.updateHighlightPath()
  ctx.updateHoverHighlightPath()
  ctx.updateHoverPreviewPoint()
}

// =============== 路径操作 ===============

/** 闭合当前路径并移动到已完成集合 */
function closePath(ctx: PenContext) {
  ctx.pathClosed.value = true
  ctx.isDrawing.value = false
  if (ctx.shapes?.previewLine) {
    ctx.shapes.previewLine.visible(false)
  }

  // 彻底清理预览状态
  ctx.clearPathHover()
  ctx.selectedPointIndex.value = null

  // 闭合后移动到已完成集合
  if (ctx.pathPoints.value.length > 0) {
    ctx.completedPaths.value = [
      ...ctx.completedPaths.value,
      { points: [...ctx.pathPoints.value], closed: true },
    ]

    // 触发完成事件
    ctx.emitPathFinished(true)

    // 重置当前路径状态
    ctx.pathPoints.value = []
    ctx.pathClosed.value = false
  }

  ctx.updateVisualization()
}

/** 完成当前路径（不闭合）并移动到已完成集合 */
function finishPath(ctx: PenContext) {
  ctx.isDrawing.value = false
  if (ctx.shapes?.previewLine) {
    ctx.shapes.previewLine.visible(false)
  }

  // 彻底清理预览状态
  ctx.clearPathHover()
  ctx.selectedPointIndex.value = null

  // 完成后移动到已完成集合
  if (ctx.pathPoints.value.length > 0) {
    ctx.completedPaths.value = [
      ...ctx.completedPaths.value,
      { points: [...ctx.pathPoints.value], closed: false },
    ]

    // 触发完成事件
    ctx.emitPathFinished(false)

    // 重置当前路径状态
    ctx.pathPoints.value = []
    ctx.pathClosed.value = false
  }

  ctx.requestDraw()
  ctx.emitPathUpdated()
}

/** 完成编辑模式下的路径（保持当前闭合状态）*/
function finishEditPath(ctx: PenContext) {
  ctx.isDrawing.value = false
  if (ctx.shapes?.previewLine) {
    ctx.shapes.previewLine.visible(false)
  }

  // 彻底清理预览状态
  ctx.clearPathHover()
  ctx.selectedPointIndex.value = null

  // 编辑模式：保持当前的闭合状态
  if (ctx.pathPoints.value.length > 0) {
    const currentClosed = ctx.pathClosed.value

    ctx.completedPaths.value = [
      ...ctx.completedPaths.value,
      { points: [...ctx.pathPoints.value], closed: currentClosed },
    ]

    // 触发完成事件（使用当前闭合状态）
    ctx.emitPathFinished(currentClosed)

    // 重置当前路径状态
    ctx.pathPoints.value = []
    ctx.pathClosed.value = false
  }

  ctx.requestDraw()
  ctx.emitPathUpdated()
}

// =============== 对外接口 ===============

/** 新建路径（保存当前、重置状态、进入创建） */
export function newPath(ctx: PenContext) {
  // 如果当前有路径，先保存到已完成路径中
  if (ctx.pathPoints.value.length > 0) {
    ctx.completedPaths.value = [
      ...ctx.completedPaths.value,
      { points: [...ctx.pathPoints.value], closed: ctx.pathClosed.value },
    ]
  }

  ctx.pathPoints.value = []
  ctx.mode.value = 'create'
  ctx.selectedPointIndex.value = null
  ctx.pathClosed.value = false
  ctx.isDrawing.value = false
  ctx.dragState.value = { mode: 'none' }
  ctx.updateVisualization()
}

/** 切换创建/编辑模式 */
export function toggleMode(ctx: PenContext) {
  const next = ctx.mode.value === 'create' ? 'edit' : 'create'
  if (next === 'edit' && ctx.pathPoints.value.length === 0 && ctx.completedPaths.value.length > 0) {
    // 切到编辑模式时，若当前无路径，自动载入最后一条已完成路径
    loadCompletedPathForEditing(ctx, ctx.completedPaths.value.length - 1)
  }
  ctx.mode.value = next
  ctx.selectedPointIndex.value = null
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

/** 清空所有路径与状态 */
export function clearPath(ctx: PenContext) {
  ctx.pathPoints.value = []
  ctx.completedPaths.value = [] // 清空所有路径包括已完成的
  ctx.selectedPointIndex.value = null
  ctx.updateHighlightPath()
  ctx.updateVisualization()
  ctx.emitPathCleared()
}

/** 将指定已完成路径载入为当前可编辑路径 */
function loadCompletedPathForEditing(ctx: PenContext, pathIndex: number) {
  const items = ctx.completedPaths.value
  if (pathIndex < 0 || pathIndex >= items.length) return
  const picked = items[pathIndex]
  ctx.pathPoints.value = [...picked.points.map((p: PathPoint) => ({ ...p }))]
  // 从完成列表移除，避免重复渲染
  ctx.completedPaths.value = items.filter((_: unknown, i: number) => i !== pathIndex)
  ctx.pathClosed.value = picked.closed
  ctx.selectedPointIndex.value = null
  ctx.isDrawing.value = false
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

/** 删除当前选中节点 */
export function deleteSelectedNode(ctx: PenContext) {
  const selectedIndex = ctx.selectedPointIndex.value
  if (selectedIndex === null) return

  const points = ctx.pathPoints.value
  if (points.length <= 1) {
    clearPath(ctx)
    return
  }

  const updatedPoints = points.filter((_: PathPoint, index: number) => index !== selectedIndex)

  if (selectedIndex === 0 && updatedPoints.length > 0) {
    updatedPoints[0] = { ...updatedPoints[0], type: 'M' }
  }

  ctx.pathPoints.value = updatedPoints
  ctx.selectedPointIndex.value = null
  ctx.updateHighlightPath()
  ctx.updateVisualization()
}

/** 开启/关闭当前路径闭合状态 */
export function closeOpenPath(ctx: PenContext) {
  if (ctx.pathClosed.value) {
    ctx.pathClosed.value = false
  } else {
    ctx.pathClosed.value = true
  }
  ctx.updateVisualization()
}

/** 切换节点类型（直线/曲线） */
export function togglePointType(ctx: PenContext, pointIndex: number) {
  const points = ctx.pathPoints.value
  if (pointIndex < 0 || pointIndex >= points.length) return

  const point = points[pointIndex]
  const updatedPoints = [...points]

  if (point.type === 'L') {
    convertToSmooth(updatedPoints, pointIndex)
  } else if (point.type === 'C') {
    convertToCorner(updatedPoints, pointIndex)
  }

  ctx.pathPoints.value = updatedPoints
  ctx.updateVisualization()
}

/** 将直线节点转换为平滑曲线节点 */
function convertToSmooth(points: PathPoint[], pointIndex: number) {
  const point = points[pointIndex]
  const prevPoint = pointIndex > 0 ? points[pointIndex - 1] : null
  const nextPoint = pointIndex < points.length - 1 ? points[pointIndex + 1] : null

  let cp1: { x: number; y: number } | undefined
  let cp2: { x: number; y: number } | undefined

  if (prevPoint && nextPoint) {
    const dx = nextPoint.x - prevPoint.x
    const dy = nextPoint.y - prevPoint.y
    const length = Math.hypot(dx, dy) * 0.25
    const angle = Math.atan2(dy, dx)

    cp1 = {
      x: point.x - Math.cos(angle) * length,
      y: point.y - Math.sin(angle) * length,
    }
    cp2 = {
      x: point.x + Math.cos(angle) * length,
      y: point.y + Math.sin(angle) * length,
    }
  } else if (prevPoint) {
    const dx = point.x - prevPoint.x
    const dy = point.y - prevPoint.y
    const length = Math.hypot(dx, dy) * 0.33
    const angle = Math.atan2(dy, dx)

    cp1 = {
      x: point.x - Math.cos(angle) * length,
      y: point.y - Math.sin(angle) * length,
    }
    cp2 = {
      x: point.x + Math.cos(angle) * length,
      y: point.y + Math.sin(angle) * length,
    }
  } else if (nextPoint) {
    const dx = nextPoint.x - point.x
    const dy = nextPoint.y - point.y
    const length = Math.hypot(dx, dy) * 0.33
    const angle = Math.atan2(dy, dx)

    cp1 = {
      x: point.x - Math.cos(angle) * length,
      y: point.y - Math.sin(angle) * length,
    }
    cp2 = {
      x: point.x + Math.cos(angle) * length,
      y: point.y + Math.sin(angle) * length,
    }
  }

  points[pointIndex] = {
    ...point,
    type: 'C',
    cp1,
    cp2,
  }
}

/** 将曲线节点转换为直线节点（拐角） */
function convertToCorner(points: PathPoint[], pointIndex: number) {
  const point = points[pointIndex]
  points[pointIndex] = {
    ...point,
    type: 'L',
    cp1: undefined,
    cp2: undefined,
  }
}

// =============== 键盘事件处理 ===============

/** 绑定键盘事件监听器 */
export function bindKeyboardEvents(ctx: PenContext) {
  const handleKeyDown = (e: KeyboardEvent) => handleKeyDown_internal(ctx, e)
  document.addEventListener('keydown', handleKeyDown)

  // 返回清理函数
  return () => {
    document.removeEventListener('keydown', handleKeyDown)
  }
}

/** 处理键盘按下事件 */
function handleKeyDown_internal(ctx: PenContext, e: KeyboardEvent) {
  // 避免在输入框中触发快捷键
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
    return
  }

  switch (e.key) {
    case 'Delete':
    case 'Backspace':
      if (ctx.mode.value === 'edit' && ctx.selectedPointIndex.value !== null) {
        e.preventDefault()
        deleteSelectedNode(ctx)
      }
      break

    case 'Escape':
      // ESC：在创建模式下结束当前子路径，但不将路径移至完成集合；下一次点击自动以 M 开启新子路径
      if (ctx.mode.value === 'create') {
        e.preventDefault()
        if (ctx.isDrawing.value) {
          // 结束当前子路径，不移动到完成集合
          ctx.isDrawing.value = false
          // 隐藏预览线
          if (ctx.shapes?.previewLine) ctx.shapes.previewLine.visible(false)
          // 清理预览/悬浮/选择
          ctx.clearPathHover()
          ctx.selectedPointIndex.value = null
          // 标记下一次点击开始新子路径
          if (ctx.subpathBreakPending) ctx.subpathBreakPending.value = true
          ctx.requestDraw()
          ctx.emitPathUpdated()
        }
      } else if (ctx.mode.value === 'edit') {
        e.preventDefault()
        clearSelection(ctx)
      }
      break

    case 'Enter':
      // Figma风格：在创建过程中按回车，结束当前路径并移交到可选中/变换的形状
      if (ctx.mode.value === 'create' && ctx.pathPoints.value.length > 0) {
        e.preventDefault()
        finishPath(ctx)
      } else if (ctx.mode.value === 'edit') {
        // 编辑模式按回车：完成编辑并切换到移动工具（保持闭合状态）
        e.preventDefault()
        finishEditPath(ctx)
      }
      break

    case 'c':
    case 'C':
      if (e.ctrlKey || e.metaKey) {
        // Ctrl+C: 复制路径数据（TODO: 实现复制功能）
      } else if (ctx.mode.value === 'edit' && ctx.selectedPointIndex.value !== null) {
        // C键: 关闭/打开路径
        e.preventDefault()
        closeOpenPath(ctx)
      }
      break

    case 'n':
    case 'N':
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        newPath(ctx)
      }
      break

    case 'Tab':
      if (ctx.mode.value === 'edit') {
        e.preventDefault()
        selectNextPoint(ctx, e.shiftKey)
      }
      break
  }
}

/** 选择下一个点 */
function selectNextPoint(ctx: PenContext, reverse: boolean = false) {
  const points = ctx.pathPoints.value
  if (points.length === 0) return

  const currentIndex = ctx.selectedPointIndex.value
  let nextIndex: number

  if (currentIndex === null) {
    nextIndex = reverse ? points.length - 1 : 0
  } else {
    if (reverse) {
      nextIndex = currentIndex > 0 ? currentIndex - 1 : points.length - 1
    } else {
      nextIndex = currentIndex < points.length - 1 ? currentIndex + 1 : 0
    }
  }

  selectPoint(ctx, nextIndex)
}
