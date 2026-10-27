"""
质量管理服务模块（兼容入口）。

公共 helpers 见 quality_inspection_helpers；
Incoming / Process / Finished 见各自 *_inspection_service 文件。
本模块再导出，保持 `from apps.kuaizhizao.services.quality_service import ...` 可用。
"""

from __future__ import annotations

from apps.kuaizhizao.services.quality_inspection_helpers import *  # noqa: F403
from apps.kuaizhizao.services.incoming_inspection_service import IncomingInspectionService
from apps.kuaizhizao.services.process_inspection_service import ProcessInspectionService
from apps.kuaizhizao.services.finished_goods_inspection_service import (
    FinishedGoodsInspectionService,
)

__all__ = [
    "IncomingInspectionService",
    "ProcessInspectionService",
    "FinishedGoodsInspectionService",
]
