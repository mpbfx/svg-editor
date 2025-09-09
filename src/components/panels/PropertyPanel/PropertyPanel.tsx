import { tag, Component, effect } from 'omi'

import BrushProperties from '../BrushProperties.tsx'
import shapePropertyCssString from '../ShapePropertyPanel/ShapePropertyPanel.css?raw'

import PenProperties from './PenProperties'
import cssString from './PropertyPanel.css?raw'

import Path, { PathData } from '@/components/ShapeCanvas/Path/path'
import {
  penPathPoints,
  penCompletedPaths,
  penPathClosed,
  penMode,
  penEditSubMode,
  penSelectedPointIndex,
  penIsDrawing,
  penStrokeWidth,
  penDashPreset,
  penHandlesSymmetryMode,
  setPenStrokeWidth,
  setPenDashPreset,
  setPenHandlesSymmetryMode,
  penSetPointHandlesSymmetryMode,
  penDeleteSelectedNode,
  penTogglePointType,
  penCloseOpenPath,
  penClearPath,
  penNewPath,
  penToggleMode,
  penSetEditSubMode,
  activeTool as globalActiveTool,
} from '@/store'

interface Shape {
  id: string | number
  type: string
  [key: string]: string | number | boolean | undefined
}

type PropertyTab = 'basic' | 'fill' | 'geometry'

interface PropertyPanelState {
  selectedShape: Shape | PathData | null
  activeTab: PropertyTab
  penState: {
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
}

@tag('property-panel')
export default class PropertyPanel extends Component<Record<string, never>, PropertyPanelState> {
  static css = cssString + '\n' + shapePropertyCssString
  private disposePenEffect?: () => void
  private unsubscribeSelection?: () => void
  private unsubscribeData?: () => void
  state: PropertyPanelState = {
    selectedShape: null,
    activeTab: 'basic',
    penState: null,
  }

  override install() {
    // 通过 store 信号实时同步钢笔状态
    this.disposePenEffect = effect(() => {
      const pts = penPathPoints.value
      const sel = penSelectedPointIndex.value
      const selectedPointMode =
        sel != null && sel >= 0 && sel < pts.length
          ? pts[sel]?.handlesSymmetryMode ?? penHandlesSymmetryMode.value
          : penHandlesSymmetryMode.value
      this.state.penState = {
        points: pts,
        completedPaths: penCompletedPaths.value,
        closed: penPathClosed.value,
        mode: penMode.value,
        selectedPointIndex: sel,

        isDrawing: penIsDrawing.value,
        strokeWidth: penStrokeWidth.value,
        pathOffset: 0, // 添加默认pathOffset值
        dashPreset: penDashPreset.value,

        handlesSymmetryMode: selectedPointMode,
      }
      this.update()
    })

    // 初始化时读取一次
    this.setState({ selectedShape: this.normalizeData(Path.getSelectedData()) })

    // 订阅选中变化
    this.unsubscribeSelection = Path.onSelectionChange(data => {
      this.setState({ selectedShape: this.normalizeData(data) })
    })

    // 订阅数据变化（拖拽/变换/外部更新）
    this.unsubscribeData = Path.onDataChange(data => {
      this.setState({ selectedShape: this.normalizeData(data) })
    })
  }

  override uninstall() {
    this.disposePenEffect?.()
    this.unsubscribeSelection?.()
    this.unsubscribeSelection = undefined
    this.unsubscribeData?.()
    this.unsubscribeData = undefined
  }

  private normalizeData(data: PathData | null): PathData | null {
    if (!data) return null
    return {
      ...data,
      fill: typeof data.fill === 'string' ? data.fill : '#000000',
      stroke: typeof data.stroke === 'string' ? data.stroke : '#000000',
      strokeWidth: Number.isFinite(data.strokeWidth) ? data.strokeWidth : 1,

      opacity: Number.isFinite(+(data as any).opacity) ? +(data as any).opacity : 1,

      pathOffset: Number.isFinite(data.pathOffset) ? data.pathOffset : 0,
    }
  }

  private handleNumberInput =
    (
      key: keyof Pick<
        PathData,
        'x' | 'y' | 'width' | 'height' | 'rotation' | 'strokeWidth' | 'pathOffset'
      >
    ) =>
    (e: Event) => {
      const target = e.target as HTMLInputElement
      const value = Number(target.value)
      if (!this.state.selectedShape) return

      const oldValue = this.state.selectedShape[key]
      if (oldValue === value) return // 没有变化，不记录历史

      const next = { ...this.state.selectedShape, [key]: value }
      this.setState({ selectedShape: next })
      Path.updateSelectedData({ [key]: value } as Partial<PathData>)
      // 通过Canvas事件更新属性，确保状态同步
      this.updateCanvasProperty(key, value)

      // 移除重复的历史记录，Canvas会统一处理
    }

  private handleOpacityChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    // range/number 均传 0~100
    const percent = Number(target.value)
    const opacity = Math.max(0, Math.min(1, percent / 100))

    if (!this.state.selectedShape) return
    if (this.state.selectedShape.opacity === opacity) return

    const next = { ...this.state.selectedShape, opacity }
    this.setState({ selectedShape: next })

    // 写回画布/全局数据源，避免 onDataChange 把它改回 1
    Path.updateSelectedData({ opacity } as Partial<PathData>)

    //（可选）如果你还要驱动 Konva 节点：
    this.updateCanvasProperty('opacity', opacity)
  }

  private handleColorChange = (key: 'fill' | 'stroke') => (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = target.value
    if (!this.state.selectedShape) return

    const oldValue = this.state.selectedShape[key]
    if (oldValue === value) return // 没有变化，不记录历史

    const next = { ...this.state.selectedShape, [key]: value }
    this.setState({ selectedShape: next })

    // 通过Canvas事件更新属性，确保状态同步
    this.updateCanvasProperty(key, value)

    // 移除重复的历史记录，Canvas会统一处理
  }

  private handleTabChange = (tab: PropertyTab) => {
    this.setState({ activeTab: tab })
  }

  private handleShadowBlurChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = Number(target.value)
    if (!this.state.selectedShape) return

    const oldValue = (this.state.selectedShape as any).shadowBlur
    if (oldValue === value) return // 没有变化，不记录历史

    const next = { ...this.state.selectedShape, shadowBlur: value }
    this.setState({ selectedShape: next })

    // 通过Canvas事件更新属性，确保状态同步
    this.updateCanvasProperty('shadowBlur', value)

    // 移除重复的历史记录，Canvas会统一处理
  }

  private handleShadowDistanceChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = Number(target.value)
    if (!this.state.selectedShape) return

    const oldValue = (this.state.selectedShape as any).shadowDistance
    if (oldValue === value) return // 没有变化，不记录历史

    const next = { ...this.state.selectedShape, shadowDistance: value }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ shadowDistance: value } as Partial<PathData>)

    // 移除重复的历史记录，Canvas会统一处理
  }

  private handleShadowColorChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = target.value
    if (!this.state.selectedShape) return

    const oldValue = (this.state.selectedShape as any).shadowColor
    if (oldValue === value) return // 没有变化，不记录历史

    const next = { ...this.state.selectedShape, shadowColor: value }
    this.setState({ selectedShape: next })
    this.updateCanvasProperty('shadowColor', value)

    // 移除重复的历史记录，Canvas会统一处理
  }

  private handleShadowAngleChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = Number(target.value)
    if (!this.state.selectedShape) return
    const next = { ...this.state.selectedShape, shadowAngle: value }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ shadowAngle: value } as Partial<PathData>)
  }

  private handleShadowOffsetXChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = Number(target.value)
    if (!this.state.selectedShape) return
    const next = { ...this.state.selectedShape, shadowOffsetX: value }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ shadowOffsetX: value } as Partial<PathData>)
  }

  private handleShadowOffsetYChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = Number(target.value)
    if (!this.state.selectedShape) return
    const next = { ...this.state.selectedShape, shadowOffsetY: value }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ shadowOffsetY: value } as Partial<PathData>)
  }

  private handleBorderRadiusChange = (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = Number(target.value)
    if (!this.state.selectedShape) return

    const oldValue = (this.state.selectedShape as any).borderRadius
    if (oldValue === value) return // 没有变化，不记录历史

    const next = { ...this.state.selectedShape, borderRadius: value }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ borderRadius: value } as Partial<PathData>)

    // 移除重复的历史记录，Canvas会统一处理
  }

  private handleGradientTypeChange = (e: Event) => {
    const target = e.target as HTMLSelectElement
    const value = target.value
    if (!this.state.selectedShape) return

    const oldValue = (this.state.selectedShape as any).gradientType
    if (oldValue === value) return // 没有变化，不记录历史

    const next = { ...this.state.selectedShape, gradientType: value }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ gradientType: value } as Partial<PathData>)

    // 移除重复的历史记录，Canvas会统一处理
  }

  private handleGradientColorChange = (index: number) => (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = target.value
    if (!this.state.selectedShape) return

    const oldGradientColors = [
      ...((this.state.selectedShape as any).gradientColors || ['#ffffff', '#000000']),
    ]
    const oldValue = oldGradientColors[index]
    if (oldValue === value) return // 没有变化，不记录历史

    const gradientColors = [...oldGradientColors]
    gradientColors[index] = value
    const next = { ...this.state.selectedShape, gradientColors }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ gradientColors } as Partial<PathData>)

    // 移除重复的历史记录，Canvas会统一处理
  }

  // ✨ 新增：处理渐变参数变化
  private handleGradientParamChange = (paramName: string) => (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = paramName === 'gradientAngle' ? parseInt(target.value) : parseFloat(target.value)
    if (!this.state.selectedShape) return
    const next = { ...this.state.selectedShape, [paramName]: value }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ [paramName]: value } as Partial<PathData>)
  }

  private handleTextInput = (key: string) => (e: Event) => {
    const target = e.target as HTMLInputElement
    const value = target.value
    if (!this.state.selectedShape) return

    const oldValue = this.state.selectedShape[key]
    if (oldValue === value) return // 没有变化，不记录历史

    const next = { ...this.state.selectedShape, [key]: value }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ [key]: value } as Partial<PathData>)

    // 移除重复的历史记录，Canvas会统一处理
  }

  private getShapeType(data: PathData): string {
    // 先依据 id/name 线索
    const id = (data.id || '').toLowerCase()
    if (id.includes('rectangle') || id.includes('rect')) return '矩形'
    if (id.includes('circle')) return '圆形'
    if (id.includes('ellipse')) return '椭圆'
    if (id.includes('triangle')) return '三角形'
    if (id.includes('line')) return '直线'
    if (id.includes('polygon')) return '多边形'
    if (!data.data) return '未知'
    const d = data.data.trim().toUpperCase()
    // 再基于 path 命令判断
    // 矩形（常见为只包含 M/H/V/Z 的闭合路径）
    const noCurves = !d.match(/[CQAST]/)
    const hasHV = /H|V/.test(d)
    const isClosed = d.includes('Z')
    if (noCurves && hasHV && isClosed) return '矩形'
    // 矩形（使用 L 的闭合四边形，且仅两种 X 与两种 Y）
    if (!/[CQAST]/.test(d) && /L/.test(d) && isClosed) {
      try {
        const nums = d
          .replace(/[MLZHVCSQTA]/g, ' ')
          .trim()
          .split(/[ ,]+/)
          .map(v => Number(v))
          .filter(v => Number.isFinite(v))
        const points: Array<{ x: number; y: number }> = []
        for (let i = 0; i + 1 < nums.length; i += 2) {
          points.push({ x: nums[i], y: nums[i + 1] })
        }
        if (points.length >= 4) {
          const xs = Array.from(new Set(points.map(p => p.x)))
          const ys = Array.from(new Set(points.map(p => p.y)))
          if (xs.length === 2 && ys.length === 2) return '矩形'
        }
      } catch (_) {
        // ignore parse error fallback below
      }
    }
    if (d.includes('A') && d.includes('Z')) return '圆形/椭圆'
    if (d.includes('C') || d.includes('Q')) return '曲线'
    if (d.match(/^M[\d .-]+L[\d .-]+$/) && !isClosed) return '直线'
    if (d.includes('L') && isClosed) return '多边形'
    return '路径'
  }

  private isLineShape(data: PathData | null): boolean {
    if (!data) return false
    // 检查 data.data 是否为字符串，如果是函数则调用它
    let dataValue: string
    if (typeof data.data === 'function') {
      dataValue = data.data() || ''
    } else {
      dataValue = data.data || ''
    }

    // 确保 dataValue 是字符串
    if (typeof dataValue !== 'string') {
      return false
    }

    const d = dataValue.replace(/\s+/g, ' ').trim().toUpperCase()
    return d === 'M0 0 L60 52' || d.startsWith('M0 0 L')
  }

  private getLineLength(data: PathData): number {
    // 基于原始线段 (60,52) 与当前缩放计算
    const dx = 60 * data.scaleX
    const dy = 52 * data.scaleY
    return Math.sqrt(dx * dx + dy * dy)
  }

  private setLineLength = (e: Event) => {
    const input = e.target as HTMLInputElement
    const newLength = Number(input.value)
    const current = this.state.selectedShape
    if (!current || !this.isLineShape(current) || !Number.isFinite(newLength) || newLength <= 0)
      return
    const currentLength = this.getLineLength(current)
    if (currentLength <= 0) return
    const factor = newLength / currentLength
    // 通过同时按比例修改 width 和 height 来达到线段等比缩放
    const newWidth = current.width * factor
    const newHeight = current.height * factor

    // 检查是否有实际变化
    if (current.width === newWidth && current.height === newHeight) return

    const next = { ...current, width: newWidth, height: newHeight }
    this.setState({ selectedShape: next })
    Path.updateSelectedData({ width: newWidth, height: newHeight })

    // 移除重复的历史记录，Canvas会统一处理
  }

  /**
   * 通过Canvas事件更新属性，确保状态同步
   */
  private updateCanvasProperty(property: string, value: any) {
    if (!this.state.selectedShape) return

    // 发送Canvas更新事件
    const event = new CustomEvent('update-konva-node', {
      detail: {
        elementId: this.state.selectedShape.id,
        property,
        value: String(value),
      },
    })
    document.dispatchEvent(event)

    console.log('📝 PropertyPanel: 发送Canvas属性更新事件:', {
      elementId: this.state.selectedShape.id,
      property,
      value,
    })
  }

  /**
   * 记录属性变化历史
   */
  private recordPropertyChangeHistory(property: string, oldValue: any, newValue: any) {
    if (!this.state.selectedShape) return

    // 根据属性类型生成历史描述
    let historyDescription = ''

    switch (property) {
      case 'x':
      case 'y':
        historyDescription = `调整位置: ${this.state.selectedShape.id}`
        break
      case 'width':
      case 'height':
        historyDescription = `调整尺寸: ${this.state.selectedShape.id}`
        break
      case 'rotation':
        historyDescription = `调整旋转: ${this.state.selectedShape.id}`
        break
      case 'fill':
        historyDescription = `调整填充: ${this.state.selectedShape.id}`
        break
      case 'stroke':
        historyDescription = `调整边框: ${this.state.selectedShape.id}`
        break
      case 'strokeWidth':
        historyDescription = `调整边框粗细: ${this.state.selectedShape.id}`
        break
      case 'opacity':
        historyDescription = `调整透明度: ${this.state.selectedShape.id}`
        break
      case 'shadowBlur':
        historyDescription = `调整阴影模糊: ${this.state.selectedShape.id}`
        break
      case 'shadowDistance':
        historyDescription = `调整阴影距离: ${this.state.selectedShape.id}`
        break
      case 'shadowColor':
        historyDescription = `调整阴影颜色: ${this.state.selectedShape.id}`
        break
      case 'borderRadius':
        historyDescription = `调整圆角: ${this.state.selectedShape.id}`
        break
      case 'borderStyle':
        historyDescription = `调整边框样式: ${this.state.selectedShape.id}`
        break
      case 'gradientType':
        historyDescription = `调整渐变类型: ${this.state.selectedShape.id}`
        break
      case 'gradientColor0':
      case 'gradientColor1':
        historyDescription = `调整渐变颜色: ${this.state.selectedShape.id}`
        break
      case 'lineLength':
        historyDescription = `调整线段长度: ${this.state.selectedShape.id}`
        break
      default:
        historyDescription = `调整${property}: ${this.state.selectedShape.id}`
        break
    }

    console.log('📝 PropertyPanel: 记录属性变化历史:', {
      property,
      oldValue,
      newValue,
      description: historyDescription,
    })

    // 动态导入并添加历史记录
    import('@/store/historyState')
      .then(({ addHistoryItem }) => {
        addHistoryItem(historyDescription)
      })
      .catch(error => {
        console.error('📝 PropertyPanel: 添加历史记录失败:', error)
      })
  }

  private renderPenProperties() {
    const s = this.state.penState
    const hasSel = s?.selectedPointIndex != null
    const canClose = (s?.points?.length || 0) >= 3

    return (
      <div class="properties-container pen-props">
        {/* 标题区 */}
        <div class="panel-head">
          <div class="panel-title">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 20l6-2 9-9-4-4-9 9-2 6zM14 6l4 4" />
            </svg>
            <span>钢笔工具</span>
          </div>
          <div class="panel-actions">
            <button class="btn ghost" title="新建路径" onclick={() => penNewPath()}>
              <svg viewBox="0 0 24 24">
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span>新建路径</span>
            </button>
            <button class="btn" title="切换创建/编辑模式" onclick={() => penToggleMode()}>
              <svg viewBox="0 0 24 24">
                <path d="M4 8h16M4 16h10" />
              </svg>
              <span>{s?.mode === 'create' ? '编辑模式' : '创建模式'}</span>
            </button>
          </div>
        </div>

        {/* 线条样式 */}
        <div class="property-group">
          <div class="group-title">线条样式</div>
          <div class="grid">
            <div class="form-item">
              <label class="label">宽度</label>
              <input
                type="number"
                class="input"
                min="1"
                max="24"
                step="1"
                value={s?.strokeWidth ?? 1}
                oninput={(e: Event) => setPenStrokeWidth((e.target as HTMLInputElement).value)}
              />
            </div>

            <div class="form-item">
              <label class="label">样式</label>
              <select
                class="input"
                value={s?.dashPreset ?? 'solid'}
                onchange={(e: Event) => setPenDashPreset((e.target as HTMLSelectElement).value)}
              >
                <option value="solid">实线</option>
                <option value="dashed">虚线</option>
                <option value="dotted">点线</option>
              </select>
            </div>
          </div>
        </div>

        {/* 控制柄 */}
        <div class="property-group">
          <div class="group-title">控制柄</div>
          <div class="grid">
            <div class="form-item full">
              <label class="label">对称模式</label>
              <select
                class="input"
                value={s?.handlesSymmetryMode ?? 'independent'}
                onchange={(e: Event) => {
                  const v = (e.target as HTMLSelectElement).value
                  if (s?.selectedPointIndex != null) {
                    penSetPointHandlesSymmetryMode(v)
                  } else {
                    setPenHandlesSymmetryMode(v)
                  }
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

        {/* 编辑 */}
        <div class="property-group">
          <div class="group-title">编辑</div>
          <div class="row-actions">
            <button class="btn danger" onclick={() => penDeleteSelectedNode()} disabled={!hasSel}>
              <svg viewBox="0 0 24 24">
                <path d="M6 7h12M9 7v12m6-12v12M5 7l1 14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-14M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
              </svg>
              <span>删除节点</span>
            </button>

            <button class="btn" onclick={() => penTogglePointType()} disabled={!hasSel}>
              <svg viewBox="0 0 24 24">
                <path d="M4 12h6l4 6 6-12" />
              </svg>
              <span>
                {hasSel && s?.points?.[s.selectedPointIndex]?.type === 'C'
                  ? '转为直线'
                  : '转为曲线'}
              </span>
            </button>
          </div>

          <div class="row-actions">
            <button class="btn" onclick={() => penCloseOpenPath()} disabled={!canClose}>
              <svg viewBox="0 0 24 24">
                <path d="M4 12a8 8 0 1 0 16 0M8 12h8" />
              </svg>
              <span>{s?.closed ? '打开路径' : '关闭路径'}</span>
            </button>

            <button class="btn ghost" onclick={() => penClearPath()}>
              <svg viewBox="0 0 24 24">
                <path d="M4 4h16M6 7h12l-1.5 12a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2L6 7z" />
              </svg>
              <span>清除</span>
            </button>
          </div>
          <div class="property-row">
            <button
              class={`action-button ${
                s?.mode === 'edit' && penEditSubMode.value === 'add-point' ? 'active' : ''
              }`}
              onclick={() =>
                penSetEditSubMode(penEditSubMode.value === 'add-point' ? 'normal' : 'add-point')
              }
              disabled={s?.mode !== 'edit'}
            >
              {penEditSubMode.value === 'add-point' ? '✓ 加点模式' : '加点模式'}
            </button>
            <button
              class={`action-button ${
                s?.mode === 'edit' && penEditSubMode.value === 'bend' ? 'active' : ''
              }`}
              onclick={() => penSetEditSubMode(penEditSubMode.value === 'bend' ? 'normal' : 'bend')}
              disabled={s?.mode !== 'edit'}
            >
              {penEditSubMode.value === 'bend' ? '✓ 弯曲模式' : '弯曲模式'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  override render() {
    const activeTool = globalActiveTool.value
    const isPenActive = activeTool === 'pen'
    const isBrushActive = activeTool === 'brush'

    return (
      <div>
        <div class="property-panel">
          <div class="panel-content auto-scrollbar">
            {isBrushActive ? (
              <BrushProperties />
            ) : isPenActive ? (
              <PenProperties
                state={this.state.penState}
                onNewPath={penNewPath}
                onToggleMode={penToggleMode}
                onSetStrokeWidth={v => setPenStrokeWidth(v)}
                onSetDashPreset={v => setPenDashPreset(v)}
                onSetHandlesSymmetryMode={(v, usePoint) =>
                  usePoint ? penSetPointHandlesSymmetryMode(v) : setPenHandlesSymmetryMode(v)
                }
                onDeleteSelected={penDeleteSelectedNode}
                onTogglePointType={penTogglePointType}
                onToggleClose={penCloseOpenPath}
                onClear={penClearPath}
                editSubMode={penEditSubMode.value}
                onSetEditSubMode={mode => penSetEditSubMode(mode)}
              />
            ) : this.state.selectedShape ? (
              this.renderShapeProperties()
            ) : (
              this.renderCanvasSettings()
            )}
          </div>
        </div>
      </div>
    )
  }

  private renderShapeProperties() {
    const data = this.state.selectedShape!
    const isLine = this.isLineShape(data)
    const opacityPercent = Math.round((data.opacity ?? 1) * 100)
    const fillColor = typeof data.fill === 'string' ? data.fill : '#000000'
    const strokeColor = typeof data.stroke === 'string' ? data.stroke : '#000000'

    return (
      <div class="shape-property-panel">
        {/* Tab选项卡导航 */}
        <div class="property-tabs">
          <button
            class={`tab-button ${this.state.activeTab === 'basic' ? 'active' : ''}`}
            onClick={() => this.handleTabChange('basic')}
          >
            基础
          </button>
          <button
            class={`tab-button ${this.state.activeTab === 'fill' ? 'active' : ''}`}
            onClick={() => this.handleTabChange('fill')}
          >
            填充
          </button>
          <button
            class={`tab-button ${this.state.activeTab === 'geometry' ? 'active' : ''}`}
            onClick={() => this.handleTabChange('geometry')}
          >
            几何
          </button>
        </div>

        {/* Tab内容 */}
        <div class="tab-content">
          {this.state.activeTab === 'basic' && this.renderBasicTab(data, isLine)}
          {this.state.activeTab === 'fill' &&
            this.renderFillTab(data, fillColor, strokeColor, opacityPercent)}
          {this.state.activeTab === 'geometry' && this.renderGeometryTab(data)}
        </div>
      </div>
    )
  }

  private renderBasicTab(data: PathData, isLine: boolean) {
    return (
      <div class="tab-panel compact">
        {/* 图形信息 */}
        <div class="property-group compact">
          <div class="group-title">图形信息</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">ID</label>
              <input
                type="text"
                class="property-input"
                value={data.id || ''}
                onInput={this.handleTextInput('id')}
              />
            </div>
            <div class="property-item">
              <label class="property-label">类型</label>
              <input type="text" class="property-input" readOnly value={this.getShapeType(data)} />
            </div>
          </div>
        </div>

        {/* 位置 */}
        <div class="property-group compact">
          <div class="group-title">位置</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">X</label>
              <input
                type="number"
                step="0.01"
                class="property-input"
                value={String(Number(data.x.toFixed?.(2) ?? data.x))}
                onInput={this.handleNumberInput('x')}
              />
            </div>
            <div class="property-item">
              <label class="property-label">Y</label>
              <input
                type="number"
                step="0.01"
                class="property-input"
                value={String(Number(Number(data.y).toFixed?.(2) ?? data.y))}
                onInput={this.handleNumberInput('y')}
              />
            </div>
          </div>
        </div>

        {/* 大小 */}
        <div class="property-group compact">
          <div class="group-title">大小</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">宽度</label>
              <input
                type="number"
                min="0"
                class="property-input"
                value={String(Math.max(0, Math.round(data.width)))}
                onInput={this.handleNumberInput('width')}
              />
            </div>
            <div class="property-item">
              <label class="property-label">高度</label>
              <input
                type="number"
                min="0"
                class="property-input"
                value={String(Math.max(0, Math.round(data.height)))}
                onInput={this.handleNumberInput('height')}
              />
            </div>
          </div>

          {isLine && (
            <div class="property-row">
              <div class="property-item full-width">
                <label class="property-label">长度</label>
                <input
                  type="number"
                  min="0"
                  class="property-input"
                  value={String(Math.round(this.getLineLength(data)))}
                  onInput={this.setLineLength}
                />
              </div>
            </div>
          )}
        </div>

        {/* 变换 */}
        <div class="property-group compact">
          <div class="group-title">变换</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">旋转</label>
              <input
                type="number"
                class="property-input"
                value={String(Math.round(data.rotation ?? 0))}
                onInput={this.handleNumberInput('rotation')}
              />
            </div>
            <div class="property-item">
              <label class="property-label">缩放X</label>
              <input
                type="number"
                disabled
                class="property-input"
                value={String(Number(data.scaleX.toFixed?.(2) ?? data.scaleX))}
              />
            </div>
          </div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">缩放Y</label>
              <input
                type="number"
                disabled
                class="property-input"
                value={String(Number(data.scaleY.toFixed?.(2) ?? data.scaleY))}
              />
            </div>
          </div>

          {/* <div class="property-row"> */}
          <div class="property-row button-row">
            <button
              class="action-button primary full-width"
              onClick={() => {
                const closed = Path.closeOpenPath?.()
                alert(closed ? '已自动闭合为多边形！' : '当前图形已闭合或无选中路径')
              }}
            >
              自动闭合为多边形
            </button>
          </div>
        </div>
      </div>
      // </div>
    )
  }

  private renderFillTab(
    data: PathData,
    fillColor: string,
    strokeColor: string,
    opacityPercent: number
  ) {
    const gradientType = (data as any).gradientType || 'none'
    const gradientColors = (data as any).gradientColors || ['#ffffff', '#000000']
    const gradientAngle = (data as any).gradientAngle || 0
    const gradientStartX = (data as any).gradientStartX ?? 0
    const gradientStartY = (data as any).gradientStartY ?? 0
    const gradientEndX = (data as any).gradientEndX ?? 1
    const gradientEndY = (data as any).gradientEndY ?? 0
    const gradientCenterX = (data as any).gradientCenterX ?? 0.5
    const gradientCenterY = (data as any).gradientCenterY ?? 0.5
    const gradientRadius = (data as any).gradientRadius ?? 0.5
    const gradientColorStops = (data as any).gradientColorStops || null

    // --- helpers: 让 <input type="color"> 始终有可用取值，同时旁边 swatch 显示“真实颜色” ---
    const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
    const toPickerSafe = (c: string) => (HEX_RE.test(c) ? c : '#000000') // 非 hex/transparent/rgb... 都回落
    const checkerBg =
      'conic-gradient(#eee 25%, transparent 0) 0 0 / 12px 12px, conic-gradient(#eee 25%, transparent 0) 6px 6px / 12px 12px'

    const fillPicker = toPickerSafe(fillColor)
    const strokePicker = toPickerSafe(strokeColor)
    const startPicker = toPickerSafe(gradientColors[0])
    const endPicker = toPickerSafe(gradientColors[1])

    const gradientPreviewStyle =
      gradientType === 'linear'
        ? `
        background-image:
          ${checkerBg},
          linear-gradient(${gradientAngle}deg, ${gradientColors[0]}, ${gradientColors[1]});
      `
        : gradientType === 'radial'
        ? `
        background-image:
          ${checkerBg},
          radial-gradient(circle at ${gradientCenterX * 100}% ${gradientCenterY * 100}%,
            ${gradientColors[0]},
            ${gradientColors[1]});
      `
        : `
        background-image: ${checkerBg};
        background-color: ${fillColor};
      `

    return (
      <div class="tab-panel">
        <div class="property-group">
          <div class="group-title">填充类型</div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">填充方式</label>
              <select
                class="property-input"
                value={gradientType}
                onchange={this.handleGradientTypeChange}
              >
                <option value="none">纯色</option>
                <option value="linear">线性渐变</option>
                <option value="radial">径向渐变</option>
              </select>
            </div>
          </div>
        </div>

        <div class="property-group">
          <div class="group-title">颜色</div>
          {gradientType === 'none' && (
            <div class="property-row">
              <div class="property-item full-width">
                <label class="property-label">填充颜色</label>
                <div class="color-input-wrapper">
                  {/* 颜色选择器 */}
                  <input
                    type="color"
                    class="color-input"
                    value={fillColor}
                    onInput={this.handleColorChange('fill')}
                  />
                  {/* HEX 文本输入 */}
                  <input
                    type="text"
                    class="color-text"
                    value={fillColor}
                    onInput={this.handleColorChange('fill')}
                  />
                  {/* 颜色预览块 */}
                  <div
                    title="填充颜色预览"
                    style={`
            width:22px;height:22px;border-radius:4px;border:1px solid #d1d5db;
            background-image:${checkerBg};
            background-color:${fillColor};
            flex:0 0 auto;
          `}
                  />
                </div>
              </div>
            </div>
          )}

          {(gradientType === 'linear' || gradientType === 'radial') && (
            <>
              <div class="property-row">
                <div class="property-item full-width">
                  <label class="property-label">起始颜色</label>
                  <div class="color-input-wrapper">
                    <input
                      type="color"
                      class="color-input"
                      value={startPicker}
                      onInput={this.handleGradientColorChange(0)}
                    />
                    <input
                      type="text"
                      class="color-text"
                      value={gradientColors[0]}
                      onInput={this.handleGradientColorChange(0)}
                    />
                    <div
                      title="起始颜色预览"
                      style={`
                      width:22px;height:22px;border-radius:4px;border:1px solid #d1d5db;
                      background-image:${checkerBg};
                      background-color:${gradientColors[0]};
                      flex:0 0 auto;
                    `}
                    />
                  </div>
                </div>
              </div>

              <div class="property-row">
                <div class="property-item full-width">
                  <label class="property-label">结束颜色</label>
                  <div class="color-input-wrapper">
                    <input
                      type="color"
                      class="color-input"
                      value={endPicker}
                      onInput={this.handleGradientColorChange(1)}
                    />
                    <input
                      type="text"
                      class="color-text"
                      value={gradientColors[1]}
                      onInput={this.handleGradientColorChange(1)}
                    />
                    <div
                      title="结束颜色预览"
                      style={`
                      width:22px;height:22px;border-radius:4px;border:1px solid #d1d5db;
                      background-image:${checkerBg};
                      background-color:${gradientColors[1]};
                      flex:0 0 auto;
                    `}
                    />
                  </div>
                </div>
              </div>

              {/* 渐变预览 */}
              <div class="property-row">
                <div class="property-item full-width">
                  <label class="property-label">渐变预览</label>
                  <div
                    class={`gradient-preview ${gradientType}`}
                    style={
                      gradientType === 'linear'
                        ? `--gradient-bg: linear-gradient(${gradientAngle}deg, ${gradientColors[0]}, ${gradientColors[1]});`
                        : `--gradient-bg: radial-gradient(circle at ${gradientCenterX * 100}% ${
                            gradientCenterY * 100
                          }%, ${gradientColors[0]}, ${gradientColors[1]});`
                    }
                  />
                </div>
              </div>
            </>
          )}

          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">边框颜色</label>
              <div class="color-input-wrapper">
                <input
                  type="color"
                  class="color-input"
                  value={strokePicker}
                  onInput={this.handleColorChange('stroke')}
                />
                <input
                  type="text"
                  class="color-text"
                  value={strokeColor}
                  onInput={this.handleColorChange('stroke')}
                />
                <div
                  title="边框颜色预览"
                  style={`
                  width:22px;height:22px;border-radius:4px;border:1px solid #d1d5db;
                  background-image:${checkerBg};
                  background-color:${strokeColor};
                  flex:0 0 auto;
                `}
                />
              </div>
            </div>
          </div>
        </div>

        {/* 渐变参数控制 */}
        {gradientType === 'linear' && (
          <div class="property-group">
            <div class="group-title">线性渐变参数</div>
            <div class="property-row">
              <div class="property-item full-width">
                <label class="property-label">角度: {gradientAngle}°</label>
                <input
                  type="range"
                  class="property-slider"
                  min="0"
                  max="360"
                  step="1"
                  value={gradientAngle}
                  onInput={this.handleGradientParamChange('gradientAngle')}
                />
              </div>
            </div>
            <div class="property-row">
              <div class="property-item half-width">
                <label class="property-label">起始X: {(gradientStartX * 100).toFixed(0)}%</label>
                <input
                  type="range"
                  class="property-slider"
                  min="0"
                  max="1"
                  step="0.01"
                  value={gradientStartX}
                  onInput={this.handleGradientParamChange('gradientStartX')}
                />
              </div>
              <div class="property-item half-width">
                <label class="property-label">起始Y: {(gradientStartY * 100).toFixed(0)}%</label>
                <input
                  type="range"
                  class="property-slider"
                  min="0"
                  max="1"
                  step="0.01"
                  value={gradientStartY}
                  onInput={this.handleGradientParamChange('gradientStartY')}
                />
              </div>
            </div>
            <div class="property-row">
              <div class="property-item half-width">
                <label class="property-label">结束X: {(gradientEndX * 100).toFixed(0)}%</label>
                <input
                  type="range"
                  class="property-slider"
                  min="0"
                  max="1"
                  step="0.01"
                  value={gradientEndX}
                  onInput={this.handleGradientParamChange('gradientEndX')}
                />
              </div>
              <div class="property-item half-width">
                <label class="property-label">结束Y: {(gradientEndY * 100).toFixed(0)}%</label>
                <input
                  type="range"
                  class="property-slider"
                  min="0"
                  max="1"
                  step="0.01"
                  value={gradientEndY}
                  onInput={this.handleGradientParamChange('gradientEndY')}
                />
              </div>
            </div>
          </div>
        )}

        {gradientType === 'radial' && (
          <div class="property-group">
            <div class="group-title">径向渐变参数</div>
            <div class="property-row">
              <div class="property-item half-width">
                <label class="property-label">中心X: {(gradientCenterX * 100).toFixed(0)}%</label>
                <input
                  type="range"
                  class="property-slider"
                  min="0"
                  max="1"
                  step="0.01"
                  value={gradientCenterX}
                  onInput={this.handleGradientParamChange('gradientCenterX')}
                />
              </div>
              <div class="property-item half-width">
                <label class="property-label">中心Y: {(gradientCenterY * 100).toFixed(0)}%</label>
                <input
                  type="range"
                  class="property-slider"
                  min="0"
                  max="1"
                  step="0.01"
                  value={gradientCenterY}
                  onInput={this.handleGradientParamChange('gradientCenterY')}
                />
              </div>
            </div>
            <div class="property-row">
              <div class="property-item full-width">
                <label class="property-label">半径: {(gradientRadius * 100).toFixed(0)}%</label>
                <input
                  type="range"
                  class="property-slider"
                  min="0.1"
                  max="2"
                  step="0.01"
                  value={gradientRadius}
                  onInput={this.handleGradientParamChange('gradientRadius')}
                />
              </div>
            </div>
          </div>
        )}

        {/* 透明度 */}
        <div class="property-group compact">
          <div class="group-title">透明度</div>
          <div class="opacity-row">
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              class="opacity-slider"
              value={Math.round((this.state.selectedShape?.opacity ?? 1) * 100)}
              onInput={this.handleOpacityChange}
            />
            <input
              type="number"
              min="0"
              max="100"
              class="opacity-input"
              value={String(Math.round((this.state.selectedShape?.opacity ?? 1) * 100))}
              onInput={this.handleOpacityChange}
            />
            <span class="opacity-suffix">%</span>
          </div>
        </div>

        {/* 阴影 */}
        <div class="property-group">
          <div class="group-title">阴影</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">阴影模糊</label>
              <input
                type="number"
                class="property-input"
                min="0"
                value={String(Math.max(0, Math.round((data as any).shadowBlur ?? 0)))}
                onInput={this.handleShadowBlurChange}
              />
            </div>
            <div class="property-item">
              <label class="property-label">阴影距离</label>
              <input
                type="number"
                class="property-input"
                min="0"
                value={String(Math.max(0, Math.round((data as any).shadowDistance ?? 0)))}
                onInput={this.handleShadowDistanceChange}
              />
            </div>
          </div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">阴影角度</label>
              <input
                type="range"
                class="property-slider"
                min="0"
                max="360"
                step="15"
                value={String((data as any).shadowAngle ?? 315)}
                onInput={this.handleShadowAngleChange}
              />
              <span class="property-value">{Math.round((data as any).shadowAngle ?? 315)}°</span>
            </div>
            <div class="property-item">
              <label class="property-label">阴影方向</label>
              <div class="shadow-direction-indicator">
                <div
                  class="direction-pointer"
                  style={{
                    transform: `rotate(${(data as any).shadowAngle ?? 315}deg)`,
                  }}
                ></div>
              </div>
            </div>
          </div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">水平偏移</label>
              <input
                type="number"
                class="property-input"
                value={String(Math.round((data as any).shadowOffsetX ?? 0))}
                onInput={this.handleShadowOffsetXChange}
              />
            </div>
            <div class="property-item">
              <label class="property-label">垂直偏移</label>
              <input
                type="number"
                class="property-input"
                value={String(Math.round((data as any).shadowOffsetY ?? 0))}
                onInput={this.handleShadowOffsetYChange}
              />
            </div>
          </div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">阴影颜色</label>
              <div class="color-input-wrapper">
                <input
                  type="color"
                  class="color-input"
                  value={toPickerSafe((data as any).shadowColor ?? '#000000')}
                  onInput={this.handleShadowColorChange}
                />
                <input
                  type="text"
                  class="color-text"
                  value={(data as any).shadowColor ?? '#000000'}
                  onInput={this.handleShadowColorChange}
                />
                <div
                  title="阴影颜色预览"
                  style={`
                  width:22px;height:22px;border-radius:4px;border:1px solid #d1d5db;
                  background-image:${checkerBg};
                  background-color:${(data as any).shadowColor ?? '#000000'};
                  flex:0 0 auto;
                `}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  private renderGeometryTab(data: PathData) {
    return (
      <div class="tab-panel">
        <div class="property-group">
          <div class="group-title">边框</div>
          <div class="property-row">
            <div class="property-item">
              <label class="property-label">边框外粗细</label>
              <input
                type="number"
                class="property-input"
                min="0"
                value={String(Math.max(0, Math.round(data.strokeWidth ?? 0)))}
                onInput={this.handleNumberInput('strokeWidth')}
              />
            </div>
          </div>
        </div>

        <div class="property-group">
          <div class="group-title">圆角</div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">圆角半径</label>
              <input
                type="number"
                class="property-input"
                min="0"
                value={String(Math.max(0, Math.round((data as any).borderRadius ?? 0)))}
                onInput={this.handleBorderRadiusChange}
              />
            </div>
          </div>
        </div>

        <div class="property-group">
          <div class="group-title">边框样式</div>
          <div class="property-row">
            <div class="property-item full-width">
              <label class="property-label">边框类型</label>
              <select
                class="property-input"
                value={(data as any).borderStyle ?? 'solid'}
                onchange={this.handleBorderStyleChange}
              >
                <option value="solid">实线</option>
                <option value="dashed">虚线</option>
                <option value="dotted">点线</option>
                <option value="double">双线</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    )
  }

  private renderCanvasSettings() {
    return (
      <div class="properties-container">
        <div class="empty-state">
          <div class="empty-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* 量角器/直尺图标 */}
              <path d="M3 21h18v-2a9 9 0 0 0-18 0v2z" />
              <path d="M12 12v9" />
              <path d="M8 15v6" />
              <path d="M16 15v6" />
            </svg>
          </div>

          <div class="empty-title">未选择对象</div>
          <div class="empty-text">请在画布中选中一个对象以编辑属性</div>
        </div>
      </div>
    )
  }
}
