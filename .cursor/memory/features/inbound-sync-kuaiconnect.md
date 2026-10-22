---
title: 入站同步迁入快连接（kuaiconnect）
slug: inbound-sync-kuaiconnect
status: delivered
domain: sync-push
when: 改 sync-from-source / sync-binding / 外部同步调度 / 无快连接时列表仍应可开
keywords:
  - inbound_sync
  - inbound_sync_gate
  - sync-from-source
  - isKuaiconnectReady
  - useToolbarSyncPushFlags
  - kuaiconnect
  - ExternalSyncScheduler
standard: 真源 pro `apps.kuaiconnect.services.inbound_sync`；宿主 API 经 `inbound_sync_gate`；FE 同步 Tab 跟 `isKuaiconnectReady`
---

# 入站同步迁入快连接（kuaiconnect）

## 目标

外部入站同步（sync-from-source / sync-binding / 定时同步）只在快连接启用且 ORM 就绪时加载；未装/未启用专业包时宿主路由与推送仍可启动，同步 Tab 隐藏。

## 何时读 / 禁止另起

- 何时读：新增单据/主数据同步服务、改绑定源、改工具栏同步显隐、无 pro 环境排障
- 禁止：在宿主 API 顶层硬 `import` sync 服务类；无快连接仍展示同步 Tab（外推见 `document-push-kuaiconnect.md`，已同迁 kuaiconnect）

## 标准入口

| 层 | 标准 |
|----|------|
| 真源 | pro（及宿主镜像）`apps.kuaiconnect.services.inbound_sync.*` |
| 宿主门禁 | `apps.common.inbound_sync_gate.inbound_sync_service` / `require_pro_orm("kuaiconnect")` |
| 宿主再导出 | `master_data` / `kuaizhizao` 下 `*_sync_service.py` 薄 shim（勿写业务） |
| Schema | 仍在宿主 `apps.*.schemas.*_sync`（FastAPI 路由 import） |
| 调度 | `scheduled_job_handlers._external_master_data_sync` → `pro_orm_ready` 后跑 `ExternalSyncSchedulerService` |
| FE 同步显隐 | `useToolbarSyncPushFlags`：`sync` 权限 ∧ `isKuaiconnectReady`；推送见 `document-push-kuaiconnect`（同门禁） |
| 关联编排 | `sync_association_service` 前置同步经 `inbound_sync_gate` 懒加载；`cell_str` / 码查找留在宿主 |

## 关键文件

| 角色 | 路径 |
|------|------|
| 门禁 | `riveredge-backend/src/apps/common/inbound_sync_gate.py` |
| 真源包 | `kuaigeyun-pro/backend/apps/kuaiconnect/services/inbound_sync/` |
| 宿主镜像 | `riveredge-backend/src/apps/kuaiconnect/services/inbound_sync/` |
| FE flags | `riveredge-frontend/src/hooks/useToolbarSyncPushFlags.ts` |
| 就绪判定 | `riveredge-frontend/src/utils/kuaiconnectAccess.ts` |

## 扩展点

1. 新同步实体：在 pro `inbound_sync` 加服务 → 宿主 shim → API 用 `inbound_sync_service(leaf, ClassName)` → FE 走既有 Hub
2. 不要在 `sync_association_service` 顶层 import sync 服务（会拖垮无快连接的推送码解析）

## 踩坑

- 宿主曾有完整 sync 实现；迁仓后若 API 仍顶层 import shim，无 compose 时 ImportError 或循环依赖
- `pro_app_available` ≠ ORM 就绪；列表增强用 `pro_orm_ready`，写路径用 `require_pro_orm`
- 出站 DocumentPush 已另迁 `document_push` 包；Hub 同步/推送 Tab 均跟 `isKuaiconnectReady`
