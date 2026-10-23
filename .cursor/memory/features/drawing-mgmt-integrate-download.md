---
title: 图纸管理集成下载反查发放借阅
slug: drawing-mgmt-integrate-download
status: delivered
domain: master-data
when: 改图纸管理列表操作列、详情 Tab、反查/发放/借阅菜单或下载
keywords:
  - 图纸管理
  - drawing
  - 反查
  - 发放
  - 借阅
  - download
  - 叠列
  - 图号
standard: 仅保留图纸管理菜单；行操作详情直出、其余进更多；发放/借阅记录在详情 Tab；名称/图号叠列
---

# 图纸管理集成下载反查发放借阅

## 目标

图纸管理一站完成下载、反查、发放、借阅；去掉侧栏三个独立菜单。

## 何时读 / 禁止另起

- 何时读：用户要加下载、收拢反查/发放/借阅、改操作列「更多」、详情要发放/借阅记录。
- 禁止：再挂独立图纸反查/发放/借阅菜单页；行操作绕过 uni-action 自写第二套更多。

## 标准入口

| 层 | 标准 |
|----|------|
| 菜单 | `master-data` manifest 工艺下仅 `process/drawings`（7 项扁平）；**快研发**「设计数据」= 图纸 + EBOM + ECN，「工艺数据」= 不良/工序/路线/产品工艺/SOP（**不得**重复图纸/BOM，不得反查/发放/借阅或 `drawings-hub`）；peer 刷新见 `menu_service._MENU_PEER_SYNC_AFTER_SOURCE` |
| 列表 | `pages/process/drawings/index.tsx`（**通用**）；无顶栏提示、无 catalog/研发生产分段，仅「现行有效版/全部修订版」；行操作直出详情 + 自管「更多」；定制走 `funide-oa/.../drawings` 副本 |
| 集成面板 | `DrawingIntegratedPanels.tsx`（反查 Modal、按图发放/借阅、详情记录 Tabs） |
| 列表筛选 | 发放/借阅 API `drawingUuid` |

## 关键文件

| 角色 | 路径 |
|------|------|
| 列表页 | `riveredge-frontend/src/apps/master-data/pages/process/drawings/index.tsx` |
| 集成 UI | `.../drawings/DrawingIntegratedPanels.tsx` |
| 菜单 | FE/BE `apps/master-data/manifest.json` / `apps/master_data/manifest.json` |
| 筛选 | `drawing_distribution_service` / `drawing_loan_service` list `drawing_uuid` |

## 踩坑

- 跨模块动作（反查/发放/借阅）行按钮用 `rowActionKind('skip')`，门控走各自 `useResourcePermissions`。
- 下载须 `fetchCoreFileBytesByUuid`，禁止裸 `/download` 链接。
- 旧路由 `drawing-where-used` 等重定向到 `drawings`；权限码仍保留供按钮鉴权。

## 关联

- `principles/reuse-existing-patterns.md`
- master-data-detail-drawer / unitable-list
