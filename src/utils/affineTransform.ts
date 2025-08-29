/**
 * 仿射变换工具类
 * 基于Clipper2的变换思想，用于处理2D图形的缩放、旋转、平移等变换
 */

export interface Point2D {
  x: number
  y: number
}

export interface TransformMatrix {
  a: number // scaleX * cos(rotation)
  b: number // scaleX * sin(rotation)
  c: number // -scaleY * sin(rotation)
  d: number // scaleY * cos(rotation)
  e: number // translateX
  f: number // translateY
}

export class AffineTransform {
  private matrix: TransformMatrix

  constructor(matrix?: Partial<TransformMatrix>) {
    this.matrix = {
      a: 1,
      b: 0,
      c: 0,
      d: 1,
      e: 0,
      f: 0,
      ...matrix,
    }
  }

  /**
   * 创建单位矩阵
   */
  static identity(): AffineTransform {
    return new AffineTransform()
  }

  /**
   * 创建平移变换
   */
  static translate(tx: number, ty: number): AffineTransform {
    return new AffineTransform({
      a: 1,
      b: 0,
      c: 0,
      d: 1,
      e: tx,
      f: ty,
    })
  }

  /**
   * 创建缩放变换
   */
  static scale(sx: number, sy: number = sx): AffineTransform {
    return new AffineTransform({
      a: sx,
      b: 0,
      c: 0,
      d: sy,
      e: 0,
      f: 0,
    })
  }

  /**
   * 创建旋转变换（弧度制）
   */
  static rotate(angleRadians: number): AffineTransform {
    const cos = Math.cos(angleRadians)
    const sin = Math.sin(angleRadians)
    return new AffineTransform({
      a: cos,
      b: sin,
      c: -sin,
      d: cos,
      e: 0,
      f: 0,
    })
  }

  /**
   * 创建旋转变换（角度制）
   */
  static rotateDegrees(angleDegrees: number): AffineTransform {
    return AffineTransform.rotate((angleDegrees * Math.PI) / 180)
  }

  /**
   * 围绕指定点旋转
   */
  static rotateAround(angleRadians: number, centerX: number, centerY: number): AffineTransform {
    return AffineTransform.translate(centerX, centerY)
      .combine(AffineTransform.rotate(angleRadians))
      .combine(AffineTransform.translate(-centerX, -centerY))
  }

  /**
   * 围绕指定点旋转（角度制）
   */
  static rotateAroundDegrees(
    angleDegrees: number,
    centerX: number,
    centerY: number
  ): AffineTransform {
    return AffineTransform.rotateAround((angleDegrees * Math.PI) / 180, centerX, centerY)
  }

  /**
   * 链式平移
   */
  translate(tx: number, ty: number): AffineTransform {
    return this.combine(AffineTransform.translate(tx, ty))
  }

  /**
   * 链式缩放
   */
  scale(sx: number, sy: number = sx): AffineTransform {
    return this.combine(AffineTransform.scale(sx, sy))
  }

  /**
   * 链式旋转（弧度制）
   */
  rotate(angleRadians: number): AffineTransform {
    return this.combine(AffineTransform.rotate(angleRadians))
  }

  /**
   * 链式旋转（角度制）
   */
  rotateDegrees(angleDegrees: number): AffineTransform {
    return this.combine(AffineTransform.rotateDegrees(angleDegrees))
  }

  /**
   * 矩阵合成：this × other
   */
  combine(other: AffineTransform): AffineTransform {
    const a = this.matrix
    const b = other.matrix

    return new AffineTransform({
      a: a.a * b.a + a.b * b.c,
      b: a.a * b.b + a.b * b.d,
      c: a.c * b.a + a.d * b.c,
      d: a.c * b.b + a.d * b.d,
      e: a.e * b.a + a.f * b.c + b.e,
      f: a.e * b.b + a.f * b.d + b.f,
    })
  }

  /**
   * 应用变换到单个点
   */
  transformPoint(point: Point2D): Point2D {
    const { a, b, c, d, e, f } = this.matrix
    return {
      x: a * point.x + c * point.y + e,
      y: b * point.x + d * point.y + f,
    }
  }

  /**
   * 应用变换到点数组
   */
  transformPoints(points: Point2D[]): Point2D[] {
    return points.map(point => this.transformPoint(point))
  }

  /**
   * 应用变换到路径（数字对数组）
   */
  transformPath(path: [number, number][]): [number, number][] {
    return path.map(([x, y]) => {
      const transformed = this.transformPoint({ x, y })
      return [transformed.x, transformed.y] as [number, number]
    })
  }

  /**
   * 获取变换矩阵
   */
  getMatrix(): TransformMatrix {
    return { ...this.matrix }
  }

  /**
   * 是否为单位矩阵
   */
  isIdentity(): boolean {
    const { a, b, c, d, e, f } = this.matrix
    const epsilon = 1e-10
    return (
      Math.abs(a - 1) < epsilon &&
      Math.abs(b) < epsilon &&
      Math.abs(c) < epsilon &&
      Math.abs(d - 1) < epsilon &&
      Math.abs(e) < epsilon &&
      Math.abs(f) < epsilon
    )
  }

  /**
   * 转换为CSS transform字符串
   */
  toCSSTransform(): string {
    const { a, b, c, d, e, f } = this.matrix
    return `matrix(${a}, ${b}, ${c}, ${d}, ${e}, ${f})`
  }

  /**
   * 转换为SVG transform字符串
   */
  toSVGTransform(): string {
    const { a, b, c, d, e, f } = this.matrix
    return `matrix(${a} ${b} ${c} ${d} ${e} ${f})`
  }

  /**
   * 从ShapeObject的变换属性创建AffineTransform
   */
  static fromShapeObject(shape: {
    x?: number
    y?: number
    scaleX?: number
    scaleY?: number
    rotation?: number
    centerX?: number
    centerY?: number
  }): AffineTransform {
    const { x = 0, y = 0, scaleX = 1, scaleY = 1, rotation = 0, centerX = 0, centerY = 0 } = shape

    // 变换顺序：平移到中心 → 缩放 → 旋转 → 平移回位置
    let transform = AffineTransform.identity()

    // 1. 如果有旋转中心，先移动到中心
    if (centerX !== 0 || centerY !== 0) {
      transform = transform.translate(-centerX, -centerY)
    }

    // 2. 应用缩放
    if (scaleX !== 1 || scaleY !== 1) {
      transform = transform.scale(scaleX, scaleY)
    }

    // 3. 应用旋转（角度制转弧度制）
    if (rotation !== 0) {
      transform = transform.rotateDegrees(rotation)
    }

    // 4. 移回旋转中心并应用最终位置
    if (centerX !== 0 || centerY !== 0) {
      transform = transform.translate(centerX, centerY)
    }

    // 5. 应用最终平移
    if (x !== 0 || y !== 0) {
      transform = transform.translate(x, y)
    }

    return transform
  }

  /**
   * 调试用：打印矩阵信息
   */
  debug(): string {
    const { a, b, c, d, e, f } = this.matrix
    return `AffineTransform[${a.toFixed(3)}, ${b.toFixed(3)}, ${c.toFixed(3)}, ${d.toFixed(
      3
    )}, ${e.toFixed(3)}, ${f.toFixed(3)}]`
  }
}
