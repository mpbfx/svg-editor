import { tag, Component, effect } from 'omi'

import * as brushState from '../../store/brushState'
import './BrushProperties.css'

@tag('brush-properties')
export default class BrushProperties extends Component {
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

  render() {
    const currentBrushType = brushState.brushType.value

    const renderBasicBrushSettings = () => (
      <>
        <div class="property-item">
          <label>压力</label>
          <div class="slider-container">
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={brushState.brushBasicPressure.value}
              onInput={e => brushState.setBrushBasicPressure(parseFloat(e.currentTarget.value))}
            />
            <span>{brushState.brushBasicPressure.value.toFixed(1)}</span>
          </div>
        </div>
        <div class="property-item">
          <label>锥度</label>
          <div class="slider-container">
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={brushState.brushBasicTaper.value}
              onInput={e => brushState.setBrushBasicTaper(parseFloat(e.currentTarget.value))}
            />
            <span>{brushState.brushBasicTaper.value.toFixed(1)}</span>
          </div>
        </div>
      </>
    )

    const renderMarkerBrushSettings = () => (
      <>
        <div class="property-item">
          <label>阴影模糊</label>
          <div class="slider-container">
            <input
              type="range"
              min={0}
              max={50}
              step={1}
              value={brushState.brushMarkerShadowBlur.value}
              onInput={e => brushState.setBrushMarkerShadowBlur(parseFloat(e.currentTarget.value))}
            />
            <span>{brushState.brushMarkerShadowBlur.value.toFixed(0)}</span>
          </div>
        </div>
        <div class="property-item">
          <label>羽化</label>
          <div class="slider-container">
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={brushState.brushMarkerFeather.value}
              onInput={e => brushState.setBrushMarkerFeather(parseFloat(e.currentTarget.value))}
            />
            <span>{brushState.brushMarkerFeather.value.toFixed(1)}</span>
          </div>
        </div>
        <div class="property-item">
          <label>阴影颜色</label>
          <input
            type="color"
            value={brushState.brushMarkerShadowColor.value}
            onInput={e => brushState.setBrushMarkerShadowColor(e.currentTarget.value)}
          />
        </div>
      </>
    )

    const renderAirbrushSettings = () => (
      <>
        <div class="property-item">
          <label>喷点大小</label>
          <div class="slider-container">
            <input
              type="range"
              min={1}
              max={20}
              step={1}
              value={brushState.brushAirbrushDotSize.value}
              onInput={e => brushState.setBrushAirbrushDotSize(parseFloat(e.currentTarget.value))}
            />
            <span>{brushState.brushAirbrushDotSize.value.toFixed(0)}</span>
          </div>
        </div>
        <div class="property-item">
          <label>密度</label>
          <div class="slider-container">
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={brushState.brushAirbrushDensity.value}
              onInput={e => brushState.setBrushAirbrushDensity(parseFloat(e.currentTarget.value))}
            />
            <span>{brushState.brushAirbrushDensity.value.toFixed(1)}</span>
          </div>
        </div>
        <div class="property-item">
          <label>扩散范围</label>
          <div class="slider-container">
            <input
              type="range"
              min={5}
              max={100}
              step={1}
              value={brushState.brushAirbrushSpread.value}
              onInput={e => brushState.setBrushAirbrushSpread(parseFloat(e.currentTarget.value))}
            />
            <span>{brushState.brushAirbrushSpread.value.toFixed(0)}</span>
          </div>
        </div>
        <div class="property-item">
          <label>流量</label>
          <div class="slider-container">
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={brushState.brushAirbrushFlow.value}
              onInput={e => brushState.setBrushAirbrushFlow(parseFloat(e.currentTarget.value))}
            />
            <span>{brushState.brushAirbrushFlow.value.toFixed(1)}</span>
          </div>
        </div>
      </>
    )

    const renderCalligraphySettings = () => (
      <>
        <div class="property-item">
          <label>最小宽度</label>
          <div class="slider-container">
            <input
              type="range"
              min={1}
              max={50}
              step={1}
              value={brushState.brushCalligraphyMinStrokeWidth.value}
              onInput={e =>
                brushState.setBrushCalligraphyMinStrokeWidth(parseFloat(e.currentTarget.value))
              }
            />
            <span>{brushState.brushCalligraphyMinStrokeWidth.value.toFixed(0)}</span>
          </div>
        </div>
        <div class="property-item">
          <label>最大宽度</label>
          <div class="slider-container">
            <input
              type="range"
              min={1}
              max={100}
              step={1}
              value={brushState.brushCalligraphyMaxStrokeWidth.value}
              onInput={e =>
                brushState.setBrushCalligraphyMaxStrokeWidth(parseFloat(e.currentTarget.value))
              }
            />
            <span>{brushState.brushCalligraphyMaxStrokeWidth.value.toFixed(0)}</span>
          </div>
        </div>
        <div class="property-item">
          <label>角度影响</label>
          <div class="slider-container">
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={brushState.brushCalligraphyAngleInfluence.value}
              onInput={e =>
                brushState.setBrushCalligraphyAngleInfluence(parseFloat(e.currentTarget.value))
              }
            />
            <span>{brushState.brushCalligraphyAngleInfluence.value.toFixed(1)}</span>
          </div>
        </div>
        <div class="property-item">
          <label>压力</label>
          <div class="slider-container">
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={brushState.brushCalligraphyPressure.value}
              onInput={e =>
                brushState.setBrushCalligraphyPressure(parseFloat(e.currentTarget.value))
              }
            />
            <span>{brushState.brushCalligraphyPressure.value.toFixed(1)}</span>
          </div>
        </div>
      </>
    )

    return (
      <div class="properties-container">
        <div class="property-group">
          <div class="group-title">笔刷设定</div>
          <div class="property-item">
            <label>笔刷类型</label>
            <select
              onChange={e => brushState.setBrushType(e.currentTarget.value as brushState.BrushType)}
              value={currentBrushType}
            >
              <option value="basic">基础画笔</option>
              <option value="marker">马克笔</option>
              <option value="spray">喷枪</option>
              <option value="calligraphy">书法笔</option>
            </select>
          </div>
        </div>

        <div class="property-group">
          <div class="group-title">通用属性</div>
          <div class="property-item">
            <label>颜色</label>
            <input
              type="color"
              value={brushState.brushColor.value}
              onInput={e => brushState.setBrushColor(e.currentTarget.value)}
            />
          </div>
          <div class="property-item">
            <label>宽度</label>
            <div class="slider-container">
              <input
                type="range"
                min={1}
                max={100}
                step={1}
                value={brushState.brushWidth.value}
                onInput={e => brushState.setBrushWidth(parseFloat(e.currentTarget.value))}
              />
              <span>{brushState.brushWidth.value.toFixed(0)}</span>
            </div>
          </div>
          <div class="property-item">
            <label>不透明度</label>
            <div class="slider-container">
              <input
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={brushState.brushOpacity.value}
                onInput={e => brushState.setBrushOpacity(parseFloat(e.currentTarget.value))}
              />
              <span>{brushState.brushOpacity.value.toFixed(1)}</span>
            </div>
          </div>
        </div>

        <div class="property-group">
          <div class="group-title">特定属性</div>
          {currentBrushType === 'basic' && renderBasicBrushSettings()}
          {currentBrushType === 'marker' && renderMarkerBrushSettings()}
          {currentBrushType === 'spray' && renderAirbrushSettings()}
          {currentBrushType === 'calligraphy' && renderCalligraphySettings()}
        </div>
      </div>
    )
  }
}
