---
title: 报价单删除最新版后系列 latest 自愈
slug: quotation-delete-series-latest-heal
status: delivered
domain: mes-sales
when: 报价单删除后无法下推/修订、not_latest、系列最新版、is_latest_in_series、superseded_by
keywords:
  - quotation
  - is_latest_in_series
  - delete_quotation
  - convert_to_order
  - 下推
  - 修订版
standard: delete_quotation 软删时卸 latest 并 _heal_series_live_latest 晋升；详情/下推/修订入口同路径自愈
---

# 报价单删除最新版后系列 latest 自愈

## 目标

软删系列「最新」报价后，上一存活版能继续下推销售订单 / 新建修订，不因 `is_latest_in_series` 悬空而整系列卡死。

## 何时读 / 禁止另起

- 何时读：报「删除报价后再新增/下推不行」「非最新版无法下推」
- 禁止：前端猜 latest、列表旁路改 capability、只清展示不修写路径

## 标准入口

| 层 | 标准 |
|----|------|
| BE | `QuotationService.delete_quotation` → `_heal_series_live_latest`；`get_quotation_by_id` / `_load_quotation_push_context` / `convert_to_sales_order` / `create_quotation_revision` 入口自愈 |
| 能力 | `document_action_policy.quotation`：`is_latest_in_series is False` → `convert_order.not_latest` |
| FE | 无平行逻辑；列表/工具栏读详情 capabilities |

## 关键文件

| 角色 | 路径 |
|------|------|
| 服务 | `riveredge-backend/src/apps/kuaizhizao/services/quotation_service.py` |
| 门禁 | `riveredge-backend/src/apps/kuaizhizao/services/document_action_policy/quotation.py` |
| 单测 | `riveredge-backend/tests/apps/kuaizhizao/services/test_document_action_policy_quotation.py` |

## 扩展点

1. 其它带系列版本的单据若软删 latest，复用「卸标记 + 按 version 晋升」同一模式，勿另写前端补丁。

## 过程

1. 根因：软删只写 `deleted_at`，deleted 行仍 `is_latest_in_series=True`，旧版保持 `False` + `superseded_by` → 能力门禁拒绝下推；修订查不到存活 latest。
2. 删除时 `is_latest_in_series=False`，再 `_heal_series_live_latest` 晋升最高 `version_no` 存活行并清其 `superseded_by_id`。
3. 详情/下推/修订前自愈历史脏系列；`convert_to_sales_order` 硬拦 `sales_order_id` 与 `_has_live_sales_order_link` 对齐（已接受不因残留 ID 拒转）。

## 踩坑

- 仅删最新版、系列仍有旧版时：用户须对**晋升后的最新版**下推；旧版仍会 `not_latest`（正确）。
- 列表默认不过滤 `is_latest`；删 tip 未自愈时旧版仍展示但灰掉下推。

## 关联

- `principles/reuse-existing-patterns.md`
- `document_action_policy` 报价门禁
