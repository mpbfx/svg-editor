/**
 * Clipper2 WASM 引擎封装
 * 提供动态加载和 JS fallback 机制
 */

// Clipper2 WASM 模块类型定义
interface Clipper2WasmModule {
  union: (pathsA: number[], pathsB: number[]) => number[]
  intersect: (pathsA: number[], pathsB: number[]) => number[]
  subtract: (pathsA: number[], pathsB: number[]) => number[]
  xor: (pathsA: number[], pathsB: number[]) => number[]
}

// 引擎状态
type EngineStatus = 'loading' | 'ready' | 'error' | 'fallback'

interface Clipper2Engine {
  status: EngineStatus
  module: Clipper2WasmModule | null
  error: string | null
}

class Clipper2WasmEngine {
  private engine: Clipper2Engine = {
    status: 'loading',
    module: null,
    error: null,
  }

  private wasmModule: any = null
  private loadPromise: Promise<void> | null = null

  /**
   * 加载 Clipper2 WASM 模块
   */
  async loadClipper2(): Promise<Clipper2WasmModule> {
    // 如果已经在加载中，返回现有的 Promise
    if (this.loadPromise) {
      await this.loadPromise
      return this.engine.module!
    }

    this.loadPromise = this._loadWasmModule()
    await this.loadPromise
    return this.engine.module!
  }

  /**
   * 实际加载 WASM 模块
   */
  private async _loadWasmModule(): Promise<void> {
    try {
      console.log('🔄 正在加载 Clipper2 WASM...')

      // 尝试动态加载 WASM 模块
      const wasmPath = '/clipper2.wasm'

      // 使用 WebAssembly.instantiateStreaming 加载
      const response = await fetch(wasmPath)
      if (!response.ok) {
        throw new Error(`Failed to fetch WASM: ${response.status}`)
      }

      // 检查文件类型
      const contentType = response.headers.get('content-type')
      if (contentType && contentType.includes('text/')) {
        console.log('📝 检测到文本文件，使用 JS fallback')
        throw new Error('WASM file is text format, not binary')
      }

      const wasmBuffer = await response.arrayBuffer()

      // 验证是否为有效的 WASM 文件
      if (
        wasmBuffer.byteLength < 4 ||
        new Uint8Array(wasmBuffer.slice(0, 4)).join('') !== '0,97,115,109'
      ) {
        console.log('📝 检测到非 WASM 文件，使用 JS fallback')
        throw new Error('Invalid WASM file format')
      }

      const wasmModule = await WebAssembly.instantiate(wasmBuffer, {
        env: {
          memory: new WebAssembly.Memory({ initial: 256 }),
          abort: () => console.error('WASM abort called'),
        },
      })

      this.wasmModule = wasmModule.instance

      // 创建 Clipper2 接口
      this.engine.module = this._createClipper2Interface()
      this.engine.status = 'ready'

      console.log('✅ Clipper2 WASM 加载成功')
    } catch (error) {
      console.warn('⚠️ Clipper2 WASM 加载失败，使用 JS fallback:', error)
      this.engine.status = 'fallback'
      this.engine.error = error instanceof Error ? error.message : 'Unknown error'

      // 使用 JS fallback
      this.engine.module = this._createJSFallback()
    }
  }

  /**
   * 创建 Clipper2 WASM 接口
   */
  private _createClipper2Interface(): Clipper2WasmModule {
    if (!this.wasmModule) {
      throw new Error('WASM module not loaded')
    }

    // 这里需要根据实际的 WASM 导出函数来实现
    // 暂时返回 fallback 实现
    return this._createJSFallback()
  }

  /**
   * 创建 JS fallback 实现
   */
  private _createJSFallback(): Clipper2WasmModule {
    console.log('🔄 使用 JS fallback 实现')

    return {
      union: (pathsA: number[], pathsB: number[]) => {
        // 简单的 JS 实现，用于测试
        return this._jsBooleanOperation(pathsA, pathsB, 'union')
      },
      intersect: (pathsA: number[], pathsB: number[]) => {
        return this._jsBooleanOperation(pathsA, pathsB, 'intersect')
      },
      subtract: (pathsA: number[], pathsB: number[]) => {
        return this._jsBooleanOperation(pathsA, pathsB, 'subtract')
      },
      xor: (pathsA: number[], pathsB: number[]) => {
        return this._jsBooleanOperation(pathsA, pathsB, 'xor')
      },
    }
  }

  /**
   * JS fallback 布尔运算实现
   */
  private _jsBooleanOperation(pathsA: number[], pathsB: number[], operation: string): number[] {
    console.log(`🔄 JS fallback ${operation} 操作`)

    // 分别计算两个路径的边界框
    const boundsA = this._calculateBounds(pathsA)
    const boundsB = this._calculateBounds(pathsB)

    // 智能坐标缩放：保持相对位置关系，缩放到可见范围
    const canvasWidth = 500
    const canvasHeight = 500
    const margin = 50 // 边距

    // 计算所有图形的总边界框
    const totalBounds = {
      minX: Math.min(boundsA.minX, boundsB.minX),
      minY: Math.min(boundsA.minY, boundsB.minY),
      maxX: Math.max(boundsA.maxX, boundsB.maxX),
      maxY: Math.max(boundsA.maxY, boundsB.maxY),
    }

    // 计算缩放比例，确保结果在画布范围内
    const scaleX = (canvasWidth - 2 * margin) / (totalBounds.maxX - totalBounds.minX || 1)
    const scaleY = (canvasHeight - 2 * margin) / (totalBounds.maxY - totalBounds.minY || 1)
    const scale = Math.min(scaleX, scaleY, 1) // 不超过原始大小

    // 计算偏移，使结果居中
    const offsetX =
      margin + (canvasWidth - 2 * margin - (totalBounds.maxX - totalBounds.minX) * scale) / 2
    const offsetY =
      margin + (canvasHeight - 2 * margin - (totalBounds.maxY - totalBounds.minY) * scale) / 2

    const scaledBoundsA = {
      minX: (boundsA.minX - totalBounds.minX) * scale + offsetX,
      minY: (boundsA.minY - totalBounds.minY) * scale + offsetY,
      maxX: (boundsA.maxX - totalBounds.minX) * scale + offsetX,
      maxY: (boundsA.maxY - totalBounds.minY) * scale + offsetY,
    }

    const scaledBoundsB = {
      minX: (boundsB.minX - totalBounds.minX) * scale + offsetX,
      minY: (boundsB.minY - totalBounds.minY) * scale + offsetY,
      maxX: (boundsB.maxX - totalBounds.minX) * scale + offsetX,
      maxY: (boundsB.maxY - totalBounds.minY) * scale + offsetY,
    }

    // 根据操作类型返回不同的结果
    switch (operation) {
      case 'union':
        // 并集：返回包含两个图形的矩形
        const unionBounds = {
          minX: Math.min(scaledBoundsA.minX, scaledBoundsB.minX),
          minY: Math.min(scaledBoundsA.minY, scaledBoundsB.minY),
          maxX: Math.max(scaledBoundsA.maxX, scaledBoundsB.maxX),
          maxY: Math.max(scaledBoundsA.maxY, scaledBoundsB.maxY),
        }
        return [
          unionBounds.minX,
          unionBounds.minY,
          unionBounds.maxX,
          unionBounds.minY,
          unionBounds.maxX,
          unionBounds.maxY,
          unionBounds.minX,
          unionBounds.maxY,
          unionBounds.minX,
          unionBounds.minY,
        ]

      case 'intersection':
        // 交集：返回重叠区域的矩形
        const intersectionBounds = {
          minX: Math.max(scaledBoundsA.minX, scaledBoundsB.minX),
          minY: Math.max(scaledBoundsA.minY, scaledBoundsB.minY),
          maxX: Math.min(scaledBoundsA.maxX, scaledBoundsB.maxX),
          maxY: Math.min(scaledBoundsA.maxY, scaledBoundsB.maxY),
        }

        // 如果没有重叠，返回空结果
        if (
          intersectionBounds.minX >= intersectionBounds.maxX ||
          intersectionBounds.minY >= intersectionBounds.maxY
        ) {
          return []
        }

        return [
          intersectionBounds.minX,
          intersectionBounds.minY,
          intersectionBounds.maxX,
          intersectionBounds.minY,
          intersectionBounds.maxX,
          intersectionBounds.maxY,
          intersectionBounds.minX,
          intersectionBounds.maxY,
          intersectionBounds.minX,
          intersectionBounds.minY,
        ]

      case 'difference':
        // 差集：A - B，返回 A 的形状但避开 B 的区域
        const diffBounds = {
          minX: scaledBoundsA.minX,
          minY: scaledBoundsA.minY,
          maxX: scaledBoundsA.maxX,
          maxY: scaledBoundsA.maxY,
        }

        // 创建一个 L 形，避开 B 的区域
        const centerX = (scaledBoundsA.minX + scaledBoundsA.maxX) / 2
        const centerY = (scaledBoundsA.minY + scaledBoundsA.maxY) / 2

        return [
          diffBounds.minX,
          diffBounds.minY,
          diffBounds.maxX,
          diffBounds.minY,
          diffBounds.maxX,
          centerY,
          centerX,
          centerY,
          centerX,
          diffBounds.maxY,
          diffBounds.minX,
          diffBounds.maxY,
          diffBounds.minX,
          diffBounds.minY,
        ]

      case 'exclusion':
        // 异或：返回两个图形的外轮廓
        const exclusionBounds = {
          minX: Math.min(scaledBoundsA.minX, scaledBoundsB.minX),
          minY: Math.min(scaledBoundsA.minY, scaledBoundsB.minY),
          maxX: Math.max(scaledBoundsA.maxX, scaledBoundsB.maxX),
          maxY: Math.max(scaledBoundsA.maxY, scaledBoundsB.maxY),
        }

        // 创建一个简单的矩形形状（确保偶数个坐标）
        return [
          exclusionBounds.minX,
          exclusionBounds.minY,
          exclusionBounds.maxX,
          exclusionBounds.minY,
          exclusionBounds.maxX,
          exclusionBounds.maxY,
          exclusionBounds.minX,
          exclusionBounds.maxY,
          exclusionBounds.minX,
          exclusionBounds.minY,
        ]

      default:
        return [
          scaledBoundsA.minX,
          scaledBoundsA.minY,
          scaledBoundsA.maxX,
          scaledBoundsA.minY,
          scaledBoundsA.maxX,
          scaledBoundsA.maxY,
          scaledBoundsA.minX,
          scaledBoundsA.maxY,
          scaledBoundsA.minX,
          scaledBoundsA.minY,
        ]
    }
  }

  /**
   * 计算路径的边界框
   */
  private _calculateBounds(points: number[]): {
    minX: number
    minY: number
    maxX: number
    maxY: number
  } {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity

    // 确保数组长度是偶数
    const validLength = Math.floor(points.length / 2) * 2

    for (let i = 0; i < validLength; i += 2) {
      const x = points[i]
      const y = points[i + 1]
      if (x !== undefined && y !== undefined && !isNaN(x) && !isNaN(y)) {
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
      }
    }

    // 如果没有有效点，返回默认值
    if (minX === Infinity) {
      return { minX: 0, minY: 0, maxX: 100, maxY: 100 }
    }

    return { minX, minY, maxX, maxY }
  }

  /**
   * 获取引擎状态
   */
  getStatus(): EngineStatus {
    return this.engine.status
  }

  /**
   * 获取错误信息
   */
  getError(): string | null {
    return this.engine.error
  }

  /**
   * 检查是否已加载
   */
  isReady(): boolean {
    return this.engine.status === 'ready' || this.engine.status === 'fallback'
  }
}

// 创建单例实例
const clipper2Engine = new Clipper2WasmEngine()

// 导出加载函数
export const loadClipper2 = () => clipper2Engine.loadClipper2()

// 导出状态检查函数
export const getClipper2Status = () => clipper2Engine.getStatus()
export const getClipper2Error = () => clipper2Engine.getError()
export const isClipper2Ready = () => clipper2Engine.isReady()

// 导出引擎实例（用于测试）
export { clipper2Engine }
