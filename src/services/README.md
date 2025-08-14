# Services 服务目录

此目录包含通用服务和横切关注点的实现。

## 建议的组织结构

```
services/
├── EventBus.ts         # 全局事件总线
├── KeyboardService.ts  # 键盘快捷键服务
├── FileService.ts      # 文件操作服务
├── ClipboardService.ts # 剪贴板服务
└── StorageService.ts   # 本地存储服务
```

## 导入示例

```typescript
import EventBus from '@/services/EventBus'
import KeyboardService from '@/services/KeyboardService'
```
