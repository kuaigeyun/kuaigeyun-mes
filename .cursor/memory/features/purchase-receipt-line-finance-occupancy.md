---
title: 采购入库行财务占用（应付/收票/付款）
keywords: purchase_receipt_item, finance occupancy, FIFO, 采购入库明细表, payable, invoice, paid
---

# 采购入库行财务占用

## 何时读

改采购入库明细表财务列、从入库加载应付/进项、确认入库自动立应付、应付核销付款时。

## 真源

| 层 | 路径 |
|---|---|
| 表 | `apps_kuaicaiwu_purchase_receipt_line_finance_occupancies` |
| 服务 | `purchase_receipt_line_finance_occupancy_service.py` |
| 报表 | `ReportService._get_purchase_receipt_detail` 读 `sums_by_receipt_item_ids` |

**Pro 私仓（须 commit + compose）**：`kuaigeyun-pro/backend/apps/kuaicaiwu/` 下 model、service、`purchase_receipt_finance_pull_lines.py`、`purchase_receipt_finance_occupancy_backfill.py` 及 `orm_models.py` 注册；主仓 `kuaicaiwu` 为 gitignore 组装态，缺模块会报 `ModuleNotFoundError`。

## 口径（产品决策）

1. **部分立应付/收票**：按 `purchase_receipt_item.id` 升序 **FIFO** 占用行金额（写入时规则，非报表分摊）。
2. **已付款**：应付核销时在 **写入路径** 按该行已有 `payable` 占用金额比例分摊到入库行，记 `occupancy_kind=paid`。
3. **历史数据**：升级前无占用行 → 报表财务列为 0；不做读侧按比例猜数。

## 行级加载（Phase 2）

| 项 | 真源 |
|---|---|
| 预览 `detail_lines` | `purchase_receipt_finance_pull_lines.build_purchase_receipt_finance_detail_lines` |
| 创建入参 | `PayableCreate.pull_receipt_lines` / `PurchaseInvoiceCreate.pull_receipt_lines` |
| 显式占用 | `record_receipt_finance_occupancy_explicit`；未传行则仍 FIFO |

前端：`payables/index.tsx`、`purchase-invoices/index.tsx` 入库预览勾选 + `pullReceiptFinanceLines.ts`。

## 应付 → 收票 → 入库行

- 解析：`resolve_purchase_receipt_id_from_payable`（`source_type` 为采购入库 + `source_id`）
- 预览明细：`build_invoice_detail_lines_from_payable`（上限 = min(应付行占用, 行收票余量)）
- 写入：`record_purchase_receipt_invoice_from_payable`；无行选择时 `record_invoice_from_payable_to_receipt_lines` 按应付行比例分摊

## 合并开票 / 追加占用

- `merge_settlement_service.merge_create_purchase_invoice`：每张应付分摊调用 `record_purchase_receipt_invoice_from_payable(..., allow_append=True)`
- `allow_append`：同一进项发票多源写入时跳过「target 已有行则整单跳过」门禁

## 历史回填

- 服务：`purchase_receipt_finance_occupancy_backfill.backfill_tenant`（仅无占用行的应付/进项）
- 脚本：`scripts/backfill_purchase_receipt_finance_occupancy.py`（`--dry-run` / `--apply`）

## 写入钩子

- `payables` API：`pull_source_type=purchase_receipt`
- `purchase_invoices` API：`source_type=purchase_receipt` 或 `source_type=payable` 且应付来源入库
- `payables/merge-purchase-invoice`：合并从应付开进项
- 入库确认自动应付：`warehouse_service` 确认后
- `AccountSettlementService.apply_payable_settlement`
- 删除应付/软删进项：软删对应 target 占用

## 禁止

- 报表层按入库金额比例拆已付/已票
- 未写占用表却在明细表展示「估算」财务列
