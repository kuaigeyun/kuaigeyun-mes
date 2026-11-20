"""
销售订单编号：下游检测与改号后快照同步。
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from loguru import logger

from apps.kuaizhizao.constants import DemandStatus, normalize_status
from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.models.sales_order import SalesOrder
from core.services.document_code_editability import (
    REASON_HAS_DOWNSTREAM,
    REASON_MANUAL_EDIT_DISABLED,
    resolve_document_code_editable,
)
from core.services.business.code_generation_service import CodeGenerationService
from infra.exceptions.exceptions import BusinessLogicError, ValidationError


def _is_sales_order_draft(order: SalesOrder) -> bool:
    return normalize_status(str(order.status or "")) == DemandStatus.DRAFT.value


def _lazy_work_order_model():
    from apps.kuaizhizao.models.work_order import WorkOrder

    return WorkOrder


def _lazy_sales_delivery_model():
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery

    return SalesDelivery


def _lazy_shipment_notice_model():
    from apps.kuaizhizao.models.shipment_notice import ShipmentNotice

    return ShipmentNotice


def _lazy_sales_return_model():
    from apps.kuaizhizao.models.sales_return import SalesReturn

    return SalesReturn


_SALES_ORDER_DOWNSTREAM_FK_SPECS: List[Tuple[Any, str]] = [
    (_lazy_work_order_model, "sales_order_id"),
    (_lazy_sales_delivery_model, "sales_order_id"),
    (_lazy_shipment_notice_model, "sales_order_id"),
    (_lazy_sales_return_model, "sales_order_id"),
]

_SALES_ORDER_DOWNSTREAM_RELATION_TYPES = (
    "purchase_order",
    "purchase_requisition",
    "work_order",
    "demand_computation",
    "shipment_notice",
    "sales_delivery",
)


async def _active_sales_order_downstream_relation_rows(
    tenant_id: int,
    sales_order_ids: List[int],
) -> List[Dict[str, Any]]:
    """返回目标单据仍存在且未软删的销售订单下游关系。"""
    if not sales_order_ids:
        return []

    rows = await DocumentRelation.filter(
        tenant_id=tenant_id,
        source_type="sales_order",
        source_id__in=sales_order_ids,
        target_type__in=_SALES_ORDER_DOWNSTREAM_RELATION_TYPES,
    ).values(
        "source_id",
        "target_type",
        "target_id",
        "target_code",
        "target_name",
    )
    if not rows:
        return []

    from apps.kuaizhizao.services.document_relation_new_service import (
        DocumentRelationNewService,
    )

    peers = [(str(row["target_type"]), int(row["target_id"])) for row in rows]
    deleted_map = await DocumentRelationNewService().batch_peer_deleted_flags(
        tenant_id,
        peers,
    )
    return [row for row, peer in zip(rows, peers) if not deleted_map.get(peer, True)]


async def sales_order_downstream_by_ids(
    tenant_id: int, sales_order_ids: List[int]
) -> dict[int, bool]:
    """列表 capabilities 批量检测：工单/出库/发货通知/销售退货 FK + 关联表下推采购等。"""
    if not sales_order_ids:
        return {}
    result: dict[int, bool] = {int(i): False for i in sales_order_ids}

    def _mark(order_id: int) -> None:
        result[int(order_id)] = True

    for loader, field in _SALES_ORDER_DOWNSTREAM_FK_SPECS:
        model = loader()
        fields_map = getattr(getattr(model, "_meta", None), "fields_map", {}) or {}
        if field not in fields_map:
            continue
        filters: Dict[str, Any] = {
            "tenant_id": tenant_id,
            f"{field}__in": sales_order_ids,
        }
        if "deleted_at" in fields_map:
            filters["deleted_at__isnull"] = True
        related_ids = await model.filter(**filters).values_list(field, flat=True)
        for oid in related_ids:
            if oid is not None:
                _mark(int(oid))

    # 无 sales_order_id FK 的下推单据依赖关系表，残留关系不应算有效下游。
    relation_rows = await _active_sales_order_downstream_relation_rows(
        tenant_id,
        sales_order_ids,
    )
    for row in relation_rows:
        if str(row.get("target_type") or "") in _SALES_ORDER_CAPABILITY_NONBLOCKING_DOWNSTREAM_TYPES:
            continue
        oid = row.get("source_id")
        if oid is not None:
            _mark(int(oid))
    return result


_SALES_ORDER_DOWNSTREAM_TYPE_LABELS: Dict[str, str] = {
    "work_order": "生产工单",
    "purchase_order": "采购订单",
    "purchase_requisition": "采购申请",
    "demand_computation": "需求计算",
    "shipment_notice": "发货通知",
    "sales_delivery": "销售出库",
    "sales_return": "销售退货",
    "sales_invoice": "销售发票",
    "delivery_project": "交付项目",
}

# 销售订单删除时会级联处理的伴随单据，不作为「不可删除」的下游拦截
_SALES_ORDER_DELETE_IGNORE_DOWNSTREAM_TYPES = frozenset({"demand"})

# 反审核/删单/改号门禁：仅剩需求计算头单时由撤回计算处理，不算有效下游
_SALES_ORDER_CAPABILITY_NONBLOCKING_DOWNSTREAM_TYPES = frozenset(
    {"demand", "demand_computation"}
)


def _flatten_active_downstream_nodes(
    nodes: List[Any],
    collected: Optional[Dict[Tuple[str, int], Dict[str, Any]]] = None,
) -> Dict[Tuple[str, int], Dict[str, Any]]:
    """仅收集未删除的下游节点（忽略 is_deleted / 级联伴随 demand）。"""
    if collected is None:
        collected = {}
    for node in nodes:
        doc_type = str(getattr(node, "document_type", "") or "")
        if doc_type in _SALES_ORDER_DELETE_IGNORE_DOWNSTREAM_TYPES:
            _flatten_active_downstream_nodes(getattr(node, "children", None) or [], collected)
            continue
        if bool(getattr(node, "is_deleted", False)):
            # 已删节点的子树仍可能挂着有效单据，继续下钻
            _flatten_active_downstream_nodes(getattr(node, "children", None) or [], collected)
            continue
        doc_id = int(getattr(node, "document_id", 0) or 0)
        if doc_id <= 0:
            continue
        key = (doc_type, doc_id)
        if key not in collected:
            collected[key] = {
                "document_type": doc_type,
                "document_id": doc_id,
                "document_code": getattr(node, "document_code", None),
                "document_name": getattr(node, "document_name", None),
            }
        _flatten_active_downstream_nodes(getattr(node, "children", None) or [], collected)
    return collected


async def list_sales_order_active_downstream_documents(
    tenant_id: int, sales_order_id: int
) -> List[Dict[str, Any]]:
    """销售订单有效下游（未软删），用于删除/改号门禁与报错明细。"""
    from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService

    trace = await DocumentRelationNewService().trace_document_chain(
        tenant_id=tenant_id,
        document_type="sales_order",
        document_id=sales_order_id,
        direction="downstream",
        max_depth=10,
    )
    collected = _flatten_active_downstream_nodes(trace.downstream_chain)
    if collected:
        return list(collected.values())

    downstream_map = await sales_order_downstream_by_ids(tenant_id, [sales_order_id])
    if not downstream_map.get(sales_order_id, False):
        return []

    # FK / 关联表兜底：追溯树为空但仍有有效下游时，补齐明细
    docs: List[Dict[str, Any]] = []
    for loader, field in _SALES_ORDER_DOWNSTREAM_FK_SPECS:
        model = loader()
        fields_map = getattr(getattr(model, "_meta", None), "fields_map", {}) or {}
        if field not in fields_map:
            continue
        filters: Dict[str, Any] = {
            "tenant_id": tenant_id,
            field: sales_order_id,
        }
        if "deleted_at" in fields_map:
            filters["deleted_at__isnull"] = True
        rows = await model.filter(**filters).limit(20)
        type_name = {
            _lazy_work_order_model: "work_order",
            _lazy_sales_delivery_model: "sales_delivery",
            _lazy_shipment_notice_model: "shipment_notice",
            _lazy_sales_return_model: "sales_return",
        }.get(loader, "downstream")
        for row in rows:
            code = (
                getattr(row, "code", None)
                or getattr(row, "delivery_code", None)
                or getattr(row, "notice_code", None)
                or getattr(row, "return_code", None)
            )
            docs.append(
                {
                    "document_type": type_name,
                    "document_id": int(row.id),
                    "document_code": code,
                    "document_name": getattr(row, "name", None),
                }
            )

    relation_rows = await _active_sales_order_downstream_relation_rows(
        tenant_id,
        [sales_order_id],
    )
    seen = {(d["document_type"], int(d["document_id"])) for d in docs}
    for row in relation_rows[:40]:
        key = (str(row["target_type"]), int(row["target_id"]))
        if key in seen:
            continue
        seen.add(key)
        docs.append(
            {
                "document_type": str(row["target_type"]),
                "document_id": int(row["target_id"]),
                "document_code": row.get("target_code"),
                "document_name": row.get("target_name"),
            }
        )
    return docs


def filter_sales_order_capability_blocking_documents(
    docs: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """capabilities 门禁用：过滤不阻断反审核/删单的伴随单（如孤立需求计算头）。"""
    if not docs:
        return []
    return [
        d
        for d in docs
        if str(d.get("document_type") or "")
        not in _SALES_ORDER_CAPABILITY_NONBLOCKING_DOWNSTREAM_TYPES
    ]


def format_sales_order_downstream_labels(docs: List[Dict[str, Any]], *, limit: int = 5) -> str:
    parts: List[str] = []
    for doc in docs[:limit]:
        type_label = _SALES_ORDER_DOWNSTREAM_TYPE_LABELS.get(
            str(doc.get("document_type") or ""),
            str(doc.get("document_type") or "下游"),
        )
        code = str(doc.get("document_code") or doc.get("document_id") or "").strip()
        parts.append(f"{type_label}{code}" if code else type_label)
    if len(docs) > limit:
        parts.append(f"等{len(docs)}单")
    return "、".join(parts)


async def sales_order_has_downstream_documents(tenant_id: int, sales_order_id: int) -> bool:
    docs = await list_sales_order_active_downstream_documents(tenant_id, sales_order_id)
    return bool(filter_sales_order_capability_blocking_documents(docs))


async def resolve_sales_order_code_editable(
    tenant_id: int,
    order: SalesOrder,
    *,
    allow_manual_edit: bool = True,
) -> tuple[bool, str | None]:
    has_downstream = await sales_order_has_downstream_documents(tenant_id, int(order.id))
    return resolve_document_code_editable(
        is_draft=_is_sales_order_draft(order),
        has_downstream=has_downstream,
        allow_manual_edit=allow_manual_edit,
    )


async def assert_sales_order_code_change_allowed(
    tenant_id: int,
    order: SalesOrder,
    new_code: str,
    *,
    allow_manual_edit: bool = True,
) -> None:
    new_code = (new_code or "").strip()
    if not new_code:
        raise ValidationError("销售订单编号不能为空")
    old_code = (order.order_code or "").strip()
    if new_code == old_code:
        return

    editable, reason = await resolve_sales_order_code_editable(
        tenant_id,
        order,
        allow_manual_edit=allow_manual_edit,
    )
    if not editable:
        if reason == REASON_MANUAL_EDIT_DISABLED:
            raise BusinessLogicError("当前编号规则不允许手工修改订单编号，请在编号规则中开启「允许手工修改」后再试")
        if reason == REASON_HAS_DOWNSTREAM:
            docs = await list_sales_order_active_downstream_documents(tenant_id, int(order.id))
            labels = format_sales_order_downstream_labels(docs)
            if labels:
                raise BusinessLogicError(
                    f"本销售订单已生成下游单据（{labels}），订单编号不可再修改。"
                    "请先处理或作废相关下游单据后再改号。"
                )
            raise BusinessLogicError(
                "本销售订单已生成下游单据，订单编号不可再修改。请先处理或作废相关下游单据后再改号。"
            )
        raise BusinessLogicError(
            "当前销售订单不允许修改订单编号（仅草稿或无下游单据时可改）"
        )

    exists = await CodeGenerationService._check_code_exists(
        tenant_id=tenant_id,
        code=new_code,
        entity_type="sales_order",
    )
    if exists and new_code != old_code:
        other = await SalesOrder.get_or_none(
            tenant_id=tenant_id,
            order_code=new_code,
            deleted_at__isnull=True,
        )
        if other and int(other.id) != int(order.id):
            raise ValidationError("销售订单编号已存在")


async def sync_sales_order_code_snapshots(
    tenant_id: int,
    sales_order_id: int,
    new_code: str,
    *,
    old_code: str | None = None,
) -> None:
    """改号后同步 sales_order_id 关联的快照编码与单据关系。"""
    new_code = (new_code or "").strip()
    if not new_code:
        return

    snapshot_specs: List[Tuple[Any, str, str]] = [
        (_lazy_work_order_model, "sales_order_id", "sales_order_code"),
        (_lazy_sales_delivery_model, "sales_order_id", "sales_order_code"),
        (_lazy_shipment_notice_model, "sales_order_id", "sales_order_code"),
        (_lazy_sales_return_model, "sales_order_id", "sales_order_code"),
        (_lazy_delivery_notice_model, "sales_order_id", "sales_order_code"),
        (_lazy_delivery_project_model, "sales_order_id", "sales_order_code"),
        (_lazy_oqc_inspection_model, "sales_order_id", "sales_order_code"),
        (_lazy_finished_goods_receipt_model, "sales_order_id", "sales_order_code"),
        (_lazy_finished_goods_inspection_model, "sales_order_id", "sales_order_code"),
        (_lazy_after_sales_ticket_model, "sales_order_id", "sales_order_code"),
        (_lazy_after_sales_service_model, "sales_order_id", "sales_order_code"),
        (_lazy_quotation_model, "sales_order_id", "sales_order_code"),
    ]

    for loader, id_field, code_field in snapshot_specs:
        model = loader()
        fields_map = getattr(getattr(model, "_meta", None), "fields_map", {}) or {}
        if id_field not in fields_map or code_field not in fields_map:
            continue
        filters: Dict[str, Any] = {"tenant_id": tenant_id, id_field: sales_order_id}
        if "deleted_at" in fields_map:
            filters["deleted_at__isnull"] = True
        await model.filter(**filters).update(**{code_field: new_code})

    from apps.kuaizhizao.models.demand import Demand

    demand_filters: Dict[str, Any] = {
        "tenant_id": tenant_id,
        "source_type": "sales_order",
        "source_id": sales_order_id,
        "deleted_at__isnull": True,
    }
    await Demand.filter(**demand_filters).update(source_code=new_code)
    if old_code:
        await Demand.filter(**demand_filters, demand_code=old_code).update(demand_code=new_code)

    await DocumentRelation.filter(
        tenant_id=tenant_id,
        source_type="sales_order",
        source_id=sales_order_id,
    ).update(source_code=new_code, source_name=new_code)

    logger.info(
        "销售订单 {} 编号已同步快照为 {}",
        sales_order_id,
        new_code,
    )


def _lazy_delivery_notice_model():
    from apps.kuaizhizao.models.delivery_notice import DeliveryNotice

    return DeliveryNotice


def _lazy_delivery_project_model():
    from apps.kuaizhizao.models.delivery_project import DeliveryProject

    return DeliveryProject


def _lazy_oqc_inspection_model():
    from apps.kuaizhizao.models.oqc_inspection import OQCInspection

    return OQCInspection


def _lazy_finished_goods_receipt_model():
    from apps.kuaizhizao.models.finished_goods_receipt import FinishedGoodsReceipt

    return FinishedGoodsReceipt


def _lazy_finished_goods_inspection_model():
    from apps.kuaizhizao.models.finished_goods_inspection import FinishedGoodsInspection

    return FinishedGoodsInspection


def _lazy_after_sales_ticket_model():
    from apps.kuaizhizao.models.after_sales_ticket import AfterSalesTicket

    return AfterSalesTicket


def _lazy_after_sales_service_model():
    # 售后服务资产台账持有销售订单快照；无 AfterSalesService 聚合模型
    from apps.kuaizhizao.models.after_sales_service import ServiceAsset

    return ServiceAsset


def _lazy_quotation_model():
    from apps.kuaizhizao.models.quotation import Quotation

    return Quotation
