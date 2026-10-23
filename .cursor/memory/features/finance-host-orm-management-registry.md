---
title: 宿主财务管理 ORM 注册契约
keywords:
  - FINANCE_MANAGEMENT_ORM_MODEL_MODULES
  - accounting_event
  - default_connection
  - scan_finance_management_orm_registry
  - host_finance_orm_ready
when: 改快制造 finance 模型、下推发票/应付/应收报 default_connection、或迁移后补 ORM 清单
---

## 真源

| 用途 | 路径 |
|------|------|
| **运行时快制造 extend** | `apps/kuaizhizao/finance/orm_models_finance_management.py` → `FINANCE_MANAGEMENT_ORM_MODEL_MODULES` |
| 总账/成本/税段（Pro） | `orm_models_gl.py` + `apps/kuaicaiwu/orm_models.py`（主仓 gitignore） |
| 完整并集（文档/aerich 参考） | `finance/orm_models.py` = management + gl |

`plugin_orm` **只**扫 `apps/*/orm_models.py`；`finance/orm_models.py` **不会**自动加载，禁止只改该文件而不改 management 清单。

## 就绪门禁

`optional_pro.host_finance_orm_ready()`：management 清单内**每个**模块都须在 Tortoise 中绑定 `default_connection`（禁止「只注册了 Invoice 即判就绪」）。

## 自检

```bash
cd riveredge-backend && python scripts/scan_finance_management_orm_registry.py --fail-on high
```

## 踩坑

- 创建销项发票写 `AccountingEvent`：须在 management 清单注册 `accounting_event`。
- 主仓不跟踪 `kuaicaiwu/`、不跟踪 `.aoci/`（整目录在 kuaigeyun-aoci）；勿在主仓做 re-export/shim，Pro 仓自行对齐总账 import。
