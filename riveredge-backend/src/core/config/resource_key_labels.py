"""引用资源键（``{app}:{module}``）的中文标签登记。

通用应用的标签由使用方自带（如 KU-AI 的 business_document_labels）；定制应用资源的标签由该应用
在自己的 extension_hooks 导入时经 ``register_app_resource_key_labels`` 登记，供 KU-AI 工具、目录接口等
通用能力按租户已安装应用展示——通用代码里不写定制应用的资源名。
"""

from __future__ import annotations

from typing import Mapping, Optional

from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded

# app_code → {资源键: 中文标签}
_APP_RESOURCE_KEY_LABELS: dict[str, dict[str, str]] = {}


def register_app_resource_key_labels(app_code: str, labels: Mapping[str, str]) -> None:
    """登记某个应用自有引用资源的中文标签；资源键须以 ``{app_code}:`` 开头，同一应用重复登记时整体替换。"""
    owner = (app_code or "").strip().lower()
    if not owner:
        raise ValueError("资源标签登记必须提供 app_code")
    prefix = f"{owner}:"
    registered: dict[str, str] = {}
    for raw_key, raw_label in labels.items():
        key = str(raw_key or "").strip().lower()
        label = str(raw_label or "").strip()
        if not key.startswith(prefix) or not label:
            raise ValueError(f"应用 {owner} 的资源标签登记不合法: {raw_key!r}")
        registered[key] = label
    _APP_RESOURCE_KEY_LABELS[owner] = registered


def app_resource_key_label(resource_key: str) -> Optional[str]:
    """已登记应用的资源键标签；未登记返回 None。"""
    ensure_dedicated_runtime_hooks_loaded()
    key = (resource_key or "").strip().lower()
    for app_labels in _APP_RESOURCE_KEY_LABELS.values():
        if key in app_labels:
            return app_labels[key]
    return None
