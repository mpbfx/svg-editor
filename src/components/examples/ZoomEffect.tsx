import { effect } from 'omi'

import { zoomLevel } from '@/store'

// 示例：副作用处理组件
export function ZoomEffect() {
  // effect 会在 zoomLevel.value 变化时，自动重新执行
  const dispose = effect(() => {
    console.log('Zoom level changed to:', zoomLevel.value)
    // 示例：将用户偏好的缩放级别存入本地存储
    localStorage.setItem('user-preferred-zoom', String(zoomLevel.value))
  })

  // 注意: 在组件卸载时，应调用 dispose() 函数来清理副作用，防止内存泄漏
  // 这里只是示例，实际使用时需要在组件卸载时调用 dispose()

  return null // 这是一个纯副作用组件，不渲染任何UI
}
