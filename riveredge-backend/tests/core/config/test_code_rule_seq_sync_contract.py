"""编码规则序号校准契约：页面、实体映射、派生表三者一致（内核自带的与各应用登记的分别核对）。"""

import importlib

from core.config import code_rule_pages
from core.config.code_rule_entity_models import (
    ENTITY_MODEL_BY_RULE_CODE,
    all_entity_model_by_rule_code,
)
from core.config.code_rule_pages import (
    CODE_RULE_PAGES,
    build_rule_code_entity_for_seq_sync,
    iter_all_code_rule_pages,
)
from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded
from core.models.model_fields import model_has_field


def _auto_rule_codes(pages) -> set[str]:
    return {
        (page.get("rule_code") or "").strip()
        for page in pages
        if page.get("auto_generate") and (page.get("rule_code") or "").strip()
    }


def test_build_rule_code_entity_for_seq_sync_covers_all_auto_generate_pages():
    # 内核自带的页面只配内核自带的实体绑定
    kernel_built = build_rule_code_entity_for_seq_sync(CODE_RULE_PAGES, ENTITY_MODEL_BY_RULE_CODE)
    assert set(kernel_built) == _auto_rule_codes(CODE_RULE_PAGES)
    # 应用登记页面时按「内核 + 已登记应用」的全集重新派生全局映射
    ensure_dedicated_runtime_hooks_loaded()
    all_pages = list(iter_all_code_rule_pages())
    built = build_rule_code_entity_for_seq_sync()
    assert set(built) == _auto_rule_codes(all_pages)
    assert built == code_rule_pages.RULE_CODE_ENTITY_FOR_SEQ_SYNC
    # 应用登记的页面排在内核页面之后，内核清单本身不带应用的页面
    assert all_pages[: len(CODE_RULE_PAGES)] == CODE_RULE_PAGES


def test_entity_models_are_importable():
    ensure_dedicated_runtime_hooks_loaded()
    for rule_code, (module_path, class_name, attr_name) in code_rule_pages.RULE_CODE_ENTITY_FOR_SEQ_SYNC.items():
        mod = importlib.import_module(module_path)
        model_cls = getattr(mod, class_name)
        assert model_has_field(model_cls, attr_name), (
            f"{rule_code} missing field {attr_name} on {class_name}"
        )


def test_quotation_uses_series_code_for_seq_sync():
    cfg = code_rule_pages.RULE_CODE_ENTITY_FOR_SEQ_SYNC["QUOTATION_CODE"]
    assert cfg[2] == "quotation_series_code"


def test_entity_registry_matches_auto_pages():
    kernel_auto_pages = {
        (page.get("rule_code") or "").strip()
        for page in CODE_RULE_PAGES
        if page.get("auto_generate") and (page.get("rule_code") or "").strip()
    }
    assert set(ENTITY_MODEL_BY_RULE_CODE) == kernel_auto_pages

    ensure_dedicated_runtime_hooks_loaded()
    all_auto_pages = {
        (page.get("rule_code") or "").strip()
        for page in iter_all_code_rule_pages()
        if page.get("auto_generate") and (page.get("rule_code") or "").strip()
    }
    assert set(all_entity_model_by_rule_code()) == all_auto_pages
