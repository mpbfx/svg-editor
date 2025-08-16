import { ShapeObject, BooleanResult } from '@/types'

import { AdvancedBooleanUtils } from '@/utils/boolean-ops/advancedBooleanUtils'
import { StableBooleanUtils } from '@/utils/boolean-ops/stableBooleanUtils'
import { UniversalBooleanUtils } from '@/utils/boolean-ops/universalBooleanUtils'

/**
 * 布尔运算组对外暴露的标准化接口
 * 用于与其他组（UI/UX、状态管理、撤销重做等）进行集成
 */
export interface BooleanOpsInterface {
  // 核心布尔运算功能
  performBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): Promise<BooleanResult>

  // 🌟 新增：通用布尔运算 - 支持任意图形
  performUniversalBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): Promise<BooleanResult>

  // 🌟 新增：稳定布尔运算 - 带容错机制
  performStableBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor',
    options?: {
      maxRetries?: number,
      toleranceLevel?: 'strict' | 'normal' | 'loose',
      fallbackStrategy?: 'approximate' | 'simplified' | 'abort'
    }
  ): Promise<BooleanResult>

  // 🌟 新增：批量布尔运算
  performBatchBooleanOperation(
    shapes: ShapeObject[],
    opType: 'union' | 'intersect' | 'subtract' | 'xor',
    strategy?: 'sequential' | 'hierarchical' | 'optimized'
  ): Promise<BooleanResult[]>

  // 🌟 新增：验证图形是否支持布尔运算
  canPerformBooleanOnShapes(shape1: ShapeObject, shape2: ShapeObject): boolean

  // 🌟 新增：获取支持的图形类型
  getSupportedShapeTypes(): string[]

  // 状态管理接口
  getSelectedShapes(): ShapeObject[]
  setSelectedShapes(shapes: ShapeObject[]): void
  clearSelection(): void

  // 撤销重做接口
  createSnapshot(): string
  restoreSnapshot(snapshot: string): boolean

  // UI状态接口
  getBooleanOpsState(): BooleanOpsState
  setBooleanOpsState(state: Partial<BooleanOpsState>): void

  // 事件通知接口
  onSelectionChange(callback: (shapes: ShapeObject[]) => void): void
  onBooleanOperationComplete(callback: (result: BooleanResult) => void): void
  onStateChange(callback: (state: BooleanOpsState) => void): void
}

/**
 * 布尔运算组的状态接口
 */
export interface BooleanOpsState {
  selectedShapes: ShapeObject[]
  canPerformBoolean: boolean
  lastOperation: {
    type: 'union' | 'intersect' | 'subtract' | 'xor' | null
    result: BooleanResult | null
    timestamp: number
  }
  isProcessing: boolean
}

/**
 * 布尔运算组实现类
 */
export class BooleanOpsManager implements BooleanOpsInterface {
  private selectedShapes: ShapeObject[] = []
  private state: BooleanOpsState = {
    selectedShapes: [],
    canPerformBoolean: false,
    lastOperation: {
      type: null,
      result: null,
      timestamp: 0,
    },
    isProcessing: false,
  }

  private selectionCallbacks: Array<(shapes: ShapeObject[]) => void> = []
  private operationCallbacks: Array<(result: BooleanResult) => void> = []
  private stateCallbacks: Array<(state: BooleanOpsState) => void> = []

  // 🌟 新增：通用布尔运算 - 支持任意图形
  async performUniversalBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): Promise<BooleanResult> {
    console.log('🌟 调用通用布尔运算')
    return await UniversalBooleanUtils.performUniversalBooleanOperation(shape1, shape2, opType)
  }

  // 🌟 新增：稳定布尔运算 - 带容错机制
  async performStableBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor',
    options?: {
      maxRetries?: number,
      toleranceLevel?: 'strict' | 'normal' | 'loose',
      fallbackStrategy?: 'approximate' | 'simplified' | 'abort'
    }
  ): Promise<BooleanResult> {
    console.log('🔒 调用稳定布尔运算')
    return await StableBooleanUtils.performStableBooleanOperation(shape1, shape2, opType, options)
  }

  // 🌟 新增：批量布尔运算
  async performBatchBooleanOperation(
    shapes: ShapeObject[],
    opType: 'union' | 'intersect' | 'subtract' | 'xor',
    strategy?: 'sequential' | 'hierarchical' | 'optimized'
  ): Promise<BooleanResult[]> {
    console.log('📦 调用批量布尔运算')
    return await AdvancedBooleanUtils.performBatchBooleanOperation(shapes, opType, strategy)
  }

  // 🌟 新增：验证图形是否支持布尔运算
  canPerformBooleanOnShapes(shape1: ShapeObject, shape2: ShapeObject): boolean {
    return UniversalBooleanUtils.canPerformBooleanOperation(shape1, shape2)
  }

  // 🌟 新增：获取支持的图形类型
  getSupportedShapeTypes(): string[] {
    return UniversalBooleanUtils.getSupportedShapeTypes()
  }

  async performBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): Promise<BooleanResult> {
    this.state.isProcessing = true
    this.notifyStateChange()

    try {
      // 这里会调用实际的布尔运算库
      const result = await this.executeBooleanOperation(shape1, shape2, opType)

      this.state.lastOperation = {
        type: opType,
        result,
        timestamp: Date.now(),
      }

      this.notifyOperationComplete(result)
      return result
    } catch (error) {
      const errorResult: BooleanResult = {
        success: false,
        pathData: '',
        error: error instanceof Error ? error.message : '未知错误',
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
      return errorResult
    } finally {
      this.state.isProcessing = false
      this.notifyStateChange()
    }
  }

  // 状态管理接口
  getSelectedShapes(): ShapeObject[] {
    return [...this.selectedShapes]
  }

  setSelectedShapes(shapes: ShapeObject[]): void {
    this.selectedShapes = [...shapes]
    this.state.selectedShapes = [...shapes]
    this.state.canPerformBoolean = shapes.length === 2
    this.notifySelectionChange()
    this.notifyStateChange()
  }

  clearSelection(): void {
    this.selectedShapes = []
    this.state.selectedShapes = []
    this.state.canPerformBoolean = false
    this.notifySelectionChange()
    this.notifyStateChange()
  }

  // 撤销重做接口
  createSnapshot(): string {
    return JSON.stringify({
      selectedShapes: this.selectedShapes,
      state: this.state,
    })
  }

  restoreSnapshot(snapshot: string): boolean {
    try {
      const data = JSON.parse(snapshot)
      this.selectedShapes = data.selectedShapes || []
      this.state = { ...this.state, ...data.state }
      this.notifySelectionChange()
      this.notifyStateChange()
      return true
    } catch (error) {
      console.error('恢复快照失败:', error)
      return false
    }
  }

  // UI状态接口
  getBooleanOpsState(): BooleanOpsState {
    return { ...this.state }
  }

  setBooleanOpsState(newState: Partial<BooleanOpsState>): void {
    this.state = { ...this.state, ...newState }
    this.notifyStateChange()
  }

  // 事件通知接口
  onSelectionChange(callback: (shapes: ShapeObject[]) => void): void {
    this.selectionCallbacks.push(callback)
  }

  onBooleanOperationComplete(callback: (result: BooleanResult) => void): void {
    this.operationCallbacks.push(callback)
  }

  onStateChange(callback: (state: BooleanOpsState) => void): void {
    this.stateCallbacks.push(callback)
  }

  // 私有方法
  private async executeBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): Promise<BooleanResult> {
    try {
      // 使用简化的布尔运算实现
      const result = this.performSimpleBoolean(shape1, shape2, opType)

      if (!result) {
        return {
          success: false,
          pathData: '',
          error: '布尔运算结果为空',
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
        }
      }

      return {
        success: true,
        pathData: result.pathData,
        resultShape: {
          id: `result-${Date.now()}`,
          type: 'path',
          pathData: result.pathData,
          x: result.x,
          y: result.y,
          width: result.width,
          height: result.height,
          selected: false,
        },
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
    } catch (error) {
      console.error('布尔运算执行失败:', error)
      return {
        success: false,
        pathData: '',
        error: error instanceof Error ? error.message : '布尔运算执行失败',
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
    }
  }

  private async loadClipperLib() {
    try {
      // 尝试动态导入 clipper-lib
      const module = await import('clipper-lib')
      return module.default || module
    } catch (error) {
      console.error('无法加载 clipper-lib:', error)
      throw new Error('布尔运算库加载失败')
    }
  }

  private shapeToSvgPath(shape: ShapeObject): string {
    switch (shape.type) {
      case 'rect':
        const width = shape.width || 0
        const height = shape.height || 0
        return `M ${shape.x} ${shape.y} L ${shape.x + width} ${shape.y} L ${shape.x + width} ${
          shape.y + height
        } L ${shape.x} ${shape.y + height} Z`
      case 'circle':
        // 将圆形转换为多边形路径（近似）
        const centerX = shape.x
        const centerY = shape.y
        const radius = shape.radius || 0
        const segments = 32
        const points = []

        for (let i = 0; i <= segments; i++) {
          const angle = (i / segments) * 2 * Math.PI
          const x = centerX + radius * Math.cos(angle)
          const y = centerY + radius * Math.sin(angle)
          points.push(`${x} ${y}`)
        }

        return `M ${points.join(' L ')} Z`
      default:
        throw new Error(`不支持的图形类型: ${shape.type}`)
    }
  }

  private svgPathToClipperPath(svgPath: string): any[] {
    // 简单的SVG路径解析，转换为Clipper路径
    const commands = svgPath.match(/[MLHVCSQTAZ][^MLHVCSQTAZ]*/g) || []
    const points: any[] = []

    commands.forEach(cmd => {
      const type = cmd[0]
      const coords = cmd
        .slice(1)
        .trim()
        .split(/[\s,]+/)
        .map(Number)
        .filter(n => !isNaN(n))

      if (type === 'M' && coords.length >= 2) {
        points.push({ X: coords[0], Y: coords[1] })
      } else if (type === 'L' && coords.length >= 2) {
        points.push({ X: coords[0], Y: coords[1] })
      }
    })

    return points
  }

  private performClipperBoolean(
    path1: any[],
    path2: any[],
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): any[] {
    // 这里应该调用Clipper库的布尔运算
    // 由于clipper-lib的API可能不同，这里提供一个简化的实现
    const ClipperLib = (window as any).ClipperLib

    if (!ClipperLib) {
      throw new Error('Clipper库未加载')
    }

    const clipper = new ClipperLib.Clipper()
    const solution = new ClipperLib.Paths()

    // 添加路径
    clipper.AddPath(path1, ClipperLib.PolyType.ptSubject, true)
    clipper.AddPath(path2, ClipperLib.PolyType.ptClip, true)

    // 执行布尔运算
    let clipType
    switch (opType) {
      case 'union':
        clipType = ClipperLib.ClipType.ctUnion
        break
      case 'intersect':
        clipType = ClipperLib.ClipType.ctIntersection
        break
      case 'subtract':
        clipType = ClipperLib.ClipType.ctDifference
        break
      case 'xor':
        clipType = ClipperLib.ClipType.ctXor
        break
      default:
        clipType = ClipperLib.ClipType.ctUnion
    }

    clipper.Execute(clipType, solution)
    return solution
  }

  private clipperPathToSvgPath(clipperPaths: any[]): string {
    if (clipperPaths.length === 0) return ''

    const paths: string[] = []

    clipperPaths.forEach(path => {
      if (path.length === 0) return

      const points = path.map((point: any) => `${point.X} ${point.Y}`)
      paths.push(`M ${points.join(' L ')} Z`)
    })

    return paths.join(' ')
  }

  private performSimpleBoolean(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): { pathData: string; x: number; y: number; width: number; height: number } | null {
    // 简化的布尔运算实现
    // 这里我们为矩形和圆形提供基本的布尔运算结果

    if (shape1.type === 'rect' && shape2.type === 'rect') {
      return this.rectRectBoolean(shape1, shape2, opType)
    } else if (shape1.type === 'circle' && shape2.type === 'circle') {
      return this.circleCircleBoolean(shape1, shape2, opType)
    } else if (
      (shape1.type === 'rect' && shape2.type === 'circle') ||
      (shape1.type === 'circle' && shape2.type === 'rect')
    ) {
      return this.rectCircleBoolean(shape1, shape2, opType)
    }

    return null
  }

  private rectRectBoolean(
    rect1: ShapeObject,
    rect2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): { pathData: string; x: number; y: number; width: number; height: number } | null {
    const r1 = {
      x: rect1.x,
      y: rect1.y,
      width: rect1.width || 0,
      height: rect1.height || 0,
    }

    const r2 = {
      x: rect2.x,
      y: rect2.y,
      width: rect2.width || 0,
      height: rect2.height || 0,
    }

    // 计算交集
    const intersectX = Math.max(r1.x, r2.x)
    const intersectY = Math.max(r1.y, r2.y)
    const intersectWidth = Math.min(r1.x + r1.width, r2.x + r2.width) - intersectX
    const intersectHeight = Math.min(r1.y + r1.height, r2.y + r2.height) - intersectY

    switch (opType) {
      case 'union':
        // 并集：包含两个矩形的边界框
        const unionX = Math.min(r1.x, r2.x)
        const unionY = Math.min(r1.y, r2.y)
        const unionWidth = Math.max(r1.x + r1.width, r2.x + r2.width) - unionX
        const unionHeight = Math.max(r1.y + r1.height, r2.y + r2.height) - unionY

        return {
          pathData: `M ${unionX} ${unionY} L ${unionX + unionWidth} ${unionY} L ${
            unionX + unionWidth
          } ${unionY + unionHeight} L ${unionX} ${unionY + unionHeight} Z`,
          x: unionX,
          y: unionY,
          width: unionWidth,
          height: unionHeight,
        }

      case 'intersect':
        // 交集
        if (intersectWidth <= 0 || intersectHeight <= 0) {
          return null // 没有交集
        }

        return {
          pathData: `M ${intersectX} ${intersectY} L ${
            intersectX + intersectWidth
          } ${intersectY} L ${intersectX + intersectWidth} ${
            intersectY + intersectHeight
          } L ${intersectX} ${intersectY + intersectHeight} Z`,
          x: intersectX,
          y: intersectY,
          width: intersectWidth,
          height: intersectHeight,
        }

      case 'subtract':
        // 差集：从第一个矩形中减去第二个矩形
        if (intersectWidth <= 0 || intersectHeight <= 0) {
          // 没有交集，返回第一个矩形
          return {
            pathData: `M ${r1.x} ${r1.y} L ${r1.x + r1.width} ${r1.y} L ${r1.x + r1.width} ${
              r1.y + r1.height
            } L ${r1.x} ${r1.y + r1.height} Z`,
            x: r1.x,
            y: r1.y,
            width: r1.width,
            height: r1.height,
          }
        }

        // 简化的差集：返回第一个矩形的路径，但标记为差集结果
        return {
          pathData: `M ${r1.x} ${r1.y} L ${r1.x + r1.width} ${r1.y} L ${r1.x + r1.width} ${
            r1.y + r1.height
          } L ${r1.x} ${r1.y + r1.height} Z`,
          x: r1.x,
          y: r1.y,
          width: r1.width,
          height: r1.height,
        }

      case 'xor':
        // 异或：并集减去交集
        if (intersectWidth <= 0 || intersectHeight <= 0) {
          // 没有交集，返回并集
          const xorUnionX = Math.min(r1.x, r2.x)
          const xorUnionY = Math.min(r1.y, r2.y)
          const xorUnionWidth = Math.max(r1.x + r1.width, r2.x + r2.width) - xorUnionX
          const xorUnionHeight = Math.max(r1.y + r1.height, r2.y + r2.height) - xorUnionY

          return {
            pathData: `M ${xorUnionX} ${xorUnionY} L ${xorUnionX + xorUnionWidth} ${xorUnionY} L ${
              xorUnionX + xorUnionWidth
            } ${xorUnionY + xorUnionHeight} L ${xorUnionX} ${xorUnionY + xorUnionHeight} Z`,
            x: xorUnionX,
            y: xorUnionY,
            width: xorUnionWidth,
            height: xorUnionHeight,
          }
        }

        // 简化的异或：返回并集
        const xorUnionX2 = Math.min(r1.x, r2.x)
        const xorUnionY2 = Math.min(r1.y, r2.y)
        const xorUnionWidth2 = Math.max(r1.x + r1.width, r2.x + r2.width) - xorUnionX2
        const xorUnionHeight2 = Math.max(r1.y + r1.height, r2.y + r2.height) - xorUnionY2

        return {
          pathData: `M ${xorUnionX2} ${xorUnionY2} L ${
            xorUnionX2 + xorUnionWidth2
          } ${xorUnionY2} L ${xorUnionX2 + xorUnionWidth2} ${
            xorUnionY2 + xorUnionHeight2
          } L ${xorUnionX2} ${xorUnionY2 + xorUnionHeight2} Z`,
          x: xorUnionX2,
          y: xorUnionY2,
          width: xorUnionWidth2,
          height: xorUnionHeight2,
        }
    }

    return null
  }

  private circleCircleBoolean(
    circle1: ShapeObject,
    circle2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): { pathData: string; x: number; y: number; width: number; height: number } | null {
    const c1 = {
      x: circle1.x,
      y: circle1.y,
      radius: circle1.radius || 0,
    }

    const c2 = {
      x: circle2.x,
      y: circle2.y,
      radius: circle2.radius || 0,
    }

    // 计算圆心距离
    const distance = Math.sqrt((c2.x - c1.x) ** 2 + (c2.y - c1.y) ** 2)
    const sumRadius = c1.radius + c2.radius

    switch (opType) {
      case 'union': {
        // 并集：包含两个圆的边界框
        const unionX = Math.min(c1.x - c1.radius, c2.x - c2.radius)
        const unionY = Math.min(c1.y - c1.radius, c2.y - c2.radius)
        const unionWidth = Math.max(c1.x + c1.radius, c2.x + c2.radius) - unionX
        const unionHeight = Math.max(c1.y + c1.radius, c2.y + c2.radius) - unionY

        // 如果两个圆重叠，返回一个更大的圆
        if (distance < sumRadius) {
          const centerX = (c1.x + c2.x) / 2
          const centerY = (c1.y + c2.y) / 2
          const maxRadius = Math.max(c1.radius, c2.radius) + distance / 2

          return {
            pathData: this.createCirclePath(centerX, centerY, maxRadius),
            x: centerX - maxRadius,
            y: centerY - maxRadius,
            width: maxRadius * 2,
            height: maxRadius * 2,
          }
        } else {
          // 如果不重叠，返回两个圆的组合路径
          const path1 = this.createCirclePath(c1.x, c1.y, c1.radius)
          const path2 = this.createCirclePath(c2.x, c2.y, c2.radius)

          return {
            pathData: `${path1} ${path2}`,
            x: unionX,
            y: unionY,
            width: unionWidth,
            height: unionHeight,
          }
        }
      }

      case 'intersect': {
        // 交集
        if (distance >= sumRadius) {
          return null // 没有交集
        }

        // 简化的交集：返回较小的圆
        const smallerRadius = Math.min(c1.radius, c2.radius)
        const centerX =
          distance < Math.abs(c1.radius - c2.radius)
            ? c1.radius > c2.radius
              ? c1.x
              : c2.x
            : (c1.x + c2.x) / 2
        const centerY =
          distance < Math.abs(c1.radius - c2.radius)
            ? c1.radius > c2.radius
              ? c1.y
              : c2.y
            : (c1.y + c2.y) / 2

        return {
          pathData: this.createCirclePath(centerX, centerY, smallerRadius),
          x: centerX - smallerRadius,
          y: centerY - smallerRadius,
          width: smallerRadius * 2,
          height: smallerRadius * 2,
        }
      }

      default:
        // 其他操作返回第一个圆
        return {
          pathData: this.createCirclePath(c1.x, c1.y, c1.radius),
          x: c1.x - c1.radius,
          y: c1.y - c1.radius,
          width: c1.radius * 2,
          height: c1.radius * 2,
        }
    }
  }

  private rectCircleBoolean(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: 'union' | 'intersect' | 'subtract' | 'xor'
  ): { pathData: string; x: number; y: number; width: number; height: number } | null {
    const rect = shape1.type === 'rect' ? shape1 : shape2
    const circle = shape1.type === 'circle' ? shape1 : shape2

    const r = {
      x: rect.x,
      y: rect.y,
      width: rect.width || 0,
      height: rect.height || 0,
    }

    const c = {
      x: circle.x,
      y: circle.y,
      radius: circle.radius || 0,
    }

    switch (opType) {
      case 'union': {
        // 并集：返回矩形和圆的组合路径
        const rectPath = `M ${r.x} ${r.y} L ${r.x + r.width} ${r.y} L ${r.x + r.width} ${
          r.y + r.height
        } L ${r.x} ${r.y + r.height} Z`
        const circlePath = this.createCirclePath(c.x, c.y, c.radius)

        return {
          pathData: `${rectPath} ${circlePath}`,
          x: Math.min(r.x, c.x - c.radius),
          y: Math.min(r.y, c.y - c.radius),
          width: Math.max(r.x + r.width, c.x + c.radius) - Math.min(r.x, c.x - c.radius),
          height: Math.max(r.y + r.height, c.y + c.radius) - Math.min(r.y, c.y - c.radius),
        }
      }

      default:
        // 其他操作返回矩形
        return {
          pathData: `M ${r.x} ${r.y} L ${r.x + r.width} ${r.y} L ${r.x + r.width} ${
            r.y + r.height
          } L ${r.x} ${r.y + r.height} Z`,
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
        }
    }
  }

  private createCirclePath(centerX: number, centerY: number, radius: number): string {
    const segments = 32
    const points = []

    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * 2 * Math.PI
      const x = centerX + radius * Math.cos(angle)
      const y = centerY + radius * Math.sin(angle)
      points.push(`${x} ${y}`)
    }

    return `M ${points.join(' L ')} Z`
  }

  private calculateBoundingBox(pathData: string): {
    x: number
    y: number
    width: number
    height: number
  } {
    // 简单的边界框计算
    const coords = pathData.match(/-?\d+(?:\.\d+)?/g) || []
    const numbers = coords.map(Number)

    if (numbers.length === 0) {
      return { x: 0, y: 0, width: 0, height: 0 }
    }

    const xs = numbers.filter((_, i) => i % 2 === 0)
    const ys = numbers.filter((_, i) => i % 2 === 1)

    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)

    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    }
  }

  private notifySelectionChange(): void {
    this.selectionCallbacks.forEach(callback => callback(this.getSelectedShapes()))
  }

  private notifyOperationComplete(result: BooleanResult): void {
    this.operationCallbacks.forEach(callback => callback(result))
  }

  private notifyStateChange(): void {
    this.stateCallbacks.forEach(callback => callback(this.getBooleanOpsState()))
  }
}

// 创建全局实例
export const booleanOpsManager = new BooleanOpsManager()

/**
 * 与其他组的集成接口
 */
export interface IntegrationInterface {
  // 与UI/UX组的集成
  uiIntegration: {
    getToolbarConfig(): any
    getPanelConfig(): any
  }

  // 与状态管理组的集成
  stateIntegration: {
    getStateKey(): string
    getStateData(): any
    setStateData(data: any): void
  }

  // 与撤销重做组的集成
  historyIntegration: {
    createHistoryEntry(): any
    restoreHistoryEntry(entry: any): boolean
  }
}
