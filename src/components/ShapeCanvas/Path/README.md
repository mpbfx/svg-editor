# 🖌️ Path 图形模块文档

> 基于 Konva.js 的交互式 SVG Path 图形创建与编辑模块  
> 支持拖拽绘制、自由变换、属性读写与实时更新

---

## 🌟 模块简介

本模块封装了 SVG `Path` 图形的完整生命周期管理，包括：

- ✅ 支持传入不同的Data属性创建不同的图形
- ✅ 交互式拖拽创建（带预览缩放）,点击选中与取消选中,拖拽、旋转、缩放变换
- ✅ 获取当前选中图形的完整数据
- ✅ 动态更新图形属性（位置、大小、颜色、路径等）

---

## 🧩 核心功能

| 功能                   | 说明                               |
| ---------------------- | ---------------------------------- |
| `startDrawing()`       | 启动绘制模式，拖拽生成 Path 图形   |
| `getSelectedData()`    | 获取当前选中图形的完整数据         |
| `updateSelectedData()` | 更新选中图形的属性（支持部分字段） |

---

## 🔧 使用方法

### 1. 初始化模块

在组件挂载或 Konva 实例创建后调用：

```ts
import { Path } from './components/Path'

// 传入 Konva 实例
Path.setup(layer, transformer, stage)

### 2. Path 图形方法
const triangleShape = {
  id: 'triangle',
  type: 'path',
  attrs: {
    d: 'M30 0 L60 52 L0 52 Z', // 三角形路径
    fill: 'lightblue',
    stroke: 'blue',
    strokeWidth: 2
  }
}

// 创建图形
Path.startDrawing(triangleShape)
// 获取选中的图形数据
Path.getSelectedData()
// 更新选中的图形数据
Path.updateSelectedData({
  x: 150,
  y: 100,
  width: 120,      // 实际宽度（自动计算 scaleX）
  height: 104,     // 实际高度（自动计算 scaleY）
  fill: '#ff6b6b',
  stroke: '#333',
  strokeWidth: 3,
  rotation: 45,
  opacity: 0.9,
  data: 'M0 0 L80 0 L40 60 Z' // 可动态修改形状
})
```
