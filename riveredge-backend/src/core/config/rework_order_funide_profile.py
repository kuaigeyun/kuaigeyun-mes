"""funideoa 会签返工 form profile（行业扩展种子）。"""

from __future__ import annotations

from typing import Any, Dict

from apps.kuaizhizao.constants.rework_signoff_chain import (
    REWORK_SIGNOFF_CHAIN_AA,
    REWORK_SIGNOFF_CHAIN_AB,
)

FUNIDE_REWORK_ORDER_PROFILE: Dict[str, Any] = {
    "field_labels": {
        "rework_reason": "返工原因",
        "product_code": "产品编码",
        "quantity": "返工数量",
        "quality_requirements_text": "返工要求",
        "target_product_code": "目标型号",
        "rd_material_diff": "研发料号差异说明",
        "plan_schedule_notes": "排产计划说明",
        "warehouse_confirm_notes": "仓库确认说明",
        "production_exec_notes": "生产主管执行说明",
        "quality_pqc_exec_notes": "质量 PQC 执行说明",
        "prod_mgr_signoff_notes": "生产经理会签意见",
        "quality_mgr_signoff_notes": "质量经理会签意见",
        "pqc_signoff_notes": "PQC 主管会签意见",
        "manufacturing_process_notes": "返工工序说明",
    },
    "rework_path_types": [
        {"code": "aa", "label": "A-A", "sort": 10},
        {"code": "ab", "label": "A-B", "sort": 20},
    ],
    "rework_code_format_hint": "FR + 产品线码 + 两位年份 + 三位流水",
    "form_sections": [
        {
            "key": "quality_req",
            "label": "返工要求提出",
            "sort": 10,
            "bind_node_key": "quality",
            "fields": ["quality_requirements_text"],
        },
        {
            "key": "rd_diff",
            "label": "研发差异",
            "sort": 20,
            "bind_node_key": "rd",
            "when_path_in": ["ab"],
            "fields": ["target_product_code", "rd_material_diff"],
        },
        {
            "key": "position_review_prod",
            "label": "生产部经理",
            "sort": 30,
            "bind_node_key": "position_review",
            "sub_section_key": "prod_mgr",
            "fields": ["prod_mgr_signoff_notes"],
        },
        {
            "key": "position_review_quality",
            "label": "质量部经理",
            "sort": 40,
            "bind_node_key": "position_review",
            "sub_section_key": "quality_mgr",
            "fields": ["quality_mgr_signoff_notes"],
        },
        {
            "key": "position_review_pqc",
            "label": "PMC 主管",
            "sort": 50,
            "bind_node_key": "position_review",
            "sub_section_key": "pqc",
            "fields": ["pqc_signoff_notes"],
        },
        {
            "key": "planning_schedule",
            "label": "计划排产",
            "sort": 60,
            "bind_node_key": "planning",
            "fields": ["plan_schedule_notes"],
        },
        {
            "key": "exec_warehouse",
            "label": "仓库主管",
            "sort": 70,
            "bind_node_key": "rework_exec",
            "sub_section_key": "warehouse",
            "fields": ["warehouse_confirm_notes"],
        },
        {
            "key": "exec_production",
            "label": "生产主管",
            "sort": 80,
            "bind_node_key": "rework_exec",
            "sub_section_key": "production",
            "fields": ["production_exec_notes"],
        },
        {
            "key": "exec_pqc",
            "label": "质量 PQC 主管",
            "sort": 90,
            "bind_node_key": "rework_exec",
            "sub_section_key": "quality_pqc",
            "fields": ["quality_pqc_exec_notes"],
        },
    ],
    "position_plan_columns": [
        {"key": "sequence", "label": "序号", "sort": 10, "width": 60},
        {"key": "station_name", "label": "工序名称", "sort": 20, "width": 120, "required": True},
        {"key": "section_name", "label": "工段", "sort": 30, "width": 100},
        {"key": "planned_headcount", "label": "计划人数", "sort": 40, "width": 90, "type": "decimal"},
        {"key": "standard_minutes", "label": "标准工时(分)", "sort": 50, "width": 110, "type": "decimal"},
        {"key": "remarks", "label": "备注", "sort": 60, "width": 120},
    ],
    "signoff_depts": [
        {"code": code, "label": label, "sort": (idx + 1) * 10}
        for idx, (code, label) in enumerate(REWORK_SIGNOFF_CHAIN_AA)
    ],
    "validation_rules": [],
}