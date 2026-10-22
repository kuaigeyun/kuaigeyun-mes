---
title: 采购订单付款方式、结算方式与付款周期（天数）
slug: purchase-order-settlement-fields
status: delivered
domain: kuaizhizao-purchase
when: 改采购订单头付款/结算/账期字段、选供应商回填、导入导出、三行五列表头
keywords:
  - payment_method_code
  - settlement_terms_code
  - payment_terms_days
  - 付款方式
  - 结算方式
  - 付款周期
  - purchase-order
  - applySupplierFormFields
standard: 与销售订单同字段同码表；选供应商走 applySupplierFormFields；周期为天数非 PAYMENT_TERMS 字典
---

# 采购订单付款方式、结算方式与付款周期

## 目标

采购订单头与销售订单对齐：付款方式 + 结算方式 + 付款周期（天），选供应商从主数据带入。

## 何时读 / 禁止另起

- 何时读：改采购订单表头结算字段、供应商回填、导入列、详情基本信息
- 禁止：付款周期再用 `PAYMENT_TERMS` 预置下拉；另起与供应商不一致的码表

## 标准入口

| 层 | 标准 |
|----|------|
| FE | `applySupplierFormFields`（复用客户侧 resolve* 解析账期/方式/结算码） |
| BE | `PurchaseOrder.payment_method_code` / `settlement_terms_code` / `payment_terms_days` |
| 迁移 | `923_*_purchase_order_settlement_fields.py` |

## 关键文件

| 角色 | 路径 |
|------|------|
| 回填 | `riveredge-frontend/src/apps/kuaizhizao/pages/purchase-management/shared/applySupplierFormFields.ts` |
| 表单/导入 | `.../purchase-orders/index.tsx` |
| 详情 | `.../purchase-orders/components/PurchaseOrderDetailDrawer.tsx` |
| 模型 | `riveredge-backend/src/apps/kuaizhizao/models/purchase_order.py` |
| Schema | `.../schemas/purchase.py` |

## 布局

三行五列（对齐销售订单）：

1. 单号 / 供应商 / 采购员 / 订单日期 / 要求到货
2. 立账策略 / 结算方式 / 付款周期(天) / 付款方式 / 币种+汇率
3. 订单类型 / 联系人 / 电话 / 两空槽

## 表单竖序（明细区）

采购明细 → 费用明细 → 金额汇总 → **付款计划**（Form.Item 标签，非独立 Card）→ 备注 → 附件板块

对齐销售订单收款计划并入明细。

## 关联

- 销售订单同能力：`features/sales-order-payment-method-cycle.md`
- 客商字段拆分：`features/partner-settlement-fields-split.md`
