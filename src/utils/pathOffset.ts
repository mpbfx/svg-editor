/**
 * 路径偏移工具 - 生成等距内外轮廓
 * 支持SVG路径的内偏移和外偏移
 */

interface Point {
  x: number
  y: number
}

// 移除未使用的接口
// interface PathCommand {
//   command: string
//   coords: number[]
// }

export class PathOffsetUtils {
  /**
   * 生成路径的偏移轮廓
   * @param pathData SVG路径数据
   * @param offset 偏移距离 (正数=外偏移，负数=内偏移)
   * @param strokeWidth 描边宽度，用于计算实际边界
   * @returns 偏移后的路径数据
   */
  static offsetPath(pathData: string, offset: number, strokeWidth: number = 0): string {
    // 边界检查
    if (!pathData || typeof pathData !== 'string') {
      console.warn('无效的路径数据')
      return pathData || ''
    }

    if (offset === 0) return pathData

    try {
      // 解析路径为点序列
      const points = this.parsePathToPoints(pathData)
      if (points.length < 2) {
        console.warn('路径点数不足，无法生成偏移')
        return pathData
      }

      // 计算图形的内偏移极限值
      const maxInnerOffset = this.calculateMaxInnerOffset(points, strokeWidth)

      // 限制偏移量范围，防止过大的偏移导致问题
      const minOffset = Math.max(-100, -maxInnerOffset) // 内偏移不能超过图形的最小尺寸
      const clampedOffset = Math.max(minOffset, Math.min(100, offset))

      if (clampedOffset !== offset) {
        console.warn(`偏移量被限制: ${offset} -> ${clampedOffset} (内偏移极限: ${-maxInnerOffset})`)
      }

      // 计算基于边框的实际偏移量
      // 对于外偏移，需要从描边外边界开始偏移
      // 对于内偏移，需要从描边内边界开始偏移
      const halfStroke = strokeWidth / 2
      const actualOffset =
        clampedOffset > 0
          ? clampedOffset + halfStroke // 外偏移：从描边外边界开始
          : clampedOffset - halfStroke // 内偏移：从描边内边界开始

      console.log(`📊 偏移计算: 点数=${points.length}, 实际偏移=${actualOffset.toFixed(1)}px`)
      console.log(`📊 原始路径前50字符: ${pathData.slice(0, 50)}`)
      console.log(`📊 解析出的前3个点:`, points.slice(0, 3))

      // 生成偏移路径
      const offsetPoints = this.generateOffsetPoints(points, actualOffset)
      if (offsetPoints.length < 3) {
        console.warn('偏移后点数不足')
        return pathData
      }

      // 转换为SVG路径
      const result = this.pointsToPath(offsetPoints)

      // 简单验证：确保结果不为空
      if (result && result.length > 10) {
        console.log(
          `✅ 偏移成功: ${clampedOffset > 0 ? '外扩' : '内缩'}${Math.abs(clampedOffset)}px`
        )
        return result
      } else {
        console.warn('偏移结果为空，返回原始路径')
        return pathData
      }
    } catch (error) {
      console.warn('路径偏移失败:', error)
      return pathData
    }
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
          currentX = command === 'H' ? x : currentX + x
          points.push({ x: currentX, y: currentY })
          i += 2
          break
        }

        case 'V': {
          const y = parseFloat(tokens[i + 1]) || 0
          currentY = command === 'V' ? y : currentY + y
          points.push({ x: currentX, y: currentY })
          i += 2
          break
        }

        case 'C': {
          // 三次贝塞尔曲线，转换为线段近似
          const x1 = parseFloat(tokens[i + 1]) || 0
          const y1 = parseFloat(tokens[i + 2]) || 0
          const x2 = parseFloat(tokens[i + 3]) || 0
          const y2 = parseFloat(tokens[i + 4]) || 0
          const x = parseFloat(tokens[i + 5]) || 0
          const y = parseFloat(tokens[i + 6]) || 0

          const cp1x = command === 'C' ? x1 : currentX + x1
          const cp1y = command === 'C' ? y1 : currentY + y1
          const cp2x = command === 'C' ? x2 : currentX + x2
          const cp2y = command === 'C' ? y2 : currentY + y2
          const endX = command === 'C' ? x : currentX + x
          const endY = command === 'C' ? y : currentY + y

          // 用线段近似贝塞尔曲线
          const curvePoints = this.approximateBezier(
            { x: currentX, y: currentY },
            { x: cp1x, y: cp1y },
            { x: cp2x, y: cp2y },
            { x: endX, y: endY },
            10
          )

          points.push(...curvePoints.slice(1)) // 跳过起点
          currentX = endX
          currentY = endY
          i += 7
          break
        }

        case 'Q': {
          // 二次贝塞尔曲线
          const cx = parseFloat(tokens[i + 1]) || 0
          const cy = parseFloat(tokens[i + 2]) || 0
          const x = parseFloat(tokens[i + 3]) || 0
          const y = parseFloat(tokens[i + 4]) || 0

          const cpx = command === 'Q' ? cx : currentX + cx
          const cpy = command === 'Q' ? cy : currentY + cy
          const endX = command === 'Q' ? x : currentX + x
          const endY = command === 'Q' ? y : currentY + y

          // 用线段近似二次贝塞尔曲线
          const curvePoints = this.approximateQuadratic(
            { x: currentX, y: currentY },
            { x: cpx, y: cpy },
            { x: endX, y: endY },
            10
          )

          points.push(...curvePoints.slice(1))
          currentX = endX
          currentY = endY
          i += 5
          break
        }

        case 'A': {
          // 弧线命令 - 用于圆形和椭圆
          const rx = parseFloat(tokens[i + 1]) || 0
          const ry = parseFloat(tokens[i + 2]) || 0
          const rotation = parseFloat(tokens[i + 3]) || 0
          const largeArc = parseFloat(tokens[i + 4]) || 0
          const sweep = parseFloat(tokens[i + 5]) || 0
          const x = parseFloat(tokens[i + 6]) || 0
          const y = parseFloat(tokens[i + 7]) || 0

          const endX = command === 'A' ? x : currentX + x
          const endY = command === 'A' ? y : currentY + y

          // 将弧线分解为多个点
          const arcPoints = this.approximateArc(
            { x: currentX, y: currentY },
            { x: endX, y: endY },
            rx,
            ry,
            rotation,
            largeArc === 1,
            sweep === 1,
            20 // 使用更多点来近似弧线
          )

          points.push(...arcPoints.slice(1)) // 跳过起点
          currentX = endX
          currentY = endY
          i += 8
          break
        }

        case 'Z':
          // 闭合路径
          if (points.length > 0 && (currentX !== startX || currentY !== startY)) {
            points.push({ x: startX, y: startY })
          }
          i += 1
          break

        default:
          i += 1
          break
      }
    }

    return points
  }

  /**
   * 生成偏移点序列
   */
  private static generateOffsetPoints(points: Point[], offset: number): Point[] {
    if (points.length < 2) return points

    const offsetPoints: Point[] = []
    const len = points.length

    // 确保路径闭合
    const isClosedPath = this.distance(points[0], points[len - 1]) < 1
    const workingPoints = isClosedPath ? points.slice(0, -1) : points

    // 对于开放路径，生成包围轮廓
    if (!isClosedPath) {
      return this.generateOpenPathOutline(workingPoints, offset)
    }

    for (let i = 0; i < workingPoints.length; i++) {
      const prev = workingPoints[(i - 1 + workingPoints.length) % workingPoints.length]
      const current = workingPoints[i]
      const next = workingPoints[(i + 1) % workingPoints.length]

      // 计算两条边的法向量
      const normal1 = this.getNormal(prev, current, offset)
      const normal2 = this.getNormal(current, next, offset)

      // 计算偏移点
      let offsetPoint: Point

      if (i === 0 && !isClosedPath) {
        // 开始点，只使用第一条边的法向量
        offsetPoint = {
          x: current.x + normal2.x,
          y: current.y + normal2.y,
        }
      } else if (i === workingPoints.length - 1 && !isClosedPath) {
        // 结束点，只使用最后一条边的法向量
        offsetPoint = {
          x: current.x + normal1.x,
          y: current.y + normal1.y,
        }
      } else {
        // 中间点，计算两个法向量的平均
        offsetPoint = this.calculateCornerOffset(current, normal1, normal2, offset)
      }

      offsetPoints.push(offsetPoint)
    }

    // 如果原路径是闭合的，闭合偏移路径
    if (isClosedPath && offsetPoints.length > 0) {
      offsetPoints.push({ ...offsetPoints[0] })
    }

    return offsetPoints
  }

  /**
   * 计算两点间的距离
   */
  private static distance(p1: Point, p2: Point): number {
    const dx = p2.x - p1.x
    const dy = p2.y - p1.y
    return Math.sqrt(dx * dx + dy * dy)
  }

  /**
   * 获取线段的法向量
   */
  private static getNormal(p1: Point, p2: Point, offset: number): Point {
    const dx = p2.x - p1.x
    const dy = p2.y - p1.y
    const length = Math.sqrt(dx * dx + dy * dy)

    if (length === 0) return { x: 0, y: 0 }

    // 法向量 = 逆时针旋转90度 * 偏移距离（正值向外，负值向内）
    return {
      x: (dy / length) * offset,
      y: (-dx / length) * offset,
    }
  }

  /**
   * 计算转角处的偏移点
   */
  private static calculateCornerOffset(
    point: Point,
    normal1: Point,
    normal2: Point,
    offset: number
  ): Point {
    // 简单平均法 - 适用于大多数情况
    const avgNormalX = (normal1.x + normal2.x) / 2
    const avgNormalY = (normal1.y + normal2.y) / 2

    // 规范化
    const length = Math.sqrt(avgNormalX * avgNormalX + avgNormalY * avgNormalY)
    if (length === 0) {
      return {
        x: point.x + normal1.x,
        y: point.y + normal1.y,
      }
    }

    const scale = Math.abs(offset) / length

    return {
      x: point.x + avgNormalX * scale,
      y: point.y + avgNormalY * scale,
    }
  }

  /**
   * 将点序列转换为SVG路径
   */
  private static pointsToPath(points: Point[]): string {
    if (points.length === 0) return ''

    let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`

    for (let i = 1; i < points.length; i++) {
      path += ` L ${points[i].x.toFixed(2)} ${points[i].y.toFixed(2)}`
    }

    // 如果路径闭合，添加Z命令
    if (points.length > 2 && this.distance(points[0], points[points.length - 1]) < 1) {
      path += ' Z'
    }

    return path
  }

  /**
   * 贝塞尔曲线近似为线段
   */
  private static approximateBezier(
    p0: Point,
    p1: Point,
    p2: Point,
    p3: Point,
    segments: number
  ): Point[] {
    const points: Point[] = []

    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const x =
        Math.pow(1 - t, 3) * p0.x +
        3 * Math.pow(1 - t, 2) * t * p1.x +
        3 * (1 - t) * Math.pow(t, 2) * p2.x +
        Math.pow(t, 3) * p3.x
      const y =
        Math.pow(1 - t, 3) * p0.y +
        3 * Math.pow(1 - t, 2) * t * p1.y +
        3 * (1 - t) * Math.pow(t, 2) * p2.y +
        Math.pow(t, 3) * p3.y

      points.push({ x, y })
    }

    return points
  }

  /**
   * 二次贝塞尔曲线近似为线段
   */
  private static approximateQuadratic(p0: Point, p1: Point, p2: Point, segments: number): Point[] {
    const points: Point[] = []

    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const x = Math.pow(1 - t, 2) * p0.x + 2 * (1 - t) * t * p1.x + Math.pow(t, 2) * p2.x
      const y = Math.pow(1 - t, 2) * p0.y + 2 * (1 - t) * t * p1.y + Math.pow(t, 2) * p2.y

      points.push({ x, y })
    }

    return points
  }

  /**
   * 弧线近似为线段 - 统一算法版本
   * 移除圆形特殊处理，所有弧线使用统一的贝塞尔曲线近似
   */
  private static approximateArc(
    start: Point,
    end: Point,
    rx: number,
    ry: number,
    _rotation: number,
    _largeArc: boolean, // 暂未使用
    sweep: boolean,
    segments: number
  ): Point[] {
    const points: Point[] = [start]

    // 统一的弧线处理算法，不再特殊判断圆形
    const dx = end.x - start.x
    const dy = end.y - start.y
    const distance = Math.sqrt(dx * dx + dy * dy)

    // 对于接近完整圆形的情况（起点终点很接近），也使用相同的算法
    // 这样可以保证所有封闭图形的一致性处理
    if (distance < 0.1) {
      // 起点终点几乎重合，可能是完整的圆/椭圆
      // 使用更密集的采样来保证质量
      const denseSegments = Math.max(segments, 32)

      // 使用更精细的角度步进生成圆弧点
      for (let i = 1; i <= denseSegments; i++) {
        const angle = (i / denseSegments) * 2 * Math.PI
        // 使用椭圆参数方程，从起点开始计算
        // 假设起点在椭圆顶部，向下偏移ry来找到中心
        const centerX = start.x
        const centerY = start.y + ry
        const x = centerX + rx * Math.cos(angle - Math.PI / 2)
        const y = centerY + ry * Math.sin(angle - Math.PI / 2)
        points.push({ x, y })
      }

      console.log(
        `🔄 封闭弧线处理: 起点(${start.x}, ${start.y}), rx=${rx}, ry=${ry}, 生成${denseSegments}个点`
      )
    } else {
      // 普通弧线，使用贝塞尔曲线近似
      // 计算弧线高度（基于半径的比例）
      const arcHeight = Math.min(rx, ry) * 0.5

      // 计算弧线中点
      const midX = (start.x + end.x) / 2
      const midY = (start.y + end.y) / 2

      // 计算法向量方向
      const normalX = -dy / distance
      const normalY = dx / distance

      // 弧线控制点
      const controlX = midX + normalX * arcHeight * (sweep ? 1 : -1)
      const controlY = midY + normalY * arcHeight * (sweep ? 1 : -1)

      // 生成弧线点
      for (let i = 1; i <= segments; i++) {
        const t = i / segments
        // 使用二次贝塞尔曲线近似弧线
        const x = Math.pow(1 - t, 2) * start.x + 2 * (1 - t) * t * controlX + Math.pow(t, 2) * end.x
        const y = Math.pow(1 - t, 2) * start.y + 2 * (1 - t) * t * controlY + Math.pow(t, 2) * end.y
        points.push({ x, y })
      }

      console.log(
        `🔄 普通弧线处理: 起点(${start.x}, ${start.y}), 终点(${end.x}, ${end.y}), 生成${segments}个点`
      )
    }

    return points
  }

  // 移除未使用的验证方法，简化逻辑
  // /**
  //  * 验证偏移结果是否合理
  //  */
  // private static isValidOffsetResult(...)

  /**
   * 计算图形的最大内偏移量
   * 基于图形的最小内接圆半径来估算
   */
  private static calculateMaxInnerOffset(points: Point[], strokeWidth: number): number {
    if (points.length < 2) return 10 // 默认最小值

    // 检查是否为闭合路径
    const isClosedPath =
      points.length >= 3 && this.distance(points[0], points[points.length - 1]) < 1

    if (!isClosedPath) {
      // 对于开放路径（如直线），内偏移概念不同
      // 我们限制为一个合理的值，避免轮廓过宽
      const pathLength = this.calculatePathLength(points)
      const reasonableLimit = Math.min(50, pathLength / 4) // 不超过路径长度的1/4
      console.log(
        `📏 开放路径偏移极限: 路径长度=${pathLength.toFixed(2)}, 极限=${reasonableLimit.toFixed(2)}`
      )
      return reasonableLimit
    }

    // 对于闭合路径，使用原有逻辑
    const centroid = this.calculateCentroid(points)

    // 计算从重心到各边的最小距离
    let minDistanceToEdge = Infinity

    for (let i = 0; i < points.length; i++) {
      const p1 = points[i]
      const p2 = points[(i + 1) % points.length]

      // 计算点到线段的距离
      const distance = this.pointToLineDistance(centroid, p1, p2)
      minDistanceToEdge = Math.min(minDistanceToEdge, distance)
    }

    // 考虑描边宽度，实际可用的内偏移空间要减去描边的一半
    const availableSpace = minDistanceToEdge - strokeWidth / 2

    // 保留一定安全边距，防止完全消失
    const safeLimit = Math.max(5, availableSpace * 0.9)

    console.log(
      `📏 闭合路径偏移极限: 最小距离=${minDistanceToEdge.toFixed(
        2
      )}, 可用空间=${availableSpace.toFixed(2)}, 安全极限=${safeLimit.toFixed(2)}`
    )

    return safeLimit
  }

  /**
   * 计算路径总长度
   */
  private static calculatePathLength(points: Point[]): number {
    let length = 0
    for (let i = 0; i < points.length - 1; i++) {
      length += this.distance(points[i], points[i + 1])
    }
    return length
  }

  /**
   * 计算多边形重心
   */
  private static calculateCentroid(points: Point[]): Point {
    let x = 0,
      y = 0
    for (const point of points) {
      x += point.x
      y += point.y
    }
    return {
      x: x / points.length,
      y: y / points.length,
    }
  }

  /**
   * 计算点到线段的距离
   */
  private static pointToLineDistance(point: Point, lineStart: Point, lineEnd: Point): number {
    const dx = lineEnd.x - lineStart.x
    const dy = lineEnd.y - lineStart.y
    const length = Math.sqrt(dx * dx + dy * dy)

    if (length === 0) {
      // 线段退化为点
      return this.distance(point, lineStart)
    }

    // 计算点到直线的垂直距离
    const t = Math.max(
      0,
      Math.min(1, ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / (length * length))
    )
    const projection = {
      x: lineStart.x + t * dx,
      y: lineStart.y + t * dy,
    }

    return this.distance(point, projection)
  }

  /**
   * 为开放路径生成胶囊形轮廓
   * 对于直线等开放路径，生成胶囊形状（端点圆弧+平行线段）
   * 只支持外扩，负值将被忽略
   */
  private static generateOpenPathOutline(points: Point[], offset: number): Point[] {
    if (points.length < 2) return points

    // 对于开放路径，只支持外扩（正值），负值返回原始路径
    if (offset <= 0) {
      console.log(`🟡 开放路径不支持内缩，offset=${offset}，返回原始路径`)
      return points
    }

    const radius = offset

    // 对于简单直线（两点），生成标准胶囊形状
    if (points.length === 2) {
      console.log('🟡 开放路径生成胶囊形状简单直线')
      return this.generateCapsuleShape(points[0], points[1], radius)
    }

    // 对于多段线，生成连续的胶囊形轮廓
    return this.generateMultiSegmentCapsule(points, radius)
  }

  /**
   * 生成标准胶囊形状（两点之间）
   * 与generateMultiSegmentCapsule保持一致，生成两条平行线段并用直线连接端点
   */
  private static generateCapsuleShape(start: Point, end: Point, radius: number): Point[] {
    if (start.x === end.x && start.y === end.y) {
      // 退化为圆形
      return this.generateCirclePoints(start, radius, 16)
    }

    // 计算线段方向
    const dx = end.x - start.x
    const dy = end.y - start.y
    const length = Math.sqrt(dx * dx + dy * dy)

    // 单位方向向量
    const unitX = dx / length
    const unitY = dy / length

    // 法向量（垂直方向）
    const normalX = -unitY * radius
    const normalY = unitX * radius

    // 计算平行线段的基础起点和终点
    const leftStartBase = { x: start.x + normalX, y: start.y + normalY }
    const leftEndBase = { x: end.x + normalX, y: end.y + normalY }
    const rightStartBase = { x: start.x - normalX, y: start.y - normalY }
    const rightEndBase = { x: end.x - normalX, y: end.y - normalY }

    // 根据offset值扩展平行线段的长度
    // 起点向后延伸offset距离，终点向前延伸offset距离
    const extendedLeftStart = {
      x: leftStartBase.x - unitX * radius,
      y: leftStartBase.y - unitY * radius,
    }
    const extendedLeftEnd = {
      x: leftEndBase.x + unitX * radius,
      y: leftEndBase.y + unitY * radius,
    }
    const extendedRightStart = {
      x: rightStartBase.x - unitX * radius,
      y: rightStartBase.y - unitY * radius,
    }
    const extendedRightEnd = {
      x: rightEndBase.x + unitX * radius,
      y: rightEndBase.y + unitY * radius,
    }

    // 构建封闭图形：左侧线段 + 连接线 + 右侧线段（逆序）+ 连接线
    const resultPoints: Point[] = []

    // 1. 添加左侧平行线段：起点 -> 终点
    resultPoints.push(extendedLeftStart)
    resultPoints.push(extendedLeftEnd)

    // 2. 连接左侧终点到右侧终点
    resultPoints.push(extendedRightEnd)

    // 3. 添加右侧平行线段：终点 -> 起点（逆序）
    resultPoints.push(extendedRightStart)

    // 4. 连接右侧起点到左侧起点（闭合）
    resultPoints.push(extendedLeftStart)

    console.log(
      `🔴 直线胶囊轮廓: 原始起点(${start.x.toFixed(1)}, ${start.y.toFixed(
        1
      )}), 原始终点(${end.x.toFixed(1)}, ${end.y.toFixed(1)}), 生成${
        resultPoints.length
      }个轮廓点, 半径=${radius}`
    )

    return resultPoints
  }

  /**
   * 生成圆形点
   */
  private static generateCirclePoints(center: Point, radius: number, segments: number): Point[] {
    const points: Point[] = []

    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * 2 * Math.PI
      const x = center.x + radius * Math.cos(angle)
      const y = center.y + radius * Math.sin(angle)
      points.push({ x, y })
    }

    return points
  }

  /**
   * 生成多段线的胶囊形轮廓
   * 改为生成两条与原线段平行的线段，距离为offset，平行线在两端超出原始端点offset值的距离后再进行闭合
   */
  private static generateMultiSegmentCapsule(points: Point[], radius: number): Point[] {
    if (points.length < 2) return points

    const leftParallelPoints: Point[] = []
    const rightParallelPoints: Point[] = []

    // 为每个线段生成平行线段的点
    for (let i = 0; i < points.length - 1; i++) {
      const start = points[i]
      const end = points[i + 1]

      // 计算线段方向
      const dx = end.x - start.x
      const dy = end.y - start.y
      const length = Math.sqrt(dx * dx + dy * dy)

      if (length === 0) continue // 跳过长度为0的线段

      // 单位方向向量
      const unitX = dx / length
      const unitY = dy / length

      // 法向量（垂直方向）
      const normalX = -unitY * radius
      const normalY = unitX * radius

      // 计算平行线段的基础起点和终点
      const leftStartBase = { x: start.x + normalX, y: start.y + normalY }
      const leftEndBase = { x: end.x + normalX, y: end.y + normalY }
      const rightStartBase = { x: start.x - normalX, y: start.y - normalY }
      const rightEndBase = { x: end.x - normalX, y: end.y - normalY }

      // 根据offset值扩展平行线段的长度
      // 起点向后延伸offset距离，终点向前延伸offset距离
      const extendedLeftStart = {
        x: leftStartBase.x - unitX * radius,
        y: leftStartBase.y - unitY * radius,
      }
      const extendedLeftEnd = {
        x: leftEndBase.x + unitX * radius,
        y: leftEndBase.y + unitY * radius,
      }
      const extendedRightStart = {
        x: rightStartBase.x - unitX * radius,
        y: rightStartBase.y - unitY * radius,
      }
      const extendedRightEnd = {
        x: rightEndBase.x + unitX * radius,
        y: rightEndBase.y + unitY * radius,
      }

      // 第一个线段：添加扩展后的起点
      if (i === 0) {
        leftParallelPoints.push(extendedLeftStart)
        rightParallelPoints.push(extendedRightStart)
      }

      // 添加扩展后的终点
      leftParallelPoints.push(extendedLeftEnd)
      rightParallelPoints.push(extendedRightEnd)
    }

    // 构建封闭图形：左侧线段 + 连接线 + 右侧线段（逆序）+ 连接线
    const resultPoints: Point[] = []

    // 1. 添加左侧平行线段的所有点
    resultPoints.push(...leftParallelPoints)

    // 2. 连接左侧终点到右侧终点
    if (rightParallelPoints.length > 0) {
      resultPoints.push(rightParallelPoints[rightParallelPoints.length - 1])
    }

    // 3. 添加右侧平行线段的所有点（逆序，不包括终点，因为已经添加过）
    for (let i = rightParallelPoints.length - 2; i >= 0; i--) {
      resultPoints.push(rightParallelPoints[i])
    }

    // 4. 连接右侧起点到左侧起点（闭合）
    if (leftParallelPoints.length > 0) {
      resultPoints.push(leftParallelPoints[0])
    }

    console.log(
      `🔗 多段线胶囊轮廓: ${points.length}个原始点 -> ${resultPoints.length}个轮廓点, offset=${radius}`
    )

    return resultPoints
  }

  /**
   * 判断路径数据是否为圆形
   * @param pathData SVG路径数据
   * @returns 是否为圆形
   */
  static isCirclePath(pathData: string): boolean {
    if (!pathData || typeof pathData !== 'string') {
      return false
    }

    try {
      // 规范化路径数据
      const normalizedPath = pathData
        .replace(/[MLHVCSQTAZmlhvcsqtaz]/g, ' $& ')
        .replace(/,/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

      const tokens = normalizedPath.split(' ')

      // 检查是否包含弧线命令 'A'
      let hasArcCommand = false
      let arcStartPoint: Point | null = null
      let arcEndPoint: Point | null = null

      let currentX = 0
      let currentY = 0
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

            // 记录起始点，可能是弧线的起点
            if (!arcStartPoint) {
              arcStartPoint = { x: currentX, y: currentY }
            }
            i += 3
            break
          }

          case 'A': {
            hasArcCommand = true
            const rx = parseFloat(tokens[i + 1]) || 0
            const ry = parseFloat(tokens[i + 2]) || 0
            // 跳过旋转角度、large-arc-flag、sweep-flag参数
            const x = parseFloat(tokens[i + 6]) || 0
            const y = parseFloat(tokens[i + 7]) || 0

            const endX = command === 'A' ? x : currentX + x
            const endY = command === 'A' ? y : currentY + y

            arcEndPoint = { x: endX, y: endY }

            // 检查是否为圆形：rx约等于ry（圆形半径相等）
            const isCircular = Math.abs(rx - ry) < 0.1

            if (isCircular && arcStartPoint && arcEndPoint) {
              // 检查起点和终点是否很接近（完整圆形的特征）
              const dx = arcEndPoint.x - arcStartPoint.x
              const dy = arcEndPoint.y - arcStartPoint.y
              const distance = Math.sqrt(dx * dx + dy * dy)

              // 与 approximateArc 方法中的判断逻辑一致
              if (distance < 0.1) {
                return true
              }
            }

            currentX = endX
            currentY = endY
            i += 8
            break
          }

          case 'L':
          case 'H':
          case 'V':
          case 'C':
          case 'Q':
          case 'Z':
            // 跳过其他命令，专注于弧线判断
            if (command.toUpperCase() === 'L') {
              i += 3
            } else if (command.toUpperCase() === 'H' || command.toUpperCase() === 'V') {
              i += 2
            } else if (command.toUpperCase() === 'C') {
              i += 7
            } else if (command.toUpperCase() === 'Q') {
              i += 5
            } else {
              i += 1
            }
            break

          default:
            i += 1
            break
        }
      }

      // 只有包含弧线命令才可能是圆形
      return hasArcCommand
    } catch (error) {
      console.warn('判断圆形路径时出错:', error)
      return false
    }
  }
}
