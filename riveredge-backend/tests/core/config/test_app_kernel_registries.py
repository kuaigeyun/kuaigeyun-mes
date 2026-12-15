"""内核登记入口契约：应用自有的配置经 register_app_* 登记，内核与通用应用只从合并视图读取。

各登记表都是进程级的：用例先把各应用的真实登记加载好再留底，用例里登记的样例应用用完即清，
避免留底时应用还没登记、清的时候把真实登记一起清掉。
"""

from __future__ import annotations

import pytest

from core.config import (
    alternate_host_resources,
    client_product_registry,
    code_rule_entity_models,
    code_rule_pages,
    collab_function_categories,
    permission_action_spec,
    resource_key_labels,
    scheduled_job_registry,
    system_dictionaries,
)
from core.config.client_product_registry import (
    DEFAULT_CLIENT_PRODUCTS,
    MOBILE_APP_CLIENT_KIND,
    ClientProductSpec,
)
from core.config.code_rule_pages import CODE_RULE_PAGES
from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded
from core.config.scheduled_job_registry import SCHEDULED_JOB_PRESETS, ScheduledJobPreset
from core.config.system_dictionaries import SYSTEM_DICTIONARIES
from core.services.file import business_upload_access
from core.services.scheduling import scheduled_job_handlers
from core.services.system import installed_feature_scope

SAMPLE = "sample-app"
OTHER = "other-app"
# 内核自带、各用例拿来做「重复」校验的现成条目
KERNEL_RULE_CODE = "QUOTATION_CODE"
KERNEL_UPLOAD_CATEGORY = "customer_follow_up_attachments"
KERNEL_JOB_CODE = "kuaizhizao.inventory_alert_check"


def _page(rule_code: str = "SAMPLE_WIDGET_CODE", *, auto_generate: bool = True) -> dict:
    return {
        "page_code": "sample-app-widgets",
        "page_name": "样例单",
        "page_path": "/apps/sample-app/widgets",
        "code_field": "code",
        "code_field_label": "样例单单号",
        "module": "样例",
        "module_icon": "tool",
        "auto_generate": auto_generate,
        "rule_code": rule_code,
        "allow_manual_edit": False,
        "include_date_in_code": True,
        "code_date_preset_format": "YYMMDD",
        "code_counter_digits": 3,
    }


def _entity(rule_code: str = "SAMPLE_WIDGET_CODE") -> dict:
    return {rule_code: ("core.models.message_template", "MessageTemplate")}


@pytest.fixture
def restore_kernel_registries():
    tables = (
        alternate_host_resources._APP_ALTERNATE_HOST_RESOURCES,
        client_product_registry._APP_CLIENT_PRODUCTS,
        code_rule_entity_models._APP_ENTITY_MODELS_BY_APP,
        code_rule_pages._APP_CODE_RULE_PAGES,
        code_rule_pages._APP_FIXED_TEXT_PRESETS,
        collab_function_categories._APP_COLLAB_CATEGORIES,
        permission_action_spec._APP_PERMISSION_CODE_DISPLAY_LABELS,
        resource_key_labels._APP_RESOURCE_KEY_LABELS,
        scheduled_job_registry._APP_SCHEDULED_JOB_PRESETS,
        system_dictionaries._APP_SYSTEM_DICTIONARIES,
        business_upload_access._APP_BUSINESS_UPLOAD_PERMISSIONS,
        scheduled_job_handlers._APP_JOB_HANDLERS,
        installed_feature_scope._APP_FEATURE_OWNERSHIP,
    )
    snapshots = [dict(table) for table in tables]
    # 应用登记会整体替换这两份派生结果，留底与恢复都按模块属性取，不能在导入时绑定成局部名
    saved_seq_sync = code_rule_pages.RULE_CODE_ENTITY_FOR_SEQ_SYNC
    saved_page_index = code_rule_pages._CODE_RULE_PAGE_BY_CODE
    saved_print_doc_categories = collab_function_categories._PRINT_DOC_CATEGORY_CACHE
    saved_registry_version = system_dictionaries._REGISTRY_VERSION
    try:
        yield
    finally:
        for table, snapshot in zip(tables, snapshots):
            table.clear()
            table.update(snapshot)
        code_rule_pages.RULE_CODE_ENTITY_FOR_SEQ_SYNC = saved_seq_sync
        code_rule_pages._CODE_RULE_PAGE_BY_CODE = saved_page_index
        collab_function_categories._PRINT_DOC_CATEGORY_CACHE = saved_print_doc_categories
        system_dictionaries._REGISTRY_VERSION = saved_registry_version


# ---------------------------------------------------------------- 编码规则页面
def test_app_code_rule_pages_merge_into_kernel_views(restore_kernel_registries):
    # 先让页面索引缓存建起来：登记后缓存必须失效
    assert code_rule_pages.get_page_config_by_code("sample-app-widgets") is None
    kernel_codes = {page["page_code"] for page in CODE_RULE_PAGES}

    code_rule_pages.register_app_code_rule_pages(
        SAMPLE,
        [_page()],
        fixed_text_presets={"sample-app-widgets": "YL"},
        entity_models=_entity(),
    )

    assert code_rule_pages.get_page_config_by_code("sample-app-widgets")["app_code"] == SAMPLE
    assert code_rule_pages.get_canonical_rule_code("sample-app-widgets") == "SAMPLE_WIDGET_CODE"
    assert code_rule_pages.get_rule_code_to_page_code()["SAMPLE_WIDGET_CODE"] == "sample-app-widgets"
    assert code_rule_pages.fixed_text_preset_for_page("sample-app-widgets") == "YL"
    assert code_rule_pages.get_seq_sync_entity_for_rule("SAMPLE_WIDGET_CODE") == (
        "core.models.message_template",
        "MessageTemplate",
        "code",
    )
    assert set(code_rule_entity_models.merged_entity_models()) >= {"SAMPLE_WIDGET_CODE"}
    assert set(code_rule_pages.RULE_CODE_ENTITY_FOR_SEQ_SYNC) >= {"SAMPLE_WIDGET_CODE"}

    # 应用登记的页面排在内核页面之后，只对安装了该应用的租户下发
    all_pages = list(code_rule_pages.iter_all_code_rule_pages())
    assert {page["page_code"] for page in all_pages[: len(CODE_RULE_PAGES)]} == kernel_codes
    for installed in ({"kuaizhizao"}, {SAMPLE}):
        codes = {page["page_code"] for page in code_rule_pages.code_rule_pages_for_apps(installed)}
        assert codes >= kernel_codes
        assert ("sample-app-widgets" in codes) == (SAMPLE in installed)
        presets = code_rule_pages.fixed_text_presets_for_apps(installed)
        assert ("sample-app-widgets" in presets) == (SAMPLE in installed)
    disallowed = installed_feature_scope.code_rule_disallowed_rule_codes({"kuaizhizao"})
    assert {"SAMPLE_WIDGET_CODE", "SAMPLE_APP_WIDGETS"} <= disallowed
    installed = installed_feature_scope.code_rule_disallowed_rule_codes({SAMPLE})
    assert not {"SAMPLE_WIDGET_CODE", "SAMPLE_APP_WIDGETS"} & installed


def test_app_code_rule_pages_reregistration_replaces_whole_app(restore_kernel_registries):
    code_rule_pages.register_app_code_rule_pages(
        SAMPLE, [_page()], fixed_text_presets={"sample-app-widgets": "YL"}, entity_models=_entity()
    )
    code_rule_pages.register_app_code_rule_pages(
        SAMPLE,
        [{**_page("SAMPLE_GADGET_CODE"), "page_code": "sample-app-gadgets"}],
        entity_models=_entity("SAMPLE_GADGET_CODE"),
    )

    assert code_rule_pages.get_page_config_by_code("sample-app-widgets") is None
    assert code_rule_pages.fixed_text_preset_for_page("sample-app-widgets") is None
    assert code_rule_pages.get_seq_sync_entity_for_rule("SAMPLE_WIDGET_CODE") is None
    assert "SAMPLE_WIDGET_CODE" not in code_rule_entity_models.merged_entity_models()
    assert code_rule_pages.get_page_config_by_code("sample-app-gadgets")["app_code"] == SAMPLE
    assert code_rule_pages.get_seq_sync_entity_for_rule("SAMPLE_GADGET_CODE") is not None
    assert "SAMPLE_WIDGET_CODE" not in code_rule_pages.RULE_CODE_ENTITY_FOR_SEQ_SYNC


@pytest.mark.parametrize(
    ("pages", "presets", "entities", "error", "reason"),
    [
        ([_page(KERNEL_RULE_CODE)], None, _entity(KERNEL_RULE_CODE), ValueError, "与已有页面重复"),
        ([_page()], None, None, RuntimeError, "未配置实体绑定"),
        ([_page(auto_generate=False)], None, _entity(), RuntimeError, "无对应 auto_generate 页面"),
        ([_page()], {"other-page": "X"}, _entity(), ValueError, "固定字符预设指向了不属于它的页面"),
    ],
    ids=["kernel-duplicate", "auto-page-without-entity", "entity-without-auto-page", "stray-preset"],
)
def test_app_code_rule_pages_reject_invalid_registration_without_partial_state(
    restore_kernel_registries, pages, presets, entities, error, reason
):
    with pytest.raises(error, match=reason):
        code_rule_pages.register_app_code_rule_pages(
            SAMPLE, pages, fixed_text_presets=presets, entity_models=entities
        )
    assert SAMPLE not in code_rule_pages._APP_CODE_RULE_PAGES
    assert SAMPLE not in code_rule_entity_models._APP_ENTITY_MODELS_BY_APP
    assert "SAMPLE_WIDGET_CODE" not in code_rule_entity_models.merged_entity_models()


def test_app_code_rule_entity_models_reject_kernel_rule_code(restore_kernel_registries):
    with pytest.raises(ValueError, match="与内核重复"):
        code_rule_entity_models.register_app_code_rule_entity_models(
            SAMPLE, {KERNEL_RULE_CODE: ("core.models.message_template", "MessageTemplate")}
        )
    assert SAMPLE not in code_rule_entity_models._APP_ENTITY_MODELS_BY_APP
    with pytest.raises(ValueError, match="app_code"):
        code_rule_entity_models.register_app_code_rule_entity_models("", {})


# ---------------------------------------------------------------- 系统字典
def test_app_system_dictionaries_merge_and_bump_registry_version(restore_kernel_registries):
    version = system_dictionaries.system_dictionaries_version()
    sample = {
        "code": "SAMPLE_STATUS",
        "name": "样例状态",
        "items": [{"label": "正常", "value": "OK", "sort_order": 1}],
    }
    system_dictionaries.register_app_system_dictionaries(SAMPLE, [sample])

    assert system_dictionaries.system_dictionaries_version() == version + 1
    assert system_dictionaries.system_dictionary_config_by_code("SAMPLE_STATUS")["name"] == "样例状态"
    assert system_dictionaries.all_system_dictionaries()[: len(SYSTEM_DICTIONARIES)] == SYSTEM_DICTIONARIES

    for bad, reason in (
        ([{"code": "MATERIAL_TYPE", "name": "重复", "items": sample["items"]}], "code 重复"),
        ([{"code": "SAMPLE_BROKEN", "name": "缺选项", "items": []}], "定义不完整"),
    ):
        with pytest.raises(ValueError, match=reason):
            system_dictionaries.register_app_system_dictionaries(SAMPLE, bad)
        # 登记失败不改版本号，也不动已登记的内容
        assert system_dictionaries.system_dictionaries_version() == version + 1
        assert system_dictionaries.system_dictionary_config_by_code("SAMPLE_STATUS") is not None

    # 与别的应用登记的 code 重复同样拒绝
    with pytest.raises(ValueError, match="code 重复"):
        system_dictionaries.register_app_system_dictionaries(
            OTHER, [{"code": "SAMPLE_STATUS", "name": "与别的应用重复", "items": sample["items"]}]
        )
    assert OTHER not in system_dictionaries._APP_SYSTEM_DICTIONARIES


# ---------------------------------------------------------------- 系统特性归属
def test_app_feature_ownership_drives_installed_app_visibility(restore_kernel_registries):
    installed_feature_scope.register_app_feature_ownership(
        SAMPLE,
        print_document_types=["SAMPLE_SHEET"],
        system_dictionaries=["SAMPLE_STATUS"],
        message_template_code_prefixes=["sample_"],
    )

    assert installed_feature_scope._print_document_type_owner("SAMPLE_SHEET") == SAMPLE
    assert installed_feature_scope._system_dictionary_required_apps("SAMPLE_STATUS") == frozenset({SAMPLE})
    for installed, visible in ((set(), False), ({SAMPLE}, True)):
        doc = {"document_type": "SAMPLE_SHEET"}
        assert installed_feature_scope.print_template_visible_for_installed_apps(doc, installed) is visible
        assert installed_feature_scope.message_template_code_visible_for_installed_apps("SAMPLE_NOTICE", installed) is visible
        assert installed_feature_scope.message_template_code_visible_for_installed_apps("sample_notice", installed) is visible
        assert ("SAMPLE_STATUS" in installed_feature_scope.system_dictionary_codes_for_installed_apps(installed)) is visible
    assert "SAMPLE_STATUS" in installed_feature_scope.system_dictionary_codes_for_app_code(SAMPLE)
    # 不带单据类型的打印模板、没登记归属的单据类型与模板编码：默认可见
    assert installed_feature_scope.print_template_visible_for_installed_apps({"document_type": "UNKNOWN_TYPE"}, set())
    assert installed_feature_scope.message_template_code_visible_for_installed_apps("UNKNOWN_NOTICE", set())

    kernel_doc_type = next(
        document_type
        for _, document_types in installed_feature_scope._PRINT_DOC_APP_SETS
        for document_type in document_types
        if document_type not in installed_feature_scope._PRINT_DOC_GLOBAL
    )
    with pytest.raises(ValueError, match="与已有归属重复"):
        installed_feature_scope.register_app_feature_ownership(SAMPLE, print_document_types=[kernel_doc_type])
    with pytest.raises(ValueError, match="与已有归属重复"):
        installed_feature_scope.register_app_feature_ownership(OTHER, message_template_code_prefixes=["SAMPLE_"])
    # 归属冲突的登记被拒绝，已登记的内容保持不变
    assert installed_feature_scope._print_document_type_owner("SAMPLE_SHEET") == SAMPLE
    assert SAMPLE not in {owner for owner, _ in installed_feature_scope._PRINT_DOC_APP_SETS}
    assert OTHER not in installed_feature_scope._APP_FEATURE_OWNERSHIP


# ---------------------------------------------------------------- 协同配置分类
def test_app_collab_categories_resolve_function_category(restore_kernel_registries):
    # 先让打印单据类型 → 分类的缓存建起来：登记后缓存必须重算
    assert "SAMPLE_SHEET" not in collab_function_categories.print_document_type_function_category_map()

    collab_function_categories.register_app_collab_categories(
        SAMPLE,
        message_template_code_prefixes={"SAMPLE_": "equipment"},
        print_document_types={"SAMPLE_SHEET": "equipment"},
        print_template_code_prefixes={"SAMPLE_": "equipment"},
    )

    assert collab_function_categories.resolve_function_category_for_message_template("SAMPLE_NOTICE") == "equipment"
    assert collab_function_categories.resolve_function_category_for_message_template("UNKNOWN_NOTICE") == "common"
    assert collab_function_categories.print_document_type_function_category_map()["SAMPLE_SHEET"] == "equipment"
    assert (
        collab_function_categories.resolve_function_category_for_print_template(document_type=None, code="SAMPLE_NOTICE_PRINT")
        == "equipment"
    )
    assert (
        collab_function_categories.resolve_function_category_for_print_template(document_type="SAMPLE_SHEET") == "equipment"
    )
    assert (
        collab_function_categories.resolve_function_category_for_print_template(document_type=None, code="UNKNOWN_PRINT")
        == "common"
    )
    with pytest.raises(ValueError, match="不合法"):
        collab_function_categories.register_app_collab_categories(
            SAMPLE, message_template_code_prefixes={"SAMPLE_": "not-a-category"}
        )


# ---------------------------------------------------------------- 上传 / 权限文案 / 资源标签 / 备用宿主
def test_app_business_upload_permissions(restore_kernel_registries):
    with pytest.raises(ValueError, match="重复"):
        business_upload_access.register_app_business_upload_permissions(
            SAMPLE, {KERNEL_UPLOAD_CATEGORY: ("sample-app:docs:write",)}
        )
    with pytest.raises(ValueError, match="不完整"):
        business_upload_access.register_app_business_upload_permissions(SAMPLE, {"sample_docs": ()})
    assert business_upload_access.business_upload_permission_codes("sample_docs") is None

    business_upload_access.register_app_business_upload_permissions(SAMPLE, {"sample_docs": ("sample-app:docs:write",)})

    assert business_upload_access.business_upload_permission_codes("sample_docs") == ["sample-app:docs:write"]
    assert business_upload_access.business_upload_permission_codes("unregistered_category") is None
    assert business_upload_access.business_upload_permission_codes(KERNEL_UPLOAD_CATEGORY) == list(
        business_upload_access.BUSINESS_FILE_UPLOAD_PERMISSIONS[KERNEL_UPLOAD_CATEGORY]
    )


def test_app_permission_code_display_labels(restore_kernel_registries):
    with pytest.raises(ValueError, match="不合法"):
        permission_action_spec.register_app_permission_code_display_labels(
            SAMPLE, {"other-app:widgets:execute": "不是本应用的权限码"}
        )
    with pytest.raises(ValueError, match="重复"):
        permission_action_spec.register_app_permission_code_display_labels(
            SAMPLE, {"sample-app:widgets:execute": "办理", "SAMPLE-APP:WIDGETS:EXECUTE": "办理"}
        )
    assert permission_action_spec.permission_code_display_label("sample-app:widgets:execute") == ""

    permission_action_spec.register_app_permission_code_display_labels(
        SAMPLE, {"sample-app:widgets:execute": "办理样例单"}
    )

    assert permission_action_spec.permission_code_display_label("sample-app:widgets:execute") == "办理样例单"
    assert permission_action_spec.permission_code_display_label(" SAMPLE-APP:WIDGETS:EXECUTE ") == "办理样例单"
    assert permission_action_spec.permission_code_display_label("sample-app:unknown:execute") == ""
    assert permission_action_spec.permission_code_display_label("kuaizhizao:inbound:execute") == "确认入库"


def test_app_resource_key_labels(restore_kernel_registries):
    with pytest.raises(ValueError, match="不合法"):
        resource_key_labels.register_app_resource_key_labels(SAMPLE, {"other-app:widgets": "不是本应用的资源"})
    assert resource_key_labels.app_resource_key_label("sample-app:widgets") is None

    resource_key_labels.register_app_resource_key_labels(SAMPLE, {"sample-app:widgets": "样例单"})

    assert resource_key_labels.app_resource_key_label("SAMPLE-APP:WIDGETS") == "样例单"
    assert resource_key_labels.app_resource_key_label("sample-app:unknown") is None


def test_app_alternate_host_resources(restore_kernel_registries):
    with pytest.raises(ValueError, match="不合法"):
        alternate_host_resources.register_app_alternate_host_resources(
            SAMPLE, {"sample_generic_table": ["other-app:modules"]}
        )
    assert alternate_host_resources.alternate_host_resources("sample_generic_table") == ()

    alternate_host_resources.register_app_alternate_host_resources(
        SAMPLE, {"sample_generic_table": ["Sample-App:Modules"]}
    )

    assert alternate_host_resources.alternate_host_resources("SAMPLE_GENERIC_TABLE") == ("sample-app:modules",)
    assert alternate_host_resources.alternate_host_resources("unregistered_host") == ()


# ---------------------------------------------------------------- 客户端产品
def _client_product(client_key: str = "sample-mobile", app_code: str = SAMPLE) -> ClientProductSpec:
    return ClientProductSpec(
        client_key=client_key,
        display_name="样例移动端",
        app_code=app_code,
        client_kind=MOBILE_APP_CLIENT_KIND,
        platform_target="android",
        supports_ota=True,
        login_tile_slot="android",
        sort_order=5,
    )


def test_app_client_products_join_kernel_catalog(restore_kernel_registries):
    with pytest.raises(ValueError, match="app_code 应为"):
        client_product_registry.register_app_client_products(SAMPLE, [_client_product(app_code=OTHER)])
    with pytest.raises(ValueError, match="重复"):
        client_product_registry.register_app_client_products(SAMPLE, [_client_product(client_key="touch-terminal-android")])
    assert client_product_registry.get_client_product("sample-mobile") is None

    client_product_registry.register_app_client_products(SAMPLE, [_client_product()])

    assert client_product_registry.get_client_product("sample-mobile").app_code == SAMPLE
    products = client_product_registry.all_client_products()
    assert set(DEFAULT_CLIENT_PRODUCTS) <= set(products)
    assert products == tuple(sorted(products, key=lambda spec: (spec.sort_order, spec.client_key)))
    with pytest.raises(ValueError, match="重复"):
        client_product_registry.register_app_client_products(OTHER, [_client_product(app_code=OTHER)])


# ---------------------------------------------------------------- 定时任务
async def _sample_handler(tenant_id: int, params: dict) -> dict:
    return {"ok": True}


def _preset(code: str = "sample-app.sync", required_app: str = SAMPLE) -> ScheduledJobPreset:
    return ScheduledJobPreset(
        code=code,
        name="样例同步",
        description="",
        module="warehouse",
        required_app=required_app,
        default_cron="0 * * * *",
    )


def test_app_scheduled_jobs_and_handlers(restore_kernel_registries):
    with pytest.raises(ValueError, match="required_app 应为"):
        scheduled_job_registry.register_app_scheduled_jobs(SAMPLE, [_preset(required_app=OTHER)])
    with pytest.raises(ValueError, match="重复"):
        scheduled_job_registry.register_app_scheduled_jobs(SAMPLE, [_preset(code=KERNEL_JOB_CODE)])
    assert scheduled_job_registry.get_preset("sample-app.sync") is None

    with pytest.raises(ValueError, match="不完整"):
        scheduled_job_handlers.register_app_scheduled_job_handlers(SAMPLE, {"sample-app.sync": "not-callable"})
    with pytest.raises(ValueError, match="重复"):
        scheduled_job_handlers.register_app_scheduled_job_handlers(SAMPLE, {KERNEL_JOB_CODE: _sample_handler})
    assert scheduled_job_handlers.builtin_job_handler("sample-app.sync") is None

    scheduled_job_registry.register_app_scheduled_jobs(SAMPLE, [_preset()])
    scheduled_job_handlers.register_app_scheduled_job_handlers(SAMPLE, {"sample-app.sync": _sample_handler})

    assert scheduled_job_registry.get_preset("sample-app.sync").required_app == SAMPLE
    presets = scheduled_job_registry.all_scheduled_job_presets()
    assert presets[: len(SCHEDULED_JOB_PRESETS)] == SCHEDULED_JOB_PRESETS
    assert scheduled_job_handlers.builtin_job_handler("sample-app.sync") is _sample_handler
    assert (
        scheduled_job_handlers.builtin_job_handler(KERNEL_JOB_CODE)
        is scheduled_job_handlers.BUILTIN_JOB_HANDLERS[KERNEL_JOB_CODE]
    )
    with pytest.raises(ValueError, match="重复"):
        scheduled_job_handlers.register_app_scheduled_job_handlers(OTHER, {"sample-app.sync": _sample_handler})
