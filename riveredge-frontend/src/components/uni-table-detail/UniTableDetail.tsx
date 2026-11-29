import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { FormListFieldData, FormListOperation } from 'antd/es/form/FormList';
import { Table, Form as AntForm, Button, Space, Tooltip, theme } from 'antd';
import type { TableProps, ColumnsType } from 'antd/es/table';
import { PlusOutlined, ImportOutlined, DeleteOutlined, AppstoreAddOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { hasFormListItems } from '../../utils/formListItems';
import {
  UniTableDetailSortableTable,
  buildUniTableDetailDragIndexColumn,
  uniTableDetailSortableComponents,
} from './sortableFormListTable';
import { UniTableDetailColumnSetting } from './UniTableDetailColumnSetting';
import { applyColumnsStateToAntdColumns } from './uniTableDetailColumnState';
import { useUniTableDetailColumnsState } from './useUniTableDetailColumnsState';
import { useUniTableDetailResizableColumns } from './useUniTableDetailResizableColumns';
import { resolveUniTableDetailColumnPersistenceId } from './uniTableDetailPersistence';
import './index.less';

export interface UniTableDetailProps<RecordType = any> {
  /** 对应 Form.List 的 name */
  name: string | (string | number)[];
  /** 列定义（不含操作列，由组件统一追加 fixed:'right' 删除列） */
  columns: ColumnsType<RecordType>;
  /** 标题 */
  title?: React.ReactNode;
  /** 是否必填（显示星号，默认 true） */
  required?: boolean;
  /** 至少一行校验失败时的提示 */
  requiredMessage?: string;
  /** 标题左侧扩展（如含税/不含税开关） */
  leftExtra?: React.ReactNode;
  /** 导入按钮文案 */
  importText?: React.ReactNode;
  /** 是否禁用添加按钮 */
  disabledAdd?: boolean;
  /** 是否禁用删除按钮 */
  disabledRemove?: boolean;
  /** 添加按钮文字 */
  addText?: string;
  /** 添加行时的默认值；可为函数以便读取表单上下文 */
  initialValue?: RecordType | (() => RecordType);
  /** 自定义工具栏操作（排在「添加明细」之前，如下载模板 / Excel 导入） */
  headerExtra?: React.ReactNode;
  /** 底部额外按钮（如"物料批量选择"） */
  footerExtra?: React.ReactNode;
  /** 多选物料点击事件 */
  onBatchSelect?: () => void;
  /** 多选物料按钮文字 */
  batchSelectText?: string;
  /** 自定义汇总行 */
  summary?: (data: readonly RecordType[]) => React.ReactNode;
  /** 表格属性透传 */
  tableProps?: Partial<TableProps<RecordType>>;
  /** 是否隐藏操作列（删除） */
  hideOperation?: boolean;
  /** 至少保留行数；达到下限时禁用行删除（默认不限制） */
  minRows?: number;
  /** 导入按钮点击事件 */
  onImport?: () => void;
  /** 容器自定义样式 */
  containerStyle?: React.CSSProperties;
  /** 添加按钮位置：header=标题栏右上（默认），footer=表格底栏 */
  addPlacement?: 'header' | 'footer';
  /** 明细行左侧拖拽排序（Form.List move） */
  enableRowDragSort?: boolean;
  /**
   * 可选：覆盖组件自动 persistence id（默认同路由 path + Form.List name）。
   * 列设置 / 列宽默认开启，写入 `columnsFormDetail` / `columnsWidthFormDetail`。
   */
  columnPersistenceId?: string;
  /** 无 columnPersistenceId 时，用该 scope 代替路由 path（同一路由多明细表时） */
  columnPersistenceScope?: string;
  /** 默认 true；关闭后不展示列设置、不拖宽落库 */
  enableColumnPreferences?: boolean;
}

export interface UniTableDetailHeaderProps {
  /** 标题 */
  title?: React.ReactNode;
  /** 是否必填（显示星号，默认 true） */
  required?: boolean;
  /** 标题左侧扩展（紧邻标题） */
  leftExtra?: React.ReactNode;
  /** 右侧标准动作按钮（统一 size / 语义色） */
  actions?: Array<{
    key: string;
    label: React.ReactNode;
    onClick: () => void;
    icon?: React.ReactNode;
    type?: 'default' | 'primary' | 'dashed' | 'link' | 'text';
    /** antd Button color（outlined 语义色） */
    color?: 'default' | 'primary' | 'danger' | 'blue' | 'purple' | 'cyan' | 'green' | 'magenta' | 'pink' | 'red' | 'orange' | 'yellow' | 'volcano' | 'geekblue' | 'lime' | 'gold';
    className?: string;
    danger?: boolean;
    disabled?: boolean;
  }>;
  /** 标题右侧自定义内容（兼容旧用法） */
  headerExtra?: React.ReactNode;
  /** 标题栏操作区最右侧（列设置等） */
  trailingExtra?: React.ReactNode;
  /** 导入按钮点击事件 */
  onImport?: () => void;
  /** 导入按钮文案 */
  importText?: React.ReactNode;
}

/** 仅在实际横向溢出时启用 scroll.x，避免未超高/未超宽时出现多余滚动条 */
export const AdaptiveScrollDetailTable: React.FC<
  TableProps<any> & { totalWidth: number; rowCount: number }
> = ({ totalWidth, rowCount, scroll: userScroll, ...tableProps }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scrollX, setScrollX] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const measure = () => {
      // 用「各列定义宽度之和」与容器可视宽度比较，而非渲染后表格的 scrollWidth。
      // 否则未设 scroll.x 时表格会自动压缩列去适配容器，scrollWidth 恒等于 clientWidth，
      // 导致滚动条永不出现、列被一直压窄到数字显示不全。
      setScrollX(totalWidth > el.clientWidth + 1 ? totalWidth : undefined);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rowCount, totalWidth]);

  const mergedUserScroll = typeof userScroll === 'object' && userScroll != null ? userScroll : undefined;
  const scroll: TableProps<any>['scroll'] =
    scrollX != null
      ? { ...mergedUserScroll, x: scrollX }
      : mergedUserScroll?.y != null
        ? { y: mergedUserScroll.y }
        : undefined;

  const scrollWrapClass = [
    'uni-table-detail-scroll',
    scrollX != null ? 'uni-table-detail-has-scroll-x' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={wrapRef} className={scrollWrapClass}>
      <Table
        {...tableProps}
        tableLayout={scrollX != null ? 'fixed' : tableProps.tableLayout}
        scroll={scroll}
      />
    </div>
  );
};

export const UniTableDetailHeader: React.FC<UniTableDetailHeaderProps> = ({
  title,
  required = true,
  leftExtra,
  actions,
  headerExtra,
  trailingExtra,
  onImport,
  importText,
}) => {
  const { t } = useTranslation();
  const headerRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const [compactHeaderActions, setCompactHeaderActions] = useState(false);

  useLayoutEffect(() => {
    const header = headerRef.current;
    const actions = actionsRef.current;
    if (!header || !actions) return;

    const sync = () => {
      const titleOccupied = titleRef.current?.offsetWidth ?? 0;
      const available = header.clientWidth - titleOccupied - 12;
      const need = actions.scrollWidth;
      setCompactHeaderActions(available > 0 && need > available);
    };

    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(header);
    ro.observe(actions);
    if (titleRef.current) ro.observe(titleRef.current);
    return () => ro.disconnect();
  }, [title, leftExtra, headerExtra, onImport, actions?.length, importText]);

  if (!title && !leftExtra && !actions?.length && !headerExtra && !onImport) return null;

  const importLabel = importText ?? t('common.importDetail');
  const importAria =
    typeof importLabel === 'string' || typeof importLabel === 'number' ? String(importLabel) : t('common.importDetail');

  return (
    <div ref={headerRef} className="uni-table-detail-header">
      <div ref={titleRef}>
        <Space align="center" size={12}>
          <span className="detail-title">
            {required && <span className="required-mark">*</span>}
            {title}
          </span>
          {leftExtra}
        </Space>
      </div>
      <div ref={actionsRef} className="uni-table-detail-header-actions">
        {onImport ? (
          compactHeaderActions ? (
            <Tooltip title={importLabel}>
              <Button
                className="uni-detail-action-import"
                color="primary"
                variant="outlined"
                icon={<ImportOutlined />}
                onClick={onImport}
                aria-label={importAria}
              />
            </Tooltip>
          ) : (
            <Button
              className="uni-detail-action-import"
              color="primary"
              variant="outlined"
              icon={<ImportOutlined />}
              onClick={onImport}
              aria-label={importAria}
            >
              {importLabel}
            </Button>
          )
        ) : null}
        {headerExtra}
        {(actions || []).map((action) => (
          <Button
            key={action.key}
            className={action.className}
            color={action.danger ? undefined : (action.color ?? 'primary')}
            variant={action.danger ? undefined : 'outlined'}
            type={action.danger ? (action.type ?? 'default') : undefined}
            danger={action.danger}
            icon={action.icon}
            disabled={action.disabled}
            onClick={action.onClick}
          >
            {action.label}
          </Button>
        ))}
        {trailingExtra}
      </div>
    </div>
  );
};

/**
 * 通用明细表格组件 (UniTableDetail)
 *
 * 基准设计：报价单新建 Modal 中的物料明细表。
 * 默认「添加明细」在标题栏右上角（与 headerExtra 并列）；可用 addPlacement="footer" 恢复底栏虚线按钮。
 *
 * ⚠️ 固定操作列：表头/单元格背景在 index.less（.uni-table-detail 作用域）；
 *   表格 wrapper 与报价单 hand-roll 一致（双层 div + overflowX: auto + Table width:100%）。
 */
export const UniTableDetail: React.FC<UniTableDetailProps> = ({
  name,
  columns,
  title,
  required = true,
  disabledAdd,
  disabledRemove,
  addText,
  initialValue = {},
  headerExtra,
  leftExtra,
  footerExtra,
  summary,
  tableProps,
  hideOperation,
  minRows,
  onImport,
  importText,
  onBatchSelect,
  batchSelectText,
  containerStyle,
  requiredMessage,
  addPlacement = 'header',
  enableRowDragSort = false,
  columnPersistenceId,
  columnPersistenceScope,
  enableColumnPreferences = true,
}) => {
  return (
    <div className="uni-table-detail" style={containerStyle}>
      <AntForm.List
        name={name}
        rules={[
          {
            validator: async (_, value) => {
              if (required && !hasFormListItems(value)) {
                return Promise.reject(new Error(requiredMessage ?? t('common.itemsRequired')));
              }
            },
          },
        ]}
      >
        {(fields, listOps) => (
          <UniTableDetailFormListTable
            fields={fields}
            listOps={listOps}
            columns={columns}
            title={title}
            required={required}
            disabledAdd={disabledAdd}
            disabledRemove={disabledRemove}
            addText={addText}
            initialValue={initialValue}
            headerExtra={headerExtra}
            leftExtra={leftExtra}
            footerExtra={footerExtra}
            summary={summary}
            tableProps={tableProps}
            hideOperation={hideOperation}
            minRows={minRows}
            onImport={onImport}
            importText={importText}
            onBatchSelect={onBatchSelect}
            batchSelectText={batchSelectText}
            requiredMessage={requiredMessage}
            addPlacement={addPlacement}
            enableRowDragSort={enableRowDragSort}
            formListName={name}
            columnPersistenceId={columnPersistenceId}
            columnPersistenceScope={columnPersistenceScope}
            enableColumnPreferences={enableColumnPreferences}
          />
        )}
      </AntForm.List>
    </div>
  );
};

type UniTableDetailFormListTableProps<RecordType = any> = Omit<
  UniTableDetailProps<RecordType>,
  'name' | 'containerStyle'
> & {
  fields: FormListFieldData[];
  listOps: FormListOperation;
  formListName: UniTableDetailProps<RecordType>['name'];
};

function UniTableDetailFormListTable<RecordType = any>({
  fields,
  listOps,
  columns,
  title,
  required = true,
  disabledAdd,
  disabledRemove,
  addText,
  initialValue = {},
  headerExtra,
  leftExtra,
  footerExtra,
  summary,
  tableProps,
  hideOperation,
  minRows,
  onImport,
  importText,
  onBatchSelect,
  batchSelectText,
  addPlacement = 'header',
  enableRowDragSort = false,
  formListName,
  columnPersistenceId,
  columnPersistenceScope,
  enableColumnPreferences = true,
}: UniTableDetailFormListTableProps<RecordType>) {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  const { pathname } = useLocation();
  const { add, remove, move } = listOps;

  const resolvedColumnPersistenceId = useMemo(() => {
    if (!enableColumnPreferences) return undefined;
    return resolveUniTableDetailColumnPersistenceId({
      columnPersistenceId,
      columnPersistenceScope,
      pathname,
      formListName,
    });
  }, [
    columnPersistenceId,
    columnPersistenceScope,
    enableColumnPreferences,
    formListName,
    pathname,
  ]);

  const handleAdd = () => {
    const row = typeof initialValue === 'function' ? initialValue() : initialValue;
    add(row);
  };

  const headerActions: NonNullable<UniTableDetailHeaderProps['actions']> = [];
  if (!disabledAdd && addPlacement === 'header') {
    headerActions.push({
      key: 'add',
      label: addText || t('common.addDetail'),
      icon: <PlusOutlined />,
      color: 'primary',
      className: 'uni-detail-action-add',
      onClick: handleAdd,
    });
  }
  if (onBatchSelect && addPlacement === 'header') {
    headerActions.push({
      key: 'batch-select',
      label: batchSelectText || t('app.kuaizhizao.common.materialBatchSelect'),
      icon: <AppstoreAddOutlined />,
      color: 'primary',
      className: 'uni-detail-action-batch',
      onClick: onBatchSelect,
    });
  }

  const showFooter =
    Boolean(footerExtra) ||
    (!disabledAdd && addPlacement === 'footer') ||
    (Boolean(onBatchSelect) && addPlacement === 'footer');

  const dragSortActive = enableRowDragSort && fields.length > 0;

  const baseColumns = useMemo(() => {
    const next: ColumnsType<any> = [...columns];
    if (dragSortActive) {
      next.unshift(buildUniTableDetailDragIndexColumn(t, token));
    }
    if (!hideOperation && !disabledRemove) {
      next.push({
        title: t('common.actions'),
        key: 'operation',
        width: 48,
        align: 'center',
        fixed: 'right',
        onHeaderCell: () => ({ className: 'uni-detail-fixed-op-header' }),
        render: (_, __, index) => {
          const deleteDisabled = minRows != null && fields.length <= minRows;
          return (
            <Button
              type="link"
              danger
              size="small"
              icon={<DeleteOutlined />}
              disabled={deleteDisabled}
              aria-label={t('common.delete')}
              onClick={() => remove(index)}
            />
          );
        },
      });
    }
    return next;
  }, [
    columns,
    disabledRemove,
    dragSortActive,
    fields.length,
    hideOperation,
    minRows,
    remove,
    t,
    token,
  ]);

  const columnPreferencesActive = enableColumnPreferences && Boolean(resolvedColumnPersistenceId);

  const { columnsStateForContainer, resetColumnsState } = useUniTableDetailColumnsState({
    columnPersistenceId: resolvedColumnPersistenceId,
    columns: baseColumns,
  });

  const columnsForTable = useMemo(
    () =>
      columnPreferencesActive
        ? applyColumnsStateToAntdColumns(baseColumns, columnsStateForContainer.value)
        : baseColumns,
    [baseColumns, columnPreferencesActive, columnsStateForContainer.value],
  );

  const { displayColumns, resizeComponents, totalWidth, resetColumnWidths } =
    useUniTableDetailResizableColumns({
      columnPersistenceId: resolvedColumnPersistenceId,
      columns: columnsForTable,
    });

  const handleResetColumnPreferences = () => {
    resetColumnsState()
    resetColumnWidths()
  }

  const columnSettingTrailing = columnPreferencesActive ? (
    <UniTableDetailColumnSetting
      remountKey={resolvedColumnPersistenceId}
      columns={baseColumns}
      columnsStateForContainer={columnsStateForContainer}
      onResetAll={handleResetColumnPreferences}
    />
  ) : null;

  const mergedComponents = useMemo(() => {
    if (!resizeComponents && !dragSortActive) return tableProps?.components;
    const base = (tableProps?.components ?? {}) as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...base, ...resizeComponents };
    if (dragSortActive) {
      Object.assign(merged, uniTableDetailSortableComponents);
      merged.body = {
        ...(base.body as Record<string, unknown> | undefined),
        ...(resizeComponents?.body as Record<string, unknown> | undefined),
        ...uniTableDetailSortableComponents.body,
      };
    }
    return merged as TableProps<RecordType>['components'];
  }, [dragSortActive, resizeComponents, tableProps?.components]);

  const tableEl = (
    <AdaptiveScrollDetailTable
      totalWidth={totalWidth}
      rowCount={fields.length}
      dataSource={fields.map((f, i) => ({ ...f, key: f.key ?? i }))}
      columns={displayColumns}
      pagination={false}
      size="small"
      bordered={false}
      rowKey="key"
      {...tableProps}
      components={mergedComponents}
      className={['uni-detail-table', tableProps?.className].filter(Boolean).join(' ')}
      style={{ width: '100%', margin: 0, ...tableProps?.style }}
      summary={summary}
      footer={
        showFooter
          ? () => (
              <div className="detail-table-footer">
                <Space style={{ width: '100%' }} wrap>
                  {!disabledAdd && addPlacement === 'footer' && (
                    <Button
                      type="dashed"
                      icon={<PlusOutlined />}
                      onClick={handleAdd}
                      style={{ flex: 1, minWidth: 120 }}
                    >
                      {addText || t('common.addDetail')}
                    </Button>
                  )}
                  {onBatchSelect && addPlacement === 'footer' && (
                    <Button
                      type="default"
                      icon={<AppstoreAddOutlined />}
                      onClick={onBatchSelect}
                      style={{ flex: 1, minWidth: 120 }}
                    >
                      {batchSelectText || t('app.kuaizhizao.common.materialBatchSelect')}
                    </Button>
                  )}
                  {footerExtra}
                </Space>
              </div>
            )
          : undefined
      }
    />
  );

  return (
    <>
      <UniTableDetailHeader
        title={title}
        required={required}
        leftExtra={leftExtra}
        actions={headerActions}
        headerExtra={headerExtra}
        trailingExtra={columnSettingTrailing}
        onImport={onImport}
        importText={importText}
      />
      <div className="uni-table-detail-body">
        {dragSortActive ? (
          <UniTableDetailSortableTable fields={fields} move={move}>
            {tableEl}
          </UniTableDetailSortableTable>
        ) : (
          tableEl
        )}
      </div>
    </>
  );
}

export default UniTableDetail;
