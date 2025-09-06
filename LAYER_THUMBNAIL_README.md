# 图层缩略图功能实现指南

## 功能概述

本项目已经实现了右侧属性栏中图层部分显示绘画图形预览缩略图的功能，支持以下图形类型：

- ✅ 矩形 (Rectangle)
- ✅ 圆形 (Circle) 
- ✅ 椭圆 (Ellipse)
- ✅ 路径 (Path) - 包括钢笔工具绘制的图形
- ✅ 直线 (Line)
- ✅ 文本 (Text)
- ✅ 图片 (Image)

## 核心实现

### 1. 缩略图生成函数

在 `Canvas.tsx` 中的 `generateNodeThumbnail` 函数负责为每个Konva节点生成32x32像素的Base64缩略图：

```typescript
const generateNodeThumbnail = (node: Konva.Node): string | null => {
  try {
    // 1. 克隆节点避免修改原始节点
    const clone = node.clone()
    
    // 2. 创建临时舞台用于渲染
    const tempStage = new Konva.Stage({
      container: document.createElement('div'),
      width: 32,
      height: 32,
    })
    const tempLayer = new Konva.Layer()
    tempStage.add(tempLayer)
    
    // 3. 根据节点类型调整尺寸和位置
    // - Circle: 确保半径不超过缩略图尺寸
    // - Rect/Ellipse: 等比缩放适配
    // - Path: 特殊处理钢笔绘制的路径
    // - Line: 处理线条的边界框
    // - Text: 调整字体大小
    
    // 4. 渲染并生成Base64图片
    tempLayer.add(clone)
    tempLayer.draw()
    const base64Image = tempStage.toDataURL()
    
    // 5. 清理临时资源
    tempStage.destroy()
    return base64Image
  } catch (error) {
    console.error('生成节点缩略图失败:', error)
    return null
  }
}
```

### 2. 图层面板缩略图显示

在 `LayerPanel.tsx` 中实现了缩略图的渲染逻辑：

```tsx
// 渲染图层缩略图
renderLayerThumbnail(layer: Konva.Layer): any {
  const shapes = this.getLayerShapes(layer)
  
  if (shapes.length > 0) {
    const thumbnail = this.generateLayerThumbnail(shapes)
    if (thumbnail) {
      return (
        <div class="layer-thumbnail-container" data-shape-type={this.getShapeType(shapes[0])}>
          <img src={thumbnail} alt="图层预览" class="layer-thumbnail" />
        </div>
      )
    }
  }
  
  // 回退到默认图标
  return this.getDefaultIcon(shapeType)
}
```

### 3. CSS样式

缩略图容器的样式设计：

```css
.layer-thumbnail-container {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  border: 1px solid #e5e7eb;
  background-color: #f9fafb;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}

.layer-thumbnail {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: 5px;
}
```

## 特殊处理

### 钢笔工具(Path)图形

对于钢笔工具绘制的复杂路径，使用以下策略：

1. 获取路径的客户端边界矩形
2. 计算适合32x32容器的缩放比例 
3. 调整位置使图形居中
4. 添加边距避免图形贴边

```typescript
} else if (nodeType === 'Path') {
  const path = clone as Konva.Path
  const clientRect = path.getClientRect()
  
  if (clientRect.width > 0 && clientRect.height > 0) {
    const scaleRatio = Math.min(
      targetWidth / clientRect.width, 
      targetHeight / clientRect.height
    ) * 0.9 // 留出边距
    
    // 调整位置到中心
    const centerX = (targetWidth - clientRect.width * scaleRatio) / 2
    const centerY = (targetHeight - clientRect.height * scaleRatio) / 2
    
    clone.setAttrs({
      x: centerX - clientRect.x * scaleRatio,
      y: centerY - clientRect.y * scaleRatio,
      scaleX: scaleRatio,
      scaleY: scaleRatio
    })
  }
}
```

### 图形类型识别

系统会根据Konva节点的类名自动识别图形类型，并为不同类型显示相应的图标颜色：

- 矩形: 蓝色 (#3b82f6)
- 圆形: 绿色 (#10b981) 
- 路径: 紫色 (#8b5cf6)
- 文本: 橙色 (#f59e0b)
- 直线: 红色 (#ef4444)

## 性能优化

1. **延迟生成**: 缩略图仅在图层面板可见时生成
2. **资源清理**: 临时舞台和图层使用后立即销毁
3. **错误处理**: 生成失败时回退到默认图标
4. **缓存机制**: 图形未改变时复用现有缩略图(在image属性中)

## 测试

项目包含了一个独立的测试页面 `test-thumbnail.html`，可以验证缩略图生成功能：

1. 启动HTTP服务器: `python -m http.server 8001`
2. 访问: `http://localhost:8001/test-thumbnail.html`
3. 测试各种图形的缩略图生成

## 使用方法

1. 在画布上绘制任意图形（矩形、圆形、使用钢笔工具等）
2. 打开右侧属性栏，切换到"图层"面板 
3. 每个图层都会显示相应的图形预览缩略图
4. 点击图层可选中对应的图形

## 故障排除

### 缩略图显示空白
- 检查图形是否有有效的尺寸
- 确认图形填充色不是透明的
- 查看浏览器控制台是否有错误信息

### 钢笔路径缩略图不正确
- 确认路径数据(d属性)是有效的SVG路径
- 检查路径是否有边界框
- 验证路径是否可见(stroke或fill不为空)

### 性能问题
- 考虑限制同时生成的缩略图数量
- 对于复杂图形可以降低缩略图分辨率
- 启用图形简化选项

## 扩展功能

未来可以考虑的增强功能：

1. **动态缩略图**: 图形修改时实时更新缩略图
2. **高清模式**: 支持更高分辨率的缩略图
3. **批量操作**: 支持批量重新生成缩略图
4. **缩略图缓存**: 改进的缓存策略减少重复计算
5. **自定义图标**: 允许为特定图形类型设置自定义图标 