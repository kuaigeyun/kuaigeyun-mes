/**
 * 采购/销售发票编辑弹窗（汇总 + 明细发票列表及详情页共用）。
 *
 * - 未审核且草稿/已驳回（含反审核后）：可编辑发票号码、开票日期、发票类型、税率、
 *   含税/不含税金额、优惠金额（采购）、备注与附件；
 *   选择「增值税普通发票」时自动将税率设为 0%。
 * - 已审核/已开票（或采购提交待审态）：仅可补全发票号码与附件（与后端 PUT 门禁一致）。
 * - 已作废/已红冲：列表入口隐藏，不打开本弹窗。
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Form } from 'antd';
import {
  ModalForm,
  ProFormDatePicker,
  ProFormDigit,
  ProFormField,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { TaxRatePercentInput } from '../../../components/document-detail-table/documentDetailTable';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { formatAmount, formatDateTime } from '../../../../../utils/format';
import {
  convertInvoiceAmountBetweenModes,
  invoiceInclFromExcl,
  quantizeMoney,
  recalcEnteredAmountOnTaxRateChange,
  resolveInvoiceAmountsForSubmit,
  resolveInvoiceFormTaxRatePercent,
  type InvoiceAmountInputMode,
} from '../../../utils/invoiceAmountInput';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import {
  mapAttachmentsToUploadList,
  normalizeDocumentAttachments,
  type DocumentAttachmentFile,
} from '../../../utils/documentAttachments';
import {
  INVOICE_TYPE_OPTIONS as PURCHASE_INVOICE_TYPE_OPTIONS,
  canEditPurchaseInvoice,
  faceInvoiceNumberForEdit,
  formatPurchaseInvoiceTypeZh,
} from '../../../utils/purchaseInvoiceUi';
import {
  INVOICE_TYPE_OPTIONS as SALES_INVOICE_TYPE_OPTIONS,
  canEditSalesInvoice,
  displaySalesInvoiceListCode,
  formatSalesInvoiceTypeZh,
} from '../../../utils/salesInvoiceUi';

export type InvoiceFaceEditKind = 'purchase' | 'sales';

export type PurchaseInvoiceFaceEditRecord = {
  id: number;
  invoice_code?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  invoice_type?: string | null;
  status?: string | null;
  review_status?: string | null;
  tax_rate?: number | string | null;
  invoice_amount?: number | string | null;
  tax_amount?: number | string | null;
  total_amount?: number | string | null;
  discount_amount?: number | string | null;
  notes?: string | null;
  attachments?: unknown;
};

export type InvoiceFaceEditSubmitPayload = {
  invoice_number?: string;
  invoice_date?: string;
  invoice_type?: string;
  tax_rate?: number;
  invoice_amount?: number;
  total_amount?: number;
  discount_amount?: number;
  notes?: string;
  attachments: ReturnType<typeof normalizeDocumentAttachments>;
};

export type InvoiceFaceEditSubmitMeta = {
  fullEditable: boolean;
};

type Props = {
  kind?: InvoiceFaceEditKind;
  record: PurchaseInvoiceFaceEditRecord | null;
  open: boolean;
  submitting?: boolean;
  onClose: () => void;
  onFinish: (
    payload: InvoiceFaceEditSubmitPayload,
    meta: InvoiceFaceEditSubmitMeta,
  ) => boolean | void | Promise<boolean | void>;
};

function resolveNormalizedInvoiceType(
  kind: InvoiceFaceEditKind,
  raw: string | null | undefined,
): string {
  const formatted =
    kind === 'purchase' ? formatPurchaseInvoiceTypeZh(raw) : formatSalesInvoiceTypeZh(raw);
  if (!formatted || formatted === '—') return '增值税专用发票';
  return formatted;
}

function resolveInitialInclusiveAmount(
  record: PurchaseInvoiceFaceEditRecord,
  taxRatePercent: number,
): number | undefined {
  if (record.total_amount !== null && record.total_amount !== undefined && record.total_amount !== '') {
    const total = Number(record.total_amount);
    if (Number.isFinite(total) && total !== 0) {
      return quantizeMoney(total);
    }
  }
  if (record.invoice_amount !== null && record.invoice_amount !== undefined && record.invoice_amount !== '') {
    const excl = Number(record.invoice_amount);
    if (Number.isFinite(excl) && excl !== 0) {
      return invoiceInclFromExcl(excl, taxRatePercent);
    }
  }
  return undefined;
}

export const InvoiceFaceEditModal: React.FC<Props> = ({
  kind = 'purchase',
  record,
  open,
  submitting = false,
  onClose,
  onFinish,
}) => {
  const { t } = useTranslation();
  const [form] = Form.useForm();
  const taxRateRef = useRef<number>(13);
  const amountModeRef = useRef<InvoiceAmountInputMode>('tax_inclusive');

  const fullEditable = useMemo(() => {
    if (!record) return false;
    return kind === 'purchase' ? canEditPurchaseInvoice(record) : canEditSalesInvoice(record);
  }, [kind, record]);

  const taxRateWatch = Form.useWatch('tax_rate', form);
  const amountModeWatch = Form.useWatch('amount_input_mode', form) as
    | InvoiceAmountInputMode
    | undefined;
  const invoiceAmountWatch = Form.useWatch('invoice_amount', form);

  useEffect(() => {
    if (!open || !record) return;
    const rate = resolveInvoiceFormTaxRatePercent(record.tax_rate, 13);
    const mode: InvoiceAmountInputMode = 'tax_inclusive';
    taxRateRef.current = rate;
    amountModeRef.current = mode;
    form.setFieldsValue({
      invoice_number: faceInvoiceNumberForEdit(record.invoice_number),
      invoice_date: record.invoice_date ? dayjs(record.invoice_date) : dayjs(),
      invoice_type: resolveNormalizedInvoiceType(kind, record.invoice_type),
      tax_rate: rate,
      amount_input_mode: mode,
      invoice_amount: resolveInitialInclusiveAmount(record, rate),
      discount_amount:
        record.discount_amount !== null && record.discount_amount !== undefined
          ? quantizeMoney(Number(record.discount_amount) || 0)
          : 0,
      notes: String(record.notes ?? ''),
      attachments: mapAttachmentsToUploadList(
        record.attachments as DocumentAttachmentFile[] | null | undefined,
      ),
    });
  }, [open, record, kind, form]);

  const applyRate = (nextRate: number) => {
    const prevRate = taxRateRef.current;
    const mode = (form.getFieldValue('amount_input_mode') || 'tax_inclusive') as InvoiceAmountInputMode;
    const current = Number(form.getFieldValue('invoice_amount')) || 0;
    if (current > 0) {
      form.setFieldValue(
        'invoice_amount',
        recalcEnteredAmountOnTaxRateChange(current, prevRate, nextRate, mode),
      );
    }
    taxRateRef.current = nextRate;
  };

  const applyMode = (nextMode: InvoiceAmountInputMode) => {
    const prevMode = amountModeRef.current;
    const taxRate = resolveInvoiceFormTaxRatePercent(form.getFieldValue('tax_rate'), 0);
    const current = Number(form.getFieldValue('invoice_amount')) || 0;
    if (current !== 0 && prevMode && prevMode !== nextMode) {
      form.setFieldValue(
        'invoice_amount',
        convertInvoiceAmountBetweenModes(current, taxRate, prevMode, nextMode),
      );
    }
    amountModeRef.current = nextMode;
  };

  const counterpartHint = useMemo(() => {
    if (!fullEditable) return undefined;
    const entered = Number(invoiceAmountWatch);
    if (!Number.isFinite(entered) || entered === 0) return undefined;
    const mode = amountModeWatch || 'tax_inclusive';
    const rate = resolveInvoiceFormTaxRatePercent(taxRateWatch, 0);
    const resolved = resolveInvoiceAmountsForSubmit(entered, rate, mode);
    if (mode === 'tax_inclusive') {
      return t('app.kuaicaiwu.purchaseInvoice.form.amountHintExcl', {
        amount: formatAmount(resolved.invoiceAmountExcl),
      });
    }
    return t('app.kuaicaiwu.purchaseInvoice.form.amountHintIncl', {
      amount: formatAmount(resolved.totalIncl),
    });
  }, [fullEditable, invoiceAmountWatch, amountModeWatch, taxRateWatch, t]);

  const modalTitle = useMemo(() => {
    const displayCode =
      record?.invoice_code
        ? kind === 'sales'
          ? displaySalesInvoiceListCode({ id: record.id, invoice_code: record.invoice_code })
          : record.invoice_code
        : '';
    if (fullEditable) {
      if (kind === 'purchase') {
        return displayCode
          ? t('app.kuaicaiwu.purchaseInvoice.editTitleWithCode', { code: displayCode })
          : t('app.kuaicaiwu.purchaseInvoice.editTitle');
      }
      const base = t('app.kuaicaiwu.invoice.editTitle');
      return displayCode ? `${base}（${displayCode}）` : base;
    }
    if (kind === 'purchase') {
      return displayCode
        ? t('app.kuaicaiwu.purchaseInvoice.editNumberTitleWithCode', { code: displayCode })
        : t('app.kuaicaiwu.purchaseInvoice.editNumberTitle');
    }
    return displayCode
      ? t('app.kuaicaiwu.salesInvoice.editNumberTitleWithCode', { code: displayCode })
      : t('app.kuaicaiwu.salesInvoice.editNumberTitle');
  }, [record, kind, fullEditable, t]);

  const invoiceTypeOptions =
    kind === 'purchase' ? PURCHASE_INVOICE_TYPE_OPTIONS : SALES_INVOICE_TYPE_OPTIONS;
  const attachmentCategory =
    kind === 'purchase' ? 'purchase_invoice_attachments' : 'sales_invoice_attachments';

  const handleFinish = async (values: Record<string, unknown>) => {
    if (!record) return false;
    const attachments = normalizeDocumentAttachments(
      values.attachments as DocumentAttachmentFile[] | null | undefined,
    );
    const trimmedNumber = String(values.invoice_number ?? '').trim();

    if (!fullEditable) {
      return await onFinish(
        {
          invoice_number: trimmedNumber,
          attachments,
        },
        { fullEditable: false },
      );
    }

    const rawDate = values.invoice_date;
    const invoiceDateStr = dayjs.isDayjs(rawDate)
      ? rawDate.format('YYYY-MM-DD')
      : formatDateTime(
          (rawDate as string | number | Date | null | undefined) || record.invoice_date || new Date(),
          'YYYY-MM-DD',
        );

    const payload: InvoiceFaceEditSubmitPayload = {
      invoice_date: invoiceDateStr,
      invoice_type: values.invoice_type ? String(values.invoice_type) : undefined,
      notes: String(values.notes ?? '').trim(),
      attachments,
    };

    const hadRealNumber = faceInvoiceNumberForEdit(record.invoice_number) !== '';
    if (trimmedNumber || hadRealNumber) {
      payload.invoice_number = trimmedNumber;
    }

    const entered = Number(values.invoice_amount);
    const amountValid = Number.isFinite(entered) && (kind === 'sales' ? entered !== 0 : entered > 0);
    if (amountValid) {
      const taxRate = resolveInvoiceFormTaxRatePercent(values.tax_rate, 0);
      const mode = (values.amount_input_mode || 'tax_inclusive') as InvoiceAmountInputMode;
      const resolved = resolveInvoiceAmountsForSubmit(entered, taxRate, mode);
      payload.tax_rate = taxRate;
      payload.invoice_amount = resolved.invoiceAmountExcl;
      if (mode === 'tax_inclusive') {
        payload.total_amount = resolved.totalIncl;
      }
    }

    if (
      kind === 'purchase'
      && values.discount_amount !== null
      && values.discount_amount !== undefined
      && values.discount_amount !== ''
      && Number.isFinite(Number(values.discount_amount))
    ) {
      payload.discount_amount = quantizeMoney(Number(values.discount_amount));
    }

    return await onFinish(payload, { fullEditable: true });
  };

  return (
    <ModalForm
      title={modalTitle}
      open={open}
      form={form}
      grid={fullEditable}
      rowProps={fullEditable ? { gutter: [16, 0] } : undefined}
      onOpenChange={(next) => {
        if (submitting) return;
        if (!next) {
          form.resetFields();
          onClose();
        }
      }}
      onFinish={handleFinish}
      width={fullEditable ? 600 : 480}
      modalProps={{ destroyOnHidden: true }}
      submitter={{ submitButtonProps: { loading: submitting } }}
    >
      <ProFormText
        name="invoice_number"
        label={t('app.kuaicaiwu.purchaseInvoice.col.invoiceNumber')}
        colProps={fullEditable ? { span: 12 } : undefined}
        rules={
          fullEditable
            ? undefined
            : [
                {
                  required: true,
                  message: t('app.kuaicaiwu.purchaseInvoice.form.invoiceNumberRequired'),
                },
              ]
        }
        placeholder={t('app.kuaicaiwu.purchaseInvoice.form.invoiceNumberPlaceholder')}
      />
      {fullEditable ? (
        <>
          <ProFormDatePicker
            name="invoice_date"
            label={t('app.kuaicaiwu.common.invoiceDate')}
            tooltip={t('app.kuaicaiwu.common.invoiceDateTip')}
            colProps={{ span: 12 }}
            rules={[
              {
                required: true,
                message: t('app.kuaicaiwu.purchaseInvoice.form.invoiceDateRequired'),
              },
            ]}
            fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
          />
          <ProFormSelect
            name="invoice_type"
            label={t('app.kuaicaiwu.purchaseInvoice.col.invoiceType')}
            colProps={{ span: 12 }}
            options={invoiceTypeOptions}
            rules={[{ required: true }]}
            fieldProps={{
              onChange: (next: string) => {
                if (next === '增值税普通发票' && Number(form.getFieldValue('tax_rate') ?? NaN) !== 0) {
                  form.setFieldValue('tax_rate', 0);
                  applyRate(0);
                }
              },
            }}
          />
          <ProFormField
            name="tax_rate"
            label={t('app.kuaicaiwu.purchaseInvoice.col.taxRate')}
            colProps={{ span: 12 }}
            rules={[
              {
                required: true,
                message: t('app.kuaicaiwu.purchaseInvoice.form.taxRateRequired'),
              },
            ]}
            renderFormItem={(_, { value, onChange }) => (
              <TaxRatePercentInput
                value={value}
                onChange={(next) => {
                  const nextRate = resolveInvoiceFormTaxRatePercent(next, 0);
                  applyRate(nextRate);
                  onChange?.(nextRate);
                }}
              />
            )}
          />
          <ProFormField
            name="amount_input_mode"
            label={t('app.kuaicaiwu.purchaseInvoice.form.amountInputMode')}
            colProps={{ span: 12 }}
            renderFormItem={(_, { value, onChange }) => (
              <ThemedSegmented
                className="form-field-segmented"
                style={{ width: 'fit-content', maxWidth: '100%' }}
                value={value || 'tax_inclusive'}
                options={[
                  {
                    label: t('app.kuaicaiwu.purchaseInvoice.form.amountModeExcl'),
                    value: 'tax_exclusive',
                  },
                  {
                    label: t('app.kuaicaiwu.purchaseInvoice.form.amountModeIncl'),
                    value: 'tax_inclusive',
                  },
                ]}
                onChange={(next) => {
                  const nextMode = next as InvoiceAmountInputMode;
                  applyMode(nextMode);
                  onChange?.(nextMode);
                }}
              />
            )}
          />
          <ProFormDigit
            name="invoice_amount"
            label={
              (amountModeWatch || 'tax_inclusive') === 'tax_exclusive'
                ? t('app.kuaicaiwu.purchaseInvoice.form.amountModeExcl')
                : t('app.kuaicaiwu.purchaseInvoice.form.amountModeIncl')
            }
            colProps={{ span: 12 }}
            min={kind === 'purchase' ? 0 : undefined}
            extra={counterpartHint}
            rules={[
              {
                required: true,
                message: t('app.kuaicaiwu.purchaseInvoice.form.amountFullRequired'),
              },
              {
                validator: async (_, val) => {
                  const n = Number(val);
                  if (!Number.isFinite(n)) return;
                  if (kind === 'purchase' && n <= 0) {
                    throw new Error(t('app.kuaicaiwu.purchaseInvoice.amountRequired'));
                  }
                  if (kind === 'sales' && n === 0) {
                    throw new Error(t('app.kuaicaiwu.purchaseInvoice.form.amountFullRequired'));
                  }
                },
              },
            ]}
            fieldProps={{ precision: 2, style: { width: '100%' } }}
          />
          {kind === 'purchase' ? (
            <ProFormDigit
              name="discount_amount"
              label={t('app.kuaicaiwu.purchaseInvoice.form.discountAmount')}
              tooltip={t('app.kuaicaiwu.purchaseInvoice.form.discountAmountTip')}
              colProps={{ span: 12 }}
              fieldProps={{
                precision: 2,
                style: { width: '100%' },
                min: Number.NEGATIVE_INFINITY,
              }}
            />
          ) : null}
          <ProFormTextArea
            name="notes"
            label={t('common.remark')}
            colProps={{ span: 24 }}
            fieldProps={{ rows: 2 }}
          />
        </>
      ) : null}
      <DocumentAttachmentsField category={attachmentCategory} />
    </ModalForm>
  );
};

export const PurchaseInvoiceFaceEditModal = InvoiceFaceEditModal;
export default InvoiceFaceEditModal;
