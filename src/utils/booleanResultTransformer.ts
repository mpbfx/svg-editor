import Konva from 'konva'

/**
 * 布尔运算结果变换器
 * 专门处理布尔运算生成的复杂路径图形的变换操作
 */
export class BooleanResultTransformer {
  private node: Konva.Path | null = null
  private originalPathData: string = ''
  private transformCache: {
    scaleX: number
    scaleY: number
    rotation: number
    x: number
    y: number
  } = {
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    x: 0,
    y: 0
  }

  constructor(node: Konva.Path) {
    this.node = node
    this.originalPathData = node.attrs.originalPathData || node.data()
    this.setupTransformListeners()
  }

  /**
   * 设置变换监听器
   */
  private setupTransformListeners() {
    if (!this.node) return

    // 监听变换开始
    this.node.on('transformstart', () => {
      console.log('🔄 布尔结果变换开始')
      this.cacheCurrentTransform()
    })

    // 监听变换过程
    this.node.on('transform', () => {
      this.handleTransform()
    })

    // 监听变换结束
    this.node.on('transformend', () => {
      console.log('✅ 布尔结果变换完成')
      this.cacheCurrentTransform()
      this.logTransformState()
    })

    // 监听拖拽
    this.node.on('dragmove', () => {
      this.handleDrag()
    })
  }

  /**
   * 缓存当前变换状态
   */
  private cacheCurrentTransform() {
    if (!this.node) return

    this.transformCache = {
      scaleX: this.node.scaleX(),
      scaleY: this.node.scaleY(),
      rotation: this.node.rotation(),
      x: this.node.x(),
      y: this.node.y()
    }
  }

  /**
   * 处理变换
   */
  private handleTransform() {
    if (!this.node) return

    const currentTransform = {
      scaleX: this.node.scaleX(),
      scaleY: this.node.scaleY(),
      rotation: this.node.rotation(),
      x: this.node.x(),
      y: this.node.y()
    }

    // 检查是否需要更新路径数据
    const hasScaleChanged = 
      Math.abs(currentTransform.scaleX - this.transformCache.scaleX) > 0.001 ||
      Math.abs(currentTransform.scaleY - this.transformCache.scaleY) > 0.001

    const hasRotationChanged = 
      Math.abs(currentTransform.rotation - this.transformCache.rotation) > 0.001

    if (hasScaleChanged || hasRotationChanged) {
      this.updatePathForTransform(currentTransform)
    }
  }

  /**
   * 处理拖拽
   */
  private handleDrag() {
    if (!this.node) return

    console.log('🔄 布尔结果拖拽:', {
      x: this.node.x().toFixed(1),
      y: this.node.y().toFixed(1)
    })
  }

  /**
   * 为变换更新路径数据
   */
  private updatePathForTransform(transform: typeof this.transformCache) {
    // 对于路径图形，我们保持原始路径数据不变
    // 让 Konva 的内置变换系统处理缩放和旋转
    console.log('🔄 路径变换更新:', {
      scaleX: transform.scaleX.toFixed(3),
      scaleY: transform.scaleY.toFixed(3),
      rotation: transform.rotation.toFixed(1) + '°'
    })
  }

  /**
   * 记录变换状态
   */
  private logTransformState() {
    if (!this.node) return

    const bbox = this.node.getClientRect()
    console.log('📊 布尔结果变换状态:', {
      位置: `(${this.node.x().toFixed(1)}, ${this.node.y().toFixed(1)})`,
      缩放: `${this.node.scaleX().toFixed(3)} × ${this.node.scaleY().toFixed(3)}`,
      旋转: `${this.node.rotation().toFixed(1)}°`,
      边界框: `${bbox.width.toFixed(1)} × ${bbox.height.toFixed(1)}`
    })
  }

  /**
   * 重置变换
   */
  public resetTransform() {
    if (!this.node) return

    this.node.scaleX(1)
    this.node.scaleY(1)
    this.node.rotation(0)
    this.node.x(0)
    this.node.y(0)
    
    this.cacheCurrentTransform()
    console.log('🔄 布尔结果变换已重置')
  }

  /**
   * 应用变换
   */
  public applyTransform(transform: Partial<typeof this.transformCache>) {
    if (!this.node) return

    if (transform.scaleX !== undefined) this.node.scaleX(transform.scaleX)
    if (transform.scaleY !== undefined) this.node.scaleY(transform.scaleY)
    if (transform.rotation !== undefined) this.node.rotation(transform.rotation)
    if (transform.x !== undefined) this.node.x(transform.x)
    if (transform.y !== undefined) this.node.y(transform.y)

    this.cacheCurrentTransform()
    console.log('🔄 布尔结果变换已应用')
  }

  /**
   * 获取当前变换状态
   */
  public getTransformState() {
    return { ...this.transformCache }
  }

  /**
   * 销毁变换器
   */
  public destroy() {
    if (this.node) {
      this.node.off('transformstart')
      this.node.off('transform')
      this.node.off('transformend')
      this.node.off('dragmove')
    }
    this.node = null
  }
}

/**
 * 为布尔运算结果节点创建变换器
 */
export function createBooleanResultTransformer(node: Konva.Path): BooleanResultTransformer {
  return new BooleanResultTransformer(node)
}
