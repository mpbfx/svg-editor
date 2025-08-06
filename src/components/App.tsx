import { Component } from 'omi'

interface AppState {}

class App extends Component<{}, AppState> {
  render() {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="container mx-auto px-4 py-8">
          <header className="text-center mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">SVG编辑器</h1>
            <p className="text-gray-600">基于 Omi 的在线SVG编辑器</p>
          </header>

          <main className="bg-white rounded-lg shadow-md p-6">
            <p className="text-gray-600 text-center">项目脚手架已完成</p>
          </main>
        </div>
      </div>
    )
  }
}

export default App
