"""没有安装好力 GO 的组织里的好力预置数据清理。

好力 GO（定制应用 haoligo）的编码规则、系统字典、消息模板、打印模板与菜单曾经写在平台内核的
预置表里，新建组织做初始项加载时不按已安装应用过滤，于是每个组织都被种进了一份 HAOLIGO_* 预置。
现在预置已移回好力自己的应用包（extension_hooks 导入时登记），初始项加载与启用应用都只按已安装
应用下发，这里把没有安装该应用的组织里的那部分清掉：

- 编码规则 / 系统字典（含字典项）/ 消息模板 / 打印模板：系统种入、没人改过也没用过的，物理删除；
  被人改过或用过的只软删。
- 菜单：按应用归属软删（与卸载应用一致），并清掉受影响组织的菜单缓存与字典缓存。
- 权限不动：平台卸载应用时本就保留权限，重新安装后角色授权还在。

「已安装」= core_applications 里有 haoligo 的行、已安装、未删除。停用也算已安装：免得停用期间
把预置清掉、重新启用还得重种。这里的 HAOLIGO_ 前缀只用于认出预置行，运行时代码里已不再有它们。
"""

from tortoise import BaseDBAsyncClient

_APP_CODE = "haoligo"
# 走数据库缓存的只有菜单与数据字典，键都以「组织 id:」开头
_CACHED_NAMESPACES = ("riveredge:menu", "riveredge:data_dictionary")


def _installed(alias: str) -> str:
    """alias 所在组织已安装该应用（含停用）。"""
    return (
        "EXISTS (SELECT 1 FROM core_applications a"
        f" WHERE a.tenant_id = {alias}.tenant_id AND a.code = '{_APP_CODE}'"
        " AND a.is_installed IS TRUE AND a.deleted_at IS NULL)"
    )


def _untouched(alias: str) -> str:
    """没有任何人创建或修改过（系统种入的原样）。"""
    return (
        f"({alias}.created_by IS NULL AND {alias}.created_by_name IS NULL"
        f" AND {alias}.updated_by IS NULL AND {alias}.updated_by_name IS NULL)"
    )


# 字典「被动过」：表头被动过，或任意字典项被动过（物理删表头会级联删字典项）
_DICT_TOUCHED = f"""(
    NOT {_untouched("d")}
    OR EXISTS (
        SELECT 1 FROM core_dictionary_items i
        WHERE i.dictionary_id = d.id AND NOT {_untouched("i")}
    )
)"""

_AFFECTED_TENANTS = f"""
    SELECT DISTINCT t.tenant_id FROM (
        SELECT r.tenant_id FROM core_code_rules r
        WHERE r.code ~* '^haoligo_' AND NOT {_installed("r")}
        UNION
        SELECT d.tenant_id FROM core_data_dictionaries d
        WHERE d.code ~* '^haoligo_' AND NOT {_installed("d")}
        UNION
        SELECT t.tenant_id FROM core_message_templates t
        WHERE t.code ~* '^haoligo_' AND NOT {_installed("t")}
        UNION
        SELECT p.tenant_id FROM core_print_templates p
        WHERE p.code ~* '^haoligo_' AND NOT {_installed("p")}
        UNION
        SELECT m.tenant_id FROM core_menus m
        JOIN core_applications a ON a.uuid = m.application_uuid AND a.tenant_id = m.tenant_id
        WHERE a.code = '{_APP_CODE}' AND m.deleted_at IS NULL
          AND NOT (a.is_installed IS TRUE AND a.deleted_at IS NULL)
    ) t
"""

# 先清缓存再删数据（同一个事务里提交）：删完之后就没有行可用来认出受影响的组织了
_CACHE_SQL = f"""
DELETE FROM core_cache_entries c
WHERE c.namespace IN ({", ".join(f"'{ns}'" for ns in _CACHED_NAMESPACES)})
  AND split_part(c.key, ':', 1) IN (SELECT t.tenant_id::text FROM ({_AFFECTED_TENANTS}) t)
"""

_CODE_RULE_SOFT_SQL = f"""
UPDATE core_code_rules r
SET deleted_at = NOW(), updated_at = NOW()
WHERE r.deleted_at IS NULL
  AND r.code ~* '^haoligo_'
  AND NOT {_untouched("r")}
  AND NOT {_installed("r")}
"""

_CODE_RULE_DELETE_SQL = f"""
DELETE FROM core_code_rules r
WHERE r.code ~* '^haoligo_'
  AND {_untouched("r")}
  AND NOT {_installed("r")}
"""

_DICTIONARY_SOFT_SQL = f"""
WITH victims AS (
    SELECT d.id
    FROM core_data_dictionaries d
    WHERE d.deleted_at IS NULL
      AND d.code ~* '^haoligo_'
      AND {_DICT_TOUCHED}
      AND NOT {_installed("d")}
),
soft_deleted AS (
    UPDATE core_data_dictionaries d
    SET deleted_at = NOW(), updated_at = NOW()
    FROM victims v
    WHERE d.id = v.id
    RETURNING d.id
)
UPDATE core_dictionary_items i
SET deleted_at = NOW(), updated_at = NOW()
FROM victims v
WHERE i.dictionary_id = v.id
  AND i.deleted_at IS NULL
"""

_DICTIONARY_DELETE_SQL = f"""
DELETE FROM core_data_dictionaries d
WHERE d.code ~* '^haoligo_'
  AND NOT {_DICT_TOUCHED}
  AND NOT {_installed("d")}
"""

_MESSAGE_TEMPLATE_SOFT_SQL = f"""
UPDATE core_message_templates t
SET deleted_at = NOW(), updated_at = NOW()
WHERE t.deleted_at IS NULL
  AND t.code ~* '^haoligo_'
  AND NOT {_untouched("t")}
  AND NOT {_installed("t")}
"""

_MESSAGE_TEMPLATE_DELETE_SQL = f"""
DELETE FROM core_message_templates t
WHERE t.code ~* '^haoligo_'
  AND {_untouched("t")}
  AND NOT {_installed("t")}
"""

# 打印模板「用过」：有使用次数或最近使用时间
_PRINT_USED = "(p.usage_count > 0 OR p.last_used_at IS NOT NULL)"

_PRINT_TEMPLATE_SOFT_SQL = f"""
UPDATE core_print_templates p
SET deleted_at = NOW(), updated_at = NOW()
WHERE p.deleted_at IS NULL
  AND p.code ~* '^haoligo_'
  AND (NOT {_untouched("p")} OR {_PRINT_USED})
  AND NOT {_installed("p")}
"""

_PRINT_TEMPLATE_DELETE_SQL = f"""
DELETE FROM core_print_templates p
WHERE p.code ~* '^haoligo_'
  AND {_untouched("p")}
  AND NOT {_PRINT_USED}
  AND NOT {_installed("p")}
"""

_MENU_SOFT_SQL = f"""
UPDATE core_menus m
SET deleted_at = NOW(), updated_at = NOW()
WHERE m.deleted_at IS NULL
  AND m.application_uuid IN (
      SELECT a.uuid FROM core_applications a
      WHERE a.tenant_id = m.tenant_id AND a.code = '{_APP_CODE}'
        AND NOT (a.is_installed IS TRUE AND a.deleted_at IS NULL)
  )
"""

_STATEMENTS = (
    _CACHE_SQL,
    _CODE_RULE_SOFT_SQL,
    _CODE_RULE_DELETE_SQL,
    _DICTIONARY_SOFT_SQL,
    _DICTIONARY_DELETE_SQL,
    _MESSAGE_TEMPLATE_SOFT_SQL,
    _MESSAGE_TEMPLATE_DELETE_SQL,
    _PRINT_TEMPLATE_SOFT_SQL,
    _PRINT_TEMPLATE_DELETE_SQL,
    _MENU_SOFT_SQL,
)


async def upgrade(db: BaseDBAsyncClient) -> str:
    return ";\n".join(statement.strip() + ";" for statement in _STATEMENTS)


async def downgrade(db: BaseDBAsyncClient) -> str:
    # 清掉的是没安装该应用的组织里从未用过的预置；安装后走「初始项加载」即可重新种入。降级不做任何事
    return "SELECT 1;"
