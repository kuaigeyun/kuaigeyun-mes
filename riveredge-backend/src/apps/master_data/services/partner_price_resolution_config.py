"""站点级客商取价：销售/采购按优先级尝试历史成交价与价格本，未命中再走物料默认。"""

from __future__ import annotations

from typing import List, Literal

Side = Literal["purchase", "sales"]

PARTNER_PRICE_SOURCE_RECENT = "recent"
PARTNER_PRICE_SOURCE_PRICE_BOOK = "price_book"

_VALID_SOURCES = frozenset({PARTNER_PRICE_SOURCE_RECENT, PARTNER_PRICE_SOURCE_PRICE_BOOK})

DEFAULT_PARTNER_PRICE_SOURCE_ORDER: List[str] = [
    PARTNER_PRICE_SOURCE_RECENT,
    PARTNER_PRICE_SOURCE_PRICE_BOOK,
]

_BOOK_RESOLUTION_STEPS: List[str] = ["book_standard", "book_tier"]

# 兼容旧版三元顺序配置（仅读，供未写入新键的租户推导）
_LEGACY_DEFAULT_ORDER: List[str] = ["recent", "book_standard", "book_tier"]
_VALID_LEGACY_STEPS = frozenset({"recent", "book_standard", "book_tier"})


def normalize_partner_price_resolution_order(raw: object) -> List[str]:
    if isinstance(raw, str) and raw.strip():
        raw = [part.strip() for part in raw.split(",") if part.strip()]
    if not isinstance(raw, list) or len(raw) != 3:
        return list(_LEGACY_DEFAULT_ORDER)
    steps: List[str] = []
    for item in raw:
        key = str(item).strip()
        if key not in _VALID_LEGACY_STEPS:
            return list(_LEGACY_DEFAULT_ORDER)
        steps.append(key)
    if len(set(steps)) != 3:
        return list(_LEGACY_DEFAULT_ORDER)
    return steps


def normalize_partner_price_source(raw: object) -> str | None:
    if raw is None:
        return None
    key = str(raw).strip()
    if key in _VALID_SOURCES:
        return key
    return None


def _fold_legacy_three_step_order(legacy_steps: List[str]) -> List[str]:
    has_recent = "recent" in legacy_steps
    book_indices = [
        i for i, step in enumerate(legacy_steps) if step in ("book_standard", "book_tier")
    ]
    has_book = bool(book_indices)
    if has_recent and not has_book:
        return [PARTNER_PRICE_SOURCE_RECENT]
    if has_book and not has_recent:
        return [PARTNER_PRICE_SOURCE_PRICE_BOOK]
    if not has_recent and not has_book:
        return list(DEFAULT_PARTNER_PRICE_SOURCE_ORDER)
    recent_idx = legacy_steps.index("recent")
    first_book_idx = min(book_indices)
    if recent_idx < first_book_idx:
        return [PARTNER_PRICE_SOURCE_RECENT, PARTNER_PRICE_SOURCE_PRICE_BOOK]
    return [PARTNER_PRICE_SOURCE_PRICE_BOOK, PARTNER_PRICE_SOURCE_RECENT]


def _normalize_partner_price_source_order_list(raw: object) -> List[str] | None:
    if not isinstance(raw, (list, tuple)):
        return None
    steps: List[str] = []
    for item in raw:
        key = str(item).strip()
        if key not in _VALID_SOURCES:
            return None
        if key in steps:
            continue
        steps.append(key)
    if not steps or len(steps) > 2:
        return None
    return steps


def normalize_partner_price_source_order(
    raw: object,
    *,
    legacy_supply_raw: object | None = None,
) -> List[str]:
    """
    读侧归一：合法 string[]、旧 scalar、或无侧别配置时折叠 supply_chain 三档顺序。
    """
    from_list = _normalize_partner_price_source_order_list(raw)
    if from_list is not None:
        return from_list

    scalar = normalize_partner_price_source(raw)
    if scalar:
        return [scalar]

    if legacy_supply_raw is not None:
        legacy_order = normalize_partner_price_resolution_order(legacy_supply_raw)
        return _fold_legacy_three_step_order(legacy_order)

    return list(DEFAULT_PARTNER_PRICE_SOURCE_ORDER)


def expand_partner_price_source_order_to_resolution_steps(source_order: List[str]) -> List[str]:
    """price_book 展开为价本标准/阶梯两步，供 PartnerMaterialPriceResolver 使用。"""
    steps: List[str] = []
    for item in source_order:
        if item == PARTNER_PRICE_SOURCE_RECENT:
            steps.append("recent")
        elif item == PARTNER_PRICE_SOURCE_PRICE_BOOK:
            steps.extend(_BOOK_RESOLUTION_STEPS)
    return steps


def resolve_partner_price_source_order_from_bucket(
    bucket_raw: object | None,
    legacy_supply_raw: object | None,
) -> List[str]:
    """从 sales/purchase 桶读取；桶内无有效配置时仅回退 supply_chain（不静默改已存非法 list）。"""
    if bucket_raw is not None:
        from_list = _normalize_partner_price_source_order_list(bucket_raw)
        if from_list is not None:
            return from_list
        scalar = normalize_partner_price_source(bucket_raw)
        if scalar:
            return [scalar]
        # 桶内有值但无法识别：仍视为已配置侧别，回退默认两段顺序（不写 supply_chain）
        return list(DEFAULT_PARTNER_PRICE_SOURCE_ORDER)
    return normalize_partner_price_source_order(None, legacy_supply_raw=legacy_supply_raw)


async def get_partner_price_resolution_order(tenant_id: int, side: Side) -> List[str]:
    category = "sales" if side == "sales" else "purchase"
    bucket_raw: object | None = None
    legacy_supply_raw: object | None = None
    try:
        from infra.services.business_config_service import BusinessConfigService

        svc = BusinessConfigService()
        config = await svc.get_business_config(tenant_id)
        params = config.get("parameters") or {}
        bucket = params.get(category) or {}
        if isinstance(bucket, dict):
            bucket_raw = bucket.get("partner_price_source") or bucket.get("partnerPriceSource")
        supply = params.get("supply_chain") or {}
        if isinstance(supply, dict):
            legacy_supply_raw = supply.get("partner_price_resolution_order") or supply.get(
                "partnerPriceResolutionOrder"
            )
    except Exception:
        pass

    if bucket_raw is None and legacy_supply_raw is None:
        return expand_partner_price_source_order_to_resolution_steps(
            list(DEFAULT_PARTNER_PRICE_SOURCE_ORDER)
        )

    source_order = resolve_partner_price_source_order_from_bucket(
        bucket_raw,
        legacy_supply_raw,
    )
    return expand_partner_price_source_order_to_resolution_steps(source_order)


async def get_partner_price_resolution_order_legacy(tenant_id: int) -> List[str]:
    """仅供兼容测试或诊断；业务取价须带 side。"""
    return await get_partner_price_resolution_order(tenant_id, "sales")