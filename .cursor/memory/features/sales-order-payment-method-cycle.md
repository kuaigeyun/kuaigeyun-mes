---
title: 销售订单付款方式、结算方式与付款周期（天数）
keywords: payment_method_code settlement_terms_code payment_terms_days 付款方式 结算方式 付款周期 付款账期 sales-order
when: 改销售订单头付款/结算/账期字段、选客户回填、导入导出同步字段
---

## 标准

- 库表：`payment_method_code` + `settlement_terms_code` + `payment_terms_days`
  - 迁移 `920_*` / `921_*` / `922_*_sales_order_payment_terms_days.py`
- **付款方式**：与客商 `default_payment_method_code` 同码表
- **结算方式**：与客商 `settlement_terms_code` 同码表
- **付款周期**：整数天数，对齐客商 `payment_terms_days`；**禁止**再用 `PAYMENT_TERMS` 预置下拉
- 选客户：`applyCustomerFormFields` → `resolvePaymentTermsDaysFromCustomer`（不传 `paymentTermsOptions`）
- 报价/合同若仍用字典：可继续传 `paymentTermsOptions` 回填旧 `payment_terms`

## 禁止

- 销售订单付款周期再用月结30天等字典选项冒充账期
- 付款方式/结算方式另起与客商不一致的码表

## 关联

- 采购订单同能力：`features/purchase-order-settlement-fields.md`
