---
title: 快制造财务 API 伴生挂载（不启用轻财务）
slug: kuaizhizao-finance-api-companion
status: superseded
domain: feature
when: 未启用轻财务时财务 API 404、销售订单拉总账设置失败、pro_orm_ready kuaicaiwu 为假
keywords:
  - RUNTIME_API_COMPANIONS
  - kuaicaiwu
  - kuaizhizao
  - finance-management
  - apply_runtime_api_companions
standard: 快制造启用且 compose 有包 → 运行时挂 kuaicaiwu ORM/API；侧栏仍只认应用中心启用态
---

# 快制造财务 API 伴生挂载

## 状态（2026-10-23）

**已 superseded**：财务管理 API/ORM 迁入 `apps/kuaizhizao.finance`，`RUNTIME_API_COMPANIONS` 不再叠加 kuaicaiwu。下文仅作历史说明。

## 原目标

快制造侧栏财务管理在**未启用轻财务**时仍可调用财务 API（旧路径 `/apps/kuaicaiwu/*`）。

## 何时读 / 禁止另起

- 何时读：未挂轻财务却 404；或误把「须启用轻财务」当成财务 API 前提
- 禁止：把 kuaicaiwu 写进 kuaizhizao `requires_apps`（会逼安装启用与菜单接管）；禁止 FE 已启用列表伪造轻财务

## 标准入口

| 层 | 标准 |
|----|------|
| 配置 | `RUNTIME_API_COMPANIONS`：`kuaizhizao` → `kuaicaiwu` |
| ORM | `resolve_enabled_app_codes` → `apply_runtime_api_companions` |
| 路由发现 | `ApplicationRegistryService._append_runtime_api_companions` |
| 启用宿主 | `enable` API 在注册宿主后再 `register_single_app` 各伴生 |
| 停用伴生 | `unregister_single_app` 若伴生仍在启用集则跳过注销 |

## 关键文件

| 角色 | 路径 |
|------|------|
| 伴生表 | `riveredge-backend/src/core/services/application/enabled_apps.py` |
| 注册 | `riveredge-backend/src/core/services/application/application_registry_service.py` |
| 启用钩子 | `riveredge-backend/src/core/api/applications/applications.py` |

## 踩坑

- 伴生只影响进程 ORM/路由；`get_installed_applications(is_active=True)` 与侧栏仍不出现轻财务，除非用户真正启用
- 无 compose / 无磁盘包时伴生不加入；开源纯净环境行为不变
- Windows 无热重载：改伴生逻辑后须重启后端
