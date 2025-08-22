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
