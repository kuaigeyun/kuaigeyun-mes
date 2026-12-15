"""站点设置 JSON 合并。

点分键折进嵌套对象，network / security / ui / system 等只合并一层，
避免「network.timeout」和 network.timeout 各写一份，刷新时读到旧的那份。
"""

from __future__ import annotations

from typing import Any, Dict

# 这些键在库里是对象。补丁只带其中一个字段时，保留同对象里的其它字段。
_DEEP_MERGE_KEYS = frozenset(
    {"network", "security", "ui", "system", "theme_config", "user_location"}
)


def fold_dotted_keys(patch: Dict[str, Any]) -> Dict[str, Any]:
    """把 ``network.timeout`` 折成 ``{"network": {"timeout": ...}}``。"""
    nested: Dict[str, Any] = {}
    for key, value in patch.items():
        if isinstance(key, str) and "." in key:
            parts = [part for part in key.split(".") if part]
            if len(parts) < 2:
                _assign(nested, key, value)
                continue
            cursor = nested
            for part in parts[:-1]:
                current = cursor.get(part)
                if not isinstance(current, dict):
                    current = {}
                    cursor[part] = current
                cursor = current
            cursor[parts[-1]] = value
            continue
        _assign(nested, key, value)
    return nested


def _assign(target: Dict[str, Any], key: str, value: Any) -> None:
    existing = target.get(key)
    if isinstance(value, dict) and isinstance(existing, dict):
        merged = dict(existing)
        merged.update(value)
        target[key] = merged
        return
    target[key] = value


def merge_site_settings(base: Dict[str, Any] | None, patch: Dict[str, Any] | None) -> Dict[str, Any]:
    """浅合并补丁；指定对象键再合并一层。点分键先折进对象。"""
    merged: Dict[str, Any] = dict(base or {})
    incoming = fold_dotted_keys(dict(patch or {}))
    for key, value in incoming.items():
        current = merged.get(key)
        if key in _DEEP_MERGE_KEYS and isinstance(value, dict) and isinstance(current, dict):
            layer = dict(current)
            layer.update(value)
            merged[key] = layer
            continue
        merged[key] = value
    return merged
