/* eslint-disable @typescript-eslint/no-explicit-any */
import Konva from 'konva'

import { ShapeObject, TransformerState } from '../types'

export class TransformerManager {
  private transformer: Konva.Transformer | null = null
  private transformerState: TransformerState = {
    isActive: false,
    selectedNodes: [],
    transformMode: 'move',
    enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
    keepRatio: false,
  }
  private listeners: Array<() => void> = []

  // 添加状态变化监听器
  addListener(listener: () => void) {
    this.listeners.push(listener)
  }

  // 移除监听器
  removeListener(listener: () => void) {
    const index = this.listeners.indexOf(listener)
    if (index > -1) {
      this.listeners.splice(index, 1)
    }
  }

  // 通知所有监听器
  private notifyListeners() {
    this.listeners.forEach(listener => listener())
  }

  // 创建Transformer实例
  createTransformer(layer: Konva.Layer): Konva.Transformer {
    if (this.transformer) {
      return this.transformer
    }

    this.transformer = new Konva.Transformer({
      boundBoxFunc: (oldBox: any, newBox: any) => {
        // 限制最小尺寸
        const minSize = 5
        if (newBox.width < minSize || newBox.height < minSize) {
          return oldBox
        }
        return newBox
      },
      enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
      rotateEnabled: true,
      resizeEnabled: true,
      keepRatio: false,
      // 添加旋转锚点
      rotationSnaps: [0, 45, 90, 135, 180, 225, 270, 315],
      // 为路径图形添加特殊处理
      shouldOverdrawWholeArea: true,
      onTransform: this.handleTransform.bind(this),
      onTransformEnd: this.handleTransformEnd.bind(this),
    })

    layer.add(this.transformer)
    return this.transformer
  }

  // 附加Transformer到节点
  attachTransformer(node: Konva.Node) {
    if (this.transformer) {
      this.transformer.nodes([node])
      this.transformer.getLayer()?.batchDraw()
      this.transformerState = {
        ...this.transformerState,
        isActive: true,
        selectedNodes: [node],
      }
      this.notifyListeners()
    }
  }

  // 附加Transformer到多个节点
  attachTransformerToMultiple(nodes: Konva.Node[]) {
    if (this.transformer) {
      this.transformer.nodes(nodes)
      this.transformer.getLayer()?.batchDraw()
      this.transformerState = {
        ...this.transformerState,
        isActive: true,
        selectedNodes: nodes,
      }
      this.notifyListeners()
    }
  }

  // 分离Transformer
  detachTransformer() {
    if (this.transformer) {
      this.transformer.nodes([])
      this.transformer.getLayer()?.batchDraw()
      this.transformerState = {
        ...this.transformerState,
        isActive: false,
        selectedNodes: [],
      }
      this.notifyListeners()
    }
  }

  // 更新Transformer
  updateTransformer(nodes: Konva.Node[]) {
    if (this.transformer) {
      this.transformer.nodes(nodes)
      this.transformer.getLayer()?.batchDraw()
      this.transformerState = {
        ...this.transformerState,
        selectedNodes: nodes,
        isActive: nodes.length > 0,
      }
      this.notifyListeners()
    }
  }

  // 设置变换模式
  setTransformMode(mode: 'resize' | 'rotate' | 'move') {
    this.transformerState = {
      ...this.transformerState,
      transformMode: mode,
    }
    this.notifyListeners()
  }

  // 处理变换事件
  private handleTransform(e: any) {
    const node = e.target
    const scaleX = node.scaleX()
    const scaleY = node.scaleY()

    // 对于路径图形，保持原始比例
    if (node.className === 'Path') {
      // Path 图形使用 scaleX 和 scaleY 进行缩放，不需要重置
      console.log('🔄 路径图形变换:', {
        scaleX: scaleX.toFixed(3),
        scaleY: scaleY.toFixed(3),
        rotation: node.rotation().toFixed(1) + '°',
      })
    } else {
      // 重置缩放，更新尺寸
      node.scaleX(1)
      node.scaleY(1)

      // 更新图形数据
      if (node.attrs.shapeData) {
        const shapeData: ShapeObject = node.attrs.shapeData
        const updatedShape = {
          ...shapeData,
          width: (shapeData.width || 0) * scaleX,
          height: (shapeData.height || 0) * scaleY,
          rotation: node.rotation(),
          x: node.x(),
          y: node.y(),
        }

        // 触发更新回调
        if (node.attrs.onUpdate) {
          node.attrs.onUpdate(updatedShape)
        }
      }
    }
  }

  // 处理变换结束事件
  private handleTransformEnd(e: any) {
    const node = e.target
    console.log('✅ 变换完成:', {
      id: node.id(),
      x: node.x().toFixed(1),
      y: node.y().toFixed(1),
      scaleX: node.scaleX().toFixed(3),
      scaleY: node.scaleY().toFixed(3),
      rotation: node.rotation().toFixed(1) + '°',
    })
  }

  // 获取Transformer配置
  getTransformerConfig() {
    return {
      boundBoxFunc: (oldBox: any, newBox: any) => {
        const minSize = 5
        if (newBox.width < minSize || newBox.height < minSize) {
          return oldBox
        }
        return newBox
      },
      enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
      rotateEnabled: true,
      resizeEnabled: true,
      keepRatio: false,
    }
  }

  // 获取状态
  getState() {
    return {
      transformer: this.transformer,
      transformerState: this.transformerState,
      isActive: this.transformerState.isActive,
      selectedNodes: this.transformerState.selectedNodes,
      transformMode: this.transformerState.transformMode,
    }
  }

  // 销毁Transformer
  destroy() {
    if (this.transformer) {
      this.transformer.destroy()
      this.transformer = null
    }
  }
}

// 创建全局实例
export const transformerManager = new TransformerManager()
