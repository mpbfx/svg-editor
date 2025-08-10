import { tag, Component } from 'omi'
import '../canvas/Canvas'

@tag('svg-layout')
export default class Layout extends Component {
  override render() {
    return (
      <div style="display: flex; flex-direction: column; min-height: 100vh;">
        {/* 顶部区域 */}
        <header style="background-color:rgb(52, 88, 129); color: white; padding: 0.8rem; display: flex; align-items: center;">
          <h1 style="margin: 0; display: flex; align-items: center; font-size: 1.5rem; font-weight: 700; background: linear-gradient(135deg, #ffffff, #e3f2fd); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; text-shadow: 0 2px 4px rgba(0,0,0,0.3); letter-spacing: 0.5px;">
            ✨ SVG 编辑器
          </h1>
        </header>
        {/* 主体区域：左中右三栏布局 */}
        <main style="display: flex; flex-direction: row; flex: 1; min-height: 0;">
          {/* 左侧工具栏 */}
          <aside style="width: 4rem; background-color:rgba(21, 185, 81, 0.77); border-right: 1px solid #e9ecef; display: flex; flex-direction: column; align-items: center; justify-content: space-start; padding: 0.8rem; gap: 0.75rem; box-shadow: 2px 0 4px rgba(0, 0, 0, 0.05);">
            <move-tool></move-tool>
            <shapes-tool></shapes-tool>
            <pen-tool></pen-tool>
            <text-tool></text-tool>
          </aside>
          {/* 中间画布 */}
          <section style="flex: 1; background-color: #ffffff; position: relative;">
            <svg-canvas></svg-canvas>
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
