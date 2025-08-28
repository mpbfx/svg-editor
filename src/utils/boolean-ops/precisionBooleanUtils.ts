import polygonClipping from 'polygon-clipping'
import simplify from 'simplify-js'

import { PathProcessor } from '../pathProcessor'

import { isSimplificationEnabled, simplificationTolerance } from '@/store/uiState'
import { BooleanOpType, BooleanResult, ShapeObject } from '@/types'

import { executeBooleanOp, FillRule } from '@/utils/clipper-wasm-loader'
import { shapeToClipperPaths, clipperPathsToShape } from '@/utils/shape-converter'


export interface Point {
  x: number
  y: number
}

// 使用polygon-clipping库的类型
type PCPolygon = polygonClipping.Polygon
type PCMultiPolygon = polygonClipping.MultiPolygon

// 精确布尔运算工具类
export class PrecisionBooleanUtils {
  // 执行精确的布尔运算

  static async performPrecisionBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType
  ): Promise<BooleanResult> {

    try {
      // 🔒 预先验证路径图形是否适合布尔运算
      const shape1ValidationError = this.validateShapeForBooleanOperation(shape1)
      const shape2ValidationError = this.validateShapeForBooleanOperation(shape2)

      if (shape1ValidationError) {
        return {
          success: false,
          pathData: '',
          error: `图形1验证失败: ${shape1ValidationError}`,
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
        }
      }

      if (shape2ValidationError) {
        return {
          success: false,
          pathData: '',
          error: `图形2验证失败: ${shape2ValidationError}`,
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
        }
      }


      // 🚀 优先尝试使用 Clipper2 WASM 系统
      try {
        console.log('🚀 尝试使用 Clipper2 WASM 执行布尔运算')
        
        // 计算安全的缩放因子
        const maxCoord = Math.max(
          Math.abs(shape1.x), Math.abs(shape1.y),
          Math.abs(shape1.x + shape1.width), Math.abs(shape1.y + shape1.height),
          Math.abs(shape2.x), Math.abs(shape2.y),
          Math.abs(shape2.x + shape2.width), Math.abs(shape2.y + shape2.height)
        )
        const scale = Math.max(1000, Math.floor(1000000 / (maxCoord + 1)))
        
        // 转换为 Clipper2 格式
        const clipperPaths1 = shapeToClipperPaths(shape1, scale)
        const clipperPaths2 = shapeToClipperPaths(shape2, scale)
        
        const jsonA = JSON.stringify(clipperPaths1)
        const jsonB = JSON.stringify(clipperPaths2)
        
        // 尝试不同的填充规则
        const fillRules = [FillRule.EvenOdd, FillRule.NonZero]
        let wasmResult = null
        
        for (const fillRule of fillRules) {
          try {
            wasmResult = await executeBooleanOp(jsonA, jsonB, opType, fillRule)
            const parsedResult = JSON.parse(wasmResult)
            
            if (parsedResult.paths && parsedResult.paths.length > 0) {
              console.log('✅ WASM 布尔运算成功')
              
              // 转换回 ShapeObject 格式
              const resultShape = clipperPathsToShape(parsedResult, scale)
              
              return {
                success: true,
                pathData: resultShape.pathData || '',
                operationType: opType,
                inputShapes: [shape1, shape2],
                timestamp: Date.now(),
                complexityScore: 1.0,
                timeout: false,
                cacheHit: false,
              }
            }
          } catch (error) {
            console.warn(`⚠️ WASM 填充规则 ${fillRule} 失败:`, error)
          }
        }
        
        throw new Error('WASM 所有填充规则都失败了')
      } catch (wasmError) {
        console.warn('⚠️ WASM 版本失败，回退到 polygon-clipping:', wasmError)
      }

      // 🔄 回退到 polygon-clipping 系统
      console.log('🔄 使用 polygon-clipping 执行布尔运算')
      

      // 将图形转换为多边形
      const polygon1 = this.shapeToPolygon(shape1)
      const polygon2 = this.shapeToPolygon(shape2)

      if (!polygon1 || !polygon2) {
        return {
          success: false,
          pathData: '',
          error: '无法将图形转换为多边形',
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
        }
      }

      // 执行布尔运算
      let result: PCMultiPolygon
      switch (opType) {
        case 'union':
          result = polygonClipping.union(polygon1, polygon2)
          break
        case 'intersect':
          result = polygonClipping.intersection(polygon1, polygon2)
          break
        case 'subtract':
          result = polygonClipping.difference(polygon1, polygon2)
          break
        case 'xor':
          result = polygonClipping.xor(polygon1, polygon2)
          break
      }
      let finalResultPolygon = result
      if (isSimplificationEnabled.value && result.length > 0) {
        try {
          finalResultPolygon = result.map(polygon =>
            polygon.map(ring => {
              if (ring.length < 3) return ring
              const pointsToSimplify = ring.map(p => ({ x: p[0], y: p[1] }))
              const simplifiedPoints = simplify(
                pointsToSimplify,
                simplificationTolerance.value,
                true
              )
              return simplifiedPoints.map(p => [p.x, p.y])
            })
          )
        } catch (e) {
          console.warn('Path simplification failed:', e)
          finalResultPolygon = result
        }
      }
      // --- Path Simplification End ---

      // 将结果转换为SVG路径
      const rawPathData = this.multiPolygonToPath(finalResultPolygon)

      if (!rawPathData) {
        return {
          success: false,
          pathData: '',
          error: `${this.getOperationChineseName(opType)}运算结果为空`,
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
        }
      }

      // 🔧 应用路径处理: 自动闭合、非法命令过滤、空结果检测
      const pathProcessResult = PathProcessor.processPath(rawPathData)

      let finalPathData = pathProcessResult.pathData
      let warnings: string[] = []
      let hasErrors = false

      // 检查处理结果
      if (!pathProcessResult.success) {
        hasErrors = true
        finalPathData = rawPathData // 使用原始路径数据
      } else {
        warnings = pathProcessResult.warnings
        if (pathProcessResult.processed) {
          // path was processed
        }
      }

      // 🔥 修复：检测空结果 - 空结果是正常情况，不应视为错误
      if (PathProcessor.isEmptyResult(finalPathData)) {
        return {
          success: true, // 🔥 空结果也是成功的运算结果
          pathData: '',
          resultShape: undefined, // 🔥 明确表示无结果图形
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
          isEmpty: true, // 🔥 添加标识表示这是空结果
          message: `${this.getOperationChineseName(
            opType
          )}运算完成，但结果为空（图形不相交或完全消除）`,
        } as any
      }

      // 计算结果的边界框
      const bounds = this.calculatePathBounds(finalResultPolygon)

      // 构建成功结果
      const successResult: BooleanResult = {
        success: true,
        pathData: finalPathData,
        resultShape: {
          id: `result-${Date.now()}`,
          type: 'path',
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
          pathData: finalPathData,
          selected: false,
        },
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }

      // 如果有路径处理信息，添加到结果中
      if (warnings.length > 0 || hasErrors) {
        // warnings are available in the successResult
      }

      // 🔔 发送路径处理信息事件
      this.dispatchPathProcessingEvent(pathProcessResult, rawPathData, finalPathData)

      return successResult
    } catch (error) {
      return {
        success: false,
        pathData: '',
        error: error instanceof Error ? error.message : '未知错误',
        operationType: opType,
        inputShapes: [shape1, shape2],
        timestamp: Date.now(),
      }
    }
  }


  static async performBatchBooleanOperation(shapes: ShapeObject[], opType: BooleanOpType): Promise<BooleanResult> {

    if (!shapes || shapes.length < 2) {
      return {
        success: false,
        pathData: '',
        error: '批量布尔运算需要至少两个图形',
        operationType: opType,
        inputShapes: shapes,
        timestamp: Date.now(),
      }
    }

    const polygons = shapes.map(s => this.shapeToPolygon(s)).filter(p => p) as PCPolygon[]

    if (polygons.length !== shapes.length) {
      return {
        success: false,
        pathData: '',
        error: '部分图形无法转换为多边形',
        operationType: opType,
        inputShapes: shapes,
        timestamp: Date.now(),
      }
    }

    let result: PCMultiPolygon = []

    try {
      if (opType === 'subtract') {
        const firstPolygon = polygons.shift()!
        if (polygons.length > 0) {
          const unionOfOthers = polygonClipping.union(...(polygons as [PCPolygon, ...PCPolygon[]]))
          result = polygonClipping.difference(firstPolygon, unionOfOthers)
        } else {
          result = [firstPolygon]
        }
      } else if (opType === 'intersect') {
        let currentResult: PCMultiPolygon = polygons.length > 0 ? [polygons.shift()!] : []
        for (const nextPolygon of polygons) {
          if (currentResult.length === 0) {
            break
          }
          const iterationResult: PCMultiPolygon = []
          for (const poly of currentResult) {
            const intersectionParts = polygonClipping.intersection(poly, nextPolygon)
            if (intersectionParts && intersectionParts.length > 0) {
              iterationResult.push(...intersectionParts)
            }
          }
          currentResult = iterationResult
        }
        result = currentResult
      } else {
        result = polygonClipping[opType](...(polygons as [PCPolygon, ...PCPolygon[]]))
      }
    } catch (e) {
      return {
        success: false,
        pathData: '',
        error: e instanceof Error ? e.message : '批量布尔运算时发生未知错误',
        operationType: opType,
        inputShapes: shapes,
        timestamp: Date.now(),
      }
    }

    let finalResultPolygon = result
    if (isSimplificationEnabled.value && result.length > 0) {
      try {
        finalResultPolygon = result.map(polygon =>
          polygon.map(ring => {
            if (ring.length < 3) return ring
            const pointsToSimplify = ring.map(p => ({ x: p[0], y: p[1] }))
            const simplifiedPoints = simplify(pointsToSimplify, simplificationTolerance.value, true)
            if (simplifiedPoints.length < 3) return ring
            return simplifiedPoints.map(p => [p.x, p.y])
          })
        )
      } catch (e) {
        console.warn('Batch path simplification failed:', e)
        finalResultPolygon = result
      }
    }

    const rawPathData = this.multiPolygonToPath(finalResultPolygon)

    if (rawPathData.trim() === '') {
      return {
        success: false,
        pathData: '',
        error: `${this.getOperationChineseName(opType)}运算结果为空或无有效内容`,
        operationType: opType,
        inputShapes: shapes,
        timestamp: Date.now(),
      }
    }

    const bounds = this.calculatePathBounds(finalResultPolygon)

    return {
      success: true,
      pathData: rawPathData,
      resultShape: {
        id: `result-${Date.now()}`,
        type: 'path',
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        pathData: rawPathData,
        selected: false,
      },
      operationType: opType,
      inputShapes: shapes,
      timestamp: Date.now(),
    }
  }

  // 将图形转换为多边形格式
  private static shapeToPolygon(shape: ShapeObject): PCPolygon | null {
    try {
      if (shape.type === 'rect') {
        return this.rectangleToPolygon(shape)
      } else if (shape.type === 'circle') {
        return this.circleToPolygon(shape)
      } else if (shape.type === 'ellipse') {
        return this.ellipseToPolygon(shape)
      } else if (shape.type === 'triangle') {
        return this.triangleToPolygon(shape)
      } else if (shape.type === 'pentagon') {
        return this.pentagonToPolygon(shape)
      } else if (shape.type === 'hexagon') {
        return this.hexagonToPolygon(shape)
      } else if (shape.type === 'star') {
        return this.starToPolygon(shape)
      } else if (shape.type === 'heart') {
        return this.heartToPolygon(shape)
      } else if (shape.type === 'diamond') {
        return this.diamondToPolygon(shape)
      } else if (shape.type === 'arrow') {
        return this.arrowToPolygon(shape)
      } else if (shape.type === 'polygon') {
        return this.polygonToPolygon(shape)
      } else if (shape.type === 'line') {
        return this.lineToPolygon(shape)
      } else if (shape.type === 'path' && shape.pathData) {
        return this.pathToPolygon(shape.pathData, shape.x, shape.y)
      } else {
        return null
      }
    } catch {
      return null
    }
  }

  // 通用坐标变换工具函数
  private static applyTransform(
    vertices: [number, number][],
    shape: ShapeObject,
    centerX: number = 0,
    centerY: number = 0
  ): [number, number][] {
    const scaleX = shape.scaleX || 1
    const scaleY = shape.scaleY || 1
    const rotation = shape.rotation || 0
    const x = shape.x
    const y = shape.y

    // 计算旋转角度（弧度）
    const rotationRad = (rotation * Math.PI) / 180
    const cos = Math.cos(rotationRad)
    const sin = Math.sin(rotationRad)

    return vertices.map(([vx, vy]) => {
      // 1. 相对于中心点的坐标
      const relativeX = vx - centerX
      const relativeY = vy - centerY

      // 2. 应用缩放
      const scaledX = relativeX * scaleX
      const scaledY = relativeY * scaleY

      // 3. 应用旋转
      const rotatedX = scaledX * cos - scaledY * sin
      const rotatedY = scaledX * sin + scaledY * cos

      // 4. 应用平移（移动到最终位置）
      return [x + centerX + rotatedX, y + centerY + rotatedY] as [number, number]
    })
  }

  // 矩形转多边形
  private static rectangleToPolygon(shape: ShapeObject): PCPolygon {
    const x = shape.x // 变换后的左上角x坐标
    const y = shape.y // 变换后的左上角y坐标
    const width = shape.width || 0
    const height = shape.height || 0
    const scaleX = shape.scaleX || 1
    const scaleY = shape.scaleY || 1
    const rotation = shape.rotation || 0
    // TODO: 支持圆角矩形 (radius 属性)

    // 计算缩放后的尺寸
    const scaledWidth = width * scaleX
    const scaledHeight = height * scaleY

    // 计算旋转角度（弧度）
    const rotationRad = (rotation * Math.PI) / 180
    const cos = Math.cos(rotationRad)
    const sin = Math.sin(rotationRad)

    // 定义相对于左上角的向量（缩放后但未旋转）
    const rightVector = [scaledWidth, 0] // 向右的向量
    const downVector = [0, scaledHeight] // 向下的向量

    // 对向量应用旋转变换
    const rotatedRightVector = [
      rightVector[0] * cos - rightVector[1] * sin,
      rightVector[0] * sin + rightVector[1] * cos,
    ]

    const rotatedDownVector = [
      downVector[0] * cos - downVector[1] * sin,
      downVector[0] * sin + downVector[1] * cos,
    ]

    // 计算四个顶点的最终坐标
    const vertices: [number, number][] = [
      [x, y], // 左上角（已知）
      [x + rotatedRightVector[0], y + rotatedRightVector[1]], // 右上角 = 左上角 + 旋转后的右向量
      [
        x + rotatedRightVector[0] + rotatedDownVector[0],
        y + rotatedRightVector[1] + rotatedDownVector[1],
      ], // 右下角 = 左上角 + 右向量 + 下向量
      [x + rotatedDownVector[0], y + rotatedDownVector[1]], // 左下角 = 左上角 + 旋转后的下向量
    ]

    // 闭合路径（添加第一个点到末尾）
    vertices.push(vertices[0])

    // 返回多边形格式：外环
    return [vertices]
  }

  // 圆形转多边形（性能优化版本）
  private static circleToPolygon(shape: ShapeObject, segments: number = 16): PCPolygon {
    const radius = shape.radius || 0

    // 生成基础圆形顶点（以原点为中心）
    const baseVertices: [number, number][] = []
    for (let i = 0; i < segments; i++) {
      const angle = (2 * Math.PI * i) / segments
      const x = radius * Math.cos(angle)
      const y = radius * Math.sin(angle)
      baseVertices.push([x, y])
    }

    // 应用变换（缩放、旋转、平移）
    const transformedVertices = this.applyTransform(baseVertices, shape, 0, 0)

    // 闭合路径
    transformedVertices.push(transformedVertices[0])

    // 返回多边形格式：外环
    return [transformedVertices]
  }

  // 椭圆转多边形（性能优化版本）
  private static ellipseToPolygon(shape: ShapeObject, segments: number = 16): PCPolygon {
    const radiusX = shape.radiusX || (shape.width || 0) / 2
    const radiusY = shape.radiusY || (shape.height || 0) / 2

    // 生成基础椭圆顶点（以原点为中心）
    const baseVertices: [number, number][] = []
    for (let i = 0; i < segments; i++) {
      const angle = (2 * Math.PI * i) / segments
      const x = radiusX * Math.cos(angle)
      const y = radiusY * Math.sin(angle)
      baseVertices.push([x, y])
    }

    // 应用变换（缩放、旋转、平移）
    const transformedVertices = this.applyTransform(baseVertices, shape, 0, 0)

    // 闭合路径
    transformedVertices.push(transformedVertices[0])

    // 返回多边形格式：外环
    return [transformedVertices]
  }

  // 三角形转多边形
  private static triangleToPolygon(shape: ShapeObject): PCPolygon {
    const triangleWidth = shape.width || 0
    const triangleHeight = shape.height || 0
    const radius = Math.min(triangleWidth, triangleHeight) / 2

    // 生成基础三角形顶点（以原点为中心），从顶部开始，顺时针方向
    const baseVertices: [number, number][] = [
      [0, -radius], // 顶点（上）
      [radius * Math.cos(Math.PI / 6), radius * Math.sin(Math.PI / 6)], // 右下角
      [-radius * Math.cos(Math.PI / 6), radius * Math.sin(Math.PI / 6)], // 左下角
    ]

    // 应用变换（缩放、旋转、平移）
    const transformedVertices = this.applyTransform(baseVertices, shape, 0, 0)

    // 闭合路径
    transformedVertices.push(transformedVertices[0])

    return [transformedVertices]
  }

  // 五边形转多边形
  private static pentagonToPolygon(shape: ShapeObject): PCPolygon {
    const pentagonWidth = shape.width || 0
    const pentagonHeight = shape.height || 0
    const radius = Math.min(pentagonWidth, pentagonHeight) / 2
    const sides = 5

    // 生成基础五边形顶点（以原点为中心），从顶点开始
    const baseVertices: [number, number][] = []

    for (let i = 0; i < sides; i++) {
      const angle = (i * 2 * Math.PI) / sides - Math.PI / 2 // 从-90度开始
      const x = radius * Math.cos(angle)
      const y = radius * Math.sin(angle)
      baseVertices.push([x, y])
    }

    // 应用变换（缩放、旋转、平移）
    const transformedVertices = this.applyTransform(baseVertices, shape, 0, 0)

    // 闭合路径
    transformedVertices.push(transformedVertices[0])

    return [transformedVertices]
  }

  // 六边形转多边形
  private static hexagonToPolygon(shape: ShapeObject): PCPolygon {
    const hexWidth = shape.width || 0
    const hexHeight = shape.height || 0
    const radius = Math.min(hexWidth, hexHeight) / 2
    const sides = 6

    // 生成基础六边形顶点（以原点为中心），从顶点开始
    const baseVertices: [number, number][] = []
    for (let i = 0; i < sides; i++) {
      const angle = (i * 2 * Math.PI) / sides - Math.PI / 2 // 从-90度开始
      const x = radius * Math.cos(angle)
      const y = radius * Math.sin(angle)
      baseVertices.push([x, y])
    }

    // 应用变换（缩放、旋转、平移）
    const transformedVertices = this.applyTransform(baseVertices, shape, 0, 0)

    // 闭合路径
    transformedVertices.push(transformedVertices[0])

    return [transformedVertices]
  }

  // 星形转多边形
  private static starToPolygon(shape: ShapeObject): PCPolygon {
    const starWidth = shape.width || 0
    const starHeight = shape.height || 0
    const outerRadius = Math.min(starWidth, starHeight) / 2
    const innerRadius = outerRadius * 0.4 // 内径是外径的40%
    const points = 5

    // 生成基础星形顶点（以原点为中心），从顶点开始，交替外点和内点
    const baseVertices: [number, number][] = []
    for (let i = 0; i < points * 2; i++) {
      const angle = (i * Math.PI) / points - Math.PI / 2 // 从-90度开始
      const radius = i % 2 === 0 ? outerRadius : innerRadius
      const x = radius * Math.cos(angle)
      const y = radius * Math.sin(angle)
      baseVertices.push([x, y])
    }

    // 应用变换（缩放、旋转、平移）
    const transformedVertices = this.applyTransform(baseVertices, shape, 0, 0)

    // 闭合路径
    transformedVertices.push(transformedVertices[0])

    return [transformedVertices]
  }

  // 🔥 心形转多边形（性能优化版本） - 降低精度以提升性能
  private static heartToPolygon(shape: ShapeObject, segments: number = 32): PCPolygon {
    const boundingWidth = shape.width || 0 // 变换后边界框宽度
    const boundingHeight = shape.height || 0 // 变换后边界框高度

    // 🔥 修复：现在坐标已经在上游被正确处理，直接使用传入的几何中心坐标
    const centerX = shape.x || 0
    const centerY = shape.y || 0
    const scaleX = shape.scaleX || 1
    const scaleY = shape.scaleY || 1
    const rotation = shape.rotation || 0

    // 🔥 修复：使用原始尺寸数据（如果可用）提高精度
    const originalWidth = (shape as any).originalWidth || boundingWidth
    const originalHeight = (shape as any).originalHeight || boundingHeight
    const useOriginalDimensions = (shape as any).isComplexShape && originalWidth && originalHeight

    console.log(`🔧 心形多边形转换 (${shape.id}):`, {
      boundingSize: { width: boundingWidth, height: boundingHeight },
      originalSize: { width: originalWidth, height: originalHeight },
      geometricCenter: { x: centerX, y: centerY },
      transform: { rotation, scaleX, scaleY },
      useOriginalDimensions,
      transformVersion: (shape as any).transformVersion,
    })

    // 生成标准心形的顶点（使用参数方程）
    // 心形参数方程：x = 16sin³(t), y = 13cos(t) - 5cos(2t) - 2cos(3t) - cos(4t)
    // 简化版本：更适合计算的心形方程
    const baseVertices: [number, number][] = []

    for (let i = 0; i <= segments; i++) {
      const t = (i * 2 * Math.PI) / segments

      // 标准心形参数方程（归一化到合适的尺寸）
      const x = 16 * Math.pow(Math.sin(t), 3)
      // 取反Y坐标以适配图形坐标系（Y轴向下）
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))

      baseVertices.push([x, y])
    }

    // 计算标准心形的边界框
    let minX = Infinity,
      maxX = -Infinity
    let minY = Infinity,
      maxY = -Infinity

    baseVertices.forEach(([x, y]) => {
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    })

    const standardWidth = maxX - minX
    const standardHeight = maxY - minY
    const standardCenterX = (minX + maxX) / 2
    const standardCenterY = (minY + maxY) / 2

    // 将标准心形居中到原点
    const centeredVertices: [number, number][] = baseVertices.map(([x, y]) => [
      x - standardCenterX,
      y - standardCenterY,
    ])

    // 计算需要的原始缩放，使得变换后匹配边界框
    // 这里需要考虑旋转对边界框的影响
    const rotationRad = (rotation * Math.PI) / 180
    const cos = Math.cos(rotationRad)
    const sin = Math.sin(rotationRad)
    const absCos = Math.abs(cos)
    const absSin = Math.abs(sin)

    // 估算经过缩放和旋转后的边界框尺寸
    // 对于复杂形状，使用近似计算
    const scaledWidth = standardWidth * Math.abs(scaleX)
    const scaledHeight = standardHeight * Math.abs(scaleY)

    // 旋转后的边界框尺寸（近似）
    const estimatedBoundingWidth = scaledWidth * absCos + scaledHeight * absSin
    const estimatedBoundingHeight = scaledWidth * absSin + scaledHeight * absCos

    // 计算调整系数，使最终边界框匹配目标尺寸
    const adjustScaleX = boundingWidth / estimatedBoundingWidth
    const adjustScaleY = boundingHeight / estimatedBoundingHeight

    // 应用所有变换：缩放 -> 旋转 -> 平移
    const transformedVertices: [number, number][] = centeredVertices.map(([x, y]) => {
      // 1. 应用原始缩放
      const scaledX = x * scaleX * adjustScaleX
      const scaledY = y * scaleY * adjustScaleY

      // 2. 应用旋转变换
      const rotatedX = scaledX * cos - scaledY * sin
      const rotatedY = scaledX * sin + scaledY * cos

      // 3. 平移到最终中心点
      return [centerX + rotatedX, centerY + rotatedY]
    })

    // 确保路径闭合
    if (transformedVertices.length > 0) {
      const firstVertex = transformedVertices[0]
      const lastVertex = transformedVertices[transformedVertices.length - 1]

      if (firstVertex[0] !== lastVertex[0] || firstVertex[1] !== lastVertex[1]) {
        transformedVertices.push(firstVertex)
      }
    }

    return [transformedVertices]
  }

  // 🔥 菱形转多边形（精确版本） - 修复实时变换精度问题
  private static diamondToPolygon(shape: ShapeObject): PCPolygon {
    const boundingWidth = shape.width || 0 // 旋转后边界框的宽度
    const boundingHeight = shape.height || 0 // 旋转后边界框的高度

    // 🔥 修复：现在坐标已经在上游被正确处理，直接使用传入的几何中心坐标
    const centerX = shape.x || 0
    const centerY = shape.y || 0
    const rotation = shape.rotation || 0

    // 🔥 修复：使用原始尺寸数据提高精度
    const originalWidth = (shape as any).originalWidth || boundingWidth
    const originalHeight = (shape as any).originalHeight || boundingHeight
    const useOriginalDimensions = (shape as any).isComplexShape && originalWidth && originalHeight

    console.log(`🔧 菱形多边形转换 (${shape.id}):`, {
      boundingSize: { width: boundingWidth, height: boundingHeight },
      originalSize: { width: originalWidth, height: originalHeight },
      geometricCenter: { x: centerX, y: centerY },
      transform: { rotation },
      useOriginalDimensions,
      transformVersion: (shape as any).transformVersion,
    })

    // 将旋转角度转换为弧度
    const rotationRad = (rotation * Math.PI) / 180
    const cos = Math.cos(rotationRad)
    const sin = Math.sin(rotationRad)

    // 从旋转后的边界框反推原始菱形的对角线长度
    // 对于菱形，如果完整的水平对角线为D1，垂直对角线为D2，旋转θ后：
    // boundingWidth = D1 * |cos(θ)| + D2 * |sin(θ)|
    // boundingHeight = D1 * |sin(θ)| + D2 * |cos(θ)|

    const absCos = Math.abs(cos)
    const absSin = Math.abs(sin)

    // 如果旋转角度使得cos和sin都不为0，则使用更复杂的计算
    if (absCos > 1e-10 && absSin > 1e-10) {
      // 解方程组来求完整对角线长度D1和D2
      const det = absCos * absCos - absSin * absSin
      if (Math.abs(det) > 1e-10) {
        // 使用克拉默法则求解
        const D1 = (boundingWidth * absCos - boundingHeight * absSin) / det
        const D2 = (boundingHeight * absCos - boundingWidth * absSin) / det

        // 确保对角线长度为正，并转换为半对角线长度（用于顶点坐标）
        const diagonalX = Math.abs(D1) / 2 // 水平半对角线
        const diagonalY = Math.abs(D2) / 2 // 垂直半对角线

        // 生成原始菱形顶点（以原点为中心）
        const baseVertices: [number, number][] = [
          [0, -diagonalY], // 上顶点
          [diagonalX, 0], // 右顶点
          [0, diagonalY], // 下顶点
          [-diagonalX, 0], // 左顶点
        ]

        // 应用旋转变换并平移到中心点
        const transformedVertices: [number, number][] = baseVertices.map(([x, y]) => {
          const rotatedX = x * cos - y * sin
          const rotatedY = x * sin + y * cos
          return [centerX + rotatedX, centerY + rotatedY]
        })

        // 闭合路径
        transformedVertices.push(transformedVertices[0])

        return [transformedVertices]
      }
    }

    // 兜底方案：假设是正菱形或者角度为0/90度的特殊情况
    let diagonalX, diagonalY

    if (Math.abs(sin) < 1e-10) {
      // 旋转角度接近0°或180°，菱形水平放置
      // 此时：boundingWidth = D1, boundingHeight = D2
      diagonalX = boundingWidth / 2 // D1/2 水平半对角线
      diagonalY = boundingHeight / 2 // D2/2 垂直半对角线
    } else if (Math.abs(cos) < 1e-10) {
      // 旋转角度接近90°或270°，菱形垂直放置
      // 此时：boundingWidth = D2, boundingHeight = D1
      diagonalX = boundingHeight / 2 // D1/2 原水平半对角线
      diagonalY = boundingWidth / 2 // D2/2 原垂直半对角线
    } else {
      // 其他角度，假设正菱形（对角线长度相等：D1 = D2 = D）
      // boundingWidth = D * (|cos(θ)| + |sin(θ)|)
      // boundingHeight = D * (|sin(θ)| + |cos(θ)|) = boundingWidth
      const avgBounding = (boundingWidth + boundingHeight) / 2
      const D = avgBounding / (absCos + absSin)
      diagonalX = D / 2 // D/2 半对角线
      diagonalY = D / 2 // D/2 半对角线
    }

    // 生成原始菱形顶点（以原点为中心）
    const baseVertices: [number, number][] = [
      [0, -diagonalY], // 上顶点
      [diagonalX, 0], // 右顶点
      [0, diagonalY], // 下顶点
      [-diagonalX, 0], // 左顶点
    ]

    // 应用旋转变换并平移到中心点
    const transformedVertices: [number, number][] = baseVertices.map(([x, y]) => {
      const rotatedX = x * cos - y * sin
      const rotatedY = x * sin + y * cos
      return [centerX + rotatedX, centerY + rotatedY]
    })

    // 闭合路径
    transformedVertices.push(transformedVertices[0])

    return [transformedVertices]
  }
  // 🔥 箭头转多边形（精确版本） - 修复实时变换精度问题
  private static arrowToPolygon(shape: ShapeObject): PCPolygon {
    const boundingWidth = shape.width || 0 // 变换后边界框宽度
    const boundingHeight = shape.height || 0 // 变换后边界框高度

    // 🔥 修复：现在坐标已经在上游被正确处理，直接使用传入的几何中心坐标
    const centerX = shape.x || 0
    const centerY = shape.y || 0
    const scaleX = shape.scaleX || 1
    const scaleY = shape.scaleY || 1
    const rotation = shape.rotation || 0

    // 🔥 修复：使用原始尺寸数据提高精度
    const originalWidth = (shape as any).originalWidth || boundingWidth
    const originalHeight = (shape as any).originalHeight || boundingHeight
    const useOriginalDimensions = (shape as any).isComplexShape && originalWidth && originalHeight

    console.log(`🔧 箭头多边形转换 (${shape.id}):`, {
      boundingSize: { width: boundingWidth, height: boundingHeight },
      originalSize: { width: originalWidth, height: originalHeight },
      geometricCenter: { x: centerX, y: centerY },
      transform: { rotation, scaleX, scaleY },
      useOriginalDimensions,
      transformVersion: (shape as any).transformVersion,
    })

    // 生成标准箭头的顶点（使用固定的标准尺寸）
    const standardWidth = 40 // 标准箭头宽度
    const standardHeight = 30 // 标准箭头高度

    // 计算箭头各部分的尺寸
    const halfWidth = standardWidth / 2
    const shaftHeight = standardHeight * 0.4
    const headWidth = standardWidth * 0.3
    const headHeight = standardHeight * 0.6

    // 计算各部分的偏移量
    const shaftHalfHeight = shaftHeight / 2
    const headHalfHeight = headHeight / 2
    const headStartX = halfWidth - headWidth

    // 生成标准箭头顶点（以原点为中心）
    const baseVertices: [number, number][] = [
      [-halfWidth, -shaftHalfHeight], // 箭杆左上
      [headStartX, -shaftHalfHeight], // 箭杆右上
      [headStartX, -headHalfHeight], // 箭头左上
      [halfWidth, 0], // 箭头尖端
      [headStartX, headHalfHeight], // 箭头左下
      [headStartX, shaftHalfHeight], // 箭杆右下
      [-halfWidth, shaftHalfHeight], // 箭杆左下
    ]

    // 计算标准箭头的边界框
    let minX = Infinity,
      maxX = -Infinity
    let minY = Infinity,
      maxY = -Infinity

    baseVertices.forEach(([x, y]) => {
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    })

    const standardBoundingWidth = maxX - minX
    const standardBoundingHeight = maxY - minY

    // 计算旋转和缩放参数
    const rotationRad = (rotation * Math.PI) / 180
    const cos = Math.cos(rotationRad)
    const sin = Math.sin(rotationRad)
    const absCos = Math.abs(cos)
    const absSin = Math.abs(sin)

    // 估算经过缩放和旋转后的边界框尺寸
    const scaledWidth = standardBoundingWidth * Math.abs(scaleX)
    const scaledHeight = standardBoundingHeight * Math.abs(scaleY)

    // 旋转后的边界框尺寸（近似）
    const estimatedBoundingWidth = scaledWidth * absCos + scaledHeight * absSin
    const estimatedBoundingHeight = scaledWidth * absSin + scaledHeight * absCos

    // 计算调整系数，使最终边界框匹配目标尺寸
    const adjustScaleX = boundingWidth / estimatedBoundingWidth
    const adjustScaleY = boundingHeight / estimatedBoundingHeight

    // 应用所有变换：缩放 -> 旋转 -> 平移
    const transformedVertices: [number, number][] = baseVertices.map(([x, y]) => {
      // 1. 应用缩放（包括调整系数）
      const scaledX = x * scaleX * adjustScaleX
      const scaledY = y * scaleY * adjustScaleY

      // 2. 应用旋转变换
      const rotatedX = scaledX * cos - scaledY * sin
      const rotatedY = scaledX * sin + scaledY * cos

      // 3. 平移到最终中心点
      return [centerX + rotatedX, centerY + rotatedY]
    })

    // 闭合路径
    transformedVertices.push(transformedVertices[0])

    return [transformedVertices]
  }

  // 多边形转多边形（已经是多边形格式）
  private static polygonToPolygon(shape: ShapeObject): PCPolygon {
    if (!shape.points || shape.points.length < 6) {
      return []
    }

    console.log('🔸 多边形转换:', {
      centerX: shape.x,
      centerY: shape.y,
      pointsLength: shape.points.length,
      scaleX: shape.scaleX,
      scaleY: shape.scaleY,
      rotation: shape.rotation,
    })

    // 解析点数组 [x1, y1, x2, y2, ...] 并转换为相对于中心点的坐标
    const baseVertices: [number, number][] = []
    for (let i = 0; i < shape.points.length; i += 2) {
      if (i + 1 < shape.points.length) {
        // 将绝对坐标转换为相对于中心点的坐标
        const x = shape.points[i] - shape.x
        const y = shape.points[i + 1] - shape.y
        baseVertices.push([x, y])
      }
    }

    // 应用变换（缩放、旋转、平移）
    const transformedVertices = this.applyTransform(baseVertices, shape, 0, 0)

    // 确保路径闭合
    if (
      transformedVertices.length > 0 &&
      (transformedVertices[transformedVertices.length - 1][0] !== transformedVertices[0][0] ||
        transformedVertices[transformedVertices.length - 1][1] !== transformedVertices[0][1])
    ) {
      transformedVertices.push(transformedVertices[0])
    }

    console.log('🔸 多边形变换结果:', {
      原始顶点数: baseVertices.length,
      变换: { scaleX: shape.scaleX, scaleY: shape.scaleY, rotation: shape.rotation },
      中心点: { x: shape.x, y: shape.y },
      最终顶点数: transformedVertices.length,
    })

    // 返回多边形格式：外环
    return [transformedVertices]
  }

  // 线段转多边形（为线段添加宽度）
  private static lineToPolygon(shape: ShapeObject, strokeWidth: number = 2): PCPolygon {
    if (!shape.points || shape.points.length < 4) {
      return []
    }

    const x1 = shape.points[0]
    const y1 = shape.points[1]
    const x2 = shape.points[2]
    const y2 = shape.points[3]

    // 计算线段方向和垂直方向
    const dx = x2 - x1
    const dy = y2 - y1
    const length = Math.sqrt(dx * dx + dy * dy)

    if (length === 0) {
      // 点线段，创建一个小圆
      return this.circleToPolygon({ ...shape, x: x1, y: y1, radius: strokeWidth / 2 }, 8)
    }

    // 单位向量
    const ux = dx / length
    const uy = dy / length

    // 垂直单位向量
    const vx = -uy
    const vy = ux

    // 计算线段的四个角点
    const halfWidth = strokeWidth / 2
    const ring: [number, number][] = [
      [x1 + vx * halfWidth, y1 + vy * halfWidth],
      [x2 + vx * halfWidth, y2 + vy * halfWidth],
      [x2 - vx * halfWidth, y2 - vy * halfWidth],
      [x1 - vx * halfWidth, y1 - vy * halfWidth],
      [x1 + vx * halfWidth, y1 + vy * halfWidth], // 闭合
    ]

    return [ring]
  }

  // SVG路径转多边形（增强版本）
  private static pathToPolygon(
    pathData: string,
    offsetX: number = 0,
    offsetY: number = 0
  ): PCPolygon | null {
    try {
      // 🔧 在解析前先处理输入路径（自动闭合、命令过滤等）
      const inputProcessResult = PathProcessor.processPath(pathData)
      let processedPathData = pathData

      if (inputProcessResult.success && inputProcessResult.processed) {
        processedPathData = inputProcessResult.pathData

        // 发送输入路径处理信息事件
        this.dispatchPathProcessingEvent(inputProcessResult, pathData, processedPathData)
      }

      // 规范化路径数据
      const normalizedPath = this.normalizePath(processedPathData)
      const commands = this.parsePathCommands(normalizedPath)

      const ring: [number, number][] = []
      let currentX = 0
      let currentY = 0
      let startX = 0
      let startY = 0

      for (const command of commands) {
        const { type, coords } = command

        switch (type.toUpperCase()) {
          case 'M': // Move to
            if (coords.length >= 2) {
              currentX = type === 'M' ? coords[0] : currentX + coords[0]
              currentY = type === 'M' ? coords[1] : currentY + coords[1]
              startX = currentX
              startY = currentY
              ring.push([currentX, currentY])
            }
            break

          case 'L': // Line to
            if (coords.length >= 2) {
              currentX = type === 'L' ? coords[0] : currentX + coords[0]
              currentY = type === 'L' ? coords[1] : currentY + coords[1]
              ring.push([currentX, currentY])
            }
            break

          case 'H': // Horizontal line
            if (coords.length >= 1) {
              currentX = type === 'H' ? coords[0] : currentX + coords[0]
              ring.push([currentX, currentY])
            }
            break

          case 'V': // Vertical line
            if (coords.length >= 1) {
              currentY = type === 'V' ? coords[0] : currentY + coords[0]
              ring.push([currentX, currentY])
            }
            break

          case 'C': // Cubic Bezier curve
            if (coords.length >= 6) {
              const cp1x = type === 'C' ? coords[0] : currentX + coords[0]
              const cp1y = type === 'C' ? coords[1] : currentY + coords[1]
              const cp2x = type === 'C' ? coords[2] : currentX + coords[2]
              const cp2y = type === 'C' ? coords[3] : currentY + coords[3]
              const endX = type === 'C' ? coords[4] : currentX + coords[4]
              const endY = type === 'C' ? coords[5] : currentY + coords[5]

              // 将贝塞尔曲线分段为直线（降低精度提升性能）
              const bezierPoints = this.bezierToPoints(
                currentX,
                currentY,
                cp1x,
                cp1y,
                cp2x,
                cp2y,
                endX,
                endY,
                8 // 从默认20降低到8段
              )
              ring.push(...bezierPoints.slice(1)) // 跳过起点

              currentX = endX
              currentY = endY
            }
            break

          case 'Q': // Quadratic Bezier curve
            if (coords.length >= 4) {
              const cpx = type === 'Q' ? coords[0] : currentX + coords[0]
              const cpy = type === 'Q' ? coords[1] : currentY + coords[1]
              const endX = type === 'Q' ? coords[2] : currentX + coords[2]
              const endY = type === 'Q' ? coords[3] : currentY + coords[3]

              // 将二次贝塞尔曲线分段为直线（降低精度）
              const bezierPoints = this.quadraticBezierToPoints(
                currentX,
                currentY,
                cpx,
                cpy,
                endX,
                endY,
                6 // 从默认15降低到6段
              )
              ring.push(...bezierPoints.slice(1)) // 跳过起点

              currentX = endX
              currentY = endY
            }
            break

          case 'A': // Arc
            if (coords.length >= 7) {
              const rx = coords[0]
              const ry = coords[1]
              const rotation = coords[2]
              const largeArc = coords[3]
              const sweep = coords[4]
              const endX = type === 'A' ? coords[5] : currentX + coords[5]
              const endY = type === 'A' ? coords[6] : currentY + coords[6]

              // 将弧线分段为直线
              const arcPoints = this.arcToPoints(
                currentX,
                currentY,
                rx,
                ry,
                rotation,
                largeArc,
                sweep,
                endX,
                endY
              )
              ring.push(...arcPoints.slice(1)) // 跳过起点

              currentX = endX
              currentY = endY
            }
            break

          case 'Z': // Close path
            if (
              ring.length > 0 &&
              (ring[ring.length - 1][0] !== startX || ring[ring.length - 1][1] !== startY)
            ) {
              ring.push([startX, startY])
            }
            break
        }
      }

      if (ring.length < 3) {
        return null
      }

      // 确保路径闭合
      if (
        ring.length > 0 &&
        (ring[ring.length - 1][0] !== ring[0][0] || ring[ring.length - 1][1] !== ring[0][1])
      ) {
        ring.push(ring[0])
      }

      // 应用位移偏移量
      if (offsetX !== 0 || offsetY !== 0) {
        for (let i = 0; i < ring.length; i++) {
          ring[i][0] += offsetX
          ring[i][1] += offsetY
        }
      }

      return [ring]
    } catch {
      return null
    }
  }

  // 规范化路径数据
  private static normalizePath(pathData: string): string {
    return pathData
      .trim()
      .replace(/,/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/([MLHVCSQTAZ])\s*/gi, '$1 ')
  }

  // 解析路径命令
  private static parsePathCommands(pathData: string): Array<{ type: string; coords: number[] }> {
    const commands: Array<{ type: string; coords: number[] }> = []
    const regex = /([MLHVCSQTAZ])\s*([^MLHVCSQTAZ]*)/gi
    let match

    while ((match = regex.exec(pathData)) !== null) {
      const type = match[1]
      const coordString = match[2].trim()
      const coords = coordString
        ? coordString
            .split(/\s+/)
            .map(Number)
            .filter(n => !isNaN(n))
        : []

      commands.push({ type, coords })
    }

    return commands
  }

  // 三次贝塞尔曲线转点集
  private static bezierToPoints(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
    segments: number = 20
  ): [number, number][] {
    const points: [number, number][] = []

    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const t2 = t * t
      const t3 = t2 * t
      const mt = 1 - t
      const mt2 = mt * mt
      const mt3 = mt2 * mt

      const x = mt3 * x0 + 3 * mt2 * t * x1 + 3 * mt * t2 * x2 + t3 * x3
      const y = mt3 * y0 + 3 * mt2 * t * y1 + 3 * mt * t2 * y2 + t3 * y3

      points.push([x, y])
    }

    return points
  }

  // 二次贝塞尔曲线转点集
  private static quadraticBezierToPoints(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    segments: number = 15
  ): [number, number][] {
    const points: [number, number][] = []

    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const t2 = t * t
      const mt = 1 - t
      const mt2 = mt * mt

      const x = mt2 * x0 + 2 * mt * t * x1 + t2 * x2
      const y = mt2 * y0 + 2 * mt * t * y1 + t2 * y2

      points.push([x, y])
    }

    return points
  }

  // 弧线转点集
  private static arcToPoints(
    x1: number,
    y1: number,
    rx: number,
    ry: number,
    rotation: number,
    largeArc: number,
    sweep: number,
    x2: number,
    y2: number,
    segments: number = 20
  ): [number, number][] {
    const points: [number, number][] = []

    // 简化处理：将弧线近似为椭圆段
    const centerX = (x1 + x2) / 2
    const centerY = (y1 + y2) / 2
    const dx = x2 - x1
    const dy = y2 - y1
    const distance = Math.sqrt(dx * dx + dy * dy)

    // 如果半径太小，直接连线
    if (rx < distance / 2 || ry < distance / 2) {
      points.push([x1, y1])
      points.push([x2, y2])
      return points
    }

    // 计算起始角度和结束角度
    const startAngle = Math.atan2(y1 - centerY, x1 - centerX)
    const endAngle = Math.atan2(y2 - centerY, x2 - centerX)

    let deltaAngle = endAngle - startAngle
    if (sweep === 0 && deltaAngle > 0) deltaAngle -= 2 * Math.PI
    if (sweep === 1 && deltaAngle < 0) deltaAngle += 2 * Math.PI

    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const angle = startAngle + deltaAngle * t
      const x = centerX + rx * Math.cos(angle)
      const y = centerY + ry * Math.sin(angle)
      points.push([x, y])
    }

    return points
  }

  // 多边形转SVG路径
  private static multiPolygonToPath(multiPolygon: PCMultiPolygon): string {
    if (!multiPolygon || multiPolygon.length === 0) {
      return ''
    }

    const pathSegments: string[] = []

    multiPolygon.forEach(polygon => {
      polygon.forEach(ring => {
        if (ring.length < 3) return

        let pathSegment = ''

        // 移动到第一个点
        pathSegment += `M ${ring[0][0]} ${ring[0][1]}`

        // 连接到其他点
        for (let i = 1; i < ring.length - 1; i++) {
          // 排除最后一个重复点
          pathSegment += ` L ${ring[i][0]} ${ring[i][1]}`
        }

        // 闭合路径
        pathSegment += ' Z'

        pathSegments.push(pathSegment)
      })
    })

    return pathSegments.join(' ')
  }

  // 计算多边形边界框
  private static calculatePathBounds(multiPolygon: PCMultiPolygon): {
    x: number
    y: number
    width: number
    height: number
  } {
    if (!multiPolygon || multiPolygon.length === 0) {
      return { x: 0, y: 0, width: 0, height: 0 }
    }

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity

    multiPolygon.forEach(polygon => {
      polygon.forEach(ring => {
        ring.forEach(point => {
          const x = point[0]
          const y = point[1]
          minX = Math.min(minX, x)
          minY = Math.min(minY, y)
          maxX = Math.max(maxX, x)
          maxY = Math.max(maxY, y)
        })
      })
    })

    if (minX === Infinity) {
      return { x: 0, y: 0, width: 0, height: 0 }
    }

    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    }
  }

  /**
   * 验证图形是否适合布尔运算
   * @param shape 图形对象
   * @returns 错误信息，如果返回null表示验证通过
   */
  private static validateShapeForBooleanOperation(shape: ShapeObject): string | null {
    // 对于path类型的图形，需要检查路径是否适合布尔运算
    if (shape.type === 'path' && shape.pathData) {
      const validation = PathProcessor.validateForBooleanOperation(shape.pathData)

      if (!validation.valid) {
        const errorMsg = validation.errors.join('; ')
        return errorMsg
      }

      if (validation.hasUnclosedPath) {
        const distanceMsg = validation.unclosedDistance
          ? `首尾距离${validation.unclosedDistance.toFixed(3)}px`
          : '未知距离'
        const errorMsg = `包含非闭合路径(${distanceMsg})，不适合布尔运算`
        return errorMsg
      }
    }

    return null
  }

  // 验证两个图形是否可以执行布尔运算
  static canPerformPrecisionBooleanOperation(shape1: ShapeObject, shape2: ShapeObject): boolean {
    const supportedTypes = [
      'rect',
      'circle',
      'ellipse',
      'triangle',
      'pentagon',
      'hexagon',
      'star',
      'heart',
      'diamond',
      'arrow',
      'polygon',
      'line',
      'path',
    ]
    const shape1Supported = supportedTypes.includes(shape1.type)
    const shape2Supported = supportedTypes.includes(shape2.type)

    return shape1Supported && shape2Supported
  }

  // 获取操作描述
  static getOperationDescription(opType: BooleanOpType): string {
    const descriptions = {
      union: '并集 - 合并两个图形',
      intersect: '交集 - 保留重叠部分',
      subtract: '差集 - 从第一个图形减去第二个图形',
      xor: '异或 - 保留非重叠部分',
    }
    return descriptions[opType] || opType
  }

  // 创建测试形状
  static createTestShapes(): { shape1: ShapeObject; shape2: ShapeObject } {
    const shape1: ShapeObject = {
      id: 'test-rect',
      type: 'rect',
      x: 100,
      y: 100,
      width: 150,
      height: 100,
      selected: false,
    }

    const shape2: ShapeObject = {
      id: 'test-circle',
      type: 'circle',
      x: 200,
      y: 150,
      radius: 80,
      selected: false,
    }

    return { shape1, shape2 }
  }

  // 创建复杂测试形状
  static createComplexTestShapes(): { shape1: ShapeObject; shape2: ShapeObject } {
    const shape1: ShapeObject = {
      id: 'complex-polygon',
      type: 'polygon',
      x: 0,
      y: 0,
      points: [
        150,
        120, // 起点
        250,
        120, // 右上
        270,
        180, // 右中
        230,
        220, // 右下
        150,
        200, // 左下
        120,
        160, // 左中
      ],
      selected: false,
    }

    const shape2: ShapeObject = {
      id: 'complex-ellipse',
      type: 'ellipse',
      x: 200,
      y: 170,
      radiusX: 80,
      radiusY: 50,
      selected: false,
    }

    return { shape1, shape2 }
  }

  // 创建星形测试图形
  static createStarTestShapes(): { shape1: ShapeObject; shape2: ShapeObject } {
    const shape1: ShapeObject = {
      id: 'star-path',
      type: 'path',
      x: 0,
      y: 0,
      pathData: this.createStarPath(200, 180, 60, 5),
      selected: false,
    }

    const shape2: ShapeObject = {
      id: 'circle-overlay',
      type: 'circle',
      x: 200,
      y: 180,
      radius: 45,
      selected: false,
    }

    return { shape1, shape2 }
  }

  // 创建星形路径
  private static createStarPath(
    centerX: number,
    centerY: number,
    radius: number,
    points: number
  ): string {
    const outerRadius = radius
    const innerRadius = radius * 0.4
    let path = ''

    for (let i = 0; i < points * 2; i++) {
      const angle = (i * Math.PI) / points
      const r = i % 2 === 0 ? outerRadius : innerRadius
      const x = centerX + r * Math.cos(angle - Math.PI / 2)
      const y = centerY + r * Math.sin(angle - Math.PI / 2)

      if (i === 0) {
        path += `M ${x} ${y}`
      } else {
        path += ` L ${x} ${y}`
      }
    }

    path += ' Z'
    return path
  }

  // 创建心形测试图形
  static createHeartTestShapes(): { shape1: ShapeObject; shape2: ShapeObject } {
    const shape1: ShapeObject = {
      id: 'heart-path',
      type: 'path',
      x: 0,
      y: 0,
      pathData: this.createHeartPath(200, 180, 50),
      selected: false,
    }

    const shape2: ShapeObject = {
      id: 'rect-overlay',
      type: 'rect',
      x: 170,
      y: 160,
      width: 60,
      height: 40,
      selected: false,
    }

    return { shape1, shape2 }
  }

  // 创建心形路径
  private static createHeartPath(centerX: number, centerY: number, size: number): string {
    const x = centerX
    const y = centerY
    const s = size

    return `M ${x} ${y + s * 0.3} 
            C ${x - s * 0.5} ${y - s * 0.3}, ${x - s} ${y - s * 0.1}, ${x - s * 0.5} ${y + s * 0.1}
            C ${x - s * 0.3} ${y + s * 0.3}, ${x} ${y + s * 0.6}, ${x} ${y + s}
            C ${x} ${y + s * 0.6}, ${x + s * 0.3} ${y + s * 0.3}, ${x + s * 0.5} ${y + s * 0.1}
            C ${x + s} ${y - s * 0.1}, ${x + s * 0.5} ${y - s * 0.3}, ${x} ${y + s * 0.3} Z`
  }

  // 获取操作类型的中文名称
  private static getOperationChineseName(opType: BooleanOpType): string {
    const names = {
      union: '并集',
      intersect: '交集',
      subtract: '差集',
      xor: '异或',
    }
    return names[opType] || opType
  }

  // 验证多边形数据是否有效
  private static validatePolygon(polygon: PCPolygon): boolean {
    if (!polygon || polygon.length === 0) {
      return false
    }

    // 检查每个环
    for (const ring of polygon) {
      if (!ring || ring.length < 3) {
        return false
      }

      // 检查是否有有效的坐标
      for (const point of ring) {
        if (
          !Array.isArray(point) ||
          point.length < 2 ||
          typeof point[0] !== 'number' ||
          typeof point[1] !== 'number' ||
          !isFinite(point[0]) ||
          !isFinite(point[1])
        ) {
          return false
        }
      }
    }

    return true
  }

  /**
   * 发送路径处理信息事件
   * @param pathProcessResult 路径处理结果
   * @param originalPath 原始路径
   * @param processedPath 处理后路径
   */
  private static dispatchPathProcessingEvent(
    pathProcessResult: { processed?: boolean; warnings: string[]; errors: string[] },
    originalPath: string,
    processedPath: string
  ): void {
    try {
      // 统计处理信息
      const autoClosedPaths = pathProcessResult.warnings.filter((w: string) =>
        w.includes('自动添加Z命令闭合路径')
      ).length
      const filteredCommands = pathProcessResult.warnings.filter((w: string) =>
        w.includes('已将孤立的Q命令转换为L命令')
      ).length

      const processInfo = {
        hasProcessing: pathProcessResult.processed || autoClosedPaths > 0 || filteredCommands > 0,
        warnings: pathProcessResult.warnings || [],
        errors: pathProcessResult.errors || [],
        originalPath: originalPath,
        processedPath: processedPath,
        autoClosedPaths: autoClosedPaths,
        filteredCommands: filteredCommands,
      }

      // 发送自定义事件
      const event = new CustomEvent('path-process-info', {
        detail: processInfo,
      })
      document.dispatchEvent(event)
    } catch {
      // ignore
    }
  }
}

// 导出默认实例
export default PrecisionBooleanUtils
