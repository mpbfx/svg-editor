/**
 * Store模块入口
 */

export { EditorStore } from './store'
export { createDefaultState } from './defaultState'
export * from './types'
export * from './commands'

// 创建Store实例的工厂函数
import { allCommands } from './commands'
import { EditorStore } from './store'
import { EditorState, StoreConfig } from './types'

export function createEditorStore(
  initialState?: Partial<EditorState>,
  config?: StoreConfig
): EditorStore {
  const store = new EditorStore(initialState, config)

  // 注册所有内置命令
  store.registerCommands(allCommands)

  return store
}
