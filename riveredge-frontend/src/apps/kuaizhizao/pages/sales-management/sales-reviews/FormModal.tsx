/**
 * 订单评审新建/编辑弹窗
 */

import React, { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  App,
  Button,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Row,
  Space,
  Typography,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { ProForm, type ProFormInstance } from '@ant-design/pro-components';
import { EquipmentPersonSelect, resolveUserUuidById } from '../../../components/EquipmentPersonSelect';
import {
  resolvePurchaseDepartmentFromApplicant,
  resolvePurchaseDepartmentPayload,
  usePurchaseDepartmentOptions,
} from '../../purchase-management/shared/PurchaseDepartmentFormField';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import { normalizeUserDisplayName } from '../../../../../utils/userDisplay';
import type { User } from '../../../../../services/user';
import {
  DetailDrawerSection,
} from '../../../../../components/layout-templates';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import {
  mapAttachmentsToUploadList,
  normalizeDocumentAttachments,
} from '../../../utils/documentAttachments';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { UniTableDetail } from '../../../../../components/uni-table-detail';
import {
  DOCUMENT_DETAIL_COL_WIDTH,
  DOCUMENT_DETAIL_CONTROL_SIZE,
  DOCUMENT_DETAIL_TABLE_PROPS,
  DOCUMENT_DETAIL_TEXT_COL,
  DocumentDetailTableStyles,
} from '../../../components/document-detail-table/documentDetailTable';
import { buildDocumentLineDualQuantityPairColumns } from '../../../../../components/quantity-with-unit';
import {
  buildDocumentDetailSpecModelFormColumns,
  withMaterialLineFillMapping,
} from '../shared/materialLineFormDetail';
import {
  KUAIZHIZAO_DOC_HOST,
  loadCustomerFormReferenceList,
} from '../../../../../utils/documentFormReferenceLoad';
import { toApiDateString } from '../../../../../utils/formDate';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { useOptionalLinkedDocumentDetail } from '../../../../../components/linked-document-detail';
import { partnerSettlementTermsSelectOptions } from '../../../../master-data/utils/partner-static-labels';
import { applyCustomerFormFields } from '../shared/applyCustomerFormFields';
import {
  generateCode,
  getCodeRulePageConfig,
  testGenerateCode,
} from '../../../../../services/codeRule';
import { resolveUserDisplay } from '../../../../../services/user';
import { getPageRuleCode, isAutoGenerateEnabled } from '../../../../../utils/codeRulePage';
import { SALES_FORM_ROW_GUTTER, salesFormEqualColSpans } from '../shared/salesFormLayout';
import {
  salesReviewApi,
  type SalesReview,
  type SalesReviewCreatePayload,
  type SalesReviewItemInput,
} from '../../../services/sales-review';
import { formatAmount } from '../../../../../utils/format';
import {
  buildSalesReviewRiskSegmentedOptions,
  buildSalesReviewUrgencySegmentedOptions,
  coerceSalesReviewUrgencyForForm,
} from '../../../utils/salesReviewPresentation';
import {
  buildReviewDeptPlanFormRows,
  ReviewDeptPlanFormItem,
  resolveReviewDeptPlanPayload,
  type ReviewDeptPlanFormRow,
} from './ReviewDeptPlanFields';

const SALES_REVIEW_PAGE_CODE = 'kuaizhizao-sales-review';

/** 每格固定 24 栅格五等分（未满五行时禁止 flex 均分撑宽） */
const SALES_REVIEW_FIFTH_SPANS = salesFormEqualColSpans(5);
const salesReviewFifthCol = (slotIndex: number) => ({
  span: SALES_REVIEW_FIFTH_SPANS[Math.min(slotIndex, 4)],
  style: { minWidth: 0 } as const,
});

const SalesReviewUrgencyCol: React.FC<{ t: (key: string) => string; slotIndex: number }> = ({
  t,
  slotIndex,
}) => (
  <Col {...salesReviewFifthCol(slotIndex)}>
    <Form.Item
      name="urgency"
      label={t('app.kuaizhizao.salesReview.fieldUrgency')}
      initialValue="normal"
    >
      <ThemedSegmented
        className="form-field-segmented"
        style={{ width: 'fit-content', maxWidth: '100%' }}
        options={buildSalesReviewUrgencySegmentedOptions(t)}
      />
    </Form.Item>
  </Col>
);

const SalesReviewRiskCol: React.FC<{ t: (key: string) => string; slotIndex: number }> = ({
  t,
  slotIndex,
}) => (
  <Col {...salesReviewFifthCol(slotIndex)}>
    <Form.Item
      name="risk_level"
      label={t('app.kuaizhizao.salesReview.fieldRiskLevel')}
      initialValue="medium"
    >
      <ThemedSegmented
        className="form-field-segmented"
        style={{ width: 'fit-content', maxWidth: '100%' }}
        options={buildSalesReviewRiskSegmentedOptions(t)}
      />
    </Form.Item>
  </Col>
);

const getCustomerId = (c: any): number | null => {
  const id = Number(c?.id ?? c?.customer_id);
  return Number.isFinite(id) && id > 0 ? id : null;
};

const getCustomerName = (c: any): string => {
  const code = String(c?.code ?? c?.customer_code ?? '').trim();
  const name = String(c?.name ?? c?.customer_name ?? '').trim();
  return `${code} ${name}`.trim() || String(c?.id ?? '');
};

const getCustomerCode = (c: any): string =>
  String(c?.code ?? c?.customer_code ?? '').trim();

/** API settlement_method ↔ 表单 settlement_terms_code（与销售订单同码表） */
function salesReviewSettlementToForm(code?: string | null): string | undefined {
  const raw = String(code ?? '').trim();
  return raw || undefined;
}

/** API payment_cycle ↔ 表单 payment_terms_days（新数据为天数） */
function salesReviewPaymentCycleToFormDays(cycle?: string | null): number | undefined {
  const raw = String(cycle ?? '').trim();
  if (!raw || !/^\d+$/.test(raw)) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.trunc(n);
}

function salesReviewFormSettlementToApi(code: unknown): string | null {
  const raw = String(code ?? '').trim();
  return raw || null;
}

function salesReviewFormDaysToPaymentCycle(days: unknown): string | null {
  if (days == null || days === '') return null;
  const n = Number(days);
  if (!Number.isFinite(n) || n < 0) return null;
  return String(Math.trunc(n));
}

type DocumentFlowSubmitExtras = {
  documentFlowSourceType?: string;
  documentFlowSourceId?: number;
  documentFlowSourceItemIds?: number[];
};

export type SalesReviewFormModalProps = {
  active: boolean;
  onSuccess?: (row: SalesReview) => void;
  editing?: SalesReview | null;
  /** 上拉/下推 handoff 预填（仅新建） */
  createSeed?: Record<string, unknown> | null;
  documentFlowSubmitExtrasRef?: MutableRefObject<DocumentFlowSubmitExtras | null>;
  /** 供 DocumentFormPageHeaderActions 触发保存 */
  registerSubmit?: (submit: () => void) => void;
};

type LineFormRow = {
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string;
  material_unit?: string;
  quantity?: number;
  unit_price?: number;
  amount?: number;
  notes?: string;
};

function LineAmountCell({ index }: { index: number }) {
  const row = Form.useWatch(['items', index]) as LineFormRow | undefined;
  const qty = Number(row?.quantity ?? 0);
  const price = Number(row?.unit_price ?? 0);
  const amount = Number.isFinite(qty) && Number.isFinite(price) ? qty * price : 0;
  return <span>{formatAmount(amount)}</span>;
}

function applyCreateSeedToForm(
  form: ReturnType<typeof Form.useForm>[0],
  seed: Record<string, unknown>,
): void {
  const items = seed.items;
  form.setFieldsValue({
    customer_id: seed.customer_id,
    customer_code: seed.customer_code,
    customer_name: seed.customer_name,
    customer_contact: seed.customer_contact,
    customer_phone: seed.customer_phone,
    project_name: seed.project_name,
    review_date: seed.review_date ? dayjs(String(seed.review_date)) : dayjs(),
    delivery_date: seed.delivery_date ? dayjs(String(seed.delivery_date)) : undefined,
    urgency: coerceSalesReviewUrgencyForForm(seed.urgency),
    risk_level: seed.risk_level || 'medium',
    salesman_id: seed.salesman_id as number | undefined,
    salesman_name: seed.salesman_name as string | undefined,
    department_id: seed.department_id as number | undefined,
    department_name: seed.department_name as string | undefined,
    settlement_terms_code: salesReviewSettlementToForm(seed.settlement_method as string | undefined),
    payment_terms_days: salesReviewPaymentCycleToFormDays(seed.payment_cycle as string | undefined),
    delivery_location: seed.delivery_location,
    transport_method: seed.transport_method,
    remarks: seed.remarks,
    items: Array.isArray(items)
      ? items.map((it) => {
          const row = it as Record<string, unknown>;
          return {
            material_id: row.material_id,
            material_code: row.material_code,
            material_name: row.material_name,
            material_spec: row.material_spec ?? undefined,
            material_unit: row.material_unit ?? undefined,
            quantity: Number(row.quantity) || 1,
            unit_price: Number(row.unit_price) || 0,
            notes: row.notes ?? undefined,
          };
        })
      : undefined,
  });
}

export const SalesReviewFormModal: React.FC<SalesReviewFormModalProps> = ({
  active,
  onSuccess,
  editing = null,
  createSeed = null,
  documentFlowSubmitExtrasRef,
  registerSubmit,
}) => {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const linkedDetail = useOptionalLinkedDocumentDetail();
  const [form] = Form.useForm();
  const [customers, setCustomers] = useState<any[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [effectiveRuleCode, setEffectiveRuleCode] = useState<string | null>(null);
  const [effectiveAutoGen, setEffectiveAutoGen] = useState<boolean | null>(null);
  const customerDropdownRef = useRef<any>(null);
  const initiatorDepartmentUuidRef = useRef<string | undefined>();
  const formRef = useRef<ProFormInstance | undefined>(undefined);
  formRef.current = form as unknown as ProFormInstance;
  const currentUser = useCurrentUser();
  const {
    options: departmentOptions,
    loading: departmentOptionsLoading,
    resolveName: resolveDepartmentName,
  } = usePurchaseDepartmentOptions();
  const isEdit = Boolean(editing);

  const customerOptions = useMemo(
    () =>
      customers
        .map((c) => {
          const id = getCustomerId(c);
          if (id == null) return null;
          return { label: getCustomerName(c), value: id, code: getCustomerCode(c), name: String(c?.name ?? c?.customer_name ?? '').trim() };
        })
        .filter(Boolean) as Array<{ label: string; value: number; code: string; name: string }>,
    [customers],
  );

  useEffect(() => {
    let cancelled = false;
    void loadCustomerFormReferenceList(KUAIZHIZAO_DOC_HOST.salesReview).then((list) => {
      if (!cancelled) setCustomers(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const baseSettlementTermsOptions = useMemo(
    () => partnerSettlementTermsSelectOptions(t),
    [t],
  );

  const applyDepartmentFromInitiator = (user: User | User[] | undefined) => {
    const picked = Array.isArray(user) ? user[0] : user;
    const deptUuid = picked?.department_uuid || picked?.department?.uuid;
    if (!deptUuid) {
      initiatorDepartmentUuidRef.current = undefined;
      form.setFieldsValue({ department_id: undefined, department_name: undefined });
      return;
    }
    initiatorDepartmentUuidRef.current = deptUuid;
    const payload = resolvePurchaseDepartmentFromApplicant(deptUuid, departmentOptions);
    if (payload.department_id == null) {
      form.setFieldsValue({ department_id: undefined, department_name: undefined });
      return;
    }
    form.setFieldsValue(payload);
  };

  useEffect(() => {
    const deptUuid = initiatorDepartmentUuidRef.current;
    if (!deptUuid || !departmentOptions.length) return;
    const payload = resolvePurchaseDepartmentFromApplicant(deptUuid, departmentOptions);
    if (payload.department_id != null) {
      form.setFieldsValue(payload);
    }
  }, [departmentOptions, form]);

  const settlementTermsOptions = useMemo(() => {
    const legacy = String(
      editing?.settlement_method ?? (createSeed?.settlement_method as string | undefined) ?? '',
    ).trim();
    if (!legacy || baseSettlementTermsOptions.some((o) => o.value === legacy)) {
      return baseSettlementTermsOptions;
    }
    return [...baseSettlementTermsOptions, { value: legacy, label: legacy }];
  }, [baseSettlementTermsOptions, editing?.settlement_method, createSeed]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    if (editing) {
      setPreviewCode(null);
      setEffectiveRuleCode(null);
      setEffectiveAutoGen(null);
      const planRows = buildReviewDeptPlanFormRows(editing.review_dept_plan);
      form.setFieldsValue({
        review_code: editing.review_code,
        customer_id: editing.customer_id,
        customer_name: editing.customer_name,
        customer_code: editing.customer_code,
        customer_contact: editing.customer_contact,
        customer_phone: editing.customer_phone,
        project_name: editing.project_name,
        review_date: editing.review_date ? dayjs(editing.review_date) : undefined,
        delivery_date: editing.delivery_date ? dayjs(editing.delivery_date) : undefined,
        urgency: coerceSalesReviewUrgencyForForm(editing.urgency),
        risk_level: editing.risk_level || 'medium',
        settlement_terms_code: salesReviewSettlementToForm(editing.settlement_method),
        payment_terms_days: salesReviewPaymentCycleToFormDays(editing.payment_cycle),
        remarks: editing.remarks,
        attachments: mapAttachmentsToUploadList(editing.attachments),
        review_dept_plan_rows: planRows,
        salesman_id: editing.salesman_id ?? undefined,
        salesman_name: editing.salesman_name ?? undefined,
        department_id: editing.department_id ?? undefined,
        department_name: editing.department_name ?? undefined,
        items: (editing.items || []).map((it) => ({
          material_id: it.material_id ?? undefined,
          material_code: it.material_code,
          material_name: it.material_name,
          material_spec: it.material_spec ?? undefined,
          material_unit: it.material_unit ?? undefined,
          quantity: Number(it.quantity) || 1,
          unit_price: Number(it.unit_price) || 0,
          notes: it.notes ?? undefined,
        })),
      });
      const reviewerIds = planRows
        .map((r) => r.assigned_reviewer_id)
        .filter((id): id is number => typeof id === 'number' && id > 0);
      if (editing.salesman_id) {
        void resolveUserUuidById(editing.salesman_id).then((uuid) => {
          if (cancelled || !uuid) return;
          form.setFieldsValue({ initiator_uuid: uuid });
        });
      }
      if (reviewerIds.length) {
        void resolveUserDisplay({ user_ids: reviewerIds }).then((users) => {
          if (cancelled) return;
          const uuidById = new Map(users.map((u) => [u.id, u.uuid]));
          const hydrated: ReviewDeptPlanFormRow[] = planRows.map((r) => ({
            ...r,
            reviewer_uuid:
              r.assigned_reviewer_id != null ? uuidById.get(r.assigned_reviewer_id) : undefined,
          }));
          form.setFieldsValue({ review_dept_plan_rows: hydrated });
        });
      }
      return () => {
        cancelled = true;
      };
    }
    setPreviewCode(null);
    const initiatorId = Number(currentUser?.id);
    const initiatorName = normalizeUserDisplayName(
      currentUser?.full_name || currentUser?.username || currentUser?.name,
    );
  form.setFieldsValue({
      review_code: undefined,
      urgency: 'normal',
      risk_level: 'medium',
      review_date: dayjs(),
      review_dept_plan_rows: [],
      initiator_uuid: currentUser?.uuid,
      salesman_id: Number.isFinite(initiatorId) && initiatorId > 0 ? initiatorId : undefined,
      salesman_name: initiatorName || undefined,
      items: [
        {
          material_id: undefined,
          material_code: '',
          material_name: '',
          quantity: 1,
          unit_price: 0,
        },
      ],
    });
    void (async () => {
      let ruleCode = getPageRuleCode(SALES_REVIEW_PAGE_CODE);
      let autoGen = isAutoGenerateEnabled(SALES_REVIEW_PAGE_CODE);
      try {
        const pageConfig = await getCodeRulePageConfig(SALES_REVIEW_PAGE_CODE);
        if (cancelled) return;
        if (pageConfig?.ruleCode) {
          ruleCode = pageConfig.ruleCode;
          autoGen = !!pageConfig.autoGenerate;
        }
      } catch {
        // 配置加载失败时沿用页面默认编码规则
      }
      if (cancelled) return;
      setEffectiveRuleCode(ruleCode ?? null);
      setEffectiveAutoGen(autoGen);
      if (autoGen && ruleCode) {
        try {
          const codeResponse = await testGenerateCode({ rule_code: ruleCode });
          if (cancelled) return;
          const preview = codeResponse.code ?? null;
          setPreviewCode(preview);
          form.setFieldsValue({ review_code: preview ?? undefined });
        } catch {
          if (!cancelled) setPreviewCode(null);
        }
      } else {
        setPreviewCode(null);
      }
      if (createSeed && !cancelled) {
        applyCreateSeedToForm(form, createSeed);
      }
      if (!cancelled && currentUser) {
        applyDepartmentFromInitiator(currentUser);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, editing, form, createSeed, currentUser, departmentOptions]);

  useEffect(() => {
    if (!active || !registerSubmit) return;
    registerSubmit(() => {
      void submit();
    });
  }, [active, registerSubmit]); // eslint-disable-line react-hooks/exhaustive-deps

  const buildItems = (rawItems: LineFormRow[]): SalesReviewItemInput[] =>
    (rawItems || [])
      .map((it) => {
        const material_code = String(it.material_code ?? '').trim();
        const material_name = String(it.material_name ?? '').trim();
        if (!material_code || !material_name) return null;
        const quantity = Number(it.quantity);
        const unit_price = Number(it.unit_price ?? 0);
        if (!Number.isFinite(quantity) || quantity <= 0) return null;
        return {
          material_id: it.material_id != null ? Number(it.material_id) : null,
          material_code,
          material_name,
          material_spec: it.material_spec || null,
          material_unit: it.material_unit || null,
          quantity,
          unit_price: Number.isFinite(unit_price) && unit_price >= 0 ? unit_price : 0,
          notes: it.notes || null,
        } as SalesReviewItemInput;
      })
      .filter(Boolean) as SalesReviewItemInput[];

  const submit = async () => {
    const values = await form.validateFields();
    const items = buildItems(values.items || []);
    if (!items.length) {
      message.error(t('app.kuaizhizao.salesReview.itemsRequired'));
      return;
    }
    const planRows = (values.review_dept_plan_rows || []) as ReviewDeptPlanFormRow[];
    if (!planRows.length || planRows.some((r) => !r?.dept_code || !r?.reviewer_uuid)) {
      message.error(
        planRows.length
          ? t('app.kuaizhizao.salesReview.reviewerRequired')
          : t('app.kuaizhizao.salesReview.deptPlanRequired'),
      );
      return;
    }
    let reviewDeptPlan: Awaited<ReturnType<typeof resolveReviewDeptPlanPayload>>;
    try {
      reviewDeptPlan = await resolveReviewDeptPlanPayload(planRows);
    } catch {
      message.error(t('app.kuaizhizao.salesReview.reviewerRequired'));
      return;
    }
    if (!reviewDeptPlan.length || reviewDeptPlan.length !== planRows.length) {
      message.error(t('app.kuaizhizao.salesReview.reviewerRequired'));
      return;
    }
    let reviewCode = String(values.review_code || '').trim() || undefined;
    if (!isEdit) {
      const submitRuleCode = effectiveRuleCode || getPageRuleCode(SALES_REVIEW_PAGE_CODE);
      const submitAutoEnabled = effectiveAutoGen ?? isAutoGenerateEnabled(SALES_REVIEW_PAGE_CODE);
      if (submitAutoEnabled && submitRuleCode && (reviewCode === previewCode || !reviewCode)) {
        try {
          const codeResponse = await generateCode({ rule_code: submitRuleCode });
          reviewCode = codeResponse.code || undefined;
        } catch (err) {
          message.error(getApiErrorMessage(err, t('app.kuaizhizao.salesReview.generateCodeFailed')));
          return;
        }
      }
      if (!reviewCode) {
        message.error(t('app.kuaizhizao.salesReview.codeRequired'));
        return;
      }
    }

    const customerOpt = customerOptions.find((o) => o.value === Number(values.customer_id));
    const flowExtras = documentFlowSubmitExtrasRef?.current;
    const seed = createSeed;
    const payload: SalesReviewCreatePayload = {
      ...(isEdit ? {} : { review_code: reviewCode }),
      customer_id: Number(values.customer_id),
      customer_code: values.customer_code || customerOpt?.code || null,
      customer_name: values.customer_name || customerOpt?.name || customerOpt?.label || '',
      customer_contact: values.customer_contact || null,
      customer_phone: values.customer_phone || null,
      project_name: String(values.project_name || '').trim(),
      review_date: toApiDateString(values.review_date) || null,
      delivery_date: toApiDateString(values.delivery_date) || null,
      urgency: values.urgency || 'normal',
      risk_level: values.risk_level || 'medium',
      settlement_method: salesReviewFormSettlementToApi(values.settlement_terms_code),
      payment_cycle: salesReviewFormDaysToPaymentCycle(values.payment_terms_days),
      delivery_location: values.delivery_location || (seed?.delivery_location as string | undefined) || null,
      transport_method: values.transport_method || (seed?.transport_method as string | undefined) || null,
      remarks: values.remarks || null,
      attachments: normalizeDocumentAttachments(values.attachments),
      quotation_id: (seed?.quotation_id as number | undefined) ?? null,
      quotation_code: (seed?.quotation_code as string | undefined) ?? null,
      salesman_id: values.salesman_id != null ? Number(values.salesman_id) : null,
      salesman_name: String(values.salesman_name ?? '').trim() || null,
      ...resolvePurchaseDepartmentPayload(
        values.department_id,
        resolveDepartmentName,
        values.department_name,
      ),
      items,
      review_dept_plan: reviewDeptPlan,
      ...(flowExtras?.documentFlowSourceType
        ? {
            documentFlowSourceType: flowExtras.documentFlowSourceType,
            documentFlowSourceId: flowExtras.documentFlowSourceId,
            documentFlowSourceItemIds: flowExtras.documentFlowSourceItemIds,
          }
        : {}),
    };
    if (!payload.customer_name) {
      message.error(t('app.kuaizhizao.salesReview.customerRequired'));
      return;
    }
    setSubmitting(true);
    try {
      const row = editing
        ? await salesReviewApi.update(editing.id, payload)
        : await salesReviewApi.create(payload);
      message.success(t('common.saveSuccess'));
      onSuccess?.(row);
    } catch (err) {
      message.error(getApiErrorMessage(err, t('common.saveFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  if (!active) return null;

  return (
    <div className="form-modal-content-inner">
    <ProForm form={form} layout="vertical" submitter={false} scrollToFirstError onFinish={() => void submit()}>
      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionBasic')}>
        <div className="document-form-untitled-groups">
          <div className="document-form-untitled-group">
            <Form.Item name="customer_code" hidden>
              <Input />
            </Form.Item>
            <Form.Item name="customer_name" hidden>
              <Input />
            </Form.Item>
            <Form.Item name="department_name" hidden>
              <Input />
            </Form.Item>
            <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
              <Col {...salesReviewFifthCol(0)}>
                <Form.Item
                  name="review_code"
                  label={t('app.kuaizhizao.salesReview.fieldReviewCode')}
                  rules={
                    isEdit
                      ? undefined
                      : [{ required: true, whitespace: true, message: t('app.kuaizhizao.salesReview.codeRequired') }]
                  }
                >
                  <Input
                    maxLength={120}
                    disabled={isEdit}
                    placeholder={
                      (effectiveAutoGen ?? isAutoGenerateEnabled(SALES_REVIEW_PAGE_CODE))
                        ? t('app.kuaizhizao.quotation.form.codeAutoGenerate')
                        : t('app.kuaizhizao.salesReview.codeRequired')
                    }
                  />
                </Form.Item>
              </Col>
              <Col {...salesReviewFifthCol(1)}>
                <Form.Item
                  name="customer_id"
                  label={t('app.kuaizhizao.salesReview.fieldCustomer')}
                  rules={[{ required: true, message: t('common.required') }]}
                >
                  <UniDropdown
                    ref={customerDropdownRef}
                    showSearch
                    optionFilterProp="label"
                    options={customerOptions}
                    onChange={(val) => {
                      const id = Number(val);
                      const opt = customerOptions.find((o) => o.value === id);
                      const full =
                        customers.find((c) => getCustomerId(c) === id) ?? null;
                      applyCustomerFormFields(
                        { current: form as unknown as ProFormInstance },
                        full,
                        { customerList: customers, paymentTermsOptions: [] },
                      );
                      form.setFieldsValue({
                        customer_code: opt?.code,
                        customer_name: opt?.name || opt?.label,
                      });
                    }}
                  />
                </Form.Item>
              </Col>
              <Col {...salesReviewFifthCol(2)}>
                <Form.Item
                  name="project_name"
                  label={t('app.kuaizhizao.salesReview.fieldProjectName')}
                  rules={[{ required: true, message: t('common.required') }]}
                >
                  <Input maxLength={200} />
                </Form.Item>
              </Col>
              <Col {...salesReviewFifthCol(3)}>
                <Form.Item name="customer_contact" label={t('app.kuaizhizao.salesReview.fieldContact')}>
                  <Input maxLength={100} />
                </Form.Item>
              </Col>
              <Col {...salesReviewFifthCol(4)}>
                <Form.Item name="customer_phone" label={t('app.kuaizhizao.salesReview.fieldPhone')}>
                  <Input maxLength={50} />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
              <Col {...salesReviewFifthCol(0)}>
                <EquipmentPersonSelect
                  uuidFieldName="initiator_uuid"
                  idFieldName="salesman_id"
                  nameFieldName="salesman_name"
                  label={t('app.kuaizhizao.salesReview.fieldReviewInitiator')}
                  formRef={formRef}
                  required
                  onUserChange={applyDepartmentFromInitiator}
                />
              </Col>
              <Col {...salesReviewFifthCol(1)}>
                <Form.Item
                  name="department_id"
                  label={t('app.kuaizhizao.salesReview.fieldInitiatorDepartment')}
                  rules={[{ required: true, message: t('app.kuaizhizao.salesReview.initiatorDepartmentRequired') }]}
                >
                  <UniDropdown
                    showSearch
                    optionFilterProp="label"
                    allowClear
                    loading={departmentOptionsLoading}
                    options={departmentOptions}
                    placeholder={t('app.kuaizhizao.materialBorrow.field.selectDepartment')}
                    style={{ width: '100%' }}
                    onChange={(val) => {
                      const id = val != null && val !== '' ? Number(val) : undefined;
                      form.setFieldsValue({
                        department_name: id ? resolveDepartmentName(id) : undefined,
                      });
                    }}
                  />
                </Form.Item>
              </Col>
              <Col {...salesReviewFifthCol(2)}>
                <Form.Item name="review_date" label={t('app.kuaizhizao.salesReview.fieldReviewDate')}>
                  <DatePicker style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col {...salesReviewFifthCol(3)}>
                <Form.Item name="delivery_date" label={t('app.kuaizhizao.salesReview.fieldDeliveryDate')}>
                  <DatePicker style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col {...salesReviewFifthCol(4)}>
                <Form.Item
                  name="settlement_terms_code"
                  label={t('app.kuaizhizao.salesOrder.settlementTerms')}
                >
                  <UniDropdown
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    options={settlementTermsOptions}
                    placeholder={t('app.kuaizhizao.salesOrder.selectSettlementTerms')}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
              <Col {...salesReviewFifthCol(0)}>
                <Form.Item
                  name="payment_terms_days"
                  label={t('app.kuaizhizao.salesOrder.paymentCycle')}
                  tooltip={t('app.kuaizhizao.salesOrder.paymentCycleDaysHint')}
                >
                  <InputNumber
                    min={0}
                    precision={0}
                    style={{ width: '100%' }}
                    placeholder={t('app.kuaizhizao.salesOrder.paymentCycleDaysPlaceholder')}
                  />
                </Form.Item>
              </Col>
              {editing?.quotation_code ? (
                <Col {...salesReviewFifthCol(1)}>
                  <Form.Item label={t('app.kuaizhizao.customerFollowUp.fieldLinkedQuotation')}>
                    {editing.quotation_id ? (
                      <Typography.Link
                        onClick={() => linkedDetail?.openLinkedDocumentDetail('quotation', editing.quotation_id!)}
                      >
                        {editing.quotation_code}
                      </Typography.Link>
                    ) : (
                      <Typography.Text>{editing.quotation_code}</Typography.Text>
                    )}
                  </Form.Item>
                </Col>
              ) : null}
              <SalesReviewUrgencyCol
                t={t}
                slotIndex={editing?.quotation_code ? 2 : 1}
              />
              <SalesReviewRiskCol
                t={t}
                slotIndex={editing?.quotation_code ? 3 : 2}
              />
            </Row>
          </div>
          <div className="document-form-untitled-group">
            <ReviewDeptPlanFormItem />
          </div>
        </div>
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionLines')}>
      <DocumentDetailTableStyles />
      <UniTableDetail
        name="items"
        title={t('app.kuaizhizao.salesReview.itemsTitle')}
        required
        requiredMessage={t('app.kuaizhizao.salesReview.itemsRequired')}
        headerExtra={
          <Space size={8}>
            <Button
              type="default"
              icon={<PlusOutlined />}
              onClick={() => {
                const items = [...(form.getFieldValue('items') ?? [])];
                items.push({
                  material_id: undefined,
                  material_code: '',
                  material_name: '',
                  quantity: 1,
                  unit_price: 0,
                });
                form.setFieldsValue({ items });
              }}
            >
              {t('common.addDetail')}
            </Button>
          </Space>
        }
        disabledAdd
        minRows={1}
        initialValue={{
          material_id: undefined,
          material_code: '',
          material_name: '',
          quantity: 1,
          unit_price: 0,
        }}
        tableProps={DOCUMENT_DETAIL_TABLE_PROPS}
        columns={[
          /* 物料组（评审裁剪价税，保留规格型号） */
          {
            title: t('app.kuaizhizao.salesReview.colMaterial'),
            dataIndex: 'material_id',
            width: DOCUMENT_DETAIL_COL_WIDTH.material,
            ...DOCUMENT_DETAIL_TEXT_COL,
            render: (_: unknown, __: unknown, index: number) => (
              <>
                <UniMaterialSelect
                  name={[index, 'material_id']}
                  label=""
                  placeholder={t('app.kuaizhizao.salesReview.selectMaterial')}
                  required
                  size={DOCUMENT_DETAIL_CONTROL_SIZE}
                  listFieldKey={index}
                  listFieldName="items"
                  fillMapping={withMaterialLineFillMapping({
                    material_unit: 'baseUnit',
                  })}
                  formItemProps={{ style: { margin: 0 } }}
                  showAdvancedSearch
                />
                <Form.Item name={[index, 'material_code']} hidden>
                  <Input />
                </Form.Item>
                <Form.Item name={[index, 'material_name']} hidden>
                  <Input />
                </Form.Item>
                <Form.Item name={[index, 'material_spec']} hidden>
                  <Input />
                </Form.Item>
                <Form.Item name={[index, 'material_unit']} hidden>
                  <Input />
                </Form.Item>
              </>
            ),
          },
          ...buildDocumentDetailSpecModelFormColumns(t, {
            includeTotalStock: true,
            textCol: DOCUMENT_DETAIL_TEXT_COL,
          }),
          /* 数量组 */
          ...buildDocumentLineDualQuantityPairColumns({
            t,
            getForm: () => form as unknown as ProFormInstance,
            quantityField: 'quantity',
            unitField: 'material_unit',
            scenario: 'sale',
            width: 168,
            columnSpread: DOCUMENT_DETAIL_TEXT_COL,
          }),
          /* 价格组（简化） */
          {
            title: t('app.kuaizhizao.salesReview.colUnitPrice'),
            dataIndex: 'unit_price',
            width: 120,
            render: (_: unknown, __: unknown, index: number) => (
              <Form.Item name={[index, 'unit_price']} style={{ margin: 0 }}>
                <InputNumber min={0} style={{ width: '100%' }} size={DOCUMENT_DETAIL_CONTROL_SIZE} />
              </Form.Item>
            ),
          },
          {
            title: t('app.kuaizhizao.salesReview.colAmount'),
            dataIndex: 'amount',
            width: 110,
            render: (_: unknown, __: unknown, index: number) => <LineAmountCell index={index} />,
          },
        ]}
      />
        <Form.Item name="remarks" label={t('common.remark')} style={{ marginTop: 16, marginBottom: 0 }}>
          <Input.TextArea rows={3} maxLength={1000} showCount />
        </Form.Item>
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionAttachments')} marginBottom={0}>
        <DocumentAttachmentsField category="sales_review_attachments" label={false} />
      </DetailDrawerSection>
    </ProForm>
    </div>
  );
};

export default SalesReviewFormModal;
