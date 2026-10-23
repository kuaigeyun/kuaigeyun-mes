---
title: 菜单同步只认后端磁盘 manifest
slug: menu-config-disk-manifest-source
status: delivered
domain: feature
when: 财务管理平铺、库内 menu_config 比 manifest 旧、sync 后结构仍不对
keywords:
  - menu_config
  - bind_menu_config_to_disk_manifest
  - finance-receipts
  - kuaicaiwu
  - sync-manifest
standard: 写 core_menus 前用 ApplicationService.bind_menu_config_to_disk_manifest；真源是后端 src/apps/{code}/manifest.json；前端 manifest 仅为镜像禁止手改
---

# 菜单同步只认后端磁盘 manifest

## 目标

侧栏父子关系与后端 manifest 分组一致；禁止用过期的 `core_applications.menu_config` jsonb 当同步真源；**禁止前后端双份手改分叉**。

## 何时读 / 禁止另起

- 何时读：快财务有收款管理/付款管理分组但侧栏仍平铺；或「本地有分组、生产平铺」且同库；或本地缺新菜单、生产已有。
- 禁止：读侧改 `parent_id`；**手改**前端 `riveredge-frontend/.../manifest.json`；启用应用时直接拿库内旧 `menu_config` 写菜单。

## 标准入口

| 层 | 标准 |
|----|------|
| 磁盘真源（唯一编写真源） | `riveredge-backend/src/apps/{code}/manifest.json` |
| 前端镜像 | `riveredge-frontend/src/apps/{code}/manifest.json` ← 只由 `scripts/sync_frontend_manifests_from_backend.py` 覆盖生成 |
| 分叉扫描 | `python scripts/scan_manifest_frontend_parity.py --fail-on high` |
| 绑定 | `ApplicationService.bind_menu_config_to_disk_manifest` |
| 写菜单 | `MenuService.sync_menus_from_application_config` 入口先 bind |
| 库缓存 | 绑定后回写 `core_applications.menu_config` |
| 侧栏运行时 | `GET /core/menus/navigation-tree`（`core_menus`），不读前端 manifest |

## 踩坑

库内 kuaicaiwu `menu_config` 曾长期是平铺快照；kuaizhizao 已分组但被接管隐藏。侧栏用 kuaicaiwu 时看起来永远平。本节点无 compose 时读不到磁盘包，bind 只能保留库内快照，须在有包的节点跑同步。

**行业包壳例外**：`industry-pack` 磁盘 `menu_config.children` 恒为 `[]`（子菜单运行时聚合）。`bind_menu_config_to_disk_manifest` 必须保留传入的聚合 children 再写 `core_menus`，禁止用空数组冲掉；且不要把聚合树回写 `core_applications.menu_config`（会触发 stale-manifest）。见 `features/app-enable-disable-perf.md` / 行业包菜单服务。
