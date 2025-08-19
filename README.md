#Feat:改进CanvasShapes中的Path类方法；暴露了矢量图形的数据：在选择画布上某一矢量图形后，右侧侧边栏会显示其属性数据，且能在右侧侧边栏上对该图形进行修改
# svg-editor

### 安装依赖

```bash
pnpm install
```

### 启动开发服务器

```bash
pnpm dev
```

### 构建项目

```bash
pnpm build
```

### 代码质量检查

在提交代码前，请运行以下命令确保代码质量：

```bash

# 自动修复代码格式
pnpm format

# 自动修复ESLint问题
pnpm lint:fix

# 构建项目
pnpm build
```

## 性能监控

项目集成了轻量级性能监控，可通过环境变量控制：

```bash
# .env.local 文件中配置
VITE_USE_SENTRY=true|false  # 是否启用性能监控
VITE_SENTRY_DSN=你的DSN     # Sentry项目DSN
VITE_SENTRY_TRACES=0.1      # 采样率（0.1=10%）
VITE_ENV=dev|prod          # 环境标识
VITE_APP_VERSION=1.0.0     # 应用版本
```

监控覆盖以下关键路径：
- 算法热区：布尔运算、路径处理与验证
- 交互：绘制操作、工具切换
- 状态：撤销/重做操作

数据可在 Sentry 性能面板查看 P95 趋势与慢样本详情。

参考[约定式提交规范](https://www.conventionalcommits.org/zh-hans/v1.0.0/#%E7%BA%A6%E5%AE%9A%E5%BC%8F%E6%8F%90%E4%BA%A4%E8%A7%84%E8%8C%83)：

- `feat` 新功能
- `fix` 修复 bug
- `docs` 文档修改
- `style` 样式修改
- `refactor` 重构
- `test` 增加测试
- `chore` 构建过程或辅助工具的变动
