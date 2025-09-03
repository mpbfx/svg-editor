import { signal } from 'omi'

export type BrushType = 'basic' | 'marker' | 'spray' | 'calligraphy'

// 当前选择的笔刷类型，默认为 'basic'
export const brushType = signal<BrushType>('basic')

// 笔刷的通用属性
export const brushColor = signal<string>('#000000')
export const brushWidth = signal<number>(10)
export const brushOpacity = signal<number>(1)

// 基础画笔特有属性
export const brushBasicPressure = signal<number>(0.5) // 压力敏感度 0-1
export const brushBasicTaper = signal<number>(0.3) // 笔锋收细程度 0-1

// Marker Pen specific properties
export const brushMarkerShadowBlur = signal<number>(8) // 阴影模糊半径
export const brushMarkerShadowColor = signal<string>('#000000') // 阴影颜色
export const brushMarkerShadowOffsetX = signal<number>(0) // 阴影X偏移
export const brushMarkerShadowOffsetY = signal<number>(0) // 阴影Y偏移
export const brushMarkerFeather = signal<number>(0.6) // 羽毛效果强度 0-1

// Airbrush specific properties
export const brushAirbrushDotSize = signal<number>(3) // 喷点大小
export const brushAirbrushDensity = signal<number>(0.7) // 喷点密度 0-1
export const brushAirbrushRandomness = signal<number>(0.8) // 随机程度 0-1
export const brushAirbrushSpread = signal<number>(20) // 扩散范围
export const brushAirbrushFlow = signal<number>(0.9) // 流量控制 0-1

// Calligraphy Pen specific properties
export const brushCalligraphyMinStrokeWidth = signal<number>(2) // 最小笔画宽度
export const brushCalligraphyMaxStrokeWidth = signal<number>(25) // 最大笔画宽度
export const brushCalligraphyAngleInfluence = signal<number>(0.7) // 角度影响程度 0-1
export const brushCalligraphyPressure = signal<number>(0.8) // 压力敏感度 0-1
export const brushCalligraphyTaper = signal<number>(0.4) // 笔锋收细 0-1

// 笔刷预设
export interface BrushPreset {
  name: string
  type: BrushType
  color: string
  width: number
  opacity: number
  // 特定类型的参数
  marker?: {
    shadowBlur: number
    shadowColor: string
    feather: number
  }
  spray?: {
    dotSize: number
    density: number
    spread: number
    flow: number
  }
  calligraphy?: {
    minWidth: number
    maxWidth: number
    angleInfluence: number
    pressure: number
  }
}

// 默认笔刷预设
export const defaultBrushPresets: BrushPreset[] = [
  {
    name: '基础画笔',
    type: 'basic',
    color: '#000000',
    width: 8,
    opacity: 1,
  },
  {
    name: '马克笔',
    type: 'marker',
    color: '#000000',
    width: 12,
    opacity: 0.9,
    marker: {
      shadowBlur: 8,
      shadowColor: '#000000',
      feather: 0.6,
    },
  },
  {
    name: '喷枪',
    type: 'spray',
    color: '#000000',
    width: 15,
    opacity: 0.8,
    spray: {
      dotSize: 3,
      density: 0.7,
      spread: 20,
      flow: 0.9,
    },
  },
  {
    name: '书法笔',
    type: 'calligraphy',
    color: '#000000',
    width: 15,
    opacity: 1,
    calligraphy: {
      minWidth: 2,
      maxWidth: 25,
      angleInfluence: 0.7,
      pressure: 0.8,
    },
  },
]

// 设置笔刷类型
export const setBrushType = (type: BrushType) => {
  brushType.value = type

  // 根据类型设置默认参数
  const preset = defaultBrushPresets.find(p => p.type === type)
  if (preset) {
    brushColor.value = preset.color
    brushWidth.value = preset.width
    brushOpacity.value = preset.opacity

    if (preset.marker) {
      brushMarkerShadowBlur.value = preset.marker.shadowBlur
      brushMarkerShadowColor.value = preset.marker.shadowColor
      brushMarkerFeather.value = preset.marker.feather
    }

    if (preset.spray) {
      brushAirbrushDotSize.value = preset.spray.dotSize
      brushAirbrushDensity.value = preset.spray.density
      brushAirbrushSpread.value = preset.spray.spread
      brushAirbrushFlow.value = preset.spray.flow
    }

    if (preset.calligraphy) {
      brushCalligraphyMinStrokeWidth.value = preset.calligraphy.minWidth
      brushCalligraphyMaxStrokeWidth.value = preset.calligraphy.maxWidth
      brushCalligraphyAngleInfluence.value = preset.calligraphy.angleInfluence
      brushCalligraphyPressure.value = preset.calligraphy.pressure
    }
  }
}

// 设置笔刷颜色
export const setBrushColor = (color: string) => {
  brushColor.value = color
}

// 设置笔刷宽度
export const setBrushWidth = (width: number) => {
  brushWidth.value = Math.max(1, Math.min(100, width))
}

// 设置笔刷透明度
export const setBrushOpacity = (opacity: number) => {
  brushOpacity.value = Math.max(0, Math.min(1, opacity))
}

// 基础画笔 setters
export const setBrushBasicPressure = (pressure: number) => {
  brushBasicPressure.value = Math.max(0, Math.min(1, pressure))
}

export const setBrushBasicTaper = (taper: number) => {
  brushBasicTaper.value = Math.max(0, Math.min(1, taper))
}

// Marker Pen setters
export const setBrushMarkerShadowBlur = (blur: number) => {
  brushMarkerShadowBlur.value = Math.max(0, Math.min(50, blur))
}

export const setBrushMarkerShadowColor = (color: string) => {
  brushMarkerShadowColor.value = color
}

export const setBrushMarkerShadowOffsetX = (offset: number) => {
  brushMarkerShadowOffsetX.value = Math.max(-50, Math.min(50, offset))
}

export const setBrushMarkerShadowOffsetY = (offset: number) => {
  brushMarkerShadowOffsetY.value = Math.max(-50, Math.min(50, offset))
}

export const setBrushMarkerFeather = (feather: number) => {
  brushMarkerFeather.value = Math.max(0, Math.min(1, feather))
}

// Airbrush setters
export const setBrushAirbrushDotSize = (size: number) => {
  brushAirbrushDotSize.value = Math.max(1, Math.min(20, size))
}

export const setBrushAirbrushDensity = (density: number) => {
  brushAirbrushDensity.value = Math.max(0, Math.min(1, density))
}

export const setBrushAirbrushRandomness = (randomness: number) => {
  brushAirbrushRandomness.value = Math.max(0, Math.min(1, randomness))
}

export const setBrushAirbrushSpread = (spread: number) => {
  brushAirbrushSpread.value = Math.max(5, Math.min(100, spread))
}

export const setBrushAirbrushFlow = (flow: number) => {
  brushAirbrushFlow.value = Math.max(0, Math.min(1, flow))
}

// Calligraphy Pen setters
export const setBrushCalligraphyMinStrokeWidth = (width: number) => {
  brushCalligraphyMinStrokeWidth.value = Math.max(1, Math.min(50, width))
}

export const setBrushCalligraphyMaxStrokeWidth = (width: number) => {
  brushCalligraphyMaxStrokeWidth.value = Math.max(1, Math.min(100, width))
}

export const setBrushCalligraphyAngleInfluence = (influence: number) => {
  brushCalligraphyAngleInfluence.value = Math.max(0, Math.min(1, influence))
}

export const setBrushCalligraphyPressure = (pressure: number) => {
  brushCalligraphyPressure.value = Math.max(0, Math.min(1, pressure))
}

export const setBrushCalligraphyTaper = (taper: number) => {
  brushCalligraphyTaper.value = Math.max(0, Math.min(1, taper))
}

// 应用笔刷预设
export const applyBrushPreset = (preset: BrushPreset) => {
  setBrushType(preset.type)
  setBrushColor(preset.color)
  setBrushWidth(preset.width)
  setBrushOpacity(preset.opacity)

  if (preset.marker) {
    setBrushMarkerShadowBlur(preset.marker.shadowBlur)
    setBrushMarkerShadowColor(preset.marker.shadowColor)
    setBrushMarkerFeather(preset.marker.feather)
  }

  if (preset.spray) {
    setBrushAirbrushDotSize(preset.spray.dotSize)
    setBrushAirbrushDensity(preset.spray.density)
    setBrushAirbrushSpread(preset.spray.spread)
    setBrushAirbrushFlow(preset.spray.flow)
  }

  if (preset.calligraphy) {
    setBrushCalligraphyMinStrokeWidth(preset.calligraphy.minWidth)
    setBrushCalligraphyMaxStrokeWidth(preset.calligraphy.maxWidth)
    setBrushCalligraphyAngleInfluence(preset.calligraphy.angleInfluence)
    setBrushCalligraphyPressure(preset.calligraphy.pressure)
  }
}
