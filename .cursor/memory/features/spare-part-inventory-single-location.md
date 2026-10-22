---
title: 备品备件单库位与现存量展示
keywords: spare-part, stock-adjust, warehouse_location, 备品备件, 库存调整
---

## 何时读

改备品备件库存调整、列表库存列、 `/spare-parts/inventory` 或手工 `stock-adjust` 时。

## 标准契约

- PC **手工**库存调整（无 `rel_type`/`rel_id`）：API 固定 `DEFAULT_SPARE_PART_WAREHOUSE_LOCATION`（「默认库位」），前端不提供库位输入。
- 列表/详情 `SparePartResponse.stock_quantity`：各库位行 **汇总**，由 `SparePartService.summarize_stock_quantities` 计算。
- 「库存」Tab：`list_inventory_by_part`，按启用备件一行、不展示库位。
- 维修/保养出库 `apply_parts_usage` 仍可带 `warehouse_location`，走 `_deduct_stock_across_locations`。

## 路径

- 后端：`spare_part_service.py`、`api/equipment_inspections/spare_parts.py`
- 前端：`equipment-management/spare-parts/index.tsx`

## 禁止

- 在档案 Tab 再增加自由文本库位而不进库存汇总展示。
- 手工调整旁路写非默认库位（除非带业务 `rel_type` 的集成调用）。
