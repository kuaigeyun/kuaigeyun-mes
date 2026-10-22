---
title: 外推 DocumentPush 迁入快连接（kuaiconnect）
slug: document-push-kuaiconnect
status: delivered
domain: sync-push
when: 改外推 API / silent / connector push 服务 / 无快连接时推送 Tab 显隐
keywords:
  - document_push
  - document_push_gate
  - DocumentPushService
  - isKuaiconnectReady
  - pushEnabled
  - kuaiconnect
standard: 真源 pro `apps.kuaiconnect.services.document_push`；宿主经 `document_push_gate`；FE 推送 Tab 跟 `isKuaiconnectReady`
---

# 外推 DocumentPush 迁入快连接（kuaiconnect）

## 目标

外部系统外推（金蝶/OA/飞书等）只在快连接启用且 ORM 就绪时加载；未装/未启用时推送 Tab 隐藏，无感外推静默跳过，系统内下推 `document_push_pull` 仍留宿主。

## 何时读 / 禁止另起

- 何时读：新增 connector push、改 DocumentPushService profiles、改 Hub 推送显隐、无 pro 环境排障
- 禁止：在宿主 API/定时任务顶层硬 `import` push 服务类；把 `document_push_pull`（系统内下推）迁进 kuaiconnect；无快连接仍展示推送 Tab

## 标准入口

| 层 | 标准 |
|----|------|
| 真源 | pro（及宿主镜像）`apps.kuaiconnect.services.document_push.*` |
| 宿主门禁 | `apps.common.document_push_gate.document_push_service` / `load_document_push_attr` |
| 宿主再导出 | `kuaizhizao/services/*_push_service.py` 薄 shim（勿写业务） |
| API | `kuaizhizao/api/document_push/document_push.py` → `_document_push_service()` |
| 无感外推 | `document_push_silent`：`pro_orm_ready` 否则 return；再 `document_push_service()` |
| 报工外推 | `reporting_service` approve/retry → gate |
| 重试 tick | `taskiq_app` → `load_document_push_attr` |
| FE 推送显隐 | `useToolbarSyncPushFlags`：`push` 权限 ∧ `isKuaiconnectReady`（与 sync 同门） |
| 系统内下推 | 仍 `document_push_pull_service`（宿主，不迁） |

## 关键文件

| 角色 | 路径 |
|------|------|
| 门禁 | `riveredge-backend/src/apps/common/document_push_gate.py` |
| 真源包 | `kuaigeyun-pro/backend/apps/kuaiconnect/services/document_push/` |
| 宿主镜像 | `riveredge-backend/src/apps/kuaiconnect/services/document_push/` |
| FE flags | `riveredge-frontend/src/hooks/useToolbarSyncPushFlags.ts` |
| Hub 交互 | `features/sync-push-hub-master-data.md` |

## 扩展点

1. 新外推实体：在 pro `document_push` 加 `Kingdee*PushService` → 宿主 shim → `DocumentPushService` 注册 profile → FE `DOCUMENT_PUSH_KNOWN_PROFILES`
2. 调用方一律 `document_push_gate`，禁止顶层硬 import shim（shim 会在无 compose 时拖垮启动）

## 踩坑

- 与 inbound_sync 同模式：镜像 + gate；`pro_app_available` ≠ ORM 就绪
- 入站 `work_order_sync` 候选列表常量从同包 `kingdee_production_order_push_service` 取，勿回指 `kuaizhizao.services`
- Hub：`syncEnabled` 与 `pushEnabled` 都要求 `isKuaiconnectReady`
