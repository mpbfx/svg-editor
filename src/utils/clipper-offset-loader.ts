// 偏移枚举定义（与原有保持一致）
export const JoinType = {
  Square: 0,
  Round: 1,
  Miter: 2,
  Bevel: 3,
}

export const EndType = {
  Polygon: 0,
  Joined: 1,
  Butt: 2,
  Square: 3,
  Round: 4,
}

let clipper2OffsetModule: any = null

// 加载 Clipper2 偏移 WASM 模块
export async function loadClipper2OffsetModule(): Promise<any> {
  if (clipper2OffsetModule) {
    return clipper2OffsetModule
  }

  try {
    console.log('🔄 加载 Clipper2 偏移 WASM 模块...')

    // 动态导入偏移 WASM 模块
    // @ts-ignore - WASM模块没有类型声明
    const module = await import('/public/clipper2-offset.js')
    clipper2OffsetModule = await module.default()

    console.log('✅ Clipper2 偏移 WASM 模块加载成功')
    console.log('🔍 可用的偏移函数:', Object.keys(clipper2OffsetModule))
    return clipper2OffsetModule
  } catch (error) {
    console.error('❌ 加载 Clipper2 偏移 WASM 模块失败:', error)
    throw error
  }
}

// 执行路径偏移
export async function executePathOffset(
  pathsJson: string,
  delta: number,
  joinType: number = 1, // Round
  endType: number = 0,  // Polygon
  miterLimit: number = 2.0,
  arcTolerance: number = 0.25
): Promise<string> {
  try {
    const module = await loadClipper2OffsetModule()

    console.log('🔧 执行 Clipper2 路径偏移:', {
      delta,
      joinType,
      endType,
      miterLimit,
      arcTolerance,
    })
    console.log('📊 输入路径:', pathsJson)

    // 检查 WASM 函数是否存在
    if (!module.offsetPaths) {
      console.error('❌ WASM 偏移模块中没有 offsetPaths 函数')
      console.log('🔍 可用的函数:', Object.keys(module))
      throw new Error('WASM 偏移模块中没有 offsetPaths 函数')
    }

    // 调用 WASM 偏移函数
    console.log('🔍 准备调用 module.offsetPaths...')
    const result = module.offsetPaths(pathsJson, delta, joinType, endType, miterLimit, arcTolerance)

    console.log('📊 Clipper2 偏移结果:', result)
    return result
  } catch (error) {
    console.error('❌ 执行路径偏移失败:', error)
    throw error
  }
}

// 测试偏移函数
export async function testClipper2Offset(): Promise<string> {
  try {
    const module = await loadClipper2OffsetModule()
    
    if (!module.testOffset) {
      throw new Error('testOffset 函数不存在')
    }
    
    return module.testOffset()
  } catch (error) {
    console.error('❌ 测试 Clipper2 偏移失败:', error)
    throw error
  }
}
