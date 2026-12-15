"""分类计数与消息模板列表：分类资源数一条分组查询；消息模板按已启用应用在数据库里过滤后分页。

两处改造前都是「取回来再算」：
- list_categories 每个分类发一条 COUNT；
- list_message_templates 传入已启用应用时，最多取回 4000 行整对象、在内存里过滤后再分页、再回表一次。
"""

from datetime import datetime, timedelta

import pytest
import pytest_asyncio
from tortoise import Tortoise

from core.models.message_template import MessageTemplate
from core.models.resource_category import RESOURCE_TYPE_MESSAGE_TEMPLATE, ResourceCategory
from core.services.messaging.message_template_service import MessageTemplateService
from core.services.resource.resource_category_service import ResourceCategoryService
from core.services.system.installed_feature_scope import message_template_code_visible_for_installed_apps

from query_budget import assert_constant_query_count, count_queries, init_sqlite_models

TENANT = 1
ALL_APPS = {"kuaizhizao", "kuaiplm", "kuaicaiwu", "master-data"}


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models("core.models.resource_category", "core.models.message_template")
    yield
    await Tortoise.close_connections()


# ---------------------------------------------------------------- 分类资源数
async def _category(code: str, *, sort_order: int = 0, resource_type: str = RESOURCE_TYPE_MESSAGE_TEMPLATE) -> ResourceCategory:
    return await ResourceCategory.create(
        tenant_id=TENANT, name=f"分类{code}", code=code, resource_type=resource_type, sort_order=sort_order,
    )


async def _template(code: str, *, category=None, tenant_id=TENANT, deleted_at=None) -> MessageTemplate:
    return await MessageTemplate.create(
        tenant_id=tenant_id, name=f"模板{code}", code=code, type="internal",
        content="内容", category=category, deleted_at=deleted_at,
    )


@pytest.mark.asyncio
async def test_category_counts_match_per_category_counts(db):
    alpha = await _category("alpha", sort_order=2)
    beta = await _category("beta", sort_order=1)
    empty = await _category("empty", sort_order=3)
    other_type = await _category("api-cat", resource_type="api")
    await _template("T-1", category=alpha)
    await _template("T-2", category=alpha)
    await _template("T-3", category=beta)
    await _template("T-4")  # 未分类
    await _template("T-5")  # 未分类
    await _template("T-6", category=alpha, deleted_at=datetime(2026, 12, 1))  # 已软删除
    await _template("T-7", category=alpha, tenant_id=2)  # 其它租户
    await _template("T-8", category=other_type)  # 挂在别的资源类型的分类下

    # 改造前：每个分类一条 COUNT，再加总数、未分类数
    reference_items = []
    for category in await ResourceCategory.filter(
        tenant_id=TENANT, resource_type=RESOURCE_TYPE_MESSAGE_TEMPLATE, deleted_at__isnull=True
    ).order_by("sort_order", "name", "id"):
        reference_items.append(
            (
                category.code,
                await MessageTemplate.filter(tenant_id=TENANT, deleted_at__isnull=True, category_id=category.id).count(),
            )
        )
    base_items = MessageTemplate.filter(tenant_id=TENANT, deleted_at__isnull=True)
    reference = {
        "items": reference_items,
        "total_count": await base_items.count(),
        "uncategorized_count": await base_items.filter(category_id__isnull=True).count(),
    }

    async with count_queries() as counter:
        result = await ResourceCategoryService().list_categories(TENANT, RESOURCE_TYPE_MESSAGE_TEMPLATE)
    assert counter.count == 2  # 分类列表一条 + 各分类资源数一条
    assert [(item.code, item.item_count) for item in result["items"]] == reference["items"]
    assert (result["total_count"], result["uncategorized_count"]) == (
        reference["total_count"], reference["uncategorized_count"],
    )
    assert reference["items"] == [("beta", 1), ("alpha", 2), ("empty", 0)]  # 按 sort_order, name, id
    assert (result["total_count"], result["uncategorized_count"]) == (6, 2)  # T-8 挂在别的资源类型的分类下，仍计入总数


@pytest.mark.asyncio
async def test_category_list_query_count_is_independent_of_category_count(db):
    async def seed(size: int) -> None:
        for index in range(size):
            await _template(f"T-{size}-{index}", category=await _category(f"cat-{size}-{index}"))

    async def run() -> None:
        await ResourceCategoryService().list_categories(TENANT, RESOURCE_TYPE_MESSAGE_TEMPLATE)

    counts = await assert_constant_query_count(seed=seed, run=run, sizes=(1, 12), label="资源分类列表")
    assert max(counts.values()) == 2


# ---------------------------------------------------------------- 消息模板可见性
CODES = [
    "",  # 空编码：始终可见
    " PLM_TRIAL_APPROVAL_OVERDUE ",  # 去掉首尾空白后命中显式映射
    "PLM_TRIAL_APPROVAL_OVERDUE",  # 显式映射：需要 kuaiplm
    "plm_trial_approval_overdue",  # 显式映射区分大小写：不命中，小写前缀也不命中 → 可见
    "PLM_LAB_UNKNOWN",  # 前缀推断：kuaiplm
    "plm_lower",  # 前缀推断不区分大小写
    "approval_pending",  # 显式映射：需要 kuaizhizao
    "APPROVAL_PENDING",  # 大小写不同：未知编码 → 可见
    "KZ_SALES_DELIVERY_DELAYED",  # 显式映射
    "KZ_UNKNOWN",  # 没有 KZ_ 前缀映射 → 可见
    "KUAIZHIZAO_A",
    "KUAICAIWU_B",
    "MASTER_DATA_C",
    "SOMETHING_ELSE",
]


async def _seed_templates() -> list[MessageTemplate]:
    created = []
    base = datetime(2026, 12, 1, 8, 0, 0)
    for index, code in enumerate(CODES):
        template = await _template(code)
        # created_at 由 ORM 自动写入，这里显式排开，让「按创建时间倒序」的结果确定
        await MessageTemplate.filter(id=template.id).update(created_at=base + timedelta(seconds=index))
        created.append(template)
    return created


def _visible_ids(installed: set[str]) -> list[int]:
    """改造前的口径：按创建时间倒序逐个判断（编码下标越大创建越晚）。"""
    return [
        index
        for index in range(len(CODES) - 1, -1, -1)
        if message_template_code_visible_for_installed_apps(CODES[index], installed)
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "installed",
    [set(), {"kuaizhizao"}, {"kuaiplm", "kuaicaiwu"}, ALL_APPS],
    ids=["none", "kuaizhizao", "kuaiplm+kuaicaiwu", "all"],
)
async def test_visibility_filter_matches_per_row_rule(db, installed):
    templates = await _seed_templates()
    by_code = {template.code: template.id for template in templates}
    expected = [by_code[CODES[index]] for index in _visible_ids(installed)]

    rows = await MessageTemplateService.list_message_templates(TENANT, limit=len(CODES), installed_app_codes=installed)
    assert [row.id for row in rows] == expected
    assert await MessageTemplateService.count_message_templates(TENANT, installed_app_codes=installed) == len(expected)
    # 分页在数据库里完成：第 2 页（每页 3 条）就是可见集合去掉前 3 条
    page = await MessageTemplateService.list_message_templates(TENANT, skip=3, limit=3, installed_app_codes=installed)
    assert [row.id for row in page] == expected[3:6]


@pytest.mark.asyncio
async def test_visibility_filter_reads_only_the_page(db):
    async def seed(size: int) -> None:
        for index in range(size):
            await _template(f"PLM_T-{size}-{index}" if index % 2 else f"FREE_T-{size}-{index}")

    async def run() -> None:
        rows = await MessageTemplateService.list_message_templates(
            TENANT, skip=2, limit=3, installed_app_codes={"kuaicaiwu"}
        )
        assert 0 < len(rows) <= 3
        assert all(row.code.startswith("FREE_T-") for row in rows)  # PLM_ 归属 kuaiplm，未启用 → 不出现

    counts = await assert_constant_query_count(seed=seed, run=run, sizes=(5, 15), label="消息模板列表")
    assert max(counts.values()) == 1  # 本页数据一条；模板没有分类时不触发分类预取


@pytest.mark.asyncio
async def test_without_installed_apps_no_visibility_filter(db):
    await _seed_templates()
    rows = await MessageTemplateService.list_message_templates(TENANT, limit=len(CODES))
    assert len(rows) == len(CODES)
    assert await MessageTemplateService.count_message_templates(TENANT) == len(CODES)
