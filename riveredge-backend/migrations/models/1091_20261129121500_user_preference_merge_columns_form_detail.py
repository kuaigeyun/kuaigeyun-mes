"""
用户偏好 merge：columnsFormDetail 整段替换（表单 UniTableDetail 列展示）。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE OR REPLACE FUNCTION core_jsonb_merge_preferences(existing jsonb, patch jsonb)
        RETURNS jsonb
        LANGUAGE plpgsql
        AS $$
        DECLARE
          result jsonb;
          key text;
          val jsonb;
          replace_keys text[] := ARRAY[
            'theme_config',
            'uni_tabs_state',
            'columns',
            'columnsDetailTable',
            'columnsWidth',
            'columnsWidthDetailTable',
            'columnsWidthFormDetail',
            'columnsFormDetail'
          ];
        BEGIN
          result := COALESCE(existing, '{}'::jsonb);
          IF patch IS NULL OR patch = '{}'::jsonb THEN
            RETURN result;
          END IF;

          FOR key, val IN SELECT * FROM jsonb_each(patch)
          LOOP
            IF key = ANY (replace_keys) THEN
              result := jsonb_set(result, ARRAY[key], val, true);
            ELSIF jsonb_typeof(val) = 'object'
              AND jsonb_typeof(COALESCE(result -> key, 'null'::jsonb)) = 'object' THEN
              result := jsonb_set(
                result,
                ARRAY[key],
                core_jsonb_merge_preferences(result -> key, val),
                true
              );
            ELSE
              result := jsonb_set(result, ARRAY[key], val, true);
            END IF;
          END LOOP;

          RETURN result;
        END;
        $$;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        CREATE OR REPLACE FUNCTION core_jsonb_merge_preferences(existing jsonb, patch jsonb)
        RETURNS jsonb
        LANGUAGE plpgsql
        AS $$
        DECLARE
          result jsonb;
          key text;
          val jsonb;
          replace_keys text[] := ARRAY[
            'theme_config',
            'uni_tabs_state',
            'columns',
            'columnsDetailTable',
            'columnsWidth',
            'columnsWidthDetailTable',
            'columnsWidthFormDetail'
          ];
        BEGIN
          result := COALESCE(existing, '{}'::jsonb);
          IF patch IS NULL OR patch = '{}'::jsonb THEN
            RETURN result;
          END IF;

          FOR key, val IN SELECT * FROM jsonb_each(patch)
          LOOP
            IF key = ANY (replace_keys) THEN
              result := jsonb_set(result, ARRAY[key], val, true);
            ELSIF jsonb_typeof(val) = 'object'
              AND jsonb_typeof(COALESCE(result -> key, 'null'::jsonb)) = 'object' THEN
              result := jsonb_set(
                result,
                ARRAY[key],
                core_jsonb_merge_preferences(result -> key, val),
                true
              );
            ELSE
              result := jsonb_set(result, ARRAY[key], val, true);
            END IF;
          END LOOP;

          RETURN result;
        END;
        $$;
    """