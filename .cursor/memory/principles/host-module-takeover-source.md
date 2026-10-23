---
title: 宿主模块真源与专业包仅导航接管
slug: host-module-takeover-source
status: active
domain: principle
when: 财务管理、工艺管理、质量/设备/交付等「宿主菜单 + 专业包接管」；分不清真源在宿主还是 Pro
keywords:
  - menu_takeover
  - 财务管理
  - 工艺管理
  - kuaicaiwu
  - kuaiplm
  - master-data
  - kuaizhizao
  - 托管
  - source_app_code
standard: 页面与 API 归属 source（宿主）；consumer 启用后仅导航接管；禁止把业务真源写成 Pro 包
---

# 宿主模块真源与专业包仅导航接管

用户反复纠正（须永久遵守）：**模块业务归属宿主应用；专业/License 包启用后只接管导航，不抢走页面与 API 真源。**

## 标准对照

| 模块 | 真源（source） | 接管方（consumer，启用后） |
|------|----------------|----------------------------|
| 工艺管理 | **主数据** `master-data` | 快研发 `kuaiplm` |
| 财务管理 | **快制造** `kuaizhizao` | 轻财务 `kuaicaiwu` |
| 质量管理 | **快制造** | 快质量 `kuaiqms` |
| 设备管理 | **快制造** | 快设备 `kuaiems` |
| 交付/物流/售后 | **快制造** | 快交付 `kuaipd` |

契约原文见 `core/config/menu_takeover.py` 文件头：

> 页面与 API 仍归属 source 应用（如 master-data），仅导航归属切换。

## 何时读 / 禁止另起

- 何时读：财务报错、改应付应收、讨论「要不要拉 Pro」、工艺/财务菜单位置。
- **禁止**：
  - 对用户说「财务实现在轻财务 / 必须改 Pro 才是真源」当作产品口径
  - 把新财务能力默认写进 `kuaicaiwu` 当长期真源，而快制造只挂菜单空壳
  - 用 `RUNTIME_API_COMPANIONS` 长期代替「真源迁回宿主」（伴生是过渡/组装手段，不是归属定义）

## 已落地（2026-10-23）

| 范围 | 真源路径 |
|------|----------|
| 财务管理整树 API/ORM | `riveredge-backend/src/apps/kuaizhizao/finance/` → `/apps/kuaizhizao/*` |
| 前端财务页与 services | `riveredge-frontend/src/apps/kuaizhizao/pages/finance-management/`、`services/finance/*` |
| 汇率设置 | 菜单 `/apps/kuaizhizao/finance-management/exchange-rates`，权限 `kuaizhizao:exchange-rate:*` |
| 总账/成本/税 | 仍 `kuaicaiwu` Pro；总账菜单**不含**汇率 |
| 运行时伴生 | `RUNTIME_API_COMPANIONS` 已清空，不再为财务隐式挂整包 kuaicaiwu |

未装 Pro：仅启用快制造即可挂载财务管理路由与 ORM。装轻财务：总账等专业能力仍走 `/apps/kuaicaiwu`，不得再注册第二套财务写路径。

## 关联

- `core/config/menu_takeover.py` → `MENU_TAKEOVER_RULES`
- `features/menu-takeover-single-source.md`
- `.cursor/rules/host-module-takeover-source.mdc`
