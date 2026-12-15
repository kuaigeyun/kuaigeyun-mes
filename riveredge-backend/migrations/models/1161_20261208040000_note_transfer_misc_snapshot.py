"""批次 6 财务（五）：票据 / 资金调拨 / 其他收支补币种与部门人员快照。

- 票据（notes）：一直没有币种与汇率，也没有经办部门与归属人员；补 currency_code / exchange_rate /
  部门 / 归属人员（应收侧=业务员、应付侧=采购员，随往来方主数据）/ 本方收付银行账户（建单可选，不回填）。
- 资金调拨（fund_transfers）：币种列已有（随账户解析），补汇率与经办部门。
- 其他收支（other_incomes / other_expenses / other_expense_applications）：补币种与汇率，
  与申请 → 支出单下推同币种。
- 存量回填只补空值：币种一律 CNY / 汇率 1（本位币兜底）；部门取制单人所在部门；
  票据归属人员随往来方主数据。
"""

from tortoise import BaseDBAsyncClient

_N = "apps_kuaicaiwu_notes"
_FT = "apps_kuaicaiwu_fund_transfers"
_OI = "apps_kuaicaiwu_other_incomes"
_OE = "apps_kuaicaiwu_other_expenses"
_OEA = "apps_kuaicaiwu_other_expense_applications"
_CU = "apps_master_data_customers"
_SU = "apps_master_data_suppliers"


async def upgrade(db: BaseDBAsyncClient) -> str:
    statements = [
        f'ALTER TABLE "{_N}" ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20) NULL',
        f'ALTER TABLE "{_N}" ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(18,6) NULL',
        f'ALTER TABLE "{_N}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL',
        f'ALTER TABLE "{_N}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL',
        f'ALTER TABLE "{_N}" ADD COLUMN IF NOT EXISTS "staff_id" INT NULL',
        f'ALTER TABLE "{_N}" ADD COLUMN IF NOT EXISTS "staff_name" VARCHAR(100) NULL',
        f'ALTER TABLE "{_N}" ADD COLUMN IF NOT EXISTS "bank_account_id" INT NULL',
        f'ALTER TABLE "{_N}" ADD COLUMN IF NOT EXISTS "bank_account_name" VARCHAR(100) NULL',
        f'ALTER TABLE "{_FT}" ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(18,6) NULL',
        f'ALTER TABLE "{_FT}" ADD COLUMN IF NOT EXISTS "department_id" INT NULL',
        f'ALTER TABLE "{_FT}" ADD COLUMN IF NOT EXISTS "department_name" VARCHAR(200) NULL',
        f'ALTER TABLE "{_OI}" ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20) NULL',
        f'ALTER TABLE "{_OI}" ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(18,6) NULL',
        f'ALTER TABLE "{_OE}" ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20) NULL',
        f'ALTER TABLE "{_OE}" ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(18,6) NULL',
        f'ALTER TABLE "{_OEA}" ADD COLUMN IF NOT EXISTS "currency_code" VARCHAR(20) NULL',
        f'ALTER TABLE "{_OEA}" ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(18,6) NULL',
        # ── 存量回填（只补空值）──
        # 币种：本位币兜底
        f"UPDATE {_N} SET currency_code = 'CNY', exchange_rate = 1 WHERE currency_code IS NULL",
        f"UPDATE {_FT} SET exchange_rate = 1 WHERE exchange_rate IS NULL AND currency = 'CNY'",
        f"UPDATE {_OI} SET currency_code = 'CNY', exchange_rate = 1 WHERE currency_code IS NULL",
        f"UPDATE {_OE} SET currency_code = 'CNY', exchange_rate = 1 WHERE currency_code IS NULL",
        f"UPDATE {_OEA} SET currency_code = 'CNY', exchange_rate = 1 WHERE currency_code IS NULL",
        # 部门：制单人所在部门
        f"""UPDATE {_N} r SET department_id = u.department_id, department_name = d.name
            FROM core_users u LEFT JOIN core_departments d ON d.id = u.department_id
            WHERE r.created_by = u.id AND r.department_id IS NULL AND u.department_id IS NOT NULL""",
        f"""UPDATE {_FT} r SET department_id = u.department_id, department_name = d.name
            FROM core_users u LEFT JOIN core_departments d ON d.id = u.department_id
            WHERE r.created_by = u.id AND r.department_id IS NULL AND u.department_id IS NOT NULL""",
        # 票据归属人员：随往来方主数据
        f"""UPDATE {_N} r SET staff_id = c.salesman_id, staff_name = c.salesman_name
            FROM {_CU} c
            WHERE r.direction = 'receivable' AND r.customer_id = c.id AND r.tenant_id = c.tenant_id
              AND r.staff_id IS NULL AND c.salesman_id IS NOT NULL""",
        f"""UPDATE {_N} r SET staff_id = sp.buyer_id, staff_name = sp.buyer_name
            FROM {_SU} sp
            WHERE r.direction = 'payable' AND r.supplier_id = sp.id AND r.tenant_id = sp.tenant_id
              AND r.staff_id IS NULL AND sp.buyer_id IS NOT NULL""",
    ]
    return ";\n".join(statements) + ";"


async def downgrade(db: BaseDBAsyncClient) -> list[str]:
    return [
        f'ALTER TABLE "{_OEA}" DROP COLUMN IF EXISTS "exchange_rate"',
        f'ALTER TABLE "{_OEA}" DROP COLUMN IF EXISTS "currency_code"',
        f'ALTER TABLE "{_OE}" DROP COLUMN IF EXISTS "exchange_rate"',
        f'ALTER TABLE "{_OE}" DROP COLUMN IF EXISTS "currency_code"',
        f'ALTER TABLE "{_OI}" DROP COLUMN IF EXISTS "exchange_rate"',
        f'ALTER TABLE "{_OI}" DROP COLUMN IF EXISTS "currency_code"',
        f'ALTER TABLE "{_FT}" DROP COLUMN IF EXISTS "department_name"',
        f'ALTER TABLE "{_FT}" DROP COLUMN IF EXISTS "department_id"',
        f'ALTER TABLE "{_FT}" DROP COLUMN IF EXISTS "exchange_rate"',
        f'ALTER TABLE "{_N}" DROP COLUMN IF EXISTS "bank_account_name"',
        f'ALTER TABLE "{_N}" DROP COLUMN IF EXISTS "bank_account_id"',
        f'ALTER TABLE "{_N}" DROP COLUMN IF EXISTS "staff_name"',
        f'ALTER TABLE "{_N}" DROP COLUMN IF EXISTS "staff_id"',
        f'ALTER TABLE "{_N}" DROP COLUMN IF EXISTS "department_name"',
        f'ALTER TABLE "{_N}" DROP COLUMN IF EXISTS "department_id"',
        f'ALTER TABLE "{_N}" DROP COLUMN IF EXISTS "exchange_rate"',
        f'ALTER TABLE "{_N}" DROP COLUMN IF EXISTS "currency_code"',
    ]
