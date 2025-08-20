import { tag, Component, createRef, effect } from 'omi'

import { getPerfRecords, clearPerfRecords } from '@/utils/localPerf'

@tag('perf-panel')
export default class PerfPanel extends Component {
  state = {
    isExpanded: false,
  }

  private pollInterval?: number

  panelRef = createRef()

  override render() {
    const records = getPerfRecords()
    return (
      <div
        ref={this.panelRef}
        style={{
          position: 'fixed',
          bottom: '20px',
          right: '20px',
          width: this.state.isExpanded ? '400px' : 'auto',
          background: 'linear-gradient(135deg, #f8fafc, #e3f2fd)',
          border: '1px solid #cbd5e1',
          borderRadius: '12px',
          padding: '12px',
          boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
          zIndex: 9999,
          transition: 'all 0.3s ease',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>性能监控</h3>
          <button
            onClick={() => {
              this.state.isExpanded = !this.state.isExpanded
              this.update()
            }}
          >
            {this.state.isExpanded ? '折叠' : '展开'}
          </button>
          <button onClick={clearPerfRecords}>清空</button>
          <button onClick={this.exportRecords} style="margin-left: 8px;">
            导出
          </button>
        </div>
        {this.state.isExpanded && (
          <table style={{ width: '100%', marginTop: '10px', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th>操作</th>
                <th>耗时(ms)</th>
                <th>上下文</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec, idx) => {
                const color = rec.duration < 50 ? 'green' : rec.duration < 200 ? 'orange' : 'red'
                return (
                  <tr
                    key={idx}
                    style={{ borderBottom: '1px solid #eee', transition: 'background 0.2s' }}
                    onMouseEnter={e => {
                      if (e.currentTarget as HTMLElement)
                        (e.currentTarget as HTMLElement).style.background = '#f1f5f9'
                    }}
                    onMouseLeave={e => {
                      if (e.currentTarget as HTMLElement)
                        (e.currentTarget as HTMLElement).style.background = 'transparent'
                    }}
                  >
                    <td>{rec.name}</td>
                    <td style={{ color }}>{rec.duration.toFixed(2)}</td>
                    <td>{JSON.stringify(rec.data)}</td>
                  </tr>
                )
              })}
              {records.length === 0 && (
                <tr>
                  <td colSpan={3}>无记录</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    )
  }

  override installed() {
    effect(() => {
      getPerfRecords() // 监听变化
      this.update() // 刷新
    })

    let lastLength = getPerfRecords().length
    let lastTimestamp = 0

    this.pollInterval = setInterval(() => {
      const records = getPerfRecords()
      const newLength = records.length
      const newTimestamp = records.length > 0 ? records[records.length - 1].timestamp : 0

      if (newLength !== lastLength || newTimestamp !== lastTimestamp) {
        lastLength = newLength
        lastTimestamp = newTimestamp
        this.update()
      }
    }, 1000)
  }

  override uninstall() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval)
    }
  }

  // 添加导出方法
  exportRecords = () => {
    const data = JSON.stringify(getPerfRecords(), null, 2)
    const blob = new Blob([data], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'perf-records.json'
    a.click()
    URL.revokeObjectURL(url)
  }
}
