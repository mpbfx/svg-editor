import type { StyleMap } from './types'

export interface StyleRule {
  selector: string
  decl: StyleMap
}

/** 从 <style> 里抽取选择器 -> 声明 */
export function extractStyleRules(doc: Document): StyleRule[] {
  const rules: StyleRule[] = []
  const styles = Array.from(doc.getElementsByTagName('style'))

  for (const s of styles) {
    const css = s.textContent ?? ''
    // 极简解析：仅支持 .class / tag / #id 的简单块
    // 使用 matchAll 避免 replace 回调里出现未使用的“整段匹配”参数
    const blockRe = /([^{}]+)\{([^}]+)\}/gu
    const matches = css.matchAll(blockRe)

    for (const m of matches) {
      const selectorRaw = (m[1] ?? '').trim()
      const body = (m[2] ?? '').trim()
      if (!selectorRaw || !body) continue

      const decl: StyleMap = {}
      for (const line of body.split(';')) {
        const [kRaw, vRaw] = line.split(':')
        const k = kRaw?.trim()
        const v = vRaw?.trim()
        if (k && v) decl[k] = v
      }

      for (const selPart of selectorRaw.split(',')) {
        const selector = selPart.trim()
        if (selector) rules.push({ selector, decl })
      }
    }
  }

  return rules
}

const PRESENTATION_ATTRS = [
  'fill',
  'stroke',
  'stroke-width',
  'opacity',
  'display',
  'visibility',
  'fill-rule',
  'stroke-linejoin',
  'stroke-linecap',
] as const

/** 计算元素的最终样式（父样式 -> 选择器样式 -> 内联 style -> 展示属性） */
export function computeNodeStyle(el: Element, parent: StyleMap, rules: StyleRule[]): StyleMap {
  const out: StyleMap = { ...parent }

  // 1) 选择器匹配（id/class/tag）
  const id = el.getAttribute('id')
  const cls = (el.getAttribute('class') ?? '')
    .split(/\s+/u)
    .map(c => c.trim())
    .filter(Boolean)

  for (const r of rules) {
    if (matchesSelector(el, id, cls, r.selector)) {
      Object.assign(out, r.decl)
    }
  }

  // 2) 内联 style
  const inline = el.getAttribute('style')
  if (inline) {
    for (const line of inline.split(';')) {
      const [kRaw, vRaw] = line.split(':')
      const k = kRaw?.trim()
      const v = vRaw?.trim()
      if (k && v) out[k] = v
    }
  }

  // 3) 展示属性直写（如 fill/stroke/stroke-width/opacity 等）
  for (const k of PRESENTATION_ATTRS) {
    const v = el.getAttribute(k)
    if (v != null) out[k] = v
  }

  // 4) 继承父元素样式，如果子元素没有设置特定属性，则使用父元素的样式
  if (!out.fill) {
    out.fill = parent.fill || 'transparent' // 默认为透明
  }
  if (!out.stroke) {
    out.stroke = parent.stroke || 'none' // 默认为无描边
  }

  return out
}

function matchesSelector(el: Element, id: string | null, cls: string[], sel: string): boolean {
  const trimmedSel = sel.trim()
  if (!trimmedSel) return false

  if (trimmedSel.startsWith('#')) {
    return id === trimmedSel.slice(1)
  }
  if (trimmedSel.startsWith('.')) {
    return cls.includes(trimmedSel.slice(1))
  }
  // 简化：标签选择器
  return el.tagName.toLowerCase() === trimmedSel.toLowerCase()
}
