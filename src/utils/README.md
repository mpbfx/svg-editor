# Utils 工具函数目录

此目录包含项目中使用的工具函数和常量定义。

## 建议的组织结构

```
utils/
├── index.ts         # 工具函数入口
├── dom.ts           # DOM操作工具
├── math.ts          # 数学计算工具
├── color.ts         # 颜色处理工具
├── file.ts          # 文件处理工具
├── validation.ts    # 验证工具
└── constants.ts     # 常量定义
```

## 导入示例

```typescript
import { clamp, distance } from '@/utils/math'
import { rgbToHex } from '@/utils/color'
```
