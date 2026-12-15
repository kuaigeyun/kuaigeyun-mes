"""好力 GO 应用清单契约：组装为定制壳时收起它依赖的通用应用菜单。"""

from core.services.application.enabled_apps import (
    dedicated_shell_hidden_app_codes,
    manifest_hides_required_app_menus,
    read_manifest_data,
    union_dedicated_shell_hide_codes,
)


def test_manifest_hides_required_apps_when_composed():
    assert read_manifest_data("haoligo") is not None
    assert manifest_hides_required_app_menus("haoligo")
    hidden = dedicated_shell_hidden_app_codes("haoligo")
    for code in ("kuaioa", "kuaizhizao", "master-data"):
        assert code in hidden
    assert "haoligo" not in hidden


def test_union_hide_codes_keeps_peer_apps_installed_alongside():
    hidden = dedicated_shell_hidden_app_codes("haoligo")
    union = union_dedicated_shell_hide_codes(
        required_hidden=hidden,
        installed_codes=["kuaizhizao", "kuaioa", "master-data", "kuaipd", "kuaicaiwu", "haoligo"],
        consumer_code="haoligo",
        system_codes=set(),
    )
    assert "kuaipd" in union
    assert "kuaicaiwu" in union
    assert "haoligo" not in union
