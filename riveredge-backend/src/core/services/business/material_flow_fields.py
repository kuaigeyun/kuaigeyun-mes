"""物料预置流转字段。

每租户固定 5 个文本字段，编码 flow_1 至 flow_5 不可改、不可删。
用户只改显示名称。值存在自定义字段值表，键是编码。
后续单据流转按编码复制，不按当时的显示名称。
"""

from __future__ import annotations

from tortoise.exceptions import IntegrityError

from core.models.custom_field import CustomField
from infra.exceptions.exceptions import ValidationError

MATERIAL_FLOW_TABLE = "master_data_materials"
MATERIAL_FLOW_CODES = ("flow_1", "flow_2", "flow_3", "flow_4", "flow_5")
MATERIAL_FLOW_CONFIG_KEY = "materialFlowSlot"


def is_material_flow_code(code: str | None) -> bool:
    return str(code or "") in MATERIAL_FLOW_CODES


def is_material_flow_field(field: CustomField) -> bool:
    return field.table_name == MATERIAL_FLOW_TABLE and is_material_flow_code(field.code)


def material_flow_default_label(code: str) -> str:
    index = MATERIAL_FLOW_CODES.index(code) + 1
    return f"扩展字段{index}"


async def ensure_material_flow_fields(tenant_id: int) -> list[CustomField]:
    """缺哪个补哪个。已软删的预置字段恢复，避免租户丢槽位。"""
    rows = await CustomField.filter(
        tenant_id=tenant_id,
        table_name=MATERIAL_FLOW_TABLE,
        code__in=list(MATERIAL_FLOW_CODES),
    )
    alive = {row.code: row for row in rows if row.deleted_at is None}
    deleted = {row.code: row for row in rows if row.deleted_at is not None}
    for index, code in enumerate(MATERIAL_FLOW_CODES, start=1):
        if code in alive:
            continue
        if code in deleted:
            row = deleted[code]
            row.deleted_at = None
            row.is_active = True
            config = dict(row.config or {})
            config[MATERIAL_FLOW_CONFIG_KEY] = index
            row.config = config
            await row.save(update_fields=["deleted_at", "is_active", "config", "updated_at"])
            alive[code] = row
            continue
        label = material_flow_default_label(code)
        try:
            row = await CustomField.create(
                tenant_id=tenant_id,
                name=label,
                code=code,
                table_name=MATERIAL_FLOW_TABLE,
                field_type="text",
                label=label,
                placeholder="请输入",
                is_required=False,
                is_searchable=True,
                is_sortable=False,
                sort_order=200 + index,
                is_active=True,
                config={MATERIAL_FLOW_CONFIG_KEY: index},
            )
        except IntegrityError:
            row = await CustomField.get(
                tenant_id=tenant_id,
                table_name=MATERIAL_FLOW_TABLE,
                code=code,
            )
            if row.deleted_at is not None:
                row.deleted_at = None
                row.is_active = True
                await row.save(update_fields=["deleted_at", "is_active", "updated_at"])
        alive[code] = row
    return [alive[code] for code in MATERIAL_FLOW_CODES]


async def material_flow_labels(tenant_id: int) -> dict[str, str]:
    rows = await ensure_material_flow_fields(tenant_id)
    return {row.code: (row.label or row.name or material_flow_default_label(row.code)) for row in rows}


async def save_material_flow_import_values(
    tenant_id: int,
    material_id: int,
    values: dict[str, str] | None,
) -> None:
    """导入创建物料时写入预置流转字段。空值不写。非 flow_1..flow_5 直接拒绝。"""
    if not values:
        return
    cleaned: dict[str, str] = {}
    for code, raw in values.items():
        if not is_material_flow_code(code):
            raise ValidationError(f"不能通过导入写入的字段: {code}")
        text = str(raw or "").strip()
        if text:
            cleaned[code] = text
    if not cleaned:
        return
    rows = await ensure_material_flow_fields(tenant_id)
    by_code = {row.code: row for row in rows}
    from core.services.business.custom_field_service import CustomFieldService

    await CustomFieldService.batch_set_field_values(
        tenant_id,
        MATERIAL_FLOW_TABLE,
        int(material_id),
        [
            {"field_uuid": str(by_code[code].uuid), "value": text}
            for code, text in cleaned.items()
        ],
    )


async def rename_material_flow_fields(tenant_id: int, labels: dict[str, str]) -> dict[str, str]:
    rows = await ensure_material_flow_fields(tenant_id)
    by_code = {row.code: row for row in rows}
    for code, raw in labels.items():
        if code not in by_code:
            raise ValidationError(f"不能改名的字段: {code}")
        label = str(raw or "").strip()
        if not label:
            raise ValidationError("字段名称不能为空")
        if len(label) > 100:
            raise ValidationError("字段名称不能超过100字")
        row = by_code[code]
        if row.label == label and row.name == label:
            continue
        row.label = label
        row.name = label
        await row.save(update_fields=["label", "name", "updated_at"])
    return {code: (by_code[code].label or by_code[code].name) for code in MATERIAL_FLOW_CODES}
