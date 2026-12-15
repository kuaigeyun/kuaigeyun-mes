"""检验项结果行存量回填：已执行过方案检验的检验单按表头快照补建结果行。

迁移 1164 建了结果行表，但只有「换方案」才生成行、执行检验只更新已有的行，结果全库 0 行。
现在执行检验时补建并写入（quality_inspection_helpers.sync_inspection_result_lines_from_conduct），
这里把存量补齐：行 = 表头 other_checks / quality_characteristics 里 items 的每一项，结果取
conduct_step_results（已是人工判定与自动判定合并后的结论）或 legacy 的 conduct_item_results
（pass / fail），没有结果的项为 pending。该单已经有结果行的（换方案生成过）不动。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True

_LINES = "apps_kuaizhizao_quality_inspection_result_lines"

_SOURCES = (
    ("apps_kuaizhizao_incoming_inspections", "other_checks", "incoming"),
    ("apps_kuaizhizao_outsource_inspections", "other_checks", "outsource"),
    ("apps_kuaizhizao_process_inspections", "quality_characteristics", "process"),
    ("apps_kuaizhizao_finished_goods_inspections", "other_checks", "finished_goods"),
    ("apps_kuaizhizao_oqc_inspections", "other_checks", "oqc"),
    ("apps_kuaizhizao_quality_patrols", "other_checks", "patrol"),
)


def _statement(table: str, column: str, source_type: str) -> str:
    # 结果条目定位与 _step_conduct_key 一致：有 step_key 用 step_key，否则用序号；legacy 的值是 pass / fail 字符串
    return f"""
        INSERT INTO "{_LINES}" (
            uuid, tenant_id, source_doc_type, source_doc_id, line_no, step_key,
            inspection_item, inspection_method, acceptance_criteria, value_type, value_spec,
            sampling_type, recorded_value, result, remarks, created_by, updated_by
        )
        SELECT
            gen_random_uuid()::text,
            d.tenant_id,
            '{source_type}',
            d.id,
            (it.ord)::int + 1,
            NULLIF(btrim(COALESCE(it.item->>'step_key', '')), ''),
            COALESCE(
                NULLIF(left(btrim(COALESCE(it.item->>'inspection_item', it.item->>'name')), 200), ''),
                '检验项' || (it.ord + 1)
            ),
            NULLIF(left(btrim(COALESCE(it.item->>'inspection_method', '')), 200), ''),
            it.item->>'acceptance_criteria',
            COALESCE(NULLIF(left(it.item->>'value_type', 20), ''), 'boolean'),
            it.item->'value_spec',
            COALESCE(NULLIF(left(it.item->>'sampling_type', 20), ''), 'full'),
            CASE
                WHEN e.entry IS NULL THEN NULL
                ELSE jsonb_build_object(
                    'value', e.entry->'value',
                    'judgment', NULLIF(lower(e.entry->>'judgment'), ''),
                    'measurement', e.entry->'measurement'
                )
            END,
            COALESCE(NULLIF(lower(e.entry->>'judgment'), ''), 'pending'),
            NULLIF(e.entry->>'remarks', ''),
            d.updated_by,
            d.updated_by
        FROM "{table}" d
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE
                WHEN jsonb_typeof(d.{column}->'items') = 'array' THEN d.{column}->'items'
                ELSE '[]'::jsonb
            END
        ) WITH ORDINALITY AS it(item, ord)
        CROSS JOIN LATERAL (SELECT NULLIF(it.item->>'step_key', '') AS step_key) s
        CROSS JOIN LATERAL (
            SELECT CASE
                WHEN jsonb_typeof(d.{column}->'conduct_step_results'->s.step_key) = 'object'
                    THEN d.{column}->'conduct_step_results'->s.step_key
                WHEN jsonb_typeof(d.{column}->'conduct_step_results'->it.ord::text) = 'object'
                    THEN d.{column}->'conduct_step_results'->it.ord::text
                WHEN jsonb_typeof(
                    d.{column}->'conduct_item_results'->COALESCE(s.step_key, it.ord::text)
                ) = 'object'
                    THEN d.{column}->'conduct_item_results'->COALESCE(s.step_key, it.ord::text)
                WHEN lower(COALESCE(
                    d.{column}->'conduct_item_results'->>COALESCE(s.step_key, it.ord::text), ''
                )) IN ('pass', 'fail', 'na')
                    THEN jsonb_build_object(
                        'judgment',
                        lower(d.{column}->'conduct_item_results'->>COALESCE(s.step_key, it.ord::text))
                    )
                WHEN jsonb_typeof(d.{column}->'conduct_item_results'->it.ord::text) = 'object'
                    THEN d.{column}->'conduct_item_results'->it.ord::text
                WHEN lower(COALESCE(d.{column}->'conduct_item_results'->>it.ord::text, '')) IN ('pass', 'fail', 'na')
                    THEN jsonb_build_object(
                        'judgment', lower(d.{column}->'conduct_item_results'->>it.ord::text)
                    )
                ELSE NULL
            END AS entry
        ) e
        WHERE d.deleted_at IS NULL
          AND NOT EXISTS (
              SELECT 1
              FROM "{_LINES}" l
              WHERE l.tenant_id = d.tenant_id
                AND l.source_doc_type = '{source_type}'
                AND l.source_doc_id = d.id
                AND l.deleted_at IS NULL
          )"""


async def upgrade(db: BaseDBAsyncClient) -> str:
    return ";\n".join(_statement(table, column, source) for table, column, source in _SOURCES) + ";"


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 结果行是从表头快照派生的数据，回填后新执行检验的单据也会写行，无法区分；行表不影响业务流转，降级不清
    return "SELECT 1;"
