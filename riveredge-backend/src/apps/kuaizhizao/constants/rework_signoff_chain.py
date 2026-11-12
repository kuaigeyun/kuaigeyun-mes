"""会签返工节点链（客户原文唯一顺序，禁止再用 form_sections 冒充流转）。"""

from __future__ import annotations

from typing import List, Tuple

NodeDef = Tuple[str, str]

# A-A：销售已在发起时填写，链上从质量起办；销售行在启动时记为已签。
REWORK_SIGNOFF_CHAIN_AA: List[NodeDef] = [
    ("sales", "销售"),
    ("quality", "质量"),
    ("manufacturing", "生产"),
    ("purchasing", "采购"),
    ("leader", "领导审批"),
    ("planning", "计划"),
    ("warehouse", "仓库"),
    ("manufacturing_exec", "生产入库"),
    ("finance", "财务"),
]

REWORK_SIGNOFF_CHAIN_AB: List[NodeDef] = [
    ("sales", "销售"),
    ("rd", "研发"),
    ("quality", "质量"),
    ("manufacturing", "生产"),
    ("purchasing", "采购"),
    ("leader", "领导审批"),
    ("planning", "计划"),
    ("warehouse", "仓库"),
    ("manufacturing_exec", "生产入库"),
    ("finance", "财务"),
]

SIGNOFF_FLOW_KEY = "signoff_flow"


def chain_for_path(path_type: str | None) -> List[NodeDef]:
    if str(path_type or "").strip().lower() == "ab":
        return list(REWORK_SIGNOFF_CHAIN_AB)
    return list(REWORK_SIGNOFF_CHAIN_AA)


def node_label(path_type: str | None, node_key: str) -> str:
    key = str(node_key or "").strip()
    for code, name in chain_for_path(path_type):
        if code == key:
            return name
    return key
