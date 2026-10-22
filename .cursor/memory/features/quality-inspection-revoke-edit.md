---
title: 检验单已检后撤销审核与撤回检验
slug: quality-inspection-revoke-edit
status: delivered
domain: kuaizhizao-quality
when: 检验单已检后无法编辑/撤销、委外/巡检/出货撤回检验按钮不出现
keywords:
  - 检验单
  - 撤回检验
  - 撤销审核
  - revoke_conduct
  - revoke_approval
  - OSQC
  - OQC
  - 巡检
standard: 已审核须先 revoke_approval，再 revoke_conduct；inspection_result 过程态为「已检验」，判定走 quality_status
---

# 检验单已检后撤销审核与撤回检验

## 目标

已检单据可按两步恢复：撤销审核 → 撤回检验（或再检）；各检验类型能力对齐。

## 何时读 / 禁止另起

- 何时读：客户反馈「已检过不能编辑/撤销」、委外锁死、出货/巡检无撤回。
- 禁止：关审合格后直接改检结果而不走反审；把合格判定写入 `inspection_result`。

## 标准入口

| 层 | 标准 |
|----|------|
| 过程态 | `inspection_result` = `已检验`；`quality_status` = 合格/不合格（IQC C-03） |
| 门禁 | `can_revoke_quality_inspection_conduct` / `derive_quality_inspection_capabilities` |
| 反审 | Service.`revoke_approval` + `uni_audit_handlers` 注册 entity |
| 行操作 | `UniWorkflowActions`（审核/撤销审核）+ 「撤回检验」；`qualityInspectionRowGates` |

## 关键文件

| 角色 | 路径 |
|------|------|
| 过程态/撤回门禁 | `quality_inspection_lifecycle.py` |
| 委外 | `outsource_inspection_service.py` + `pages/.../outsource-inspection` |
| 出货 | `quality_improvement_service.py` OQC conduct |
| 巡检 | `quality_patrol_service.py` + `pages/.../quality-patrol` |
| uni-audit | `uni_audit_handlers.py`（含 `outsource_inspection`） |

## 踩坑

- OQC/委外/巡检曾把 `inspection_result` 写成合格/不合格 → `revoke_conduct` 永不放行；须写「已检验」，并兼容历史误写。
- 已审核不能直接撤回检验，文案：`请先撤销审核，再撤回检验`。
- 撤回检验 API 权限对齐 IQC：`:update`（非 `:execute`）。

## 关联

- `permission-contract.mdc`
- IQC/PQC/FQC 既有 UniWorkflow 样板
