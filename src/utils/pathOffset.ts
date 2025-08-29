/**
 * 路径偏移工具 - 使用Clipper2库生成等距内外轮廓
 * 支持SVG路径的内偏移和外偏移，包括复杂图形：矩形、星形、心形、菱形、箭头、多边形等
 */

// import { executePathOffset, JoinType, EndType } from './clipper-wasm-loader'

interface Point {
  x: number
  y: number
}

interface ShapeInfo {
  type:
    | 'rectangle'
    | 'circle'
    | 'ellipse'
    | 'triangle'
    | 'star'
    | 'heart'
    | 'diamond'
    | 'arrow'
    | 'polygon'
    | 'line'
    | 'complex_path'
    | 'unknown'
  bounds?: { minX: number; maxX: number; minY: number; maxY: number }
  center?: { x: number; y: number }
  params?: any
}

export class PathOffsetUtils {
  // 偏移缩放系数：调整UI偏移值(-100到100)到实际像素偏移的比例
  // 可以根据实际视觉效果调整这个值
  private static readonly OFFSET_SCALE = 0.3
  /**
   * 生成路径的偏移轮廓 - 使用Clipper2库
   * @param pathData SVG路径数据
   * @param offset 偏移距离 (正数=外偏移，负数=内偏移)
   * @param strokeWidth 描边宽度，用于计算实际边界
   * @returns 偏移后的路径数据
   */
  static async offsetPath(
    pathData: string,
    offset: number,
    strokeWidth: number = 0
  ): Promise<string> {
    if (!pathData || typeof pathData !== 'string') {
      return pathData || ''
    }

    if (offset === 0) return pathData

    try {
      console.log(`🔧 PathOffset 开始处理 (Clipper2): pathData="${pathData}", offset=${offset}`)

      // 识别图形类型
      const shapeInfo = this.identifyShapeType(pathData)
      console.log(`🔍 识别到图形类型: ${shapeInfo.type}`)

      // 根据图形类型选择处理方法
      return await this.offsetByShapeType(pathData, offset, strokeWidth, shapeInfo)
    } catch (error) {
      console.error('❌ 路径偏移错误:', error)
      return pathData
    }
  }

  /**
   * 识别SVG路径的图形类型
   */
  private static identifyShapeType(pathData: string): ShapeInfo {
    console.log(`🔧 图形识别开始`)

    // 心形检测 - 优先检测，避免被其他检测覆盖
    if (this.isHeart(pathData)) {
      console.log(`🔧 返回心形类型`)
      return {
        type: 'heart',
        bounds: this.calculateBounds(pathData),
      }
    }
    console.log(`🔧 心形检测未通过，继续其他检测`)

    // 椭圆弧检测
    if (/[Aa]/.test(pathData)) {
      // 检查是否为标准圆形 (连续椭圆弧)
      if (this.isStandardCircle(pathData)) {
        return {
          type: 'circle',
          ...this.extractCircleInfo(pathData),
        }
      }
      // 检查是否为标准椭圆
      if (this.isStandardEllipse(pathData)) {
        return {
          type: 'ellipse',
          ...this.extractEllipseInfo(pathData),
        }
      }
    }

    // 矩形检测 (M x y H/L V/L H/L V/L Z 或类似模式)
    if (this.isRectangle(pathData)) {
      return {
        type: 'rectangle',
        ...this.extractRectangleInfo(pathData),
      }
    }

    // 三角形检测 (3个顶点)
    if (this.isTriangle(pathData)) {
      return {
        type: 'triangle',
        bounds: this.calculateBounds(pathData),
      }
    }

    // 星形检测 (10个顶点，内外半径交替)
    if (this.isStar(pathData)) {
      return {
        type: 'star',
        bounds: this.calculateBounds(pathData),
      }
    }

    // 菱形检测 (4个顶点，对称)
    if (this.isDiamond(pathData)) {
      return {
        type: 'diamond',
        bounds: this.calculateBounds(pathData),
      }
    }

    // 箭头检测
    if (this.isArrow(pathData)) {
      return {
        type: 'arrow',
        bounds: this.calculateBounds(pathData),
      }
    }

    // 直线检测
    if (this.isLine(pathData)) {
      return {
        type: 'line',
        bounds: this.calculateBounds(pathData),
      }
    }

    // 多边形检测 (多个L命令组成的闭合图形)
    if (this.isPolygon(pathData)) {
      return {
        type: 'polygon',
        bounds: this.calculateBounds(pathData),
      }
    }

    // 复杂路径 (包含曲线但不是已知形状的路径)
    if (/[CSQTcsqt]/.test(pathData)) {
      console.log(`🔍 发现曲线命令，但不是已知的特殊形状，归类为复杂路径`)
      return {
        type: 'complex_path',
        bounds: this.calculateBounds(pathData),
      }
    }

    return {
      type: 'unknown',
      bounds: this.calculateBounds(pathData),
    }
  }

  /**
   * 根据图形类型进行偏移处理
   */
  private static async offsetByShapeType(
    pathData: string,
    offset: number,
    strokeWidth: number,
    shapeInfo: ShapeInfo
  ): Promise<string> {
    switch (shapeInfo.type) {
      case 'circle':
        return await this.offsetCircle(pathData, offset, strokeWidth)

      case 'ellipse':
        return await this.offsetEllipse(pathData, offset, strokeWidth)

      case 'rectangle':
        return await this.offsetRectangle(pathData, offset, strokeWidth)

      case 'triangle':
      case 'polygon':
        return await this.offsetPolygon(pathData, offset, strokeWidth)

      case 'star':
        return await this.offsetStar(pathData, offset, strokeWidth)

      case 'heart':
        return await this.offsetHeart(pathData, offset, strokeWidth)

      case 'diamond':
        return await this.offsetDiamond(pathData, offset, strokeWidth)

      case 'arrow':
        return await this.offsetArrow(pathData, offset, strokeWidth)

      case 'line':
        return this.offsetLine(pathData, offset, strokeWidth)

      case 'complex_path':
      case 'unknown':
      default:
        return await this.offsetComplexPath(pathData, offset, strokeWidth)
    }
  }

  // ========== 图形类型识别方法 ==========

  /**
   * 检查是否为标准圆形
   */
  private static isStandardCircle(pathData: string): boolean {
    // 检查是否包含椭圆弧命令
    if (!/[Aa]/.test(pathData)) return false

    // 提取所有椭圆弧参数 A rx,ry
    const arcMatches = pathData.match(/[Aa]\s*([\d.-]+)[,\s]+([\d.-]+)/g)
    if (!arcMatches) return false

    // 检查所有椭圆弧的 rx 和 ry 是否相等
    for (const match of arcMatches) {
      const params = match.match(/[Aa]\s*([\d.-]+)[,\s]+([\d.-]+)/)
      if (params) {
        const rx = parseFloat(params[1])
        const ry = parseFloat(params[2])
        // 如果 rx 和 ry 不相等（允许小的误差），则不是圆形
        if (Math.abs(rx - ry) > 0.001) {
          console.log(
            `🔍 椭圆弧检测: rx=${rx}, ry=${ry}, 差值=${Math.abs(rx - ry)} > 0.001 -> 椭圆`
          )
          return false
        }
      }
    }

    console.log(`🔍 椭圆弧检测: 所有弧的rx==ry -> 圆形`)
    return true
  }

  /**
   * 检查是否为标准椭圆
   */
  private static isStandardEllipse(pathData: string): boolean {
    // 椭圆模式: M cx+rx,cy A rx,ry ... (两个椭圆弧，rx!=ry)
    return /[Aa]/.test(pathData) && !this.isStandardCircle(pathData)
  }

  /**
   * 检查是否为矩形
   */
  private static isRectangle(pathData: string): boolean {
    // 矩形模式: M x y H/L V/L H/L V/L Z 或 M x y L L L L Z (4个顶点)
    const rectPattern1 = /M[\d.-]+[\s,][\d.-]+\s*H[\d.-]+\s*V[\d.-]+\s*H[\d.-]+\s*Z/i
    const rectPattern2 =
      /M[\d.-]+[\s,][\d.-]+\s*L[\d.-]+[\s,][\d.-]+\s*L[\d.-]+[\s,][\d.-]+\s*L[\d.-]+[\s,][\d.-]+\s*Z/i
    const rectPattern3 = /M[\d.-]+[\s,][\d.-]+\s*H[\d.-]+\s*V[\d.-]+\s*H[\d.-]+\s*V[\d.-]+\s*Z/i

    return rectPattern1.test(pathData) || rectPattern2.test(pathData) || rectPattern3.test(pathData)
  }

  /**
   * 检查是否为三角形
   */
  private static isTriangle(pathData: string): boolean {
    // 三角形: M + 2个L + Z (3个顶点)
    const points = this.parsePathToPoints(pathData)
    return points.length >= 3 && points.length <= 4
  }

  /**
   * 检查是否为星形
   */
  private static isStar(pathData: string): boolean {
    // 星形: 通常有10个顶点 (5个外顶点 + 5个内顶点)
    const points = this.parsePathToPoints(pathData)
    if (points.length < 8 || points.length > 12) return false

    // 检查是否有内外半径交替的模式
    if (points.length >= 10) {
      const center = this.calculateCenter(points)
      const distances = points.map(p => Math.hypot(p.x - center.x, p.y - center.y))

      // 检查距离是否呈现交替模式
      let hasAlternating = true
      for (let i = 1; i < distances.length - 1; i += 2) {
        if (distances[i] >= distances[i - 1] || distances[i] >= distances[i + 1]) {
          hasAlternating = false
          break
        }
      }
      return hasAlternating
    }
    return false
  }

  /**
   * 检查是否为心形
   */
  private static isHeart(pathData: string): boolean {
    console.log(`🔧 心形检测: 开始检查`)

    // 检查是否包含贝塞尔曲线命令
    const curveMatcher = /C\s*[\d\s,.-]+/gi
    const curves = pathData.match(curveMatcher) || []
    const curveCount = curves.length

    console.log(`🔧 心形检测: 发现${curveCount}个贝塞尔曲线`)

    // 心形特征：包含3-4个贝塞尔曲线
    if (curveCount >= 3 && curveCount <= 5) {
      console.log(`🔧 心形检测: 曲线数量符合条件`)

      // 检查是否有心形的大致轮廓特征
      const bounds = this.calculateBounds(pathData)
      if (bounds) {
        const width = bounds.maxX - bounds.minX
        const height = bounds.maxY - bounds.minY
        const aspectRatio = height / width

        console.log(
          `🔧 心形检测: 宽=${width.toFixed(1)}, 高=${height.toFixed(1)}, 比例=${aspectRatio.toFixed(
            2
          )}`
        )

        // 心形高宽比通常在0.7-1.5之间（放宽条件）
        if (aspectRatio > 0.7 && aspectRatio < 1.5) {
          console.log(`✅ 心形识别成功: ${curveCount}个曲线，高宽比=${aspectRatio.toFixed(2)}`)
          return true
        } else {
          console.log(`❌ 心形检测: 高宽比不符合 ${aspectRatio.toFixed(2)} (需要0.7-1.5)`)
        }
      } else {
        console.log(`❌ 心形检测: 无法计算边界`)
      }
    } else {
      console.log(`❌ 心形检测: 曲线数量不符合 ${curveCount} (需要3-5个)`)
    }

    console.log(`❌ 心形检测: 失败`)
    return false
  }

  /**
   * 检查是否为菱形
   */
  private static isDiamond(pathData: string): boolean {
    // 菱形: 4个顶点，呈对称分布
    const points = this.parsePathToPoints(pathData)
    if (points.length !== 4 && points.length !== 5) return false

    const validPoints = points.length === 5 ? points.slice(0, 4) : points
    const center = this.calculateCenter(validPoints)

    // 检查4个顶点是否大致等距
    const distances = validPoints.map(p => Math.hypot(p.x - center.x, p.y - center.y))
    const avgDistance = distances.reduce((a, b) => a + b) / distances.length
    const maxDeviation = Math.max(...distances.map(d => Math.abs(d - avgDistance)))

    return maxDeviation / avgDistance < 0.1 // 允许10%的偏差
  }

  /**
   * 检查是否为箭头
   */
  private static isArrow(pathData: string): boolean {
    // 箭头通常有7-8个顶点，包含箭头杆和箭头
    const points = this.parsePathToPoints(pathData)
    return points.length >= 7 && points.length <= 9
  }

  /**
   * 检查是否为直线
   */
  private static isLine(pathData: string): boolean {
    // 直线: M + L (只有两个点，无Z)
    const hasZ = /[Zz]/.test(pathData)
    const points = this.parsePathToPoints(pathData)
    return !hasZ && points.length === 2
  }

  /**
   * 检查是否为多边形
   */
  private static isPolygon(pathData: string): boolean {
    // 多边形: M + 多个L + Z，且不符合其他特殊形状
    const points = this.parsePathToPoints(pathData)
    const hasZ = /[Zz]/.test(pathData)
    return hasZ && points.length >= 3 && !/[CSQTcsqtAa]/.test(pathData)
  }

  // ========== 信息提取方法 ==========

  /**
   * 提取圆形信息
   */
  private static extractCircleInfo(pathData: string): any {
    // 从椭圆弧命令中提取圆心和半径
    // 格式: M cx,cy m-r,0 a r,r ... 表示中心在(cx,cy)，半径为r
    const match = pathData.match(
      /M([\d.-]+),([\d.-]+)\s+[Mm]([+-]?[\d.-]+),([+-]?[\d.-]+)\s+[Aa]([\d.-]+),([\d.-]+)/
    )
    if (match) {
      const startX = parseFloat(match[1])
      const startY = parseFloat(match[2])
      const moveX = parseFloat(match[3])
      const moveY = parseFloat(match[4])
      const radius = parseFloat(match[5])

      // 对于标准圆形，M 是中心点，m 移动到圆周上的起始点
      // 所以中心点就是 M 的坐标，半径从 m 的偏移量计算
      const centerX = startX
      const centerY = startY
      const actualRadius = Math.abs(moveX) || Math.abs(moveY) || radius

      console.log(`🔍 圆形信息解析: center=(${centerX},${centerY}), radius=${actualRadius}`)
      return {
        center: { x: centerX, y: centerY },
        params: { radius: actualRadius },
      }
    }
    return {}
  }

  /**
   * 提取椭圆信息
   */
  private static extractEllipseInfo(pathData: string): any {
    // 格式: M cx,cy m-rx,0 a rx,ry ... 表示中心在(cx,cy)，长短轴为rx,ry
    const match = pathData.match(
      /M([\d.-]+),([\d.-]+)\s+[Mm]([+-]?[\d.-]+),([+-]?[\d.-]+)\s+[Aa]([\d.-]+),([\d.-]+)/
    )
    if (match) {
      const startX = parseFloat(match[1])
      const startY = parseFloat(match[2])
      const moveX = parseFloat(match[3])
      const moveY = parseFloat(match[4])
      const rx = parseFloat(match[5])
      const ry = parseFloat(match[6])

      // 对于标准椭圆，M 是中心点，m 移动到椭圆周上的起始点
      // 所以中心点就是 M 的坐标，半径从 a 命令的参数获取
      const centerX = startX
      const centerY = startY
      const actualRx = Math.abs(moveX) || rx // 优先使用移动距离，否则使用弧参数
      const actualRy = Math.abs(moveY) || ry // 同样处理Y方向的移动

      console.log(`🔍 椭圆信息解析: center=(${centerX},${centerY}), rx=${actualRx}, ry=${actualRy}`)
      return {
        center: { x: centerX, y: centerY },
        params: { rx: actualRx, ry: actualRy },
      }
    }
    return {}
  }

  /**
   * 生成标准椭圆路径
   */
  private static generateEllipsePath(cx: number, cy: number, rx: number, ry: number): string {
    // 生成标准椭圆路径: M cx+rx,cy A rx,ry 0 1,0 cx-rx,cy A rx,ry 0 1,0 cx+rx,cy Z
    // 这是SVG标准的椭圆路径表示方法，使用两个半椭圆弧组成完整椭圆
    return `M${(cx + rx).toFixed(2)},${cy.toFixed(2)} A${rx.toFixed(2)},${ry.toFixed(2)} 0 1,0 ${(
      cx - rx
    ).toFixed(2)},${cy.toFixed(2)} A${rx.toFixed(2)},${ry.toFixed(2)} 0 1,0 ${(cx + rx).toFixed(
      2
    )},${cy.toFixed(2)} Z`
  }

  /**
   * 提取矩形信息
   */
  private static extractRectangleInfo(pathData: string): any {
    const bounds = this.calculateBounds(pathData)
    return {
      bounds,
      params: bounds
        ? {
            width: bounds.maxX - bounds.minX,
            height: bounds.maxY - bounds.minY,
          }
        : {},
    }
  }

  // ========== 各类型图形偏移方法 ==========

  /**
   * 圆形偏移 - 使用数学公式直接计算圆形偏移
   */
  private static async offsetCircle(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): Promise<string> {
    console.log(`🔧 圆形偏移: 使用数学公式直接计算，offset=${offset}`)

    try {
      // 提取圆形参数
      const circleInfo = this.extractCircleInfo(pathData)
      if (!circleInfo.center || !circleInfo.params) {
        console.warn('⚠️ 无法提取圆形参数，回退到复杂路径处理')
        return await this.offsetComplexPath(pathData, offset, strokeWidth)
      }

      const { center, params } = circleInfo
      const { radius } = params

      // 计算实际偏移量
      const scaledOffset = offset * this.OFFSET_SCALE
      const halfStroke = strokeWidth / 2
      const actualOffset = scaledOffset > 0 ? scaledOffset + halfStroke : scaledOffset - halfStroke

      // 计算新的圆形半径
      const newRadius = Math.max(0.1, radius + actualOffset) // 防止半径为负

      console.log(
        `📐 圆形偏移计算: center=(${center.x},${center.y}), radius=${radius}->${newRadius}`
      )

      // 生成新的标准圆形路径（圆形是特殊的椭圆，rx=ry=radius）
      const newPathData = this.generateEllipsePath(center.x, center.y, newRadius, newRadius)

      console.log(`✅ 数学圆形偏移完成: ${newPathData}`)
      return newPathData
    } catch (error) {
      console.warn('⚠️ 数学圆形偏移失败，回退到复杂路径处理:', error)
      return await this.offsetComplexPath(pathData, offset, strokeWidth)
    }
  }

  /**
   * 椭圆偏移 - 使用数学公式直接计算椭圆偏移
   */
  private static async offsetEllipse(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): Promise<string> {
    console.log(`🔧 椭圆偏移: 使用数学公式直接计算，offset=${offset}`)

    try {
      // 提取椭圆参数
      const ellipseInfo = this.extractEllipseInfo(pathData)
      if (!ellipseInfo.center || !ellipseInfo.params) {
        console.warn('⚠️ 无法提取椭圆参数，回退到复杂路径处理')
        return await this.offsetComplexPath(pathData, offset, strokeWidth)
      }

      const { center, params } = ellipseInfo
      const { rx, ry } = params

      // 计算实际偏移量
      const scaledOffset = offset * this.OFFSET_SCALE
      const halfStroke = strokeWidth / 2
      const actualOffset = scaledOffset > 0 ? scaledOffset + halfStroke : scaledOffset - halfStroke

      // 计算新的椭圆半径
      const newRx = Math.max(0.1, rx + actualOffset) // 防止半径为负
      const newRy = Math.max(0.1, ry + actualOffset) // 防止半径为负

      console.log(
        `📐 椭圆偏移计算: center=(${center.x},${center.y}), rx=${rx}->${newRx}, ry=${ry}->${newRy}`
      )

      // 生成新的标准椭圆路径
      const newPathData = this.generateEllipsePath(center.x, center.y, newRx, newRy)

      console.log(`✅ 数学椭圆偏移完成: ${newPathData}`)
      return newPathData
    } catch (error) {
      console.warn('⚠️ 数学椭圆偏移失败，回退到复杂路径处理:', error)
      return await this.offsetComplexPath(pathData, offset, strokeWidth)
    }
  }

  /**
   * 矩形偏移 - 使用通用Clipper2方法
   */
  private static async offsetRectangle(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): Promise<string> {
    return await this.offsetPolygon(pathData, offset, strokeWidth)
  }

  /**
   * 多边形偏移 - 使用通用Clipper2方法
   */
  private static async offsetPolygon(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): Promise<string> {
    return await this.offsetComplexPath(pathData, offset, strokeWidth)
  }

  /**
   * 星形偏移 - 使用Clipper2
   */
  private static async offsetStar(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): Promise<string> {
    return await this.offsetComplexPath(pathData, offset, strokeWidth)
  }

  /**
   * 心形偏移 - 统一使用Clipper2算法
   */
  private static async offsetHeart(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): Promise<string> {
    console.log(`🔧 心形偏移: 使用Clipper2统一算法，offset=${offset}`)
    return await this.offsetComplexPath(pathData, offset, strokeWidth)
  }

  /**
   * 菱形偏移 - 使用Clipper2
   */
  private static async offsetDiamond(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): Promise<string> {
    return await this.offsetComplexPath(pathData, offset, strokeWidth)
  }

  /**
   * 箭头偏移 - 使用Clipper2
   */
  private static async offsetArrow(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): Promise<string> {
    return await this.offsetComplexPath(pathData, offset, strokeWidth)
  }

  /**
   * 直线偏移 - 转换为矩形
   */
  private static offsetLine(pathData: string, offset: number, strokeWidth: number): string {
    try {
      const points = this.parsePathToPoints(pathData)
      if (points.length < 2) return pathData

      const [p1, p2] = points
      const dx = p2.x - p1.x
      const dy = p2.y - p1.y
      const length = Math.hypot(dx, dy)

      if (length === 0) return pathData

      // 计算线段的法向量
      const nx = -dy / length
      const ny = dx / length

      // 应用统一的偏移缩放系数
      const scaledOffset = offset * this.OFFSET_SCALE

      // 计算偏移距离，保持正负号以确保方向正确
      const halfStroke = strokeWidth / 2
      const totalOffset = Math.abs(scaledOffset) + halfStroke

      // 构建矩形路径
      const hw = totalOffset / 2
      const rectPoints = [
        { x: p1.x + nx * hw, y: p1.y + ny * hw },
        { x: p2.x + nx * hw, y: p2.y + ny * hw },
        { x: p2.x - nx * hw, y: p2.y - ny * hw },
        { x: p1.x - nx * hw, y: p1.y - ny * hw },
      ]

      return this.pointsToPath(rectPoints)
    } catch (error) {
      console.warn('⚠️ 直线偏移失败:', error)
      return pathData
    }
  }

  /**
   * 复杂路径偏移 - 统一使用Clipper2算法
   */
  private static async offsetComplexPath(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): Promise<string> {
    try {
      console.log(`🔧 使用Clipper2进行复杂路径偏移: pathData="${pathData}", offset=${offset}`)

      // 使用shape-converter中的复杂路径解析器，支持贝塞尔曲线
      const { parseComplexPathData } = await import('./shape-converter')
      const scale = 1 // 暂时不缩放，保持原始精度
      const clipperPaths = parseComplexPathData(pathData, scale)

      console.log(`🔧 路径解析结果: 找到${clipperPaths.length}个路径`)
      clipperPaths.forEach((path, index) => {
        console.log(`🔧 路径${index}: ${path.points?.length || 0}个点`)
      })

      if (clipperPaths.length === 0) {
        console.warn(`⚠️ 路径解析失败: 未找到有效路径`)
        return pathData
      }

      // 找到包含最多点的路径
      let bestPath = clipperPaths[0]
      for (let i = 1; i < clipperPaths.length; i++) {
        if (
          clipperPaths[i].points &&
          clipperPaths[i].points.length > (bestPath.points?.length || 0)
        ) {
          bestPath = clipperPaths[i]
        }
      }

      if (!bestPath.points || bestPath.points.length < 3) {
        console.warn(`⚠️ 最佳路径点数不足: ${bestPath.points?.length || 0}个点（需要至少3个）`)
        // 尝试合并所有路径的点
        const allPathPoints = clipperPaths.flatMap(p => p.points || [])
        if (allPathPoints.length >= 3) {
          console.log(`🔧 尝试使用合并的路径点: ${allPathPoints.length}个点`)
          bestPath = { points: allPathPoints }
        } else {
          return pathData
        }
      }

      // 转换为Point[]格式
      const allPoints = bestPath.points.map(p => ({ x: p.x, y: p.y }))
      console.log(`🔧 使用复杂路径解析器: 解析出${allPoints.length}个顶点`)

      // 过滤重复的顶点
      const points = this.removeDuplicatePoints(allPoints)
      if (points.length < 3) {
        console.warn(`⚠️ 去重后顶点不足: ${allPoints.length} -> ${points.length}`)
        return pathData
      }

      console.log(`🔧 顶点处理: ${allPoints.length} -> ${points.length}个顶点`)

      // 调整偏移值
      const scaledOffset = offset * this.OFFSET_SCALE
      const halfStroke = strokeWidth / 2
      const actualOffset = scaledOffset > 0 ? scaledOffset + halfStroke : scaledOffset - halfStroke

      console.log(
        `🔧 偏移参数: offset=${offset} -> scaledOffset=${scaledOffset.toFixed(
          1
        )} -> actualOffset=${actualOffset.toFixed(1)}`
      )

      // 使用Clipper2进行偏移
      try {
        const result = await this.executeClipper2Offset(points, actualOffset)
        if (result && result.trim()) {
          console.log(`✅ Clipper2偏移成功: ${result.substring(0, 100)}...`)
          return result
        }
      } catch (clipperError) {
        console.warn('⚠️ Clipper2偏移失败，回退到简单算法:', clipperError)
      }

      // 回退到简单偏移算法
      const offsetPoints = this.generateSimpleOffset(points, actualOffset)
      return this.pointsToPath(offsetPoints)
    } catch (error) {
      console.warn('⚠️ 复杂路径偏移失败:', error)
      return pathData
    }
  }

  // ========== 辅助函数 ==========

  /**
   * 计算路径边界框
   */
  private static calculateBounds(
    pathData: string
  ): { minX: number; maxX: number; minY: number; maxY: number } | undefined {
    try {
      const points = this.parsePathToPoints(pathData)
      if (points.length === 0) return undefined

      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity

      points.forEach(p => {
        minX = Math.min(minX, p.x)
        maxX = Math.max(maxX, p.x)
        minY = Math.min(minY, p.y)
        maxY = Math.max(maxY, p.y)
      })

      return { minX, maxX, minY, maxY }
    } catch (error) {
      console.warn('⚠️ 计算边界框失败:', error)
      return undefined
    }
  }

  /**
   * 计算点集的几何中心
   */
  private static calculateCenter(points: Point[]): Point {
    if (points.length === 0) return { x: 0, y: 0 }

    const sum = points.reduce(
      (acc, p) => ({
        x: acc.x + p.x,
        y: acc.y + p.y,
      }),
      { x: 0, y: 0 }
    )

    return {
      x: sum.x / points.length,
      y: sum.y / points.length,
    }
  }

  /**
   * 构建圆形路径
   */
  // private static buildCirclePath(centerX: number, centerY: number, radius: number): string {
  //   return `M${centerX + radius},${centerY} A${radius},${radius} 0 1,0 ${centerX - radius},${centerY} A${radius},${radius} 0 1,0 ${centerX + radius},${centerY}Z`
  // }

  /**
   * 构建椭圆路径
   */
  // private static buildEllipsePath(centerX: number, centerY: number, rx: number, ry: number): string {
  //   return `M${centerX + rx},${centerY} A${rx},${ry} 0 1,0 ${centerX - rx},${centerY} A${rx},${ry} 0 1,0 ${centerX + rx},${centerY}Z`
  // }

  /**
   * 计算多边形的有向面积，用于判断绘制方向
   * 正值=逆时针，负值=顺时针
   */
  private static calculateSignedArea(points: Point[]): number {
    if (points.length < 3) return 0

    let area = 0
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length
      area += points[i].x * points[j].y
      area -= points[j].x * points[i].y
    }
    return area / 2
  }

  /**
   * 优化的偏移算法 - 修复方向问题
   */
  private static generateSimpleOffset(points: Point[], offset: number): Point[] {
    if (points.length < 3) return points

    const offsetPoints: Point[] = []
    const n = points.length

    // 检测多边形的绘制方向
    const signedArea = this.calculateSignedArea(points)
    // 在SVG坐标系中（Y轴向下），有向面积的含义与数学坐标系相反
    // 正值 = 视觉上的顺时针，负值 = 视觉上的逆时针
    const isClockwise = signedArea > 0

    console.log(`🌟 偏移算法: 处理 ${n} 个顶点，偏移距离 ${offset}`)
    console.log(
      `🌟 多边形方向: ${isClockwise ? '顺时针' : '逆时针'}, 有向面积=${signedArea.toFixed(2)}`
    )
    console.log(
      `🌟 法向量计算: ${isClockwise ? '顺时针用右转90度' : '逆时针用左转90度'} 确保指向外部`
    )
    console.log(`🌟 验证: 正偏移值应该让图形外扩，负偏移值应该让图形内缩`)

    for (let i = 0; i < n; i++) {
      const prev = points[(i - 1 + n) % n]
      const curr = points[i]
      const next = points[(i + 1) % n]

      console.log(`🌟 顶点 ${i}: 当前(${curr.x.toFixed(2)}, ${curr.y.toFixed(2)})`)

      // 计算两个边的向量
      const v1 = { x: curr.x - prev.x, y: curr.y - prev.y }
      const v2 = { x: next.x - curr.x, y: next.y - curr.y }

      const len1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y)
      const len2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y)

      // 如果存在零长度边，跳过该顶点避免算法错误
      if (len1 === 0 || len2 === 0) {
        console.log(`🌟 顶点 ${i}: 存在零长度边，跳过该顶点`)
        continue
      }

      // 计算法向量 - 在SVG坐标系中确保指向外部
      // SVG坐标系Y轴向下，需要重新分析法向量方向
      let n1x, n1y, n2x, n2y

      if (isClockwise) {
        // 顺时针多边形：在SVG坐标系中，外法向量是右转90度 (dx,dy) -> (dy, -dx)
        n1x = v1.y / len1
        n1y = -v1.x / len1
        n2x = v2.y / len2
        n2y = -v2.x / len2
      } else {
        // 逆时针多边形：在SVG坐标系中，外法向量是左转90度 (dx,dy) -> (-dy, dx)
        n1x = -v1.y / len1
        n1y = v1.x / len1
        n2x = -v2.y / len2
        n2y = v2.x / len2
      }

      // 计算角度和凹凸性
      const cross = v1.x * v2.y - v1.y * v2.x
      let isConvex

      if (isClockwise) {
        isConvex = cross < 0 // 顺时针：负叉积为凸角（右转）
      } else {
        isConvex = cross > 0 // 逆时针：正叉积为凸角（左转）
      }

      const angle = Math.atan2(cross, v1.x * v2.x + v1.y * v2.y)

      console.log(
        `🌟 顶点 ${i}: ${isConvex ? '凸角' : '凹角'}, 角度=${((angle * 180) / Math.PI).toFixed(
          1
        )}°, 叉积=${cross.toFixed(2)}`
      )

      // 使用角平分线方法计算偏移方向
      let bisectorX = n1x + n2x
      let bisectorY = n1y + n2y

      const bisectorLen = Math.sqrt(bisectorX * bisectorX + bisectorY * bisectorY)

      if (bisectorLen < 1e-10) {
        // 角平分线为零（180度角），使用垂直于边的方向
        bisectorX = n1x
        bisectorY = n1y
        console.log(`🌟 顶点 ${i}: 使用边法向量`)
      } else {
        // 标准化角平分线
        bisectorX /= bisectorLen
        bisectorY /= bisectorLen

        // 先使用简单的角平分线偏移，不做复杂的缩放计算
        console.log(
          `🌟 顶点 ${i}: 角平分线方向=(${bisectorX.toFixed(3)}, ${bisectorY.toFixed(
            3
          )}) - 应指向外部`
        )
        console.log(
          `🌟 顶点 ${i}: 外法向量1=(${n1x.toFixed(3)}, ${n1y.toFixed(3)}), 外法向量2=(${n2x.toFixed(
            3
          )}, ${n2y.toFixed(3)})`
        )

        const offsetDist = offset
        const newX = curr.x + bisectorX * offsetDist
        const newY = curr.y + bisectorY * offsetDist
        console.log(
          `🌟 顶点 ${i}: 原位置(${curr.x.toFixed(2)}, ${curr.y.toFixed(
            2
          )}) -> 新位置(${newX.toFixed(2)}, ${newY.toFixed(2)})`
        )

        offsetPoints.push({
          x: curr.x + bisectorX * offset,
          y: curr.y + bisectorY * offset,
        })
        continue
      }

      // 应用基本偏移
      offsetPoints.push({
        x: curr.x + bisectorX * offset,
        y: curr.y + bisectorY * offset,
      })
    }

    console.log(`🌟 偏移完成: 输入 ${n} 个顶点，输出 ${offsetPoints.length} 个顶点`)
    return offsetPoints
  }

  /**
   * 生成心形偏移轮廓
   */
  /* private static generateHeartOffset(centerX: number, centerY: number, width: number, height: number, offset: number): Point[] {
    const points: Point[] = []
    const segments = 64 // 使用足够的段数来获得平滑的心形
    
    // 限制偏移距离，避免过度变形
    const maxOffset = Math.min(width, height) * 0.45 // 最大偏移为较小边的45%
    const limitedOffset = Math.max(-maxOffset, Math.min(maxOffset, offset))
    
    if (Math.abs(offset) !== Math.abs(limitedOffset)) {
      console.log(`⚠️ 心形偏移距离${offset.toFixed(1)}过大，限制为${limitedOffset.toFixed(1)}`)
    }
    
    console.log(`🔧 心形偏移: 开始生成 中心(${centerX}, ${centerY}), 尺寸${width}x${height}, 偏移${limitedOffset.toFixed(1)}`)
    
    // 心形参数方程：
    // x = 16 * sin³(t)  
    // y = 13*cos(t) - 5*cos(2t) - 2*cos(3t) - cos(4t)
    
    // 首先生成标准心形点
    const basePoints: Point[] = []
    for (let i = 0; i < segments; i++) {
      const t = (i * 2 * Math.PI) / segments
      
      // 标准心形参数方程
      const x = 16 * Math.pow(Math.sin(t), 3)
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
      
      basePoints.push({ x, y })
    }
    
    // 计算标准心形的边界
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    basePoints.forEach(p => {
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y)  
      maxY = Math.max(maxY, p.y)
    })
    
    const standardWidth = maxX - minX
    const standardHeight = maxY - minY
    const standardCenterX = (minX + maxX) / 2
    const standardCenterY = (minY + maxY) / 2
    
    // 计算缩放比例
    const scaleX = width / standardWidth
    const scaleY = height / standardHeight
    
    console.log(`🔧 心形参数: 标准尺寸${standardWidth.toFixed(1)}x${standardHeight.toFixed(1)}, 缩放${scaleX.toFixed(2)}x${scaleY.toFixed(2)}`)
    
    // 先将标准心形缩放并平移到目标位置，再计算偏移
    const targetPoints: Point[] = []
    for (let i = 0; i < segments; i++) {
      const curr = basePoints[i]
      const targetX = centerX + (curr.x - standardCenterX) * scaleX
      const targetY = centerY + (curr.y - standardCenterY) * scaleY
      targetPoints.push({ x: targetX, y: targetY })
    }
    
    // 首先确定心形的绘制方向（通过计算有向面积）
    let signedArea = 0
    for (let i = 0; i < segments; i++) {
      const curr = targetPoints[i]
      const next = targetPoints[(i + 1) % segments]
      signedArea += curr.x * next.y - next.x * curr.y
    }
    signedArea /= 2
    const isClockwise = signedArea < 0 // SVG坐标系中，负面积表示顺时针
    
    console.log(`🔧 心形方向: ${isClockwise ? '顺时针' : '逆时针'}, 有向面积=${signedArea.toFixed(2)}`)
    
    // 在目标尺寸下计算偏移
    for (let i = 0; i < segments; i++) {
      const curr = targetPoints[i]
      const next = targetPoints[(i + 1) % segments]
      const prev = targetPoints[(i - 1 + segments) % segments]
      
      // 计算切向量（前向差分）
      const tx = next.x - prev.x  
      const ty = next.y - prev.y
      const tLen = Math.sqrt(tx * tx + ty * ty)
      
      if (tLen > 0) {
        // 计算法向量，确保指向外部
        let nx, ny
        if (isClockwise) {
          // 顺时针：右转90度得到外法向量
          nx = ty / tLen
          ny = -tx / tLen
        } else {
          // 逆时针：左转90度得到外法向量  
          nx = -ty / tLen
          ny = tx / tLen
        }
        
        // 验证法向量方向：应该指向远离心形几何中心的方向
        const toCenterX = centerX - curr.x
        const toCenterY = centerY - curr.y
        const dotProduct = nx * toCenterX + ny * toCenterY
        
        // 如果点积为正，说明法向量指向中心，需要翻转
        if (dotProduct > 0) {
          nx = -nx
          ny = -ny
        }
        
        // 应用限制后的偏移
        const finalX = curr.x + nx * limitedOffset
        const finalY = curr.y + ny * limitedOffset
        
        points.push({ x: finalX, y: finalY })
        
        // 输出前几个点的调试信息
        if (i < 3) {
          console.log(`🔧 点${i}: (${curr.x.toFixed(1)}, ${curr.y.toFixed(1)}) 法向量(${nx.toFixed(3)}, ${ny.toFixed(3)}) -> (${finalX.toFixed(1)}, ${finalY.toFixed(1)})`)
        }
      } else {
        // 如果切向量为零，沿径向偏移
        const radialX = curr.x - centerX
        const radialY = curr.y - centerY
        const radialLen = Math.sqrt(radialX * radialX + radialY * radialY)
        
        if (radialLen > 0) {
          const finalX = curr.x + (radialX / radialLen) * limitedOffset
          const finalY = curr.y + (radialY / radialLen) * limitedOffset
          points.push({ x: finalX, y: finalY })
        } else {
          points.push({ x: curr.x, y: curr.y })
        }
      }
    }
    
    console.log(`🔧 心形偏移: 生成${points.length}个偏移点，实际偏移距离=${limitedOffset.toFixed(1)}`)
    return points
  } */

  /**
   * 移除重复的点，避免零长度边
   */
  private static removeDuplicatePoints(points: Point[], tolerance = 0.001): Point[] {
    if (points.length <= 1) return points

    const uniquePoints: Point[] = []

    for (let i = 0; i < points.length; i++) {
      const curr = points[i]
      const next = points[(i + 1) % points.length]

      // 检查当前点与下一个点是否重复
      const dx = Math.abs(curr.x - next.x)
      const dy = Math.abs(curr.y - next.y)

      if (dx > tolerance || dy > tolerance) {
        uniquePoints.push(curr)
      }
    }

    // 额外检查：如果首尾点重复，移除最后一个点
    if (uniquePoints.length > 1) {
      const first = uniquePoints[0]
      const last = uniquePoints[uniquePoints.length - 1]
      const dx = Math.abs(first.x - last.x)
      const dy = Math.abs(first.y - last.y)

      if (dx <= tolerance && dy <= tolerance) {
        uniquePoints.pop()
      }
    }

    return uniquePoints
  }

  /**
   * 将点数组转换为SVG路径
   */
  private static pointsToPath(points: Point[]): string {
    if (points.length === 0) return ''

    let path = `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`

    for (let i = 1; i < points.length; i++) {
      path += `L${points[i].x.toFixed(2)},${points[i].y.toFixed(2)}`
    }

    path += 'Z'
    return path
  }

  /**
   * 解析SVG路径为点序列
   */
  private static parsePathToPoints(pathData: string): Point[] {
    const points: Point[] = []

    // 规范化路径数据
    const normalizedPath = pathData
      .replace(/[MLHVCSQTAZmlhvcsqtaz]/g, ' $& ')
      .replace(/,/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

    const tokens = normalizedPath.split(' ')
    let currentX = 0
    let currentY = 0
    let startX = 0
    let startY = 0
    let i = 0

    while (i < tokens.length) {
      const command = tokens[i]

      switch (command.toUpperCase()) {
        case 'M': {
          const x = parseFloat(tokens[i + 1]) || 0
          const y = parseFloat(tokens[i + 2]) || 0

          if (command === 'M') {
            currentX = x
            currentY = y
          } else {
            currentX += x
            currentY += y
          }

          startX = currentX
          startY = currentY
          points.push({ x: currentX, y: currentY })
          i += 3
          break
        }

        case 'L': {
          const x = parseFloat(tokens[i + 1]) || 0
          const y = parseFloat(tokens[i + 2]) || 0

          if (command === 'L') {
            currentX = x
            currentY = y
          } else {
            currentX += x
            currentY += y
          }

          points.push({ x: currentX, y: currentY })
          i += 3
          break
        }

        case 'H': {
          const x = parseFloat(tokens[i + 1]) || 0
          if (command === 'H') {
            currentX = x
          } else {
            currentX += x
          }
          points.push({ x: currentX, y: currentY })
          i += 2
          break
        }

        case 'V': {
          const y = parseFloat(tokens[i + 1]) || 0
          if (command === 'V') {
            currentY = y
          } else {
            currentY += y
          }
          points.push({ x: currentX, y: currentY })
          i += 2
          break
        }

        case 'C': {
          // 三次贝塞尔曲线，简化为直线处理
          const x = parseFloat(tokens[i + 5]) || 0
          const y = parseFloat(tokens[i + 6]) || 0

          if (command === 'C') {
            currentX = x
            currentY = y
          } else {
            currentX += x
            currentY += y
          }

          points.push({ x: currentX, y: currentY })
          i += 7
          break
        }

        case 'Q': {
          // 二次贝塞尔曲线，简化为直线处理
          const x = parseFloat(tokens[i + 3]) || 0
          const y = parseFloat(tokens[i + 4]) || 0

          if (command === 'Q') {
            currentX = x
            currentY = y
          } else {
            currentX += x
            currentY += y
          }

          points.push({ x: currentX, y: currentY })
          i += 5
          break
        }

        case 'Z':
        case 'z':
          // 对于闭合路径，通常不需要重复添加起始点，因为算法会自动处理循环
          // 但是要记录这是一个闭合路径
          console.log(
            `🔍 路径闭合: Z命令，当前点(${currentX.toFixed(2)}, ${currentY.toFixed(
              2
            )})，起始点(${startX.toFixed(2)}, ${startY.toFixed(2)})`
          )
          i += 1
          break

        default:
          i += 1
          break
      }
    }

    console.log(`🔍 路径解析完成: 从 "${pathData}" 解析出 ${points.length} 个顶点`)
    points.forEach((p, i) => {
      console.log(`🔍 顶点 ${i}: (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`)
    })

    return points
  }

  /**
   * 使用Clipper2执行路径偏移
   */
  private static async executeClipper2Offset(points: Point[], offset: number): Promise<string> {
    try {
      // 动态导入Clipper2偏移模块
      const { executePathOffset, JoinType, EndType } = await import('./clipper-offset-loader')

      // 转换点数据为Clipper2格式
      const scale = 10000 // 使用更高的精度
      const clipperPath = {
        paths: [
          {
            points: points.map(p => ({
              x: Math.round(p.x * scale),
              y: Math.round(p.y * scale),
            })),
          },
        ],
      }

      console.log(`🔧 Clipper2偏移输入: ${points.length}个点, offset=${offset}, scale=${scale}`)

      // 执行Clipper2偏移，使用极小的弧形容差保留所有几何细节
      const resultJson = await executePathOffset(
        JSON.stringify(clipperPath),
        Math.round(offset * scale), // 偏移值也需要缩放
        JoinType.Round, // 圆角连接
        EndType.Polygon, // 多边形端点
        2.0, // 斜接限制
        0.01 // 极小弧形容差，保留最多细节
      )

      console.log(`🔧 Clipper2偏移完成`)

      // 解析结果并统计点数变化
      const result = JSON.parse(resultJson)
      const outputPoints =
        result.paths && result.paths[0] && result.paths[0].points
          ? result.paths[0].points.length
          : 0
      console.log(
        `📊 点数变化: 输入${points.length}个点 -> Clipper2输出${outputPoints}个点 (保留率: ${(
          (outputPoints / points.length) *
          100
        ).toFixed(1)}%)`
      )
      if (!result.paths || result.paths.length === 0) {
        throw new Error('Clipper2偏移返回空结果')
      }

      // 转换回SVG路径格式，并进行曲线平滑处理
      let pathData = ''
      result.paths.forEach((path: any, pathIndex: number) => {
        if (path.points && path.points.length > 0) {
          // 反缩放点
          const scaledPoints = path.points.map((point: any) => ({
            x: point.x / scale,
            y: point.y / scale,
          }))

          // 使用曲线拟合生成平滑路径
          const smoothPath = this.generateSmoothPath(scaledPoints)
          pathData += smoothPath

          // 多路径之间添加空格
          if (pathIndex < result.paths.length - 1) {
            pathData += ' '
          }
        }
      })

      return pathData
    } catch (error) {
      console.error('❌ Clipper2偏移执行失败:', error)
      throw error
    }
  }

  /**
   * 生成平滑的SVG路径 - 将密集的线段点拟合为贝塞尔曲线
   */
  private static generateSmoothPath(points: Point[]): string {
    if (points.length < 3) {
      // 点数太少，直接用直线连接
      return this.pointsToPath(points)
    }

    console.log(`🔧 路径平滑: 保持原始细节，直接拟合${points.length}个点`)

    // 不进行路径简化，直接使用所有原始点进行平滑拟合
    // 这样可以保持心形的原始形状特征
    return this.createDetailPreservingBezierPath(points)
  }

  /**
   * 道格拉斯-普克算法简化路径
   */
  /* private static simplifyPath(points: Point[], tolerance: number): Point[] {
    if (points.length <= 2) return points

    // 找到距离起点和终点连线最远的点
    const first = points[0]
    const last = points[points.length - 1]
    let maxDistance = 0
    let maxIndex = 0

    for (let i = 1; i < points.length - 1; i++) {
      const distance = this.pointToLineDistance(points[i], first, last)
      if (distance > maxDistance) {
        maxDistance = distance
        maxIndex = i
      }
    }

    // 如果最大距离超过容差，递归简化
    if (maxDistance > tolerance) {
      const firstHalf = this.simplifyPath(points.slice(0, maxIndex + 1), tolerance)
      const secondHalf = this.simplifyPath(points.slice(maxIndex), tolerance)
      
      // 合并结果，避免重复中间点
      return firstHalf.slice(0, -1).concat(secondHalf)
    } else {
      // 距离在容差内，只保留起点和终点
      return [first, last]
    }
  } */

  /**
   * 计算点到直线的距离
   */
  /* private static pointToLineDistance(point: Point, lineStart: Point, lineEnd: Point): number {
    const dx = lineEnd.x - lineStart.x
    const dy = lineEnd.y - lineStart.y
    
    if (dx === 0 && dy === 0) {
      // 线段退化为点
      return Math.hypot(point.x - lineStart.x, point.y - lineStart.y)
    }
    
    const t = ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / (dx * dx + dy * dy)
    const clampedT = Math.max(0, Math.min(1, t))
    
    const closestX = lineStart.x + clampedT * dx
    const closestY = lineStart.y + clampedT * dy
    
    return Math.hypot(point.x - closestX, point.y - closestY)
  } */

  /**
   * 保持细节的贝塞尔曲线拟合 - 使用所有原始点生成最平滑的曲线
   */
  private static createDetailPreservingBezierPath(points: Point[]): string {
    if (points.length < 3) return this.pointsToPath(points)

    // 完全不进行采样，保留所有原始点以确保不丢失任何几何特征
    // 特别是心形底部尖顶这样的关键特征点
    console.log(`🔧 完全保持细节: 直接使用所有${points.length}个原始点`)

    return this.createSuperSmoothBezierPath(points)
  }

  /**
   * 自适应采样 - 保持重要特征点的同时适度减少密度
   */
  /* private static adaptiveSample(points: Point[], step: number): Point[] {
    if (points.length <= step * 2) return points
    
    const sampledPoints = [points[0]] // 起点
    
    // 均匀采样，保持形状特征
    for (let i = step; i < points.length - step; i += step) {
      sampledPoints.push(points[i])
    }
    
    // 确保包含终点
    if (sampledPoints[sampledPoints.length - 1] !== points[points.length - 1]) {
      sampledPoints.push(points[points.length - 1])
    }
    
    return sampledPoints
  } */

  /**
   * 超平滑贝塞尔路径生成 - 专门为心形等有尖锐特征的形状优化
   */
  private static createSuperSmoothBezierPath(points: Point[]): string {
    if (points.length < 2) return ''
    if (points.length === 2)
      return `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}L${points[1].x.toFixed(
        2
      )},${points[1].y.toFixed(2)}Z`

    let path = `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`

    // 检查是否为闭合路径
    const isClosedPath =
      Math.hypot(
        points[0].x - points[points.length - 1].x,
        points[0].y - points[points.length - 1].y
      ) < 3.0
    let workingPoints = [...points]

    if (isClosedPath && workingPoints.length > 3) {
      // 移除最后的重复点
      workingPoints = workingPoints.slice(0, -1)

      // 为闭合路径添加少量扩展点以确保平滑连接
      const extension = Math.min(2, Math.floor(workingPoints.length / 8))
      workingPoints = [
        ...workingPoints.slice(-extension),
        ...workingPoints,
        ...workingPoints.slice(0, extension),
      ]

      // 自适应张力：根据局部曲率调整平滑度
      for (let i = extension; i < workingPoints.length - extension; i++) {
        if (i === extension) continue // 跳过起点

        const p0 = workingPoints[i - 1]
        const p1 = workingPoints[i]
        const p2 = workingPoints[i + 1]
        const p3 = i + 2 < workingPoints.length ? workingPoints[i + 2] : workingPoints[i + 1]

        // 计算局部曲率，判断是否为尖锐特征（如心形底部）
        const curvature = this.calculateLocalCurvature(p0, p1, p2)

        // 自适应张力：尖锐区域用更低张力保持特征，平滑区域用适中张力
        const tension = curvature > 0.1 ? 0.08 : 0.18 // 尖锐处更低张力

        // 使用改进的控制点计算，更好地保持几何特征
        const cp1x = p1.x + ((p2.x - p0.x) * tension) / 3
        const cp1y = p1.y + ((p2.y - p0.y) * tension) / 3
        const cp2x = p2.x - ((p3.x - p1.x) * tension) / 3
        const cp2y = p2.y - ((p3.y - p1.y) * tension) / 3

        path += `C${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(
          2
        )} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`
      }
    } else {
      // 开放路径的处理
      for (let i = 1; i < workingPoints.length; i++) {
        const p0 = i > 0 ? workingPoints[i - 1] : workingPoints[i]
        const p1 = workingPoints[i]
        const p2 = i < workingPoints.length - 1 ? workingPoints[i + 1] : workingPoints[i]
        const prev = i > 1 ? workingPoints[i - 2] : p0

        // 计算自适应张力
        const curvature = this.calculateLocalCurvature(prev, p0, p1)
        const tension = curvature > 0.1 ? 0.08 : 0.18

        if (i === 1) {
          // 第一段使用二次贝塞尔
          const cpx = p0.x + (p1.x - prev.x) * tension
          const cpy = p0.y + (p1.y - prev.y) * tension
          path += `Q${cpx.toFixed(2)},${cpy.toFixed(2)} ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`
        } else {
          // 中间段使用三次贝塞尔
          const cp1x = p0.x + ((p1.x - prev.x) * tension) / 3
          const cp1y = p0.y + ((p1.y - prev.y) * tension) / 3
          const cp2x = p1.x - ((p2.x - p0.x) * tension) / 3
          const cp2y = p1.y - ((p2.y - p0.y) * tension) / 3

          path += `C${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(
            2
          )} ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`
        }
      }
    }

    path += 'Z'
    return path
  }

  /**
   * 计算局部曲率（简化版）- 用于自适应张力计算
   */
  private static calculateLocalCurvature(p1: Point, p2: Point, p3: Point): number {
    // 使用向量角度变化来近似曲率
    const v1 = { x: p2.x - p1.x, y: p2.y - p1.y }
    const v2 = { x: p3.x - p2.x, y: p3.y - p2.y }

    const len1 = Math.hypot(v1.x, v1.y)
    const len2 = Math.hypot(v2.x, v2.y)

    if (len1 === 0 || len2 === 0) return 0

    // 计算标准化向量的点积
    const dotProduct = (v1.x * v2.x + v1.y * v2.y) / (len1 * len2)
    const clampedDot = Math.max(-1, Math.min(1, dotProduct))

    // 角度变化越大，曲率越大
    return Math.abs(Math.acos(clampedDot))
  }

  /**
   * 高精度贝塞尔曲线拟合 - 直接从密集点生成平滑曲线
   */
  /* private static createHighPrecisionBezierPath(points: Point[]): string {
    if (points.length < 3) return this.pointsToPath(points)
    
    // 使用更智能的采样策略，保留曲线的关键特征点
    const keyPoints = this.extractKeyPoints(points)
    console.log(`🔧 高精度拟合: ${points.length}个点 -> ${keyPoints.length}个特征点`)
    
    return this.createSmoothBezierFromKeyPoints(keyPoints)
  } */

  /**
   * 提取曲线的关键特征点（曲率变化大的点）
   */
  /* private static extractKeyPoints(points: Point[]): Point[] {
    if (points.length <= 6) return points
    
    const keyPoints = [points[0]] // 起点
    
    // 计算每个点的曲率，保留曲率变化较大的点
    for (let i = 2; i < points.length - 2; i++) {
      const curvature = this.calculateCurvature(
        points[i - 2], points[i - 1], points[i], points[i + 1], points[i + 2]
      )
      
      // 如果曲率变化较大，或者距离上个关键点较远，则保留
      const distanceFromLast = Math.hypot(
        points[i].x - keyPoints[keyPoints.length - 1].x,
        points[i].y - keyPoints[keyPoints.length - 1].y
      )
      
      if (curvature > 0.01 || distanceFromLast > 5) {
        keyPoints.push(points[i])
      }
    }
    
    keyPoints.push(points[points.length - 1]) // 终点
    return keyPoints
  } */

  /**
   * 计算点的曲率（使用5点法）
   */
  /* private static calculateCurvature(p1: Point, p2: Point, p3: Point, p4: Point, p5: Point): number {
    // 简化的曲率计算：使用相邻向量的夹角变化
    const v1 = { x: p2.x - p1.x, y: p2.y - p1.y }
    const v2 = { x: p3.x - p2.x, y: p3.y - p2.y }
    const v3 = { x: p4.x - p3.x, y: p4.y - p3.y }
    const v4 = { x: p5.x - p4.x, y: p5.y - p4.y }
    
    const angle1 = Math.atan2(v1.y, v1.x)
    const angle2 = Math.atan2(v2.y, v2.x)
    const angle3 = Math.atan2(v3.y, v3.x)
    const angle4 = Math.atan2(v4.y, v4.x)
    
    // 计算角度变化
    const deltaAngle1 = Math.abs(this.angleDiff(angle1, angle2))
    const deltaAngle2 = Math.abs(this.angleDiff(angle2, angle3))
    const deltaAngle3 = Math.abs(this.angleDiff(angle3, angle4))
    
    return (deltaAngle1 + deltaAngle2 + deltaAngle3) / 3
  } */

  /**
   * 计算两个角度之间的最小差值
   */
  /* private static angleDiff(a1: number, a2: number): number {
    let diff = a2 - a1
    while (diff > Math.PI) diff -= 2 * Math.PI
    while (diff < -Math.PI) diff += 2 * Math.PI
    return diff
  } */

  /**
   * 从关键点创建平滑的贝塞尔曲线
   */
  /* private static createSmoothBezierFromKeyPoints(points: Point[]): string {
    if (points.length < 2) return ''
    if (points.length === 2) return `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}L${points[1].x.toFixed(2)},${points[1].y.toFixed(2)}Z`

    let path = `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`
    
    // 检查是否为闭合路径
    const isClosedPath = Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y) < 2.0
    let workingPoints = [...points]
    
    if (isClosedPath && workingPoints.length > 3) {
      // 移除最后的重复点
      workingPoints = workingPoints.slice(0, -1)
      
      // 为闭合路径添加虚拟点以确保平滑连接
      workingPoints = [
        workingPoints[workingPoints.length - 2], // 前置倒数第二个点
        workingPoints[workingPoints.length - 1], // 前置最后一个点
        ...workingPoints,
        workingPoints[0], // 后置第一个点
        workingPoints[1], // 后置第二个点
        workingPoints[2]  // 后置第三个点
      ]
      
      // 调整起始点索引
      for (let i = 2; i < workingPoints.length - 3; i++) {
        const p0 = workingPoints[i - 1]
        const p1 = workingPoints[i]
        const p2 = workingPoints[i + 1]
        const p3 = workingPoints[i + 2]
        
        // 使用更平滑的控制点计算
        const tension = 0.3 // 减小张力，增加平滑度
        
        const cp1x = p1.x + (p2.x - p0.x) * tension / 3
        const cp1y = p1.y + (p2.y - p0.y) * tension / 3
        const cp2x = p2.x - (p3.x - p1.x) * tension / 3
        const cp2y = p2.y - (p3.y - p1.y) * tension / 3
        
        // 只处理原始关键点范围内的曲线
        if (i >= 2 && i < workingPoints.length - 3) {
          path += `C${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`
        }
      }
    } else {
      // 开放路径处理
      for (let i = 1; i < workingPoints.length; i++) {
        const p0 = i > 0 ? workingPoints[i - 1] : workingPoints[i]
        const p1 = workingPoints[i]
        const p2 = i < workingPoints.length - 1 ? workingPoints[i + 1] : workingPoints[i]
        
        if (i === 1) {
          // 第一段，使用二次贝塞尔或直线
          if (workingPoints.length > 2) {
            const cpx = (p0.x + p1.x) / 2
            const cpy = (p0.y + p1.y) / 2
            path += `Q${cpx.toFixed(2)},${cpy.toFixed(2)} ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`
          } else {
            path += `L${p1.x.toFixed(2)},${p1.y.toFixed(2)}`
          }
        } else {
          // 中间段，使用平滑的三次贝塞尔
          const prevP = workingPoints[i - 2]
          const tension = 0.3
          
          const cp1x = p0.x + (p1.x - prevP.x) * tension / 3
          const cp1y = p0.y + (p1.y - prevP.y) * tension / 3
          const cp2x = p1.x - (p2.x - p0.x) * tension / 3
          const cp2y = p1.y - (p2.y - p0.y) * tension / 3
          
          path += `C${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`
        }
      }
    }
    
    path += 'Z'
    return path
  } */

  /**
   * 使用优化的Catmull-Rom样条创建平滑路径
   */
  /* private static createCatmullRomPath(points: Point[]): string {
    if (points.length < 2) return ''
    if (points.length === 2) return `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}L${points[1].x.toFixed(2)},${points[1].y.toFixed(2)}Z`

    let path = `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`
    
    // 对于闭合路径，我们需要特殊处理
    const isClosedPath = Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y) < 1.0
    let workingPoints = [...points]
    
    if (isClosedPath) {
      // 移除最后的重复点
      workingPoints = workingPoints.slice(0, -1)
      // 为了计算平滑曲线，在数组前后添加虚拟点
      workingPoints = [
        workingPoints[workingPoints.length - 1], // 前置最后一个点
        ...workingPoints,
        workingPoints[0], // 后置第一个点
        workingPoints[1] // 后置第二个点
      ]
    }

    // 生成平滑的贝塞尔曲线段
    for (let i = 1; i < workingPoints.length - 2; i++) {
      const p0 = workingPoints[i - 1]
      const p1 = workingPoints[i]
      const p2 = workingPoints[i + 1]
      const p3 = workingPoints[i + 2]
      
      // 计算控制点（优化的Catmull-Rom到贝塞尔曲线转换）
      const tension = 0.3 // 降低张力，增加平滑度
      
      const cp1x = p1.x + (p2.x - p0.x) * tension / 6
      const cp1y = p1.y + (p2.y - p0.y) * tension / 6
      const cp2x = p2.x - (p3.x - p1.x) * tension / 6
      const cp2y = p2.y - (p3.y - p1.y) * tension / 6
      
      // 添加三次贝塞尔曲线
      path += `C${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`
    }
    
    path += 'Z'
    return path
  } */
}
