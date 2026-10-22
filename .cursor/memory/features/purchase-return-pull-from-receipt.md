---
title: 采购退货从采购入库单取单
keywords: purchase_return, purchase_receipt, pull_from_purchase_receipt, UniPullQuery
---

## 何时读

改采购退货新建取单、入库 Hub 下推退货、可退数量口径时读本文；勿再让退货页主入口从订单/检验取单。

## 标准入口

| 场景 | 入口 |
|------|------|
| **主推** | 采购退货列表 `UniPullCreateToolbar` → `purchase_return.pull_from_purchase_receipt` |
| **次要** | 同页 `purchase_return.pull_from_purchase_order`（仍扣已入库可退量） |
| **检验** | 来料检验列表行下推（`quality_service.push_to_purchase_return`），不在退货页菜单 |
| **入库 Hub** | 采购入库行「下推采购退货」→ `/purchase-returns?pullPurchaseReceiptId=` 打开取单弹窗 |

## 后端

- 可退占用：`returned_qty_by_purchase_receipt_item_ids`（`purchase_return_qty.py`）
- 服务：`PurchaseReturnService.list_purchase_receipt_pull_lines` / `create_purchase_returns_from_purchase_receipt_items` / `pull_from_purchase_receipt`（`warehouse_service.py`）
- API：`GET .../purchase-receipt-pull-lines`、`POST .../pull-from-purchase-receipt-items`
- 头表须写 `purchase_receipt_id`；PO 下推仅当关联入库单唯一时写头表入库 id
- 入库列表 capability：`InboundHubCapabilities.push_purchase_return` + `push_purchase_return_open_by_receipt_ids`

## 禁止

- 未入库采购入库单取单（非 `_PURCHASE_RECEIPT_CONFIRMED_STATUSES`）
- 退货页「从来料检验创建」菜单（检验页下推保留）
