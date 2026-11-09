"""
成品检验（FQC）服务。从 quality_service 拆出；行为不变。
"""

from __future__ import annotations

from apps.kuaizhizao.services.quality_inspection_helpers import *  # noqa: F403

class FinishedGoodsInspectionService(AppBaseService[FinishedGoodsInspection]):
    """成品检验单服务"""

    def __init__(self):
        super().__init__(FinishedGoodsInspection)

    async def _pushed_rework_qty_by_inspection_ids(
        self,
        tenant_id: int,
        inspection_ids: List[int],
    ) -> Dict[int, "Decimal"]:
        from decimal import Decimal
        from apps.kuaizhizao.models.document_relation import DocumentRelation
        from apps.kuaizhizao.models.rework_order import ReworkOrder

        ids = [int(v) for v in inspection_ids if v is not None]
        if not ids:
            return {}

        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="finished_goods_inspection",
            source_id__in=ids,
            target_type="rework_order",
        ).values_list("source_id", "target_id")

        target_ids = list({int(tgt) for _, tgt in relations if tgt is not None})
        rework_qty_by_id: Dict[int, Decimal] = {}
        if target_ids:
            rows = await ReworkOrder.filter(
                tenant_id=tenant_id,
                id__in=target_ids,
                deleted_at__isnull=True,
            ).exclude(
                status__in=["cancelled", "CANCELLED", "已取消"]
            ).values_list("id", "quantity")
            rework_qty_by_id = {
                int(rid): Decimal(str(qty or 0)) for rid, qty in rows
            }

        pushed: Dict[int, Decimal] = {}
        for src_id, tgt_id in relations:
            qty = rework_qty_by_id.get(int(tgt_id), Decimal("0"))
            if qty <= 0:
                continue
            sid = int(src_id)
            pushed[sid] = pushed.get(sid, Decimal("0")) + qty
        return pushed

    async def _pushed_rework_quantity_for_inspection(
        self,
        tenant_id: int,
        inspection_id: int,
    ) -> Decimal:
        pushed_map = await self._pushed_rework_qty_by_inspection_ids(
            tenant_id, [inspection_id]
        )
        return Decimal(str(pushed_map.get(int(inspection_id), 0) or 0))

    async def _pushed_inbound_qty_by_inspection_ids(
        self,
        tenant_id: int,
        inspection_ids: List[int],
    ) -> Dict[int, "Decimal"]:
        from decimal import Decimal
        from apps.kuaizhizao.models.finished_goods_receipt import FinishedGoodsReceipt
        from apps.kuaizhizao.models.finished_goods_receipt_item import FinishedGoodsReceiptItem
        from apps.kuaizhizao.models.semi_finished_goods_receipt import SemiFinishedGoodsReceipt
        from apps.kuaizhizao.models.semi_finished_goods_receipt_item import SemiFinishedGoodsReceiptItem

        ids = [int(v) for v in inspection_ids if v is not None]
        if not ids:
            return {}

        void_statuses = frozenset(
            {
                "已作废",
                "作废",
                "void",
                "VOID",
                "cancelled",
                "CANCELLED",
                "已取消",
                "cancel",
                "CANCEL",
            }
        )
        pushed: Dict[int, Decimal] = {}

        async def _accumulate_items(items: List[Any], receipt_model: Any) -> None:
            if not items:
                return
            receipt_ids = list({int(i.receipt_id) for i in items if getattr(i, "receipt_id", None)})
            if not receipt_ids:
                return
            active_ids = set(
                await receipt_model.filter(
                    tenant_id=tenant_id,
                    id__in=receipt_ids,
                    deleted_at__isnull=True,
                )
                .exclude(status__in=list(void_statuses))
                .values_list("id", flat=True)
            )
            for item in items:
                receipt_id = getattr(item, "receipt_id", None)
                if receipt_id is None or int(receipt_id) not in active_ids:
                    continue
                insp_id = getattr(item, "quality_inspection_id", None)
                if insp_id is None:
                    continue
                qty = getattr(item, "receipt_quantity", None) or getattr(item, "qualified_quantity", None) or 0
                try:
                    qty_dec = Decimal(str(qty))
                except Exception:
                    continue
                if qty_dec <= 0:
                    continue
                sid = int(insp_id)
                pushed[sid] = pushed.get(sid, Decimal("0")) + qty_dec

        fg_items = await FinishedGoodsReceiptItem.filter(
            tenant_id=tenant_id,
            quality_inspection_id__in=ids,
        ).all()
        await _accumulate_items(fg_items, FinishedGoodsReceipt)

        sf_items = await SemiFinishedGoodsReceiptItem.filter(
            tenant_id=tenant_id,
            quality_inspection_id__in=ids,
        ).all()
        await _accumulate_items(sf_items, SemiFinishedGoodsReceipt)
        return pushed

    async def _pushed_inbound_quantity_for_inspection(
        self,
        tenant_id: int,
        inspection_id: int,
    ) -> Decimal:
        pushed_map = await self._pushed_inbound_qty_by_inspection_ids(
            tenant_id, [inspection_id]
        )
        return Decimal(str(pushed_map.get(int(inspection_id), 0) or 0))

    async def _resolve_fqc_push_inbound_max_quantity(
        self,
        tenant_id: int,
        inspection: Any,
        *,
        pushed_inbound: float,
    ) -> float:
        from decimal import Decimal
        from apps.kuaizhizao.services.inspection_policy_service import (
            _fqc_transferable_qualified_quantity,
            get_fqc_inbound_remaining_quantity,
        )
        from apps.kuaizhizao.services.warehouse_service import FinishedGoodsReceiptService

        qualified = float(_fqc_transferable_qualified_quantity(inspection))
        inspection_remaining = max(0.0, qualified - float(pushed_inbound or 0))
        if inspection_remaining <= 0:
            return 0.0

        work_order_id = getattr(inspection, "work_order_id", None)
        material_id = getattr(inspection, "material_id", None)
        if not work_order_id or not material_id:
            return 0.0

        wo_remaining = float(
            await get_fqc_inbound_remaining_quantity(
                tenant_id,
                int(work_order_id),
                int(material_id),
            )
        )
        max_push = min(inspection_remaining, wo_remaining)
        if max_push <= 0:
            return 0.0

        quota = await FinishedGoodsReceiptService()._get_work_order_inbound_quota(
            tenant_id,
            int(work_order_id),
        )
        wo_pending = float(quota.get("pending") or 0)
        return max(0.0, min(max_push, wo_pending))

    async def _fqc_enrich_context(
        self,
        tenant_id: int,
        inspection_id: int,
    ) -> Dict[str, Any]:
        pushed_rework = await self._pushed_rework_quantity_for_inspection(tenant_id, inspection_id)
        pushed_inbound = await self._pushed_inbound_quantity_for_inspection(tenant_id, inspection_id)
        audit_required = await _is_quality_audit_required(tenant_id, "finished_goods_inspection")
        return {
            "supports_push_rework": True,
            "supports_push_inbound": True,
            "pushed_rework_quantity": Decimal(str(pushed_rework or 0)),
            "pushed_inbound_quantity": Decimal(str(pushed_inbound or 0)),
            "fqc_audit_required": audit_required,
        }

    async def preview_push_to_rework(
        self,
        tenant_id: int,
        inspection_id: int,
    ) -> dict:
        """成品检验不合格下推返工单预览（不实际创建）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            derive_quality_inspection_capabilities,
        )

        inspection = await FinishedGoodsInspection.get_or_none(
            tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
        )
        if not inspection:
            raise NotFoundError(f"成品检验单不存在: {inspection_id}")

        pushed = await self._pushed_rework_quantity_for_inspection(tenant_id, inspection_id)
        caps = derive_quality_inspection_capabilities(
            inspection,
            supports_push_rework=True,
            pushed_rework_quantity=pushed,
        )
        push_cap = caps.push_rework
        # preview 仅展示；落库 push_to_rework 已用 Decimal
        unqualified = float(inspection.unqualified_quantity or 0)
        max_push = max(0.0, unqualified - float(pushed))
        preview_items: List[Dict[str, Any]] = []
        if max_push > 0:
            preview_items.append(
                {
                    "item_id": int(inspection.id),
                    "material_id": inspection.material_id,
                    "material_code": inspection.material_code,
                    "material_name": inspection.material_name,
                    "material_spec": getattr(inspection, "material_spec", None),
                    "quantity": unqualified,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                }
            )

        has_blocking = not push_cap.allowed or not preview_items
        blocking_reason = push_cap.reason if not push_cap.allowed else (
            "finished_goods_inspection.push_rework.no_unqualified"
            if not preview_items
            else None
        )
        return {
            "target_type": "rework_order",
            "order_id": inspection.id,
            "order_code": inspection.inspection_code,
            "summary": (
                f"请确认将从不合格数量下推返工单（可下推 {max_push}/{unqualified}）"
                if not has_blocking
                else "当前成品检验单不可下推返工单"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "确认后将按所选数量生成返工单；删除未完成的返工单后，可下推数量自动回退。",
        }

    async def create_finished_goods_inspection(self, tenant_id: int, inspection_data: FinishedGoodsInspectionCreate, created_by: int) -> FinishedGoodsInspectionResponse:
        """创建成品检验单"""
        await _require_fqc_stage_enabled(tenant_id)
        finished_enabled = await _is_finished_inspection_enabled(tenant_id)
        if not finished_enabled:
            raise BusinessLogicError("当前组织未开启成品检验，禁止创建成品检验单")
        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            today = today_site_str()
            code = await self.generate_code(tenant_id, "FINISHED_GOODS_INSPECTION_CODE", prefix=f"FQ{today}")

            create_data = inspection_data.model_dump(exclude_unset=True, exclude={'created_by'})
            template = await _resolve_inspection_template_fields(
                tenant_id,
                create_data.get("material_id"),
                "fqc",
            )
            for k, v in template.items():
                create_data.setdefault(k, v)
            create_data.update(
                await _quality_inspection_initial_review_fields(tenant_id, "finished_goods_inspection")
            )
            await _ensure_inspection_material_unit(tenant_id, create_data)
            await _ensure_inspection_material_spec_model(tenant_id, create_data)
            customer_id, customer_name = await _resolve_fqc_customer_snapshot(
                tenant_id,
                sales_order_id=create_data.get("sales_order_id"),
                customer_id=create_data.get("customer_id"),
                customer_name=create_data.get("customer_name"),
            )
            create_data["customer_id"] = customer_id
            create_data["customer_name"] = customer_name

            inspection = await FinishedGoodsInspection.create(
                tenant_id=tenant_id,
                inspection_code=code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **create_data
            )
            return FinishedGoodsInspectionResponse.model_validate(inspection)

    async def get_finished_goods_inspection_by_id(self, tenant_id: int, inspection_id: int) -> FinishedGoodsInspectionResponse:
        """根据ID获取成品检验单"""
        from apps.kuaizhizao.services.document_lifecycle_service import (
            get_finished_goods_inspection_lifecycle,
            get_document_milestones
        )

        inspection = await FinishedGoodsInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
        if not inspection:
            raise NotFoundError(f"成品检验单不存在: {inspection_id}")
        
        milestones = await get_document_milestones(tenant_id, "finished_goods_inspection", inspection_id)
        resp = FinishedGoodsInspectionResponse.model_validate(inspection)
        from apps.kuaizhizao.services.quality_inspection_helpers import (
            _enrich_inspection_template_sampling_fields,
        )

        enriched = await _enrich_inspection_template_sampling_fields(
            tenant_id,
            inspection,
            {"other_checks": resp.other_checks},
        )
        if enriched.get("other_checks") is not None:
            resp = resp.model_copy(update={"other_checks": enriched["other_checks"]})
        resp = resp.model_copy(update={"lifecycle": get_finished_goods_inspection_lifecycle(inspection, milestones=milestones)})
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_quality_inspection_capabilities_on_response,
        )
        from core.services.approval.audit_record_enricher import enrich_record

        ctx = await self._fqc_enrich_context(tenant_id, inspection_id)
        resp = enrich_quality_inspection_capabilities_on_response(
            inspection,
            resp,
            certificate_issued=bool(getattr(inspection, "certificate_issued", False)),
            **ctx,
        )
        return await enrich_record(tenant_id, "finished_goods_inspection", resp)

    async def list_finished_goods_inspections(self, tenant_id: int, skip: int = 0, limit: int = 20, **filters) -> Dict[str, Any]:
        """获取成品检验单列表"""
        query = FinishedGoodsInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True)

        if filters.get('status'):
            from apps.kuaizhizao.services.quality_inspection_helpers import (
                apply_quality_inspection_doc_status_filter,
            )

            query = apply_quality_inspection_doc_status_filter(query, filters['status'])
        if filters.get('quality_status'):
            query = query.filter(quality_status=filters['quality_status'])
        if filters.get('work_order_id'):
            query = query.filter(work_order_id=filters['work_order_id'])
        if filters.get('source_type'):
            query = query.filter(source_type=filters['source_type'])
        if filters.get("scoped_work_order_ids") is not None:
            query = query.filter(work_order_id__in=filters["scoped_work_order_ids"])
        query = _apply_quality_inspection_list_filters(
            query,
            filters,
            keyword_fields=[
                "inspection_code",
                "work_order_code",
                "material_code",
                "material_name",
            ],
        )

        total = await query.count()
        order_clause = _resolve_quality_list_order_by(
            filters.get("order_by"),
            FINISHED_GOODS_INSPECTION_SORTABLE_FIELDS,
            "-created_at",
        )
        inspections = await query.offset(skip).limit(limit).order_by(order_clause)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_quality_inspection_list_capabilities,
        )
        from core.services.approval.audit_record_enricher import (
            enrich_data_payload,
            resolve_viewer_id,
        )

        inspection_models = list(inspections)
        pushed_rework_map = await self._pushed_rework_qty_by_inspection_ids(
            tenant_id,
            [int(i.id) for i in inspection_models if i.id is not None],
        )
        pushed_inbound_map = await self._pushed_inbound_qty_by_inspection_ids(
            tenant_id,
            [int(i.id) for i in inspection_models if i.id is not None],
        )
        fqc_audit_required = await _is_quality_audit_required(tenant_id, "finished_goods_inspection")
        rows = enrich_quality_inspection_list_capabilities(
            inspection_models,
            [FinishedGoodsInspectionListResponse.model_validate(i) for i in inspection_models],
            supports_push_rework=True,
            supports_push_inbound=True,
            pushed_rework_qty_by_inspection_id={
                int(k): float(v) for k, v in pushed_rework_map.items()
            },
            pushed_inbound_qty_by_inspection_id={
                int(k): float(v) for k, v in pushed_inbound_map.items()
            },
            fqc_audit_required=fqc_audit_required,
        )
        return await enrich_data_payload(
            tenant_id,
            "finished_goods_inspection",
            {
                "data": [r.model_dump() for r in rows],
                "total": total,
                "success": True,
            },
            viewer_id=resolve_viewer_id(filters.get("current_user")),
        )

    async def delete_finished_goods_inspection(
        self, tenant_id: int, inspection_id: int, deleted_by: int
    ) -> None:
        """软删除成品检验单（仅待检验）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            row = await FinishedGoodsInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"成品检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(row, "delete")
            _ = deleted_by
            row.deleted_at = resolve_business_datetime()
            await row.save(update_fields=["deleted_at"])

    async def patch_finished_goods_inspection_attachments(
        self,
        tenant_id: int,
        inspection_id: int,
        attachments: List[dict],
        user_id: int,
    ) -> FinishedGoodsInspectionResponse:
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            row = await FinishedGoodsInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"成品检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(row, "update_attachments")
            user_info = await self.get_user_info(user_id)
            row.attachments = attachments
            row.updated_by = user_id
            row.updated_by_name = user_info["name"]
            await row.save()
        return await self.get_finished_goods_inspection_by_id(tenant_id, inspection_id)

    async def apply_finished_goods_inspection_plan(
        self,
        tenant_id: int,
        inspection_id: int,
        inspection_plan_id: int,
        user_id: int,
    ) -> FinishedGoodsInspectionResponse:
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            row = await FinishedGoodsInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"成品检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(row, "apply_plan")
            user_info = await self.get_user_info(user_id)
            await _apply_explicit_inspection_plan_to_inspection_row(
                tenant_id,
                row,
                inspection_plan_id,
                "fqc",
                updated_by=user_id,
                updated_by_name=user_info["name"],
            )
        return await self.get_finished_goods_inspection_by_id(tenant_id, inspection_id)

    async def conduct_inspection(self, tenant_id: int, inspection_id: int, inspection_data: dict, inspected_by: int) -> FinishedGoodsInspectionResponse:
        """执行成品检验"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            inspection_model = await FinishedGoodsInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection_model:
                raise NotFoundError(f"成品检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(inspection_model, "conduct")

            inspector_id = await _resolve_conduct_inspector_id(tenant_id, inspection_data, inspected_by)
            inspector_name = await self.get_user_name(inspector_id)
            operator_name = await self.get_user_name(inspected_by)

            quantity_decimal_places = await _get_quantity_decimal_places(tenant_id)
            # 计算合格/不合格数量
            qualified_quantity, unqualified_quantity = assert_inspection_quantities_balanced(
                inspection_data.get("qualified_quantity", 0),
                inspection_data.get("unqualified_quantity", 0),
                inspection_model.inspection_quantity,
                decimal_places=quantity_decimal_places,
            )
            _assert_unqualified_qty_when_steps_fail(
                inspection_model, "other_checks", inspection_data, unqualified_quantity
            )

            quality_status = "合格" if unqualified_quantity == Decimal("0") else "不合格"

            conduct_payload = _apply_template_conduct_to_payload(
                inspection_model, "other_checks", inspection_data
            )

            conduct_update: Dict[str, Any] = {
                "qualified_quantity": qualified_quantity,
                "unqualified_quantity": unqualified_quantity,
                "inspection_result": "已检验",
                "quality_status": quality_status,
                "inspector_id": inspector_id,
                "inspector_name": inspector_name,
                "updated_by": inspected_by,
                "updated_by_name": operator_name,
                **conduct_payload,
            }
            conduct_update.update(
                await _quality_inspection_conduct_finalize_fields(
                    tenant_id,
                    "finished_goods_inspection",
                    quality_status=quality_status,
                    inspected_by=inspector_id,
                    inspector_name=inspector_name,
                )
            )
            conduct_update["inspection_time"] = resolve_business_datetime()
            if "review_time" in conduct_update and conduct_update["review_time"] is not None:
                conduct_update["review_time"] = resolve_business_datetime()
            await FinishedGoodsInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                **conduct_update
            )
            inspection_model = await FinishedGoodsInspection.get(tenant_id=tenant_id, id=inspection_id)
            from apps.kuaizhizao.services.quality_inspection_helpers import (
                _apply_sampling_transfer_after_conduct,
            )

            await _apply_sampling_transfer_after_conduct(
                tenant_id,
                inspection_model,
                lot_accepted=quality_status == "合格",
                template_attr="other_checks",
            )

            updated_inspection = await self.get_finished_goods_inspection_by_id(tenant_id, inspection_id)
            approval_instance = await _start_quality_inspection_approval_after_conduct(
                tenant_id=tenant_id,
                user_id=inspected_by,
                stage_code="finished_goods_inspection",
                inspection=inspection_model,
                doc_label="成品检验",
            )

            if updated_inspection.quality_status == "不合格" and updated_inspection.unqualified_quantity > 0:
                await _maybe_create_quality_exception_from_inspection(
                    tenant_id=tenant_id,
                    source_type="finished_goods_inspection",
                    source_id=inspection_id,
                    inspected_by=inspected_by,
                    problem_description=inspection_data.get("nonconformance_reason")
                    or f"成品检验不合格：{updated_inspection.inspection_code}",
                )

            await _maybe_record_spc_samples_from_inspection(
                tenant_id=tenant_id,
                inspection=updated_inspection,
                template_attr="other_checks",
                inspection_data=inspection_data,
                user_id=inspected_by,
                source_type="finished_goods_inspection",
            )

        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance and approval_instance_finished_on_submit(approval_instance):
            return await self.approve_inspection(
                tenant_id=tenant_id,
                inspection_id=inspection_id,
                approved_by=inspected_by,
                is_auto_approve=True,
            )

        return updated_inspection

    async def approve_inspection(
        self,
        tenant_id: int,
        inspection_id: int,
        approved_by: int,
        rejection_reason: Optional[str] = None,
        *,
        is_auto_approve: bool = False,
    ) -> FinishedGoodsInspectionResponse:
        """审核成品检验单"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            inspection = await FinishedGoodsInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection:
                raise NotFoundError(f"成品检验单不存在: {inspection_id}")
            if is_auto_approve and str(getattr(inspection, "status", "") or "").strip() == "已审核":
                return await self.get_finished_goods_inspection_by_id(tenant_id, inspection_id)
            assert_quality_inspection_capability(
                inspection,
                "reject" if rejection_reason else "approve",
            )
            await _assert_quality_inspection_pending_approval(
                tenant_id=tenant_id,
                stage_code="finished_goods_inspection",
                inspection_id=inspection_id,
                doc_label="成品检验",
                verb="驳回" if rejection_reason else "审核",
                is_auto_approve=is_auto_approve,
            )

            approver_name = await self.get_user_name(approved_by)

            review_status = "驳回" if rejection_reason else "通过"
            status = "已驳回" if rejection_reason else "已审核"

            await FinishedGoodsInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                reviewer_id=approved_by,
                reviewer_name=approver_name,
                review_time=resolve_business_datetime(),
                review_status=review_status,
                review_remarks=rejection_reason,
                status=status,
                updated_by=approved_by,
                updated_by_name=approver_name,
            )

            return await self.get_finished_goods_inspection_by_id(tenant_id, inspection_id)

    async def revoke_approval(
        self, tenant_id: int, inspection_id: int, user_id: int
    ) -> FinishedGoodsInspectionResponse:
        """撤销成品检验审核（已审核 → 已检验；须重新提交再审）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )

        async with in_transaction():
            inspection = await FinishedGoodsInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id
            )
            if not inspection:
                raise NotFoundError(f"成品检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(inspection, "revoke_approval")

            audit_required = await _is_quality_audit_required(
                tenant_id, "finished_goods_inspection"
            )
            _ = resolve_revoke_to_draft_landing_phase(manual_audit_enabled=audit_required)
            updater_name = await self.get_user_name(user_id)

            await FinishedGoodsInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                status="已检验",
                review_status="",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                review_remarks=None,
                updated_by=user_id,
                updated_by_name=updater_name,
            )
            return await self.get_finished_goods_inspection_by_id(tenant_id, inspection_id)

    async def revoke_conduct(
        self, tenant_id: int, inspection_id: int, user_id: int
    ) -> FinishedGoodsInspectionResponse:
        """撤回成品检验（已检验/已驳回 → 待检验，清空检验结果）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )
        from apps.kuaizhizao.services.quality_inspection_lifecycle import (
            assert_revoke_conduct_no_downstream,
            build_quality_inspection_revoke_conduct_fields,
        )

        async with in_transaction():
            inspection = await FinishedGoodsInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id
            )
            if not inspection:
                raise NotFoundError(f"成品检验单不存在: {inspection_id}")
            pushed_rework_qty = await self._pushed_rework_quantity_for_inspection(
                tenant_id, inspection_id
            )
            pushed_inbound_qty = await self._pushed_inbound_quantity_for_inspection(
                tenant_id, inspection_id
            )
            fqc_ctx = await self._fqc_enrich_context(tenant_id, inspection_id)
            assert_quality_inspection_capability(
                inspection,
                "revoke_conduct",
                certificate_issued=bool(getattr(inspection, "certificate_issued", False)),
                **fqc_ctx,
            )
            await assert_revoke_conduct_no_downstream(
                tenant_id,
                entity_type="finished_goods_inspection",
                source_id=inspection_id,
                pushed_rework_quantity=pushed_rework_qty,
                pushed_inbound_quantity=pushed_inbound_qty,
                certificate_issued=bool(getattr(inspection, "certificate_issued", False)),
            )
            updater_name = await self.get_user_name(user_id)
            await FinishedGoodsInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                **build_quality_inspection_revoke_conduct_fields(
                    entity_type="finished_goods_inspection",
                    updated_by=user_id,
                    updated_by_name=updater_name,
                    inspection=inspection,
                )
            )
            return await self.get_finished_goods_inspection_by_id(tenant_id, inspection_id)

    async def issue_certificate(self, tenant_id: int, inspection_id: int, certificate_number: str, issued_by: int) -> FinishedGoodsInspectionResponse:
        """出具放行证书"""
        async with in_transaction():
            inspection = await self.get_finished_goods_inspection_by_id(tenant_id, inspection_id)

            if inspection.quality_status != '合格':
                raise BusinessLogicError("只有合格的成品才能出具放行证书")

            if inspection.certificate_issued:
                raise BusinessLogicError("该检验单已出具放行证书")

            await FinishedGoodsInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                release_certificate=certificate_number,
                certificate_issued=True,
                updated_by=issued_by
            )

        # 自动生成入库须在证书事务提交之后：create_*_receipt 自带 in_transaction，
        # 嵌套会导致 PostgreSQL 挂起（与下推入库相同）。
        try:
            if inspection.qualified_quantity > 0:
                from apps.kuaizhizao.services.warehouse_service import FinishedGoodsReceiptService
                from apps.kuaizhizao.services.semi_finished_goods_receipt_service import (
                    SemiFinishedGoodsReceiptService,
                )
                from apps.kuaizhizao.schemas.warehouse import (
                    FinishedGoodsReceiptCreate,
                    FinishedGoodsReceiptItemCreate,
                    SemiFinishedGoodsReceiptCreate,
                    SemiFinishedGoodsReceiptItemCreate,
                )
                from apps.kuaizhizao.models.work_order import WorkOrder
                from apps.kuaizhizao.services.work_order_inbound_bom_role import (
                    is_semi_finished_product_by_bom_role,
                )

                wo = await WorkOrder.get_or_none(
                    tenant_id=tenant_id,
                    id=inspection.work_order_id,
                    deleted_at__isnull=True,
                )
                wh_id: Optional[int] = None
                wh_name: str = ""
                if wo:
                    resolved = await FinishedGoodsReceiptService().resolve_default_inbound_warehouse_for_work_order(
                        tenant_id=tenant_id,
                        work_order=wo,
                    )
                    if resolved:
                        wh_id, wh_name = resolved[0], resolved[1]

                from apps.master_data.models.material import Material as _Mat

                mat = await _Mat.get_or_none(
                    tenant_id=tenant_id, id=inspection.material_id, deleted_at__isnull=True
                )
                from apps.master_data.services.sync_association_service import (
                    material_snapshot_unit_name,
                )

                material_unit = await material_snapshot_unit_name(tenant_id, mat)

                use_semi = await is_semi_finished_product_by_bom_role(tenant_id, inspection.material_id)
                if use_semi:
                    sf_svc = SemiFinishedGoodsReceiptService()
                    receipt_data = SemiFinishedGoodsReceiptCreate(
                        work_order_id=inspection.work_order_id,
                        work_order_code=inspection.work_order_code,
                        sales_order_id=inspection.sales_order_id,
                        sales_order_code=inspection.sales_order_code,
                        warehouse_id=wh_id or 0,
                        warehouse_name=wh_name or "",
                        receipt_time=resolve_business_datetime(),
                        status="待入库",
                        notes=f"由成品检验单 {inspection.inspection_code} 合格放行自动生成（半成品入库）",
                    )
                    if not wh_id:
                        logger.warning(
                            "成品检验自动生成半成品入库单跳过：未解析到默认仓库 inspection=%s",
                            inspection.inspection_code,
                        )
                    else:
                        item_data = SemiFinishedGoodsReceiptItemCreate(
                            material_id=inspection.material_id,
                            material_code=inspection.material_code,
                            material_name=inspection.material_name,
                            material_unit=material_unit,
                            receipt_quantity=inspection.qualified_quantity,
                            qualified_quantity=inspection.qualified_quantity,
                            unqualified_quantity=0,
                            batch_number=inspection.batch_number,
                            quality_inspection_id=inspection.id,
                            quality_status="合格",
                        )
                        await sf_svc.create_semi_finished_goods_receipt(
                            tenant_id=tenant_id,
                            receipt_data=receipt_data,
                            created_by=issued_by,
                            items=[item_data],
                        )
                        logger.info(
                            f"成品检验合格 -> 自动生成半成品入库单成功: {inspection.inspection_code}"
                        )
                else:
                    wh_svc = FinishedGoodsReceiptService()
                    receipt_data = FinishedGoodsReceiptCreate(
                        work_order_id=inspection.work_order_id,
                        work_order_code=inspection.work_order_code,
                        sales_order_id=inspection.sales_order_id,
                        sales_order_code=inspection.sales_order_code,
                        warehouse_id=wh_id or 0,
                        warehouse_name=wh_name or "",
                        receipt_time=resolve_business_datetime(),
                        status="待入库",
                        notes=f"由成品检验单 {inspection.inspection_code} 合格放行自动生成",
                    )
                    if not wh_id:
                        logger.warning(
                            "成品检验自动生成成品入库单跳过：未解析到默认仓库 inspection=%s",
                            inspection.inspection_code,
                        )
                    else:
                        item_data = FinishedGoodsReceiptItemCreate(
                            material_id=inspection.material_id,
                            material_code=inspection.material_code,
                            material_name=inspection.material_name,
                            material_unit=material_unit,
                            receipt_quantity=inspection.qualified_quantity,
                            qualified_quantity=inspection.qualified_quantity,
                            unqualified_quantity=0,
                            batch_number=inspection.batch_number,
                            quality_inspection_id=inspection.id,
                            quality_status="合格",
                        )
                        await wh_svc.create_finished_goods_receipt(
                            tenant_id=tenant_id,
                            receipt_data=receipt_data,
                            created_by=issued_by,
                            items=[item_data],
                        )
                        logger.info(
                            f"成品检验合格 -> 自动生成成品入库单成功: {inspection.inspection_code}"
                        )
        except Exception as e:
            logger.warning(f"成品检验合格 -> 自动生成成品入库单失败: {e}")

        return await self.get_finished_goods_inspection_by_id(tenant_id, inspection_id)

    async def push_to_rework(
        self,
        tenant_id: int,
        inspection_id: int,
        created_by: int,
        *,
        quantity: Optional[float] = None,
    ) -> dict:
        """成品检验不合格 -> 按可下推数量生成返工单"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )
        from decimal import Decimal

        # 不要外层 in_transaction：create_rework_order / create_relation 各自开事务；
        # 嵌套会导致 PostgreSQL 挂起（见 rework_order_service 注释）。
        inspection_model = await FinishedGoodsInspection.get_or_none(
            tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
        )
        if not inspection_model:
            raise NotFoundError(f"成品检验单不存在: {inspection_id}")

        pushed = await self._pushed_rework_quantity_for_inspection(tenant_id, inspection_id)
        assert_quality_inspection_capability(
            inspection_model,
            "push_rework",
            supports_push_rework=True,
            pushed_rework_quantity=pushed,
        )

        unqualified = Decimal(str(inspection_model.unqualified_quantity or 0))
        max_push = unqualified - Decimal(str(pushed))
        if max_push <= 0:
            raise BusinessLogicError("不合格数量已全部下推返工单")

        if quantity is None:
            push_qty = max_push
        else:
            push_qty = Decimal(str(quantity))
        if push_qty <= 0:
            raise BusinessLogicError("下推返工数量必须大于 0")
        if push_qty > max_push:
            raise BusinessLogicError(
                f"下推返工数量 {push_qty} 超过可下推数量 {max_push}"
            )

        inspection = inspection_model

        from apps.kuaizhizao.services.rework_order_service import ReworkOrderService
        from apps.kuaizhizao.schemas.rework_order import ReworkOrderCreate
        
        rework_svc = ReworkOrderService()
        
        rework_data = ReworkOrderCreate(
            original_work_order_id=inspection.work_order_id,
            original_work_order_uuid=None, 
            product_id=inspection.material_id,
            product_code=inspection.material_code,
            product_name=inspection.material_name,
            quantity=float(push_qty),
            rework_reason=inspection.nonconformance_reason or "质量检验不合格",
            rework_type="返工",
            routing_mode="DYNAMIC",
            verification_required=True,
            source_inspection_id=inspection_id,
            remarks=f"由成品检验单 {inspection.inspection_code} 不合格项自动生成"
        )
        
        rework_order = await rework_svc.create_rework_order(
            tenant_id=tenant_id,
            rework_order_data=rework_data,
            created_by=created_by
        )
        
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        
        rel_svc = DocumentRelationNewService()
        await rel_svc.create_relation(
            tenant_id=tenant_id,
            relation_data=DocumentRelationCreate(
                source_type="finished_goods_inspection",
                source_id=inspection_id,
                source_code=inspection.inspection_code,
                source_name=None,
                target_type="rework_order",
                target_id=rework_order.id,
                target_code=rework_order.code,
                target_name=None,
                relation_type="source",
                relation_mode="push",
                relation_desc="成品检验不合格生成返工单",
            ),
            created_by=created_by,
        )

        return {"rework_order_id": rework_order.id, "rework_order_code": rework_order.code}

    async def preview_push_to_inbound(
        self,
        tenant_id: int,
        inspection_id: int,
    ) -> dict:
        """成品检验合格下推入库单预览（不实际创建）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            derive_quality_inspection_capabilities,
        )
        from apps.kuaizhizao.services.inspection_policy_service import (
            _fqc_transferable_qualified_quantity,
        )
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.services.warehouse_service import FinishedGoodsReceiptService

        inspection = await FinishedGoodsInspection.get_or_none(
            tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
        )
        if not inspection:
            raise NotFoundError(f"成品检验单不存在: {inspection_id}")

        ctx = await self._fqc_enrich_context(tenant_id, inspection_id)
        pushed_inbound = float(ctx["pushed_inbound_quantity"])
        caps = derive_quality_inspection_capabilities(
            inspection,
            supports_push_inbound=True,
            pushed_inbound_quantity=pushed_inbound,
            fqc_audit_required=bool(ctx["fqc_audit_required"]),
        )
        push_cap = caps.push_inbound
        qualified = float(_fqc_transferable_qualified_quantity(inspection))
        max_push = await self._resolve_fqc_push_inbound_max_quantity(
            tenant_id,
            inspection,
            pushed_inbound=pushed_inbound,
        )

        warehouse_id: Optional[int] = None
        warehouse_name: str = ""
        if inspection.work_order_id:
            wo = await WorkOrder.get_or_none(
                tenant_id=tenant_id,
                id=int(inspection.work_order_id),
                deleted_at__isnull=True,
            )
            if wo:
                resolved = await FinishedGoodsReceiptService().resolve_default_inbound_warehouse_for_work_order(
                    tenant_id=tenant_id,
                    work_order=wo,
                )
                if resolved:
                    warehouse_id, warehouse_name = resolved[0], resolved[1]

        preview_items: List[Dict[str, Any]] = []
        if max_push > 0:
            preview_items.append(
                {
                    "item_id": int(inspection.id),
                    "material_id": inspection.material_id,
                    "material_code": inspection.material_code,
                    "material_name": inspection.material_name,
                    "material_spec": getattr(inspection, "material_spec", None),
                    "quantity": qualified,
                    "pushed_quantity": pushed_inbound,
                    "max_push_quantity": max_push,
                    "warehouse_id": warehouse_id,
                    "warehouse_name": warehouse_name or None,
                }
            )

        has_blocking = not push_cap.allowed or not preview_items or not warehouse_id
        blocking_reason = push_cap.reason if not push_cap.allowed else (
            "finished_goods_inspection.push_inbound.no_remaining"
            if not preview_items
            else (
                "warehouse.inbound.no_default_warehouse"
                if not warehouse_id
                else None
            )
        )
        return {
            "target_type": "finished_goods_receipt",
            "order_id": inspection.id,
            "order_code": inspection.inspection_code,
            "summary": (
                f"请确认将从合格数量下推入库单（可下推 {max_push}/{qualified}）"
                if not has_blocking
                else "当前成品检验单不可下推入库单"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "确认前请选择入库仓库与库位（仓下无库位时显示「整仓（自动）」）；确认后将按所选数量生成待入库单，删除未确认的入库单后可下推数量自动回退。",
            "warehouse_id": warehouse_id,
            "warehouse_name": warehouse_name or None,
        }

    async def push_to_inbound(
        self,
        tenant_id: int,
        inspection_id: int,
        created_by: int,
        *,
        quantity: Optional[float] = None,
        warehouse_id: Optional[int] = None,
        warehouse_name: Optional[str] = None,
        location_id: Optional[int] = None,
        location_code: Optional[str] = None,
    ) -> dict:
        """成品检验合格 -> 按可下推数量生成成品/半成品入库单"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )
        from decimal import Decimal
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.services.warehouse_service import FinishedGoodsReceiptService
        from apps.kuaizhizao.services.semi_finished_goods_receipt_service import (
            SemiFinishedGoodsReceiptService,
        )
        from apps.kuaizhizao.schemas.warehouse import (
            FinishedGoodsReceiptCreate,
            FinishedGoodsReceiptItemCreate,
            SemiFinishedGoodsReceiptCreate,
            SemiFinishedGoodsReceiptItemCreate,
        )
        from apps.kuaizhizao.services.work_order_inbound_bom_role import (
            is_semi_finished_product_by_bom_role,
        )
        from apps.master_data.models.material import Material as _Mat

        # 不要外层 in_transaction：create_*_receipt / generate_code / create_relation
        # 各自开事务；嵌套会与编码 FOR UPDATE 叠加导致 PostgreSQL 挂起，网关表现为 504。
        inspection_model = await FinishedGoodsInspection.get_or_none(
            tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
        )
        if not inspection_model:
            raise NotFoundError(f"成品检验单不存在: {inspection_id}")

        ctx = await self._fqc_enrich_context(tenant_id, inspection_id)
        pushed_inbound = float(ctx["pushed_inbound_quantity"])
        assert_quality_inspection_capability(
            inspection_model,
            "push_inbound",
            **ctx,
        )

        max_push = await self._resolve_fqc_push_inbound_max_quantity(
            tenant_id,
            inspection_model,
            pushed_inbound=pushed_inbound,
        )
        if max_push <= 0:
            raise BusinessLogicError("合格数量已全部下推入库，或工单可入余量已用尽")

        if quantity is None:
            push_qty = Decimal(str(max_push))
        else:
            push_qty = Decimal(str(quantity))
        if push_qty <= 0:
            raise BusinessLogicError("下推入库数量必须大于 0")
        if push_qty > Decimal(str(max_push)):
            raise BusinessLogicError(
                f"下推入库数量 {push_qty} 超过可下推数量 {max_push}"
            )

        inspection = inspection_model
        if not inspection.work_order_id:
            raise BusinessLogicError("成品检验单未关联工单，无法下推入库")

        wo = await WorkOrder.get_or_none(
            tenant_id=tenant_id,
            id=int(inspection.work_order_id),
            deleted_at__isnull=True,
        )
        if not wo:
            raise NotFoundError(f"工单不存在: {inspection.work_order_id}")

        wh_id = warehouse_id
        wh_name = (warehouse_name or "").strip()
        if not wh_id:
            resolved = await FinishedGoodsReceiptService().resolve_default_inbound_warehouse_for_work_order(
                tenant_id=tenant_id,
                work_order=wo,
            )
            if not resolved:
                raise BusinessLogicError(
                    "请指定入库仓库，或在主数据中维护与工单工作中心/车间关联的启用仓库"
                )
            wh_id, wh_name = resolved[0], resolved[1]
        elif not wh_name:
            from apps.kuaizhizao.services.warehouse_service import _resolve_warehouse_name_by_id

            wh_name = await _resolve_warehouse_name_by_id(tenant_id, int(wh_id)) or ""

        mat = await _Mat.get_or_none(
            tenant_id=tenant_id, id=inspection.material_id, deleted_at__isnull=True
        )
        from apps.master_data.services.sync_association_service import material_snapshot_unit_name

        material_unit = await material_snapshot_unit_name(tenant_id, mat)
        use_semi = await is_semi_finished_product_by_bom_role(tenant_id, inspection.material_id)
        notes = f"由成品检验单 {inspection.inspection_code} 下推创建"
        loc_id = int(location_id) if location_id is not None and int(location_id) > 0 else None
        loc_code = (location_code or "").strip() or None

        if use_semi:
            sf_svc = SemiFinishedGoodsReceiptService()
            receipt_data = SemiFinishedGoodsReceiptCreate(
                work_order_id=inspection.work_order_id,
                work_order_code=inspection.work_order_code,
                sales_order_id=inspection.sales_order_id,
                sales_order_code=inspection.sales_order_code,
                warehouse_id=int(wh_id),
                warehouse_name=wh_name,
                receipt_time=resolve_business_datetime(),
                status="待入库",
                notes=notes + "（半成品入库）",
            )
            item_data = SemiFinishedGoodsReceiptItemCreate(
                material_id=inspection.material_id,
                material_code=inspection.material_code,
                material_name=inspection.material_name,
                material_unit=material_unit,
                receipt_quantity=push_qty,
                qualified_quantity=push_qty,
                unqualified_quantity=0,
                warehouse_id=int(wh_id),
                warehouse_name=wh_name or None,
                location_id=loc_id,
                location_code=loc_code,
                batch_number=inspection.batch_number,
                quality_inspection_id=inspection.id,
                quality_status="合格",
            )
            receipt = await sf_svc.create_semi_finished_goods_receipt(
                tenant_id=tenant_id,
                receipt_data=receipt_data,
                created_by=created_by,
                items=[item_data],
            )
            target_type = "semi_finished_goods_receipt"
            receipt_id = receipt.id
            receipt_code = receipt.receipt_code
        else:
            wh_svc = FinishedGoodsReceiptService()
            receipt_data = FinishedGoodsReceiptCreate(
                work_order_id=inspection.work_order_id,
                work_order_code=inspection.work_order_code,
                sales_order_id=inspection.sales_order_id,
                sales_order_code=inspection.sales_order_code,
                warehouse_id=int(wh_id),
                warehouse_name=wh_name,
                receipt_time=resolve_business_datetime(),
                status="待入库",
                notes=notes,
            )
            item_data = FinishedGoodsReceiptItemCreate(
                material_id=inspection.material_id,
                material_code=inspection.material_code,
                material_name=inspection.material_name,
                material_unit=material_unit,
                receipt_quantity=push_qty,
                qualified_quantity=push_qty,
                unqualified_quantity=0,
                warehouse_id=int(wh_id),
                warehouse_name=wh_name or None,
                location_id=loc_id,
                location_code=loc_code,
                batch_number=inspection.batch_number,
                quality_inspection_id=inspection.id,
                quality_status="合格",
            )
            receipt = await wh_svc.create_finished_goods_receipt(
                tenant_id=tenant_id,
                receipt_data=receipt_data,
                created_by=created_by,
                items=[item_data],
            )
            target_type = "finished_goods_receipt"
            receipt_id = receipt.id
            receipt_code = receipt.receipt_code

        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

        rel_svc = DocumentRelationNewService()
        await rel_svc.create_relation(
            tenant_id=tenant_id,
            relation_data=DocumentRelationCreate(
                source_type="finished_goods_inspection",
                source_id=inspection_id,
                source_code=inspection.inspection_code,
                source_name=None,
                target_type=target_type,
                target_id=receipt_id,
                target_code=receipt_code,
                target_name=None,
                relation_type="source",
                relation_mode="push",
                relation_desc="成品检验合格下推入库单",
            ),
            created_by=created_by,
        )

        return {
            "receipt_id": receipt_id,
            "receipt_code": receipt_code,
            "inbound_doc_kind": "semi_finished_goods" if use_semi else "finished_goods",
        }

    async def _ensure_fqc_for_work_order_inbound_items(
        self,
        tenant_id: int,
        created_by: int,
        *,
        receipt_items: List[Any],
        work_order_id: Optional[int],
        work_order_code: Optional[str],
        allow_auto_create: bool,
    ) -> EnsureFqcForFinishedGoodsReceiptResponse:
        cfg = await get_quality_effective_config(tenant_id)
        gate_enabled = bool(cfg["gate"]["require_fqc_before_finished_goods_receipt"])
        fqc_can_create = bool(cfg["stage_enabled"]["fqc"] and cfg["module_enabled"]["finished"])

        needs_qc_mids = await _collect_fqc_required_material_ids(tenant_id, receipt_items)
        requires_fqc = bool(needs_qc_mids)

        created: List[FinishedGoodsInspectionResponse] = []
        if requires_fqc and fqc_can_create and allow_auto_create and work_order_id:
            before_ids = {
                i.id
                for i in await FinishedGoodsInspection.filter(
                    tenant_id=tenant_id,
                    work_order_id=int(work_order_id),
                    deleted_at__isnull=True,
                ).all()
            }
            insp = await _ensure_fqc_for_work_order(
                tenant_id=tenant_id,
                work_order_id=int(work_order_id),
                created_by=created_by,
            )
            if insp and insp.id not in before_ids:
                created.append(insp)

        inspections: List[FinishedGoodsInspection] = []
        if work_order_id:
            inspections = await FinishedGoodsInspection.filter(
                tenant_id=tenant_id,
                work_order_id=int(work_order_id),
                deleted_at__isnull=True,
            ).all()

        needs_qc_set = set(needs_qc_mids)
        passed_by_material: Dict[int, bool] = {}
        for inspection in inspections:
            if inspection.material_id and await fqc_inspection_passed_for_inbound(tenant_id, inspection):
                passed_by_material[int(inspection.material_id)] = True

        pending_inspections: List[FinishedGoodsInspectionResponse] = []
        for inspection in inspections:
            if not inspection.material_id or int(inspection.material_id) not in needs_qc_set:
                continue
            if await fqc_inspection_passed_for_inbound(tenant_id, inspection):
                continue
            pending_inspections.append(FinishedGoodsInspectionResponse.model_validate(inspection))

        all_fqc_passed = (not requires_fqc) or all(passed_by_material.get(mid) for mid in needs_qc_mids)
        can_confirm_inbound = all_fqc_passed
        message: Optional[str] = None
        if requires_fqc and not all_fqc_passed:
            if not inspections:
                message = (
                    "已启用「成品检验合格才入库」，请先创建并完成成品检验，检验合格后再确认入库"
                    if gate_enabled
                    else "请先创建并完成成品检验，检验合格后再确认入库"
                )
            elif gate_enabled:
                message = (
                    "已启用「成品检验合格才入库」，相关物料的成品检验须合格"
                    "（需审核时须审核通过）后才能确认入库"
                )
            else:
                message = "相关物料须完成成品检验并合格后方可确认入库"

        inspection_by_material: Dict[int, FinishedGoodsInspection] = {}
        for inspection in inspections:
            mid = getattr(inspection, "material_id", None)
            if mid and int(mid) not in inspection_by_material:
                inspection_by_material[int(mid)] = inspection

        plan_label_cache: Dict[int, Optional[str]] = {}
        line_material_ids: List[int] = []
        for item in receipt_items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = getattr(item, "receipt_quantity", None) or getattr(item, "qualified_quantity", None) or 0
            try:
                if float(qty) <= 0:
                    continue
            except (TypeError, ValueError):
                continue
            line_material_ids.append(int(mid))
        fqc_policy_cache = await build_material_policy_cache(tenant_id, line_material_ids, "fqc")

        line_summaries: List[EnsureFqcForFinishedGoodsReceiptLineSummary] = []
        for item in receipt_items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = getattr(item, "receipt_quantity", None) or getattr(item, "qualified_quantity", None) or 0
            try:
                qty_f = float(qty)
            except (TypeError, ValueError):
                qty_f = 0.0
            if qty_f <= 0:
                continue
            mid_int = int(mid)
            eff_mode = fqc_policy_cache.get(mid_int, ("none", None, ""))[0]
            fqc_required = eff_mode != "none"
            plan_label: Optional[str] = None
            if fqc_required:
                if mid_int not in plan_label_cache:
                    plan_label_cache[mid_int] = await resolve_fqc_plan_label_for_material(tenant_id, mid_int)
                plan_label = plan_label_cache[mid_int]

            linked = inspection_by_material.get(mid_int)
            passed = False
            if not fqc_required:
                passed = True
            elif linked:
                passed = await fqc_inspection_passed_for_inbound(tenant_id, linked)

            line_summaries.append(
                EnsureFqcForFinishedGoodsReceiptLineSummary(
                    receipt_item_id=int(item.id),
                    material_id=mid_int,
                    material_code=str(getattr(item, "material_code", "") or ""),
                    material_name=str(getattr(item, "material_name", "") or ""),
                    receipt_quantity=qty_f,
                    fqc_required=fqc_required,
                    fqc_mode=eff_mode if fqc_required else "none",
                    plan_label=plan_label,
                    inspection_id=int(linked.id) if linked else None,
                    inspection_code=getattr(linked, "inspection_code", None) if linked else None,
                    inspection_status=getattr(linked, "status", None) if linked else None,
                    quality_status=getattr(linked, "quality_status", None) if linked else None,
                    review_status=getattr(linked, "review_status", None) if linked else None,
                    passed=passed,
                    can_inbound=passed,
                )
            )

        return EnsureFqcForFinishedGoodsReceiptResponse(
            can_confirm_inbound=can_confirm_inbound,
            requires_fqc=requires_fqc,
            gate_enabled=gate_enabled,
            fqc_stage_enabled=bool(cfg["stage_enabled"]["fqc"]),
            fqc_module_enabled=bool(cfg["module_enabled"]["finished"]),
            work_order_id=int(work_order_id) if work_order_id else None,
            work_order_code=work_order_code,
            created_count=len(created),
            created_inspections=created,
            pending_inspections=pending_inspections,
            line_summaries=line_summaries,
            message=message,
        )

    async def ensure_fqc_for_finished_goods_receipt(
        self,
        tenant_id: int,
        finished_goods_receipt_id: int,
        created_by: int,
    ) -> EnsureFqcForFinishedGoodsReceiptResponse:
        """
        确认入库前：按物料 FQC 策略自动补齐缺失检验单，并评估是否允许进入确认预览。
        """
        from apps.kuaizhizao.models.finished_goods_receipt import FinishedGoodsReceipt
        from apps.kuaizhizao.models.finished_goods_receipt_item import FinishedGoodsReceiptItem

        receipt = await FinishedGoodsReceipt.get_or_none(
            tenant_id=tenant_id,
            id=finished_goods_receipt_id,
            deleted_at__isnull=True,
        )
        if not receipt:
            raise NotFoundError(f"成品入库单不存在: {finished_goods_receipt_id}")

        receipt_items = await FinishedGoodsReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id=finished_goods_receipt_id,
        ).all()
        if not receipt_items:
            raise BusinessLogicError("成品入库单没有明细项")

        return await self._ensure_fqc_for_work_order_inbound_items(
            tenant_id=tenant_id,
            created_by=created_by,
            receipt_items=receipt_items,
            work_order_id=getattr(receipt, "work_order_id", None),
            work_order_code=getattr(receipt, "work_order_code", None),
            allow_auto_create=_finished_goods_receipt_allows_fqc_creation(receipt),
        )

    async def ensure_fqc_for_semi_finished_goods_receipt(
        self,
        tenant_id: int,
        semi_finished_goods_receipt_id: int,
        created_by: int,
    ) -> EnsureFqcForFinishedGoodsReceiptResponse:
        """确认半成品入库前：同工单 FQC 策略评估与自动补齐检验单。"""
        from apps.kuaizhizao.models.semi_finished_goods_receipt import SemiFinishedGoodsReceipt
        from apps.kuaizhizao.models.semi_finished_goods_receipt_item import SemiFinishedGoodsReceiptItem

        receipt = await SemiFinishedGoodsReceipt.get_or_none(
            tenant_id=tenant_id,
            id=semi_finished_goods_receipt_id,
            deleted_at__isnull=True,
        )
        if not receipt:
            raise NotFoundError(f"半成品入库单不存在: {semi_finished_goods_receipt_id}")

        receipt_items = await SemiFinishedGoodsReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id=semi_finished_goods_receipt_id,
        ).all()
        if not receipt_items:
            raise BusinessLogicError("半成品入库单没有明细项")

        return await self._ensure_fqc_for_work_order_inbound_items(
            tenant_id=tenant_id,
            created_by=created_by,
            receipt_items=receipt_items,
            work_order_id=getattr(receipt, "work_order_id", None),
            work_order_code=getattr(receipt, "work_order_code", None),
            allow_auto_create=_semi_finished_goods_receipt_allows_fqc_creation(receipt),
        )

    # 与成品入库对齐：工单完成后仍可补建 FQC；末道报工自动建单失败时也可手工加载
    _FGI_PULL_ELIGIBLE_WO_STATUSES = frozenset({
        "released",
        "in_progress",
        "completed",
        "RELEASED",
        "IN_PROGRESS",
        "COMPLETED",
        "已下达",
        "执行中",
        "进行中",
        "已完成",
    })

    async def _sum_inspection_quantity_pulled_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
    ) -> float:
        """工单下已加载成品检验数量合计（未取消、未删除）。"""
        rows = await FinishedGoodsInspection.filter(
            tenant_id=tenant_id,
            work_order_id=int(work_order_id),
            deleted_at__isnull=True,
        ).exclude(status="已取消").values_list("inspection_quantity", flat=True)
        total = 0.0
        for raw in rows:
            try:
                total += float(raw or 0)
            except (TypeError, ValueError):
                continue
        return total

    def _derive_fgi_pull_capability(
        self,
        *,
        work_order: Any,
        preview_items: List[Dict[str, Any]],
        material_id: Optional[int],
        fqc_eff: Optional[str],
    ) -> tuple[bool, Optional[str]]:
        status = str(getattr(work_order, "status", "") or "").strip()
        if status not in self._FGI_PULL_ELIGIBLE_WO_STATUSES:
            return False, "finished_goods_inspection.pull_from_work_order.not_allowed"
        if not material_id:
            return False, "finished_goods_inspection.pull_from_work_order.no_product"
        if fqc_eff == "none":
            return False, "finished_goods_inspection.pull_from_work_order.no_inspection_required"
        if not preview_items:
            return False, "finished_goods_inspection.pull_from_work_order.already_pulled"
        pushable = any(float(row.get("max_push_quantity") or 0) > 0 for row in preview_items)
        if not pushable:
            return False, "finished_goods_inspection.pull_from_work_order.already_pulled"
        return True, None

    async def _build_pull_preview_items_for_work_order(
        self,
        tenant_id: int,
        work_order: Any,
        *,
        fqc_eff: Optional[str] = None,
    ) -> tuple[List[Dict[str, Any]], Optional[str]]:
        wf = _work_order_product_fields(work_order)
        mid = wf.get("material_id")
        if fqc_eff is None and mid:
            fqc_eff, _, _ = await resolve_inspection_policy(tenant_id, "fqc", material_id=int(mid))
        elif fqc_eff is None:
            fqc_eff = "none"

        qty = float(wf.get("planned_qty") or getattr(work_order, "quantity", 0) or 0)
        if qty <= 0:
            qty = float(getattr(work_order, "quantity", 0) or 0)

        preview_items: List[Dict[str, Any]] = []
        if fqc_eff != "none" and qty > 0 and mid:
            pushed = await self._sum_inspection_quantity_pulled_from_work_order(
                tenant_id, int(work_order.id)
            )
            max_push = max(0.0, qty - pushed)
            preview_items.append(
                {
                    "item_id": int(work_order.id),
                    "material_id": int(mid),
                    "material_code": str(wf.get("material_code") or ""),
                    "material_name": str(wf.get("material_name") or ""),
                    "quantity": qty,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                }
            )
        return preview_items, fqc_eff

    async def preview_pull_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
    ) -> Dict[str, Any]:
        """从工单加载创建成品检验单预览（不实际创建）。"""
        from apps.kuaizhizao.models.work_order import WorkOrder

        await _require_fqc_stage_enabled(tenant_id)
        finished_enabled = await _is_finished_inspection_enabled(tenant_id)
        if not finished_enabled:
            raise BusinessLogicError("当前组织未开启成品检验，禁止从工单加载成品检验")

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
        )
        if not work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")

        preview_items, fqc_eff = await self._build_pull_preview_items_for_work_order(
            tenant_id, work_order
        )
        wf = _work_order_product_fields(work_order)
        allowed, reason = self._derive_fgi_pull_capability(
            work_order=work_order,
            preview_items=preview_items,
            material_id=wf.get("material_id"),
            fqc_eff=fqc_eff,
        )
        pushable_count = sum(
            1 for row in preview_items if float(row.get("max_push_quantity") or 0) > 0
        )
        wo_code = str(work_order.code or work_order_id)
        return {
            "target_type": "finished_goods_inspection",
            "source_id": work_order_id,
            "source_code": wo_code,
            "summary": (
                f"将从工单 {wo_code} 创建成品检验（可加载 {pushable_count}/{len(preview_items)} 条）"
                if preview_items and allowed
                else f"工单 {wo_code} 当前不可加载成品检验"
            ),
            "items": preview_items,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "可按本次数量分批创建成品检验单；已加载数量按工单下未取消检验单合计，取消检验单后剩余可加载数量自动回退。",
        }

    async def list_work_order_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        code: Optional[str] = None,
    ) -> Dict[str, Any]:
        """成品检验加载：工单候选列表（含 capabilities）。"""
        from apps.kuaizhizao.models.work_order import WorkOrder

        await _require_fqc_stage_enabled(tenant_id)
        finished_enabled = await _is_finished_inspection_enabled(tenant_id)
        if not finished_enabled:
            return {"data": [], "total": 0, "success": True}

        query = WorkOrder.filter(
            tenant_id=tenant_id,
            status__in=list(self._FGI_PULL_ELIGIBLE_WO_STATUSES),
            deleted_at__isnull=True,
        )
        wo_code = str(code or "").strip()
        kw = str(keyword or "").strip()
        if wo_code:
            query = query.filter(code__icontains=wo_code)
        elif kw:
            query = query.filter(Q(code__icontains=kw) | Q(name__icontains=kw))
        total = await query.count()
        work_orders = await query.offset(skip).limit(limit).order_by("-created_at")
        wo_ids = [int(wo.id) for wo in work_orders]
        if not wo_ids:
            return {"data": [], "total": total, "success": True}

        wo_material_ids = [
            int(_work_order_product_fields(wo)["material_id"])
            for wo in work_orders
            if _work_order_product_fields(wo).get("material_id")
        ]
        material_snaps = await _load_material_snapshot_map(tenant_id, wo_material_ids)

        full_policy_cache = await build_material_policy_cache(tenant_id, wo_material_ids, "fqc")
        policy_cache: Dict[int, str] = {
            mid: row[0] for mid, row in full_policy_cache.items()
        }
        rows: List[Dict[str, Any]] = []
        for work_order in work_orders:
            wid = int(work_order.id)
            wf = _work_order_product_fields(work_order)
            product_display = _resolve_work_order_pull_product_display(
                work_order, wf, material_snaps
            )
            mid = wf.get("material_id")
            fqc_eff: Optional[str] = None
            if mid:
                fqc_eff = policy_cache.get(int(mid), "none")

            preview_items, fqc_eff = await self._build_pull_preview_items_for_work_order(
                tenant_id,
                work_order,
                fqc_eff=fqc_eff,
            )
            allowed, reason = self._derive_fgi_pull_capability(
                work_order=work_order,
                preview_items=preview_items,
                material_id=mid,
                fqc_eff=fqc_eff,
            )
            pull_summary = _summarize_pull_preview_items(preview_items)
            code = str(work_order.code or wid)
            name = str(product_display.get("product_name") or "").strip()
            label = f"{code} - {name}" if name else code
            rows.append(
                {
                    "id": wid,
                    "code": label,
                    "work_order_code": code,
                    "product_name": product_display.get("product_name"),
                    "material_code": product_display.get("material_code"),
                    "status": getattr(work_order, "status", None),
                    "sales_order_code": getattr(work_order, "sales_order_code", None),
                    "planned_quantity": wf.get("planned_qty"),
                    "completed_quantity": getattr(work_order, "completed_quantity", None),
                    "updated_at": getattr(work_order, "updated_at", None),
                    **pull_summary,
                    "capabilities": {
                        "pull_finished_goods_inspection": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def create_inspection_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
        created_by: int,
        reporting_record_id: Optional[int] = None,
        *,
        inspection_quantity: Optional[float] = None,
        force_simple_when_unset: bool = False,
    ) -> FinishedGoodsInspectionResponse:
        """
        从工单创建成品检验单。

        force_simple_when_unset：造数场景——无质检时按简易质检建单。
        """
        await _require_fqc_stage_enabled(tenant_id)
        finished_enabled = await _is_finished_inspection_enabled(tenant_id)
        if not finished_enabled:
            raise BusinessLogicError("当前组织未开启成品检验，禁止从工单下推成品检验")
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.master_data.models.material import Material

        async with in_transaction():
            # 获取工单
            work_order = await WorkOrder.get_or_none(
                tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
            )
            if not work_order:
                raise NotFoundError(f"工单不存在: {work_order_id}")

            wf = _work_order_product_fields(work_order)
            mid = wf.get("material_id")
            mat = None
            if mid:
                mat = await Material.get_or_none(
                    tenant_id=tenant_id, id=mid, deleted_at__isnull=True
                )

            eff, _, _ = await resolve_inspection_policy(
                tenant_id,
                "fqc",
                material_id=mid,
            )
            if eff == "none" and not force_simple_when_unset:
                raise BusinessLogicError(
                    "当前成品物料未配置成品检验（质检模式为无质检），无需下推成品检验单"
                )

            if reporting_record_id:
                existing_by_report = await FinishedGoodsInspection.filter(
                    tenant_id=tenant_id,
                    reporting_record_id=reporting_record_id,
                    deleted_at__isnull=True,
                ).first()
                if existing_by_report:
                    return FinishedGoodsInspectionResponse.model_validate(existing_by_report)

            planned_qty = float(wf.get("planned_qty") or work_order.quantity or 0)
            if planned_qty <= 0:
                planned_qty = float(getattr(work_order, "quantity", 0) or 0)
            pushed_qty = await self._sum_inspection_quantity_pulled_from_work_order(
                tenant_id, work_order_id
            )
            remaining_qty = max(0.0, planned_qty - pushed_qty)
            if remaining_qty <= 0:
                raise BusinessLogicError(
                    "finished_goods_inspection.pull_from_work_order.no_remaining"
                )

            if inspection_quantity is None:
                inspection_qty = remaining_qty
            else:
                try:
                    push_qty = float(inspection_quantity)
                except (TypeError, ValueError):
                    raise BusinessLogicError(
                        "finished_goods_inspection.pull_from_work_order.quantity_invalid"
                    )
                if push_qty <= 0:
                    raise BusinessLogicError(
                        "finished_goods_inspection.pull_from_work_order.quantity_invalid"
                    )
                if push_qty > remaining_qty + 1e-9:
                    raise BusinessLogicError(
                        "finished_goods_inspection.pull_from_work_order.quantity_exceeded"
                    )
                inspection_qty = push_qty

            # 创建检验单
            today = today_site_str()
            code = await self.generate_code(tenant_id, "FINISHED_GOODS_INSPECTION_CODE", prefix=f"FQ{today}")

            template = await _resolve_inspection_template_fields(
                tenant_id,
                wf["material_id"],
                "fqc",
                force_simple_when_unset=force_simple_when_unset,
            )
            initial_review_fields = await _quality_inspection_initial_review_fields(
                tenant_id, "finished_goods_inspection"
            )
            material_unit = await _resolve_material_base_unit(tenant_id, wf["material_id"])
            customer_id, customer_name = await _resolve_fqc_customer_snapshot(
                tenant_id,
                sales_order_id=work_order.sales_order_id,
            )

            inspection = await FinishedGoodsInspection.create(
                tenant_id=tenant_id,
                inspection_code=code,
                reporting_record_id=reporting_record_id,
                source_type="work_order",
                source_id=work_order_id,
                source_code=work_order.code,
                work_order_id=work_order_id,
                work_order_code=work_order.code,
                sales_order_id=work_order.sales_order_id,
                sales_order_code=work_order.sales_order_code,
                customer_id=customer_id,
                customer_name=customer_name,
                material_id=wf["material_id"],
                material_code=wf["material_code"],
                material_name=wf["material_name"],
                material_spec=wf["material_spec"],
                material_unit=material_unit,
                batch_number=wf["batch_number"],
                inspection_quantity=inspection_qty,
                qualified_quantity=0,
                unqualified_quantity=0,
                inspection_result="待检验",
                quality_status="待判定",
                status="待检验",
                created_by=created_by,
                created_by_name=(await self.get_user_name(created_by)) if created_by else None,
                updated_by=created_by,
                updated_by_name=(await self.get_user_name(created_by)) if created_by else None,
                **template,
                **initial_review_fields,
            )
            # 建立工单→成品检验 的 DocumentRelation
            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                rel_svc = DocumentRelationNewService()
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="work_order",
                        source_id=work_order_id,
                        source_code=work_order.code,
                        source_name=work_order.name,
                        target_type="finished_goods_inspection",
                        target_id=inspection.id,
                        target_code=inspection.inspection_code,
                        target_name=None,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="工单创建成品检验单",
                    ),
                    created_by=created_by,
                )
            except Exception as e:
                logger.warning("建立工单→成品检验 单据关联失败: %s", e)
            created = FinishedGoodsInspectionResponse.model_validate(inspection)

        try:
            from apps.kuaizhizao.services.kuaizhizao_business_notification import (
                notify_finished_goods_inspection_created,
            )

            qty_raw = getattr(created, "inspection_quantity", None)
            await notify_finished_goods_inspection_created(
                tenant_id,
                inspection_id=int(created.id),
                inspection_code=str(getattr(created, "inspection_code", "") or ""),
                work_order_id=int(work_order_id),
                work_order_code=str(getattr(created, "work_order_code", "") or ""),
                material_name=str(getattr(created, "material_name", "") or ""),
                inspection_quantity=str(qty_raw if qty_raw is not None else ""),
                created_by=created_by,
            )
        except Exception as notify_exc:
            logger.warning(
                "成品检验新建消息提醒失败 inspection_id=%s: %s",
                getattr(created, "id", None),
                notify_exc,
            )
        return created

    async def import_from_data(
        self,
        tenant_id: int,
        data: List[List[Any]],
        created_by: int
    ) -> Dict[str, Any]:
        """从二维数组数据导入成品检验单"""
        if not data or len(data) < 2:
            raise ValidationError("导入数据格式错误：至少需要表头和示例数据行")
        
        headers = [str(cell).strip() if cell is not None else '' for cell in data[0]]
        header_map = {
            '工单编码': 'work_order_code',
            '检验数量': 'inspection_quantity',
            '合格数量': 'qualified_quantity',
            '不合格数量': 'unqualified_quantity',
            '备注': 'notes',
        }
        
        header_index_map = {}
        for idx, header in enumerate(headers):
            if header in header_map:
                header_index_map[header_map[header]] = idx
        
        if 'work_order_code' not in header_index_map:
            raise ValidationError("导入数据必须包含'工单编码'字段")

        await _require_fqc_stage_enabled(tenant_id)

        success_count = 0
        failure_count = 0
        errors = []
        initial_review_fields = await _quality_inspection_initial_review_fields(
            tenant_id, "finished_goods_inspection"
        )

        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.master_data.models.material import Material

        for row_idx, row in enumerate(data[2:], start=3):
            try:
                work_order_code = str(row[header_index_map['work_order_code']]).strip()
                work_order = await WorkOrder.get_or_none(
                    tenant_id=tenant_id, code=work_order_code, deleted_at__isnull=True
                )
                if not work_order:
                    raise ValidationError(f"工单不存在: {work_order_code}")

                wf = _work_order_product_fields(work_order)
                mid = wf.get("material_id")
                mat = None
                if mid:
                    mat = await Material.get_or_none(
                        tenant_id=tenant_id, id=mid, deleted_at__isnull=True
                    )

                eff, _, _ = await resolve_inspection_policy(
                    tenant_id,
                    "fqc",
                    material_id=mid,
                )
                if eff == "none":
                    continue

                existing = await FinishedGoodsInspection.filter(
                    tenant_id=tenant_id,
                    work_order_id=work_order.id
                ).first()

                if existing:
                    continue

                today = today_site_str()
                code = await self.generate_code(tenant_id, "FINISHED_GOODS_INSPECTION_CODE", prefix=f"FQ{today}")

                base_qty = wf.get("planned_qty") or work_order.quantity
                inspection_quantity = (
                    float(row[header_index_map.get('inspection_quantity', -1)])
                    if header_index_map.get('inspection_quantity', -1) >= 0
                    and row[header_index_map.get('inspection_quantity', -1)]
                    else base_qty
                )
                qualified_quantity = float(row[header_index_map.get('qualified_quantity', -1)]) if header_index_map.get('qualified_quantity', -1) >= 0 and row[header_index_map.get('qualified_quantity', -1)] else 0
                unqualified_quantity = float(row[header_index_map.get('unqualified_quantity', -1)]) if header_index_map.get('unqualified_quantity', -1) >= 0 and row[header_index_map.get('unqualified_quantity', -1)] else 0
                notes = str(row[header_index_map.get('notes', -1)]) if header_index_map.get('notes', -1) >= 0 and row[header_index_map.get('notes', -1)] else None
                customer_id, customer_name = await _resolve_fqc_customer_snapshot(
                    tenant_id,
                    sales_order_id=work_order.sales_order_id,
                )

                await FinishedGoodsInspection.create(
                    tenant_id=tenant_id,
                    inspection_code=code,
                    source_type="work_order",
                    source_id=work_order.id,
                    source_code=work_order.code,
                    work_order_id=work_order.id,
                    work_order_code=work_order.code,
                    sales_order_id=work_order.sales_order_id,
                    sales_order_code=work_order.sales_order_code,
                    customer_id=customer_id,
                    customer_name=customer_name,
                    material_id=wf["material_id"],
                    material_code=wf["material_code"],
                    material_name=wf["material_name"],
                    material_spec=wf["material_spec"],
                    material_unit=await _resolve_material_base_unit(tenant_id, wf["material_id"]),
                    batch_number=wf["batch_number"],
                    inspection_quantity=inspection_quantity,
                    qualified_quantity=qualified_quantity,
                    unqualified_quantity=unqualified_quantity,
                    inspection_result="待检验" if qualified_quantity == 0 and unqualified_quantity == 0 else "已检验",
                    quality_status="待判定" if qualified_quantity == 0 and unqualified_quantity == 0 else ("合格" if unqualified_quantity == 0 else "不合格"),
                    status="待检验" if qualified_quantity == 0 and unqualified_quantity == 0 else "已检验",
                    notes=notes,
                    created_by=created_by,
                    created_by_name=(await self.get_user_name(created_by)) if created_by else None,
                    updated_by=created_by,
                    updated_by_name=(await self.get_user_name(created_by)) if created_by else None,
                    **initial_review_fields,
                )
                success_count += 1
            except Exception as e:
                failure_count += 1
                errors.append({"row": row_idx, "message": str(e)})

        return {
            "success": True,
            "message": f"导入完成：成功 {success_count} 条，失败 {failure_count} 条",
            "success_count": success_count,
            "failure_count": failure_count,
            "errors": errors
        }

    async def export_to_excel(
        self,
        tenant_id: int,
        **filters
    ) -> str:
        """导出成品检验单到Excel文件"""
        import csv
        import os
        import tempfile
        
        inspections = await self.list_finished_goods_inspections(
            tenant_id=tenant_id,
            skip=0,
            limit=10000,
            **filters
        )
        
        export_dir = os.path.join(tempfile.gettempdir(), 'riveredge_exports')
        os.makedirs(export_dir, exist_ok=True)
        
        timestamp = resolve_business_datetime().strftime('%Y%m%d_%H%M%S')
        filename = f"finished_goods_inspections_{timestamp}.csv"
        file_path = os.path.join(export_dir, filename)
        
        with open(file_path, 'w', newline='', encoding='utf-8-sig') as f:
            writer = csv.writer(f)
            writer.writerow([
                '检验单号', '工单编码', '物料编码', '物料名称',
                '检验数量', '合格数量', '不合格数量', '检验结果', '质量状态',
                '检验员', '检验时间', '状态', '备注'
            ])
            
            for inspection in inspections:
                writer.writerow([
                    inspection.inspection_code,
                    inspection.work_order_code,
                    inspection.material_code,
                    inspection.material_name,
                    str(inspection.inspection_quantity),
                    str(inspection.qualified_quantity),
                    str(inspection.unqualified_quantity),
                    inspection.inspection_result,
                    inspection.quality_status,
                    inspection.inspector_name or '',
                    to_api_isoformat(inspection.inspection_time) if inspection.inspection_time else '',
                    inspection.status,
                    inspection.notes or '',
                ])
        
        return file_path

    # ============ 质量异常检测和统计分析 ============

    async def get_quality_anomalies(
        self,
        tenant_id: int,
        inspection_type: Optional[str] = None,  # "incoming", "process", "finished"
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        material_id: Optional[int] = None,
        supplier_id: Optional[int] = None,
        limit: int = 100,
    ) -> List[dict]:
        """
        查询质量异常记录（不合格的检验单）

        Args:
            tenant_id: 租户ID
            inspection_type: 检验类型（可选：incoming/process/finished）
            start_date: 开始日期（可选）
            end_date: 结束日期（可选）
            material_id: 物料ID（可选）
            supplier_id: 供应商ID（可选，仅用于来料检验）
            limit: 返回条数上限（全类型合并排序后截取）

        Returns:
            List[dict]: 质量异常记录列表
        """
        anomalies = []

        # 查询来料检验异常
        if inspection_type is None or inspection_type == "incoming":
            query = IncomingInspection.filter(
                tenant_id=tenant_id,
                quality_status="不合格",
                status="已检验"
            )
            if start_date:
                query = query.filter(inspection_time__gte=start_date)
            if end_date:
                query = query.filter(inspection_time__lte=end_date)
            if material_id:
                query = query.filter(material_id=material_id)
            if supplier_id:
                query = query.filter(supplier_id=supplier_id)

            incoming_anomalies = await query.order_by("-inspection_time").limit(100).all()
            for inspection in incoming_anomalies:
                anomalies.append({
                    "inspection_type": "incoming",
                    "inspection_id": inspection.id,
                    "inspection_code": inspection.inspection_code,
                    "material_id": inspection.material_id,
                    "material_code": inspection.material_code,
                    "material_name": inspection.material_name,
                    "supplier_id": inspection.supplier_id,
                    "supplier_name": inspection.supplier_name,
                    "inspection_quantity": float(inspection.inspection_quantity),
                    "qualified_quantity": float(inspection.qualified_quantity),
                    "unqualified_quantity": float(inspection.unqualified_quantity),
                    "quality_status": inspection.quality_status,
                    "nonconformance_reason": inspection.nonconformance_reason,
                    "inspection_time": to_api_isoformat(inspection.inspection_time) if inspection.inspection_time else None
                })

        # 查询过程检验异常
        if inspection_type is None or inspection_type == "process":
            query = ProcessInspection.filter(
                tenant_id=tenant_id,
                quality_status="不合格",
                status="已检验"
            )
            if start_date:
                query = query.filter(inspection_time__gte=start_date)
            if end_date:
                query = query.filter(inspection_time__lte=end_date)
            if material_id:
                query = query.filter(material_id=material_id)

            process_anomalies = await query.order_by("-inspection_time").limit(100).all()
            for inspection in process_anomalies:
                anomalies.append({
                    "inspection_type": "process",
                    "inspection_id": inspection.id,
                    "inspection_code": inspection.inspection_code,
                    "work_order_id": inspection.work_order_id,
                    "work_order_code": inspection.work_order_code,
                    "operation_id": inspection.operation_id,
                    "operation_name": inspection.operation_name,
                    "material_id": inspection.material_id,
                    "material_code": inspection.material_code,
                    "material_name": inspection.material_name,
                    "inspection_quantity": float(inspection.inspection_quantity),
                    "qualified_quantity": float(inspection.qualified_quantity),
                    "unqualified_quantity": float(inspection.unqualified_quantity),
                    "quality_status": inspection.quality_status,
                    "nonconformance_reason": inspection.nonconformance_reason,
                    "inspection_time": to_api_isoformat(inspection.inspection_time) if inspection.inspection_time else None
                })

        # 查询成品检验异常
        if inspection_type is None or inspection_type == "finished":
            query = FinishedGoodsInspection.filter(
                tenant_id=tenant_id,
                quality_status="不合格",
                status="已检验"
            )
            if start_date:
                query = query.filter(inspection_time__gte=start_date)
            if end_date:
                query = query.filter(inspection_time__lte=end_date)
            if material_id:
                query = query.filter(material_id=material_id)

            finished_anomalies = await query.order_by("-inspection_time").limit(100).all()
            for inspection in finished_anomalies:
                anomalies.append({
                    "inspection_type": "finished",
                    "inspection_id": inspection.id,
                    "inspection_code": inspection.inspection_code,
                    "work_order_id": inspection.work_order_id,
                    "work_order_code": inspection.work_order_code,
                    "material_id": inspection.material_id,
                    "material_code": inspection.material_code,
                    "material_name": inspection.material_name,
                    "inspection_quantity": float(inspection.inspection_quantity),
                    "qualified_quantity": float(inspection.qualified_quantity),
                    "unqualified_quantity": float(inspection.unqualified_quantity),
                    "quality_status": inspection.quality_status,
                    "nonconformance_reason": inspection.nonconformance_reason,
                    "inspection_time": to_api_isoformat(inspection.inspection_time) if inspection.inspection_time else None
                })

        # 按检验时间降序排序
        anomalies.sort(key=lambda x: x.get("inspection_time") or "", reverse=True)
        return anomalies[: max(1, min(limit, 500))]

    async def get_quality_statistics(
        self,
        tenant_id: int,
        inspection_type: Optional[str] = None,  # "incoming", "process", "finished"
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        material_id: Optional[int] = None,
        supplier_id: Optional[int] = None
    ) -> dict:
        """
        获取质量统计分析

        Args:
            tenant_id: 租户ID
            inspection_type: 检验类型（可选：incoming/process/finished）
            start_date: 开始日期（可选）
            end_date: 结束日期（可选）
            material_id: 物料ID（可选）
            supplier_id: 供应商ID（可选，仅用于来料检验）

        Returns:
            dict: 质量统计数据
        """
        stats = {
            "total_inspections": 0,
            "total_quantity": Decimal(0),
            "qualified_quantity": Decimal(0),
            "unqualified_quantity": Decimal(0),
            "by_type": {}
        }

        # 统计来料检验
        if inspection_type is None or inspection_type == "incoming":
            query = IncomingInspection.filter(
                tenant_id=tenant_id,
                status="已检验"
            )
            if start_date:
                query = query.filter(inspection_time__gte=start_date)
            if end_date:
                query = query.filter(inspection_time__lte=end_date)
            if material_id:
                query = query.filter(material_id=material_id)
            if supplier_id:
                query = query.filter(supplier_id=supplier_id)

            incoming_inspections = await query.all()
            incoming_stats = {
                "total_inspections": len(incoming_inspections),
                "total_quantity": Decimal(0),
                "qualified_quantity": Decimal(0),
                "unqualified_quantity": Decimal(0)
            }

            for inspection in incoming_inspections:
                incoming_stats["total_quantity"] += inspection.inspection_quantity
                incoming_stats["qualified_quantity"] += inspection.qualified_quantity
                incoming_stats["unqualified_quantity"] += inspection.unqualified_quantity

            if incoming_stats["total_quantity"] > 0:
                incoming_stats["qualified_rate"] = float(
                    incoming_stats["qualified_quantity"] / incoming_stats["total_quantity"] * 100
                )
                incoming_stats["unqualified_rate"] = float(
                    incoming_stats["unqualified_quantity"] / incoming_stats["total_quantity"] * 100
                )
            else:
                incoming_stats["qualified_rate"] = 0.0
                incoming_stats["unqualified_rate"] = 0.0

            stats["by_type"]["incoming"] = incoming_stats
            stats["total_inspections"] += incoming_stats["total_inspections"]
            stats["total_quantity"] += incoming_stats["total_quantity"]
            stats["qualified_quantity"] += incoming_stats["qualified_quantity"]
            stats["unqualified_quantity"] += incoming_stats["unqualified_quantity"]

        # 统计过程检验
        if inspection_type is None or inspection_type == "process":
            query = ProcessInspection.filter(
                tenant_id=tenant_id,
                status="已检验"
            )
            if start_date:
                query = query.filter(inspection_time__gte=start_date)
            if end_date:
                query = query.filter(inspection_time__lte=end_date)
            if material_id:
                query = query.filter(material_id=material_id)

            process_inspections = await query.all()
            process_stats = {
                "total_inspections": len(process_inspections),
                "total_quantity": Decimal(0),
                "qualified_quantity": Decimal(0),
                "unqualified_quantity": Decimal(0)
            }

            for inspection in process_inspections:
                process_stats["total_quantity"] += inspection.inspection_quantity
                process_stats["qualified_quantity"] += inspection.qualified_quantity
                process_stats["unqualified_quantity"] += inspection.unqualified_quantity

            if process_stats["total_quantity"] > 0:
                process_stats["qualified_rate"] = float(
                    process_stats["qualified_quantity"] / process_stats["total_quantity"] * 100
                )
                process_stats["unqualified_rate"] = float(
                    process_stats["unqualified_quantity"] / process_stats["total_quantity"] * 100
                )
            else:
                process_stats["qualified_rate"] = 0.0
                process_stats["unqualified_rate"] = 0.0

            stats["by_type"]["process"] = process_stats
            stats["total_inspections"] += process_stats["total_inspections"]
            stats["total_quantity"] += process_stats["total_quantity"]
            stats["qualified_quantity"] += process_stats["qualified_quantity"]
            stats["unqualified_quantity"] += process_stats["unqualified_quantity"]

        # 统计成品检验
        if inspection_type is None or inspection_type == "finished":
            query = FinishedGoodsInspection.filter(
                tenant_id=tenant_id,
                status="已检验"
            )
            if start_date:
                query = query.filter(inspection_time__gte=start_date)
            if end_date:
                query = query.filter(inspection_time__lte=end_date)
            if material_id:
                query = query.filter(material_id=material_id)

            finished_inspections = await query.all()
            finished_stats = {
                "total_inspections": len(finished_inspections),
                "total_quantity": Decimal(0),
                "qualified_quantity": Decimal(0),
                "unqualified_quantity": Decimal(0)
            }

            for inspection in finished_inspections:
                finished_stats["total_quantity"] += inspection.inspection_quantity
                finished_stats["qualified_quantity"] += inspection.qualified_quantity
                finished_stats["unqualified_quantity"] += inspection.unqualified_quantity

            if finished_stats["total_quantity"] > 0:
                finished_stats["qualified_rate"] = float(
                    finished_stats["qualified_quantity"] / finished_stats["total_quantity"] * 100
                )
                finished_stats["unqualified_rate"] = float(
                    finished_stats["unqualified_quantity"] / finished_stats["total_quantity"] * 100
                )
            else:
                finished_stats["qualified_rate"] = 0.0
                finished_stats["unqualified_rate"] = 0.0

            stats["by_type"]["finished"] = finished_stats
            stats["total_inspections"] += finished_stats["total_inspections"]
            stats["total_quantity"] += finished_stats["total_quantity"]
            stats["qualified_quantity"] += finished_stats["qualified_quantity"]
            stats["unqualified_quantity"] += finished_stats["unqualified_quantity"]

        # 计算总体合格率
        if stats["total_quantity"] > 0:
            stats["qualified_rate"] = float(
                stats["qualified_quantity"] / stats["total_quantity"] * 100
            )
            stats["unqualified_rate"] = float(
                stats["unqualified_quantity"] / stats["total_quantity"] * 100
            )
        else:
            stats["qualified_rate"] = 0.0
            stats["unqualified_rate"] = 0.0

        # 转换为float以便JSON序列化
        stats["total_quantity"] = float(stats["total_quantity"])
        stats["qualified_quantity"] = float(stats["qualified_quantity"])
        stats["unqualified_quantity"] = float(stats["unqualified_quantity"])

        # 转换 by_type 中的 Decimal 值为 float
        for inspection_type_key, type_stats in stats["by_type"].items():
            if "total_quantity" in type_stats:
                type_stats["total_quantity"] = float(type_stats["total_quantity"])
            if "qualified_quantity" in type_stats:
                type_stats["qualified_quantity"] = float(type_stats["qualified_quantity"])
            if "unqualified_quantity" in type_stats:
                type_stats["unqualified_quantity"] = float(type_stats["unqualified_quantity"])

        return stats

    async def get_inspection_center_summary(self, tenant_id: int) -> dict:
        """
        获取质检中心看板汇总数据：待检验数量、合格率趋势等。
        """
        import asyncio
        from datetime import datetime, timedelta
        from decimal import Decimal
        from tortoise.functions import Sum
        from apps.kuaizhizao.models.oqc_inspection import OQCInspection
        from apps.kuaizhizao.models.outsource_inspection import OutsourceInspection
        from apps.kuaizhizao.models.quality_patrol import QualityPatrol

        now = resolve_business_datetime()
        today_start = datetime(now.year, now.month, now.day)
        month_start = datetime(now.year, now.month, 1)
        last_month_end = month_start - timedelta(seconds=1)
        last_month_start = datetime(last_month_end.year, last_month_end.month, 1)

        # 1. 并行获取待检验数量（含委外/巡检，与菜单角标一致）
        pending_tasks = [
            IncomingInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True, status="待检验").count(),
            ProcessInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True, status="待检验").count(),
            FinishedGoodsInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True, status="待检验").count(),
            OQCInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True, status="待检验").count(),
            OutsourceInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True, status="待检验").count(),
            QualityPatrol.filter(tenant_id=tenant_id, deleted_at__isnull=True, status="待检验").count(),
        ]

        async def sum_qualified_between(start: datetime, end: datetime, *, end_inclusive: bool = False) -> tuple:
            """使用聚合函数计算特定时间范围内的合格率数据，避免加载全部行。"""
            time_kw = {"inspection_time__gte": start, "inspection_time__lte": end} if end_inclusive else {"inspection_time__gte": start, "inspection_time__lt": end}
            
            total_sum = Decimal(0)
            qual_sum = Decimal(0)
            
            # 对三种检验类型并行获取数据
            agg_tasks = []
            for model in (IncomingInspection, ProcessInspection, FinishedGoodsInspection):
                agg_tasks.append(model.filter(
                    tenant_id=tenant_id, deleted_at__isnull=True, status="已检验", **time_kw
                ).values_list("inspection_quantity", "qualified_quantity"))
            
            results = await asyncio.gather(*agg_tasks)
            for model_results in results:
                for t, q in model_results:
                    total_sum += Decimal(str(t or 0))
                    qual_sum += Decimal(str(q or 0))
                
            return total_sum, qual_sum

        # 2. 获取汇总数据（今日、本月、上月）
        (
            (
                pending_incoming,
                pending_process,
                pending_finished,
                pending_oqc,
                pending_outsource,
                pending_patrol,
            ),
            (t_today, q_today),
            (t_month, q_month),
            (t_last_month, q_last_month),
        ) = await asyncio.gather(
            asyncio.gather(*pending_tasks),
            sum_qualified_between(today_start, now, end_inclusive=True),
            sum_qualified_between(month_start, now, end_inclusive=True),
            sum_qualified_between(last_month_start, last_month_end, end_inclusive=True)
        )
        
        today_qualified_rate = float(q_today / t_today * 100) if t_today > 0 else 0.0
        month_qualified_rate = float(q_month / t_month * 100) if t_month > 0 else 0.0
        last_month_qualified_rate = float(q_last_month / t_last_month * 100) if t_last_month > 0 else 0.0

        total_inspected_today = float(t_today)

        # 3. 并行获取近 7 日趋势
        daily_trend = []
        today_d = now.date()
        trend_tasks = []
        dates = []

        for i in range(6, -1, -1):
            d = today_d - timedelta(days=i)
            dates.append(d)
            ds = datetime(d.year, d.month, d.day)
            if d == today_d:
                trend_tasks.append(sum_qualified_between(ds, now, end_inclusive=True))
            else:
                de = ds + timedelta(days=1)
                trend_tasks.append(sum_qualified_between(ds, de, end_inclusive=False))
        
        trend_results = await asyncio.gather(*trend_tasks)
        for d, (tq, qq) in zip(dates, trend_results):
            rate = float(qq / tq * 100) if tq > 0 else 0.0
            daily_trend.append({"date": to_api_isoformat(d), "rate": round(rate, 2)})

        sparkline_rates = [x["rate"] for x in daily_trend]

        return {
            "pending_incoming": pending_incoming,
            "pending_process": pending_process,
            "pending_finished": pending_finished,
            "pending_oqc": pending_oqc,
            "pending_outsource": pending_outsource,
            "pending_patrol": pending_patrol,
            "total_inspected_today": total_inspected_today,
            "today_qualified_rate": round(today_qualified_rate, 2),
            "month_qualified_rate": round(month_qualified_rate, 2),
            "last_month_qualified_rate": round(last_month_qualified_rate, 2),
            "daily_pass_rate_trend": daily_trend,
            "sparkline_rates": sparkline_rates,
        }

