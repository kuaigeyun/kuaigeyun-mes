"""
来料检验（IQC）服务。从 quality_service 拆出；行为不变。
"""

from __future__ import annotations

from apps.kuaizhizao.services.quality_inspection_helpers import *  # noqa: F403

class IncomingInspectionService(AppBaseService[IncomingInspection]):
    """来料检验单服务"""

    def __init__(self):
        super().__init__(IncomingInspection)

    async def create_incoming_inspection(self, tenant_id: int, inspection_data: IncomingInspectionCreate, created_by: int) -> IncomingInspectionResponse:
        """创建来料检验单"""
        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            raise BusinessLogicError("当前组织未开启来料检验，禁止创建来料检验单")
        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            today = today_site_str()
            code = await self.generate_code(tenant_id, "INCOMING_INSPECTION_CODE", prefix=f"IQ{today}")

            create_data = inspection_data.model_dump(exclude_unset=True, exclude={'created_by'})
            # 单号一律系统生成；items 非表字段，勿传入 create
            create_data.pop("inspection_code", None)
            create_data.pop("items", None)
            template = await _resolve_inspection_template_fields(
                tenant_id,
                create_data.get("material_id"),
                "iqc",
            )
            for k, v in template.items():
                create_data.setdefault(k, v)
            create_data.update(
                await _quality_inspection_initial_review_fields(tenant_id, "incoming_inspection")
            )
            await _ensure_inspection_material_unit(tenant_id, create_data)
            await _ensure_inspection_material_spec_model(tenant_id, create_data)

            items = create_data.get("items") or inspection_data.items
            if not items:
                missing = [
                    name
                    for name, val in (
                        ("material_id", create_data.get("material_id")),
                        ("material_code", create_data.get("material_code")),
                        ("material_name", create_data.get("material_name")),
                        ("inspection_quantity", create_data.get("inspection_quantity")),
                    )
                    if val is None or (isinstance(val, str) and not str(val).strip())
                ]
                if missing:
                    raise BusinessLogicError(
                        f"创建来料检验单缺少必填字段: {', '.join(missing)}"
                    )
                if not create_data.get("material_unit"):
                    raise BusinessLogicError("创建来料检验单缺少必填字段: material_unit")

            inspection = await IncomingInspection.create(
                tenant_id=tenant_id,
                inspection_code=code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **create_data
            )
            return IncomingInspectionResponse.model_validate(inspection)

    async def get_incoming_inspection_by_id(self, tenant_id: int, inspection_id: int) -> IncomingInspectionResponse:
        """根据ID获取来料检验单"""
        from apps.kuaizhizao.services.document_lifecycle_service import (
            get_incoming_inspection_lifecycle,
            get_document_milestones
        )

        inspection = await IncomingInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
        if not inspection:
            raise NotFoundError(f"来料检验单不存在: {inspection_id}")
        
        milestones = await get_document_milestones(tenant_id, "incoming_inspection", inspection_id)
        resp = IncomingInspectionResponse.model_validate(inspection)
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
        resp = resp.model_copy(update={"lifecycle": get_incoming_inspection_lifecycle(inspection, milestones=milestones)})
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_quality_inspection_capabilities_on_response,
        )
        from core.services.approval.audit_record_enricher import enrich_record

        resp = enrich_quality_inspection_capabilities_on_response(
            inspection,
            resp,
            supports_purchase_return=True,
            supports_push_inbound=True,
            pushed_purchase_return_quantity=await self._pushed_purchase_return_quantity_for_inspection(
                tenant_id, inspection_id
            ),
            pushed_inbound_quantity=await self._pushed_inbound_quantity_for_inspection(
                tenant_id, inspection_id
            ),
            fqc_audit_required=await _is_quality_audit_required(tenant_id, "incoming_inspection"),
        )
        return await enrich_record(tenant_id, "incoming_inspection", resp)

    async def list_incoming_inspections(self, tenant_id: int, skip: int = 0, limit: int = 20, **filters) -> Dict[str, Any]:
        """获取来料检验单列表"""
        query = IncomingInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True)

        if filters.get('status'):
            from apps.kuaizhizao.services.quality_inspection_helpers import (
                apply_quality_inspection_doc_status_filter,
            )

            query = apply_quality_inspection_doc_status_filter(query, filters['status'])
        if filters.get('quality_status'):
            query = query.filter(quality_status=filters['quality_status'])
        if filters.get('supplier_id'):
            query = query.filter(supplier_id=filters['supplier_id'])
        if filters.get('material_id'):
            query = query.filter(material_id=filters['material_id'])
        if filters.get('purchase_receipt_id'):
            query = query.filter(purchase_receipt_id=filters['purchase_receipt_id'])
        if filters.get('customer_material_registration_id'):
            query = query.filter(
                customer_material_registration_id=filters['customer_material_registration_id']
            )
        if filters.get("scoped_purchase_receipt_ids") is not None:
            query = query.filter(purchase_receipt_id__in=filters["scoped_purchase_receipt_ids"])
        query = _apply_quality_inspection_list_filters(
            query,
            filters,
            keyword_fields=[
                "inspection_code",
                "material_code",
                "material_name",
                "supplier_name",
                "purchase_receipt_code",
                "purchase_order_code",
                "customer_material_registration_code",
            ],
        )

        total = await query.count()
        order_clause = _resolve_quality_list_order_by(
            filters.get("order_by"),
            INCOMING_INSPECTION_SORTABLE_FIELDS,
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
        inspection_ids = [int(i.id) for i in inspection_models if i.id is not None]
        pushed_return_map = await self._pushed_purchase_return_qty_by_inspection_ids(
            tenant_id, inspection_ids
        )
        pushed_inbound_map = await self._pushed_inbound_qty_by_inspection_ids(
            tenant_id, inspection_ids
        )
        iqc_audit_required = await _is_quality_audit_required(tenant_id, "incoming_inspection")
        responses = enrich_quality_inspection_list_capabilities(
            inspection_models,
            [IncomingInspectionListResponse.model_validate(i) for i in inspection_models],
            supports_purchase_return=True,
            supports_push_inbound=True,
            pushed_purchase_return_qty_by_inspection_id={
                int(k): float(v) for k, v in pushed_return_map.items()
            },
            pushed_inbound_qty_by_inspection_id={
                int(k): float(v) for k, v in pushed_inbound_map.items()
            },
            fqc_audit_required=iqc_audit_required,
        )
        return await enrich_data_payload(
            tenant_id,
            "incoming_inspection",
            {
                "data": [r.model_dump() for r in responses],
                "total": total,
                "success": True,
            },
            viewer_id=resolve_viewer_id(filters.get("current_user")),
        )

    async def update_incoming_inspection(self, tenant_id: int, inspection_id: int, inspection_data: IncomingInspectionUpdate, updated_by: int) -> IncomingInspectionResponse:
        """更新来料检验单"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        # B3-R3：已检验后禁止改写原始检验结果字段（仅允许备注/附件等）
        RAW_INSPECTION_FIELDS = frozenset({
            "qualified_quantity",
            "unqualified_quantity",
            "inspector_id",
            "inspector_name",
            "inspection_time",
            "inspection_result",
            "quality_status",
        })

        async with in_transaction():
            inspection_model = await IncomingInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection_model:
                raise NotFoundError(f"来料检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(inspection_model, "update")
            user_info = await self.get_user_info(updated_by)
            update_data = inspection_data.model_dump(exclude_unset=True, exclude={'updated_by'})
            conducted = str(getattr(inspection_model, "inspection_result", "") or "").strip() == "已检验"
            if conducted:
                locked = sorted(k for k in update_data if k in RAW_INSPECTION_FIELDS)
                if locked:
                    raise ValidationError(
                        f"已检验单据不可改写原始检验字段: {', '.join(locked)}"
                    )
            update_data['updated_by'] = updated_by
            update_data['updated_by_name'] = user_info['name']

            await IncomingInspection.filter(tenant_id=tenant_id, id=inspection_id).update(**update_data)
            return await self.get_incoming_inspection_by_id(tenant_id, inspection_id)

    async def delete_incoming_inspection(
        self, tenant_id: int, inspection_id: int, deleted_by: int
    ) -> None:
        """软删除来料检验单（仅待检验）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            row = await IncomingInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"来料检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(row, "delete")
            _ = deleted_by
            row.deleted_at = resolve_business_datetime()
            await row.save(update_fields=["deleted_at"])

    async def patch_incoming_inspection_attachments(
        self,
        tenant_id: int,
        inspection_id: int,
        attachments: List[dict],
        user_id: int,
    ) -> IncomingInspectionResponse:
        """补充附件（已审核后仍可用）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            row = await IncomingInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"来料检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(row, "update_attachments")
            user_info = await self.get_user_info(user_id)
            row.attachments = attachments
            row.updated_by = user_id
            row.updated_by_name = user_info["name"]
            await row.save()
        return await self.get_incoming_inspection_by_id(tenant_id, inspection_id)

    async def apply_incoming_inspection_plan(
        self,
        tenant_id: int,
        inspection_id: int,
        inspection_plan_id: int,
        user_id: int,
    ) -> IncomingInspectionResponse:
        """待检验切换检验方案。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            row = await IncomingInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"来料检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(row, "apply_plan")
            user_info = await self.get_user_info(user_id)
            await _apply_explicit_inspection_plan_to_inspection_row(
                tenant_id,
                row,
                inspection_plan_id,
                "iqc",
                updated_by=user_id,
                updated_by_name=user_info["name"],
            )
        return await self.get_incoming_inspection_by_id(tenant_id, inspection_id)

    async def conduct_inspection(self, tenant_id: int, inspection_id: int, inspection_data: dict, inspected_by: int) -> IncomingInspectionResponse:
        """执行检验"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            inspection_model = await IncomingInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection_model:
                raise NotFoundError(f"来料检验单不存在: {inspection_id}")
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
                inspection_model,
                "other_checks",
                inspection_data,
                require_step_photo=False,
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
                    "incoming_inspection",
                    quality_status=quality_status,
                    inspected_by=inspector_id,
                    inspector_name=inspector_name,
                )
            )
            # 时刻必须最后写入，避免被 payload / finalize 之外的键污染
            conduct_update["inspection_time"] = resolve_business_datetime()
            if "review_time" in conduct_update and conduct_update["review_time"] is not None:
                conduct_update["review_time"] = resolve_business_datetime()
            await IncomingInspection.filter(tenant_id=tenant_id, id=inspection_id).update(**conduct_update)
            inspection_model = await IncomingInspection.get(tenant_id=tenant_id, id=inspection_id)
            from apps.kuaizhizao.services.quality_inspection_helpers import (
                _apply_sampling_transfer_after_conduct,
            )

            await _apply_sampling_transfer_after_conduct(
                tenant_id,
                inspection_model,
                lot_accepted=quality_status == "合格",
                template_attr="other_checks",
            )

            updated_inspection = await self.get_incoming_inspection_by_id(tenant_id, inspection_id)
            approval_instance = await _start_quality_inspection_approval_after_conduct(
                tenant_id=tenant_id,
                user_id=inspected_by,
                stage_code="incoming_inspection",
                inspection=inspection_model,
                doc_label="来料检验",
            )
            
            if updated_inspection.quality_status == "不合格" and updated_inspection.unqualified_quantity > 0:
                await _maybe_create_quality_exception_from_inspection(
                    tenant_id=tenant_id,
                    source_type="incoming_inspection",
                    source_id=inspection_id,
                    inspected_by=inspected_by,
                    problem_description=inspection_data.get("nonconformance_reason")
                    or f"来料检验不合格：{updated_inspection.inspection_code}",
                )

            await _maybe_record_spc_samples_from_inspection(
                tenant_id=tenant_id,
                inspection=updated_inspection,
                template_attr="other_checks",
                inspection_data=inspection_data,
                user_id=inspected_by,
                source_type="incoming_inspection",
            )

            # 如果合格，可以增加逻辑确保其可以正式入库（如果入库单是待入库状态）
            if updated_inspection.quality_status == "合格" and updated_inspection.qualified_quantity > 0:
                try:
                    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
                    receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=updated_inspection.purchase_receipt_id)
                    if receipt and receipt.status == "待入库":
                        logger.info(f"来料检验合格 -> 关联采购入库单 {receipt.receipt_code} 可执行确认")
                except Exception as e:
                    logger.warning(f"来料检验合格 -> 关联入库单处理失败: {e}")

        try:
            from apps.kuaizhizao.services.delivery_project_service import DeliveryProjectService
            from infra.models.user import User

            actor = await User.get_or_none(id=inspected_by, tenant_id=tenant_id)
            await DeliveryProjectService().apply_quality_inspection_completed(
                tenant_id, inspection_id, actor_user=actor
            )
        except Exception as exc:
            logger.warning(
                "来料检验回写交付任务进度失败 tenant={} inspection={}: {}",
                tenant_id,
                inspection_id,
                exc,
            )

        # 空审批人 auto_pass：流程已通过，须在事务外同步落业务审核，避免嵌套事务挂起
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance and approval_instance_finished_on_submit(approval_instance):
            return await self.approve_inspection(
                tenant_id=tenant_id,
                inspection_id=inspection_id,
                approved_by=inspected_by,
                is_auto_approve=True,
            )

        if str(getattr(updated_inspection, "status", "") or "").strip() == "已审核":
            from apps.kuaizhizao.services.quality_automation_service import (
                QualityAutomationService,
            )

            await QualityAutomationService().maybe_auto_push_purchase_receipt_from_iqc(
                tenant_id, inspection_id, inspected_by
            )

        return updated_inspection

    async def _pushed_purchase_return_qty_by_inspection_ids(
        self,
        tenant_id: int,
        inspection_ids: List[int],
    ) -> Dict[int, "Decimal"]:
        from decimal import Decimal
        from apps.kuaizhizao.models.document_relation import DocumentRelation
        from apps.kuaizhizao.models.purchase_return import PurchaseReturn
        from apps.kuaizhizao.models.purchase_return_item import PurchaseReturnItem

        ids = [int(v) for v in inspection_ids if v is not None]
        if not ids:
            return {}

        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="incoming_inspection",
            source_id__in=ids,
            target_type="purchase_return",
        ).values_list("source_id", "target_id")

        target_ids = list({int(tgt) for _, tgt in relations if tgt is not None})
        if not target_ids:
            return {}

        active_return_ids = {
            int(rid)
            for rid in await PurchaseReturn.filter(
                tenant_id=tenant_id,
                id__in=target_ids,
                deleted_at__isnull=True,
            ).values_list("id", flat=True)
        }
        if not active_return_ids:
            return {}

        return_qty_by_id: Dict[int, Decimal] = {}
        item_rows = await PurchaseReturnItem.filter(
            tenant_id=tenant_id,
            return_id__in=list(active_return_ids),
        ).values_list("return_id", "return_quantity")
        for return_id, qty in item_rows:
            rid = int(return_id)
            return_qty_by_id[rid] = return_qty_by_id.get(rid, Decimal("0")) + Decimal(str(qty or 0))

        pushed: Dict[int, Decimal] = {}
        for src_id, tgt_id in relations:
            if int(tgt_id) not in active_return_ids:
                continue
            qty = return_qty_by_id.get(int(tgt_id), Decimal("0"))
            if qty <= 0:
                continue
            sid = int(src_id)
            pushed[sid] = pushed.get(sid, Decimal("0")) + qty
        return pushed

    async def _pushed_purchase_return_quantity_for_inspection(
        self,
        tenant_id: int,
        inspection_id: int,
    ) -> Decimal:
        pushed_map = await self._pushed_purchase_return_qty_by_inspection_ids(
            tenant_id, [inspection_id]
        )
        return Decimal(str(pushed_map.get(int(inspection_id), 0) or 0))

    async def preview_push_to_purchase_return(self, tenant_id: int, inspection_id: int) -> dict:
        """来料检验不合格下推采购退货单预览（不实际创建）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            derive_quality_inspection_capabilities,
        )

        inspection = await IncomingInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
        if not inspection:
            raise NotFoundError(f"来料检验单不存在: {inspection_id}")

        pushed = await self._pushed_purchase_return_quantity_for_inspection(tenant_id, inspection_id)
        caps = derive_quality_inspection_capabilities(
            inspection,
            supports_purchase_return=True,
            pushed_purchase_return_quantity=pushed,
        )
        push_cap = caps.push_purchase_return
        # preview 仅展示：可用 float；落库路径 push_to_purchase_return 必须 Decimal
        unqualified = float(inspection.unqualified_quantity or 0)
        max_push = max(0.0, unqualified - float(pushed))
        preview_items = []
        if max_push > 0:
            preview_items.append(
                {
                    "item_id": int(inspection.id),
                    "material_id": inspection.material_id,
                    "material_code": inspection.material_code,
                    "material_name": inspection.material_name,
                    "material_spec": getattr(inspection, "material_spec", None),
                    "unit": inspection.material_unit,
                    "quantity": unqualified,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                }
            )

        has_blocking = not push_cap.allowed or not preview_items
        blocking_reason = push_cap.reason if not push_cap.allowed else (
            "quality_inspection.push_purchase_return.not_allowed" if not preview_items else None
        )
        return {
            "target_type": "purchase_return",
            "order_id": inspection.id,
            "order_code": inspection.inspection_code,
            "summary": (
                f"将从来料检验单 {inspection.inspection_code} 生成采购退货单（可下推 {max_push}/{unqualified}）"
                if not has_blocking
                else "当前来料检验单不可下推采购退货单"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "确认后将按可下推数量生成采购退货单；删除待退货单后，可下推数量自动回退。",
        }

    async def push_to_purchase_return(
        self,
        tenant_id: int,
        inspection_id: int,
        created_by: int,
        *,
        quantity: Optional[Decimal] = None,
    ) -> dict:
        """来料检验不合格 -> 按可下推数量生成采购退货单"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        # 不要外层 in_transaction：create_purchase_return / generate_code / create_relation
        # 各自开事务；嵌套会与编码 FOR UPDATE 叠加，易卡死或被 reload 打断后表现为 502/503。
        inspection = await IncomingInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
        if not inspection:
            raise NotFoundError(f"来料检验单不存在: {inspection_id}")
        pushed = await self._pushed_purchase_return_quantity_for_inspection(tenant_id, inspection_id)
        assert_quality_inspection_capability(
            inspection,
            "push_purchase_return",
            supports_purchase_return=True,
            pushed_purchase_return_quantity=pushed,
        )

        unqualified = Decimal(str(inspection.unqualified_quantity or 0))
        max_push = max(Decimal("0"), unqualified - Decimal(str(pushed or 0)))
        if max_push <= 0:
            raise BusinessLogicError("不合格数量已全部下推采购退货，无可下推数量")

        if quantity is None:
            push_qty = max_push
        else:
            push_qty = Decimal(str(quantity))
        if push_qty <= 0:
            raise BusinessLogicError("退货数量必须大于 0")
        if push_qty > max_push:
            raise BusinessLogicError(f"退货数量不能超过可下推数量 {max_push}")

        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
        from apps.kuaizhizao.services.warehouse_service import (
            PurchaseReturnService,
            _resolve_warehouse_name_by_id,
        )
        from apps.kuaizhizao.schemas.warehouse import PurchaseReturnCreate, PurchaseReturnItemCreate

        if not inspection.purchase_receipt_id:
            raise BusinessLogicError("来料检验单未关联采购入库单，无法下推采购退货单")

        receipt = await PurchaseReceipt.get_or_none(
            tenant_id=tenant_id,
            id=int(inspection.purchase_receipt_id),
            deleted_at__isnull=True,
        )
        if not receipt:
            raise NotFoundError(f"采购入库单不存在: {inspection.purchase_receipt_id}")

        receipt_item = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id=receipt.id,
            material_id=inspection.material_id,
            deleted_at__isnull=True,
        ).order_by("id").first()

        unit_price = (
            Decimal(str(receipt_item.unit_price or 0)) if receipt_item else Decimal("0")
        )
        if unit_price <= 0 and receipt_item is not None:
            poi_id = getattr(receipt_item, "purchase_order_item_id", None)
            if poi_id:
                from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem

                poi = await PurchaseOrderItem.get_or_none(tenant_id=tenant_id, id=int(poi_id))
                if poi is not None:
                    unit_price = Decimal(str(poi.unit_price or 0))
        from apps.kuaizhizao.utils.document_amount_write import line_total_qty_unit_price

        total_amount = line_total_qty_unit_price(push_qty, unit_price)

        supplier_id = inspection.supplier_id or receipt.supplier_id
        supplier_name = str(inspection.supplier_name or receipt.supplier_name or "").strip()
        if not supplier_id or not supplier_name:
            raise BusinessLogicError("来料检验单缺少供应商信息，无法下推采购退货单")

        if not receipt.warehouse_id:
            raise BusinessLogicError("采购入库单缺少仓库信息，无法下推采购退货单")
        warehouse_id = int(receipt.warehouse_id)
        warehouse_name = await _resolve_warehouse_name_by_id(
            tenant_id, warehouse_id, receipt.warehouse_name
        )

        defect_reason = str(inspection.nonconformance_reason or "质量检验不合格").strip()
        receipt_serials = None
        if receipt_item is not None:
            raw_serials = getattr(receipt_item, "serial_numbers", None)
            if isinstance(raw_serials, list):
                receipt_serials = [str(x).strip() for x in raw_serials if str(x).strip()]
            elif isinstance(raw_serials, str) and raw_serials.strip():
                try:
                    parsed = json.loads(raw_serials)
                    if isinstance(parsed, list):
                        receipt_serials = [str(x).strip() for x in parsed if str(x).strip()]
                except Exception:
                    receipt_serials = None

        item_data = PurchaseReturnItemCreate(
            purchase_receipt_item_id=receipt_item.id if receipt_item else None,
            material_id=inspection.material_id,
            material_code=inspection.material_code,
            material_name=inspection.material_name,
            material_spec=getattr(inspection, "material_spec", None),
            material_unit=inspection.material_unit or "个",
            return_quantity=push_qty,
            unit_price=unit_price,
            total_amount=total_amount,
            location_id=getattr(receipt_item, "location_id", None) if receipt_item else None,
            location_code=getattr(receipt_item, "location_code", None) if receipt_item else None,
            batch_number=getattr(receipt_item, "batch_number", None) if receipt_item else None,
            serial_numbers=receipt_serials,
            notes=defect_reason,
        )

        return_svc = PurchaseReturnService()
        return_data = PurchaseReturnCreate(
            purchase_receipt_id=receipt.id,
            purchase_receipt_code=receipt.receipt_code,
            purchase_order_id=receipt.purchase_order_id,
            purchase_order_code=receipt.purchase_order_code,
            supplier_id=int(supplier_id),
            supplier_name=supplier_name,
            warehouse_id=warehouse_id,
            warehouse_name=warehouse_name,
            return_reason=defect_reason,
            return_type="质量问题",
            status="待退货",
            notes=f"由来料检验单 {inspection.inspection_code} 不合格项自动生成",
            items=[item_data],
        )

        ret_bill = await return_svc.create_purchase_return(
            tenant_id=tenant_id,
            return_data=return_data,
            created_by=created_by,
        )

        # 建立 质检 -> 采购退货单 的关联（独立事务，勿包在创建退货单事务外层）
        try:
            from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
            from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

            rel_svc = DocumentRelationNewService()
            await rel_svc.create_relation(
                tenant_id=tenant_id,
                relation_data=DocumentRelationCreate(
                    source_type="incoming_inspection",
                    source_id=inspection_id,
                    source_code=inspection.inspection_code,
                    source_name=None,
                    target_type="purchase_return",
                    target_id=ret_bill.id,
                    target_code=ret_bill.return_code,
                    target_name=None,
                    relation_type="source",
                    relation_mode="push",
                    relation_desc="来料检验不合格生成采购退货单",
                ),
                created_by=created_by,
            )
        except Exception as rel_e:
            logger.warning(f"建立质检->采购退货单关联失败: {rel_e}")

        return {"return_id": ret_bill.id, "return_code": ret_bill.return_code}

    async def _pushed_inbound_qty_by_inspection_ids(
        self,
        tenant_id: int,
        inspection_ids: List[int],
    ) -> Dict[int, "Decimal"]:
        """来料检验 → 采购入库 已下推数量（按单据关联汇总，作废/删除入库单不计）。"""
        from decimal import Decimal
        from apps.kuaizhizao.models.document_relation import DocumentRelation
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

        ids = [int(v) for v in inspection_ids if v is not None]
        if not ids:
            return {}

        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="incoming_inspection",
            source_id__in=ids,
            target_type="purchase_receipt",
        ).values_list("source_id", "target_id")

        target_ids = list({int(tgt) for _, tgt in relations if tgt is not None})
        if not target_ids:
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
        active_receipt_ids = {
            int(rid)
            for rid in await PurchaseReceipt.filter(
                tenant_id=tenant_id,
                id__in=target_ids,
                deleted_at__isnull=True,
            )
            .exclude(status__in=list(void_statuses))
            .values_list("id", flat=True)
        }
        if not active_receipt_ids:
            return {}

        receipt_qty_by_id: Dict[int, Decimal] = {}
        item_rows = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id__in=list(active_receipt_ids),
            deleted_at__isnull=True,
        ).values_list("receipt_id", "receipt_quantity")
        for receipt_id, qty in item_rows:
            rid = int(receipt_id)
            receipt_qty_by_id[rid] = receipt_qty_by_id.get(rid, Decimal("0")) + Decimal(str(qty or 0))

        pushed: Dict[int, Decimal] = {}
        for src_id, tgt_id in relations:
            if int(tgt_id) not in active_receipt_ids:
                continue
            qty = receipt_qty_by_id.get(int(tgt_id), Decimal("0"))
            if qty <= 0:
                continue
            sid = int(src_id)
            pushed[sid] = pushed.get(sid, Decimal("0")) + qty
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

    async def _iqc_push_inbound_context(self, tenant_id: int, inspection_id: int) -> dict:
        return {
            "supports_purchase_return": True,
            "supports_push_inbound": True,
            "pushed_purchase_return_quantity": await self._pushed_purchase_return_quantity_for_inspection(
                tenant_id, inspection_id
            ),
            "pushed_inbound_quantity": await self._pushed_inbound_quantity_for_inspection(
                tenant_id, inspection_id
            ),
            "fqc_audit_required": await _is_quality_audit_required(tenant_id, "incoming_inspection"),
        }

    async def preview_push_to_purchase_receipt(
        self, tenant_id: int, inspection_id: int
    ) -> dict:
        """采购订单来源的来料检验合格下推采购入库单预览。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            derive_quality_inspection_capabilities,
        )

        inspection = await IncomingInspection.get_or_none(
            tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
        )
        if not inspection:
            raise NotFoundError(f"来料检验单不存在: {inspection_id}")

        ctx = await self._iqc_push_inbound_context(tenant_id, inspection_id)
        caps = derive_quality_inspection_capabilities(inspection, **ctx)
        push_cap = caps.push_inbound
        qualified = float(inspection.qualified_quantity or 0)
        pushed = float(ctx["pushed_inbound_quantity"])
        max_push = max(0.0, qualified - pushed)
        preview_items = []
        if max_push > 0 and push_cap.allowed:
            preview_items.append(
                {
                    "item_id": int(inspection.id),
                    "material_id": inspection.material_id,
                    "material_code": inspection.material_code,
                    "material_name": inspection.material_name,
                    "material_spec": getattr(inspection, "material_spec", None),
                    "unit": inspection.material_unit,
                    "quantity": qualified,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                }
            )

        has_blocking = not push_cap.allowed or not preview_items
        blocking_reason = push_cap.reason if not push_cap.allowed else (
            "incoming_inspection.push_inbound.not_allowed" if not preview_items else None
        )
        return {
            "target_type": "purchase_receipt",
            "order_id": inspection.id,
            "order_code": inspection.inspection_code,
            "summary": (
                f"将从来料检验单 {inspection.inspection_code} 生成采购入库单（可下推 {max_push}/{qualified}）"
                if not has_blocking
                else "当前来料检验单不可下推采购入库单"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": blocking_reason,
            "tip": "确认后将按可下推合格数量生成待入库的采购入库单；删除未确认入库单后，可下推数量自动回退。",
        }

    async def push_to_purchase_receipt(
        self,
        tenant_id: int,
        inspection_id: int,
        created_by: int,
        *,
        quantity: Optional[float] = None,
        warehouse_id: Optional[int] = None,
    ) -> dict:
        """采购订单来源的来料检验合格 → 按可下推数量生成采购入库单。"""
        from decimal import Decimal
        from apps.kuaizhizao.models.purchase_order import (
            PurchaseOrder,
            PurchaseOrderItem,
            effective_po_item_outstanding,
        )
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )
        from apps.kuaizhizao.services.warehouse_service import (
            PurchaseReceiptService,
            occupied_purchase_receipt_qty_by_po_item_ids,
            sync_purchase_order_receipt_quantities,
            _resolve_warehouse_name_by_id,
        )
        from apps.kuaizhizao.schemas.warehouse import (
            PurchaseReceiptCreate,
            PurchaseReceiptItemCreate,
        )
        from apps.kuaizhizao.utils.warehouse_resolver import resolve_inbound_warehouse_for_purchase_push
        from apps.kuaizhizao.services.purchase_service import PurchaseService

        inspection = await IncomingInspection.get_or_none(
            tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
        )
        if not inspection:
            raise NotFoundError(f"来料检验单不存在: {inspection_id}")

        ctx = await self._iqc_push_inbound_context(tenant_id, inspection_id)
        assert_quality_inspection_capability(
            inspection,
            "push_inbound",
            **ctx,
        )

        source_type = str(getattr(inspection, "source_type", "") or "").strip()
        purchase_order_id = getattr(inspection, "purchase_order_id", None)
        if source_type != "purchase_order" or not purchase_order_id:
            raise BusinessLogicError("仅采购订单来源的来料检验可下推采购入库单")

        qualified = float(inspection.qualified_quantity or 0)
        pushed = float(ctx["pushed_inbound_quantity"])
        max_push = max(0.0, qualified - pushed)
        if max_push <= 0:
            raise BusinessLogicError("合格数量已全部下推采购入库，无可下推数量")

        if quantity is None:
            push_qty = max_push
        else:
            push_qty = float(quantity)
        if push_qty <= 0:
            raise BusinessLogicError("下推入库数量必须大于 0")
        if push_qty > max_push:
            raise BusinessLogicError(f"下推入库数量不能超过可下推数量 {max_push}")

        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=int(purchase_order_id), deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {purchase_order_id}")

        await sync_purchase_order_receipt_quantities(tenant_id, int(purchase_order_id))
        po_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id=int(purchase_order_id),
            material_id=int(inspection.material_id),
        ).order_by("id").all()
        if not po_items:
            raise BusinessLogicError("采购订单中未找到与来料检验匹配的物料明细")

        occupied_by_item = await occupied_purchase_receipt_qty_by_po_item_ids(
            tenant_id, [int(purchase_order_id)]
        )
        remaining_needed = Decimal(str(push_qty))
        allocations: List[tuple[PurchaseOrderItem, Decimal]] = []
        for item in po_items:
            outstanding = Decimal(str(effective_po_item_outstanding(item)))
            occupied = Decimal(str(occupied_by_item.get(int(item.id), 0)))
            available = outstanding - occupied
            if available <= 0:
                continue
            take = available if available <= remaining_needed else remaining_needed
            allocations.append((item, take))
            remaining_needed -= take
            if remaining_needed <= 0:
                break
        if remaining_needed > 0:
            raise BusinessLogicError("采购订单可入余量不足，无法从来料检验下推采购入库")

        purchase_service = PurchaseService()
        explicit_wh = int(warehouse_id) if warehouse_id else None
        line_wh_id, line_wh_name = await resolve_inbound_warehouse_for_purchase_push(
            tenant_id,
            material_id=int(inspection.material_id),
            explicit_warehouse_id=explicit_wh,
        )
        from apps.kuaizhizao.utils.document_amount_write import line_total_qty_unit_price

        receipt_items: List[PurchaseReceiptItemCreate] = []
        for item, qty in allocations:
            try:
                unit_price = float(item.unit_price or 0)
            except (TypeError, ValueError):
                raise BusinessLogicError(
                    f"物料 {item.material_code or item.material_name or item.id} 的单价无效，无法下推采购入库"
                )
            snapshot = await purchase_service._resolve_po_item_receipt_snapshot(tenant_id, item)
            qty_f = float(qty)
            receipt_items.append(
                PurchaseReceiptItemCreate(
                    purchase_order_item_id=int(item.id),
                    material_id=item.material_id,
                    material_code=snapshot["material_code"],
                    material_name=snapshot["material_name"],
                    material_unit=snapshot["material_unit"],
                    material_spec=getattr(inspection, "material_spec", None),
                    receipt_quantity=qty_f,
                    unit_price=unit_price,
                    tax_rate=float(getattr(item, "tax_rate", 0) or 0),
                    total_amount=line_total_qty_unit_price(qty_f, unit_price),
                    qualified_quantity=qty_f,
                    unqualified_quantity=0,
                    warehouse_id=line_wh_id,
                    warehouse_name=line_wh_name,
                    quality_status="合格",
                )
            )

        supplier_id = inspection.supplier_id or order.supplier_id
        supplier_name = str(inspection.supplier_name or order.supplier_name or "").strip()
        if not supplier_id or not supplier_name:
            raise BusinessLogicError("来料检验单缺少供应商信息，无法下推采购入库单")

        created = await PurchaseReceiptService().create_purchase_receipt(
            tenant_id=tenant_id,
            receipt_data=PurchaseReceiptCreate(
                purchase_order_id=int(order.id),
                purchase_order_code=order.order_code,
                supplier_id=int(supplier_id),
                supplier_name=supplier_name,
                warehouse_id=line_wh_id,
                warehouse_name=line_wh_name or await _resolve_warehouse_name_by_id(
                    tenant_id, line_wh_id
                ),
                status="草稿",
                review_status="待审核",
                notes=f"由来料检验单 {inspection.inspection_code} 合格下推生成",
                items=receipt_items,
            ),
            created_by=created_by,
        )

        try:
            from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
            from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

            await DocumentRelationNewService().create_relation(
                tenant_id=tenant_id,
                relation_data=DocumentRelationCreate(
                    source_type="incoming_inspection",
                    source_id=inspection_id,
                    source_code=inspection.inspection_code,
                    source_name=None,
                    target_type="purchase_receipt",
                    target_id=created.id,
                    target_code=created.receipt_code,
                    target_name=None,
                    relation_type="source",
                    relation_mode="push",
                    relation_desc="来料检验合格下推采购入库单",
                ),
                created_by=created_by,
            )
        except Exception as rel_e:
            logger.warning(f"建立来料检验->采购入库单关联失败: {rel_e}")

        if not inspection.purchase_receipt_id:
            await IncomingInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                purchase_receipt_id=created.id,
                purchase_receipt_code=created.receipt_code,
            )

        return {
            "receipt_id": created.id,
            "receipt_code": created.receipt_code,
            "order_id": order.id,
            "order_code": order.order_code,
        }

    async def approve_inspection(
        self,
        tenant_id: int,
        inspection_id: int,
        approved_by: int,
        rejection_reason: Optional[str] = None,
        *,
        is_auto_approve: bool = False,
    ) -> IncomingInspectionResponse:
        """审核检验单"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            inspection = await IncomingInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection:
                raise NotFoundError(f"来料检验单不存在: {inspection_id}")
            # auto_pass 完成回调与 conduct 补齐可能先后触发，已审则幂等返回
            if is_auto_approve and str(getattr(inspection, "status", "") or "").strip() == "已审核":
                return await self.get_incoming_inspection_by_id(tenant_id, inspection_id)
            assert_quality_inspection_capability(
                inspection,
                "reject" if rejection_reason else "approve",
            )
            await _assert_quality_inspection_pending_approval(
                tenant_id=tenant_id,
                stage_code="incoming_inspection",
                inspection_id=inspection_id,
                doc_label="来料检验",
                verb="驳回" if rejection_reason else "审核",
                is_auto_approve=is_auto_approve,
            )

            approver_name = await self.get_user_name(approved_by)

            review_status = "驳回" if rejection_reason else "通过"
            status = "已驳回" if rejection_reason else "已审核"

            await IncomingInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                reviewer_id=approved_by,
                reviewer_name=approver_name,
                review_time=resolve_business_datetime(),
                review_status=review_status,
                review_remarks=rejection_reason,
                status=status,
                updated_by=approved_by,
                updated_by_name=approver_name,
            )

            updated_inspection = await self.get_incoming_inspection_by_id(tenant_id, inspection_id)
            approved_ok = status == "已审核"

        if approved_ok:
            from apps.kuaizhizao.services.quality_automation_service import (
                QualityAutomationService,
            )

            await QualityAutomationService().maybe_auto_push_purchase_receipt_from_iqc(
                tenant_id, inspection_id, approved_by
            )
        return updated_inspection

    async def revoke_approval(
        self, tenant_id: int, inspection_id: int, user_id: int
    ) -> IncomingInspectionResponse:
        """撤销来料检验审核（已审核 → 已检验；须重新提交再审）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )

        async with in_transaction():
            inspection = await IncomingInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection:
                raise NotFoundError(f"来料检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(inspection, "revoke_approval")

            audit_required = await _is_quality_audit_required(tenant_id, "incoming_inspection")
            _ = resolve_revoke_to_draft_landing_phase(manual_audit_enabled=audit_required)
            updater_name = await self.get_user_name(user_id)

            await IncomingInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                status="已检验",
                review_status="",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                review_remarks=None,
                updated_by=user_id,
                updated_by_name=updater_name,
            )
            return await self.get_incoming_inspection_by_id(tenant_id, inspection_id)

    async def revoke_conduct(
        self, tenant_id: int, inspection_id: int, user_id: int
    ) -> IncomingInspectionResponse:
        """撤回来料检验（已检验/已驳回 → 待检验，清空检验结果）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )
        from apps.kuaizhizao.services.quality_inspection_lifecycle import (
            assert_revoke_conduct_no_downstream,
            build_quality_inspection_revoke_conduct_fields,
        )

        async with in_transaction():
            inspection = await IncomingInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection:
                raise NotFoundError(f"来料检验单不存在: {inspection_id}")
            pushed_return_qty = await self._pushed_purchase_return_quantity_for_inspection(
                tenant_id, inspection_id
            )
            pushed_inbound_qty = await self._pushed_inbound_quantity_for_inspection(
                tenant_id, inspection_id
            )
            assert_quality_inspection_capability(
                inspection,
                "revoke_conduct",
                supports_purchase_return=True,
                supports_push_inbound=True,
                pushed_purchase_return_quantity=pushed_return_qty,
                pushed_inbound_quantity=pushed_inbound_qty,
            )
            await assert_revoke_conduct_no_downstream(
                tenant_id,
                entity_type="incoming_inspection",
                source_id=inspection_id,
                pushed_purchase_return_quantity=pushed_return_qty,
            )
            updater_name = await self.get_user_name(user_id)
            await IncomingInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                **build_quality_inspection_revoke_conduct_fields(
                    entity_type="incoming_inspection",
                    updated_by=user_id,
                    updated_by_name=updater_name,
                    inspection=inspection,
                )
            )
            return await self.get_incoming_inspection_by_id(tenant_id, inspection_id)

    async def _ensure_missing_incoming_inspections_for_purchase_receipt(
        self,
        tenant_id: int,
        receipt: Any,
        receipt_items: List[Any],
        created_by: int,
        *,
        selected_item_ids: Optional[List[int]] = None,
        include_unset_iqc: bool = False,
        inspection_plan_id: Optional[int] = None,
    ) -> List[IncomingInspectionResponse]:
        """为采购入库单明细补齐缺失的来料检验单（已有则跳过，不拆单）。

        include_unset_iqc：已入库补检等场景允许为物料 IQC=none 的明细建单，须同时传 inspection_plan_id。
        """
        receipt_items = _filter_items_by_selected_item_ids(
            receipt_items,
            selected_item_ids,
            id_getter=lambda item: int(item.id),
        )
        purchase_receipt_id = int(receipt.id)
        initial_review_fields = await _quality_inspection_initial_review_fields(
            tenant_id, "incoming_inspection"
        )
        explicit_plan_id = int(inspection_plan_id) if inspection_plan_id else None
        inspections: List[IncomingInspectionResponse] = []
        for item in receipt_items:
            existing = await IncomingInspection.filter(
                tenant_id=tenant_id,
                purchase_receipt_id=purchase_receipt_id,
                material_id=item.material_id,
                deleted_at__isnull=True,
            ).first()
            if existing:
                continue

            eff, _, _ = await resolve_inspection_policy(
                tenant_id,
                "iqc",
                material_id=item.material_id,
            )
            if eff == "none":
                if not include_unset_iqc:
                    continue
                if not explicit_plan_id:
                    raise BusinessLogicError(
                        "所选入库单含未配置来料检验的物料，请临时选择检验方案后再创建"
                    )
                template = await _resolve_inspection_template_fields(
                    tenant_id,
                    item.material_id,
                    "iqc",
                    explicit_plan_id=explicit_plan_id,
                )
                if not template:
                    raise BusinessLogicError("所选检验方案无效或无可复制检验项，请另选方案")
            else:
                template = await _resolve_inspection_template_fields(
                    tenant_id,
                    item.material_id,
                    "iqc",
                )

            today = today_site_str()
            code = await self.generate_code(tenant_id, "INCOMING_INSPECTION_CODE", prefix=f"IQ{today}")

            create_kwargs: Dict[str, Any] = {
                "tenant_id": tenant_id,
                "inspection_code": code,
                "source_type": "purchase_receipt",
                "purchase_receipt_id": purchase_receipt_id,
                "purchase_receipt_code": receipt.receipt_code,
                "supplier_id": receipt.supplier_id,
                "supplier_name": receipt.supplier_name,
                "material_id": item.material_id,
                "material_code": item.material_code,
                "material_name": item.material_name,
                "material_spec": item.material_spec,
                "material_model": getattr(item, "material_model", None),
                "material_unit": item.material_unit,
                "inspection_quantity": item.receipt_quantity,
                "qualified_quantity": 0,
                "unqualified_quantity": 0,
                "inspection_result": "待检验",
                "quality_status": "待判定",
                "status": "待检验",
                "created_by": created_by,
                **template,
            }
            create_kwargs.update(initial_review_fields)
            await _ensure_inspection_material_spec_model(tenant_id, create_kwargs)
            if created_by:
                creator_name = await self.get_user_name(created_by)
                create_kwargs["created_by_name"] = creator_name
                create_kwargs["updated_by"] = created_by
                create_kwargs["updated_by_name"] = creator_name
            inspection = await IncomingInspection.create(**create_kwargs)
            inspections.append(IncomingInspectionResponse.model_validate(inspection))

            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                rel_svc = DocumentRelationNewService()
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="purchase_receipt",
                        source_id=purchase_receipt_id,
                        source_code=receipt.receipt_code,
                        source_name=None,
                        target_type="incoming_inspection",
                        target_id=inspection.id,
                        target_code=inspection.inspection_code,
                        target_name=None,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="从采购入库单创建来料检验单",
                    ),
                    created_by=created_by,
                )
            except Exception as rel_e:
                logger.warning("创建采购入库→来料检验 单据关联失败: %s", rel_e)

        return inspections

    async def ensure_iqc_for_purchase_receipt(
        self,
        tenant_id: int,
        purchase_receipt_id: int,
        created_by: int,
    ) -> EnsureIqcForPurchaseReceiptResponse:
        """
        确认入库前：按物料 IQC 策略自动补齐缺失检验单，并评估是否允许进入确认预览。
        """
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

        cfg = await get_quality_effective_config(tenant_id)
        gate_enabled = bool(cfg["gate"]["require_iqc_before_receipt_confirm"])
        iqc_can_create = bool(cfg["stage_enabled"]["iqc"] and cfg["module_enabled"]["incoming"])

        receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=purchase_receipt_id)
        if not receipt:
            raise NotFoundError(f"采购入库单不存在: {purchase_receipt_id}")

        receipt_items = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id=purchase_receipt_id,
        ).all()
        if not receipt_items:
            raise BusinessLogicError("采购入库单没有明细项")

        needs_qc_mids = await _collect_iqc_required_material_ids(tenant_id, receipt_items)
        requires_iqc = bool(needs_qc_mids)

        created: List[IncomingInspectionResponse] = []
        if requires_iqc and iqc_can_create and _purchase_receipt_allows_iqc_creation(receipt):
            async with in_transaction():
                created = await self._ensure_missing_incoming_inspections_for_purchase_receipt(
                    tenant_id=tenant_id,
                    receipt=receipt,
                    receipt_items=receipt_items,
                    created_by=created_by,
                )

        inspections = await IncomingInspection.filter(
            tenant_id=tenant_id,
            purchase_receipt_id=purchase_receipt_id,
            deleted_at__isnull=True,
        ).all()
        needs_qc_set = set(needs_qc_mids)
        passed_by_material: Dict[int, bool] = {}
        for inspection in inspections:
            if inspection.material_id and await iqc_inspection_passed_for_inbound(tenant_id, inspection):
                passed_by_material[int(inspection.material_id)] = True

        pending_inspections: List[IncomingInspectionResponse] = []
        for i in inspections:
            if not i.material_id or int(i.material_id) not in needs_qc_set:
                continue
            if await iqc_inspection_passed_for_inbound(tenant_id, i):
                continue
            pending_inspections.append(IncomingInspectionResponse.model_validate(i))

        all_iqc_passed = (not requires_iqc) or all(passed_by_material.get(mid) for mid in needs_qc_mids)
        # 门禁关闭：可确认入库（行上仍展示检验进度，便于对照）
        can_confirm_inbound = (not gate_enabled) or all_iqc_passed
        message: Optional[str] = None
        if gate_enabled and requires_iqc and not all_iqc_passed:
            if not inspections:
                message = "已启用「收货前必须来料检验」，请先创建并完成来料检验，检验合格后再确认入库"
            else:
                message = (
                    "已启用「收货前必须来料检验」，相关物料的来料检验须合格"
                    "（需审核时须审核通过）后才能确认入库"
                )

        # 同物料多张检验单时优先已执行/较新的，避免误挂未检草稿
        _conducted = frozenset({"已检验", "已审核"})
        inspection_by_material: Dict[int, IncomingInspection] = {}
        for inspection in sorted(
            inspections,
            key=lambda row: (
                0 if str(getattr(row, "status", "") or "").strip() in _conducted else 1,
                -(getattr(row, "updated_at", None).timestamp() if getattr(row, "updated_at", None) else 0),
                -int(getattr(row, "id", 0) or 0),
            ),
        ):
            mid = getattr(inspection, "material_id", None)
            if mid and int(mid) not in inspection_by_material:
                inspection_by_material[int(mid)] = inspection

        plan_label_cache: Dict[int, Optional[str]] = {}
        line_material_ids: List[int] = []
        for item in receipt_items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = getattr(item, "receipt_quantity", None) or getattr(item, "quantity", None) or 0
            try:
                if float(qty) <= 0:
                    continue
            except (TypeError, ValueError):
                continue
            line_material_ids.append(int(mid))
        iqc_policy_cache = await build_material_policy_cache(tenant_id, line_material_ids, "iqc")

        line_summaries: List[EnsureIqcForPurchaseReceiptLineSummary] = []
        for item in receipt_items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = getattr(item, "receipt_quantity", None) or getattr(item, "quantity", None) or 0
            try:
                qty_f = float(qty)
            except (TypeError, ValueError):
                qty_f = 0.0
            if qty_f <= 0:
                continue
            mid_int = int(mid)
            eff_mode = iqc_policy_cache.get(mid_int, ("none", None, ""))[0]
            iqc_required = eff_mode != "none"
            plan_label: Optional[str] = None
            if iqc_required:
                if mid_int not in plan_label_cache:
                    plan_label_cache[mid_int] = await resolve_iqc_plan_label_for_material(tenant_id, mid_int)
                plan_label = plan_label_cache[mid_int]

            linked = inspection_by_material.get(mid_int)
            passed = False
            if not iqc_required:
                passed = True
            elif linked:
                passed = await iqc_inspection_passed_for_inbound(tenant_id, linked)

            line_summaries.append(
                EnsureIqcForPurchaseReceiptLineSummary(
                    receipt_item_id=int(item.id),
                    material_id=mid_int,
                    material_code=str(getattr(item, "material_code", "") or ""),
                    material_name=str(getattr(item, "material_name", "") or ""),
                    receipt_quantity=qty_f,
                    iqc_required=iqc_required,
                    iqc_mode=eff_mode if iqc_required else "none",
                    plan_label=plan_label,
                    inspection_id=int(linked.id) if linked else None,
                    inspection_code=getattr(linked, "inspection_code", None) if linked else None,
                    inspection_status=getattr(linked, "status", None) if linked else None,
                    quality_status=getattr(linked, "quality_status", None) if linked else None,
                    review_status=getattr(linked, "review_status", None) if linked else None,
                    passed=passed,
                    # 行「可入库」：门禁关闭时可确认；门禁开启须检验合格
                    can_inbound=(not gate_enabled) or passed,
                )
            )

        return EnsureIqcForPurchaseReceiptResponse(
            can_confirm_inbound=can_confirm_inbound,
            requires_iqc=requires_iqc,
            gate_enabled=gate_enabled,
            iqc_stage_enabled=bool(cfg["stage_enabled"]["iqc"]),
            iqc_module_enabled=bool(cfg["module_enabled"]["incoming"]),
            created_count=len(created),
            created_inspections=created,
            pending_inspections=pending_inspections,
            line_summaries=line_summaries,
            message=message,
        )

    async def _ensure_missing_incoming_inspections_for_customer_material(
        self,
        tenant_id: int,
        registration: Any,
        registration_items: List[Any],
        created_by: int,
        *,
        selected_item_ids: Optional[List[int]] = None,
    ) -> List[IncomingInspectionResponse]:
        """为代工来料明细补齐缺失的来料检验单（已有则跳过）。"""
        registration_items = _filter_items_by_selected_item_ids(
            registration_items,
            selected_item_ids,
            id_getter=_customer_material_line_item_id,
        )
        from apps.master_data.models.material import Material

        registration_id = int(registration.id)
        mat_rows = await Material.filter(
            tenant_id=tenant_id,
            id__in=[it.material_id for it in registration_items if it.material_id],
            deleted_at__isnull=True,
        ).all()
        mat_by_id = {m.id: m for m in mat_rows}
        initial_review_fields = await _quality_inspection_initial_review_fields(
            tenant_id, "incoming_inspection"
        )
        inspections: List[IncomingInspectionResponse] = []

        for item in registration_items:
            if not item.material_id:
                continue
            existing = await IncomingInspection.filter(
                tenant_id=tenant_id,
                customer_material_registration_id=registration_id,
                material_id=item.material_id,
                deleted_at__isnull=True,
            ).first()
            if existing:
                continue

            eff, _, _ = await resolve_inspection_policy(
                tenant_id, "iqc", material_id=item.material_id
            )
            if eff == "none":
                continue

            mat = mat_by_id.get(item.material_id)
            template = await _resolve_inspection_template_fields(
                tenant_id, item.material_id, "iqc"
            )
            today = today_site_str()
            code = await self.generate_code(
                tenant_id, "INCOMING_INSPECTION_CODE", prefix=f"IQ{today}"
            )
            create_kwargs: Dict[str, Any] = {
                "tenant_id": tenant_id,
                "inspection_code": code,
                "source_type": "customer_material_inbound",
                "customer_material_registration_id": registration_id,
                "customer_material_registration_code": registration.registration_code,
                "customer_id": registration.customer_id,
                "customer_name": registration.customer_name,
                "material_id": item.material_id,
                "material_code": item.material_code,
                "material_name": item.material_name,
                "material_spec": getattr(mat, "specification", None) if mat else None,
                "material_unit": await _resolve_material_base_unit(
                    tenant_id, item.material_id
                ),
                "inspection_quantity": item.quantity,
                "qualified_quantity": 0,
                "unqualified_quantity": 0,
                "inspection_result": "待检验",
                "quality_status": "待判定",
                "status": "待检验",
                "created_by": created_by,
                **template,
            }
            create_kwargs.update(initial_review_fields)
            if created_by:
                creator_name = await self.get_user_name(created_by)
                create_kwargs["created_by_name"] = creator_name
                create_kwargs["updated_by"] = created_by
                create_kwargs["updated_by_name"] = creator_name
            inspection = await IncomingInspection.create(**create_kwargs)
            inspections.append(IncomingInspectionResponse.model_validate(inspection))

            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                rel_svc = DocumentRelationNewService()
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="customer_material_inbound",
                        source_id=registration_id,
                        source_code=registration.registration_code,
                        source_name=None,
                        target_type="incoming_inspection",
                        target_id=inspection.id,
                        target_code=inspection.inspection_code,
                        target_name=None,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="从代工来料单创建来料检验单",
                    ),
                    created_by=created_by,
                )
            except Exception as rel_e:
                logger.warning("创建代工来料→来料检验 单据关联失败: %s", rel_e)

        return inspections

    async def ensure_iqc_for_customer_material_registration(
        self,
        tenant_id: int,
        registration_id: int,
        created_by: int,
    ) -> EnsureIqcForCustomerMaterialRegistrationResponse:
        """确认代工来料入库前：按物料 IQC 策略自动补齐缺失检验单，并评估是否允许确认入库。"""
        from apps.kuaizhizao.models.customer_material_registration import CustomerMaterialRegistration
        from apps.kuaizhizao.services.customer_material_registration_service import (
            CustomerMaterialRegistrationService,
        )

        cfg = await get_quality_effective_config(tenant_id)
        gate_enabled = bool(cfg["gate"]["require_iqc_before_customer_material_confirm"])
        iqc_can_create = bool(cfg["stage_enabled"]["iqc"] and cfg["module_enabled"]["incoming"])

        registration = await CustomerMaterialRegistration.get_or_none(
            tenant_id=tenant_id, id=registration_id, deleted_at__isnull=True
        )
        if not registration:
            raise NotFoundError(f"代工来料单不存在: {registration_id}")

        registration_items = await CustomerMaterialRegistrationService()._effective_items(registration)
        if not registration_items:
            raise BusinessLogicError("代工来料单没有明细项")

        needs_qc_mids = await _collect_iqc_required_material_ids(tenant_id, registration_items)
        requires_iqc = bool(needs_qc_mids)

        created: List[IncomingInspectionResponse] = []
        if requires_iqc and iqc_can_create and _customer_material_allows_iqc_creation(registration):
            async with in_transaction():
                created = await self._ensure_missing_incoming_inspections_for_customer_material(
                    tenant_id=tenant_id,
                    registration=registration,
                    registration_items=registration_items,
                    created_by=created_by,
                )

        inspections = await IncomingInspection.filter(
            tenant_id=tenant_id,
            customer_material_registration_id=registration_id,
            deleted_at__isnull=True,
        ).all()
        needs_qc_set = set(needs_qc_mids)
        passed_by_material: Dict[int, bool] = {}
        for inspection in inspections:
            if inspection.material_id and await iqc_inspection_passed_for_inbound(tenant_id, inspection):
                passed_by_material[int(inspection.material_id)] = True

        pending_inspections: List[IncomingInspectionResponse] = []
        for i in inspections:
            if not i.material_id or int(i.material_id) not in needs_qc_set:
                continue
            if await iqc_inspection_passed_for_inbound(tenant_id, i):
                continue
            pending_inspections.append(IncomingInspectionResponse.model_validate(i))

        all_iqc_passed = (not requires_iqc) or all(passed_by_material.get(mid) for mid in needs_qc_mids)
        can_confirm_inbound = (not gate_enabled) or all_iqc_passed
        message: Optional[str] = None
        if gate_enabled and requires_iqc and not all_iqc_passed:
            if not inspections:
                message = "已启用「代工来料入库前必须来料检验」，请先创建并完成来料检验，检验合格后再确认入库"
            else:
                message = (
                    "已启用「代工来料入库前必须来料检验」，相关物料的来料检验须合格"
                    "（需审核时须审核通过）后才能确认入库"
                )

        inspection_by_material: Dict[int, IncomingInspection] = {}
        for inspection in inspections:
            mid = getattr(inspection, "material_id", None)
            if mid and int(mid) not in inspection_by_material:
                inspection_by_material[int(mid)] = inspection

        plan_label_cache: Dict[int, Optional[str]] = {}
        line_material_ids: List[int] = []
        for item in registration_items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = getattr(item, "quantity", None) or getattr(item, "receipt_quantity", None) or 0
            try:
                if float(qty) <= 0:
                    continue
            except (TypeError, ValueError):
                continue
            line_material_ids.append(int(mid))
        iqc_policy_cache = await build_material_policy_cache(tenant_id, line_material_ids, "iqc")

        line_summaries: List[EnsureIqcForPurchaseReceiptLineSummary] = []
        for item in registration_items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = getattr(item, "quantity", None) or getattr(item, "receipt_quantity", None) or 0
            try:
                qty_f = float(qty)
            except (TypeError, ValueError):
                qty_f = 0.0
            if qty_f <= 0:
                continue
            mid_int = int(mid)
            eff_mode = iqc_policy_cache.get(mid_int, ("none", None, ""))[0]
            iqc_required = eff_mode != "none"
            plan_label: Optional[str] = None
            if iqc_required:
                if mid_int not in plan_label_cache:
                    plan_label_cache[mid_int] = await resolve_iqc_plan_label_for_material(tenant_id, mid_int)
                plan_label = plan_label_cache[mid_int]

            linked = inspection_by_material.get(mid_int)
            passed = False
            if not iqc_required:
                passed = True
            elif linked:
                passed = await iqc_inspection_passed_for_inbound(tenant_id, linked)

            item_id = getattr(item, "id", None) or mid_int
            line_summaries.append(
                EnsureIqcForPurchaseReceiptLineSummary(
                    receipt_item_id=int(item_id),
                    material_id=mid_int,
                    material_code=str(getattr(item, "material_code", "") or ""),
                    material_name=str(getattr(item, "material_name", "") or ""),
                    receipt_quantity=qty_f,
                    iqc_required=iqc_required,
                    iqc_mode=eff_mode if iqc_required else "none",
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

        return EnsureIqcForCustomerMaterialRegistrationResponse(
            can_confirm_inbound=can_confirm_inbound,
            requires_iqc=requires_iqc,
            gate_enabled=gate_enabled,
            iqc_stage_enabled=bool(cfg["stage_enabled"]["iqc"]),
            iqc_module_enabled=bool(cfg["module_enabled"]["incoming"]),
            registration_code=getattr(registration, "registration_code", None),
            created_count=len(created),
            created_inspections=created,
            pending_inspections=pending_inspections,
            line_summaries=line_summaries,
            message=message,
        )

    async def _resolve_iqc_policy_eff(
        self,
        tenant_id: int,
        material_id: int,
        cache: Dict[int, str],
    ) -> str:
        mid = int(material_id)
        if mid not in cache:
            batch = await build_material_policy_cache(tenant_id, [mid], "iqc")
            cache[mid] = batch.get(mid, ("none", None, ""))[0]
        return cache[mid]

    def _derive_iqc_pull_capability(
        self,
        *,
        source_allowed: bool,
        preview_items: List[Dict[str, Any]],
        not_allowed_reason: str = "incoming_inspection.pull_from_purchase_receipt.not_allowed",
        no_lines_reason: str = "incoming_inspection.pull_from_purchase_receipt.no_lines",
        already_pulled_reason: str = "incoming_inspection.pull_from_purchase_receipt.already_pulled",
    ) -> tuple[bool, Optional[str]]:
        if not source_allowed:
            return False, not_allowed_reason
        if not preview_items:
            return False, no_lines_reason
        pushable = any(float(row.get("max_push_quantity") or 0) > 0 for row in preview_items)
        if not pushable:
            return False, already_pulled_reason
        return True, None

    async def _build_pull_preview_items_for_purchase_receipt(
        self,
        tenant_id: int,
        receipt: Any,
        receipt_items: List[Any],
        *,
        existing_by_material: Optional[Dict[int, Any]] = None,
        policy_cache: Optional[Dict[int, str]] = None,
        include_unset_iqc: bool = False,
    ) -> List[Dict[str, Any]]:
        purchase_receipt_id = int(receipt.id)
        if existing_by_material is None:
            material_ids = [int(i.material_id) for i in receipt_items if i.material_id]
            existing_rows = await IncomingInspection.filter(
                tenant_id=tenant_id,
                purchase_receipt_id=purchase_receipt_id,
                material_id__in=material_ids,
                deleted_at__isnull=True,
            ).all()
            existing_by_material = {
                int(row.material_id): row for row in existing_rows if row.material_id is not None
            }

        cache: Dict[int, str] = policy_cache if policy_cache is not None else {}
        preview_items: List[Dict[str, Any]] = []
        for item in receipt_items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = float(getattr(item, "receipt_quantity", 0) or 0)
            if qty <= 0:
                continue
            eff = await self._resolve_iqc_policy_eff(tenant_id, int(mid), cache)
            if eff == "none" and not include_unset_iqc:
                continue
            existing = existing_by_material.get(int(mid))
            pushed = float(existing.inspection_quantity or 0) if existing else 0.0
            max_push = qty if not existing else 0.0
            preview_items.append(
                {
                    "item_id": int(item.id),
                    "material_id": int(mid),
                    "material_code": str(getattr(item, "material_code", "") or ""),
                    "material_name": str(getattr(item, "material_name", "") or ""),
                    "quantity": qty,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                    "iqc_mode": eff,
                    "needs_temporary_plan": eff == "none",
                }
            )
        return preview_items

    async def _build_pull_preview_items_for_customer_material(
        self,
        tenant_id: int,
        registration: Any,
        registration_items: List[Any],
        *,
        existing_by_material: Optional[Dict[int, Any]] = None,
        policy_cache: Optional[Dict[int, str]] = None,
    ) -> List[Dict[str, Any]]:
        registration_id = int(registration.id)
        if existing_by_material is None:
            material_ids = [int(i.material_id) for i in registration_items if i.material_id]
            existing_rows = await IncomingInspection.filter(
                tenant_id=tenant_id,
                customer_material_registration_id=registration_id,
                material_id__in=material_ids,
                deleted_at__isnull=True,
            ).all()
            existing_by_material = {
                int(row.material_id): row for row in existing_rows if row.material_id is not None
            }

        cache: Dict[int, str] = policy_cache if policy_cache is not None else {}
        preview_items: List[Dict[str, Any]] = []
        for item in registration_items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = float(getattr(item, "quantity", 0) or 0)
            if qty <= 0:
                continue
            if await self._resolve_iqc_policy_eff(tenant_id, int(mid), cache) == "none":
                continue
            existing = existing_by_material.get(int(mid))
            pushed = float(existing.inspection_quantity or 0) if existing else 0.0
            max_push = qty if not existing else 0.0
            line_id = getattr(item, "id", None) or getattr(item, "line_id", None) or mid
            preview_items.append(
                {
                    "item_id": int(line_id),
                    "material_id": int(mid),
                    "material_code": str(getattr(item, "material_code", "") or ""),
                    "material_name": str(getattr(item, "material_name", "") or ""),
                    "quantity": qty,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                }
            )
        return preview_items

    async def preview_pull_from_purchase_receipt(
        self,
        tenant_id: int,
        purchase_receipt_id: int,
    ) -> Dict[str, Any]:
        """从采购入库单加载创建来料检验单预览（不实际创建）。"""
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            raise BusinessLogicError("当前组织未开启来料检验，禁止从采购入库单加载来料检验")

        receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=purchase_receipt_id)
        if not receipt:
            raise NotFoundError(f"采购入库单不存在: {purchase_receipt_id}")

        receipt_items = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id=purchase_receipt_id,
        ).all()
        source_allowed = _purchase_receipt_allows_iqc_creation(receipt) and bool(receipt_items)
        preview_items = await self._build_pull_preview_items_for_purchase_receipt(
            tenant_id, receipt, receipt_items
        )
        allowed, reason = self._derive_iqc_pull_capability(
            source_allowed=source_allowed,
            preview_items=preview_items,
        )
        pushable_count = sum(
            1 for row in preview_items if float(row.get("max_push_quantity") or 0) > 0
        )
        return {
            "target_type": "incoming_inspection",
            "source_id": purchase_receipt_id,
            "source_code": receipt.receipt_code,
            "summary": (
                f"将从采购入库单 {receipt.receipt_code} 创建来料检验（{pushable_count}/{len(preview_items)} 条可加载）"
                if preview_items and allowed
                else f"采购入库单 {receipt.receipt_code} 当前不可加载来料检验"
            ),
            "items": preview_items,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "确认后将按可加载明细创建来料检验单；删除来料检验单后，可加载数量自动回退。",
        }

    async def preview_pull_from_customer_material_registration(
        self,
        tenant_id: int,
        registration_id: int,
    ) -> Dict[str, Any]:
        """从代工来料单加载创建来料检验单预览（不实际创建）。"""
        from apps.kuaizhizao.models.customer_material_registration import CustomerMaterialRegistration
        from apps.kuaizhizao.services.customer_material_registration_service import (
            CustomerMaterialRegistrationService,
        )

        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            raise BusinessLogicError("当前组织未开启来料检验，禁止从代工来料单加载来料检验")

        registration = await CustomerMaterialRegistration.get_or_none(
            tenant_id=tenant_id, id=registration_id, deleted_at__isnull=True
        )
        if not registration:
            raise NotFoundError(f"代工来料单不存在: {registration_id}")

        lines = await CustomerMaterialRegistrationService()._effective_items(registration)
        source_allowed = _customer_material_allows_iqc_creation(registration) and bool(lines)
        preview_items = await self._build_pull_preview_items_for_customer_material(
            tenant_id, registration, lines
        )
        allowed, reason = self._derive_iqc_pull_capability(
            source_allowed=source_allowed,
            preview_items=preview_items,
            not_allowed_reason="incoming_inspection.pull_from_customer_material_registration.not_allowed",
            no_lines_reason="incoming_inspection.pull_from_customer_material_registration.no_lines",
            already_pulled_reason="incoming_inspection.pull_from_customer_material_registration.already_pulled",
        )
        pushable_count = sum(
            1 for row in preview_items if float(row.get("max_push_quantity") or 0) > 0
        )
        reg_code = getattr(registration, "registration_code", None) or registration_id
        return {
            "target_type": "incoming_inspection",
            "source_id": registration_id,
            "source_code": reg_code,
            "summary": (
                f"将从代工来料单 {reg_code} 创建来料检验（{pushable_count}/{len(preview_items)} 条可加载）"
                if preview_items and allowed
                else f"代工来料单 {reg_code} 当前不可加载来料检验"
            ),
            "items": preview_items,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "确认后将按可加载明细创建来料检验单；删除来料检验单后，可加载数量自动回退。",
        }

    async def list_purchase_receipt_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        receipt_code: Optional[str] = None,
        status: Optional[str] = None,
        include_unset_iqc: bool = False,
    ) -> Dict[str, Any]:
        """来料检验加载：采购入库单候选列表（含 capabilities）。

        status 可收窄为单一状态（须落在可创建 IQC 的状态集合内），用于「已入库补检」等入口。
        include_unset_iqc：已入库补检时纳入物料 IQC=none 的明细（创建时须临时选方案）。
        """
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            return {"data": [], "total": 0, "success": True}

        status_filter = str(status or "").strip()
        if status_filter:
            if status_filter not in _PURCHASE_RECEIPT_IQC_ELIGIBLE_STATUSES:
                raise BusinessLogicError(
                    f"采购入库单状态不可用于来料检验取单: {status_filter}"
                )
            status_values = [status_filter]
        else:
            status_values = list(_PURCHASE_RECEIPT_IQC_ELIGIBLE_STATUSES)

        query = PurchaseReceipt.filter(
            tenant_id=tenant_id,
            status__in=status_values,
        )
        kw = str(keyword or "").strip()
        rc = str(receipt_code or "").strip()
        if rc:
            query = query.filter(receipt_code__icontains=rc)
        elif kw:
            query = query.filter(
                Q(receipt_code__icontains=kw) | Q(supplier_name__icontains=kw)
            )
        total = await query.count()
        receipts = await query.offset(skip).limit(limit).order_by("-created_at")
        receipt_ids = [int(r.id) for r in receipts]
        if not receipt_ids:
            return {"data": [], "total": total, "success": True}

        all_items = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id__in=receipt_ids,
        ).all()
        items_by_receipt: Dict[int, List[Any]] = {}
        for item in all_items:
            items_by_receipt.setdefault(int(item.receipt_id), []).append(item)

        inspections = await IncomingInspection.filter(
            tenant_id=tenant_id,
            purchase_receipt_id__in=receipt_ids,
            deleted_at__isnull=True,
        ).all()

        policy_cache: Dict[int, str] = {}
        rows: List[Dict[str, Any]] = []
        for receipt in receipts:
            rid = int(receipt.id)
            receipt_items = items_by_receipt.get(rid, [])
            existing_by_material: Dict[int, Any] = {}
            for insp in inspections:
                if insp.purchase_receipt_id == rid and insp.material_id:
                    existing_by_material[int(insp.material_id)] = insp
            preview_items = await self._build_pull_preview_items_for_purchase_receipt(
                tenant_id,
                receipt,
                receipt_items,
                existing_by_material=existing_by_material,
                policy_cache=policy_cache,
                include_unset_iqc=include_unset_iqc,
            )
            allowed, reason = self._derive_iqc_pull_capability(
                source_allowed=_purchase_receipt_allows_iqc_creation(receipt) and bool(receipt_items),
                preview_items=preview_items,
            )
            pull_summary = _summarize_pull_preview_items(preview_items)
            label = f"{receipt.receipt_code or rid}"
            if getattr(receipt, "supplier_name", None):
                label = f"{label} - {receipt.supplier_name}"
            rows.append(
                {
                    "id": rid,
                    "code": label,
                    "receipt_code": receipt.receipt_code,
                    "purchase_order_code": getattr(receipt, "purchase_order_code", None),
                    "supplier_name": receipt.supplier_name,
                    "status": getattr(receipt, "status", None),
                    "updated_at": getattr(receipt, "updated_at", None),
                    **pull_summary,
                    "capabilities": {
                        "pull_incoming_inspection": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def list_customer_material_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        registration_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        """来料检验加载：代工来料单候选列表（含 capabilities）。"""
        from apps.kuaizhizao.models.customer_material_registration import CustomerMaterialRegistration
        from apps.kuaizhizao.services.customer_material_registration_service import (
            CustomerMaterialRegistrationService,
        )

        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            return {"data": [], "total": 0, "success": True}

        query = CustomerMaterialRegistration.filter(
            tenant_id=tenant_id,
            status__in=list(_CUSTOMER_MATERIAL_IQC_ELIGIBLE_STATUSES),
            deleted_at__isnull=True,
        )
        kw = str(keyword or "").strip()
        reg_code = str(registration_code or "").strip()
        if reg_code:
            query = query.filter(registration_code__icontains=reg_code)
        elif kw:
            query = query.filter(
                Q(registration_code__icontains=kw) | Q(customer_name__icontains=kw)
            )
        total = await query.count()
        registrations = await query.offset(skip).limit(limit).order_by("-created_at")
        if not registrations:
            return {"data": [], "total": total, "success": True}

        reg_svc = CustomerMaterialRegistrationService()
        policy_cache: Dict[int, str] = {}
        reg_lines: Dict[int, List[Any]] = {}
        all_material_ids: set[int] = set()
        for registration in registrations:
            rid = int(registration.id)
            lines = await reg_svc._effective_items(registration)
            reg_lines[rid] = lines
            for item in lines:
                if item.material_id:
                    all_material_ids.add(int(item.material_id))
        material_snaps = await reg_svc._material_snapshot_map(tenant_id, list(all_material_ids))
        customer_name_map = await _resolve_customer_material_pull_customer_name_map(
            tenant_id, registrations
        )

        rows: List[Dict[str, Any]] = []
        for registration in registrations:
            rid = int(registration.id)
            lines = reg_lines.get(rid, [])
            material_ids = [int(i.material_id) for i in lines if i.material_id]
            existing_rows = await IncomingInspection.filter(
                tenant_id=tenant_id,
                customer_material_registration_id=rid,
                material_id__in=material_ids,
                deleted_at__isnull=True,
            ).all()
            existing_by_material = {
                int(row.material_id): row for row in existing_rows if row.material_id is not None
            }
            preview_items = await self._build_pull_preview_items_for_customer_material(
                tenant_id,
                registration,
                lines,
                existing_by_material=existing_by_material,
                policy_cache=policy_cache,
            )
            enriched_preview = _apply_material_snapshots_to_preview_items(
                preview_items, material_snaps
            )
            allowed, reason = self._derive_iqc_pull_capability(
                source_allowed=_customer_material_allows_iqc_creation(registration) and bool(lines),
                preview_items=enriched_preview,
                not_allowed_reason="incoming_inspection.pull_from_customer_material_registration.not_allowed",
                no_lines_reason="incoming_inspection.pull_from_customer_material_registration.no_lines",
                already_pulled_reason="incoming_inspection.pull_from_customer_material_registration.already_pulled",
            )
            pull_summary = _summarize_pull_preview_items(enriched_preview)
            reg_code = getattr(registration, "registration_code", None) or rid
            customer_name = str(getattr(registration, "customer_name", "") or "").strip()
            if not customer_name and registration.customer_id:
                customer_name = customer_name_map.get(int(registration.customer_id), "")
            label = f"{reg_code}"
            if customer_name:
                label = f"{label} - {customer_name}"
            total_qty = float(getattr(registration, "total_quantity", 0) or 0)
            if total_qty <= 0:
                total_qty = sum(float(getattr(i, "quantity", 0) or 0) for i in lines)
            rows.append(
                {
                    "id": rid,
                    "code": label,
                    "registration_code": reg_code,
                    "customer_name": customer_name or None,
                    "status": getattr(registration, "status", None),
                    "sales_order_code": getattr(registration, "sales_order_code", None),
                    "work_order_code": getattr(registration, "work_order_code", None),
                    "registration_date": getattr(registration, "registration_date", None),
                    "total_quantity": total_qty if total_qty > 0 else None,
                    "updated_at": getattr(registration, "updated_at", None),
                    **pull_summary,
                    "capabilities": {
                        "pull_incoming_inspection": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def list_purchase_order_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        order_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        """来料检验加载：采购订单候选列表（含剩余可检 capabilities）。"""
        from apps.kuaizhizao.constants import ORDER_PUSHABLE_STATUSES
        from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
        from apps.kuaizhizao.services.document_action_policy.purchase_order import (
            derive_purchase_order_capabilities,
        )

        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            return {"data": [], "total": 0, "success": True}

        query = PurchaseOrder.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            status__in=list(ORDER_PUSHABLE_STATUSES),
        )
        kw = str(keyword or "").strip()
        oc = str(order_code or "").strip()
        if oc:
            query = query.filter(order_code__icontains=oc)
        elif kw:
            query = query.filter(
                Q(order_code__icontains=kw) | Q(supplier_name__icontains=kw)
            )
        total = await query.count()
        orders = await query.offset(skip).limit(limit).order_by("-created_at")
        order_ids = [int(o.id) for o in orders]
        if not order_ids:
            return {"data": [], "total": total, "success": True}

        all_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id__in=order_ids,
        ).all()
        items_by_order: Dict[int, List[Any]] = {}
        for item in all_items:
            items_by_order.setdefault(int(item.order_id), []).append(item)

        rows: List[Dict[str, Any]] = []
        for order in orders:
            oid = int(order.id)
            order_items = items_by_order.get(oid, [])
            push_cap = derive_purchase_order_capabilities(
                order,
                has_items=bool(order_items),
            ).push_incoming_inspection
            preview_items = await self._build_po_incoming_inspection_push_preview_items(
                tenant_id, oid, order_items
            )
            allowed, reason = self._derive_iqc_pull_capability(
                source_allowed=bool(push_cap.allowed),
                preview_items=preview_items,
                not_allowed_reason=(
                    push_cap.reason or "incoming_inspection.pull_from_purchase_order.not_allowed"
                ),
                no_lines_reason="incoming_inspection.pull_from_purchase_order.no_lines",
                already_pulled_reason="incoming_inspection.pull_from_purchase_order.already_pulled",
            )
            pull_summary = _summarize_pull_preview_items(preview_items)
            label = f"{order.order_code or oid}"
            if getattr(order, "supplier_name", None):
                label = f"{label} - {order.supplier_name}"
            rows.append(
                {
                    "id": oid,
                    "code": label,
                    "order_code": order.order_code,
                    "purchase_order_code": order.order_code,
                    "supplier_name": order.supplier_name,
                    "status": getattr(order, "status", None),
                    "updated_at": getattr(order, "updated_at", None),
                    **pull_summary,
                    "capabilities": {
                        "pull_incoming_inspection": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def create_inspection_from_purchase_receipt(
        self,
        tenant_id: int,
        purchase_receipt_id: int,
        created_by: int,
        *,
        selected_item_ids: Optional[List[int]] = None,
        include_unset_iqc: bool = False,
        inspection_plan_id: Optional[int] = None,
    ) -> List[IncomingInspectionResponse]:
        """
        从采购入库单创建来料检验单
        
        为采购入库单的每个明细项创建一个来料检验单

        include_unset_iqc + inspection_plan_id：已入库补检，允许未配置 IQC 的物料临时用所选方案建单。
        """
        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            raise BusinessLogicError("当前组织未开启来料检验，禁止从采购入库单下推来料检验")
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
        from apps.kuaizhizao.utils.stock_posting import reuse_or_begin_transaction

        # reuse_or_begin：与 generate_code / create_relation 同事务复用，禁止 Nested 死锁
        async with reuse_or_begin_transaction():
            receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=purchase_receipt_id)
            if not receipt:
                raise NotFoundError(f"采购入库单不存在: {purchase_receipt_id}")

            if not _purchase_receipt_allows_iqc_creation(receipt):
                raise BusinessLogicError("只有待入库、已入库或草稿状态的采购入库单才能创建来料检验单")

            receipt_items = await PurchaseReceiptItem.filter(
                tenant_id=tenant_id,
                receipt_id=purchase_receipt_id
            ).all()

            if not receipt_items:
                raise BusinessLogicError("采购入库单没有明细项")

            inspections = await self._ensure_missing_incoming_inspections_for_purchase_receipt(
                tenant_id=tenant_id,
                receipt=receipt,
                receipt_items=receipt_items,
                created_by=created_by,
                selected_item_ids=selected_item_ids,
                include_unset_iqc=include_unset_iqc,
                inspection_plan_id=inspection_plan_id,
            )

            if not inspections:
                raise BusinessLogicError(
                    "未生成任何来料检验单：各明细可能已有检验单，或物料质检模式为无质检（与组织 IQC 总开关、业务参数「来料检验」共同生效）"
                )

            return inspections

    async def _po_iqc_receipt_ids(self, tenant_id: int, purchase_order_id: int) -> List[int]:
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

        return list(
            await PurchaseReceipt.filter(
                tenant_id=tenant_id,
                purchase_order_id=purchase_order_id,
                deleted_at__isnull=True,
            ).values_list("id", flat=True)
        )

    async def _po_material_iqc_pushed_qty_map(
        self,
        tenant_id: int,
        purchase_order_id: int,
        material_ids: List[int],
        receipt_ids: Optional[List[int]] = None,
    ) -> Dict[int, float]:
        """采购订单（及由其入库单）下各物料已下推来料检验数量合计。"""
        mids = [int(m) for m in material_ids if m]
        if not mids:
            return {}
        if receipt_ids is None:
            receipt_ids = await self._po_iqc_receipt_ids(tenant_id, purchase_order_id)
        cond = Q(purchase_order_id=purchase_order_id)
        if receipt_ids:
            cond = cond | Q(purchase_receipt_id__in=list(receipt_ids))
        rows = await IncomingInspection.filter(
            tenant_id=tenant_id,
            material_id__in=mids,
            deleted_at__isnull=True,
        ).filter(cond).values("material_id", "inspection_quantity")
        pushed: Dict[int, float] = {}
        for row in rows:
            mid = int(row.get("material_id") or 0)
            if mid <= 0:
                continue
            pushed[mid] = pushed.get(mid, 0.0) + float(row.get("inspection_quantity") or 0)
        return pushed

    async def _build_po_incoming_inspection_push_preview_items(
        self,
        tenant_id: int,
        purchase_order_id: int,
        order_items: List[Any],
        *,
        receipt_ids: Optional[List[int]] = None,
        include_unset_iqc: bool = False,
    ) -> List[Dict[str, Any]]:
        """按物料剩余可检数量构建下推预览行（支持分批来货）。"""
        material_ids = [
            int(getattr(it, "material_id", 0) or 0)
            for it in order_items
            if int(getattr(it, "material_id", 0) or 0) > 0
        ]
        pushed_by_mid = await self._po_material_iqc_pushed_qty_map(
            tenant_id, purchase_order_id, material_ids, receipt_ids=receipt_ids
        )
        ordered_by_mid: Dict[int, float] = {}
        for it in order_items:
            mid = int(getattr(it, "material_id", 0) or 0)
            if mid <= 0:
                continue
            ordered_by_mid[mid] = ordered_by_mid.get(mid, 0.0) + float(
                getattr(it, "ordered_quantity", 0) or 0
            )
        remaining_by_mid = {
            mid: max(0.0, ordered_by_mid.get(mid, 0.0) - pushed_by_mid.get(mid, 0.0))
            for mid in ordered_by_mid
        }

        policy_cache: Dict[int, str] = {}
        preview_items: List[Dict[str, Any]] = []
        for item in order_items:
            item_id = int(getattr(item, "id", 0) or 0)
            mid = int(getattr(item, "material_id", 0) or 0)
            ordered = float(getattr(item, "ordered_quantity", 0) or 0)
            if item_id <= 0 or mid <= 0 or ordered <= 0:
                continue
            if (
                not include_unset_iqc
                and await self._resolve_iqc_policy_eff(tenant_id, mid, policy_cache) == "none"
            ):
                continue
            material_remaining = remaining_by_mid.get(mid, 0.0)
            max_push = min(ordered, material_remaining)
            if max_push <= 0:
                continue
            # 同行物料多行时按行序扣减剩余，避免预览合计超过物料可检量
            remaining_by_mid[mid] = max(0.0, material_remaining - max_push)
            preview_items.append(
                {
                    "item_id": item_id,
                    "material_id": mid,
                    "material_code": str(getattr(item, "material_code", "") or ""),
                    "material_name": str(getattr(item, "material_name", "") or ""),
                    "material_spec": getattr(item, "material_spec", None),
                    "unit": getattr(item, "unit", None)
                    or getattr(item, "material_unit", None)
                    or "pcs",
                    "quantity": ordered,
                    "pushed_quantity": float(pushed_by_mid.get(mid, 0.0)),
                    "max_push_quantity": max_push,
                }
            )
        return preview_items

    async def preview_push_from_purchase_order(
        self,
        tenant_id: int,
        purchase_order_id: int,
    ) -> Dict[str, Any]:
        """采购订单下推来料检验预览（可选行、手填本次来货数量）。"""
        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            raise BusinessLogicError("当前组织未开启来料检验，禁止从采购订单下推来料检验")

        from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
        from apps.kuaizhizao.services.document_action_policy.purchase_order import (
            assert_purchase_order_capability,
        )

        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id, id=purchase_order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"采购订单不存在: {purchase_order_id}")

        order_items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id, order_id=purchase_order_id
        ).all()
        assert_purchase_order_capability(
            order,
            "push_incoming_inspection",
            has_items=bool(order_items),
        )
        preview_items = await self._build_po_incoming_inspection_push_preview_items(
            tenant_id, purchase_order_id, order_items
        )
        pushable_count = len(preview_items)
        has_blocking = pushable_count == 0
        return {
            "target_type": "incoming_inspection",
            "order_id": purchase_order_id,
            "order_code": order.order_code,
            "summary": (
                f"请选择本次来货要下推的检验明细（{pushable_count} 行可下推）"
                if not has_blocking
                else "当前采购单无可下来料检验明细"
            ),
            "items": preview_items,
            "has_blocking_issues": has_blocking,
            "blocking_reason": (
                "purchase_order.push_incoming_inspection.no_iqc_lines" if has_blocking else None
            ),
            "tip": "请填写本次来货数量与备注；可分批下推，累计不超过采购数量。",
            "line_warehouse_required": False,
        }

    async def create_inspection_from_purchase_order(
        self,
        tenant_id: int,
        purchase_order_id: int,
        created_by: int,
        *,
        selected_item_ids: Optional[List[int]] = None,
        inspection_quantities: Optional[Dict[int, float]] = None,
        notes: Optional[str] = None,
        force_simple_when_unset: bool = False,
    ) -> List[IncomingInspectionResponse]:
        """从采购订单下推来料检验单（支持按来货数量分批；未传数量时推剩余可检量）。"""
        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            raise BusinessLogicError("当前组织未开启来料检验，禁止从采购订单下推来料检验")

        from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
        from apps.kuaizhizao.services.document_action_policy.purchase_order import (
            assert_purchase_order_capability,
        )

        notes_value = (notes or "").strip() or None
        qty_map: Dict[int, float] = {}
        if inspection_quantities:
            for raw_id, raw_qty in inspection_quantities.items():
                item_id = int(raw_id)
                qty = float(raw_qty)
                if item_id > 0 and qty > 0:
                    qty_map[item_id] = qty

        async with in_transaction():
            order = await PurchaseOrder.get_or_none(
                tenant_id=tenant_id, id=purchase_order_id, deleted_at__isnull=True
            )
            if not order:
                raise NotFoundError(f"采购订单不存在: {purchase_order_id}")

            order_items = await PurchaseOrderItem.filter(
                tenant_id=tenant_id, order_id=purchase_order_id
            ).all()
            assert_purchase_order_capability(
                order,
                "push_incoming_inspection",
                has_items=bool(order_items),
            )

            preview_items = await self._build_po_incoming_inspection_push_preview_items(
                tenant_id,
                purchase_order_id,
                order_items,
                include_unset_iqc=force_simple_when_unset,
            )
            preview_by_id = {int(row["item_id"]): row for row in preview_items}

            if selected_item_ids is not None:
                selected = {int(v) for v in selected_item_ids if v is not None}
                if not selected:
                    raise BusinessLogicError("所选明细为空，无法下推来料检验")
                target_ids = [iid for iid in selected if iid in preview_by_id]
            else:
                target_ids = list(preview_by_id.keys())

            if not target_ids:
                raise BusinessLogicError(
                    "未生成任何来料检验单：无可检剩余数量，或物料质检模式为无质检（与组织 IQC 总开关、业务参数「来料检验」共同生效）"
                )

            initial_review_fields = await _quality_inspection_initial_review_fields(
                tenant_id, "incoming_inspection"
            )
            creator_name = await self.get_user_name(created_by) if created_by else None
            inspections: List[IncomingInspectionResponse] = []
            for item_id in target_ids:
                row = preview_by_id[item_id]
                max_push = float(row.get("max_push_quantity") or 0)
                if max_push <= 0:
                    continue
                if item_id in qty_map:
                    qty = float(qty_map[item_id])
                else:
                    qty = max_push
                if qty <= 0:
                    continue
                if qty > max_push + 1e-9:
                    raise BusinessLogicError(
                        f"物料 {row.get('material_code') or item_id} 本次下推数量超过剩余可检数量"
                    )
                mid = int(row["material_id"])
                template = await _resolve_inspection_template_fields(
                    tenant_id,
                    mid,
                    "iqc",
                    force_simple_when_unset=force_simple_when_unset,
                )
                today = today_site_str()
                code = await self.generate_code(
                    tenant_id, "INCOMING_INSPECTION_CODE", prefix=f"IQ{today}"
                )
                create_kwargs: Dict[str, Any] = {
                    "tenant_id": tenant_id,
                    "inspection_code": code,
                    "source_type": "purchase_order",
                    "purchase_order_id": purchase_order_id,
                    "purchase_order_code": order.order_code,
                    "supplier_id": order.supplier_id,
                    "supplier_name": order.supplier_name,
                    "material_id": mid,
                    "material_code": row.get("material_code"),
                    "material_name": row.get("material_name"),
                    "material_spec": row.get("material_spec"),
                    "material_unit": row.get("unit") or "pcs",
                    "inspection_quantity": qty,
                    "qualified_quantity": 0,
                    "unqualified_quantity": 0,
                    "inspection_result": "待检验",
                    "quality_status": "待判定",
                    "status": "待检验",
                    "notes": notes_value,
                    "created_by": created_by,
                    **template,
                }
                create_kwargs.update(initial_review_fields)
                if created_by and creator_name:
                    create_kwargs["created_by_name"] = creator_name
                    create_kwargs["updated_by"] = created_by
                    create_kwargs["updated_by_name"] = creator_name
                inspection = await IncomingInspection.create(**create_kwargs)
                inspections.append(IncomingInspectionResponse.model_validate(inspection))

                try:
                    from apps.kuaizhizao.services.document_relation_new_service import (
                        DocumentRelationNewService,
                    )
                    from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                    await DocumentRelationNewService().create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="purchase_order",
                            source_id=purchase_order_id,
                            source_code=order.order_code,
                            source_name=None,
                            target_type="incoming_inspection",
                            target_id=inspection.id,
                            target_code=inspection.inspection_code,
                            target_name=None,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="从采购订单创建来料检验单",
                        ),
                        created_by=created_by,
                    )
                except Exception:
                    pass

            if not inspections:
                raise BusinessLogicError(
                    "未生成任何来料检验单：无可检剩余数量，或物料质检模式为无质检（与组织 IQC 总开关、业务参数「来料检验」共同生效）"
                )
            return inspections

    async def create_inspection_from_customer_material_registration(
        self,
        tenant_id: int,
        registration_id: int,
        created_by: int,
        *,
        selected_item_ids: Optional[List[int]] = None,
    ) -> List[IncomingInspectionResponse]:
        """从代工来料单创建来料检验单"""
        await _require_iqc_stage_enabled(tenant_id)
        incoming_enabled, _ = await _get_quality_policy_flags(tenant_id)
        if not incoming_enabled:
            raise BusinessLogicError("当前组织未开启来料检验，禁止从代工来料单下推来料检验")

        from apps.kuaizhizao.models.customer_material_registration import CustomerMaterialRegistration
        from apps.kuaizhizao.services.customer_material_registration_service import (
            CustomerMaterialRegistrationService,
        )

        async with in_transaction():
            registration = await CustomerMaterialRegistration.get_or_none(
                tenant_id=tenant_id, id=registration_id, deleted_at__isnull=True
            )
            if not registration:
                raise NotFoundError(f"代工来料单不存在: {registration_id}")
            if registration.status not in ("pending", "processed"):
                raise BusinessLogicError("仅待入库或已入库状态的代工来料单可创建来料检验单")

            lines = await CustomerMaterialRegistrationService()._effective_items(registration)
            if not lines:
                raise BusinessLogicError("代工来料单没有明细项")

            inspections = await self._ensure_missing_incoming_inspections_for_customer_material(
                tenant_id=tenant_id,
                registration=registration,
                registration_items=lines,
                created_by=created_by,
                selected_item_ids=selected_item_ids,
            )
            if not inspections:
                raise BusinessLogicError(
                    "未生成任何来料检验单：各明细可能已有检验单，或物料质检模式为无质检"
                )
            return inspections

    async def import_from_data(
        self,
        tenant_id: int,
        data: List[List[Any]],
        created_by: int
    ) -> Dict[str, Any]:
        """
        从二维数组数据导入来料检验单
        
        Args:
            tenant_id: 租户ID
            data: 二维数组数据（从uni_import组件传递）
            created_by: 创建人ID
            
        Returns:
            Dict: 导入结果
        """
        if not data or len(data) < 2:
            raise ValidationError("导入数据格式错误：至少需要表头和示例数据行")

        await _require_iqc_stage_enabled(tenant_id)

        # 解析表头（第一行）
        headers = [str(cell).strip() if cell is not None else '' for cell in data[0]]
        
        # 表头字段映射
        header_map = {
            '采购入库单号': 'purchase_receipt_code',
            '物料编码': 'material_code',
            '检验数量': 'inspection_quantity',
            '合格数量': 'qualified_quantity',
            '不合格数量': 'unqualified_quantity',
            '备注': 'notes',
        }
        
        # 找到表头索引
        header_index_map = {}
        for idx, header in enumerate(headers):
            if header in header_map:
                header_index_map[header_map[header]] = idx
        
        if 'purchase_receipt_code' not in header_index_map or 'material_code' not in header_index_map:
            raise ValidationError("导入数据必须包含'采购入库单号'和'物料编码'字段")
        
        success_count = 0
        failure_count = 0
        errors = []
        initial_review_fields = await _quality_inspection_initial_review_fields(
            tenant_id, "incoming_inspection"
        )
        
        # 从第三行开始处理数据（跳过表头和示例行）
        for row_idx, row in enumerate(data[2:], start=3):
            try:
                # 获取采购入库单
                receipt_code = str(row[header_index_map['purchase_receipt_code']]).strip()
                from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
                receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, receipt_code=receipt_code)
                if not receipt:
                    raise ValidationError(f"采购入库单不存在: {receipt_code}")
                
                # 获取物料
                material_code = str(row[header_index_map['material_code']]).strip()
                from apps.master_data.models.material import Material
                material = await Material.get_or_none(tenant_id=tenant_id, material_code=material_code)
                if not material:
                    raise ValidationError(f"物料不存在: {material_code}")
                
                # 获取采购入库单明细
                from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
                receipt_item = await PurchaseReceiptItem.get_or_none(
                    tenant_id=tenant_id,
                    receipt_id=receipt.id,
                    material_id=material.id
                )
                if not receipt_item:
                    raise ValidationError(f"采购入库单中不存在该物料: {material_code}")
                
                # 检查是否已存在检验单
                existing = await IncomingInspection.filter(
                    tenant_id=tenant_id,
                    purchase_receipt_id=receipt.id,
                    material_id=material.id
                ).first()
                
                if existing:
                    continue  # 跳过已存在的检验单

                eff_iqc, _, _ = await resolve_inspection_policy(
                    tenant_id,
                    "iqc",
                    material_id=material.id,
                )
                if eff_iqc == "none":
                    continue

                # 创建检验单
                today = today_site_str()
                code = await self.generate_code(tenant_id, "INCOMING_INSPECTION_CODE", prefix=f"IQ{today}")
                
                inspection_quantity = float(row[header_index_map.get('inspection_quantity', -1)]) if header_index_map.get('inspection_quantity', -1) >= 0 and row[header_index_map.get('inspection_quantity', -1)] else receipt_item.receipt_quantity
                qualified_quantity = float(row[header_index_map.get('qualified_quantity', -1)]) if header_index_map.get('qualified_quantity', -1) >= 0 and row[header_index_map.get('qualified_quantity', -1)] else 0
                unqualified_quantity = float(row[header_index_map.get('unqualified_quantity', -1)]) if header_index_map.get('unqualified_quantity', -1) >= 0 and row[header_index_map.get('unqualified_quantity', -1)] else 0
                notes = str(row[header_index_map.get('notes', -1)]) if header_index_map.get('notes', -1) >= 0 and row[header_index_map.get('notes', -1)] else None
                
                await IncomingInspection.create(
                    tenant_id=tenant_id,
                    inspection_code=code,
                    purchase_receipt_id=receipt.id,
                    purchase_receipt_code=receipt.receipt_code,
                    supplier_id=receipt.supplier_id,
                    supplier_name=receipt.supplier_name,
                    material_id=material.id,
                    material_code=material.material_code,
                    material_name=material.material_name,
                    material_spec=material.material_spec,
                    material_unit=await _resolve_material_base_unit(tenant_id, material.id),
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
                errors.append({
                    "row": row_idx,
                    "message": str(e)
                })
        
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
        """
        导出来料检验单到Excel文件
        
        Args:
            tenant_id: 租户ID
            **filters: 过滤条件
            
        Returns:
            str: Excel文件路径
        """
        import csv
        import os
        import tempfile
        
        # 查询来料检验单
        inspections = await self.list_incoming_inspections(
            tenant_id=tenant_id,
            skip=0,
            limit=10000,
            **filters
        )
        
        # 创建导出目录
        export_dir = os.path.join(tempfile.gettempdir(), 'riveredge_exports')
        os.makedirs(export_dir, exist_ok=True)
        
        # 生成文件名
        timestamp = resolve_business_datetime().strftime('%Y%m%d_%H%M%S')
        filename = f"incoming_inspections_{timestamp}.csv"
        file_path = os.path.join(export_dir, filename)
        
        # 写入CSV文件
        with open(file_path, 'w', newline='', encoding='utf-8-sig') as f:
            writer = csv.writer(f)
            
            # 写入表头
            writer.writerow([
                '检验单号', '采购入库单号', '供应商', '物料编码', '物料名称',
                '检验数量', '合格数量', '不合格数量', '检验结果', '质量状态',
                '检验员', '检验时间', '审核人', '审核时间', '状态', '备注'
            ])
            
            # 写入数据
            for inspection in inspections:
                writer.writerow([
                    inspection.inspection_code,
                    inspection.purchase_receipt_code,
                    inspection.supplier_name,
                    inspection.material_code,
                    inspection.material_name,
                    str(inspection.inspection_quantity),
                    str(inspection.qualified_quantity),
                    str(inspection.unqualified_quantity),
                    inspection.inspection_result,
                    inspection.quality_status,
                    inspection.inspector_name or '',
                    to_api_isoformat(inspection.inspection_time) if inspection.inspection_time else '',
                    inspection.reviewer_name or '',
                    to_api_isoformat(inspection.review_time) if inspection.review_time else '',
                    inspection.status,
                    inspection.notes or '',
                ])
        
        return file_path


