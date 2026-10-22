---
title: 采购退货应付冲减与详情财务结果
keywords: purchase_return, apply_purchase_return_offset, finance_outcome, ReturnOpenBalanceOffsetService
---

## 标准入口

- 确认退货财务：`warehouse_service.PurchaseReturnService.confirm_return`（冲减失败 → `_compensate_purchase_return_finance_failure` + `BusinessLogicError`）
- 冲减写路径：`return_open_balance_offset_service.apply_purchase_return_offset`（头表 0 时 `_resolve_purchase_return_amount` 按明细重算）
- 详情展示：`build_purchase_return_finance_outcome` → `PurchaseReturnResponse.finance_outcome`
- 已付超出未结：详情提示 + 既有 `ReturnRefundBridgeService.resolve_payments_for_purchase_return`

## 禁止

- 冲减失败仍返回确认成功（须回滚过账或显式失败）
- 在付款单明细伪造退货冲减行

## 补货（replenish）

- 字段：`PurchaseReturn.replenish`；汇总见 `purchase_return_qty.py`（`exclude_replenish` / `replenish_only`）
- 保存/更新/删除退货单后 `sync_purchase_orders_after_purchase_return` 回写 PO 未到货量
