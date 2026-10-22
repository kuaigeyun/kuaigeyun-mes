---
title: 单据头立账策略（revenue/payable_recognition）
keywords: document_recognition, revenue_recognition, payable_recognition, ledgerRecognition, 立账策略
---

# 单据头立账策略

## 何时读

改销售/采购/仓储/其他费用/委外单据的自动应收应付门控，或表单「立账策略」字段时读本笔记。

## 真源

| 层 | 模块 |
|---|---|
| 码表 / coerce | `core/config/finance_recognition.py` |
| 默认解析与门控 | `apps/kuaizhizao/services/document_recognition.py` |
| 组织/客商默认 | `BusinessConfigService.resolve_*_recognition` |
| 前端选项与标签 | `riveredge-frontend/src/utils/documentLedgerRecognition.ts` |
| 客户/供应商带入 | `applyCustomerFormFields.ts` / `applySupplierFormFields.ts` |

## 契约

1. **单据字段为真源**：出库/入库/退换/其他费用审核/委外收货生账读 `doc.revenue_recognition` 或 `payable_recognition`，禁止再按客商实时解析覆盖。
2. **下游复制上源**：`resolve_*_for_downstream(tenant, partner_id, upstream=..., provided=...)` — 显式传入 > 上源单据 > 客商→组织。
3. **换客商/供应商**：SO/PO update 在 `customer_id`/`supplier_id` 变更且未传策略字段时，重新 `ensure_*_on_create(..., None)`。

## 纳入表（迁移 917）

销售订单/出库/退货、采购订单/入库/退货、其他收入/支出、委外工单/委外收货。

## 禁止

- 读侧 enrich 或 alias 覆盖已存单据策略
- kuaicaiwu 旁路写 kuaizhizao 门控
