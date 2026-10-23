"""Tortoise ORM 模块注册清单（完整 = 宿主财务管理 + 总账/成本/税）。

运行时快制造仅 extend ``FINANCE_MANAGEMENT_ORM_MODEL_MODULES``（见 ``apps/kuaizhizao/orm_models.py``）。
总账段由轻财务 ``apps/kuaicaiwu/orm_models.py`` 或 compose 对齐注册，禁止与宿主清单重复维护两套业务表。
"""

from apps.kuaizhizao.finance.orm_models_finance_management import (  # noqa: E402
    FINANCE_MANAGEMENT_ORM_MODEL_MODULES,
)
from apps.kuaizhizao.finance.orm_models_gl import FINANCE_GL_ORM_MODEL_MODULES  # noqa: E402

ORM_MODEL_MODULES: list[str] = [
    *FINANCE_MANAGEMENT_ORM_MODEL_MODULES,
    *FINANCE_GL_ORM_MODEL_MODULES,
]
