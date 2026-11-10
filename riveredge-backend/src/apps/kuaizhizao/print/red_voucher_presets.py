"""红框凭证类打印模板：schema 修补与版本标记。"""

from __future__ import annotations

from typing import Any

PURCHASE_RECEIPT_RED_VOUCHER_PRESET_VERSION = "purchase_receipt_red_voucher_v2"

LOCATION_COLUMN_KEYS = frozenset({"location_code", "location_name"})

PURCHASE_RECEIPT_RED_VOUCHER_LOCATION_COLUMN: dict[str, str] = {
    "key": "location_name",
    "label": "库位",
    "type": "text",
}


def _detail_table_has_location(columns: list[Any]) -> bool:
    for col in columns:
        if not isinstance(col, dict):
            continue
        key = str(col.get("key") or "").strip()
        if key in LOCATION_COLUMN_KEYS:
            return True
    return False


def _insert_location_column(columns: list[Any]) -> list[Any]:
    out = list(columns)
    insert_at = len(out)
    for i, col in enumerate(out):
        if not isinstance(col, dict):
            continue
        key = str(col.get("key") or "").strip()
        label = str(col.get("label") or "").strip()
        if key == "warehouse_name" or label in ("收货仓库", "收料仓库"):
            insert_at = i + 1
            break
    out.insert(insert_at, dict(PURCHASE_RECEIPT_RED_VOUCHER_LOCATION_COLUMN))
    return out


def patch_purchase_receipt_red_voucher_schema(schema: dict[str, Any]) -> bool:
    """在采购入库红框凭证明细表「收货仓库」后插入库位列；已存在则不改。"""
    blocks = schema.get("blocks")
    if not isinstance(blocks, list):
        return False
    changed = False
    for blk in blocks:
        if not isinstance(blk, dict) or blk.get("type") != "detail_table":
            continue
        collection = str(blk.get("collection") or "items").strip()
        if collection != "items":
            continue
        columns = blk.get("columns")
        if not isinstance(columns, list) or _detail_table_has_location(columns):
            continue
        blk["columns"] = _insert_location_column(columns)
        changed = True
    if changed:
        schema["preset_version"] = PURCHASE_RECEIPT_RED_VOUCHER_PRESET_VERSION
    return changed


def is_purchase_receipt_red_voucher_template(
    *,
    name: str | None,
    code: str | None,
    config: dict[str, Any] | None,
) -> bool:
    if not isinstance(config, dict):
        return False
    if str(config.get("document_type") or "").strip() != "purchase_receipt":
        return False
    if "红框" in str(name or ""):
        return True
    code_u = str(code or "").strip().upper()
    if "RED" in code_u and "RECEIPT" in code_u:
        return True
    schema = config.get("designer_schema")
    if isinstance(schema, dict) and str(schema.get("preset_kind") or "") == "purchase_receipt_red_voucher":
        return True
    if isinstance(schema, dict):
        for blk in schema.get("blocks") or []:
            if not isinstance(blk, dict) or blk.get("type") != "detail_table":
                continue
            for col in blk.get("columns") or []:
                if not isinstance(col, dict):
                    continue
                if str(col.get("label") or "") in ("收货仓库", "收料仓库"):
                    return True
    return False


def recompile_designer_schema(schema: dict[str, Any]) -> str:
    from core.schemas.print_template import PrintTemplateCompileRequest
    from core.services.print.print_template_service import PrintTemplateService

    result = PrintTemplateService.compile_designer_schema(
        PrintTemplateCompileRequest(source_type="designer_json", source=schema)
    )
    return str(result.get("compiled_template") or "")
