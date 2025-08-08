# Stores 全局状态管理

此目录包含项目的全局状态管理系统，所有组件都应通过 `useStore()` 访问统一的状态结构。

## 核心文件

### shapeStore.ts
全局状态管理的核心文件，定义了统一的状态结构和操作方法。

## 使用方法

### 1. 在组件中使用状态

```typescript
import { useStore } from '../stores/shapeStore';

// 在组件中
const store = useStore();

// 访问状态
console.log(store.shapes);     // 所有形状
console.log(store.selectedId); // 当前选中的形状ID
console.log(store.tool);       // 当前工具

// 操作状态
store.setTool('rect');         // 设置工具
store.addShape(newShape);      // 添加形状
store.selectShape(shapeId);    // 选择形状
```

### 2. 订阅状态变化

```typescript
import { useStore } from '../stores/shapeStore';

const store = useStore();

// 订阅状态变化
const unsubscribe = store.subscribe((state) => {
  console.log('状态更新:', state);
  // 更新组件状态
  this.setState({ shapes: state.shapes });
});

// 记得在组件卸载时取消订阅
unsubscribe();
```

### 3. 形状数据结构

```typescript
interface Shape {
  id: string;
  type: 'rect' | 'circle' | 'line' | 'path';
  attrs: {
    x: number;
    y: number;
    width?: number;     // 矩形宽度
    height?: number;    // 矩形高度
    radius?: number;    // 圆形半径
    points?: number[];  // 折线点坐标
    d?: string;         // path 路径
    [key: string]: any; // 其他属性
  };
}
```

### 4. 可用的操作方法

- `setTool(tool)` - 设置当前工具
- `addShape(shape)` - 添加新形状
- `updateShape(id, newAttrs)` - 更新形状属性
- `deleteShape(id)` - 删除形状
- `selectShape(id)` - 选择形状
- `undo()` - 撤销操作
- `redo()` - 重做操作
- `clearShapes()` - 清空所有形状
- `getSelectedShape()` - 获取当前选中的形状
- `generateId()` - 生成唯一ID

## 注意事项

1. **统一使用**: 所有组件都应使用 `useStore()` 访问状态，避免创建独立的状态管理
2. **状态同步**: 工具栏状态已与全局状态系统集成，会自动同步
3. **历史记录**: 系统自动管理撤销/重做历史，限制为50条记录
4. **性能优化**: 状态变化时只通知订阅的组件，避免不必要的重渲染

## 扩展指南

如需添加新的状态或操作方法，请在 `shapeStore.ts` 中：

1. 更新 `StoreState` 接口
2. 在 `ShapeStore` 类中添加相应方法
3. 在 `useStore()` 返回对象中暴露新方法
4. 更新此文档说明新功能的使用方法