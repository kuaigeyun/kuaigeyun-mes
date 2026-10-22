---
title: 物料主副单位与无固定换算
keywords: 多单位 主单位 副单位 浮动换算 conversionType aux_quantity unit_conversion_rate DocumentLineDualQuantity
when: 物料无固定换算、双数量录入、行换算率过账
---

## 标准入口

- 主数据：`MaterialForm` → `MaterialUnitsEditor`，副单位 `conversionType`: `fixed` | `floating`
- 换算引擎：`material_unit_utils.py`（固定率）、`material_dual_quantity_utils.py`（行率/双数量过账）
- 前端：`materialScenarioUnit.ts`、`materialDualQuantity.ts`、`DocumentLineDualQuantity`
- 单据行字段：`aux_quantity`、`aux_unit`、`unit_conversion_rate`（迁移 `913_*` + `914_*` 扩展表）

## 契约

- 主单位 = `baseUnit`；库存只记主单位
- 浮动副单位禁止主数据 n/d；单据须双录或行换算率
- 固定副单位仍用 n/d；可展示主/副数量联动

## 禁止

- 浮动副单位在 `resolve_unit_to_base_factor` 静默返回 1
- 读侧猜换算率

## 参照页面

- 采购入库空白建单：`PurchaseReceiptCreateModal`
- 采购订单 / 销售订单明细数量列：`DocumentLineDualQuantityFormCell`
- 报价单 / 发货通知 / 销售预测：同上（`quote_quantity` / `notice_quantity` / `forecast_quantity`）

## 扫描

- `riveredge-frontend/scripts/scan_document_dual_quantity_integration.py`（只读，查 `common.quantity` + InputNumber 未接组件）

## 待跟进（非标准明细表 / 特殊交互）

- 入库 Hub 确认数量、出库 Hub 编辑、采购询价「供应商报价数量」、盘点实盘数、发票行等
- 工位/移动端、外协结算行等按需单独接
