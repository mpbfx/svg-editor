/**
 * 默认状态创建器
 */

import { EditorState } from './types'

export function createDefaultState(initialState?: Partial<EditorState>): EditorState {
  const defaultState: EditorState = {
    // 核心数据
    elements: [],
    selectedElementIds: [],
    selectedTool: 'select',

    // 画布设置
    canvasSize: { width: 800, height: 600 },
    zoom: 1,
    pan: { x: 0, y: 0 },

    // 图层管理
    layers: [
      {
        id: 'default-layer',
        name: '图层 1',
        visible: true,
        locked: false,
        opacity: 1,
        order: 0,
        children: [],
      },
    ],

    // 剪贴板
    clipboard: [],

    // 网格设置
    grid: {
      enabled: false,
      size: 20,
      color: '#e0e0e0',
      opacity: 0.5,
      snapToGrid: false,
    },

    // 参考线
    guides: [],

    // 文档信息
    document: {
      title: '未命名文档',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  }

  return { ...defaultState, ...initialState }
}
