"""其他费用往来名称去掉下拉编码前缀。

保存曾把引用下拉的「编码 - 名称」写入往来名称。只改与主档完全一致的这一格式，改回主档名称。
同步改由该快照生成的应付供应商名称、应收客户名称。
"""

from tortoise import BaseDBAsyncClient


def _partner_name_fix(voucher: str, partner: str, *, kind: str) -> str:
    return f"""
    UPDATE {voucher} AS doc
    SET counterparty_name = btrim(partner.name)
    FROM {partner} AS partner
    WHERE doc.tenant_id = partner.tenant_id
      AND doc.counterparty_kind = '{kind}'
      AND doc.counterparty_id = partner.id
      AND doc.deleted_at IS NULL
      AND partner.deleted_at IS NULL
      AND btrim(COALESCE(partner.name, '')) <> ''
      AND btrim(COALESCE(doc.counterparty_name, '')) = btrim(partner.code) || ' - ' || btrim(partner.name);
    """


def _ledger_name_fix(
    ledger: str,
    partner: str,
    *,
    name_col: str,
    id_col: str,
    source_type: str,
) -> str:
    return f"""
    UPDATE {ledger} AS doc
    SET {name_col} = btrim(partner.name)
    FROM {partner} AS partner
    WHERE doc.tenant_id = partner.tenant_id
      AND doc.{id_col} = partner.id
      AND doc.deleted_at IS NULL
      AND partner.deleted_at IS NULL
      AND doc.source_type = '{source_type}'
      AND btrim(COALESCE(partner.name, '')) <> ''
      AND btrim(COALESCE(doc.{name_col}, '')) = btrim(partner.code) || ' - ' || btrim(partner.name);
    """


async def upgrade(db: BaseDBAsyncClient) -> str:
    supplier = "apps_master_data_suppliers"
    customer = "apps_master_data_customers"
    parts = [
        _partner_name_fix("apps_kuaicaiwu_other_expenses", supplier, kind="supplier"),
        _partner_name_fix("apps_kuaicaiwu_other_expenses", customer, kind="customer"),
        _partner_name_fix("apps_kuaicaiwu_other_incomes", supplier, kind="supplier"),
        _partner_name_fix("apps_kuaicaiwu_other_incomes", customer, kind="customer"),
        _partner_name_fix("apps_kuaicaiwu_other_expense_applications", supplier, kind="supplier"),
        _partner_name_fix("apps_kuaicaiwu_other_expense_applications", customer, kind="customer"),
        _ledger_name_fix(
            "apps_kuaicaiwu_payables",
            supplier,
            name_col="supplier_name",
            id_col="supplier_id",
            source_type="其他费用支出",
        ),
        _ledger_name_fix(
            "apps_kuaicaiwu_receivables",
            customer,
            name_col="customer_name",
            id_col="customer_id",
            source_type="其他费用收入",
        ),
    ]
    return "\n".join(parts)


async def downgrade(db: BaseDBAsyncClient) -> str:
    return ""
