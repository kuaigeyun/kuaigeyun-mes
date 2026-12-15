"""audit_record_enricher：audit 须声明在响应 schema 中方可序列化到 API。"""

from datetime import datetime

import pytest
from pydantic import BaseModel

from core.schemas.base import BaseSchema
from core.services.approval.audit_record_enricher import (
    _apply_audit,
    enrich_data_payload,
    enrich_items_payload,
)


class _AuditCarrierResponse(BaseSchema):
    id: int
    status: str
    review_status: str
    created_at: datetime
    updated_at: datetime


class _PlainResponse(BaseModel):
    id: int
    status: str
    review_status: str


def _enrich(status: str = "草稿", review_status: str = "PENDING"):
    now = datetime(2026, 1, 1, 12, 0, 0)
    return _apply_audit(
        _AuditCarrierResponse(
            id=1,
            status=status,
            review_status=review_status,
            created_at=now,
            updated_at=now,
        ),
        entity_type="sales_contract",
        enabled=True,
        status_field="status",
        review_status_field="review_status",
    )


def test_apply_audit_serializes_on_base_schema_response():
    enriched = _enrich()
    assert enriched.audit is not None
    assert enriched.audit["phase"] == "draft"
    assert enriched.model_dump().get("audit", {}).get("phase") == "draft"


def test_apply_audit_not_in_api_dump_without_declared_field():
    now = datetime(2026, 1, 1, 12, 0, 0)
    enriched = _apply_audit(
        _PlainResponse(id=1, status="草稿", review_status="PENDING"),
        entity_type="sales_contract",
        enabled=True,
        status_field="status",
        review_status_field="review_status",
    )
    assert enriched.model_dump().get("audit") is None


def _draft_row(row_id: int) -> _AuditCarrierResponse:
    # 草稿 + DRAFT 不触发审批实例查询，用例不连库
    now = datetime(2026, 1, 1, 12, 0, 0)
    return _AuditCarrierResponse(
        id=row_id, status="草稿", review_status="DRAFT", created_at=now, updated_at=now
    )


@pytest.mark.asyncio
async def test_payload_alias_keys_all_get_enriched_rows():
    """data / items 指向同一个列表时两个键都要换成带 audit 的副本。

    Pydantic 行是换成副本的新列表；只换 items 一个键时，读 data 的调用方拿到的还是没有 audit 的原件
    （出货 / 委外 / 巡检检验列表曾因此整列没有审核状态）。
    """
    rows = [_draft_row(1), _draft_row(2)]
    payload = await enrich_items_payload(
        1,
        "sales_contract",
        {"data": rows, "items": rows, "total": 2},
        audit_enabled=True,
    )
    assert [row.audit["phase"] for row in payload["data"]] == ["draft", "draft"]
    assert [row.audit["phase"] for row in payload["items"]] == ["draft", "draft"]


@pytest.mark.asyncio
async def test_payload_without_alias_only_enriches_requested_key():
    rows = [_draft_row(1)]
    other = [_draft_row(2)]
    payload = await enrich_data_payload(
        1,
        "sales_contract",
        {"data": rows, "items": other, "total": 1},
        audit_enabled=True,
    )
    assert payload["data"][0].audit["phase"] == "draft"
    assert other[0].audit is None
    assert payload["items"] is other
