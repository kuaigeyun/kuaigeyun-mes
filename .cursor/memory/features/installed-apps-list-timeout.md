---
title: 已启用应用列表超时与并发合并
slug: installed-apps-list-timeout
status: delivered
domain: core-platform
when: 壳层 /applications/installed 超时、多 hook 并发打穿、启停后列表仍旧
keywords:
  - installedApplications
  - /applications/installed
  - getInstalledApplicationList
  - invalidate_installed_applications_list_cache
  - singleflight
standard: FE 共用 installedApplicationsQueryKey + inflight；BE 短 TTL 缓存 + inflight + 启停失效
---

# 已启用应用列表超时与并发合并

## 目标

壳层多处读取「已启用应用」时不因并发打满连接池而超时。

## 何时读 / 禁止另起

- 何时读：报 `installed?is_active=true` 超时、空白转圈、启停后前端仍见旧启用集
- 禁止：在单个 hook 里另起 query key；在持有池连接时嵌套 `get_db_connection`；GET 列表写路径安装依赖

## 标准入口

| 层 | 标准 |
|----|------|
| FE | `installedApplicationsQueryKey(tenantId)` + `getInstalledApplicationList`（同参 inflight，`timeoutMs: 15_000`） |
| BE | `ApplicationService.get_installed_applications`：8s TTL + singleflight；启停/安装调用 `invalidate_installed_applications_list_cache` |
| PRO | `_get_activated_pro_codes` 8s TTL；`activate-pro` 后 `invalidate_activated_pro_codes_cache` |

## 关键文件

| 角色 | 路径 |
|------|------|
| FE key/inflight | `riveredge-frontend/src/services/application.ts` |
| BE 列表缓存 | `riveredge-backend/src/core/services/application/application_service.py` |
| BE PRO 短缓存 | `riveredge-backend/src/core/api/applications/applications.py` |
| License DDL 一次 | `riveredge-backend/src/infra/services/license_center_service.py`（`_tables_ready`） |

## 扩展点

1. 新 hook 读启用集：只复用 `installedApplicationsQueryKey`，禁止平行 key
2. 新生命周期写路径：与 `invalidate_installed_application_codes_cache` 同处调用 list 缓存失效

## 踩坑

- Windows 默认无 hot reload：改 BE 后须重启 `run_dev_server`
- 并发 miss 仅靠 TTL 不够：必须 singleflight，否则 8 路同时冷算仍打满池
- 持连接嵌套 acquire 是超时根因之一；列表 SQL 结束后立即 `close` 再跑白名单/requires
