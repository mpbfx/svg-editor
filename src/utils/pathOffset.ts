/**
 * 路径偏移工具 - 生成等距内外轮廓
 * 支持SVG路径的内偏移和外偏移
 */

interface Point {
  x: number
  y: number
}

export class PathOffsetUtils {
  /**
   * 生成路径的偏移轮廓
   * @param pathData SVG路径数据
   * @param offset 偏移距离 (正数=外偏移，负数=内偏移)
   * @param strokeWidth 描边宽度，用于计算实际边界
   * @returns 偏移后的路径数据
   */
  static offsetPath(pathData: string, offset: number, strokeWidth: number = 0): string {
    if (!pathData || typeof pathData !== 'string') {
      return pathData || ''
    }

    if (offset === 0) return pathData

    try {
      console.log(`🔧 PathOffset 开始处理: pathData="${pathData}", offset=${offset}`)

      // 首先检查是否为椭圆路径（直接解析路径命令）
      const isEllipticalArc = this.containsEllipticalArc(pathData)
      console.log(`🔧 椭圆弧检测结果: ${isEllipticalArc}`)

      if (isEllipticalArc) {
        // 先解析椭圆参数
        const ellipseParams = this.parseEllipseParameters(pathData)
        console.log(`🔧 椭圆参数解析结果:`, ellipseParams)

        if (ellipseParams) {
          const { centerX, centerY, rx, ry } = ellipseParams
          const halfStroke = strokeWidth / 2
          const actualOffset = offset > 0 ? offset + halfStroke : offset - halfStroke

          const newRx = Math.max(0.1, rx + actualOffset)
          const newRy = Math.max(0.1, ry + actualOffset)

          console.log(`🔧 椭圆偏移计算: rx=${rx}->${newRx}, ry=${ry}->${newRy}`)

          // 重新构建椭圆路径
          const result = this.rebuildEllipsePath(centerX, centerY, newRx, newRy)
          console.log(`🔧 椭圆偏移结果: "${result}"`)
          return result
        }

        console.log(`🔧 椭圆参数解析失败，尝试特定格式处理`)
        return this.offsetSpecificEllipsePath(pathData, offset, strokeWidth)
      }

      // 原有普通路径处理逻辑...
      console.log(`🔧 使用通用路径偏移算法`)
      const points = this.parsePathToPoints(pathData)
      if (points.length < 2) {
        return pathData
      }

      const maxInnerOffset = this.calculateMaxInnerOffset(points, strokeWidth)
      const minOffset = Math.max(-100, -maxInnerOffset)
      const clampedOffset = Math.max(minOffset, Math.min(100, offset))

      const halfStroke = strokeWidth / 2
      const actualOffset =
        clampedOffset > 0 ? clampedOffset + halfStroke : clampedOffset - halfStroke

      const offsetPoints = this.generateOffsetPoints(points, actualOffset)
      if (offsetPoints.length < 3) {
        return pathData
      }

      const result = this.pointsToPath(offsetPoints)
      return result && result.length > 10 ? result : pathData
    } catch (error) {
      console.warn('Path offset error:', error)
      return pathData
    }
  }
  /**
   * 解析椭圆参数
   */
  private static parseEllipseParameters(
    pathData: string
  ): { centerX: number; centerY: number; rx: number; ry: number } | null {
    const match = pathData.match(
      /M([\d.-]+),([\d.-]+)\s+m([\d.-]+),([\d.-]+)\s+a([\d.-]+),([\d.-]+)/
    )
    if (match) {
      const centerX = parseFloat(match[1])
      const centerY = parseFloat(match[2])
      const moveX = parseFloat(match[3])
      const rx = parseFloat(match[5])
      const ry = parseFloat(match[6])

      // 验证移动距离是否匹配半径
      if (Math.abs(moveX + rx) < 1) {
        return { centerX, centerY, rx, ry }
      }
    }
    return null
  }
  /**
   * 检查路径是否包含椭圆弧线命令
   */
  private static containsEllipticalArc(pathData: string): boolean {
    // 匹配椭圆弧命令 A/a，椭圆弧有7个参数：rx ry x-axis-rotation large-arc-flag sweep-flag x y
    return /[aA][\s\d.,-]+/i.test(pathData)
  }

  /**
   * 专门处理您的特定椭圆路径格式
   */
  private static offsetSpecificEllipsePath(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): string {
    // 您的路径格式: "M30,26 m-30,0 a30,26 0 1,0 60,0 a30,26 0 1,0 -60,0"

    const match = pathData.match(
      /M([\d.-]+),([\d.-]+)\s+m([\d.-]+),([\d.-]+)\s+a([\d.-]+),([\d.-]+)\s+([\d.-]+)\s+([\d.-]+),([\d.-]+)\s+([\d.-]+),([\d.-]+)\s+a([\d.-]+),([\d.-]+)\s+([\d.-]+)\s+([\d.-]+),([\d.-]+)\s+([\d.-]+),([\d.-]+)/
    )

    if (match) {
      const [
        _, // 完整匹配
        startX,
        startY, // M30,26 - 椭圆中心点
        moveX,
        moveY, // m-30,0 - 相对移动到左顶点
        rx1,
        ry1, // a30,26 - 第一个弧线的半径
        rotation1, // 0
        largeArc1,
        sweep1, // 1,0
        endX1,
        endY1, // 60,0 - 第一个弧线终点（右顶点）
        rx2,
        ry2, // a30,26 - 第二个弧线的半径
        rotation2, // 0
        largeArc2,
        sweep2, // 1,0
        endX2,
        endY2, // -60,0 - 第二个弧线终点（回到左顶点）
      ] = match

      const halfStroke = strokeWidth / 2
      const actualOffset = offset > 0 ? offset + halfStroke : offset - halfStroke

      const centerX = parseFloat(startX)
      const centerY = parseFloat(startY)
      const originalRx = parseFloat(rx1)
      const originalRy = parseFloat(ry1)

      // 计算新的椭圆半径
      const newRx = Math.max(0.1, originalRx + actualOffset)
      const newRy = Math.max(0.1, originalRy + actualOffset)

      // 关键修复：两个弧线使用相同的半径，但保持顶点位置不变
      // 第一个弧线：从左顶点到右顶点（上半椭圆）
      // 第二个弧线：从右顶点回到左顶点（下半椭圆）

      // 计算新的移动距离（保持顶点位置）
      const newMoveX = -newRx // 新的左顶点：centerX - newRx
      const newMoveY = 0

      // 第一个弧线的终点（右顶点）：centerX + newRx, centerY
      const newEndX1 = newRx * 2 // 相对移动：从左顶点到右顶点的水平距离
      const newEndY1 = 0

      // 第二个弧线的终点（回到左顶点）：centerX - newRx, centerY
      const newEndX2 = -newRx * 2 // 相对移动：从右顶点回到左顶点的水平距离
      const newEndY2 = 0

      return `M${centerX},${centerY} m${newMoveX},${newMoveY} a${newRx},${newRy} ${rotation1} ${largeArc1},${sweep1} ${newEndX1},${newEndY1} a${newRx},${newRy} ${rotation2} ${largeArc2},${sweep2} ${newEndX2},${newEndY2}`
    }

    // 如果格式不匹配，回退到调整中心点的方法
    return this.offsetEllipseByCenterAdjust(pathData, offset, strokeWidth)
  }
  /**
   * 替代方法：通过调整中心点来实现椭圆偏移
   */
  private static offsetEllipseByCenterAdjust(
    pathData: string,
    offset: number,
    strokeWidth: number
  ): string {
    const match = pathData.match(
      /M([\d.-]+),([\d.-]+)\s+m([\d.-]+),([\d.-]+)\s+a([\d.-]+),([\d.-]+)\s+([\d.-]+)\s+([\d.-]+),([\d.-]+)\s+([\d.-]+),([\d.-]+)\s+a([\d.-]+),([\d.-]+)\s+([\d.-]+)\s+([\d.-]+),([\d.-]+)\s+([\d.-]+),([\d.-]+)/
    )

    if (match) {
      const centerX = parseFloat(match[1])
      const centerY = parseFloat(match[2])
      const originalRx = parseFloat(match[5])
      const originalRy = parseFloat(match[6])

      const halfStroke = strokeWidth / 2
      const actualOffset = offset > 0 ? offset + halfStroke : offset - halfStroke

      const newRx = Math.max(0.1, originalRx + actualOffset)
      const newRy = Math.max(0.1, originalRy + actualOffset)

      // 保持相同的路径结构，只修改半径
      // 这种方法不会改变顶点位置，但会改变椭圆形状
      return `M${centerX},${centerY} m-${newRx},0 a${newRx},${newRy} 0 1,0 ${
        newRx * 2
      },0 a${newRx},${newRy} 0 1,0 -${newRx * 2},0`
    }

    return pathData
  }

  /**
   * 更简单的方法：重新构建椭圆路径
   */
  private static rebuildEllipsePath(
    centerX: number,
    centerY: number,
    rx: number,
    ry: number
  ): string {
    // 标准椭圆路径：M cx,cy m -rx,0 a rx,ry 0 1,0 rx*2,0 a rx,ry 0 1,0 -rx*2,0
    return `M${centerX},${centerY} m-${rx},0 a${rx},${ry} 0 1,0 ${rx * 2},0 a${rx},${ry} 0 1,0 -${
      rx * 2
    },0`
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
   * 判断点序列是否代表椭圆路径
   */
  private static isEllipsePath(points: Point[]): boolean {
    if (points.length < 20) return false

    // 1. 首先检查是否为闭合路径
    const isClosed = this.distance(points[0], points[points.length - 1]) < 1
    if (!isClosed) return false

    // 2. 计算重心
    const centroid = this.calculateCentroid(points)

    // 3. 计算各点到重心的距离，找出最大最小距离（估算长短轴）
    let minDist = Infinity
    let maxDist = 0
    const distances: number[] = []

    for (const point of points) {
      const dist = this.distance(point, centroid)
      distances.push(dist)
      minDist = Math.min(minDist, dist)
      maxDist = Math.max(maxDist, dist)
    }

    // 4. 椭圆检测条件放宽
    const distanceRatio = maxDist / minDist
    const isLikelyEllipse = distanceRatio > 1.1 && distanceRatio < 10 // 放宽比例范围

    // 5. 检查点的分布规律（椭圆应该相对均匀）
    let angleVariance = 0
    const angles: number[] = []

    // 计算各点相对于重心的角度
    for (const point of points) {
      const dx = point.x - centroid.x
      const dy = point.y - centroid.y
      const angle = Math.atan2(dy, dx)
      angles.push(angle)
    }

    // 计算角度分布的均匀性
    angles.sort((a, b) => a - b)
    for (let i = 1; i < angles.length; i++) {
      angleVariance += Math.abs(angles[i] - angles[i - 1] - (2 * Math.PI) / angles.length)
    }

    const isUniformDistribution = angleVariance / angles.length < 0.5

    // 6. 综合判断
    return isLikelyEllipse && isUniformDistribution && points.length > 20
  }

  /**
   * 椭圆路径偏移算法
   */
  private static offsetEllipsePath(points: Point[], offset: number): Point[] {
    if (points.length < 3) return points

    const centroid = this.calculateCentroid(points)

    // 计算椭圆的主要特征
    let minDist = Infinity
    let maxDist = 0
    let avgDist = 0

    for (const point of points) {
      const dist = this.distance(point, centroid)
      minDist = Math.min(minDist, dist)
      maxDist = Math.max(maxDist, dist)
      avgDist += dist
    }
    avgDist /= points.length

    // 对于椭圆，我们应该按椭圆方程来偏移，而不是简单缩放
    // 这里使用改进的偏移算法

    const offsetPoints: Point[] = []
    for (const point of points) {
      const dx = point.x - centroid.x
      const dy = point.y - centroid.y
      const currentDist = this.distance(point, centroid)

      if (currentDist === 0) {
        // 中心点，保持不变
        offsetPoints.push({ ...point })
      } else {
        // 计算偏移方向上的单位向量
        const unitX = dx / currentDist
        const unitY = dy / currentDist

        // 沿法线方向偏移
        offsetPoints.push({
          x: point.x + unitX * offset,
          y: point.y + unitY * offset,
        })
      }
    }

    return offsetPoints
  }

  /**
   * 生成偏移点序列 - 添加递归深度保护
   */
  private static generateOffsetPoints(
    points: Point[],
    offset: number,
    recursionDepth: number = 0
  ): Point[] {
    // 防止无限递归
    if (recursionDepth > 2) {
      console.warn('🚫 递归深度过深，使用简化算法')
      return points // 返回原始点，避免堆栈溢出
    }

    console.log(`检测路径类型，点数: ${points.length}, 递归深度: ${recursionDepth}`)
    const isEllipse = this.isEllipsePath(points)
    console.log('是否为椭圆路径:', isEllipse)

    if (isEllipse) {
      console.log('使用椭圆偏移算法')
      return this.offsetEllipsePath(points, offset)
    }

    // 原有逻辑保持不变...
    const offsetPoints: Point[] = []
    const len = points.length

    // 确保路径闭合
    const isClosedPath = this.distance(points[0], points[len - 1]) < 1
    const workingPoints = isClosedPath ? points.slice(0, -1) : points

    // 对于开放路径，生成包围轮廓
    if (!isClosedPath) {
      return this.generateOpenPathOutline(workingPoints, offset, recursionDepth + 1)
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
        offsetPoint = {
          x: current.x + normal2.x,
          y: current.y + normal2.y,
        }
      } else if (i === workingPoints.length - 1 && !isClosedPath) {
        offsetPoint = {
          x: current.x + normal1.x,
          y: current.y + normal1.y,
        }
      } else {
        offsetPoint = this.calculateCornerOffset(current, normal1, normal2, offset)
      }

      offsetPoints.push(offsetPoint)
    }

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
   * 弧线近似为线段 - 修复椭圆处理版本
   */
  private static approximateArc(
    start: Point,
    end: Point,
    rx: number,
    ry: number,
    rotation: number,
    largeArc: boolean,
    sweep: boolean,
    segments: number
  ): Point[] {
    const points: Point[] = [start]

    // 计算起点和终点之间的距离
    const dx = end.x - start.x
    const dy = end.y - start.y
    const distance = Math.sqrt(dx * dx + dy * dy)

    // 对于接近完整椭圆的情况（起点终点很接近）
    if (distance < 0.1 && rx > 0 && ry > 0) {
      // 使用椭圆参数方程生成点
      const centerX = start.x
      const centerY = start.y
      const rotationRad = (rotation * Math.PI) / 180

      for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * 2 * Math.PI
        // 椭圆参数方程
        const x = centerX + rx * Math.cos(angle)
        const y = centerY + ry * Math.sin(angle)

        // 应用旋转
        if (rotation !== 0) {
          const rotatedX =
            centerX + (x - centerX) * Math.cos(rotationRad) - (y - centerY) * Math.sin(rotationRad)
          const rotatedY =
            centerY + (x - centerX) * Math.sin(rotationRad) + (y - centerY) * Math.cos(rotationRad)
          points.push({ x: rotatedX, y: rotatedY })
        } else {
          points.push({ x, y })
        }
      }
      return points
    }

    // 对于普通弧线，使用改进的近似方法
    // 保持原有逻辑但使用更多段数提高精度
    const improvedSegments = Math.max(segments, 20)

    const midX = (start.x + end.x) / 2
    const midY = (start.y + end.y) / 2

    // 计算弧线高度，考虑椭圆特性
    const arcHeight = Math.min(rx, ry) * 0.5

    // 计算方向向量
    const dirX = dx / Math.max(distance, 0.001)
    const dirY = dy / Math.max(distance, 0.001)

    // 计算法向量（垂直于方向向量）
    const normalX = -dirY
    const normalY = dirX

    // 弧线控制点
    const controlX = midX + normalX * arcHeight * (sweep ? 1 : -1)
    const controlY = midY + normalY * arcHeight * (sweep ? 1 : -1)

    // 使用二次贝塞尔曲线近似弧线
    for (let i = 1; i <= improvedSegments; i++) {
      const t = i / improvedSegments
      const x = Math.pow(1 - t, 2) * start.x + 2 * (1 - t) * t * controlX + Math.pow(t, 2) * end.x
      const y = Math.pow(1 - t, 2) * start.y + 2 * (1 - t) * t * controlY + Math.pow(t, 2) * end.y
      points.push({ x, y })
    }

    return points
  }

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
   * 为开放路径生成偏移轮廓 - 改进版本，添加递归保护
   * 对于直线等开放路径，生成胶囊形状（圆角端点+平行线段）
   * 支持正负偏移（外扩和内缩）
   */
  private static generateOpenPathOutline(
    points: Point[],
    offset: number,
    recursionDepth: number = 0
  ): Point[] {
    console.log(
      `🔧 开放路径偏移: ${points.length}个点, offset=${offset}, 递归深度=${recursionDepth}`
    )

    if (points.length < 2) return points

    // 如果偏移为0，返回原始路径
    if (offset === 0) {
      return points
    }

    const radius = Math.abs(offset)

    // 对于简单直线（两点），生成改进的胶囊形状
    if (points.length === 2) {
      return this.generateImprovedCapsuleShape(points[0], points[1], radius, offset > 0)
    }

    // 对于多段线，生成连续的偏移轮廓（不再递归调用）
    return this.generateImprovedMultiSegmentOutline(points, radius, offset > 0)
  }

  /**
   * 生成改进的胶囊形状 - 简化但准确的版本
   * 支持外扩和内缩
   */
  private static generateImprovedCapsuleShape(
    start: Point,
    end: Point,
    radius: number,
    isOutward: boolean
  ): Point[] {
    if (start.x === end.x && start.y === end.y) {
      // 退化为圆形
      return this.generateCirclePoints(start, radius, 16)
    }

    console.log(
      `🔧 生成胶囊形状: 起点(${start.x},${start.y}), 终点(${end.x},${end.y}), 半径=${radius}, 外扩=${isOutward}`
    )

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

    const resultPoints: Point[] = []

    // 如果是内缩且半径过大，返回简化的线段
    if (!isOutward && radius > length / 4) {
      // 内缩过多时，生成细化的线段
      const shrinkFactor = 0.3
      resultPoints.push(
        { x: start.x + unitX * radius * shrinkFactor, y: start.y + unitY * radius * shrinkFactor },
        { x: end.x - unitX * radius * shrinkFactor, y: end.y - unitY * radius * shrinkFactor }
      )
      console.log(`🔧 内缩线段生成: 2个点`)
      return resultPoints
    }

    // 生成标准胶囊形状：更简单的方法
    const segments = 8 // 半圆分段数

    // 计算平行线的四个端点
    const leftStart = { x: start.x + normalX, y: start.y + normalY }
    const leftEnd = { x: end.x + normalX, y: end.y + normalY }
    const rightEnd = { x: end.x - normalX, y: end.y - normalY }
    const rightStart = { x: start.x - normalX, y: start.y - normalY }

    // 从右下角开始，逆时针构建轮廓
    resultPoints.push(rightStart)

    // 1. 起点处的半圆 (从rightStart到leftStart，经过起点后方)
    const startAngle = Math.atan2(-normalY, -normalX) // 指向右侧的角度
    for (let i = 1; i < segments; i++) {
      // 跳过起点和终点避免重复
      const angle = startAngle + (i * Math.PI) / segments
      const px = start.x + radius * Math.cos(angle)
      const py = start.y + radius * Math.sin(angle)
      resultPoints.push({ x: px, y: py })
    }

    // 2. 左侧平行线
    resultPoints.push(leftStart)
    resultPoints.push(leftEnd)

    // 3. 终点处的半圆 (从leftEnd到rightEnd，经过终点前方)
    const endAngle = Math.atan2(normalY, normalX) // 指向左侧的角度
    for (let i = 1; i < segments; i++) {
      // 跳过起点和终点避免重复
      const angle = endAngle + (i * Math.PI) / segments
      const px = end.x + radius * Math.cos(angle)
      const py = end.y + radius * Math.sin(angle)
      resultPoints.push({ x: px, y: py })
    }

    // 4. 右侧平行线 (回到起点)
    resultPoints.push(rightEnd)

    console.log(`🔧 胶囊形状生成完成: ${resultPoints.length}个点`)
    return resultPoints
  }

  /**
   * 生成改进的多段线偏移轮廓 - 修复递归问题
   */
  private static generateImprovedMultiSegmentOutline(
    points: Point[],
    radius: number,
    isOutward: boolean
  ): Point[] {
    console.log(`🔧 多段线偏移: ${points.length}个点, 半径=${radius}, 外扩=${isOutward}`)

    if (points.length < 2) {
      console.warn('🚫 多段线点数不足')
      return points
    }

    // 对于简单直线（两点），使用胶囊算法
    if (points.length === 2) {
      console.log(`🔧 简单直线，使用胶囊算法`)
      return this.generateImprovedCapsuleShape(points[0], points[1], radius, isOutward)
    }

    // 对于复杂多段线，使用简化的端点处理
    console.log(`🔧 复杂多段线，使用简化端点处理`)

    try {
      const offset = isOutward ? radius : -radius
      const offsetPoints: Point[] = []

      // 为每个点计算偏移位置
      for (let i = 0; i < points.length; i++) {
        // 对于端点使用特殊处理
        if (i === 0) {
          // 起点：只考虑与下一个点的关系
          if (i + 1 < points.length) {
            const normal = this.getNormal(points[i], points[i + 1], offset)
            offsetPoints.push({
              x: points[i].x + normal.x,
              y: points[i].y + normal.y,
            })
          } else {
            offsetPoints.push(points[i])
          }
        } else if (i === points.length - 1) {
          // 终点：只考虑与前一个点的关系
          const normal = this.getNormal(points[i - 1], points[i], offset)
          offsetPoints.push({
            x: points[i].x + normal.x,
            y: points[i].y + normal.y,
          })
        } else {
          // 中间点：考虑前后两个点
          const prev = points[i - 1]
          const current = points[i]
          const next = points[i + 1]

          const normal1 = this.getNormal(prev, current, offset)
          const normal2 = this.getNormal(current, next, offset)
          const offsetPoint = this.calculateCornerOffset(current, normal1, normal2, offset)
          offsetPoints.push(offsetPoint)
        }
      }

      console.log(`🔧 多段线偏移完成: ${offsetPoints.length}个点`)
      return offsetPoints
    } catch (error) {
      console.error('🚫 多段线偏移出错:', error)
      return points // 出错时返回原始点
    }
  }

  /**
   * 生成标准胶囊形状（两点之间）- 原有方法保留作为备用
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

    return resultPoints
  }

  /**
   * 判断路径数据是否为圆形
   * @param pathData SVG路径数据
   * @returns 是否为圆形
   */
  /**
   * 判断路径数据是否为圆形
   */
  static isCirclePath(pathData: string): boolean {
    if (!pathData || typeof pathData !== 'string') {
      return false
    }

    try {
      const normalizedPath = pathData
        .replace(/[MLHVCSQTAZmlhvcsqtaz]/g, ' $& ')
        .replace(/,/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

      const tokens = normalizedPath.split(' ')
      let hasArcCommand = false
      let arcStartPoint: Point | null = null
      let arcEndPoint: Point | null = null
      let rx = 0
      let ry = 0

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

            if (!arcStartPoint) {
              arcStartPoint = { x: currentX, y: currentY }
            }
            i += 3
            break
          }

          case 'A': {
            hasArcCommand = true
            rx = parseFloat(tokens[i + 1]) || 0
            ry = parseFloat(tokens[i + 2]) || 0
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

              if (distance < 0.1) {
                return true
              }
            }

            currentX = endX
            currentY = endY
            i += 8
            break
          }

          default:
            // 跳过其他命令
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
        }
      }

      return false
    } catch {
      return false
    }
  }
}
