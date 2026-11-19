"""One-off: list purchase receipt print templates for tenants (prod ops)."""
import asyncio
import os
import sys

from dotenv import load_dotenv

BACKEND_ROOT = os.environ.get("RIVEREDGE_BACKEND_ROOT", "/home/ubuntu/kuaigeyun/riveredge-backend")
load_dotenv(os.path.join(BACKEND_ROOT, ".env"))

sys.path.insert(0, os.path.join(BACKEND_ROOT, "src"))

from tortoise import Tortoise

from infra.infrastructure.database.database import TORTOISE_ORM


async def main() -> None:
    tenant_ids = tuple(int(x) for x in (sys.argv[1:] or ["2", "3", "4", "5"]))
    await Tortoise.init(config=TORTOISE_ORM)
    conn = Tortoise.get_connection("default")
    for tid in tenant_ids:
        rows = await conn.execute_query_dict(
            """
            SELECT id, tenant_id, code, name, uuid, is_default, is_active,
                   LENGTH(content) AS content_len,
                   config->>'document_type' AS doc_type,
                   config->'designer_schema'->>'preset_kind' AS preset_kind
            FROM core_print_templates
            WHERE tenant_id = $1 AND deleted_at IS NULL
              AND (
                code ILIKE '%PURCHASE%'
                OR config::text ILIKE '%purchase_receipt%'
              )
            ORDER BY code
            """,
            [tid],
        )
        print(f"=== tenant {tid} ({len(rows)} templates) ===")
        for r in rows:
            print(
                f"  {r['code']!r} name={r['name']!r} default={r['is_default']} "
                f"preset={r.get('preset_kind')} len={r['content_len']}"
            )
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())