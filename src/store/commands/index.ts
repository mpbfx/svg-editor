/**
 * 命令模块入口
 */

import { Command } from '../types'

import { canvasCommands } from './canvas-commands'
import { elementCommands } from './element-commands'
import { selectionCommands } from './selection-commands'

// 导出所有命令
export const allCommands: Command[] = [...elementCommands, ...selectionCommands, ...canvasCommands]

// 按类别导出
export { elementCommands, selectionCommands, canvasCommands }

// 导出具体命令
export * from './element-commands'
export * from './selection-commands'
export * from './canvas-commands'
