"""快智造路由鉴权：子路径 action 在应用内显式映射（唯一真源，不回落 core 路径推断）。"""

from __future__ import annotations

import re

from fastapi import Depends, Request

from core.api.deps.access import (
    AuthContext,
    ensure_permission_codes,
    get_auth_context,
)
from core.api.deps.deps import get_current_tenant
from core.config.permission_contract import build_permission_code

_SALES_ORDER_DETAIL_GET_RE = re.compile(r"/sales-orders/(\d+)(?:/)?$")
_SALES_ORDER_TRACKING_GET_RE = re.compile(r"/sales-orders/(\d+)/tracking(?:/)?$")
_WORK_ORDER_DETAIL_GET_RE = re.compile(r"/work-orders/(\d+)(?:/)?$")
_WORK_ORDER_OPERATIONS_GET_RE = re.compile(r"/work-orders/(\d+)/operations(?:/)?$")
_PURCHASE_ORDER_DETAIL_GET_RE = re.compile(r"/purchase-orders/(\d+)(?:/)?$", re.IGNORECASE)
_PURCHASE_ORDER_REFERENCE_GET_RE = re.compile(
    r"/purchase-orders/(?:"
    r"receipt-pull-candidates|"
    r"receipt-notice-pull-lines|"
    r"sales-order-pull-orders"
    r")(?:/|$)",
    re.IGNORECASE,
)
_SALES_ORDER_REFERENCE_GET_RE = re.compile(
    r"/sales-orders/(?:"
    r"work-order-pull-lines|"
    r"mrp-pull-lines|"
    r"shipment-notice-pull-lines"
    r")(?:/|$)",
    re.IGNORECASE,
)
_SALES_ORDER_PURCHASE_REQUISITION_PULL_GET_RE = re.compile(
    r"/sales-orders/(?:"
    r"purchase-requisition-pull-lines|"
    r"purchase-requisition-pull-orders"
    r")(?:/|$)",
    re.IGNORECASE,
)

# 仅声明 :audit（无 :approve/:reject）的模块：/approve、/reject 均走 audit
_AUDIT_ONLY_REVIEW_MODULES = frozenset({
    "after-sales-spare-part-requisition",
    "purchase-arrival-delay",
    "purchase-order",
    "purchase-order-change",
    "sales-order",
    "sales-order-change",
    "service-settlement",
})


def resolve_kuaizhizao_module_action(
    method: str,
    path: str,
    *,
    module_code: str = "",
    resolve_print: bool = True,
) -> str:
    """快智造子路径 action；与 manifest STANDARD_ACTIONS 一一对应。"""
    p = (path or "").lower()
    if resolve_print and "/print" in p:
        return "print"
    if module_code == "work-order" and "/operations/" in p and "/dispatch" in p:
        return "assign"
    if module_code == "work-order" and "/unsplit" in p:
        # 与 POST /split（create）对称：具备拆分创建权即可撤销拆分
        return "create"
    if "/revoke-approval" in p:
        return "audit"
    if "/mark-adjustment-complete" in p:
        return "confirm_adjustment"
    if "/dispatch" in p and "/dispatch-orders" not in p:
        return "dispatch"
    if module_code == "freight-order" and "/tracking-events" in p:
        return "update"
    if "/release" in p:
        return "submit"
    # 收货/发货通知「通知仓库」与前端 UniWorkflow submit 对齐
    if "/notify" in p:
        return "submit"
    if "/freeze" in p or "/unfreeze" in p:
        return "revoke"
    if "/unapprove" in p:
        return "revoke"
    if "/approve" in p:
        if module_code in _AUDIT_ONLY_REVIEW_MODULES:
            return "audit"
        return "approve"
    if "/reject" in p:
        if module_code in _AUDIT_ONLY_REVIEW_MODULES:
            return "audit"
        return "reject"
    if "/issue" in p:
        return "submit"
    if "/dept-opinions" in p:
        return "approve"
    if "/push-to-" in p and module_code == "sales-review":
        return "execute"
    if "/audit" in p or "/review" in p:
        return "audit"
    if "/recall" in p:
        return "recall"
    if "/convert-to-order" in p or "/convert-to-sales-review" in p:
        return "update"
    if "/confirm-customer" in p:
        return "execute"
    if "/cancel-customer-confirm" in p:
        return "execute"
    if "/close" in p:
        if module_code in {
            "after-sales-ticket",
            "after-sales-install",
            "repair-order",
            "service-dispatch",
        }:
            return "close"
        return "execute"
    if module_code == "after-sales-ticket" and "/push-to-" in p:
        return "update"
    # revoke-conduct 含 conduct 子串：撤回检验仍走 update；执行检验走 execute
    if "/revoke-conduct" in p:
        return "update"
    if "/conduct" in p:
        return "execute"
    m = (method or "").upper()
    if module_code == "after-sales-install":
        if "/tasks" in p and m == "POST":
            return "assign"
        if "/advance-stage" in p and m == "POST":
            return "execute"
        if "/costs" in p and m == "POST":
            return "update"
    if module_code == "service-dispatch":
        if "/assign" in p and m == "POST":
            return "assign"
        if "/accept" in p and m == "POST":
            return "execute"
        if "/complete" in p and m == "POST":
            return "execute"
        if "/cancel" in p and m == "POST":
            return "close"
    if module_code == "repair-order":
        if "/close" in p and m == "POST":
            return "close"
    if m == "GET":
        return "read"
    if m in {"PUT", "PATCH"}:
        return "update"
    if m == "DELETE":
        return "delete"
    if m == "POST":
        if any(k in p for k in ("/batch-delete", "/delete", "/remove")):
            return "delete"
        if any(k in p for k in ("/import", "/upload")):
            return "import"
        if any(k in p for k in ("/export", "/download")):
            return "export"
        if any(k in p for k in ("/submit",)):
            return "submit"
        if any(k in p for k in ("/revoke", "/cancel", "/withdraw")):
            return "revoke"
        if any(
            k in p
            for k in ("/execute", "/confirm", "/checkin", "/checkout", "/unapply", "/apply")
        ):
            return "execute"
        return "create"
    raise ValueError(f"Kuaizhizao: unsupported HTTP method {method!r} for path {path!r}")


def _extract_detail_resource_id(path: str, pattern: re.Pattern[str]) -> int | None:
    match = pattern.search((path or "").lower())
    if not match:
        return None
    try:
        return int(match.group(1))
    except (TypeError, ValueError):
        return None


def _is_single_resource_detail_get(request: Request, pattern: re.Pattern[str]) -> bool:
    if (request.method or "").upper() != "GET":
        return False
    path = (request.url.path or "").lower()
    blocked_suffixes = (
        "/print",
        "/tracking",
        "/operations",
        "/push-to-",
        "/demand-source-chain",
        "/print-variables",
    )
    if any(token in path for token in blocked_suffixes):
        return False
    return pattern.search(path) is not None


def _extract_sales_order_quality_linked_id(request: Request) -> int | None:
    if (request.method or "").upper() != "GET":
        return None
    path = request.url.path or ""
    for pattern in (_SALES_ORDER_DETAIL_GET_RE, _SALES_ORDER_TRACKING_GET_RE):
        resource_id = _extract_detail_resource_id(path, pattern)
        if resource_id is not None:
            return resource_id
    return None


def _extract_work_order_quality_linked_id(request: Request) -> int | None:
    if (request.method or "").upper() != "GET":
        return None
    path = request.url.path or ""
    for pattern in (_WORK_ORDER_DETAIL_GET_RE, _WORK_ORDER_OPERATIONS_GET_RE):
        resource_id = _extract_detail_resource_id(path, pattern)
        if resource_id is not None:
            return resource_id
    return None


def _purchase_order_get_accepts_display(request: Request) -> bool:
    """采购订单引用/取单：具备 :read 或 :display 即可（与 reference_resources 回显契约一致）。"""
    if (request.method or "").upper() != "GET":
        return False
    path = request.url.path or ""
    if _is_single_resource_detail_get(request, _PURCHASE_ORDER_DETAIL_GET_RE):
        return True
    return _PURCHASE_ORDER_REFERENCE_GET_RE.search(path) is not None


def require_kuaizhizao_module_access(
    module_code: str,
    *,
    check_abac: bool = False,
    collection_create_permissions: list[str] | None = None,
    resolve_print: bool = True,
):
    async def dependency(
        request: Request,
        auth: AuthContext = Depends(get_auth_context),
        tenant_id: int = Depends(get_current_tenant),
    ) -> AuthContext:
        action = resolve_kuaizhizao_module_action(
            request.method,
            request.url.path,
            module_code=module_code,
            resolve_print=resolve_print,
        )
        if (
            collection_create_permissions
            and (request.method or "").upper() == "POST"
            and action == "create"
        ):
            required = list(collection_create_permissions)
        elif (
            module_code == "purchase-order"
            and action == "read"
            and _purchase_order_get_accepts_display(request)
        ):
            required = [
                build_permission_code("kuaizhizao", "purchase-order", "read"),
                build_permission_code("kuaizhizao", "purchase-order", "display"),
            ]
        else:
            required = [build_permission_code("kuaizhizao", module_code, action)]
        await ensure_permission_codes(
            auth,
            tenant_id,
            request,
            required,
            require_all=False,
            check_abac=check_abac,
        )
        auth.tenant_id = tenant_id
        return auth

    return dependency


def require_kuaizhizao_sales_order_access(
    *,
    check_abac: bool = False,
    collection_create_permissions: list[str] | None = None,
    resolve_print: bool = True,
):
    """销售订单路由鉴权；GET 单条详情对质检关联只读放行。"""

    async def dependency(
        request: Request,
        auth: AuthContext = Depends(get_auth_context),
        tenant_id: int = Depends(get_current_tenant),
    ) -> AuthContext:
        sales_order_id = _extract_sales_order_quality_linked_id(request)
        if sales_order_id is not None:
            from apps.kuaizhizao.services.kuaizhizao_data_scope import (
                allow_sales_order_detail_quality_linked_read,
            )

            if await allow_sales_order_detail_quality_linked_read(
                tenant_id,
                auth.user_id,
                sales_order_id,
            ):
                auth.tenant_id = tenant_id
                return auth

        action = resolve_kuaizhizao_module_action(
            request.method,
            request.url.path,
            module_code="sales-order",
            resolve_print=resolve_print,
        )
        if (
            collection_create_permissions
            and (request.method or "").upper() == "POST"
            and action == "create"
        ):
            required = list(collection_create_permissions)
        elif (
            action == "read"
            and _SALES_ORDER_PURCHASE_REQUISITION_PULL_GET_RE.search(
                request.url.path or ""
            )
        ):
            required = [
                build_permission_code("kuaizhizao", "sales-order", "read"),
                build_permission_code("kuaizhizao", "sales-order", "display"),
                build_permission_code("kuaizhizao", "purchase-requisition", "create"),
                build_permission_code("kuaizhizao", "purchase-requisition", "read"),
            ]
        elif (
            action == "read"
            and _SALES_ORDER_REFERENCE_GET_RE.search(request.url.path or "")
        ):
            required = [
                build_permission_code("kuaizhizao", "sales-order", "read"),
                build_permission_code("kuaizhizao", "sales-order", "display"),
                build_permission_code("kuaizhizao", "work-order", "create"),
                build_permission_code("kuaizhizao", "work-order", "read"),
            ]
        else:
            required = [build_permission_code("kuaizhizao", "sales-order", action)]
        await ensure_permission_codes(
            auth,
            tenant_id,
            request,
            required,
            require_all=False,
            check_abac=check_abac,
        )
        auth.tenant_id = tenant_id
        return auth

    return dependency


_QUALITY_EXECUTION_PATH_MODULES: tuple[tuple[str, str], ...] = (
    ("/incoming-inspections", "quality-management-incoming-inspection"),
    ("/outsource-inspections", "quality-management-outsource-inspection"),
    ("/quality-patrols", "quality-management-quality-patrol"),
    ("/process-inspections", "quality-management-process-inspection"),
    ("/finished-goods-inspections", "quality-management-finished-goods-inspection"),
    ("/quality-inspection-stage-toggles", "quality-management-inspection-plans"),
    ("/quality-effective-config", "quality-management-inspection-plans"),
)


def resolve_kuaizhizao_quality_execution_module(path: str) -> str:
    """按 URL 前缀映射质检执行 API 到 manifest 模块。"""
    p = (path or "").lower()
    for prefix, module_code in _QUALITY_EXECUTION_PATH_MODULES:
        if prefix in p:
            return module_code
    raise ValueError(f"Kuaizhizao quality execution: unmapped path {path!r}")


def require_kuaizhizao_quality_execution_access(
    *,
    check_abac: bool = False,
    collection_create_permissions: list[str] | None = None,
    resolve_print: bool = True,
):
    async def dependency(
        request: Request,
        auth: AuthContext = Depends(get_auth_context),
        tenant_id: int = Depends(get_current_tenant),
    ) -> AuthContext:
        module_code = resolve_kuaizhizao_quality_execution_module(request.url.path)
        action = resolve_kuaizhizao_module_action(
            request.method,
            request.url.path,
            module_code=module_code,
            resolve_print=resolve_print,
        )
        path_l = (request.url.path or "").lower()
        method_u = (request.method or "").upper()
        if (
            collection_create_permissions
            and method_u == "POST"
            and action == "create"
        ):
            required = list(collection_create_permissions)
        elif method_u == "POST" and "/ensure-for-" in path_l:
            # 确认入库前门禁：质检侧可补单(create)，仓储执行(inbound:execute)亦可调用；
            # 客供来料确认还可走客供登记 execute（与 Hub 确认入口一致）。
            required = [
                build_permission_code("kuaizhizao", module_code, "create"),
                build_permission_code("kuaizhizao", "inbound", "execute"),
            ]
            if "customer-material-registration" in path_l:
                required.append(
                    build_permission_code(
                        "kuaizhizao",
                        "warehouse-management-customer-material-registration",
                        "execute",
                    )
                )
        else:
            required = [build_permission_code("kuaizhizao", module_code, action)]
        await ensure_permission_codes(
            auth,
            tenant_id,
            request,
            required,
            require_all=False,
            check_abac=check_abac,
        )
        auth.tenant_id = tenant_id
        return auth

    return dependency


_PRODUCTIONS_PATH_MODULES: tuple[tuple[str, str], ...] = (
    ("/sales-forecasts", "sales-forecast"),
    ("/stocktakings", "warehouse-management-stocktaking"),
    ("/inventory-transfers", "warehouse-management-inventory-transfer"),
    ("/bin-transfers", "warehouse-management-inventory-transfer"),
    ("/assembly-templates", "warehouse-management-assembly-orders"),
    ("/assembly-orders", "warehouse-management-assembly-orders"),
    ("/disassembly-orders", "warehouse-management-disassembly-orders"),
    ("/outsource-work-orders", "outsource-work-order"),
    ("/outsource-material-issues", "outsource-issue"),
    ("/outsource-material-returns", "outsource-material-return"),
    ("/outsource-product-returns", "outsource-product-return"),
    ("/outsource-settlements", "outsource-settlement"),
    ("/work-orders", "work-order"),
    ("/production-pickings", "inbound"),
    ("/semi-finished-goods-receipts", "inbound"),
    ("/finished-goods-receipts", "inbound"),
    ("/purchase-orders/", "purchase-order"),
    ("/suppliers/", "purchase-order"),
    ("/customers/", "sales-order"),
    ("/sales-orders/", "sales-order"),
    ("/reporting", "production-execution-reporting"),
    ("/scrap", "production-execution-reporting"),
    ("/defect", "production-execution-reporting"),
    ("/material-binding", "production-execution-reporting"),
)


def resolve_kuaizhizao_productions_module(path: str) -> str:
    """productions 聚合路由内按 URL 映射 manifest 模块（避免统一走报工权限）。"""
    p = (path or "").lower()
    for prefix, module_code in _PRODUCTIONS_PATH_MODULES:
        if prefix in p:
            return module_code
    return "production-execution-reporting"


def require_kuaizhizao_productions_access(
    *,
    check_abac: bool = False,
    collection_create_permissions: list[str] | None = None,
    resolve_print: bool = True,
):
    async def dependency(
        request: Request,
        auth: AuthContext = Depends(get_auth_context),
        tenant_id: int = Depends(get_current_tenant),
    ) -> AuthContext:
        module_code = resolve_kuaizhizao_productions_module(request.url.path)
        action = resolve_kuaizhizao_module_action(
            request.method,
            request.url.path,
            module_code=module_code,
            resolve_print=resolve_print,
        )
        if (
            collection_create_permissions
            and (request.method or "").upper() == "POST"
            and action == "create"
        ):
            required = list(collection_create_permissions)
        else:
            required = [build_permission_code("kuaizhizao", module_code, action)]
        await ensure_permission_codes(
            auth,
            tenant_id,
            request,
            required,
            require_all=False,
            check_abac=check_abac,
        )
        auth.tenant_id = tenant_id
        return auth

    return dependency


_WORK_ORDER_PATH_MODULES: tuple[tuple[str, str], ...] = (
    ("/rework-orders", "rework-order"),
)


def resolve_kuaizhizao_work_order_module(path: str) -> str:
    p = (path or "").lower()
    for prefix, module_code in _WORK_ORDER_PATH_MODULES:
        if prefix in p:
            return module_code
    return "work-order"


def require_kuaizhizao_work_order_access(
    *,
    check_abac: bool = False,
    collection_create_permissions: list[str] | None = None,
    resolve_print: bool = True,
):
    async def dependency(
        request: Request,
        auth: AuthContext = Depends(get_auth_context),
        tenant_id: int = Depends(get_current_tenant),
    ) -> AuthContext:
        work_order_id = _extract_work_order_quality_linked_id(request)
        if work_order_id is not None:
            from apps.kuaizhizao.services.kuaizhizao_data_scope import (
                allow_work_order_detail_quality_linked_read,
            )

            if await allow_work_order_detail_quality_linked_read(
                tenant_id,
                auth.user_id,
                work_order_id,
            ):
                auth.tenant_id = tenant_id
                return auth

        path_l = (request.url.path or "").lower().rstrip("/")
        method_u = (request.method or "").upper()
        # 出库 Hub 确认领料策略依赖本接口；仅有 inbound/outbound:read 的仓储角色也应可读
        if method_u == "GET" and path_l.endswith("/work-orders/execution-config"):
            required = [
                build_permission_code("kuaizhizao", "work-order", "read"),
                build_permission_code("kuaizhizao", "inbound", "read"),
                build_permission_code("kuaizhizao", "outbound", "read"),
            ]
            await ensure_permission_codes(
                auth,
                tenant_id,
                request,
                required,
                require_all=False,
                check_abac=check_abac,
            )
            auth.tenant_id = tenant_id
            return auth

        module_code = resolve_kuaizhizao_work_order_module(request.url.path)
        action = resolve_kuaizhizao_module_action(
            request.method,
            request.url.path,
            module_code=module_code,
            resolve_print=resolve_print,
        )
        if (
            collection_create_permissions
            and method_u == "POST"
            and action == "create"
        ):
            required = list(collection_create_permissions)
        else:
            required = [build_permission_code("kuaizhizao", module_code, action)]
        await ensure_permission_codes(
            auth,
            tenant_id,
            request,
            required,
            require_all=False,
            check_abac=check_abac,
        )
        auth.tenant_id = tenant_id
        return auth

    return dependency


_WAREHOUSE_EXECUTION_PATH_MODULES: tuple[tuple[str, str], ...] = (
    ("/inventory/customer-material-registration/mapping-rules", "warehouse-management-barcode-mapping-rules"),
    ("/inventory/customer-material-registration", "warehouse-management-customer-material-registration"),
    ("/inventory-alert-rules", "warehouse-management-inventory-alert"),
    ("/inventory-alerts", "warehouse-management-inventory-alert"),
    ("/inventory-analysis", "warehouse-management-inventory"),
    ("/warehouse-dashboard", "inventory"),
    ("/packing-bindings", "production-execution-packing-binding"),
    ("/packing-binding", "production-execution-packing-binding"),
    ("/production-pickings", "inbound"),
    ("/production-returns", "inbound"),
    ("/other-inbounds", "other-inbound"),
    ("/other-outbounds", "other-outbound"),
    ("/material-borrows", "material-borrow"),
    ("/material-returns", "material-return"),
    ("/finished-goods-receipts", "inbound"),
    ("/semi-finished-goods-receipts", "inbound"),
    ("/sales-deliveries", "outbound"),
    ("/sales-returns", "sales-return"),
    ("/purchase-receipts", "inbound"),
    ("/purchase-returns", "purchase-return"),
    ("/replenishment-suggestions", "warehouse-management-replenishment-suggestions"),
    ("/batching-center", "warehouse-management-batching-center"),
    ("/batching-orders", "warehouse-management-batching-center"),
)


def resolve_kuaizhizao_warehouse_execution_module(path: str) -> str:
    """仓储执行 API 按 URL 前缀映射 manifest 模块。"""
    p = (path or "").lower()
    for prefix, module_code in _WAREHOUSE_EXECUTION_PATH_MODULES:
        if prefix in p:
            return module_code
    return "warehouse-management-inventory"


# 入库 Hub 展示的单据：前端以 inbound:execute 门控「确认入库」，
# 但 URL 映射到子模块且子模块可能未声明 :execute（如 other-inbound）。
_INBOUND_HUB_CONFIRM_ACCEPT_INBOUND_EXECUTE = frozenset({
    "other-inbound",
    "sales-return",
    "material-return",
})


def require_kuaizhizao_warehouse_execution_access(
    *,
    check_abac: bool = False,
    collection_create_permissions: list[str] | None = None,
    resolve_print: bool = True,
):
    async def dependency(
        request: Request,
        auth: AuthContext = Depends(get_auth_context),
        tenant_id: int = Depends(get_current_tenant),
    ) -> AuthContext:
        path_l = (request.url.path or "").lower()
        method_u = (request.method or "").upper()
        module_code = resolve_kuaizhizao_warehouse_execution_module(request.url.path)
        action = resolve_kuaizhizao_module_action(
            request.method,
            request.url.path,
            module_code=module_code,
            resolve_print=resolve_print,
        )
        if (
            collection_create_permissions
            and method_u == "POST"
            and action == "create"
        ):
            required = list(collection_create_permissions)
        elif (
            method_u == "POST"
            and "/production-pickings/" in path_l
            and "/confirm" in path_l
            and action == "execute"
        ):
            required = [
                build_permission_code("kuaizhizao", "inbound", "execute"),
                build_permission_code("kuaizhizao", "outbound", "execute"),
            ]
        elif (
            method_u == "POST"
            and "/confirm" in path_l
            and module_code in _INBOUND_HUB_CONFIRM_ACCEPT_INBOUND_EXECUTE
        ):
            # Hub 确认入库：inbound:execute 与子模块 execute（若已声明）任一即可
            required = [
                build_permission_code("kuaizhizao", "inbound", "execute"),
                build_permission_code("kuaizhizao", module_code, "execute"),
            ]
        elif (
            method_u == "POST"
            and "/inventory/customer-material-registration/" in path_l
            and path_l.rstrip("/").endswith("/process")
        ):
            # Hub 客供确认入库：路径默认 create，与前端 inbound:execute 对齐
            required = [
                build_permission_code("kuaizhizao", "inbound", "execute"),
                build_permission_code(
                    "kuaizhizao",
                    "warehouse-management-customer-material-registration",
                    "execute",
                ),
            ]
        else:
            required = [build_permission_code("kuaizhizao", module_code, action)]
        await ensure_permission_codes(
            auth,
            tenant_id,
            request,
            required,
            require_all=False,
            check_abac=check_abac,
        )
        auth.tenant_id = tenant_id
        return auth

    return dependency
