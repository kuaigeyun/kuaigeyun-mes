"""
单据打印服务模块

提供业务单据的打印功能，支持使用打印模板渲染单据。

Author: Luigi Lu
Date: 2025-01-01
"""
from apps.common.optional_pro import require_finance_orm, require_pro_orm

import base64
import html as html_lib
import os
import subprocess
import sys
import tempfile
from io import BytesIO
from pathlib import Path
from typing import Optional, Dict, Any, Tuple, List
from datetime import datetime
from decimal import Decimal
from loguru import logger
import asyncio
import uuid as _uuid
import re
from urllib.parse import urlsplit, parse_qs

from core.services.print.print_template_service import PrintTemplateService
from core.schemas.print_template import PrintTemplateRenderRequest
from core.services.i18n.print_localization import PrintLocalization
from core.utils.amount_uppercase_cn import enrich_print_amount_uppercase_fields
from core.services.data.data_dictionary_service import DataDictionaryService
from apps.kuaizhizao.constants.price_type import DEFAULT_SALES_PRICE_TYPE
from apps.kuaizhizao.print.document_qrcode import attach_document_qrcode_fields
from infra.exceptions.exceptions import NotFoundError, ValidationError, BusinessLogicError
from apps.kuaizhizao.services.document_lifecycle_service import _is_approved

from apps.kuaizhizao.models.work_order import WorkOrder
from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
from apps.kuaizhizao.models.outsource_order import OutsourceOrder
from apps.kuaizhizao.models.outsource_work_order import OutsourceWorkOrder
from apps.kuaizhizao.models.production_picking import ProductionPicking
from apps.kuaizhizao.models.production_picking_item import ProductionPickingItem
from apps.kuaizhizao.models.production_return import ProductionReturn
from apps.kuaizhizao.models.production_return_item import ProductionReturnItem
from apps.kuaizhizao.models.finished_goods_receipt import FinishedGoodsReceipt
from apps.kuaizhizao.models.finished_goods_receipt_item import FinishedGoodsReceiptItem
from apps.kuaizhizao.models.semi_finished_goods_receipt import SemiFinishedGoodsReceipt
from apps.kuaizhizao.models.semi_finished_goods_receipt_item import SemiFinishedGoodsReceiptItem
from apps.kuaizhizao.models.sales_delivery import SalesDelivery
from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem
from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
from apps.kuaizhizao.models.purchase_requisition import PurchaseRequisition, PurchaseRequisitionItem
from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
from apps.kuaizhizao.models.payment_application import PaymentApplication, PaymentApplicationLine
from apps.kuaizhizao.models.sales_forecast import SalesForecast
from apps.kuaizhizao.models.sales_order import SalesOrder
from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
from apps.kuaizhizao.models.sales_order_change_order import SalesOrderChangeOrder, SalesOrderChangeItem
from apps.kuaizhizao.models.shipment_notice import ShipmentNotice
from apps.kuaizhizao.models.shipment_notice_item import ShipmentNoticeItem
from apps.kuaizhizao.models.sales_return import SalesReturn
from apps.kuaizhizao.models.sales_return_item import SalesReturnItem
from apps.kuaizhizao.models.other_inbound import OtherInbound
from apps.kuaizhizao.models.other_inbound_item import OtherInboundItem
from apps.kuaizhizao.models.other_outbound import OtherOutbound
from apps.kuaizhizao.models.other_outbound_item import OtherOutboundItem
from apps.kuaizhizao.models.quotation import Quotation
from apps.kuaizhizao.models.sales_review import SalesReview
from apps.kuaizhizao.models.sales_review_item import SalesReviewItem
from apps.kuaizhizao.models.quotation_item import QuotationItem
from apps.kuaizhizao.models.sales_contract import SalesContract
from apps.kuaizhizao.models.sales_contract_item import SalesContractItem
from apps.master_data.models.material import Material
from core.services.file.file_preview_service import FilePreviewService
from core.services.file.file_service import FileService
from apps.kuaizhizao.models.material_borrow import MaterialBorrow
from apps.kuaizhizao.models.material_borrow_item import MaterialBorrowItem
from apps.kuaizhizao.models.material_return import MaterialReturn
from apps.kuaizhizao.models.material_return_item import MaterialReturnItem
from core.utils.timezone_utils import resolve_business_datetime, to_api_isoformat
from core.i18n.bundled_translations import BUNDLED_TRANSLATIONS, DEFAULT_LANGUAGE_CODE
from core.i18n.status_keys import document_status_i18n_key

_FILE_DOWNLOAD_PATH_RE = re.compile(
    r"^/?api/v\d+/core/files/(?P<uuid>[0-9a-fA-F-]{32,36})/download/?$"
)

SALES_CONTRACT_TYPE_PRINT_LABELS = {
    "single": "单次合同",
    "framework": "框架合同",
}

PURCHASE_REQUISITION_SOURCE_TYPE_PRINT_LABELS = {
    "DemandComputation": "需求计算",
    "demand_computation": "需求计算",
}


def _resolve_sales_contract_type_label(value: Any) -> str:
    raw = str(value or "").strip()
    if not raw:
        return ""
    return SALES_CONTRACT_TYPE_PRINT_LABELS.get(raw.lower(), raw)


async def _resolve_print_dictionary_label(tenant_id: int, dictionary_code: str, value: Any) -> str:
    from core.services.data.data_dictionary_service import normalize_dictionary_item_token

    raw = normalize_dictionary_item_token(value)
    if not raw:
        return ""
    label = await DataDictionaryService.resolve_dictionary_label(tenant_id, dictionary_code, value)
    if label and label != raw:
        return label
    system_map = DataDictionaryService.system_dictionary_label_map(dictionary_code)
    if raw in system_map:
        return system_map[raw]
    raw_upper = raw.upper()
    for code, system_label in system_map.items():
        if str(code).upper() == raw_upper:
            return system_label
    return label or raw


def _parse_local_file_download_src(src: str) -> Tuple[str, Optional[int]]:
    """
    判断 <img src="..."> 是否指向后端本地 /api/v{n}/core/files/{uuid}/download 资源。

    返回 (file_uuid, size)：
      - file_uuid 非空表示该 URL 是本地下载链接，可由后端直接读取文件内容内联；
      - size 解析自 query 参数，便于按缩略图大小压缩，控制 PDF 体积；
      - 若不是本地下载 URL，返回 ("", None)。
    """
    if not src:
        return ("", None)
    # 模板渲染后 src 中的 `&` 通常仍以 HTML 实体形式存在（&amp;），需先解码再切 query
    s = html_lib.unescape(src).strip()
    if not s or s.startswith("data:"):
        return ("", None)
    try:
        parts = urlsplit(s)
    except Exception:
        return ("", None)
    path = parts.path or ""
    m = _FILE_DOWNLOAD_PATH_RE.match(path)
    if not m:
        return ("", None)
    file_uuid = m.group("uuid")
    size_val: Optional[int] = None
    if parts.query:
        try:
            qs = parse_qs(parts.query, keep_blank_values=True)
            raw = (qs.get("size") or [None])[0]
            if raw is not None and str(raw).strip():
                size_val = int(str(raw).strip())
        except Exception:
            size_val = None
    return (file_uuid, size_val)


async def _build_image_data_url_for_local_file(
    tenant_id: int, file_uuid: str, size: Optional[int]
) -> str:
    """
    将本地文件 UUID 转换为可直接嵌入 <img src> 的 base64 data URL。
    透明处理 RGBA / RGB / 调色板等图像模式，按 size 缩略以控制 PDF 体积。
    MIME 以 FileService.resolve_download_media_type 为准（修正无扩展名被记成 octet-stream 的图片）；
    仍无法识别时再以 Pillow 打开校验。定位、读取或缩略失败必须暴露。
    """
    try:
        file = await FileService.get_file_by_uuid(tenant_id, file_uuid)
    except Exception as e:
        raise ValidationError(f"打印图片不存在：{file_uuid}") from e
    try:
        raw = await FileService.get_file_content(tenant_id, file_uuid)
    except Exception as e:
        raise ValidationError(f"打印图片读取失败：{file_uuid}") from e

    resolved_mime = FileService.resolve_download_media_type(file, raw)
    if not resolved_mime.startswith("image/"):
        try:
            from PIL import Image

            with Image.open(BytesIO(raw)) as probe:
                probe.load()
            resolved_mime = "image/png"
        except Exception as e:
            raise ValidationError(f"打印引用不是图片：{file_uuid}") from e

    target = size if isinstance(size, int) and size > 0 else 512
    target = max(64, min(target, 1024))

    safety_padding = 2

    try:
        from PIL import Image

        img = Image.open(BytesIO(raw))
        if img.mode in ("RGBA", "LA", "P"):
            img = img.convert("RGBA")
            img.thumbnail((target, target), Image.Resampling.LANCZOS)
            canvas = Image.new(
                "RGBA",
                (img.width + safety_padding * 2, img.height + safety_padding * 2),
                (255, 255, 255, 0),
            )
            canvas.paste(img, (safety_padding, safety_padding), img)
            buf = BytesIO()
            canvas.save(buf, format="PNG", optimize=True)
            mime = "image/png"
        else:
            if img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            img.thumbnail((target, target), Image.Resampling.LANCZOS)
            canvas = Image.new(
                "RGB",
                (img.width + safety_padding * 2, img.height + safety_padding * 2),
                (255, 255, 255),
            )
            canvas.paste(img, (safety_padding, safety_padding))
            buf = BytesIO()
            canvas.save(buf, format="JPEG", quality=85, optimize=True)
            mime = "image/jpeg"
        data = buf.getvalue()
    except Exception as e:
        raise ValidationError(f"打印图片缩略失败：{file_uuid}") from e

    from core.services.pdf.playwright_engine import shrink_data_image_url

    data_url = f"data:{mime};base64,{base64.standard_b64encode(data).decode('ascii')}"
    return shrink_data_image_url(
        data_url,
        max_side=target,
        max_b64_chars=120_000,
        force=True,
    )


_HTML_IMG_TAG_RE = re.compile(
    r"(<img\b[^>]*?\bsrc\s*=\s*)(['\"])(?P<src>.*?)\2",
    flags=re.IGNORECASE | re.DOTALL,
)

_MAX_PRINT_INLINE_IMAGES = 48
_MAX_PRINT_HTML_BYTES = 12 * 1024 * 1024
_PRINT_PDF_TIMEOUT_SEC = 90


# Chromium 启动会 mmap 约 8GiB 虚拟地址（≠ 实际占用 RSS）。对子进程设 RLIMIT_AS
# 极易 SIGTRAP，故默认不限制；隔离靠独立进程 + 超时。
# 若需硬顶：RIVEREDGE_PRINT_AS_LIMIT_GB=16（建议 ≥16；0 或不设=不限制）。
def _print_child_as_limit_bytes() -> int | None:
    raw = os.environ.get("RIVEREDGE_PRINT_AS_LIMIT_GB", "").strip()
    if not raw or raw == "0":
        return None
    try:
        gb = float(raw)
    except ValueError as e:
        raise RuntimeError(
            f"RIVEREDGE_PRINT_AS_LIMIT_GB 无效: {raw!r}（应为正数或 0）"
        ) from e
    if gb <= 0:
        return None
    return int(gb * 1024 * 1024 * 1024)


def _limit_html_to_pdf_child() -> None:
    if os.name != "posix":
        return
    import resource

    limit = _print_child_as_limit_bytes()
    if limit is None:
        return
    resource.setrlimit(resource.RLIMIT_AS, (limit, limit))


def _format_pdf_subprocess_failure(err: str, out: str, returncode: int) -> str:
    """子进程失败信息：优先取 Traceback 最后一行（ExceptionType: message）。"""
    detail = (err or out or f"exit {returncode}").strip()
    if not detail:
        return f"exit {returncode}"
    if "Traceback (most recent call last)" in detail:
        last = next(
            (ln.strip() for ln in reversed(detail.splitlines()) if ln.strip()),
            "",
        )
        if last:
            detail = last
    if len(detail) > 2000:
        return "…" + detail[-1999:]
    return detail


def _print_src_root() -> Path:
    return Path(__file__).resolve().parents[3]


async def _inline_local_file_images_in_html(tenant_id: int, html_string: str) -> str:
    """
    将渲染好的 HTML 中所有指向后端本地下载 URL 的 <img> 替换为 base64 data URL。

    设计器历史上会把 site_logo 等图片以 `/api/v{n}/core/files/{uuid}/download?token=...&size=128`
    的方式硬编码到模板内容里。打印转 PDF 时，Playwright 的 Chromium 进程访问后端可能因
    network/防火墙/CORS/token 过期等原因失败，导致 PDF 中图片裂掉。
    渲染前把这类资源直接内联为 data URL，可避开所有外部依赖，老模板也能稳定打印。
    """
    if not html_string or "<img" not in html_string.lower():
        return html_string

    matches = list(_HTML_IMG_TAG_RE.finditer(html_string))
    if not matches:
        return html_string

    local_keys: list[str] = []
    for m in matches:
        file_uuid, size = _parse_local_file_download_src(m.group("src"))
        if file_uuid:
            local_keys.append(f"{file_uuid}:{size or 0}")
    if len(set(local_keys)) > _MAX_PRINT_INLINE_IMAGES:
        raise ValidationError(
            f"打印图片超过 {_MAX_PRINT_INLINE_IMAGES} 张，请减少单据照片后重试"
        )

    cache: Dict[str, str] = {}
    pieces: list[str] = []
    cursor = 0
    for m in matches:
        src = m.group("src")
        file_uuid, size = _parse_local_file_download_src(src)
        if not file_uuid:
            continue
        cache_key = f"{file_uuid}:{size or 0}"
        data_url = cache.get(cache_key)
        if data_url is None:
            data_url = await _build_image_data_url_for_local_file(tenant_id, file_uuid, size)
            cache[cache_key] = data_url
        pieces.append(html_string[cursor:m.start("src")])
        pieces.append(data_url)
        cursor = m.end("src")
    if cursor == 0:
        return html_string
    pieces.append(html_string[cursor:])
    return "".join(pieces)


def _run_html_to_pdf_subprocess(html_string: str) -> bytes:
    encoded = html_string.encode("utf-8")
    if len(encoded) > _MAX_PRINT_HTML_BYTES:
        raise ValidationError(
            f"打印内容过大（{len(encoded)} 字节），请减少单据照片后重试"
        )
    from core.services.pdf.playwright_engine import apply_usable_playwright_browsers_path

    # 父进程若带了跨机/sandbox 错误路径，纠正后再传给子进程
    apply_usable_playwright_browsers_path()
    src_root = str(_print_src_root())
    env = os.environ.copy()
    env["PYTHONPATH"] = os.pathsep.join(
        [src_root, *(p for p in env.get("PYTHONPATH", "").split(os.pathsep) if p)]
    )
    with tempfile.TemporaryDirectory(prefix="riveredge-print-") as td:
        html_path = Path(td) / "in.html"
        pdf_path = Path(td) / "out.pdf"
        html_path.write_bytes(encoded)
        cmd = [
            sys.executable,
            "-m",
            "apps.kuaizhizao.services.html_to_pdf_engine",
            str(html_path),
            str(pdf_path),
        ]
        run_kwargs: Dict[str, Any] = {
            "capture_output": True,
            "timeout": _PRINT_PDF_TIMEOUT_SEC,
            "env": env,
            "cwd": src_root,
        }
        if os.name == "posix":
            run_kwargs["preexec_fn"] = _limit_html_to_pdf_child
        try:
            proc = subprocess.run(cmd, **run_kwargs)
        except subprocess.TimeoutExpired as e:
            raise BusinessLogicError(
                f"打印 PDF 超时（{_PRINT_PDF_TIMEOUT_SEC} 秒），请减少单据照片后重试"
            ) from e
        if proc.returncode != 0:
            err = (proc.stderr or b"").decode("utf-8", errors="replace").strip()
            out = (proc.stdout or b"").decode("utf-8", errors="replace").strip()
            detail = _format_pdf_subprocess_failure(err, out, proc.returncode)
            raise BusinessLogicError(f"打印 PDF 失败：{detail}")
        if not pdf_path.is_file() or pdf_path.stat().st_size <= 0:
            raise BusinessLogicError("打印 PDF 未生成文件")
        return pdf_path.read_bytes()


async def _html_to_pdf_bytes(html_string: str, *, tenant_id: Optional[int] = None) -> Tuple[bytes, str]:
    """将完整 HTML 转为 PDF。Chromium 只在独立子进程里启动。"""
    prepared_html = html_string
    if tenant_id is not None:
        prepared_html = await _inline_local_file_images_in_html(tenant_id, html_string)
    try:
        pdf = await asyncio.to_thread(_run_html_to_pdf_subprocess, prepared_html)
    except (ValidationError, BusinessLogicError):
        raise
    except Exception as e:
        logger.exception("打印 PDF 子进程失败")
        raise BusinessLogicError(
            f"打印失败：{type(e).__name__}: {e}"
        ) from e
    return pdf, "playwright"


html_to_pdf_bytes = _html_to_pdf_bytes


def _quotation_formal_print_allowed(
    quotation: Quotation,
    *,
    audit_required: bool = True,
    allow_print_unaudited: bool = True,
) -> bool:
    """正式对外报价 PDF：与 document_action_policy 一致。"""
    from apps.kuaizhizao.services.document_action_policy import derive_quotation_capabilities
    from apps.kuaizhizao.services.document_action_policy.print_unaudited_gate import (
        apply_print_unaudited_gate_to_capabilities,
    )

    caps = derive_quotation_capabilities(quotation, audit_required=audit_required)
    caps = apply_print_unaudited_gate_to_capabilities(
        caps, quotation, allow_print_unaudited=allow_print_unaudited
    )
    return caps.print_formal.allowed


def _sales_order_print_allowed(
    order: SalesOrder,
    *,
    allow_print_unaudited: bool = True,
) -> bool:
    """销售订单打印：与 document_action_policy 一致。"""
    from apps.kuaizhizao.services.document_action_policy import derive_sales_order_capabilities
    from apps.kuaizhizao.services.document_action_policy.print_unaudited_gate import (
        apply_print_unaudited_gate_to_capabilities,
    )

    caps = derive_sales_order_capabilities(order)
    caps = apply_print_unaudited_gate_to_capabilities(
        caps, order, allow_print_unaudited=allow_print_unaudited
    )
    return caps.print.allowed


def _sales_contract_formal_print_allowed(contract: SalesContract) -> bool:
    """销售合同 PDF：支持任意业务状态打印（用于预览）。"""
    return True


def _first_material_image_ref_for_print(images: Any) -> Tuple[str, str]:
    """
    解析物料 images 的首个引用。
    返回 (kind, value)：kind 为 'http' | 'uuid' | ''；value 为 URL 或文件 UUID。
    """
    if not images:
        return ("", "")
    first: Any = None
    if isinstance(images, str):
        first = images.strip()
    elif isinstance(images, list) and len(images) > 0:
        first = images[0]
    if first is None:
        return ("", "")
    if isinstance(first, dict):
        u = first.get("url") or first.get("src") or first.get("path") or first.get("uuid") or first.get("id")
        first = u
    if not isinstance(first, str):
        return ("", "")
    s = first.strip()
    if not s:
        return ("", "")
    if s.startswith("http://") or s.startswith("https://"):
        return ("http", s)
    return ("uuid", s)


async def _material_image_data_url_for_pdfme(tenant_id: int, images: Any) -> str:
    """
    pdfme 在浏览器内 fetch 下载 URL 易受鉴权/代理影响；打印变量内直接嵌 data URL，避免二次请求。
    缩略后垫成 256 正方形白底居中，明细图片列观感整齐。
    """
    kind, ref = _first_material_image_ref_for_print(images)
    if kind == "http" and ref:
        return ref
    if kind != "uuid" or not ref:
        return ""
    try:
        file = await FileService.get_file_by_uuid(tenant_id, ref)
    except Exception as e:
        logger.debug("pdfme 嵌图：无法解析文件记录 uuid={} err={}", ref, e)
        return ""
    try:
        raw = await FileService.get_file_content(tenant_id, ref)
    except Exception as e:
        logger.warning("pdfme 嵌图读取失败 uuid={}: {}", ref, e)
        return ""
    resolved_mime = FileService.resolve_download_media_type(file, raw)
    if not resolved_mime.startswith("image/"):
        try:
            from PIL import Image

            with Image.open(BytesIO(raw)) as probe:
                probe.load()
        except Exception:
            return ""
    try:
        from PIL import Image

        side = 256
        img = Image.open(BytesIO(raw))
        has_alpha = img.mode in ("RGBA", "LA", "P")
        if has_alpha:
            img = img.convert("RGBA")
            img.thumbnail((side, side), Image.Resampling.LANCZOS)
            canvas = Image.new("RGBA", (side, side), (255, 255, 255, 0))
            canvas.paste(
                img,
                ((side - img.width) // 2, (side - img.height) // 2),
                img,
            )
            buf = BytesIO()
            canvas.save(buf, format="PNG", optimize=True)
            buf.seek(0)
            out = buf.getvalue()
            mime = "image/png"
        else:
            if img.mode == "P":
                img = img.convert("RGB")
            elif img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            img.thumbnail((side, side), Image.Resampling.LANCZOS)
            canvas = Image.new("RGB", (side, side), (255, 255, 255))
            canvas.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
            buf = BytesIO()
            canvas.save(buf, format="JPEG", quality=85, optimize=True)
            buf.seek(0)
            out = buf.getvalue()
            mime = "image/jpeg"
    except Exception as e:
        logger.warning("pdfme 嵌图缩略失败，回退原图: {}", e)
        out = raw
        mime = resolved_mime if resolved_mime.startswith("image/") else "image/jpeg"
        if not mime.startswith("image/"):
            return ""

    b64 = base64.standard_b64encode(out).decode("ascii")
    return f"data:{mime};base64,{b64}"


def _is_uuid_like(value: str) -> bool:
    try:
        _uuid.UUID(value)
        return True
    except Exception:
        return False


async def _resolve_site_image_setting_for_print(tenant_id: int, setting_key: str) -> str:
    """
    解析站点图片类配置（site_logo / company_seal 等）为可打印值：
    - 优先返回 data URL（UUID 文件）
    - 其次返回 http(s)/data URL 原值（data URL 过大则缩略，避免 Playwright Target crashed）
    - 其他格式返回空串
    """
    try:
        from core.services.pdf.playwright_engine import shrink_data_image_url
        from core.services.system.site_setting_service import SiteSettingService
        from infra.config.infra_config import infra_settings as settings

        site_settings = await SiteSettingService.get_settings_with_platform_fallback(tenant_id)
        raw = str((site_settings or {}).get(setting_key) or "").strip()
        if not raw:
            return ""
        if raw.startswith("data:image/"):
            return shrink_data_image_url(raw, max_side=384, max_b64_chars=120_000)
        if raw.startswith("http://") or raw.startswith("https://"):
            file_uuid, size = _parse_local_file_download_src(raw)
            if file_uuid:
                data_url = await _build_image_data_url_for_local_file(
                    tenant_id, file_uuid, size
                )
                return shrink_data_image_url(
                    data_url, max_side=384, max_b64_chars=120_000
                )
            return raw
        if raw.startswith("/"):
            base_url = settings.BASE_URL
            if not base_url:
                host = "localhost" if settings.HOST == "0.0.0.0" else settings.HOST
                base_url = f"http://{host}:{settings.PORT}"
            return f"{base_url}{raw}"
        if _is_uuid_like(raw):
            data_url = await _material_image_data_url_for_pdfme(tenant_id, raw)
            return data_url or ""
        return ""
    except Exception as e:
        logger.warning("解析打印图片配置失败 tenant_id={} key={}: {}", tenant_id, setting_key, e)
        return ""


async def _resolve_company_logo_for_print(tenant_id: int) -> str:
    return await _resolve_site_image_setting_for_print(tenant_id, "site_logo")


async def _resolve_company_seal_for_print(tenant_id: int) -> str:
    return await _resolve_site_image_setting_for_print(tenant_id, "company_seal")


async def _resolve_site_name_for_print(tenant_id: int) -> str:
    """打印表头站点名（站点设置 site_name，含平台级回退）。"""
    try:
        from core.services.system.site_setting_service import SiteSettingService

        site_settings = await SiteSettingService.get_settings_with_platform_fallback(tenant_id)
        return str((site_settings or {}).get("site_name") or "").strip()
    except Exception as e:
        logger.warning("解析打印站点名失败 tenant_id={}: {}", tenant_id, e)
        return ""


async def _resolve_company_profile_for_print(tenant_id: int) -> Dict[str, str]:
    """连枝横类纸面抬头：组织名、地址、联系方式、简介。"""
    try:
        from core.services.system.site_setting_service import SiteSettingService

        site_settings = await SiteSettingService.get_settings_with_platform_fallback(tenant_id)
        settings = site_settings if isinstance(site_settings, dict) else {}
        company_name = str(
            settings.get("organization_name") or settings.get("site_name") or ""
        ).strip()
        return {
            "company_name": company_name,
            "company_address": str(settings.get("organization_address") or "").strip(),
            "company_contact_info": str(settings.get("contact_info") or "").strip(),
            "company_description": str(settings.get("description") or "").strip(),
        }
    except Exception as e:
        logger.warning("解析打印公司抬头失败 tenant_id={}: {}", tenant_id, e)
        return {
            "company_name": "",
            "company_address": "",
            "company_contact_info": "",
            "company_description": "",
        }


_PARTNER_INVOICE_TYPE_PRINT_LABELS = {
    "digital_vat_special": "数电票（增值税专用发票）",
    "digital_vat_ordinary": "数电票（增值税普通发票）",
}

_PARTNER_TAXPAYER_TYPE_PRINT_LABELS = {
    "general": "一般纳税人",
    "small_scale": "小规模纳税人",
    "non_enterprise": "非企业单位",
}

_CUSTOMER_INVOICE_PRINT_FIELD_KEYS = (
    "tax_registration_no",
    "invoice_title",
    "invoice_address",
    "invoice_phone",
    "invoice_bank_name",
    "invoice_bank_account",
    "invoice_type_code",
    "invoice_type",
    "taxpayer_type_code",
    "taxpayer_type",
    "invoice_bank_info",
    "invoice_address_phone",
)


def _empty_customer_invoice_print_fields() -> Dict[str, str]:
    return {key: "" for key in _CUSTOMER_INVOICE_PRINT_FIELD_KEYS}


def _join_print_text(*parts: Any) -> str:
    chunks = [str(part).strip() for part in parts if part is not None and str(part).strip()]
    return " ".join(chunks)


async def _resolve_customer_invoice_print_fields(
    tenant_id: int,
    customer_id: Optional[int],
) -> Dict[str, str]:
    """从客户主数据开票资料补齐打印变量（销售订单/销售合同）。"""
    if not customer_id:
        return _empty_customer_invoice_print_fields()

    from apps.master_data.models.customer import Customer

    customer = await Customer.get_or_none(
        tenant_id=tenant_id,
        id=int(customer_id),
        deleted_at__isnull=True,
    )
    if not customer:
        return _empty_customer_invoice_print_fields()

    invoice_type_code = str(getattr(customer, "invoice_type_code", None) or "").strip()
    taxpayer_type_code = str(getattr(customer, "taxpayer_type_code", None) or "").strip()
    invoice_address = str(getattr(customer, "invoice_address", None) or "").strip()
    invoice_phone = str(getattr(customer, "invoice_phone", None) or "").strip()
    bank_name = str(getattr(customer, "invoice_bank_name", None) or "").strip()
    bank_account = str(getattr(customer, "invoice_bank_account", None) or "").strip()
    invoice_title = str(getattr(customer, "invoice_title", None) or "").strip()
    if not invoice_title:
        invoice_title = str(getattr(customer, "name", None) or "").strip()

    return {
        "tax_registration_no": str(getattr(customer, "tax_registration_no", None) or "").strip(),
        "invoice_title": invoice_title,
        "invoice_address": invoice_address,
        "invoice_phone": invoice_phone,
        "invoice_bank_name": bank_name,
        "invoice_bank_account": bank_account,
        "invoice_type_code": invoice_type_code,
        "invoice_type": _PARTNER_INVOICE_TYPE_PRINT_LABELS.get(invoice_type_code, invoice_type_code),
        "taxpayer_type_code": taxpayer_type_code,
        "taxpayer_type": _PARTNER_TAXPAYER_TYPE_PRINT_LABELS.get(taxpayer_type_code, taxpayer_type_code),
        "invoice_bank_info": _join_print_text(bank_name, bank_account),
        "invoice_address_phone": _join_print_text(invoice_address, invoice_phone),
    }


_BUYER_LATIN_CODE_RE = re.compile(r"^[A-Za-z]{1,12}$")
_BUYER_EMBEDDED_LATIN_RE = re.compile(r"\b([A-Z]{2,12})\b")
_BUYER_ORG_NAME_SUFFIXES = (
    "股份有限公司",
    "有限责任公司",
    "有限公司",
)


def _strip_org_name_suffix_for_pinyin(text: str) -> str:
    core = str(text or "").strip()
    if not core:
        return ""
    for suffix in _BUYER_ORG_NAME_SUFFIXES:
        if core.endswith(suffix) and len(core) > len(suffix):
            return core[: -len(suffix)].strip()
    return core


def _text_to_pinyin_initials_upper(text: str, *, strip_org_suffix: bool) -> str:
    from core.utils.search_utils import get_pinyin_initials

    base = _strip_org_name_suffix_for_pinyin(text) if strip_org_suffix else str(text or "").strip()
    if not base:
        return ""
    initials = get_pinyin_initials(base)
    if initials:
        return initials
    if re.fullmatch(r"[A-Za-z0-9]+", base):
        return base.upper()
    return ""


def _pick_buyer_header_initials_from_text(short: str, title: str, name: str) -> str:
    """合同买方抬头：拉丁简称优先；否则汉语拼音首字母（大写）。"""
    for candidate in (short, title, name):
        if not candidate:
            continue
        if _BUYER_LATIN_CODE_RE.fullmatch(candidate):
            return candidate.upper()
    for candidate in (short, title, name):
        upper = candidate.upper()
        match = _BUYER_EMBEDDED_LATIN_RE.search(upper)
        if match:
            return str(match.group(1))
    for raw, strip_suffix in ((short, False), (title, True), (name, True)):
        initials = _text_to_pinyin_initials_upper(raw, strip_org_suffix=strip_suffix)
        if initials:
            return initials
    return ""


def _pick_buyer_header_initials_from_customer(customer: Any) -> str:
    short = str(getattr(customer, "short_name", None) or "").strip()
    title = str(getattr(customer, "invoice_title", None) or "").strip()
    name = str(getattr(customer, "name", None) or "").strip()
    return _pick_buyer_header_initials_from_text(short, title, name)


async def _resolve_contract_buyer_header_initials(
    tenant_id: int,
    *,
    sales_order_id: Optional[int],
    sales_delivery_id: Optional[int],
    customer_id: Optional[int],
    customer_name: Optional[str] = None,
) -> str:
    """合同买方抬头（有合同时取合同客户，否则送货单客户）。"""
    from apps.master_data.models.customer import Customer

    resolved_order_id = int(sales_order_id) if sales_order_id else None
    if not resolved_order_id and sales_delivery_id:
        delivery = await SalesDelivery.get_or_none(
            tenant_id=tenant_id,
            id=int(sales_delivery_id),
            deleted_at__isnull=True,
        )
        if delivery and getattr(delivery, "sales_order_id", None):
            resolved_order_id = int(delivery.sales_order_id)

    contract_customer_id: Optional[int] = None
    if resolved_order_id:
        order = await SalesOrder.get_or_none(
            tenant_id=tenant_id,
            id=resolved_order_id,
            deleted_at__isnull=True,
        )
        if order and getattr(order, "contract_id", None):
            contract = await SalesContract.get_or_none(
                tenant_id=tenant_id,
                id=int(order.contract_id),
                deleted_at__isnull=True,
            )
            if contract:
                contract_customer_id = int(contract.customer_id)
        if not customer_id and order and getattr(order, "customer_id", None):
            customer_id = int(order.customer_id)

    target_id = contract_customer_id or (int(customer_id) if customer_id else None)
    if not target_id:
        snap = str(customer_name or "").strip()
        return _pick_buyer_header_initials_from_text("", "", snap) if snap else ""
    customer = await Customer.get_or_none(
        tenant_id=tenant_id,
        id=target_id,
        deleted_at__isnull=True,
    )
    if not customer:
        snap = str(customer_name or "").strip()
        return _pick_buyer_header_initials_from_text("", "", snap) if snap else ""
    return _pick_buyer_header_initials_from_customer(customer)


def _site_date_slash_label(raw: Any) -> str:
    """纸面送货日期：YYYY/MM/DD（连枝横送货单）。"""
    dotted = _site_date_dot_label(raw)
    return dotted.replace(".", "/") if dotted else ""


def _site_date_dot_label(raw: Any) -> str:
    if raw is None:
        return ""
    from datetime import date, datetime as dt

    if isinstance(raw, date) and not isinstance(raw, dt):
        return raw.strftime("%Y.%m.%d")
    if isinstance(raw, dt):
        if raw.tzinfo is not None:
            from core.utils.timezone_utils import to_site_date

            return to_site_date(raw).strftime("%Y.%m.%d")
        return raw.strftime("%Y.%m.%d")
    text = str(raw).strip()
    if len(text) >= 10 and text[4:5] in "-/":
        normalized = text[:10].replace("/", "-")
        parts = normalized.split("-")
        if len(parts) == 3:
            return f"{parts[0]}.{parts[1]}.{parts[2]}"
    return text


async def _resolve_delivery_date_label_for_chenao(tenant_id: int, notice: Any) -> str:
    """送货日期：计划送达、发出、出库、订单交期、创建（站点日历日）。"""
    planned = getattr(notice, "planned_delivery_date", None)
    if planned is not None:
        return _site_date_dot_label(planned)
    sent = getattr(notice, "sent_at", None)
    if sent is not None:
        return _site_date_dot_label(sent)
    delivery_id = getattr(notice, "sales_delivery_id", None)
    if delivery_id:
        sd = await SalesDelivery.get_or_none(
            tenant_id=tenant_id,
            id=int(delivery_id),
            deleted_at__isnull=True,
        )
        if sd and getattr(sd, "delivery_time", None):
            return _site_date_dot_label(sd.delivery_time)
    order_id = getattr(notice, "sales_order_id", None)
    if order_id:
        order = await SalesOrder.get_or_none(
            tenant_id=tenant_id,
            id=int(order_id),
            deleted_at__isnull=True,
        )
        if order and getattr(order, "delivery_date", None):
            return _site_date_dot_label(order.delivery_date)
    return _site_date_dot_label(getattr(notice, "created_at", None))


def _format_sales_contract_terms_for_print(contract_terms: Any) -> str:
    """
    将销售合同条款快照格式化为可打印文本，避免直接渲染出 Python/JSON 结构。
    大条款序号使用中文：一、二、三、…
    """
    from core.utils.chinese_numeral import int_to_chinese_simple

    if contract_terms is None:
        return ""

    if isinstance(contract_terms, str):
        return contract_terms.strip()

    entries: list[Any]
    if isinstance(contract_terms, list):
        entries = contract_terms
    elif isinstance(contract_terms, dict):
        entries = [contract_terms]
    else:
        return str(contract_terms)

    chunks: list[str] = []
    for idx, entry in enumerate(entries, start=1):
        if hasattr(entry, "model_dump"):
            entry = entry.model_dump()
        if not isinstance(entry, dict):
            text = str(entry).strip()
            if text:
                chunks.append(text)
            continue

        term_name = str(entry.get("term_name") or "").strip()
        content = str(entry.get("content") or entry.get("template_content") or "").strip()
        if not content:
            continue

        if term_name:
            chunks.append(f"{int_to_chinese_simple(idx)}、{term_name}\n{content}")
        else:
            chunks.append(content)

    return "\n\n".join(chunks).strip()


class DocumentPrintService:
    """单据打印服务"""

    async def _maybe_stamp_quotation_formal(
        self, tenant_id: int, document_type: str, document_id: int
    ) -> None:
        """报价单首次成功走打印流程时记录正式文档生成时间（含默认模板路径）。"""
        if document_type != "quotation":
            return
        await Quotation.filter(
            tenant_id=tenant_id,
            id=document_id,
            deleted_at__isnull=True,
            formal_document_generated_at__isnull=True,
        ).update(formal_document_generated_at=resolve_business_datetime())

    # 单据类型到模板代码的映射
    DOCUMENT_TEMPLATE_CODES = {
        "work_order": "WORK_ORDER_PRINT",
        "outsource_order": "OUTSOURCE_ORDER_PRINT",
        "outsource_work_order": "OUTSOURCE_WORK_ORDER_PRINT",
        "production_picking": "PRODUCTION_PICKING_PRINT",
        "production_return": "PRODUCTION_RETURN_PRINT",
        "finished_goods_receipt": "FINISHED_GOODS_RECEIPT_PRINT",
        "semi_finished_goods_receipt": "SEMI_FINISHED_GOODS_RECEIPT_PRINT",
        "sales_delivery": "SALES_DELIVERY_PRINT",
        "purchase_order": "PURCHASE_ORDER_PRINT",
        "purchase_requisition": "PURCHASE_REQUISITION_PRINT",
        "payment_application": "PAYMENT_APPLICATION_PRINT",
        "finance_payment": "FINANCE_PAYMENT_PRINT",
        "fund_transfer": "FUND_TRANSFER_PRINT",
        "other_expense": "OTHER_EXPENSE_PRINT",
        "purchase_receipt": "PURCHASE_RECEIPT_PRINT",
        "sales_forecast": "SALES_FORECAST_PRINT",
        "sales_order": "SALES_ORDER_PRINT",
        "other_inbound": "OTHER_INBOUND_PRINT",
        "other_outbound": "OTHER_OUTBOUND_PRINT",
        "quotation": "QUOTATION_PRINT",
        "sales_review": "SALES_REVIEW_PRINT",
        "sales_contract": "SALES_CONTRACT_PRINT",
        "material_borrow": "MATERIAL_BORROW_PRINT",
        "material_return": "MATERIAL_RETURN_PRINT",
        "delivery_notice": "DELIVERY_NOTICE_PRINT",
        "product_quality_certificate": "PRODUCT_QUALITY_CERTIFICATE_PRINT",
        "equipment_card": "EQUIPMENT_CARD_PRINT",
        "mold_card": "MOLD_CARD_PRINT",
    }

    @staticmethod
    async def _resolve_print_numeric_formatters(tenant_id: int) -> Dict[str, Any]:
        """打印数量/单价/金额：跟随配置中心 common.*_decimal_places（禁止裸 str(Decimal)）。

        约定：单价默认 4 位、金额/税额默认 2 位；明细列 precision 与此对齐。
        """
        from core.utils.amount_precision import format_business_amount
        from core.utils.price_precision import format_business_price
        from core.utils.quantity_precision import format_business_quantity
        from infra.services.business_config_service import BusinessConfigService

        cfg = BusinessConfigService()
        qty_places = await cfg.get_quantity_decimal_places(tenant_id)
        price_places = await cfg.get_price_decimal_places(tenant_id)
        amount_places = await cfg.get_amount_decimal_places(tenant_id)

        def _is_blank_or_zero(value: Any) -> bool:
            if value is None:
                return True
            raw = str(value).strip()
            if raw in {"", "0", "0.0", "0.00", "0.000", "0.0000", "0.000000"}:
                return True
            try:
                return Decimal(raw.replace(",", "")) == 0
            except Exception:
                return False

        def fmt_qty(value: Any, *, blank_if_empty: bool = True) -> str:
            if value is None or (isinstance(value, str) and not value.strip()):
                return "" if blank_if_empty else format_business_quantity(0, qty_places)
            return format_business_quantity(value, qty_places)

        def fmt_price(value: Any, *, blank_zero: bool = False) -> str:
            if value is None or (isinstance(value, str) and not str(value).strip()):
                return ""
            if blank_zero and _is_blank_or_zero(value):
                return ""
            return format_business_price(value, price_places)

        def fmt_amount(value: Any, *, blank_zero: bool = False) -> str:
            if value is None or (isinstance(value, str) and not str(value).strip()):
                return ""
            if blank_zero and _is_blank_or_zero(value):
                return ""
            return format_business_amount(value, amount_places)

        return {
            "fmt_qty": fmt_qty,
            "fmt_price": fmt_price,
            "fmt_amount": fmt_amount,
            "quantity_decimal_places": qty_places,
            "price_decimal_places": price_places,
            "amount_decimal_places": amount_places,
        }

    @staticmethod
    async def _find_print_template(
        tenant_id: int,
        *,
        template_uuid: Optional[str] = None,
        template_code: Optional[str] = None,
        document_type: Optional[str] = None,
    ):
        """按 uuid / base code / document_type 解析模板（兼容 _001 后缀）。"""
        from core.models.print_template import PrintTemplate

        if template_uuid:
            return await PrintTemplate.filter(
                tenant_id=tenant_id,
                uuid=template_uuid,
                is_active=True,
                deleted_at__isnull=True,
            ).first()

        base_codes: list[str] = []
        if template_code:
            base_codes.append(str(template_code).strip().upper())
        elif document_type:
            mapped = DocumentPrintService.DOCUMENT_TEMPLATE_CODES.get(document_type)
            if mapped:
                base_codes.append(mapped)

        for base in base_codes:
            exact = await PrintTemplate.filter(
                tenant_id=tenant_id,
                code=base,
                is_active=True,
                deleted_at__isnull=True,
            ).first()
            if exact:
                return exact
            prefixed = (
                await PrintTemplate.filter(
                    tenant_id=tenant_id,
                    code__startswith=f"{base}_",
                    is_active=True,
                    deleted_at__isnull=True,
                )
                .order_by("-is_default", "-created_at")
                .first()
            )
            if prefixed:
                return prefixed

        if document_type:
            default_tpl = await PrintTemplate.filter(
                tenant_id=tenant_id,
                config__contains={"document_type": document_type},
                is_active=True,
                deleted_at__isnull=True,
                is_default=True,
            ).first()
            if default_tpl:
                return default_tpl
            return (
                await PrintTemplate.filter(
                    tenant_id=tenant_id,
                    config__contains={"document_type": document_type},
                    is_active=True,
                    deleted_at__isnull=True,
                )
                .order_by("-created_at")
                .first()
            )
        return None

    _PURCHASE_RECEIPT_ASSET_TEMPLATE_CODES = (
        "PURCHASE_RECEIPT_PRINT_003",
        "PURCHASE_RECEIPT_ASSET_PRINT_001",
    )
    _PURCHASE_RECEIPT_STANDARD_TEMPLATE_CODES = (
        "PURCHASE_RECEIPT_PRINT_001",
    )

    @classmethod
    async def _resolve_purchase_receipt_print_template_code(
        cls,
        tenant_id: int,
        document_data: Dict[str, Any],
    ) -> Optional[str]:
        """资产/标准采购入库：按订单类型优先专用模板；未选手动模板时才生效。"""
        order_type = str(document_data.get("order_type") or "").strip()
        if order_type in {"资产采购", "asset", "ASSET"}:
            codes = cls._PURCHASE_RECEIPT_ASSET_TEMPLATE_CODES
        elif order_type in {"标准采购", "standard", "STANDARD"}:
            codes = cls._PURCHASE_RECEIPT_STANDARD_TEMPLATE_CODES
        else:
            return None
        for code in codes:
            tpl = await cls._find_print_template(tenant_id, template_code=code)
            if tpl:
                return str(tpl.code)
        return None

    async def _ensure_delivery_notice_chenao_print_fields(
        self,
        tenant_id: int,
        document_data: Dict[str, Any],
    ) -> None:
        """宸澳纸质送货单：渲染前补齐收货单位与送货日期（兼容旧进程未热加载的字段）。"""
        need_unit = not str(document_data.get("receiving_unit") or "").strip()
        need_date = not str(document_data.get("delivery_date_label") or "").strip()
        if need_unit:
            initials = await _resolve_contract_buyer_header_initials(
                tenant_id,
                sales_order_id=document_data.get("sales_order_id"),
                sales_delivery_id=document_data.get("sales_delivery_id"),
                customer_id=document_data.get("customer_id"),
                customer_name=document_data.get("customer_name"),
            )
            document_data["receiving_unit_initials"] = initials
            document_data["customer_short_name"] = initials
            document_data["receiving_unit"] = initials
        if need_date:
            from apps.kuaizhizao.models.delivery_notice import DeliveryNotice

            notice_id = int(document_data.get("document_id") or 0)
            if notice_id > 0:
                notice = await DeliveryNotice.get_or_none(
                    tenant_id=tenant_id, id=notice_id, deleted_at__isnull=True
                )
                if notice:
                    document_data["delivery_date_label"] = await _resolve_delivery_date_label_for_chenao(
                        tenant_id, notice
                    )

    async def _ensure_sales_delivery_lianzhi_print_fields(
        self,
        tenant_id: int,
        document_data: Dict[str, Any],
    ) -> None:
        """连枝横销售出库纸质送货单：补齐公司抬头与送货日期。"""
        from apps.kuaizhizao.print.sales_delivery_lianzhi_print import (
            LIANZHI_PAPER_ADDRESS_LINE,
            LIANZHI_PAPER_BUSINESS_LINE,
            LIANZHI_PAPER_COMPANY_NAME,
            LIANZHI_PAPER_CONTACT_LINE,
        )

        profile = await _resolve_company_profile_for_print(tenant_id)
        paper_defaults = {
            "company_name": LIANZHI_PAPER_COMPANY_NAME,
            "company_address": LIANZHI_PAPER_ADDRESS_LINE,
            "company_contact_info": LIANZHI_PAPER_CONTACT_LINE,
            "company_description": LIANZHI_PAPER_BUSINESS_LINE,
        }
        for key, value in profile.items():
            if value and not str(document_data.get(key) or "").strip():
                document_data[key] = value
        for key, value in paper_defaults.items():
            if not str(document_data.get(key) or "").strip():
                document_data[key] = value
        if not str(document_data.get("delivery_date_label") or "").strip():
            for key in ("delivery_time", "delivery_date", "created_at"):
                raw = document_data.get(key)
                if raw:
                    document_data["delivery_date_label"] = _site_date_slash_label(raw)
                    break
            if not str(document_data.get("delivery_date_label") or "").strip():
                delivery_id = int(document_data.get("document_id") or 0)
                if delivery_id > 0:
                    sd = await SalesDelivery.get_or_none(
                        tenant_id=tenant_id, id=delivery_id, deleted_at__isnull=True
                    )
                    if sd:
                        if sd.delivery_time:
                            document_data["delivery_date_label"] = _site_date_slash_label(
                                sd.delivery_time
                            )
                        elif sd.created_at:
                            document_data["delivery_date_label"] = _site_date_slash_label(
                                sd.created_at
                            )

    @classmethod
    async def _resolve_delivery_notice_print_template_code(cls, tenant_id: int) -> Optional[str]:
        """租户已安装宸澳送货单模板时优先使用该版式（含 _001 后缀码）。"""
        from core.models.print_template import PrintTemplate
        from apps.kuaizhizao.print.delivery_notice_chenao_print import (
            DELIVERY_NOTICE_CHENAO_PRINT_CODE,
        )

        base = DELIVERY_NOTICE_CHENAO_PRINT_CODE
        tpl = await cls._find_print_template(tenant_id, template_code=base)
        if tpl:
            return str(tpl.code)
        prefixed = (
            await PrintTemplate.filter(
                tenant_id=tenant_id,
                code__startswith=f"{base}_",
                is_active=True,
                deleted_at__isnull=True,
            )
            .order_by("-is_default", "-updated_at")
            .first()
        )
        if prefixed:
            return str(prefixed.code)
        return None

    async def _finalize_print_payload(
        self,
        *,
        tenant_id: Optional[int] = None,
        document_type: str,
        document_id: int,
        template_code: Optional[str],
        html_content: str,
        output_format: str,
        message: str,
        pdf_engine_used: Optional[str] = None,
    ) -> Dict[str, Any]:
        """统一在 HTML 成稿后按 output_format 返回 html 或 base64 PDF。

        HTML 预览/浏览器打印同样须内联本地下载图：文件 download 已强制
        access_token / preview token，裸 ``/core/files/{uuid}/download`` 无法被 ``<img>`` 加载。
        """
        of = (output_format or "html").lower()
        if of == "pdf":
            pdf_bytes, actual_engine = await _html_to_pdf_bytes(html_content, tenant_id=tenant_id)
            return {
                "success": True,
                "document_type": document_type,
                "document_id": document_id,
                "template_code": template_code,
                "output_format": "pdf",
                "content": base64.b64encode(pdf_bytes).decode("ascii"),
                "content_encoding": "base64",
                "mime_type": "application/pdf",
                "pdf_engine_used": actual_engine,
                "message": message,
            }
        prepared_html = html_content
        if tenant_id is not None and html_content:
            prepared_html = await _inline_local_file_images_in_html(tenant_id, html_content)
        return {
            "success": True,
            "document_type": document_type,
            "document_id": document_id,
            "template_code": template_code,
            "output_format": "html",
            "content": prepared_html,
            "pdf_engine_used": pdf_engine_used or "html",
            "message": message,
        }

    async def print_document(
        self,
        tenant_id: int,
        document_type: str,
        document_id: int,
        template_code: Optional[str] = None,
        template_uuid: Optional[str] = None,
        output_format: str = "html"
    ) -> Dict[str, Any]:
        """
        打印单据

        Args:
            tenant_id: 租户ID
            document_type: 单据类型
            document_id: 单据ID
            template_code: 模板代码（可选，与 template_uuid 二选一）
            template_uuid: 模板UUID（可选，优先于 template_code）
            output_format: 输出格式（html/pdf）

        Returns:
            Dict: 打印结果
        """
        i18n = await PrintLocalization.for_tenant(tenant_id)
        document_data = await self._get_document_data(tenant_id, document_type, document_id, i18n=i18n)
        from apps.kuaizhizao.services.document_action_policy.print_unaudited_gate import (
            assert_allow_print_unaudited_or_raise,
        )
        from apps.kuaizhizao.services.document_action_policy.types import (
            CAPABILITY_REASON_MESSAGES,
        )

        await assert_allow_print_unaudited_or_raise(
            tenant_id,
            document_data,
            default_message=CAPABILITY_REASON_MESSAGES.get(
                "document.print.unaudited_denied",
                "未审核单据不可打印（系统参数已关闭未审核打印）",
            ),
        )
        try:
            from apps.kuaizhizao.services.print_template_presets import (
                upgrade_print_numeric_column_precision,
                upgrade_print_sign_field_bindings,
                upgrade_print_site_name_header,
            )

            await upgrade_print_site_name_header(tenant_id)
            await upgrade_print_sign_field_bindings(tenant_id)
            await upgrade_print_numeric_column_precision(tenant_id)
        except Exception as e:
            logger.warning("打印模板签核/数值小数位升级失败 tenant={}: {}", tenant_id, e)
        try:
            from apps.kuaizhizao.services.print_template_presets import (
                upgrade_kingdee_bill_no_print_fields,
            )

            await upgrade_kingdee_bill_no_print_fields(tenant_id)
        except Exception as e:
            logger.warning("打印模板补金蝶单号失败 tenant={}: {}", tenant_id, e)
        if document_type == "purchase_requisition":
            try:
                from apps.kuaizhizao.services.print_template_presets import (
                    upgrade_purchase_requisition_print_line_no,
                )

                await upgrade_purchase_requisition_print_line_no(tenant_id)
            except Exception as e:
                logger.warning("采购申请打印补行号失败 tenant={}: {}", tenant_id, e)
        if document_type == "payment_application":
            try:
                from apps.kuaizhizao.services.print_template_presets import (
                    upgrade_payment_application_print_template,
                )

                await upgrade_payment_application_print_template(tenant_id)
            except Exception as e:
                logger.warning("付款申请打印模板升级失败 tenant={}: {}", tenant_id, e)
        if document_type == "purchase_order":
            try:
                from apps.kuaizhizao.services.print_template_presets import (
                    upgrade_purchase_order_print_tax_inclusive_amount,
                )

                await upgrade_purchase_order_print_tax_inclusive_amount(tenant_id)
            except Exception as e:
                logger.warning("采购订单打印补含税金额失败 tenant={}: {}", tenant_id, e)
        if document_type == "other_expense":
            try:
                from apps.kuaizhizao.services.print_template_presets import (
                    upgrade_other_expense_print_detail_columns,
                )

                await upgrade_other_expense_print_detail_columns(tenant_id)
            except Exception as e:
                logger.warning(
                    "其他费用支出打印明细列序升级失败 tenant={}: {}", tenant_id, e
                )
        if document_type == "quotation":
            try:
                from apps.kuaizhizao.services.print_template_presets import (
                    upgrade_quotation_print_valid_until,
                )

                await upgrade_quotation_print_valid_until(tenant_id)
            except Exception as e:
                logger.warning("报价单打印补有效期失败 tenant={}: {}", tenant_id, e)
        if document_type == "delivery_notice":
            try:
                from apps.kuaizhizao.services.print_template_presets import (
                    upgrade_delivery_notice_chenao_print_templates,
                )

                await upgrade_delivery_notice_chenao_print_templates(tenant_id)
            except Exception as e:
                logger.warning("宸澳送货单打印模板同步失败 tenant={}: {}", tenant_id, e)
        if document_type == "sales_delivery":
            try:
                from apps.kuaizhizao.services.print_template_presets import (
                    upgrade_sales_delivery_lianzhi_print_templates,
                    upgrade_sales_delivery_print_002_paper_templates,
                )

                await upgrade_sales_delivery_print_002_paper_templates(tenant_id)
                # 连枝横须在 002 之后，确保租户 2 等默认落在 SALES_DELIVERY_PRINT_LIANZHI
                await upgrade_sales_delivery_lianzhi_print_templates(tenant_id)
            except Exception as e:
                logger.warning("销售出库送货单模板同步失败 tenant={}: {}", tenant_id, e)
        if (
            document_type == "purchase_receipt"
            and not template_uuid
            and not template_code
        ):
            resolved = await self._resolve_purchase_receipt_print_template_code(
                tenant_id,
                document_data,
            )
            if resolved:
                template_code = resolved
        if (
            document_type == "delivery_notice"
            and not template_uuid
            and not template_code
        ):
            resolved_dn = await self._resolve_delivery_notice_print_template_code(tenant_id)
            if resolved_dn:
                template_code = resolved_dn
        return await self._render_prepared_document(
            tenant_id=tenant_id,
            document_type=document_type,
            document_id=document_id,
            document_data=document_data,
            template_code=template_code,
            template_uuid=template_uuid,
            output_format=output_format,
            i18n=i18n,
        )

    async def print_equipment_cards(
        self,
        tenant_id: int,
        equipment_uuids: list[str],
        template_code: Optional[str] = None,
        template_uuid: Optional[str] = None,
        output_format: str = "html",
    ) -> Dict[str, Any]:
        """批量打印设备标识卡（统一走打印模板渲染）。"""
        uuids = [str(u).strip() for u in equipment_uuids if str(u).strip()]
        if not uuids:
            raise ValidationError("请选择要打印的设备")
        i18n = await PrintLocalization.for_tenant(tenant_id)
        document_data = await self._format_equipment_cards_data(tenant_id, uuids, i18n)
        first_id = int(document_data.get("document_id") or 0)
        return await self._render_prepared_document(
            tenant_id=tenant_id,
            document_type="equipment_card",
            document_id=first_id,
            document_data=document_data,
            template_code=template_code,
            template_uuid=template_uuid,
            output_format=output_format,
            i18n=i18n,
        )

    async def print_mold_cards(
        self,
        tenant_id: int,
        mold_uuids: list[str],
        template_code: Optional[str] = None,
        template_uuid: Optional[str] = None,
        output_format: str = "html",
    ) -> Dict[str, Any]:
        """批量打印模具卡（统一走打印模板渲染）。"""
        uuids = [str(u).strip() for u in mold_uuids if str(u).strip()]
        if not uuids:
            raise ValidationError("请选择要打印的模具")
        i18n = await PrintLocalization.for_tenant(tenant_id)
        document_data = await self._format_mold_cards_data(tenant_id, uuids, i18n)
        first_id = int(document_data.get("document_id") or 0)
        return await self._render_prepared_document(
            tenant_id=tenant_id,
            document_type="mold_card",
            document_id=first_id,
            document_data=document_data,
            template_code=template_code,
            template_uuid=template_uuid,
            output_format=output_format,
            i18n=i18n,
        )

    async def _render_prepared_document(
        self,
        *,
        tenant_id: int,
        document_type: str,
        document_id: int,
        document_data: Dict[str, Any],
        template_code: Optional[str] = None,
        template_uuid: Optional[str] = None,
        output_format: str = "html",
        i18n: PrintLocalization | None = None,
    ) -> Dict[str, Any]:
        """在已准备好的单据变量上查找模板并渲染（html/pdf）。"""
        loc = i18n or await PrintLocalization.for_tenant(tenant_id)
        document_data["print_time"] = loc.format_datetime(resolve_business_datetime()) or resolve_business_datetime().strftime("%Y-%m-%d %H:%M")
        if not str(document_data.get("site_name") or "").strip():
            document_data["site_name"] = await _resolve_site_name_for_print(tenant_id)
        if not document_data.get("company_logo"):
            document_data["company_logo"] = await _resolve_company_logo_for_print(tenant_id)
        if not document_data.get("logo") and document_data.get("company_logo"):
            document_data["logo"] = document_data["company_logo"]
        if not document_data.get("company_seal"):
            document_data["company_seal"] = await _resolve_company_seal_for_print(tenant_id)
        enrich_print_amount_uppercase_fields(document_data)
        if document_type == "delivery_notice":
            await self._ensure_delivery_notice_chenao_print_fields(tenant_id, document_data)
        if document_type == "sales_delivery":
            from apps.kuaizhizao.print.sales_delivery_lianzhi_print import LIANZHI_PRINT_TENANT_IDS

            if int(tenant_id) in LIANZHI_PRINT_TENANT_IDS:
                await self._ensure_sales_delivery_lianzhi_print_fields(tenant_id, document_data)

        try:
            if template_uuid or template_code:
                template = await self._find_print_template(
                    tenant_id,
                    template_uuid=template_uuid,
                    template_code=template_code,
                    document_type=document_type,
                )
            else:
                template = await self._find_print_template(
                    tenant_id,
                    document_type=document_type,
                )
                if template:
                    template_code = template.code
                else:
                    template_code = self.DOCUMENT_TEMPLATE_CODES.get(document_type)
                    if not template_code:
                        raise ValidationError(f"未找到单据类型 {document_type} 的默认打印模板")

            if not template:
                logger.warning(f"未找到打印模板 {template_code}，使用默认格式")
                res = await self._generate_default_print(
                    document_type, document_data, "html"
                )
                await self._maybe_stamp_quotation_formal(
                    tenant_id, document_type, document_id
                )
                return await self._finalize_print_payload(
                    tenant_id=tenant_id,
                    document_type=document_type,
                    document_id=document_id,
                    template_code=template_code,
                    html_content=res.get("content", ""),
                    output_format=output_format,
                    message=res.get("message", "使用默认格式打印"),
                )
        except Exception as e:
            logger.error(f"获取打印模板失败: {e}")
            res = await self._generate_default_print(
                document_type, document_data, "html"
            )
            await self._maybe_stamp_quotation_formal(
                tenant_id, document_type, document_id
            )
            return await self._finalize_print_payload(
                tenant_id=tenant_id,
                document_type=document_type,
                document_id=document_id,
                template_code=template_code,
                html_content=res.get("content", ""),
                output_format=output_format,
                message=res.get("message", "使用默认格式打印"),
            )

        from core.services.print.template_renderer import is_pdfme_template

        if is_pdfme_template(template.content or ""):
            logger.info(
                "打印模板 %s 为 pdfme，降级为服务端默认模板渲染",
                template_code or getattr(template, "code", None) or template.uuid,
            )
            fallback = await self._generate_default_print(
                document_type=document_type,
                document_data=document_data,
                output_format="html",
            )
            await self._maybe_stamp_quotation_formal(
                tenant_id, document_type, document_id
            )
            return await self._finalize_print_payload(
                tenant_id=tenant_id,
                document_type=document_type,
                document_id=document_id,
                template_code=template_code or getattr(template, "code", None),
                html_content=fallback.get("content", ""),
                output_format=output_format,
                message="pdfme 模板已降级为服务端默认模板渲染",
            )

        render_request = PrintTemplateRenderRequest(
            data=document_data,
            output_format="html",
            async_execution=False
        )

        render_result = await PrintTemplateService.render_print_template(
            tenant_id=tenant_id,
            uuid=str(template.uuid),
            data=render_request
        )

        if document_type == "quotation" and render_result.get("success", True):
            await self._maybe_stamp_quotation_formal(
                tenant_id, document_type, document_id
            )

        return await self._finalize_print_payload(
            tenant_id=tenant_id,
            document_type=document_type,
            document_id=document_id,
            template_code=template_code or getattr(template, "code", None),
            html_content=render_result.get("content", ""),
            output_format=output_format,
            message="打印成功",
        )

    async def get_document_variables_for_print(
        self,
        tenant_id: int,
        document_type: str,
        document_id: int,
    ) -> Dict[str, Any]:
        """与 `print_document` / HTML 模板渲染共用 `_get_document_data`，供 print-variables API 调试预览。"""
        document_data = await self._get_document_data(tenant_id, document_type, document_id)
        enrich_print_amount_uppercase_fields(document_data)
        return document_data

    async def _finalize_print_context(
        self,
        tenant_id: int,
        document_type: str,
        document_id: int,
        document: Any,
        data: Dict[str, Any],
    ) -> Dict[str, Any]:
        out = attach_document_qrcode_fields(
            document_type=document_type,
            document=document,
            data=data,
        )
        from apps.kuaizhizao.services.kingdee_push_bill_resolver import (
            KINGDEE_PRINT_SOURCE_TYPES,
            resolve_kingdee_push_bill_no,
        )

        if document_type in KINGDEE_PRINT_SOURCE_TYPES:

            bill_no = await resolve_kingdee_push_bill_no(
                tenant_id, document_type, int(document_id)
            )
            out = {**out, "kingdee_bill_no": bill_no or ""}
        return out

    async def _get_document_data(
        self,
        tenant_id: int,
        document_type: str,
        document_id: int,
        *,
        i18n: PrintLocalization | None = None,
    ) -> Dict[str, Any]:
        """获取单据数据"""
        loc = i18n or await PrintLocalization.for_tenant(tenant_id)
        if document_type == "work_order":
            document = await WorkOrder.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"工单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_work_order_data(document, loc)
            )

        elif document_type == "outsource_order":
            document = await OutsourceOrder.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"工序委外单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_outsource_order_data(document, loc)
            )

        elif document_type == "outsource_work_order":
            document = await OutsourceWorkOrder.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"工单委外单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document,
                await self._format_outsource_work_order_data(document, loc),
            )
        
        elif document_type == "production_picking":
            document = await ProductionPicking.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"生产领料单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_production_picking_data(document)
            )
        
        elif document_type == "production_return":
            document = await ProductionReturn.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"生产退料单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_production_return_data(document)
            )
        
        elif document_type == "finished_goods_receipt":
            document = await FinishedGoodsReceipt.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"成品入库单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_finished_goods_receipt_data(document)
            )

        elif document_type == "semi_finished_goods_receipt":
            document = await SemiFinishedGoodsReceipt.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"半成品入库单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_semi_finished_goods_receipt_data(document)
            )
        
        elif document_type == "sales_delivery":
            document = await SalesDelivery.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"销售出库单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_sales_delivery_data(document)
            )
        
        elif document_type == "purchase_order":
            document = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"采购单不存在: {document_id}")
            return await self._format_purchase_order_data(document, loc)

        elif document_type == "purchase_requisition":
            document = await PurchaseRequisition.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"采购申请不存在: {document_id}")
            return await self._format_purchase_requisition_data(document, loc)

        elif document_type == "payment_application":
            from apps.kuaizhizao.services.document_action_policy.payment_application import (
                assert_payment_application_capability,
            )

            document = await PaymentApplication.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"付款申请不存在: {document_id}")
            assert_payment_application_capability(document, "print")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document,
                await self._format_payment_application_data(document, loc),
            )

        elif document_type == "finance_payment":
            require_finance_orm()
            from apps.kuaizhizao.finance.models.payment import Payment as FinancePayment

            document = await FinancePayment.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"付款单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document,
                await self._format_finance_payment_data(document, loc),
            )

        elif document_type == "fund_transfer":
            require_finance_orm()
            from apps.kuaizhizao.finance.models.fund_transfer import FundTransfer

            document = await FundTransfer.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"资金调拨单不存在: {document_id}")
            return await self._finalize_print_context(
                tenant_id,
                document_type,
                document_id,
                document,
                await self._format_fund_transfer_data(document, loc),
            )

        elif document_type == "other_expense":
            from apps.kuaizhizao.models.other_voucher import OtherExpense
            from apps.kuaizhizao.services.document_action_policy.other_expense import (
                assert_other_expense_capability,
            )

            document = await OtherExpense.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"其他费用支出不存在: {document_id}")
            assert_other_expense_capability(document, "print")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document,
                await self._format_other_expense_data(document, loc),
            )

        elif document_type == "purchase_receipt":
            document = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"采购入库单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_purchase_receipt_data(document)
            )
        
        elif document_type == "sales_forecast":
            document = await SalesForecast.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"销售预测不存在: {document_id}")
            return await self._format_sales_forecast_data(document)
        
        elif document_type == "sales_order":
            document = await SalesOrder.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"销售订单不存在: {document_id}")
            from infra.services.business_config_service import BusinessConfigService
            from apps.kuaizhizao.services.document_action_policy.types import (
                CAPABILITY_REASON_MESSAGES,
            )

            allow_print_unaudited = await BusinessConfigService().get_allow_print_unaudited(
                tenant_id
            )
            if not _sales_order_print_allowed(
                document, allow_print_unaudited=allow_print_unaudited
            ):
                raise BusinessLogicError(
                    CAPABILITY_REASON_MESSAGES.get(
                        "document.print.unaudited_denied",
                        "未审核单据不可打印（系统参数已关闭未审核打印）",
                    )
                )
            return await self._format_sales_order_data(document, loc)

        elif document_type == "sales_order_change":
            document = await SalesOrderChangeOrder.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"销售变更单不存在: {document_id}")
            return await self._format_sales_order_change_data(document)

        elif document_type == "shipment_notice":
            document = await ShipmentNotice.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"发货通知单不存在: {document_id}")
            return await self._format_shipment_notice_data(document)

        elif document_type == "sales_return":
            document = await SalesReturn.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"销售退货单不存在: {document_id}")
            return await self._format_sales_return_data(document)
        
        elif document_type == "other_inbound":
            document = await OtherInbound.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"其他入库单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_other_inbound_data(document)
            )
        
        elif document_type == "other_outbound":
            document = await OtherOutbound.get_or_none(tenant_id=tenant_id, id=document_id)
            if not document:
                raise NotFoundError(f"其他出库单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_other_outbound_data(document)
            )
        
        elif document_type == "sales_review":
            document = await SalesReview.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"订单评审不存在: {document_id}")
            return await self._format_sales_review_data(document)

        elif document_type == "quotation":
            document = await Quotation.get_or_none(tenant_id=tenant_id, id=document_id, deleted_at__isnull=True)
            if not document:
                raise NotFoundError(f"报价单不存在: {document_id}")
            from infra.services.business_config_service import BusinessConfigService
            from apps.kuaizhizao.services.document_action_policy import derive_quotation_capabilities
            from apps.kuaizhizao.services.document_action_policy.types import (
                CAPABILITY_REASON_MESSAGES,
            )

            audit_required = await BusinessConfigService().check_audit_required(
                tenant_id, "quotation"
            )
            allow_print_unaudited = await BusinessConfigService().get_allow_print_unaudited(
                tenant_id
            )
            from apps.kuaizhizao.services.document_action_policy.print_unaudited_gate import (
                apply_print_unaudited_gate_to_capabilities,
            )

            caps = derive_quotation_capabilities(
                document,
                audit_required=audit_required,
            )
            caps = apply_print_unaudited_gate_to_capabilities(
                caps,
                document,
                allow_print_unaudited=allow_print_unaudited,
            )
            print_cap = caps.print_formal
            if not print_cap.allowed:
                raise BusinessLogicError(
                    CAPABILITY_REASON_MESSAGES.get(
                        print_cap.reason or "",
                        print_cap.reason or "正式报价单当前状态不可打印",
                    )
                )
            return await self._format_quotation_data(document)

        elif document_type == "sales_contract":
            document = await SalesContract.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"销售合同不存在: {document_id}")
            if not _sales_contract_formal_print_allowed(document):
                raise BusinessLogicError("正式销售合同需在审核通过且已生效后方可打印")
            return await self._format_sales_contract_data(document)
        
        elif document_type == "material_borrow":
            document = await MaterialBorrow.get_or_none(tenant_id=tenant_id, id=document_id, deleted_at__isnull=True)
            if not document:
                raise NotFoundError(f"借料单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_material_borrow_data(document)
            )
        
        elif document_type == "material_return":
            document = await MaterialReturn.get_or_none(tenant_id=tenant_id, id=document_id, deleted_at__isnull=True)
            if not document:
                raise NotFoundError(f"还料单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_material_return_data(document)
            )
        
        elif document_type == "delivery_notice":
            from apps.kuaizhizao.models.delivery_notice import DeliveryNotice
            document = await DeliveryNotice.get_or_none(tenant_id=tenant_id, id=document_id, deleted_at__isnull=True)
            if not document:
                raise NotFoundError(f"送货单不存在: {document_id}")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document, await self._format_delivery_notice_data(document)
            )

        elif document_type == "product_quality_certificate":
            from apps.kuaizhizao.models.finished_goods_inspection import FinishedGoodsInspection
            inspection = await FinishedGoodsInspection.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not inspection:
                raise NotFoundError(f"成品检验单不存在: {document_id}")
            if inspection.quality_status != "合格":
                raise BusinessLogicError("只有合格的成品检验单才能打印合格证")
            if not inspection.certificate_issued:
                raise BusinessLogicError("请先出具合格证后再打印")
            return await self._format_product_quality_certificate_data(inspection)

        elif document_type == "equipment_card":
            from apps.kuaizhizao.models.equipment import Equipment

            equipment = await Equipment.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not equipment:
                raise NotFoundError(f"设备不存在: {document_id}")
            return await self._format_equipment_cards_data(
                tenant_id, [str(equipment.uuid)], loc
            )

        elif document_type == "mold_card":
            from apps.kuaizhizao.models.mold import Mold

            mold = await Mold.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not mold:
                raise NotFoundError(f"模具不存在: {document_id}")
            return await self._format_mold_cards_data(
                tenant_id, [str(mold.uuid)], loc
            )

        elif document_type == "eight_d_report":
            from apps.kuaizhizao.models.quality_8d_report import Quality8DReport
            from apps.kuaizhizao.services.document_action_policy.eight_d_report import (
                assert_eight_d_report_capability,
            )

            document = await Quality8DReport.get_or_none(
                tenant_id=tenant_id, id=document_id, deleted_at__isnull=True
            )
            if not document:
                raise NotFoundError(f"8D 报告不存在: {document_id}")
            assert_eight_d_report_capability(document, "print")
            return await self._finalize_print_context(
            tenant_id,
            document_type,
            document_id,
                document,
                await self._format_eight_d_report_data_async(tenant_id, document, loc),
            )

        else:
            raise ValidationError(f"不支持的单据类型: {document_type}")

    async def _format_outsource_order_data(
        self, order: OutsourceOrder, i18n: PrintLocalization
    ) -> Dict[str, Any]:
        """格式化工序委外单打印数据。"""
        fmt = await self._resolve_print_numeric_formatters(order.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        fmt_qty = fmt["fmt_qty"]
        product_name = ""
        material_spec = ""
        unit = "件"
        from apps.kuaizhizao.models.work_order import WorkOrder

        work_order = await WorkOrder.get_or_none(
            tenant_id=order.tenant_id, id=int(order.work_order_id)
        )
        if work_order:
            product_name = str(work_order.product_name or "").strip()
            if work_order.product_id:
                from apps.master_data.models.material import Material

                material = await Material.get_or_none(
                    tenant_id=order.tenant_id, id=int(work_order.product_id)
                )
                if material:
                    material_spec = str(getattr(material, "specification", None) or "").strip()
                    base_unit = str(getattr(material, "base_unit", None) or "").strip()
                    if base_unit:
                        unit = base_unit
        qty_text = fmt_qty(order.outsource_quantity)
        delivery_text = i18n.format_datetime(order.planned_end_date) if order.planned_end_date else ""
        note_text = str(order.remarks or "").strip()
        items = [
            {
                "line_no": 1,
                "product_name": product_name,
                "material_spec": material_spec,
                "operation_name": order.operation_name,
                "unit": unit,
                "quantity": qty_text,
                "delivery_date": delivery_text,
                "notes": note_text,
            }
        ]
        return {
            "document_type": "outsource_order",
            "code": order.code,
            "work_order_code": order.work_order_code,
            "operation_code": order.operation_code,
            "operation_name": order.operation_name,
            "supplier_code": order.supplier_code,
            "supplier_name": order.supplier_name,
            "outsource_quantity": str(order.outsource_quantity),
            "received_quantity": str(order.received_quantity),
            "unit_price": fmt_price(order.unit_price),
            "total_amount": fmt_amount(order.total_amount),
            "planned_start_date": i18n.format_datetime(order.planned_start_date),
            "planned_end_date": delivery_text,
            "status": i18n.document_status(order.status),
            "status_code": order.status,
            "remarks": order.remarks,
            "created_by_name": order.created_by_name,
            "created_at": i18n.format_datetime(order.created_at),
            "product_name": product_name,
            "material_spec": material_spec,
            "unit": unit,
            "total_quantity": qty_text,
            "items": items,
        }

    async def _format_outsource_work_order_data(
        self, order: OutsourceWorkOrder, i18n: PrintLocalization
    ) -> Dict[str, Any]:
        """格式化工单委外单打印数据。"""
        fmt = await self._resolve_print_numeric_formatters(order.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        return {
            "document_type": "outsource_work_order",
            "code": order.code,
            "name": order.name,
            "product_code": order.product_code,
            "product_name": order.product_name,
            "quantity": str(order.quantity),
            "supplier_code": order.supplier_code,
            "supplier_name": order.supplier_name,
            "outsource_operation": order.outsource_operation,
            "unit_price": fmt_price(order.unit_price),
            "total_amount": fmt_amount(order.total_amount),
            "priority": order.priority,
            "planned_start_date": i18n.format_datetime(order.planned_start_date),
            "planned_end_date": i18n.format_datetime(order.planned_end_date),
            "status": i18n.document_status(order.status),
            "status_code": order.status,
            "remarks": order.remarks,
            "created_by_name": order.created_by_name,
            "created_at": i18n.format_datetime(order.created_at),
        }

    async def _work_order_print_operations(self, work_order: WorkOrder) -> list:
        """工单打印工序：主单无工序时汇总拆分子工单工序（主单 status=split 时主单工序已归档）。"""
        ops_rows = await WorkOrderOperation.filter(
            work_order_id=work_order.id, deleted_at__isnull=True
        ).order_by("sequence")
        if ops_rows:
            return list(ops_rows)
        if (work_order.status or "") != "split" or work_order.id is None:
            return []
        children = await WorkOrder.filter(
            tenant_id=work_order.tenant_id,
            parent_work_order_id=int(work_order.id),
            deleted_at__isnull=True,
        ).order_by("code")
        merged: list = []
        for child in children:
            child_ops = await WorkOrderOperation.filter(
                work_order_id=child.id, deleted_at__isnull=True
            ).order_by("sequence")
            merged.extend(child_ops)
        return merged

    async def _format_work_order_data(self, work_order: WorkOrder, i18n: PrintLocalization) -> Dict[str, Any]:
        """格式化工单数据，包含工序列表"""
        operations = await self._work_order_print_operations(work_order)

        data: Dict[str, Any] = {
            "document_type": "work_order",
            "code": work_order.code,
            "name": work_order.name,
            "product_code": work_order.product_code,
            "product_name": work_order.product_name,
            "quantity": str(work_order.quantity),
            "status": i18n.document_status(work_order.status),
            "status_code": work_order.status,
            "production_mode": work_order.production_mode,
            "workshop_name": work_order.workshop_name,
            "work_center_name": work_order.work_center_name,
            "planned_start_date": i18n.format_datetime(work_order.planned_start_date),
            "planned_end_date": i18n.format_datetime(work_order.planned_end_date),
            "priority": work_order.priority,
            "remarks": work_order.remarks,
            "created_by_name": work_order.created_by_name,
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=work_order.tenant_id,
                entity_type="work_order",
                entity_id=work_order.id,
                fallback=getattr(work_order, "reviewer_name", None),
            ),
            "created_at": i18n.format_datetime(work_order.created_at),
        }

        ops_list = []
        for op in operations:
            op_name = op.operation_name
            if (work_order.status or "") == "split" and op.work_order_id != work_order.id:
                wo_code = getattr(op, "work_order_code", None) or ""
                if wo_code:
                    op_name = f"[{wo_code}] {op_name}"
            ops_list.append({
                "operation_code": op.operation_code,
                "operation_name": op_name,
                "sequence": op.sequence,
                "status": i18n.operation_status(op.status),
                "status_code": op.status,
                "workshop_name": op.workshop_name,
                "work_center_name": op.work_center_name,
                "planned_start_date": i18n.format_datetime(op.planned_start_date),
                "planned_end_date": i18n.format_datetime(op.planned_end_date),
                "actual_start_date": i18n.format_datetime(op.actual_start_date),
                "actual_end_date": i18n.format_datetime(op.actual_end_date),
                "completed_quantity": str(op.completed_quantity) if op.completed_quantity is not None else "",
                "qualified_quantity": str(op.qualified_quantity) if op.qualified_quantity is not None else "",
                "unqualified_quantity": str(op.unqualified_quantity) if op.unqualified_quantity is not None else "",
                "assigned_worker_name": op.assigned_worker_name,
                "assigned_equipment_name": op.assigned_equipment_name,
                "remarks": op.remarks,
            })
        data["operations"] = ops_list

        material_spec = ""
        material_model = ""
        product_id = getattr(work_order, "product_id", None)
        if product_id:
            from apps.master_data.models.material import Material

            material = await Material.get_or_none(
                tenant_id=work_order.tenant_id, id=int(product_id)
            )
            if material:
                material_spec = str(getattr(material, "specification", None) or "").strip()
                material_model = str(getattr(material, "model", None) or "").strip()
        process_chunks: list[str] = []
        for op in operations:
            name = str(getattr(op, "operation_name", None) or "").strip()
            if not name:
                continue
            remark = str(getattr(op, "remarks", None) or "").strip()
            process_chunks.append(f"{name}{('：' + remark) if remark else ''}")
        process_requirements = " / ".join(process_chunks)
        delivery_dt = getattr(work_order, "required_date", None) or getattr(
            work_order, "planned_end_date", None
        )
        delivery_text = (
            i18n.format_datetime(delivery_dt)
            if delivery_dt is not None
            else ""
        )
        fmt = await self._resolve_print_numeric_formatters(work_order.tenant_id)
        qty_text = fmt["fmt_qty"](work_order.quantity)
        data["customer_name"] = str(getattr(work_order, "customer_name", None) or "").strip()
        data["items"] = [
            {
                "line_no": 1,
                "customer_name": data["customer_name"],
                "drawing_name": work_order.product_name,
                "product_name": work_order.product_name,
                "product_code": work_order.product_code,
                "material_grade": material_model,
                "material_model": material_model,
                "material_spec": material_spec,
                "process_requirements": process_requirements,
                "quantity": qty_text,
                "required_date": delivery_text,
                "delivery_date": delivery_text,
                "notes": str(getattr(work_order, "remarks", None) or "").strip(),
                "remarks": str(getattr(work_order, "remarks", None) or "").strip(),
            }
        ]

        return data

    async def _format_production_picking_data(self, picking: ProductionPicking) -> Dict[str, Any]:
        """格式化生产领料单数据"""
        fmt = await self._resolve_print_numeric_formatters(picking.tenant_id)
        fmt_qty = fmt["fmt_qty"]
        items = await ProductionPickingItem.filter(
            tenant_id=picking.tenant_id, picking_id=picking.id
        ).order_by("id")
        items_data = []
        total_qty = Decimal("0")
        for i in items:
            picked = i.picked_quantity
            required = i.required_quantity
            qty = picked if picked is not None and str(picked).strip() not in {"", "0", "0.0", "0.00", "0.0000"} else required
            qty_s = fmt_qty(qty)
            if qty is not None:
                total_qty += Decimal(str(qty))
            items_data.append(
                {
                    "material_code": i.material_code,
                    "material_name": i.material_name,
                    "material_spec": getattr(i, "material_spec", None) or "",
                    "material_unit": i.material_unit,
                    "required_quantity": fmt_qty(i.required_quantity),
                    "picked_quantity": fmt_qty(i.picked_quantity),
                    "quantity": qty_s,
                    "unit_price": "",
                    "total_amount": "",
                    "remaining_quantity": fmt_qty(i.remaining_quantity),
                    "warehouse_name": getattr(i, "warehouse_name", None) or "",
                    "location_code": i.location_code,
                    "batch_number": i.batch_number,
                    "status": i.status,
                    "notes": i.notes,
                }
            )
        return {
            "document_type": "production_picking",
            "code": picking.picking_code,
            "bill_type_label": "标准生产领料单",
            "work_order_code": picking.work_order_code,
            "workshop_name": picking.workshop_name,
            "pick_department_name": getattr(picking, "pick_department_name", None) or "",
            "status": picking.status,
            "picker_name": getattr(picking, "picker_name", None) or "",
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=picking.tenant_id,
                entity_type="production_picking",
                entity_id=picking.id,
                fallback=getattr(picking, "reviewer_name", None),
            ),
            "deliverer_name": "",
            "created_by_name": getattr(picking, "created_by_name", None) or "",
            "total_quantity": fmt_qty(total_qty) if total_qty != 0 else "",
            "total_amount": "",
            "picking_time": to_api_isoformat(picking.picking_time) if picking.picking_time else None,
            "created_at": to_api_isoformat(picking.created_at) if picking.created_at else None,
            "items": items_data,
        }

    async def _format_production_return_data(self, ret: ProductionReturn) -> Dict[str, Any]:
        """格式化生产退料单数据"""
        items = await ProductionReturnItem.filter(
            tenant_id=ret.tenant_id, return_id=ret.id
        ).all()
        items_data = [
            {
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec,
                "material_unit": i.material_unit,
                "return_quantity": str(i.return_quantity),
                "warehouse_name": i.warehouse_name,
                "location_code": i.location_code,
                "batch_number": i.batch_number,
                "status": i.status,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "production_return",
            "code": ret.return_code,
            "work_order_code": ret.work_order_code,
            "picking_code": ret.picking_code,
            "workshop_name": ret.workshop_name,
            "warehouse_name": ret.warehouse_name,
            "status": ret.status,
            "returner_name": ret.returner_name,
            "return_time": to_api_isoformat(ret.return_time) if ret.return_time else None,
            "created_at": to_api_isoformat(ret.created_at) if ret.created_at else None,
            "items": items_data,
        }

    @staticmethod
    def _join_distinct_person_names(names: List[Optional[str]]) -> str:
        seen: set[str] = set()
        ordered: List[str] = []
        for raw in names:
            name = str(raw or "").strip()
            if not name or name in seen:
                continue
            seen.add(name)
            ordered.append(name)
        return "、".join(ordered)

    async def _resolve_fqc_inspector_name_for_receipt(
        self,
        *,
        tenant_id: int,
        work_order_id: Optional[int],
        material_ids: List[int],
    ) -> str:
        """成品/半成品入库打印：从关联 FQC 回填质检员；无则空串。"""
        if not work_order_id:
            return ""
        from apps.kuaizhizao.models.finished_goods_inspection import FinishedGoodsInspection

        query = FinishedGoodsInspection.filter(
            tenant_id=tenant_id,
            work_order_id=int(work_order_id),
            deleted_at__isnull=True,
        )
        if material_ids:
            query = query.filter(material_id__in=material_ids)
        rows = await query.order_by("-id").all()
        return self._join_distinct_person_names(
            [getattr(row, "inspector_name", None) for row in rows]
        )

    async def _resolve_oqc_inspector_name_for_sales_delivery(
        self,
        delivery: SalesDelivery,
    ) -> str:
        """销售出库打印：从关联 OQC（出库单/发货通知）回填质检员；无则空串。"""
        from tortoise.expressions import Q

        from apps.kuaizhizao.models.oqc_inspection import OQCInspection
        from apps.kuaizhizao.services.inspection_policy_service import (
            _shipment_notice_ids_for_sales_delivery,
        )

        notice_ids = await _shipment_notice_ids_for_sales_delivery(
            int(delivery.tenant_id), int(delivery.id)
        )
        q = Q(source_type="sales_delivery", source_id=int(delivery.id))
        if notice_ids:
            q |= Q(shipment_notice_id__in=notice_ids)
        rows = await OQCInspection.filter(
            tenant_id=delivery.tenant_id,
            deleted_at__isnull=True,
        ).filter(q).order_by("-id").all()
        return self._join_distinct_person_names(
            [getattr(row, "inspector_name", None) for row in rows]
        )

    async def _format_finished_goods_receipt_data(self, receipt: FinishedGoodsReceipt) -> Dict[str, Any]:
        """格式化成品入库单数据"""
        items = await FinishedGoodsReceiptItem.filter(
            tenant_id=receipt.tenant_id, receipt_id=receipt.id
        ).all()
        material_ids = sorted(
            {
                int(i.material_id)
                for i in items
                if getattr(i, "material_id", None)
            }
        )
        inspector_name = await self._resolve_fqc_inspector_name_for_receipt(
            tenant_id=int(receipt.tenant_id),
            work_order_id=getattr(receipt, "work_order_id", None),
            material_ids=material_ids,
        )
        items_data = [
            {
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec,
                "material_unit": i.material_unit,
                "receipt_quantity": str(i.receipt_quantity),
                "qualified_quantity": str(i.qualified_quantity),
                "unqualified_quantity": str(i.unqualified_quantity),
                "location_code": i.location_code,
                "batch_number": i.batch_number,
                "quality_status": i.quality_status,
                "status": i.status,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "finished_goods_receipt",
            "code": receipt.receipt_code,
            "work_order_code": receipt.work_order_code,
            "warehouse_name": receipt.warehouse_name,
            "total_quantity": str(receipt.total_quantity),
            "status": receipt.status,
            "receiver_name": receipt.receiver_name,
            "inspector_name": inspector_name,
            "receipt_time": to_api_isoformat(receipt.receipt_time) if receipt.receipt_time else None,
            "created_at": to_api_isoformat(receipt.created_at) if receipt.created_at else None,
            "items": items_data,
        }

    async def _format_semi_finished_goods_receipt_data(self, receipt: SemiFinishedGoodsReceipt) -> Dict[str, Any]:
        """格式化半成品入库单数据（字段与成品入库单一致，便于共用打印模板）"""
        items = await SemiFinishedGoodsReceiptItem.filter(
            tenant_id=receipt.tenant_id, receipt_id=receipt.id
        ).all()
        material_ids = sorted(
            {
                int(i.material_id)
                for i in items
                if getattr(i, "material_id", None)
            }
        )
        inspector_name = await self._resolve_fqc_inspector_name_for_receipt(
            tenant_id=int(receipt.tenant_id),
            work_order_id=getattr(receipt, "work_order_id", None),
            material_ids=material_ids,
        )
        items_data = [
            {
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec,
                "material_unit": i.material_unit,
                "receipt_quantity": str(i.receipt_quantity),
                "qualified_quantity": str(i.qualified_quantity),
                "unqualified_quantity": str(i.unqualified_quantity),
                "location_code": i.location_code,
                "batch_number": i.batch_number,
                "quality_status": i.quality_status,
                "status": i.status,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "semi_finished_goods_receipt",
            "code": receipt.receipt_code,
            "work_order_code": receipt.work_order_code,
            "warehouse_name": receipt.warehouse_name,
            "total_quantity": str(receipt.total_quantity),
            "status": receipt.status,
            "receiver_name": receipt.receiver_name,
            "inspector_name": inspector_name,
            "receipt_time": to_api_isoformat(receipt.receipt_time) if receipt.receipt_time else None,
            "created_at": to_api_isoformat(receipt.created_at) if receipt.created_at else None,
            "items": items_data,
        }

    async def _format_sales_delivery_data(self, delivery: SalesDelivery) -> Dict[str, Any]:
        """格式化销售出库单数据"""
        from apps.kuaizhizao.services.warehouse_service import (
            _customer_order_no_from_so_item,
            _normalize_customer_order_no_text,
        )

        fmt = await self._resolve_print_numeric_formatters(delivery.tenant_id)
        fmt_qty, fmt_price, fmt_amount = fmt["fmt_qty"], fmt["fmt_price"], fmt["fmt_amount"]
        items = await SalesDeliveryItem.filter(
            tenant_id=delivery.tenant_id, delivery_id=delivery.id
        ).order_by("id")
        header_customer_order_no = _normalize_customer_order_no_text(
            getattr(delivery, "customer_order_no", None)
        )
        so_item_ids = sorted(
            {
                int(i.sales_order_item_id)
                for i in items
                if int(getattr(i, "sales_order_item_id", 0) or 0) > 0
            }
        )
        so_items_by_id: Dict[int, SalesOrderItem] = {}
        if so_item_ids:
            for so_it in await SalesOrderItem.filter(
                tenant_id=delivery.tenant_id, id__in=so_item_ids, deleted_at__isnull=True
            ):
                so_items_by_id[int(so_it.id)] = so_it
        material_ids = sorted(
            {int(i.material_id) for i in items if int(getattr(i, "material_id", 0) or 0) > 0}
        )
        material_by_id: Dict[int, Material] = {}
        if material_ids:
            for mat in await Material.filter(
                tenant_id=delivery.tenant_id, id__in=material_ids, deleted_at__isnull=True
            ):
                material_by_id[int(mat.id)] = mat
        items_data = []
        for i in items:
            partner_name = str(getattr(i, "partner_material_name", None) or "").strip()
            material_name = str(i.material_name or "").strip()
            mat = material_by_id.get(int(i.material_id)) if i.material_id else None
            material_texture = str(getattr(mat, "texture", None) or "").strip() if mat else ""
            # 送货单：有客户品名时作「品名」，本物料名作「处理方式」
            if partner_name:
                product_name = partner_name
                process_method = material_name
            else:
                product_name = material_name
                process_method = ""
            so_item_id = int(getattr(i, "sales_order_item_id", 0) or 0)
            so_it = so_items_by_id.get(so_item_id) if so_item_id > 0 else None
            line_customer_order_no = _normalize_customer_order_no_text(
                getattr(i, "customer_order_no", None)
            )
            if not line_customer_order_no:
                line_customer_order_no = _customer_order_no_from_so_item(
                    so_it, header_customer_order_no
                )
            partner_material_code = str(getattr(i, "partner_material_code", None) or "").strip()
            items_data.append(
                {
                    "material_code": i.material_code,
                    "material_name": material_name,
                    "material_texture": material_texture,
                    "texture": material_texture,
                    "product_name": product_name,
                    "process_method": process_method,
                    "partner_material_name": partner_name,
                    "partner_material_code": partner_material_code,
                    "material_spec": getattr(i, "material_spec", None) or "",
                    "material_model": getattr(i, "material_model", None) or "",
                    "material_unit": i.material_unit,
                    "pricing_method": i.material_unit or "",
                    "customer_order_no": line_customer_order_no or "",
                    "delivery_quantity": fmt_qty(i.delivery_quantity),
                    "unit_price": fmt_price(i.unit_price),
                    "total_amount": fmt_amount(i.total_amount),
                    "location_code": i.location_code,
                    "batch_number": i.batch_number,
                    "weight": "",
                    "status": i.status,
                    "notes": i.notes or "",
                }
            )
        delivery_time = (
            to_api_isoformat(delivery.delivery_time) if delivery.delivery_time else None
        )
        company_profile = await _resolve_company_profile_for_print(delivery.tenant_id)
        delivery_date_label = ""
        if delivery.delivery_time:
            delivery_date_label = _site_date_slash_label(delivery.delivery_time)
        elif delivery.created_at:
            delivery_date_label = _site_date_slash_label(delivery.created_at)
        return {
            "document_type": "sales_delivery",
            "document_id": delivery.id,
            "code": delivery.delivery_code,
            "sales_order_code": delivery.sales_order_code,
            "customer_name": delivery.customer_name,
            "warehouse_name": delivery.warehouse_name,
            "company_name": company_profile.get("company_name") or "",
            "company_address": company_profile.get("company_address") or "",
            "company_contact_info": company_profile.get("company_contact_info") or "",
            "company_description": company_profile.get("company_description") or "",
            "delivery_date_label": delivery_date_label,
            "total_quantity": fmt_qty(delivery.total_quantity),
            "total_amount": fmt_amount(delivery.total_amount),
            "currency_code": getattr(delivery, "currency_code", None) or "CNY",
            "status": delivery.status,
            "deliverer_name": getattr(delivery, "deliverer_name", None) or "",
            "inspector_name": await self._resolve_oqc_inspector_name_for_sales_delivery(delivery),
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=delivery.tenant_id,
                entity_type="sales_delivery",
                entity_id=delivery.id,
                fallback=getattr(delivery, "reviewer_name", None),
            ),
            "created_by_name": getattr(delivery, "created_by_name", None) or "",
            "receiver_name": "",
            "delivery_time": delivery_time,
            # 预设模板字段名为 delivery_date，与 delivery_time 同源
            "delivery_date": delivery_time,
            "shipping_method": await _resolve_print_dictionary_label(
                delivery.tenant_id, "SHIPPING_METHOD", getattr(delivery, "shipping_method", None)
            ),
            "tracking_number": getattr(delivery, "tracking_number", None) or "",
            "shipping_address": getattr(delivery, "shipping_address", None) or "",
            "notes": getattr(delivery, "notes", None) or "",
            "created_at": to_api_isoformat(delivery.created_at) if delivery.created_at else None,
            "items": items_data,
        }

    async def _format_purchase_order_data(
        self, order: PurchaseOrder, i18n: PrintLocalization
    ) -> Dict[str, Any]:
        """格式化采购单数据"""
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            purchase_order_line_print_exclusive_amount,
            purchase_order_line_print_inclusive_amount,
            purchase_order_line_print_inclusive_unit_price,
        )

        fmt = await self._resolve_print_numeric_formatters(order.tenant_id)
        fmt_qty = fmt["fmt_qty"]
        fmt_price = fmt["fmt_price"]
        fmt_amount = fmt["fmt_amount"]
        amount_places = int(fmt["amount_decimal_places"])
        price_places = int(fmt["price_decimal_places"])
        items = await PurchaseOrderItem.filter(
            tenant_id=order.tenant_id, order_id=order.id
        ).order_by("id").all()
        items_data = []
        line_inclusive_amounts: list[Decimal] = []
        line_exclusive_amounts: list[Decimal] = []
        missing_inclusive = False
        for i in items:
            exclusive = purchase_order_line_print_exclusive_amount(
                order, i, amount_places=amount_places
            )
            inclusive = purchase_order_line_print_inclusive_amount(
                order, i, amount_places=amount_places
            )
            inclusive_unit = purchase_order_line_print_inclusive_unit_price(
                order,
                i,
                price_places=price_places,
                amount_places=amount_places,
            )
            if inclusive is None:
                missing_inclusive = True
                inclusive_text = ""
            else:
                line_inclusive_amounts.append(inclusive)
                inclusive_text = fmt_amount(inclusive)
            inclusive_unit_text = (
                "" if inclusive_unit is None else fmt_price(inclusive_unit)
            )
            exclusive_text = "" if exclusive is None else fmt_amount(exclusive)
            if exclusive is not None:
                line_exclusive_amounts.append(exclusive)
            qty_text = fmt_qty(i.ordered_quantity)
            items_data.append(
                {
                    "material_code": i.material_code,
                    "material_name": i.material_name,
                    "material_spec": i.material_spec,
                    "material_unit": i.unit,
                    "ordered_quantity": qty_text,
                    "quantity": qty_text,
                    "unit_price": fmt_price(i.unit_price),
                    "total_amount": fmt_amount(i.total_price),
                    "tax_exclusive_amount": exclusive_text,
                    "tax_inclusive_unit_price": inclusive_unit_text,
                    "tax_inclusive_amount": inclusive_text,
                    "received_quantity": fmt_qty(i.received_quantity),
                    "outstanding_quantity": fmt_qty(i.outstanding_quantity),
                    "required_date": to_api_isoformat(i.required_date) if i.required_date else None,
                    "notes": i.notes,
                }
            )
        if missing_inclusive:
            header_inclusive = Decimal(str(getattr(order, "net_amount", 0) or 0))
        else:
            header_inclusive = sum(line_inclusive_amounts, Decimal("0"))
        if line_exclusive_amounts:
            header_exclusive = sum(line_exclusive_amounts, Decimal("0"))
        else:
            header_exclusive = Decimal(str(getattr(order, "total_amount", 0) or 0))
        header_required_date = (
            to_api_isoformat(order.delivery_date) if order.delivery_date else None
        )
        purchaser_name = str(getattr(order, "buyer_name", None) or "").strip()
        buyer_id = getattr(order, "buyer_id", None)
        if not purchaser_name and buyer_id and int(buyer_id) > 0:
            from infra.models.user import User as UserModel

            buyer = await UserModel.filter(
                tenant_id=order.tenant_id,
                id=int(buyer_id),
                deleted_at__isnull=True,
            ).first()
            if buyer:
                purchaser_name = str(
                    getattr(buyer, "full_name", None)
                    or getattr(buyer, "username", None)
                    or buyer.id
                ).strip()
        reviewer_name = await self._resolve_print_reviewer_name(
            tenant_id=order.tenant_id,
            entity_type="purchase_order",
            entity_id=order.id,
            fallback=getattr(order, "reviewer_name", None),
        )
        status_label = self._resolve_print_document_status(i18n, order.status)
        from apps.master_data.config.partner_settlement_codes import settlement_terms_label_zh

        settlement_terms = settlement_terms_label_zh(
            getattr(order, "settlement_terms_code", None)
        )
        payment_terms_days = getattr(order, "payment_terms_days", None)
        payment_cycle = ""
        if payment_terms_days is not None and str(payment_terms_days).strip() != "":
            try:
                payment_cycle = f"{int(payment_terms_days)}天"
            except (TypeError, ValueError):
                payment_cycle = f"{payment_terms_days}天"
        return {
            "document_type": "purchase_order",
            "code": order.order_code,
            "order_name": getattr(order, "order_name", None) or order.order_code,
            "supplier_name": order.supplier_name,
            "department_name": str(getattr(order, "department_name", None) or "").strip(),
            "settlement_terms": settlement_terms,
            "settlement_terms_code": str(
                getattr(order, "settlement_terms_code", None) or ""
            ).strip(),
            "payment_cycle": payment_cycle,
            "payment_terms_days": payment_terms_days,
            "purchaser_name": purchaser_name,
            "buyer_name": purchaser_name,
            "reviewer_name": reviewer_name,
            "order_date": to_api_isoformat(order.order_date) if order.order_date else None,
            "delivery_date": header_required_date,
            "required_date": header_required_date,
            "total_quantity": fmt_qty(getattr(order, "total_quantity", None) or 0),
            "total_amount": fmt_amount(order.total_amount),
            "tax_exclusive_amount": fmt_amount(header_exclusive),
            "tax_inclusive_amount": fmt_amount(header_inclusive),
            "status": status_label,
            "status_code": order.status,
            "created_at": to_api_isoformat(order.created_at) if order.created_at else None,
            "items": items_data,
        }

    async def _resolve_print_reviewer_name(
        self,
        *,
        tenant_id: int,
        entity_type: str,
        entity_id: int,
        fallback: Any,
    ) -> str:
        from core.services.approval.approval_flow_policy import resolve_print_reviewer_name

        return await resolve_print_reviewer_name(
            tenant_id,
            entity_type,
            int(entity_id),
            fallback=str(fallback or "").strip(),
        )

    @staticmethod
    def _resolve_print_document_status(i18n: PrintLocalization, raw: Any) -> str:
        text = str(raw or "").strip()
        if not text:
            return ""
        label = i18n.document_status(text)
        if label and label != text:
            return label
        zh_bundle = BUNDLED_TRANSLATIONS.get(DEFAULT_LANGUAGE_CODE, {})
        fallback = zh_bundle.get(document_status_i18n_key(text))
        return fallback or label or text

    @staticmethod
    def _resolve_purchase_requisition_source_type_label(source_type: Any) -> str:
        raw = str(source_type or "").strip()
        if not raw:
            return ""
        return PURCHASE_REQUISITION_SOURCE_TYPE_PRINT_LABELS.get(raw, raw)

    async def _format_purchase_requisition_data(
        self, requisition: PurchaseRequisition, i18n: PrintLocalization
    ) -> Dict[str, Any]:
        """格式化采购申请打印数据"""
        fmt = await self._resolve_print_numeric_formatters(requisition.tenant_id)
        fmt_price = fmt["fmt_price"]
        items = await PurchaseRequisitionItem.filter(
            tenant_id=requisition.tenant_id, requisition_id=requisition.id
        ).order_by("id").all()
        supplier_ids = {int(i.supplier_id) for i in items if i.supplier_id}
        supplier_by_id: Dict[int, str] = {}
        if supplier_ids:
            from apps.master_data.models.supplier import Supplier

            supplier_rows = await Supplier.filter(
                tenant_id=requisition.tenant_id, id__in=list(supplier_ids)
            ).all()
            supplier_by_id = {int(s.id): str(s.name or "") for s in supplier_rows}

        items_data = [
            {
                "line_no": index,
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec or "",
                "material_unit": i.unit,
                "quantity": str(i.quantity),
                "suggested_unit_price": fmt_price(i.suggested_unit_price),
                "required_date": to_api_isoformat(i.required_date) if i.required_date else None,
                "supplier_name": supplier_by_id.get(int(i.supplier_id), "") if i.supplier_id else "",
                "notes": i.notes or "",
            }
            for index, i in enumerate(items, start=1)
        ]
        return {
            "document_type": "purchase_requisition",
            "code": requisition.requisition_code,
            "requisition_name": requisition.requisition_name or requisition.requisition_code,
            "applicant_name": requisition.applicant_name or "",
            "requisition_date": to_api_isoformat(requisition.requisition_date)
            if requisition.requisition_date
            else None,
            "required_date": to_api_isoformat(requisition.required_date)
            if requisition.required_date
            else None,
            "status": i18n.document_status(requisition.status),
            "status_code": requisition.status,
            "source_type": self._resolve_purchase_requisition_source_type_label(
                requisition.source_type
            ),
            "source_code": requisition.source_code or "",
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=requisition.tenant_id,
                entity_type="purchase_requisition",
                entity_id=requisition.id,
                fallback=requisition.reviewer_name,
            ),
            "review_time": to_api_isoformat(requisition.review_time)
            if requisition.review_time
            else None,
            "notes": requisition.notes or "",
            "created_at": to_api_isoformat(requisition.created_at)
            if requisition.created_at
            else None,
            "items": items_data,
        }

    _PAYMENT_APPLICATION_SOURCE_TYPE_LABELS = {
        "payable": "应付单",
        "purchase_order": "采购订单",
        "purchase_receipt": "采购入库",
        "other_expense": "其他费用支出",
        "document_reconciliation": "往来对账",
    }

    _PAYMENT_APPLICATION_KIND_LABELS = {
        "prepayment": "预付款",
        "goods": "货款",
        "invoice": "发票请款",
        "mixed": "混合",
    }

    @classmethod
    def _resolve_payment_application_source_type_label(cls, source_type: Any) -> str:
        raw = str(source_type or "").strip()
        if not raw:
            return ""
        return cls._PAYMENT_APPLICATION_SOURCE_TYPE_LABELS.get(raw, raw)

    @classmethod
    def _resolve_payment_application_kind_label(cls, kind: Any) -> str:
        raw = str(kind or "").strip()
        if not raw:
            return ""
        return cls._PAYMENT_APPLICATION_KIND_LABELS.get(raw, raw)

    _OTHER_EXPENSE_COUNTERPARTY_KIND_LABELS = {
        "none": "无",
        "customer": "客户",
        "supplier": "供应商",
        "employee": "员工",
        "other": "其他",
    }

    async def _format_other_expense_data(
        self, expense: Any, i18n: PrintLocalization
    ) -> Dict[str, Any]:
        """格式化其他费用支出打印数据。"""
        from apps.kuaizhizao.models.other_voucher import OtherExpenseLine

        fmt = await self._resolve_print_numeric_formatters(expense.tenant_id)
        fmt_amount = fmt["fmt_amount"]
        lines = (
            await OtherExpenseLine.filter(
                tenant_id=expense.tenant_id, other_expense_id=expense.id
            )
            .order_by("line_no", "id")
            .all()
        )
        items_data = [
            {
                "line_no": line.line_no,
                "category_code": line.category_code or "",
                "category_name": line.category_name or "",
                "amount": fmt_amount(line.amount),
                "description": line.description or "",
                "gl_account_code": line.gl_account_code or "",
                "payee_name": line.payee_name or "",
            }
            for line in lines
        ]
        kind_raw = str(getattr(expense, "counterparty_kind", None) or "").strip()
        kind_label = self._OTHER_EXPENSE_COUNTERPARTY_KIND_LABELS.get(kind_raw, kind_raw)
        status_label = self._resolve_print_document_status(
            i18n, getattr(expense, "review_status", None) or expense.status
        )
        created_by_name = str(getattr(expense, "created_by_name", None) or "").strip()
        created_by_id = getattr(expense, "created_by", None)
        if not created_by_name and created_by_id and int(created_by_id) > 0:
            from infra.models.user import User as UserModel

            creator = await UserModel.filter(
                tenant_id=expense.tenant_id,
                id=int(created_by_id),
                deleted_at__isnull=True,
            ).first()
            if creator:
                created_by_name = str(
                    getattr(creator, "full_name", None)
                    or getattr(creator, "username", None)
                    or creator.id
                ).strip()
        return {
            "document_type": "other_expense",
            "code": expense.expense_code,
            "expense_code": expense.expense_code,
            "business_date": to_api_isoformat(expense.business_date)
            if expense.business_date
            else None,
            "counterparty_kind": kind_label,
            "counterparty_kind_code": kind_raw,
            "counterparty_name": expense.counterparty_name or "",
            "counterparty_account_name": str(
                getattr(expense, "counterparty_account_name", None) or ""
            ).strip(),
            "counterparty_bank_name": str(
                getattr(expense, "counterparty_bank_name", None) or ""
            ).strip(),
            "counterparty_bank_account": str(
                getattr(expense, "counterparty_bank_account", None) or ""
            ).strip(),
            "department_name": expense.department_name or "",
            "project_name": expense.project_name or "",
            "payment_method": expense.payment_method or "",
            "bank_account": expense.bank_account or "",
            "total_amount": fmt_amount(expense.total_amount),
            "status": status_label,
            "status_code": expense.status,
            "review_status": getattr(expense, "review_status", None) or "",
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=expense.tenant_id,
                entity_type="other_expense",
                entity_id=expense.id,
                fallback=expense.reviewer_name,
            ),
            "created_by_name": created_by_name,
            "source_code": expense.source_code or "",
            "notes": expense.notes or "",
            "created_at": to_api_isoformat(expense.created_at) if expense.created_at else None,
            "items": items_data,
        }

    async def _resolve_payment_application_payer_name(
        self, tenant_id: int, application_id: int
    ) -> str:
        from apps.kuaizhizao.finance.models.payment import Payment
        from apps.kuaizhizao.models.document_relation import DocumentRelation

        rels = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="payment_application",
            source_id=int(application_id),
            target_type="payment",
        ).all()
        ids = [int(r.target_id) for r in rels if r.target_id]
        if not ids:
            return ""
        payments = (
            await Payment.filter(
                tenant_id=tenant_id, id__in=ids, deleted_at__isnull=True, status="Confirmed"
            )
            .order_by("-updated_at")
            .all()
        )
        if not payments:
            return ""
        pay = payments[0]
        name = str(getattr(pay, "updated_by_name", None) or "").strip()
        if name:
            return name
        return str(getattr(pay, "created_by_name", None) or "").strip()

    async def _format_payment_application_data(
        self, application: PaymentApplication, i18n: PrintLocalization
    ) -> Dict[str, Any]:
        """格式化付款申请打印数据（朴素黑白模板变量）"""
        from core.utils.amount_precision import format_business_amount
        from infra.services.business_config_service import BusinessConfigService

        amount_places = await BusinessConfigService().get_amount_decimal_places(
            application.tenant_id
        )

        def _amount(value: Any) -> str:
            return format_business_amount(value, amount_places)

        lines = (
            await PaymentApplicationLine.filter(
                tenant_id=application.tenant_id, application_id=application.id
            )
            .order_by("line_no")
            .all()
        )
        items_data = [
            {
                "line_no": line.line_no,
                "source_type": self._resolve_payment_application_source_type_label(line.source_type),
                "source_code": line.source_code or "",
                "payable_code": line.payable_code or "",
                "line_kind": self._resolve_payment_application_kind_label(line.line_kind),
                "request_amount": _amount(line.request_amount),
                "paid_amount": _amount(line.paid_amount),
                "material_name": line.material_name or "",
                "material_spec": line.material_spec or "",
                "quantity": _amount(line.quantity) if line.quantity is not None else "",
                "material_unit": line.material_unit or "",
                "tax_rate": str(getattr(line, "tax_rate", None) or ""),
                "notes": line.notes or "",
            }
            for line in lines
        ]
        applicant_name = str(application.applicant_name or "").strip()
        if not applicant_name:
            applicant_name = str(getattr(application, "created_by_name", None) or "").strip()
        reviewer_name = await self._resolve_print_reviewer_name(
            tenant_id=application.tenant_id,
            entity_type="payment_application",
            entity_id=application.id,
            fallback=application.reviewer_name,
        )
        payer_name = await self._resolve_payment_application_payer_name(
            application.tenant_id, int(application.id)
        )
        from apps.kuaizhizao.services.payment_application_purchase_order_sources import (
            load_payment_application_print_purchase_order_items,
        )

        po_items_raw = await load_payment_application_print_purchase_order_items(
            application.tenant_id, lines
        )
        purchase_order_items = [
            {
                **row,
                "quantity": _amount(row.get("quantity")),
                "unit_price": _amount(row.get("unit_price")),
                "total_price": _amount(row.get("total_price")),
            }
            for row in po_items_raw
        ]
        return {
            "document_type": "payment_application",
            "code": application.application_code,
            "application_code": application.application_code,
            "supplier_name": application.supplier_name or "",
            "applicant_name": applicant_name,
            "department_name": str(getattr(application, "department_name", None) or "").strip(),
            "payer_name": payer_name,
            "created_by_name": str(getattr(application, "created_by_name", None) or "").strip(),
            "application_kind": self._resolve_payment_application_kind_label(
                application.application_kind
            ),
            "application_date": to_api_isoformat(application.application_date)
            if application.application_date
            else None,
            "expected_payment_date": to_api_isoformat(application.expected_payment_date)
            if application.expected_payment_date
            else None,
            "total_request_amount": _amount(application.total_request_amount),
            "paid_amount": _amount(application.paid_amount),
            "remaining_amount": _amount(application.remaining_amount),
            "amount_decimal_places": amount_places,
            "status": i18n.document_status(application.status),
            "status_code": application.status,
            "payment_method": application.payment_method or "",
            "invoice_status": application.invoice_status or "",
            "tax_rate": str(getattr(application, "tax_rate", None) or ""),
            "payment_terms": application.payment_terms or "",
            "supplier_account_name": application.supplier_account_name or "",
            "supplier_bank_name": application.supplier_bank_name or "",
            "supplier_bank_account": application.supplier_bank_account or "",
            "payment_reason": application.payment_reason or "",
            "reviewer_name": reviewer_name,
            "review_time": to_api_isoformat(application.review_time)
            if application.review_time
            else None,
            "notes": application.notes or "",
            "created_at": to_api_isoformat(application.created_at)
            if application.created_at
            else None,
            "items": items_data,
            "purchase_order_items": purchase_order_items,
        }

    _FINANCE_PAYMENT_SOURCE_TYPE_LABELS = {
        "payable": "应付单",
        "payment_application": "付款申请",
    }

    _FINANCE_PAYMENT_STATUS_LABELS = {
        "Draft": "草稿",
        "Confirmed": "已确认",
        "Cancelled": "已作废",
    }

    _FINANCE_PAYMENT_SETTLEMENT_LABELS = {
        "normal": "普通付款",
        "prepayment": "预付款",
        "refund": "退款",
    }

    async def _format_finance_payment_data(
        self, payment: Any, i18n: PrintLocalization
    ) -> Dict[str, Any]:
        """格式化快财务付款单打印数据（朴素黑白）"""
        from core.utils.amount_precision import format_business_amount
        require_pro_orm("kuaicaiwu")
        from apps.kuaizhizao.finance.services.finance_voucher_enrichment import (
            _list_payment_pull_source_docs,
        )
        from infra.services.business_config_service import BusinessConfigService

        amount_places = await BusinessConfigService().get_amount_decimal_places(
            payment.tenant_id
        )

        def _amount(value: Any) -> str:
            return format_business_amount(value, amount_places)

        source_docs = await _list_payment_pull_source_docs(
            int(payment.tenant_id), int(payment.id)
        )
        items_data = [
            {
                "source_type": doc.get("source_type") or "",
                "source_type_label": self._FINANCE_PAYMENT_SOURCE_TYPE_LABELS.get(
                    str(doc.get("source_type") or ""), str(doc.get("source_type") or "")
                ),
                "code": doc.get("code") or "",
                "id": doc.get("id"),
            }
            for doc in source_docs
        ]
        source_text = "、".join(
            f"{row['source_type_label']} {row['code']}".strip()
            for row in items_data
            if row.get("code")
        )

        bank_label = ""
        if getattr(payment, "bank_account_id", None):
            require_pro_orm("kuaicaiwu")
            from apps.kuaizhizao.finance.models.bank_account import BankAccount

            acct = await BankAccount.get_or_none(
                tenant_id=payment.tenant_id,
                id=int(payment.bank_account_id),
                deleted_at__isnull=True,
            )
            if acct:
                name = str(getattr(acct, "account_name", None) or "").strip()
                code = str(getattr(acct, "account_code", None) or "").strip()
                bank_label = " / ".join(p for p in (code, name) if p) or str(acct.id)

        status_raw = str(payment.status or "")
        settlement_raw = str(payment.settlement_type or "normal")
        return {
            "document_type": "finance_payment",
            "code": payment.payment_code,
            "payment_code": payment.payment_code,
            "supplier_name": payment.supplier_name or "",
            "payment_date": to_api_isoformat(payment.payment_date)
            if payment.payment_date
            else None,
            "total_amount": _amount(payment.total_amount),
            "settled_amount": _amount(payment.settled_amount),
            "unsettled_amount": _amount(payment.unsettled_amount),
            "amount_decimal_places": amount_places,
            "status": self._FINANCE_PAYMENT_STATUS_LABELS.get(status_raw, status_raw),
            "status_code": status_raw,
            "payment_method": payment.payment_method or "",
            "settlement_type": self._FINANCE_PAYMENT_SETTLEMENT_LABELS.get(
                settlement_raw, settlement_raw
            ),
            "bank_account": payment.bank_account or "",
            "bank_account_label": bank_label,
            "source_documents_text": source_text,
            "notes": payment.notes or "",
            "created_at": to_api_isoformat(payment.created_at)
            if payment.created_at
            else None,
            "items": items_data,
        }

    _FUND_TRANSFER_TYPE_LABELS = {
        "internal": "内部互转",
        "external_out": "调出至外部",
        "external_in": "自外部调入",
    }

    async def _format_fund_transfer_data(
        self, transfer: Any, loc: Optional[str]
    ) -> Dict[str, Any]:
        from apps.common.optional_pro import require_finance_orm
        from apps.kuaizhizao.finance.models.bank_account import BankAccount
        from core.utils.amount_precision import format_business_amount
        from core.utils.timezone_utils import to_api_isoformat

        require_finance_orm()
        fmt = await self._resolve_print_numeric_formatters(transfer.tenant_id)
        fmt_amount = fmt["fmt_amount"]
        amount_places = fmt.get("amount_decimal_places", 2)

        def _amount(value: Any) -> str:
            return format_business_amount(value, decimal_places=amount_places)

        async def _acct_label(acct_id: Optional[int]) -> str:
            if not acct_id:
                return ""
            acct = await BankAccount.get_or_none(
                tenant_id=transfer.tenant_id,
                id=int(acct_id),
                deleted_at__isnull=True,
            )
            if not acct:
                return ""
            code = str(getattr(acct, "account_code", None) or "").strip()
            name = str(getattr(acct, "account_name", None) or "").strip()
            return " / ".join(p for p in (code, name) if p)

        type_raw = str(transfer.transfer_type or "")
        status_raw = str(transfer.status or "")
        review_raw = str(transfer.review_status or "")
        review_labels = {
            "SUBMITTED": "已提交",
            "驳回": "已驳回",
        }
        return {
            "document_type": "fund_transfer",
            "code": transfer.transfer_code,
            "transfer_code": transfer.transfer_code,
            "transfer_date": to_api_isoformat(transfer.transfer_date)
            if transfer.transfer_date
            else None,
            "transfer_type": type_raw,
            "transfer_type_label": self._FUND_TRANSFER_TYPE_LABELS.get(type_raw, type_raw),
            "payment_method": str(transfer.payment_method or "转账"),
            "amount": _amount(transfer.amount),
            "currency": transfer.currency or "CNY",
            "from_account_label": await _acct_label(transfer.from_bank_account_id),
            "to_account_label": await _acct_label(transfer.to_bank_account_id)
            or str(transfer.external_account_name or ""),
            "external_account_name": transfer.external_account_name or "",
            "external_bank_name": transfer.external_bank_name or "",
            "external_account_number": transfer.external_account_number or "",
            "status": self._FINANCE_PAYMENT_STATUS_LABELS.get(status_raw, status_raw),
            "review_status": review_labels.get(review_raw, review_raw),
            "created_by_name": str(getattr(transfer, "created_by_name", None) or ""),
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=transfer.tenant_id,
                entity_type="fund_transfer",
                entity_id=int(transfer.id),
                fallback=getattr(transfer, "reviewer_name", None),
            ),
            "notes": transfer.notes or "",
        }

    async def _format_purchase_receipt_data(self, receipt: PurchaseReceipt) -> Dict[str, Any]:
        """格式化采购入库单数据"""
        fmt = await self._resolve_print_numeric_formatters(receipt.tenant_id)
        fmt_qty, fmt_price, fmt_amount = fmt["fmt_qty"], fmt["fmt_price"], fmt["fmt_amount"]
        items = await PurchaseReceiptItem.filter(
            tenant_id=receipt.tenant_id, receipt_id=receipt.id
        ).order_by("id")
        from apps.master_data.models.warehouse import StorageLocation

        location_ids = sorted(
            {
                int(i.location_id)
                for i in items
                if getattr(i, "location_id", None) is not None and int(i.location_id) > 0
            }
        )
        loc_by_id: dict[int, StorageLocation] = {}
        if location_ids:
            rows = await StorageLocation.filter(
                tenant_id=receipt.tenant_id,
                id__in=location_ids,
                deleted_at__isnull=True,
            )
            loc_by_id = {int(r.id): r for r in rows}
        from apps.master_data.constants.material_inventory_category import inventory_category_print_label
        from apps.master_data.models.material import Material

        material_ids = sorted({int(i.material_id) for i in items if getattr(i, "material_id", None)})
        inv_cat_by_material: dict[int, str] = {}
        if material_ids:
            mat_rows = await Material.filter(
                tenant_id=receipt.tenant_id,
                id__in=material_ids,
                deleted_at__isnull=True,
            ).values("id", "inventory_category")
            for row in mat_rows:
                inv_cat_by_material[int(row["id"])] = inventory_category_print_label(
                    row.get("inventory_category")
                )
        items_data = []
        for i in items:
            loc = loc_by_id.get(int(i.location_id)) if getattr(i, "location_id", None) else None
            loc_name = str(getattr(loc, "name", None) or "").strip() if loc else ""
            loc_code = str(i.location_code or "").strip()
            location_name = loc_name or loc_code
            items_data.append(
                {
                    "material_code": i.material_code,
                    "material_name": i.material_name,
                    "material_spec": getattr(i, "material_spec", None) or "",
                    "material_unit": i.material_unit,
                    "receipt_quantity": fmt_qty(i.receipt_quantity),
                    "unit_price": fmt_price(i.unit_price, blank_zero=True),
                    "total_amount": fmt_amount(i.total_amount, blank_zero=True),
                    "qualified_quantity": fmt_qty(i.qualified_quantity),
                    "unqualified_quantity": fmt_qty(i.unqualified_quantity),
                    "warehouse_name": getattr(i, "warehouse_name", None) or receipt.warehouse_name or "",
                    "location_code": loc_code or None,
                    "location_name": location_name or None,
                    "batch_number": i.batch_number,
                    "quality_status": i.quality_status,
                    "status": i.status,
                    "notes": i.notes,
                    "material_inventory_category": inv_cat_by_material.get(int(i.material_id), ""),
                }
            )
        order_type = str(getattr(receipt, "order_type", None) or "标准采购").strip()
        if order_type in {"资产采购", "asset", "ASSET"}:
            bill_type_label = "资产采购入库单"
        else:
            bill_type_label = "标准采购入库单"
        return {
            "document_type": "purchase_receipt",
            "order_type": order_type,
            "code": receipt.receipt_code,
            "bill_type_label": bill_type_label,
            "purchase_order_code": receipt.purchase_order_code,
            "supplier_name": receipt.supplier_name,
            "warehouse_name": receipt.warehouse_name,
            "total_quantity": fmt_qty(receipt.total_quantity),
            "total_amount": fmt_amount(receipt.total_amount),
            "status": receipt.status,
            "receiver_name": getattr(receipt, "receiver_name", None) or "",
            "buyer_name": getattr(receipt, "buyer_name", None) or "",
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=receipt.tenant_id,
                entity_type="purchase_receipt",
                entity_id=receipt.id,
                fallback=getattr(receipt, "reviewer_name", None),
            ),
            "created_by_name": getattr(receipt, "created_by_name", None) or "",
            "receipt_time": to_api_isoformat(receipt.receipt_time) if receipt.receipt_time else None,
            "created_at": to_api_isoformat(receipt.created_at) if receipt.created_at else None,
            "items": items_data,
        }

    async def _format_sales_review_data(self, review: SalesReview) -> Dict[str, Any]:
        """格式化订单评审打印数据"""
        fmt = await self._resolve_print_numeric_formatters(review.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        items = await SalesReviewItem.filter(
            tenant_id=review.tenant_id, sales_review_id=review.id
        ).order_by("line_no").all()
        items_data = [
            {
                "line_no": i.line_no,
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec,
                "material_unit": i.material_unit,
                "quantity": str(i.quantity),
                "unit_price": fmt_price(i.unit_price),
                "amount": fmt_amount(i.amount),
                "tech_requirements": i.tech_requirements,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "sales_review",
            "code": review.review_code,
            "review_code": review.review_code,
            "customer_name": review.customer_name,
            "customer_code": review.customer_code,
            "customer_contact": review.customer_contact,
            "customer_phone": review.customer_phone,
            "project_name": review.project_name,
            "review_date": to_api_isoformat(review.review_date) if review.review_date else None,
            "delivery_date": to_api_isoformat(review.delivery_date) if review.delivery_date else None,
            "urgency": review.urgency,
            "risk_level": review.risk_level,
            "settlement_method": review.settlement_method,
            "payment_cycle": review.payment_cycle,
            "delivery_location": review.delivery_location,
            "transport_method": review.transport_method,
            "status": review.status,
            "review_round": review.review_round,
            "salesman_name": review.salesman_name,
            "quotation_code": review.quotation_code,
            "sales_order_code": review.sales_order_code,
            "total_quantity": str(review.total_quantity),
            "total_amount": fmt_amount(review.total_amount),
            "sales_opinion": review.sales_opinion,
            "final_conclusion": review.final_conclusion,
            "remarks": review.remarks,
            "created_at": to_api_isoformat(review.created_at) if review.created_at else None,
            "items": items_data,
        }

    async def _format_sales_forecast_data(self, forecast: SalesForecast) -> Dict[str, Any]:
        """格式化销售预测数据"""
        # TODO: 加载明细数据
        return {
            "document_type": "sales_forecast",
            "code": forecast.forecast_code,
            "name": forecast.forecast_name,
            "forecast_type": forecast.forecast_type,
            "start_date": to_api_isoformat(forecast.start_date) if forecast.start_date else None,
            "end_date": to_api_isoformat(forecast.end_date) if forecast.end_date else None,
            "status": forecast.status,
            "created_at": to_api_isoformat(forecast.created_at) if forecast.created_at else None,
        }

    async def _format_sales_order_data(
        self, order: SalesOrder, i18n: PrintLocalization
    ) -> Dict[str, Any]:
        """格式化销售订单数据"""
        fmt = await self._resolve_print_numeric_formatters(order.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        items = await SalesOrderItem.filter(
            tenant_id=order.tenant_id, sales_order_id=order.id
        ).order_by("id").all()

        # 批量加载物料主数据，补充 chinese_short_name / model_number / image_url
        mids = [i.material_id for i in items if getattr(i, "material_id", None)]
        material_by_id: Dict[int, Material] = {}
        if mids:
            mats = await Material.filter(tenant_id=order.tenant_id, id__in=list(set(mids))).all()
            material_by_id = {m.id: m for m in mats}

        items_data = []
        for i in items:
            mat = material_by_id.get(i.material_id) if getattr(i, "material_id", None) else None
            chinese_short_name = (mat.name if mat else None) or i.material_name or ""
            model_number = ""
            if mat and getattr(mat, "model", None) and str(mat.model).strip():
                model_number = str(mat.model).strip()
            if not model_number:
                model_number = (i.material_spec or "").strip()
            partner_material_code = (getattr(i, "partner_material_code", None) or "").strip()
            partner_material_name = (getattr(i, "partner_material_name", None) or "").strip()
            image_url = ""
            if mat:
                image_url = await _material_image_data_url_for_pdfme(order.tenant_id, mat.images)
            items_data.append(
                {
                    "material_code": i.material_code,
                    "material_name": i.material_name,
                    "material_spec": i.material_spec,
                    "material_unit": i.material_unit,
                    "order_quantity": str(i.order_quantity),
                    "delivered_quantity": str(i.delivered_quantity),
                    "remaining_quantity": str(i.remaining_quantity),
                    "unit_price": fmt_price(i.unit_price),
                    "tax_rate": str(i.tax_rate),
                    "total_amount": fmt_amount(i.total_amount),
                    "delivery_date": to_api_isoformat(i.delivery_date) if i.delivery_date else None,
                    "delivery_status": i.delivery_status,
                    "work_order_code": i.work_order_code,
                    "notes": i.notes,
                    # 与报价单 / 销售合同模板列键兼容的别名字段
                    "chinese_short_name": chinese_short_name,
                    "model_number": model_number,
                    # 行上客户料号/品名快照（供模板列绑定，非新打印能力）
                    "partner_material_code": partner_material_code,
                    "partner_material_name": partner_material_name,
                    "image_url": image_url,
                    "quote_quantity": str(i.order_quantity),
                    "required_quantity": str(i.order_quantity),
                    "contract_quantity": str(i.order_quantity),
                }
            )
        shipping_method_label = await _resolve_print_dictionary_label(
            order.tenant_id, "SHIPPING_METHOD", getattr(order, "shipping_method", None)
        )
        payment_terms_label = await _resolve_print_dictionary_label(
            order.tenant_id, "PAYMENT_TERMS", getattr(order, "payment_terms", None)
        )
        currency_code = getattr(order, "currency_code", None) or "CNY"
        exchange_rate = getattr(order, "exchange_rate", None) or Decimal("1")
        customer_invoice_fields = await _resolve_customer_invoice_print_fields(
            order.tenant_id, getattr(order, "customer_id", None)
        )
        return {
            "document_type": "sales_order",
            "code": order.order_code,
            "order_code": order.order_code,
            "order_name": getattr(order, "order_name", None) or order.order_code,
            "customer_name": order.customer_name,
            "customer_contact": getattr(order, "customer_contact", None),
            "customer_phone": getattr(order, "customer_phone", None),
            **customer_invoice_fields,
            "order_date": to_api_isoformat(order.order_date) if order.order_date else None,
            "delivery_date": to_api_isoformat(order.delivery_date) if order.delivery_date else None,
            "total_quantity": str(order.total_quantity),
            "total_amount": fmt_amount(order.total_amount),
            "discount_amount": fmt_amount(getattr(order, "discount_amount", None) or 0),
            "status": i18n.document_status(order.status),
            "status_code": order.status,
            "review_status": getattr(order, "review_status", None) or "",
            "created_at": to_api_isoformat(order.created_at) if order.created_at else None,
            "salesman_name": getattr(order, "salesman_name", None),
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=order.tenant_id,
                entity_type="sales_order",
                entity_id=order.id,
                fallback=getattr(order, "reviewer_name", None),
            ),
            "shipping_address": getattr(order, "shipping_address", None),
            "shipping_method": shipping_method_label,
            "payment_terms": payment_terms_label,
            "currency_code": currency_code,
            "exchange_rate": str(exchange_rate),
            "price_type": getattr(order, "price_type", None) or DEFAULT_SALES_PRICE_TYPE,
            "notes": getattr(order, "notes", None),
            # 销售合同模板别名：单据号/日期用订单真源；关联框架合同编码单独保留
            "contract_code": order.order_code,
            "related_contract_code": getattr(order, "contract_code", None) or "",
            "contract_date": to_api_isoformat(order.order_date) if order.order_date else None,
            "valid_from": to_api_isoformat(order.order_date) if order.order_date else None,
            "valid_to": to_api_isoformat(order.delivery_date) if order.delivery_date else None,
            "quotation_code": "",
            "contract_terms": _format_sales_contract_terms_for_print(getattr(order, "contract_terms", None)),
            "contract_terms_raw": getattr(order, "contract_terms", None),
            "term_group_name": getattr(order, "term_group_name", None) or "",
            "items": items_data,
        }

    async def _format_sales_order_change_data(self, change_order: SalesOrderChangeOrder) -> Dict[str, Any]:
        """格式化销售变更单数据"""
        fmt = await self._resolve_print_numeric_formatters(change_order.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        items = await SalesOrderChangeItem.filter(
            tenant_id=change_order.tenant_id, change_order_id=change_order.id
        ).all()
        items_data = [
            {
                "line_no": i.line_no,
                "change_type": i.change_type,
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec,
                "material_unit": i.material_unit,
                "before_quantity": str(i.before_quantity or 0),
                "after_quantity": str(i.after_quantity or 0),
                "before_unit_price": fmt_price(i.before_unit_price or 0),
                "after_unit_price": fmt_price(i.after_unit_price or 0),
                "before_amount": fmt_amount(i.before_amount or 0),
                "after_amount": fmt_amount(i.after_amount or 0),
                "delta_amount": fmt_amount(i.delta_amount or 0),
                "before_delivery_date": to_api_isoformat(i.before_delivery_date) if i.before_delivery_date else None,
                "after_delivery_date": to_api_isoformat(i.after_delivery_date) if i.after_delivery_date else None,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "sales_order_change",
            "code": change_order.change_code,
            "change_code": change_order.change_code,
            "source_order_code": change_order.source_order_code,
            "change_version": int(change_order.change_version or 1),
            "customer_name": change_order.customer_name,
            "change_reason": change_order.change_reason,
            "change_category": change_order.change_category,
            "effective_date": to_api_isoformat(change_order.effective_date) if change_order.effective_date else None,
            "status": change_order.status,
            "review_status": change_order.review_status,
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=change_order.tenant_id,
                entity_type="sales_order_change",
                entity_id=change_order.id,
                fallback=change_order.reviewer_name,
            ),
            "review_time": to_api_isoformat(change_order.review_time) if change_order.review_time else None,
            "before_total_quantity": str(change_order.before_total_quantity or 0),
            "after_total_quantity": str(change_order.after_total_quantity or 0),
            "before_total_amount": fmt_amount(change_order.before_total_amount or 0),
            "after_total_amount": fmt_amount(change_order.after_total_amount or 0),
            "delta_amount": fmt_amount(change_order.delta_amount or 0),
            "applied_at": to_api_isoformat(change_order.applied_at) if change_order.applied_at else None,
            "notes": change_order.notes,
            "created_at": to_api_isoformat(change_order.created_at) if change_order.created_at else None,
            "items": items_data,
        }

    async def _format_shipment_notice_data(self, notice: ShipmentNotice) -> Dict[str, Any]:
        """格式化发货通知单数据"""
        fmt = await self._resolve_print_numeric_formatters(notice.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        items = await ShipmentNoticeItem.filter(
            tenant_id=notice.tenant_id, notice_id=notice.id
        ).all()
        items_data = [
            {
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec,
                "material_unit": i.material_unit,
                "notice_quantity": str(i.notice_quantity or 0),
                "unit_price": fmt_price(i.unit_price or 0),
                "total_amount": fmt_amount(i.total_amount or 0),
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "shipment_notice",
            "code": notice.notice_code,
            "notice_code": notice.notice_code,
            "sales_order_code": notice.sales_order_code,
            "customer_name": notice.customer_name,
            "customer_contact": notice.customer_contact,
            "customer_phone": notice.customer_phone,
            "warehouse_name": notice.warehouse_name,
            "planned_ship_date": to_api_isoformat(notice.planned_ship_date) if notice.planned_ship_date else None,
            "shipping_address": notice.shipping_address,
            "status": notice.status,
            "notified_at": to_api_isoformat(notice.notified_at) if notice.notified_at else None,
            "sales_delivery_code": notice.sales_delivery_code,
            "total_quantity": str(notice.total_quantity or 0),
            "total_amount": fmt_amount(notice.total_amount or 0),
            "notes": notice.notes,
            "created_at": to_api_isoformat(notice.created_at) if notice.created_at else None,
            "items": items_data,
        }

    async def _format_sales_return_data(self, sales_return: SalesReturn) -> Dict[str, Any]:
        """格式化销售退货单数据"""
        fmt = await self._resolve_print_numeric_formatters(sales_return.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        items = await SalesReturnItem.filter(
            tenant_id=sales_return.tenant_id, return_id=sales_return.id
        ).all()
        items_data = [
            {
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec,
                "material_unit": i.material_unit,
                "return_quantity": str(i.return_quantity or 0),
                "unit_price": fmt_price(i.unit_price or 0),
                "total_amount": fmt_amount(i.total_amount or 0),
                "batch_number": i.batch_number,
                "location_code": i.location_code,
                "status": i.status,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "sales_return",
            "code": sales_return.return_code,
            "return_code": sales_return.return_code,
            "sales_delivery_code": sales_return.sales_delivery_code,
            "sales_order_code": sales_return.sales_order_code,
            "customer_name": sales_return.customer_name,
            "warehouse_name": sales_return.warehouse_name,
            "return_time": to_api_isoformat(sales_return.return_time) if sales_return.return_time else None,
            "returner_name": sales_return.returner_name,
            "review_status": sales_return.review_status,
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=sales_return.tenant_id,
                entity_type="sales_return",
                entity_id=sales_return.id,
                fallback=sales_return.reviewer_name,
            ),
            "review_time": to_api_isoformat(sales_return.review_time) if sales_return.review_time else None,
            "return_reason": sales_return.return_reason,
            "return_type": sales_return.return_type,
            "status": sales_return.status,
            "total_quantity": str(sales_return.total_quantity or 0),
            "total_amount": fmt_amount(sales_return.total_amount or 0),
            "shipping_method": await _resolve_print_dictionary_label(
                sales_return.tenant_id, "SHIPPING_METHOD", sales_return.shipping_method
            ),
            "tracking_number": sales_return.tracking_number,
            "shipping_address": sales_return.shipping_address,
            "notes": sales_return.notes,
            "created_at": to_api_isoformat(sales_return.created_at) if sales_return.created_at else None,
            "items": items_data,
        }

    async def _format_other_inbound_data(self, inbound: OtherInbound) -> Dict[str, Any]:
        """格式化其他入库单数据"""
        fmt = await self._resolve_print_numeric_formatters(inbound.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        items = await OtherInboundItem.filter(tenant_id=inbound.tenant_id, inbound_id=inbound.id).all()
        items_data = [
            {
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_unit": i.material_unit,
                "inbound_quantity": str(i.inbound_quantity),
                "unit_price": fmt_price(i.unit_price),
                "total_amount": fmt_amount(i.total_amount),
                "batch_number": i.batch_number,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "other_inbound",
            "code": inbound.inbound_code,
            "reason_type": inbound.reason_type,
            "reason_desc": inbound.reason_desc,
            "warehouse_name": inbound.warehouse_name,
            "total_quantity": str(inbound.total_quantity),
            "total_amount": fmt_amount(inbound.total_amount),
            "status": inbound.status,
            "receiver_name": inbound.receiver_name,
            "receipt_time": to_api_isoformat(inbound.receipt_time) if inbound.receipt_time else None,
            "notes": inbound.notes,
            "created_at": to_api_isoformat(inbound.created_at) if inbound.created_at else None,
            "items": items_data,
        }

    async def _format_other_outbound_data(self, outbound: OtherOutbound) -> Dict[str, Any]:
        """格式化其他出库单数据"""
        fmt = await self._resolve_print_numeric_formatters(outbound.tenant_id)
        fmt_qty, fmt_price, fmt_amount = fmt["fmt_qty"], fmt["fmt_price"], fmt["fmt_amount"]
        items = await OtherOutboundItem.filter(
            tenant_id=outbound.tenant_id,
            outbound_id=outbound.id,
        ).order_by("id")
        items_data = [
            {
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": getattr(i, "material_spec", None) or "",
                "material_unit": i.material_unit,
                "outbound_quantity": fmt_qty(i.outbound_quantity),
                "unit_price": fmt_price(i.unit_price, blank_zero=True),
                "total_amount": fmt_amount(i.total_amount, blank_zero=True),
                "warehouse_name": getattr(i, "warehouse_name", None) or outbound.warehouse_name or "",
                "location_code": getattr(i, "location_code", None) or "",
                "batch_number": i.batch_number,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "other_outbound",
            "code": outbound.outbound_code,
            "bill_type_label": "标准其他出库单",
            "reason_type": outbound.reason_type,
            "reason_desc": outbound.reason_desc,
            "warehouse_name": outbound.warehouse_name,
            "pick_department_name": getattr(outbound, "pick_department_name", None) or "",
            "picker_name": getattr(outbound, "picker_name", None) or "",
            "pick_date": outbound.pick_date.isoformat() if getattr(outbound, "pick_date", None) else None,
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=outbound.tenant_id,
                entity_type="other_outbound",
                entity_id=outbound.id,
                fallback=getattr(outbound, "reviewer_name", None),
            ),
            "created_by_name": getattr(outbound, "created_by_name", None) or "",
            "total_quantity": fmt_qty(outbound.total_quantity),
            "total_amount": fmt_amount(outbound.total_amount),
            "status": outbound.status,
            "deliverer_name": outbound.deliverer_name,
            "delivery_time": to_api_isoformat(outbound.delivery_time) if outbound.delivery_time else None,
            "notes": outbound.notes,
            "created_at": to_api_isoformat(outbound.created_at) if outbound.created_at else None,
            "items": items_data,
        }

    async def _format_quotation_data(self, quotation: Quotation) -> Dict[str, Any]:
        """格式化报价单数据"""
        fmt = await self._resolve_print_numeric_formatters(quotation.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        items = await QuotationItem.filter(
            tenant_id=quotation.tenant_id, quotation_id=quotation.id
        ).order_by("id").all()
        material_by_id: Dict[int, Material] = {}
        mids = [i.material_id for i in items if getattr(i, "material_id", None)]
        if mids:
            mats = await Material.filter(tenant_id=quotation.tenant_id, id__in=list(set(mids))).all()
            material_by_id = {m.id: m for m in mats}

        async def _first_material_image_preview_url(tenant: int, images: Any) -> str:
            """物料 images 多为文件 UUID 列表，需转为带 token 的下载地址供打印模板访问。"""
            if not images:
                return ""
            first: Any = None
            if isinstance(images, str):
                first = images.strip()
            elif isinstance(images, list) and len(images) > 0:
                first = images[0]
            if first is None:
                return ""
            if isinstance(first, dict):
                u = first.get("url") or first.get("src") or first.get("path") or first.get("uuid") or first.get("id")
                first = u
            if not isinstance(first, str):
                return ""
            s = first.strip()
            if not s:
                return ""
            if s.startswith("http://") or s.startswith("https://"):
                return s
            try:
                return await FilePreviewService.generate_simple_preview_url(s, tenant, size=256)
            except Exception:
                return ""

        items_data = []
        for i in items:
            mat = material_by_id.get(i.material_id) if getattr(i, "material_id", None) else None
            # 中文简称：与行快照名称一致（物料主数据名称与明细行通常同步）
            chinese_short_name = (mat.name if mat else None) or i.material_name or ""
            # 型号：优先主数据 model，否则用明细规格
            model_number = ""
            if mat and getattr(mat, "model", None) and str(mat.model).strip():
                model_number = str(mat.model).strip()
            if not model_number:
                model_number = (i.material_spec or "").strip()
            image_url = ""
            if mat:
                image_url = await _material_image_data_url_for_pdfme(quotation.tenant_id, mat.images)
                if not image_url:
                    image_url = await _first_material_image_preview_url(quotation.tenant_id, mat.images)

            items_data.append(
                {
                    "chinese_short_name": chinese_short_name,
                    "model_number": model_number,
                    "image_url": image_url,
                    "material_code": i.material_code,
                    "material_name": i.material_name,
                    "material_spec": i.material_spec,
                    "material_unit": i.material_unit,
                    "partner_material_code": (getattr(i, "partner_material_code", None) or "").strip(),
                    "partner_material_name": (getattr(i, "partner_material_name", None) or "").strip(),
                    "quote_quantity": str(i.quote_quantity),
                    "unit_price": fmt_price(i.unit_price),
                    "tax_rate": str(getattr(i, "tax_rate", None) or 0),
                    "total_amount": fmt_amount(i.total_amount),
                    "delivery_date": to_api_isoformat(i.delivery_date) if i.delivery_date else None,
                    "notes": i.notes,
                }
            )
        vn = int(getattr(quotation, "version_no", None) or 1)
        series = getattr(quotation, "quotation_series_code", None) or quotation.quotation_code
        shipping_method_label = await _resolve_print_dictionary_label(
            quotation.tenant_id, "SHIPPING_METHOD", quotation.shipping_method
        )
        payment_terms_label = await _resolve_print_dictionary_label(
            quotation.tenant_id, "PAYMENT_TERMS", quotation.payment_terms
        )
        return {
            "document_type": "quotation",
            "code": quotation.quotation_code,
            "quotation_series_code": series,
            "version_no": vn,
            # 与前端列表一致，避免 Rev.n 对中文用户不直观（模板仅用 revision_label 时可单独引用）
            "revision_label": f"第{vn}版",
            "is_latest_in_series": getattr(quotation, "is_latest_in_series", True),
            "formal_document_generated_at": (
                to_api_isoformat(quotation.formal_document_generated_at)
                if getattr(quotation, "formal_document_generated_at", None)
                else None
            ),
            "review_status": quotation.review_status,
            "currency_code": quotation.currency_code or "CNY",
            "customer_name": quotation.customer_name,
            "customer_contact": quotation.customer_contact,
            "customer_phone": quotation.customer_phone,
            "quotation_date": to_api_isoformat(quotation.quotation_date) if quotation.quotation_date else None,
            "valid_until": to_api_isoformat(quotation.valid_until) if quotation.valid_until else None,
            "delivery_date": to_api_isoformat(quotation.delivery_date) if quotation.delivery_date else None,
            "total_quantity": str(quotation.total_quantity),
            "total_amount": fmt_amount(quotation.total_amount),
            "price_type": getattr(quotation, "price_type", None) or DEFAULT_SALES_PRICE_TYPE,
            "status": quotation.status,
            "salesman_name": quotation.salesman_name,
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=quotation.tenant_id,
                entity_type="quotation",
                entity_id=quotation.id,
                fallback=getattr(quotation, "reviewer_name", None),
            ),
            "shipping_address": quotation.shipping_address,
            "shipping_method": shipping_method_label,
            "payment_terms": payment_terms_label,
            "notes": quotation.notes,
            "created_at": to_api_isoformat(quotation.created_at) if quotation.created_at else None,
            "items": items_data,
        }

    async def _format_sales_contract_data(self, contract: SalesContract) -> Dict[str, Any]:
        """格式化销售合同数据"""
        fmt = await self._resolve_print_numeric_formatters(contract.tenant_id)
        fmt_price, fmt_amount = fmt["fmt_price"], fmt["fmt_amount"]
        items = await SalesContractItem.filter(
            tenant_id=contract.tenant_id, contract_id=contract.id
        ).all()
        material_by_id: Dict[int, Material] = {}
        mids = [i.material_id for i in items if getattr(i, "material_id", None)]
        if mids:
            mats = await Material.filter(tenant_id=contract.tenant_id, id__in=list(set(mids))).all()
            material_by_id = {m.id: m for m in mats}

        items_data = []
        for i in items:
            mat = material_by_id.get(i.material_id) if getattr(i, "material_id", None) else None
            chinese_short_name = (mat.name if mat else None) or i.material_name or ""
            model_number = ""
            if mat and getattr(mat, "model", None) and str(mat.model).strip():
                model_number = str(mat.model).strip()
            if not model_number:
                model_number = (i.material_spec or "").strip()
            image_url = ""
            if mat:
                image_url = await _material_image_data_url_for_pdfme(contract.tenant_id, mat.images)
            items_data.append(
                {
                    "material_code": i.material_code,
                    "material_name": i.material_name,
                    "material_spec": i.material_spec,
                    "material_unit": i.material_unit,
                    "partner_material_code": (getattr(i, "partner_material_code", None) or "").strip(),
                    "partner_material_name": (getattr(i, "partner_material_name", None) or "").strip(),
                    "contract_quantity": str(i.contract_quantity),
                    "released_quantity": str(i.released_quantity or 0),
                    "unit_price": fmt_price(i.unit_price),
                    "tax_rate": str(getattr(i, "tax_rate", None) or 0),
                    "total_amount": fmt_amount(i.total_amount),
                    "delivery_date": to_api_isoformat(i.delivery_date) if i.delivery_date else None,
                    "notes": i.notes,
                    "chinese_short_name": chinese_short_name,
                    "model_number": model_number,
                    "image_url": image_url,
                    "quote_quantity": str(i.contract_quantity),
                }
            )
        rem_qty = max(
            0,
            float(contract.total_quantity or 0) - float(contract.released_quantity or 0),
        )
        rem_amt = max(
            0,
            float(contract.total_amount or 0) - float(contract.released_amount or 0),
        )
        shipping_method_label = await _resolve_print_dictionary_label(
            contract.tenant_id, "SHIPPING_METHOD", contract.shipping_method
        )
        payment_terms_label = await _resolve_print_dictionary_label(
            contract.tenant_id, "PAYMENT_TERMS", contract.payment_terms
        )
        contract_type_label = _resolve_sales_contract_type_label(contract.contract_type)
        currency_code = contract.currency_code or "CNY"
        customer_invoice_fields = await _resolve_customer_invoice_print_fields(
            contract.tenant_id, getattr(contract, "customer_id", None)
        )
        return {
            "document_type": "sales_contract",
            "code": contract.contract_code,
            "contract_code": contract.contract_code,
            "contract_type": contract_type_label,
            "version_no": int(getattr(contract, "version_no", None) or 1),
            "review_status": contract.review_status,
            "currency_code": currency_code,
            "customer_name": contract.customer_name,
            "customer_contact": contract.customer_contact,
            "customer_phone": contract.customer_phone,
            **customer_invoice_fields,
            "contract_date": to_api_isoformat(contract.contract_date) if contract.contract_date else None,
            "valid_from": to_api_isoformat(contract.valid_from) if contract.valid_from else None,
            "valid_to": to_api_isoformat(contract.valid_to) if contract.valid_to else None,
            "total_quantity": str(contract.total_quantity),
            "total_amount": fmt_amount(contract.total_amount),
            "released_quantity": str(contract.released_quantity or 0),
            "released_amount": fmt_amount(contract.released_amount or 0),
            "remaining_quantity": str(rem_qty),
            "remaining_amount": fmt_amount(rem_amt),
            "price_type": getattr(contract, "price_type", None) or DEFAULT_SALES_PRICE_TYPE,
            "status": contract.status,
            "salesman_name": contract.salesman_name,
            "reviewer_name": await self._resolve_print_reviewer_name(
                tenant_id=contract.tenant_id,
                entity_type="sales_contract",
                entity_id=contract.id,
                fallback=getattr(contract, "reviewer_name", None),
            ),
            "shipping_address": contract.shipping_address,
            "shipping_method": shipping_method_label,
            "payment_terms": payment_terms_label,
            "quotation_code": contract.quotation_code,
            "term_group_name": contract.term_group_name,
            "contract_terms": _format_sales_contract_terms_for_print(contract.contract_terms),
            "contract_terms_raw": contract.contract_terms,
            "notes": contract.notes,
            "created_at": to_api_isoformat(contract.created_at) if contract.created_at else None,
            "items": items_data,
        }

    async def _format_material_borrow_data(self, borrow: MaterialBorrow) -> Dict[str, Any]:
        """格式化借料单数据"""
        items = await MaterialBorrowItem.filter(tenant_id=borrow.tenant_id, borrow_id=borrow.id).all()
        items_data = [
            {
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec,
                "material_unit": i.material_unit,
                "borrow_quantity": str(i.borrow_quantity),
                "returned_quantity": str(i.returned_quantity or 0),
                "warehouse_name": i.warehouse_name,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "material_borrow",
            "code": borrow.borrow_code,
            "warehouse_name": borrow.warehouse_name,
            "borrower_name": borrow.borrower_name,
            "department": borrow.department,
            "expected_return_date": to_api_isoformat(borrow.expected_return_date) if borrow.expected_return_date else None,
            "borrow_time": to_api_isoformat(borrow.borrow_time) if borrow.borrow_time else None,
            "total_quantity": str(borrow.total_quantity),
            "status": borrow.status,
            "notes": borrow.notes,
            "created_at": to_api_isoformat(borrow.created_at) if borrow.created_at else None,
            "items": items_data,
        }

    async def _format_material_return_data(self, return_obj: MaterialReturn) -> Dict[str, Any]:
        """格式化还料单数据"""
        items = await MaterialReturnItem.filter(tenant_id=return_obj.tenant_id, return_id=return_obj.id).all()
        items_data = [
            {
                "material_code": i.material_code,
                "material_name": i.material_name,
                "material_spec": i.material_spec,
                "material_unit": i.material_unit,
                "return_quantity": str(i.return_quantity),
                "warehouse_name": i.warehouse_name,
                "notes": i.notes,
            }
            for i in items
        ]
        return {
            "document_type": "material_return",
            "code": return_obj.return_code,
            "borrow_code": return_obj.borrow_code,
            "warehouse_name": return_obj.warehouse_name,
            "returner_name": return_obj.returner_name,
            "return_time": to_api_isoformat(return_obj.return_time) if return_obj.return_time else None,
            "total_quantity": str(return_obj.total_quantity),
            "status": return_obj.status,
            "notes": return_obj.notes,
            "created_at": to_api_isoformat(return_obj.created_at) if return_obj.created_at else None,
            "items": items_data,
        }

    async def _format_delivery_notice_data(self, notice) -> Dict[str, Any]:
        """格式化送货单数据"""
        from apps.kuaizhizao.models.delivery_notice_item import DeliveryNoticeItem
        from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

        fmt = await self._resolve_print_numeric_formatters(notice.tenant_id)
        fmt_qty, fmt_price, fmt_amount = fmt["fmt_qty"], fmt["fmt_price"], fmt["fmt_amount"]
        items = await DeliveryNoticeItem.filter(tenant_id=notice.tenant_id, notice_id=notice.id).all()
        delivery_item_ids = [
            int(i.delivery_item_id) for i in items if int(i.delivery_item_id or 0) > 0
        ]
        delivery_by_id: Dict[int, SalesDeliveryItem] = {}
        if delivery_item_ids:
            delivery_rows = await SalesDeliveryItem.filter(
                tenant_id=notice.tenant_id,
                id__in=delivery_item_ids,
            ).all()
            delivery_by_id = {int(row.id): row for row in delivery_rows}
        items_data = []
        for i in items:
            linked = delivery_by_id.get(int(i.delivery_item_id or 0))
            items_data.append(
                {
                    "material_code": i.material_code,
                    "material_name": i.material_name,
                    "material_spec": i.material_spec,
                    "material_unit": i.material_unit,
                    "notice_quantity": fmt_qty(i.notice_quantity),
                    "unit_price": fmt_price(i.unit_price),
                    "total_amount": fmt_amount(i.total_amount),
                    "customer_order_no": getattr(linked, "customer_order_no", None) or "",
                    "batch_number": getattr(linked, "batch_number", None) or "",
                    "pricing_method": i.material_unit or "",
                    "weight": "",
                    "notes": i.notes,
                }
            )
        receiving_unit_initials = await _resolve_contract_buyer_header_initials(
            notice.tenant_id,
            sales_order_id=getattr(notice, "sales_order_id", None),
            sales_delivery_id=getattr(notice, "sales_delivery_id", None),
            customer_id=getattr(notice, "customer_id", None),
            customer_name=getattr(notice, "customer_name", None),
        )
        delivery_date_label = await _resolve_delivery_date_label_for_chenao(notice.tenant_id, notice)
        customer_short_name = receiving_unit_initials
        receiving_unit = receiving_unit_initials
        company_profile = await _resolve_company_profile_for_print(notice.tenant_id)
        reviewer_name = ""
        if int(getattr(notice, "sales_delivery_id", 0) or 0) > 0:
            reviewer_name = await self._resolve_print_reviewer_name(
                tenant_id=notice.tenant_id,
                entity_type="sales_delivery",
                entity_id=int(notice.sales_delivery_id),
                fallback="",
            )
        return {
            "document_type": "delivery_notice",
            "document_id": notice.id,
            "code": notice.notice_code,
            "customer_id": notice.customer_id,
            "sales_order_id": notice.sales_order_id,
            "sales_delivery_id": notice.sales_delivery_id,
            "receiving_unit_initials": receiving_unit_initials,
            "receiving_unit": receiving_unit,
            "customer_short_name": customer_short_name,
            "delivery_unit_name": "宸澳电气",
            "delivery_date_label": delivery_date_label,
            "sales_delivery_code": notice.sales_delivery_code,
            "sales_order_code": notice.sales_order_code,
            "customer_name": notice.customer_name,
            "customer_contact": notice.customer_contact,
            "customer_phone": notice.customer_phone,
            "planned_delivery_date": to_api_isoformat(notice.planned_delivery_date) if notice.planned_delivery_date else None,
            "carrier": notice.carrier,
            "tracking_number": notice.tracking_number,
            "shipping_address": notice.shipping_address,
            "status": notice.status,
            "sent_at": to_api_isoformat(notice.sent_at) if notice.sent_at else None,
            "total_quantity": str(notice.total_quantity),
            "total_amount": fmt_amount(notice.total_amount),
            "notes": notice.notes,
            "created_at": to_api_isoformat(notice.created_at) if notice.created_at else None,
            "created_by_name": getattr(notice, "created_by_name", None) or "",
            "reviewer_name": reviewer_name,
            "company_name": company_profile.get("company_name") or "",
            "company_address": company_profile.get("company_address") or "",
            "company_contact_info": company_profile.get("company_contact_info") or "",
            "company_description": company_profile.get("company_description") or "",
            "items": items_data,
        }

    async def _format_product_quality_certificate_data(self, inspection) -> Dict[str, Any]:
        """格式化产品合格证打印变量（来源：成品检验单）。"""
        return {
            "document_type": "product_quality_certificate",
            "code": inspection.inspection_code,
            "inspection_code": inspection.inspection_code,
            "release_certificate": inspection.release_certificate,
            "certificate_issued": inspection.certificate_issued,
            "material_code": inspection.material_code,
            "material_name": inspection.material_name,
            "material_spec": inspection.material_spec,
            "batch_number": inspection.batch_number,
            "inspection_quantity": str(inspection.inspection_quantity),
            "qualified_quantity": str(inspection.qualified_quantity),
            "quality_status": inspection.quality_status,
            "inspection_result": inspection.inspection_result,
            "inspector_name": inspection.inspector_name,
            "inspection_time": to_api_isoformat(inspection.inspection_time) if inspection.inspection_time else None,
            "work_order_code": inspection.work_order_code,
            "sales_order_code": inspection.sales_order_code,
            "customer_name": inspection.customer_name,
            "inspection_standard": inspection.inspection_standard,
            "notes": inspection.notes,
        }

    @staticmethod
    async def resolve_quality_certificates_for_delivery_notice(
        tenant_id: int,
        notice_id: int,
    ) -> list[Dict[str, Any]]:
        """按送货单明细关联已出具合格证的成品检验单。"""
        from apps.kuaizhizao.models.delivery_notice import DeliveryNotice
        from apps.kuaizhizao.models.delivery_notice_item import DeliveryNoticeItem
        from apps.kuaizhizao.models.finished_goods_inspection import FinishedGoodsInspection

        notice = await DeliveryNotice.get_or_none(
            tenant_id=tenant_id, id=notice_id, deleted_at__isnull=True
        )
        if not notice:
            raise NotFoundError(f"送货单不存在: {notice_id}")

        items = await DeliveryNoticeItem.filter(tenant_id=tenant_id, notice_id=notice_id).all()
        material_ids = {i.material_id for i in items if i.material_id}
        if not material_ids:
            return []

        query = FinishedGoodsInspection.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            material_id__in=list(material_ids),
            certificate_issued=True,
            quality_status="合格",
        )
        if notice.sales_order_id:
            query = query.filter(sales_order_id=notice.sales_order_id)

        inspections = await query.order_by("-inspection_time", "-id").all()
        seen_materials: set[int] = set()
        results: list[Dict[str, Any]] = []
        for insp in inspections:
            if insp.material_id in seen_materials:
                continue
            seen_materials.add(insp.material_id)
            results.append(
                {
                    "inspection_id": insp.id,
                    "inspection_code": insp.inspection_code,
                    "material_code": insp.material_code,
                    "material_name": insp.material_name,
                    "release_certificate": insp.release_certificate,
                }
            )
        return results

    async def _format_equipment_cards_data(
        self,
        tenant_id: int,
        equipment_uuids: list[str],
        i18n: PrintLocalization | None = None,
    ) -> Dict[str, Any]:
        """格式化设备标识卡打印变量（支持批量）。"""
        from apps.kuaizhizao.models.equipment import Equipment
        from core.services.qrcode.qrcode_service import QRCodeService

        loc = i18n or await PrintLocalization.for_tenant(tenant_id)
        ordered_uuids = [str(u).strip() for u in equipment_uuids if str(u).strip()]
        if not ordered_uuids:
            raise ValidationError("请选择要打印的设备")

        rows = await Equipment.filter(
            tenant_id=tenant_id,
            uuid__in=ordered_uuids,
            deleted_at__isnull=True,
        ).all()
        by_uuid = {str(eq.uuid): eq for eq in rows}
        missing = [u for u in ordered_uuids if u not in by_uuid]
        if missing:
            raise NotFoundError(f"设备不存在: {missing[0]}")

        def _fmt_date(value: Any) -> str:
            if value is None or value == "":
                return ""
            if hasattr(value, "strftime"):
                return value.strftime("%Y-%m-%d")
            text = str(value).strip()
            return text[:10] if text else ""

        items: list[Dict[str, Any]] = []
        for uuid in ordered_uuids:
            eq = by_uuid[uuid]
            bind = (getattr(eq, "qr_bind_code", None) or "").strip()
            if bind:
                qr = QRCodeService.generate_raw_content_qrcode(bind, size=3, border=1)
            else:
                qr = QRCodeService.generate_equipment_qrcode(
                    equipment_uuid=str(eq.uuid),
                    equipment_code=eq.code or "",
                    equipment_name=eq.name or "",
                    size=3,
                    border=1,
                )
            line_name = (getattr(eq, "production_line_name", None) or "").strip()
            workshop_name = (eq.workshop_name or "").strip()
            affiliation = line_name or workshop_name
            items.append(
                {
                    "id": eq.id,
                    "uuid": str(eq.uuid),
                    "code": eq.code,
                    "name": eq.name,
                    "model": eq.model,
                    "type": eq.type,
                    "workshop_name": eq.workshop_name,
                    "production_line_name": getattr(eq, "production_line_name", None),
                    "affiliation": affiliation,
                    "purchase_date": _fmt_date(eq.purchase_date),
                    "installation_date": _fmt_date(eq.installation_date),
                    "status": loc.document_status(eq.status) if eq.status else eq.status,
                    "qr_bind_code": bind or None,
                    "qrcode_image": qr.get("qrcode_image") or "",
                }
            )

        first = by_uuid[ordered_uuids[0]]
        # item：设计器单卡变量；items：批量循环。两者都提供，避免缺 for 时渲染报 item undefined
        return {
            "document_type": "equipment_card",
            "document_id": first.id,
            "code": first.code,
            "name": first.name,
            "card_title": "设备卡",
            "items": items,
            "item": items[0] if items else {},
        }

    async def _format_mold_cards_data(
        self,
        tenant_id: int,
        mold_uuids: list[str],
        i18n: PrintLocalization | None = None,
    ) -> Dict[str, Any]:
        """格式化模具卡打印变量（支持批量）。"""
        from apps.kuaizhizao.models.mold import Mold
        from core.services.qrcode.qrcode_service import QRCodeService

        loc = i18n or await PrintLocalization.for_tenant(tenant_id)
        ordered_uuids = [str(u).strip() for u in mold_uuids if str(u).strip()]
        if not ordered_uuids:
            raise ValidationError("请选择要打印的模具")

        rows = await Mold.filter(
            tenant_id=tenant_id,
            uuid__in=ordered_uuids,
            deleted_at__isnull=True,
        ).all()
        by_uuid = {str(m.uuid): m for m in rows}
        missing = [u for u in ordered_uuids if u not in by_uuid]
        if missing:
            raise NotFoundError(f"模具不存在: {missing[0]}")

        def _fmt_date(value: Any) -> str:
            if value is None or value == "":
                return ""
            if hasattr(value, "strftime"):
                return value.strftime("%Y-%m-%d")
            text = str(value).strip()
            return text[:10] if text else ""

        items: list[Dict[str, Any]] = []
        for uuid in ordered_uuids:
            mold = by_uuid[uuid]
            qr = QRCodeService.generate_mold_qrcode(
                mold_uuid=str(mold.uuid),
                mold_code=mold.code or "",
                mold_name=mold.name or "",
                size=3,
                border=1,
            )
            affiliation = (getattr(mold, "storage_location", None) or "").strip()
            items.append(
                {
                    "id": mold.id,
                    "uuid": str(mold.uuid),
                    "code": mold.code,
                    "name": mold.name,
                    "model": mold.model,
                    "type": mold.type,
                    "storage_location": getattr(mold, "storage_location", None),
                    "affiliation": affiliation,
                    "purchase_date": _fmt_date(mold.purchase_date),
                    "installation_date": _fmt_date(mold.installation_date),
                    "status": loc.document_status(mold.status) if mold.status else mold.status,
                    "qrcode_image": qr.get("qrcode_image") or "",
                }
            )

        first = by_uuid[ordered_uuids[0]]
        return {
            "document_type": "mold_card",
            "document_id": first.id,
            "code": first.code,
            "name": first.name,
            "card_title": "模具卡",
            "items": items,
            "item": items[0] if items else {},
        }

    async def _format_eight_d_report_data_async(
        self, tenant_id: int, report: Any, i18n: PrintLocalization | None = None
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.services.eight_d_collaboration_service import EightDCollaborationService

        base = self._format_eight_d_report_data(report, i18n)
        assignments = await EightDCollaborationService.list_assignments(tenant_id, report.id)
        actions = await EightDCollaborationService.list_action_items(tenant_id, report.id)
        base["stage_assignments"] = [a.model_dump() for a in assignments]
        base["action_items"] = [a.model_dump() for a in actions]
        base["items"] = base["action_items"]
        return base

    def _format_eight_d_report_data(
        self, report: Any, i18n: PrintLocalization | None = None
    ) -> Dict[str, Any]:
        """格式化 8D 报告打印变量（阶段正文为 HTML，模板侧用 |safe）。"""
        from apps.kuaizhizao.services.quality_improvement_service import _8D_STAGE_LABELS

        def _stage_html(field: str) -> str:
            raw = getattr(report, field, None)
            return str(raw or "").strip()

        status = str(getattr(report, "status", "") or "")
        severity_map = {"minor": "轻微", "major": "严重", "critical": "紧急"}
        severity = str(getattr(report, "severity", "") or "")
        return {
            "document_type": "eight_d_report",
            "document_id": report.id,
            "code": report.report_code,
            "report_code": report.report_code,
            "title": report.title,
            "status": _8D_STAGE_LABELS.get(status, status),
            "status_code": status,
            "severity": severity_map.get(severity, severity),
            "owner_name": report.owner_name,
            "due_date": i18n.format_datetime(report.due_date) if i18n else report.due_date,
            "verification_result": report.verification_result,
            "remarks": report.remarks,
            "created_by_name": report.created_by_name,
            "created_at": i18n.format_datetime(report.created_at) if i18n else report.created_at,
            "closed_at": i18n.format_datetime(report.closed_at) if i18n else report.closed_at,
            "d0_prepare": _stage_html("d0_prepare"),
            "d1_team": _stage_html("d1_team"),
            "d2_problem": _stage_html("d2_problem"),
            "d3_containment": _stage_html("d3_containment"),
            "d4_root_cause": _stage_html("d4_root_cause"),
            "d5_corrective_action": _stage_html("d5_corrective_action"),
            "d6_implement_result": _stage_html("d6_implement_result"),
            "d7_prevent_recurrence": _stage_html("d7_prevent_recurrence"),
            "d8_team_congratulation": _stage_html("d8_team_congratulation"),
            "items": [],
        }

    async def _generate_default_print(
        self,
        document_type: str,
        document_data: Dict[str, Any],
        output_format: str
    ) -> Dict[str, Any]:
        """生成默认打印格式（当没有模板时）"""
        # 生成简单的HTML格式
        html_content = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>{document_data.get('code', '单据')}</title>
            <style>
                body {{ font-family: Arial, sans-serif; margin: 20px; }}
                h1 {{ color: #333; }}
                table {{ width: 100%; border-collapse: collapse; margin-top: 20px; }}
                th, td {{ border: 1px solid #ddd; padding: 8px; text-align: left; }}
                th {{ background-color: #f2f2f2; }}
            </style>
        </head>
        <body>
            <h1>{document_data.get('code', '单据')}</h1>
            <table>
        """
        
        for key, value in document_data.items():
            if value is not None and key != "document_type":
                html_content += f"<tr><th>{key}</th><td>{value}</td></tr>\n"
        
        html_content += """
            </table>
        </body>
        </html>
        """
        
        return {
            "success": True,
            "document_type": document_type,
            "output_format": output_format,
            "content": html_content,
            "message": "使用默认格式打印"
        }

