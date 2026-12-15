"""批次 5 委外（一）更正：供应商联系人改按 contacts 明细首行回填。

迁移 1148 给工单委外 / 工序委外回填供应商联系人时读的是供应商表的 legacy 单联系人头字段
（contact_person / phone）。采购单据表头的既定真源是 contacts 明细（只认明细、禁止读头字段），
这里改成同一真源：只改「现值仍等于头字段」的行（即 1148 回填的值），没有明细行的供应商留空。
建单与保存（services / utils/outsource_document_header.py）已同步改为读 contacts 明细。
"""

from tortoise import BaseDBAsyncClient

_W = "apps_kuaizhizao_outsource_work_orders"
_O = "apps_kuaizhizao_outsource_orders"
_S = "apps_master_data_suppliers"

# 供应商 contacts 明细里第一条有联系人姓名的行
_FIRST_CONTACT = """
            LEFT JOIN LATERAL (
                SELECT NULLIF(btrim(c.ROW->>'contact_person'), '') AS person,
                       NULLIF(btrim(c.ROW->>'phone'), '') AS phone
                FROM jsonb_array_elements(
                    CASE WHEN jsonb_typeof(s.contacts) = 'array' THEN s.contacts ELSE '[]'::jsonb END
                ) c(ROW)
                WHERE NULLIF(btrim(COALESCE(c.ROW->>'contact_person', c.ROW->>'contactPerson')), '') IS NOT NULL
                LIMIT 1
            ) fc ON TRUE"""


def _statement(table: str) -> str:
    return f"""
        UPDATE "{table}" o
        SET supplier_contact = fc.person,
            supplier_phone = fc.phone
        FROM "{_S}" s{_FIRST_CONTACT}
        WHERE s.id = o.supplier_id
          AND o.supplier_contact IS NOT DISTINCT FROM NULLIF(btrim(s.contact_person), '')
          AND o.supplier_phone IS NOT DISTINCT FROM NULLIF(btrim(s.phone), '')"""


async def upgrade(db: BaseDBAsyncClient) -> str:
    return _statement(_W) + ";\n" + _statement(_O) + ";"


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 更正的是 1148 自己回填的值（头字段口径），无法区分后续人工改过的值，降级不做任何事
    return "SELECT 1;"
