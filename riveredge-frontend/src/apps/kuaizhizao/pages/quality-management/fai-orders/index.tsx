import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionType,
  ProColumns,
  ProFormDigit,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Col, Empty, Form, Input, InputNumber, Row, Space, Table } from 'antd';
import { DeleteOutlined, EyeOutlined, CheckOutlined, CloseOutlined, SendOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import CodeField from '../../../../../components/code-field';
import { UniBatchMenuButton } from '../../../../../components/uni-batch';
import { UniTable } from '../../../../../components/uni-table';
import { rowActionKind, rowActionLabelKeep } from '../../../../../components/uni-action';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { UniPullQueryModal, useUniPullQuery } from '../../../../../components/uni-pull-query';
import { FormModalTemplate, ListPageTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import PermissionGuard from '../../../../../components/permission/PermissionGuard';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  buildQualityInspectionListMaterialColumn,
  buildQualityInspectionListMaterialHiddenColumns,
} from '../components/qualityTableColumns';
import { MaterialStackedCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { faiOrderApi, FaiCharacteristic, FaiOrder } from '../../../services/fai-order';
import {
  drawingBalloonSheetApi,
  DrawingBalloonSheet,
} from '../../../services/drawing-balloon-sheet';
import { inspectionPlanApi, unwrapInspectionPlanList } from '../../../services/production';
import { workOrderApi } from '../../../services/work-order';
import { renderFaiConclusionTag, renderFaiStatusTag } from '../components/qualityMeta';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { pickListSearchKeyword, pickSearchString } from '../../../../../utils/tableQueryKey';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import { CustomFieldsFormSection } from '../../../../../components/custom-fields';

const RESOURCE = 'kuaizhizao:quality-management-fai-orders';
const FAI_ORDER_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_fai_orders';

type DropdownOption = { label: string; value: number; meta?: Record<string, unknown> };

function pickOptionMeta(
  option: DropdownOption | DropdownOption[] | undefined,
): Record<string, unknown> | undefined {
  const selected = Array.isArray(option) ? option[0] : option;
  return selected?.meta;
}

const FAI_BATCH_SUBMIT_STATUSES = new Set(['draft', 'in_progress', 'rejected']);
const FAI_BATCH_DELETABLE_STATUSES = new Set(['draft', 'rejected']);

const TRIGGER_OPTIONS = [
  { value: 'new_part', labelKey: 'app.kuaizhizao.quality.fai.trigger.newPart' },
  { value: 'ecn', labelKey: 'app.kuaizhizao.quality.fai.trigger.ecn' },
  { value: 'changeover', labelKey: 'app.kuaizhizao.quality.fai.trigger.changeover' },
  { value: 'restart', labelKey: 'app.kuaizhizao.quality.fai.trigger.restart' },
  { value: 'customer', labelKey: 'app.kuaizhizao.quality.fai.trigger.customer' },
] as const;

const STATUS_OPTIONS = [
  { value: 'draft', labelKey: 'app.kuaizhizao.quality.fai.status.draft' },
  { value: 'in_progress', labelKey: 'app.kuaizhizao.quality.fai.status.inProgress' },
  { value: 'submitted', labelKey: 'app.kuaizhizao.quality.fai.status.submitted' },
  { value: 'approved', labelKey: 'app.kuaizhizao.quality.fai.status.approved' },
  { value: 'rejected', labelKey: 'app.kuaizhizao.quality.fai.status.rejected' },
  { value: 'closed', labelKey: 'app.kuaizhizao.quality.fai.status.closed' },
] as const;

function emptyChar(seq: number): FaiCharacteristic {
  return {
    sequence: seq,
    balloon_no: String(seq),
    characteristic_name: '',
    judgment: 'pending',
  };
}

/** 编辑/新建表单回填值（不含 characteristics，明细走独立 state） */
function buildFaiFormValues(order: FaiOrder | null | undefined): Record<string, unknown> {
  if (!order) {
    return { trigger_reason: 'new_part', sample_size: 1, attachments: [] };
  }
  const { characteristics: _chars, ...rest } = order;
  return {
    ...rest,
    attachments: mapAttachmentsToUploadList(order.attachments as any),
  };
}

const FaiOrdersPage: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const tableRowsRef = useRef<FaiOrder[]>([]);
  const formRef = useRef<any>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FaiOrder | null>(null);
  const [chars, setChars] = useState<FaiCharacteristic[]>([emptyChar(1)]);
  const [importPlanId, setImportPlanId] = useState<number | null>(null);
  const [workOrderOptions, setWorkOrderOptions] = useState<DropdownOption[]>([]);
  const [planOptions, setPlanOptions] = useState<DropdownOption[]>([]);
  const { canCreate, canUpdate, canDelete, canRead, canAction } = useResourcePermissions(RESOURCE);

  const {
    customFields: faiFormCustomFields,
    customFieldValues: faiFormCustomFieldValues,
    loadFieldValues: loadFaiFormFieldValues,
    extractFormValues: extractFaiFormValues,
    saveCustomFieldValues: saveFaiCustomFieldValues,
    resetFieldValues: resetFaiFormFieldValues,
  } = useCustomFields({
    tableName: FAI_ORDER_CUSTOM_FIELD_TABLE,
    loadWhenOpen: true,
    open,
  });

  const {
    customFields: faiListCustomFields,
    generateCustomFieldColumns: generateFaiCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichFaiRecordsWithCustomFields,
  } = useCustomFieldsForList<FaiOrder>({ tableName: FAI_ORDER_CUSTOM_FIELD_TABLE });

  const loadWorkOrderOptions = useCallback(async (keyword?: string) => {
    const res: any = await workOrderApi.list({
      keyword: keyword?.trim() || undefined,
      limit: 50,
    });
    const items = Array.isArray(res?.items) ? res.items : Array.isArray(res?.data) ? res.data : [];
    setWorkOrderOptions(
      items
        .filter((wo: { id?: number }) => wo?.id != null)
        .map((wo: { id: number; code?: string; product_name?: string }) => ({
          value: Number(wo.id),
          label: `${wo.code || wo.id}${wo.product_name ? ` ${wo.product_name}` : ''}`,
          meta: { code: wo.code, name: wo.product_name },
        })),
    );
  }, []);

  const loadPlanOptions = useCallback(async (keyword?: string) => {
    const res = await inspectionPlanApi.list({
      is_active: true,
      keyword: keyword?.trim() || undefined,
      skip: 0,
      limit: 50,
    });
    const items = unwrapInspectionPlanList(res) as Array<{
      id?: number;
      plan_code?: string;
      plan_name?: string;
    }>;
    setPlanOptions(
      items
        .filter((p) => p.id != null && Number(p.id) > 0)
        .map((p) => ({
          value: Number(p.id),
          label: `${p.plan_name || p.plan_code || p.id}${p.plan_code ? ` (${p.plan_code})` : ''}`,
          meta: { plan_code: p.plan_code, plan_name: p.plan_name },
        })),
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadWorkOrderOptions().catch(() => setWorkOrderOptions([]));
    void loadPlanOptions().catch(() => setPlanOptions([]));
  }, [open, loadPlanOptions, loadWorkOrderOptions]);

  useEffect(() => {
    if (!open || !editing?.work_order_id) return;
    const woId = Number(editing.work_order_id);
    if (!Number.isFinite(woId) || woId <= 0) return;
    setWorkOrderOptions((prev) => {
      if (prev.some((o) => o.value === woId)) return prev;
      return [
        {
          value: woId,
          label: editing.work_order_code || String(woId),
          meta: { code: editing.work_order_code },
        },
        ...prev,
      ];
    });
  }, [open, editing?.work_order_id, editing?.work_order_code]);
  const balloonSheetPull = useUniPullQuery<DrawingBalloonSheet>({
    rowKey: 'id',
    selectionType: 'radio',
    loadData: async ({ keyword, page, pageSize }) => {
      const res = await drawingBalloonSheetApi.list({
        confirmed_only: true,
        keyword: keyword.trim() || undefined,
        skip: (page - 1) * pageSize,
        limit: pageSize,
      });
      return { data: res.items, total: res.total };
    },
    onConfirm: async (_keys, rows) => {
      const sheet = rows[0];
      if (!sheet?.id || !editing?.id) {
        messageApi.warning(t('app.kuaizhizao.quality.fai.messages.selectBalloonSheet'));
        return;
      }
      try {
        const updated = await faiOrderApi.importFromBalloonSheet(editing.id, sheet.id, true);
        setEditing(updated);
        setChars(updated.characteristics?.length ? updated.characteristics : [emptyChar(1)]);
        messageApi.success(t('app.kuaizhizao.quality.fai.messages.importBalloonSuccess'));
        balloonSheetPull.closeModal();
      } catch (e: any) {
        messageApi.error(e?.message || t('app.kuaizhizao.quality.fai.messages.importFailed'));
      }
    },
  });

  const balloonPullColumns = useMemo(
    () => [
      { title: t('app.kuaizhizao.quality.drawingBalloon.sheetCode'), dataIndex: 'sheet_code', width: 160 },
      { title: t('common.title'), dataIndex: 'title', ellipsis: true },
      { title: t('app.kuaizhizao.quality.fai.materialCode'), dataIndex: 'material_code', width: 120 },
      { title: t('app.kuaizhizao.quality.fai.materialName'), dataIndex: 'material_name', ellipsis: true },
    ],
    [t],
  );

  const canSubmit = !!canAction?.('submit');
  const canApprove = !!canAction?.('approve');
  const canReject = !!canAction?.('reject');
  const canExport = !!canAction?.('export');
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();

  const resolveSelectedRows = useCallback((keys: React.Key[]) => {
    const keySet = new Set(keys.map(String));
    return tableRowsRef.current.filter((row) => row.id != null && keySet.has(String(row.id)));
  }, []);

  const runFaiBatchAction = useCallback(
    async (
      rows: FaiOrder[],
      runner: (id: number) => Promise<unknown>,
      emptyMessage: string,
      successMessage: (count: number) => string,
    ) => {
      if (!rows.length) {
        messageApi.warning(emptyMessage);
        return;
      }
      let success = 0;
      let failed = 0;
      for (const row of rows) {
        try {
          await runner(row.id);
          success += 1;
        } catch {
          failed += 1;
        }
      }
      if (success > 0) {
        messageApi.success(successMessage(success));
        setSelectedRowKeys([]);
        invalidateMenuBadgeCounts();
    actionRef.current?.reload();
      }
      if (failed > 0) {
        messageApi.warning(t('components.uniBatch.capability.partial', { success, failed }));
      }
    },
    [invalidateMenuBadgeCounts, messageApi, t],
  );

  const batchMenuItems = useMemo(() => {
    const selected = resolveSelectedRows(selectedRowKeys);
    const submittable = selected.filter((row) => FAI_BATCH_SUBMIT_STATUSES.has(row.status ?? ''));
    const reviewable = selected.filter((row) => row.status === 'submitted');
    const items: Array<{
      key: string;
      label: React.ReactNode;
      icon?: React.ReactNode;
      disabled?: boolean;
      requireConfirm?: boolean;
      confirmTitle?: React.ReactNode;
      confirmDescription?: React.ReactNode;
      onClick: (keys: React.Key[]) => void | Promise<void>;
    }> = [];

    if (canSubmit) {
      items.push({
        key: 'batch-submit',
        label: t('components.uniBatch.audit.submit'),
        icon: <SendOutlined />,
        disabled: submittable.length === 0,
        requireConfirm: true,
        confirmTitle: t('components.uniBatch.audit.submit'),
        confirmDescription: t('app.kuaizhizao.quality.fai.batch.submitConfirm', {
          count: submittable.length,
        }),
        onClick: () =>
          runFaiBatchAction(
            submittable,
            (id) => faiOrderApi.submit(id),
            t('app.kuaizhizao.quality.fai.batch.submitNotAllowed'),
            (count) => t('app.kuaizhizao.quality.fai.batch.submitSuccess', { count }),
          ),
      });
    }
    if (canApprove) {
      items.push({
        key: 'batch-approve',
        label: t('components.uniBatch.audit.approve'),
        icon: <CheckOutlined />,
        disabled: reviewable.length === 0,
        requireConfirm: true,
        confirmTitle: t('components.uniBatch.audit.approve'),
        confirmDescription: t('app.kuaizhizao.quality.fai.batch.approveConfirm', {
          count: reviewable.length,
        }),
        onClick: () =>
          runFaiBatchAction(
            reviewable,
            (id) => faiOrderApi.approve(id),
            t('app.kuaizhizao.quality.fai.batch.approveNotAllowed'),
            (count) => t('app.kuaizhizao.quality.fai.batch.approveSuccess', { count }),
          ),
      });
    }
    if (canReject) {
      items.push({
        key: 'batch-reject',
        label: t('app.kuaizhizao.quality.fai.batch.reject'),
        icon: <CloseOutlined />,
        disabled: reviewable.length === 0,
        requireConfirm: true,
        confirmTitle: t('app.kuaizhizao.quality.fai.batch.reject'),
        confirmDescription: t('app.kuaizhizao.quality.fai.batch.rejectConfirm', {
          count: reviewable.length,
        }),
        onClick: () =>
          runFaiBatchAction(
            reviewable,
            (id) => faiOrderApi.reject(id),
            t('app.kuaizhizao.quality.fai.batch.rejectNotAllowed'),
            (count) => t('app.kuaizhizao.quality.fai.batch.rejectSuccess', { count }),
          ),
      });
    }
    return items;
  }, [
    canApprove,
    canReject,
    canSubmit,
    resolveSelectedRows,
    runFaiBatchAction,
    selectedRowKeys,
    t,
  ]);

  const editableStatuses = ['draft', 'in_progress', 'rejected'] as const;
  const isFaiOrderEditable = (status?: string) =>
    editableStatuses.includes(status as (typeof editableStatuses)[number]);

  const statusEnum = useMemo(
    () => Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, { text: t(o.labelKey) }])),
    [t],
  );

  const editable = !editing || isFaiOrderEditable(editing.status);

  const openCreate = useCallback(() => {
    setEditing(null);
    setChars([emptyChar(1)]);
    setImportPlanId(null);
    resetFaiFormFieldValues();
    setOpen(true);
  }, [resetFaiFormFieldValues]);
  useNewShortcut(() => {
    if (canCreate) openCreate();
  });

  const openEdit = async (row: FaiOrder) => {
    const detail = await faiOrderApi.get(row.id);
    setEditing(detail);
    setChars(detail.characteristics?.length ? detail.characteristics : [emptyChar(1)]);
    setImportPlanId(null);
    setOpen(true);
  };

  const fillFaiFormAfterOpen = useCallback(
    (opened: boolean) => {
      if (!opened) return;
      // destroyOnHidden：须等 Modal 打开后 form 已挂载再写值；禁止 setTimeout 碰运气
      void (async () => {
        const base = buildFaiFormValues(editing);
        const customFormValues =
          editing?.id != null ? await loadFaiFormFieldValues(editing.id) : {};
        formRef.current?.setFieldsValue({ ...base, ...customFormValues });
      })();
    },
    [editing, loadFaiFormFieldValues],
  );

  const handleSubmitRow = useCallback(
    async (row: FaiOrder) => {
      await faiOrderApi.submit(row.id);
      messageApi.success(t('app.kuaizhizao.quality.fai.messages.submitSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    },
    [invalidateMenuBadgeCounts, messageApi, t],
  );

  const handleApproveRow = useCallback(
    async (row: FaiOrder) => {
      await faiOrderApi.approve(row.id);
      messageApi.success(t('app.kuaizhizao.quality.fai.messages.approveSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    },
    [invalidateMenuBadgeCounts, messageApi, t],
  );

  const handleRejectRow = useCallback(
    async (row: FaiOrder) => {
      await faiOrderApi.reject(row.id);
      messageApi.success(t('app.kuaizhizao.quality.fai.messages.rejectSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    },
    [invalidateMenuBadgeCounts, messageApi, t],
  );

  const handleExportFairRow = useCallback(async (row: FaiOrder) => {
    const fair = await faiOrderApi.fairExport(row.id);
    const blob = new Blob([JSON.stringify(fair, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fair.fai_code || 'FAIR'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleDeleteRow = useCallback(
    async (row: FaiOrder) => {
      await faiOrderApi.delete(row.id);
      messageApi.success(t('common.deleteSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
    },
    [invalidateMenuBadgeCounts, messageApi, t],
  );

  const renderFaiRowNodes = useCallback(
    (row: FaiOrder): React.ReactNode[] => {
      const editable = isFaiOrderEditable(row.status);
      const nodes: React.ReactNode[] = [];

      if (canRead) {
        nodes.push(
          <Button
            {...rowActionKind('read')}
            key="detail"
            size="small"
            type="link"
            icon={<EyeOutlined />}
            onClick={(e) => {
              e.stopPropagation();
              void openEdit(row);
            }}
          >
            {t('common.detail')}
          </Button>,
        );
      }
      if (canUpdate && editable) {
        nodes.push(
          <Button
            {...rowActionKind('update')}
            key="edit"
            size="small"
            type="link"
            onClick={(e) => {
              e.stopPropagation();
              void openEdit(row);
            }}
          >
            {t('common.edit')}
          </Button>,
        );
      }
      if (canSubmit && editable) {
        nodes.push(
          <Button
            {...rowActionKind('submit')}
            key="submit"
            size="small"
            type="link"
            onClick={(e) => {
              e.stopPropagation();
              void handleSubmitRow(row);
            }}
          >
            {t('common.submit')}
          </Button>,
        );
      }
      if (canApprove && row.status === 'submitted') {
        nodes.push(
          <Button
            {...rowActionKind('approve')}
            key="approve"
            size="small"
            type="link"
            onClick={(e) => {
              e.stopPropagation();
              void handleApproveRow(row);
            }}
          />,
        );
      }
      if (canReject && row.status === 'submitted') {
        nodes.push(
          <Button
            {...rowActionKind('reject')}
            key="reject"
            size="small"
            type="link"
            onClick={(e) => {
              e.stopPropagation();
              void handleRejectRow(row);
            }}
          />,
        );
      }
      if (canExport) {
        nodes.push(
          <Button
            {...rowActionKind('export')}
            {...rowActionLabelKeep()}
            key="export"
            size="small"
            type="link"
            onClick={(e) => {
              e.stopPropagation();
              void handleExportFairRow(row);
            }}
          >
            {t('app.kuaizhizao.quality.fai.actions.exportFair')}
          </Button>,
        );
      }
      if (canDelete && editable) {
        nodes.push(
          <Button
            {...rowActionKind('delete')}
            key="delete"
            size="small"
            type="link"
            onClick={(e) => {
              e.stopPropagation();
              void handleDeleteRow(row);
            }}
          >
            {t('common.delete')}
          </Button>,
        );
      }
      return nodes;
    },
    [
      canDelete,
      canExport,
      canRead,
      canReject,
      canSubmit,
      canUpdate,
      handleApproveRow,
      handleDeleteRow,
      handleExportFairRow,
      handleRejectRow,
      handleSubmitRow,
      t,
    ],
  );

  const columns: ProColumns<FaiOrder>[] = useMemo(() => {
    const customFieldColumns = generateFaiCustomFieldColumns();
    return alignProColumns(
        [
          {
            title: t('app.kuaizhizao.quality.fai.faiCode'),
            dataIndex: 'fai_code',
            width: 168,
            minWidth: 168,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: false,
            copyable: true,
            hideInSearch: true,
          },
          {
            // 无行项目明细：标题吃掉视口剩余（RemainderFlex）
            title: t('app.kuaizhizao.quality.fai.title'),
            dataIndex: 'title',
            minWidth: 200,
            uniTablePrimaryFlex: true,
            uniTableRemainderFlex: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
          },
          {
            title: t('app.kuaizhizao.quality.fai.keyword'),
            dataIndex: 'keyword',
            hideInTable: true,
          },
          {
            ...buildQualityInspectionListMaterialColumn<FaiOrder>(t),
            // 本页余量已给标题：物料改 ContentKeepWidth，避免双 RemainderFlex
            width: 200,
            minWidth: 200,
            uniTableKeepWidth: true,
            uniTablePrimaryFlex: false,
            uniTableRemainderFlex: false,
            resizable: false,
            ellipsis: false,
            render: (_, r) => (
              <MaterialStackedCell
                material_name={r.material_name || r.part_name}
                material_code={r.material_code || r.part_number}
              />
            ),
          },
          ...buildQualityInspectionListMaterialHiddenColumns<FaiOrder>(t),
          {
            title: t('app.kuaizhizao.quality.fai.workOrder'),
            dataIndex: 'work_order_code',
            width: 180,
            minWidth: 180,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
          },
          {
            title: t('app.kuaizhizao.quality.fai.conclusion'),
            dataIndex: 'conclusion',
            width: 88,
            minWidth: 88,
            uniTableKeepWidth: true,
            hideInSearch: true,
            render: (_, r) => renderFaiConclusionTag(t, r.conclusion),
          },
          ...buildDocumentAuditColumns<FaiOrder>(t),
          ...customFieldColumns,
          {
            title: t('common.status'),
            dataIndex: 'status',
            hideInTable: true,
            valueEnum: statusEnum,
          },
          {
            title: t('common.status'),
            key: 'lifecycle',
            dataIndex: 'status',
            fixed: 'right',
            hideInSearch: true,
            render: (_, r) => renderFaiStatusTag(t, r.status),
          },
          {
            title: t('common.actions'),
            key: 'action',
            fixed: 'right',
            hideInSearch: true,
            render: (_, row) => renderFaiRowNodes(row),
          },
        ],
        GLOBAL_DOC_LIST_FIELD_RANK,
      );
  }, [faiListCustomFields, generateFaiCustomFieldColumns, renderFaiRowNodes, statusEnum, t]);

  const charColumns = [
    {
      title: t('app.kuaizhizao.quality.fai.balloonNo'),
      dataIndex: 'balloon_no',
      width: 88,
      render: (_: any, __: any, idx: number) => (
        <Input
          disabled={!editable}
          style={{ width: '100%' }}
          value={chars[idx]?.balloon_no}
          onChange={(e) => {
            const next = [...chars];
            next[idx] = { ...next[idx], balloon_no: e.target.value };
            setChars(next);
          }}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.quality.fai.characteristicName'),
      dataIndex: 'characteristic_name',
      width: 160,
      ellipsis: true,
      render: (_: any, __: any, idx: number) => (
        <Input
          disabled={!editable}
          style={{ width: '100%' }}
          value={chars[idx]?.characteristic_name}
          onChange={(e) => {
            const next = [...chars];
            next[idx] = { ...next[idx], characteristic_name: e.target.value };
            setChars(next);
          }}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.quality.fai.nominal'),
      dataIndex: 'nominal_value',
      width: 100,
      render: (_: any, __: any, idx: number) => (
        <InputNumber
          disabled={!editable}
          style={{ width: '100%' }}
          value={chars[idx]?.nominal_value as number | null | undefined}
          onChange={(v) => {
            const next = [...chars];
            next[idx] = { ...next[idx], nominal_value: v as number | null };
            setChars(next);
          }}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.quality.fai.upperTol'),
      dataIndex: 'upper_tolerance',
      width: 90,
      render: (_: any, __: any, idx: number) => (
        <InputNumber
          disabled={!editable}
          style={{ width: '100%' }}
          value={chars[idx]?.upper_tolerance as number | null | undefined}
          onChange={(v) => {
            const next = [...chars];
            next[idx] = { ...next[idx], upper_tolerance: v as number | null };
            setChars(next);
          }}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.quality.fai.lowerTol'),
      dataIndex: 'lower_tolerance',
      width: 90,
      render: (_: any, __: any, idx: number) => (
        <InputNumber
          disabled={!editable}
          style={{ width: '100%' }}
          value={chars[idx]?.lower_tolerance as number | null | undefined}
          onChange={(v) => {
            const next = [...chars];
            next[idx] = { ...next[idx], lower_tolerance: v as number | null };
            setChars(next);
          }}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.quality.fai.measured'),
      dataIndex: 'measured_value',
      width: 100,
      render: (_: any, __: any, idx: number) => (
        <InputNumber
          disabled={!editable}
          style={{ width: '100%' }}
          value={chars[idx]?.measured_value as number | null | undefined}
          onChange={(v) => {
            const next = [...chars];
            next[idx] = { ...next[idx], measured_value: v as number | null };
            setChars(next);
          }}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.quality.fai.gaugeCode'),
      dataIndex: 'gauge_code',
      width: 120,
      render: (_: any, __: any, idx: number) => (
        <Input
          disabled={!editable}
          style={{ width: '100%' }}
          value={chars[idx]?.gauge_code}
          onChange={(e) => {
            const next = [...chars];
            next[idx] = { ...next[idx], gauge_code: e.target.value };
            setChars(next);
          }}
        />
      ),
    },
    {
      title: t('common.actions'),
      key: 'operation',
      width: 48,
      align: 'center' as const,
      fixed: 'right' as const,
      render: (_: any, __: any, idx: number) =>
        editable ? (
          <Button
            type="link"
            danger
            size="small"
            icon={<DeleteOutlined />}
            aria-label={t('common.delete')}
            onClick={() => setChars(chars.filter((_, i) => i !== idx))}
          />
        ) : null,
    },
  ];

  return (
    <PermissionGuard
      permission="kuaizhizao:quality-management-fai-orders:read"
      fallback={<Empty description={t('app.kuaizhizao.quality.fai.noPermission')} style={{ marginTop: 120 }} />}
    >
      <ListPageTemplate>
        <UniTable<FaiOrder>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.faiOrder)}
          headerTitle={t('app.kuaizhizao.menu.quality-management.fai-orders')}
          actionRef={actionRef}
          rowKey="id"
          permissionResource={RESOURCE}
          enableRowSelection
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          columns={columns}
          showAdvancedSearch
          columnPersistenceId="apps.kuaizhizao.pages.quality-management.fai-orders-cf-v1"
          skipFuzzyPinyinClientFilter
          onTableDataChange={(rows) => {
            tableRowsRef.current = rows;
          }}
          showDeleteButton={canDelete}
          onDelete={async (keys) => {
            try {
              const deletable = resolveSelectedRows(keys).filter((row) =>
                FAI_BATCH_DELETABLE_STATUSES.has(row.status ?? ''),
              );
              if (!deletable.length) {
                messageApi.warning(t('app.kuaizhizao.quality.fai.batch.deleteEmpty'));
                return;
              }
              for (const row of deletable) {
                await faiOrderApi.delete(row.id);
              }
              messageApi.success(
                t('app.kuaizhizao.quality.common.messages.deleteSuccess', { count: deletable.length }),
              );
              setSelectedRowKeys([]);
              invalidateMenuBadgeCounts();
    actionRef.current?.reload();
            } catch (e: any) {
              messageApi.error(e?.message || t('common.deleteFailed'));
            }
          }}
          deleteConfirmTitle={(count) =>
            t('app.kuaizhizao.quality.fai.batch.deleteConfirm', { count })
          }
          toolBarActionsAfterDelete={
            batchMenuItems.length > 0
              ? [
                  <UniBatchMenuButton
                    key="fai-batch-actions"
                    selectedRowKeys={selectedRowKeys}
                    menuItems={batchMenuItems}
                  />,
                ]
              : undefined
          }
          toolBarRender={() =>
            canCreate
              ? [
                  <Button key="add" type="primary" onClick={openCreate}>
                    {withSingleNewShortcutHint(t('app.kuaizhizao.quality.fai.createOrder'))}
                  </Button>,
                ]
              : []
          }
          request={async (params, _sort, _filter, searchFormValues, meta) => {
            const pageSize = params.pageSize || 20;
            const skip = ((params.current || 1) - 1) * pageSize;
            const res = await faiOrderApi.list({
              skip,
              limit: pageSize,
              keyword: pickListSearchKeyword(searchFormValues),
              status: pickSearchString(searchFormValues, 'status'),
            });
            const rows = res.items || [];
            const enriched =
              meta?.purpose === 'prefetch'
                ? rows
                : await enrichFaiRecordsWithCustomFields(rows);
            return { success: true, data: enriched, total: res.total || 0 };
          }}
        />

        <FormModalTemplate
          title={
            editing
              ? t('app.kuaizhizao.quality.fai.editOrder')
              : t('app.kuaizhizao.quality.fai.createOrder')
          }
          open={open}
          width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
          grid={false}
          formRef={formRef}
          isEdit={Boolean(editing?.id)}
          initialValues={buildFaiFormValues(editing)}
          afterOpenChange={fillFaiFormAfterOpen}
          onClose={() => {
            setOpen(false);
            setEditing(null);
            resetFaiFormFieldValues();
          }}
          onFinish={async (values) => {
            try {
              const { customData, standardValues } = extractFaiFormValues(values);
              const payload = {
                ...standardValues,
                attachments: normalizeDocumentAttachments(standardValues.attachments),
                characteristics: chars.filter((c) => (c.characteristic_name || '').trim()),
              };
              let saved: FaiOrder;
              if (editing?.id) {
                saved = await faiOrderApi.update(editing.id, payload);
              } else {
                saved = await faiOrderApi.create(payload);
              }
              if (saved?.id != null) {
                await saveFaiCustomFieldValues(saved.id, customData);
              }
              messageApi.success(t('common.saveSuccess'));
              setEditing(saved);
              setChars(saved.characteristics?.length ? saved.characteristics : chars);
              invalidateMenuBadgeCounts();
              actionRef.current?.reload();
              return true;
            } catch (e: any) {
              messageApi.error(e?.message || t('common.saveFailed'));
              return false;
            }
          }}
        >
          {/* 表头三栏：与需求计划等单据一致，grid=false + Row/Col，明细表不进 ProForm grid */}
          <Row gutter={16}>
            <Col span={8}>
              <CodeField
                name="fai_code"
                label={t('app.kuaizhizao.quality.fai.faiCode')}
                pageCode="kuaizhizao-quality-fai-order"
                documentId={editing?.id}
                autoGenerateOnCreate={!editing?.id}
              />
            </Col>
            <Col span={8}>
              <ProFormText
                name="title"
                label={t('app.kuaizhizao.quality.fai.title')}
                rules={[{ required: true }]}
              />
            </Col>
            <Col span={8}>
              <ProFormSelect
                name="trigger_reason"
                label={t('app.kuaizhizao.quality.fai.triggerReason')}
                options={TRIGGER_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) }))}
                rules={[{ required: true }]}
              />
            </Col>
            <Col span={8}>
              <UniMaterialSelect
                name="material_id"
                label={t('app.kuaizhizao.quality.fai.material')}
                fillMapping={{
                  material_code: 'mainCode',
                  material_name: 'name',
                  material_spec: 'specification',
                  part_number: 'mainCode',
                }}
                showQuickCreate
                showAdvancedSearch
              />
              <Form.Item name="material_code" hidden />
              <Form.Item name="material_name" hidden />
            </Col>
            <Col span={8}>
              <ProFormText name="drawing_no" label={t('app.kuaizhizao.quality.fai.drawingNo')} />
            </Col>
            <Col span={8}>
              <ProFormText name="drawing_revision" label={t('app.kuaizhizao.quality.fai.drawingRevision')} />
            </Col>
            <Col span={8}>
              <Form.Item name="work_order_id" label={t('app.kuaizhizao.quality.fai.workOrder')}>
                <UniDropdown
                  allowClear
                  showSearch
                  filterOption={false}
                  style={{ width: '100%' }}
                  placeholder={t('app.kuaizhizao.quality.patrol.form.selectWorkOrder', {
                    defaultValue: '搜索工单编号',
                  })}
                  options={workOrderOptions}
                  onSearch={(kw) => {
                    void loadWorkOrderOptions(kw).catch(() => setWorkOrderOptions([]));
                  }}
                  onChange={(_value: number | undefined, option: DropdownOption | DropdownOption[]) => {
                    const meta = pickOptionMeta(option);
                    formRef.current?.setFieldsValue({
                      work_order_code: meta?.code ?? null,
                    });
                  }}
                />
              </Form.Item>
              <Form.Item name="work_order_code" hidden />
            </Col>
            <Col span={8}>
              <ProFormText name="part_number" label={t('app.kuaizhizao.quality.fai.partNumber')} />
            </Col>
            <Col span={8}>
              <ProFormText name="serial_number" label={t('app.kuaizhizao.quality.fai.serialNumber')} />
            </Col>
            <Col span={8}>
              <ProFormText name="lot_number" label={t('app.kuaizhizao.quality.fai.lotNumber')} />
            </Col>
            <Col span={8}>
              <ProFormText name="material_spec" label={t('app.kuaizhizao.quality.fai.materialSpec')} />
            </Col>
            <Col span={8}>
              <ProFormDigit name="sample_size" label={t('app.kuaizhizao.quality.fai.sampleSize')} min={1} />
            </Col>
            <Col span={8}>
              <ProFormText name="drawing_file_url" label={t('app.kuaizhizao.quality.fai.drawingFileUrl')} />
            </Col>
            <Col span={24}>
              <ProFormTextArea
                name="process_spec"
                label={t('app.kuaizhizao.quality.fai.processSpec')}
                fieldProps={{ rows: 2 }}
              />
            </Col>
          </Row>

          <div style={{ width: '100%', marginTop: 8, marginBottom: 8 }}>
            <Space style={{ marginBottom: 8 }} wrap>
              <span>{t('app.kuaizhizao.quality.fai.characteristics')}</span>
              {editable ? (
                <Button size="small" onClick={() => setChars([...chars, emptyChar(chars.length + 1)])}>
                  {t('app.kuaizhizao.quality.fai.addCharacteristic')}
                </Button>
              ) : null}
              {editable && editing?.id ? (
                <>
                  <UniDropdown
                    allowClear
                    showSearch
                    filterOption={false}
                    style={{ minWidth: 220 }}
                    placeholder={t('app.kuaizhizao.quality.incoming.form.selectInspectionPlan')}
                    value={importPlanId ?? undefined}
                    options={planOptions}
                    onSearch={(kw) => {
                      void loadPlanOptions(kw).catch(() => setPlanOptions([]));
                    }}
                    onChange={(v: number | undefined) => {
                      setImportPlanId(v == null ? null : Number(v));
                    }}
                  />
                  <Button
                    size="small"
                    onClick={async () => {
                      if (!editing?.id || !importPlanId) {
                        messageApi.warning(t('app.kuaizhizao.quality.fai.messages.needPlanId'));
                        return;
                      }
                      try {
                        await inspectionPlanApi.get(String(importPlanId));
                        const updated = await faiOrderApi.importFromPlan(editing.id, importPlanId);
                        setChars(updated.characteristics || []);
                        setEditing(updated);
                        messageApi.success(t('app.kuaizhizao.quality.fai.messages.importSuccess'));
                      } catch (e: any) {
                        messageApi.error(e?.message || t('app.kuaizhizao.quality.fai.messages.importFailed'));
                      }
                    }}
                  >
                    {t('app.kuaizhizao.quality.fai.importFromPlan')}
                  </Button>
                </>
              ) : null}
            </Space>
            <Table
              size="small"
              pagination={false}
              tableLayout="fixed"
              rowKey={(_, idx) => String(idx)}
              dataSource={chars}
              columns={charColumns as any}
              scroll={{ x: 820 }}
              style={{ width: '100%', margin: 0 }}
            />

            {editing?.id && isFaiOrderEditable(editing.status) ? (
              <Space style={{ marginTop: 8 }}>
                <Button type="default" onClick={() => balloonSheetPull.openModal()}>
                  {t('app.kuaizhizao.quality.fai.importFromBalloonSheet')}
                </Button>
              </Space>
            ) : null}
          </div>

          <CustomFieldsFormSection
            customFields={faiFormCustomFields}
            customFieldValues={faiFormCustomFieldValues}
            gridColumns={3}
          />

          <Row gutter={16}>
            <Col span={24}>
              <ProFormTextArea name="remarks" label={t('common.remark')} fieldProps={{ rows: 2 }} />
            </Col>
            <Col span={24}>
              <DocumentAttachmentsField category="fai_order_attachments" />
            </Col>
          </Row>
        </FormModalTemplate>
      </ListPageTemplate>

      <UniPullQueryModal<DrawingBalloonSheet>
        open={balloonSheetPull.open}
        title={t('app.kuaizhizao.quality.fai.importFromBalloonSheet')}
        onCancel={balloonSheetPull.closeModal}
        onOk={balloonSheetPull.handleConfirm}
        rowKey="id"
        columns={balloonPullColumns}
        dataSource={balloonSheetPull.dataSource}
        loading={balloonSheetPull.loading}
        confirmLoading={balloonSheetPull.confirmLoading}
        selectionType={balloonSheetPull.selectionType}
        selectedRowKeys={balloonSheetPull.selectedRowKeys}
        selectedRows={balloonSheetPull.selectedRows}
        onSelectedRowKeysChange={balloonSheetPull.handleSelectedRowKeysChange}
        searchDraft={balloonSheetPull.searchDraft}
        onSearchDraftChange={balloonSheetPull.setSearchDraft}
        onSearchApply={balloonSheetPull.handleSearchApply}
        onSearchClear={balloonSheetPull.handleSearchClear}
        appliedKeyword={balloonSheetPull.appliedKeyword}
        page={balloonSheetPull.page}
        pageSize={balloonSheetPull.pageSize}
        total={balloonSheetPull.total}
        onPageChange={balloonSheetPull.handlePageChange}
      />
    </PermissionGuard>
  );
};

export default FaiOrdersPage;
