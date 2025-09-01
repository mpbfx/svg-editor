import { BooleanOpType, FillRule } from '@/types'

// 定义 ClipType 和 FillRule 枚举
export const ClipType = {
  Union: 0,
  Diff: 1,
  Intersect: 2,
  Xor: 3,
}

export const FillRule = {
  NonZero: 0,
  EvenOdd: 1,
  Positive: 2,
  Negative: 3,
}

// 定义偏移相关的枚举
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

let clipper2Module: any = null

// 加载 Clipper2 WASM 模块
export async function loadClipper2Module(): Promise<any> {
  if (clipper2Module) {
    return clipper2Module
  }

  try {
    console.log('🔄 加载 Clipper2 WASM 模块...')

    // 动态导入 WASM 模块
    const module = await import('/public/clipper2.js')
    clipper2Module = await module.default()

    console.log('✅ Clipper2 WASM 模块加载成功')
    return clipper2Module
  } catch (error) {
    console.error('❌ 加载 Clipper2 WASM 模块失败:', error)
    throw error
  }
}

// 执行布尔运算
export async function executeBooleanOp(
  subjJson: string,
  clipJson: string,
  opType: BooleanOpType,
  fillRule: FillRule
): Promise<string> {
  try {
    const module = await loadClipper2Module()

    // 转换操作类型
    let clipType: number
    switch (opType) {
      case 'union':
        clipType = ClipType.Union
        break
      case 'subtract':
        clipType = ClipType.Diff
        break
      case 'intersect':
        clipType = ClipType.Intersect
        break
      case 'xor':
        clipType = ClipType.Xor
        break
      default:
        clipType = ClipType.Union
    }

    // 转换填充规则
    let fillRuleType: number
    switch (fillRule) {
      case FillRule.NonZero:
        fillRuleType = FillRule.NonZero
        break
      case FillRule.EvenOdd:
        fillRuleType = FillRule.EvenOdd
        break
      default:
        fillRuleType = FillRule.NonZero
    }

    console.log('🔧 执行 Clipper2 布尔运算:', {
      operation: opType,
      clipType,
      fillRule: fillRule,
      fillRuleType,
    })
    console.log('📊 输入A:', subjJson)
    console.log('📊 输入B:', clipJson)

    // 检查 WASM 函数是否存在
    if (!module.booleanOpJSON) {
      console.error('❌ WASM 模块中没有 booleanOpJSON 函数')
      console.log('🔍 可用的函数:', Object.keys(module))
      throw new Error('WASM 模块中没有 booleanOpJSON 函数')
    }

    // 调用 WASM 函数
    console.log('🔍 准备调用 module.booleanOpJSON...')
    const result = module.booleanOpJSON(subjJson, clipJson, clipType, fillRuleType)

    console.log('📊 Clipper2 运算结果:', result)
    return result
  } catch (error) {
    console.error('❌ 执行布尔运算失败:', error)
    throw error
  }
}

// 执行路径偏移
export async function executePathOffset(
  pathsJson: string,
  delta: number,
  joinType: number = 1, // Round
  endType: number = 0, // Polygon
  miterLimit: number = 2.0,
  arcTolerance: number = 0.0
): Promise<string> {
  try {
    const module = await loadClipper2Module()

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
      console.error('❌ WASM 模块中没有 offsetPaths 函数')
      console.log('🔍 可用的函数:', Object.keys(module))
      throw new Error('WASM 模块中没有 offsetPaths 函数')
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

//批量布尔运算
export async function executeBatchBooleanOp(
  subjectsJson: string[],
  opType: BooleanOpType,
  fillRule: FillRule = FillRule.EvenOdd // 默认使用 EvenOdd
): Promise<string> {
  try {
    const module = await loadClipper2Module()
    let clipType: number
    switch (opType) {
      case 'union':
        clipType = ClipType.Union
        break
      case 'subtract':
        clipType = ClipType.Diff
        break
      case 'intersect':
        clipType = ClipType.Intersect
        break
      case 'xor':
        clipType = ClipType.Xor
        break
      default:
        clipType = ClipType.Union
    }

    let fillRuleType: number
    switch (fillRule) {
      case FillRule.NonZero:
        fillRuleType = FillRule.NonZero
        break
      case FillRule.EvenOdd:
        fillRuleType = FillRule.EvenOdd
        break
      case FillRule.Positive:
        fillRuleType = FillRule.Positive
        break
      case FillRule.Negative:
        fillRuleType = FillRule.Negative
        break
      default:
        fillRuleType = FillRule.EvenOdd // 默认 EvenOdd
    }

    console.log('🔧 执行 Clipper2 批量布尔运算:', {
      operation: opType,
      clipType,
      fillRule,
      fillRuleType,
    })
    console.log('📊 输入路径数量:', subjectsJson.length)

    // 检查路径方向并强制闭合
    function ensureClosedAndCounterClockwise(paths: any[]): any[] {
      return paths.map(path => {
        let points = path.points
        // 强制闭合
        if (
          points.length > 0 &&
          (points[0].x !== points[points.length - 1].x ||
            points[0].y !== points[points.length - 1].y)
        ) {
          points.push({ ...points[0] })
        }
        // 检查方向（Shoelace 公式）
        let sum = 0
        for (let i = 0; i < points.length - 1; i++) {
          const p1 = points[i]
          const p2 = points[(i + 1) % points.length]
          sum += (p2.x - p1.x) * (p2.y + p1.y)
        }
        if (sum > 0) {
          // 顺时针，翻转为逆时针
          points = points.reverse()
          points.pop() // 移除重复的闭合点
          points.push({ ...points[0] }) // 重新闭合
        }
        return { points }
      })
    }

    let currentResult = subjectsJson[0]
    for (let i = 1; i < subjectsJson.length; i++) {
      console.log(`🔄 处理第 ${i} 个图形`)
      const nextJson = subjectsJson[i]
      console.log('🔍 当前结果路径:', JSON.parse(currentResult).paths)
      console.log('🔍 下一个输入路径:', JSON.parse(nextJson).paths)

      // 执行布尔运算
      currentResult = module.booleanOpJSON(currentResult, nextJson, clipType, fillRuleType)

      // 修正输出路径：确保闭合和逆时针
      const resultObj = JSON.parse(currentResult)
      resultObj.paths = ensureClosedAndCounterClockwise(resultObj.paths)
      currentResult = JSON.stringify(resultObj)

      console.log(`🔍 第 ${i} 次运算结果:`, JSON.parse(currentResult).paths)
    }

    console.log('📊 Clipper2 批量运算结果:', currentResult)
    return currentResult
  } catch (error) {
    console.error('❌ 执行批量布尔运算失败:', error)
    throw error
  }
}

// 测试函数
export async function testClipper2(): Promise<string> {
  try {
    const module = await loadClipper2Module()
    return module.testClipper2()
  } catch (error) {
    console.error('❌ 测试 Clipper2 失败:', error)
    throw error
  }
}
