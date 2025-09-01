import { Component } from 'omi'

import { testClipperWasm } from '../utils/clipper-wasm'

class WasmTest extends Component {
  state = {
    result: '',
    loading: false,
  }

  async testWasm() {
    this.setState({ loading: true, result: '🔄 正在测试...' })

    try {
      const result = await testClipperWasm()
      this.setState({ result, loading: false })
    } catch (error) {
      this.setState({
        result: `❌ 测试失败: ${error.message}`,
        loading: false,
      })
    }
  }

  override render() {
    return (
      <div
        style={{
          padding: '20px',
          maxWidth: '600px',
          margin: '0 auto',
          fontFamily: 'Arial, sans-serif',
        }}
      >
        <h1>🔧 WASM 测试</h1>
        <p>测试 Clipper2 WASM 模块是否能正常工作。</p>

        <button
          onClick={() => this.testWasm()}
          disabled={this.state.loading}
          style={{
            background: '#007bff',
            color: 'white',
            border: 'none',
            padding: '10px 20px',
            borderRadius: '4px',
            cursor: this.state.loading ? 'not-allowed' : 'pointer',
            marginBottom: '20px',
          }}
        >
          {this.state.loading ? '测试中...' : '测试 WASM'}
        </button>

        {this.state.result && (
          <div
            style={{
              background: '#f8f9fa',
              padding: '15px',
              borderRadius: '4px',
              border: '1px solid #dee2e6',
              fontFamily: 'monospace',
              whiteSpace: 'pre-wrap',
            }}
          >
            {this.state.result}
          </div>
        )}

        <div style={{ marginTop: '20px', fontSize: '14px', color: '#666' }}>
          <p>💡 提示：</p>
          <ul>
            <li>打开浏览器开发者工具查看详细日志</li>
            <li>确保 WASM 文件在 public 目录中</li>
            <li>检查网络请求是否成功</li>
          </ul>
        </div>
      </div>
    )
  }
}

export default WasmTest
