/**
 * SVG编辑器状态管理器
 * 基于命令模式实现的状态管理，支持undo/redo功能
 */

import { createDefaultState } from './defaultState'
import {
  EditorState,
  Command,
  CommandExecution,
  StateChangeEvent,
  StoreConfig,
  CommandPayload,
} from './types'

export class EditorStore {
  private state: EditorState
  private history: CommandExecution[] = []
  private historyIndex: number = -1
  private commands: Map<string, Command> = new Map()
  private listeners: Map<string, (event: StateChangeEvent) => void> = new Map()
  private config: {
    maxHistorySize: number
    enableAutoMerge: boolean
    mergeTimeWindow: number
  }

  constructor(initialState?: Partial<EditorState>, config: StoreConfig = {}) {
    this.config = {
      maxHistorySize: config.maxHistorySize ?? 200,
      enableAutoMerge: config.enableAutoMerge ?? true,
      mergeTimeWindow: config.mergeTimeWindow ?? 1000,
    }

    this.state = createDefaultState(initialState)
    this.registerBuiltinCommands()

    // EditorStore initialized
  }

  /**
   * 获取当前状态（只读）
   */
  getState(): Readonly<EditorState> {
    return this.state
  }

  /**
   * 注册命令
   */
  registerCommand<T extends CommandPayload>(command: Command<T>): void {
    if (this.commands.has(command.id)) {
      // Command ${command.id} already exists, will be overwritten
    }

    this.commands.set(command.id, command as Command)
    // Registered command: ${command.name} (${command.id})
  }

  /**
   * 批量注册命令
   */
  registerCommands(commands: Command[]): void {
    commands.forEach(command => this.registerCommand(command))
  }

  /**
   * 执行命令
   */
  async executeCommand<T extends CommandPayload>(
    commandId: string,
    payload: T,
    description?: string
  ): Promise<boolean> {
    const command = this.commands.get(commandId)
    if (!command) {
      // Command not found: ${commandId}
      return false
    }

    // 验证参数
    if (command.validate && !command.validate(payload)) {
      // Command validation failed: ${command.name}
      return false
    }

    // 检查是否可以执行
    if (command.canExecute && !command.canExecute(this.state, payload)) {
      // Command cannot be executed: ${command.name}
      return false
    }

    const prevState = this.deepClone(this.state)

    try {
      // 执行命令
      const newState = command.execute(this.state, payload)

      // 创建执行记录
      const execution: CommandExecution<T> = {
        id: this.generateId(),
        commandId,
        payload,
        timestamp: Date.now(),
        prevState,
        newState,
        description: description || command.description,
      }

      // 更新状态
      this.state = newState

      // 处理历史记录
      this.addToHistory(execution)
      this.notifyListeners(prevState, newState, execution)

      return true
    } catch (_error) {
      // Command execution failed: ${command.name}
      return false
    }
  }
  /**
   * 撤销操作
   */
  undo(): boolean {
    if (!this.canUndo()) {
      return false
    }

    const execution = this.history[this.historyIndex]
    const prevState = this.deepClone(this.state)

    // 恢复到之前的状态
    this.state = this.deepClone(execution.prevState)
    this.historyIndex--

    this.notifyListeners(prevState, this.state)
    // Undo: ${execution.description}
    return true
  }

  /**
   * 重做操作
   */
  redo(): boolean {
    if (!this.canRedo()) {
      return false
    }

    this.historyIndex++
    const execution = this.history[this.historyIndex]
    const prevState = this.deepClone(this.state)

    // 恢复到新的状态
    this.state = this.deepClone(execution.newState)

    this.notifyListeners(prevState, this.state)
    // Redo: ${execution.description}
    return true
  }

  /**
   * 检查是否可以撤销
   */
  canUndo(): boolean {
    return this.historyIndex >= 0
  }

  /**
   * 检查是否可以重做
   */
  canRedo(): boolean {
    return this.historyIndex < this.history.length - 1
  }

  /**
   * 获取历史记录信息
   */
  getHistoryInfo(): {
    current: number
    total: number
    canUndo: boolean
    canRedo: boolean
    history: Array<{
      id: string
      description: string
      timestamp: number
      commandId: string
    }>
  } {
    return {
      current: this.historyIndex + 1,
      total: this.history.length,
      canUndo: this.canUndo(),
      canRedo: this.canRedo(),
      history: this.history.map(execution => ({
        id: execution.id,
        description: execution.description,
        timestamp: execution.timestamp,
        commandId: execution.commandId,
      })),
    }
  }

  /**
   * 清空历史记录
   */
  clearHistory(): void {
    this.history = []
    this.historyIndex = -1
    // History cleared
  }

  /**
   * 订阅状态变化
   */
  subscribe(id: string, listener: (event: StateChangeEvent) => void): () => void {
    this.listeners.set(id, listener)
    return () => {
      this.listeners.delete(id)
    }
  }

  /**
   * 取消订阅
   */
  unsubscribe(id: string): void {
    this.listeners.delete(id)
  }

  /**
   * 获取命令
   */
  getCommand(commandId: string): Command | undefined {
    return this.commands.get(commandId)
  }

  /**
   * 获取所有命令
   */
  getCommands(): Command[] {
    return Array.from(this.commands.values())
  }

  /**
   * 重置到初始状态
   */
  reset(): void {
    const prevState = this.deepClone(this.state)
    this.state = createDefaultState()
    this.clearHistory()

    this.notifyListeners(prevState, this.state)
    // Editor reset
  }

  /**
   * 添加到历史记录
   */
  private addToHistory<T extends CommandPayload>(execution: CommandExecution<T>): void {
    // 清除当前位置之后的历史记录
    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1)
    }

    // 尝试合并命令
    if (this.config.enableAutoMerge && this.history.length > 0) {
      const lastExecution = this.history[this.history.length - 1]
      const command = this.commands.get(execution.commandId)

      if (
        command?.merge &&
        execution.commandId === lastExecution.commandId &&
        execution.timestamp - lastExecution.timestamp < this.config.mergeTimeWindow
      ) {
        const merged = command.merge(lastExecution)
        if (merged) {
          this.history[this.history.length - 1] = {
            ...merged,
            newState: execution.newState,
            timestamp: execution.timestamp,
            merged: true,
          }
          return
        }
      }
    }

    // 添加新的执行记录
    this.history.push(execution)
    this.historyIndex++

    // 限制历史记录大小
    if (this.history.length > this.config.maxHistorySize) {
      this.history.shift()
      this.historyIndex--
    }
  }

  /**
   * 通知监听器
   */
  private notifyListeners<T extends CommandPayload>(
    prevState: EditorState,
    newState: EditorState,
    command?: CommandExecution<T>
  ): void {
    const event: StateChangeEvent = {
      type: 'state-changed',
      prevState,
      newState,
      command,
      timestamp: Date.now(),
    }

    this.listeners.forEach((listener, _id) => {
      try {
        listener(event)
      } catch (_error) {
        // Listener error
      }
    })
  }

  /**
   * 深拷贝对象
   */
  private deepClone<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') {
      return obj
    }

    if (obj instanceof Date) {
      return new Date(obj.getTime()) as unknown as T
    }

    if (obj instanceof Array) {
      return obj.map(item => this.deepClone(item)) as unknown as T
    }

    if (typeof obj === 'object') {
      const cloned = {} as T
      for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          cloned[key] = this.deepClone(obj[key])
        }
      }
      return cloned
    }

    return obj
  }

  /**
   * 生成唯一ID
   */
  private generateId(): string {
    return `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  }

  /**
   * 注册内置命令
   */
  private registerBuiltinCommands(): void {
    // 这里会注册基础的内置命令
    // 具体命令实现在 commands 目录中
    // Built-in commands registered
  }

  /**
   * 销毁Store
   */
  destroy(): void {
    this.listeners.clear()
    this.commands.clear()
    this.history = []
    // EditorStore destroyed
  }
}
