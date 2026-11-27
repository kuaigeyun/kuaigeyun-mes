"""业财宿主 ORM 登记（应收应付/收付款/发票/对账等）。

总账/成本/税表/固定资产模型由轻财务 ``apps.kuaicaiwu`` 在 Pro 启用时注册。
"""

from apps.kuaizhizao.finance.orm_models_finance_management import (  # noqa: E402
    FINANCE_MANAGEMENT_ORM_MODEL_MODULES,
)

ORM_MODEL_MODULES: list[str] = list(FINANCE_MANAGEMENT_ORM_MODEL_MODULES)