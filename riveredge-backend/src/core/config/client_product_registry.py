"""平台客户端产品注册表（client_key 唯一真源）。

``DEFAULT_CLIENT_PRODUCTS`` 只保存通用产品；定制应用在自己的 extension_hooks 导入时经
``register_app_client_products`` 登记自己的客户端产品（如客户专属移动端），读取统一走 ``all_client_products``。
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Iterable, Optional, Sequence, Tuple

from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded

CLIENT_KEY_TOUCH_TERMINAL_WINDOWS: str = "touch-terminal-windows"
CLIENT_KEY_TOUCH_TERMINAL_ANDROID: str = "touch-terminal-android"

MOBILE_APP_CLIENT_KIND = "mobile_app"


@dataclass(frozen=True)
class ClientProductSpec:
    client_key: str
    display_name: str
    app_code: str | None
    client_kind: str
    platform_target: str
    supports_ota: bool
    login_tile_slot: str  # none | windows | android
    sort_order: int
    # FCM Android 通知渠道；None 表示推送时不指定 channel_id
    notification_channel_id: Optional[str] = None


DEFAULT_CLIENT_PRODUCTS: Tuple[ClientProductSpec, ...] = (
    ClientProductSpec(
        client_key=CLIENT_KEY_TOUCH_TERMINAL_WINDOWS,
        display_name="触屏工位机终端",
        app_code="kuaizhizao",
        client_kind="touch_terminal",
        platform_target="windows",
        supports_ota=False,
        login_tile_slot="windows",
        sort_order=20,
    ),
    ClientProductSpec(
        client_key=CLIENT_KEY_TOUCH_TERMINAL_ANDROID,
        display_name="移动端 PDA",
        app_code="kuaizhizao",
        client_kind="handheld_pda",
        platform_target="android",
        supports_ota=False,
        login_tile_slot="android",
        sort_order=30,
    ),
)

# app_code → 该应用自有的客户端产品
_APP_CLIENT_PRODUCTS: Dict[str, Tuple[ClientProductSpec, ...]] = {}


def register_app_client_products(app_code: str, products: Sequence[ClientProductSpec]) -> None:
    """登记某个应用自有的客户端产品；产品的 app_code 须为该应用，client_key 不得与已有产品重复。"""
    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("客户端产品登记必须提供 app_code")
    taken = {spec.client_key for spec in DEFAULT_CLIENT_PRODUCTS}
    for other_app, other_products in _APP_CLIENT_PRODUCTS.items():
        if other_app != owner:
            taken.update(spec.client_key for spec in other_products)
    registered: list[ClientProductSpec] = []
    for spec in products:
        if not isinstance(spec, ClientProductSpec):
            raise ValueError(f"应用 {owner} 的客户端产品须为 ClientProductSpec: {spec!r}")
        if spec.app_code != owner:
            raise ValueError(
                f"应用 {owner} 的客户端产品 {spec.client_key} app_code 应为 {owner}，实际为 {spec.app_code}"
            )
        if spec.client_key in taken:
            raise ValueError(f"应用 {owner} 的客户端产品 client_key 与已有产品重复: {spec.client_key}")
        taken.add(spec.client_key)
        registered.append(spec)
    _APP_CLIENT_PRODUCTS[owner] = tuple(registered)


def all_client_products() -> Tuple[ClientProductSpec, ...]:
    """通用产品 + 已登记应用的产品，按 sort_order、client_key 排序。"""
    ensure_dedicated_runtime_hooks_loaded()
    merged: list[ClientProductSpec] = list(DEFAULT_CLIENT_PRODUCTS)
    for app_products in _APP_CLIENT_PRODUCTS.values():
        merged.extend(app_products)
    return tuple(sorted(merged, key=lambda spec: (spec.sort_order, spec.client_key)))


def get_client_product(client_key: str) -> Optional[ClientProductSpec]:
    key = (client_key or "").strip()
    for spec in all_client_products():
        if spec.client_key == key:
            return spec
    return None


def mobile_push_client_products(installed_app_codes: Iterable[str]) -> Tuple[ClientProductSpec, ...]:
    """租户已安装应用名下的移动端产品（站内信推送的目标客户端）。"""
    installed = {str(code).strip() for code in installed_app_codes if code}
    return tuple(
        spec
        for spec in all_client_products()
        if spec.client_kind == MOBILE_APP_CLIENT_KIND and spec.app_code in installed
    )
