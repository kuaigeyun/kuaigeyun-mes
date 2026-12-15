/**
 * 单据打印 API（DocumentPrintService.print_document）JSON 响应辅助
 */

import { downloadFile } from './fileDownload';

export type DocumentPrintApiResult = {
  success?: boolean;
  content?: string;
  message?: string;
  template_uuid?: string | null;
  template_code?: string | null;
  output_format?: string;
  content_encoding?: string;
  mime_type?: string;
  filename?: string;
};

export function escapeHtml(s: string | number | undefined | null): string {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 从编译后 HTML 的 @page 规则解析页边距与纸张尺寸（与模板 designer_schema 一致） */
export function parsePrintPageLayout(html: string): {
  width: string;
  minHeight: string;
  margin: string;
} {
  const pageBlock = html.match(/@page\s*\{([^}]+)\}/i)?.[1] ?? '';
  const margin = pageBlock.match(/\bmargin\s*:\s*([^;]+)/i)?.[1]?.trim() || '10mm 10mm 10mm 10mm';
  const sizeRaw = pageBlock.match(/\bsize\s*:\s*([^;]+)/i)?.[1]?.trim() || '210mm 297mm';
  const dimParts = sizeRaw.split(/\s+/).filter((part) => /\d/.test(part));
  return {
    width: dimParts[0] || '210mm',
    minHeight: dimParts[1] || '297mm',
    margin,
  };
}

/** @deprecated 使用 parsePrintPageLayout */
export function parsePrintPageMarginCss(html: string): string {
  return parsePrintPageLayout(html).margin;
}

export type PrintPreviewScreenOptions = {
  /** 纸张圆角，与 token.borderRadiusLG 一致 */
  borderRadius?: number;
};

/**
 * 预览 iframe 内模拟「纸张 + 页边距」（仅 screen）。
 * 样式注入在文档末尾，覆盖模板 body{padding:0!important}，不影响实际打印/PDF 的 @page margin。
 */
export function withPrintPreviewScreenPadding(
  html: string,
  options?: PrintPreviewScreenOptions,
): string {
  const { width, minHeight, margin } = parsePrintPageLayout(html);
  const borderRadius = options?.borderRadius ?? 8;
  const style = `<style id="uni-print-preview-screen">
@media screen{
  html{margin:0;padding:16px;background:#e2e8f0;box-sizing:border-box;}
  body{
    width:${width}!important;
    min-height:${minHeight}!important;
    max-width:100%;
    margin:0 auto!important;
    padding:${margin}!important;
    box-sizing:border-box!important;
    background:#fff!important;
    border-radius:${borderRadius}px!important;
    box-shadow:0 1px 4px rgba(15,23,42,.08);
  }
}
</style>`;
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${style}</body>`);
  }
  return `${html}${style}`;
}

function extractHtmlHeadInner(html: string): string {
  const m = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  return m?.[1]?.trim() ?? '';
}

function extractHtmlBodyInner(html: string): string {
  const m = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (m?.[1] != null) return m[1];
  return html;
}

/**
 * 多张单据打印 HTML 拼接：各自成页（page-break），预览区上下分开展示。
 * 单张原样返回。
 */
export function joinPrintHtmlDocuments(htmlList: string[]): string {
  const parts = htmlList.map((h) => String(h || '').trim()).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  const head = parts.map(extractHtmlHeadInner).filter(Boolean).join('\n');
  const sections = parts
    .map((html, index) => {
      const body = extractHtmlBodyInner(html);
      const breakEl =
        index < parts.length - 1
          ? '<div class="uni-print-doc-break" style="page-break-after:always;break-after:page;"></div>'
          : '';
      return `<div class="uni-print-doc">${body}</div>${breakEl}`;
    })
    .join('\n');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>${head}
<style id="uni-print-multi-doc">
@media print {
  .uni-print-doc-break { page-break-after: always; break-after: page; }
}
@media screen {
  .uni-print-doc-break { height: 16px; background: #e2e8f0; }
}
</style>
</head><body>${sections}</body></html>`;
}

/**
 * 预览成稿转成 blob 地址再交给 iframe。
 * Chrome 打印预览读不到 about:srcdoc，会间歇出现「打印预览失败」。
 */
export function createPrintPreviewObjectUrl(html: string): string {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  return URL.createObjectURL(blob);
}

/** 将 HTML 写入新窗口并触发打印（模板未配置时的兜底；可传入整页 HTML 或仅 body 片段） */
export function openPrintHtmlWindow(html: string, title = '打印'): Window | null {
  const w = window.open('', '_blank');
  if (!w) return null;
  const trimmed = html.trimStart().toLowerCase();
  if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) {
    w.document.write(html);
  } else {
    w.document.write(
      `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title></head><body>${html}</body></html>`,
    );
  }
  w.document.close();
  w.onload = () => {
    try {
      w.focus();
      w.print();
    } catch {
      /* ignore */
    }
  };
  return w;
}

/** 将 print API 返回的 base64 内容解码为 Blob（PDF / Excel 等） */
export function decodePrintPdfBlob(result: DocumentPrintApiResult): Blob | null {
  const content = result.content;
  if (!content) return null;
  if (result.content_encoding === 'base64') {
    const binary = atob(content);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: result.mime_type || 'application/pdf' });
  }
  return new Blob([content], { type: result.mime_type || 'application/pdf' });
}

/** 下载 print API 返回的文件（output_format=pdf/xlsx, response_format=json） */
export function downloadPrintPdfFromApiResult(result: DocumentPrintApiResult, filename: string): void {
  const blob = decodePrintPdfBlob(result);
  if (!blob) {
    throw new Error('PDF content is empty');
  }
  const fallbackExt = result.output_format === 'xlsx' ? '.xlsx' : '.pdf';
  downloadFile(blob, filename.endsWith(fallbackExt) ? filename : `${filename}${fallbackExt}`);
}
