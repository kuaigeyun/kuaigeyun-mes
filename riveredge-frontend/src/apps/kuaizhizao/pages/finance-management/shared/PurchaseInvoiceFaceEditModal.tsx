/**
 * 采购发票编辑弹窗（汇总 + 明细发票列表共用）。
 *
 * - 未审核（含反审核后）：可编辑发票号码、日期、税率、金额录入模式、金额、优惠金额、附件；
 *   提交后由页面组装 PUT 载荷，后端按税率重算税额/不含税金额。
 * - 已审核/已开票：仅可补全发票号码与附件（与后端 PUT 门禁一致）。
 * - 已作废/已红冲：列表入口隐藏，不打开本弹窗。
 */
import React, { useMemo, useRef } from 'react';
import { Form } from 'antd';
import {
  ModalForm,
  ProFormDatePicker,
  ProFormDependency,
  ProFormDigit,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { TaxRatePercentInput } from '../../../components/document-detail-table/documentDetailTable';
import { ThemedSegmented } from '../../../../components/themed-segmented';
import {
  convertInvoiceAmountBetweenModes,
  recalcEnteredAmountOnTaxRateChange,
  resolveInvoiceAmountsForSubmit,
  type InvoiceAmountInputMode,
} from '../../../utils/invoiceAmountInput';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, type DocumentAttachmentFile } from '../../../utils/documentAttachments';

const TAX_RATE_OPTIONS = [
  { label: '13%', value: 13 },
  { label: '9%', value: 9 },
  { label: '6%', value: 6 },
  { label: '3%', value: 3 },
  { label: '1%', value: 1 },
  { label: '0%', value: 0 },
];

const AUDITED_STATUSES = new Set(['已审核', '已开票']);
const FACE_LOCKED_STATUSES = new Set(['已作废', '已红冲']);

export type PurchaseInvoiceFaceEditRecord = {
  id: number;
  invoice_code?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  status?: string | null;
  tax_rate?: number | string | null;
  invoice_amount?: number | string | null;
  discount_amount?: number | string | null;
  attachments?: unknown;
};

export type PurchaseInvoiceFaceEditValues = {
  invoice_number: string;
  invoice_date: string;
  tax_rate: number;
  amount_input_mode: InvoiceAmountInputMode;
  invoice_amount: number;
  total_amount: number;
  discount_amount: number;
  attachments: unknown[];
};

type Props = {
  record: PurchaseInvoiceFaceEditRecord | null;
  open: boolean;
  submitting?: boolean;
  onClose: () => void;
  onFinish: (values: PurchaseInvoiceFaceEditValues) => void | Promise<void>;
};

function resolveRate(v: unknown, fallback = 13): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export const PurchaseInvoiceFaceEditModal: React.FC<Props> = ({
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

  const status = String(record?.status ?? '').trim();
  const audited = AUDITED_STATUSES.has(status);
  const faceOnly = !record || audited || FACE_LOCKED_STATUSES.has(status);
  const fullEditable = !faceOnly;

  const taxRateWatch = Form.useWatch('tax_rate', form);
  const amountModeWatch = Form.useWatch('amount_input_mode', form);

  const initialValues = useMemo(() => {
    if (!record) return {};
    return {
      invoice_number: String(record.invoice_number ?? '').trim(),
      invoice_date: record.invoice_date ? dayjs(record.invoice_date) : dayjs(),
      tax_rate: resolveRate(record.tax_rate),
      amount_input_mode: 'tax_inclusive' as InvoiceAmountInputMode,
      invoice_amount: Number(record.invoice_amount ?? 0) || undefined,
      discount_amount: Number(record.discount_amount ?? 0) || 0,
      attachments: mapAttachmentsToUploadList(record.attachments as DocumentAttachmentFile[] | null | undefined),
    };
  }, [record]);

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
    const taxRate = Number(form.getFieldValue('tax_rate')) || 0;
    const current = Number(form.getFieldValue('invoice_amount')) || 0;
    if (current > 0 && prevMode && prevMode !== nextMode) {
      form.setFieldValue(
        'invoice_amount',
        convertInvoiceAmountBetweenModes(current, taxRate, prevMode, nextMode),
      );
    }
    amountModeRef.current = nextMode;
  };

  return (
    <ModalForm
      title={
        record?.invoice_code
          ? t('app.kuaicaiwu.purchaseInvoice.editTitleWithCode', { code: record.invoice_code })
          : t('app.kuaicaiwu.purchaseInvoice.editTitle')
      }
      open={open}
      form={form}
      onOpenChange={(next) => {
        if (submitting) return;
        onClose();
        if (!next) form.resetFields();
      }}
      onFinish={async (values) => { await onFinish(values as PurchaseInvoiceFaceEditValues); }}
      width={520}
      modalProps={{ destroyOnHidden: true }}
      submitter={{ submitButtonProps: { loading: submitting } }}
      initialValues={initialValues}
    >
      <ProFormText
        name="invoice_number"
        label={t('app.kuaicaiwu.purchaseInvoice.col.invoiceNumber')}
        rules={[
          { required: true, message: t('app.kuaicaiwu.purchaseInvoice.form.invoiceNumberRequired') },
        ]}
        placeholder={t('app.kuaicaiwu.purchaseInvoice.form.invoiceNumberPlaceholder')}
      />
      <ProFormDatePicker
        name="invoice_date"
        label={t('app.kuaicaiwu.common.invoiceDate')}
        tooltip={t('app.kuaicaiwu.common.invoiceDateTip')}
        rules={[{ required: true, message: t('app.kuaicaiwu.common.invoiceDateRequired') }]}
        fieldProps={{ style: { width: '100%' }, format: 'YYYY-MM-DD' }}
      />
      {fullEditable ? (
        <>
          <ProFormSelect
            name="tax_rate"
            label={t('app.kuaicaiwu.purchaseInvoice.col.taxRate')}
            options={TAX_RATE_OPTIONS}
            rules={[{ required: true, message: t('app.kuaicaiwu.purchaseInvoice.form.taxRateRequired') }]}
            fieldProps={{
              onChange: (next: number | undefined) => applyRate(Number(next ?? 0)),
            }}
          />
          <ProFormDependency name={['amount_input_mode']}>
            {({ amount_input_mode }) => (
              <ProFormDigit
                name="invoice_amount"
                label={
                  amount_input_mode === 'tax_exclusive'
                    ? t('app.kuaicaiwu.purchaseInvoice.form.invoiceAmountExcl')
                    : t('app.kuaicaiwu.purchaseInvoice.form.invoiceAmountIncl')
                }
                rules={[{ required: true, message: t('app.kuaicaiwu.purchaseInvoice.form.amountFullRequired') }]}
                fieldProps={{ precision: 2, style: { width: '100%' } }}
              />
            )}
          </ProFormDependency>
          <ProFormDigit
            name="discount_amount"
            label={t('app.kuaicaiwu.purchaseInvoice.col.discountAmount')}
            fieldProps={{ precision: 2, style: { width: '100%' } }}
          />
        </>
      ) : null}
      <DocumentAttachmentsField category="purchase_invoice_attachments" />
    </ModalForm>
  );
};

export default PurchaseInvoiceFaceEditModal;
