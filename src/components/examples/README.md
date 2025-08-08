# 状态管理示例组件

## 📁 **文件夹说明**

这个文件夹包含了基于 `@/store` 状态管理规范的示例组件，用于演示如何在Omi项目中使用全局响应式信号。

## 🎯 **示例组件列表**

### 1. **StatusBar.tsx** - 状态栏组件示例

- **功能**：展示如何使用store中的缩放控制功能
- **特点**：直接使用computed signal的.value进行渲染
- **用途**：演示在UI组件中如何访问和操作全局状态

### 2. **ZoomEffect.tsx** - 副作用处理示例

- **功能**：展示如何使用effect处理状态变化
- **特点**：监听zoomLevel变化并自动保存到localStorage
- **用途**：演示如何处理状态变化的副作用

## 🚀 **使用方法**

```typescript
// 导入示例组件
import { StatusBar } from '@/components/examples/StatusBar'
import { ZoomEffect } from '@/components/examples/ZoomEffect'

// 在应用中使用
export function App() {
  return (
    <div>
      <StatusBar />
      <ZoomEffect />
    </div>
  )
}
```

## 📚 **学习要点**

1. **状态访问**：通过 `.value` 访问signal的值
2. **响应式渲染**：Omi自动追踪.value的访问并更新UI
3. **副作用处理**：使用effect监听状态变化
4. **类型安全**：TypeScript提供完整的类型支持

## ⚠️ **注意事项**

- 这些是**示例文件**，仅供学习和参考
- 实际开发中请根据业务需求创建自己的组件
- 示例中的副作用处理需要在实际组件中正确清理

## 🔗 **相关文档**

- [状态管理规范](../store/README.md)
- [Omi Signal文档](https://omi.cdn-go.cn/docs/zh-cn/signal)
