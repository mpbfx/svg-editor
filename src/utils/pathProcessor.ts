/**
 * SVG 路径处理工具类
 * 负责路径的预处理、验证和优化
 * 基于 Omi 框架规范
 */
import { recordPerf } from '@/utils/localPerf'

export interface PathCommand {
  command: string
  params: number[]
  originalCommand?: string
}

export interface PathProcessResult {
  success: boolean
  pathData: string
  warnings: string[]
  errors: string[]
  processed: boolean
  originalPath?: string
  hasUnclosedPath?: boolean
  unclosedDistance?: number
}

export class PathProcessor {
  /**
   * 处理SVG路径数据
   * @param pathData 原始路径数据
   * @returns 处理结果
   */
  static processPath(pathData: string): PathProcessResult {
    const startTime = performance.now()
    console.log('🔍 开始处理路径数据:', pathData)

    const result: PathProcessResult = {
      success: true,
      pathData: pathData,
      warnings: [],
      errors: [],
      processed: false,
      originalPath: pathData,
    }

    try {
      // 1. 解析路径命令
      const commands = this.parsePathCommands(pathData)
      if (commands.length === 0) {
        result.success = false
        result.errors.push('路径数据为空或无效')
        return result
      }

      // 2. 先尝试自动闭合路径（基于原始命令）
      const autoClosedCommands = this.autoClosePath(commands, result)

      // 3. 然后过滤非法命令
      const filteredCommands = this.filterInvalidCommands(autoClosedCommands, result)

      // 4. 重新构建路径字符串
      result.pathData = this.commandsToPathData(filteredCommands)
      result.processed = true

      console.log('✅ 路径处理完成:', {
        原始路径: pathData,
        处理后路径: result.pathData,
        警告: result.warnings,
        错误: result.errors,
      })
    } catch (error: unknown) {
      result.success = false
      result.errors.push(`路径处理异常: ${error?.message || '未知错误'}`)
      console.error('❌ 路径处理异常:', error)
    }

    const duration = performance.now() - startTime
    recordPerf('algo.path.process', duration, {
      path_len: pathData?.length || 0,
      warnings: result.warnings.length,
      errors: result.errors.length,
      processed: result.processed,
    })

    return result
  }

  /**
   * 解析路径命令
   * @param pathData 路径数据
   * @returns 命令数组
   */
  private static parsePathCommands(pathData: string): PathCommand[] {
    const commands: PathCommand[] = []

    // 清理路径数据，移除多余的空白字符
    const cleanPath = pathData.replace(/\s+/g, ' ').trim()

    // 正则表达式匹配路径命令
    const commandRegex = /([MmLlHhVvCcSsQqTtAaZz])([\d\s\-.,]*)/g
    let match

    while ((match = commandRegex.exec(cleanPath)) !== null) {
      const command = match[1]
      const paramString = match[2].trim()

      console.log(`🔍 解析命令: "${command}" 参数字符串: "${paramString}"`)

      if (paramString) {
        // 解析参数
        const params = paramString
          .split(/[\s,]+/)
          .filter(p => p !== '')
          .map(p => parseFloat(p))
          .filter(p => !isNaN(p))

        console.log(`  → 解析得到 ${params.length} 个参数:`, params)

        commands.push({
          command: command.toUpperCase(),
          params,
          originalCommand: command,
        })
      } else if (command.toUpperCase() === 'Z') {
        // Z命令没有参数
        console.log(`  → Z命令，无参数`)
        commands.push({
          command: 'Z',
          params: [],
          originalCommand: command,
        })
      }
    }

    console.log('🔍 解析到的路径命令:', commands)
    return commands
  }

  /**
   * 过滤非法命令
   * @param commands 命令数组
   * @param result 结果对象
   * @returns 过滤后的命令数组
   */
  private static filterInvalidCommands(
    commands: PathCommand[],
    result: PathProcessResult
  ): PathCommand[] {
    const filteredCommands: PathCommand[] = []

    for (let i = 0; i < commands.length; i++) {
      const cmd = commands[i]
      let isValid = true
      let shouldConvert = false

      switch (cmd.command) {
        case 'M':
          // 移动命令
          if (cmd.params.length < 2) {
            result.errors.push(`移动命令M参数不足: 需要2个参数，实际${cmd.params.length}个`)
            isValid = false
          }
          break

        case 'L':
          if (cmd.params.length < 2) {
            result.errors.push(`直线命令L参数不足: 需要2个参数，实际${cmd.params.length}个`)
            isValid = false
          }
          break

        case 'C':
          if (cmd.params.length < 6) {
            result.errors.push(`贝塞尔曲线命令C参数不足: 需要6个参数，实际${cmd.params.length}个`)
            isValid = false
          }
          break

        case 'Q':
          if (cmd.params.length < 4) {
            console.log(
              `❌ Q命令参数不足: 需要4个参数，实际${cmd.params.length}个，参数=${cmd.params}`
            )
            result.errors.push(
              `二次贝塞尔曲线命令Q参数不足: 需要4个参数，实际${cmd.params.length}个`
            )
            isValid = false
          } else {
            // 检查是否为孤立的Q命令（前一个命令不是相关的贝塞尔命令）
            const prevCmd = i > 0 ? commands[i - 1] : null
            const isPrevBezierRelated = prevCmd && ['C', 'S', 'Q', 'T'].includes(prevCmd.command)

            console.log(
              `🔍 检查Q命令[${i}]: 前一个命令=${
                prevCmd?.command || 'null'
              }, 是否贝塞尔相关=${isPrevBezierRelated}, Q命令参数=[${cmd.params.join(', ')}]`
            )

            if (!isPrevBezierRelated) {
              // 这是一个孤立的Q命令，应该转换为L命令
              console.log('🔄 检测到孤立Q命令，将转换为L命令')
              console.log(
                `🔄 转换详情: Q ${cmd.params[0]} ${cmd.params[1]} ${cmd.params[2]} ${cmd.params[3]} → L ${cmd.params[2]} ${cmd.params[3]}`
              )
              result.warnings.push('检测到孤立的二次贝塞尔曲线命令Q，将转换为直线命令L')
              shouldConvert = true
            } else {
              console.log('🔍 Q命令前有贝塞尔相关命令，保持原样')
            }
          }
          break

        case 'A':
          if (cmd.params.length < 7) {
            result.errors.push(`弧线命令A参数不足: 需要7个参数，实际${cmd.params.length}个`)
            isValid = false
          }
          break

        case 'H':
          if (cmd.params.length < 1) {
            result.errors.push(`水平直线命令H参数不足: 需要1个参数，实际${cmd.params.length}个`)
            isValid = false
          }
          break

        case 'V':
          if (cmd.params.length < 1) {
            result.errors.push(`垂直直线命令V参数不足: 需要1个参数，实际${cmd.params.length}个`)
            isValid = false
          }
          break

        case 'S':
          if (cmd.params.length < 4) {
            result.errors.push(
              `平滑贝塞尔曲线命令S参数不足: 需要4个参数，实际${cmd.params.length}个`
            )
            isValid = false
          }
          break

        case 'T':
          if (cmd.params.length < 2) {
            result.errors.push(
              `平滑二次贝塞尔曲线命令T参数不足: 需要2个参数，实际${cmd.params.length}个`
            )
            isValid = false
          }
          break

        case 'Z':
          // Z命令总是有效的
          break

        default:
          result.errors.push(`未知的路径命令: ${cmd.command}`)
          isValid = false
      }

      if (isValid) {
        if (shouldConvert && cmd.command === 'Q') {
          // 将孤立的Q命令转换为L命令
          const endX = cmd.params[2]
          const endY = cmd.params[3]
          console.log(`🔄 执行Q→L转换: Q ${cmd.params.join(' ')} → L ${endX} ${endY}`)
          const convertedCmd: PathCommand = {
            command: 'L',
            params: [endX, endY], // 使用Q命令的终点
            originalCommand: cmd.originalCommand,
          }
          filteredCommands.push(convertedCmd)
          result.warnings.push(
            `已将孤立的Q命令转换为L命令: Q ${cmd.params.join(' ')} → L ${endX} ${endY}`
          )
        } else {
          filteredCommands.push(cmd)
        }
      }
    }

    console.log('🔧 过滤后的命令:', filteredCommands)
    return filteredCommands
  }

  /**
   * 自动闭合路径
   * @param commands 命令数组
   * @param result 结果对象
   * @returns 处理后的命令数组
   */
  private static autoClosePath(commands: PathCommand[], result: PathProcessResult): PathCommand[] {
    if (commands.length === 0) return commands

    const processedCommands = [...commands]

    // 检查是否已经有Z命令
    const hasZCommand = commands.some(cmd => cmd.command === 'Z')
    if (hasZCommand) {
      console.log('🔍 路径已包含闭合命令Z')
      return processedCommands
    }

    // 处理可能包含多个subpath的情况，找到最后一个subpath
    let currentSubpathStart: PathCommand | null = null
    let lastCoordCmd: PathCommand | null = null
    let subpathStartIndex = -1

    // 从后向前查找最后一个M命令作为当前subpath的起点
    for (let i = commands.length - 1; i >= 0; i--) {
      const cmd = commands[i]

      if (['M', 'L', 'C', 'Q', 'A', 'S', 'T', 'H', 'V'].includes(cmd.command)) {
        if (!lastCoordCmd) {
          lastCoordCmd = cmd
        }
      }

      if (cmd.command === 'M') {
        currentSubpathStart = cmd
        subpathStartIndex = i
        break
      }
    }

    if (!currentSubpathStart || !lastCoordCmd) {
      console.log('🔍 未找到有效的起始或结束坐标命令')
      return processedCommands
    }

    console.log(
      `🔍 分析路径: subpath起始于索引${subpathStartIndex}, 最后坐标命令: ${lastCoordCmd.command}`
    )

    // 获取当前subpath的起始点坐标
    const startX = currentSubpathStart.params[0]
    const startY = currentSubpathStart.params[1]

    // 计算当前位置（路径的终点）
    let currentX = startX
    let currentY = startY

    // 从subpath起始点开始累积计算当前位置
    for (let i = subpathStartIndex; i < commands.length; i++) {
      const cmd = commands[i]

      switch (cmd.command) {
        case 'M':
          currentX = cmd.params[0]
          currentY = cmd.params[1]
          break
        case 'L':
          currentX = cmd.params[cmd.params.length - 2]
          currentY = cmd.params[cmd.params.length - 1]
          break
        case 'H':
          currentX = cmd.params[0]
          break
        case 'V':
          currentY = cmd.params[0]
          break
        case 'C':
          currentX = cmd.params[4]
          currentY = cmd.params[5]
          break
        case 'Q':
          currentX = cmd.params[2]
          currentY = cmd.params[3]
          break
        case 'A':
          currentX = cmd.params[5]
          currentY = cmd.params[6]
          break
        case 'S':
          currentX = cmd.params[2]
          currentY = cmd.params[3]
          break
        case 'T':
          currentX = cmd.params[0]
          currentY = cmd.params[1]
          break
      }
    }

    // 计算首尾距离
    const distance = Math.sqrt(Math.pow(currentX - startX, 2) + Math.pow(currentY - startY, 2))
    console.log(
      `🔍 首尾距离计算: 起点(${startX}, ${startY}) 终点(${currentX}, ${currentY}) 距离=${distance.toFixed(
        3
      )}px`
    )

    // 记录未闭合路径信息到result中
    if (distance >= 1.0) {
      result.hasUnclosedPath = true
      result.unclosedDistance = distance
    }

    // 如果距离小于1px，自动添加Z命令闭合路径
    if (distance < 1.0) {
      processedCommands.push({
        command: 'Z',
        params: [],
        originalCommand: 'Z',
      })
      result.warnings.push(`检测到首尾距离${distance.toFixed(3)}px < 1px，已自动添加Z命令闭合路径`)
      console.log('✅ 已自动闭合路径')
    } else {
      console.log(`🔍 首尾距离${distance.toFixed(3)}px >= 1px，路径保持开放状态`)
      result.warnings.push(`检测到非闭合路径，首尾距离${distance.toFixed(3)}px >= 1px`)
    }

    return processedCommands
  }

  /**
   * 将命令数组转换为路径字符串
   * @param commands 命令数组
   * @returns 路径字符串
   */
  private static commandsToPathData(commands: PathCommand[]): string {
    return commands
      .map(cmd => {
        if (cmd.command === 'Z') {
          return 'Z'
        }
        return `${cmd.originalCommand || cmd.command} ${cmd.params.join(' ')}`
      })
      .join(' ')
  }

  /**
   * 验证路径是否适合布尔运算
   * @param pathData 路径数据
   * @returns 验证结果
   */
  static validateForBooleanOperation(pathData: string): {
    valid: boolean
    errors: string[]
    hasUnclosedPath: boolean
    unclosedDistance?: number
  } {
    const startTime = performance.now()
    const errors: string[] = []
    let hasUnclosedPath = false
    let unclosedDistance: number | undefined

    if (!pathData || pathData.trim() === '') {
      errors.push('路径数据为空')
      return { valid: false, errors, hasUnclosedPath }
    }

    try {
      // 解析路径命令
      const commands = this.parsePathCommands(pathData)

      if (commands.length === 0) {
        errors.push('未找到有效的路径命令')
        return { valid: false, errors, hasUnclosedPath }
      }

      // 检查是否有起始的M命令
      if (commands[0].command !== 'M') {
        errors.push('路径必须以M(moveTo)命令开始')
      }

      // 检查是否已经闭合
      const hasZCommand = commands.some(cmd => cmd.command === 'Z')
      if (!hasZCommand) {
        // 计算首尾距离
        const distance = this.calculatePathDistance(commands)
        if (distance !== null) {
          unclosedDistance = distance
          if (distance >= 1.0) {
            hasUnclosedPath = true
            errors.push(`检测到非闭合路径，首尾距离${distance.toFixed(3)}px >= 1px，不适合布尔运算`)
          }
        }
      }
    } catch (error: unknown) {
      errors.push(`路径解析异常: ${error?.message || '未知错误'}`)
    }

    const duration = performance.now() - startTime
    recordPerf('algo.path.validate', duration, {
      path_len: pathData?.length || 0,
      errors: errors.length,
      hasUnclosedPath,
      unclosedDistance,
    })

    return {
      valid: errors.length === 0,
      errors,
      hasUnclosedPath,
      unclosedDistance,
    }
  }

  /**
   * 计算路径的首尾距离
   * @param commands 命令数组
   * @returns 距离或null
   */
  private static calculatePathDistance(commands: PathCommand[]): number | null {
    if (commands.length === 0) return null

    // 处理可能包含多个subpath的情况，找到最后一个subpath
    let currentSubpathStart: PathCommand | null = null
    let subpathStartIndex = -1

    // 从后向前查找最后一个M命令作为当前subpath的起点
    for (let i = commands.length - 1; i >= 0; i--) {
      if (commands[i].command === 'M') {
        currentSubpathStart = commands[i]
        subpathStartIndex = i
        break
      }
    }

    if (!currentSubpathStart) {
      return null
    }

    // 获取当前subpath的起始点坐标
    const startX = currentSubpathStart.params[0]
    const startY = currentSubpathStart.params[1]

    // 计算当前位置（路径的终点）
    let currentX = startX
    let currentY = startY

    // 从subpath起始点开始累积计算当前位置
    for (let i = subpathStartIndex; i < commands.length; i++) {
      const cmd = commands[i]

      switch (cmd.command) {
        case 'M':
          currentX = cmd.params[0]
          currentY = cmd.params[1]
          break
        case 'L':
          currentX = cmd.params[cmd.params.length - 2]
          currentY = cmd.params[cmd.params.length - 1]
          break
        case 'H':
          currentX = cmd.params[0]
          break
        case 'V':
          currentY = cmd.params[0]
          break
        case 'C':
          currentX = cmd.params[4]
          currentY = cmd.params[5]
          break
        case 'Q':
          currentX = cmd.params[2]
          currentY = cmd.params[3]
          break
        case 'A':
          currentX = cmd.params[5]
          currentY = cmd.params[6]
          break
        case 'S':
          currentX = cmd.params[2]
          currentY = cmd.params[3]
          break
        case 'T':
          currentX = cmd.params[0]
          currentY = cmd.params[1]
          break
      }
    }

    // 计算首尾距离
    return Math.sqrt(Math.pow(currentX - startX, 2) + Math.pow(currentY - startY, 2))
  }

  /**
   * 检测空结果
   * @param pathData 路径数据
   * @returns 是否为空结果
   */
  static isEmptyResult(pathData: string): boolean {
    if (!pathData || pathData.trim() === '') {
      return true
    }

    // 解析命令检查是否有有效内容
    const commands = this.parsePathCommands(pathData)

    // 过滤掉只有M和Z命令的情况
    const meaningfulCommands = commands.filter(cmd => !['M', 'Z'].includes(cmd.command))

    return meaningfulCommands.length === 0
  }

  /**
   * 验证路径数据有效性
   * @param pathData 路径数据
   * @returns 验证结果
   */
  static validatePath(pathData: string): { valid: boolean; errors: string[] } {
    const errors: string[] = []

    if (!pathData || pathData.trim() === '') {
      errors.push('路径数据为空')
      return { valid: false, errors }
    }

    try {
      const commands = this.parsePathCommands(pathData)

      if (commands.length === 0) {
        errors.push('未找到有效的路径命令')
        return { valid: false, errors }
      }

      // 检查是否有起始的M命令
      if (commands[0].command !== 'M') {
        errors.push('路径必须以M(moveTo)命令开始')
      }

      // 检查参数数量
      for (const cmd of commands) {
        const requiredParams = this.getRequiredParamCount(cmd.command)
        if (cmd.params.length < requiredParams) {
          errors.push(
            `命令${cmd.command}参数不足: 需要${requiredParams}个，实际${cmd.params.length}个`
          )
        }
      }
    } catch (error: unknown) {
      errors.push(`路径解析异常: ${error?.message || '未知错误'}`)
    }

    return { valid: errors.length === 0, errors }
  }

  /**
   * 获取命令所需的最少参数数量
   * @param command 命令字符
   * @returns 参数数量
   */
  private static getRequiredParamCount(command: string): number {
    const paramCounts: Record<string, number> = {
      M: 2,
      L: 2,
      H: 1,
      V: 1,
      C: 6,
      S: 4,
      Q: 4,
      T: 2,
      A: 7,
      Z: 0,
    }

    return paramCounts[command] || 0
  }
}
