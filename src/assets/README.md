# Assets 静态资源目录

此目录包含项目使用的静态资源文件。

## 建议的组织结构

```
assets/
├── icons/           # 图标文件
│   ├── tools/       # 工具图标
│   └── ui/          # UI图标
├── images/          # 图片资源
└── fonts/           # 字体文件
```

## 文件格式建议

- **图标**: SVG格式（可缩放、体积小）
- **图片**: WebP/PNG格式
- **字体**: WOFF2格式（现代浏览器支持）

## 命名规范

- 使用小写字母和连字符
- 见名知意的描述性命名
- 例如：`select-tool.svg`、`color-picker-icon.svg`

## 导入示例

```typescript
import selectToolIcon from '@/assets/icons/tools/select-tool.svg'
import logoImage from '@/assets/images/logo.png'
```
