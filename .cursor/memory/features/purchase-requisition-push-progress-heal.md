---
title: 采购申请下推进度自愈（PO 改明细丢源）
slug: purchase-requisition-push-progress-heal
status: delivered
domain: mes-purchase
when: 采购申请列表下推进度变 0、转单后又变已通过、改采购订单后申请进度消失
keywords:
  - purchase-requisition
  - 下推进度
  - FULL_CONVERTED
  - purchase_order_item_id
  - source_type
  - clear_orphan
standard: 写路径保留 POI.source_*；自愈认 snake/Pascal；清孤儿不抹仍有效的头链
---

# 采购申请下推进度自愈

## 目标

转单后列表下推进度（50%/100%）不因「编辑采购订单保存明细」而掉回 0%。

## 何时读 / 禁止另起

- 何时读：客户反馈采购申请已下推但进度条为 0、status 回「已通过」且单据关联仍在。
- 禁止：只改前端百分比映射；只在读侧用 alias 硬编状态；忽略 PO 更新删建明细丢 `source_*`。

## 标准入口

| 层 | 标准 |
|----|------|
| 列表进度 | `resolveRequisitionPushPercent`（认 `PARTIAL_CONVERTED` / `FULL_CONVERTED`） |
| 写路径 | `PurchaseService.update_purchase_order` 删建明细前快照并保留 `source_type`/`source_id`，回挂申请行 `purchase_order_item_id` |
| 自愈 | `PurchaseRequisitionService._heal_requisition_links_from_downstream` + `_recalc_conversion_status` |
| 类型判定 | `is_purchase_requisition_source_type`（`document_source_types.py`） |

## 关键文件

| 角色 | 路径 |
|------|------|
| PO 更新保源 | `riveredge-backend/src/apps/kuaizhizao/services/purchase_service.py` |
| 申请自愈 | `riveredge-backend/src/apps/kuaizhizao/services/purchase_requisition_service.py` |
| 来源类型 | `riveredge-backend/src/apps/kuaizhizao/utils/document_source_types.py` |
| 前端保源字段 | `riveredge-frontend/src/apps/kuaizhizao/pages/purchase-management/purchase-orders/index.tsx` |

## 扩展点

1. 其它「删建明细」单据若也有上游回写，对齐「快照 lineage + 回挂指针」同一模式。

## 过程

1. 根因：前端编辑 PO 不传 `source_*` → 后端整表删建明细 → 申请行 `purchase_order_item_id` 失效 → 详情 `clear_orphan` 清空链接 → 自愈只查 `PurchaseRequisition` 对不上 `purchase_requisition` → status 回落已通过 → 进度 0%。
2. 修复写路径保留行源并回挂；自愈同时认两种 source_type，并按头 `source_id`+物料对齐历史断链；清孤儿时 PO 仍在则只清失效 item 指针。

## 踩坑

- 列表进度只认头表 status，不按数量；修进度必须修转换状态真源。
- 仅有 `purchase_order_id`、item 指针已死时，不能只靠 `source_id` 反查（POI source 可能已空），需物料对齐并回写 `source_*`。

## 关联

- `principles/reuse-existing-patterns.md`
- `features/planning-procurement-automation.md`
