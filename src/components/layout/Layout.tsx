import { tag, Component } from 'omi'

@tag('svg-layout')
export default class Layout extends Component {
  render() {
    return (
      <div style="display: flex; flex-direction: column; min-height: 100vh;">
        {/* 顶部区域 */}
        <header style="background-color: #3b82f6; color: white; padding: 1.5rem; font-size: 1.5rem;">
          Header
        </header>
        {/* 主体区域：左中右三栏布局 */}
        <main style="display: flex; flex-direction: row; flex: 1; min-height: 0;">
          {/* 左侧工具栏 */}
          <aside style="width: 4rem; background-color: #4ade80; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; color: white; font-size: 1.2rem; padding: 1rem 0;">
            Toolbar
          </aside>
          {/* 中间画布 */}
          <section style="flex: 1; background-color: #e5e7eb; display: flex; align-items: center; justify-content: center; font-size: 1.2rem;">
            Canvas
          </section>
          {/* 右侧属性面板 */}
          <aside style="width: 16rem; background-color: #fde047; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; font-size: 1.2rem; padding: 1rem 0;">
            Properties
          </aside>
        </main>
      </div>
    )
  }
}
