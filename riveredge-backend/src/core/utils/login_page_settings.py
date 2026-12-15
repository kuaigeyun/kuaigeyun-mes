"""登录页左栏视觉层配置校验。"""

from typing import Any, Mapping, Optional


def is_login_visual_layer_enabled(value: Any, *, default: bool = True) -> bool:
    if value is None:
        return default
    return bool(value)


def validate_login_visual_layers(
    decoration_enabled: bool,
    decoration_lottie_enabled: bool,
    background_lines_enabled: bool,
    background_enabled: bool,
    *,
    message: str = "登录页装饰图、动画装饰、装饰线条与背景至少需开启一项",
) -> None:
    if not any(
        (decoration_enabled, decoration_lottie_enabled, background_lines_enabled, background_enabled)
    ):
        raise ValueError(message)


def resolve_login_visual_layers(
    payload: Mapping[str, Any],
    current: Optional[Mapping[str, Any]] = None,
) -> tuple[bool, bool, bool, bool]:
    current = current or {}

    def _flag(key: str) -> bool:
        return is_login_visual_layer_enabled(payload.get(key, current.get(key)))

    return (
        _flag("login_decoration_enabled"),
        _flag("login_decoration_lottie_enabled"),
        _flag("login_background_lines_enabled"),
        _flag("login_background_enabled"),
    )
