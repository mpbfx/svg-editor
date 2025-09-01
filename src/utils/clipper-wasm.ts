// Clipper2 WASM 接口
// 用于加载和调用编译好的 WebAssembly 模块

interface ClipperModule {
  booleanOpJSON: (op: number, fillRule: number, aJson: string, bJson: string) => string
  UTF8ToString: (ptr: number) => string
}

let clipperModule: ClipperModule | null = null
let isLoading = false
let loadPromise: Promise<ClipperModule> | null = null

// 加载 WASM 模块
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

      // 创建一个 script 标签来加载模块
      const script = document.createElement('script')
      script.type = 'module'
      script.textContent = `
        import('/clipper2.js').then(module => {
          window.Clipper2Module = module.default;
          window.Clipper2Loaded = true;
        }).catch(error => {
          console.error('Failed to load Clipper2 module:', error);
          window.Clipper2Error = error;
        });
      `
      document.head.appendChild(script)

      // 等待模块加载完成
      let attempts = 0
      const maxAttempts = 50 // 5秒超时

      while (!window.Clipper2Loaded && !window.Clipper2Error && attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 100))
        attempts++
      }

      if (window.Clipper2Error) {
        throw window.Clipper2Error
      }

      if (!window.Clipper2Module) {
        throw new Error('Clipper2 模块加载超时')
      }

      const factory = window.Clipper2Module
      console.log('✅ 模块导入成功，factory:', typeof factory)

      // 创建模块实例
      console.log('🔧 创建模块实例...')
      clipperModule = await factory({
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

// 布尔运算类型枚举
export enum BooleanOp {
  UNION = 0,
  DIFFERENCE = 1,
  INTERSECTION = 2,
  XOR = 3,
}

// 填充规则枚举
export enum FillRule {
  EVEN_ODD = 0,
  NON_ZERO = 1,
  POSITIVE = 2,
  NEGATIVE = 3,
}

// 路径点接口
export interface PathPoint {
  x: number
  y: number
}

// 路径接口
export interface Path {
  points: PathPoint[]
}

// 路径集合接口
export interface Paths {
  paths: Path[]
}

// 执行布尔运算
export async function runBooleanOp(
  op: BooleanOp,
  fillRule: FillRule,
  pathsA: Paths,
  pathsB: Paths
): Promise<Paths> {
  const module = await loadClipperWasm()

  try {
    // 转换为 JSON 字符串
    const aJson = JSON.stringify(pathsA)
    const bJson = JSON.stringify(pathsB)

    console.log('🔄 执行布尔运算:', {
      op: BooleanOp[op],
      fillRule: FillRule[fillRule],
      pathsA: pathsA.paths.length,
      pathsB: pathsB.paths.length,
    })

    // 调用 WASM 函数
    const resultJson = module.booleanOpJSON(op, fillRule, aJson, bJson)

    // 解析结果
    const result = JSON.parse(resultJson) as Paths

    console.log('✅ 布尔运算完成，结果路径数:', result.paths.length)
    return result
  } catch (error) {
    console.error('❌ 布尔运算失败:', error)
    throw error
  }
}

// 便捷函数：并集运算
export async function union(pathsA: Paths, pathsB: Paths): Promise<Paths> {
  return runBooleanOp(BooleanOp.UNION, FillRule.EVEN_ODD, pathsA, pathsB)
}

// 便捷函数：差集运算
export async function difference(pathsA: Paths, pathsB: Paths): Promise<Paths> {
  return runBooleanOp(BooleanOp.DIFFERENCE, FillRule.EVEN_ODD, pathsA, pathsB)
}

// 便捷函数：交集运算
export async function intersection(pathsA: Paths, pathsB: Paths): Promise<Paths> {
  return runBooleanOp(BooleanOp.INTERSECTION, FillRule.EVEN_ODD, pathsA, pathsB)
}

// 便捷函数：异或运算
export async function xor(pathsA: Paths, pathsB: Paths): Promise<Paths> {
  return runBooleanOp(BooleanOp.XOR, FillRule.EVEN_ODD, pathsA, pathsB)
}

// 测试函数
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
    return `测试成功！结果路径数: ${result.paths.length}，模块状态: ${module ? '已加载' : '未加载'}`
  } catch (error) {
    console.error('❌ 测试失败:', error)
    return `测试失败: ${error.message}`
  }
}

// 声明全局变量类型
declare global {
  interface Window {
    Clipper2Module?: any
    Clipper2Loaded?: boolean
    Clipper2Error?: Error
  }
}
