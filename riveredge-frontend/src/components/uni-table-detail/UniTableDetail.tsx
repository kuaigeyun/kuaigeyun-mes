import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import {
  findDocumentLineQuantityBinding,
  type DocumentLineQuantityBinding,
} from '../quantity-with-unit/documentLineQuantityBinding';
import { copyFormListLine, splitFormListLine } from './rowActions/formListRowActions';
import { UniTableDetailRowActions } from './rowActions/UniTableDetailRowActions';
import { withDocumentDetailNumericBatchTitles } from './withDocumentDetailNumericBatchTitles';
import './index.less';

export type UniTableDetailLineActions = {
  /** 行复制（新行数量留空）；默认开 */
  copy?: boolean;
  /** 行拆分；默认开 */
  split?: boolean;
  /** 页面没用系统双数量列时，显式声明主数量字段以开启（Form.List name 须为字符串） */
  quantityField?: string;
  /** 复制 / 拆分时额外剥离的行字段 */
  omitFields?: readonly string[];
};

export interface UniTableDetailProps<RecordType = any> {
  /** 对应 Form.List 的 name */
  name: string | (string | number)[];
  /** 列定义（不含操作列，由组件统一追加 fixed:'right' 操作列：复制 / 拆分 / 删除） */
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
  /** 是否禁用删除按钮（操作列仍在，复制与拆分不受影响） */
  disabledRemove?: boolean;
  /** 添加按钮文字 */
  addText?: string;
  /** 添加行时的默认值；可为函数以便读取表单上下文。传入后，可编辑的空表会先放一行，避免打开就是空状态 */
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
  /** 行删除前通知页面收起行外状态（批号选项等），此时表单仍是删除前的行 */
  onBeforeRemove?: (index: number) => void;
  /** 复制行或拆分行写入后通知页面按新行序重绑行外状态 */
  onAfterLineMutation?: () => void;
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
  /**
   * 明细行操作（复制 / 拆分）：列里带数量绑定（buildDocumentLineDualQuantity* 生成的主数量列）时默认开启；
   * false 关闭；没有数量绑定的表默认只有删除。
   */
  lineActions?: false | UniTableDetailLineActions;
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
  initialValue,
  headerExtra,
  leftExtra,
  footerExtra,
  summary,
  tableProps,
  hideOperation,
  minRows,
  onBeforeRemove,
  onAfterLineMutation,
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
  lineActions,
}) => {
  const { t } = useTranslation();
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
            seedWhenEmpty={initialValue !== undefined && !(hideOperation && disabledAdd)}
            headerExtra={headerExtra}
            leftExtra={leftExtra}
            footerExtra={footerExtra}
            summary={summary}
            tableProps={tableProps}
            hideOperation={hideOperation}
            minRows={minRows}
            onBeforeRemove={onBeforeRemove}
            onAfterLineMutation={onAfterLineMutation}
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
            lineActions={lineActions}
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
  /** 可编辑且调用方声明了空白行时，空表先补一行 */
  seedWhenEmpty?: boolean;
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
  initialValue,
  seedWhenEmpty = false,
  headerExtra,
  leftExtra,
  footerExtra,
  summary,
  tableProps,
  hideOperation,
  minRows,
  onBeforeRemove,
  onAfterLineMutation,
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
  lineActions,
}: UniTableDetailFormListTableProps<RecordType>) {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  const { pathname } = useLocation();
  const form = AntForm.useFormInstance();
  const { add, remove, move } = listOps;
  const handleRemove = useCallback((index: number) => {
    onBeforeRemove?.(index);
    remove(index);
  }, [onBeforeRemove, remove]);

  /** 有数量绑定才有行复制 / 行拆分：带数量的单据明细才开，主数据类明细表保持只有删除 */
  const quantityBinding = useMemo<DocumentLineQuantityBinding | null>(() => {
    if (lineActions === false) return null;
    const bound = findDocumentLineQuantityBinding(columns);
    if (bound) return bound;
    if (!lineActions?.quantityField || typeof formListName !== 'string') return null;
    return {
      listName: formListName,
      quantityField: lineActions.quantityField,
      unitField: '',
      materialIdField: 'material_id',
      precision: 4,
    };
  }, [columns, formListName, lineActions]);
  const lineActionsConfig = lineActions === false ? undefined : lineActions;
  const lineActionsEnabled = quantityBinding != null;
  const showCopyLine = quantityBinding != null && lineActionsConfig?.copy !== false;
  const showSplitLine = quantityBinding != null && lineActionsConfig?.split !== false;
  const lineOmitFields = lineActionsConfig?.omitFields;

  const handleCopyLine = useCallback(
    (index: number) => {
      if (!quantityBinding) return;
      copyFormListLine({
        form,
        listName: quantityBinding.listName,
        rowIndex: index,
        add,
        quantity: quantityBinding,
        omitFields: lineOmitFields,
      });
      onAfterLineMutation?.();
    },
    [add, form, lineOmitFields, onAfterLineMutation, quantityBinding],
  );

  const handleSplitLine = useCallback(
    (index: number, splitQuantity: number): boolean => {
      if (!quantityBinding) return false;
      const done = splitFormListLine({
        form,
        listName: quantityBinding.listName,
        rowIndex: index,
        add,
        quantity: quantityBinding,
        splitQuantity,
        omitFields: lineOmitFields,
      }) === 'done';
      if (done) onAfterLineMutation?.();
      return done;
    },
    [add, form, lineOmitFields, onAfterLineMutation, quantityBinding],
  );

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

  const initialValueRef = useRef(initialValue);
  initialValueRef.current = initialValue;
  const seedingRef = useRef(false);
  useLayoutEffect(() => {
    if (!seedWhenEmpty) return;
    if (fields.length > 0) {
      seedingRef.current = false;
      return;
    }
    if (seedingRef.current) return;
    seedingRef.current = true;
    const current = initialValueRef.current;
    const row = typeof current === 'function' ? current() : current;
    add(row ?? {});
  }, [add, fields.length, seedWhenEmpty]);

  const resolvedMinRows = seedWhenEmpty ? Math.max(minRows ?? 1, 1) : minRows;

  const handleAdd = () => {
    const current = initialValueRef.current;
    const row = typeof current === 'function' ? current() : (current ?? {});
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

  const columnsWithNumericBatch = useMemo(
    () =>
      withDocumentDetailNumericBatchTitles(columns, {
        form,
        listName: typeof formListName === 'string' ? formListName : quantityBinding?.listName,
        quantityBinding,
      }),
    [columns, form, formListName, quantityBinding],
  );

  const baseColumns = useMemo(() => {
    const next: ColumnsType<any> = columnsWithNumericBatch.map((col) => {
      const key = String(col.key ?? '');
      if (key === 'operation' || key === 'actions' || key === '_actions') return col;
      return { ...col, align: 'left' as const };
    });
    if (dragSortActive) {
      next.unshift(buildUniTableDetailDragIndexColumn(t, token));
    }
    if (!hideOperation) {
      // 每个行操作占 28px；只有删除时保持原来的 48
      const extraLineActionCount = Number(showCopyLine) + Number(showSplitLine);
      next.push({
        title: t('common.actions'),
        key: 'operation',
        width: 48 + 28 * extraLineActionCount,
        align: 'center',
        fixed: 'right',
        onHeaderCell: () => ({ className: 'uni-detail-fixed-op-header uni-detail-operation-cell' }),
        onCell: () => ({ className: 'uni-detail-operation-cell' }),
        render: (_, __, index) => {
          const deleteDisabled = !!disabledRemove || (resolvedMinRows != null && fields.length <= resolvedMinRows);
          if (!lineActionsEnabled) {
            return (
              <Button
                type="link"
                danger
                size="small"
                icon={<DeleteOutlined />}
                disabled={deleteDisabled}
                aria-label={t('common.delete')}
                onClick={() => handleRemove(index)}
              />
            );
          }
          return (
            <UniTableDetailRowActions
              rowIndex={index}
              form={form}
              quantity={quantityBinding}
              showCopy={showCopyLine}
              showSplit={showSplitLine}
              deleteDisabled={deleteDisabled}
              onCopy={handleCopyLine}
              onSplit={handleSplitLine}
              onDelete={handleRemove}
            />
          );
        },
      });
    }
    return next;
  }, [
    columnsWithNumericBatch,
    disabledRemove,
    dragSortActive,
    fields.length,
    form,
    handleCopyLine,
    handleSplitLine,
    hideOperation,
    lineActionsEnabled,
    resolvedMinRows,
    handleRemove,
    quantityBinding,
    showCopyLine,
    showSplitLine,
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
