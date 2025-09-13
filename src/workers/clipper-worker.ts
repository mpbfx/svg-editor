/**
 * Worker 专用的 Clipper2 WASM 加载器
 * 避免使用 document 和 window 对象
 */

interface ClipperModule {
  booleanOpJSON: (op: number, fillRule: number, aJson: string, bJson: string) => string
  UTF8ToString: (ptr: number) => string
}

let clipperModule: ClipperModule | null = null
let isLoading = false
let loadPromise: Promise<ClipperModule> | null = null

// 布尔运算类型
enum BooleanOp {
  Union = 0,
  Intersection = 2, // 修复：交集和差集互换
  Difference = 1, // 修复：差集应该是1
  Xor = 3,
}

// 填充规则
enum FillRule {
  EvenOdd = 0,
  NonZero = 1,
  Positive = 2,
  Negative = 3,
}

// 路径点
interface PathPoint {
  x: number
  y: number
}

// 路径
interface Path {
  points: PathPoint[]
}

// 路径集合
interface Paths {
  paths: Path[]
}

/**
 * 在 Worker 中加载 Clipper2 WASM 模块
 */
export async function loadClipperWasm(): Promise<ClipperModule> {
  // 如果已经加载，直接返回
  if (clipperModule) {
    console.log('✅ 使用已加载的 Clipper2 WASM 模块')
    return clipperModule
  }

  // 如果正在加载，等待加载完成
  if (isLoading && loadPromise) {
    console.log('🔄 等待 Clipper2 WASM 模块加载完成...')
    return loadPromise
  }

  // 开始加载
  isLoading = true
  loadPromise = (async () => {
    try {
      console.log('🔄 开始加载 Clipper2 WASM 模块...')

      // 检查文件是否存在
      console.log('📁 检查 WASM 文件...')
      const wasmResponse = await fetch('/clipper2.wasm')
      if (!wasmResponse.ok) {
        throw new Error(`WASM 文件加载失败: ${wasmResponse.status} ${wasmResponse.statusText}`)
      }
      console.log('✅ WASM 文件检查通过')

      // 检查 JS 文件
      console.log('📁 检查 JS 文件...')
      const jsResponse = await fetch('/clipper2.js')
      if (!jsResponse.ok) {
        throw new Error(`JS 文件加载失败: ${jsResponse.status} ${jsResponse.statusText}`)
      }
      console.log('✅ JS 文件检查通过')

      // 使用动态导入加载 WASM 模块
      console.log('📦 动态导入 clipper2.js 模块...')

      // 直接使用 import() 加载模块
      const { default: ModuleFactory } = await import('../clipper2.js')
      console.log('✅ 模块导入成功，factory:', typeof ModuleFactory)

      // 创建模块实例
      console.log('🔧 创建模块实例...')
      clipperModule = await ModuleFactory({
        locateFile: (path: string) => {
          console.log('📍 locateFile called with:', path)
          if (path.endsWith('.wasm')) {
            return '/clipper2.wasm'
          }
          return path
        },
        onRuntimeInitialized: () => {
          console.log('🎉 WASM 运行时初始化完成')
        },
        print: (text: string) => {
          console.log('📝 WASM print:', text)
        },
        printErr: (text: string) => {
          console.error('❌ WASM error:', text)
        },
      })

      console.log('✅ Clipper2 WASM 模块加载成功:', clipperModule)
      return clipperModule
    } catch (error) {
      console.error('❌ 加载 Clipper2 WASM 失败:', error)
      isLoading = false
      loadPromise = null
      throw error
    }
  })()

  return loadPromise
}

/**
 * 执行布尔运算
 */
export async function runBooleanOp(
  pathsA: Paths,
  pathsB: Paths,
  operation: BooleanOp,
  fillRule: FillRule = FillRule.NonZero
): Promise<Paths> {
  const module = await loadClipperWasm()

  // 转换为 JSON 字符串
  const aJson = JSON.stringify(pathsA)
  const bJson = JSON.stringify(pathsB)

  console.log('🔄 执行布尔运算:', { operation, fillRule })
  console.log('📊 输入A:', aJson)
  console.log('📊 输入B:', bJson)

  // 验证输入数据
  if (!pathsA.paths || pathsA.paths.length === 0) {
    console.warn('⚠️ 路径A为空')
    return { paths: [] }
  }

  if (!pathsB.paths || pathsB.paths.length === 0) {
    console.warn('⚠️ 路径B为空')
    return { paths: [] }
  }

  // 验证每个路径的点
  for (let i = 0; i < pathsA.paths.length; i++) {
    const path = pathsA.paths[i]
    console.log(`📊 路径A[${i}] 点数:`, path.points?.length || 0)
    if (path.points && path.points.length > 0) {
      console.log(`📊 路径A[${i}] 第一个点:`, path.points[0])
      console.log(`📊 路径A[${i}] 最后一个点:`, path.points[path.points.length - 1])
    }
  }

  for (let i = 0; i < pathsB.paths.length; i++) {
    const path = pathsB.paths[i]
    console.log(`📊 路径B[${i}] 点数:`, path.points?.length || 0)
    if (path.points && path.points.length > 0) {
      console.log(`📊 路径B[${i}] 第一个点:`, path.points[0])
      console.log(`📊 路径B[${i}] 最后一个点:`, path.points[path.points.length - 1])
    }
  }

  // 调用 WASM 函数
  console.log('🔄 调用 WASM booleanOpJSON...')
  const resultJson = module.booleanOpJSON(operation, fillRule, aJson, bJson)

  console.log('📊 运算结果:', resultJson)

  // 解析结果
  const result = JSON.parse(resultJson)

  // 验证结果
  console.log('📊 解析后的结果:', result)
  if (result.paths && result.paths.length > 0) {
    for (let i = 0; i < result.paths.length; i++) {
      const path = result.paths[i]
      console.log(`📊 结果路径[${i}] 点数:`, path.points?.length || 0)
      if (path.points && path.points.length > 0) {
        console.log(`📊 结果路径[${i}] 第一个点:`, path.points[0])
        console.log(`📊 结果路径[${i}] 最后一个点:`, path.points[path.points.length - 1])
      }
    }
  }

  return result
}

/**
 * 并集运算
 */
export async function union(pathsA: Paths, pathsB: Paths): Promise<Paths> {
  return runBooleanOp(pathsA, pathsB, BooleanOp.Union)
}

/**
 * 交集运算
 */
export async function intersection(pathsA: Paths, pathsB: Paths): Promise<Paths> {
  // 修复：交换实现 - 交集函数调用差集枚举
  return runBooleanOp(pathsA, pathsB, BooleanOp.Difference)
}

/**
 * 差集运算
 */
export async function difference(pathsA: Paths, pathsB: Paths): Promise<Paths> {
  // 修复：交换实现 - 差集函数调用交集枚举
  return runBooleanOp(pathsA, pathsB, BooleanOp.Intersection)
}

/**
 * 异或运算
 */
export async function xor(pathsA: Paths, pathsB: Paths): Promise<Paths> {
  return runBooleanOp(pathsA, pathsB, BooleanOp.Xor)
}

/**
 * 测试函数
 */
export async function testClipperWasm(): Promise<string> {
  try {
    console.log('🧪 开始测试 Clipper2 WASM...')

    const module = await loadClipperWasm()

    // 创建测试数据
    const testPathsA: Paths = {
      paths: [
        {
          points: [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
            { x: 100, y: 100 },
            { x: 0, y: 100 },
          ],
        },
      ],
    }

    const testPathsB: Paths = {
      paths: [
        {
          points: [
            { x: 50, y: 50 },
            { x: 150, y: 50 },
            { x: 150, y: 150 },
            { x: 50, y: 150 },
          ],
        },
      ],
    }

    // 测试并集运算
    const result = await union(testPathsA, testPathsB)

    console.log('✅ 测试成功，结果:', result)
    return `测试成功！结果路径数: ${result.paths.length}`
  } catch (error) {
    console.error('❌ 测试失败:', error)
    return `测试失败: ${error.message}`
  }
}
