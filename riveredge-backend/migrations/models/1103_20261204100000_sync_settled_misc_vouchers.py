"""同步存量已结清应付/应收对应的其他费用支出/收入状态为 Confirmed，并补齐付款/收款单据关联。

此前在应付账款/应收账款侧直接下推付款单/收款单完成核销结清时，未回写源其他费用支出/收入单的
status（仍停留在 Draft + 已审核，前端显示「待确认」），也未写入 other_expense -> payment /
other_income -> receipt 关联记录。

写路径已在 MiscVoucherFinanceBridge.sync_expense_status_from_payable /
sync_income_status_from_receivable 中闭环；本迁移一次性对齐历史存量数据。
"""

from tortoise import BaseDBAsyncClient


RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        UPDATE "apps_kuaicaiwu_other_expenses" AS e
           SET "status" = 'Confirmed'
          FROM "apps_kuaicaiwu_payables" AS p
         WHERE p."tenant_id" = e."tenant_id"
           AND p."source_type" = '其他费用支出'
           AND p."source_id" = e."id"
           AND p."deleted_at" IS NULL
           AND e."deleted_at" IS NULL
           AND e."status" NOT IN ('Confirmed', 'Cancelled')
           AND (
               p."status" = '已结清'
               OR (p."total_amount" > 0 AND p."remaining_amount" <= 0 AND p."paid_amount" > 0)
           );

        UPDATE "apps_kuaicaiwu_other_incomes" AS i
           SET "status" = 'Confirmed'
          FROM "apps_kuaicaiwu_receivables" AS r
         WHERE r."tenant_id" = i."tenant_id"
           AND r."source_type" = '其他费用收入'
           AND r."source_id" = i."id"
           AND r."deleted_at" IS NULL
           AND i."deleted_at" IS NULL
           AND i."status" NOT IN ('Confirmed', 'Cancelled')
           AND (
               r."status" = '已结清'
               OR (r."total_amount" > 0 AND r."remaining_amount" <= 0 AND r."received_amount" > 0)
           );

        INSERT INTO "apps_kuaizhizao_document_relations" (
            "uuid",
            "tenant_id",
            "source_type",
            "source_id",
            "source_code",
            "target_type",
            "target_id",
            "target_code",
            "relation_type",
            "relation_mode",
            "relation_desc",
            "created_by"
        )
        SELECT
            gen_random_uuid()::text,
            e."tenant_id",
            'other_expense',
            e."id",
            e."expense_code",
            'payment',
            pay."id",
            pay."payment_code",
            'source',
            'push',
            '其他费用支出确认付款',
            COALESCE(pay."updated_by", pay."created_by", e."updated_by", e."created_by")
        FROM (
            SELECT DISTINCT ON (s."tenant_id", s."debit_doc_id")
                s."tenant_id",
                s."debit_doc_id" AS payable_id,
                s."credit_doc_id" AS payment_id
            FROM "apps_kuaicaiwu_settlements" AS s
            WHERE s."debit_doc_type" = 'Payable'
              AND s."credit_doc_type" = 'Payment'
              AND s."is_active" = TRUE
              AND s."deleted_at" IS NULL
            ORDER BY s."tenant_id", s."debit_doc_id", s."id" DESC
        ) AS latest
        JOIN "apps_kuaicaiwu_payables" AS p
          ON p."tenant_id" = latest."tenant_id"
         AND p."id" = latest."payable_id"
         AND p."source_type" = '其他费用支出'
         AND p."deleted_at" IS NULL
        JOIN "apps_kuaicaiwu_other_expenses" AS e
          ON e."tenant_id" = p."tenant_id"
         AND e."id" = p."source_id"
         AND e."deleted_at" IS NULL
         AND e."status" = 'Confirmed'
        JOIN "apps_kuaicaiwu_payments" AS pay
          ON pay."tenant_id" = latest."tenant_id"
         AND pay."id" = latest."payment_id"
         AND pay."deleted_at" IS NULL
        WHERE NOT EXISTS (
            SELECT 1
            FROM "apps_kuaizhizao_document_relations" AS rel
            WHERE rel."tenant_id" = e."tenant_id"
              AND rel."source_type" = 'other_expense'
              AND rel."source_id" = e."id"
              AND rel."target_type" = 'payment'
              AND rel."deleted_at" IS NULL
        );

        INSERT INTO "apps_kuaizhizao_document_relations" (
            "uuid",
            "tenant_id",
            "source_type",
            "source_id",
            "source_code",
            "target_type",
            "target_id",
            "target_code",
            "relation_type",
            "relation_mode",
            "relation_desc",
            "created_by"
        )
        SELECT
            gen_random_uuid()::text,
            i."tenant_id",
            'other_income',
            i."id",
            i."income_code",
            'receipt',
            rec."id",
            rec."receipt_code",
            'source',
            'push',
            '其他费用收入确认收款',
            COALESCE(rec."updated_by", rec."created_by", i."updated_by", i."created_by")
        FROM (
            SELECT DISTINCT ON (s."tenant_id", s."debit_doc_id")
                s."tenant_id",
                s."debit_doc_id" AS receivable_id,
                s."credit_doc_id" AS receipt_id
            FROM "apps_kuaicaiwu_settlements" AS s
            WHERE s."debit_doc_type" = 'Receivable'
              AND s."credit_doc_type" = 'Receipt'
              AND s."is_active" = TRUE
              AND s."deleted_at" IS NULL
            ORDER BY s."tenant_id", s."debit_doc_id", s."id" DESC
        ) AS latest
        JOIN "apps_kuaicaiwu_receivables" AS r
          ON r."tenant_id" = latest."tenant_id"
         AND r."id" = latest."receivable_id"
         AND r."source_type" = '其他费用收入'
         AND r."deleted_at" IS NULL
        JOIN "apps_kuaicaiwu_other_incomes" AS i
          ON i."tenant_id" = r."tenant_id"
         AND i."id" = r."source_id"
         AND i."deleted_at" IS NULL
         AND i."status" = 'Confirmed'
        JOIN "apps_kuaicaiwu_receipts" AS rec
          ON rec."tenant_id" = latest."tenant_id"
         AND rec."id" = latest."receipt_id"
         AND rec."deleted_at" IS NULL
        WHERE NOT EXISTS (
            SELECT 1
            FROM "apps_kuaizhizao_document_relations" AS rel
            WHERE rel."tenant_id" = i."tenant_id"
              AND rel."source_type" = 'other_income'
              AND rel."source_id" = i."id"
              AND rel."target_type" = 'receipt'
              AND rel."deleted_at" IS NULL
        );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 存量状态与关联回填不可逆，降级不做任何事
    return "SELECT 1;"
