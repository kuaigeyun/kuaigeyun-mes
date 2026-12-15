"""工序首件：报工门禁的现状判定、带原因豁免，以及首件单不计入转下道。"""

from types import SimpleNamespace

import pytest

from apps.kuaizhizao.models import process_inspection as process_inspection_module
from apps.kuaizhizao.services import first_article_gate as gate
from apps.kuaizhizao.services.inspection_policy_service import ipqc_inspection_passed_for_transfer
from infra.exceptions.exceptions import BusinessLogicError
from infra.services import business_config_service as biz_module

pytestmark = pytest.mark.asyncio


def _operation(*, fai_enabled: bool = True):
    return SimpleNamespace(
        id=7,
        tenant_id=1,
        work_order_id=100,
        operation_id=3,
        operation_name="车削",
        quality_control={
            "fai": {"enabled": fai_enabled, "plan_id": None},
            "patrol": {"enabled": False, "plan_id": None},
        },
    )


def _doc(doc_id=1, *, status="待检验", quality_status="待判定", review_status="待审核"):
    return SimpleNamespace(
        id=doc_id,
        inspection_code=f"PQ{doc_id}",
        status=status,
        quality_status=quality_status,
        review_status=review_status,
        inspection_result="已检验" if status != "待检验" else "待检验",
        qualified_quantity=1,
    )


class _LatestQuery:
    def __init__(self, row, filters):
        self._row = row
        self.filters = filters
        self.order_args = None

    def order_by(self, *args):
        self.order_args = args
        return self

    async def first(self):
        return self._row


def _install_latest(monkeypatch, row):
    calls = []

    class _FakeModel:
        @staticmethod
        def filter(**filters):
            query = _LatestQuery(row, filters)
            calls.append(query)
            return query

    monkeypatch.setattr(process_inspection_module, "ProcessInspection", _FakeModel)
    return calls


class _FakeBizConfig:
    def __init__(self, audit_required):
        self._audit_required = audit_required

    async def check_audit_required(self, _tenant_id, _code):
        return self._audit_required


async def test_classify_first_article_states():
    assert gate.classify_first_article(_doc(), audit_required=False) == gate.FAI_PENDING
    assert gate.classify_first_article(_doc(status="已检验", quality_status="不合格"), audit_required=False) == (
        gate.FAI_FAILED
    )
    passed_doc = _doc(status="已检验", quality_status="合格")
    assert gate.classify_first_article(passed_doc, audit_required=True) == gate.FAI_AWAITING_AUDIT
    assert gate.classify_first_article(passed_doc, audit_required=False) == gate.FAI_PASSED
    audited = _doc(status="已审核", quality_status="合格", review_status="已审核")
    assert gate.classify_first_article(audited, audit_required=True) == gate.FAI_PASSED


async def test_status_not_required_when_gate_off_or_operation_without_fai(monkeypatch):
    calls = _install_latest(monkeypatch, None)

    gate_off = await gate.first_article_status_for_operation(1, 100, 3, gate_enabled=False, work_order_operation=_operation())
    assert gate_off["required"] is False
    assert gate_off["state"] == gate.FAI_NOT_REQUIRED
    assert calls == []  # 门禁没开不查首件单

    no_fai = await gate.first_article_status_for_operation(
        1, 100, 3, gate_enabled=True, work_order_operation=_operation(fai_enabled=False)
    )
    assert no_fai["required"] is False
    assert calls == []


async def test_status_reads_latest_first_article_doc_of_the_operation(monkeypatch):
    calls = _install_latest(monkeypatch, _doc(9, status="已审核", quality_status="合格", review_status="已审核"))
    monkeypatch.setattr(biz_module, "BusinessConfigService", lambda: _FakeBizConfig(True))

    status = await gate.first_article_status_for_operation(
        1, 100, 3, gate_enabled=True, work_order_operation=_operation()
    )

    assert status["state"] == gate.FAI_PASSED
    assert status["inspection_id"] == 9
    assert status["inspection_code"] == "PQ9"
    assert status["operation_name"] == "车削"
    assert status["conduct_path"] == "/apps/kuaizhizao/quality-management/process-inspection/9/conduct"
    assert "已通过" in status["message"]
    # 只认工序首件这一类，且取最新一张
    assert calls[0].filters["inspection_kind"] == gate.FIRST_ARTICLE_INSPECTION_KIND
    assert calls[0].filters["work_order_id"] == 100
    assert calls[0].filters["operation_id"] == 3
    assert calls[0].order_args == ("-id",)


@pytest.mark.parametrize(
    ("row", "audit_required", "expected"),
    [
        (None, False, gate.FAI_NOT_CREATED),
        (_doc(), False, gate.FAI_PENDING),
        (_doc(status="已检验", quality_status="不合格"), False, gate.FAI_FAILED),
        (_doc(status="已检验", quality_status="合格"), True, gate.FAI_AWAITING_AUDIT),
        (_doc(status="已检验", quality_status="合格"), False, gate.FAI_PASSED),
    ],
)
async def test_status_states(monkeypatch, row, audit_required, expected):
    _install_latest(monkeypatch, row)
    monkeypatch.setattr(biz_module, "BusinessConfigService", lambda: _FakeBizConfig(audit_required))

    status = await gate.first_article_status_for_operation(
        1, 100, 3, gate_enabled=True, work_order_operation=_operation()
    )

    assert status["required"] is True
    assert status["state"] == expected
    assert status["message"]


async def test_status_resolves_gate_switch_when_not_given(monkeypatch):
    _install_latest(monkeypatch, None)

    async def _config(_tenant_id):
        return {
            "gate": {"require_fai_before_mass_reporting": True},
            "module_enabled": {"patrol": True},
        }

    from apps.kuaizhizao.services import inspection_policy_service

    monkeypatch.setattr(inspection_policy_service, "get_quality_effective_config", _config)
    status = await gate.first_article_status_for_operation(1, 100, 3, work_order_operation=_operation())
    assert status["required"] is True
    assert status["state"] == gate.FAI_NOT_CREATED


class _AwaitableRows:
    def __init__(self, rows):
        self._rows = rows

    def order_by(self, *_args):
        return self

    def __await__(self):
        async def _rows():
            return self._rows

        return _rows().__await__()


async def test_states_for_work_order_take_latest_doc_of_each_operation(monkeypatch):
    """整单批量版与逐工序版同口径：每个工序取 id 最大的一张首件单；没落章的老工序行 = 没要求。"""
    required_op = _operation()
    plain_op = SimpleNamespace(id=8, operation_id=4, operation_name="钻孔", quality_control=None)
    rows = [
        SimpleNamespace(
            id=1, operation_id=3, inspection_code="PQ1", status="已检验", quality_status="不合格",
            review_status="已审核", inspection_result="已检验",
        ),
        SimpleNamespace(
            id=5, operation_id=3, inspection_code="PQ5", status="待检验", quality_status="待判定",
            review_status="待审核", inspection_result="待检验",
        ),
        SimpleNamespace(
            id=2, operation_id=4, inspection_code="PQ2", status="已审核", quality_status="合格",
            review_status="已审核", inspection_result="已审核",
        ),
    ]

    class _FakeModel:
        @staticmethod
        def filter(**filters):
            assert filters["inspection_kind"] == gate.FIRST_ARTICLE_INSPECTION_KIND
            assert filters["work_order_id"] == 100
            assert sorted(filters["operation_id__in"]) == [3, 4]
            return _AwaitableRows(rows)

    monkeypatch.setattr(process_inspection_module, "ProcessInspection", _FakeModel)
    monkeypatch.setattr(biz_module, "BusinessConfigService", lambda: _FakeBizConfig(True))

    states = await gate.first_article_states_for_work_order(
        1, 100, [required_op, plain_op], gate_enabled=True
    )

    assert set(states) == {3, 4}
    assert states[3]["required"] is True
    assert states[3]["state"] == gate.FAI_PENDING
    assert states[3]["inspection_id"] == 5
    assert states[4]["required"] is False
    assert states[4]["state"] == gate.FAI_PASSED
    assert states[4]["inspection_code"] == "PQ2"

    monkeypatch.setattr(process_inspection_module, "ProcessInspection", lambda **_f: None)
    empty = await gate.first_article_states_for_work_order(1, 100, [], gate_enabled=True)
    assert empty == {}


async def test_gate_passes_when_not_required_or_passed(monkeypatch):
    _install_latest(monkeypatch, None)
    exempt = await gate.assert_first_article_before_reporting(
        1,
        _operation(fai_enabled=False),
        gate_enabled=True,
        exemption_reason=None,
        exempt_allowed=False,
        exempted_by=1,
    )
    assert exempt == {}

    _install_latest(monkeypatch, _doc(2, status="已审核", quality_status="合格", review_status="已审核"))
    monkeypatch.setattr(biz_module, "BusinessConfigService", lambda: _FakeBizConfig(True))
    exempt = await gate.assert_first_article_before_reporting(
        1,
        _operation(),
        gate_enabled=True,
        exemption_reason=None,
        exempt_allowed=False,
        exempted_by=1,
    )
    assert exempt == {}


async def test_gate_blocks_without_reason(monkeypatch):
    _install_latest(monkeypatch, None)

    with pytest.raises(BusinessLogicError, match="首件检验通过后才能批量报工"):
        await gate.assert_first_article_before_reporting(
            1,
            _operation(),
            gate_enabled=True,
            exemption_reason="   ",
            exempt_allowed=True,
            exempted_by=1,
        )


async def test_gate_exemption_needs_permission_and_meaningful_reason(monkeypatch):
    _install_latest(monkeypatch, None)
    operation = _operation()

    with pytest.raises(BusinessLogicError, match="报工审核权限"):
        await gate.assert_first_article_before_reporting(
            1, operation, gate_enabled=True, exemption_reason="客户急单放行", exempt_allowed=False, exempted_by=1
        )
    with pytest.raises(BusinessLogicError, match="至少 4 个字"):
        await gate.assert_first_article_before_reporting(
            1, operation, gate_enabled=True, exemption_reason="放行", exempt_allowed=True, exempted_by=1
        )


async def test_gate_records_exemption_on_reporting_record(monkeypatch):
    _install_latest(monkeypatch, _doc(status="已检验", quality_status="不合格"))
    monkeypatch.setattr(biz_module, "BusinessConfigService", lambda: _FakeBizConfig(True))

    exempt = await gate.assert_first_article_before_reporting(
        1,
        _operation(),
        gate_enabled=True,
        exemption_reason="  首件尺寸超差已让步接收，主管确认  ",
        exempt_allowed=True,
        exempted_by=15,
        exempted_by_name="张主管",
    )

    assert exempt == {
        "fai_exemption_reason": "首件尺寸超差已让步接收，主管确认",
        "fai_exempted_by": 15,
        "fai_exempted_by_name": "张主管",
    }


async def test_first_article_does_not_count_towards_transfer():
    first_article = SimpleNamespace(
        status="已审核", quality_status="合格", qualified_quantity=10, inspection_kind="first_article"
    )
    regular = SimpleNamespace(status="已审核", quality_status="合格", qualified_quantity=10, inspection_kind="process")

    assert await ipqc_inspection_passed_for_transfer(1, first_article, audit_required=False) is False
    assert await ipqc_inspection_passed_for_transfer(1, regular, audit_required=False) is True
