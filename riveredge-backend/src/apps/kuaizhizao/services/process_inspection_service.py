"""
过程检验（IPQC）服务。从 quality_service 拆出；行为不变。
"""

from __future__ import annotations

from apps.kuaizhizao.services.quality_inspection_helpers import *  # noqa: F403

class ProcessInspectionService(AppBaseService[ProcessInspection]):
    """过程检验单服务"""

    def __init__(self):
        super().__init__(ProcessInspection)

    async def create_process_inspection(
        self,
        tenant_id: int,
        inspection_data: ProcessInspectionCreate,
        created_by: int,
        *,
        force_simple_when_unset: bool = False,
    ) -> ProcessInspectionResponse:
        """创建过程检验单"""
        await _require_ipqc_stage_enabled(tenant_id)
        _, process_enabled = await _get_quality_policy_flags(tenant_id)
        if not process_enabled:
            raise BusinessLogicError("当前组织未开启过程检验，禁止创建过程检验单")
        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            today = today_site_str()
            code = await self.generate_code(tenant_id, "PROCESS_INSPECTION_CODE", prefix=f"PQ{today}")

            create_data = inspection_data.model_dump(exclude_unset=True, exclude={'created_by'})
            template = await _resolve_inspection_template_fields(
                tenant_id,
                create_data.get("material_id"),
                "ipqc",
                operation_id=create_data.get("operation_id"),
                use_quality_characteristics=True,
                force_simple_when_unset=force_simple_when_unset,
            )
            for k, v in template.items():
                create_data.setdefault(k, v)
            create_data.update(
                await _quality_inspection_initial_review_fields(tenant_id, "process_inspection")
            )
            await _ensure_inspection_material_unit(tenant_id, create_data)
            await _ensure_inspection_material_spec_model(tenant_id, create_data)

            inspection = await ProcessInspection.create(
                tenant_id=tenant_id,
                inspection_code=code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **create_data
            )
            return ProcessInspectionResponse.model_validate(inspection)

    async def get_process_inspection_by_id(self, tenant_id: int, inspection_id: int) -> ProcessInspectionResponse:
        """根据ID获取过程检验单"""
        from apps.kuaizhizao.services.document_lifecycle_service import (
            get_process_inspection_lifecycle,
            get_document_milestones
        )

        inspection = await ProcessInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
        if not inspection:
            raise NotFoundError(f"过程检验单不存在: {inspection_id}")
        
        milestones = await get_document_milestones(tenant_id, "process_inspection", inspection_id)
        resp = ProcessInspectionResponse.model_validate(inspection)
        from apps.kuaizhizao.services.quality_inspection_helpers import (
            _enrich_inspection_template_sampling_fields,
        )

        enriched = await _enrich_inspection_template_sampling_fields(
            tenant_id,
            inspection,
            {"quality_characteristics": resp.quality_characteristics},
        )
        if enriched.get("quality_characteristics") is not None:
            resp = resp.model_copy(update={"quality_characteristics": enriched["quality_characteristics"]})
        resp = resp.model_copy(update={"lifecycle": get_process_inspection_lifecycle(inspection, milestones=milestones)})
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_quality_inspection_capabilities_on_response,
        )
        from core.services.approval.audit_record_enricher import enrich_record

        resp = enrich_quality_inspection_capabilities_on_response(inspection, resp)
        return await enrich_record(tenant_id, "process_inspection", resp)

    async def _heal_duplicate_pending_process_inspections(self, tenant_id: int) -> None:
        """合并同工单同工序的多张待检验单（列表加载时自愈）。"""
        from collections import defaultdict

        pending = await ProcessInspection.filter(
            tenant_id=tenant_id,
            status="待检验",
            deleted_at__isnull=True,
        ).all()
        groups: Dict[Tuple[int, int, Optional[int]], List[Any]] = defaultdict(list)
        for row in pending:
            plan_key = getattr(row, "inspection_plan_id", None)
            try:
                plan_key = int(plan_key) if plan_key is not None else None
            except (TypeError, ValueError):
                plan_key = None
            groups[(int(row.work_order_id), int(row.operation_id), plan_key)].append(row)
        for rows in groups.values():
            if len(rows) > 1:
                await self._dedupe_pending_process_inspections(rows)

    async def list_process_inspections(self, tenant_id: int, skip: int = 0, limit: int = 20, **filters) -> Dict[str, Any]:
        """获取过程检验单列表"""
        await self._heal_duplicate_pending_process_inspections(tenant_id)
        query = ProcessInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True)

        if filters.get('status'):
            from apps.kuaizhizao.services.quality_inspection_helpers import (
                apply_quality_inspection_doc_status_filter,
            )

            query = apply_quality_inspection_doc_status_filter(query, filters['status'])
        if filters.get('quality_status'):
            query = query.filter(quality_status=filters['quality_status'])
        if filters.get('work_order_id'):
            query = query.filter(work_order_id=filters['work_order_id'])
        if filters.get('operation_id'):
            query = query.filter(operation_id=filters['operation_id'])
        if filters.get('id') is not None:
            try:
                query = query.filter(id=int(filters['id']))
            except (TypeError, ValueError):
                query = query.filter(id=-1)
        if filters.get("scoped_work_order_ids") is not None:
            query = query.filter(work_order_id__in=filters["scoped_work_order_ids"])
        query = _apply_quality_inspection_list_filters(
            query,
            filters,
            keyword_fields=[
                "inspection_code",
                "work_order_code",
                "operation_name",
                "material_code",
                "material_name",
            ],
        )

        total = await query.count()
        order_clause = _resolve_quality_list_order_by(
            filters.get("order_by"),
            PROCESS_INSPECTION_SORTABLE_FIELDS,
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
        rows = enrich_quality_inspection_list_capabilities(
            inspection_models,
            [ProcessInspectionListResponse.model_validate(i) for i in inspection_models],
        )
        return await enrich_data_payload(
            tenant_id,
            "process_inspection",
            {
                "data": [r.model_dump() for r in rows],
                "total": total,
                "success": True,
            },
            viewer_id=resolve_viewer_id(filters.get("current_user")),
        )

    async def delete_process_inspection(
        self, tenant_id: int, inspection_id: int, deleted_by: int
    ) -> None:
        """软删除过程检验单（仅待检验）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            row = await ProcessInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"过程检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(row, "delete")
            _ = deleted_by
            row.deleted_at = resolve_business_datetime()
            await row.save(update_fields=["deleted_at"])

    async def patch_process_inspection_attachments(
        self,
        tenant_id: int,
        inspection_id: int,
        attachments: List[dict],
        user_id: int,
    ) -> ProcessInspectionResponse:
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            row = await ProcessInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"过程检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(row, "update_attachments")
            user_info = await self.get_user_info(user_id)
            row.attachments = attachments
            row.updated_by = user_id
            row.updated_by_name = user_info["name"]
            await row.save()
        return await self.get_process_inspection_by_id(tenant_id, inspection_id)

    async def apply_process_inspection_plan(
        self,
        tenant_id: int,
        inspection_id: int,
        inspection_plan_id: int,
        user_id: int,
    ) -> ProcessInspectionResponse:
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        async with in_transaction():
            row = await ProcessInspection.get_or_none(
                tenant_id=tenant_id, id=inspection_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"过程检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(row, "apply_plan")
            user_info = await self.get_user_info(user_id)
            await _apply_explicit_inspection_plan_to_inspection_row(
                tenant_id,
                row,
                inspection_plan_id,
                "ipqc",
                updated_by=user_id,
                updated_by_name=user_info["name"],
            )
        return await self.get_process_inspection_by_id(tenant_id, inspection_id)

    async def conduct_inspection(self, tenant_id: int, inspection_id: int, inspection_data: dict, inspected_by: int) -> ProcessInspectionResponse:
        """执行过程检验"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        approval_instance = None
        work_order_id = None
        operation_id = None

        async with in_transaction():
            inspection_model = await ProcessInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection_model:
                raise NotFoundError(f"过程检验单不存在: {inspection_id}")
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
                inspection_model, "quality_characteristics", inspection_data, unqualified_quantity
            )

            quality_status = "合格" if unqualified_quantity == Decimal("0") else "不合格"

            conduct_payload = _apply_template_conduct_to_payload(
                inspection_model, "quality_characteristics", inspection_data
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
                    "process_inspection",
                    quality_status=quality_status,
                    inspected_by=inspector_id,
                    inspector_name=inspector_name,
                )
            )
            conduct_update["inspection_time"] = resolve_business_datetime()
            if "review_time" in conduct_update and conduct_update["review_time"] is not None:
                conduct_update["review_time"] = resolve_business_datetime()
            await ProcessInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                **conduct_update
            )
            inspection_model = await ProcessInspection.get(tenant_id=tenant_id, id=inspection_id)
            from apps.kuaizhizao.services.quality_inspection_helpers import (
                _apply_sampling_transfer_after_conduct,
            )

            await _apply_sampling_transfer_after_conduct(
                tenant_id,
                inspection_model,
                lot_accepted=quality_status == "合格",
                template_attr="quality_characteristics",
            )
            work_order_id = inspection_model.work_order_id
            operation_id = inspection_model.operation_id

        updated_inspection = await self.get_process_inspection_by_id(tenant_id, inspection_id)
        approval_instance = await _start_quality_inspection_approval_after_conduct(
            tenant_id=tenant_id,
            user_id=inspected_by,
            stage_code="process_inspection",
            inspection=inspection_model,
            doc_label="过程检验",
        )

        if updated_inspection.quality_status == "不合格" and updated_inspection.unqualified_quantity > 0:
            await _maybe_create_quality_exception_from_inspection(
                tenant_id=tenant_id,
                source_type="process_inspection",
                source_id=inspection_id,
                inspected_by=inspected_by,
                problem_description=inspection_data.get("nonconformance_reason")
                or f"过程检验不合格：{updated_inspection.inspection_code}",
            )

        await _maybe_record_spc_samples_from_inspection(
            tenant_id=tenant_id,
            inspection=updated_inspection,
            template_attr="quality_characteristics",
            inspection_data=inspection_data,
            user_id=inspected_by,
            source_type="process_inspection",
        )

        if work_order_id and operation_id:
            await self._reconcile_operation_quality_after_inspection(
                tenant_id=tenant_id,
                work_order_id=int(work_order_id),
                operation_id=int(operation_id),
            )
            from apps.kuaizhizao.services.work_order_service import WorkOrderService

            await WorkOrderService().refresh_work_order_operation_transfer_state(
                tenant_id=tenant_id,
                work_order_id=int(work_order_id),
            )

        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance and approval_instance_finished_on_submit(approval_instance):
            return await self.approve_inspection(
                tenant_id=tenant_id,
                inspection_id=inspection_id,
                approved_by=inspected_by,
                is_auto_approve=True,
            )

        await self._maybe_create_next_ordered_ipqc(
            tenant_id=tenant_id,
            inspection=updated_inspection,
            created_by=inspected_by,
        )
        return updated_inspection

    async def _maybe_create_next_ordered_ipqc(
        self,
        *,
        tenant_id: int,
        inspection: Any,
        created_by: int,
    ) -> None:
        """有序多方案：历史漏建时，当前步骤放行后补建下一方案待检单。"""
        try:
            from apps.kuaizhizao.services.inspection_policy_service import (
                ipqc_inspection_passed_for_transfer,
            )
            from apps.kuaizhizao.services.quality_automation_service import (
                QualityAutomationService,
            )

            if not await ipqc_inspection_passed_for_transfer(tenant_id, inspection):
                return
            await QualityAutomationService().maybe_create_next_ordered_ipqc_after_pass(
                tenant_id=tenant_id,
                inspection=inspection,
                created_by=created_by,
            )
        except Exception as e:
            logger.warning("有序过程检验后续建单失败: %s", e)

    async def approve_inspection(
        self,
        tenant_id: int,
        inspection_id: int,
        approved_by: int,
        rejection_reason: Optional[str] = None,
        *,
        is_auto_approve: bool = False,
    ) -> ProcessInspectionResponse:
        """审核工序检验单"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )

        updated: Optional[ProcessInspectionResponse] = None
        should_create_next = False

        async with in_transaction():
            inspection = await ProcessInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection:
                raise NotFoundError(f"过程检验单不存在: {inspection_id}")
            if is_auto_approve and str(getattr(inspection, "status", "") or "").strip() == "已审核":
                return await self.get_process_inspection_by_id(tenant_id, inspection_id)
            assert_quality_inspection_capability(
                inspection,
                "reject" if rejection_reason else "approve",
            )
            await _assert_quality_inspection_pending_approval(
                tenant_id=tenant_id,
                stage_code="process_inspection",
                inspection_id=inspection_id,
                doc_label="过程检验",
                verb="驳回" if rejection_reason else "审核",
                is_auto_approve=is_auto_approve,
            )

            approver_name = await self.get_user_name(approved_by)

            review_status = "驳回" if rejection_reason else "通过"
            status = "已驳回" if rejection_reason else "已审核"

            await ProcessInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                reviewer_id=approved_by,
                reviewer_name=approver_name,
                review_time=resolve_business_datetime(),
                review_status=review_status,
                review_remarks=rejection_reason,
                status=status,
                updated_by=approved_by,
                updated_by_name=approver_name,
            )

            if not rejection_reason and inspection.work_order_id:
                from apps.kuaizhizao.services.work_order_service import WorkOrderService

                await WorkOrderService().refresh_work_order_operation_transfer_state(
                    tenant_id=tenant_id,
                    work_order_id=int(inspection.work_order_id),
                )
                updated = await self.get_process_inspection_by_id(tenant_id, inspection_id)
                should_create_next = True
            else:
                updated = await self.get_process_inspection_by_id(tenant_id, inspection_id)

        if should_create_next and updated is not None:
            await self._maybe_create_next_ordered_ipqc(
                tenant_id=tenant_id,
                inspection=updated,
                created_by=approved_by,
            )
        assert updated is not None
        return updated

    async def revoke_approval(
        self, tenant_id: int, inspection_id: int, user_id: int
    ) -> ProcessInspectionResponse:
        """撤销工序检验审核（已审核 → 已检验；须重新提交再审）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )

        async with in_transaction():
            inspection = await ProcessInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection:
                raise NotFoundError(f"过程检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(inspection, "revoke_approval")

            audit_required = await _is_quality_audit_required(tenant_id, "process_inspection")
            _ = resolve_revoke_to_draft_landing_phase(manual_audit_enabled=audit_required)
            updater_name = await self.get_user_name(user_id)

            await ProcessInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                status="已检验",
                review_status="",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                review_remarks=None,
                updated_by=user_id,
                updated_by_name=updater_name,
            )

            if inspection.work_order_id:
                from apps.kuaizhizao.services.work_order_service import WorkOrderService

                await WorkOrderService().refresh_work_order_operation_transfer_state(
                    tenant_id=tenant_id,
                    work_order_id=int(inspection.work_order_id),
                )

            return await self.get_process_inspection_by_id(tenant_id, inspection_id)

    async def revoke_conduct(
        self, tenant_id: int, inspection_id: int, user_id: int
    ) -> ProcessInspectionResponse:
        """撤回过程检验（已检验/已驳回 → 待检验，清空检验结果）。"""
        from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
            assert_quality_inspection_capability,
        )
        from apps.kuaizhizao.services.quality_inspection_lifecycle import (
            assert_revoke_conduct_no_downstream,
            build_quality_inspection_revoke_conduct_fields,
        )

        async with in_transaction():
            inspection = await ProcessInspection.get_or_none(tenant_id=tenant_id, id=inspection_id)
            if not inspection:
                raise NotFoundError(f"过程检验单不存在: {inspection_id}")
            assert_quality_inspection_capability(inspection, "revoke_conduct")
            await assert_revoke_conduct_no_downstream(
                tenant_id,
                entity_type="process_inspection",
                source_id=inspection_id,
            )
            updater_name = await self.get_user_name(user_id)
            await ProcessInspection.filter(tenant_id=tenant_id, id=inspection_id).update(
                **build_quality_inspection_revoke_conduct_fields(
                    entity_type="process_inspection",
                    updated_by=user_id,
                    updated_by_name=updater_name,
                    inspection=inspection,
                )
            )
            if inspection.work_order_id:
                from apps.kuaizhizao.services.work_order_service import WorkOrderService

                await WorkOrderService().refresh_work_order_operation_transfer_state(
                    tenant_id=tenant_id,
                    work_order_id=int(inspection.work_order_id),
                )
            return await self.get_process_inspection_by_id(tenant_id, inspection_id)

    async def _reconcile_operation_quality_after_inspection(
        self,
        tenant_id: int,
        work_order_id: int,
        operation_id: int,
    ) -> None:
        """
        方案质检落单后回写工单工序合格/不合格。

        口径：检验不合格从已完成中拆出；其余（含已报未检）仍计合格。
        completed_quantity 不变，以便按「完成 − 不合格」释放可报数量。
        """
        from apps.kuaizhizao.models.process_inspection import ProcessInspection
        from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
        from apps.kuaizhizao.services.inspection_policy_service import resolve_inspection_policy
        from apps.kuaizhizao.services.operation_transfer_service import (
            sum_process_inspection_quality_quantities,
        )

        mode, _, _ = await resolve_inspection_policy(
            tenant_id, "ipqc", operation_id=operation_id
        )
        if mode != "plan":
            return

        insp_rows = await ProcessInspection.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            operation_id=operation_id,
            deleted_at__isnull=True,
        ).all()
        insp_q, insp_u = sum_process_inspection_quality_quantities(insp_rows)
        if insp_q + insp_u <= 0:
            return

        woo = await WorkOrderOperation.get_or_none(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            operation_id=operation_id,
            deleted_at__isnull=True,
        )
        if not woo:
            return

        completed = Decimal(str(woo.completed_quantity or 0))
        reconciled_qualified = completed - insp_u
        if reconciled_qualified < 0:
            reconciled_qualified = Decimal("0")

        await WorkOrderOperation.filter(tenant_id=tenant_id, id=woo.id).update(
            qualified_quantity=reconciled_qualified,
            unqualified_quantity=insp_u,
            updated_at=resolve_business_datetime(),
        )
        logger.info(
            "过程质检已回写工序质量口径: 工单%s 工序%s 合格%s 不合格%s",
            work_order_id,
            operation_id,
            reconciled_qualified,
            insp_u,
        )

    @staticmethod
    async def _dedupe_pending_process_inspections(pending_rows: List[Any]) -> Any:
        """同工单工序同方案多张待检验时保留一张（优先有报工关联、再取最新），其余软删。"""
        if not pending_rows:
            raise ValidationError("待去重的过程检验单列表为空")
        if len(pending_rows) == 1:
            return pending_rows[0]
        keep = max(
            pending_rows,
            key=lambda r: (
                1 if getattr(r, "reporting_record_id", None) else 0,
                int(getattr(r, "id", 0) or 0),
            ),
        )
        now = resolve_business_datetime()
        for row in pending_rows:
            if int(row.id) == int(keep.id):
                continue
            row.deleted_at = now
            await row.save(update_fields=["deleted_at"])
            logger.info(
                "过程检验重复待检单已软删: keep=%s removed=%s wo=%s op=%s",
                keep.inspection_code,
                row.inspection_code,
                row.work_order_id,
                row.operation_id,
            )
        return keep

    async def dedupe_pending_process_inspections_for_operation(
        self,
        tenant_id: int,
        work_order_id: int,
        operation_ids: List[int],
    ) -> Optional[ProcessInspectionResponse]:
        """清理指定工序上同方案重复的待检验单；多方案各保留一张。"""
        from collections import defaultdict

        ids = [int(x) for x in operation_ids if x is not None]
        if not ids:
            return None
        async with in_transaction():
            pending_rows = (
                await ProcessInspection.filter(
                    tenant_id=tenant_id,
                    work_order_id=work_order_id,
                    operation_id__in=ids,
                    status="待检验",
                    deleted_at__isnull=True,
                )
                .select_for_update()
                .order_by("id")
                .all()
            )
            if not pending_rows:
                return None
            groups: Dict[Optional[int], List[Any]] = defaultdict(list)
            for row in pending_rows:
                plan_key = getattr(row, "inspection_plan_id", None)
                try:
                    plan_key = int(plan_key) if plan_key is not None else None
                except (TypeError, ValueError):
                    plan_key = None
                groups[plan_key].append(row)
            kept: List[Any] = []
            for rows in groups.values():
                kept.append(await self._dedupe_pending_process_inspections(rows))
            return ProcessInspectionResponse.model_validate(kept[0])

    async def create_inspection_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
        operation_id: int,
        created_by: int,
        reporting_record_id: Optional[int] = None,
        *,
        force_simple_when_unset: bool = False,
        reuse_completed: bool = True,
    ) -> ProcessInspectionResponse:
        """
        从工单和工序创建过程检验单。

        工序绑定多个检验方案时，一次为每个方案各建一张待检单。
        同工单工序同方案已有待检单时复用；已检验/已审核：
        - reuse_completed=True（报工自动建单）：复用旧单，禁止再开
        - reuse_completed=False（列表下推）：抛 already_pulled，禁止静默冒充新建
        返回值取首张（兼容单返回契约）；同次调用仍会补齐其余尚未建单的方案。
        force_simple_when_unset：造数场景——无质检时按简易质检建单。
        """
        await _require_ipqc_stage_enabled(tenant_id)
        _, process_enabled = await _get_quality_policy_flags(tenant_id)
        if not process_enabled:
            raise BusinessLogicError("当前组织未开启过程检验，禁止从工单下推过程检验")
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
        from apps.master_data.models.material import Material
        from apps.master_data.models.process import Operation as MasterOperation

        async with in_transaction():
            # 获取工单
            work_order = await WorkOrder.get_or_none(
                tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
            )
            if not work_order:
                raise NotFoundError(f"工单不存在: {work_order_id}")

            # operation_id 与报工一致：主数据工序 ID；兼容传入工单工序行主键
            woo = await WorkOrderOperation.get_or_none(
                tenant_id=tenant_id,
                work_order_id=work_order_id,
                operation_id=operation_id,
                deleted_at__isnull=True,
            )
            master_op_id = operation_id
            if not woo:
                woo = await WorkOrderOperation.get_or_none(
                    tenant_id=tenant_id,
                    work_order_id=work_order_id,
                    id=operation_id,
                    deleted_at__isnull=True,
                )
                if woo:
                    master_op_id = int(woo.operation_id)
            if not woo:
                raise NotFoundError(
                    f"工单工序不存在: 工单ID={work_order_id}, 工序ID={operation_id}"
                )

            master_op = await MasterOperation.get_or_none(
                tenant_id=tenant_id, id=master_op_id, deleted_at__isnull=True
            )
            wf = _work_order_product_fields(work_order)
            mid = wf.get("material_id")
            mat = None
            if mid:
                mat = await Material.get_or_none(
                    tenant_id=tenant_id, id=mid, deleted_at__isnull=True
                )

            eff, _, _reason = await resolve_inspection_policy(
                tenant_id,
                "ipqc",
                material_id=mid,
                operation_id=master_op_id,
                work_order_operation=woo,
            )
            if eff == "none" and not force_simple_when_unset:
                raise BusinessLogicError(
                    "当前工单工序未配置过程检验（工序/成品质检模式均为无质检），无需下推过程检验单"
                )
            if not wf.get("material_id"):
                raise BusinessLogicError(
                    f"工单 {work_order.code} 未关联生产物料，无法创建过程检验单"
                )
            if not (wf.get("material_code") and wf.get("material_name")):
                raise BusinessLogicError(
                    f"工单 {work_order.code} 物料编码/名称缺失，无法创建过程检验单"
                )

            from apps.kuaizhizao.models.reporting_record import ReportingRecord
            from apps.kuaizhizao.utils.route_step_ipqc import ipqc_plan_ids_from_wo_operation

            plan_ids = ipqc_plan_ids_from_wo_operation(woo)
            # 多方案一次全建；无方案列表时仍建一张（plan_id 空，兼容历史）
            target_plan_ids: List[Optional[int]] = (
                list(plan_ids) if plan_ids else [None]
            )

            reporting = await ReportingRecord.filter(
                tenant_id=tenant_id,
                work_order_id=work_order_id,
                operation_id=master_op_id,
            ).order_by("-created_at").first()
            planned_qty = wf.get("planned_qty") or work_order.quantity
            inspection_quantity = reporting.reported_quantity if reporting else planned_qty
            initial_review_fields = await _quality_inspection_initial_review_fields(
                tenant_id, "process_inspection"
            )
            material_unit = await _resolve_material_base_unit(tenant_id, wf["material_id"])
            op_id_aliases = {master_op_id, int(woo.id)}
            kept_or_created: List[Any] = []

            for target_plan_id in target_plan_ids:
                if reporting_record_id:
                    existing_q = ProcessInspection.filter(
                        tenant_id=tenant_id,
                        reporting_record_id=reporting_record_id,
                        deleted_at__isnull=True,
                    )
                    if target_plan_id is not None:
                        existing_q = existing_q.filter(inspection_plan_id=target_plan_id)
                    else:
                        existing_q = existing_q.filter(inspection_plan_id__isnull=True)
                    existing_by_report = await existing_q.select_for_update().first()
                    if existing_by_report:
                        kept_or_created.append(existing_by_report)
                        continue

                pending_q = ProcessInspection.filter(
                    tenant_id=tenant_id,
                    work_order_id=work_order_id,
                    operation_id__in=list(op_id_aliases),
                    status="待检验",
                    deleted_at__isnull=True,
                )
                if target_plan_id is not None:
                    pending_q = pending_q.filter(inspection_plan_id=target_plan_id)
                else:
                    pending_q = pending_q.filter(inspection_plan_id__isnull=True)
                pending_rows = await pending_q.select_for_update().order_by("id").all()
                if pending_rows:
                    keep = await self._dedupe_pending_process_inspections(pending_rows)
                    if reporting_record_id and not keep.reporting_record_id:
                        keep.reporting_record_id = reporting_record_id
                        await keep.save(update_fields=["reporting_record_id"])
                    kept_or_created.append(keep)
                    continue

                # 同方案已开展/已审核则不再建第二张（报工再次触发也不重复开单）
                active_q = ProcessInspection.filter(
                    tenant_id=tenant_id,
                    work_order_id=work_order_id,
                    operation_id__in=list(op_id_aliases),
                    status__in=["已检验", "已审核"],
                    deleted_at__isnull=True,
                )
                if target_plan_id is not None:
                    active_q = active_q.filter(inspection_plan_id=target_plan_id)
                else:
                    active_q = active_q.filter(inspection_plan_id__isnull=True)
                existing_active = await active_q.order_by("-id").first()
                if existing_active:
                    if not reuse_completed:
                        raise BusinessLogicError(
                            "process_inspection.pull_from_work_order.already_pulled"
                        )
                    kept_or_created.append(existing_active)
                    continue

                today = today_site_str()
                code = await self.generate_code(
                    tenant_id, "PROCESS_INSPECTION_CODE", prefix=f"PQ{today}"
                )
                template = await _resolve_inspection_template_fields(
                    tenant_id,
                    wf["material_id"],
                    "ipqc",
                    operation_id=master_op_id,
                    work_order_operation=woo,
                    explicit_plan_id=target_plan_id,
                    use_quality_characteristics=True,
                    force_simple_when_unset=force_simple_when_unset,
                )
                inspection = await ProcessInspection.create(
                    tenant_id=tenant_id,
                    inspection_code=code,
                    reporting_record_id=reporting_record_id,
                    work_order_id=work_order_id,
                    work_order_code=work_order.code,
                    operation_id=master_op_id,
                    operation_code=woo.operation_code,
                    operation_name=woo.operation_name,
                    workshop_id=work_order.workshop_id,
                    workshop_name=work_order.workshop_name,
                    material_id=wf["material_id"],
                    material_code=wf["material_code"],
                    material_name=wf["material_name"],
                    material_spec=wf["material_spec"],
                    material_unit=material_unit,
                    batch_number=wf["batch_number"],
                    inspection_quantity=inspection_quantity,
                    qualified_quantity=0,
                    unqualified_quantity=0,
                    inspection_result="待检验",
                    quality_status="待判定",
                    status="待检验",
                    inspection_plan_id=target_plan_id,
                    created_by=created_by,
                    **template,
                    **initial_review_fields,
                )
                try:
                    from apps.kuaizhizao.services.document_relation_new_service import (
                        DocumentRelationNewService,
                    )
                    from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                    rel_svc = DocumentRelationNewService()
                    await rel_svc.create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="work_order",
                            source_id=work_order_id,
                            source_code=work_order.code,
                            source_name=work_order.name,
                            target_type="process_inspection",
                            target_id=inspection.id,
                            target_code=inspection.inspection_code,
                            target_name=None,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="工单创建过程检验单",
                        ),
                        created_by=created_by,
                    )
                except Exception as e:
                    logger.warning("建立工单→过程检验 单据关联失败: %s", e)
                kept_or_created.append(inspection)

            if not kept_or_created:
                raise BusinessLogicError(
                    f"工单 {work_order.code} 工序未能创建过程检验单"
                )
            return ProcessInspectionResponse.model_validate(kept_or_created[0])

    _PI_PULL_ELIGIBLE_WO_STATUSES = frozenset({"released", "in_progress", "RELEASED", "IN_PROGRESS"})

    def _derive_pi_pull_capability(
        self,
        *,
        work_order: Any,
        preview_items: List[Dict[str, Any]],
        material_id: Optional[int],
        ipqc_required_op_count: int,
    ) -> tuple[bool, Optional[str]]:
        status = str(getattr(work_order, "status", "") or "").strip()
        if status not in self._PI_PULL_ELIGIBLE_WO_STATUSES:
            return False, "process_inspection.pull_from_work_order.not_allowed"
        if not material_id:
            return False, "process_inspection.pull_from_work_order.no_product"
        if ipqc_required_op_count == 0:
            return False, "process_inspection.pull_from_work_order.no_inspection_required"
        if not preview_items:
            return False, "process_inspection.pull_from_work_order.already_pulled"
        pushable = any(float(row.get("max_push_quantity") or 0) > 0 for row in preview_items)
        if not pushable:
            return False, "process_inspection.pull_from_work_order.already_pulled"
        return True, None

    async def _load_reporting_qty_by_operation(
        self,
        tenant_id: int,
        work_order_id: int,
        operation_ids: List[int],
    ) -> Dict[int, float]:
        from apps.kuaizhizao.models.reporting_record import ReportingRecord

        if not operation_ids:
            return {}
        rows = await ReportingRecord.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            operation_id__in=operation_ids,
        ).order_by("-created_at")
        qty_by_op: Dict[int, float] = {}
        for row in rows:
            op_id = int(row.operation_id) if row.operation_id is not None else None
            if op_id is None or op_id in qty_by_op:
                continue
            qty_by_op[op_id] = float(row.reported_quantity or 0)
        return qty_by_op

    @staticmethod
    def _pi_plan_key(row: Any) -> Optional[int]:
        plan_key = getattr(row, "inspection_plan_id", None)
        try:
            return int(plan_key) if plan_key is not None else None
        except (TypeError, ValueError):
            return None

    async def _build_pull_preview_items_for_work_order_ipqc(
        self,
        tenant_id: int,
        work_order: Any,
        *,
        operations: Optional[List[Any]] = None,
        pending_by_operation: Optional[Dict[int, Any]] = None,
        pending_plan_ids_by_operation: Optional[Dict[int, set]] = None,
        covered_plan_ids_by_operation: Optional[Dict[int, set]] = None,
        reporting_qty_by_operation: Optional[Dict[int, float]] = None,
        policy_cache: Optional[Dict[tuple, str]] = None,
    ) -> tuple[List[Dict[str, Any]], int]:
        from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation

        work_order_id = int(work_order.id)
        wf = _work_order_product_fields(work_order)
        mid = wf.get("material_id")
        planned_qty = float(wf.get("planned_qty") or getattr(work_order, "quantity", 0) or 0)
        if planned_qty <= 0:
            planned_qty = float(getattr(work_order, "quantity", 0) or 0)

        if operations is None:
            operations = await WorkOrderOperation.filter(
                tenant_id=tenant_id,
                work_order_id=work_order_id,
                deleted_at__isnull=True,
            ).order_by("sequence", "id")

        op_ids = [int(op.operation_id) for op in operations if op.operation_id]
        if reporting_qty_by_operation is None:
            reporting_qty_by_operation = await self._load_reporting_qty_by_operation(
                tenant_id, work_order_id, op_ids
            )

        # 可加载判定须与 create 一致：待检验 + 已检验/已审核 均占位，禁止预览仍显示可下推。
        if covered_plan_ids_by_operation is None or pending_by_operation is None:
            covering_rows = await ProcessInspection.filter(
                tenant_id=tenant_id,
                work_order_id=work_order_id,
                status__in=["待检验", "已检验", "已审核"],
                deleted_at__isnull=True,
            ).all()
            if covered_plan_ids_by_operation is None:
                covered_plan_ids_by_operation = {}
                for row in covering_rows:
                    if row.operation_id is None:
                        continue
                    covered_plan_ids_by_operation.setdefault(int(row.operation_id), set()).add(
                        self._pi_plan_key(row)
                    )
            if pending_by_operation is None:
                pending_by_operation = {}
                pending_plan_ids_by_operation = pending_plan_ids_by_operation or {}
                for row in covering_rows:
                    if row.status != "待检验" or row.operation_id is None:
                        continue
                    op_key = int(row.operation_id)
                    if op_key not in pending_by_operation:
                        pending_by_operation[op_key] = row
                    pending_plan_ids_by_operation.setdefault(op_key, set()).add(self._pi_plan_key(row))
        elif pending_plan_ids_by_operation is None:
            pending_plan_ids_by_operation = {}
            for op_id, row in (pending_by_operation or {}).items():
                pending_plan_ids_by_operation.setdefault(int(op_id), set()).add(self._pi_plan_key(row))

        if pending_by_operation is None:
            pending_by_operation = {}
        if pending_plan_ids_by_operation is None:
            pending_plan_ids_by_operation = {}
        if covered_plan_ids_by_operation is None:
            covered_plan_ids_by_operation = dict(pending_plan_ids_by_operation)

        cache: Dict[tuple, str] = policy_cache if policy_cache is not None else {}
        preview_items: List[Dict[str, Any]] = []
        ipqc_required_op_count = 0

        from apps.kuaizhizao.utils.route_step_ipqc import ipqc_plan_ids_from_wo_operation

        for woo in operations:
            master_op_id = getattr(woo, "operation_id", None)
            if not master_op_id:
                continue
            master_op_id = int(master_op_id)
            woo_row_id = int(getattr(woo, "id", 0) or 0)
            op_aliases = {master_op_id}
            if woo_row_id > 0:
                op_aliases.add(woo_row_id)
            cache_key = (int(mid) if mid else 0, master_op_id)
            if cache_key not in cache:
                eff, _, _ = await resolve_inspection_policy(
                    tenant_id,
                    "ipqc",
                    material_id=mid,
                    operation_id=master_op_id,
                    work_order_operation=woo,
                )
                cache[cache_key] = eff
            if cache[cache_key] == "none":
                continue
            ipqc_required_op_count += 1

            qty = reporting_qty_by_operation.get(master_op_id, planned_qty)
            if qty <= 0:
                continue

            required_plans = ipqc_plan_ids_from_wo_operation(woo)
            covered_plans: set = set()
            for alias in op_aliases:
                covered_plans |= covered_plan_ids_by_operation.get(alias, set())
            if required_plans:
                all_plans_covered = all(pid in covered_plans for pid in required_plans)
            else:
                all_plans_covered = bool(covered_plans)

            existing = pending_by_operation.get(master_op_id) or pending_by_operation.get(woo_row_id)
            pushed = float(existing.inspection_quantity or 0) if existing else 0.0
            max_push = qty if not all_plans_covered else 0.0
            preview_items.append(
                {
                    "item_id": master_op_id,
                    "operation_id": master_op_id,
                    "operation_code": str(getattr(woo, "operation_code", "") or ""),
                    "operation_name": str(getattr(woo, "operation_name", "") or ""),
                    "material_id": int(mid) if mid else None,
                    "material_code": str(wf.get("material_code") or ""),
                    "material_name": str(wf.get("material_name") or ""),
                    "quantity": qty,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                }
            )
        return preview_items, ipqc_required_op_count

    async def preview_pull_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.work_order import WorkOrder

        await _require_ipqc_stage_enabled(tenant_id)
        _, process_enabled = await _get_quality_policy_flags(tenant_id)
        if not process_enabled:
            raise BusinessLogicError("当前组织未开启过程检验，禁止从工单加载过程检验")

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
        )
        if not work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")

        preview_items, ipqc_required_op_count = await self._build_pull_preview_items_for_work_order_ipqc(
            tenant_id, work_order
        )
        wf = _work_order_product_fields(work_order)
        allowed, reason = self._derive_pi_pull_capability(
            work_order=work_order,
            preview_items=preview_items,
            material_id=wf.get("material_id"),
            ipqc_required_op_count=ipqc_required_op_count,
        )
        pushable_count = sum(
            1 for row in preview_items if float(row.get("max_push_quantity") or 0) > 0
        )
        wo_code = str(work_order.code or work_order_id)
        return {
            "target_type": "process_inspection",
            "source_id": work_order_id,
            "source_code": wo_code,
            "summary": (
                f"将从工单 {wo_code} 创建过程检验（{pushable_count}/{len(preview_items)} 条工序可加载）"
                if preview_items and allowed
                else f"工单 {wo_code} 当前不可加载过程检验"
            ),
            "items": preview_items,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "请勾选可加载工序后确认；该工序已有待检验或已检验单时不可再下推，删除待检验单后可加载数量自动回退。",
        }

    async def list_work_order_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        code: Optional[str] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation

        try:
            await _require_ipqc_stage_enabled(tenant_id)
            _, process_enabled = await _get_quality_policy_flags(tenant_id)
            if not process_enabled:
                return {"data": [], "total": 0, "success": True}
        except BusinessLogicError:
            return {"data": [], "total": 0, "success": True}

        query = WorkOrder.filter(
            tenant_id=tenant_id,
            status__in=list(self._PI_PULL_ELIGIBLE_WO_STATUSES),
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

        all_operations = await WorkOrderOperation.filter(
            tenant_id=tenant_id,
            work_order_id__in=wo_ids,
            deleted_at__isnull=True,
        ).order_by("sequence", "id")
        ops_by_wo: Dict[int, List[Any]] = {}
        for op in all_operations:
            ops_by_wo.setdefault(int(op.work_order_id), []).append(op)

        covering_rows = await ProcessInspection.filter(
            tenant_id=tenant_id,
            work_order_id__in=wo_ids,
            status__in=["待检验", "已检验", "已审核"],
            deleted_at__isnull=True,
        ).all()
        pending_by_wo_op: Dict[int, Dict[int, Any]] = {}
        pending_plan_ids_by_wo_op: Dict[int, Dict[int, set]] = {}
        covered_plan_ids_by_wo_op: Dict[int, Dict[int, set]] = {}
        for row in covering_rows:
            if row.work_order_id is None or row.operation_id is None:
                continue
            wo_key = int(row.work_order_id)
            op_key = int(row.operation_id)
            plan_key = self._pi_plan_key(row)
            covered_plan_ids_by_wo_op.setdefault(wo_key, {}).setdefault(op_key, set()).add(plan_key)
            if row.status != "待检验":
                continue
            if op_key not in pending_by_wo_op.setdefault(wo_key, {}):
                pending_by_wo_op[wo_key][op_key] = row
            pending_plan_ids_by_wo_op.setdefault(wo_key, {}).setdefault(op_key, set()).add(plan_key)

        wo_material_ids = [
            int(_work_order_product_fields(wo)["material_id"])
            for wo in work_orders
            if _work_order_product_fields(wo).get("material_id")
        ]
        material_snaps = await _load_material_snapshot_map(tenant_id, wo_material_ids)

        policy_cache: Dict[tuple, str] = {}
        rows: List[Dict[str, Any]] = []
        for work_order in work_orders:
            wid = int(work_order.id)
            wf = _work_order_product_fields(work_order)
            product_display = _resolve_work_order_pull_product_display(
                work_order, wf, material_snaps
            )
            op_ids = [
                int(op.operation_id) for op in ops_by_wo.get(wid, []) if op.operation_id
            ]
            reporting_qty_by_operation = await self._load_reporting_qty_by_operation(
                tenant_id, wid, op_ids
            )
            preview_items, ipqc_required_op_count = await self._build_pull_preview_items_for_work_order_ipqc(
                tenant_id,
                work_order,
                operations=ops_by_wo.get(wid, []),
                pending_by_operation=pending_by_wo_op.get(wid, {}),
                pending_plan_ids_by_operation=pending_plan_ids_by_wo_op.get(wid, {}),
                covered_plan_ids_by_operation=covered_plan_ids_by_wo_op.get(wid, {}),
                reporting_qty_by_operation=reporting_qty_by_operation,
                policy_cache=policy_cache,
            )
            allowed, reason = self._derive_pi_pull_capability(
                work_order=work_order,
                preview_items=preview_items,
                material_id=wf.get("material_id"),
                ipqc_required_op_count=ipqc_required_op_count,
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
                        "pull_process_inspection": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def import_from_data(
        self,
        tenant_id: int,
        data: List[List[Any]],
        created_by: int
    ) -> Dict[str, Any]:
        """从二维数组数据导入过程检验单"""
        if not data or len(data) < 2:
            raise ValidationError("导入数据格式错误：至少需要表头和示例数据行")
        
        headers = [str(cell).strip() if cell is not None else '' for cell in data[0]]
        header_map = {
            '工单编码': 'work_order_code',
            '工序编码': 'operation_code',
            '检验数量': 'inspection_quantity',
            '合格数量': 'qualified_quantity',
            '不合格数量': 'unqualified_quantity',
            '备注': 'notes',
        }
        
        header_index_map = {}
        for idx, header in enumerate(headers):
            if header in header_map:
                header_index_map[header_map[header]] = idx
        
        if 'work_order_code' not in header_index_map or 'operation_code' not in header_index_map:
            raise ValidationError("导入数据必须包含'工单编码'和'工序编码'字段")

        await _require_ipqc_stage_enabled(tenant_id)

        success_count = 0
        failure_count = 0
        errors = []
        initial_review_fields = await _quality_inspection_initial_review_fields(
            tenant_id, "process_inspection"
        )

        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
        from apps.master_data.models.material import Material
        from apps.master_data.models.process import Operation as MasterOperation

        for row_idx, row in enumerate(data[2:], start=3):
            try:
                work_order_code = str(row[header_index_map['work_order_code']]).strip()
                work_order = await WorkOrder.get_or_none(
                    tenant_id=tenant_id, code=work_order_code, deleted_at__isnull=True
                )
                if not work_order:
                    raise ValidationError(f"工单不存在: {work_order_code}")

                operation_code = str(row[header_index_map['operation_code']]).strip()
                woo = await WorkOrderOperation.get_or_none(
                    tenant_id=tenant_id,
                    work_order_id=work_order.id,
                    operation_code=operation_code,
                    deleted_at__isnull=True,
                )
                if not woo:
                    raise ValidationError(f"工单上不存在工序编码: {operation_code}")

                master_op_id = int(woo.operation_id)
                master_op = await MasterOperation.get_or_none(
                    tenant_id=tenant_id, id=master_op_id, deleted_at__isnull=True
                )
                wf = _work_order_product_fields(work_order)
                mid = wf.get("material_id")
                mat = None
                if mid:
                    mat = await Material.get_or_none(
                        tenant_id=tenant_id, id=mid, deleted_at__isnull=True
                    )

                eff, _, _ = await resolve_inspection_policy(
                    tenant_id,
                    "ipqc",
                    material_id=mid,
                    operation_id=master_op_id,
                )
                if eff == "none":
                    continue

                existing = await ProcessInspection.filter(
                    tenant_id=tenant_id,
                    work_order_id=work_order.id,
                    operation_id=master_op_id,
                ).first()

                if existing:
                    continue

                today = today_site_str()
                code = await self.generate_code(tenant_id, "PROCESS_INSPECTION_CODE", prefix=f"PQ{today}")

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

                await ProcessInspection.create(
                    tenant_id=tenant_id,
                    inspection_code=code,
                    work_order_id=work_order.id,
                    work_order_code=work_order.code,
                    operation_id=master_op_id,
                    operation_code=woo.operation_code,
                    operation_name=woo.operation_name,
                    workshop_id=work_order.workshop_id,
                    workshop_name=work_order.workshop_name,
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
        """导出过程检验单到Excel文件"""
        import csv
        import os
        import tempfile
        
        inspections = await self.list_process_inspections(
            tenant_id=tenant_id,
            skip=0,
            limit=10000,
            **filters
        )
        
        export_dir = os.path.join(tempfile.gettempdir(), 'riveredge_exports')
        os.makedirs(export_dir, exist_ok=True)
        
        timestamp = resolve_business_datetime().strftime('%Y%m%d_%H%M%S')
        filename = f"process_inspections_{timestamp}.csv"
        file_path = os.path.join(export_dir, filename)
        
        with open(file_path, 'w', newline='', encoding='utf-8-sig') as f:
            writer = csv.writer(f)
            writer.writerow([
                '检验单号', '工单编码', '工序名称', '物料编码', '物料名称',
                '检验数量', '合格数量', '不合格数量', '检验结果', '质量状态',
                '检验员', '检验时间', '状态', '备注'
            ])
            
            for inspection in inspections:
                writer.writerow([
                    inspection.inspection_code,
                    inspection.work_order_code,
                    inspection.operation_name,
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


