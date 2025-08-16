# Config 配置目录

此目录包含应用的各种配置文件。

## 建议的组织结构

```
config/
├── index.ts         # 配置入口
├── defaults.ts      # 默认配置
├── tools.ts         # 工具配置
├── shortcuts.ts     # 快捷键配置
└── themes.ts        # 主题配置
```

## 导入示例

```typescript
import { DEFAULT_CANVAS_SIZE } from '@/config/defaults'
import { TOOL_SHORTCUTS } from '@/config/shortcuts'
```
