---
title: 赠品仓库（只计数量不计成本）
slug: warehouse-type-gift-quantity-only
status: delivered
domain: master-data
when: 改仓库类型、赠品仓出入库成本、库存金额是否含赠品仓
keywords:
  - gift
  - 赠品仓库
  - warehouse_type
  - QUANTITY_ONLY_WAREHOUSE_TYPES
  - InventoryCostService
standard: warehouse_type=gift；成本服务 is_quantity_only_warehouse 跳过移动加权与出库成本
---

# 赠品仓库

## 目标

独立仓库类型存放赠品；出入库照常记数量，不参与移动加权/出库单位成本/库存金额。

## 标准入口

| 层 | 标准 |
|----|------|
| 常量 | `apps.master_data.constants.warehouse_type`（`WAREHOUSE_TYPE_GIFT` / `QUANTITY_ONLY_WAREHOUSE_TYPES`） |
| FE 选项 | `WAREHOUSE_TYPE_OPTIONS` + `warehouse.type.gift` |
| 成本 | `InventoryCostService.is_quantity_only_warehouse`；入库跳过均价更新；出库 `unit_cost=0` |

## 禁止

- 另起「赠品不计成本」布尔与类型双轨
- 赠品仓数量计入移动加权在手量或看板库存金额

## 关联

- 销售订单行赠品 `is_gift`：单据行语义，与仓库类型独立
