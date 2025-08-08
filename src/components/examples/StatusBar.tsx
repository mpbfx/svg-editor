import { zoomIn, zoomOut, zoomPercentage } from '@/store'

// 示例：一个显示和控制缩放的状态栏组件
export function StatusBar() {
  return (
    <div className="status-bar">
      <div className="zoom-control">
        <button onClick={zoomOut}>-</button>
        {/* 直接使用 computed signal 的 .value 进行渲染 */}
        <span>{zoomPercentage.value}</span>
        <button onClick={zoomIn}>+</button>
      </div>
    </div>
  )
}
