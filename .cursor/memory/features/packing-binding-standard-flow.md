---
title: 装箱绑定标准流程（HU）
slug: packing-binding-standard-flow
status: delivered
domain: kuaizhizao
when: 改装箱绑定、工位扫码装箱、出库扫箱、ASN、箱托层级、封箱解绑
keywords:
  - packing_binding
  - 装箱绑定
  - box_no
  - seal_status
  - PackingProfile
  - packing session
  - ASN
  - pallet_no
standard: PackingBindingService + packing_profile 真源；箱=Handling Unit；明细=PackingBindingLine
---

# 装箱绑定标准流程（HU）

## 目标

离散制造场景下，按主流 ERP/MES「包装处理单元（HU）」语义：任务 → 开箱会话 → 扫 SN 入箱 → 封箱 →（组托）→ 下游扫箱核销；不以「表单一条绑定记录」倒推流程。

## 何时读 / 禁止另起

- 何时读：装箱绑定页、工位标签装箱、销售出库/成品入库与箱码联动、ASN 导出
- 禁止：再写一套平行箱码表；未封箱默认可出库核销（须走 Profile 或显式例外）

## 标准入口

| 层 | 标准 |
|----|------|
| 契约 | 本文 + 计划「装箱绑定标准流程」五段状态机 |
| BE 服务 | `packing_binding_service.py`（会话/封箱/核销）、`packing_profile_service.py`（箱规） |
| BE 模型 | `PackingBinding`（箱头 HU）、`PackingBindingLine`（箱内 SN/件）、`PackingProfile`（租户箱规） |
| API | `/apps/kuaizhizao/packing-bindings/session/*`、`/packing-profiles`、`/packing-bindings/consume`、`/packing-bindings/resolve-box` |
| FE | `services/packing-binding.ts` + 生产执行「装箱绑定」页会话区 |
| 权限 | `kuaizhizao:production-execution-packing-binding:*` |

## 关键文件

| 角色 | 路径 |
|------|------|
| 箱头 | `riveredge-backend/src/apps/kuaizhizao/models/packing_binding.py` |
| 箱内明细 | `riveredge-backend/src/apps/kuaizhizao/models/packing_binding_line.py` |
| 箱规 | `riveredge-backend/src/apps/kuaizhizao/models/packing_profile.py` |
| 业务 | `riveredge-backend/src/apps/kuaizhizao/services/packing_binding_service.py` |
| 箱规服务 | `riveredge-backend/src/apps/kuaizhizao/services/packing_profile_service.py` |
| API | `riveredge-backend/src/apps/kuaizhizao/api/productions/warehouse_execution.py` |
| FE | `riveredge-frontend/src/apps/kuaizhizao/pages/production-execution/packing-binding/` |

## 状态机（箱级）

- `bound`：开箱/装箱中（可扫入、可改明细）
- `sealed`：已封箱（内容冻结；可组托）
- `consumed`：已被入库/出库核销（`consumed_at` 非空）

封箱前不可按箱核销（`PackingProfile.require_sealed_for_consume`，默认 true）。

## 扩展点

1. 新来源任务：在 `open_packing_session` 增加 source_type 分支 + 剩余量 `_assert_remaining`
2. 行业 Cartonization：仅 `packing_profile_service.suggest_cartonization` 扩展，不改 HU 主路径
3. 工位端：复用 session open/scan/seal API，勿另写绑定 POST

## 过程

1. 读 Profile（租户默认或物料专用）
2. `session/open` 分配箱号、创建 HU（qty=0）
3. `session/scan` 写 Line、同步 `serial_numbers`、校验 SN 唯一与混装策略
4. `seal` 跃迁 sealed；满箱可 auto seal（Profile）
5. `pallets/nest` 扫托收箱
6. `consume` 扫箱或拆箱扫 SN 核销来源剩余

## 踩坑

- 一 SN 仅允许一条 `active` 明细；解绑设 `unbound_at` 留痕，不删历史
- 旧数据无 Line 时仍可读 `serial_numbers` JSON；新扫入必须写 Line
- 箱号规则：`INDUSTRY_PACKING_BOX` / `PACKING_BINDING_BOX_RULE`

## 关联

- `principles/reuse-existing-patterns.md`
- 平台更新日志 `packing-binding-hu-standard-r01`
