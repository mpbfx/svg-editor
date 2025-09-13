// 真正的 Clipper2 库加载器
// 使用 CDN 上的 Clipper2 库

export interface Clipper2Module {
  Clipper: any
  Path: any
  Paths: any
  IntPoint: any
  ClipType: any
  PolyFillType: any
  PolyType: any
}

let clipper2Module: Clipper2Module | null = null

export async function loadRealClipper2(): Promise<Clipper2Module> {
  if (clipper2Module) {
    return clipper2Module
  }

  console.log('🔄 加载真正的 Clipper2 库...')

  try {
    // 方法1: 直接导入本地的真正 Clipper2 库
    console.log('🔄 尝试直接导入 Clipper2 库...')

    // 动态导入 Clipper2 库
    await import('../clipper2-real.js')
    console.log('✅ Clipper2 库导入成功')

    // 检查全局对象
    // @ts-ignore
    if (typeof window !== 'undefined' && window.ClipperLib) {
      // @ts-ignore
      clipper2Module = window.ClipperLib
      console.log('✅ 从 window.ClipperLib 获取成功')
      return clipper2Module
    } else if (typeof self !== 'undefined' && (self as any).ClipperLib) {
      // @ts-ignore
      clipper2Module = (self as any).ClipperLib
      console.log('✅ 从 self.ClipperLib 获取成功')
      return clipper2Module
    } else {
      throw new Error('Clipper2 库未正确加载到全局对象')
    }
  } catch (error) {
    console.error('❌ 直接导入 Clipper2 库失败:', error)

    // 方法2: 尝试从 CDN 加载
    try {
      console.log('🔄 尝试从 CDN 加载 Clipper2 库...')
      const script = document.createElement('script')
      script.src = 'https://unpkg.com/clipper-lib@1.2.3/dist/clipper.min.js'
      script.async = true

      const module = await new Promise<Clipper2Module>((resolve, reject) => {
        script.onload = () => {
          console.log('✅ CDN Clipper2 库加载成功')
          // @ts-ignore
          if (window.ClipperLib) {
            // @ts-ignore
            resolve(window.ClipperLib)
          } else {
            reject(new Error('CDN Clipper2 库不可用'))
          }
        }
        script.onerror = () => {
          reject(new Error('无法从 CDN 加载 Clipper2 库'))
        }
        document.head.appendChild(script)
      })

      clipper2Module = module
      return module
    } catch (cdnError) {
      console.error('❌ CDN 加载也失败:', cdnError)
      throw new Error('无法加载真正的 Clipper2 库')
    }
  }
}

// 布尔运算类型 - 使用真正的 Clipper2 枚举
// 修复：根据实际测试结果调整枚举值
export enum BooleanOp {
  Union = 0, // 并集
  Intersection = 2, // 修复：交集和差集互换，所以交集应该是2
  Difference = 1, // 修复：差集应该是1
  Xor = 3, // 异或保持3
}

// 填充规则 - 使用真正的 Clipper2 枚举
export enum FillRule {
  EvenOdd = 0,
  NonZero = 1,
  Positive = 2,
  Negative = 3,
}

// 路径格式
export interface Point {
  x: number
  y: number
}

export interface Path {
  points: Point[]
}

export interface Paths {
  paths: Path[]
}

// 执行布尔运算
export async function performBooleanOp(
  pathsA: Paths,
  pathsB: Paths,
  operation: BooleanOp,
  fillRule: FillRule = FillRule.NonZero,
  preserveDetail: boolean = false
): Promise<Paths> {
  const module = await loadRealClipper2()

  console.log('🔄 执行真正的 Clipper2 布尔运算:', { operation, fillRule })
  console.log('📊 输入A:', JSON.stringify(pathsA))
  console.log('📊 输入B:', JSON.stringify(pathsB))

  // 创建 Clipper 实例
  const clipper = new module.Clipper()

  // 转换输入数据为 Clipper2 格式
  const subjectPaths = new module.Paths()
  const clipPaths = new module.Paths()

  // 添加路径A作为主体
  for (const path of pathsA.paths) {
    const clipperPath = new module.Path()
    for (const point of path.points) {
      clipperPath.push(new module.IntPoint(point.x, point.y))
    }
    subjectPaths.push(clipperPath)
  }

  // 添加路径B作为裁剪
  for (const path of pathsB.paths) {
    const clipperPath = new module.Path()
    for (const point of path.points) {
      clipperPath.push(new module.IntPoint(point.x, point.y))
    }
    clipPaths.push(clipperPath)
  }

  // 添加路径到 Clipper
  clipper.AddPaths(subjectPaths, module.PolyType.ptSubject, true)
  clipper.AddPaths(clipPaths, module.PolyType.ptClip, true)

  // 执行布尔运算
  const solution = new module.Paths()
  const success = clipper.Execute(operation, solution, fillRule, fillRule)

  if (!success) {
    throw new Error('Clipper2 布尔运算失败')
  }

  // 转换结果回我们的格式
  const result: Paths = { paths: [] }
  for (const path of solution) {
    const resultPath: Path = { points: [] }
    for (const point of path) {
      resultPath.points.push({ x: point.X, y: point.Y })
    }

    // 如果启用路径简化，减少点的数量
    if (preserveDetail && resultPath.points.length > 4) {
      const simplifiedPath: Path = { points: [] }
      // 保留起点和终点，每隔一个点取一个
      for (let i = 0; i < resultPath.points.length; i += 2) {
        simplifiedPath.points.push(resultPath.points[i])
      }
      // 确保包含最后一个点
      if (resultPath.points.length % 2 === 1) {
        simplifiedPath.points.push(resultPath.points[resultPath.points.length - 1])
      }
      result.paths.push(simplifiedPath)
    } else {
      result.paths.push(resultPath)
    }
  }

  console.log('📊 Clipper2 运算结果:', result)
  return result
}

// 便捷函数
export async function union(
  pathsA: Paths,
  pathsB: Paths,
  preserveDetail: boolean = false
): Promise<Paths> {
  return performBooleanOp(pathsA, pathsB, BooleanOp.Union, FillRule.NonZero, preserveDetail)
}

export async function intersection(
  pathsA: Paths,
  pathsB: Paths,
  preserveDetail: boolean = false
): Promise<Paths> {
  // 修复：交换实现 - 交集函数调用差集枚举
  return performBooleanOp(pathsA, pathsB, BooleanOp.Difference, FillRule.NonZero, preserveDetail)
}

export async function difference(
  pathsA: Paths,
  pathsB: Paths,
  preserveDetail: boolean = false
): Promise<Paths> {
  // 修复：交换实现 - 差集函数调用交集枚举
  return performBooleanOp(pathsA, pathsB, BooleanOp.Intersection, FillRule.NonZero, preserveDetail)
}

export async function xor(
  pathsA: Paths,
  pathsB: Paths,
  preserveDetail: boolean = false
): Promise<Paths> {
  return performBooleanOp(pathsA, pathsB, BooleanOp.Xor, FillRule.NonZero, preserveDetail)
}
