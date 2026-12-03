"""补齐生产入库通知单明细的伙伴料号快照列。

ProductionInboundNoticeItem 挂 DocumentLinePartnerMaterialSnapshotMixin，但
905 迁移的 _LINE_TABLES 漏了 apps_kuaizhizao_production_inbound_notice_items，
生产库缺列导致工单下推入库单报 column "partner_material_code" does not exist。
"""

from tortoise import BaseDBAsyncClient


RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_production_inbound_notice_items"
            ADD COLUMN IF NOT EXISTS partner_material_code VARCHAR(100) NULL,
            ADD COLUMN IF NOT EXISTS partner_material_name VARCHAR(200) NULL,
            ADD COLUMN IF NOT EXISTS material_model VARCHAR(200) NULL;

        UPDATE apps_kuaizhizao_production_inbound_notice_items li
        SET material_model = NULLIF(TRIM(m.model), '')
        FROM apps_master_data_materials m
        WHERE m.id = li.material_id AND li.material_model IS NULL;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "apps_kuaizhizao_production_inbound_notice_items"
            DROP COLUMN IF EXISTS partner_material_code,
            DROP COLUMN IF EXISTS partner_material_name,
            DROP COLUMN IF EXISTS material_model;
    """
