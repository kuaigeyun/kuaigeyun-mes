"""加载快制造打印模板预设到租户。

约定：库内 PrintTemplate.content 为版式唯一真源。
预设在「租户尚无该 code」时创建。

升级：exact code 匹配的预置若尚非可视化（无 designer_schema.blocks，
或仍为 asset_card_table），用当前可视化预置覆盖 content/config。
用户自建的 code_001 等后缀模板不覆盖。
"""

from __future__ import annotations

import copy

from loguru import logger

from apps.kuaizhizao.print.preset_templates import KUAIZHIZAO_PRESET_PRINT_TEMPLATES
from apps.kuaizhizao.print.red_voucher_presets import (
    is_kuaizhizao_red_voucher_print_template,
    is_purchase_receipt_red_voucher_template,
    patch_purchase_receipt_red_voucher_html,
    patch_purchase_receipt_red_voucher_schema,
    recompile_designer_schema,
)
from core.models.print_template import PrintTemplate
from core.schemas.print_template import PrintTemplateCreate
from core.services.print.print_template_service import PrintTemplateService
from core.services.print.print_template_visual import is_visual_designer_config


async def _upgrade_non_visual_builtin_preset(tenant_id: int, item: dict) -> bool:
    """将 exact-code 预置从纯 HTML / 旧资产卡模式升级为可视化预设。"""
    code = str(item.get("code") or "").strip().upper()
    if not code:
        return False
    tpl = await PrintTemplate.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
        code=code,
    ).first()
    if not tpl or is_visual_designer_config(tpl.config):
        return False
    tpl.name = item["name"]
    tpl.description = item.get("description")
    tpl.content = item["content"]
    tpl.config = item.get("config")
    tpl.is_active = item.get("is_active", True)
    if item.get("is_default") is not None:
        tpl.is_default = bool(item.get("is_default"))
    await tpl.save()
    logger.info("已升级打印模板为可视化: tenant={} code={}", tenant_id, code)
    return True


async def upgrade_purchase_receipt_red_voucher_templates(tenant_id: int) -> int:
    """红框凭证：采购入库库位列/标题简称等 HTML 修补（幂等）。"""
    return await upgrade_kuaizhizao_red_voucher_print_templates(tenant_id)


async def upgrade_kuaizhizao_red_voucher_print_templates(tenant_id: int) -> int:
    """三份红框凭证（入库/其他出库/生产领料）：库位列与 v4 版式（标题简称在库内 HTML 直接维护）。"""
    upgraded = 0
    templates = await PrintTemplate.filter(tenant_id=tenant_id, deleted_at__isnull=True).all()
    for tpl in templates:
        config_raw = tpl.config
        if not isinstance(config_raw, dict):
            continue
        if not is_kuaizhizao_red_voucher_print_template(
            name=tpl.name,
            code=tpl.code,
            config=config_raw,
        ):
            continue
        schema = config_raw.get("designer_schema")
        if not isinstance(schema, dict):
            continue
        schema_copy = dict(schema)
        blocks = schema_copy.get("blocks")
        if isinstance(blocks, list):
            schema_copy["blocks"] = [dict(b) if isinstance(b, dict) else b for b in blocks]

        schema_changed = False
        content_html_changed = False
        is_purchase_red = is_purchase_receipt_red_voucher_template(
            name=tpl.name,
            code=tpl.code,
            config=config_raw,
        )
        if is_purchase_red:
            schema_changed = patch_purchase_receipt_red_voucher_schema(schema_copy)
            next_content, content_html_changed = patch_purchase_receipt_red_voucher_html(
                str(tpl.content or "")
            )
            if content_html_changed:
                tpl.content = next_content
                for blk in schema_copy.get("blocks") or []:
                    if (
                        isinstance(blk, dict)
                        and blk.get("type") == "text"
                        and isinstance(blk.get("content"), str)
                    ):
                        blk["content"] = next_content
                        schema_changed = True
                        break

        if not (schema_changed or content_html_changed):
            continue

        text_body: str | None = None
        for blk in schema_copy.get("blocks") or []:
            if (
                isinstance(blk, dict)
                and blk.get("type") == "text"
                and isinstance(blk.get("content"), str)
                and blk.get("content").strip()
            ):
                text_body = str(blk["content"])
                break
        if text_body is not None:
            tpl.content = text_body
        else:
            try:
                tpl.content = recompile_designer_schema(schema_copy)
            except Exception as e:
                logger.warning(
                    "编译红框打印模板失败 tenant={} code={}: {}",
                    tenant_id,
                    tpl.code,
                    e,
                )
                continue

        next_config = dict(config_raw)
        next_config["designer_schema"] = schema_copy
        tpl.config = next_config
        await tpl.save()
        upgraded += 1
        logger.info(
            "已升级红框打印模板 tenant={} code={}",
            tenant_id,
            tpl.code,
        )
    return upgraded


def patch_purchase_requisition_print_line_no(schema: dict) -> bool:
    """采购申请明细表缺行号时插到第一列。已有 line_no 则不改。"""
    changed = False

    def visit(block: dict) -> None:
        nonlocal changed
        if block.get("type") != "detail_table":
            return
        if str(block.get("collection") or "items") != "items":
            return
        columns = block.get("columns")
        if not isinstance(columns, list):
            return
        if any(isinstance(col, dict) and col.get("key") == "line_no" for col in columns):
            return
        block["columns"] = [{"key": "line_no", "label": "行号", "type": "text"}, *columns]
        changed = True

    def walk(blocks: object) -> None:
        if not isinstance(blocks, list):
            return
        for block in blocks:
            if not isinstance(block, dict):
                continue
            visit(block)
            walk(block.get("blocks"))
            cols = block.get("cols")
            if isinstance(cols, list):
                for col in cols:
                    if isinstance(col, dict):
                        walk(col.get("blocks"))

    walk(schema.get("blocks"))
    return changed


async def upgrade_purchase_requisition_print_line_no(tenant_id: int) -> int:
    """已落地的采购申请打印模板补行号列，并重编译版式。"""
    from apps.kuaizhizao.print.red_voucher_presets import recompile_designer_schema

    upgraded = 0
    templates = await PrintTemplate.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
        config__contains={"document_type": "purchase_requisition"},
    ).all()
    for tpl in templates:
        config_raw = tpl.config
        if not isinstance(config_raw, dict):
            continue
        schema = config_raw.get("designer_schema")
        if not isinstance(schema, dict):
            continue
        schema_copy = copy.deepcopy(schema)
        if not patch_purchase_requisition_print_line_no(schema_copy):
            continue
        try:
            tpl.content = recompile_designer_schema(schema_copy)
        except Exception as e:
            logger.warning(
                "编译采购申请打印模板失败 tenant={} code={}: {}",
                tenant_id,
                tpl.code,
                e,
            )
            continue
        next_config = dict(config_raw)
        next_config["designer_schema"] = schema_copy
        tpl.config = next_config
        await tpl.save()
        upgraded += 1
        logger.info("采购申请打印模板已补行号 tenant={} code={}", tenant_id, tpl.code)
    return upgraded


_PO_PRINT_TOTALS = "总数量：{{ total_quantity | number }}    总金额：{{ total_amount | money }}"
_PO_PRINT_TOTALS_WITH_INCLUSIVE = (
    _PO_PRINT_TOTALS + "    含税金额：{{ tax_inclusive_amount | money }}"
)
# 采购订单合计只展示数量与含税金额，不再露出未税总金额
_PO_PRINT_TOTALS_QTY_INCLUSIVE_ONLY = (
    "总数量：{{ total_quantity | number }}    含税金额：{{ tax_inclusive_amount | money }}"
)


def _set_style_font_size(block: dict, font_size: str) -> bool:
    style = block.get("style")
    if not isinstance(style, dict):
        block["style"] = {"fontSize": font_size}
        return True
    if str(style.get("fontSize") or "") == font_size:
        return False
    block["style"] = {**style, "fontSize": font_size}
    return True


def patch_purchase_order_print_header_and_type(schema: dict) -> bool:
    """采购订单：基本信息去掉采购员；统一标题/正文/明细/签核字号。"""
    from apps.kuaizhizao.print.designer_presets import (
        PRINT_BODY_FONT_SIZE,
        PRINT_FOOTER_FONT_SIZE,
        PRINT_TITLE_FONT_SIZE,
    )

    changed = False

    def visit(block: dict, *, in_sign_row: bool = False) -> None:
        nonlocal changed
        blk_type = str(block.get("type") or "")
        if blk_type == "field" and str(block.get("key") or "") == "purchaser_name":
            # 由调用方在 columns.blocks 列表里删除；此处仅标记
            return
        if blk_type == "text":
            content = str(block.get("content") or "").strip()
            if content == "采购订单" or (
                block.get("tag") == "h1" and "采购订单" in content and "{{" not in content
            ):
                if _set_style_font_size(block, PRINT_TITLE_FONT_SIZE):
                    changed = True
            elif content in ("基本信息", "明细", "备注"):
                if _set_style_font_size(block, PRINT_BODY_FONT_SIZE):
                    changed = True
            elif content.startswith("总数量："):
                if _set_style_font_size(block, PRINT_BODY_FONT_SIZE):
                    changed = True
            elif content.startswith("本单据由系统自动生成"):
                if _set_style_font_size(block, PRINT_FOOTER_FONT_SIZE):
                    changed = True
            elif in_sign_row or content.startswith(("采购员：", "审核人：", "供应商确认：")):
                if _set_style_font_size(block, PRINT_BODY_FONT_SIZE):
                    changed = True
        elif blk_type == "field":
            if _set_style_font_size(block, PRINT_BODY_FONT_SIZE):
                changed = True
        elif blk_type == "seal_overlay":
            if _set_style_font_size(block, PRINT_BODY_FONT_SIZE):
                changed = True
        elif blk_type == "detail_table":
            table_style = block.get("tableStyle")
            if not isinstance(table_style, dict):
                block["tableStyle"] = {"fontSize": PRINT_BODY_FONT_SIZE}
                changed = True
            elif str(table_style.get("fontSize") or "") != PRINT_BODY_FONT_SIZE:
                block["tableStyle"] = {**table_style, "fontSize": PRINT_BODY_FONT_SIZE}
                changed = True

    def walk(blocks: object, *, in_sign_row: bool = False) -> None:
        nonlocal changed
        if not isinstance(blocks, list):
            return
        i = 0
        while i < len(blocks):
            block = blocks[i]
            if not isinstance(block, dict):
                i += 1
                continue
            # 基本信息区：删掉采购员字段（签核行保留）
            if (
                not in_sign_row
                and block.get("type") == "field"
                and str(block.get("key") or "") == "purchaser_name"
            ):
                del blocks[i]
                changed = True
                continue
            sign_here = in_sign_row or (
                block.get("type") == "columns"
                and any(
                    isinstance(col, dict)
                    and any(
                        isinstance(b, dict)
                        and (
                            str(b.get("content") or "").startswith("采购员：")
                            or str(b.get("content") or "").startswith("审核人：")
                            or str(b.get("content") or "").startswith("供应商确认：")
                        )
                        for b in (col.get("blocks") or [])
                    )
                    for col in (block.get("cols") or [])
                )
            )
            visit(block, in_sign_row=sign_here)
            walk(block.get("blocks"), in_sign_row=sign_here)
            cols = block.get("cols")
            if isinstance(cols, list):
                for col in cols:
                    if isinstance(col, dict):
                        walk(col.get("blocks"), in_sign_row=sign_here)
            i += 1

    walk(schema.get("blocks"))
    return changed


def patch_purchase_order_print_tax_inclusive_amount(schema: dict) -> bool:
    """采购订单明细对齐：数量、含税单价、含税金额（替换旧「单价/金额」列）。"""
    changed = False

    def visit(block: dict) -> None:
        nonlocal changed
        if block.get("type") == "detail_table" and str(block.get("collection") or "items") == "items":
            columns = block.get("columns")
            if not isinstance(columns, list):
                return
            has_incl_unit = any(
                isinstance(col, dict) and col.get("key") == "tax_inclusive_unit_price"
                for col in columns
            )
            next_columns: list = []
            for col in columns:
                if not isinstance(col, dict):
                    next_columns.append(col)
                    continue
                key = str(col.get("key") or "")
                label = str(col.get("label") or "")
                if key == "ordered_quantity" and label == "采购数量":
                    col = {**col, "label": "数量"}
                    changed = True
                elif key == "unit_price" and label in ("单价", "含税单价"):
                    col = {
                        **col,
                        "key": "tax_inclusive_unit_price",
                        "label": "含税单价",
                    }
                    has_incl_unit = True
                    changed = True
                elif key == "total_amount" and label == "金额":
                    # 与含税金额并排易混，改为只保留含税金额
                    changed = True
                    continue
                next_columns.append(col)

            if not has_incl_unit:
                insert_at = next(
                    (
                        index + 1
                        for index, col in enumerate(next_columns)
                        if isinstance(col, dict) and col.get("key") == "ordered_quantity"
                    ),
                    len(next_columns),
                )
                next_columns.insert(
                    insert_at,
                    {
                        "key": "tax_inclusive_unit_price",
                        "label": "含税单价",
                        "type": "text",
                    },
                )
                changed = True
                has_incl_unit = True

            if not any(
                isinstance(col, dict) and col.get("key") == "tax_inclusive_amount"
                for col in next_columns
            ):
                insert_at = next(
                    (
                        index + 1
                        for index, col in enumerate(next_columns)
                        if isinstance(col, dict)
                        and col.get("key")
                        in ("tax_inclusive_unit_price", "total_amount", "unit_price")
                    ),
                    len(next_columns),
                )
                next_columns.insert(
                    insert_at,
                    {"key": "tax_inclusive_amount", "label": "含税金额", "type": "text"},
                )
                changed = True

            if next_columns != columns:
                block["columns"] = next_columns
                changed = True
        if block.get("type") == "text":
            content = str(block.get("content") or "")
            if content in (_PO_PRINT_TOTALS, _PO_PRINT_TOTALS_WITH_INCLUSIVE) or (
                content.startswith("总数量：")
                and "总金额：{{ total_amount" in content
                and "tax_inclusive_amount" in content
            ):
                if content != _PO_PRINT_TOTALS_QTY_INCLUSIVE_ONLY:
                    block["content"] = _PO_PRINT_TOTALS_QTY_INCLUSIVE_ONLY
                    changed = True

    def walk(blocks: object) -> None:
        if not isinstance(blocks, list):
            return
        for block in blocks:
            if not isinstance(block, dict):
                continue
            visit(block)
            walk(block.get("blocks"))
            cols = block.get("cols")
            if isinstance(cols, list):
                for col in cols:
                    if isinstance(col, dict):
                        walk(col.get("blocks"))

    walk(schema.get("blocks"))
    return changed


async def upgrade_purchase_order_print_tax_inclusive_amount(tenant_id: int) -> int:
    """已落地的采购订单打印模板对齐数量/含税单价/含税金额，并重编译版式。"""
    from apps.kuaizhizao.print.red_voucher_presets import recompile_designer_schema

    upgraded = 0
    templates = await PrintTemplate.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
        config__contains={"document_type": "purchase_order"},
    ).all()
    for tpl in templates:
        config_raw = tpl.config
        if not isinstance(config_raw, dict):
            continue
        schema = config_raw.get("designer_schema")
        if not isinstance(schema, dict):
            continue
        schema_copy = copy.deepcopy(schema)
        columns_changed = patch_purchase_order_print_tax_inclusive_amount(schema_copy)
        layout_changed = patch_purchase_order_print_header_and_type(schema_copy)
        if not columns_changed and not layout_changed:
            continue
        try:
            tpl.content = recompile_designer_schema(schema_copy)
        except Exception as e:
            logger.warning(
                "编译采购订单打印模板失败 tenant={} code={}: {}",
                tenant_id,
                tpl.code,
                e,
            )
            continue
        next_config = dict(config_raw)
        next_config["designer_schema"] = schema_copy
        tpl.config = next_config
        await tpl.save()
        upgraded += 1
        logger.info(
            "采购订单打印模板已升级版式/明细 tenant={} code={}",
            tenant_id,
            tpl.code,
        )
    return upgraded


def patch_print_sign_field_bindings(schema: dict) -> bool:
    """签核栏静态下划线改为绑定采购人/审核人等字段。

    覆盖 seal_overlay 与纯 text（部分存量模板签核行是 text 而非签章叠放）。
    """
    import re

    from apps.kuaizhizao.print.designer_presets import (
        SIGN_LABEL_FIELD_KEYS,
        sign_label_content,
    )

    blank_re = re.compile(
        r"^("
        + "|".join(re.escape(label) for label in SIGN_LABEL_FIELD_KEYS)
        + r")：_{3,}\s*$"
    )
    changed = False

    def visit(block: dict) -> None:
        nonlocal changed
        blk_type = str(block.get("type") or "")
        if blk_type not in ("seal_overlay", "text"):
            return
        content = str(block.get("content") or "").strip()
        if not content or "{{" in content:
            return
        match = blank_re.match(content)
        if not match:
            return
        label = match.group(1)
        next_content = sign_label_content(label)
        if next_content == content:
            return
        block["content"] = next_content
        changed = True

    def walk(blocks: object) -> None:
        if not isinstance(blocks, list):
            return
        for block in blocks:
            if not isinstance(block, dict):
                continue
            visit(block)
            walk(block.get("blocks"))
            cols = block.get("cols")
            if isinstance(cols, list):
                for col in cols:
                    if isinstance(col, dict):
                        walk(col.get("blocks"))

    walk(schema.get("blocks"))
    return changed


async def upgrade_print_sign_field_bindings(tenant_id: int) -> int:
    """已落地可视化打印模板：签核栏绑定采购人/审核人等姓名字段并重编译。"""
    from apps.kuaizhizao.print.red_voucher_presets import recompile_designer_schema

    upgraded = 0
    templates = await PrintTemplate.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
    ).all()
    for tpl in templates:
        config_raw = tpl.config
        if not isinstance(config_raw, dict):
            continue
        if not is_visual_designer_config(config_raw):
            continue
        schema = config_raw.get("designer_schema")
        if not isinstance(schema, dict):
            continue
        schema_copy = copy.deepcopy(schema)
        if not patch_print_sign_field_bindings(schema_copy):
            continue
        try:
            tpl.content = recompile_designer_schema(schema_copy)
        except Exception as e:
            logger.warning(
                "编译签核栏打印模板失败 tenant={} code={}: {}",
                tenant_id,
                tpl.code,
                e,
            )
            continue
        next_config = dict(config_raw)
        next_config["designer_schema"] = schema_copy
        tpl.config = next_config
        await tpl.save()
        upgraded += 1
        logger.info("打印模板签核栏已绑定姓名字段 tenant={} code={}", tenant_id, tpl.code)
    return upgraded


def patch_quotation_print_valid_until(schema: dict) -> bool:
    """报价单基本信息补报价有效期。已有 valid_until 时只把旧标题「有效期至」改成「报价有效期」。"""
    changed = False
    found = False

    def walk(blocks: object, *, insert: bool) -> bool:
        nonlocal changed, found
        if not isinstance(blocks, list):
            return False
        for index, block in enumerate(list(blocks)):
            if not isinstance(block, dict):
                continue
            if block.get("type") == "field" and block.get("key") == "valid_until":
                found = True
                if block.get("label") == "有效期至":
                    block["label"] = "报价有效期"
                    changed = True
            if insert and not found and block.get("type") == "field" and block.get("key") == "quotation_date":
                blocks.insert(
                    index + 1,
                    {
                        "id": "fld-quotation-valid-until",
                        "type": "field",
                        "key": "valid_until",
                        "label": "报价有效期",
                        "showLabel": True,
                    },
                )
                found = True
                changed = True
                return True
            if walk(block.get("blocks"), insert=insert):
                return True
            cols = block.get("cols")
            if isinstance(cols, list):
                for col in cols:
                    if isinstance(col, dict) and walk(col.get("blocks"), insert=insert):
                        return True
        return False

    walk(schema.get("blocks"), insert=False)
    if not found:
        walk(schema.get("blocks"), insert=True)
    return changed


async def upgrade_quotation_print_valid_until(tenant_id: int) -> int:
    """已落地的报价单打印模板补报价有效期，并重编译版式。"""
    from apps.kuaizhizao.print.red_voucher_presets import recompile_designer_schema

    upgraded = 0
    templates = await PrintTemplate.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
        config__contains={"document_type": "quotation"},
    ).all()
    for tpl in templates:
        config_raw = tpl.config
        if not isinstance(config_raw, dict):
            continue
        schema = config_raw.get("designer_schema")
        if not isinstance(schema, dict):
            continue
        schema_copy = copy.deepcopy(schema)
        if not patch_quotation_print_valid_until(schema_copy):
            continue
        try:
            tpl.content = recompile_designer_schema(schema_copy)
        except Exception as e:
            logger.warning(
                "编译报价单打印模板失败 tenant={} code={}: {}",
                tenant_id,
                tpl.code,
                e,
            )
            continue
        next_config = dict(config_raw)
        next_config["designer_schema"] = schema_copy
        tpl.config = next_config
        await tpl.save()
        upgraded += 1
        logger.info("报价单打印模板已补报价有效期 tenant={} code={}", tenant_id, tpl.code)
    return upgraded


async def load_kuaizhizao_print_template_presets(tenant_id: int) -> int:
    """按 code 去重：创建缺失模板；非可视化预置可升级一次。"""
    created = 0
    for item in KUAIZHIZAO_PRESET_PRINT_TEMPLATES:
        base_code = str(item["code"]).strip().upper()
        if await PrintTemplateService.preset_code_family_exists(tenant_id, base_code):
            try:
                if await _upgrade_non_visual_builtin_preset(tenant_id, item):
                    created += 1
            except Exception as e:
                logger.warning("升级快制造打印模板 {} 失败: {}", item["code"], e)
            continue
        try:
            data = PrintTemplateCreate(
                name=item["name"],
                code=item["code"],
                type=item["type"],
                description=item.get("description"),
                content=item["content"],
                config=item.get("config"),
                is_active=item.get("is_active", True),
                is_default=item.get("is_default", False),
            )
            await PrintTemplateService.create_print_template(tenant_id, data)
            created += 1
        except Exception as e:
            logger.warning("创建快制造打印模板 {} 失败: {}", item["code"], e)
    try:
        created += await upgrade_purchase_receipt_red_voucher_templates(tenant_id)
    except Exception as e:
        logger.warning("升级采购入库红框打印模板失败 tenant={}: {}", tenant_id, e)
    try:
        created += await upgrade_purchase_requisition_print_line_no(tenant_id)
    except Exception as e:
        logger.warning("升级采购申请打印行号失败 tenant={}: {}", tenant_id, e)
    try:
        created += await upgrade_purchase_order_print_tax_inclusive_amount(tenant_id)
    except Exception as e:
        logger.warning("升级采购订单打印含税金额失败 tenant={}: {}", tenant_id, e)
    try:
        created += await upgrade_print_sign_field_bindings(tenant_id)
    except Exception as e:
        logger.warning("升级打印签核栏姓名绑定失败 tenant={}: {}", tenant_id, e)
    try:
        created += await upgrade_quotation_print_valid_until(tenant_id)
    except Exception as e:
        logger.warning("升级报价单打印有效期失败 tenant={}: {}", tenant_id, e)
    return created
