# Styles 样式目录

此目录包含全局样式和主题相关的CSS文件。

## 建议的组织结构

```
styles/
├── index.css        # 样式入口文件
├── variables.css    # CSS变量定义
├── components.css   # 组件样式
├── reset.css        # 样式重置
└── themes/          # 主题样式
    ├── light.css    # 浅色主题
    └── dark.css     # 深色主题
```

## 样式架构

```css
/* CSS变量示例 */
:root {
  --primary-color: #007bff;
  --background-color: #ffffff;
  --text-color: #333333;
}

[data-theme='dark'] {
  --background-color: #1a1a1a;
  --text-color: #ffffff;
}
```

## 导入示例

```typescript
import '@/styles/index.css'
```
