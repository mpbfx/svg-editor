import { BooleanOpType } from '@/types'

/**
 * 快捷键配置项接口
 * 定义单个快捷键的完整配置
 */
interface BoolShortCutItem {
  /** 快捷键字符串，按 ctrl、meta、alt、shift 顺序拼接，如 "ctrl+shift+u" */
  shortcut: string
  /** 对应的布尔运算类型 */
  operation: BooleanOpType
}

/**
 * 布尔运算快捷键配置管理器
 * 用于管理、获取和验证布尔运算相关的快捷键配置
 */
class BooleanOpShortcutManager {
  private shortcuts: BoolShortCutItem[]

  /**
   * 初始化快捷键配置管理器
   * @param customShortcuts 可选的自定义快捷键配置，将覆盖默认配置
   */
  constructor(customShortcuts?: BoolShortCutItem[]) {
    // 默认快捷键配置，按 ctrl、meta、alt、shift 顺序拼接
    // UI修复：交换intersect和subtract的快捷键，使UI显示与实际操作一致
    const defaultShortcuts: BoolShortCutItem[] = [
      { shortcut: 'ctrl+u', operation: 'union' },
      { shortcut: 'ctrl+s', operation: 'intersect' }, // 修复：S键对应交集
      { shortcut: 'ctrl+i', operation: 'subtract' }, // 修复：I键对应差集
      { shortcut: 'ctrl+x', operation: 'xor' },
      { shortcut: 'meta+u', operation: 'union' },
      { shortcut: 'meta+s', operation: 'intersect' }, // 修复：S键对应交集
      { shortcut: 'meta+i', operation: 'subtract' }, // 修复：I键对应差集
      { shortcut: 'meta+x', operation: 'xor' },
    ]

    // 使用自定义配置（如果提供），否则使用默认配置
    this.shortcuts = customShortcuts || defaultShortcuts
  }

  /**
   * 获取所有快捷键配置
   * @returns 所有快捷键配置的数组
   */
  getAllShortcuts(): BoolShortCutItem[] {
    // 返回配置的副本以防止外部直接修改
    return [...this.shortcuts]
  }

  /**
   * 根据操作类型获取对应的快捷键配置
   * @param operation 布尔运算类型
   * @returns 对应的快捷键配置，如果不存在则返回 undefined
   */
  getShortcutByOperation(operation: BooleanOpType): BoolShortCutItem | undefined {
    return this.shortcuts.find(shortcut => shortcut.operation === operation)
  }

  /**
   * 根据按键和修饰键获取对应的快捷键字符串
   * 按 ctrl、meta、alt、shift 顺序拼接
   * @param key 基础按键
   * @param ctrl 是否按下 ctrl 键
   * @param meta 是否按下 meta 键（Windows 键或 Command 键）
   * @param alt 是否按下 alt 键
   * @param shift 是否按下 shift 键
   * @returns 拼接后的快捷键字符串
   */
  getShortcutString(
    key: string,
    ctrl: boolean = false,
    meta: boolean = false,
    alt: boolean = false,
    shift: boolean = false
  ): string {
    const parts: string[] = []

    // 严格按照 ctrl、meta、alt、shift 顺序拼接
    if (ctrl) parts.push('ctrl')
    if (meta) parts.push('meta')
    if (alt) parts.push('alt')
    if (shift) parts.push('shift')

    // 添加基础键（转为小写）
    parts.push(key.toLowerCase())

    return parts.join('+')
  }

  /**
   * 根据快捷键字符串查找对应的布尔运算类型
   * @param shortcut 快捷键字符串（如 "ctrl+u"）
   * @returns 对应的布尔运算类型，如果没有匹配的配置则返回 undefined
   */
  getOperationByShortcut(shortcut: string): BooleanOpType | undefined {
    // 统一转为小写进行比较，确保匹配不区分大小写
    const normalizedShortcut = shortcut.toLowerCase()
    return this.shortcuts.find(item => item.shortcut.toLowerCase() === normalizedShortcut)
      ?.operation
  }

  /**
   * 根据按键和修饰键查找对应的布尔运算类型
   * @param key 基础按键
   * @param ctrl 是否按下 ctrl 键
   * @param meta 是否按下 meta 键
   * @param alt 是否按下 alt 键
   * @param shift 是否按下 shift 键
   * @returns 对应的布尔运算类型，如果没有匹配的配置则返回 undefined
   */
  getOperationByKey(
    key: string,
    ctrl: boolean = false,
    meta: boolean = false,
    alt: boolean = false,
    shift: boolean = false
  ): BooleanOpType | undefined {
    const shortcut = this.getShortcutString(key, ctrl, meta, alt, shift)
    return this.getOperationByShortcut(shortcut)
  }

  /**
   * 更新指定操作的快捷键配置
   * @param operation 要更新的布尔运算类型
   * @param newShortcut 新的快捷键字符串
   * @returns 如果更新成功则返回 true，否则返回 false
   */
  updateShortcut(operation: BooleanOpType, newShortcut: string): boolean {
    const index = this.shortcuts.findIndex(shortcut => shortcut.operation === operation)
    if (index === -1) {
      return false
    }

    this.shortcuts[index].shortcut = newShortcut
    return true
  }
}

/**
 * 布尔运算快捷键配置的默认实例
 * 可以直接使用此实例，也可以通过新建 BooleanOpShortcutManager 实例来自定义配置
 */
export const booleanOpShortcutManager = new BooleanOpShortcutManager()
