/** 父子 transform 串联（先父后子），先不做矩阵应用 */
export function accumulateTransform(parent: string, self: string): string {
  if (!parent && !self) return ''
  if (!parent) return self
  if (!self) return parent
  return `${parent} ${self}`
}

/** （后续）把 matrix 应用到 path 的 d：另起模块，避免本次导入阻塞 */
