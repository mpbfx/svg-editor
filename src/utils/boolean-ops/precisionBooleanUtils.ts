import polygonClipping from 'polygon-clipping'

import { PathProcessor } from '../pathProcessor'

import { BooleanOpType, BooleanResult, ShapeObject } from '@/types'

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
  static performPrecisionBooleanOperation(
    shape1: ShapeObject,
    shape2: ShapeObject,
    opType: BooleanOpType
  ): BooleanResult {
    try {
      console.log(`🔧 执行精确布尔运算: ${opType}`, { shape1, shape2 })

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

      // ⏱️ 检查复杂度并设置超时检测
      const complexityScore = this.calculateComplexity(polygon1, polygon2)
      console.log(`📊 路径复杂度评分: ${complexityScore}`)
      
      // 执行布尔运算
      let result: PCMultiPolygon
      const operationStartTime = Date.now()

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
        default:
          throw new Error(`不支持的布尔运算类型: ${opType}`)
      }

      const operationDuration = Date.now() - operationStartTime
      
      // 🚨 超时检测：如果操作耗时超过500ms，给出警告
      if (operationDuration > 500) {
        console.warn(`⚠️ 布尔运算耗时过长: ${operationDuration}ms，建议简化路径`)
        // 仍然返回结果，但添加警告信息
        
        return {
          success: false,
          pathData: '',
          error: `${this.getOperationChineseName(opType)}运算复杂度过高(${operationDuration}ms)，建议简化路径后重试`,
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
          timeout: true,
          duration: operationDuration,
          complexityScore: complexityScore,
        }
      }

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
        default:
          throw new Error(`不支持的布尔运算类型: ${opType}`)
      }

      console.log(`✅ 布尔运算完成，结果多边形数量: ${result.length}`)

      // 详细分析布尔运算结果
      result.forEach((polygon, index) => {
        const coords = polygon[0] // 外环坐标
        const minX = Math.min(...coords.map(p => p[0]))
        const maxX = Math.max(...coords.map(p => p[0]))
        const minY = Math.min(...coords.map(p => p[1]))
        const maxY = Math.max(...coords.map(p => p[1]))

        console.log(`🔍 结果多边形 ${index + 1}:`, {
          顶点数: coords.length,
          边界: { minX, maxX, minY, maxY },
          尺寸: {
            宽度: maxX - minX,
            高度: maxY - minY,
          },
          中心点: {
            x: (minX + maxX) / 2,
            y: (minY + maxY) / 2,
          },
        })
      })

      // 将结果转换为SVG路径
      const rawPathData = this.multiPolygonToPath(result)

      if (!rawPathData) {
        console.warn('⚠️ 布尔运算结果为空')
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
      console.log('🔧 开始处理布尔运算结果路径...')
      const pathProcessResult = PathProcessor.processPath(rawPathData)

      let finalPathData = pathProcessResult.pathData
      let warnings: string[] = []
      let hasErrors = false

      // 检查处理结果
      if (!pathProcessResult.success) {
        console.error('❌ 路径处理失败:', pathProcessResult.errors)
        hasErrors = true
        finalPathData = rawPathData // 使用原始路径数据
      } else {
        warnings = pathProcessResult.warnings
        if (warnings.length > 0) {
          console.log('⚠️ 路径处理警告:', warnings)
        }
        if (pathProcessResult.processed) {
          console.log('✅ 路径已优化处理')
        }
      }

      // 检测空结果
      if (PathProcessor.isEmptyResult(finalPathData)) {
        console.warn('⚠️ 检测到空的布尔运算结果')
        return {
          success: false,
          pathData: '',
          error: `${this.getOperationChineseName(opType)}运算结果为空或无有效内容`,
          operationType: opType,
          inputShapes: [shape1, shape2],
          timestamp: Date.now(),
        }
      }

      // 计算结果的边界框
      const bounds = this.calculatePathBounds(result)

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
        console.log('📋 布尔运算路径处理摘要:', {
          原始路径: rawPathData.substring(0, 100) + '...',
          处理后路径: finalPathData.substring(0, 100) + '...',
          警告: warnings,
          错误: pathProcessResult.errors,
          已处理: pathProcessResult.processed,
        })
      }

      // 🔔 发送路径处理信息事件
      this.dispatchPathProcessingEvent(pathProcessResult, rawPathData, finalPathData)

      return successResult
    } catch (error) {
      console.error('❌ 精确布尔运算失败:', error)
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

  // 将图形转换为多边形格式
  private static shapeToPolygon(shape: ShapeObject): PCPolygon | null {
    try {
      console.log(`🔄 转换图形到多边形: ${shape.type}`, shape)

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
        console.warn('❌ 不支持的图形类型:', shape.type)
        return null
      }
    } catch (error) {
      console.error('❌ 图形转换失败:', error)
      return null
    }
  }

  // 矩形转多边形
  private static rectangleToPolygon(shape: ShapeObject): PCPolygon {
    const x = shape.x
    const y = shape.y
    const width = shape.width || 0
    const height = shape.height || 0

    // 矩形的四个顶点，按逆时针顺序
    // polygon-clipping使用 [x, y] 数组格式
    const ring: [number, number][] = [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
      [x, y], // 闭合路径
    ]

    // 返回多边形格式：外环
    return [ring]
  }

  // 圆形转多边形（近似）
  private static circleToPolygon(shape: ShapeObject, segments: number = 32): PCPolygon {
    // Konva中圆形的x,y是圆心坐标，但在Canvas创建时会偏移
    // 实际测试：直接使用传入的x,y作为圆心坐标
    const centerX = shape.x
    const centerY = shape.y
    const radius = shape.radius || 0

    console.log('🔍 圆形转换:', {
      centerX,
      centerY,
      radius,
      width: shape.width,
      height: shape.height,
    })

    const ring: [number, number][] = []

    // 生成圆周上的点
    for (let i = 0; i < segments; i++) {
      const angle = (2 * Math.PI * i) / segments
      const x = centerX + radius * Math.cos(angle)
      const y = centerY + radius * Math.sin(angle)
      ring.push([x, y])
    }

    // 闭合路径
    ring.push(ring[0])

    console.log('🔍 圆形边界:', {
      minX: Math.min(...ring.map(p => p[0])),
      maxX: Math.max(...ring.map(p => p[0])),
      minY: Math.min(...ring.map(p => p[1])),
      maxY: Math.max(...ring.map(p => p[1])),
    })

    // 返回多边形格式：外环
    return [ring]
  }

  // 椭圆转多边形（近似）
  private static ellipseToPolygon(shape: ShapeObject, segments: number = 32): PCPolygon {
    // 对于Ellipse类型，shape.x和shape.y已经是中心点坐标
    const centerX = shape.x
    const centerY = shape.y
    const radiusX = shape.radiusX || (shape.width || 0) / 2
    const radiusY = shape.radiusY || (shape.height || 0) / 2

    const ring: [number, number][] = []

    // 生成椭圆周上的点
    for (let i = 0; i < segments; i++) {
      const angle = (2 * Math.PI * i) / segments
      const x = centerX + radiusX * Math.cos(angle)
      const y = centerY + radiusY * Math.sin(angle)
      ring.push([x, y])
    }

    // 闭合路径
    ring.push(ring[0])

    // 返回多边形格式：外环
    return [ring]
  }

  // 三角形转多边形
  private static triangleToPolygon(shape: ShapeObject): PCPolygon {
    // 对于RegularPolygon类型，shape.x和shape.y已经是中心点坐标
    const centerX = shape.x
    const centerY = shape.y
    const triangleWidth = shape.width || 0
    const triangleHeight = shape.height || 0

    // 三角形的半径计算：使用较小的尺寸
    const radius = Math.min(triangleWidth, triangleHeight) / 2

    console.log('🔺 三角形转换:', { centerX, centerY, radius, triangleWidth, triangleHeight })

    // 等边三角形的三个顶点，从顶部开始，顺时针方向
    const ring: [number, number][] = [
      [centerX, centerY - radius], // 顶点（上）
      [centerX + radius * Math.cos(Math.PI / 6), centerY + radius * Math.sin(Math.PI / 6)], // 右下角
      [centerX - radius * Math.cos(Math.PI / 6), centerY + radius * Math.sin(Math.PI / 6)], // 左下角
      [centerX, centerY - radius], // 闭合到顶点
    ]

    // 计算实际边界
    const minX = Math.min(...ring.map(p => p[0]))
    const maxX = Math.max(...ring.map(p => p[0]))
    const minY = Math.min(...ring.map(p => p[1]))
    const maxY = Math.max(...ring.map(p => p[1]))
    const calcWidth = maxX - minX
    const calcHeight = maxY - minY

    console.log('🔺 三角形边界验证:', {
      边界框: { minX, maxX, minY, maxY },
      计算尺寸: { 宽度: calcWidth.toFixed(2), 高度: calcHeight.toFixed(2) },
      期望尺寸: { 宽度: triangleWidth, 高度: triangleHeight },
      中心点验证: {
        计算中心X: ((minX + maxX) / 2).toFixed(2),
        期望中心X: centerX,
        计算中心Y: ((minY + maxY) / 2).toFixed(2),
        期望中心Y: centerY,
      },
    })

    return [ring]
  }

  // 五边形转多边形
  private static pentagonToPolygon(shape: ShapeObject): PCPolygon {
    // 对于RegularPolygon类型，shape.x和shape.y已经是中心点坐标
    const centerX = shape.x
    const centerY = shape.y
    const pentagonWidth = shape.width || 0
    const pentagonHeight = shape.height || 0

    // 五边形的半径计算：使用较小的尺寸
    const radius = Math.min(pentagonWidth, pentagonHeight) / 2
    const sides = 5

    console.log('🔶 五边形转换:', { centerX, centerY, radius, pentagonWidth, pentagonHeight })

    const ring: [number, number][] = []

    // 正五边形，从顶点开始（-π/2），顺时针方向
    for (let i = 0; i < sides; i++) {
      const angle = (i * 2 * Math.PI) / sides - Math.PI / 2 // 从-90度开始
      const x = centerX + radius * Math.cos(angle)
      const y = centerY + radius * Math.sin(angle)
      ring.push([x, y])
    }

    // 闭合路径
    ring.push(ring[0])

    // 计算实际边界
    const minX = Math.min(...ring.map(p => p[0]))
    const maxX = Math.max(...ring.map(p => p[0]))
    const minY = Math.min(...ring.map(p => p[1]))
    const maxY = Math.max(...ring.map(p => p[1]))
    const calcWidth = maxX - minX
    const calcHeight = maxY - minY

    console.log('🔶 五边形边界验证:', {
      边界框: { minX, maxX, minY, maxY },
      计算尺寸: { 宽度: calcWidth.toFixed(2), 高度: calcHeight.toFixed(2) },
      期望尺寸: { 宽度: pentagonWidth, 高度: pentagonHeight },
      中心点验证: {
        计算中心X: ((minX + maxX) / 2).toFixed(2),
        期望中心X: centerX,
        计算中心Y: ((minY + maxY) / 2).toFixed(2),
        期望中心Y: centerY,
      },
    })

    return [ring]
  }

  // 六边形转多边形
  private static hexagonToPolygon(shape: ShapeObject): PCPolygon {
    // 对于RegularPolygon类型，shape.x和shape.y已经是中心点坐标
    const centerX = shape.x
    const centerY = shape.y

    // 六边形的半径计算：对于正六边形，外接圆半径 = 边长
    // 而边界框的宽度/高度与半径的关系：width = height = 2 * radius
    const hexWidth = shape.width || 0
    const hexHeight = shape.height || 0

    // 使用较小的尺寸来计算半径，确保六边形完全在边界框内
    const radius = Math.min(hexWidth, hexHeight) / 2
    const sides = 6

    console.log('🔷 六边形转换:', { centerX, centerY, radius, hexWidth, hexHeight })
    console.log('🔷 六边形详细调试:', {
      原始坐标: { x: shape.x, y: shape.y },
      计算的中心点: { centerX, centerY },
      尺寸计算: { radius, 原始宽度: hexWidth, 原始高度: hexHeight },
    })

    const ring: [number, number][] = []

    // 正六边形的起始角度：从顶点开始（-π/2），这样可以让六边形"站立"
    for (let i = 0; i < sides; i++) {
      const angle = (i * 2 * Math.PI) / sides - Math.PI / 2 // 从-90度开始
      const x = centerX + radius * Math.cos(angle)
      const y = centerY + radius * Math.sin(angle)
      ring.push([x, y])
    }

    // 闭合路径
    ring.push(ring[0])

    // 计算实际边界
    const minX = Math.min(...ring.map(p => p[0]))
    const maxX = Math.max(...ring.map(p => p[0]))
    const minY = Math.min(...ring.map(p => p[1]))
    const maxY = Math.max(...ring.map(p => p[1]))
    const calcWidth = maxX - minX
    const calcHeight = maxY - minY

    console.log('🔷 六边形顶点总数:', ring.length, '前4个顶点:', ring.slice(0, 4))
    console.log('🔷 六边形所有顶点:', ring)
    console.log('🔷 六边形边界验证:', {
      边界框: { minX, maxX, minY, maxY },
      计算尺寸: { 宽度: calcWidth.toFixed(2), 高度: calcHeight.toFixed(2) },
      期望尺寸: { 宽度: hexWidth, 高度: hexHeight },
      尺寸匹配: {
        宽度匹配: Math.abs(calcWidth - hexWidth) < 3,
        高度匹配: Math.abs(calcHeight - hexHeight) < 3,
        宽度偏差: Math.abs(calcWidth - hexWidth).toFixed(2),
        高度偏差: Math.abs(calcHeight - hexHeight).toFixed(2),
      },
      中心点验证: {
        计算中心X: ((minX + maxX) / 2).toFixed(2),
        期望中心X: centerX,
        计算中心Y: ((minY + maxY) / 2).toFixed(2),
        期望中心Y: centerY,
        中心X偏差: Math.abs((minX + maxX) / 2 - centerX).toFixed(2),
        中心Y偏差: Math.abs((minY + maxY) / 2 - centerY).toFixed(2),
      },
    })

    return [ring]
  }

  // 星形转多边形
  private static starToPolygon(shape: ShapeObject): PCPolygon {
    // 对于Star类型，shape.x和shape.y已经是中心点坐标
    const centerX = shape.x
    const centerY = shape.y
    const starWidth = shape.width || 0
    const starHeight = shape.height || 0

    // 星形的半径计算：使用较小的尺寸
    const outerRadius = Math.min(starWidth, starHeight) / 2
    const innerRadius = outerRadius * 0.4 // 内径是外径的40%
    const points = 5

    console.log('⭐ 星形转换:', {
      centerX,
      centerY,
      outerRadius,
      innerRadius,
      starWidth,
      starHeight,
    })

    const ring: [number, number][] = []

    // 五角星，从顶点开始（-π/2），交替外点和内点
    for (let i = 0; i < points * 2; i++) {
      const angle = (i * Math.PI) / points - Math.PI / 2 // 从-90度开始
      const radius = i % 2 === 0 ? outerRadius : innerRadius
      const x = centerX + radius * Math.cos(angle)
      const y = centerY + radius * Math.sin(angle)
      ring.push([x, y])
    }

    // 闭合路径
    ring.push(ring[0])

    // 计算实际边界
    const minX = Math.min(...ring.map(p => p[0]))
    const maxX = Math.max(...ring.map(p => p[0]))
    const minY = Math.min(...ring.map(p => p[1]))
    const maxY = Math.max(...ring.map(p => p[1]))
    const calcWidth = maxX - minX
    const calcHeight = maxY - minY

    console.log('⭐ 星形边界验证:', {
      边界框: { minX, maxX, minY, maxY },
      计算尺寸: { 宽度: calcWidth.toFixed(2), 高度: calcHeight.toFixed(2) },
      期望尺寸: { 宽度: starWidth, 高度: starHeight },
      中心点验证: {
        计算中心X: ((minX + maxX) / 2).toFixed(2),
        期望中心X: centerX,
        计算中心Y: ((minY + maxY) / 2).toFixed(2),
        期望中心Y: centerY,
      },
    })

    return [ring]
  }

  // 心形转多边形（近似）
  private static heartToPolygon(shape: ShapeObject, segments: number = 100): PCPolygon {
    // 对于Path类型的心形，shape.x和shape.y已经在extractShapeInfo中通过边界框计算为中心点坐标
    const centerX = shape.x
    const centerY = shape.y

    // 从createHeartPath分析实际尺寸关系
    const heartWidth = shape.width || 0
    const heartHeight = shape.height || 0

    console.log('💖 心形转换:', {
      centerX,
      centerY,
      heartWidth,
      heartHeight,
      shape对象: shape,
    })

    const ring: [number, number][] = []

    // 使用标准心形参数方程创建精确的心形轮廓
    // 心形方程: x = 16*sin³(t), y = 13*cos(t) - 5*cos(2t) - 2*cos(3t) - cos(4t)
    for (let i = 0; i < segments; i++) {
      const t = (i * 2 * Math.PI) / segments

      // 标准心形参数方程
      const heartX = 16 * Math.pow(Math.sin(t), 3)
      const heartY = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)

      // 计算缩放比例以匹配实际尺寸
      // 标准心形的边界大约是 x: [-16, 16], y: [-13, 11]
      // 实际宽度约32，高度约24
      // 但需要根据实际的shape.height进行调整
      const scaleX = heartWidth / 32
      const scaleY = heartHeight / 24 // 使用实际高度而不是固定的24

      // 应用缩放和位置变换
      const x = centerX + heartX * scaleX
      const y = centerY - heartY * scaleY // 注意Y轴方向

      ring.push([x, y])
    }

    // 闭合路径
    ring.push(ring[0])

    const minX = Math.min(...ring.map(p => p[0]))
    const maxX = Math.max(...ring.map(p => p[0]))
    const minY = Math.min(...ring.map(p => p[1]))
    const maxY = Math.max(...ring.map(p => p[1]))
    const calcWidth = maxX - minX
    const calcHeight = maxY - minY

    console.log('💖 心形多边形顶点示例:', ring.slice(0, 8))
    console.log('💖 心形边界验证:', {
      边界框: { minX, maxX, minY, maxY },
      计算尺寸: { 宽度: calcWidth.toFixed(2), 高度: calcHeight.toFixed(2) },
      期望尺寸: { 宽度: heartWidth, 高度: heartHeight },
      缩放比例: {
        scaleX: (heartWidth / 32).toFixed(3),
        scaleY: (heartHeight / 24).toFixed(3),
      },
      尺寸匹配: {
        宽度匹配: Math.abs(calcWidth - heartWidth) < 5,
        高度匹配: Math.abs(calcHeight - heartHeight) < 5,
        宽度偏差: Math.abs(calcWidth - heartWidth).toFixed(2),
        高度偏差: Math.abs(calcHeight - heartHeight).toFixed(2),
      },
      中心点验证: {
        计算中心X: ((minX + maxX) / 2).toFixed(2),
        期望中心X: centerX,
        计算中心Y: ((minY + maxY) / 2).toFixed(2),
        期望中心Y: centerY,
        中心X偏差: Math.abs((minX + maxX) / 2 - centerX).toFixed(2),
        中心Y偏差: Math.abs((minY + maxY) / 2 - centerY).toFixed(2),
      },
    })

    return [ring]
  }

  // 菱形转多边形
  private static diamondToPolygon(shape: ShapeObject): PCPolygon {
    // 使用Canvas中修复的坐标（Path类型图形已在extractShapeInfo中处理）
    const centerX = shape.x
    const centerY = shape.y
    const halfWidth = (shape.width || 0) / 2
    const halfHeight = (shape.height || 0) / 2

    console.log('� 菱形转换:', { centerX, centerY, halfWidth, halfHeight })

    const ring: [number, number][] = [
      [centerX, centerY - halfHeight], // 上
      [centerX + halfWidth, centerY], // 右
      [centerX, centerY + halfHeight], // 下
      [centerX - halfWidth, centerY], // 左
      [centerX, centerY - halfHeight], // 闭合到顶点
    ]

    return [ring]
  }

  // 箭头转多边形
  private static arrowToPolygon(shape: ShapeObject): PCPolygon {
    // 对于Path类型的箭头，shape.x和shape.y已经在extractShapeInfo中通过边界框计算为中心点坐标
    const centerX = shape.x
    const centerY = shape.y
    const arrowWidth = shape.width || 0
    const arrowHeight = shape.height || 0

    // 从中心点计算左上角坐标
    const leftX = centerX - arrowWidth / 2
    const topY = centerY - arrowHeight / 2

    const shaftHeight = arrowHeight * 0.4
    const headWidth = arrowWidth * 0.3
    const headHeight = arrowHeight * 0.6
    const shaftY = topY + (arrowHeight - shaftHeight) / 2
    const headX = leftX + arrowWidth - headWidth
    const headY = topY + (arrowHeight - headHeight) / 2

    console.log('🔥 箭头转换:', { centerX, centerY, arrowWidth, arrowHeight, leftX, topY })

    const ring: [number, number][] = [
      [leftX, shaftY],
      [headX, shaftY],
      [headX, headY],
      [leftX + arrowWidth, topY + arrowHeight / 2], // 箭头尖端
      [headX, headY + headHeight],
      [headX, shaftY + shaftHeight],
      [leftX, shaftY + shaftHeight],
      [leftX, shaftY], // 闭合
    ]

    console.log('🔥 箭头边界:', {
      minX: Math.min(...ring.map(p => p[0])),
      maxX: Math.max(...ring.map(p => p[0])),
      minY: Math.min(...ring.map(p => p[1])),
      maxY: Math.max(...ring.map(p => p[1])),
    })

    return [ring]
  }

  // 多边形转多边形（已经是多边形格式）
  private static polygonToPolygon(shape: ShapeObject): PCPolygon {
    if (!shape.points || shape.points.length < 6) {
      console.warn('❌ 多边形点数据不足')
      return []
    }

    const ring: [number, number][] = []

    // 解析点数组 [x1, y1, x2, y2, ...]
    for (let i = 0; i < shape.points.length; i += 2) {
      if (i + 1 < shape.points.length) {
        ring.push([shape.points[i], shape.points[i + 1]])
      }
    }

    // 确保路径闭合
    if (
      ring.length > 0 &&
      (ring[ring.length - 1][0] !== ring[0][0] || ring[ring.length - 1][1] !== ring[0][1])
    ) {
      ring.push(ring[0])
    }

    // 返回多边形格式：外环
    return [ring]
  }

  // 线段转多边形（为线段添加宽度）
  private static lineToPolygon(shape: ShapeObject, strokeWidth: number = 2): PCPolygon {
    if (!shape.points || shape.points.length < 4) {
      console.warn('❌ 线段点数据不足')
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
      console.log('🔍 解析SVG路径:', pathData)

      // 🔧 在解析前先处理输入路径（自动闭合、命令过滤等）
      const inputProcessResult = PathProcessor.processPath(pathData)
      let processedPathData = pathData

      if (inputProcessResult.success && inputProcessResult.processed) {
        processedPathData = inputProcessResult.pathData
        console.log('🔧 输入路径已预处理:', {
          原始: pathData,
          处理后: processedPathData,
          警告: inputProcessResult.warnings,
        })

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

              // 将贝塞尔曲线分段为直线
              const bezierPoints = this.bezierToPoints(
                currentX,
                currentY,
                cp1x,
                cp1y,
                cp2x,
                cp2y,
                endX,
                endY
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

              // 将二次贝塞尔曲线分段为直线
              const bezierPoints = this.quadraticBezierToPoints(
                currentX,
                currentY,
                cpx,
                cpy,
                endX,
                endY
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
        console.warn('❌ 路径点数不足，无法形成多边形')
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
        console.log(`🔄 应用路径偏移: (${offsetX}, ${offsetY})`)
        for (let i = 0; i < ring.length; i++) {
          ring[i][0] += offsetX
          ring[i][1] += offsetY
        }
      }

      console.log('✅ 路径解析完成，生成', ring.length, '个点')
      return [ring]
    } catch (error) {
      console.error('❌ 路径解析失败:', error)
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
        console.log(`❌ 图形${shape.id}路径验证失败:`, errorMsg)
        return errorMsg
      }

      if (validation.hasUnclosedPath) {
        const distanceMsg = validation.unclosedDistance
          ? `首尾距离${validation.unclosedDistance.toFixed(3)}px`
          : '未知距离'
        const errorMsg = `包含非闭合路径(${distanceMsg})，不适合布尔运算`
        console.log(`🚫 图形${shape.id}包含非闭合路径:`, errorMsg)
        return errorMsg
      }

      console.log(`✅ 图形${shape.id}路径验证通过`)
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

    console.log('🔍 验证布尔运算支持:', {
      shape1: { type: shape1.type, supported: shape1Supported },
      shape2: { type: shape2.type, supported: shape2Supported },
    })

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

      console.log('📤 已发送路径处理信息事件:', processInfo)
    } catch (error) {
      console.error('❌ 发送路径处理信息事件失败:', error)
    }
  }

  /**
   * 计算路径复杂度评分
   * @param polygon1 第一个多边形
   * @param polygon2 第二个多边形
   * @returns 复杂度评分（0-100，数值越高越复杂）
   */
  private static calculateComplexity(polygon1: PCPolygon, polygon2: PCPolygon): number {
    let complexityScore = 0

    // 计算总顶点数
    const totalPoints = this.getPolygonPointCount(polygon1) + this.getPolygonPointCount(polygon2)
    complexityScore += Math.min(totalPoints / 10, 30) // 最多贡献30分

    // 计算环数（多环路径更复杂）
    const totalRings = polygon1.length + polygon2.length
    complexityScore += Math.min(totalRings * 5, 20) // 最多贡献20分

    // 计算边界复杂度（凹凸程度）
    const convexityScore1 = this.calculateConvexity(polygon1)
    const convexityScore2 = this.calculateConvexity(polygon2)
    complexityScore += Math.min((convexityScore1 + convexityScore2) / 2, 25) // 最多贡献25分

    // 计算尺寸因子（面积越大，计算越复杂）
    const area1 = this.calculatePolygonArea(polygon1)
    const area2 = this.calculatePolygonArea(polygon2)
    const totalArea = area1 + area2
    complexityScore += Math.min(Math.log10(totalArea) * 5, 25) // 最多贡献25分

    return Math.round(Math.min(complexityScore, 100))
  }

  /**
   * 获取多边形总顶点数
   */
  private static getPolygonPointCount(polygon: PCPolygon): number {
    return polygon.reduce((total, ring) => total + ring.length, 0)
  }

  /**
   * 计算多边形凹凸性（返回0-100，100表示最凹）
   */
  private static calculateConvexity(polygon: PCPolygon): number {
    if (polygon.length === 0) return 0

    const mainRing = polygon[0]
    if (mainRing.length < 4) return 0

    let convexityScore = 0
    let angleChanges = 0

    for (let i = 1; i < mainRing.length - 1; i++) {
      const p1 = mainRing[i - 1]
      const p2 = mainRing[i]
      const p3 = mainRing[i + 1]

      // 计算角度变化
      const angle1 = Math.atan2(p2[1] - p1[1], p2[0] - p1[0])
      const angle2 = Math.atan2(p3[1] - p2[1], p3[0] - p2[0])
      let angleDiff = angle2 - angle1

      // 规范化角度到 [-π, π]
      if (angleDiff > Math.PI) angleDiff -= 2 * Math.PI
      if (angleDiff < -Math.PI) angleDiff += 2 * Math.PI

      // 累计角度变化
      angleChanges += Math.abs(angleDiff)
    }

    // 凹凸性评分：角度变化越大，图形越复杂
    convexityScore = (angleChanges / (Math.PI * mainRing.length)) * 100

    return Math.min(convexityScore, 100)
  }

  /**
   * 计算多边形面积
   */
  private static calculatePolygonArea(polygon: PCPolygon): number {
    if (polygon.length === 0) return 0

    let totalArea = 0

    for (const ring of polygon) {
      if (ring.length < 3) continue

      let area = 0
      for (let i = 0; i < ring.length - 1; i++) {
        const current = ring[i]
        const next = ring[i + 1]
        area += current[0] * next[1] - next[0] * current[1]
      }
      totalArea += Math.abs(area) / 2
    }

    return totalArea
  }
}

// 导出默认实例
export default PrecisionBooleanUtils
