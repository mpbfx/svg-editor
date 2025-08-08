# Store 状态管理目录

此目录包含所有的应用状态管理逻辑，基于 Omi Store。

## 建议的组织结构

```
store/
├── index.ts         # Store入口文件
├── uiStore.ts       # UI状态管理（当前工具、面板显示等）
├── canvasStore.ts   # 画布状态管理（缩放、平移、网格等）
├── shapesStore.ts   # 图形数据管理
├── historyStore.ts  # 历史记录状态
├── toolsStore.ts    # 工具状态管理
└── settingsStore.ts # 设置状态管理
```

## 导入示例

```typescript
import { uiStore } from '@/store/uiStore'
import { canvasStore } from '@/store/canvasStore'
```
