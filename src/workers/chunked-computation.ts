/**
 * 分块计算模块 - 阶段 4：性能精细化
 * 目标：对于 10k+ 路径，Worker 内部分区（R-tree 预过滤）
 */

// 路径点
interface Point {
  x: number
  y: number
}

// 路径段
interface PathSegment {
  type: 'M' | 'L' | 'Z'
  points: number[]
}

// 边界框
interface BoundingBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

// 路径块
interface PathChunk {
  id: string
  paths: PathSegment[]
  boundingBox: BoundingBox
  complexity: number
}

// R-tree 节点
interface RTreeNode {
  boundingBox: BoundingBox
  children: RTreeNode[]
  chunks: PathChunk[]
  isLeaf: boolean
}

/**
 * 计算路径的边界框
 */
function calculateBoundingBox(paths: PathSegment[]): BoundingBox {
  if (paths.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const segment of paths) {
    if (segment.points && segment.points.length >= 2) {
      const x = segment.points[0]
      const y = segment.points[1]
      
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }

  return { minX, minY, maxX, maxY }
}

/**
 * 计算路径复杂度
 */
function calculatePathComplexity(paths: PathSegment[]): number {
  let complexity = 0
  
  for (const segment of paths) {
    if (segment.type === 'M' || segment.type === 'L') {
      complexity += 1
    }
  }
  
  return complexity
}

/**
 * 检查两个边界框是否相交
 */
function boundingBoxesIntersect(box1: BoundingBox, box2: BoundingBox): boolean {
  return !(
    box1.maxX < box2.minX ||
    box1.minX > box2.maxX ||
    box1.maxY < box2.minY ||
    box1.minY > box2.maxY
  )
}

/**
 * 计算边界框的并集
 */
function unionBoundingBoxes(boxes: BoundingBox[]): BoundingBox {
  if (boxes.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const box of boxes) {
    minX = Math.min(minX, box.minX)
    minY = Math.min(minY, box.minY)
    maxX = Math.max(maxX, box.maxX)
    maxY = Math.max(maxY, box.maxY)
  }

  return { minX, minY, maxX, maxY }
}

/**
 * 路径分块器
 */
export class PathChunker {
  private maxChunkSize: number
  private maxChunkComplexity: number

  constructor(maxChunkSize: number = 1000, maxChunkComplexity: number = 500) {
    this.maxChunkSize = maxChunkSize
    this.maxChunkComplexity = maxChunkComplexity
  }

  /**
   * 将路径分割成块
   */
  public chunkPaths(paths: PathSegment[]): PathChunk[] {
    if (paths.length <= this.maxChunkSize) {
      // 路径数量不多，直接作为一个块
      const boundingBox = calculateBoundingBox(paths)
      const complexity = calculatePathComplexity(paths)
      
      return [{
        id: 'chunk_0',
        paths,
        boundingBox,
        complexity
      }]
    }

    // 需要分块
    const chunks: PathChunk[] = []
    let currentChunk: PathSegment[] = []
    let currentComplexity = 0
    let chunkIndex = 0

    for (const segment of paths) {
      const segmentComplexity = segment.type === 'M' || segment.type === 'L' ? 1 : 0
      
      // 检查是否需要开始新块
      if (
        currentChunk.length >= this.maxChunkSize ||
        currentComplexity + segmentComplexity > this.maxChunkComplexity
      ) {
        if (currentChunk.length > 0) {
          chunks.push(this.createChunk(currentChunk, chunkIndex++))
          currentChunk = []
          currentComplexity = 0
        }
      }
      
      currentChunk.push(segment)
      currentComplexity += segmentComplexity
    }

    // 添加最后一个块
    if (currentChunk.length > 0) {
      chunks.push(this.createChunk(currentChunk, chunkIndex))
    }

    return chunks
  }

  /**
   * 创建路径块
   */
  private createChunk(paths: PathSegment[], index: number): PathChunk {
    const boundingBox = calculateBoundingBox(paths)
    const complexity = calculatePathComplexity(paths)
    
    return {
      id: `chunk_${index}`,
      paths,
      boundingBox,
      complexity
    }
  }

  /**
   * 基于空间位置重新分块（R-tree 风格）
   */
  public spatialChunking(paths: PathSegment[], maxDepth: number = 3): PathChunk[] {
    const chunks = this.chunkPaths(paths)
    
    if (chunks.length <= 1 || maxDepth <= 0) {
      return chunks
    }

    // 递归分割
    return this.recursiveSpatialSplit(chunks, maxDepth)
  }

  /**
   * 递归空间分割
   */
  private recursiveSpatialSplit(chunks: PathChunk[], depth: number): PathChunk[] {
    if (depth <= 0 || chunks.length <= 1) {
      return chunks
    }

    // 找到最大的边界框
    let maxArea = 0
    let maxChunkIndex = 0

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i]
      const area = (chunk.boundingBox.maxX - chunk.boundingBox.minX) * 
                   (chunk.boundingBox.maxY - chunk.boundingBox.minY)
      
      if (area > maxArea) {
        maxArea = area
        maxChunkIndex = i
      }
    }

    // 分割最大的块
    const targetChunk = chunks[maxChunkIndex]
    const otherChunks = chunks.filter((_, i) => i !== maxChunkIndex)

    // 按 X 轴分割
    const midX = (targetChunk.boundingBox.minX + targetChunk.boundingBox.maxX) / 2
    
    const leftChunks: PathSegment[] = []
    const rightChunks: PathSegment[] = []

    for (const segment of targetChunk.paths) {
      if (segment.points && segment.points.length >= 2) {
        const x = segment.points[0]
        if (x <= midX) {
          leftChunks.push(segment)
        } else {
          rightChunks.push(segment)
        }
      }
    }

    // 创建新的分割块
    const newChunks: PathChunk[] = []
    
    if (leftChunks.length > 0) {
      newChunks.push(this.createChunk(leftChunks, parseInt(targetChunk.id.split('_')[1]) * 2))
    }
    
    if (rightChunks.length > 0) {
      newChunks.push(this.createChunk(rightChunks, parseInt(targetChunk.id.split('_')[1]) * 2 + 1))
    }

    // 递归分割
    const allChunks = [...otherChunks, ...newChunks]
    return this.recursiveSpatialSplit(allChunks, depth - 1)
  }
}

/**
 * 分块布尔运算执行器
 */
export class ChunkedBooleanExecutor {
  private chunker: PathChunker
  private workerPool: any // WorkerPool 类型

  constructor(workerPool: any, maxChunkSize: number = 1000) {
    this.chunker = new PathChunker(maxChunkSize)
    this.workerPool = workerPool
  }

  /**
   * 执行分块布尔运算
   */
  public async executeChunkedBooleanOp(
    pathsA: PathSegment[],
    pathsB: PathSegment[],
    operation: 'union' | 'intersection' | 'difference' | 'exclusion',
    mode: 'realtime' | 'high-precision' = 'realtime'
  ): Promise<{
    success: boolean
    paths: PathSegment[]
    chunks: PathChunk[]
    metadata: {
      operation: string
      mode: string
      totalChunks: number
      processingTime: number
      parallelization: boolean
    }
  }> {
    const startTime = performance.now()

    try {
      // 1. 分块处理
      const chunksA = this.chunker.spatialChunking(pathsA)
      const chunksB = this.chunker.spatialChunking(pathsB)

      console.log(`📊 路径A分块: ${chunksA.length} 块`)
      console.log(`📊 路径B分块: ${chunksB.length} 块`)

      // 2. 空间预过滤（R-tree 风格）
      const relevantChunks = this.spatialPreFilter(chunksA, chunksB, operation)
      console.log(`📊 空间预过滤后相关块: ${relevantChunks.length}`)

      // 3. 并行执行布尔运算
      const chunkResults = await this.executeParallelBooleanOps(
        relevantChunks,
        operation,
        mode
      )

      // 4. 合并结果
      const mergedPaths = this.mergeChunkResults(chunkResults)
      console.log(`📊 合并后路径数: ${mergedPaths.length}`)

      const processingTime = performance.now() - startTime

      return {
        success: true,
        paths: mergedPaths,
        chunks: relevantChunks,
        metadata: {
          operation,
          mode,
          totalChunks: relevantChunks.length,
          processingTime: Math.round(processingTime),
          parallelization: relevantChunks.length > 1
        }
      }

    } catch (error) {
      console.error('❌ 分块布尔运算失败:', error)
      
      const processingTime = performance.now() - startTime
      
      return {
        success: false,
        paths: [],
        chunks: [],
        metadata: {
          operation,
          mode,
          totalChunks: 0,
          processingTime: Math.round(processingTime),
          parallelization: false
        }
      }
    }
  }

  /**
   * 空间预过滤
   */
  private spatialPreFilter(
    chunksA: PathChunk[],
    chunksB: PathChunk[],
    operation: string
  ): Array<{ chunkA: PathChunk; chunkB: PathChunk }> {
    const relevantChunks: Array<{ chunkA: PathChunk; chunkB: PathChunk }> = []

    for (const chunkA of chunksA) {
      for (const chunkB of chunksB) {
        // 检查边界框是否相交
        if (boundingBoxesIntersect(chunkA.boundingBox, chunkB.boundingBox)) {
          relevantChunks.push({ chunkA, chunkB })
        }
      }
    }

    return relevantChunks
  }

  /**
   * 并行执行布尔运算
   */
  private async executeParallelBooleanOps(
    relevantChunks: Array<{ chunkA: PathChunk; chunkB: PathChunk }>,
    operation: string,
    mode: string
  ): Promise<Array<{ chunkId: string; paths: PathSegment[] }>> {
    const promises = relevantChunks.map(async ({ chunkA, chunkB }) => {
      try {
        const result = await this.workerPool.booleanOp({
          pathA: chunkA.paths,
          pathB: chunkB.paths,
          operation,
          mode
        }, mode === 'realtime' ? 'realtime' : 'high-precision')

        return {
          chunkId: `${chunkA.id}_${chunkB.id}`,
          paths: result.paths || []
        }
      } catch (error) {
        console.error(`❌ 块 ${chunkA.id}_${chunkB.id} 运算失败:`, error)
        return {
          chunkId: `${chunkA.id}_${chunkB.id}`,
          paths: []
        }
      }
    })

    return Promise.all(promises)
  }

  /**
   * 合并块结果
   */
  private mergeChunkResults(chunkResults: Array<{ chunkId: string; paths: PathSegment[] }>): PathSegment[] {
    const mergedPaths: PathSegment[] = []
    const pathMap = new Map<string, PathSegment[]>()

    // 按块ID分组
    for (const result of chunkResults) {
      if (result.paths.length > 0) {
        pathMap.set(result.chunkId, result.paths)
      }
    }

    // 按块ID顺序合并
    const sortedChunkIds = Array.from(pathMap.keys()).sort()
    
    for (const chunkId of sortedChunkIds) {
      const paths = pathMap.get(chunkId)!
      mergedPaths.push(...paths)
    }

    return mergedPaths
  }

  /**
   * 获取分块统计信息
   */
  public getChunkingStats(paths: PathSegment[]): {
    totalPaths: number
    totalComplexity: number
    recommendedChunkSize: number
    estimatedChunks: number
  } {
    const totalPaths = paths.length
    const totalComplexity = calculatePathComplexity(paths)
    
    // 基于复杂度的推荐分块大小
    const recommendedChunkSize = Math.max(100, Math.min(1000, Math.floor(totalComplexity / 10)))
    const estimatedChunks = Math.ceil(totalComplexity / recommendedChunkSize)

    return {
      totalPaths,
      totalComplexity,
      recommendedChunkSize,
      estimatedChunks
    }
  }
}

/**
 * 创建分块执行器的工厂函数
 */
export function createChunkedBooleanExecutor(
  workerPool: any,
  maxChunkSize: number = 1000
): ChunkedBooleanExecutor {
  return new ChunkedBooleanExecutor(workerPool, maxChunkSize)
}
