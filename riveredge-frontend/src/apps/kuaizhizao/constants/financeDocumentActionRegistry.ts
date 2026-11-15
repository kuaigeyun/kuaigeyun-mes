export type KuaicaiwuDocumentActionKey =
  | 'sales_invoice.pull_from_sales_order'
  | 'sales_invoice.pull_from_sales_delivery'
  | 'sales_invoice.pull_from_receivable'
  | 'sales_invoice.pull_from_partner_statement'
  | 'receivable.pull_from_sales_order'
  | 'receivable.pull_from_sales_delivery'
  | 'payable.pull_from_purchase_order'
  | 'payable.pull_from_purchase_receipt'
  | 'receipt.pull_from_receivable'
  | 'purchase_invoice.pull_from_purchase_order'
  | 'purchase_invoice.pull_from_purchase_receipt'
  | 'purchase_invoice.pull_from_payable'
  | 'purchase_invoice.pull_from_partner_statement'
  | 'payment.pull_from_payable'
  | 'payment.pull_from_payment_application'
  | 'other_expense.pull_from_application'
  | 'receipt_refund.pull_from_receipt'
  | 'payment_refund.pull_from_payment';

export interface KuaicaiwuDocumentActionDefinition {
  key: KuaicaiwuDocumentActionKey;
  module: 'kuaicaiwu';
  kind: 'pull_create';
  label: string;
  sourceLabel: string;
  targetLabel: string;
}

export const KUAICAIWU_DOCUMENT_ACTION_REGISTRY: Record<KuaicaiwuDocumentActionKey, KuaicaiwuDocumentActionDefinition> = {
  'sales_invoice.pull_from_sales_order': {
    key: 'sales_invoice.pull_from_sales_order',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从销售订单创建销售发票',
    sourceLabel: '销售订单',
    targetLabel: '销售发票',
  },
  'sales_invoice.pull_from_sales_delivery': {
    key: 'sales_invoice.pull_from_sales_delivery',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从销售出库创建销售发票',
    sourceLabel: '销售出库',
    targetLabel: '销售发票',
  },
  'sales_invoice.pull_from_receivable': {
    key: 'sales_invoice.pull_from_receivable',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从应收单创建销售发票',
    sourceLabel: '应收单',
    targetLabel: '销售发票',
  },
  'sales_invoice.pull_from_partner_statement': {
    key: 'sales_invoice.pull_from_partner_statement',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从往来对账单创建销售发票',
    sourceLabel: '往来对账单',
    targetLabel: '销售发票',
  },
  'receivable.pull_from_sales_order': {
    key: 'receivable.pull_from_sales_order',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从销售订单创建应收单',
    sourceLabel: '销售订单',
    targetLabel: '应收单',
  },
  'receivable.pull_from_sales_delivery': {
    key: 'receivable.pull_from_sales_delivery',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从销售出库创建应收单',
    sourceLabel: '销售出库',
    targetLabel: '应收单',
  },
  'payable.pull_from_purchase_order': {
    key: 'payable.pull_from_purchase_order',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从采购订单创建应付单',
    sourceLabel: '采购订单',
    targetLabel: '应付单',
  },
  'payable.pull_from_purchase_receipt': {
    key: 'payable.pull_from_purchase_receipt',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从采购入库创建应付单',
    sourceLabel: '采购入库',
    targetLabel: '应付单',
  },
  'receipt.pull_from_receivable': {
    key: 'receipt.pull_from_receivable',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从应收单创建收款单',
    sourceLabel: '应收单',
    targetLabel: '收款单',
  },
  'purchase_invoice.pull_from_purchase_order': {
    key: 'purchase_invoice.pull_from_purchase_order',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从采购订单创建采购发票',
    sourceLabel: '采购订单',
    targetLabel: '采购发票',
  },
  'purchase_invoice.pull_from_purchase_receipt': {
    key: 'purchase_invoice.pull_from_purchase_receipt',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从采购入库创建采购发票',
    sourceLabel: '采购入库',
    targetLabel: '采购发票',
  },
  'purchase_invoice.pull_from_payable': {
    key: 'purchase_invoice.pull_from_payable',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从应付单创建采购发票',
    sourceLabel: '应付单',
    targetLabel: '采购发票',
  },
  'purchase_invoice.pull_from_partner_statement': {
    key: 'purchase_invoice.pull_from_partner_statement',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从往来对账单创建采购发票',
    sourceLabel: '往来对账单',
    targetLabel: '采购发票',
  },
  'payment.pull_from_payable': {
    key: 'payment.pull_from_payable',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从应付单创建付款单',
    sourceLabel: '应付单',
    targetLabel: '付款单',
  },
  'payment.pull_from_payment_application': {
    key: 'payment.pull_from_payment_application',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从付款申请单创建付款单',
    sourceLabel: '付款申请单',
    targetLabel: '付款单',
  },
  'payment.pull_from_purchase_order': {
    key: 'payment.pull_from_purchase_order',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从采购订单选择预付款',
    sourceLabel: '采购订单',
    targetLabel: '预付付款单',
  },
  'other_expense.pull_from_application': {
    key: 'other_expense.pull_from_application',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从其他费用支出申请创建支出单',
    sourceLabel: '其他费用支出申请',
    targetLabel: '其他费用支出',
  },
  'receipt_refund.pull_from_receipt': {
    key: 'receipt_refund.pull_from_receipt',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从收款单创建退款',
    sourceLabel: '收款单',
    targetLabel: '收款退款',
  },
  'payment_refund.pull_from_payment': {
    key: 'payment_refund.pull_from_payment',
    module: 'kuaicaiwu',
    kind: 'pull_create',
    label: '从付款单创建退款',
    sourceLabel: '付款单',
    targetLabel: '付款退款',
  },
};

/**
 * 其他费用支出申请入口下线开关。
 * false：PC 侧栏 / 手机工作台已从 manifest 去掉；支出页也不再暴露「从申请取单」。
 * 恢复入口时：改回 true，并在 kuaizhizao/manifest.json 加回导航与 mobile_workbench 项。
 */
export const OTHER_EXPENSE_APPLICATION_UI_ENTRIES_ENABLED = false;

export const getKuaicaiwuDocumentAction = (key: KuaicaiwuDocumentActionKey): KuaicaiwuDocumentActionDefinition =>
  KUAICAIWU_DOCUMENT_ACTION_REGISTRY[key];

export type KuaicaiwuPullCreateMenuItemSpec = {
  actionKey: KuaicaiwuDocumentActionKey;
  onClick: () => void;
  key?: string;
};

export const buildKuaicaiwuPullCreateMenuItems = (specs: KuaicaiwuPullCreateMenuItemSpec[]) =>
  specs.map((spec) => ({
    key: spec.key ?? spec.actionKey,
    label: getKuaicaiwuDocumentAction(spec.actionKey).label,
    onClick: spec.onClick,
  }));
