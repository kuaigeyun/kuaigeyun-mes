"""苍穹 bd_material/batchQuery：有效物料行判定（ExecuteBillQuery 的 active 过滤不适用）。"""

from __future__ import annotations

from typing import Any, Dict, List


def is_cosmic_material_row_active(row: Dict[str, Any]) -> bool:
    """与苍穹列表常用口径一致：已审核 status=C 且启用 enable=1。"""
    enable = str(row.get("enable") or "").strip()
    status = str(row.get("status") or "").strip().upper()
    return enable == "1" and status == "C"


def filter_cosmic_material_rows_active(rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [r for r in rows if isinstance(r, dict) and is_cosmic_material_row_active(r)]
