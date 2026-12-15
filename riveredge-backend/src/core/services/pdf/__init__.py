"""Core PDF utilities (Playwright HTML → PDF)."""

from core.services.pdf.playwright_engine import (
    apply_usable_playwright_browsers_path,
    apply_writable_playwright_tmpdir,
    html_to_pdf_bytes_playwright_async,
    inject_base_href_for_playwright,
    parse_css_page_size,
    run_playwright_with_dedicated_loop,
    shrink_data_image_url,
    shrink_oversized_data_images_in_html,
)

__all__ = [
    "apply_usable_playwright_browsers_path",
    "apply_writable_playwright_tmpdir",
    "html_to_pdf_bytes_playwright_async",
    "inject_base_href_for_playwright",
    "parse_css_page_size",
    "run_playwright_with_dedicated_loop",
    "shrink_data_image_url",
    "shrink_oversized_data_images_in_html",
]
