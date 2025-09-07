import { tag, Component, effect } from 'omi'

import * as brushState from '../../store/brushState'

import cssString from './BrushProperties.css?raw' // 确保样式进入 Shadow DOM

type Seg = 'basic' | 'marker' | 'spray' | 'calligraphy'

@tag('brush-properties')
export default class BrushProperties extends Component {
  static css = cssString
  disposeEffect?: () => void

  install() {
    this.disposeEffect = effect(() => {
      brushState.brushType.value
      brushState.brushColor.value
      brushState.brushWidth.value
      brushState.brushOpacity.value
      brushState.brushBasicPressure.value
      brushState.brushBasicTaper.value
      brushState.brushMarkerShadowBlur.value
      brushState.brushMarkerFeather.value
      brushState.brushMarkerShadowColor.value
      brushState.brushAirbrushDotSize.value
      brushState.brushAirbrushDensity.value
      brushState.brushAirbrushSpread.value
      brushState.brushAirbrushFlow.value
      brushState.brushCalligraphyMinStrokeWidth.value
      brushState.brushCalligraphyMaxStrokeWidth.value
      brushState.brushCalligraphyAngleInfluence.value
      brushState.brushCalligraphyPressure.value
      this.update()
    })
  }
  uninstall() {
    this.disposeEffect?.()
  }

  private Icon = (props: { name: Seg }) => {
    const c = {
      width: 16,
      height: 16,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.75,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    } as any
    switch (props.name) {
      case 'basic':
        return (
          <svg {...c}>
            <path d="M3 21l5-1.5L20.5 7a2.12 2.12 0 0 0-3-3L5 16.5 3 21z" />
            <path d="M14 6l4 4" />
          </svg>
        )
      case 'marker':
        return (
          <svg {...c}>
            <path d="M4 16l6 4 9-9a2.5 2.5 0 0 0-3.5-3.5L6 16z" />
            <path d="M3 21l3-0.8" />
          </svg>
        )
      case 'spray':
        return (
          <svg {...c}>
            <path d="M6 12h6l4-3v6l-4-3H6z" />
            <circle cx="18.5" cy="9" r="0.8" />
            <circle cx="20" cy="10.8" r="0.7" />
            <circle cx="21.2" cy="8.3" r="0.6" />
          </svg>
        )
      case 'calligraphy':
        return (
          <svg {...c}>
            <path d="M4 18l7-2 7-7-3-3-7 7-2 7z" />
            <path d="M16.5 4.5l3 3" />
          </svg>
        )
    }
  }

  private SliderRow = (p: {
    label: string
    min: number
    max: number
    step: number
    value: number
    onInput: (n: number) => void
    format?: (n: number) => string
    id?: string
    hint?: string
  }) => {
    const fmt = p.format ?? (n => n.toFixed(1))
    const id = p.id ?? `slider-${p.label}`
    const pct = p.max === p.min ? 0 : ((p.value - p.min) / (p.max - p.min)) * 100
    return (
      <div class="row">
        <div class="row-head">
          <label class="row-label" for={id}>
            {p.label}
          </label>
          {p.hint && <span class="row-hint">{p.hint}</span>}
        </div>
        <div class="row-control">
          <div class="slider-track" style={{ ['--fill' as any]: `${pct}%` }}>
            <input
              id={id}
              class="slider"
              type="range"
              min={p.min}
              max={p.max}
              step={p.step}
              value={p.value}
              onInput={e => p.onInput(parseFloat((e.currentTarget as HTMLInputElement).value))}
              aria-valuemin={p.min}
              aria-valuemax={p.max}
              aria-valuenow={p.value}
            />
          </div>
          <span class="value-pill">{fmt(p.value)}</span>
        </div>
      </div>
    )
  }

  private SegBtn = (props: { value: Seg; label: string }) => {
    const active = brushState.brushType.value === props.value
    return (
      <button
        class={`seg-btn ${active ? 'is-active' : ''}`}
        onClick={() => brushState.setBrushType(props.value)}
        aria-pressed={active}
      >
        <span class="seg-ico">
          <this.Icon name={props.value} />
        </span>
        <span class="seg-txt">{props.label}</span>
      </button>
    )
  }

  render() {
    const t = brushState.brushType.value

    return (
      <div class="panel">
        <section class="card">
          <div class="card-title">笔刷类型</div>
          <div class="seg">
            <this.SegBtn value="basic" label="基础" />
            <this.SegBtn value="marker" label="马克笔" />
            <this.SegBtn value="spray" label="喷枪" />
            <this.SegBtn value="calligraphy" label="书法" />
          </div>
        </section>

        <section class="card">
          <div class="card-title">通用属性</div>
          <div class="row">
            <div class="row-head">
              <label class="row-label">颜色</label>
            </div>
            <div class="row-control color-row">
              <input
                type="color"
                class="color-chip"
                value={brushState.brushColor.value}
                onInput={e => brushState.setBrushColor((e.currentTarget as HTMLInputElement).value)}
                aria-label="笔刷颜色"
              />
              <input
                type="text"
                class="text-input hex-input"
                value={brushState.brushColor.value.toUpperCase()}
                onChange={e =>
                  brushState.setBrushColor((e.currentTarget as HTMLInputElement).value)
                }
                placeholder="#9747FF"
                spellcheck={false}
                aria-label="HEX 颜色"
              />
            </div>
          </div>
          <this.SliderRow
            label="宽度"
            min={1}
            max={100}
            step={1}
            value={brushState.brushWidth.value}
            onInput={brushState.setBrushWidth}
            format={n => `${n.toFixed(0)} px`}
            hint="1–100"
            id="width"
          />
          <this.SliderRow
            label="不透明度"
            min={0}
            max={1}
            step={0.1}
            value={brushState.brushOpacity.value}
            onInput={brushState.setBrushOpacity}
            format={n => `${Math.round(n * 100)}%`}
            id="opacity"
          />
        </section>

        {/* 关键信息：给特定属性卡片加 spec-card，内滚动 */}
        <section class="card spec-card">
          <div class="card-title">特定属性</div>

          {t === 'basic' && (
            <>
              <this.SliderRow
                label="压力"
                min={0}
                max={1}
                step={0.1}
                value={brushState.brushBasicPressure.value}
                onInput={brushState.setBrushBasicPressure}
                id="basic-pressure"
              />
              <this.SliderRow
                label="锥度"
                min={0}
                max={1}
                step={0.1}
                value={brushState.brushBasicTaper.value}
                onInput={brushState.setBrushBasicTaper}
                id="basic-taper"
              />
            </>
          )}

          {t === 'marker' && (
            <>
              <this.SliderRow
                label="阴影模糊"
                min={0}
                max={50}
                step={1}
                value={brushState.brushMarkerShadowBlur.value}
                onInput={brushState.setBrushMarkerShadowBlur}
                format={n => `${n.toFixed(0)} px`}
                id="marker-blur"
              />
              <this.SliderRow
                label="羽化"
                min={0}
                max={1}
                step={0.1}
                value={brushState.brushMarkerFeather.value}
                onInput={brushState.setBrushMarkerFeather}
                id="marker-feather"
              />
              <div class="row">
                <div class="row-head">
                  <label class="row-label">阴影颜色</label>
                </div>
                <div class="row-control color-row">
                  <input
                    type="color"
                    class="color-chip"
                    value={brushState.brushMarkerShadowColor.value}
                    onInput={e =>
                      brushState.setBrushMarkerShadowColor(
                        (e.currentTarget as HTMLInputElement).value
                      )
                    }
                    aria-label="阴影颜色"
                  />
                  <input
                    type="text"
                    class="text-input hex-input"
                    value={brushState.brushMarkerShadowColor.value.toUpperCase()}
                    onChange={e =>
                      brushState.setBrushMarkerShadowColor(
                        (e.currentTarget as HTMLInputElement).value
                      )
                    }
                    placeholder="#000000"
                    spellcheck={false}
                    aria-label="阴影颜色 HEX"
                  />
                </div>
              </div>
            </>
          )}

          {t === 'spray' && (
            <>
              <this.SliderRow
                label="喷点大小"
                min={1}
                max={20}
                step={1}
                value={brushState.brushAirbrushDotSize.value}
                onInput={brushState.setBrushAirbrushDotSize}
                format={n => `${n.toFixed(0)} px`}
                id="spray-dot"
              />
              <this.SliderRow
                label="密度"
                min={0}
                max={1}
                step={0.1}
                value={brushState.brushAirbrushDensity.value}
                onInput={brushState.setBrushAirbrushDensity}
                id="spray-density"
              />
              <this.SliderRow
                label="扩散范围"
                min={5}
                max={100}
                step={1}
                value={brushState.brushAirbrushSpread.value}
                onInput={brushState.setBrushAirbrushSpread}
                format={n => `${n.toFixed(0)} px`}
                id="spray-spread"
              />
              <this.SliderRow
                label="流量"
                min={0}
                max={1}
                step={0.1}
                value={brushState.brushAirbrushFlow.value}
                onInput={brushState.setBrushAirbrushFlow}
                format={n => `${Math.round(n * 100)}%`}
                id="spray-flow"
              />
            </>
          )}

          {t === 'calligraphy' && (
            <>
              <this.SliderRow
                label="最小宽度"
                min={1}
                max={50}
                step={1}
                value={brushState.brushCalligraphyMinStrokeWidth.value}
                onInput={brushState.setBrushCalligraphyMinStrokeWidth}
                format={n => `${n.toFixed(0)} px`}
                id="cali-min"
              />
              <this.SliderRow
                label="最大宽度"
                min={1}
                max={100}
                step={1}
                value={brushState.brushCalligraphyMaxStrokeWidth.value}
                onInput={brushState.setBrushCalligraphyMaxStrokeWidth}
                format={n => `${n.toFixed(0)} px`}
                id="cali-max"
              />
              <this.SliderRow
                label="角度影响"
                min={0}
                max={1}
                step={0.1}
                value={brushState.brushCalligraphyAngleInfluence.value}
                onInput={brushState.setBrushCalligraphyAngleInfluence}
                id="cali-angle"
              />
              <this.SliderRow
                label="压力"
                min={0}
                max={1}
                step={0.1}
                value={brushState.brushCalligraphyPressure.value}
                onInput={brushState.setBrushCalligraphyPressure}
                id="cali-press"
              />
            </>
          )}
        </section>
      </div>
    )
  }
}
