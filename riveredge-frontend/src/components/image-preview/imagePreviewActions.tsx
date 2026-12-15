/**
 * 在 Ant Design 图片预览工具栏末尾追加下载、打印。
 * 按钮挂进原有 actions 容器，与翻转、旋转、缩放同一条。
 */
import { DownloadOutlined, PrinterOutlined } from '@ant-design/icons';
import { App } from 'antd';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getFileDownloadUrlWithToken } from '../../services/file';

const ACTION_CLASS = 'ant-image-preview-actions-action';

export function withImagePreviewActions(
  originalNode: React.ReactNode,
  extra: React.ReactNode,
): React.ReactNode {
  if (!React.isValidElement<{ children?: React.ReactNode }>(originalNode)) {
    return extra;
  }
  return React.cloneElement(originalNode, undefined, originalNode.props.children, extra);
}

function sanitizeDownloadName(fileName: string | undefined): string {
  const name = (fileName || '').trim().replace(/[\\/:*?"<>|]/g, '_');
  return name || 'image';
}

async function saveUrlAsFile(url: string, fileName: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`download failed: ${response.status}`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = sanitizeDownloadName(fileName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

function printImageUrl(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) {
      frame.remove();
      reject(new Error('print frame unavailable'));
      return;
    }
    const style = doc.createElement('style');
    style.textContent = [
      '@page { margin: 12mm; }',
      'html, body { margin: 0; height: 100%; }',
      'body { display: flex; align-items: center; justify-content: center; }',
      'img { max-width: 100%; max-height: 100vh; object-fit: contain; }',
    ].join('');
    doc.head.appendChild(style);
    const img = doc.createElement('img');
    img.alt = '';
    const remove = () => frame.remove();
    win.addEventListener('afterprint', remove, { once: true });
    img.onload = () => {
      win.focus();
      win.print();
      resolve();
    };
    img.onerror = () => {
      remove();
      reject(new Error('print image failed'));
    };
    doc.body.appendChild(img);
    img.src = src;
  });
}

export function ImagePreviewDownloadPrint({
  src,
  fileUuid,
  fileName,
  useShownSrc = false,
}: {
  src?: string;
  fileUuid?: string;
  fileName?: string;
  /** 分享页等无法再取原文件时，下载也用当前预览地址 */
  useShownSrc?: boolean;
}) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const downloadLabel = t('components.imagePreview.download');
  const printLabel = t('common.print');

  const run = async (kind: 'download' | 'print') => {
    if (busy) return;
    setBusy(true);
    try {
      if (kind === 'print') {
        if (!src) throw new Error('missing src');
        await printImageUrl(src);
        return;
      }
      const url = !useShownSrc && fileUuid
        ? await getFileDownloadUrlWithToken(fileUuid)
        : src;
      if (!url) throw new Error('missing url');
      await saveUrlAsFile(url, fileName || '');
    } catch {
      message.error(
        kind === 'download'
          ? t('components.imagePreview.downloadFailed')
          : t('components.imagePreview.printFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  const buttonClass = busy ? `${ACTION_CLASS} ${ACTION_CLASS}-disabled` : ACTION_CLASS;

  return (
    <>
      <button
        type="button"
        className={buttonClass}
        aria-label={downloadLabel}
        title={downloadLabel}
        disabled={busy || (!fileUuid && !src)}
        onClick={(event) => {
          event.stopPropagation();
          void run('download');
        }}
      >
        <DownloadOutlined />
      </button>
      <button
        type="button"
        className={buttonClass}
        aria-label={printLabel}
        title={printLabel}
        disabled={busy || !src}
        onClick={(event) => {
          event.stopPropagation();
          void run('print');
        }}
      >
        <PrinterOutlined />
      </button>
    </>
  );
}
