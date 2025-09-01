import { signal } from 'omi'

export type RightPanel = 'properties' | 'import-export' | 'boolean-ops' | 'layer'

// 右侧面板当前激活的标签页
export const rightPanel = signal<RightPanel>('properties')

// 切换右侧面板标签页
export const setRightPanel = (panel: RightPanel) => {
  rightPanel.value = panel
}
