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
          width: this.state.isExpanded ? '420px' : 'auto',
          background: 'linear-gradient(135deg, #ffffff, #f8fafc)',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          padding: '16px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
          zIndex: 9999,
          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          backdropFilter: 'blur(8px)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '600', color: '#1e293b' }}>
            性能监控
          </h3>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              onClick={() => {
                this.state.isExpanded = !this.state.isExpanded
                this.update()
              }}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: 'none',
                background: 'linear-gradient(135deg, #3b82f6, #2563eb)',
                color: 'white',
                fontSize: '12px',
                fontWeight: '500',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(59, 130, 246, 0.3)',
                transition: 'all 0.2s ease',
                transform: 'translateY(0)',
              }}
              onMouseEnter={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(-1px)'
                target.style.boxShadow = '0 4px 12px rgba(59, 130, 246, 0.4)'
              }}
              onMouseLeave={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(0)'
                target.style.boxShadow = '0 2px 8px rgba(59, 130, 246, 0.3)'
              }}
              onMouseDown={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(0)'
                target.style.boxShadow = '0 1px 4px rgba(59, 130, 246, 0.3)'
              }}
            >
              {this.state.isExpanded ? '📊 折叠' : '📈 展开'}
            </button>
            <button
              onClick={clearPerfRecords}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: 'none',
                background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                color: 'white',
                fontSize: '12px',
                fontWeight: '500',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(239, 68, 68, 0.3)',
                transition: 'all 0.2s ease',
                transform: 'translateY(0)',
              }}
              onMouseEnter={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(-1px)'
                target.style.boxShadow = '0 4px 12px rgba(239, 68, 68, 0.4)'
              }}
              onMouseLeave={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(0)'
                target.style.boxShadow = '0 2px 8px rgba(239, 68, 68, 0.3)'
              }}
              onMouseDown={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(0)'
                target.style.boxShadow = '0 1px 4px rgba(239, 68, 68, 0.3)'
              }}
            >
              🗑️ 清空
            </button>
            <button
              onClick={this.exportRecords}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: 'none',
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: 'white',
                fontSize: '12px',
                fontWeight: '500',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(16, 185, 129, 0.3)',
                transition: 'all 0.2s ease',
                transform: 'translateY(0)',
              }}
              onMouseEnter={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(-1px)'
                target.style.boxShadow = '0 4px 12px rgba(16, 185, 129, 0.4)'
              }}
              onMouseLeave={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(0)'
                target.style.boxShadow = '0 2px 8px rgba(16, 185, 129, 0.3)'
              }}
              onMouseDown={e => {
                const target = e.currentTarget as HTMLElement
                target.style.transform = 'translateY(0)'
                target.style.boxShadow = '0 1px 4px rgba(16, 185, 129, 0.3)'
              }}
            >
              📥 导出
            </button>
          </div>
        </div>
        {this.state.isExpanded && (
          <table
            style={{
              width: '100%',
              marginTop: '12px',
              borderCollapse: 'collapse',
              fontSize: '13px',
            }}
          >
            <thead>
              <tr style={{ borderBottom: '2px solid #e2e8f0' }}>
                <th
                  style={{
                    textAlign: 'left',
                    padding: '8px 12px',
                    fontWeight: '600',
                    color: '#374151',
                  }}
                >
                  操作
                </th>
                <th
                  style={{
                    textAlign: 'center',
                    padding: '8px 12px',
                    fontWeight: '600',
                    color: '#374151',
                  }}
                >
                  耗时(ms)
                </th>
                <th
                  style={{
                    textAlign: 'left',
                    padding: '8px 12px',
                    fontWeight: '600',
                    color: '#374151',
                  }}
                >
                  上下文
                </th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec, idx) => {
                const color =
                  rec.duration < 50 ? '#10b981' : rec.duration < 200 ? '#f59e0b' : '#ef4444'
                return (
                  <tr
                    key={idx}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'all 0.2s ease',
                      borderRadius: '8px',
                    }}
                    onMouseEnter={e => {
                      const target = e.currentTarget as HTMLElement
                      target.style.background = 'rgba(59, 130, 246, 0.05)'
                      target.style.transform = 'scale(1.01)'
                    }}
                    onMouseLeave={e => {
                      const target = e.currentTarget as HTMLElement
                      target.style.background = 'transparent'
                      target.style.transform = 'scale(1)'
                    }}
                  >
                    <td style={{ padding: '8px 12px', color: '#374151', fontWeight: '500' }}>
                      {rec.name}
                    </td>
                    <td
                      style={{ padding: '8px 12px', color, textAlign: 'center', fontWeight: '600' }}
                    >
                      {rec.duration.toFixed(2)}
                    </td>
                    <td style={{ padding: '8px 12px', color: '#6b7280', fontSize: '12px' }}>
                      {JSON.stringify(rec.data)}
                    </td>
                  </tr>
                )
              })}
              {records.length === 0 && (
                <tr>
                  <td
                    colSpan={3}
                    style={{ textAlign: 'center', padding: '20px', color: '#9ca3af' }}
                  >
                    📊 暂无性能数据
                  </td>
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
