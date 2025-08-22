// Clipper2 WASM 加载器
export interface ClipperWasmModule {
  testClipper2: () => string;
  booleanOpJSON: (jsonA: string, jsonB: string, op: number, fillRule: number) => string;
}

let clipperModule: ClipperWasmModule | null = null;
let isLoading = false;
let loadPromise: Promise<ClipperWasmModule> | null = null;

/**
 * 加载 Clipper2 WASM 模块
 */
export async function loadClipperWasm(): Promise<ClipperWasmModule> {
  // 如果已经加载，直接返回
  if (clipperModule) {
    return clipperModule;
  }

  // 如果正在加载，等待加载完成
  if (isLoading && loadPromise) {
    return loadPromise;
  }

  // 开始加载
  isLoading = true;
  loadPromise = (async () => {
    try {
      // 动态导入 WASM 模块
      const { default: ModuleFactory } = await import('../../public/clipper2.js');
      clipperModule = await ModuleFactory() as ClipperWasmModule;
      
      console.log('✅ Clipper2 WASM 模块加载成功');
      return clipperModule;
    } catch (error) {
      console.error('❌ Clipper2 WASM 模块加载失败:', error);
      throw error;
    } finally {
      isLoading = false;
    }
  })();

  return loadPromise;
}

/**
 * 执行布尔运算
 */
export async function executeBooleanOp(
  jsonA: string, 
  jsonB: string, 
  op: number, 
  fillRule: number = 1
): Promise<string> {
  const module = await loadClipperWasm();
  return module.booleanOpJSON(jsonA, jsonB, op, fillRule);
}

/**
 * 测试 WASM 模块是否正常工作
 */
export async function testWasmModule(): Promise<boolean> {
  try {
    const module = await loadClipperWasm();
    const result = module.testClipper2();
    const parsed = JSON.parse(result);
    return parsed.success === true;
  } catch (error) {
    console.error('WASM 模块测试失败:', error);
    return false;
  }
}

// 布尔运算类型枚举
export enum BooleanOpType {
  Union = 0,
  Intersection = 1,
  Difference = 2,
  Xor = 3
}

// 填充规则枚举
export enum FillRule {
  EvenOdd = 0,
  NonZero = 1
}
