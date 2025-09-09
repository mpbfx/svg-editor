import { tag, Component } from 'omi'

import cssString from './PenProperties.css?raw'

import type { EditSubMode } from '@/components/toolbar/PenTool/Pen/types'

interface Props {
  state: {
    points: any[]
    completedPaths: any[]
    closed: boolean
    mode: 'create' | 'edit'
    selectedPointIndex: number | null
    isDrawing: boolean
    strokeWidth: number
    pathOffset: number
    dashPreset: 'solid' | 'dashed' | 'dotted'
    handlesSymmetryMode: 'full' | 'angle' | 'length' | 'independent'
  } | null
  onNewPath: () => void
  onToggleMode: () => void
  onSetStrokeWidth: (v: number | string) => void
  onSetDashPreset: (v: 'solid' | 'dashed' | 'dotted' | string) => void
  onSetHandlesSymmetryMode: (
    v: 'full' | 'angle' | 'length' | 'independent' | string,
    usePoint: boolean
  ) => void
  onDeleteSelected: () => void
  onTogglePointType: () => void
  onToggleClose: () => void
  onClear: () => void
  editSubMode: EditSubMode
  onSetEditSubMode: (mode: EditSubMode) => void
}

@tag('pen-properties')
export default class PenProperties extends Component<Props> {
  static override css = cssString

  override render(props: Props) {
    const s = props.state
    const hasSel = s?.selectedPointIndex != null
    const canClose = (s?.points?.length || 0) >= 3

    return (
      <div class="pen-props pp-theme-figma auto-scrollbar">
        <div class="pp-head">
          <div class="pp-title">
            <svg class="pp-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 20l6-2 9-9-4-4-9 9-2 6zM14 6l4 4" />
            </svg>
            <span>钢笔工具</span>
          </div>
          <div class="pp-head-actions">
            <button class="pp-btn pp-ghost" onclick={props.onNewPath}>
              <svg viewBox="0 0 24 24">
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span>新建路径</span>
            </button>
            <button class="pp-btn" onclick={props.onToggleMode}>
              <svg viewBox="0 0 24 24">
                <path d="M4 8h16M4 16h10" />
              </svg>
              <span>{s?.mode === 'create' ? '编辑模式' : '创建模式'}</span>
            </button>
          </div>
        </div>

        <div class="pp-group">
          <div class="pp-group-title">线条样式</div>
          <div class="pp-grid">
            <div class="pp-item">
              <label class="pp-label">宽度</label>
              <input
                type="number"
                class="pp-input pp-input--plain"
                min="1"
                max="24"
                value={s?.strokeWidth ?? 1}
                oninput={(e: Event) => props.onSetStrokeWidth((e.target as HTMLInputElement).value)}
              />
            </div>
            <div class="pp-item">
              <label class="pp-label">样式</label>
              <select
                class="pp-input"
                value={s?.dashPreset ?? 'solid'}
                onchange={(e: Event) =>
                  props.onSetDashPreset((e.target as HTMLSelectElement).value)
                }
              >
                <option value="solid">实线</option>
                <option value="dashed">虚线</option>
                <option value="dotted">点线</option>
              </select>
            </div>
          </div>
        </div>

        <div class="pp-group">
          <div class="pp-group-title">控制柄</div>
          <div class="pp-grid">
            <div class="pp-item pp-full">
              <label class="pp-label">对称模式</label>
              <select
                class="pp-input"
                value={s?.handlesSymmetryMode ?? 'independent'}
                onchange={(e: Event) => {
                  const v = (e.target as HTMLSelectElement).value
                  props.onSetHandlesSymmetryMode(v, s?.selectedPointIndex != null)
                }}
              >
                <option value="full">完全对称</option>
                <option value="angle">角度对称</option>
                <option value="length">长度对称</option>
                <option value="independent">完全独立</option>
              </select>
            </div>
          </div>
        </div>

        <div class="pp-group">
          <div class="pp-group-title">编辑</div>
          <div class="pp-row-actions">
            <button class="pp-btn pp-danger" onclick={props.onDeleteSelected} disabled={!hasSel}>
              <svg viewBox="0 0 24 24">
                <path d="M6 7h12M9 7v12m6-12v12M5 7l1 14" />
              </svg>
              <span>删除节点</span>
            </button>
            <button class="pp-btn" onclick={props.onTogglePointType} disabled={!hasSel}>
              <svg viewBox="0 0 24 24">
                <path d="M4 12h6l4 6 6-12" />
              </svg>
              <span>
                {hasSel && s?.points?.[s.selectedPointIndex!]?.type === 'C'
                  ? '转为直线'
                  : '转为曲线'}
              </span>
            </button>
          </div>

          <div class="pp-row-actions">
            <button class="pp-btn" onclick={props.onToggleClose} disabled={!canClose}>
              <svg viewBox="0 0 24 24">
                <path d="M4 12a8 8 0 1 0 16 0M8 12h8" />
              </svg>
              <span>{s?.closed ? '打开路径' : '关闭路径'}</span>
            </button>
            <button class="pp-btn pp-ghost" onclick={props.onClear}>
              <svg viewBox="0 0 24 24">
                <path d="M4 4h16M6 7h12" />
              </svg>
              <span>清除</span>
            </button>
          </div>

          <div class="pp-row-actions">
            <button
              class={`pp-btn ${
                s?.mode === 'edit' && props.editSubMode === 'add-point' ? 'active' : ''
              }`}
              onclick={() =>
                props.onSetEditSubMode(props.editSubMode === 'add-point' ? 'normal' : 'add-point')
              }
              disabled={s?.mode !== 'edit'}
            >
              {props.editSubMode === 'add-point' ? '✓ 加点模式' : '加点模式'}
            </button>

            <button
              class={`pp-btn ${s?.mode === 'edit' && props.editSubMode === 'bend' ? 'active' : ''}`}
              onclick={() =>
                props.onSetEditSubMode(props.editSubMode === 'bend' ? 'normal' : 'bend')
              }
              disabled={s?.mode !== 'edit'}
            >
              {props.editSubMode === 'bend' ? '✓ 弯曲模式' : '弯曲模式'}
            </button>
          </div>
        </div>
      </div>
    )
  }
}
