/**
 * 附件点击预览：图片走 FilePreviewModal 里的 antd Image 预览，其它类型仍走原文件预览。
 */
import React, { useCallback, useState } from 'react';
import { getFileExt } from '../../utils/filePreviewKind';
import FilePreviewModal from './index';

export function useFilePreviewController() {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<{ fileUuid?: string; fileName?: string }>({});

  const openPreview = useCallback((next: { fileUuid?: string; fileName?: string }) => {
    const fileUuid = String(next.fileUuid || '').trim();
    if (!fileUuid) return;
    setSource({ fileUuid, fileName: next.fileName });
    setOpen(true);
  }, []);

  const closePreview = useCallback(() => {
    setOpen(false);
  }, []);

  const previewModal = (
    <FilePreviewModal
      open={open}
      onClose={closePreview}
      fileUuid={source.fileUuid}
      fileName={source.fileName}
      fileExtension={source.fileName ? getFileExt({ fileName: source.fileName }) : undefined}
      title={source.fileName}
    />
  );

  return { openPreview, previewModal };
}
