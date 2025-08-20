// 本地性能监控工具 - 最小侵入版本
type PerfRecord = {
  name: string
  duration: number
  data?: Record<string, unknown>
  timestamp: number
}

const records: PerfRecord[] = [] // ring buffer，最大10条
const MAX_RECORDS = 10

// 是否启用（基于环境变量）
const isEnabled = (import.meta as any).env?.VITE_USE_LOCAL_PERF === 'true'

// 记录性能数据
export function recordPerf(name: string, duration: number, data?: Record<string, unknown>) {
  if (!isEnabled) return
  records.push({ name, duration, data, timestamp: Date.now() })
  if (records.length > MAX_RECORDS) records.shift() // 保持最近10条
}

// 获取所有记录（供面板使用）
export function getPerfRecords(): PerfRecord[] {
  return records
}

// 清空记录
export function clearPerfRecords() {
  records.length = 0
}
