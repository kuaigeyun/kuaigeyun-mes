---
title: 客商默认付款方式与结算条款拆分
keywords: defaultPaymentMethodCode settlementTermsCode settlement_method_code partner_settlement_terms_for_pricing
when: 改客户/供应商结算字段、导入、月结暂估价、收付方式默认值
---

## 标准

- 库表：`default_payment_method_code` + `settlement_terms_code`（迁移 `918_20261022180000_partner_settlement_split.py`，已 DROP `settlement_method_code`）
- 码表：`riveredge-backend/src/apps/master_data/config/partner_settlement_codes.py`
- Schema：`PartnerInvoiceAndExtendedMixin` → `defaultPaymentMethodCode` / `settlementTermsCode`
- 定价只读条款：`partner_settlement_terms_for_pricing(partner)`；暂估价：`MONTHLY_SETTLEMENT_METHOD_CODES`（月结/双月结/季结/账期等）
- 结算方式码：`prepaid` `pay_before_ship` `spot` `cod` `net_terms` `installment` `progress`；周期账期只用 `net_terms` + `payment_terms_days`（月结/双月结/季结不再单独选项；迁移 `919_*`）
- 前端表单：`partner-form-shared.ts` 两个 Select；标签 `partner-static-labels.ts`
- 导入：新两列 + 旧列 `settlementMethodCode` → `splitLegacyPartnerSettlementMethodImport`

## 关联

- 销售订单头：`features/sales-order-payment-method-cycle.md`（付款方式 + 付款周期）

## 禁止

- API/模型再写 `settlement_method_code` 双路径
- 把付款方式码当 `partner_settlement_terms_for_pricing` 输入
