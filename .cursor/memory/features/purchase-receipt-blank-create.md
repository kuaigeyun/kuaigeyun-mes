---
title: 采购入库空白建单
keywords: 采购入库 独立建单 purchase receipt blank create UniPullCreateToolbar PurchaseReceiptCreateModal
when: 采购入库只能取单、空白建单、purchase_order_id 0
---

## 标准入口

- 页面壳：`purchase-management/inbound` → `InboundHub` `fixedReceiptType="purchase"`
- 工具栏：有 `kuaizhizao:inbound:create` 时用 `UniPullCreateToolbar`（主按钮新建 + 下拉取单）
- 空白弹窗：`warehouse-management/inbound/PurchaseReceiptCreateModal.tsx`
- API：`warehouseApi.purchaseReceipt.create`，头 `purchase_order_id: 0`，行 `purchase_order_item_id: 0`；无供应商时 `supplier_id: 0`、`supplier_name: ''`（schema 默认可选）

## 禁止

- 在 `PurchaseReceiptEditModal` 里混做新建（编辑只改数量）
- 仓储总入库 Hub（未固定 purchase）加空白新建（语义不清）

## 参照

- 工具栏：采购退货 `UniPullCreateToolbar`
- 表单：其他入库 / 采购退货 `FormModalTemplate` + `UniTableDetail`
