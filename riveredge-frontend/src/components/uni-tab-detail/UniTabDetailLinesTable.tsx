/**
 * UniTabDetail 明细表（从销售订单详情页抽出）。
 *
 * 不限高，宽度收在标签内容区内，横向滚动留在表体；表头相对当前标签页内容区吸顶。
 * 表宽、边框、表头吸顶这些外观由这里负责，页面只给列和数据。
 *
 * - UniTabDetailLines：单据明细区块，自带「明细信息」表名标题栏，放在「基本信息」的字段表下面。
 * - UniTabDetailLinesTable：不带标题的明细表，给已有分区标题的表用。
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import { Table, Typography } from 'antd';
import type { TableProps } from 'antd';
import { useTranslation } from 'react-i18next';

/** 明细表列规范（与销售订单详情一致）：行号 / 产品编号 / 产品名称冻结在左侧，数量与金额表头、单元格一起右对齐 */
export const UNI_TAB_DETAIL_LINE_COL = {
  lineNoWidth: 56,
  lead: { fixed: 'left' as const },
  num: { align: 'right' as const },
} as const;

/** 表宽由本组件负责，页面不能再用 tableLayout / style 把表撑开 */
export type UniTabDetailLinesTableProps<RecordType extends object> = Omit<
  TableProps<RecordType>,
  'tableLayout' | 'style'
>;

export function UniTabDetailLinesTable<RecordType extends object>(
  props: UniTabDetailLinesTableProps<RecordType>,
) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [scrollParent, setScrollParent] = useState<HTMLElement | null>(null);
  const [xFit, setXFit] = useState(false);

  useLayoutEffect(() => {
    const root = anchorRef.current;
    if (!root) return;
    const pane = root.closest('.ant-tabs-tabpane');
    setScrollParent(pane instanceof HTMLElement ? pane : null);

    const measure = () => {
      const port =
        root.querySelector<HTMLElement>('.ant-table-body') ??
        root.querySelector<HTMLElement>('.ant-table-content');
      if (!port) return;
      // rc-table 的 min-width:100% 会让未超宽的表比滚动口多 1px，从而画出横条。
      const fits = port.scrollWidth - port.clientWidth <= 1;
      setXFit((prev) => (prev === fits ? prev : fits));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  });

  return (
    <div
      className={xFit ? 'document-detail-line-scroll document-detail-line-x-fit' : 'document-detail-line-scroll'}
      ref={anchorRef}
    >
      <Table<RecordType>
        {...props}
        size="small"
        pagination={false}
        scroll={{ x: 'max-content' }}
        className="document-detail-line-table"
        sticky={
          scrollParent
            ? { offsetHeader: 0, getContainer: () => scrollParent }
            : false
        }
      />
    </div>
  );
}

export type UniTabDetailLinesProps<RecordType extends object> = Omit<
  UniTabDetailLinesTableProps<RecordType>,
  'title'
> & {
  /** 表名标题栏，默认「明细信息」；传 null 不出 */
  title?: TableProps<RecordType>['title'] | null;
  /** 没有明细行时的提示：与销售订单一致，一行浅色文字，不出表 */
  emptyText?: React.ReactNode;
};

/** 单据明细区块：表名标题栏 + 明细表 */
export function UniTabDetailLines<RecordType extends object>({
  title,
  emptyText,
  dataSource,
  ...props
}: UniTabDetailLinesProps<RecordType>) {
  const { t } = useTranslation();

  if (!dataSource || dataSource.length === 0) {
    return emptyText != null ? <Typography.Text type="secondary">{emptyText}</Typography.Text> : null;
  }
  return (
    <UniTabDetailLinesTable
      {...props}
      dataSource={dataSource}
      title={title === null ? undefined : title ?? (() => t('app.uniDetail.sectionLines'))}
    />
  );
}
