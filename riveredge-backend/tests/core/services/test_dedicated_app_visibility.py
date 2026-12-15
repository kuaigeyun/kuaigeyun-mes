"""定制应用可见性：全局未绑定则全员可见；侧栏壳抑制仅对已绑定租户（见 MenuTakeoverService._dedicated_shell_may_apply）。"""

from core.services.application.application_dedicated_binding_service import (
    ApplicationDedicatedBindingService,
)


def test_unbound_globally_visible_to_all_tenants():
    assert ApplicationDedicatedBindingService.is_dedicated_visible_to_tenant(
        "sample-dedicated",
        tenant_bound_codes=set(),
        globally_bound_codes=set(),
    )


def test_bound_globally_only_bound_tenant_sees():
    globally = {"sample-dedicated"}
    assert ApplicationDedicatedBindingService.is_dedicated_visible_to_tenant(
        "sample-dedicated",
        tenant_bound_codes={"sample-dedicated"},
        globally_bound_codes=globally,
    )
    assert not ApplicationDedicatedBindingService.is_dedicated_visible_to_tenant(
        "sample-dedicated",
        tenant_bound_codes=set(),
        globally_bound_codes=globally,
    )


def test_other_app_not_affected_when_one_app_bound():
    globally = {"sample-dedicated"}
    assert ApplicationDedicatedBindingService.is_dedicated_visible_to_tenant(
        "other-dedicated",
        tenant_bound_codes=set(),
        globally_bound_codes=globally,
    )
