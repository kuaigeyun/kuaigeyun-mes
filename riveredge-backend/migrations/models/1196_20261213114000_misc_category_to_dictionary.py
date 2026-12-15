"""把其他收入/支出类别迁入数据字典，并去掉独立类别表与菜单。"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

_INCOME_PRESETS = (
    (10, "政府补助", "GOVT_SUBSIDY"),
    (20, "废品变卖", "SCRAP_SALE"),
    (30, "利息收入", "INTEREST"),
    (40, "租赁收入", "RENT_INCOME"),
    (900, "其他收入", "OTHER_INCOME"),
)

_EXPENSE_PRESETS = (
    (10, "办公费", "OFFICE"),
    (20, "差旅费", "TRAVEL"),
    (30, "业务招待费", "ENTERTAIN"),
    (40, "福利费", "WELFARE"),
    (900, "其他支出", "OTHER_EXPENSE"),
)


def _ensure_dictionary(code: str, name: str, description: str) -> str:
    return f"""
        INSERT INTO core_data_dictionaries (
            uuid, tenant_id, name, code, description, is_system, is_active, created_at, updated_at
        )
        SELECT
            gen_random_uuid()::text,
            t.id,
            '{name}',
            '{code}',
            '{description}',
            TRUE,
            TRUE,
            NOW(),
            NOW()
        FROM infra_tenants t
        WHERE NOT EXISTS (
            SELECT 1 FROM core_data_dictionaries d
            WHERE d.tenant_id = t.id
              AND d.code = '{code}'
              AND d.deleted_at IS NULL
        );
    """


def _copy_categories(source_table: str, dictionary_code: str) -> str:
    return f"""
        INSERT INTO core_dictionary_items (
            uuid, tenant_id, dictionary_id, label, value, sort_order, is_active, created_at, updated_at
        )
        SELECT
            gen_random_uuid()::text,
            src.tenant_id,
            d.id,
            left(btrim(src.name), 100),
            left(btrim(src.code), 100),
            COALESCE(src.sort_order, 0),
            COALESCE(src.is_active, TRUE),
            NOW(),
            NOW()
        FROM (
            SELECT DISTINCT ON (tenant_id, code)
                tenant_id, code, name, sort_order, is_active
            FROM {source_table}
            WHERE deleted_at IS NULL
              AND btrim(COALESCE(code, '')) <> ''
              AND btrim(COALESCE(name, '')) <> ''
            ORDER BY tenant_id, code, id DESC
        ) src
        JOIN core_data_dictionaries d
          ON d.tenant_id = src.tenant_id
         AND d.code = '{dictionary_code}'
         AND d.deleted_at IS NULL
        WHERE NOT EXISTS (
            SELECT 1 FROM core_dictionary_items i
            WHERE i.tenant_id = src.tenant_id
              AND i.dictionary_id = d.id
              AND i.value = left(btrim(src.code), 100)
        );
    """


def _seed_missing(dictionary_code: str, presets: tuple[tuple[int, str, str], ...]) -> str:
    parts: list[str] = []
    for sort_order, label, value in presets:
        parts.append(
            f"""
        INSERT INTO core_dictionary_items (
            uuid, tenant_id, dictionary_id, label, value, sort_order, is_active, created_at, updated_at
        )
        SELECT
            gen_random_uuid()::text,
            d.tenant_id,
            d.id,
            '{label}',
            '{value}',
            {sort_order},
            TRUE,
            NOW(),
            NOW()
        FROM core_data_dictionaries d
        WHERE d.code = '{dictionary_code}'
          AND d.deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM core_dictionary_items i
            WHERE i.tenant_id = d.tenant_id
              AND i.dictionary_id = d.id
              AND i.value = '{value}'
          );
            """
        )
    return "\n".join(parts)


async def upgrade(db: BaseDBAsyncClient) -> str:
    return f"""
        ALTER TABLE "apps_kuaicaiwu_other_income_lines"
            ALTER COLUMN "category_code" TYPE VARCHAR(100);
        ALTER TABLE "apps_kuaicaiwu_other_expense_lines"
            ALTER COLUMN "category_code" TYPE VARCHAR(100);
        ALTER TABLE "apps_kuaicaiwu_other_expense_application_lines"
            ALTER COLUMN "category_code" TYPE VARCHAR(100);

        {_ensure_dictionary("MISC_INCOME_CATEGORY", "其他收入类别", "其他费用收入的收支类别")}
        {_ensure_dictionary("MISC_EXPENSE_CATEGORY", "其他支出类别", "其他费用支出的收支类别")}
        {_copy_categories("apps_kuaicaiwu_misc_income_categories", "MISC_INCOME_CATEGORY")}
        {_copy_categories("apps_kuaicaiwu_misc_expense_categories", "MISC_EXPENSE_CATEGORY")}
        {_seed_missing("MISC_INCOME_CATEGORY", _INCOME_PRESETS)}
        {_seed_missing("MISC_EXPENSE_CATEGORY", _EXPENSE_PRESETS)}

        UPDATE core_menus
        SET is_active = FALSE,
            deleted_at = NOW(),
            updated_at = NOW()
        WHERE deleted_at IS NULL
          AND path LIKE '%/finance-management/finance-misc-categories';

        DROP TABLE IF EXISTS "apps_kuaicaiwu_misc_income_categories";
        DROP TABLE IF EXISTS "apps_kuaicaiwu_misc_expense_categories";
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE TABLE IF NOT EXISTS "apps_kuaicaiwu_misc_income_categories" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" UUID NOT NULL UNIQUE,
            "tenant_id" INT NOT NULL,
            "code" VARCHAR(50) NOT NULL,
            "name" VARCHAR(200) NOT NULL,
            "is_active" BOOL NOT NULL DEFAULT TRUE,
            "default_gl_account_code" VARCHAR(20),
            "sort_order" INT NOT NULL DEFAULT 0,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ
        );
        CREATE TABLE IF NOT EXISTS "apps_kuaicaiwu_misc_expense_categories" (
            "id" SERIAL NOT NULL PRIMARY KEY,
            "uuid" UUID NOT NULL UNIQUE,
            "tenant_id" INT NOT NULL,
            "code" VARCHAR(50) NOT NULL,
            "name" VARCHAR(200) NOT NULL,
            "is_active" BOOL NOT NULL DEFAULT TRUE,
            "default_gl_account_code" VARCHAR(20),
            "sort_order" INT NOT NULL DEFAULT 0,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "deleted_at" TIMESTAMPTZ
        );
    """
