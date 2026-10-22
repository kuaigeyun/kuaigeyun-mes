---
title: 工单分批成品入库可下推数量
slug: work-order-inbound-batch-pushable-qty
status: delivered
domain: kuaizhizao-warehouse
when: 改工单下推成品入库预览、可下推/已下推/建议入库数量、分批入库
keywords:
  - 可下推
  - 分批入库
  - 成品入库
  - work_order_inbound
  - suggested_receipt
  - source_pending_quantity
standard: FinishedGoodsReceiptService 建议量=累计合格/报工−已入库；预览三列语义固定
---

# 工单分批成品入库可下推数量

## 目标

工单分批报工、分批下推成品入库时，「可下推」为本批剩余量（累计产出 − 已入库），不是累计产出本身。

## 何时读 / 禁止另起

- 何时读：工单 → 创建成品入库单预览数量不对、可下推未扣已入库、下一步默认数量偏大
- 禁止：前端再减一遍已下推；用计划量 `work_order.quantity` 冒充可下推；只改展示不改 `suggested`

## 标准入口

| 层 | 标准 |
|----|------|
| BE | `FinishedGoodsReceiptService._resolve_work_order_suggested_receipt_quantity`（扣已入库） |
| BE | `_resolve_work_order_inbound_preview_quantities`（数量=余量+已入；可下推=余量） |
| FE | 工单下推预览读 `source_doc_quantity` / `source_received_quantity` / `source_pending_quantity` |

## 关键文件

| 角色 | 路径 |
|------|------|
| 数量真源 | `riveredge-backend/src/apps/kuaizhizao/services/warehouse_service.py` |
| 半成品复用 | `semi_finished_goods_receipt_service.py`（调用同一套 resolve） |
| 单测 | `tests/apps/kuaizhizao/services/test_work_order_inbound_preview_qualified.py` |

## 扩展点

1. FQC 启用时仍走 `get_fqc_inbound_remaining_quantity`（本身已扣入库），勿再套无 FQC 分支的累计逻辑
2. 预览列：`source_doc_quantity`=累计产出展示；`source_pending_quantity`/`receipt_quantity`=本批可下推

## 踩坑

- 旧逻辑把建议量设成累计报工 810，再 `min(计划待入, 810)` → 可下推仍显示 810，尽管已入 310
- 正确：suggested=810−310=500；reference=500+310=810；effective_pending=500
