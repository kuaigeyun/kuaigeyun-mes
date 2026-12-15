"""检验报告打印模板：六类检验单各有内置预置；存量租户第一次打印时补装，且只补一次。"""

import pytest

from apps.kuaizhizao.print.preset_templates import KUAIZHIZAO_PRESET_PRINT_TEMPLATES
from apps.kuaizhizao.services import print_template_presets
from apps.kuaizhizao.services.print_service import DocumentPrintService


def _preset_for(code: str) -> dict:
    return next(item for item in KUAIZHIZAO_PRESET_PRINT_TEMPLATES if item["code"] == code)


@pytest.mark.parametrize("document_type", DocumentPrintService.INSPECTION_PRINT_DOCUMENT_TYPES)
def test_each_inspection_type_has_a_matching_builtin_preset(document_type: str) -> None:
    code = DocumentPrintService.DOCUMENT_TEMPLATE_CODES[document_type]
    preset = _preset_for(code)

    assert (preset.get("config") or {}).get("document_type") == document_type
    assert preset["content"].strip(), "预置模板不能是空的"
    assert preset.get("is_active", True) is True


class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows

    def filter(self, *_args, **_kwargs):
        return self

    async def exists(self) -> bool:
        return bool(self._rows)


@pytest.fixture
def installed(monkeypatch):
    """替身模板表 + 记录补装调用；返回 (表, 调用记录)。"""

    class _FakePrintTemplate:
        rows: list = []

        @classmethod
        def filter(cls, *_args, **_kwargs):
            return _FakeQuery(cls.rows)

    calls: list = []

    async def _record_create(tenant_id: int, item: dict) -> None:
        calls.append((tenant_id, item["code"]))
        _FakePrintTemplate.rows.append(item["code"] + "_001")

    monkeypatch.setattr(print_template_presets, "PrintTemplate", _FakePrintTemplate)
    monkeypatch.setattr(print_template_presets, "_create_builtin_preset", _record_create)
    return _FakePrintTemplate, calls


@pytest.mark.asyncio
async def test_first_print_installs_the_builtin_preset_only_once(installed) -> None:
    table, calls = installed

    assert await print_template_presets.ensure_builtin_print_preset(7, "incoming_inspection") is True
    assert await print_template_presets.ensure_builtin_print_preset(7, "incoming_inspection") is False

    assert calls == [(7, "INCOMING_INSPECTION_PRINT")]
    assert table.rows == ["INCOMING_INSPECTION_PRINT_001"]


@pytest.mark.asyncio
async def test_tenant_own_template_family_is_left_alone(installed) -> None:
    table, calls = installed
    # 租户自己改过的版本（_002）；停用、已删除的行同样算「有过」，替身表不区分状态
    table.rows = ["OQC_INSPECTION_PRINT_002"]

    assert await print_template_presets.ensure_builtin_print_preset(7, "oqc_inspection") is False
    assert calls == []


@pytest.mark.asyncio
async def test_unknown_or_preset_less_document_type_installs_nothing(installed, monkeypatch) -> None:
    _table, calls = installed

    assert await print_template_presets.ensure_builtin_print_preset(7, "not_a_document_type") is False

    monkeypatch.setattr(
        print_template_presets,
        "KUAIZHIZAO_PRESET_PRINT_TEMPLATES",
        [item for item in KUAIZHIZAO_PRESET_PRINT_TEMPLATES if item["code"] != "QUALITY_PATROL_PRINT"],
    )
    assert await print_template_presets.ensure_builtin_print_preset(7, "quality_patrol") is False
    assert calls == []
