/**
 * 图形转路径工具 - 将不同类型的Konva图形转换为SVG路径数据
 * 用于支持偏移功能对所有图形类型的兼容
 */

import Konva from 'konva'

export interface ShapePathData {
  pathData: string
  centerX: number
  centerY: number
  width: number
  height: number
}

export class ShapeToPathConverter {
  /**
   * 将Konva图形转换为SVG路径数据
   */
  static convertShapeToPath(shape: Konva.Shape): ShapePathData | null {
    console.log('🔄 convertShapeToPath函数转换前shape:', shape)
    if (!shape) return null

    try {
      if (shape instanceof Konva.Rect) {
        return this.rectToPath(shape)
      } else if (shape instanceof Konva.Circle) {
        return this.circleToPath(shape)
      } else if (shape instanceof Konva.Ellipse) {
        return this.ellipseToPath(shape)
      } else if (shape instanceof Konva.RegularPolygon) {
        return this.regularPolygonToPath(shape)
      } else if (shape instanceof Konva.Star) {
        return this.starToPath(shape)
      } else if (shape instanceof Konva.Line) {
        return this.lineToPath(shape)
      } else if (shape instanceof Konva.Path) {
        return this.pathToPath(shape)
      } else if (shape instanceof Konva.Text) {
        return this.textToPath(shape)
      }
    } catch (error) {
      console.warn('图形转换为路径失败:', error)
    }

    console.log('✅ convertShapeToPath函数转换后result: null')
    return null
  }

  /**
   * 矩形转路径
   */
  private static rectToPath(rect: Konva.Rect): ShapePathData {
    const width = rect.width()
    const height = rect.height()
    const cornerRadius = rect.cornerRadius() || 0

    const x = 0 // 相对坐标，从0开始
    const y = 0

    let pathData: string

    if (typeof cornerRadius === 'number' && cornerRadius > 0) {
      // 带圆角的矩形
      const r = Math.min(cornerRadius, width / 2, height / 2)
      pathData = [
        `M ${x + r} ${y}`, // 移动到左上角圆角结束点
        `L ${x + width - r} ${y}`, // 上边
        `Q ${x + width} ${y} ${x + width} ${y + r}`, // 右上圆角
        `L ${x + width} ${y + height - r}`, // 右边
        `Q ${x + width} ${y + height} ${x + width - r} ${y + height}`, // 右下圆角
        `L ${x + r} ${y + height}`, // 下边
        `Q ${x} ${y + height} ${x} ${y + height - r}`, // 左下圆角
        `L ${x} ${y + r}`, // 左边
        `Q ${x} ${y} ${x + r} ${y}`, // 左上圆角
        `Z`, // 闭合
      ].join(' ')
    } else {
      // 普通矩形
      pathData = `M ${x} ${y} L ${x + width} ${y} L ${x + width} ${y + height} L ${x} ${
        y + height
      } Z`
    }

    const result = {
      pathData,
      centerX: rect.x() + width / 2,
      centerY: rect.y() + height / 2,
      width,
      height,
    }
    console.log('✅ convertShapeToPath函数转换后result(矩形):', result)
    return result
  }

  /**
   * 圆形转路径 - 使用PathOffsetUtils兼容格式
   */
  private static circleToPath(circle: Konva.Circle): ShapePathData {
    const radius = circle.radius()
    const centerX = 0 // 相对坐标，以原点为中心
    const centerY = 0

    // 使用PathOffsetUtils期望的椭圆路径格式
    // 格式: M(centerX),(centerY) m(-radius),0 a(radius),(radius) 0 1,0 (diameter),0 a(radius),(radius) 0 1,0 (-diameter),0
    const pathData = `M${centerX},${centerY} m-${radius},0 a${radius},${radius} 0 1,0 ${
      radius * 2
    },0 a${radius},${radius} 0 1,0 -${radius * 2},0`

    console.log(`🔧 圆形转路径: radius=${radius}, pathData="${pathData}"`)

    return {
      pathData,
      centerX: circle.x(),
      centerY: circle.y(),
      width: radius * 2,
      height: radius * 2,
    }
  }

  /**
   * 椭圆转路径 - 使用PathOffsetUtils兼容格式
   */
  private static ellipseToPath(ellipse: Konva.Ellipse): ShapePathData {
    const radiusX = ellipse.radiusX()
    const radiusY = ellipse.radiusY()
    const centerX = 0 // 相对坐标，以原点为中心
    const centerY = 0

    // 使用PathOffsetUtils期望的椭圆路径格式
    // 格式: M(centerX),(centerY) m(-radiusX),0 a(radiusX),(radiusY) 0 1,0 (diameterX),0 a(radiusX),(radiusY) 0 1,0 (-diameterX),0
    const pathData = `M${centerX},${centerY} m-${radiusX},0 a${radiusX},${radiusY} 0 1,0 ${
      radiusX * 2
    },0 a${radiusX},${radiusY} 0 1,0 -${radiusX * 2},0`

    console.log(`🔧 椭圆转路径: radiusX=${radiusX}, radiusY=${radiusY}, pathData="${pathData}"`)

    return {
      pathData,
      centerX: ellipse.x(),
      centerY: ellipse.y(),
      width: radiusX * 2,
      height: radiusY * 2,
    }
  }

  /**
   * 正多边形转路径（三角形、五边形、六边形等）
   */
  private static regularPolygonToPath(polygon: Konva.RegularPolygon): ShapePathData {
    const sides = (polygon as any).sides()
    const radius = (polygon as any).radius()

    if (sides < 3) {
      throw new Error('多边形至少需要3条边')
    }

    const points: string[] = []

    // 计算各顶点坐标
    for (let i = 0; i < sides; i++) {
      const angle = (i * 2 * Math.PI) / sides - Math.PI / 2 // 从顶部开始
      const x = radius * Math.cos(angle)
      const y = radius * Math.sin(angle)

      if (i === 0) {
        points.push(`M ${x.toFixed(2)} ${y.toFixed(2)}`)
      } else {
        points.push(`L ${x.toFixed(2)} ${y.toFixed(2)}`)
      }
    }
    points.push('Z') // 闭合路径

    const pathData = points.join(' ')

    return {
      pathData,
      centerX: polygon.x(),
      centerY: polygon.y(),
      width: radius * 2,
      height: radius * 2,
    }
  }

  /**
   * 星形转路径
   */
  private static starToPath(star: Konva.Star): ShapePathData {
    const numPoints = (star as any).numPoints()
    const innerRadius = (star as any).innerRadius()
    const outerRadius = (star as any).outerRadius()

    const points: string[] = []

    // 生成星形的顶点
    for (let i = 0; i < numPoints * 2; i++) {
      const angle = (i * Math.PI) / numPoints - Math.PI / 2 // 从顶部开始
      const radius = i % 2 === 0 ? outerRadius : innerRadius
      const x = radius * Math.cos(angle)
      const y = radius * Math.sin(angle)

      if (i === 0) {
        points.push(`M ${x.toFixed(2)} ${y.toFixed(2)}`)
      } else {
        points.push(`L ${x.toFixed(2)} ${y.toFixed(2)}`)
      }
    }
    points.push('Z') // 闭合路径

    const pathData = points.join(' ')
    const size = outerRadius * 2

    return {
      pathData,
      centerX: star.x(),
      centerY: star.y(),
      width: size,
      height: size,
    }
  }

  /**
   * 直线转路径 - 改进版本，添加调试信息
   */
  private static lineToPath(line: Konva.Line): ShapePathData {
    const points = line.points()
    if (points.length < 4) {
      // 至少需要2个点（4个坐标值）
      throw new Error('直线点数不足')
    }

    let pathData = `M ${points[0]} ${points[1]}` // 移动到起点

    // 添加后续点
    for (let i = 2; i < points.length; i += 2) {
      pathData += ` L ${points[i]} ${points[i + 1]}`
    }

    // 计算边界框
    const minX = Math.min(...points.filter((_, i) => i % 2 === 0))
    const maxX = Math.max(...points.filter((_, i) => i % 2 === 0))
    const minY = Math.min(...points.filter((_, i) => i % 2 === 1))
    const maxY = Math.max(...points.filter((_, i) => i % 2 === 1))

    const result = {
      pathData,
      centerX: line.x() + (minX + maxX) / 2,
      centerY: line.y() + (minY + maxY) / 2,
      width: maxX - minX || 1, // 避免宽度为0
      height: maxY - minY || 1, // 避免高度为0
    }

    console.log(
      `🔧 直线转路径: ${points.length / 2}个点, pathData="${pathData}", 边界框:${result.width}x${
        result.height
      }`
    )

    return result
  }

  /**
   * 路径转路径（已经是路径，直接使用）
   */
  private static pathToPath(path: Konva.Path): ShapePathData {
    const pathData = path.data()
    const clientRect = path.getClientRect()

    return {
      pathData,
      centerX: path.x() + clientRect.width / 2,
      centerY: path.y() + clientRect.height / 2,
      width: clientRect.width,
      height: clientRect.height,
    }
  }

  /**
   * 文本转路径（简化为矩形边框）
   */
  private static textToPath(text: Konva.Text): ShapePathData {
    const width = text.width()
    const height = text.height()

    // 文本转换为边框矩形
    const pathData = `M 0 0 L ${width} 0 L ${width} ${height} L 0 ${height} Z`

    return {
      pathData,
      centerX: text.x() + width / 2,
      centerY: text.y() + height / 2,
      width,
      height,
    }
  }

  /**
   * 检查图形是否支持偏移
   */
  static isSupportedShape(shape: Konva.Shape): boolean {
    return (
      shape instanceof Konva.Rect ||
      shape instanceof Konva.Circle ||
      shape instanceof Konva.Ellipse ||
      shape instanceof Konva.RegularPolygon ||
      shape instanceof Konva.Star ||
      shape instanceof Konva.Line ||
      shape instanceof Konva.Path ||
      shape instanceof Konva.Text
    )
  }

  /**
   * 获取图形类型名称
   */
  static getShapeTypeName(shape: Konva.Shape): string {
    if (shape instanceof Konva.Rect) return '矩形'
    if (shape instanceof Konva.Circle) return '圆形'
    if (shape instanceof Konva.Ellipse) return '椭圆'
    if (shape instanceof Konva.RegularPolygon) {
      const sides = (shape as any).sides()
      if (sides === 3) return '三角形'
      if (sides === 4) return '四边形'
      if (sides === 5) return '五边形'
      if (sides === 6) return '六边形'
      return `${sides}边形`
    }
    if (shape instanceof Konva.Star) return '星形'
    if (shape instanceof Konva.Line) return '直线'
    if (shape instanceof Konva.Path) return '路径'
    if (shape instanceof Konva.Text) return '文本'
    return '未知图形'
  }
}
