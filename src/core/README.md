# Core 核心业务逻辑目录

此目录包含所有框架无关的核心业务逻辑。

## 建议的组织结构

```
core/
├── canvas/          # 画布核心逻辑（Konva.js封装）
├── shapes/          # 图形相关逻辑
├── tools/           # 工具逻辑
├── history/         # 历史记录系统（撤销/重做）
├── export/          # 导入导出功能
└── algorithms/      # 算法模块（布尔运算等）
```

## 导入示例

```typescript
import CanvasService from '@/core/canvas/CanvasService'
import HistoryManager from '@/core/history/HistoryManager'
```
