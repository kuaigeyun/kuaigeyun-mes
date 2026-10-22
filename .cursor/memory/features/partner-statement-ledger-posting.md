---
title: 按对账单立账（on_partner_statement）
keywords: on_partner_statement, partner statement, post-ledger, FinanceSettlementSourceQuery, ledger_posting_mode
---

## 何时读

改应收应付确认时点、往来对账单预览/立账、月结客商出库入库不生 AR/AP 时。

## 唯一真源

| 项 | 位置 |
|---|---|
| 策略码 | `core/config/finance_recognition.py`；`coerce`/`resolve` 在 `business_config_service.py` |
| 阻断自动立账 | `should_auto_generate_*` 在 resolved=`on_partner_statement` 时为 false |
| 未立账源单只读 | `apps/kuaizhizao/services/finance_settlement_source_query.py` |
| 对账单预览/立账 | `apps/kuaicaiwu/services/partner_statement_service.py` |
| 审核立账 API | `POST .../partner-statements/{id}/post-ledger`，权限 `kuaicaiwu:partner-statement:audit` |

## 行为摘要

- 预览：`on_partner_statement` 时借方来自未立账出库/入库/退货，贷方仍为已确认收付款。
- 确认与立账分离；`ledger_posting_mode`：`immediate` | `by_invoice`。
- 立账走 `create_receivable` / `create_payable`，金额取行 `statement_amount`，备注带对账单号。
- 前端：参数中心/客商覆盖、新建对账单选立账方式、详情「审核立账」与客户下推销项发票。

## 禁止

- 在 kuaicaiwu 直接写 kuaizhizao 表补未立账数据。
- 出库/入库/自动开票与对账单立账双路径并存。
