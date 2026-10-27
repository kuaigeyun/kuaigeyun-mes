"""将数据接口响应体规范化为同步可用的行字典列表。"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from core.services.data.sync_nested_expand import expand_nested_detail_rows


def _collect_kingdee_error_messages(payload: Any) -> List[str]:
    messages: List[str] = []
    if isinstance(payload, dict):
        result = payload.get("Result") if isinstance(payload.get("Result"), dict) else payload
        if not isinstance(result, dict):
            return messages
        status = result.get("ResponseStatus") or result.get("responseStatus")
        if not isinstance(status, dict):
            return messages
        is_success = status.get("IsSuccess")
        if is_success is None:
            is_success = status.get("isSuccess")
        errors = status.get("Errors") or status.get("errors") or []
        if is_success is False or (isinstance(errors, list) and errors):
            if isinstance(errors, list):
                for item in errors:
                    if isinstance(item, dict):
                        msg = item.get("Message") or item.get("message") or item.get("FieldName")
                        if msg:
                            messages.append(str(msg))
                    elif item:
                        messages.append(str(item))
            if not messages:
                messages.append(str(status.get("MsgCode") or status.get("ErrorCode") or "金蝶查询失败"))
    return messages


def _format_cosmic_gateway_error(error_code: str, message: str) -> str:
    text = str(message or error_code or "苍穹接口返回失败").strip()
    code = str(error_code or "").strip()
    if code == "612" or "查询功能权限" in text or ("无应用" in text and "业务对象" in text):
        hint = (
            " 仓库列表路由是 kapi/v2/sbd/bd_warehouse/getList。"
            "basedata 下的 query/batchQuery 网关返回 2530 路由未找到。"
            "612 是连接器代理用户缺少应用 sbd、业务对象 bd_warehouse 的查询功能权限。"
        )
        if "开放服务云" not in text:
            text = f"{text}{hint}"
    return text


def _raise_if_cosmic_error_payload(body: Any) -> None:
    """苍穹网关失败：禁止把 errorCode/message 外壳当成业务行。

    部分环境失败体只有 errorCode+message、无 status=false（如 612 无查询权限），
    旧逻辑会整包当成 1 行预览数据。
    """
    if not isinstance(body, dict):
        return
    error_code = str(body.get("errorCode") or body.get("error_code") or "").strip()
    status = body.get("status")
    status_ok = status is True or str(status).lower() in {"true", "1", "success"}
    status_false = status is False or str(status).lower() in {"false", "0"}
    success_codes = {"", "0", "success", "SUCCESS"}
    if status_ok:
        return
    # 无失败 status 且无失败码 → 普通业务体；有 612 等码即使无 status 也要拦
    if error_code in success_codes and not status_false:
        return
    msg = _format_cosmic_gateway_error(
        error_code,
        str(body.get("message") or body.get("msg") or ""),
    )
    raise ValueError(msg)


def _raise_if_kingdee_error_payload(body: Any) -> None:
    """金蝶失败时常见为单条 Result/ResponseStatus 对象；禁止当成业务行跳过。"""
    if isinstance(body, list) and body:
        first = body[0]
        if isinstance(first, dict):
            messages = _collect_kingdee_error_messages(first)
            if messages:
                raise ValueError("；".join(messages))
        if isinstance(first, list) and first:
            cell = first[0]
            if isinstance(cell, str) and (
                "无效" in cell or "失败" in cell or "错误" in cell or "Error" in cell
            ):
                raise ValueError(cell)
    if isinstance(body, dict):
        messages = _collect_kingdee_error_messages(body)
        if messages:
            raise ValueError("；".join(messages))


def _extract_array_from_object(payload: Dict[str, Any], *, depth: int = 0) -> Optional[List[Any]]:
    """从苍穹 batchQuery 等嵌套响应中取出行数组（对齐接口测试预览 extractArrayFromObject）。"""
    candidates = ("data", "items", "rows", "records", "Results", "result", "list")
    for key in candidates:
        value = payload.get(key)
        if isinstance(value, list):
            return value
    if depth >= 2:
        return None
    for key in candidates:
        value = payload.get(key)
        if isinstance(value, dict):
            nested = _extract_array_from_object(value, depth=depth + 1)
            if nested is not None:
                return nested
    return None


def normalize_api_body_to_rows(
    body: Any,
    *,
    column_names: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    rows = _normalize_api_body_to_rows_raw(body, column_names=column_names)
    # 苍穹 BOM 等「表头 + entry[]」在解包外壳后仍须摊成扁平行，供字段映射
    return expand_nested_detail_rows(rows)


def _normalize_api_body_to_rows_raw(
    body: Any,
    *,
    column_names: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    if body is None:
        return []
    if isinstance(body, str):
        text = body.strip()
        if not text:
            return []
        try:
            import json

            body = json.loads(text)
        except Exception:
            return [{"value": body}]
    if isinstance(body, dict) and body.get("error"):
        raise ValueError(str(body["error"]))
    _raise_if_kingdee_error_payload(body)
    _raise_if_cosmic_error_payload(body)
    if isinstance(body, list):
        if not body:
            return []
        first = body[0]
        if isinstance(first, list):
            cols = column_names or [f"col_{index}" for index in range(len(first))]
            rows: List[Dict[str, Any]] = []
            for row in body:
                if not isinstance(row, list):
                    continue
                padded = list(row) + [None] * max(0, len(cols) - len(row))
                rows.append(dict(zip(cols, padded[: len(cols)])))
            return rows
        if isinstance(first, dict):
            return [item for item in body if isinstance(item, dict)]
        return [{"value": item} for item in body]
    if isinstance(body, dict):
        nested = _extract_array_from_object(body)
        if nested is not None:
            return _normalize_api_body_to_rows_raw(nested, column_names=column_names)
        return [body]
    return [{"value": body}]