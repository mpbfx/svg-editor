# 页面功能使用指南

## 概述

基于现有的历史记录系统，成功实现了多页面画布功能。每个页面都拥有独立的画布状态和历史记录，支持页面间的自由切换。

## 功能特性

### 🌟 核心功能

- **多页面管理**：支持创建、删除、重命名页面
- **独立状态**：每个页面独立存储画布状态、选中元素、图层、历史记录、布尔运算结果
- **无缝切换**：页面间切换时自动保存当前状态并恢复目标页面状态
- **持久化存储**：所有页面数据自动保存到本地存储
- **自动保存**：画布状态变化时自动保存到当前页面（500ms防抖）

### 🎨 UI组件

- **页面下拉选择器**：显示当前页面，展开查看所有页面
- **页面信息显示**：每个页面显示元素数量和历史记录数量
- **创建新页面按钮**：一键创建新的空白页面
- **页面操作**：支持重命名和删除页面（至少保留1个页面）

## 技术架构

### 📁 核心文件

#### 1. 页面状态管理 (`src/store/pageState.ts`)

```typescript
// 页面数据结构
interface PageData {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  currentSnapshot: {
    elements: ElementData[]
    selectedElementIds: string[]
    layers: LayerData[]
    booleanResults: BooleanResultSnapshot[]
  }
  historyItems: HistoryItem[]
  currentHistoryIndex: number
}

// 主要API
export const createPage = (name?: string): PageData
export const deletePage = (pageId: string): boolean
export const renamePage = (pageId: string, newName: string): boolean
```

#### 2. 页面管理器 (`src/store/pageManager.ts`)

```typescript
// 页面切换的主要API
export const switchToPage = (pageId: string): boolean
export const autoSaveCurrentPage = ()
export const initializePageManager = async ()
```

#### 3. 历史记录状态重构 (`src/store/historyState.ts`)

- 将历史记录从全局状态改为从当前页面获取
- 保持向后兼容，所有现有API不变
- 修改 `addHistoryItem`、`undo`、`redo`、`jumpToHistory` 等函数

#### 4. 页面选择器组件 (`src/components/panels/PageSelector/PageSelector.tsx`)

- 下拉式页面选择器
- 支持页面创建、重命名、删除
- 显示页面统计信息

#### 5. 自动保存系统 (`src/store/autoSave.ts`)

- 监听画布状态变化
- 500ms防抖自动保存
- 避免在undo/redo时触发

### 🔗 集成方式

历史记录面板 (`src/components/panels/HistoryPanel/HistoryPanel.tsx`) 中集成：

```tsx
// 1. 导入页面选择器
import '@/components/panels/PageSelector/PageSelector'

// 2. 在面板中添加页面选择器
{
  this.state.isPanelOpen && (
    <div class="page-section">
      <div class="page-section-title">页面管理</div>
      <page-selector></page-selector>
    </div>
  )
}
```

## 使用方法

### 创建新页面

1. 点击历史记录面板展开
2. 在页面管理区域点击"+ 新页面"按钮
3. 系统自动创建新页面并切换到该页面

### 切换页面

1. 点击页面下拉选择器
2. 从列表中选择目标页面
3. 系统自动保存当前页面状态并切换

### 重命名页面

1. 在页面下拉列表中点击页面名称后的编辑图标 ✎
2. 输入新的页面名称
3. 按 Enter 确认或点击其他区域完成

### 删除页面

1. 在页面下拉列表中点击页面名称后的删除图标 🗑
2. 确认删除操作
3. 系统会切换到剩余的第一个页面

## 数据持久化

### 存储结构

```typescript
{
  pages: PageData[],           // 所有页面数据
  currentPageId: string,       // 当前激活页面ID
  timestamp: number            // 保存时间戳
}
```

### 存储位置

- **localStorage key**: `svg-editor-pages`
- **存储引擎**: localforage (IndexedDB/WebSQL/localStorage)
- **自动保存**: 页面数据变化时自动保存

## 兼容性

### 向后兼容

- 所有现有的历史记录API保持不变
- 自动将现有数据迁移到页面系统
- 无需修改现有业务代码

### 数据迁移

系统启动时自动处理：

1. 如果没有页面数据，创建默认页面
2. 如果有旧的历史记录数据，会保持兼容
3. 新的页面系统与旧系统并行工作

## 事件系统

### 页面切换事件

```typescript
// 页面切换完成事件
document.addEventListener('page-switched', event => {
  const { pageId, pageName } = event.detail
  console.log(`切换到页面: ${pageName} (${pageId})`)
})
```

## 性能优化

### 防抖保存

- 自动保存采用500ms防抖，避免频繁IO操作
- undo/redo操作时不触发自动保存

### 状态复制

- 所有状态数据进行深拷贝，避免引用污染
- 页面切换时进行增量更新布尔运算结果

### 内存管理

- 合理控制页面数量和历史记录数量
- 使用localforage进行异步持久化

## 开发注意事项

1. **状态同步**：页面切换时需要同步更新所有相关状态
2. **事件处理**：避免在自动保存时触发无限循环
3. **错误处理**：页面数据损坏时的降级处理
4. **类型安全**：所有页面相关的数据都有完整的TypeScript类型定义

这个页面功能的实现完全基于现有的历史记录系统架构，充分复用了 `applySnapshot` 和快照记录机制，确保了系统的稳定性和一致性。
