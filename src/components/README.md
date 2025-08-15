# Components 组件目录

此目录用于存放所有的 Omi UI 组件。

## 建议的组织结构

```
components/
├── examples/        # 示例组件（仅供学习参考）
├── layout/          # 布局组件
├── toolbar/         # 工具栏组件
├── panels/          # 面板组件
├── canvas/          # 画布相关UI组件
├── modals/          # 模态框组件
└── common/          # 通用组件
```

## 📁 **文件夹说明**

### **examples/** - 示例组件

- 包含状态管理规范的示例组件
- 仅供学习和参考，不影响实际开发
- 详细说明请查看 [examples/README.md](./examples/README.md)

### **其他文件夹** - 业务组件

- 存放实际的业务组件
- 按功能模块组织

## 导入示例

```typescript
// 导入业务组件
import ToolBar from '@/components/toolbar/ToolBar'
import Button from '@/components/common/Button'

// 导入示例组件（仅用于学习）
import { StatusBar } from '@/components/examples/StatusBar'
```
