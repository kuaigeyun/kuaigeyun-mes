/**
 * 单据列表 / 取单表分列后的单元格：单行省略，单号可打开关联单据或复制。
 * 不用于工单列表。
 */
import React from 'react';
import { Typography } from 'antd';
import { EMPTY_VALUE_PLACEHOLDER } from '../../utils/format';
import { LinkedDocumentCode } from '../linked-document-code/LinkedDocumentCode';
import {
  resolveDocumentNumberLink,
  resolveStackedSecondaryLinkedDocument,
} from '../../apps/kuaizhizao/utils/linkedDocumentAutoLink';
import { useUniTableCellField } from './uniTableCellFieldContext';

const ellipsisStyle: React.CSSProperties = {
  display: 'block',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 0,
  maxWidth: '100%',
};

export function flatCellText(value: unknown): string {
  const text = String(value ?? '').trim();
  return text || EMPTY_VALUE_PLACEHOLDER;
}

export function FlatEllipsisText({ value }: { value: unknown }) {
  const text = flatCellText(value);
  return (
    <span style={ellipsisStyle} title={text === EMPTY_VALUE_PLACEHOLDER ? undefined : text}>
      {text}
    </span>
  );
}

function clickRowDetailButton(event: React.MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
  const row = (event.currentTarget as HTMLElement).closest('tr');
  const button = row?.querySelector<HTMLElement>('.ant-btn-row-action-detail');
  button?.click();
}

export function FlatLinkedCode({
  record,
  code,
  secondaryKeys,
  onClick,
  copyable = true,
}: {
  record?: Record<string, unknown> | null;
  code: unknown;
  secondaryKeys?: string[];
  onClick?: () => void;
  copyable?: boolean;
}) {
  const cellField = useUniTableCellField();
  const text = String(code ?? '').trim();
  if (!text || text === '-' || text === EMPTY_VALUE_PLACEHOLDER) {
    return <span>{EMPTY_VALUE_PLACEHOLDER}</span>;
  }
  const linked =
    onClick || !record
      ? null
      : resolveStackedSecondaryLinkedDocument(record, text, secondaryKeys);
  const byField =
    !onClick && !linked && cellField?.link !== false
      ? resolveDocumentNumberLink(cellField?.field, record, text)
      : null;
  if (linked || byField?.kind === 'linked') {
    const target = linked ?? (byField?.kind === 'linked' ? byField : null);
    if (target) {
      return (
        <LinkedDocumentCode
          documentType={target.documentType}
          documentId={target.documentId}
          code={target.code}
          copyable={copyable}
          ellipsis
        />
      );
    }
  }
  if (onClick || byField?.kind === 'row') {
    const open = onClick
      ? (event: React.MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          onClick();
        }
      : clickRowDetailButton;
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0, maxWidth: '100%' }}>
        <Typography.Link onClick={open} ellipsis style={{ minWidth: 0 }}>
          {text}
        </Typography.Link>
        {copyable ? <Typography.Text copyable={{ text }} style={{ margin: 0 }} /> : null}
      </span>
    );
  }
  if (!copyable) {
    return (
      <span style={ellipsisStyle} title={text}>
        {text}
      </span>
    );
  }
  return (
    <Typography.Text copyable={{ text }} style={{ margin: 0 }}>
      {text}
    </Typography.Text>
  );
}
