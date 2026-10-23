"""快制造应用启动注册。"""

from __future__ import annotations

from apps.kuaizhizao.authorization.data_scope_setup import register_kuaizhizao_data_scope_profiles
from apps.kuaizhizao.finance.bootstrap import register as register_finance
from apps.kuaizhizao.reference_display.setup import register_kuaizhizao_reference_display_providers


def register() -> None:
    register_kuaizhizao_data_scope_profiles()
    register_kuaizhizao_reference_display_providers()
    # 财务管理引用展示（kuaicaiwu:bank-account 等）真源在宿主 finance，须在此挂载；
    # 勿仅依赖轻财务 bootstrap（其 ORM 类与同表宿主类并存时可能无 default_connection）。
    register_finance()
