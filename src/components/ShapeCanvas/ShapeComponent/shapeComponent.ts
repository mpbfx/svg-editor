// src/core/ComponentManager.ts
import Konva from 'konva'
const INHERITABLE_PROPS = ['fill', 'stroke', 'strokeWidth', 'opacity', 'text', 'fontSize'] as const
type InheritableProp = (typeof INHERITABLE_PROPS)[number]
export class ComponentManager {
  private components = new Map<string, { id: string; template: Konva.Group }>()
  // 可被继承的样式属性列表
  createComponent(group: Konva.Group, name = 'Component'): string {
    // 1. 生成唯一 componentId
    const componentId = `comp-${Date.now()}`

    // 2. 存入管理器（可选，用于全局查找）
    this.components.set(componentId, { id: componentId, template: group })

    // 3. ✅ 给 group 打上“模板”标签
    group.setAttrs({
      isComponentSource: true, // 标记为模板
      componentId, // 关联 ID
      // 注意：不要加 isInstance
    })
    // 2. ✅ 为 group 的每一个子元素生成 stableId
    group.getChildren().forEach(child => {
      if (!child.getAttr('stableId')) {
        child.setAttr('stableId', `stable-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`)
      }
    })

    // 4. 添加视觉角标（可选）
    const badge = new Konva.Text({
      text: '🔧',
      fontSize: 14,
      x: 5,
      y: 5,
      fill: '#009688',
      listening: false,
      name: 'component-badge', // 方便后续查找删除
    })
    group.add(badge)

    return componentId
  }

  isComponentSource(group: Konva.Group): boolean {
    return group.getAttr('isComponentSource') === true
  }

  getTemplate(componentId: string): Konva.Group | undefined {
    return this.components.get(componentId)?.template
  }

  createInstance(componentId: string, x: number, y: number): Konva.Group | null {
    const template = this.getTemplate(componentId)
    if (!template) return null

    // ✅ 克隆时保留 stableId
    const instance = template.clone({
      x,
      y,
      draggable: true,
      isInstance: true,
      componentId,
      // ❌ 不要清除 stableId！它是匹配的关键
      id: `instance-${componentId}-${Date.now()}`,
    })
    this.assignUniqueIdsToChildren(instance)
    // ❌ 清除模板标记
    instance.setAttr('isComponentSource', undefined)

    // ✅ 重要：为 instance 的每个子元素建立 stableId → 节点 映射
    //      用于后续同步时精准定位
    this.buildStableIdMap(instance)

    // 移除角标
    const badge = instance.findOne('.component-badge')
    if (badge) badge.destroy()

    return instance
  }
  private buildStableIdMap(group: Konva.Group) {
    const map = new Map<string, Konva.Node>()
    group.getChildren().forEach(child => {
      const stableId = child.getAttr('stableId')
      if (stableId) {
        map.set(stableId, child)
      }
    })
    // 存到 group 上，方便后续使用
    group.setAttr('stableIdMap', map)
  }
  private assignUniqueIdsToChildren(parent: Konva.Container) {
    // 生成一个实例前缀，确保同一实例的子元素共享前缀
    const instancePrefix = `inst-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`

    // 递归函数
    const walk = (node: Konva.Node, index: number) => {
      const nodeId = node.id()

      // ✅ 如果是 hit-rect，则跳过，不设置唯一 ID（保留原 id 或可选 destroy）
      if (nodeId === 'hit-rect') {
        // 可以选择：
        // 1. 保留它，但不改 id
        console.log('保留 hit-rect 节点:', node)
        return // 🔴 直接返回，不继续递归子元素（因为它通常是叶子节点）
      }

      // ✅ 如果节点有 id 且不是 hit-rect，则重命名为唯一 id
      if (nodeId) {
        node.setId(`${nodeId}_${instancePrefix}_${index}`)
        // ✅ 初始化覆盖状态
        const overrideState: Record<InheritableProp, boolean> = {
          fill: false,
          stroke: false,
          strokeWidth: false,
          opacity: false,
          text: false,
          fontSize: false,
        }
        node.setAttr('overrideStyles', overrideState)
      }

      // ✅ 递归处理子元素（非 hit-rect 才继续）
      if ('getChildren' in node) {
        node.getChildren().forEach((child, i) => {
          walk(child, i)
        })
      }
    }

    // 从 parent 的每个子元素开始遍历
    parent.getChildren().forEach((child, i) => {
      walk(child, i)
    })
  }
  private setupOverrideTracking(instance: Konva.Group) {
    // 监听所有可继承属性的变化
    const handlePropChange = (prop: InheritableProp) => (newVal: any) => {
      // 获取当前 override 状态
      const overrideState = instance.getAttr('overrideStyles') || {}

      // 标记这个属性已被手动修改（覆盖）
      overrideState[prop] = true
      instance.setAttr('overrideStyles', { ...overrideState })

      console.log(`[Override] ${instance.id()} 覆盖了属性: ${prop} = ${newVal}`)
    }

    // 绑定监听器到所有子元素
    console.log(instance)

    // instance.children.forEach(child => {
    //   INHERITABLE_PROPS.forEach(prop => {
    //     if (child.hasEventListener(prop + 'Change')) return // 避免重复绑定

    //     child.on(`${prop}Change`, handlePropChange(prop as InheritableProp))
    //   })
    // })
  }
  updateTemplate(componentId: string, updates: Partial<Konva.NodeConfig>) {
    const template = this.getTemplate(componentId)
    if (!template) return

    // ✅ 1. 更新模板自身
    template.setAttrs(updates)

    // ✅ 2. 找到所有该组件的实例
    const instances = this.layer.find<Konva.Group>(`[componentId="${componentId}"]`)

    // ✅ 3. 对每个实例，只更新“未被覆盖”的属性
    instances.forEach(instance => {
      const overrideState = instance.getAttr('overrideStyles') || {}

      // 遍历所有可继承属性
      INHERITABLE_PROPS.forEach(prop => {
        if (updates[prop] !== undefined) {
          // ✅ 只有未被覆盖的属性才更新
          if (!overrideState[prop]) {
            // 找到实例中对应的子元素（比如 fill 要应用到所有 .editable-path）
            instance.find('.editable-path, Text, Rect').forEach(child => {
              if (child.attrs[prop] !== undefined) {
                child.setAttr(prop, updates[prop])
              }
            })
          }
        }
      })
    })

    this.layer.batchDraw()
  }
}

export const componentManager = new ComponentManager()
