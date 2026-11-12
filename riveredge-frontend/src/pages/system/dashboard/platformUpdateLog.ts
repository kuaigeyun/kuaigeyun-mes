/**
 * 平台更新日志（工作台版本卡展示）
 *
 * 通用条目写入 `PLATFORM_UPDATE_LOG_GENERAL` 头部；定制应用专属写入
 * `platformUpdateLogDedicated.ts` 的 `PLATFORM_UPDATE_LOG_DEDICATED` 头部。
 * 均须同步 zh-CN `pages.dashboard.updateLog.entries.{id}.*`（见 i18n-zh-cn-only）。
 *
 * 不计入：定制应用 HaoliGO（好力 GO）；DocToolkit / `.gen/docgen` 造数工具相关变动。
 */

import type { TFunction } from 'i18next';
import type { Application } from '../../../services/application';
import { PLATFORM_UPDATE_LOG_DEDICATED } from './platformUpdateLogDedicated';

export type PlatformUpdateType = 'major' | 'feature' | 'improvement' | 'fix' | 'security';

export type PlatformUpdateScope = 'general' | 'dedicated';

export interface PlatformUpdateLogEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  type: PlatformUpdateType;
  titleKey: string;
  descriptionKey?: string;
  /** 默认 general */
  scope?: PlatformUpdateScope;
  /** scope=dedicated 时必填；manifest 应用 code，不对用户展示 */
  dedicatedAppCode?: string;
}

/** 更新类型展示顺序（Modal 分组） */
export const PLATFORM_UPDATE_TYPE_ORDER: PlatformUpdateType[] = [
  'major',
  'feature',
  'improvement',
  'fix',
  'security',
];

/**
 * 通用更新记录（新记录插在数组头部）
 * titleKey / descriptionKey 对应 pages.dashboard.updateLog.entries.{id}.*
 */
export const PLATFORM_UPDATE_LOG_GENERAL: PlatformUpdateLogEntry[] = [
  {
    id: 'sales-delivery-batch-col-tenant-gate-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-batch-col-tenant-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-batch-col-tenant-gate-r01.description',
  },
  {
    id: 'purchase-receipt-red-voucher-cell-wrap-v8',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-cell-wrap-v8.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-cell-wrap-v8.description',
  },
  {
    id: 'po-pull-sales-order-import-fix-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-pull-sales-order-import-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-pull-sales-order-import-fix-r01.description',
  },
  {
    id: 'sync-push-hub-auto-push-pause-r01',
    date: '2026-11-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sync-push-hub-auto-push-pause-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-push-hub-auto-push-pause-r01.description',
  },
  {
    id: 'quotation-line-amount-qty-resync-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-line-amount-qty-resync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-line-amount-qty-resync-r01.description',
  },
  {
    id: 'kingdee-push-billno-org-prefix-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-push-billno-org-prefix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-push-billno-org-prefix-r01.description',
  },
  {
    id: 'kingdee-push-billno-org-prefix-all-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-push-billno-org-prefix-all-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-push-billno-org-prefix-all-r01.description',
  },
  {
    id: 'kingdee-push-billno-org-prefix-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-push-billno-org-prefix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-push-billno-org-prefix-r01.description',
  },
  {
    id: 'kingdee-otherout-billno-org-prefix-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-otherout-billno-org-prefix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-otherout-billno-org-prefix-r01.description',
  },
  {
    id: 'kingdee-purin-trdbillno-org-prefix-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-purin-trdbillno-org-prefix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-purin-trdbillno-org-prefix-r01.description',
  },
  {
    id: 'uni-pull-query-checkbox-key-normalize-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-pull-query-checkbox-key-normalize-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-pull-query-checkbox-key-normalize-r01.description',
  },
  {
    id: 'kingdee-outbound-invtype-gift-fallback-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-outbound-invtype-gift-fallback-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-outbound-invtype-gift-fallback-r01.description',
  },
  {
    id: 'inventory-ledger-other-outbound-withdraw-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-ledger-other-outbound-withdraw-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-ledger-other-outbound-withdraw-r01.description',
  },
  {
    id: 'outbound-confirm-location-scoped-deduct-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-confirm-location-scoped-deduct-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-confirm-location-scoped-deduct-r01.description',
  },
  {
    id: 'kingdee-avb-precheck-composite-location-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-avb-precheck-composite-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-avb-precheck-composite-location-r01.description',
  },
  {
    id: 'sales-delivery-edit-serial-picker-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-serial-picker-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-edit-serial-picker-r01.description',
  },
  {
    id: 'other-outbound-edit-keep-line-id-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-edit-keep-line-id-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-edit-keep-line-id-r01.description',
  },
  {
    id: 'warelocareference-no-material-fill-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warelocareference-no-material-fill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warelocareference-no-material-fill-r01.description',
  },
  {
    id: 'inventory-sync-location-invtype-sum-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-sync-location-invtype-sum-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-sync-location-invtype-sum-r01.description',
  },
  {
    id: 'other-outbound-list-tdz-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-list-tdz-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-outbound-list-tdz-r01.description',
  },
  {
    id: 'kingdee-im-warehouse-edit-batch-update-r01',
    date: '2026-11-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-im-warehouse-edit-batch-update-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-im-warehouse-edit-batch-update-r01.description',
  },
  {
    id: 'other-outbound-kingdee-batch-update-r01',
    date: '2026-11-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-kingdee-batch-update-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-kingdee-batch-update-r01.description',
  },
  {
    id: 'other-outbound-full-edit-modal-r01',
    date: '2026-11-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-full-edit-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-full-edit-modal-r01.description',
  },
  {
    id: 'inventory-sync-bulk-sql-params-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-sync-bulk-sql-params-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-sync-bulk-sql-params-r01.description',
  },
  {
    id: 'kingdee-consistency-orchestrate-r01',
    date: '2026-11-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-consistency-orchestrate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-consistency-orchestrate-r01.description',
  },
  {
    id: 'kingdee-avb-location-align-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-avb-location-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-avb-location-align-r01.description',
  },
  {
    id: 'partner-settlement-pay-on-invoice-r01',
    date: '2026-11-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-settlement-pay-on-invoice-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-settlement-pay-on-invoice-r01.description',
  },
  {
    id: 'approval-wecom-dynamic-card-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-wecom-dynamic-card-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-wecom-dynamic-card-r01.description',
  },
  {
    id: 'purchase-order-pull-requisition-approved-only-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-order-pull-requisition-approved-only-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-pull-requisition-approved-only-r01.description',
  },
  {
    id: 'mobile-purchase-requisition-submit-review-r01',
    date: '2026-11-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-purchase-requisition-submit-review-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-purchase-requisition-submit-review-r01.description',
  },
  {
    id: 'warehouse-kingdee-outbound-avb-precheck-r01',
    date: '2026-11-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-kingdee-outbound-avb-precheck-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-kingdee-outbound-avb-precheck-r01.description',
  },
  {
    id: 'warehouse-kingdee-confirm-push-rollback-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-kingdee-confirm-push-rollback-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-kingdee-confirm-push-rollback-r01.description',
  },
  {
    id: 'po-print-totals-no-excl-amount-r01',
    date: '2026-11-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.po-print-totals-no-excl-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-print-totals-no-excl-amount-r01.description',
  },
  {
    id: 'po-print-no-header-buyer-font-r01',
    date: '2026-11-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.po-print-no-header-buyer-font-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-print-no-header-buyer-font-r01.description',
  },
  {
    id: 'po-print-qty-incl-unit-amount-r01',
    date: '2026-11-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.po-print-qty-incl-unit-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-print-qty-incl-unit-amount-r01.description',
  },
  {
    id: 'print-sign-purchaser-auditor-r01',
    date: '2026-11-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-sign-purchaser-auditor-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-sign-purchaser-auditor-r01.description',
  },
  {
    id: 'print-pdf-chromium-cli-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-pdf-chromium-cli-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-pdf-chromium-cli-r01.description',
  },
  {
    id: 'defect-rework-qty-from-inspection-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.defect-rework-qty-from-inspection-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.defect-rework-qty-from-inspection-r01.description',
  },
  {
    id: 'inspection-criteria-supplement-display-r02',
    date: '2026-11-11',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.inspection-criteria-supplement-display-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-criteria-supplement-display-r02.description',
  },
  {
    id: 'inspection-criteria-supplement-display-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.inspection-criteria-supplement-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-criteria-supplement-display-r01.description',
  },
  {
    id: 'quality-exception-responsible-person-id-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-exception-responsible-person-id-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-exception-responsible-person-id-r01.description',
  },
  {
    id: 'batch-query-location-fields-outbound-stock-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.batch-query-location-fields-outbound-stock-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.batch-query-location-fields-outbound-stock-r01.description',
  },
  {
    id: 'outbound-same-batch-multi-location-deduct-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.outbound-same-batch-multi-location-deduct-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-same-batch-multi-location-deduct-r01.description',
  },
  {
    id: 'purchase-order-price-settlement-staticmethod-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-order-price-settlement-staticmethod-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-price-settlement-staticmethod-r01.description',
  },
  {
    id: 'web-array-tosorted-polyfill-r02',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.web-array-tosorted-polyfill-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.web-array-tosorted-polyfill-r02.description',
  },
  {
    id: 'web-array-tosorted-polyfill-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.web-array-tosorted-polyfill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.web-array-tosorted-polyfill-r01.description',
  },
  {
    id: 'purchase-invoice-pull-next-step-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-next-step-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-pull-next-step-r01.description',
  },
  {
    id: 'warehouse-kingdee-strong-sync-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-kingdee-strong-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-kingdee-strong-sync-r01.description',
  },
  {
    id: 'purchase-receipt-kingdee-dual-unit-amount-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-dual-unit-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-dual-unit-amount-r01.description',
  },
  {
    id: 'rework-order-code-fr-line-year-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.rework-order-code-fr-line-year-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-order-code-fr-line-year-r01.description',
  },
  {
    id: 'purchase-pull-open-line-remaining-r01',
    date: '2026-11-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-pull-open-line-remaining-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-pull-open-line-remaining-r01.description',
  },
  {
    id: 'purchase-order-change-apply-pricing-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-change-apply-pricing-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-change-apply-pricing-r01.description',
  },
  {
    id: 'purchase-order-change-unapply-r01',
    date: '2026-11-11',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-change-unapply-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-change-unapply-r01.description',
  },
  {
    id: 'purchase-order-non-gift-price-required-r01',
    date: '2026-11-11',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-order-non-gift-price-required-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-non-gift-price-required-r01.description',
  },
  {
    id: 'uni-audit-entity-business-type-resolve-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-audit-entity-business-type-resolve-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-audit-entity-business-type-resolve-r01.description',
  },
  {
    id: 'custom-field-associated-grid-col-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-field-associated-grid-col-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-grid-col-r01.description',
  },
  {
    id: 'custom-field-associated-readonly-input-r01',
    date: '2026-11-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.custom-field-associated-readonly-input-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-readonly-input-r01.description',
  },
  {
    id: 'infra-operation-chart-label-g2-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.infra-operation-chart-label-g2-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.infra-operation-chart-label-g2-r01.description',
  },
  {
    id: 'unitable-toolbar-reload-feedback-r01',
    date: '2026-11-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-toolbar-reload-feedback-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitable-toolbar-reload-feedback-r01.description',
  },
  {
    id: 'purchase-order-list-detail-api-perf-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-list-detail-api-perf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-list-detail-api-perf-r01.description',
  },
  {
    id: 'kuaioa-annual-stats-table-height-r01',
    date: '2026-11-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-annual-stats-table-height-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-annual-stats-table-height-r01.description',
  },
  {
    id: 'kuaioa-annual-stats-subtotal-source-r01',
    date: '2026-11-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-annual-stats-subtotal-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-annual-stats-subtotal-source-r01.description',
  },
  {
    id: 'kuaioa-annual-stats-batch-delete-r01',
    date: '2026-11-11',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-annual-stats-batch-delete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-annual-stats-batch-delete-r01.description',
  },
  {
    id: 'kuaioa-annual-stats-import-wage-no-stack-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-annual-stats-import-wage-no-stack-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-annual-stats-import-wage-no-stack-r01.description',
  },
  {
    id: 'kuaioa-annual-stats-unit-filter-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-annual-stats-unit-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-annual-stats-unit-filter-r01.description',
  },
  {
    id: 'kuaioa-leave-register-attendance-prune-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-register-attendance-prune-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-register-attendance-prune-r01.description',
  },
  {
    id: 'purchase-requisition-convert-progress-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-convert-progress-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-convert-progress-r01.description',
  },
  {
    id: 'purchase-requisition-code-and-price-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-code-and-price-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-code-and-price-r01.description',
  },
  {
    id: 'purchase-requisition-line-quantity-number-r01',
    date: '2026-11-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-line-quantity-number-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-line-quantity-number-r01.description',
  },
  {
    id: 'purchase-service-receipt-confirm-without-warehouse-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-service-receipt-confirm-without-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-service-receipt-confirm-without-warehouse-r01.description',
  },
  {
    id: 'purchase-service-receipt-warehouse-optional-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-service-receipt-warehouse-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-service-receipt-warehouse-optional-r01.description',
  },
  {
    id: 'material-aux-batch-schedule-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-aux-batch-schedule-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-aux-batch-schedule-r01.description',
  },
  {
    id: 'requisition-push-inclusive-price-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.requisition-push-inclusive-price-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.requisition-push-inclusive-price-r01.description',
  },
  {
    id: 'pending-my-approval-task-filter-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.pending-my-approval-task-filter-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.pending-my-approval-task-filter-r01.description',
  },
  {
    id: 'kingdee-submit-already-submitted-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-submit-already-submitted-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-submit-already-submitted-r01.description',
  },
  {
    id: 'purchase-service-material-filter-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-service-material-filter-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-service-material-filter-r01.description',
  },
  {
    id: 'warehouse-kingdee-alignment-gate-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-kingdee-alignment-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-kingdee-alignment-gate-r01.description',
  },
  {
    id: 'purchase-service-empty-category-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-service-empty-category-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-service-empty-category-r01.description',
  },
  {
    id: 'material-unit-quick-create-zindex-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-unit-quick-create-zindex-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-unit-quick-create-zindex-r01.description',
  },
  {
    id: 'purchase-service-type-r01',
    date: '2026-11-10',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-service-type-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-service-type-r01.description',
  },
  {
    id: 'approval-branch-target-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-branch-target-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.approval-branch-target-r01.description',
  },
  {
    id: 'kingdee-im-unsubmit-path-case-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-im-unsubmit-path-case-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-im-unsubmit-path-case-r01.description',
  },
  {
    id: 'purchase-audit-queue-filter-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-audit-queue-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-audit-queue-filter-r01.description',
  },
  {
    id: 'purchase-receipt-line-summary-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-line-summary-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-line-summary-r01.description',
  },
  {
    id: 'quotation-print-valid-until-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-print-valid-until-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-print-valid-until-r01.description',
  },
  {
    id: 'purchase-order-print-tax-inclusive-amount-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-print-tax-inclusive-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-print-tax-inclusive-amount-r01.description',
  },
  {
    id: 'purchase-requisition-print-line-no-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-print-line-no-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-print-line-no-r01.description',
  },
  {
    id: 'purchase-receipt-kingdee-tax-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-tax-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-tax-r01.description',
  },
  {
    id: 'sales-delivery-tax-align-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-tax-align-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-tax-align-r01.description',
  },
  {
    id: 'finished-goods-serial-submit-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finished-goods-serial-submit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-serial-submit-r01.description',
  },
  {
    id: 'outbound-confirm-auto-batch-fifo-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-confirm-auto-batch-fifo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-confirm-auto-batch-fifo-r01.description',
  },
  {
    id: 'print-pdf-target-crashed-r06',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-pdf-target-crashed-r06.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-pdf-target-crashed-r06.description',
  },
  {
    id: 'push-qty-default-without-over-issue-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.push-qty-default-without-over-issue-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.push-qty-default-without-over-issue-r01.description',
  },
  {
    id: 'sales-delivery-push-draft-or-submit-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-push-draft-or-submit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-push-draft-or-submit-r01.description',
  },
  {
    id: 'wh-single-location-autofill-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.wh-single-location-autofill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wh-single-location-autofill-r01.description',
  },
  {
    id: 'wo-batch-push-picking-skip-warehouse-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.wo-batch-push-picking-skip-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wo-batch-push-picking-skip-warehouse-r01.description',
  },
  {
    id: 'po-push-receipt-notice-qty-unit-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.po-push-receipt-notice-qty-unit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-push-receipt-notice-qty-unit-r01.description',
  },
  {
    id: 'mrp-push-pr-honor-draft-mode-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-push-pr-honor-draft-mode-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mrp-push-pr-honor-draft-mode-r01.description',
  },
  {
    id: 'mrp-push-wo-default-individual-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-push-wo-default-individual-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mrp-push-wo-default-individual-r01.description',
  },
  {
    id: 'quotation-push-so-keep-price-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-push-so-keep-price-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-push-so-keep-price-r01.description',
  },
  {
    id: 'maintenance-plan-equipment-optional-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.maintenance-plan-equipment-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.maintenance-plan-equipment-optional-r01.description',
  },
  {
    id: 'custom-field-associated-id-text-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-field-associated-id-text-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-id-text-r01.description',
  },
  {
    id: 'sales-line-qty-keep-spec-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-line-qty-keep-spec-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-line-qty-keep-spec-r01.description',
  },
  {
    id: 'other-outbound-pick-date-r01',
    date: '2026-11-10',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-pick-date-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-outbound-pick-date-r01.description',
  },
  {
    id: 'document-line-tax-single-logic-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-line-tax-single-logic-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-line-tax-single-logic-r01.description',
  },
  {
    id: 'purchase-order-display-unit-price-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-display-unit-price-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-display-unit-price-r01.description',
  },
  {
    id: 'purchase-order-header-rollup-backend-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-header-rollup-backend-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-header-rollup-backend-r01.description',
  },
  {
    id: 'purchase-order-amount-unified-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-amount-unified-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-amount-unified-r01.description',
  },
  {
    id: 'purchase-order-tax-incl-unit-600-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-tax-incl-unit-600-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-tax-incl-unit-600-r01.description',
  },
  {
    id: 'playwright-printtopdf-chromium-crash-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.playwright-printtopdf-chromium-crash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.playwright-printtopdf-chromium-crash-r01.description',
  },
  {
    id: 'purchase-receipt-red-voucher-dynamic-rows-v6',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-dynamic-rows-v6.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-dynamic-rows-v6.description',
  },
  {
    id: 'purchase-receipt-red-voucher-single-page-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-single-page-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-single-page-r01.description',
  },
  {
    id: 'warehouse-doc-amount-no-read-recompute-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-doc-amount-no-read-recompute-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-doc-amount-no-read-recompute-r01.description',
  },
  {
    id: 'purchase-receipt-detail-amount-single-source-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-detail-amount-single-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-detail-amount-single-source-r01.description',
  },
  {
    id: 'mobile-workbench-purchase-requisition-badge-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-workbench-purchase-requisition-badge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-workbench-purchase-requisition-badge-r01.description',
  },
  {
    id: 'purchase-receipt-red-voucher-sample-layout-v4',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-sample-layout-v4.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-sample-layout-v4.description',
  },
  {
    id: 'purchase-receipt-red-voucher-amount-location-r02',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-amount-location-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-amount-location-r02.description',
  },
  {
    id: 'kuaizhizao-red-voucher-title-short-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-red-voucher-title-short-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-red-voucher-title-short-r01.description',
  },
  {
    id: 'purchase-receipt-red-voucher-location-html-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-location-html-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-location-html-r01.description',
  },
  {
    id: 'approval-advance-node-notify-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-advance-node-notify-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-advance-node-notify-r01.description',
  },
  {
    id: 'purchase-receipt-red-voucher-location-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-location-r01.description',
  },
  {
    id: 'mobile-purchase-requisition-submit-review-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-purchase-requisition-submit-review-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-purchase-requisition-submit-review-r01.description',
  },
  {
    id: 'inventory-duplicate-default-batch-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-duplicate-default-batch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-duplicate-default-batch-r01.description',
  },
  {
    id: 'inbound-detail-report-outbound-leak-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-detail-report-outbound-leak-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-detail-report-outbound-leak-r01.description',
  },
  {
    id: 'purchase-order-detail-incl-unit-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-detail-incl-unit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-detail-incl-unit-r01.description',
  },
  {
    id: 'inventory-floating-aux-ledger-r01',
    date: '2026-11-10',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-floating-aux-ledger-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-floating-aux-ledger-r01.description',
  },
  {
    id: 'inventory-floating-aux-unit-label-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-floating-aux-unit-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-floating-aux-unit-label-r01.description',
  },
  {
    id: 'inbound-po-pull-display-perm-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-po-pull-display-perm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-po-pull-display-perm-r01.description',
  },
  {
    id: 'inventory-hide-secondary-unit-cols-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-hide-secondary-unit-cols-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-hide-secondary-unit-cols-r01.description',
  },
  {
    id: 'inventory-single-unit-aux-reconcile-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-single-unit-aux-reconcile-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-single-unit-aux-reconcile-r01.description',
  },
  {
    id: 'sales-doc-header-totals-sync-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-doc-header-totals-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-doc-header-totals-sync-r01.description',
  },
  {
    id: 'purchase-receipt-detail-line-finance-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-detail-line-finance-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-detail-line-finance-r01.description',
  },
  {
    id: 'purchase-tax-header-sync-po-pr-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-tax-header-sync-po-pr-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-tax-header-sync-po-pr-r01.description',
  },
  {
    id: 'mobile-list-chrome-tier-bg-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-list-chrome-tier-bg-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-list-chrome-tier-bg-r01.description',
  },
  {
    id: 'mobile-mp-branded-stack-header-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-mp-branded-stack-header-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-mp-branded-stack-header-r01.description',
  },
  {
    id: 'mobile-mes-rework-list-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-mes-rework-list-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-mes-rework-list-r01.description',
  },
  {
    id: 'mobile-profile-tab-no-header-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-profile-tab-no-header-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-profile-tab-no-header-r01.description',
  },
  {
    id: 'mobile-stack-header-surface-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-stack-header-surface-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-stack-header-surface-r01.description',
  },
  {
    id: 'mobile-approval-tab-header-compact-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-tab-header-compact-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-approval-tab-header-compact-r01.description',
  },
  {
    id: 'sync-run-history-stats-summary-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-run-history-stats-summary-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-run-history-stats-summary-r01.description',
  },
  {
    id: 'sync-inbound-schedule-window-r01',
    date: '2026-11-10',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sync-inbound-schedule-window-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-inbound-schedule-window-r01.description',
  },
  {
    id: 'document-import-export-material-text-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.document-import-export-material-text-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-import-export-material-text-r01.description',
  },
  {
    id: 'sales-order-import-material-resolve-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-order-import-material-resolve-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-import-material-resolve-r01.description',
  },
  {
    id: 'custom-field-associated-display-nonpersist-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-display-nonpersist-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-display-nonpersist-r01.description',
  },
  {
    id: 'custom-field-associated-display-ephemeral-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-display-ephemeral-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-display-ephemeral-r01.description',
  },
  {
    id: 'custom-field-associated-display-text-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-display-text-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-display-text-r01.description',
  },
  {
    id: 'custom-field-associated-config-validate-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-config-validate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-associated-config-validate-r01.description',
  },
  {
    id: 'bom-advanced-search-fields-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.bom-advanced-search-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-advanced-search-fields-r01.description',
  },
  {
    id: 'mobile-pr-dual-unit-units-map-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.mobile-pr-dual-unit-units-map-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-pr-dual-unit-units-map-r01.description',
  },
  {
    id: 'approval-hierarchy-document-owner-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.approval-hierarchy-document-owner-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-hierarchy-document-owner-r01.description',
  },
  {
    id: 'uni-wh-location-whole-stock-r01',
    date: '2026-11-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-wh-location-whole-stock-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-wh-location-whole-stock-r01.description',
  },
  {
    id: 'other-outbound-location-stock-dropdown-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.other-outbound-location-stock-dropdown-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-location-stock-dropdown-r01.description',
  },
  {
    id: 'other-inout-optional-price-no-autofill-r01',
    date: '2026-11-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.other-inout-optional-price-no-autofill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-inout-optional-price-no-autofill-r01.description',
  },
  {
    id: 'document-push-sync-run-log-all-actions-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.document-push-sync-run-log-all-actions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-sync-run-log-all-actions-r01.description',
  },
  {
    id: 'document-push-outbound-bind-confirm-label-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.document-push-outbound-bind-confirm-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-outbound-bind-confirm-label-r01.description',
  },
  {
    id: 'other-outbound-item-no-deleted-at-filter-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.other-outbound-item-no-deleted-at-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-item-no-deleted-at-filter-r01.description',
  },
  {
    id: 'kingdee-sales-delivery-amount-2dp-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-sales-delivery-amount-2dp-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-sales-delivery-amount-2dp-r01.description',
  },
  {
    id: 'kingdee-warehouse-unit-catalog-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-warehouse-unit-catalog-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kingdee-warehouse-unit-catalog-r01.description',
  },
  {
    id: 'wo-fqc-batch-pull-from-work-order-r01',
    date: '2026-11-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.wo-fqc-batch-pull-from-work-order-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.wo-fqc-batch-pull-from-work-order-r01.description',
  },
  {
    id: 'kuaioa-leave-revoke-gate-kwargs-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-revoke-gate-kwargs-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-revoke-gate-kwargs-r01.description',
  },
  {
    id: 'master-data-authguard-remount-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-data-authguard-remount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.master-data-authguard-remount-r01.description',
  },
  {
    id: 'master-data-kuaiplm-tab-close-sider-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-data-kuaiplm-tab-close-sider-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.master-data-kuaiplm-tab-close-sider-r01.description',
  },
  {
    id: 'kuaioa-form-designer-overrides-crash-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-form-designer-overrides-crash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-form-designer-overrides-crash-r01.description',
  },
  {
    id: 'finance-center-redirect-double-tab-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-center-redirect-double-tab-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-center-redirect-double-tab-r01.description',
  },
  {
    id: 'unitab-close-once-and-sider-openkeys-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitab-close-once-and-sider-openkeys-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitab-close-once-and-sider-openkeys-r01.description',
  },
  {
    id: 'unitab-close-query-identity-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitab-close-query-identity-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitab-close-query-identity-r01.description',
  },
  {
    id: 'equipment-board-hero-texture-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-board-hero-texture-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-board-hero-texture-r01.description',
  },
  {
    id: 'process-route-allow-jump-update-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.process-route-allow-jump-update-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-route-allow-jump-update-r01.description',
  },
  {
    id: 'kuaioa-leave-list-perf-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-list-perf-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-list-perf-r01.description',
  },
  {
    id: 'outbound-list-line-spec-hover-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-list-line-spec-hover-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outbound-list-line-spec-hover-r01.description',
  },
  {
    id: 'shipment-notice-notify-without-audit-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.shipment-notice-notify-without-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shipment-notice-notify-without-audit-r01.description',
  },
  {
    id: 'wo-fg-inbound-defaults-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.wo-fg-inbound-defaults-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.wo-fg-inbound-defaults-r01.description',
  },
  {
    id: 'packing-binding-lines-audit-cols-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.packing-binding-lines-audit-cols-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.packing-binding-lines-audit-cols-r01.description',
  },
  {
    id: 'bom-create-decimal-empty-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-create-decimal-empty-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.bom-create-decimal-empty-r01.description',
  },
  {
    id: 'mobile-purchase-requisition-material-search-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-purchase-requisition-material-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-purchase-requisition-material-search-r01.description',
  },
  {
    id: 'sales-delivery-edit-line-id-r02',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-line-id-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-edit-line-id-r02.description',
  },
  {
    id: 'payment-application-supplier-payee-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-supplier-payee-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-supplier-payee-r01.description',
  },
  {
    id: 'work-order-batch-picking-kitting-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-batch-picking-kitting-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-batch-picking-kitting-r01.description',
  },
  {
    id: 'purchase-requisition-push-tax-inclusive-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-push-tax-inclusive-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-push-tax-inclusive-r01.description',
  },
  {
    id: 'sales-delivery-edit-line-id-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-line-id-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-edit-line-id-r01.description',
  },
  {
    id: 'sales-order-push-work-order-preview-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-work-order-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-work-order-preview-r01.description',
  },
  {
    id: 'bom-create-main-material-grid-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-create-main-material-grid-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-create-main-material-grid-r01.description',
  },
  {
    id: 'production-picking-edit-line-id-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-edit-line-id-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-edit-line-id-r01.description',
  },
  {
    id: 'warehouse-hub-audit-status-column-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hub-audit-status-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-hub-audit-status-column-r01.description',
  },
  {
    id: 'sales-delivery-push-auto-submit-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-push-auto-submit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-push-auto-submit-r01.description',
  },
  {
    id: 'outbound-hub-confirm-default-location-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-hub-confirm-default-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-hub-confirm-default-location-r01.description',
  },
  {
    id: 'document-push-bind-slot-label-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-bind-slot-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-bind-slot-label-r01.description',
  },
  {
    id: 'material-batch-set-active-r01',
    date: '2026-11-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-batch-set-active-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-batch-set-active-r01.description',
  },
  {
    id: 'mobile-wecom-approval-detail-entry-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-wecom-approval-detail-entry-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-wecom-approval-detail-entry-r01.description',
  },
  {
    id: 'print-qty-precision-config-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.print-qty-precision-config-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-qty-precision-config-r01.description',
  },
  {
    id: 'low-spec-pool-uvicorn-opt-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.low-spec-pool-uvicorn-opt-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.low-spec-pool-uvicorn-opt-r01.description',
  },
  {
    id: 'sales-delivery-note-print-r01',
    date: '2026-11-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-note-print-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-note-print-r01.description',
  },
  {
    id: 'production-picking-red-voucher-print-r01',
    date: '2026-11-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-red-voucher-print-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-red-voucher-print-r01.description',
  },
  {
    id: 'other-outbound-red-voucher-a5-align-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-red-voucher-a5-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-red-voucher-a5-align-r01.description',
  },
  {
    id: 'other-expense-non-supplier-audit-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-non-supplier-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-non-supplier-audit-r01.description',
  },
  {
    id: 'other-expense-application-copy-selected-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-application-copy-selected-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-application-copy-selected-r01.description',
  },
  {
    id: 'misc-voucher-expense-department-dup-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.misc-voucher-expense-department-dup-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.misc-voucher-expense-department-dup-r01.description',
  },
  {
    id: 'purchase-receipt-red-voucher-print-r01',
    date: '2026-11-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-print-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-red-voucher-print-r01.description',
  },
  {
    id: 'equipment-hud-runtime-load-panel-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-hud-runtime-load-panel-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-hud-runtime-load-panel-r01.description',
  },
  {
    id: 'equipment-fault-trend-line-series-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-fault-trend-line-series-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-fault-trend-line-series-r01.description',
  },
  {
    id: 'equipment-fault-trend-fault-date-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-fault-trend-fault-date-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-fault-trend-fault-date-r01.description',
  },
  {
    id: 'kuaiems-equipment-hud-layout-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiems-equipment-hud-layout-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiems-equipment-hud-layout-r01.description',
  },
  {
    id: 'kuaiems-equipment-hud-board-rich-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiems-equipment-hud-board-rich-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiems-equipment-hud-board-rich-r01.description',
  },
  {
    id: 'other-outbound-red-voucher-print-r01',
    date: '2026-11-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-red-voucher-print-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-red-voucher-print-r01.description',
  },
  {
    id: 'document-push-force-kwarg-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-force-kwarg-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-force-kwarg-r01.description',
  },
  {
    id: 'document-push-multi-api-manual-profile-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-multi-api-manual-profile-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-multi-api-manual-profile-r01.description',
  },
  {
    id: 'kuaiems-equipment-hud-board-r01',
    date: '2026-11-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiems-equipment-hud-board-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiems-equipment-hud-board-r01.description',
  },
  {
    id: 'purchase-receipt-unit-no-builtin-004-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-unit-no-builtin-004-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-unit-no-builtin-004-r01.description',
  },
  {
    id: 'purchase-receipt-draft-delete-gate-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-draft-delete-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-draft-delete-gate-r01.description',
  },
  {
    id: 'purchase-receipt-buyer-operator-resync-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-buyer-operator-resync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-buyer-operator-resync-r01.description',
  },
  {
    id: 'equipment-status-stat-cards-single-row-r01',
    date: '2026-11-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-status-stat-cards-single-row-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-status-stat-cards-single-row-r01.description',
  },
  {
    id: 'measuring-instrument-qr-equipment-card-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instrument-qr-equipment-card-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.measuring-instrument-qr-equipment-card-r01.description',
  },
  {
    id: 'tenant-switch-abort-inflight-502-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-switch-abort-inflight-502-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-switch-abort-inflight-502-r01.description',
  },
  {
    id: 'master-partners-pk-seq-r01',
    date: '2026-11-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-partners-pk-seq-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.master-partners-pk-seq-r01.description',
  },
  {
    id: 'custom-field-source-fk-manual-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.custom-field-source-fk-manual-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.custom-field-source-fk-manual-r01.description',
  },
  {
    id: 'cosmic-material-org-scope-row-filter-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-material-org-scope-row-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-material-org-scope-row-filter-r01.description',
  },
  {
    id: 'production-return-line-warehouse-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-return-line-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-return-line-warehouse-r01.description',
  },
  {
    id: 'sales-delivery-deliverer-pick-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-deliverer-pick-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-deliverer-pick-r01.description',
  },
  {
    id: 'gl-balance-sheet-opening-net-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-balance-sheet-opening-net-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-balance-sheet-opening-net-r01.description',
  },
  {
    id: 'material-batch-manage-sync-restore-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-batch-manage-sync-restore-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-batch-manage-sync-restore-r01.description',
  },
  {
    id: 'cosmic-measureunits-paging-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-measureunits-paging-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-measureunits-paging-r01.description',
  },
  {
    id: 'outbound-hub-cf-exec-config-perm-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-hub-cf-exec-config-perm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-hub-cf-exec-config-perm-r01.description',
  },
  {
    id: 'reset-data-shortage-delay-exceptions-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.reset-data-shortage-delay-exceptions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.reset-data-shortage-delay-exceptions-r01.description',
  },
  {
    id: 'cosmic-im-operate-presets-complete-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-im-operate-presets-complete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-im-operate-presets-complete-r01.description',
  },
  {
    id: 'outbound-hub-submit-rowkey-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-hub-submit-rowkey-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-hub-submit-rowkey-r01.description',
  },
  {
    id: 'audit-branch-not-triggered-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.audit-branch-not-triggered-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-branch-not-triggered-r01.description',
  },
  {
    id: 'audit-exec-history-keep-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-exec-history-keep-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.audit-exec-history-keep-r01.description',
  },
  {
    id: 'audit-toolbar-detail-r01',
    date: '2026-11-08',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.audit-toolbar-detail-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.audit-toolbar-detail-r01.description',
  },
  {
    id: 'approval-designer-publish-flush-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-designer-publish-flush-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-designer-publish-flush-r01.description',
  },
  {
    id: 'approval-edit-fields-optional-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-edit-fields-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-edit-fields-optional-r01.description',
  },
  {
    id: 'approval-edit-during-default-on-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-edit-during-default-on-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-edit-during-default-on-r01.description',
  },
  {
    id: 'purchase-flow-price-dual-unit-carry-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-flow-price-dual-unit-carry-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-flow-price-dual-unit-carry-r01.description',
  },
  {
    id: 'toolbar-audit-modal-component-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.toolbar-audit-modal-component-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.toolbar-audit-modal-component-r01.description',
  },
  {
    id: 'purchase-invoice-order-multi-select-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-order-multi-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-order-multi-select-r01.description',
  },
  {
    id: 'purchase-invoice-receipt-multi-select-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-receipt-multi-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-receipt-multi-select-r01.description',
  },
  {
    id: 'purchase-requisition-partial-convert-remain-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-partial-convert-remain-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-partial-convert-remain-r01.description',
  },
  {
    id: 'purchase-requisition-line-stock-primary-qty-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-line-stock-primary-qty-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-line-stock-primary-qty-r01.description',
  },
  {
    id: 'kuaioa-approval-list-batch-enrich-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-approval-list-batch-enrich-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-approval-list-batch-enrich-r01.description',
  },
  {
    id: 'kuaioa-leave-approval-writeback-repair-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-approval-writeback-repair-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-approval-writeback-repair-r01.description',
  },
  {
    id: 'approval-audit-inline-editable-fields-r01',
    date: '2026-11-08',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.approval-audit-inline-editable-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-audit-inline-editable-fields-r01.description',
  },
  {
    id: 'kuaizhizao-list-delete-norm-sweep-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-list-delete-norm-sweep-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-list-delete-norm-sweep-r01.description',
  },
  {
    id: 'holiday-cn-cdn-fastly-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.holiday-cn-cdn-fastly-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.holiday-cn-cdn-fastly-r01.description',
  },
  {
    id: 'warehouse-management-page-norm-sweep-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-management-page-norm-sweep-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-management-page-norm-sweep-r01.description',
  },
  {
    id: 'purchase-receipt-remove-row-external-push-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-remove-row-external-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-remove-row-external-push-r01.description',
  },
  {
    id: 'outsource-management-page-norm-sweep-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-management-page-norm-sweep-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-management-page-norm-sweep-r01.description',
  },
  {
    id: 'purchase-receipt-toolbar-push-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-toolbar-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-toolbar-push-r01.description',
  },
  {
    id: 'reporting-rework-save-submit-audit-r01',
    date: '2026-11-08',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.reporting-rework-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.reporting-rework-save-submit-audit-r01.description',
  },
  {
    id: 'production-execution-page-norm-sweep-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-execution-page-norm-sweep-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-execution-page-norm-sweep-r01.description',
  },

  {
    id: 'plan-management-page-norm-sweep-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.plan-management-page-norm-sweep-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.plan-management-page-norm-sweep-r01.description',
  },
  {
    id: 'payment-application-list-settlement-type-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-list-settlement-type-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-list-settlement-type-r01.description',
  },
  {
    id: 'approval-condition-default-branch-switch-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-condition-default-branch-switch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-condition-default-branch-switch-r01.description',
  },
  {
    id: 'submit-document-and-review-menu-r01',
    date: '2026-11-08',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.submit-document-and-review-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.submit-document-and-review-menu-r01.description',
  },
  {
    id: 'payment-toolbar-confirm-unconfirm-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-toolbar-confirm-unconfirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-toolbar-confirm-unconfirm-r01.description',
  },
  {
    id: 'purchase-receipt-receipt-time-save-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-receipt-time-save-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-receipt-time-save-r01.description',
  },
  {
    id: 'purchase-receipt-submit-rowkey-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-submit-rowkey-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-submit-rowkey-r01.description',
  },
  {
    id: 'purchase-receipt-po-aux-qty-push-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-po-aux-qty-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-po-aux-qty-push-r01.description',
  },
  {
    id: 'purchase-receipt-po-pull-order-code-desc-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-po-pull-order-code-desc-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-po-pull-order-code-desc-r01.description',
  },
  {
    id: 'finance-voucher-awaiting-confirm-lifecycle-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.finance-voucher-awaiting-confirm-lifecycle-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-voucher-awaiting-confirm-lifecycle-r01.description',
  },
  {
    id: 'payment-list-audit-phase-column-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-list-audit-phase-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-list-audit-phase-column-r01.description',
  },
  {
    id: 'payment-manifest-audit-declare-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-manifest-audit-declare-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-manifest-audit-declare-r01.description',
  },
  {
    id: 'payment-list-row-actions-to-toolbar-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-list-row-actions-to-toolbar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-list-row-actions-to-toolbar-r01.description',
  },
  {
    id: 'payment-application-status-submitted-i18n-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-application-status-submitted-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-status-submitted-i18n-r01.description',
  },
  {
    id: 'purchase-order-default-currency-cny-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-order-default-currency-cny-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-default-currency-cny-r01.description',
  },
  {
    id: 'purchase-tax-rate-default-13-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-tax-rate-default-13-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-tax-rate-default-13-r01.description',
  },
  {
    id: 'purchase-requisition-aux-quantity-persist-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-aux-quantity-persist-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-aux-quantity-persist-r01.description',
  },
  {
    id: 'pr-to-po-aux-quantity-handoff-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.pr-to-po-aux-quantity-handoff-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.pr-to-po-aux-quantity-handoff-r01.description',
  },
  {
    id: 'sales-purchase-finance-page-norm-sweep-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-purchase-finance-page-norm-sweep-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-purchase-finance-page-norm-sweep-r01.description',
  },
  {
    id: 'outbound-batch-auto-allocate-fifo-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.outbound-batch-auto-allocate-fifo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-batch-auto-allocate-fifo-r01.description',
  },
  {
    id: 'warehouse-batch-allocation-picker-unify-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.warehouse-batch-allocation-picker-unify-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-batch-allocation-picker-unify-r01.description',
  },
  {
    id: 'outbound-create-batch-allocation-picker-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.outbound-create-batch-allocation-picker-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-create-batch-allocation-picker-r01.description',
  },
  {
    id: 'outbound-edit-reuse-create-modal-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.outbound-edit-reuse-create-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-edit-reuse-create-modal-r01.description',
  },
  {
    id: 'warehouse-inout-toolbar-confirm-withdraw-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.warehouse-inout-toolbar-confirm-withdraw-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-inout-toolbar-confirm-withdraw-r01.description',
  },
  {
    id: 'packing-binding-row-action-box-icon-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.packing-binding-row-action-box-icon-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.packing-binding-row-action-box-icon-r01.description',
  },
  {
    id: 'kingdee-warehouse-revoke-module-restore-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kingdee-warehouse-revoke-module-restore-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-warehouse-revoke-module-restore-r01.description',
  },
  {
    id: 'sales-delivery-row-withdraw-to-toolbar-r01',
    date: '2026-11-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-delivery-row-withdraw-to-toolbar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-row-withdraw-to-toolbar-r01.description',
  },
  {
    id: 'purchase-return-outbound-save-submit-audit-r01',
    date: '2026-11-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-return-outbound-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-outbound-save-submit-audit-r01.description',
  },
  {
    id: 'list-toolbar-delete-label-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.list-toolbar-delete-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.list-toolbar-delete-label-r01.description',
  },
  {
    id: 'purchase-receipt-form-sections-attach-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-form-sections-attach-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-receipt-form-sections-attach-r01.description',
  },
  {
    id: 'purchase-receipt-header-five-col-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-header-five-col-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-header-five-col-r01.description',
  },
  {
    id: 'purchase-receipt-hide-kingdee-billtype-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-hide-kingdee-billtype-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-hide-kingdee-billtype-r01.description',
  },
  {
    id: 'purchase-receipt-line-tax-rate-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-line-tax-rate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-line-tax-rate-r01.description',
  },
  {
    id: 'purchase-receipt-form-unitab-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-form-unitab-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-form-unitab-r01.description',
  },
  {
    id: 'document-material-detail-align-po-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-material-detail-align-po-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-material-detail-align-po-r01.description',
  },
  {
    id: 'material-batch-picker-spec-model-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-batch-picker-spec-model-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-batch-picker-spec-model-r01.description',
  },
  {
    id: 'document-dual-quantity-inline-unit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-dual-quantity-inline-unit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-dual-quantity-inline-unit-r01.description',
  },
  {
    id: 'document-tax-rate-batch-popconfirm-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-tax-rate-batch-popconfirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-tax-rate-batch-popconfirm-r01.description',
  },
  {
    id: 'purchase-requisition-detail-rank-align-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-detail-rank-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-detail-rank-align-r01.description',
  },
  {
    id: 'purchase-requisition-list-three-bucket-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-list-three-bucket-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-list-three-bucket-r01.description',
  },
  {
    id: 'purchase-requisition-detail-table-parity-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-detail-table-parity-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-detail-table-parity-r01.description',
  },
  {
    id: 'demand-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.demand-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-save-submit-audit-r01.description',
  },
  {
    id: 'sales-return-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-return-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-return-save-submit-audit-r01.description',
  },
  {
    id: 'sales-delivery-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-save-submit-audit-r01.description',
  },
  {
    id: 'shipment-notice-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.shipment-notice-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shipment-notice-save-submit-audit-r01.description',
  },
  {
    id: 'sales-order-change-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-change-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-change-save-submit-audit-r01.description',
  },
  {
    id: 'sales-order-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-save-submit-audit-r01.description',
  },
  {
    id: 'quotation-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-save-submit-audit-r01.description',
  },
  {
    id: 'list-progress-before-updated-at-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.list-progress-before-updated-at-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.list-progress-before-updated-at-r01.description',
  },
  {
    id: 'purchase-requisition-list-applicant-dept-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-list-applicant-dept-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-list-applicant-dept-r01.description',
  },
  {
    id: 'purchase-order-line-tax-rate-migration-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-line-tax-rate-migration-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-line-tax-rate-migration-r01.description',
  },
  {
    id: 'error-recovery-copy-formal-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.error-recovery-copy-formal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.error-recovery-copy-formal-r01.description',
  },
  {
    id: 'purchase-requisition-header-layout-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-header-layout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-header-layout-r01.description',
  },
  {
    id: 'purchase-requisition-dept-from-applicant-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-dept-from-applicant-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-dept-from-applicant-r01.description',
  },
  {
    id: 'fund-transfer-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.fund-transfer-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fund-transfer-save-submit-audit-r01.description',
  },
  {
    id: 'equipment-today-tasks-and-maint-notify-r01',
    date: '2026-11-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-today-tasks-and-maint-notify-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-today-tasks-and-maint-notify-r01.description',
  },
  {
    id: 'equipment-repair-start-end-times-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-repair-start-end-times-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-repair-start-end-times-r01.description',
  },
  {
    id: 'partner-statement-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-save-submit-audit-r01.description',
  },
  {
    id: 'payment-refund-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-refund-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-refund-save-submit-audit-r01.description',
  },
  {
    id: 'payment-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-save-submit-audit-r01.description',
  },
  {
    id: 'equipment-repair-assign-r01',
    date: '2026-11-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-repair-assign-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-repair-assign-r01.description',
  },
  {
    id: 'mobile-maintenance-executed-items-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-maintenance-executed-items-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-maintenance-executed-items-r01.description',
  },
  {
    id: 'equipment-maintenance-cycle-type-first-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.equipment-maintenance-cycle-type-first-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-maintenance-cycle-type-first-r01.description',
  },
  {
    id: 'notes-payable-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.notes-payable-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.notes-payable-save-submit-audit-r01.description',
  },
  {
    id: 'uni-audit-withdraw-submitted-no-instance-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.uni-audit-withdraw-submitted-no-instance-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-audit-withdraw-submitted-no-instance-r01.description',
  },
  {
    id: 'other-expense-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-save-submit-audit-r01.description',
  },
  {
    id: 'other-expense-application-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.other-expense-application-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-application-save-submit-audit-r01.description',
  },
  {
    id: 'purchase-invoice-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-save-submit-audit-r01.description',
  },
  {
    id: 'equipment-maintenance-item-method-remark-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-maintenance-item-method-remark-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-maintenance-item-method-remark-r01.description',
  },
  {
    id: 'equipment-maintenance-type-period-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-maintenance-type-period-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-maintenance-type-period-r01.description',
  },
  {
    id: 'measuring-instrument-spot-check-bind-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instrument-spot-check-bind-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.measuring-instrument-spot-check-bind-r01.description',
  },
  {
    id: 'mobile-doc-line-detail-fields-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-line-detail-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-line-detail-fields-r01.description',
  },
  {
    id: 'payable-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payable-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payable-save-submit-audit-r01.description',
  },
  {
    id: 'notes-receivable-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.notes-receivable-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.notes-receivable-save-submit-audit-r01.description',
  },
  {
    id: 'other-expense-application-field-photo-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-application-field-photo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-application-field-photo-r01.description',
  },
  {
    id: 'other-expense-application-mobile-h5-r01',
    date: '2026-11-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-application-mobile-h5-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-application-mobile-h5-r01.description',
  },
  {
    id: 'purchase-return-outbound-create-toolbar-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-outbound-create-toolbar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-outbound-create-toolbar-r01.description',
  },
  {
    id: 'sales-order-change-custom-fields-ref-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-change-custom-fields-ref-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-change-custom-fields-ref-r01.description',
  },
  {
    id: 'other-income-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-income-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-income-save-submit-audit-r01.description',
  },
  {
    id: 'sales-invoice-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-invoice-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-invoice-save-submit-audit-r01.description',
  },
  {
    id: 'receipt-refund-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.receipt-refund-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-refund-save-submit-audit-r01.description',
  },
  {
    id: 'purchase-return-outbound-menu-r01',
    date: '2026-11-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-outbound-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-outbound-menu-r01.description',
  },
  {
    id: 'purchase-inquiry-toolbar-delete-demand-party-order-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-toolbar-delete-demand-party-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-toolbar-delete-demand-party-order-r01.description',
  },
  {
    id: 'receipt-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.receipt-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-save-submit-audit-r01.description',
  },
  {
    id: 'purchase-inquiry-demand-party-toolbar-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-inquiry-demand-party-toolbar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-demand-party-toolbar-r01.description',
  },
  {
    id: 'primary-qty-addon-unit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.primary-qty-addon-unit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.primary-qty-addon-unit-r01.description',
  },
  {
    id: 'purchase-requisition-stock-incremental-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-stock-incremental-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-stock-incremental-r01.description',
  },
  {
    id: 'input-number-edit-hide-precision-padding-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.input-number-edit-hide-precision-padding-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.input-number-edit-hide-precision-padding-r01.description',
  },
  {
    id: 'receivable-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.receivable-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receivable-save-submit-audit-r01.description',
  },
  {
    id: 'purchase-requisition-line-date-width-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-line-date-width-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-line-date-width-r01.description',
  },
  {
    id: 'empty-value-placeholder-dash-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.empty-value-placeholder-dash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.empty-value-placeholder-dash-r01.description',
  },
  {
    id: 'material-select-chosen-name-code-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-select-chosen-name-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-select-chosen-name-code-r01.description',
  },
  {
    id: 'document-line-attachment-nowrap-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-line-attachment-nowrap-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-line-attachment-nowrap-r01.description',
  },
  {
    id: 'purchase-requisition-stock-col-width-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-stock-col-width-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-stock-col-width-r01.description',
  },
  {
    id: 'purchase-requisition-empty-dash-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-empty-dash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-empty-dash-r01.description',
  },
  {
    id: 'document-line-attachment-upload-on-row-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-line-attachment-upload-on-row-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-line-attachment-upload-on-row-r01.description',
  },
  {
    id: 'list-toolbar-switch-align-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.list-toolbar-switch-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.list-toolbar-switch-align-r01.description',
  },
  {
    id: 'material-select-code-name-label-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-select-code-name-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-select-code-name-label-r01.description',
  },
  {
    id: 'purchase-requisition-line-control-size-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-line-control-size-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-line-control-size-r01.description',
  },
  {
    id: 'arrival-warning-no-list-audit-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.arrival-warning-no-list-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.arrival-warning-no-list-audit-r01.description',
  },
  {
    id: 'supplier-receipt-accounts-payment-pick-r01',
    date: '2026-11-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-receipt-accounts-payment-pick-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-receipt-accounts-payment-pick-r01.description',
  },
  {
    id: 'demand-party-delete-label-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.demand-party-delete-label-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.demand-party-delete-label-r01.description',
  },
  {
    id: 'approval-condition-default-branch-mobile-r01',
    date: '2026-11-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.approval-condition-default-branch-mobile-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-condition-default-branch-mobile-r01.description',
  },
  {
    id: 'approval-condition-default-branch-r01',
    date: '2026-11-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.approval-condition-default-branch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-condition-default-branch-r01.description',
  },
  {
    id: 'arrival-delay-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.arrival-delay-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.arrival-delay-save-submit-audit-r01.description',
  },
  {
    id: 'payment-application-detail-line-width-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-detail-line-width-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-detail-line-width-r01.description',
  },
  {
    id: 'receipt-notice-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.receipt-notice-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-notice-save-submit-audit-r01.description',
  },
  {
    id: 'server-unavailable-copy-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.server-unavailable-copy-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.server-unavailable-copy-r01.description',
  },
  {
    id: 'document-line-dual-quantity-two-columns-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-line-dual-quantity-two-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-line-dual-quantity-two-columns-r01.description',
  },
  {
    id: 'purchase-receipt-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-save-submit-audit-r01.description',
  },
  {
    id: 'dropdown-pinyin-initial-search-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.dropdown-pinyin-initial-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dropdown-pinyin-initial-search-r01.description',
  },
  {
    id: 'work-order-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-save-submit-audit-r01.description',
  },
  {
    id: 'purchase-return-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-save-submit-audit-r01.description',
  },
  {
    id: 'purchase-order-change-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-change-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-change-save-submit-audit-r01.description',
  },
  {
    id: 'payment-application-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-save-submit-audit-r01.description',
  },
  {
    id: 'purchase-requisition-delete-label-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-delete-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-delete-label-r01.description',
  },
  {
    id: 'purchase-inquiry-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-inquiry-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-save-submit-audit-r01.description',
  },
  {
    id: 'purchase-requisition-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-save-submit-audit-r01.description',
  },
  {
    id: 'sales-contract-save-submit-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-contract-save-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-contract-save-submit-audit-r01.description',
  },
  {
    id: 'purchase-order-copy-selected-create-r01',
    date: '2026-11-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-copy-selected-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-copy-selected-create-r01.description',
  },
  {
    id: 'unitable-false-horizontal-scroll-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-false-horizontal-scroll-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitable-false-horizontal-scroll-r01.description',
  },
  {
    id: 'purchase-order-push-beside-create-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-push-beside-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-push-beside-create-r01.description',
  },
  {
    id: 'purchase-order-new-shortcut-hover-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-new-shortcut-hover-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-new-shortcut-hover-r01.description',
  },
  {
    id: 'purchase-order-toolbar-audit-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-toolbar-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-toolbar-audit-r01.description',
  },
  {
    id: 'purchase-order-save-submit-split-r01',
    date: '2026-11-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-save-submit-split-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-save-submit-split-r01.description',
  },
  {
    id: 'warehouse-doc-line-bulk-edit-push-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-doc-line-bulk-edit-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-doc-line-bulk-edit-push-r01.description',
  },
  {
    id: 'warehouse-doc-line-bulk-save-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-doc-line-bulk-save-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-doc-line-bulk-save-r01.description',
  },
  {
    id: 'sales-delivery-create-bulk-lines-r01',
    date: '2026-11-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-create-bulk-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-create-bulk-lines-r01.description',
  },
  {
    id: 'approval-node-overview-edge-order-r01',
    date: '2026-11-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-node-overview-edge-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-node-overview-edge-order-r01.description',
  },
  {
    id: 'purchase-order-type-two-options-r01',
    date: '2026-11-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-type-two-options-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-type-two-options-r01.description',
  },
  {
    id: 'other-expense-application-submit-audit-r01',
    date: '2026-11-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-application-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-application-submit-audit-r01.description',
  },
  {
    id: 'payment-offset-unlinked-payable-r01',
    date: '2026-11-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-offset-unlinked-payable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-offset-unlinked-payable-r01.description',
  },
  {
    id: 'reporting-notify-after-commit-r01',
    date: '2026-11-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.reporting-notify-after-commit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.reporting-notify-after-commit-r01.description',
  },
  {
    id: 'code-sequence-apart-from-business-tx-r01',
    date: '2026-11-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.code-sequence-apart-from-business-tx-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.code-sequence-apart-from-business-tx-r01.description',
  },
  {
    id: 'operation-timeout-nested-tx-r01',
    date: '2026-11-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.operation-timeout-nested-tx-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.operation-timeout-nested-tx-r01.description',
  },
  {
    id: 'payment-pull-lines-validate-fix-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-pull-lines-validate-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-pull-lines-validate-fix-r01.description',
  },
  {
    id: 'payment-draft-writeoff-all-methods-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-draft-writeoff-all-methods-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-draft-writeoff-all-methods-r01.description',
  },
  {
    id: 'payment-list-linked-payable-total-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-list-linked-payable-total-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-list-linked-payable-total-r01.description',
  },
  {
    id: 'payment-prepayment-offset-header-editable-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-prepayment-offset-header-editable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-prepayment-offset-header-editable-r01.description',
  },
  {
    id: 'purchase-receipt-acceptor-default-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-acceptor-default-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-acceptor-default-r01.description',
  },
  {
    id: 'purchase-receipt-po-pull-sort-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-po-pull-sort-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-po-pull-sort-r01.description',
  },
  {
    id: 'payment-po-prepull-block-prepay-app-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-po-prepull-block-prepay-app-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-po-prepull-block-prepay-app-r01.description',
  },
  {
    id: 'payment-unconfirm-prepayment-offset-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-unconfirm-prepayment-offset-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-unconfirm-prepayment-offset-r01.description',
  },
  {
    id: 'payable-list-payment-terms-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payable-list-payment-terms-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payable-list-payment-terms-r01.description',
  },
  {
    id: 'payment-prepayment-offset-total-display-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-prepayment-offset-total-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-prepayment-offset-total-display-r01.description',
  },
  {
    id: 'payment-prepayment-offset-payable-po-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-prepayment-offset-payable-po-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-prepayment-offset-payable-po-r01.description',
  },
  {
    id: 'payment-prepayment-offset-dual-lines-r01',
    date: '2026-11-05',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-prepayment-offset-dual-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-prepayment-offset-dual-lines-r01.description',
  },
  {
    id: 'document-line-attachments-modal-upload-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.document-line-attachments-modal-upload-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-line-attachments-modal-upload-r01.description',
  },
  {
    id: 'purchase-receipt-edit-line-incl-amount-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-edit-line-incl-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-edit-line-incl-amount-r01.description',
  },
  {
    id: 'purchase-receipt-po-pull-supplier-column-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-po-pull-supplier-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-po-pull-supplier-column-r01.description',
  },
  {
    id: 'payment-voucher-list-drop-bank-column-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-voucher-list-drop-bank-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-list-drop-bank-column-r01.description',
  },
  {
    id: 'payment-voucher-list-settlement-type-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-voucher-list-settlement-type-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-list-settlement-type-r01.description',
  },
  {
    id: 'payment-voucher-prepayment-pull-filters-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-voucher-prepayment-pull-filters-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-prepayment-pull-filters-r01.description',
  },
  {
    id: 'payment-voucher-header-only-line-amount-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-voucher-header-only-line-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-header-only-line-amount-r01.description',
  },
  {
    id: 'payment-voucher-prepayment-pull-application-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-voucher-prepayment-pull-application-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-prepayment-pull-application-r01.description',
  },
  {
    id: 'payment-voucher-header-total-amount-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-voucher-header-total-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-header-total-amount-r01.description',
  },
  {
    id: 'payment-application-prepayment-order-amount-column-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-application-prepayment-order-amount-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-prepayment-order-amount-column-r01.description',
  },
  {
    id: 'payment-application-prepayment-per-po-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-prepayment-per-po-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-prepayment-per-po-r01.description',
  },
  {
    id: 'payment-application-form-header-amount-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-form-header-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-form-header-amount-r01.description',
  },
  {
    id: 'inventory-withdraw-aux-quantity-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-withdraw-aux-quantity-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-withdraw-aux-quantity-r01.description',
  },
  {
    id: 'operation-node-switch-means-allow-jump-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.operation-node-switch-means-allow-jump-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.operation-node-switch-means-allow-jump-r01.description',
  },
  {
    id: 'reporting-unqualified-budget-gate-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.reporting-unqualified-budget-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.reporting-unqualified-budget-gate-r01.description',
  },
  {
    id: 'fast-deploy-windows-install-scripts-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fast-deploy-windows-install-scripts-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fast-deploy-windows-install-scripts-r01.description',
  },
  {
    id: 'nc-ledger-reporting-source-hint-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.nc-ledger-reporting-source-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.nc-ledger-reporting-source-hint-r01.description',
  },
  {
    id: 'reporting-defect-other-inbound-confirm-none-items-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.reporting-defect-other-inbound-confirm-none-items-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.reporting-defect-other-inbound-confirm-none-items-r01.description',
  },
  {
    id: 'nc-disposition-location-select-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.nc-disposition-location-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.nc-disposition-location-select-r01.description',
  },
  {
    id: 'warehouse-location-optional-default-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-location-optional-default-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-location-optional-default-r01.description',
  },
  {
    id: 'payment-application-pull-multi-supplier-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-pull-multi-supplier-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-pull-multi-supplier-r01.description',
  },
  {
    id: 'purchase-receipt-confirm-skip-iqc-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-confirm-skip-iqc-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-confirm-skip-iqc-r01.description',
  },
  {
    id: 'purchase-receipt-po-pull-compose-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-po-pull-compose-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-po-pull-compose-r01.description',
  },
  {
    id: 'purchase-invoice-pull-create-nested-tx-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-create-nested-tx-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-pull-create-nested-tx-r01.description',
  },
  {
    id: 'po-receipt-compose-payable-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-receipt-compose-payable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-receipt-compose-payable-r01.description',
  },
  {
    id: 'payment-form-pull-line-labels-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-form-pull-line-labels-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-form-pull-line-labels-r01.description',
  },
  {
    id: 'payment-prepayment-offset-contract-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-prepayment-offset-contract-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-prepayment-offset-contract-r01.description',
  },
  {
    id: 'payment-prepayment-po-pull-lines-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-prepayment-po-pull-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-prepayment-po-pull-lines-r01.description',
  },
  {
    id: 'purchase-order-save-submit-race-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-save-submit-race-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-save-submit-race-r01.description',
  },
  {
    id: 'uni-input-number-relaxed-precision-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-input-number-relaxed-precision-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-input-number-relaxed-precision-r01.description',
  },
  {
    id: 'purchase-invoice-pull-receipt-line-gross-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-receipt-line-gross-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-pull-receipt-line-gross-r01.description',
  },
  {
    id: 'sales-invoice-wording-unify-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-invoice-wording-unify-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-invoice-wording-unify-r01.description',
  },
  {
    id: 'purchase-invoice-wording-unify-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-wording-unify-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-wording-unify-r01.description',
  },
  {
    id: 'purchase-invoice-pull-receipt-gross-amount-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-receipt-gross-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-pull-receipt-gross-amount-r01.description',
  },
  {
    id: 'purchase-receipt-po-compose-before-post-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-po-compose-before-post-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-po-compose-before-post-r01.description',
  },
  {
    id: 'sales-outbound-edit-deliverer-revert-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-outbound-edit-deliverer-revert-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-outbound-edit-deliverer-revert-r01.description',
  },
  {
    id: 'init-steps-skip-menu-sync-when-done-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.init-steps-skip-menu-sync-when-done-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.init-steps-skip-menu-sync-when-done-r01.description',
  },
  {
    id: 'operation-jump-gate-by-allow-jump-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.operation-jump-gate-by-allow-jump-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.operation-jump-gate-by-allow-jump-r01.description',
  },
  {
    id: 'business-unit-name-write-path-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.business-unit-name-write-path-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.business-unit-name-write-path-r01.description',
  },
  {
    id: 'wo-push-finished-goods-fqc-create-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wo-push-finished-goods-fqc-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wo-push-finished-goods-fqc-create-r01.description',
  },
  {
    id: 'purchase-requisition-save-draft-button-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-save-draft-button-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-save-draft-button-r01.description',
  },
  {
    id: 'purchase-requisition-review-draft-align-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-review-draft-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-review-draft-align-r01.description',
  },
  {
    id: 'finance-auto-apply-supplier-prepay-default-off-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-auto-apply-supplier-prepay-default-off-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-auto-apply-supplier-prepay-default-off-r01.description',
  },
  {
    id: 'resource-category-uuid-doc-key-leak-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.resource-category-uuid-doc-key-leak-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.resource-category-uuid-doc-key-leak-r01.description',
  },
  {
    id: 'payment-create-pull-payable-multi-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-create-pull-payable-multi-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-create-pull-payable-multi-r01.description',
  },
  {
    id: 'po-receipt-entry-confirm-nav-purchase-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.po-receipt-entry-confirm-nav-purchase-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-receipt-entry-confirm-nav-purchase-r01.description',
  },
  {
    id: 'payable-list-row-actions-overflow-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payable-list-row-actions-overflow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payable-list-row-actions-overflow-r01.description',
  },
  {
    id: 'kuaioa-annual-wage-import-timeout-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-annual-wage-import-timeout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-annual-wage-import-timeout-r01.description',
  },
  {
    id: 'uni-import-year-preamble-sheet-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-import-year-preamble-sheet-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-import-year-preamble-sheet-r01.description',
  },
  {
    id: 'inbound-po-entry-receipt-date-default-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-po-entry-receipt-date-default-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-po-entry-receipt-date-default-r01.description',
  },
  {
    id: 'inbound-po-entry-batch-no-standard-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-po-entry-batch-no-standard-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-po-entry-batch-no-standard-r01.description',
  },
  {
    id: 'purchase-order-receipt-entry-skip-preview-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-receipt-entry-skip-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-receipt-entry-skip-preview-r01.description',
  },
  {
    id: 'purchase-order-prepayment-form-layout-r02',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-prepayment-form-layout-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-prepayment-form-layout-r02.description',
  },
  {
    id: 'purchase-order-prepayment-no-suggest-amount-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-prepayment-no-suggest-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-prepayment-no-suggest-amount-r01.description',
  },
  {
    id: 'purchase-order-prepayment-payment-form-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-prepayment-payment-form-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-prepayment-payment-form-r01.description',
  },
  {
    id: 'purchase-order-prepayment-push-modal-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-prepayment-push-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-prepayment-push-modal-r01.description',
  },
  {
    id: 'purchase-order-lifecycle-finance-link-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-lifecycle-finance-link-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-lifecycle-finance-link-r01.description',
  },
  {
    id: 'purchase-invoice-pull-form-grid-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-form-grid-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-pull-form-grid-r01.description',
  },
  {
    id: 'purchase-invoice-pull-form-dedupe-source-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-form-dedupe-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-pull-form-dedupe-source-r01.description',
  },
  {
    id: 'purchase-invoice-pull-po-detail-lines-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-po-detail-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-pull-po-detail-lines-r01.description',
  },
  {
    id: 'payment-repair-settle-app-paid-fallback-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-repair-settle-app-paid-fallback-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-repair-settle-app-paid-fallback-r01.description',
  },
  {
    id: 'payment-repair-settle-no-match-modal-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-repair-settle-no-match-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-repair-settle-no-match-modal-r01.description',
  },
  {
    id: 'report-export-zh-headers-filename-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.report-export-zh-headers-filename-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.report-export-zh-headers-filename-r01.description',
  },
  {
    id: 'purchase-receipt-pull-open-edit-r01',
    date: '2026-11-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-pull-open-edit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-pull-open-edit-r01.description',
  },
  {
    id: 'purchase-report-export-domain-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-report-export-domain-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-report-export-domain-r01.description',
  },
  {
    id: 'material-attachment-preview-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-attachment-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-attachment-preview-r01.description',
  },
  {
    id: 'supplier-select-remote-search-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-select-remote-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-select-remote-search-r01.description',
  },
  {
    id: 'purchase-order-qty-reprice-keep-unit-price-r01',
    date: '2026-11-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-qty-reprice-keep-unit-price-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-qty-reprice-keep-unit-price-r01.description',
  },
  {
    id: 'overflow-menu-popconfirm-modal-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.overflow-menu-popconfirm-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.overflow-menu-popconfirm-modal-r01.description',
  },
  {
    id: 'payment-repair-settle-from-pull-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-repair-settle-from-pull-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-repair-settle-from-pull-r01.description',
  },
  {
    id: 'voucher-remediation-settle-modal-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.voucher-remediation-settle-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.voucher-remediation-settle-modal-r01.description',
  },
  {
    id: 'payment-voucher-settlement-gate-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-voucher-settlement-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-settlement-gate-r01.description',
  },
  {
    id: 'payment-confirm-settle-from-application-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-confirm-settle-from-application-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-confirm-settle-from-application-r01.description',
  },
  {
    id: 'approval-wecom-updatable-card-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-wecom-updatable-card-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-wecom-updatable-card-r01.description',
  },
  {
    id: 'purchase-requisition-required-date-qty-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-required-date-qty-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-required-date-qty-r01.description',
  },
  {
    id: 'payment-list-audit-overflow-popconfirm-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-list-audit-overflow-popconfirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-list-audit-overflow-popconfirm-r01.description',
  },
  {
    id: 'payment-voucher-out-account-form-grid-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-voucher-out-account-form-grid-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-out-account-form-grid-r01.description',
  },
  {
    id: 'payable-purchase-receipt-settlement-gross-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payable-purchase-receipt-settlement-gross-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payable-purchase-receipt-settlement-gross-r01.description',
  },
  {
    id: 'purchase-receipt-settlement-gross-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-settlement-gross-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-settlement-gross-r01.description',
  },
  {
    id: 'purchase-order-net-amount-rounding-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-net-amount-rounding-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-net-amount-rounding-r01.description',
  },
  {
    id: 'purchase-finance-chain-e2e-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-finance-chain-e2e-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-finance-chain-e2e-r01.description',
  },
  {
    id: 'payment-form-pull-supplier-filter-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-form-pull-supplier-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-form-pull-supplier-filter-r01.description',
  },
  {
    id: 'payment-payable-pull-columns-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-payable-pull-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-payable-pull-columns-r01.description',
  },
  {
    id: 'payment-voucher-pull-lines-r01',
    date: '2026-11-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.payment-voucher-pull-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-pull-lines-r01.description',
  },
  {
    id: 'payment-voucher-modal-align-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-voucher-modal-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-modal-align-r01.description',
  },
  {
    id: 'purchase-finance-gross-amount-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-finance-gross-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-finance-gross-amount-r01.description',
  },
  {
    id: 'payment-application-form-line-pull-r01',
    date: '2026-11-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-form-line-pull-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-form-line-pull-r01.description',
  },
  {
    id: 'payment-method-prepayment-offset-r01',
    date: '2026-11-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.payment-method-prepayment-offset-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-method-prepayment-offset-r01.description',
  },
  {
    id: 'payment-application-settlement-type-segmented-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-application-settlement-type-segmented-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-settlement-type-segmented-r01.description',
  },
  {
    id: 'payment-application-payee-fields-after-lines-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-payee-fields-after-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-payee-fields-after-lines-r01.description',
  },
  {
    id: 'payment-application-form-trim-reason-terms-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-form-trim-reason-terms-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-form-trim-reason-terms-r01.description',
  },
  {
    id: 'purchase-order-prepayment-manual-only-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-prepayment-manual-only-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-prepayment-manual-only-r01.description',
  },
  {
    id: 'purchase-order-tax-inclusive-unit-roundtrip-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-tax-inclusive-unit-roundtrip-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-tax-inclusive-unit-roundtrip-r01.description',
  },
  {
    id: 'purchase-order-payment-plan-save-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-payment-plan-save-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-order-payment-plan-save-r01.description',
  },
  {
    id: 'purchase-order-push-prepayment-without-plan-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-push-prepayment-without-plan-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-push-prepayment-without-plan-r01.description',
  },
  {
    id: 'payable-recognition-ledger-closure-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payable-recognition-ledger-closure-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payable-recognition-ledger-closure-r01.description',
  },
  {
    id: 'sync-run-outcome-unify-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-run-outcome-unify-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-run-outcome-unify-r01.description',
  },
  {
    id: 'connector-market-planned-depth-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.connector-market-planned-depth-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.connector-market-planned-depth-r01.description',
  },
  {
    id: 'api-open-direction-hint-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.api-open-direction-hint-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.api-open-direction-hint-r01.description',
  },
  {
    id: 'sync-stale-api-uuid-error-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-stale-api-uuid-error-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-stale-api-uuid-error-r01.description',
  },
  {
    id: 'sync-save-binding-unbind-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-save-binding-unbind-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-save-binding-unbind-r01.description',
  },
  {
    id: 'fqc-push-inbound-location-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fqc-push-inbound-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fqc-push-inbound-location-r01.description',
  },
  {
    id: 'po-push-receipt-whole-wh-location-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-push-receipt-whole-wh-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-push-receipt-whole-wh-location-r01.description',
  },
  {
    id: 'purchase-order-inbound-sync-tab-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-inbound-sync-tab-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-inbound-sync-tab-r01.description',
  },
  {
    id: 'finished-goods-receipt-edit-put-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finished-goods-receipt-edit-put-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-edit-put-r01.description',
  },
  {
    id: 'purchase-order-list-incl-amount-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-list-incl-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-list-incl-amount-r01.description',
  },
  {
    id: 'order-payment-plan-amount-ratio-sync-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.order-payment-plan-amount-ratio-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.order-payment-plan-amount-ratio-sync-r01.description',
  },
  {
    id: 'purchase-receipt-hide-buyer-operator-number-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-hide-buyer-operator-number-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-hide-buyer-operator-number-r01.description',
  },
  {
    id: 'kingdee-im-batch-update-binding-r01',
    date: '2026-11-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-im-batch-update-binding-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-im-batch-update-binding-r01.description',
  },
  {
    id: 'partner-statement-t-tdz-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-t-tdz-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-statement-t-tdz-r01.description',
  },
  {
    id: 'work-order-pick-decimal-pending-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-pick-decimal-pending-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-pick-decimal-pending-r01.description',
  },
  {
    id: 'purchase-receipt-buyer-resubmit-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-buyer-resubmit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-buyer-resubmit-r01.description',
  },
  {
    id: 'purchase-receipt-buyer-group-pair-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-buyer-group-pair-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-receipt-buyer-group-pair-r01.description',
  },
  {
    id: 'uni-batch-menu-confirm-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-batch-menu-confirm-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-batch-menu-confirm-r01.description',
  },
  {
    id: 'department-batch-status-r01',
    date: '2026-11-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.department-batch-status-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.department-batch-status-r01.description',
  },
  {
    id: 'department-name-editable-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.department-name-editable-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.department-name-editable-r01.description',
  },
  {
    id: 'work-order-inbound-fqc-hint-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-inbound-fqc-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-inbound-fqc-hint-r01.description',
  },
  {
    id: 'kingdee-warehouse-operator-employee-number-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-warehouse-operator-employee-number-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-warehouse-operator-employee-number-r01.description',
  },
  {
    id: 'system-menu-edit-parent-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.system-menu-edit-parent-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.system-menu-edit-parent-r01.description',
  },
  {
    id: 'kingdee-org-person-manual-import-r01',
    date: '2026-11-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-org-person-manual-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-org-person-manual-import-r01.description',
  },
  {
    id: 'im-warehouse-withdraw-kingdee-align-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.im-warehouse-withdraw-kingdee-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.im-warehouse-withdraw-kingdee-align-r01.description',
  },
  {
    id: 'purchase-receipt-withdraw-kingdee-nonblocking-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-withdraw-kingdee-nonblocking-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-withdraw-kingdee-nonblocking-r01.description',
  },
  {
    id: 'purchase-receipt-unsubmit-404-skip-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-unsubmit-404-skip-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-unsubmit-404-skip-r01.description',
  },
  {
    id: 'purchase-receipt-withdraw-local-after-kingdee-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-withdraw-local-after-kingdee-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-withdraw-local-after-kingdee-r01.description',
  },
  {
    id: 'purchase-receipt-kingdee-unaudit-404-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-unaudit-404-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-unaudit-404-r01.description',
  },
  {
    id: 'purchase-receipt-withdraw-config-fix-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-withdraw-config-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-withdraw-config-fix-r01.description',
  },
  {
    id: 'document-push-bind-behavior-col-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-bind-behavior-col-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-bind-behavior-col-r01.description',
  },
  {
    id: 'document-push-multi-api-rows-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-multi-api-rows-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-multi-api-rows-r01.description',
  },
  {
    id: 'kingdee-im-operate-presets-warehouse-r01',
    date: '2026-11-04',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kingdee-im-operate-presets-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-im-operate-presets-warehouse-r01.description',
  },
  {
    id: 'purchase-receipt-kingdee-revoke-bind-r01',
    date: '2026-11-04',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-revoke-bind-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-revoke-bind-r01.description',
  },
  {
    id: 'finished-goods-receipt-date-confirm-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-date-confirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-date-confirm-r01.description',
  },
  {
    id: 'finished-goods-receipt-edit-pending-r01',
    date: '2026-11-04',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-edit-pending-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-edit-pending-r01.description',
  },
  {
    id: 'warehouse-docs-dual-qty-align-r01',
    date: '2026-11-04',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.warehouse-docs-dual-qty-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-docs-dual-qty-align-r01.description',
  },
  {
    id: 'purchase-receipt-kingdee-aux-qty2nd-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-aux-qty2nd-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-aux-qty2nd-r01.description',
  },
  {
    id: 'doc-line-aux-quantity-persist-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.doc-line-aux-quantity-persist-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.doc-line-aux-quantity-persist-r01.description',
  },
  {
    id: 'inbound-withdraw-mid-batch-enable-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.inbound-withdraw-mid-batch-enable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-withdraw-mid-batch-enable-r01.description',
  },
  {
    id: 'purchase-receipt-kingdee-inventory-unit-r01',
    date: '2026-11-04',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-inventory-unit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-inventory-unit-r01.description',
  },
  {
    id: 'other-io-ledger-dual-align-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-io-ledger-dual-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-io-ledger-dual-align-r01.description',
  },
  {
    id: 'inventory-cosmic-unit2nd-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-cosmic-unit2nd-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-cosmic-unit2nd-r01.description',
  },
  {
    id: 'inventory-aux-unit-sync-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-aux-unit-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-aux-unit-sync-r01.description',
  },
  {
    id: 'material-batch-sync-decouple-r01',
    date: '2026-11-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-batch-sync-decouple-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-batch-sync-decouple-r01.description',
  },
  {
    id: 'material-other-sync-batch-manage-r01',
    date: '2026-11-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-other-sync-batch-manage-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-other-sync-batch-manage-r01.description',
  },
  {
    id: 'material-tools-dropdown-r01',
    date: '2026-11-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-tools-dropdown-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-tools-dropdown-r01.description',
  },
  {
    id: 'ledger-secondary-aux-unit-fix-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.ledger-secondary-aux-unit-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ledger-secondary-aux-unit-fix-r01.description',
  },
  {
    id: 'inventory-qty-columns-layout-r01',
    date: '2026-11-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-qty-columns-layout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-qty-columns-layout-r01.description',
  },
  {
    id: 'inventory-material-balance-keyword-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-material-balance-keyword-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-material-balance-keyword-r01.description',
  },
  {
    id: 'ledger-dual-unit-warehouse-r01',
    date: '2026-11-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.ledger-dual-unit-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ledger-dual-unit-warehouse-r01.description',
  },
  {
    id: 'outsource-op-flow-incoming-gate-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-op-flow-incoming-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-op-flow-incoming-gate-r01.description',
  },
  {
    id: 'outsource-qty-flow-gate-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-qty-flow-gate-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-qty-flow-gate-r01.description',
  },
  {
    id: 'supplier-customer-sync-galaxy-active-filter-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.supplier-customer-sync-galaxy-active-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-customer-sync-galaxy-active-filter-r01.description',
  },
  {
    id: 'drawing-form-material-remote-search-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-form-material-remote-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-form-material-remote-search-r01.description',
  },
  {
    id: 'drawing-mgmt-flow-station-align-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-mgmt-flow-station-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-mgmt-flow-station-align-r01.description',
  },
  {
    id: 'station-docs-drawing-by-operation-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.station-docs-drawing-by-operation-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.station-docs-drawing-by-operation-r01.description',
  },
  {
    id: 'material-base-unit-sync-writes-name-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-base-unit-sync-writes-name-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-base-unit-sync-writes-name-r01.description',
  },
  {
    id: 'saas-erp-connector-call-isolation-r01',
    date: '2026-11-03',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.saas-erp-connector-call-isolation-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.saas-erp-connector-call-isolation-r01.description',
  },
  {
    id: 'unit-sync-galaxy-bd-unit-collapse-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unit-sync-galaxy-bd-unit-collapse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unit-sync-galaxy-bd-unit-collapse-r01.description',
  },
  {
    id: 'material-sync-galaxy-active-filter-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-galaxy-active-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-galaxy-active-filter-r01.description',
  },
  {
    id: 'equipment-ops-master-code-rules-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-ops-master-code-rules-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-ops-master-code-rules-r01.description',
  },
  {
    id: 'equipment-inspection-scheme-code-rule-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-inspection-scheme-code-rule-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-inspection-scheme-code-rule-r01.description',
  },
  {
    id: 'wecom-h5-keep-page-r03',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-h5-keep-page-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-h5-keep-page-r03.description',
  },
  {
    id: 'wecom-h5-reopen-any-page-r02',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-h5-reopen-any-page-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-h5-reopen-any-page-r02.description',
  },
  {
    id: 'print-pdf-online-load-timeout-r05',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-pdf-online-load-timeout-r05.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-pdf-online-load-timeout-r05.description',
  },
  {
    id: 'print-pdf-emulate-media-regression-r04',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-pdf-emulate-media-regression-r04.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-pdf-emulate-media-regression-r04.description',
  },
  {
    id: 'print-pdf-chromium-root-cause-r03',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-pdf-chromium-root-cause-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-pdf-chromium-root-cause-r03.description',
  },
  {
    id: 'print-pdf-target-crashed-r02',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-pdf-target-crashed-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-pdf-target-crashed-r02.description',
  },
  {
    id: 'print-pdf-target-crashed-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-pdf-target-crashed-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-pdf-target-crashed-r01.description',
  },
  {
    id: 'wecom-h5-same-app-reopen-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-h5-same-app-reopen-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-h5-same-app-reopen-r01.description',
  },
  {
    id: 'dual-inventory-unit-ledger-r01',
    date: '2026-11-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.dual-inventory-unit-ledger-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dual-inventory-unit-ledger-r01.description',
  },
  {
    id: 'wecom-h5-reentry-spinner-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-h5-reentry-spinner-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-h5-reentry-spinner-r01.description',
  },
  {
    id: 'mobile-auth-restore-1031-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-auth-restore-1031-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-auth-restore-1031-r01.description',
  },
  {
    id: 'sales-order-push-fulfillable-map-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-fulfillable-map-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-fulfillable-map-r01.description',
  },
  {
    id: 'sales-order-create-gl-book-settings-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-create-gl-book-settings-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-create-gl-book-settings-r01.description',
  },
  {
    id: 'mobile-login-401-detail-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-login-401-detail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-login-401-detail-r01.description',
  },
  {
    id: 'po-receipt-payable-recognition-alias-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-receipt-payable-recognition-alias-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-receipt-payable-recognition-alias-r01.description',
  },
  {
    id: 'role-functional-domain-save-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.role-functional-domain-save-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.role-functional-domain-save-r01.description',
  },
  {
    id: 'gl-tax-settings-orm-bridge-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-tax-settings-orm-bridge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-tax-settings-orm-bridge-r01.description',
  },
  {
    id: 'gl-coa-aux-off-profit-loss-transfer-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-coa-aux-off-profit-loss-transfer-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-coa-aux-off-profit-loss-transfer-r01.description',
  },
  {
    id: 'kuaioa-attendance-export-blob-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-export-blob-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-export-blob-r01.description',
  },
  {
    id: 'inbound-confirm-external-push-warn-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-confirm-external-push-warn-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-confirm-external-push-warn-r01.description',
  },
  {
    id: 'finished-goods-receipt-silent-push-trigger-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finished-goods-receipt-silent-push-trigger-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-silent-push-trigger-r01.description',
  },
  {
    id: 'finished-goods-receipt-push-binding-route-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finished-goods-receipt-push-binding-route-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-push-binding-route-r01.description',
  },
  {
    id: 'other-outbound-line-spec-column-r01',
    date: '2026-11-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-line-spec-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-line-spec-column-r01.description',
  },
  {
    id: 'finished-goods-receipt-line-wh-location-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finished-goods-receipt-line-wh-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-line-wh-location-r01.description',
  },
  {
    id: 'finished-goods-receipt-uni-wh-dropdown-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finished-goods-receipt-uni-wh-dropdown-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-uni-wh-dropdown-r01.description',
  },
  {
    id: 'other-outbound-modal-detail-align-pp-r01',
    date: '2026-11-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-modal-detail-align-pp-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-modal-detail-align-pp-r01.description',
  },
  {
    id: 'other-outbound-form-picker-order-r01',
    date: '2026-11-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-form-picker-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-form-picker-order-r01.description',
  },
  {
    id: 'other-outbound-line-warehouse-r01',
    date: '2026-11-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-line-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-line-warehouse-r01.description',
  },
  {
    id: 'other-outbound-kingdee-std-add3-r01',
    date: '2026-11-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-kingdee-std-add3-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-kingdee-std-add3-r01.description',
  },
  {
    id: 'production-picking-kingdee-add3-bizuser-r01',
    date: '2026-11-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-kingdee-add3-bizuser-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-kingdee-add3-bizuser-r01.description',
  },
  {
    id: 'document-push-persist-relation-before-submit-fail-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.document-push-persist-relation-before-submit-fail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-persist-relation-before-submit-fail-r01.description',
  },
  {
    id: 'production-picking-submit-audit-after-save-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-submit-audit-after-save-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-submit-audit-after-save-r01.description',
  },
  {
    id: 'production-picking-reject-std-billtype-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-reject-std-billtype-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-reject-std-billtype-r01.description',
  },
  {
    id: 'document-push-target-api-name-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-target-api-name-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-target-api-name-r01.description',
  },
  {
    id: 'finished-goods-kingdee-billtype-api-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finished-goods-kingdee-billtype-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-kingdee-billtype-api-r01.description',
  },
  {
    id: 'production-picking-kingdee-billtype-api-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-kingdee-billtype-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-kingdee-billtype-api-r01.description',
  },
  {
    id: 'production-picking-blank-header-fields-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-blank-header-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-blank-header-fields-r01.description',
  },
  {
    id: 'production-picking-uni-wh-dropdown-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-uni-wh-dropdown-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-uni-wh-dropdown-r01.description',
  },
  {
    id: 'customer-private-sea-admin-assign-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-private-sea-admin-assign-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-private-sea-admin-assign-r01.description',
  },
  {
    id: 'warelocareference-active-filter-fix-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warelocareference-active-filter-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warelocareference-active-filter-fix-r01.description',
  },
  {
    id: 'sales-delivery-manual-confirm-default-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-manual-confirm-default-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-manual-confirm-default-r01.description',
  },
  {
    id: 'purchase-receipt-push-warehouse-doc-first-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-push-warehouse-doc-first-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-push-warehouse-doc-first-r01.description',
  },
  {
    id: 'batch-inventory-query-batch-no-ellipsis-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.batch-inventory-query-batch-no-ellipsis-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.batch-inventory-query-batch-no-ellipsis-r01.description',
  },
  {
    id: 'material-sync-getmatinfo-fallback-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-getmatinfo-fallback-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-getmatinfo-fallback-r01.description',
  },
  {
    id: 'material-sync-inventory-info-sbd-path-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-inventory-info-sbd-path-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-inventory-info-sbd-path-r01.description',
  },
  {
    id: 'sync-mode-manual-force-r01',
    date: '2026-11-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sync-mode-manual-force-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-mode-manual-force-r01.description',
  },
  {
    id: 'material-sync-inventory-info-enablelot-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-inventory-info-enablelot-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-inventory-info-enablelot-r01.description',
  },
  {
    id: 'sync-mode-label-full-repull-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-mode-label-full-repull-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-mode-label-full-repull-r01.description',
  },
  {
    id: 'material-sync-batch-managed-write-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-batch-managed-write-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-batch-managed-write-r01.description',
  },
  {
    id: 'material-list-batch-managed-search-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-list-batch-managed-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-list-batch-managed-search-r01.description',
  },
  {
    id: 'warehouse-location-ref-sync-stream-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-location-ref-sync-stream-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-location-ref-sync-stream-r01.description',
  },
  {
    id: 'sync-run-history-trigger-kind-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-run-history-trigger-kind-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-run-history-trigger-kind-r01.description',
  },
  {
    id: 'warehouse-sync-bulk-stream-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-sync-bulk-stream-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-sync-bulk-stream-r01.description',
  },
  {
    id: 'warehouse-sync-audited-active-only-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-sync-audited-active-only-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-sync-audited-active-only-r01.description',
  },
  {
    id: 'sync-preview-cosmic-pagesize-cap-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-preview-cosmic-pagesize-cap-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-preview-cosmic-pagesize-cap-r01.description',
  },
  {
    id: 'kingdee-inventory-balance-preset-off-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-inventory-balance-preset-off-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-inventory-balance-preset-off-r01.description',
  },
  {
    id: 'purchase-order-inbound-query-api-off-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-inbound-query-api-off-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-inbound-query-api-off-r01.description',
  },
  {
    id: 'purchase-standard-asset-type-r01',
    date: '2026-11-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-standard-asset-type-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-standard-asset-type-r01.description',
  },
  {
    id: 'warehouse-customer-material-create-tracking-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-customer-material-create-tracking-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-customer-material-create-tracking-r01.description',
  },
  {
    id: 'warehouse-other-in-out-create-tracking-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-other-in-out-create-tracking-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-other-in-out-create-tracking-r01.description',
  },
  {
    id: 'warehouse-purchase-receipt-modal-batch-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-purchase-receipt-modal-batch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-purchase-receipt-modal-batch-r01.description',
  },
  {
    id: 'warehouse-po-pull-tracking-confirm-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-po-pull-tracking-confirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-po-pull-tracking-confirm-r01.description',
  },
  {
    id: 'warehouse-outsource-product-return-tracking-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-outsource-product-return-tracking-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-outsource-product-return-tracking-r01.description',
  },
  {
    id: 'warehouse-semi-finished-blank-create-r01',
    date: '2026-11-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-semi-finished-blank-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-semi-finished-blank-create-r01.description',
  },
  {
    id: 'warehouse-inbound-outsource-hub-confirm-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-inbound-outsource-hub-confirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-inbound-outsource-hub-confirm-r01.description',
  },
  {
    id: 'warehouse-purchase-return-pull-location-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-purchase-return-pull-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-purchase-return-pull-location-r01.description',
  },
  {
    id: 'warehouse-receipt-notice-edit-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-receipt-notice-edit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-receipt-notice-edit-r01.description',
  },
  {
    id: 'warehouse-purchase-return-confirm-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-purchase-return-confirm-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-purchase-return-confirm-r01.description',
  },
  {
    id: 'warehouse-material-return-tracking-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-material-return-tracking-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-material-return-tracking-r01.description',
  },
  {
    id: 'warehouse-material-borrow-batch-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-material-borrow-batch-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-material-borrow-batch-r01.description',
  },
  {
    id: 'warehouse-hub-outbound-edit-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hub-outbound-edit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-hub-outbound-edit-r01.description',
  },
  {
    id: 'warehouse-hub-outbound-confirm-detail-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hub-outbound-confirm-detail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-hub-outbound-confirm-detail-r01.description',
  },
  {
    id: 'warehouse-pull-tracking-batch-r03',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-pull-tracking-batch-r03.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-pull-tracking-batch-r03.description',
  },
  {
    id: 'warehouse-outbound-pull-edit-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-outbound-pull-edit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-outbound-pull-edit-r01.description',
  },
  {
    id: 'warehouse-pull-tracking-batch-r02',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-pull-tracking-batch-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-pull-tracking-batch-r02.description',
  },
  {
    id: 'warehouse-pull-tracking-batch-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-pull-tracking-batch-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-pull-tracking-batch-r01.description',
  },
  {
    id: 'warehouse-hub-confirm-minimal-popconfirm-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hub-confirm-minimal-popconfirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-hub-confirm-minimal-popconfirm-r01.description',
  },
  {
    id: 'warehouse-tracking-detail-edit-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-tracking-detail-edit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-tracking-detail-edit-r01.description',
  },
  {
    id: 'production-picking-blank-batch-serial-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-blank-batch-serial-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-blank-batch-serial-r01.description',
  },
  {
    id: 'production-picking-push-binding-route-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-push-binding-route-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-push-binding-route-r01.description',
  },
  {
    id: 'document-push-confirm-feedback-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-confirm-feedback-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-confirm-feedback-r01.description',
  },
  {
    id: 'production-picking-blank-create-r01',
    date: '2026-11-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-blank-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-blank-create-r01.description',
  },
  {
    id: 'production-inbound-blank-create-r01',
    date: '2026-11-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.production-inbound-blank-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-inbound-blank-create-r01.description',
  },
  {
    id: 'master-warehouse-list-code-asc-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.master-warehouse-list-code-asc-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.master-warehouse-list-code-asc-r01.description',
  },
  {
    id: 'mobile-tenant-login-jwt-r02',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-tenant-login-jwt-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-tenant-login-jwt-r02.description',
  },
  {
    id: 'work-order-finished-inbound-location-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-finished-inbound-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-finished-inbound-location-r01.description',
  },
  {
    id: 'api-library-related-document-tree-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.api-library-related-document-tree-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.api-library-related-document-tree-r01.description',
  },
  {
    id: 'api-library-related-document-type-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.api-library-related-document-type-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.api-library-related-document-type-r01.description',
  },
  {
    id: 'galaxy-material-group-bd-material-fieldkey-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.galaxy-material-group-bd-material-fieldkey-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.galaxy-material-group-bd-material-fieldkey-r01.description',
  },
  {
    id: 'api-tenant-code-unique-personalize-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.api-tenant-code-unique-personalize-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.api-tenant-code-unique-personalize-r01.description',
  },
  {
    id: 'galaxy-material-group-querygroupinfo-single-param-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.galaxy-material-group-querygroupinfo-single-param-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.galaxy-material-group-querygroupinfo-single-param-r01.description',
  },
  {
    id: 'material-group-infer-parent-by-code-r01',
    date: '2026-11-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-group-infer-parent-by-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-group-infer-parent-by-code-r01.description',
  },
  {
    id: 'api-test-needreturndata-table-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.api-test-needreturndata-table-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.api-test-needreturndata-table-r01.description',
  },
  {
    id: 'galaxy-material-group-querygroupinfo-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.galaxy-material-group-querygroupinfo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.galaxy-material-group-querygroupinfo-r01.description',
  },
  {
    id: 'connector-api-hard-delete-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.connector-api-hard-delete-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.connector-api-hard-delete-r01.description',
  },
  {
    id: 'sync-api-test-parity-upgrade-order-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-api-test-parity-upgrade-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-api-test-parity-upgrade-order-r01.description',
  },
  {
    id: 'material-group-sync-kingdee-error-unwrap-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-group-sync-kingdee-error-unwrap-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-group-sync-kingdee-error-unwrap-r01.description',
  },
  {
    id: 'kingdee-salout-operate-connection-retry-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-salout-operate-connection-retry-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-salout-operate-connection-retry-r01.description',
  },
  {
    id: 'kingdee-salout-batchsubmit-failcount-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-salout-batchsubmit-failcount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-salout-batchsubmit-failcount-r01.description',
  },
  {
    id: 'kingdee-salout-submit-audit-like-purin-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-salout-submit-audit-like-purin-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-salout-submit-audit-like-purin-r01.description',
  },
  {
    id: 'kingdee-salout-submit-audit-default-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-salout-submit-audit-default-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-salout-submit-audit-default-r01.description',
  },
  {
    id: 'sales-delivery-sync-binding-migration-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-sync-binding-migration-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-sync-binding-migration-r01.description',
  },
  {
    id: 'sales-delivery-confirm-receivable-tx-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-confirm-receivable-tx-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-confirm-receivable-tx-r01.description',
  },
  {
    id: 'sales-delivery-create-fifo-batch-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-create-fifo-batch-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-create-fifo-batch-r01.description',
  },
  {
    id: 'sales-delivery-create-batch-select-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-create-batch-select-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-create-batch-select-r01.description',
  },
  {
    id: 'material-list-search-batch-no-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-list-search-batch-no-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-list-search-batch-no-r01.description',
  },
  {
    id: 'other-inbound-reason-production-finished-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-inbound-reason-production-finished-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-inbound-reason-production-finished-r01.description',
  },
  {
    id: 'master-sync-galaxy-cosmic-audit-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-sync-galaxy-cosmic-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.master-sync-galaxy-cosmic-audit-r01.description',
  },
  {
    id: 'material-sync-zero-fetch-source-hint-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-zero-fetch-source-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-zero-fetch-source-hint-r01.description',
  },
  {
    id: 'kingdee-other-inbound-outinv-fallback-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-other-inbound-outinv-fallback-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kingdee-other-inbound-outinv-fallback-r01.description',
  },
  {
    id: 'other-inbound-confirm-batch-input-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-inbound-confirm-batch-input-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-inbound-confirm-batch-input-r01.description',
  },
  {
    id: 'other-inbound-confirm-preview-loop-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-inbound-confirm-preview-loop-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-inbound-confirm-preview-loop-r01.description',
  },
  {
    id: 'other-inbound-confirm-batch-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-inbound-confirm-batch-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-inbound-confirm-batch-r01.description',
  },
  {
    id: 'other-inbound-push-binding-route-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-inbound-push-binding-route-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-inbound-push-binding-route-r01.description',
  },
  {
    id: 'config-partner-price-order-string-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.config-partner-price-order-string-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.config-partner-price-order-string-r01.description',
  },
  {
    id: 'sales-delivery-confirm-batch-line-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-confirm-batch-line-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-confirm-batch-line-r01.description',
  },
  {
    id: 'kingdee-other-io-batch-submit-presets-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-other-io-batch-submit-presets-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-other-io-batch-submit-presets-r01.description',
  },
  {
    id: 'kingdee-otherout-billbatch-audit-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-otherout-billbatch-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-otherout-billbatch-audit-r01.description',
  },
  {
    id: 'kingdee-otherin-billbatch-audit-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-otherin-billbatch-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-otherin-billbatch-audit-r01.description',
  },
  {
    id: 'kingdee-pp-otherout-picker-save-r02',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-pp-otherout-picker-save-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-pp-otherout-picker-save-r02.description',
  },
  {
    id: 'kingdee-other-inbound-push-fields-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-other-inbound-push-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-other-inbound-push-fields-r01.description',
  },
  {
    id: 'other-expense-application-reference-load-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-application-reference-load-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-application-reference-load-r01.description',
  },
  {
    id: 'kingdee-push-submit-audit-null-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-push-submit-audit-null-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-push-submit-audit-null-r01.description',
  },
  {
    id: 'sales-order-push-binding-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-binding-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-push-binding-r01.description',
  },
  {
    id: 'sales-delivery-push-bind-confirm-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-push-bind-confirm-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-push-bind-confirm-r01.description',
  },
  {
    id: 'collab-function-category-presets-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.collab-function-category-presets-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.collab-function-category-presets-r01.description',
  },
  {
    id: 'collab-config-resource-categories-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.collab-config-resource-categories-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.collab-config-resource-categories-r01.description',
  },
  {
    id: 'header-user-trigger-no-warp-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.header-user-trigger-no-warp-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.header-user-trigger-no-warp-r01.description',
  },
  {
    id: 'kuaizhizao-system-documents-nav-single-align-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-nav-single-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-nav-single-align-r01.description',
  },
  {
    id: 'kuaizhizao-system-documents-detail-r01',
    date: '2026-11-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-detail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-detail-r01.description',
  },
  {
    id: 'kuaizhizao-system-documents-nav-filter-keep-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-nav-filter-keep-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-nav-filter-keep-r01.description',
  },
  {
    id: 'kuaizhizao-system-documents-three-bucket-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-three-bucket-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-three-bucket-r01.description',
  },
  {
    id: 'menu-sync-prompt-relax-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-relax-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-relax-r01.description',
  },
  {
    id: 'mobile-tenant-header-sync-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-tenant-header-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-tenant-header-sync-r01.description',
  },
  {
    id: 'sales-order-push-delivery-capability-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-delivery-capability-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-delivery-capability-r01.description',
  },
  {
    id: 'sales-order-push-shipment-notice-date-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-shipment-notice-date-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-shipment-notice-date-r01.description',
  },
  {
    id: 'uni-table-row-more-action-label-r01',
    date: '2026-11-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-table-row-more-action-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-table-row-more-action-label-r01.description',
  },
  {
    id: 'qms-system-document-circulation-tabs-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.qms-system-document-circulation-tabs-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.qms-system-document-circulation-tabs-r01.description',
  },
  {
    id: 'qms-system-documents-nav-layout-r01',
    date: '2026-11-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.qms-system-documents-nav-layout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.qms-system-documents-nav-layout-r01.description',
  },
  {
    id: 'qms-system-documents-nav-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.qms-system-documents-nav-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-system-documents-nav-r01.description',
  },
  {
    id: 'qms-internal-audit-annual-plans-menu-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-internal-audit-annual-plans-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.qms-internal-audit-annual-plans-menu-r01.description',
  },
  {
    id: 'qms-preset-ansiesd-s2020-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-preset-ansiesd-s2020-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-preset-ansiesd-s2020-r01.description',
  },
  {
    id: 'kuaiqms-inspection-plans-to-basic-data-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiqms-inspection-plans-to-basic-data-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiqms-inspection-plans-to-basic-data-r01.description',
  },
  {
    id: 'kuaiqms-qc-sop-menu-rename-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiqms-qc-sop-menu-rename-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiqms-qc-sop-menu-rename-r01.description',
  },
  {
    id: 'kuaiqms-qc-sop-to-basic-data-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiqms-qc-sop-to-basic-data-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiqms-qc-sop-to-basic-data-r01.description',
  },
  {
    id: 'payment-voucher-response-total-ge0-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-voucher-response-total-ge0-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-response-total-ge0-r01.description',
  },
  {
    id: 'sop-material-remote-search-no-limit-2000-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sop-material-remote-search-no-limit-2000-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sop-material-remote-search-no-limit-2000-r01.description',
  },
  {
    id: 'kuaiqms-qc-sop-to-inspection-docs-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiqms-qc-sop-to-inspection-docs-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiqms-qc-sop-to-inspection-docs-r01.description',
  },
  {
    id: 'qms-objectives-legal-external-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-objectives-legal-external-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-objectives-legal-external-r01.description',
  },
  {
    id: 'payment-document-relation-no-deleted-at-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-document-relation-no-deleted-at-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-document-relation-no-deleted-at-r01.description',
  },
  {
    id: 'qms-management-review-resolutions-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-management-review-resolutions-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-management-review-resolutions-r01.description',
  },
  {
    id: 'qms-corrective-actions-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-corrective-actions-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-corrective-actions-r01.description',
  },
  {
    id: 'qms-internal-audit-checklist-nc-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-internal-audit-checklist-nc-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-internal-audit-checklist-nc-r01.description',
  },
  {
    id: 'qms-system-document-circulation-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-system-document-circulation-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-system-document-circulation-r01.description',
  },
  {
    id: 'menu-sync-prompt-close-after-sync-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-close-after-sync-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-close-after-sync-r01.description',
  },
  {
    id: 'receipt-draft-shrink-after-receivable-settle-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.receipt-draft-shrink-after-receivable-settle-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.receipt-draft-shrink-after-receivable-settle-r01.description',
  },
  {
    id: 'payment-draft-shrink-after-payable-settle-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-draft-shrink-after-payable-settle-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-draft-shrink-after-payable-settle-r01.description',
  },
  {
    id: 'audit-hub-withdraw-revoke-mixup-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-hub-withdraw-revoke-mixup-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.audit-hub-withdraw-revoke-mixup-r01.description',
  },
  {
    id: 'partner-price-resolve-permission-arg-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-resolve-permission-arg-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-price-resolve-permission-arg-r01.description',
  },
  {
    id: 'price-book-effective-open-ended-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.price-book-effective-open-ended-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.price-book-effective-open-ended-r01.description',
  },
  {
    id: 'partner-price-tier-doc-resolve-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-tier-doc-resolve-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-price-tier-doc-resolve-r01.description',
  },
  {
    id: 'price-book-partner-code-optional-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.price-book-partner-code-optional-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.price-book-partner-code-optional-r01.description',
  },
  {
    id: 'payment-app-approval-completion-writeback-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-app-approval-completion-writeback-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-app-approval-completion-writeback-r01.description',
  },
  {
    id: 'common-list-audit-phase-pending-mine-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.common-list-audit-phase-pending-mine-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.common-list-audit-phase-pending-mine-r01.description',
  },
  {
    id: 'sales-list-audit-phase-pending-mine-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-list-audit-phase-pending-mine-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-list-audit-phase-pending-mine-r01.description',
  },
  {
    id: 'doc-list-audit-phase-pending-mine-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.doc-list-audit-phase-pending-mine-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.doc-list-audit-phase-pending-mine-r01.description',
  },
  {
    id: 'purchase-receipt-pay-mode-align-po-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-pay-mode-align-po-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-receipt-pay-mode-align-po-r01.description',
  },
  {
    id: 'po-detail-incl-amount-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-detail-incl-amount-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.po-detail-incl-amount-r01.description',
  },
  {
    id: 'warehouse-push-comment-mes-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-push-comment-mes-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-push-comment-mes-r01.description',
  },
  {
    id: 'purinbill-comment-mes-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purinbill-comment-mes-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purinbill-comment-mes-r01.description',
  },
  {
    id: 'purinbill-preset-keep-sample-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purinbill-preset-keep-sample-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purinbill-preset-keep-sample-r01.description',
  },
  {
    id: 'material-sync-enablelot-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-enablelot-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-sync-enablelot-r01.description',
  },
  {
    id: 'purchase-receipt-edit-uses-create-modal-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-edit-uses-create-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-edit-uses-create-modal-r01.description',
  },
  {
    id: 'purchase-receipt-confirm-push-error-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-confirm-push-error-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-confirm-push-error-r01.description',
  },
  {
    id: 'warehouse-location-dropdown-local-filter-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-location-dropdown-local-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-location-dropdown-local-filter-r01.description',
  },
  {
    id: 'partner-line-price-resolve-permission-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-line-price-resolve-permission-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-line-price-resolve-permission-r01.description',
  },
  {
    id: 'kingdee-purchase-receipt-audit-after-save-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-purchase-receipt-audit-after-save-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-purchase-receipt-audit-after-save-r01.description',
  },
  {
    id: 'kingdee-push-location-source-code-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-push-location-source-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-push-location-source-code-r01.description',
  },
  {
    id: 'inbound-purchase-edit-direct-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-purchase-edit-direct-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-purchase-edit-direct-r01.description',
  },
  {
    id: 'document-line-attachments-inline-r02',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-line-attachments-inline-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-line-attachments-inline-r02.description',
  },
  {
    id: 'document-line-material-attachments-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.document-line-material-attachments-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-line-material-attachments-r01.description',
  },
  {
    id: 'material-tracking-create-default-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-tracking-create-default-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-tracking-create-default-r01.description',
  },
  {
    id: 'partner-price-tier-enable-switch-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-tier-enable-switch-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-price-tier-enable-switch-r01.description',
  },
  {
    id: 'partner-price-tier-table-ui-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-tier-table-ui-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-price-tier-table-ui-r01.description',
  },
  {
    id: 'partner-price-tier-wrap-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-tier-wrap-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-price-tier-wrap-r01.description',
  },
  {
    id: 'partner-price-tier-import-returns-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-tier-import-returns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-price-tier-import-returns-r01.description',
  },
  {
    id: 'partner-price-tier-order-change-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-tier-order-change-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-price-tier-order-change-r01.description',
  },
  {
    id: 'partner-price-tier-sales-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-tier-sales-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-price-tier-sales-r01.description',
  },
  {
    id: 'partner-price-tier-purchase-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-tier-purchase-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-price-tier-purchase-r01.description',
  },
  {
    id: 'material-shortage-processing-resolve-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-shortage-processing-resolve-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-shortage-processing-resolve-r01.description',
  },
  {
    id: 'finance-pull-receipt-line-allocate-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-pull-receipt-line-allocate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-pull-receipt-line-allocate-r01.description',
  },
  {
    id: 'inventory-transfer-serial-numbers-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-transfer-serial-numbers-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-transfer-serial-numbers-r01.description',
  },
  {
    id: 'so-purchase-fulfill-link-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.so-purchase-fulfill-link-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.so-purchase-fulfill-link-r01.description',
  },
  {
    id: 'finance-center-default-connection-r01',
    date: '2026-11-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-center-default-connection-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-center-default-connection-r01.description',
  },
  {
    id: 'kuaioa-attendance-line-col-width-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-line-col-width-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-line-col-width-r01.description',
  },
  {
    id: 'kuaioa-attendance-list-line-scope-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-list-line-scope-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-list-line-scope-r01.description',
  },
  {
    id: 'kuaioa-payroll-hide-sign-col-screen-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-hide-sign-col-screen-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-hide-sign-col-screen-r01.description',
  },
  {
    id: 'kuaioa-payroll-import-template-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-import-template-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-import-template-r01.description',
  },
  {
    id: 'kuaioa-payroll-line-pay-method-label-r01',
    date: '2026-11-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-line-pay-method-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-line-pay-method-label-r01.description',
  },
  {
    id: 'kuaioa-payroll-pay-method-rules-r01',
    date: '2026-11-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-pay-method-rules-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-pay-method-rules-r01.description',
  },
  {
    id: 'kuaioa-payroll-column-source-tooltip-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-column-source-tooltip-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-column-source-tooltip-r01.description',
  },
  {
    id: 'kuaioa-payroll-detail-header-groups-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-detail-header-groups-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-detail-header-groups-r01.description',
  },
  {
    id: 'kuaioa-payroll-holiday-from-welfare-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-holiday-from-welfare-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-holiday-from-welfare-r01.description',
  },
  {
    id: 'kuaioa-payroll-haoligo-earning-columns-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-haoligo-earning-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-haoligo-earning-columns-r01.description',
  },
  {
    id: 'kuaioa-payroll-hide-post-wage-col-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-hide-post-wage-col-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-hide-post-wage-col-r01.description',
  },
  {
    id: 'kuaioa-payroll-detail-table-scroll-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-detail-table-scroll-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-detail-table-scroll-r01.description',
  },
  {
    id: 'kuaioa-payroll-detail-line-search-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-detail-line-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-detail-line-search-r01.description',
  },
  {
    id: 'kuaioa-payroll-hide-line-totals-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-hide-line-totals-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-hide-line-totals-r01.description',
  },
  {
    id: 'kuaioa-payroll-detail-seq-col-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-detail-seq-col-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-detail-seq-col-r01.description',
  },
  {
    id: 'kuaioa-attendance-fill-scroll-load-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-scroll-load-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-scroll-load-r01.description',
  },
  {
    id: 'kuaioa-attendance-fill-keyword-filter-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-keyword-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-keyword-filter-r01.description',
  },
  {
    id: 'kuaioa-attendance-fill-perf-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-perf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-perf-r01.description',
  },
  {
    id: 'kuaioa-attendance-fill-roster-search-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-roster-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-roster-search-r01.description',
  },
  {
    id: 'kuaioa-payroll-attendance-linkage-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-attendance-linkage-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-attendance-linkage-r01.description',
  },
  {
    id: 'kuaioa-attendance-menu-order-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-menu-order-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-menu-order-r01.description',
  },
  {
    id: 'kuaioa-payroll-reports-menu-group-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-reports-menu-group-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-reports-menu-group-r01.description',
  },
  {
    id: 'kuaioa-month-range-end-present-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-month-range-end-present-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-month-range-end-present-r01.description',
  },
  {
    id: 'kuaioa-month-field-range-r01',
    date: '2026-10-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-month-field-range-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-month-field-range-r01.description',
  },
  {
    id: 'process-route-step-over-report-create-wo-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.process-route-step-over-report-create-wo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-route-step-over-report-create-wo-r01.description',
  },
  {
    id: 'work-order-edit-over-report-unreported-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-edit-over-report-unreported-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-edit-over-report-unreported-r01.description',
  },
  {
    id: 'work-order-create-default-over-report-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-create-default-over-report-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-create-default-over-report-r01.description',
  },
  {
    id: 'operation-archive-over-report-create-wo-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.operation-archive-over-report-create-wo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.operation-archive-over-report-create-wo-r01.description',
  },
  {
    id: 'work-order-header-over-report-inherit-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-header-over-report-inherit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-header-over-report-inherit-r01.description',
  },
  {
    id: 'batching-manual-draft-delete-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.batching-manual-draft-delete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.batching-manual-draft-delete-r01.description',
  },
  {
    id: 'batching-manual-create-list-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.batching-manual-create-list-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.batching-manual-create-list-r01.description',
  },
  {
    id: 'equipment-repair-collab-reassign-r01',
    date: '2026-10-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-repair-collab-reassign-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-repair-collab-reassign-r01.description',
  },
  {
    id: 'rework-assign-and-exec-r01',
    date: '2026-10-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rework-assign-and-exec-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.rework-assign-and-exec-r01.description',
  },
  {
    id: 'status-report-prev-transfer-gate-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.status-report-prev-transfer-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.status-report-prev-transfer-gate-r01.description',
  },
  {
    id: 'backflush-report-deduct-idempotent-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.backflush-report-deduct-idempotent-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.backflush-report-deduct-idempotent-r01.description',
  },
  {
    id: 'wo-push-picking-backflush-reason-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wo-push-picking-backflush-reason-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wo-push-picking-backflush-reason-r01.description',
  },
  {
    id: 'bom-fabrication-manual-raw-linked-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-fabrication-manual-raw-linked-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-fabrication-manual-raw-linked-r01.description',
  },
  {
    id: 'mrp-numeric-overflow-20-6-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-numeric-overflow-20-6-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mrp-numeric-overflow-20-6-r01.description',
  },
  {
    id: 'demand-computation-push-wo-auto-r01',
    date: '2026-10-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-computation-push-wo-auto-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-computation-push-wo-auto-r01.description',
  },
  {
    id: 'api-request-db-timeout-worker-hang-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.api-request-db-timeout-worker-hang-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.api-request-db-timeout-worker-hang-r01.description',
  },
  {
    id: 'kingdee-warehouse-push-api-sample-data-dict-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kingdee-warehouse-push-api-sample-data-dict-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-warehouse-push-api-sample-data-dict-r01.description',
  },
  {
    id: 'mobile-approval-branch-decision-r01',
    date: '2026-10-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-branch-decision-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-approval-branch-decision-r01.description',
  },
  {
    id: 'user-list-oauth-bind-icons-r01',
    date: '2026-10-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.user-list-oauth-bind-icons-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.user-list-oauth-bind-icons-r01.description',
  },
  {
    id: 'approval-or-sign-notify-all-pending-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-or-sign-notify-all-pending-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-or-sign-notify-all-pending-r01.description',
  },
  {
    id: 'sync-cosmic-incremental-source-filter-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-cosmic-incremental-source-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-cosmic-incremental-source-filter-r01.description',
  },
  {
    id: 'wecom-same-corp-discover-bind-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-same-corp-discover-bind-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-same-corp-discover-bind-r01.description',
  },
  {
    id: 'wecom-workbench-path-entry-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-workbench-path-entry-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-workbench-path-entry-r01.description',
  },
  {
    id: 'sales-delivery-spec-date-filter-r01',
    date: '2026-10-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-spec-date-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-spec-date-filter-r01.description',
  },
  {
    id: 'purchase-receipt-edit-unidropdown-import-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-edit-unidropdown-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-edit-unidropdown-import-r01.description',
  },
  {
    id: 'outsource-order-revoke-release-r03',
    date: '2026-10-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-order-revoke-release-r03.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-order-revoke-release-r03.description',
  },
  {
    id: 'outsource-order-progress-row-actions-r02',
    date: '2026-10-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-order-progress-row-actions-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-order-progress-row-actions-r02.description',
  },
  {
    id: 'outsource-order-progress-actions-r01',
    date: '2026-10-30',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-order-progress-actions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-order-progress-actions-r01.description',
  },
  {
    id: 'outsource-order-list-no-row-drawer-r01',
    date: '2026-10-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-order-list-no-row-drawer-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-order-list-no-row-drawer-r01.description',
  },
  {
    id: 'outsource-order-lifecycle-next-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-order-lifecycle-next-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-order-lifecycle-next-r01.description',
  },
  {
    id: 'quality-auto-push-pr-after-iqc-r01',
    date: '2026-10-30',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.quality-auto-push-pr-after-iqc-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-auto-push-pr-after-iqc-r01.description',
  },
  {
    id: 'inbound-pull-iqc-scope-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-pull-iqc-scope-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inbound-pull-iqc-scope-r01.description',
  },
  {
    id: 'mobile-wecom-multi-app-tenant-r02',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-wecom-multi-app-tenant-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-wecom-multi-app-tenant-r02.description',
  },
  {
    id: 'finance-payment-account-group-dark-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-payment-account-group-dark-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-payment-account-group-dark-r01.description',
  },
  {
    id: 'warehouse-whole-location-auto-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-whole-location-auto-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-whole-location-auto-r01.description',
  },
  {
    id: 'purchase-push-settlement-gross-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-push-settlement-gross-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-push-settlement-gross-r01.description',
  },
  {
    id: 'other-expense-supplier-clear-no-receipt-modal-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.other-expense-supplier-clear-no-receipt-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-supplier-clear-no-receipt-modal-r01.description',
  },
  {
    id: 'sales-delivery-pull-location-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-pull-location-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-pull-location-r01.description',
  },
  {
    id: 'other-expense-employee-advance-toggle-r01',
    date: '2026-10-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-employee-advance-toggle-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-employee-advance-toggle-r01.description',
  },
  {
    id: 'other-expense-application-auto-submit-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-application-auto-submit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-application-auto-submit-r01.description',
  },
  {
    id: 'other-expense-application-form-slim-r01',
    date: '2026-10-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-application-form-slim-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-application-form-slim-r01.description',
  },
  {
    id: 'mobile-wecom-auto-login-hint-r01',
    date: '2026-10-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-wecom-auto-login-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-wecom-auto-login-hint-r01.description',
  },
  {
    id: 'dark-header-site-name-white-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dark-header-site-name-white-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dark-header-site-name-white-r01.description',
  },
  {
    id: 'inspection-plan-code-type-short-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-plan-code-type-short-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inspection-plan-code-type-short-r01.description',
  },
  {
    id: 'work-order-split-by-serial-r01',
    date: '2026-10-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-split-by-serial-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-split-by-serial-r01.description',
  },
  {
    id: 'work-order-list-sn-badge-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-list-sn-badge-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-list-sn-badge-r01.description',
  },
  {
    id: 'work-order-serial-manual-entry-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-serial-manual-entry-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-serial-manual-entry-r01.description',
  },
  {
    id: 'work-order-manual-no-roster-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-manual-no-roster-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-manual-no-roster-r01.description',
  },
  {
    id: 'material-source-card-dark-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-source-card-dark-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-source-card-dark-r01.description',
  },
  {
    id: 'shipment-notify-defer-location-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.shipment-notify-defer-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shipment-notify-defer-location-r01.description',
  },
  {
    id: 'kingdee-material-usable-alloc-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-material-usable-alloc-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kingdee-material-usable-alloc-r01.description',
  },
  {
    id: 'purchase-requisition-push-po-direct-create-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-push-po-direct-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-push-po-direct-create-r01.description',
  },
  {
    id: 'purchase-requisition-unit-inline-push-auto-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-unit-inline-push-auto-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-unit-inline-push-auto-r01.description',
  },
  {
    id: 'demand-push-pr-po-direct-create-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.demand-push-pr-po-direct-create-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.demand-push-pr-po-direct-create-r01.description',
  },
  {
    id: 'oqc-pull-preview-summarize-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.oqc-pull-preview-summarize-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.oqc-pull-preview-summarize-r01.description',
  },
  {
    id: 'slow-moving-stale-days-filter-r01',
    date: '2026-10-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.slow-moving-stale-days-filter-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.slow-moving-stale-days-filter-r01.description',
  },
  {
    id: 'master-sync-partner-active-flag-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-sync-partner-active-flag-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.master-sync-partner-active-flag-r01.description',
  },
  {
    id: 'mobile-wecom-multi-app-tenant-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-wecom-multi-app-tenant-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-wecom-multi-app-tenant-r01.description',
  },
  {
    id: 'mobile-wecom-oauth-redirect-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-wecom-oauth-redirect-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-wecom-oauth-redirect-r01.description',
  },
  {
    id: 'master-sync-org-scope-exact-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-sync-org-scope-exact-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.master-sync-org-scope-exact-r01.description',
  },
  {
    id: 'uni-wh-location-name-only-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-wh-location-name-only-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-wh-location-name-only-r01.description',
  },
  {
    id: 'purchase-receipt-batch-generate-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-batch-generate-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-receipt-batch-generate-r01.description',
  },
  {
    id: 'warehouse-batch-in-out-ux-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-batch-in-out-ux-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-batch-in-out-ux-r01.description',
  },
  {
    id: 'purchase-receipt-line-wh-dropdown-r02',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-line-wh-dropdown-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-line-wh-dropdown-r02.description',
  },
  {
    id: 'sales-delivery-auto-outbound-atomic-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-auto-outbound-atomic-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-auto-outbound-atomic-r01.description',
  },
  {
    id: 'other-outbound-current-stock-display-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-current-stock-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-current-stock-display-r01.description',
  },
  {
    id: 'purchase-receipt-line-wh-dropdown-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-line-wh-dropdown-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-line-wh-dropdown-r01.description',
  },
  {
    id: 'material-multi-unit-sync-r01',
    date: '2026-10-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-multi-unit-sync-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-multi-unit-sync-r01.description',
  },
  {
    id: 'batch-inventory-status-alert-fixed-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.batch-inventory-status-alert-fixed-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.batch-inventory-status-alert-fixed-r01.description',
  },
  {
    id: 'batch-inventory-shelf-life-column-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.batch-inventory-shelf-life-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.batch-inventory-shelf-life-column-r01.description',
  },
  {
    id: 'batch-inventory-shelf-life-expiry-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.batch-inventory-shelf-life-expiry-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.batch-inventory-shelf-life-expiry-r01.description',
  },
  {
    id: 'kingdee-push-source-location-code-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-push-source-location-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-push-source-location-code-r01.description',
  },
  {
    id: 'warehouse-list-area-location-count-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-list-area-location-count-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-list-area-location-count-r01.description',
  },
  {
    id: 'warelocareference-multi-wh-location-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warelocareference-multi-wh-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warelocareference-multi-wh-location-r01.description',
  },
  {
    id: 'warelocareference-upsert-location-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warelocareference-upsert-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warelocareference-upsert-location-r01.description',
  },
  {
    id: 'warelocareference-warehouse-number-batch-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warelocareference-warehouse-number-batch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warelocareference-warehouse-number-batch-r01.description',
  },
  {
    id: 'warehouse-orchestrated-sync-r01',
    date: '2026-10-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-orchestrated-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-orchestrated-sync-r01.description',
  },
  {
    id: 'cosmic-warelocareference-query-preset-r01',
    date: '2026-10-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-warelocareference-query-preset-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-warelocareference-query-preset-r01.description',
  },
  {
    id: 'storage-location-direct-warehouse-r01',
    date: '2026-10-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.storage-location-direct-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.storage-location-direct-warehouse-r01.description',
  },
  {
    id: 'cosmic-location-omit-empty-data-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-location-omit-empty-data-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-location-omit-empty-data-r01.description',
  },
  {
    id: 'master-data-drawing-menu-fileimage-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-data-drawing-menu-fileimage-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.master-data-drawing-menu-fileimage-r01.description',
  },
  {
    id: 'kingdee-warehouse-push-submit-flag-r01',
    date: '2026-10-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-warehouse-push-submit-flag-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-warehouse-push-submit-flag-r01.description',
  },
  {
    id: 'kingdee-otherout-picker-operatornumber-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-otherout-picker-operatornumber-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-otherout-picker-operatornumber-r01.description',
  },
  {
    id: 'kingdee-otherout-submit-audit-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-otherout-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-otherout-submit-audit-r01.description',
  },
  {
    id: 'cosmic-location-getlist-data-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-location-getlist-data-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-location-getlist-data-r01.description',
  },
  {
    id: 'kingdee-warehouse-push-mfg-r01',
    date: '2026-10-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-warehouse-push-mfg-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-warehouse-push-mfg-r01.description',
  },
  {
    id: 'other-expense-pull-i18n-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-pull-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-pull-i18n-r01.description',
  },
  {
    id: 'other-expense-pull-toolbar-fix-r01',
    date: '2026-10-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-pull-toolbar-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-pull-toolbar-fix-r01.description',
  },
  {
    id: 'other-expense-application-r01',
    date: '2026-10-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-application-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-application-r01.description',
  },
  {
    id: 'payment-voucher-batch-print-r01',
    date: '2026-10-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.payment-voucher-batch-print-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-batch-print-r01.description',
  },
  {
    id: 'supplier-po-header-defaults-r01',
    date: '2026-10-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-po-header-defaults-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-po-header-defaults-r01.description',
  },
  {
    id: 'warehouse-io-location-required-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-io-location-required-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-io-location-required-r01.description',
  },
  {
    id: 'payment-application-source-material-lines-r01',
    date: '2026-10-28',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-application-source-material-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-source-material-lines-r01.description',
  },
  {
    id: 'purchase-invoice-default-tax-inclusive-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-default-tax-inclusive-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-default-tax-inclusive-r01.description',
  },
  {
    id: 'partner-statement-uniaudit-r01',
    date: '2026-10-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-uniaudit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-uniaudit-r01.description',
  },
  {
    id: 'purchase-docs-header-department-r01',
    date: '2026-10-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-docs-header-department-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-docs-header-department-r01.description',
  },
  {
    id: 'tenant-selector-default-hover-divider-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.tenant-selector-default-hover-divider-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-selector-default-hover-divider-r01.description',
  },
  {
    id: 'kuaioa-payroll-help-button-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-help-button-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-help-button-r01.description',
  },
  {
    id: 'kuaioa-min-wage-period-basic-wage-r01',
    date: '2026-10-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-min-wage-period-basic-wage-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-min-wage-period-basic-wage-r01.description',
  },
  {
    id: 'kuaioa-leave-revoke-approved-flow-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-revoke-approved-flow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-revoke-approved-flow-r01.description',
  },
  {
    id: 'quotation-export-list-detail-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-export-list-detail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-export-list-detail-r01.description',
  },
  {
    id: 'po-requisition-handoff-materials-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-requisition-handoff-materials-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-requisition-handoff-materials-r01.description',
  },
  {
    id: 'print-partner-material-fields-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.print-partner-material-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.print-partner-material-fields-r01.description',
  },
  {
    id: 'sales-order-code-rename-order-name-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-code-rename-order-name-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-code-rename-order-name-r01.description',
  },
  {
    id: 'cosmic-location-getlist-missing-data-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-location-getlist-missing-data-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-location-getlist-missing-data-r01.description',
  },
  {
    id: 'data-backup-restore-soft-fk-prefix-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.data-backup-restore-soft-fk-prefix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-restore-soft-fk-prefix-r01.description',
  },
  {
    id: 'work-group-performance-weight-avg-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-group-performance-weight-avg-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-group-performance-weight-avg-r01.description',
  },
  {
    id: 'cosmic-customer-getcustomer-test-import-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-customer-getcustomer-test-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-customer-getcustomer-test-import-r01.description',
  },
  {
    id: 'shipment-notice-item-deleted-at-filter-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.shipment-notice-item-deleted-at-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shipment-notice-item-deleted-at-filter-r01.description',
  },
  {
    id: 'sidebar-menu-morphicons-hover-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sidebar-menu-morphicons-hover-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sidebar-menu-morphicons-hover-r01.description',
  },
  {
    id: 'shipment-notify-inventory-detail-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.shipment-notify-inventory-detail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shipment-notify-inventory-detail-r01.description',
  },
  {
    id: 'outbound-confirm-stock-follow-line-wh-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-confirm-stock-follow-line-wh-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-confirm-stock-follow-line-wh-r01.description',
  },
  {
    id: 'uni-push-go-to-list-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-push-go-to-list-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-push-go-to-list-r01.description',
  },
  {
    id: 'sales-order-push-show-shipment-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-show-shipment-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-show-shipment-r01.description',
  },
  {
    id: 'sales-customer-relations-menu-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-customer-relations-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-customer-relations-menu-r01.description',
  },
  {
    id: 'sales-order-review-status-draft-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-review-status-draft-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-review-status-draft-r01.description',
  },
  {
    id: 'tenant-login-ask-each-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-login-ask-each-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-login-ask-each-r01.description',
  },
  {
    id: 'tenant-selector-login-default-r01',
    date: '2026-10-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-selector-login-default-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-selector-login-default-r01.description',
  },
  {
    id: 'purchase-requisition-page-tdz-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-page-tdz-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-page-tdz-r01.description',
  },
  {
    id: 'uni-import-skip-ghost-sparse-rows-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-import-skip-ghost-sparse-rows-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-import-skip-ghost-sparse-rows-r01.description',
  },
  {
    id: 'login-dev-unlock-entry-removed-r01',
    date: '2026-10-28',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.login-dev-unlock-entry-removed-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.login-dev-unlock-entry-removed-r01.description',
  },
  {
    id: 'customer-prepayment-apply-receivable-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-prepayment-apply-receivable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-prepayment-apply-receivable-r01.description',
  },
  {
    id: 'sales-invoice-create-api-path-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-invoice-create-api-path-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-invoice-create-api-path-r01.description',
  },
  {
    id: 'unsubmitted-doc-review-draft-delete-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unsubmitted-doc-review-draft-delete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unsubmitted-doc-review-draft-delete-r01.description',
  },
  {
    id: 'sales-return-offset-receivable-revert-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-return-offset-receivable-revert-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-return-offset-receivable-revert-r01.description',
  },
  {
    id: 'receipt-search-settlement-type-i18n-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.receipt-search-settlement-type-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-search-settlement-type-i18n-r01.description',
  },
  {
    id: 'receipt-pull-receivables-multi-preview-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.receipt-pull-receivables-multi-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-pull-receivables-multi-preview-r01.description',
  },
  {
    id: 'receivable-pull-sd-multi-same-customer-r01',
    date: '2026-10-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.receivable-pull-sd-multi-same-customer-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receivable-pull-sd-multi-same-customer-r01.description',
  },
  {
    id: 'outbound-confirm-document-date-today-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-confirm-document-date-today-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-confirm-document-date-today-r01.description',
  },
  {
    id: 'sales-delivery-edit-document-date-today-r01',
    date: '2026-10-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-document-date-today-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-edit-document-date-today-r01.description',
  },
  {
    id: 'sales-delivery-pull-require-warehouse-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-pull-require-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-pull-require-warehouse-r01.description',
  },
  {
    id: 'fix-quotation-so-handoff-datepicker-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fix-quotation-so-handoff-datepicker-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fix-quotation-so-handoff-datepicker-r01.description',
  },
  {
    id: 'document-flow-handoff-dc-wo-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-dc-wo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-dc-wo-r01.description',
  },
  {
    id: 'document-flow-handoff-so-purchase-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-so-purchase-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-so-purchase-r01.description',
  },
  {
    id: 'document-flow-handoff-replenishment-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-replenishment-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-replenishment-r01.description',
  },
  {
    id: 'document-flow-handoff-demand-po-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-demand-po-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-demand-po-r01.description',
  },
  {
    id: 'document-flow-handoff-demand-pr-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-demand-pr-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-demand-pr-r01.description',
  },
  {
    id: 'document-flow-handoff-inquiry-po-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-inquiry-po-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-inquiry-po-r01.description',
  },
  {
    id: 'document-flow-handoff-requisition-inquiry-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-requisition-inquiry-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-requisition-inquiry-r01.description',
  },
  {
    id: 'document-flow-handoff-requisition-po-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-requisition-po-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-requisition-po-r01.description',
  },
  {
    id: 'document-flow-handoff-sales-review-so-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-sales-review-so-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-sales-review-so-r01.description',
  },
  {
    id: 'document-flow-handoff-contract-so-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-contract-so-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-contract-so-r01.description',
  },
  {
    id: 'document-flow-handoff-quotation-sales-review-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-quotation-sales-review-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-quotation-sales-review-r01.description',
  },
  {
    id: 'document-flow-handoff-quotation-so-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-flow-handoff-quotation-so-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-flow-handoff-quotation-so-r01.description',
  },
  {
    id: 'sales-doc-batch-pick-partner-material-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-doc-batch-pick-partner-material-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-doc-batch-pick-partner-material-r01.description',
  },
  {
    id: 'inbound-confirm-preview-material-meta-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-confirm-preview-material-meta-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-confirm-preview-material-meta-r01.description',
  },
  {
    id: 'gl-trial-balance-leaf-totals-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-trial-balance-leaf-totals-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-trial-balance-leaf-totals-r01.description',
  },
  {
    id: 'gl-opening-balance-missing-cash-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-opening-balance-missing-cash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-opening-balance-missing-cash-r01.description',
  },
  {
    id: 'shipment-notice-reference-display-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.shipment-notice-reference-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shipment-notice-reference-display-r01.description',
  },
  {
    id: 'sales-delivery-split-by-warehouse-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-delivery-split-by-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-split-by-warehouse-r01.description',
  },
  {
    id: 'uni-wh-dropdown-stock-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-wh-dropdown-stock-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-wh-dropdown-stock-r01.description',
  },
  {
    id: 'sales-delivery-create-line-warehouse-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-create-line-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-create-line-warehouse-r01.description',
  },
  {
    id: 'sales-order-code-lock-clear-tip-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-code-lock-clear-tip-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-code-lock-clear-tip-r01.description',
  },
  {
    id: 'sales-delivery-cosmic-audit-keys-id-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-cosmic-audit-keys-id-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-cosmic-audit-keys-id-r01.description',
  },
  {
    id: 'storage-location-dropdown-unbound-cosmic-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.storage-location-dropdown-unbound-cosmic-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.storage-location-dropdown-unbound-cosmic-r01.description',
  },
  {
    id: 'sales-delivery-line-warehouse-location-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-line-warehouse-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-line-warehouse-location-r01.description',
  },
  {
    id: 'sales-delivery-edit-header-form-align-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-header-form-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-edit-header-form-align-r01.description',
  },
  {
    id: 'sync-mode-manual-incremental-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sync-mode-manual-incremental-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-mode-manual-incremental-r01.description',
  },
  {
    id: 'inventory-sync-split-by-location-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-sync-split-by-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-sync-split-by-location-r01.description',
  },
  {
    id: 'storage-location-sync-from-source-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.storage-location-sync-from-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.storage-location-sync-from-source-r01.description',
  },
  {
    id: 'storage-location-unbind-area-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.storage-location-unbind-area-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.storage-location-unbind-area-r01.description',
  },
  {
    id: 'kingdee-cosmic-location-getlist-preset-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-location-getlist-preset-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-location-getlist-preset-r01.description',
  },
  {
    id: 'kingdee-cosmic-operate-body-map-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-operate-body-map-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-operate-body-map-r01.description',
  },
  {
    id: 'sales-delivery-edit-material-hydrate-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-material-hydrate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-edit-material-hydrate-r01.description',
  },
  {
    id: 'sales-delivery-push-billtype-not-purchase-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-push-billtype-not-purchase-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-push-billtype-not-purchase-r01.description',
  },
  {
    id: 'sales-delivery-exratetable-ert01-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-exratetable-ert01-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-exratetable-ert01-r01.description',
  },
  {
    id: 'sales-delivery-list-material-preview-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-list-material-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-list-material-preview-r01.description',
  },
  {
    id: 'sales-delivery-kingdee-settle-currency-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-kingdee-settle-currency-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-kingdee-settle-currency-r01.description',
  },
  {
    id: 'customer-sync-bulk-write-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.customer-sync-bulk-write-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-sync-bulk-write-r01.description',
  },
  {
    id: 'wecom-approval-card-mobile-h5-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-approval-card-mobile-h5-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-approval-card-mobile-h5-r01.description',
  },
  {
    id: 'material-sync-org-scope-page-active-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-org-scope-page-active-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-org-scope-page-active-r01.description',
  },
  {
    id: 'remove-cosmic-gmc-goods-class-preset-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.remove-cosmic-gmc-goods-class-preset-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.remove-cosmic-gmc-goods-class-preset-r01.description',
  },
  {
    id: 'sales-delivery-push-submit-audit-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-push-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-push-submit-audit-r01.description',
  },
  {
    id: 'customer-sync-getcustomer-custom-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.customer-sync-getcustomer-custom-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-sync-getcustomer-custom-r01.description',
  },
  {
    id: 'gl-opening-balance-clear-zero-save-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-opening-balance-clear-zero-save-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-opening-balance-clear-zero-save-r01.description',
  },
  {
    id: 'connector-secret-keep-on-edit-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.connector-secret-keep-on-edit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.connector-secret-keep-on-edit-r01.description',
  },
  {
    id: 'wecom-connector-public-base-url-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-connector-public-base-url-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-connector-public-base-url-r01.description',
  },
  {
    id: 'tenant-bootstrap-completed-flag-race-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-bootstrap-completed-flag-race-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-bootstrap-completed-flag-race-r01.description',
  },
  {
    id: 'material-sync-request-body-none-merge-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-request-body-none-merge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-request-body-none-merge-r01.description',
  },
  {
    id: 'other-expense-link-purchase-receipt-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-link-purchase-receipt-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-link-purchase-receipt-r01.description',
  },
  {
    id: 'other-expense-advance-payee-dept-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-advance-payee-dept-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-advance-payee-dept-r01.description',
  },
  {
    id: 'misc-voucher-approve-payable-tx-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.misc-voucher-approve-payable-tx-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.misc-voucher-approve-payable-tx-r01.description',
  },
  {
    id: 'partner-statement-pdf-playwright-path-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-pdf-playwright-path-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-pdf-playwright-path-r01.description',
  },
  {
    id: 'purchase-invoice-gl-tax-orm-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-gl-tax-orm-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-invoice-gl-tax-orm-r01.description',
  },
  {
    id: 'purchase-invoice-pull-occupied-i18n-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-occupied-i18n-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-occupied-i18n-r01.description',
  },
  {
    id: 'payment-app-unpost-rollback-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-app-unpost-rollback-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-app-unpost-rollback-r01.description',
  },
  {
    id: 'payment-require-voucher-persist-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-require-voucher-persist-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-require-voucher-persist-r01.description',
  },
  {
    id: 'other-inbound-kingdee-push-bind-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-inbound-kingdee-push-bind-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-inbound-kingdee-push-bind-r01.description',
  },
  {
    id: 'other-outbound-kingdee-header-fields-r01',
    date: '2026-10-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-kingdee-header-fields-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-outbound-kingdee-header-fields-r01.description',
  },
  {
    id: 'other-outbound-push-bind-confirm-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-push-bind-confirm-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-outbound-push-bind-confirm-r01.description',
  },
  {
    id: 'other-outbound-confirm-batch-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-confirm-batch-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-outbound-confirm-batch-r01.description',
  },
  {
    id: 'kingdee-other-outbound-pick-header-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-other-outbound-pick-header-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kingdee-other-outbound-pick-header-r01.description',
  },
  {
    id: 'document-push-api-list-unified-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-api-list-unified-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.document-push-api-list-unified-r01.description',
  },
  {
    id: 'other-outbound-manual-confirm-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-manual-confirm-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.other-outbound-manual-confirm-r01.description',
  },
  {
    id: 'uni-input-number-select-on-focus-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-input-number-select-on-focus-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-input-number-select-on-focus-r01.description',
  },
  {
    id: 'other-outbound-reason-type-label-r01',
    date: '2026-10-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-reason-type-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-reason-type-label-r01.description',
  },
  {
    id: 'kingdee-im-outbound-submit-audit-r01',
    date: '2026-10-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-im-outbound-submit-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-im-outbound-submit-audit-r01.description',
  },
  {
    id: 'kingdee-other-outbound-push-r01',
    date: '2026-10-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-other-outbound-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-other-outbound-push-r01.description',
  },
  {
    id: 'sales-delivery-blank-create-r01',
    date: '2026-10-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-blank-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-blank-create-r01.description',
  },
  {
    id: 'sync-run-log-orm-baseline-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-run-log-orm-baseline-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-run-log-orm-baseline-r01.description',
  },
  {
    id: 'inventory-avbqty-shownumber-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-avbqty-shownumber-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-avbqty-shownumber-r01.description',
  },
  {
    id: 'supplier-sync-bulk-write-r01',
    date: '2026-10-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-sync-bulk-write-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-sync-bulk-write-r01.description',
  },
  {
    id: 'supplier-sync-getsupplier-path-fix-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-sync-getsupplier-path-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-sync-getsupplier-path-fix-r01.description',
  },
  {
    id: 'supplier-sync-getsupplier-custom-r01',
    date: '2026-10-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-sync-getsupplier-custom-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-sync-getsupplier-custom-r01.description',
  },
  {
    id: 'supplier-sync-cosmic-org-scope-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-sync-cosmic-org-scope-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-sync-cosmic-org-scope-r01.description',
  },
  {
    id: 'material-sync-cosmic-active-filter-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-cosmic-active-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-cosmic-active-filter-r01.description',
  },
  {
    id: 'material-sync-zero-fetch-guard-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-zero-fetch-guard-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-zero-fetch-guard-r01.description',
  },
  {
    id: 'uni-import-toolbar-icon-only-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-import-toolbar-icon-only-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-import-toolbar-icon-only-r01.description',
  },
  {
    id: 'sync-from-source-run-history-all-r01',
    date: '2026-10-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-from-source-run-history-all-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-from-source-run-history-all-r01.description',
  },
  {
    id: 'warehouse-sync-run-history-api-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-sync-run-history-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-sync-run-history-api-r01.description',
  },
  {
    id: 'warehouse-sync-run-history-tab-r01',
    date: '2026-10-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-sync-run-history-tab-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-sync-run-history-tab-r01.description',
  },
  {
    id: 'inspection-plan-gb2828-sampling-r01',
    date: '2026-10-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-plan-gb2828-sampling-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-plan-gb2828-sampling-r01.description',
  },
  {
    id: 'inspection-plan-code-by-type-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-plan-code-by-type-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-plan-code-by-type-r01.description',
  },
  {
    id: 'document-push-pending-preview-ready-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-pending-preview-ready-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-pending-preview-ready-r01.description',
  },
  {
    id: 'document-push-hint-no-vendor-r01',
    date: '2026-10-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-hint-no-vendor-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-hint-no-vendor-r01.description',
  },
  {
    id: 'sync-push-hub-run-history-tab-r01',
    date: '2026-10-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sync-push-hub-run-history-tab-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-push-hub-run-history-tab-r01.description',
  },
  {
    id: 'app-conn-load-api-presets-overflow-r01',
    date: '2026-10-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.app-conn-load-api-presets-overflow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-conn-load-api-presets-overflow-r01.description',
  },
  {
    id: 'inventory-cost-resolve-costing-warehouses-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-cost-resolve-costing-warehouses-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-cost-resolve-costing-warehouses-r01.description',
  },
  {
    id: 'material-form-hide-default-supplier-prop-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-form-hide-default-supplier-prop-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-form-hide-default-supplier-prop-r01.description',
  },
  {
    id: 'sales-contract-create-staticmethod-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-contract-create-staticmethod-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-contract-create-staticmethod-r01.description',
  },
  {
    id: 'material-unit-select-no-limit-2000-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-unit-select-no-limit-2000-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-unit-select-no-limit-2000-r01.description',
  },
  {
    id: 'cosmic-warehouse-getlist-org-priority-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-warehouse-getlist-org-priority-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-warehouse-getlist-org-priority-r01.description',
  },
  {
    id: 'cosmic-warehouse-basedata-query-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-warehouse-basedata-query-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-warehouse-basedata-query-r01.description',
  },
  {
    id: 'cosmic-warehouse-612-preview-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-warehouse-612-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-warehouse-612-preview-r01.description',
  },
  {
    id: 'purchase-receipt-external-push-gate-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-external-push-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-external-push-gate-r01.description',
  },
  {
    id: 'purchase-receipt-kingdee-doc-fields-r01',
    date: '2026-10-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-doc-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-doc-fields-r01.description',
  },
  {
    id: 'purchase-receipt-blank-create-po-fk-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-blank-create-po-fk-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-blank-create-po-fk-r01.description',
  },
  {
    id: 'purchase-center-overdue-count-504-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-center-overdue-count-504-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-center-overdue-count-504-r01.description',
  },
  {
    id: 'purchase-receipt-auto-push-binding-r01',
    date: '2026-10-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-auto-push-binding-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-auto-push-binding-r01.description',
  },
  {
    id: 'cosmic-purinbill-add2-acceptor-r01',
    date: '2026-10-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-purinbill-add2-acceptor-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-purinbill-add2-acceptor-r01.description',
  },
  {
    id: 'mobile-equipment-photo-preview-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-equipment-photo-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-equipment-photo-preview-r01.description',
  },
  {
    id: 'cosmic-outbound-api-sync-direction-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-outbound-api-sync-direction-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-outbound-api-sync-direction-r01.description',
  },
  {
    id: 'cosmic-inventory-balance-inbound-r01',
    date: '2026-10-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-inventory-balance-inbound-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-inventory-balance-inbound-r01.description',
  },
  {
    id: 'finance-sales-delivery-confirm-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-sales-delivery-confirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-sales-delivery-confirm-r01.description',
  },
  {
    id: 'finance-prepay-receivable-settlement-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-prepay-receivable-settlement-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-prepay-receivable-settlement-r01.description',
  },
  {
    id: 'config-center-notification-advanced-search-r01',
    date: '2026-10-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-notification-advanced-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.config-center-notification-advanced-search-r01.description',
  },
  {
    id: 'approval-wecom-sync-config-r01',
    date: '2026-10-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-wecom-sync-config-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-wecom-sync-config-r01.description',
  },
  {
    id: 'kuaioa-reward-performance-score-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-reward-performance-score-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-reward-performance-score-r01.description',
  },
  {
    id: 'kuaioa-living-payout-permission-split-r02',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-living-payout-permission-split-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-living-payout-permission-split-r02.description',
  },
  {
    id: 'kuaioa-employee-movement-recipient-r02',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-movement-recipient-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-movement-recipient-r02.description',
  },
  {
    id: 'kuaioa-leave-pending-approvers-work-injury-r02',
    date: '2026-10-26',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-pending-approvers-work-injury-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-pending-approvers-work-injury-r02.description',
  },
  {
    id: 'po-prepayment-auto-apply-settle-tx-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-prepayment-auto-apply-settle-tx-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-prepayment-auto-apply-settle-tx-r01.description',
  },
  {
    id: 'payment-advance-records-audit-cols-r01',
    date: '2026-10-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-advance-records-audit-cols-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-advance-records-audit-cols-r01.description',
  },
  {
    id: 'po-prepayment-header-milestone-wipe-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-prepayment-header-milestone-wipe-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-prepayment-header-milestone-wipe-r01.description',
  },
  {
    id: 'po-prepayment-apply-confirm-hook-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-prepayment-apply-confirm-hook-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-prepayment-apply-confirm-hook-r01.description',
  },
  {
    id: 'finance-fund-transfer-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.finance-fund-transfer-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-fund-transfer-r01.description',
  },
  {
    id: 'kuaizhizao-iqc-feedback-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-iqc-feedback-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-iqc-feedback-r01.description',
  },
  {
    id: 'kuaiplm-prototype-build-sheet-code-rule-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-prototype-build-sheet-code-rule-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-prototype-build-sheet-code-rule-r01.description',
  },
  {
    id: 'tenant-show-pro-badge-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-show-pro-badge-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tenant-show-pro-badge-r01.description',
  },
  {
    id: 'finance-refund-list-batch-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-refund-list-batch-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-refund-list-batch-r01.description',
  },
  {
    id: 'po-prepayment-auto-apply-payable-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.po-prepayment-auto-apply-payable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-prepayment-auto-apply-payable-r01.description',
  },
  {
    id: 'payable-red-amount-schema-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payable-red-amount-schema-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payable-red-amount-schema-r01.description',
  },
  {
    id: 'payment-application-linked-payment-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-linked-payment-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-linked-payment-r01.description',
  },
  {
    id: 'payment-print-api-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-print-api-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-print-api-r01.description',
  },
  {
    id: 'payment-form-account-sections-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-form-account-sections-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-form-account-sections-r01.description',
  },
  {
    id: 'payment-employee-advance-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.payment-employee-advance-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-employee-advance-r01.description',
  },
  {
    id: 'payment-counterparty-account-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-counterparty-account-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-counterparty-account-r01.description',
  },
  {
    id: 'purchase-requisition-form-field-settings-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-form-field-settings-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-form-field-settings-r01.description',
  },
  {
    id: 'purchase-requisition-name-field-restore-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-name-field-restore-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-name-field-restore-r01.description',
  },
  {
    id: 'tool-mold-repair-complete-lines-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.tool-mold-repair-complete-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tool-mold-repair-complete-lines-r01.description',
  },
  {
    id: 'tool-mold-maintenance-complete-lines-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.tool-mold-maintenance-complete-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tool-mold-maintenance-complete-lines-r01.description',
  },
  {
    id: 'tool-ops-in-progress-complete-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tool-ops-in-progress-complete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tool-ops-in-progress-complete-r01.description',
  },
  {
    id: 'purchase-return-red-payable-negative-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-return-red-payable-negative-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-red-payable-negative-r01.description',
  },
  {
    id: 'payment-application-draft-delete-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-application-draft-delete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-draft-delete-r01.description',
  },
  {
    id: 'purchase-mgmt-pull-document-date-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-mgmt-pull-document-date-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-mgmt-pull-document-date-r01.description',
  },
  {
    id: 'material-stacked-copy-follow-code-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.material-stacked-copy-follow-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-stacked-copy-follow-code-r01.description',
  },
  {
    id: 'app-center-reset-data-master-data-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.app-center-reset-data-master-data-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-center-reset-data-master-data-r01.description',
  },
  {
    id: 'app-center-reset-data-modules-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.app-center-reset-data-modules-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-center-reset-data-modules-r01.description',
  },
  {
    id: 'app-center-reset-data-scopes-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.app-center-reset-data-scopes-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-center-reset-data-scopes-r01.description',
  },
  {
    id: 'pull-query-document-date-sort-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.pull-query-document-date-sort-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.pull-query-document-date-sort-r01.description',
  },
  {
    id: 'app-connector-wecom-guide-spacing-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.app-connector-wecom-guide-spacing-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-connector-wecom-guide-spacing-r01.description',
  },
  {
    id: 'app-connector-wecom-guide-order-r01',
    date: '2026-10-25',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.app-connector-wecom-guide-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-connector-wecom-guide-order-r01.description',
  },
  {
    id: 'app-connector-wecom-copy-i18n-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.app-connector-wecom-copy-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-connector-wecom-copy-i18n-r01.description',
  },
  {
    id: 'document-relation-target-id-bigint-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.document-relation-target-id-bigint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-relation-target-id-bigint-r01.description',
  },
  {
    id: 'kuaizhizao-api-gate-delivery-fai-harden-r01',
    date: '2026-10-25',
    type: 'security',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-api-gate-delivery-fai-harden-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-api-gate-delivery-fai-harden-r01.description',
  },
  {
    id: 'quality-inspection-center-osqc-patrol-kpi-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-inspection-center-osqc-patrol-kpi-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-center-osqc-patrol-kpi-r01.description',
  },
  {
    id: 'quality-qc-sop-menu-iso-clauses-redirect-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-qc-sop-menu-iso-clauses-redirect-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-qc-sop-menu-iso-clauses-redirect-r01.description',
  },
  {
    id: 'quality-outsource-patrol-detail-drawer-align-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-outsource-patrol-detail-drawer-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-outsource-patrol-detail-drawer-align-r01.description',
  },
  {
    id: 'quality-complaint-fuzzy-master-select-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-complaint-fuzzy-master-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-complaint-fuzzy-master-select-r01.description',
  },
  {
    id: 'fai-order-form-fuzzy-select-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.fai-order-form-fuzzy-select-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fai-order-form-fuzzy-select-r01.description',
  },
  {
    id: 'fai-order-edit-form-refill-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fai-order-edit-form-refill-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fai-order-edit-form-refill-r01.description',
  },
  {
    id: 'stocktaking-deficit-kingdee-cosmic-push-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.stocktaking-deficit-kingdee-cosmic-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.stocktaking-deficit-kingdee-cosmic-push-r01.description',
  },
  {
    id: 'stocktaking-surplus-kingdee-cosmic-push-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.stocktaking-surplus-kingdee-cosmic-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.stocktaking-surplus-kingdee-cosmic-push-r01.description',
  },
  {
    id: 'other-outbound-kingdee-cosmic-push-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.other-outbound-kingdee-cosmic-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-kingdee-cosmic-push-r01.description',
  },
  {
    id: 'sales-delivery-kingdee-cosmic-push-r01',
    date: '2026-10-25',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-delivery-kingdee-cosmic-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-kingdee-cosmic-push-r01.description',
  },
  {
    id: 'cosmic-warehouse-getlist-sync-r01',
    date: '2026-10-25',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.cosmic-warehouse-getlist-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-warehouse-getlist-sync-r01.description',
  },
  {
    id: 'purchase-receipt-kingdee-cosmic-push-r01',
    date: '2026-10-24',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-cosmic-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-kingdee-cosmic-push-r01.description',
  },
  {
    id: 'mold-tool-followup-ops-r01',
    date: '2026-10-24',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mold-tool-followup-ops-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mold-tool-followup-ops-r01.description',
  },
  {
    id: 'material-default-supplier-field-perm-r01',
    date: '2026-10-24',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.material-default-supplier-field-perm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-default-supplier-field-perm-r01.description',
  },
  {
    id: 'equipment-repair-three-timestamps-r01',
    date: '2026-10-24',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.equipment-repair-three-timestamps-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-repair-three-timestamps-r01.description',
  },
  {
    id: 'spot-check-inspector-multi-r01',
    date: '2026-10-24',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.spot-check-inspector-multi-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.spot-check-inspector-multi-r01.description',
  },
  {
    id: 'equipment-ledger-plant-column-r01',
    date: '2026-10-24',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.equipment-ledger-plant-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-ledger-plant-column-r01.description',
  },
  {
    id: 'tool-ledger-inventory-columns-r01',
    date: '2026-10-24',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.tool-ledger-inventory-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tool-ledger-inventory-columns-r01.description',
  },
  {
    id: 'payment-application-row-delete-action-r01',
    date: '2026-10-24',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-application-row-delete-action-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-row-delete-action-r01.description',
  },
  {
    id: 'purchase-order-default-tax-inclusive-supplier-rate-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-order-default-tax-inclusive-supplier-rate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-default-tax-inclusive-supplier-rate-r01.description',
  },
  {
    id: 'purchase-order-row-delete-action-visible-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-order-row-delete-action-visible-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-row-delete-action-visible-r01.description',
  },
  {
    id: 'purchase-order-pull-requisition-date-applicant-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-order-pull-requisition-date-applicant-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-pull-requisition-date-applicant-r01.description',
  },
  {
    id: 'equipment-status-monitor-ledger-align-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-status-monitor-ledger-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-status-monitor-ledger-align-r01.description',
  },
  {
    id: 'measuring-calibration-edit-form-prefill-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.measuring-calibration-edit-form-prefill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.measuring-calibration-edit-form-prefill-r01.description',
  },
  {
    id: 'calibration-certificate-image-preview-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.calibration-certificate-image-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.calibration-certificate-image-preview-r01.description',
  },
  {
    id: 'equipment-repair-arrive-reuse-open-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-repair-arrive-reuse-open-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-repair-arrive-reuse-open-r01.description',
  },
  {
    id: 'finished-goods-receipt-cost-calculation-orm-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-cost-calculation-orm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finished-goods-receipt-cost-calculation-orm-r01.description',
  },
  {
    id: 'payment-application-push-import-pro-attr-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-application-push-import-pro-attr-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-push-import-pro-attr-r01.description',
  },
  {
    id: 'payable-create-pull-receipt-lines-attr-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payable-create-pull-receipt-lines-attr-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payable-create-pull-receipt-lines-attr-r01.description',
  },
  {
    id: 'sales-order-attachment-center-upload-after-audit-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-order-attachment-center-upload-after-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-attachment-center-upload-after-audit-r01.description',
  },
  {
    id: 'sales-order-approve-side-effect-import-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-approve-side-effect-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-approve-side-effect-import-r01.description',
  },
  {
    id: 'receipt-notice-auto-notify-tenant-context-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.receipt-notice-auto-notify-tenant-context-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-notice-auto-notify-tenant-context-r01.description',
  },
  {
    id: 'planning-auto-push-work-order-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.planning-auto-push-work-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.planning-auto-push-work-order-r01.description',
  },
  {
    id: 'receipt-notice-auto-notify-warehouse-hook-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.receipt-notice-auto-notify-warehouse-hook-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-notice-auto-notify-warehouse-hook-r01.description',
  },
  {
    id: 'outsource-order-end-date-t-not-function-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-order-end-date-t-not-function-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-order-end-date-t-not-function-r01.description',
  },
  {
    id: 'kz-api-validate-500-to-4xx-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kz-api-validate-500-to-4xx-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kz-api-validate-500-to-4xx-r01.description',
  },
  {
    id: 'kuaioa-attendance-fill-registrar-hint-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-registrar-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-registrar-hint-r01.description',
  },
  {
    id: 'kuaioa-attendance-register-empty-roster-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-register-empty-roster-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-register-empty-roster-r01.description',
  },
  {
    id: 'kuaioa-attendance-fill-month-visible-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-month-visible-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-month-visible-r01.description',
  },
  {
    id: 'kuaioa-attendance-roster-sync-failed-hint-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-roster-sync-failed-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-roster-sync-failed-hint-r01.description',
  },
  {
    id: 'kuaioa-leave-attendance-replay-on-get-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-attendance-replay-on-get-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-attendance-replay-on-get-r01.description',
  },
  {
    id: 'kuaioa-attendance-leave-rest-sync-guard-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-leave-rest-sync-guard-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-leave-rest-sync-guard-r01.description',
  },
  {
    id: 'kuaioa-leave-form-reason-attachment-full-row-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-form-reason-attachment-full-row-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-form-reason-attachment-full-row-r01.description',
  },
  {
    id: 'kuaioa-attendance-fill-sme-polish-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-sme-polish-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-sme-polish-r01.description',
  },
  {
    id: 'kuaioa-attendance-fill-cell-labels-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-cell-labels-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-cell-labels-r01.description',
  },
  {
    id: 'kuaioa-attendance-regular-hours-edit-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-regular-hours-edit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-regular-hours-edit-r01.description',
  },
  {
    id: 'kuaioa-attendance-sync-leave-rest-night-r01',
    date: '2026-10-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-sync-leave-rest-night-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-sync-leave-rest-night-r01.description',
  },
  {
    id: 'demand-replan-execute-pending-partial-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-replan-execute-pending-partial-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-replan-execute-pending-partial-r01.description',
  },
  {
    id: 'demand-computation-block-approved-downstream-cascade-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.demand-computation-block-approved-downstream-cascade-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-computation-block-approved-downstream-cascade-r01.description',
  },
  {
    id: 'sales-order-list-import-line-items-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-order-list-import-line-items-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-list-import-line-items-r01.description',
  },
  {
    id: 'quality-patrol-outsource-code-rule-entity-bind-r02',
    date: '2026-10-24',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-patrol-outsource-code-rule-entity-bind-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-patrol-outsource-code-rule-entity-bind-r02.description',
  },
  {
    id: 'quality-patrol-code-rule-entity-bind-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-patrol-code-rule-entity-bind-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-patrol-code-rule-entity-bind-r01.description',
  },
  {
    id: 'platform-admin-cross-tenant-audit-actor-r01',
    date: '2026-10-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.platform-admin-cross-tenant-audit-actor-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.platform-admin-cross-tenant-audit-actor-r01.description',
  },
  {
    id: 'drawings-list-file-probe-hang-r03',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawings-list-file-probe-hang-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawings-list-file-probe-hang-r03.description',
  },
  {
    id: 'drawings-list-empty-race-params-r02',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawings-list-empty-race-params-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawings-list-empty-race-params-r02.description',
  },
  {
    id: 'drawings-list-view-all-stale-reload-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawings-list-view-all-stale-reload-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawings-list-view-all-stale-reload-r01.description',
  },
  {
    id: 'outsource-receipt-now-undefined-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-receipt-now-undefined-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-receipt-now-undefined-r01.description',
  },
  {
    id: 'sales-order-bank-account-display-host-orm-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-order-bank-account-display-host-orm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-bank-account-display-host-orm-r01.description',
  },
  {
    id: 'infra-bearer-resolve-socketio-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.infra-bearer-resolve-socketio-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.infra-bearer-resolve-socketio-r01.description',
  },
  {
    id: 'gl-settings-kuaicaiwu-path-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-settings-kuaicaiwu-path-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-settings-kuaicaiwu-path-r01.description',
  },
  {
    id: 'kuaiconnect-pro-orm-ready-service-only-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-pro-orm-ready-service-only-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-pro-orm-ready-service-only-r01.description',
  },
  {
    id: 'sales-order-sync-automatch-import-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-sync-automatch-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-sync-automatch-import-r01.description',
  },
  {
    id: 'inspection-plan-first-ipqc-quick-create-r01',
    date: '2026-10-23',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.inspection-plan-first-ipqc-quick-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-plan-first-ipqc-quick-create-r01.description',
  },
  {
    id: 'process-inspection-conduct-reopen-prefill-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.process-inspection-conduct-reopen-prefill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-inspection-conduct-reopen-prefill-r01.description',
  },
  {
    id: 'demand-computation-precheck-mark-failed-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.demand-computation-precheck-mark-failed-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-computation-precheck-mark-failed-r01.description',
  },
  {
    id: 'reminder-dispatch-max-attempts-orphan-tenant-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.reminder-dispatch-max-attempts-orphan-tenant-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.reminder-dispatch-max-attempts-orphan-tenant-r01.description',
  },
  {
    id: 'sales-order-submit-auto-push-computation-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-order-submit-auto-push-computation-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-submit-auto-push-computation-r01.description',
  },
  {
    id: 'kuaiconnect-services-init-syntax-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-services-init-syntax-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-services-init-syntax-r01.description',
  },
  {
    id: 'sales-invoice-push-accounting-event-orm-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-invoice-push-accounting-event-orm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-invoice-push-accounting-event-orm-r01.description',
  },
  {
    id: 'deploy-wizard-prod-dist-source-r01',
    date: '2026-10-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.deploy-wizard-prod-dist-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.deploy-wizard-prod-dist-source-r01.description',
  },
  {
    id: 'payable-pull-receipt-material-unit-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payable-pull-receipt-material-unit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payable-pull-receipt-material-unit-r01.description',
  },
  {
    id: 'purchase-return-confirm-finance-outcome-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-confirm-finance-outcome-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-confirm-finance-outcome-r01.description',
  },
  {
    id: 'purchase-return-receipt-pull-qty-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-receipt-pull-qty-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-receipt-pull-qty-r01.description',
  },
  {
    id: 'payment-application-po-prepay-no-payable-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-po-prepay-no-payable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-po-prepay-no-payable-r01.description',
  },
  {
    id: 'purchase-order-finance-import-pro-host-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-finance-import-pro-host-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-finance-import-pro-host-r01.description',
  },
  {
    id: 'purchase-order-bank-account-display-host-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-bank-account-display-host-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-bank-account-display-host-r01.description',
  },
  {
    id: 'warehouse-finance-host-orm-sweep-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-finance-host-orm-sweep-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-finance-host-orm-sweep-r01.description',
  },
  {
    id: 'payment-application-payable-orm-host-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-payable-orm-host-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-payable-orm-host-r01.description',
  },
  {
    id: 'purchase-order-finance-orm-host-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-finance-orm-host-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-finance-orm-host-r01.description',
  },
  {
    id: 'payment-application-edit-form-empty-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-edit-form-empty-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-edit-form-empty-r01.description',
  },
  {
    id: 'payment-application-revoke-audit-2026-10-23',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-revoke-audit-2026-10-23.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-revoke-audit-2026-10-23.description',
  },
  {
    id: 'kuaiconnect-init-syntax-approve-fix-2026-10-23',
    date: '2026-10-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-init-syntax-approve-fix-2026-10-23.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-init-syntax-approve-fix-2026-10-23.description',
  },
  {
    id: 'kuaiplm-rd-no-funide-hard-import-2026-10-23',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-no-funide-hard-import-2026-10-23.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-no-funide-hard-import-2026-10-23.description',
  },
  {
    id: 'kuaizhizao-finance-host-takeover-2026-10-23',
    date: '2026-10-23',
    type: 'major',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-finance-host-takeover-2026-10-23.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-finance-host-takeover-2026-10-23.description',
  },
  {
    id: 'document-form-page-restore-outer-card-r01',
    date: '2026-10-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-form-page-restore-outer-card-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-form-page-restore-outer-card-r01.description',
  },
  {
    id: 'unitab-close-flash-stays-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitab-close-flash-stays-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitab-close-flash-stays-r01.description',
  },
  {
    id: 'kuaizhizao-api-404-menu-badge-import-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-api-404-menu-badge-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-api-404-menu-badge-import-r01.description',
  },
  {
    id: 'finance-merge-pull-receipt-payable-invoice-r01',
    date: '2026-10-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-merge-pull-receipt-payable-invoice-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-merge-pull-receipt-payable-invoice-r01.description',
  },
  {
    id: 'payment-pull-from-application-api-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-pull-from-application-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-pull-from-application-api-r01.description',
  },
  {
    id: 'menu-badge-counts-perf-r01',
    date: '2026-10-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.menu-badge-counts-perf-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-badge-counts-perf-r01.description',
  },
  {
    id: 'purchase-receipt-detail-report-occupancy-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-detail-report-occupancy-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-detail-report-occupancy-r01.description',
  },
  {
    id: 'unitab-close-wrong-tab-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitab-close-wrong-tab-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitab-close-wrong-tab-r01.description',
  },
  {
    id: 'purchase-return-edit-quantity-submit-r01',
    date: '2026-10-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-edit-quantity-submit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-edit-quantity-submit-r01.description',
  },
  {
    id: 'drawing-list-clearance-default-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-list-clearance-default-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-list-clearance-default-r01.description',
  },
  {
    id: 'kuaizhizao-api-router-load-fix-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-api-router-load-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-api-router-load-fix-r01.description',
  },
  {
    id: 'finance-pull-candidate-date-filter-r02',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-pull-candidate-date-filter-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-pull-candidate-date-filter-r02.description',
  },
  {
    id: 'master-data-drawings-toolbar-simplify-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.master-data-drawings-toolbar-simplify-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.master-data-drawings-toolbar-simplify-r01.description',
  },
  {
    id: 'kuaiplm-design-process-menu-split-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-design-process-menu-split-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-design-process-menu-split-r01.description',
  },
  {
    id: 'kuaiplm-process-menu-peer-sync-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-process-menu-peer-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-process-menu-peer-sync-r01.description',
  },
  {
    id: 'finance-pull-multi-receivable-receipt-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-pull-multi-receivable-receipt-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-pull-multi-receivable-receipt-r01.description',
  },
  {
    id: 'kuaiplm-drawing-menu-flatten-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-drawing-menu-flatten-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-drawing-menu-flatten-r01.description',
  },
  {
    id: 'finance-pull-multi-payable-payment-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-pull-multi-payable-payment-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-pull-multi-payable-payment-r01.description',
  },
  {
    id: 'uni-pull-query-date-filter-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-pull-query-date-filter-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-pull-query-date-filter-r01.description',
  },
  {
    id: 'purchase-receipt-finance-merge-backfill-r04',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-finance-merge-backfill-r04.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-receipt-finance-merge-backfill-r04.description',
  },
  {
    id: 'purchase-invoice-from-payable-receipt-lines-r03',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-from-payable-receipt-lines-r03.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-invoice-from-payable-receipt-lines-r03.description',
  },
  {
    id: 'purchase-receipt-finance-pull-lines-r02',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-finance-pull-lines-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-receipt-finance-pull-lines-r02.description',
  },
  {
    id: 'purchase-receipt-line-finance-occ-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-line-finance-occ-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-receipt-line-finance-occ-r01.description',
  },
  {
    id: 'purchase-receipt-reports-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-reports-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-receipt-reports-r01.description',
  },
  {
    id: 'purchase-return-pull-from-receipt-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-pull-from-receipt-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-pull-from-receipt-r01.description',
  },
  {
    id: 'purchase-return-replenish-po-receipt-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-replenish-po-receipt-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-replenish-po-receipt-r01.description',
  },
  {
    id: 'purchase-return-ap-offset-hardening-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-ap-offset-hardening-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-ap-offset-hardening-r01.description',
  },
  {
    id: 'packing-binding-hu-standard-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.packing-binding-hu-standard-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.packing-binding-hu-standard-r01.description',
  },
  {
    id: 'ar-ap-unpaid-tab-exclude-cash-refund-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.ar-ap-unpaid-tab-exclude-cash-refund-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ar-ap-unpaid-tab-exclude-cash-refund-r01.description',
  },
  {
    id: 'payable-list-amount-summary-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payable-list-amount-summary-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payable-list-amount-summary-r01.description',
  },
  {
    id: 'settlement-preview-modal-dismiss-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.settlement-preview-modal-dismiss-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.settlement-preview-modal-dismiss-r01.description',
  },
  {
    id: 'purchase-requisition-code-edit-save-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-code-edit-save-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-code-edit-save-r01.description',
  },
  {
    id: 'route-patrol-edit-lines-horizontal-scroll-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.route-patrol-edit-lines-horizontal-scroll-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.route-patrol-edit-lines-horizontal-scroll-r01.description',
  },
  {
    id: 'spare-part-stock-adjust-single-location-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.spare-part-stock-adjust-single-location-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.spare-part-stock-adjust-single-location-r01.description',
  },
  {
    id: 'ops-scheme-edit-form-initial-values-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.ops-scheme-edit-form-initial-values-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ops-scheme-edit-form-initial-values-r01.description',
  },
  {
    id: 'tool-ops-item-quick-create-i18n-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tool-ops-item-quick-create-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tool-ops-item-quick-create-i18n-r01.description',
  },
  {
    id: 'misc-voucher-list-void-action-label-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.misc-voucher-list-void-action-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.misc-voucher-list-void-action-label-r01.description',
  },
  {
    id: 'quality-inspection-revoke-edit-all-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-revoke-edit-all-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-revoke-edit-all-r01.description',
  },
  {
    id: 'payment-application-po-without-milestone-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-application-po-without-milestone-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-po-without-milestone-r01.description',
  },
  {
    id: 'work-order-inbound-batch-pushable-qty-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-inbound-batch-pushable-qty-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-inbound-batch-pushable-qty-r01.description',
  },
  {
    id: 'drawing-more-menu-group-icons-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-more-menu-group-icons-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-more-menu-group-icons-r01.description',
  },

  {
    id: 'drawing-list-three-bucket-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-list-three-bucket-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-list-three-bucket-r01.description',
  },
  {
    id: 'drawing-list-name-code-stack-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-list-name-code-stack-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-list-name-code-stack-r01.description',
  },
  {
    id: 'drawing-mgmt-integrate-download-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-mgmt-integrate-download-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-mgmt-integrate-download-r01.description',
  },
  {
    id: 'sales-order-milestones-terms-in-lines-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-milestones-terms-in-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-milestones-terms-in-lines-r01.description',
  },
  {
    id: 'drawing-upload-size-cap-200mb-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-upload-size-cap-200mb-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-upload-size-cap-200mb-r01.description',
  },
  {
    id: 'warehouse-type-gift-qty-only-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-type-gift-qty-only-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-type-gift-qty-only-r01.description',
  },
  {
    id: 'purchase-order-milestones-in-lines-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-milestones-in-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-milestones-in-lines-r01.description',
  },
  {
    id: 'purchase-order-settlement-fields-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-settlement-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-settlement-fields-r01.description',
  },
  {
    id: 'sales-order-payment-cycle-from-customer-days-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-payment-cycle-from-customer-days-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-payment-cycle-from-customer-days-r01.description',
  },
  {
    id: 'document-form-page-no-outer-card-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-form-page-no-outer-card-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.document-form-page-no-outer-card-r01.description',
  },
  {
    id: 'sales-order-form-row3-grid-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-form-row3-grid-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-form-row3-grid-r01.description',
  },
  {
    id: 'sales-order-header-five-col-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-header-five-col-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-header-five-col-r01.description',
  },
  {
    id: 'sales-order-settlement-terms-carry-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-settlement-terms-carry-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-settlement-terms-carry-r01.description',
  },
  {
    id: 'gl-opening-balance-hierarchy-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-opening-balance-hierarchy-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-opening-balance-hierarchy-r01.description',
  },
  {
    id: 'sales-order-payment-method-cycle-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-payment-method-cycle-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-payment-method-cycle-r01.description',
  },
  {
    id: 'order-line-variant-attrs-display-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.order-line-variant-attrs-display-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.order-line-variant-attrs-display-r01.description',
  },
  {
    id: 'partner-settlement-net-terms-only-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-settlement-net-terms-only-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-settlement-net-terms-only-r01.description',
  },
  {
    id: 'partner-settlement-terms-manufacturing-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-settlement-terms-manufacturing-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-settlement-terms-manufacturing-r01.description',
  },
  {
    id: 'partner-settlement-terms-label-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-settlement-terms-label-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-settlement-terms-label-r01.description',
  },
  {
    id: 'partner-settlement-fields-split-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-settlement-fields-split-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-settlement-fields-split-r01.description',
  },
  {
    id: 'document-ledger-recognition-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.document-ledger-recognition-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.document-ledger-recognition-r01.description',
  },
  {
    id: 'finance-partner-statement-ledger-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.finance-partner-statement-ledger-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-partner-statement-ledger-r01.description',
  },
  {
    id: 'document-dual-qty-quotation-sales-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-dual-qty-quotation-sales-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.document-dual-qty-quotation-sales-r01.description',
  },
  {
    id: 'material-fixed-dual-qty-sync-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-fixed-dual-qty-sync-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-fixed-dual-qty-sync-r01.description',
  },
  {
    id: 'material-unit-role-badge-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-unit-role-badge-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-unit-role-badge-r01.description',
  },
  {
    id: 'material-dual-unit-floating-conversion-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-dual-unit-floating-conversion-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-dual-unit-floating-conversion-r01.description',
  },
  {
    id: 'material-inventory-category-field-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-inventory-category-field-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-inventory-category-field-r01.description',
  },
  {
    id: 'material-list-attachment-file-preview-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-list-attachment-file-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-list-attachment-file-preview-r01.description',
  },
  {
    id: 'purchase-receipt-blank-supplier-optional-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-blank-supplier-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-blank-supplier-optional-r01.description',
  },
  {
    id: 'purchase-receipt-blank-create-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-blank-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-blank-create-r01.description',
  },
  {
    id: 'quotation-delete-series-latest-heal-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.quotation-delete-series-latest-heal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-delete-series-latest-heal-r01.description',
  },
  {
    id: 'kuaizhizao-finance-api-companion-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-finance-api-companion-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-finance-api-companion-r01.description',
  },
  {
    id: 'installed-apps-list-timeout-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.installed-apps-list-timeout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.installed-apps-list-timeout-r01.description',
  },
  {
    id: 'document-push-kuaiconnect-gate-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.document-push-kuaiconnect-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-kuaiconnect-gate-r01.description',
  },
  {
    id: 'inbound-sync-kuaiconnect-gate-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.inbound-sync-kuaiconnect-gate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-sync-kuaiconnect-gate-r01.description',
  },
  {
    id: 'inventory-sync-binding-sync-direction-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.inventory-sync-binding-sync-direction-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-sync-binding-sync-direction-r01.description',
    id: 'customer-pool-batch-delete-cascade-so-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.customer-pool-batch-delete-cascade-so-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-pool-batch-delete-cascade-so-r01.description',
  },
  {
    id: 'customer-pool-batch-delete-progress-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.customer-pool-batch-delete-progress-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-pool-batch-delete-progress-r01.description',
  },
  {
    id: 'sync-field-mapping-multi-target-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-field-mapping-multi-target-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-field-mapping-multi-target-r01.description',
  },
  {
    id: 'sales-order-sync-billstatus-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-sync-billstatus-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-sync-billstatus-r01.description',
  },
  {
    id: 'sales-order-sync-delivery-date-optional-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-sync-delivery-date-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-sync-delivery-date-optional-r01.description',
  },
  {
    id: 'sales-order-sync-customer-by-code-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-sync-customer-by-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-sync-customer-by-code-r01.description',
  },
  {
    id: 'sync-auto-match-full-source-columns-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-auto-match-full-source-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-auto-match-full-source-columns-r01.description',
  },
  {
    id: 'sales-order-sync-kingdee-field-aliases-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-sync-kingdee-field-aliases-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-sync-kingdee-field-aliases-r01.description',
  },
  {
    id: 'sales-order-sync-default-sm-query-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-sync-default-sm-query-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-sync-default-sm-query-r01.description',
  },
  {
    id: 'purchase-inquiry-vendor-email-on-quoting-r01',
    date: '2026-10-22',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-vendor-email-on-quoting-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-vendor-email-on-quoting-r01.description',
  },
  {
    id: 'purchase-inquiry-create-system-pdf-r01',
    date: '2026-10-22',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-create-system-pdf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-create-system-pdf-r01.description',
  },
  {
    id: 'host-pro-orm-gate-batch-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.host-pro-orm-gate-batch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.host-pro-orm-gate-batch-r01.description',
  },
  {
    id: 'sales-order-list-pro-orm-ready-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-order-list-pro-orm-ready-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-list-pro-orm-ready-r01.description',
  },
  {
    id: 'kuaizhizao-oss-no-pro-route-register-r01',
    date: '2026-10-22',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-oss-no-pro-route-register-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-oss-no-pro-route-register-r01.description',
  },
  {
    id: 'kuaioa-attendance-line-roster-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-line-roster-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-line-roster-r01.description',
  },
  {
    id: 'planning-procurement-automation-r01',
    date: '2026-10-21',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.planning-procurement-automation-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.planning-procurement-automation-r01.description',
  },
  {
    id: 'data-backup-restore-unique-dedupe-r01',
    date: '2026-10-20',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.data-backup-restore-unique-dedupe-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-restore-unique-dedupe-r01.description',
  },
  {
    id: 'attendance-fill-viewport-height-r02',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.attendance-fill-viewport-height-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.attendance-fill-viewport-height-r02.description',
  },
  {
    id: 'purchase-receipt-spec-model-snapshot-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-spec-model-snapshot-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-spec-model-snapshot-r01.description',
  },
  {
    id: 'uni-audit-reject-confirm-modal-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-audit-reject-confirm-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-audit-reject-confirm-modal-r01.description',
  },
  {
    id: 'tool-calibration-tool-id-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tool-calibration-tool-id-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tool-calibration-tool-id-r01.description',
  },
  {
    id: 'tool-maintenance-repair-preview-scheme-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tool-maintenance-repair-preview-scheme-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tool-maintenance-repair-preview-scheme-r01.description',
  },
  {
    id: 'kuaioa-living-payout-permission-split-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-living-payout-permission-split-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-living-payout-permission-split-r01.description',
  },
  {
    id: 'tool-return-tool-id-required-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tool-return-tool-id-required-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tool-return-tool-id-required-r01.description',
  },
  {
    id: 'tool-borrow-work-order-select-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.tool-borrow-work-order-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tool-borrow-work-order-select-r01.description',
  },
  {
    id: 'kuaioa-employee-movement-recipient-r01',
    date: '2026-10-21',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-movement-recipient-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-movement-recipient-r01.description',
  },
  {
    id: 'kuaioa-leave-attendance-work-injury-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-attendance-work-injury-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-attendance-work-injury-r01.description',
  },
  {
    id: 'tool-scheme-item-quick-create-r01',
    date: '2026-10-21',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.tool-scheme-item-quick-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tool-scheme-item-quick-create-r01.description',
  },
  {
    id: 'kuaioa-leave-auto-approve-revoke-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-auto-approve-revoke-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-auto-approve-revoke-r01.description',
  },
  {
    id: 'uni-audit-submit-flow-preview-minheight-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-audit-submit-flow-preview-minheight-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-audit-submit-flow-preview-minheight-r01.description',
  },
  {
    id: 'kuaioa-annual-payroll-workshop-import-r01',
    date: '2026-10-21',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-annual-payroll-workshop-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-annual-payroll-workshop-import-r01.description',
  },
  {
    id: 'kuaioa-attendance-day-register-actions-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-day-register-actions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-day-register-actions-r01.description',
  },
  {
    id: 'kuaioa-employee-search-select-filters-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-search-select-filters-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-search-select-filters-r01.description',
  },
  {
    id: 'quality-inspection-header-spec-model-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-header-spec-model-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-header-spec-model-r01.description',
  },
  {
    id: 'document-partner-material-columns-rollout-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-partner-material-columns-rollout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-partner-material-columns-rollout-r01.description',
  },
  {
    id: 'quotation-partner-material-columns-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-partner-material-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-partner-material-columns-r01.description',
  },
  {
    id: 'document-material-line-form-standard-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-material-line-form-standard-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-material-line-form-standard-r01.description',
  },
  {
    id: 'document-line-spec-before-model-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-line-spec-before-model-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-line-spec-before-model-r01.description',
  },
  {
    id: 'sales-order-line-material-spec-fill-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-line-material-spec-fill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-line-material-spec-fill-r01.description',
  },
  {
    id: 'document-line-partner-material-model-spec-r01',
    date: '2026-10-21',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.document-line-partner-material-model-spec-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-line-partner-material-model-spec-r01.description',
  },
  {
    id: 'partner-price-book-quick-partner-filter-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-book-quick-partner-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-price-book-quick-partner-filter-r01.description',
  },
  {
    id: 'partner-price-book-bulk-alias-fields-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-book-bulk-alias-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-price-book-bulk-alias-fields-r01.description',
  },
  {
    id: 'kuaiplm-prototype-build-sheet-optional-project-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-prototype-build-sheet-optional-project-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-prototype-build-sheet-optional-project-r01.description',
  },
  {
    id: 'kuaizhizao-inventory-transfer-batch-inbound-date-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-inventory-transfer-batch-inbound-date-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-inventory-transfer-batch-inbound-date-r01.description',
  },
  {
    id: 'kuaizhizao-non-bom-production-picking-r01',
    date: '2026-10-21',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-non-bom-production-picking-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-non-bom-production-picking-r01.description',
  },
  {
    id: 'kuaizhizao-mrp-push-buy-line-resolve-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-mrp-push-buy-line-resolve-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-mrp-push-buy-line-resolve-r01.description',
  },
  {
    id: 'kuaiai-bubble-avatar-static-r14',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-bubble-avatar-static-r14.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-bubble-avatar-static-r14.description',
  },
  {
    id: 'kuaiai-history-radius-token-r13',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-history-radius-token-r13.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-history-radius-token-r13.description',
  },
  {
    id: 'site-timezone-bootstrap-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.site-timezone-bootstrap-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.site-timezone-bootstrap-r01.description',
  },
  {
    id: 'kuaiai-history-list-order-lock-r12',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-history-list-order-lock-r12.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-history-list-order-lock-r12.description',
  },
  {
    id: 'kuaiai-conversation-refresh-restore-r11',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-conversation-refresh-restore-r11.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-conversation-refresh-restore-r11.description',
  },
  {
    id: 'kuaiai-history-order-on-chat-r10',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-history-order-on-chat-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-history-order-on-chat-r10.description',
  },
  {
    id: 'kuaiai-conversation-ui-trim-r09',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-conversation-ui-trim-r09.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-conversation-ui-trim-r09.description',
  },
  {
    id: 'kuaiai-conversation-cloud-bootstrap-r08',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-conversation-cloud-bootstrap-r08.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-conversation-cloud-bootstrap-r08.description',
  },
  {
    id: 'kuaiai-conversation-persist-flush-r07',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-conversation-persist-flush-r07.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-conversation-persist-flush-r07.description',
  },
  {
    id: 'kuaiai-history-sidebar-cards-r06',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-history-sidebar-cards-r06.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-history-sidebar-cards-r06.description',
  },
  {
    id: 'batch-rule-custom-date-preview-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.batch-rule-custom-date-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.batch-rule-custom-date-preview-r01.description',
  },
  {
    id: 'kuaiai-assistant-conversation-message-meta-r05',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-assistant-conversation-message-meta-r05.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-assistant-conversation-message-meta-r05.description',
  },
  {
    id: 'kuaiai-assistant-conversation-history-db-r04',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-assistant-conversation-history-db-r04.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-assistant-conversation-history-db-r04.description',
  },
  {
    id: 'kuaiai-assistant-conversation-history-r03',
    date: '2026-10-21',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-assistant-conversation-history-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-assistant-conversation-history-r03.description',
  },
  {
    id: 'kuaiai-assistant-chat-tab-r02',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-assistant-chat-tab-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-assistant-chat-tab-r02.description',
  },
  {
    id: 'kuaiai-assistant-unitab-fullscreen-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-assistant-unitab-fullscreen-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-assistant-unitab-fullscreen-r01.description',
  },
  {
    id: 'kuaiai-chat-403-client-channel-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-chat-403-client-channel-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-chat-403-client-channel-r01.description',
  },
  {
    id: 'kuaiai-settings-remove-ocr-workbuddy-pro-r03',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-settings-remove-ocr-workbuddy-pro-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-settings-remove-ocr-workbuddy-pro-r03.description',
  },
  {
    id: 'lab-request-material-quick-create-dist-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.lab-request-material-quick-create-dist-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.lab-request-material-quick-create-dist-r01.description',
  },
  {
    id: 'rd-deliverable-type-dictionary-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.rd-deliverable-type-dictionary-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-deliverable-type-dictionary-r01.description',
  },
  {
    id: 'lab-request-material-quick-create-r01',
    date: '2026-10-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.lab-request-material-quick-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.lab-request-material-quick-create-r01.description',
  },
  {
    id: 'user-detail-roles-wrap-qr-r01',
    date: '2026-10-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.user-detail-roles-wrap-qr-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.user-detail-roles-wrap-qr-r01.description',
  },
  {
    id: 'approval-previous-approver-bridge-r01',
    date: '2026-10-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-previous-approver-bridge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-previous-approver-bridge-r01.description',
  },
  {
    id: 'sales-direct-push-bom-r01',
    date: '2026-10-20',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-direct-push-bom-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-direct-push-bom-r01.description',
  },
  {
    id: 'mrp-work-order-bom-snapshot-r01',
    date: '2026-10-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-work-order-bom-snapshot-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mrp-work-order-bom-snapshot-r01.description',
  },
  {
    id: 'antd-charts-vite-prebundle-504-r01',
    date: '2026-10-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.antd-charts-vite-prebundle-504-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.antd-charts-vite-prebundle-504-r01.description',
  },
  {
    id: 'purchase-inquiry-vendor-system-pdf-r01',
    date: '2026-10-20',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-vendor-system-pdf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-vendor-system-pdf-r01.description',
  },
  {
    id: 'purchase-inquiry-attachment-upload-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-attachment-upload-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-attachment-upload-r01.description',
  },
  {
    id: 'purchase-inquiry-attach-approval-tabs-r01',
    date: '2026-10-19',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-attach-approval-tabs-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-attach-approval-tabs-r01.description',
  },
  {
    id: 'purchase-inquiry-demand-party-commercial-r01',
    date: '2026-10-19',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-demand-party-commercial-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-demand-party-commercial-r01.description',
  },
  {
    id: 'customer-pool-claim-tenant-row-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-pool-claim-tenant-row-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-pool-claim-tenant-row-r01.description',
  },
{
    id: 'approval-pending-wecom-push-r01',
    date: '2026-10-19',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.approval-pending-wecom-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-pending-wecom-push-r01.description',
  },
  {
    id: 'purchase-requisition-save-submit-branch-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-save-submit-branch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-save-submit-branch-r01.description',
  },
  {
    id: 'purchase-requisition-auto-name-r01',
    date: '2026-10-19',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-auto-name-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-auto-name-r01.description',
  },
  {
    id: 'org-master-data-audit-write-backfill-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.org-master-data-audit-write-backfill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.org-master-data-audit-write-backfill-r01.description',
  },
  {
    id: 'system-user-mgmt-audit-fields-api-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.system-user-mgmt-audit-fields-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.system-user-mgmt-audit-fields-api-r01.description',
  },
  {
    id: 'system-user-mgmt-list-audit-column-r01',
    date: '2026-10-19',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.system-user-mgmt-list-audit-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.system-user-mgmt-list-audit-column-r01.description',
  },
  {
    id: 'drawing-balloon-sheet-lines-audit-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.drawing-balloon-sheet-lines-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-balloon-sheet-lines-audit-r01.description',
  },
  {
    id: 'kuaiems-menu-functional-groups-r01',
    date: '2026-10-19',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiems-menu-functional-groups-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiems-menu-functional-groups-r01.description',
  },
  {
    id: 'maintenance-plan-equipment-preload-r01',
    date: '2026-10-19',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.maintenance-plan-equipment-preload-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.maintenance-plan-equipment-preload-r01.description',
  },
  {
    id: 'data-backup-restore-id-align-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.data-backup-restore-id-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-restore-id-align-r01.description',
  },
  {
    id: 'approval-condition-advance-not-pinned-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.approval-condition-advance-not-pinned-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-condition-advance-not-pinned-r01.description',
  },
  {
    id: 'approval-recall-gm-branch-disconnect-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.approval-recall-gm-branch-disconnect-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-recall-gm-branch-disconnect-r01.description',
  },
  {
    id: 'approval-nodes-overview-passed-not-waiting-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.approval-nodes-overview-passed-not-waiting-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-nodes-overview-passed-not-waiting-r01.description',
  },
  {
    id: 'dashboard-todo-purchase-requisition-assignee-only-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.dashboard-todo-purchase-requisition-assignee-only-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dashboard-todo-purchase-requisition-assignee-only-r01.description',
  },
  {
    id: 'purchase-requisition-list-audit-enrich-422-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-list-audit-enrich-422-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-list-audit-enrich-422-r01.description',
  },
  {
    id: 'unitable-reset-clear-search-params-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-reset-clear-search-params-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitable-reset-clear-search-params-r01.description',
  },
  {
    id: 'purchase-requisition-lifecycle-pin-mode-a-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-lifecycle-pin-mode-a-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-lifecycle-pin-mode-a-r01.description',
  },
  {
    id: 'kuaiplm-design-docs-optional-project-title-first-r01',
    date: '2026-10-19',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-design-docs-optional-project-title-first-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-design-docs-optional-project-title-first-r01.description',
  },
  {
    id: 'kuaiplm-trial-flow-optional-project-title-first-r01',
    date: '2026-10-19',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-optional-project-title-first-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-optional-project-title-first-r01.description',
  },
  {
    id: 'kuaiplm-trial-flow-project-ref-r01',
    date: '2026-10-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-project-ref-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-project-ref-r01.description',
  },
  {
    id: 'audit-recall-keep-initiator-branch-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-recall-keep-initiator-branch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-recall-keep-initiator-branch-r01.description',
  },
  {
    id: 'audit-revoke-reopen-keep-nodes-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-revoke-reopen-keep-nodes-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-revoke-reopen-keep-nodes-r01.description',
  },
  {
    id: 'audit-execution-comment-no-internal-code-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-execution-comment-no-internal-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-execution-comment-no-internal-code-r01.description',
  },
  {
    id: 'approval-reject-previous-history-payload-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-reject-previous-history-payload-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-reject-previous-history-payload-r01.description',
  },
  {
    id: 'canvas-page-template-single-border-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.canvas-page-template-single-border-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.canvas-page-template-single-border-r01.description',
  },
  {
    id: 'approval-designer-node-config-tabs-r01',
    date: '2026-10-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-designer-node-config-tabs-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-designer-node-config-tabs-r01.description',
  },
  {
    id: 'plm-change-toolbar-perm-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.plm-change-toolbar-perm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.plm-change-toolbar-perm-r01.description',
  },
  {
    id: 'audit-exec-action-badge-color-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-exec-action-badge-color-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-exec-action-badge-color-r01.description',
  },
  {
    id: 'audit-hub-document-no-r01',
    date: '2026-10-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.audit-hub-document-no-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-hub-document-no-r01.description',
  },
  {
    id: 'audit-recall-own-reapprove-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-recall-own-reapprove-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-recall-own-reapprove-r01.description',
  },
  {
    id: 'audit-flow-preview-modal-transform-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-flow-preview-modal-transform-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-flow-preview-modal-transform-r01.description',
  },
  {
    id: 'audit-approve-btn-no-admin-fake-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-approve-btn-no-admin-fake-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-approve-btn-no-admin-fake-r01.description',
  },
  {
    id: 'audit-recall-own-after-auto-pass-r01',
    date: '2026-10-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-recall-own-after-auto-pass-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-recall-own-after-auto-pass-r01.description',
  },
  {
    id: 'menu-sync-prompt-version-bump-r01',
    date: '2026-10-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-version-bump-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.menu-sync-prompt-version-bump-r01.description',
  },
  {
    id: 'audit-reject-targets-r01',
    date: '2026-10-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.audit-reject-targets-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.audit-reject-targets-r01.description',
  },
  {
    id: 'audit-resubmit-withdraw-scope-r01',
    date: '2026-10-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-resubmit-withdraw-scope-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-resubmit-withdraw-scope-r01.description',
  },
  {
    id: 'mobile-approval-advanced-actions-r01',
    date: '2026-10-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-advanced-actions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-approval-advanced-actions-r01.description',
  },
  {
    id: 'mobile-approval-uni-audit-parity-r01',
    date: '2026-10-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-uni-audit-parity-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-approval-uni-audit-parity-r01.description',
  },
  {
    id: 'form-modal-save-error-visible-r01',
    date: '2026-10-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.form-modal-save-error-visible-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.form-modal-save-error-visible-r01.description',
  },
  {
    id: 'wecom-multi-tenant-enhance-r01',
    date: '2026-10-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-multi-tenant-enhance-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-multi-tenant-enhance-r01.description',
  },
  {
    id: 'wecom-push-recipient-resolve-r01',
    date: '2026-10-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-push-recipient-resolve-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-push-recipient-resolve-r01.description',
  },
  {
    id: 'uni-audit-flow-four-fixes-r01',
    date: '2026-10-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-audit-flow-four-fixes-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-audit-flow-four-fixes-r01.description',
  },
  {
    id: 'attendance-fill-bottom-gap-r01',
    date: '2026-10-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.attendance-fill-bottom-gap-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.attendance-fill-bottom-gap-r01.description',
  },
  {
    id: 'leave-attendance-employee-match-r01',
    date: '2026-10-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.leave-attendance-employee-match-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.leave-attendance-employee-match-r01.description',
  },
  {
    id: 'attendance-fill-table-scroll-sticky-r01',
    date: '2026-10-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.attendance-fill-table-scroll-sticky-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.attendance-fill-table-scroll-sticky-r01.description',
  },
  {
    id: 'approval-flow-withdraw-revoke-policy-r01',
    date: '2026-10-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.approval-flow-withdraw-revoke-policy-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-flow-withdraw-revoke-policy-r01.description',
  },
  {
    id: 'inbound-confirm-preview-warehouse-display-r01',
    date: '2026-10-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-confirm-preview-warehouse-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-confirm-preview-warehouse-display-r01.description',
  },
  {
    id: 'equipment-attachment-online-preview-r01',
    date: '2026-10-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-attachment-online-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-attachment-online-preview-r01.description',
  },
  {
    id: 'purchase-requisition-line-delivery-carry-r01',
    date: '2026-10-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-line-delivery-carry-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-line-delivery-carry-r01.description',
  },
  {
    id: 'modal-portal-click-isolation-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.modal-portal-click-isolation-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.modal-portal-click-isolation-r01.description',
  },
  {
    id: 'audit-modal-preview-fit-gate-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-modal-preview-fit-gate-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.audit-modal-preview-fit-gate-r01.description',
  },
  {
    id: 'audit-modal-no-scrollbars-r01',
    date: '2026-10-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.audit-modal-no-scrollbars-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.audit-modal-no-scrollbars-r01.description',
  },
  {
    id: 'audit-modal-preview-match-designer-r01',
    date: '2026-10-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.audit-modal-preview-match-designer-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-modal-preview-match-designer-r01.description',
  },
  {
    id: 'approval-flow-shared-branch-handle-r01',
    date: '2026-10-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-flow-shared-branch-handle-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-flow-shared-branch-handle-r01.description',
  },
  {
    id: 'approval-flow-bezier-edges-r01',
    date: '2026-10-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-flow-bezier-edges-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.approval-flow-bezier-edges-r01.description',
  },
  {
    id: 'approval-flow-branch-fanout-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-flow-branch-fanout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-flow-branch-fanout-r01.description',
  },
  {
    id: 'partner-price-book-bulk-register-r01',
    date: '2026-10-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.partner-price-book-bulk-register-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-price-book-bulk-register-r01.description',
  },
  {
    id: 'business-board-visit-mode-r01',
    date: '2026-10-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.business-board-visit-mode-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.business-board-visit-mode-r01.description',
  },
  {
    id: 'audit-modal-flow-preview-fit-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-modal-flow-preview-fit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.audit-modal-flow-preview-fit-r01.description',
  },
  {
    id: 'approval-flow-edge-layout-r01',
    date: '2026-10-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-flow-edge-layout-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.approval-flow-edge-layout-r01.description',
  },
  {
    id: 'approval-condition-route-mode-r01',
    date: '2026-10-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.approval-condition-route-mode-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-condition-route-mode-r01.description',
  },
  {
    id: 'other-expense-submit-status-match-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-submit-status-match-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-submit-status-match-r01.description',
  },
  {
    id: 'purchase-invoice-pull-detail-lines-r01',
    date: '2026-10-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-pull-detail-lines-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-invoice-pull-detail-lines-r01.description',
  },
  {
    id: 'payment-app-linked-payment-open-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-app-linked-payment-open-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-app-linked-payment-open-r01.description',
  },
  {
    id: 'payment-app-pull-po-select-status-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-app-pull-po-select-status-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-app-pull-po-select-status-r01.description',
  },
  {
    id: 'purchase-order-buyer-amount-edit-r01',
    date: '2026-10-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-buyer-amount-edit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-buyer-amount-edit-r01.description',
  },
  {
    id: 'audit-revoke-reopen-final-node-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-revoke-reopen-final-node-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-revoke-reopen-final-node-r01.description',
  },
  {
    id: 'audit-branch-reselect-after-withdraw-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-branch-reselect-after-withdraw-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-branch-reselect-after-withdraw-r01.description',
  },
  {
    id: 'sales-order-list-viewer-actions-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-list-viewer-actions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-list-viewer-actions-r01.description',
  },
  {
    id: 'audit-viewer-acted-hint-r01',
    date: '2026-10-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.audit-viewer-acted-hint-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.audit-viewer-acted-hint-r01.description',
  },
  {
    id: 'audit-multilevel-second-click-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-multilevel-second-click-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.audit-multilevel-second-click-r01.description',
  },
  {
    id: 'split-sidebar-qms-ems-groups-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.split-sidebar-qms-ems-groups-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.split-sidebar-qms-ems-groups-r01.description',
  },
  {
    id: 'app-center-self-service-lifecycle-r01',
    date: '2026-10-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.app-center-self-service-lifecycle-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-center-self-service-lifecycle-r01.description',
  },
  {
    id: 'kuaivision-menu-group-detection-ops-r01',
    date: '2026-10-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaivision-menu-group-detection-ops-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaivision-menu-group-detection-ops-r01.description',
  },
  {
    id: 'eight-d-workbench-nav-bounce-r01',
    date: '2026-10-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-workbench-nav-bounce-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.eight-d-workbench-nav-bounce-r01.description',
  },
  {
    id: 'menu-sync-root-parent-align-r01',
    date: '2026-10-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-root-parent-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.menu-sync-root-parent-align-r01.description',
  },
  {
    id: 'kuaioa-expense-reimbursement-r01',
    date: '2026-10-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-expense-reimbursement-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-expense-reimbursement-r01.description',
  },
  {
    id: 'finance-payment-source-print-r01',
    date: '2026-10-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.finance-payment-source-print-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-payment-source-print-r01.description',
  },
  {
    id: 'quality-complaint-detail-descriptions-r01',
    date: '2026-10-16',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-complaint-detail-descriptions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-complaint-detail-descriptions-r01.description',
  },
  {
    id: 'payment-application-print-amount-precision-r01',
    date: '2026-10-16',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.payment-application-print-amount-precision-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-print-amount-precision-r01.description',
  },
  {
    id: 'payment-application-print-export-r01',
    date: '2026-10-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-print-export-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-print-export-r01.description',
  },
  {
    id: 'payment-application-push-payment-bank-r01',
    date: '2026-10-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-push-payment-bank-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-push-payment-bank-r01.description',
  },
  {
    id: 'payment-application-form-fields-attach-r01',
    date: '2026-10-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-form-fields-attach-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-form-fields-attach-r01.description',
  },
  {
    id: 'payment-application-pull-sources-r01',
    date: '2026-10-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-pull-sources-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-pull-sources-r01.description',
  },
  {
    id: 'purchase-order-withdraw-submit-r01',
    date: '2026-10-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-withdraw-submit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-withdraw-submit-r01.description',
  },
  {
    id: 'finance-invoice-face-date-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-invoice-face-date-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-invoice-face-date-r01.description',
  },
  {
    id: 'purchase-order-default-buyer-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-default-buyer-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-default-buyer-r01.description',
  },
  {
    id: 'approval-multi-level-manager-skip-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-multi-level-manager-skip-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-multi-level-manager-skip-r01.description',
  },
  {
    id: 'partner-statement-push-invoice-date-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-push-invoice-date-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-push-invoice-date-r01.description',
  },
  {
    id: 'kuaioa-hr-employee-display-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-employee-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hr-employee-display-r01.description',
  },
  {
    id: 'kuaioa-attendance-workshop-display-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-workshop-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-workshop-display-r01.description',
  },
  {
    id: 'infra-superadmin-user-preferences-fk-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.infra-superadmin-user-preferences-fk-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.infra-superadmin-user-preferences-fk-r01.description',
  },
  {
    id: 'numeric-precision-decimal-places-6-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.numeric-precision-decimal-places-6-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.numeric-precision-decimal-places-6-r01.description',
  },
  {
    id: 'trace-report-pdf-error-tail-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.trace-report-pdf-error-tail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.trace-report-pdf-error-tail-r01.description',
  },
  {
    id: 'inbound-detail-lines-spec-model-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-detail-lines-spec-model-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-detail-lines-spec-model-r01.description',
  },
  {
    id: 'sales-order-list-perf-menu-badge-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-list-perf-menu-badge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-list-perf-menu-badge-r01.description',
  },
  {
    id: 'sales-order-list-scope-default-all-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-list-scope-default-all-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-list-scope-default-all-r01.description',
  },
  {
    id: 'document-amount-summary-precision-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-amount-summary-precision-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-amount-summary-precision-r01.description',
  },
  {
    id: 'data-backup-restore-serial-remap-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-restore-serial-remap-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-restore-serial-remap-r01.description',
  },
  {
    id: 'data-backup-local-restore-host-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-local-restore-host-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-local-restore-host-r01.description',
  },
  {
    id: 'sales-order-list-line-materials-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-list-line-materials-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-list-line-materials-r01.description',
  },
  {
    id: 'frontend-perf-wo-outbound-quote-r02',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.frontend-perf-wo-outbound-quote-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.frontend-perf-wo-outbound-quote-r02.description',
  },
  {
    id: 'inbound-hub-other-inbound-edit-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-hub-other-inbound-edit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-hub-other-inbound-edit-r01.description',
  },
  {
    id: 'maintenance-execution-item-requirement-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.maintenance-execution-item-requirement-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.maintenance-execution-item-requirement-r01.description',
  },
  {
    id: 'material-call-picking-sync-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-call-picking-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-call-picking-sync-r01.description',
  },
  {
    id: 'misc-voucher-submit-initiator-select-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.misc-voucher-submit-initiator-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.misc-voucher-submit-initiator-select-r01.description',
  },
  {
    id: 'quality-inspection-export-route-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-export-route-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-export-route-r01.description',
  },
  {
    id: 'pull-source-display-echo-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.pull-source-display-echo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.pull-source-display-echo-r01.description',
  },
  {
    id: 'roles-permissions-remove-top-template-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.roles-permissions-remove-top-template-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.roles-permissions-remove-top-template-r01.description',
  },
  {
    id: 'application-center-sync-menu-permission-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.application-center-sync-menu-permission-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.application-center-sync-menu-permission-r01.description',
  },
  {
    id: 'remove-equipment-spot-check-plan-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.remove-equipment-spot-check-plan-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.remove-equipment-spot-check-plan-r01.description',
  },
  {
    id: 'tenant-restore-dept-parent-fk-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-restore-dept-parent-fk-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-restore-dept-parent-fk-r01.description',
  },
  {
    id: 'other-expense-submit-approver-snapshot-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-submit-approver-snapshot-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-submit-approver-snapshot-r01.description',
  },
  {
    id: 'other-expense-edit-lines-amount-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-expense-edit-lines-amount-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-expense-edit-lines-amount-r01.description',
  },
  {
    id: 'funide-oa-rd-archive-merge-module-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.funide-oa-rd-archive-merge-module-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.funide-oa-rd-archive-merge-module-r01.description',
  },
  {
    id: 'ind-foreign-trade-unified-crm-r01',
    date: '2026-10-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ind-foreign-trade-unified-crm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-foreign-trade-unified-crm-r01.description',
  },
  {
    id: 'ind-foreign-trade-crm-gapfill-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.ind-foreign-trade-crm-gapfill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-foreign-trade-crm-gapfill-r01.description',
  },
  {
    id: 'ind-foreign-trade-unitable-3bucket-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.ind-foreign-trade-unitable-3bucket-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-foreign-trade-unitable-3bucket-r01.description',
  },
  {
    id: 'industry-pack-menu-bind-wipe-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.industry-pack-menu-bind-wipe-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.industry-pack-menu-bind-wipe-r01.description',
  },
  {
    id: 'payment-require-voucher-r01',
    date: '2026-10-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.payment-require-voucher-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-require-voucher-r01.description',
  },
  {
    id: 'app-enable-disable-perf-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.app-enable-disable-perf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-enable-disable-perf-r01.description',
  },
  {
    id: 'audit-modal-sticky-footer-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.audit-modal-sticky-footer-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-modal-sticky-footer-r01.description',
  },
  {
    id: 'audit-condition-route-actor-r02',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-condition-route-actor-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-condition-route-actor-r02.description',
  },
  {
    id: 'audit-flow-handle-anchor-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-flow-handle-anchor-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-flow-handle-anchor-r01.description',
  },
  {
    id: 'delivery-gantt-progress-bar-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-gantt-progress-bar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-gantt-progress-bar-r01.description',
  },
  {
    id: 'delivery-workbench-project-gantt-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-project-gantt-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-workbench-project-gantt-r01.description',
  },
  {
    id: 'delivery-workbench-right-panel-collapse-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.delivery-workbench-right-panel-collapse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-workbench-right-panel-collapse-r01.description',
  },
  {
    id: 'audit-execution-badge-success-color-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.audit-execution-badge-success-color-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-execution-badge-success-color-r01.description',
  },
  {
    id: 'audit-condition-route-actor-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-condition-route-actor-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-condition-route-actor-r01.description',
  },
  {
    id: 'audit-modal-flow-preview-layout-r01',
    date: '2026-10-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.audit-modal-flow-preview-layout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-modal-flow-preview-layout-r01.description',
  },
  {
    id: 'audit-uni-audit-body-patch-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-uni-audit-body-patch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-uni-audit-body-patch-r01.description',
  },
  {
    id: 'audit-future-nodes-not-skipped-r01',
    date: '2026-10-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-future-nodes-not-skipped-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-future-nodes-not-skipped-r01.description',
  },
  {
    id: 'finance-ar-ap-audit-writeback-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-ar-ap-audit-writeback-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-ar-ap-audit-writeback-r01.description',
  },
  {
    id: 'audit-condition-branch-decision-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-condition-branch-decision-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-condition-branch-decision-r01.description',
  },
  {
    id: 'audit-block-reason-current-node-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-block-reason-current-node-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-block-reason-current-node-r01.description',
  },
  {
    id: 'finance-misc-categories-kuaizhizao-api-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-misc-categories-kuaizhizao-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-misc-categories-kuaizhizao-api-r01.description',
  },
  {
    id: 'audit-hub-stale-list-gate-click-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-hub-stale-list-gate-click-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-hub-stale-list-gate-click-r01.description',
  },
  {
    id: 'audit-hub-approve-button-visible-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.audit-hub-approve-button-visible-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-hub-approve-button-visible-r01.description',
  },
  {
    id: 'finance-menu-manifest-disk-source-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-menu-manifest-disk-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-menu-manifest-disk-source-r01.description',
  },
  {
    id: 'finance-menu-single-source-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-menu-single-source-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-menu-single-source-r01.description',
  },
  {
    id: 'finance-misc-create-document-relation-filter-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-misc-create-document-relation-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-misc-create-document-relation-filter-r01.description',
  },
  {
    id: 'finance-misc-ar-ap-chain-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-misc-ar-ap-chain-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-misc-ar-ap-chain-r01.description',
  },
  {
    id: 'payment-application-pull-chain-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-pull-chain-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-application-pull-chain-r01.description',
  },
  {
    id: 'approval-prior-node-branch-decision-r01',
    date: '2026-10-14',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.approval-prior-node-branch-decision-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-prior-node-branch-decision-r01.description',
  },
  {
    id: 'kuaicaiwu-finance-menu-hierarchy-auto-repair-r02',
    date: '2026-10-14',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaicaiwu-finance-menu-hierarchy-auto-repair-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaicaiwu-finance-menu-hierarchy-auto-repair-r02.description',
  },
  {
    id: 'approval-flow-lzh-scenarios-r01',
    date: '2026-10-14',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.approval-flow-lzh-scenarios-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-flow-lzh-scenarios-r01.description',
  },
  {
    id: 'uni-import-failure-reason-modal-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-import-failure-reason-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-import-failure-reason-modal-r01.description',
  },
  {
    id: 'supplier-import-payment-account-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-import-payment-account-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-import-payment-account-r01.description',
  },
  {
    id: 'uni-import-duplicate-strategy-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-import-duplicate-strategy-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-import-duplicate-strategy-r01.description',
  },
  {
    id: 'kuaicaiwu-finance-menu-group-realign-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-finance-menu-group-realign-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaicaiwu-finance-menu-group-realign-r01.description',
  },
  {
    id: 'field-mask-decimal-sales-order-list-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.field-mask-decimal-sales-order-list-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.field-mask-decimal-sales-order-list-r01.description',
  },
  {
    id: 'kuaiplm-sample-process-manual-project-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-sample-process-manual-project-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-sample-process-manual-project-r01.description',
  },
  {
    id: 'kuaiplm-business-file-upload-delete-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-business-file-upload-delete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-business-file-upload-delete-r01.description',
  },
  {
    id: 'drawing-distribution-loan-party-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-distribution-loan-party-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-distribution-loan-party-r01.description',
  },
  {
    id: 'engineering-drawing-format-field-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.engineering-drawing-format-field-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.engineering-drawing-format-field-r01.description',
  },
  {
    id: 'kuaiai-hub-load-perf-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-hub-load-perf-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-hub-load-perf-r01.description',
  },
  {
    id: 'kuaiai-agents-mascot-1x1-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-agents-mascot-1x1-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-agents-mascot-1x1-r01.description',
  },
  {
    id: 'kuaiai-hub-act-card-offline-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-hub-act-card-offline-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-hub-act-card-offline-r01.description',
  },
  {
    id: 'kuaiai-hub-mascot-avatar-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-hub-mascot-avatar-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-hub-mascot-avatar-r01.description',
  },
  {
    id: 'kuaiai-governance-menu-order-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-governance-menu-order-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-governance-menu-order-r01.description',
  },
  {
    id: 'kuaiai-hub-charts-layout-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-hub-charts-layout-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-hub-charts-layout-r01.description',
  },
  {
    id: 'kuaiai-trust-offline-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-trust-offline-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-trust-offline-r01.description',
  },
  {
    id: 'kuaiai-pulse-offline-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-pulse-offline-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-pulse-offline-r01.description',
  },
  {
    id: 'kuaiems-measuring-basic-data-label-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiems-measuring-basic-data-label-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiems-measuring-basic-data-label-r01.description',
  },
  {
    id: 'kuaiai-insights-merge-hub-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-insights-merge-hub-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-insights-merge-hub-r01.description',
  },
  {
    id: 'prod-exec-reporting-stats-menu-order-r01',
    date: '2026-10-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.prod-exec-reporting-stats-menu-order-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.prod-exec-reporting-stats-menu-order-r01.description',
  },
  {
    id: 'inventory-qty-unit-column-align-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-qty-unit-column-align-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-qty-unit-column-align-r01.description',
  },
  {
    id: 'stocktaking-list-params-typo-r01',
    date: '2026-10-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.stocktaking-list-params-typo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.stocktaking-list-params-typo-r01.description',
  },
  {
    id: 'equip-ops-plan-scheme-params-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equip-ops-plan-scheme-params-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equip-ops-plan-scheme-params-r01.description',
  },
  {
    id: 'material-unit-display-name-everywhere-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-unit-display-name-everywhere-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-unit-display-name-everywhere-r01.description',
  },
  {
    id: 'material-unit-code-editable-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-unit-code-editable-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-unit-code-editable-r01.description',
  },
  {
    id: 'work-order-related-unit-snapshot-backfill-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-related-unit-snapshot-backfill-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-related-unit-snapshot-backfill-r01.description',
  },
  {
    id: 'material-unit-catalog-show-code-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-unit-catalog-show-code-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-unit-catalog-show-code-r01.description',
  },
  {
    id: 'inventory-unit-follows-material-base-unit-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-unit-follows-material-base-unit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-unit-follows-material-base-unit-r01.description',
  },
  {
    id: 'inventory-unit-column-uses-catalog-name-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-unit-column-uses-catalog-name-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-unit-column-uses-catalog-name-r01.description',
  },
  {
    id: 'work-order-list-quantity-column-align-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-list-quantity-column-align-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-list-quantity-column-align-r01.description',
  },
  {
    id: 'work-order-planned-qty-uses-base-unit-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-planned-qty-uses-base-unit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-planned-qty-uses-base-unit-r01.description',
  },
  {
    id: 'material-stale-production-unit-prune-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-stale-production-unit-prune-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-stale-production-unit-prune-r01.description',
  },
  {
    id: 'sales-contract-form-hooks-order-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-contract-form-hooks-order-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-contract-form-hooks-order-r01.description',
  },
  {
    id: 'production-picking-audit-start-on-create-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-audit-start-on-create-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.production-picking-audit-start-on-create-r01.description',
  },
  {
    id: 'work-order-planned-qty-unit-stale-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-planned-qty-unit-stale-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-planned-qty-unit-stale-r01.description',
  },
  {
    id: 'sales-order-drop-split-delivery-notify-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-drop-split-delivery-notify-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-drop-split-delivery-notify-r01.description',
  },
  {
    id: 'kuaiai-settings-remove-ocr-workbuddy-r02',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-settings-remove-ocr-workbuddy-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-settings-remove-ocr-workbuddy-r02.description',
  },
  {
    id: 'purchase-requisition-stock-total-popover-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-stock-total-popover-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-requisition-stock-total-popover-r01.description',
  },
  {
    id: 'config-center-kuaiplm-category-rename-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-kuaiplm-category-rename-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.config-center-kuaiplm-category-rename-r01.description',
  },
  {
    id: 'config-center-numeric-precision-cards-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-numeric-precision-cards-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.config-center-numeric-precision-cards-r01.description',
  },
  {
    id: 'config-center-audit-design-btn-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-audit-design-btn-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.config-center-audit-design-btn-r01.description',
  },
  {
    id: 'uni-audit-node-record-ui-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-audit-node-record-ui-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-audit-node-record-ui-r01.description',
  },
  {
    id: 'kuaicaiwu-finance-menu-peer-sync-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-finance-menu-peer-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaicaiwu-finance-menu-peer-sync-r01.description',
  },
  {
    id: 'kuaioa-route-permission-import-fix',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-route-permission-import-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-route-permission-import-fix.description',
  },
  {
    id: 'purchase-requisition-uni-audit-resource-fix-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-uni-audit-resource-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-uni-audit-resource-fix-r01.description',
  },
  {
    id: 'approval-status-viewer-import-fix-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-status-viewer-import-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-status-viewer-import-fix-r01.description',
  },
  {
    id: 'purchase-requisition-audit-status-fix-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-audit-status-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-audit-status-fix-r01.description',
  },
  {
    id: 'uni-audit-flow-gate-unified-r02',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-audit-flow-gate-unified-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-audit-flow-gate-unified-r02.description',
  },
  {
    id: 'uni-audit-flow-viewer-actions-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-audit-flow-viewer-actions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-audit-flow-viewer-actions-r01.description',
  },
  {
    id: 'supplier-sync-performance-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-sync-performance-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-sync-performance-r01.description',
  },
  {
    id: 'kingdee-cosmic-materialgroup-api-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-materialgroup-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-materialgroup-api-r01.description',
  },
  {
    id: 'kingdee-cosmic-supplier-api-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-supplier-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-supplier-api-r01.description',
  },
  {
    id: 'purchase-menu-labels-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-menu-labels-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-menu-labels-r01.description',
  },
  {
    id: 'payment-application-pull-payables-api-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-pull-payables-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-pull-payables-api-r01.description',
  },
  {
    id: 'payment-application-status-badge-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-status-badge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-application-status-badge-r01.description',
  },
  {
    id: 'equip-ops-scheme-bind-clients-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equip-ops-scheme-bind-clients-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equip-ops-scheme-bind-clients-r01.description',
  },
  {
    id: 'plan-scheme-bind-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.plan-scheme-bind-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.plan-scheme-bind-r01.description',
  },
  {
    id: 'equipment-spot-check-plan-r01',
    date: '2026-10-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-spot-check-plan-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-spot-check-plan-r01.description',
  },
  {
    id: 'customer-pool-hide-create-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-pool-hide-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-pool-hide-create-r01.description',
  },
  {
    id: 'kuaiiot-device-trend-chart-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiiot-device-trend-chart-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiiot-device-trend-chart-r01.description',
  },
  {
    id: 'master-data-units-sync-i18n-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-data-units-sync-i18n-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.master-data-units-sync-i18n-r01.description',
  },
  {
    id: 'common-remarks-i18n-sweep-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.common-remarks-i18n-sweep-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.common-remarks-i18n-sweep-r01.description',
  },
  {
    id: 'drawing-balloon-list-unitable-shell-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-balloon-list-unitable-shell-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-balloon-list-unitable-shell-r01.description',
  },
  {
    id: 'drawing-balloon-list-label-replace-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-balloon-list-label-replace-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-balloon-list-label-replace-r01.description',
  },
  {
    id: 'role-data-grant-persisted-function-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.role-data-grant-persisted-function-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.role-data-grant-persisted-function-r01.description',
  },
  {
    id: 'demand-computation-single-line-wo-group-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-computation-single-line-wo-group-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-computation-single-line-wo-group-r01.description',
  },
  {
    id: 'quotation-price-type-switch-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-price-type-switch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-price-type-switch-r01.description',
  },
  {
    id: 'drawing-balloon-sheet-pro-r01',
    date: '2026-10-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-balloon-sheet-pro-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-balloon-sheet-pro-r01.description',
  },
  {
    id: 'iot-auto-clear-after-work-order-end-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.iot-auto-clear-after-work-order-end-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.iot-auto-clear-after-work-order-end-r01.description',
  },
  {
    id: 'iot-connection-direction-advanced-search-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.iot-connection-direction-advanced-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.iot-connection-direction-advanced-search-r01.description',
  },
  {
    id: 'notify-warehouse-nested-tx-deadlock-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.notify-warehouse-nested-tx-deadlock-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.notify-warehouse-nested-tx-deadlock-r01.description',
  },
  {
    id: 'quality-osqc-display-label-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quality-osqc-display-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-osqc-display-label-r01.description',
  },
  {
    id: 'sales-return-customer-name-string-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-return-customer-name-string-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-return-customer-name-string-r01.description',
  },
  {
    id: 'unit-material-sync-decouple-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unit-material-sync-decouple-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unit-material-sync-decouple-r01.description',
  },
  {
    id: 'quality-patrol-form-list-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quality-patrol-form-list-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-patrol-form-list-r01.description',
  },
  {
    id: 'quality-outsource-list-align-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quality-outsource-list-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-outsource-list-align-r01.description',
  },
  {
    id: 'quality-plan-types-osqc-patrol-r01',
    date: '2026-10-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.quality-plan-types-osqc-patrol-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-plan-types-osqc-patrol-r01.description',
  },
  {
    id: 'iot-device-connection-option-direction-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.iot-device-connection-option-direction-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.iot-device-connection-option-direction-r01.description',
  },
  {
    id: 'finance-other-voucher-line-audit-columns-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-other-voucher-line-audit-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-other-voucher-line-audit-columns-r01.description',
  },
  {
    id: 'finance-other-income-code-rule-seed-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-other-income-code-rule-seed-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-other-income-code-rule-seed-r01.description',
  },
  {
    id: 'influxdb-live-connection-test-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.influxdb-live-connection-test-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.influxdb-live-connection-test-r01.description',
  },
  {
    id: 'frontend-perf-list-form-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.frontend-perf-list-form-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.frontend-perf-list-form-r01.description',
  },
  {
    id: 'work-purchase-order-detail-perf-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-purchase-order-detail-perf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-purchase-order-detail-perf-r01.description',
  },
  {
    id: 'document-trace-attach-perf-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-trace-attach-perf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-trace-attach-perf-r01.description',
  },
  {
    id: 'sales-order-detail-api-perf-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-detail-api-perf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-detail-api-perf-r01.description',
  },
  {
    id: 'kuaiiot-command-device-id-migration-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiiot-command-device-id-migration-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiiot-command-device-id-migration-r01.description',
  },
  {
    id: 'kuaiconnect-settings-lock-flash-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiconnect-settings-lock-flash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-settings-lock-flash-r01.description',
  },
  {
    id: 'sales-order-save-perf-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-save-perf-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-save-perf-r01.description',
  },
  {
    id: 'data-backup-auto-full-incremental-r01',
    date: '2026-10-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-auto-full-incremental-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-auto-full-incremental-r01.description',
  },
  {
    id: 'data-backup-broker-type-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-broker-type-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-broker-type-r01.description',
  },
  {
    id: 'data-backup-policy-test-now-r01',
    date: '2026-10-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-policy-test-now-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-policy-test-now-r01.description',
  },
  {
    id: 'iot-view-data-commands-table-scroll-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.iot-view-data-commands-table-scroll-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.iot-view-data-commands-table-scroll-r01.description',
  },
  {
    id: 'iot-auto-clear-use-device-connection-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.iot-auto-clear-use-device-connection-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.iot-auto-clear-use-device-connection-r01.description',
  },
  {
    id: 'iot-line-clear-command-list-empty-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.iot-line-clear-command-list-empty-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.iot-line-clear-command-list-empty-r01.description',
  },
  {
    id: 'iot-line-clear-mqtt-r01',
    date: '2026-10-11',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.iot-line-clear-mqtt-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.iot-line-clear-mqtt-r01.description',
  },
  {
    id: 'kuaiiot-device-status-realtime-r01',
    date: '2026-10-11',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiiot-device-status-realtime-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiiot-device-status-realtime-r01.description',
  },
  {
    id: 'finance-other-voucher-save-line-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-other-voucher-save-line-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-other-voucher-save-line-r01.description',
  },
  {
    id: 'finance-misc-category-uni-dropdown-quick-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-misc-category-uni-dropdown-quick-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-misc-category-uni-dropdown-quick-r01.description',
  },
  {
    id: 'finance-misc-category-list-shell-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-misc-category-list-shell-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-misc-category-list-shell-r01.description',
  },
  {
    id: 'finance-misc-category-toolbar-segment-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-misc-category-toolbar-segment-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-misc-category-toolbar-segment-r01.description',
  },
  {
    id: 'finance-menu-receipt-payment-groups-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-menu-receipt-payment-groups-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-menu-receipt-payment-groups-r01.description',
  },
  {
    id: 'finance-other-misc-category-seed-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-other-misc-category-seed-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-other-misc-category-seed-r01.description',
  },
  {
    id: 'finance-other-misc-counterparty-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-other-misc-counterparty-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-other-misc-counterparty-r01.description',
  },
  {
    id: 'finance-other-misc-list-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-other-misc-list-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-other-misc-list-r01.description',
  },
  {
    id: 'finance-other-misc-orm-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-other-misc-orm-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-other-misc-orm-r01.description',
  },
  {
    id: 'payment-application-uni-audit-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-uni-audit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-application-uni-audit-r01.description',
  },
  {
    id: 'payment-application-row-audit-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-row-audit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-application-row-audit-r01.description',
  },
  {
    id: 'payment-application-list-layout-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-list-layout-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-application-list-layout-r01.description',
  },
  {
    id: 'payment-application-line-schema-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-line-schema-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-application-line-schema-r01.description',
  },
  {
    id: 'payment-application-code-rule-r01',
    date: '2026-10-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-code-rule-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-application-code-rule-r01.description',
  },
  {
    id: 'payment-application-form-modal-r01',
    date: '2026-10-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-form-modal-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-application-form-modal-r01.description',
  },
  {
    id: 'finance-other-misc-vouchers-r01',
    date: '2026-10-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.finance-other-misc-vouchers-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-other-misc-vouchers-r01.description',
  },
  {
    id: 'payment-application-procurement-r01',
    date: '2026-10-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.payment-application-procurement-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.payment-application-procurement-r01.description',
  },
  {
    id: 'partner-multi-settlement-accounts-r01',
    date: '2026-10-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.partner-multi-settlement-accounts-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-multi-settlement-accounts-r01.description',
  },
  {
    id: 'purchase-requisition-line-warehouse-stock-r01',
    date: '2026-10-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-line-warehouse-stock-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-line-warehouse-stock-r01.description',
  },
  {
    id: 'equipment-master-import-export-r01',
    date: '2026-10-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-master-import-export-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-master-import-export-r01.description',
  },
  {
    id: 'tenant-switch-role-create-context-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-switch-role-create-context-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-switch-role-create-context-r01.description',
  },
  {
    id: 'other-inbound-confirm-receipt-time-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.other-inbound-confirm-receipt-time-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-inbound-confirm-receipt-time-r01.description',
  },
  {
    id: 'warehouse-route-manifest-permissions-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-route-manifest-permissions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-route-manifest-permissions-r01.description',
  },
  {
    id: 'inventory-transfer-execute-permission-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-transfer-execute-permission-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-transfer-execute-permission-r01.description',
  },
  {
    id: 'pr-suggested-supplier-searchable-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.pr-suggested-supplier-searchable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.pr-suggested-supplier-searchable-r01.description',
  },
  {
    id: 'cosmic-material-preview-no-unit-collapse-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-material-preview-no-unit-collapse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-material-preview-no-unit-collapse-r01.description',
  },
  {
    id: 'cosmic-material-select-nested-project-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-material-select-nested-project-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-material-select-nested-project-r01.description',
  },
  {
    id: 'cosmic-material-test-not-unit-collapse-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-material-test-not-unit-collapse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-material-test-not-unit-collapse-r01.description',
  },
  {
    id: 'cosmic-token-expired-auto-refresh-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-token-expired-auto-refresh-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-token-expired-auto-refresh-r01.description',
  },
  {
    id: 'cosmic-material-sync-auto-map-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-material-sync-auto-map-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-material-sync-auto-map-r01.description',
  },
  {
    id: 'cosmic-goods-class-group-sync-r01',
    date: '2026-10-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-goods-class-group-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-goods-class-group-sync-r01.description',
  },
  {
    id: 'cosmic-unit-sync-multimeasureunit-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-unit-sync-multimeasureunit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cosmic-unit-sync-multimeasureunit-r01.description',
  },
  {
    id: 'oss-order-list-without-kuaicaiwu-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.oss-order-list-without-kuaicaiwu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.oss-order-list-without-kuaicaiwu-r01.description',
  },
  {
    id: 'user-preference-atomic-jsonb-merge-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.user-preference-atomic-jsonb-merge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.user-preference-atomic-jsonb-merge-r01.description',
  },
  {
    id: 'core-system-display-grant-backfill-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.core-system-display-grant-backfill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.core-system-display-grant-backfill-r01.description',
  },
  {
    id: 'sales-order-default-salesman-badge-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-default-salesman-badge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-default-salesman-badge-r01.description',
  },
  {
    id: 'sales-order-list-detail-perf-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-list-detail-perf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-list-detail-perf-r01.description',
  },
  {
    id: 'sales-order-form-material-preload-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-form-material-preload-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-form-material-preload-r01.description',
  },
  {
    id: 'uni-material-select-reference-display-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-material-select-reference-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-material-select-reference-display-r01.description',
  },
  {
    id: 'preset-role-material-display-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.preset-role-material-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.preset-role-material-display-r01.description',
  },
  {
    id: 'connector-storage-rustfs-r01',
    date: '2026-10-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.connector-storage-rustfs-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.connector-storage-rustfs-r01.description',
  },
  {
    id: 'data-backup-policy-ux-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-policy-ux-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.data-backup-policy-ux-r01.description',
  },
  {
    id: 'data-backup-policy-schedule-storage-r01',
    date: '2026-10-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-policy-schedule-storage-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-policy-schedule-storage-r01.description',
  },
  {
    id: 'oss-pro-decouple-startup-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.oss-pro-decouple-startup-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.oss-pro-decouple-startup-r01.description',
  },
  {
    id: 'dashboard-todo-rbac-filter-r01',
    date: '2026-10-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.dashboard-todo-rbac-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dashboard-todo-rbac-filter-r01.description',
  },
  {
    id: 'data-backup-restore-target-tenant-r01',
    date: '2026-10-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-restore-target-tenant-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-restore-target-tenant-r01.description',
  },
  {
    id: 'reference-display-single-source-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.reference-display-single-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.reference-display-single-source-r01.description',
  },
  {
    id: 'kuaizhizao-reference-resources-peer-gap-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-reference-resources-peer-gap-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-reference-resources-peer-gap-r01.description',
  },
  {
    id: 'role-matrix-node-clear-select-all-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.role-matrix-node-clear-select-all-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.role-matrix-node-clear-select-all-r01.description',
  },
  {
    id: 'purchase-requisition-inquiry-display-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-inquiry-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-inquiry-display-r01.description',
  },
  {
    id: 'role-matrix-node-select-all-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.role-matrix-node-select-all-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.role-matrix-node-select-all-r01.description',
  },
  {
    id: 'role-matrix-one-click-display-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.role-matrix-one-click-display-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.role-matrix-one-click-display-r01.description',
  },
  {
    id: 'kuaiconnect-system-routes-gate-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiconnect-system-routes-gate-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiconnect-system-routes-gate-r01.description',
  },
  {
    id: 'pro-app-license-key-menu-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.pro-app-license-key-menu-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.pro-app-license-key-menu-r01.description',
  },
  {
    id: 'kuaiconnect-pro-activation-rename-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiconnect-pro-activation-rename-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-pro-activation-rename-r01.description',
  },
  {
    id: 'permission-display-echo-matrix-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.permission-display-echo-matrix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-display-echo-matrix-r01.description',
  },
  {
    id: 'sidebar-pro-badge-kuaipd-host-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sidebar-pro-badge-kuaipd-host-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sidebar-pro-badge-kuaipd-host-r01.description',
  },
  {
    id: 'master-data-process-drawings-menu-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.master-data-process-drawings-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.master-data-process-drawings-menu-r01.description',
  },
  {
    id: 'user-mgmt-list-audit-datetime-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.user-mgmt-list-audit-datetime-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.user-mgmt-list-audit-datetime-r01.description',
  },
  {
    id: 'system-users-list-roles-preview-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.system-users-list-roles-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.system-users-list-roles-preview-r01.description',
  },
  {
    id: 'kuaiplm-off-master-data-process-menu-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-off-master-data-process-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-off-master-data-process-menu-r01.description',
  },
  {
    id: 'kuaiconnect-popover-no-upgrade-btn-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiconnect-popover-no-upgrade-btn-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-popover-no-upgrade-btn-r01.description',
  },
  {
    id: 'kuaiconnect-popover-pro-features-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiconnect-popover-pro-features-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiconnect-popover-pro-features-r01.description',
  },
  {
    id: 'menu-group-kuaiconnect-rename-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.menu-group-kuaiconnect-rename-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-group-kuaiconnect-rename-r01.description',
  },
  {
    id: 'data-center-popover-kuaiconnect-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.data-center-popover-kuaiconnect-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-center-popover-kuaiconnect-r01.description',
  },
  {
    id: 'pro-app-placeholder-scan-install-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.pro-app-placeholder-scan-install-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.pro-app-placeholder-scan-install-r01.description',
  },
  {
    id: 'dedicated-host-disable-separation-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dedicated-host-disable-separation-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dedicated-host-disable-separation-r01.description',
  },
  {
    id: 'pro-app-center-order-kuailianjie-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.pro-app-center-order-kuailianjie-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.pro-app-center-order-kuailianjie-r01.description',
  },
  {
    id: 'sidebar-navigation-tree-pro-compose-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sidebar-navigation-tree-pro-compose-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sidebar-navigation-tree-pro-compose-r01.description',
  },
  {
    id: 'app-pro-migration-wave1-r01',
    date: '2026-10-11',
    type: 'major',
    titleKey: 'pages.dashboard.updateLog.entries.app-pro-migration-wave1-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.app-pro-migration-wave1-r01.description',
  },
  {
    id: 'purchase-order-batch-push-in-menu-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-batch-push-in-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-batch-push-in-menu-r01.description',
  },
  {
    id: 'toolbar-sync-hub-icon-only-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.toolbar-sync-hub-icon-only-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.toolbar-sync-hub-icon-only-r01.description',
  },
  {
    id: 'inventory-clear-tenant-removed-r01',
    date: '2026-10-11',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-clear-tenant-removed-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-clear-tenant-removed-r01.description',
  },
  {
    id: 'gitee-first-login-copy-clarity-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-first-login-copy-clarity-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-first-login-copy-clarity-r01.description',
  },
  {
    id: 'gitee-first-login-profile-form-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-first-login-profile-form-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-first-login-profile-form-r01.description',
  },
  {
    id: 'workbuddy-mcp-caddy-path-b-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.workbuddy-mcp-caddy-path-b-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.workbuddy-mcp-caddy-path-b-r01.description',
  },
  {
    id: 'personal-profile-wecom-gitee-contact-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.personal-profile-wecom-gitee-contact-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.personal-profile-wecom-gitee-contact-r01.description',
  },
  {
    id: 'workbuddy-mcp-host-only-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.workbuddy-mcp-host-only-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.workbuddy-mcp-host-only-r01.description',
  },
  {
    id: 'infra-open-api-workbuddy-preset-r01',
    date: '2026-10-11',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.infra-open-api-workbuddy-preset-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.infra-open-api-workbuddy-preset-r01.description',
  },
  {
    id: 'infra-open-api-layout-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.infra-open-api-layout-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.infra-open-api-layout-r01.description',
  },
  {
    id: 'workbuddy-connector-form-copy-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.workbuddy-connector-form-copy-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.workbuddy-connector-form-copy-r01.description',
  },
  {
    id: 'kuaiai-workbuddy-application-connector-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-workbuddy-application-connector-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-workbuddy-application-connector-r01.description',
  },
  {
    id: 'kuaiai-settings-no-ocr-card-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-settings-no-ocr-card-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-settings-no-ocr-card-r01.description',
  },
  {
    id: 'kuaiai-ocr-application-connector-r01',
    date: '2026-10-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-ocr-application-connector-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiai-ocr-application-connector-r01.description',
  },
  {
    id: 'kuaiai-bridge-workbuddy-lab-r01',
    date: '2026-10-11',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-bridge-workbuddy-lab-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-bridge-workbuddy-lab-r01.description',
  },
  {
    id: 'workplace-weather-manual-region-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.workplace-weather-manual-region-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.workplace-weather-manual-region-r01.description',
  },
  {
    id: 'workplace-weather-no-refetch-stall-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.workplace-weather-no-refetch-stall-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.workplace-weather-no-refetch-stall-r01.description',
  },
  {
    id: 'workplace-weather-15s-flash-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.workplace-weather-15s-flash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.workplace-weather-15s-flash-r01.description',
  },
  {
    id: 'approval-countersign-my-pending-task-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.approval-countersign-my-pending-task-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-countersign-my-pending-task-r01.description',
  },
  {
    id: 'gitee-oauth-drop-projects-scope-r01',
    date: '2026-10-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-oauth-drop-projects-scope-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-drop-projects-scope-r01.description',
  },
  {
    id: 'gitee-oauth-first-or-bind-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-oauth-first-or-bind-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gitee-oauth-first-or-bind-r01.description',
  },
  {
    id: 'gitee-oauth-star-guide-only-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-oauth-star-guide-only-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-star-guide-only-r01.description',
  },
  {
    id: 'gitee-oauth-star-api-deprecated-browser-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-star-api-deprecated-browser-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-star-api-deprecated-browser-r01.description',
  },
  {
    id: 'gitee-oauth-star-detect-strict-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-oauth-star-detect-strict-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-star-detect-strict-r01.description',
  },
  {
    id: 'gitee-oauth-link-modal-layout-star-detect-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-link-modal-layout-star-detect-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-link-modal-layout-star-detect-r01.description',
  },
  {
    id: 'gitee-oauth-star-panel-layout-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-oauth-star-panel-layout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-star-panel-layout-r01.description',
  },
  {
    id: 'gitee-oauth-in-modal-one-click-star-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-oauth-in-modal-one-click-star-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-in-modal-one-click-star-r01.description',
  },
  {
    id: 'gitee-oauth-star-check-link-i18n-r01',
    date: '2026-10-10',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-oauth-star-check-link-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-star-check-link-i18n-r01.description',
  },
  {
    id: 'gitee-oauth-scope-user-info-only-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-oauth-scope-user-info-only-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-scope-user-info-only-r01.description',
  },
  {
    id: 'gitee-oauth-link-complete-modal-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gitee-oauth-link-complete-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gitee-oauth-link-complete-modal-r01.description',
  },
  {
    id: 'fa-asset-category-defaults-quick-create-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.fa-asset-category-defaults-quick-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fa-asset-category-defaults-quick-create-r01.description',
  },
  {
    id: 'feishu-connector-test-url-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.feishu-connector-test-url-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.feishu-connector-test-url-r01.description',
  },
  {
    id: 'dashboard-wip-cards-wecom-width-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dashboard-wip-cards-wecom-width-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dashboard-wip-cards-wecom-width-r01.description',
  },
  {
    id: 'login-quick-dingtalk-feishu-oauth-r01',
    date: '2026-10-10',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.login-quick-dingtalk-feishu-oauth-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.login-quick-dingtalk-feishu-oauth-r01.description',
  },
  {
    id: 'login-quick-remove-wechat-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.login-quick-remove-wechat-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.login-quick-remove-wechat-r01.description',
  },
  {
    id: 'login-quick-gitee-replace-qq-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.login-quick-gitee-replace-qq-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.login-quick-gitee-replace-qq-r01.description',
  },
  {
    id: 'material-sync-ferpclsid-source-type-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-ferpclsid-source-type-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-ferpclsid-source-type-r01.description',
  },
  {
    id: 'reporting-block-revoke-after-sales-outbound-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.reporting-block-revoke-after-sales-outbound-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.reporting-block-revoke-after-sales-outbound-r01.description',
  },
  {
    id: 'kuaioa-asset-registry-redirect-fa-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-asset-registry-redirect-fa-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-asset-registry-redirect-fa-r01.description',
  },
  {
    id: 'uni-audit-flow-assignee-hint-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-audit-flow-assignee-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-audit-flow-assignee-hint-r01.description',
  },
  {
    id: 'kuaizhizao-demand-plan-custom-fields-slot-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-demand-plan-custom-fields-slot-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-demand-plan-custom-fields-slot-r01.description',
  },
  {
    id: 'platform-search-engine-indexing-toggle-r01',
    date: '2026-10-10',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.platform-search-engine-indexing-toggle-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.platform-search-engine-indexing-toggle-r01.description',
  },
  {
    id: 'kuaioa-attendance-ot-split-calendar-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-ot-split-calendar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-ot-split-calendar-r01.description',
  },
  {
    id: 'kuaioa-leave-slip-attachment-r01',
    date: '2026-10-10',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-slip-attachment-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-slip-attachment-r01.description',
  },
  {
    id: 'system-config-menu-groups-rebalance-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.system-config-menu-groups-rebalance-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.system-config-menu-groups-rebalance-r01.description',
  },
  {
    id: 'kuaiplm-deliverable-issue-grants-audit-columns-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-deliverable-issue-grants-audit-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-deliverable-issue-grants-audit-columns-r01.description',
  },
  {
    id: 'kuaiplm-bom-collab-excel-import-r01',
    date: '2026-10-10',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-bom-collab-excel-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-bom-collab-excel-import-r01.description',
  },
  {
    id: 'sidebar-menu-query-path-specificity-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sidebar-menu-query-path-specificity-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sidebar-menu-query-path-specificity-r01.description',
  },
  {
    id: 'kuaiplm-rd-deliverable-issue-orm-register-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverable-issue-orm-register-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverable-issue-orm-register-r01.description',
  },
  {
    id: 'lab-request-measure-requirement-attachments-r01',
    date: '2026-10-10',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.lab-request-measure-requirement-attachments-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.lab-request-measure-requirement-attachments-r01.description',
  },
  {
    id: 'lab-request-dept-scope-settings-r01',
    date: '2026-10-10',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.lab-request-dept-scope-settings-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.lab-request-dept-scope-settings-r01.description',
  },
  {
    id: 'dedicated-page-split-scan-r01',
    date: '2026-10-10',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.dedicated-page-split-scan-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dedicated-page-split-scan-r01.description',
  },
  {
    id: 'drawing-main-file-beforeupload-r01',
    date: '2026-10-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-main-file-beforeupload-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-main-file-beforeupload-r01.description',
  },
  {
    id: 'install-execution-detail-row-undefined-r01',
    date: '2026-10-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.install-execution-detail-row-undefined-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.install-execution-detail-row-undefined-r01.description',
  },
  {
    id: 'wecom-mobile-oauth-refresh-loop-r01',
    date: '2026-10-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wecom-mobile-oauth-refresh-loop-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wecom-mobile-oauth-refresh-loop-r01.description',
  },
  {
    id: 'customer-follow-up-create-data-scope-r02',
    date: '2026-10-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-follow-up-create-data-scope-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-follow-up-create-data-scope-r02.description',
  },
  {
    id: 'pc-audit-unreview-empty-pending-r01',
    date: '2026-10-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.pc-audit-unreview-empty-pending-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.pc-audit-unreview-empty-pending-r01.description',
  },
  {
    id: 'traceability-sankey-stack-overflow-r01',
    date: '2026-10-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.traceability-sankey-stack-overflow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.traceability-sankey-stack-overflow-r01.description',
  },
  {
    id: 'customer-follow-up-create-data-scope-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-follow-up-create-data-scope-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-follow-up-create-data-scope-r01.description',
  },
  {
    id: 'login-log-location-zhou-suffix-r02',
    date: '2026-10-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.login-log-location-zhou-suffix-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.login-log-location-zhou-suffix-r02.description',
  },
  {
    id: 'qms-system-document-approval-chain',
    date: '2026-10-08',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-system-document-approval-chain.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.qms-system-document-approval-chain.description',
  },
  {
    id: 'dedicated-app-fe-host-mirror-r01',
    date: '2026-10-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.dedicated-app-fe-host-mirror-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dedicated-app-fe-host-mirror-r01.description',
  },
  {
    id: 'work-order-split-completion-progress-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-split-completion-progress-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-split-completion-progress-r01.description',
  },
  {
    id: 'rework-lifecycle-status-i18n-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.rework-lifecycle-status-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-lifecycle-status-i18n-r01.description',
  },
  {
    id: 'work-order-nested-split-list-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-nested-split-list-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-nested-split-list-r01.description',
  },
  {
    id: 'inspection-plan-quick-type-default-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-plan-quick-type-default-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-plan-quick-type-default-r01.description',
  },
  {
    id: 'kuaiplm-l52-lab-request-workflow-r01',
    date: '2026-10-08',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-l52-lab-request-workflow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-l52-lab-request-workflow-r01.description',
  },
  {
    id: 'kuaiplm-rd-deliverables-dept-standalone-r02',
    date: '2026-10-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverables-dept-standalone-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverables-dept-standalone-r02.description',
  },
  {
    id: 'po-import-material-list-limit-r01',
    date: '2026-10-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-import-material-list-limit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.po-import-material-list-limit-r01.description',
  },
  {
    id: 'kuaiplm-rd-deliverables-list-columns-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverables-list-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverables-list-columns-r01.description',
  },
  {
    id: 'kuaiplm-rd-deliverables-list-toolbar-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverables-list-toolbar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverables-list-toolbar-r01.description',
  },
  {
    id: 'kuaiplm-rd-deliverables-standalone-r01',
    date: '2026-10-08',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverables-standalone-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverables-standalone-r01.description',
  },
  {
    id: 'ind-electronics-rd-deliverable-profile-wire-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.ind-electronics-rd-deliverable-profile-wire-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-electronics-rd-deliverable-profile-wire-r01.description',
  },
  {
    id: 'kuaiplm-sample-process-due-date-remind-r01',
    date: '2026-10-08',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-sample-process-due-date-remind-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-sample-process-due-date-remind-r01.description',
  },
  {
    id: 'ind-electronics-trial-flow-profile-wire-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.ind-electronics-trial-flow-profile-wire-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-electronics-trial-flow-profile-wire-r01.description',
  },
  {
    id: 'config-center-audit-process-show-when-off-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.config-center-audit-process-show-when-off-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.config-center-audit-process-show-when-off-r01.description',
  },
  {
    id: 'kuaiplm-project-proposal-title-optional-r01',
    date: '2026-10-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-project-proposal-title-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-project-proposal-title-optional-r01.description',
  },
  {
    id: 'kuaiplm-project-proposal-pre-project-text-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-project-proposal-pre-project-text-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-project-proposal-pre-project-text-r01.description',
  },
  {
    id: 'kuaiplm-project-proposal-dict-app-scope-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-project-proposal-dict-app-scope-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-project-proposal-dict-app-scope-r01.description',
  },
  {
    id: 'kuaizhizao-system-documents-zone-before-search-r01',
    date: '2026-10-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-zone-before-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-zone-before-search-r01.description',
  },
  {
    id: 'kuaizhizao-reports-menu-last-r02',
    date: '2026-10-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-reports-menu-last-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-reports-menu-last-r02.description',
  },
  {
    id: 'kuaiplm-aggregation-kanban-r01',
    date: '2026-10-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-aggregation-kanban-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-aggregation-kanban-r01.description',
  },
  {
    id: 'kuaiplm-lab-judgment-rule-create-button-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-lab-judgment-rule-create-button-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-lab-judgment-rule-create-button-r01.description',
  },
  {
    id: 'kuaiplm-annual-lab-plan-create-button-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-annual-lab-plan-create-button-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-annual-lab-plan-create-button-r01.description',
  },
  {
    id: 'kuaiplm-annual-lab-plan-create-lab-request-r01',
    date: '2026-10-08',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-annual-lab-plan-create-lab-request-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-annual-lab-plan-create-lab-request-r01.description',
  },
  {
    id: 'kuaiplm-rd-deliverable-issue-l53-r01',
    date: '2026-10-08',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverable-issue-l53-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverable-issue-l53-r01.description',
  },
  {
    id: 'kuaizhizao-production-daily-restore-route-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-production-daily-restore-route-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-production-daily-restore-route-r01.description',
  },
  {
    id: 'kuaizhizao-rework-plan-restore-route-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-rework-plan-restore-route-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-rework-plan-restore-route-r01.description',
  },
  {
    id: 'kuaizhizao-eight-d-collab-audit-columns-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-eight-d-collab-audit-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-eight-d-collab-audit-columns-r01.description',
  },
  {
    id: 'kuaizhizao-system-documents-status-tag-r01',
    date: '2026-10-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-status-tag-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-system-documents-status-tag-r01.description',
  },
  {
    id: 'kuaizhizao-eight-d-three-bucket-r01',
    date: '2026-10-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-eight-d-three-bucket-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-eight-d-three-bucket-r01.description',
  },
  {
    id: 'kuaizhizao-supplier-eval-three-bucket-r01',
    date: '2026-10-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-three-bucket-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-three-bucket-r01.description',
  },
  {
    id: 'kuaizhizao-quality-complaint-three-bucket-r01',
    date: '2026-10-08',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-quality-complaint-three-bucket-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-quality-complaint-three-bucket-r01.description',
  },
  {
    id: 'kuaizhizao-quality-complaint-status-tag-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-quality-complaint-status-tag-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-quality-complaint-status-tag-r01.description',
  },
  {
    id: 'kuaizhizao-supplier-eval-uuid-varchar-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-uuid-varchar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-uuid-varchar-r01.description',
  },
  {
    id: 'kuaiplm-material-review-alert-upload-import-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-material-review-alert-upload-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-material-review-alert-upload-import-r01.description',
  },
  {
    id: 'kuaiplm-material-review-useAuditRequired-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-material-review-useAuditRequired-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-material-review-useAuditRequired-r01.description',
  },
  {
    id: 'kuaioa-hr-drop-list-page-title-r01',
    date: '2026-10-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-drop-list-page-title-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hr-drop-list-page-title-r01.description',
  },
  {
    id: 'kuaioa-attendance-fill-local-patch-r01',
    date: '2026-10-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-local-patch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-fill-local-patch-r01.description',
  },
  {
    id: 'kuaioa-list-number-formatQuantity-r01',
    date: '2026-10-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-list-number-formatQuantity-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-list-number-formatQuantity-r01.description',
  },
  {
    id: 'kuaioa-payroll-welfare-employment-types-r01',
    date: '2026-10-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-welfare-employment-types-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-welfare-employment-types-r01.description',
  },
  {
    id: 'kuaioa-attendance-employment-types-r01',
    date: '2026-10-07',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-employment-types-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-employment-types-r01.description',
  },
  {
    id: 'kuaioa-day-register-alt-n-r01',
    date: '2026-10-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-day-register-alt-n-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-day-register-alt-n-r01.description',
  },
  {
    id: 'kuaioa-attendance-day-register-range-list-r01',
    date: '2026-10-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-day-register-range-list-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-day-register-range-list-r01.description',
  },
  {
    id: 'mrp-list-hide-soft-deleted-r01',
    date: '2026-10-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-list-hide-soft-deleted-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-list-hide-soft-deleted-r01.description',
  },
  {
    id: 'full-chain-hide-soft-deleted-r01',
    date: '2026-10-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.full-chain-hide-soft-deleted-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.full-chain-hide-soft-deleted-r01.description',
  },
  {
    id: 'full-chain-trace-live-doc-codes-r01',
    date: '2026-10-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.full-chain-trace-live-doc-codes-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.full-chain-trace-live-doc-codes-r01.description',
  },
  {
    id: 'approval-process-names-canonicalize-r01',
    date: '2026-10-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-process-names-canonicalize-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.approval-process-names-canonicalize-r01.description',
  },
  {
    id: 'approval-process-search-canonical-r01',
    date: '2026-10-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-process-search-canonical-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.approval-process-search-canonical-r01.description',
  },
  {
    id: 'oa-hire-form-pay-month-r01',
    date: '2026-10-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.oa-hire-form-pay-month-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.oa-hire-form-pay-month-r01.description',
  },
  {
    id: 'workshop-create-unique-pkey-r01',
    date: '2026-10-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.workshop-create-unique-pkey-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.workshop-create-unique-pkey-r01.description',
  },
  {
    id: 'login-log-ip-location-sticky-r01',
    date: '2026-10-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.login-log-ip-location-sticky-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-log-ip-location-sticky-r01.description',
  },
  {
    id: 'cosmic-warehouse-createorg-r01',
    date: '2026-10-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cosmic-warehouse-createorg-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.cosmic-warehouse-createorg-r01.description',
  },
  {
    id: 'inventory-sync-empty-batch-no-r01',
    date: '2026-10-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-sync-empty-batch-no-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-sync-empty-batch-no-r01.description',
  },
  {
    id: 'im-module-notify-dedupe-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.im-module-notify-dedupe-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.im-module-notify-dedupe-r01.description',
  },
  {
    id: 'message-subject-pipe-format-r01',
    date: '2026-10-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.message-subject-pipe-format-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.message-subject-pipe-format-r01.description',
  },
  {
    id: 'uni-im-dark-list-pane-bg-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-dark-list-pane-bg-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-dark-list-pane-bg-r01.description',
  },
  {
    id: 'mobile-local-system-notification-r01',
    date: '2026-10-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-local-system-notification-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-local-system-notification-r01.description',
  },
  {
    id: 'tech-stack-copyright-align-r01',
    date: '2026-10-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.tech-stack-copyright-align-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tech-stack-copyright-align-r01.description',
  },
  {
    id: 'login-quick-not-enabled-i18n-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.login-quick-not-enabled-i18n-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-quick-not-enabled-i18n-r01.description',
  },
  {
    id: 'login-client-download-hover-version-r01',
    date: '2026-10-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.login-client-download-hover-version-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-client-download-hover-version-r01.description',
  },
  {
    id: 'mobile-login-form-banner-gap-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-login-form-banner-gap-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-login-form-banner-gap-r01.description',
  },
  {
    id: 'mobile-login-banner-ratio-1-2-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-login-banner-ratio-1-2-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-login-banner-ratio-1-2-r01.description',
  },
  {
    id: 'mobile-login-banner-keyboard-shrink-r01',
    date: '2026-10-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-login-banner-keyboard-shrink-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-login-banner-keyboard-shrink-r01.description',
  },
  {
    id: 'mobile-workbench-my-work-order-badge-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-workbench-my-work-order-badge-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-workbench-my-work-order-badge-r01.description',
  },
  {
    id: 'mobile-approval-node-label-zh-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-node-label-zh-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-approval-node-label-zh-r01.description',
  },
  {
    id: 'mobile-approval-document-detail-r01',
    date: '2026-10-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-document-detail-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-approval-document-detail-r01.description',
  },
  {
    id: 'mobile-im-list-all-users-r01',
    date: '2026-10-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-im-list-all-users-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-im-list-all-users-r01.description',
  },
  {
    id: 'mobile-workbench-entry-badges-r01',
    date: '2026-10-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-workbench-entry-badges-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-workbench-entry-badges-r01.description',
  },
  {
    id: 'mobile-count-badge-center-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-count-badge-center-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-count-badge-center-r01.description',
  },
  {
    id: 'mobile-quality-meta-inline-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-quality-meta-inline-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-quality-meta-inline-r01.description',
  },
  {
    id: 'mobile-android-cjk-last-char-clip-r06',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r06.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r06.description',
  },
  {
    id: 'mobile-status-tabs-label-clip-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-status-tabs-label-clip-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-status-tabs-label-clip-r01.description',
  },
  {
    id: 'mobile-header-title-center-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-header-title-center-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-header-title-center-r01.description',
  },
  {
    id: 'mobile-android-cjk-last-char-clip-r05',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r05.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r05.description',
  },
  {
    id: 'mobile-android-cjk-last-char-clip-r04',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r04.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r04.description',
  },
  {
    id: 'mobile-android-cjk-last-char-clip-r03',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r03.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r03.description',
  },
  {
    id: 'mobile-android-cjk-last-char-clip-r02',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r02.description',
  },
  {
    id: 'mobile-android-cjk-last-char-clip-r01',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-android-cjk-last-char-clip-r01.description',
  },
  {
    id: 'delivery-project-substage-gantt-r01',
    date: '2026-10-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-substage-gantt-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-substage-gantt-r01.description',
  },
  {
    id: 'ind-foreign-trade-inquiry-team-r01',
    date: '2026-10-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ind-foreign-trade-inquiry-team-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.ind-foreign-trade-inquiry-team-r01.description',
  },
  {
    id: 'system-log-fuzzy-keyword-r02',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.system-log-fuzzy-keyword-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.system-log-fuzzy-keyword-r02.description',
  },
  {
    id: 'equipment-ledger-import-code-unique-r02',
    date: '2026-10-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-ledger-import-code-unique-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-ledger-import-code-unique-r02.description',
  },
  {
    id: 'kuaizhizao-quality-l68-l77-r01',
    date: '2026-10-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-quality-l68-l77-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-quality-l68-l77-r01.description',
  },
  {
    id: 'kuaiplm-rd-project-l53-l57-r01',
    date: '2026-10-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-project-l53-l57-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-project-l53-l57-r01.description',
  },
  {
    id: 'kuaiplm-rd-structure-deliverable-l42-l46-r01',
    date: '2026-10-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-structure-deliverable-l42-l46-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-structure-deliverable-l42-l46-r01.description',
  },
  {
    id: 'kuaiplm-rd-electronics-l35-l41-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-electronics-l35-l41-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-electronics-l35-l41-r01.description',
  },
  {
    id: 'approval-task-terminal-instance-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-task-terminal-instance-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-task-terminal-instance-r01.description',
  },
  {
    id: 'mobile-pending-approval-task-first-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-pending-approval-task-first-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-pending-approval-task-first-r01.description',
  },
  {
    id: 'mobile-message-approval-audit-scope-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-message-approval-audit-scope-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-message-approval-audit-scope-r01.description',
  },
  {
    id: 'mobile-pending-approvals-api-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-pending-approvals-api-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-pending-approvals-api-r01.description',
  },
  {
    id: 'mobile-approval-pending-for-user-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-pending-for-user-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-approval-pending-for-user-r01.description',
  },
  {
    id: 'mobile-approval-badge-count-align-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-badge-count-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-approval-badge-count-align-r01.description',
  },
  {
    id: 'mobile-im-peer-avatar-initial-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-im-peer-avatar-initial-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-im-peer-avatar-initial-r01.description',
  },
  {
    id: 'mobile-tab-message-badge-split-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-tab-message-badge-split-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-tab-message-badge-split-r01.description',
  },
  {
    id: 'mobile-approval-reject-modal-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-reject-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-approval-reject-modal-r01.description',
  },
  {
    id: 'mobile-status-tabs-badge-align-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-status-tabs-badge-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-status-tabs-badge-align-r01.description',
  },
  {
    id: 'mobile-message-notify-tab-badge-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-message-notify-tab-badge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-message-notify-tab-badge-r01.description',
  },
  {
    id: 'mobile-approval-inbox-align-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-approval-inbox-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-approval-inbox-align-r01.description',
  },
  {
    id: 'mobile-tab-bar-inbox-badges-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-tab-bar-inbox-badges-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-tab-bar-inbox-badges-r01.description',
  },
  {
    id: 'mobile-list-card-type-scale-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-list-card-type-scale-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-list-card-type-scale-r01.description',
  },
  {
    id: 'mobile-inbox-task-approval-deeplink-r02',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-inbox-task-approval-deeplink-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-inbox-task-approval-deeplink-r02.description',
  },
  {
    id: 'mobile-inbox-task-approval-deeplink-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-inbox-task-approval-deeplink-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-inbox-task-approval-deeplink-r01.description',
  },
  {
    id: 'mobile-workbench-grid-row-gap-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-workbench-grid-row-gap-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-workbench-grid-row-gap-r01.description',
  },
  {
    id: 'mobile-purchase-requisition-conduct-r02',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-purchase-requisition-conduct-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-purchase-requisition-conduct-r02.description',
  },
  {
    id: 'mobile-purchase-requisition-conduct-r01',
    date: '2026-10-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-purchase-requisition-conduct-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-purchase-requisition-conduct-r01.description',
  },
  {
    id: 'mobile-action-button-semantic-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-action-button-semantic-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-action-button-semantic-r01.description',
  },
  {
    id: 'mobile-mold-maint-list-cta-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-mold-maint-list-cta-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-mold-maint-list-cta-r01.description',
  },
  {
    id: 'mobile-list-local-search-fill-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-list-local-search-fill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-list-local-search-fill-r01.description',
  },
  {
    id: 'mobile-status-tabs-badge-r01',
    date: '2026-10-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-status-tabs-badge-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-status-tabs-badge-r01.description',
  },
  {
    id: 'mobile-doc-card-header-align-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-card-header-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-card-header-align-r01.description',
  },
  {
    id: 'mobile-list-single-tab-hide-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-list-single-tab-hide-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-list-single-tab-hide-r01.description',
  },
  {
    id: 'mobile-purchase-arrival-warning-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-purchase-arrival-warning-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-purchase-arrival-warning-r01.description',
  },
  {
    id: 'mobile-list-search-filter-r01',
    date: '2026-10-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-list-search-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-list-search-filter-r01.description',
  },
  {
    id: 'mobile-list-cta-dedupe-batch-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-list-cta-dedupe-batch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-list-cta-dedupe-batch-r01.description',
  },
  {
    id: 'mobile-quality-inspection-cta-bar-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-quality-inspection-cta-bar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-quality-inspection-cta-bar-r01.description',
  },
  {
    id: 'mobile-qty-format-quantity-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-qty-format-quantity-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-qty-format-quantity-r01.description',
  },
  {
    id: 'mobile-im-chat-avatar-every-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-im-chat-avatar-every-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-im-chat-avatar-every-r01.description',
  },
  {
    id: 'mobile-mes-scan-query-row-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-mes-scan-query-row-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-mes-scan-query-row-r01.description',
  },
  {
    id: 'mobile-im-group-msg-left-r01',
    date: '2026-10-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-im-group-msg-left-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-im-group-msg-left-r01.description',
  },
  {
    id: 'mobile-perf-root-bootstrap-r01',
    date: '2026-10-04',
    type: 'major',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-perf-root-bootstrap-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-perf-root-bootstrap-r01.description',
  },
  {
    id: 'mobile-perf-inbox-chat-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-perf-inbox-chat-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-perf-inbox-chat-r01.description',
  },
  {
    id: 'mobile-perf-list-load-r01',
    date: '2026-10-04',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-perf-list-load-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-perf-list-load-r01.description',
  },
  {
    id: 'mobile-mold-detail-doc-flow-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-mold-detail-doc-flow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-mold-detail-doc-flow-r01.description',
  },
  {
    id: 'mobile-equipment-detail-doc-flow-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-equipment-detail-doc-flow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-equipment-detail-doc-flow-r01.description',
  },
  {
    id: 'mobile-quality-conduct-doc-flow-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-quality-conduct-doc-flow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-quality-conduct-doc-flow-r01.description',
  },
  {
    id: 'mobile-exception-detail-doc-flow-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-exception-detail-doc-flow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-exception-detail-doc-flow-r01.description',
  },
  {
    id: 'mobile-packing-detail-doc-flow-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-packing-detail-doc-flow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-packing-detail-doc-flow-r01.description',
  },
  {
    id: 'mobile-doc-flow-mold-lists-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-mold-lists-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-mold-lists-r01.description',
  },
  {
    id: 'mobile-doc-flow-equipment-lists-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-equipment-lists-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-equipment-lists-r01.description',
  },
  {
    id: 'mobile-doc-flow-quality-lists-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-quality-lists-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-quality-lists-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-alerts-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-alerts-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-alerts-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-transfers-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-transfers-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-transfers-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-inventory-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-inventory-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-inventory-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-stocktaking-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-stocktaking-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-stocktaking-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-other-outbounds-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-other-outbounds-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-other-outbounds-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-other-inbounds-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-other-inbounds-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-other-inbounds-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-delivery-notices-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-delivery-notices-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-delivery-notices-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-sales-deliveries-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-sales-deliveries-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-sales-deliveries-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-purchase-receipts-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-purchase-receipts-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-purchase-receipts-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-fg-receipts-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-fg-receipts-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-fg-receipts-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-returns-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-returns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-returns-r01.description',
  },
  {
    id: 'mobile-doc-flow-wms-pickings-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-pickings-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-wms-pickings-r01.description',
  },
  {
    id: 'mobile-doc-flow-shipment-notices-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-shipment-notices-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-shipment-notices-r01.description',
  },
  {
    id: 'mobile-doc-flow-receipt-notices-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-receipt-notices-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-receipt-notices-r01.description',
  },
  {
    id: 'mobile-doc-flow-performance-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-performance-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-performance-r01.description',
  },
  {
    id: 'mobile-doc-flow-exception-report-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-exception-report-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-exception-report-r01.description',
  },
  {
    id: 'mobile-doc-flow-scan-report-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-scan-report-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-scan-report-r01.description',
  },
  {
    id: 'mobile-doc-flow-workshop-lists-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-workshop-lists-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-workshop-lists-r01.description',
  },
  {
    id: 'mobile-doc-flow-work-order-detail-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-work-order-detail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-work-order-detail-r01.description',
  },
  {
    id: 'mobile-doc-flow-work-order-list-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-work-order-list-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-work-order-list-r01.description',
  },
  {
    id: 'mobile-doc-flow-purchase-requisition-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-purchase-requisition-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-purchase-requisition-r01.description',
  },
  {
    id: 'mobile-doc-flow-ui-system-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-flow-ui-system-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-flow-ui-system-r01.description',
  },
  {
    id: 'mobile-doc-card-industrial-pilot-r02',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-card-industrial-pilot-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-card-industrial-pilot-r02.description',
  },
  {
    id: 'mobile-doc-card-industrial-pilot-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-doc-card-industrial-pilot-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-doc-card-industrial-pilot-r01.description',
  },
  {
    id: 'mobile-im-chat-self-align-right-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-im-chat-self-align-right-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-im-chat-self-align-right-r01.description',
  },
  {
    id: 'mobile-im-chat-markdown-table-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-im-chat-markdown-table-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-im-chat-markdown-table-r01.description',
  },
  {
    id: 'mobile-im-chat-markdown-avatar-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-im-chat-markdown-avatar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-im-chat-markdown-avatar-r01.description',
  },
  {
    id: 'mobile-inbox-loading-perf-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-inbox-loading-perf-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-inbox-loading-perf-r01.description',
  },
  {
    id: 'mobile-kuaizhizao-other-common-docs-r01',
    date: '2026-10-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-kuaizhizao-other-common-docs-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-kuaizhizao-other-common-docs-r01.description',
  },
  {
    id: 'mobile-login-platform-logo-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-login-platform-logo-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-login-platform-logo-r01.description',
  },
  {
    id: 'mobile-im-chat-wechat-r02',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-im-chat-wechat-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-im-chat-wechat-r02.description',
  },
  {
    id: 'mobile-message-notify-chips-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-message-notify-chips-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-message-notify-chips-r01.description',
  },
  {
    id: 'mobile-im-wechat-ui-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-im-wechat-ui-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-im-wechat-ui-r01.description',
  },
  {
    id: 'mobile-message-chat-tab-first-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-message-chat-tab-first-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-message-chat-tab-first-r01.description',
  },
  {
    id: 'mobile-card-radius-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-card-radius-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-card-radius-r01.description',
  },
  {
    id: 'mobile-tab-approval-split-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-tab-approval-split-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-tab-approval-split-r01.description',
  },
  {
    id: 'mobile-inbox-bell-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-inbox-bell-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-inbox-bell-r01.description',
  },
  {
    id: 'mobile-inbox-capabilities-r01',
    date: '2026-10-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-inbox-capabilities-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mobile-inbox-capabilities-r01.description',
  },
  {
    id: 'eight-d-collaboration-r01',
    date: '2026-10-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-collaboration-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-collaboration-r01.description',
  },
  {
    id: 'funide-host-pages-offline-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.funide-host-pages-offline-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.funide-host-pages-offline-r01.description',
  },
  {
    id: 'label-station-menu-offline-r02',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.label-station-menu-offline-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.label-station-menu-offline-r02.description',
  },
  {
    id: 'work-calendar-menu-remove-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-calendar-menu-remove-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-calendar-menu-remove-r01.description',
  },
  {
    id: 'shift-roster-downtime-tab-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.shift-roster-downtime-tab-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.shift-roster-downtime-tab-r01.description',
  },
  {
    id: 'shift-roster-overtime-scope-r01',
    date: '2026-10-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.shift-roster-overtime-scope-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.shift-roster-overtime-scope-r01.description',
  },
  {
    id: 'shift-roster-all-employees-view-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.shift-roster-all-employees-view-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shift-roster-all-employees-view-r01.description',
  },
  {
    id: 'shift-roster-overtime-temp-adjust-r01',
    date: '2026-10-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.shift-roster-overtime-temp-adjust-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shift-roster-overtime-temp-adjust-r01.description',
  },
  {
    id: 'shift-work-window-break-r01',
    date: '2026-10-03',
    type: 'major',
    titleKey: 'pages.dashboard.updateLog.entries.shift-work-window-break-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.shift-work-window-break-r01.description',
  },
  {
    id: 'shift-roster-employee-shift-display-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.shift-roster-employee-shift-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shift-roster-employee-shift-display-r01.description',
  },
  {
    id: 'shift-roster-quick-fill-rest-mode-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.shift-roster-quick-fill-rest-mode-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.shift-roster-quick-fill-rest-mode-r01.description',
  },
  {
    id: 'shift-list-time-range-display-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.shift-list-time-range-display-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.shift-list-time-range-display-r01.description',
  },
  {
    id: 'shift-roster-row-quick-fill-r01',
    date: '2026-10-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.shift-roster-row-quick-fill-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.shift-roster-row-quick-fill-r01.description',
  },
  {
    id: 'factory-dimension-hint-popover-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.factory-dimension-hint-popover-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.factory-dimension-hint-popover-r01.description',
  },
  {
    id: 'config-center-notification-task-search-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-notification-task-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.config-center-notification-task-search-r01.description',
  },
  {
    id: 'config-center-audit-categories-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-audit-categories-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.config-center-audit-categories-r01.description',
  },
  {
    id: 'config-center-param-sections-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-param-sections-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.config-center-param-sections-r01.description',
  },
  {
    id: 'department-list-manager-before-remark-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.department-list-manager-before-remark-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.department-list-manager-before-remark-r01.description',
  },
  {
    id: 'user-clear-position-persist-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.user-clear-position-persist-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.user-clear-position-persist-r01.description',
  },
  {
    id: 'sidebar-app-menu-permission-version-refetch-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sidebar-app-menu-permission-version-refetch-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sidebar-app-menu-permission-version-refetch-r01.description',
  },
  {
    id: 'department-manager-show-dept-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.department-manager-show-dept-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.department-manager-show-dept-r01.description',
  },
  {
    id: 'department-remove-link-preset-managers-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.department-remove-link-preset-managers-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.department-remove-link-preset-managers-r01.description',
  },
  {
    id: 'org-preset-rd-equipment-trim-clerk-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.org-preset-rd-equipment-trim-clerk-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.org-preset-rd-equipment-trim-clerk-r01.description',
  },
  {
    id: 'user-batch-menu-keep-selection-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.user-batch-menu-keep-selection-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.user-batch-menu-keep-selection-r01.description',
  },
  {
    id: 'user-form-quick-create-org-role-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.user-form-quick-create-org-role-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.user-form-quick-create-org-role-r01.description',
  },
  {
    id: 'workplace-tab-always-present-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.workplace-tab-always-present-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.workplace-tab-always-present-r01.description',
  },
  {
    id: 'user-batch-actions-menu-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.user-batch-actions-menu-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.user-batch-actions-menu-r01.description',
  },
  {
    id: 'user-batch-set-org-role-status-r01',
    date: '2026-10-03',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.user-batch-set-org-role-status-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.user-batch-set-org-role-status-r01.description',
  },
  {
    id: 'workplace-tab-unclosable-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.workplace-tab-unclosable-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.workplace-tab-unclosable-r01.description',
  },
  {
    id: 'unitab-right-click-refresh-r01',
    date: '2026-10-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitab-right-click-refresh-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitab-right-click-refresh-r01.description',
  },
  {
    id: 'department-manager-quick-create-user-r01',
    date: '2026-10-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.department-manager-quick-create-user-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.department-manager-quick-create-user-r01.description',
  },
  {
    id: 'onboarding-detail-check-icon-after-name-r01',
    date: '2026-10-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.onboarding-detail-check-icon-after-name-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.onboarding-detail-check-icon-after-name-r01.description',
  },
  {
    id: 'onboarding-process-flow-removed-r01',
    date: '2026-10-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.onboarding-process-flow-removed-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.onboarding-process-flow-removed-r01.description',
  },
  {
    id: 'onboarding-wizard-pane-shell-r01',
    date: '2026-10-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.onboarding-wizard-pane-shell-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.onboarding-wizard-pane-shell-r01.description',
  },
  {
    id: 'onboarding-role-guide-api-path-r01',
    date: '2026-10-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.onboarding-role-guide-api-path-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.onboarding-role-guide-api-path-r01.description',
  },
  {
    id: 'dev-hmr-appshell-spin-fix-r01',
    date: '2026-10-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dev-hmr-appshell-spin-fix-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dev-hmr-appshell-spin-fix-r01.description',
  },
  {
    id: 'onboarding-wizard-completed-open-r01',
    date: '2026-10-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.onboarding-wizard-completed-open-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.onboarding-wizard-completed-open-r01.description',
  },
  {
    id: 'onboarding-wizard-go-live-paths-r01',
    date: '2026-10-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.onboarding-wizard-go-live-paths-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.onboarding-wizard-go-live-paths-r01.description',
  },
  {
    id: 'unitable-system-audit-backup-package-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-system-audit-backup-package-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-system-audit-backup-package-list-search-r01.description',
  },
  {
    id: 'unitable-system-approval-print-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-system-approval-print-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-system-approval-print-list-search-r01.description',
  },
  {
    id: 'unitable-hub-contract-finance-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-hub-contract-finance-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-hub-contract-finance-list-search-r01.description',
  },
  {
    id: 'unitable-kz-sales-purchase-doc-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-kz-sales-purchase-doc-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-kz-sales-purchase-doc-list-search-r01.description',
  },
  {
    id: 'unitable-list-search-lifecycle-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-list-search-lifecycle-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-list-search-lifecycle-r01.description',
  },
  {
    id: 'unitable-plm-kz-production-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-plm-kz-production-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-plm-kz-production-list-search-r01.description',
  },
  {
    id: 'unitable-master-data-list-core-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-master-data-list-core-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-master-data-list-core-search-r01.description',
  },
  {
    id: 'unitable-kz-warehouse-equipment-list-core-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-kz-warehouse-equipment-list-core-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-kz-warehouse-equipment-list-core-r01.description',
  },
  {
    id: 'unitable-kz-list-core-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-kz-list-core-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-kz-list-core-search-r01.description',
  },
  {
    id: 'unitable-system-infra-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-system-infra-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-system-infra-list-search-r01.description',
  },
  {
    id: 'unitable-system-master-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-system-master-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-system-master-list-search-r01.description',
  },
  {
    id: 'unitable-list-search-tail-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-list-search-tail-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-list-search-tail-r01.description',
  },
  {
    id: 'unitable-sales-crm-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-sales-crm-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-sales-crm-list-search-r01.description',
  },
  {
    id: 'unitable-finance-report-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-finance-report-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-finance-report-list-search-r01.description',
  },
  {
    id: 'unitable-oa-finance-master-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-oa-finance-master-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-oa-finance-master-list-search-r01.description',
  },
  {
    id: 'unitable-qms-misc-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-qms-misc-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-qms-misc-list-search-r01.description',
  },
  {
    id: 'unitable-plan-management-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-plan-management-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-plan-management-list-search-r01.description',
  },
  {
    id: 'unitable-delivery-project-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-delivery-project-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-delivery-project-list-search-r01.description',
  },
  {
    id: 'unitable-aftersales-list-search-r02',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-aftersales-list-search-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-aftersales-list-search-r02.description',
  },
  {
    id: 'unitable-logistics-aftersales-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-logistics-aftersales-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-logistics-aftersales-list-search-r01.description',
  },
  {
    id: 'unitable-equipment-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-equipment-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-equipment-list-search-r01.description',
  },
  {
    id: 'unitable-quality-complaint-iso-clause-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-quality-complaint-iso-clause-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-quality-complaint-iso-clause-search-r01.description',
  },
  {
    id: 'unitable-outsource-settlement-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-outsource-settlement-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-outsource-settlement-list-search-r01.description',
  },
  {
    id: 'unitable-warehouse-toolbar-scope-params-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-warehouse-toolbar-scope-params-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-warehouse-toolbar-scope-params-r01.description',
  },
  {
    id: 'unitable-production-daily-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-production-daily-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-production-daily-list-search-r01.description',
  },
  {
    id: 'unitable-purchase-arrival-warning-search-r01',
    date: '2026-10-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-purchase-arrival-warning-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-purchase-arrival-warning-search-r01.description',
  },
  {
    id: 'unitable-drawing-vault-tree-filter-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-drawing-vault-tree-filter-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-drawing-vault-tree-filter-r01.description',
  },
  {
    id: 'unitable-drawing-doc-list-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-drawing-doc-list-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-drawing-doc-list-search-r01.description',
  },
  {
    id: 'unitable-list-legacy-protable-search-r02',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-list-legacy-protable-search-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-list-legacy-protable-search-r02.description',
  },
  {
    id: 'unitable-list-legacy-protable-search-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-list-legacy-protable-search-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-list-legacy-protable-search-r01.description',
  },
  {
    id: 'unitable-list-search-form-values-r03',
    date: '2026-10-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-list-search-form-values-r03.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-list-search-form-values-r03.description',
  },
  {
    id: 'unitable-list-search-form-values-r02',
    date: '2026-10-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-list-search-form-values-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-list-search-form-values-r02.description',
  },
  {
    id: 'unitable-list-search-form-values-r01',
    date: '2026-10-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-list-search-form-values-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-list-search-form-values-r01.description',
  },
  {
    id: 'unitable-pinned-search-engine-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-pinned-search-engine-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-pinned-search-engine-r01.description',
  },
  {
    id: 'tenant-list-sort-last-login-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-list-sort-last-login-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tenant-list-sort-last-login-r01.description',
  },
  {
    id: 'user-list-roles-column-width-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.user-list-roles-column-width-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.user-list-roles-column-width-r01.description',
  },
  {
    id: 'department-code-column-width-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.department-code-column-width-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.department-code-column-width-r01.description',
  },
  {
    id: 'infra-admin-info-profile-layout-r01',
    date: '2026-10-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.infra-admin-info-profile-layout-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.infra-admin-info-profile-layout-r01.description',
  },
  {
    id: 'unitable-default-page-size-site-setting-r01',
    date: '2026-10-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-default-page-size-site-setting-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-default-page-size-site-setting-r01.description',
  },
  {
    id: 'unitable-marker-badge-vertical-align-r01',
    date: '2026-10-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-marker-badge-vertical-align-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-marker-badge-vertical-align-r01.description',
  },
  {
    id: 'qms-preset-clauses-three-standards-r01',
    date: '2026-09-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.qms-preset-clauses-three-standards-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-preset-clauses-three-standards-r01.description',
  },
  {
    id: 'qms-system-document-evidence-attachments-r01',
    date: '2026-09-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.qms-system-document-evidence-attachments-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-system-document-evidence-attachments-r01.description',
  },
  {
    id: 'qms-clause-link-audit-columns-r01',
    date: '2026-09-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.qms-clause-link-audit-columns-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-clause-link-audit-columns-r01.description',
  },
  {
    id: 'qms-clause-management-three-column-r01',
    date: '2026-09-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.qms-clause-management-three-column-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-clause-management-three-column-r01.description',
  },
  {
    id: 'qms-multi-standard-clauses-r01',
    date: '2026-09-30',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-multi-standard-clauses-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-multi-standard-clauses-r01.description',
  },
  {
    id: 'equipment-ledger-import-upsert-r01',
    date: '2026-09-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-ledger-import-upsert-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-ledger-import-upsert-r01.description',
  },
  {
    id: 'measuring-instrument-ledger-import-r01',
    date: '2026-09-30',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instrument-ledger-import-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.measuring-instrument-ledger-import-r01.description',
  },
  {
    id: 'login-quick-providers-r01',
    date: '2026-09-30',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.login-quick-providers-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-quick-providers-r01.description',
  },
  {
    id: 'uni-push-pushed-docs-r01',
    date: '2026-09-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-push-pushed-docs-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-push-pushed-docs-r01.description',
  },
  {
    id: 'unitable-push-after-create-order-r01',
    date: '2026-09-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-push-after-create-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitable-push-after-create-order-r01.description',
  },
  {
    id: 'unitable-toolbar-plain-label-font-r01',
    date: '2026-09-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-toolbar-plain-label-font-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitable-toolbar-plain-label-font-r01.description',
  },
  {
    id: 'warehouse-source-doc-link-r01',
    date: '2026-09-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-source-doc-link-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-source-doc-link-r01.description',
  },
  {
    id: 'inline-marker-tag-preview-middle-align-r01',
    date: '2026-09-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inline-marker-tag-preview-middle-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inline-marker-tag-preview-middle-align-r01.description',
  },
  {
    id: 'quality-inspection-conduct-plan-list-r01',
    date: '2026-09-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-conduct-plan-list-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-conduct-plan-list-r01.description',
  },
  {
    id: 'quality-inspection-conduct-plan-label-r01',
    date: '2026-09-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-conduct-plan-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-conduct-plan-label-r01.description',
  },
  {
    id: 'quality-inspection-plan-switch-conduct-modal-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-plan-switch-conduct-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-plan-switch-conduct-modal-r01.description',
  },
  {
    id: 'quality-inspection-plan-switch-r01',
    date: '2026-09-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-plan-switch-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.quality-inspection-plan-switch-r01.description',
  },
  {
    id: 'quality-inspection-attachments-after-complete-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-attachments-after-complete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-attachments-after-complete-r01.description',
  },
  {
    id: 'kuaicaiwu-notes-form-grid-batch-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-notes-form-grid-batch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaicaiwu-notes-form-grid-batch-r01.description',
  },
  {
    id: 'kuaicaiwu-refund-list-batch-select-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-refund-list-batch-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaicaiwu-refund-list-batch-select-r01.description',
  },
  {
    id: 'kuaicaiwu-ar-ap-toolbar-push-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-ar-ap-toolbar-push-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaicaiwu-ar-ap-toolbar-push-r01.description',
  },
  {
    id: 'material-buy-default-suppliers-multi-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-buy-default-suppliers-multi-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-buy-default-suppliers-multi-r01.description',
  },
  {
    id: 'customer-contact-phone-optional-r01',
    date: '2026-09-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-contact-phone-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-contact-phone-optional-r01.description',
  },
  {
    id: 'user-create-phone-optional-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.user-create-phone-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.user-create-phone-optional-r01.description',
  },
  {
    id: 'file-preview-txt-overlay-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.file-preview-txt-overlay-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.file-preview-txt-overlay-r01.description',
  },
  {
    id: 'file-preview-excel-univer-overlay-r01',
    date: '2026-09-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.file-preview-excel-univer-overlay-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.file-preview-excel-univer-overlay-r01.description',
  },
  {
    id: 'file-preview-excel-univer-scroll-r01',
    date: '2026-09-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.file-preview-excel-univer-scroll-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.file-preview-excel-univer-scroll-r01.description',
  },
  {
    id: 'file-preview-excel-univer-sheet-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.file-preview-excel-univer-sheet-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.file-preview-excel-univer-sheet-r01.description',
  },
  {
    id: 'file-preview-libreoffice-advanced-r01',
    date: '2026-09-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.file-preview-libreoffice-advanced-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.file-preview-libreoffice-advanced-r01.description',
  },
  {
    id: 'file-preview-office-react-doc-viewer-r01',
    date: '2026-09-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.file-preview-office-react-doc-viewer-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.file-preview-office-react-doc-viewer-r01.description',
  },
  {
    id: 'kuaioa-employee-batch-import-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-batch-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-batch-import-r01.description',
  },
  {
    id: 'chunked-import-write-rate-limit-r01',
    date: '2026-09-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.chunked-import-write-rate-limit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.chunked-import-write-rate-limit-r01.description',
  },
  {
    id: 'uniimport-xlsx-self-closing-cell-r01',
    date: '2026-09-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uniimport-xlsx-self-closing-cell-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uniimport-xlsx-self-closing-cell-r01.description',
  },
  {
    id: 'kuaioa-employee-import-uniimport-code-r01',
    date: '2026-09-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-import-uniimport-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-import-uniimport-code-r01.description',
  },
  {
    id: 'kuaioa-employee-import-date-normalize-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-import-date-normalize-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-import-date-normalize-r01.description',
  },
  {
    id: 'kuaioa-employee-import-template-code-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-import-template-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-import-template-code-r01.description',
  },
  {
    id: 'kuaioa-employee-import-xlsx-date-r01',
    date: '2026-09-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-import-xlsx-date-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-import-xlsx-date-r01.description',
  },
  {
    id: 'deploy-wizard-optional-deps-menu-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.deploy-wizard-optional-deps-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.deploy-wizard-optional-deps-menu-r01.description',
  },
  {
    id: 'deploy-wizard-migrate-menu-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.deploy-wizard-migrate-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.deploy-wizard-migrate-menu-r01.description',
  },
  {
    id: 'deploy-optional-backend-deps-r01',
    date: '2026-09-29',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.deploy-optional-backend-deps-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.deploy-optional-backend-deps-r01.description',
  },
  {
    id: 'permission-governance-affiliate-r01',
    date: '2026-09-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.permission-governance-affiliate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-governance-affiliate-r01.description',
  },
  {
    id: 'material-detail-drawing-perm-r01',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-detail-drawing-perm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-detail-drawing-perm-r01.description',
  },
  {
    id: 'material-sync-binding-bom-perm-r01',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-sync-binding-bom-perm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-sync-binding-bom-perm-r01.description',
  },
  {
    id: 'material-form-process-route-perm-r01',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-form-process-route-perm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-form-process-route-perm-r01.description',
  },
  {
    id: 'file-preview-notfound-import-r01',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.file-preview-notfound-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.file-preview-notfound-import-r01.description',
  },
  {
    id: 'role-permission-version-null-unique-r01',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.role-permission-version-null-unique-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.role-permission-version-null-unique-r01.description',
  },
  {
    id: 'order-push-prepayment-receipt-r01',
    date: '2026-09-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.order-push-prepayment-receipt-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.order-push-prepayment-receipt-r01.description',
  },
  {
    id: 'bank-account-statement-uniimport-r01',
    date: '2026-09-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.bank-account-statement-uniimport-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bank-account-statement-uniimport-r01.description',
  },
  {
    id: 'finance-invoice-fill-number-approved-r01',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-invoice-fill-number-approved-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-invoice-fill-number-approved-r01.description',
  },
  {
    id: 'purchase-order-push-invoice-number-r01',
    date: '2026-09-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-push-invoice-number-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-push-invoice-number-r01.description',
  },
  {
    id: 'finance-voucher-confirm-bank-first-r01',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-voucher-confirm-bank-first-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-voucher-confirm-bank-first-r01.description',
  },
  {
    id: 'sales-order-linked-demand-status-align-r01',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-linked-demand-status-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-linked-demand-status-align-r01.description',
  },
  {
    id: 'customer-pool-inactive-alert-days-r01',
    date: '2026-09-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.customer-pool-inactive-alert-days-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-pool-inactive-alert-days-r01.description',
  },
  {
    id: 'customer-pool-level-badge-i18n-r01',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-pool-level-badge-i18n-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.customer-pool-level-badge-i18n-r01.description',
  },
  {
    id: 'sales-review-form-code-field-order-r01',
    date: '2026-09-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-review-form-code-field-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-review-form-code-field-order-r01.description',
  },
  {
    id: 'sales-review-dept-plan-table-r01',
    date: '2026-09-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-review-dept-plan-table-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-review-dept-plan-table-r01.description',
  },
  {
    id: 'work-order-equipment-dispatch-ledger-status-r07',
    date: '2026-09-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-ledger-status-r07.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-ledger-status-r07.description',
  },
  {
    id: 'work-order-equipment-dispatch-capable-sort-r06',
    date: '2026-09-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-capable-sort-r06.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-capable-sort-r06.description',
  },
  {
    id: 'infra-superadmin-change-password-r01',
    date: '2026-09-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.infra-superadmin-change-password-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.infra-superadmin-change-password-r01.description',
  },
  {
    id: 'work-order-equipment-dispatch-card-snapshot-r05',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-card-snapshot-r05.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-card-snapshot-r05.description',
  },
  {
    id: 'work-order-equipment-dispatch-filter-multiselect-r04',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-filter-multiselect-r04.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-filter-multiselect-r04.description',
  },
  {
    id: 'work-order-equipment-dispatch-select-modal-r03',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-select-modal-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-select-modal-r03.description',
  },
  {
    id: 'work-order-equipment-dispatch-cards-r02',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-cards-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-equipment-dispatch-cards-r02.description',
  },
  {
    id: 'packing-binding-qrcode-preview-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.packing-binding-qrcode-preview-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.packing-binding-qrcode-preview-r01.description',
  },
  {
    id: 'packing-binding-capability-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.packing-binding-capability-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.packing-binding-capability-r01.description',
  },
  {
    id: 'plan-dashboard-load-perf-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.plan-dashboard-load-perf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.plan-dashboard-load-perf-r01.description',
  },
  {
    id: 'rework-menu-to-ind-electronics-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.rework-menu-to-ind-electronics-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-menu-to-ind-electronics-r01.description',
  },
  {
    id: 'label-station-menu-offline-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.label-station-menu-offline-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.label-station-menu-offline-r01.description',
  },
  {
    id: 'equipment-status-fixed-right-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-status-fixed-right-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-status-fixed-right-r01.description',
  },
  {
    id: 'equipment-form-tabs-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-form-tabs-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-form-tabs-r01.description',
  },
  {
    id: 'equipment-capable-operations-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-capable-operations-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-capable-operations-r01.description',
  },
  {
    id: 'official-api-library-third-party-catalog-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.official-api-library-third-party-catalog-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.official-api-library-third-party-catalog-r01.description',
  },
  {
    id: 'official-api-library-submit-client-channel-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.official-api-library-submit-client-channel-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.official-api-library-submit-client-channel-r01.description',
  },
  {
    id: 'kuaioa-hr-import-export-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-import-export-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hr-import-export-r01.description',
  },
  {
    id: 'workshops-plant-col-ellipsis-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.workshops-plant-col-ellipsis-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.workshops-plant-col-ellipsis-r01.description',
  },
  {
    id: 'kuaioa-hr-leave-deduct-rest-menu-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-leave-deduct-rest-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hr-leave-deduct-rest-menu-r01.description',
  },
  {
    id: 'kuaioa-leave-workshop-line-select-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-workshop-line-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-workshop-line-select-r01.description',
  },
  {
    id: 'kuaioa-employee-workshop-select-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-workshop-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-workshop-select-r01.description',
  },
  {
    id: 'unmatched-app-route-tenant-redirect-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unmatched-app-route-tenant-redirect-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unmatched-app-route-tenant-redirect-r01.description',
  },
  {
    id: 'customer-select-remote-search-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-select-remote-search-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-select-remote-search-r01.description',
  },
  {
    id: 'kuaioa-wage-register-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-wage-register-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-wage-register-r01.description',
  },
  {
    id: 'kuaioa-temp-register-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-temp-register-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-temp-register-r01.description',
  },
  {
    id: 'ind-foreign-trade-full-plugin-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ind-foreign-trade-full-plugin-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-foreign-trade-full-plugin-r01.description',
  },
  {
    id: 'kuaioa-annual-stats-name-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-annual-stats-name-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-annual-stats-name-r01.description',
  },
  {
    id: 'kuaioa-living-payout-empty-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-living-payout-empty-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-living-payout-empty-r01.description',
  },
  {
    id: 'kuaioa-payroll-guide-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-guide-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-guide-r01.description',
  },
  {
    id: 'ind-foreign-trade-menu-rename-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.ind-foreign-trade-menu-rename-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-foreign-trade-menu-rename-r01.description',
  },
  {
    id: 'customer-crm-follow-strengthen-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.customer-crm-follow-strengthen-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-crm-follow-strengthen-r01.description',
  },
  {
    id: 'kuaioa-leave-form-simplify-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-leave-form-simplify-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-leave-form-simplify-r01.description',
  },
  {
    id: 'kuaioa-hire-leave-register-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hire-leave-register-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hire-leave-register-r01.description',
  },
  {
    id: 'customer-crm-follow-foreign-trade-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.customer-crm-follow-foreign-trade-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.customer-crm-follow-foreign-trade-r01.description',
  },
  {
    id: 'kuaioa-employee-labor-type-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-labor-type-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-labor-type-r01.description',
  },
  {
    id: 'infra-open-platform-tenant-select-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.infra-open-platform-tenant-select-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.infra-open-platform-tenant-select-r01.description',
  },
  {
    id: 'infra-open-platform-menu-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.infra-open-platform-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.infra-open-platform-menu-r01.description',
  },
  {
    id: 'mobile-equip-upload-category-perm-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-equip-upload-category-perm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-equip-upload-category-perm-r01.description',
  },
  {
    id: 'sales-order-form-dropdown-perf-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-form-dropdown-perf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-form-dropdown-perf-r01.description',
  },
  {
    id: 'gl-exchange-rate-multi-source-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-multi-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-exchange-rate-multi-source-r01.description',
  },
  {
    id: 'currency-dict-hkd-sgd-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.currency-dict-hkd-sgd-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.currency-dict-hkd-sgd-r01.description',
  },
  {
    id: 'gl-exchange-rate-list-layout-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-list-layout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-exchange-rate-list-layout-r01.description',
  },
  {
    id: 'gl-exchange-rate-preset-fetch-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-preset-fetch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-exchange-rate-preset-fetch-r01.description',
  },
  {
    id: 'gl-exchange-rate-audit-columns-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-audit-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-exchange-rate-audit-columns-r01.description',
  },
  {
    id: 'material-return-batch-confirm-atomic-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-return-batch-confirm-atomic-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-return-batch-confirm-atomic-r01.description',
  },
  {
    id: 'material-borrow-create-confirm-atomic-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-borrow-create-confirm-atomic-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-borrow-create-confirm-atomic-r01.description',
  },
  {
    id: 'material-borrow-warehouse-material-filter-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-borrow-warehouse-material-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-borrow-warehouse-material-filter-r01.description',
  },
  {
    id: 'custom-field-form-label-tag-align-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-field-form-label-tag-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-form-label-tag-align-r01.description',
  },
  {
    id: 'standard-cost-edit-save-r02',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.standard-cost-edit-save-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.standard-cost-edit-save-r02.description',
  },
  {
    id: 'gl-exchange-rate-orm-register-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-orm-register-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-orm-register-r01.description',
  },
  {
    id: 'gl-exchange-rate-menu-sync-r01',
    date: '2026-09-27',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-menu-sync-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-menu-sync-r01.description',
  },
  {
    id: 'sales-review-dept-plan-r01',
    date: '2026-09-27',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-review-dept-plan-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-review-dept-plan-r01.description',
  },
  {
    id: 'gl-exchange-rate-master-r01',
    date: '2026-09-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-master-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-exchange-rate-master-r01.description',
  },
  {
    id: 'over-issue-ratio-zero-enforce-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.over-issue-ratio-zero-enforce-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.over-issue-ratio-zero-enforce-r01.description',
  },
  {
    id: 'sales-order-list-business-config-import-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-list-business-config-import-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-list-business-config-import-r01.description',
  },
  {
    id: 'material-outsource-source-optional-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-outsource-source-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-outsource-source-optional-r01.description',
  },
  {
    id: 'iqc-pull-from-purchase-order-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.iqc-pull-from-purchase-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.iqc-pull-from-purchase-order-r01.description',
  },
  {
    id: 'po-push-iqc-qty-notes-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.po-push-iqc-qty-notes-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-push-iqc-qty-notes-r01.description',
  },
  {
    id: 'sales-order-fx-exchange-rate-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-fx-exchange-rate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-fx-exchange-rate-r01.description',
  },
  {
    id: 'production-picking-keyword-material-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-keyword-material-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-keyword-material-r01.description',
  },
  {
    id: 'production-picking-picker-confirm-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-picker-confirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-picker-confirm-r01.description',
  },
  {
    id: 'work-order-op-planned-time-sync-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-op-planned-time-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-op-planned-time-sync-r01.description',
  },
  {
    id: 'nc-defect-budget-orphan-scrap-wh-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.nc-defect-budget-orphan-scrap-wh-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.nc-defect-budget-orphan-scrap-wh-r01.description',
  },
  {
    id: 'gl-voucher-department-options-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-department-options-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-voucher-department-options-r01.description',
  },
  {
    id: 'gl-refund-voucher-red-ink-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-refund-voucher-red-ink-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-refund-voucher-red-ink-r01.description',
  },
  {
    id: 'gl-period-close-trial-imbalance-detail-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-period-close-trial-imbalance-detail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-period-close-trial-imbalance-detail-r01.description',
  },
  {
    id: 'after-sales-repair-order-row-action-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.after-sales-repair-order-row-action-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.after-sales-repair-order-row-action-r01.description',
  },
  {
    id: 'gl-voucher-attachments-header-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-attachments-header-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-voucher-attachments-header-r01.description',
  },
  {
    id: 'gl-voucher-list-detail-action-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-list-detail-action-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-voucher-list-detail-action-r01.description',
  },
  {
    id: 'material-call-pick-over-issue-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-call-pick-over-issue-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-call-pick-over-issue-r01.description',
  },
  {
    id: 'operation-over-report-first-op-incoming-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.operation-over-report-first-op-incoming-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.operation-over-report-first-op-incoming-r01.description',
  },
  {
    id: 'quality-inspect-button-execute-grant-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspect-button-execute-grant-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspect-button-execute-grant-r01.description',
  },
  {
    id: 'purchase-receipt-inbound-data-scope-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-inbound-data-scope-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-receipt-inbound-data-scope-r01.description',
  },
  {
    id: 'material-export-model-field-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-export-model-field-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-export-model-field-r01.description',
  },
  {
    id: 'outbound-sales-order-pull-partial-qty-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-sales-order-pull-partial-qty-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-sales-order-pull-partial-qty-r01.description',
  },
  {
    id: 'row-action-execute-permission-align-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.row-action-execute-permission-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.row-action-execute-permission-align-r01.description',
  },
  {
    id: 'process-operations-export-all-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.process-operations-export-all-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-operations-export-all-r01.description',
  },
  {
    id: 'purchase-order-invoice-prepayment-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-invoice-prepayment-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-invoice-prepayment-r01.description',
  },
  {
    id: 'purchase-order-push-invoice-code-r02',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-push-invoice-code-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-push-invoice-code-r02.description',
  },
  {
    id: 'sales-order-push-purchase-buy-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-purchase-buy-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-purchase-buy-r01.description',
  },
  {
    id: 'tortoise-orm-reset-apps-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tortoise-orm-reset-apps-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tortoise-orm-reset-apps-r01.description',
  },
  {
    id: 'material-review-l40-template-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-review-l40-template-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-review-l40-template-r01.description',
  },
  {
    id: 'windows-install-download-mirrors-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.windows-install-download-mirrors-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.windows-install-download-mirrors-r01.description',
  },
  {
    id: 'rd-schematic-gerber-l39-naming-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rd-schematic-gerber-l39-naming-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-schematic-gerber-l39-naming-r01.description',
  },
  {
    id: 'rd-software-spec-l38-naming-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rd-software-spec-l38-naming-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-software-spec-l38-naming-r01.description',
  },
  {
    id: 'rd-part-spec-l37-material-catalog-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rd-part-spec-l37-material-catalog-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-part-spec-l37-material-catalog-r01.description',
  },
  {
    id: 'rd-file-change-l34-deliverable-ux-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rd-file-change-l34-deliverable-ux-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-file-change-l34-deliverable-ux-r01.description',
  },
  {
    id: 'purchase-order-push-invoice-code-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-push-invoice-code-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-push-invoice-code-r01.description',
  },
  {
    id: 'unitable-fixed-column-offset-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-fixed-column-offset-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitable-fixed-column-offset-r01.description',
  },
  {
    id: 'unitable-header-width-single-pass-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-header-width-single-pass-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitable-header-width-single-pass-r01.description',
  },
  {
    id: 'ind-relay-remark-i18n-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.ind-relay-remark-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-relay-remark-i18n-r01.description',
  },
  {
    id: 'workplace-tab-stay-until-close-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.workplace-tab-stay-until-close-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.workplace-tab-stay-until-close-r01.description',
  },
  {
    id: 'ind-relay-orm-hot-reload-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.ind-relay-orm-hot-reload-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-relay-orm-hot-reload-r01.description',
  },
  {
    id: 'first-screen-defer-unused-panels-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.first-screen-defer-unused-panels-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.first-screen-defer-unused-panels-r01.description',
  },
  {
    id: 'wip-card-plain-dark-title-white-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.wip-card-plain-dark-title-white-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wip-card-plain-dark-title-white-r01.description',
  },
  {
    id: 'page-load-drop-cad-and-solar-icons-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.page-load-drop-cad-and-solar-icons-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.page-load-drop-cad-and-solar-icons-r01.description',
  },
  {
    id: 'app-center-independent-tab-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.app-center-independent-tab-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-center-independent-tab-r01.description',
  },
  {
    id: 'uni-im-wechat-time-divider-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-wechat-time-divider-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-im-wechat-time-divider-r01.description',
  },
  {
    id: 'theme-config-desc-shorten-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.theme-config-desc-shorten-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.theme-config-desc-shorten-r01.description',
  },
  {
    id: 'outbound-manual-push-status-i18n-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-manual-push-status-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-manual-push-status-i18n-r01.description',
  },
  {
    id: 'outbound-dataset-manual-pick-docs-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-dataset-manual-pick-docs-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-dataset-manual-pick-docs-r01.description',
  },
  {
    id: 'outbound-targets-match-inbound-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-targets-match-inbound-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-targets-match-inbound-r01.description',
  },
  {
    id: 'outbound-drop-unsaved-kingdee-target-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-drop-unsaved-kingdee-target-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-drop-unsaved-kingdee-target-r01.description',
  },
  {
    id: 'outbound-targets-only-after-confirm-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-targets-only-after-confirm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-targets-only-after-confirm-r01.description',
  },
  {
    id: 'outbound-shell-target-not-listed-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-shell-target-not-listed-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-shell-target-not-listed-r01.description',
  },
  {
    id: 'outbound-delete-target-persist-r02',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-delete-target-persist-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-delete-target-persist-r02.description',
  },
  {
    id: 'sync-push-copy-align-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-push-copy-align-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-push-copy-align-r01.description',
  },
  {
    id: 'outbound-no-auto-default-target-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-no-auto-default-target-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-no-auto-default-target-r01.description',
  },
  {
    id: 'outbound-target-table-no-spinner-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-target-table-no-spinner-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-target-table-no-spinner-r01.description',
  },
  {
    id: 'outbound-target-setting-fixed-width-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-target-setting-fixed-width-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-target-setting-fixed-width-r01.description',
  },
  {
    id: 'outbound-destination-segment-first-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-destination-segment-first-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-destination-segment-first-r01.description',
  },
  {
    id: 'outbound-target-list-no-flash-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-target-list-no-flash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-target-list-no-flash-r01.description',
  },
  {
    id: 'dataset-sql-write-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.dataset-sql-write-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dataset-sql-write-r01.description',
  },
  {
    id: 'outbound-destination-data-source-r01',
    date: '2026-09-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-destination-data-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-destination-data-source-r01.description',
  },
  {
    id: 'outbound-connector-hint-in-modal-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-connector-hint-in-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-connector-hint-in-modal-r01.description',
  },
  {
    id: 'outbound-target-delete-persist-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-target-delete-persist-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-target-delete-persist-r01.description',
  },
  {
    id: 'outbound-write-api-label-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-write-api-label-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outbound-write-api-label-r01.description',
  },
  {
    id: 'outbound-connector-from-active-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-connector-from-active-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-connector-from-active-r01.description',
  },
  {
    id: 'outbound-manual-pick-in-target-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-manual-pick-in-target-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-manual-pick-in-target-r01.description',
  },
  {
    id: 'outbound-connector-hint-on-target-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-connector-hint-on-target-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-connector-hint-on-target-r01.description',
  },
  {
    id: 'outbound-push-mode-per-target-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-push-mode-per-target-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-push-mode-per-target-r01.description',
  },
  {
    id: 'outbound-target-setting-modal-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-target-setting-modal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-target-setting-modal-r01.description',
  },
  {
    id: 'outbound-push-hint-removed-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-push-hint-removed-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outbound-push-hint-removed-r01.description',
  },
  {
    id: 'outbound-push-layout-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-push-layout-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outbound-push-layout-r01.description',
  },
  {
    id: 'outbound-push-setup-split-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-push-setup-split-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-push-setup-split-r01.description',
  },
  {
    id: 'toolbar-sync-icon-unified-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.toolbar-sync-icon-unified-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.toolbar-sync-icon-unified-r01.description',
  },
  {
    id: 'kingdee-cosmic-basedata-batch-r01',
    date: '2026-09-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-basedata-batch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-basedata-batch-r01.description',
  },
  {
    id: 'api-test-body-table-nested-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.api-test-body-table-nested-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.api-test-body-table-nested-r01.description',
  },
  {
    id: 'kingdee-cosmic-v2-data-body-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-v2-data-body-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-v2-data-body-r01.description',
  },
  {
    id: 'kingdee-cosmic-material-batch-query-r01',
    date: '2026-09-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-material-batch-query-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-material-batch-query-r01.description',
  },
  {
    id: 'kingdee-cosmic-gateway-2530-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-gateway-2530-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-gateway-2530-r01.description',
  },
  {
    id: 'kingdee-cosmic-sys-query-ierp-r02',
    date: '2026-09-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-sys-query-ierp-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-sys-query-ierp-r02.description',
  },
  {
    id: 'kingdee-cosmic-sys-query-ierp-r01',
    date: '2026-09-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-sys-query-ierp-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-sys-query-ierp-r01.description',
  },
  {
    id: 'kingdee-cosmic-inbound-presets-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-inbound-presets-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-inbound-presets-r01.description',
  },
  {
    id: 'sync-source-table-settings-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-source-table-settings-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-source-table-settings-r01.description',
  },
  {
    id: 'sync-multi-source-push-r01',
    date: '2026-09-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sync-multi-source-push-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-multi-source-push-r01.description',
  },
  {
    id: 'erp-connector-desc-formal-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.erp-connector-desc-formal-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.erp-connector-desc-formal-r01.description',
  },
  {
    id: 'erp-connector-tier-sort-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.erp-connector-tier-sort-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.erp-connector-tier-sort-r01.description',
  },
  {
    id: 'erp-connector-catalog-traditional-expand-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.erp-connector-catalog-traditional-expand-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.erp-connector-catalog-traditional-expand-r01.description',
  },
  {
    id: 'kingdee-ai-product-line-align-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-ai-product-line-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-ai-product-line-align-r01.description',
  },
  {
    id: 'connector-market-erp-cloud-traditional-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.connector-market-erp-cloud-traditional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.connector-market-erp-cloud-traditional-r01.description',
  },
  {
    id: 'connector-market-erp-vendor-groups-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.connector-market-erp-vendor-groups-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.connector-market-erp-vendor-groups-r01.description',
  },
  {
    id: 'kingdee-cosmic-naming-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-naming-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-naming-r01.description',
  },
  {
    id: 'kingdee-cosmic-api-presets-r01',
    date: '2026-09-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-api-presets-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-api-presets-r01.description',
  },
  {
    id: 'app-connector-secret-mask-save-r01',
    date: '2026-09-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.app-connector-secret-mask-save-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-connector-secret-mask-save-r01.description',
  },
  {
    id: 'kingdee-cosmic-openapi-connector-r01',
    date: '2026-09-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-cosmic-openapi-connector-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-cosmic-openapi-connector-r01.description',
  },
  {
    id: 'kingdee-galaxy-baseurl-html-hint-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kingdee-galaxy-baseurl-html-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kingdee-galaxy-baseurl-html-hint-r01.description',
  },
  {
    id: 'factory-dimension-hint-toolbar-r01',
    date: '2026-09-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.factory-dimension-hint-toolbar-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.factory-dimension-hint-toolbar-r01.description',
  },
  {
    id: 'data-backup-queue-redelivery-guard-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-queue-redelivery-guard-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-queue-redelivery-guard-r01.description',
  },
  {
    id: 'data-backup-stream-csv-oom-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.data-backup-stream-csv-oom-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-backup-stream-csv-oom-r01.description',
  },
  {
    id: 'audit-rd-file-change-template-r01',
    date: '2026-09-24',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.audit-rd-file-change-template-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.audit-rd-file-change-template-r01.description',
  },

  {
    id: 'rd-deliverable-no-delete-after-publish-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.rd-deliverable-no-delete-after-publish-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-deliverable-no-delete-after-publish-r01.description',
  },
  {
    id: 'drawing-watermark-template-rows-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-watermark-template-rows-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-watermark-template-rows-r01.description',
  },
  {
    id: 'drawing-watermark-switch-order-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-watermark-switch-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-watermark-switch-order-r01.description',
  },
  {
    id: 'drawing-watermark-policy-columns-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-watermark-policy-columns-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-watermark-policy-columns-r01.description',
  },
  {
    id: 'drawing-watermark-preview-layout-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-watermark-preview-layout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-watermark-preview-layout-r01.description',
  },
  {
    id: 'material-bulk-import-throughput-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-bulk-import-throughput-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-bulk-import-throughput-r01.description',
  },
  {
    id: 'material-import-progress-feedback-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-import-progress-feedback-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-import-progress-feedback-r01.description',
  },
  {
    id: 'uni-import-live-sheet-precheck-r03',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-import-live-sheet-precheck-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-import-live-sheet-precheck-r03.description',
  },
  {
    id: 'uni-import-live-sheet-precheck-r02',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-import-live-sheet-precheck-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-import-live-sheet-precheck-r02.description',
  },
  {
    id: 'uni-import-live-sheet-precheck-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-import-live-sheet-precheck-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-import-live-sheet-precheck-r01.description',
  },
  {
    id: 'drawing-upload-size-config-r01',
    date: '2026-09-24',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-upload-size-config-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-upload-size-config-r01.description',
  },
  {
    id: 'drawing-watermark-policy-orm-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-watermark-policy-orm-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-watermark-policy-orm-r01.description',
  },
  {
    id: 'drawing-project-ref-grid-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-project-ref-grid-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-project-ref-grid-r01.description',
  },
  {
    id: 'delivery-project-sales-order-item-filter-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-sales-order-item-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-project-sales-order-item-filter-r01.description',
  },
  {
    id: 'purchase-requisition-edit-formref-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-edit-formref-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-edit-formref-r01.description',
  },
  {
    id: 'drawing-watermark-settings-r01',
    date: '2026-09-24',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-watermark-settings-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-watermark-settings-r01.description',
  },
  {
    id: 'standard-cost-edit-save-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.standard-cost-edit-save-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.standard-cost-edit-save-r01.description',
  },
  {
    id: 'drawing-project-ref-r01',
    date: '2026-09-24',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-project-ref-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-project-ref-r01.description',
  },
  {
    id: 'drawing-batch-move-folder-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-batch-move-folder-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-batch-move-folder-r01.description',
  },
  {
    id: 'drawing-type-dictionary-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-type-dictionary-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-type-dictionary-r01.description',
  },
  {
    id: 'permission-governance-p2-r01',
    date: '2026-09-24',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.permission-governance-p2-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.permission-governance-p2-r01.description',
  },
  {
    id: 'permission-require-codes-migrate-r07',
    date: '2026-09-24',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r07.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r07.description',
  },
  {
    id: 'permission-require-codes-migrate-r06',
    date: '2026-09-24',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r06.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r06.description',
  },
  {
    id: 'permission-require-codes-migrate-r05',
    date: '2026-09-24',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r05.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r05.description',
  },
  {
    id: 'permission-require-codes-migrate-r04',
    date: '2026-09-24',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r04.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r04.description',
  },
  {
    id: 'permission-require-codes-migrate-r03',
    date: '2026-09-24',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r03.description',
  },
  {
    id: 'permission-require-codes-migrate-r02',
    date: '2026-09-24',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r02.description',
  },
  {
    id: 'permission-require-codes-migrate-r01',
    date: '2026-09-24',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-require-codes-migrate-r01.description',
  },
  {
    id: 'permission-governance-p0-r01',
    date: '2026-09-24',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.permission-governance-p0-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.permission-governance-p0-r01.description',
  },
  {
    id: 'drawing-file-content-missing-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-file-content-missing-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-file-content-missing-r01.description',
  },
  {
    id: 'drawing-vault-tree-counts-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-vault-tree-counts-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-vault-tree-counts-r01.description',
  },
  {
    id: 'drawing-vault-folder-inline-actions-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-vault-folder-inline-actions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.drawing-vault-folder-inline-actions-r01.description',
  },
  {
    id: 'drawing-vault-tree-expand-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-vault-tree-expand-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-vault-tree-expand-r01.description',
  },
  {
    id: 'update-log-dedicated-tab-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.update-log-dedicated-tab-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.update-log-dedicated-tab-r01.description',
  },
  {
    id: 'update-log-dedicated-badge-visible-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.update-log-dedicated-badge-visible-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.update-log-dedicated-badge-visible-r01.description',
  },
  {
    id: 'update-log-remove-haolisales-legacy-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.update-log-remove-haolisales-legacy-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.update-log-remove-haolisales-legacy-r01.description',
  },
  {
    id: 'update-log-dedicated-scope-filter-r01',
    date: '2026-09-24',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.update-log-dedicated-scope-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.update-log-dedicated-scope-filter-r01.description',
  },
  {
    id: 'app-menu-sync-client-channel-r01',
    date: '2026-09-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.app-menu-sync-client-channel-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-menu-sync-client-channel-r01.description',
  },
{
    id: 'dictionary-select-pending-i18n-label-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dictionary-select-pending-i18n-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dictionary-select-pending-i18n-label-r01.description',
  },
{
    id: 'unitable-sparse-scroll-flash-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-sparse-scroll-flash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitable-sparse-scroll-flash-r01.description',
  },
{
    id: 'kuaiplm-menu-sample-build-group-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-menu-sample-build-group-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-menu-sample-build-group-r01.description',
  },
{
    id: 'login-phone-last4-disambiguation-r01',
    date: '2026-09-23',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.login-phone-last4-disambiguation-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.login-phone-last4-disambiguation-r01.description',
  },
{
    id: 'uni-im-cross-tenant-residue-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-cross-tenant-residue-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-im-cross-tenant-residue-r01.description',
  },
{
    id: 'effective-access-merge-then-auth-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.effective-access-merge-then-auth-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.effective-access-merge-then-auth-r01.description',
  },
{
    id: 'permission-hotpath-definitions-scope-memo-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.permission-hotpath-definitions-scope-memo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.permission-hotpath-definitions-scope-memo-r01.description',
  },
{
    id: 'data-scope-multi-role-batch-grant-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.data-scope-multi-role-batch-grant-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-scope-multi-role-batch-grant-r01.description',
  },
{
    id: 'lab-request-remarks-i18n-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.lab-request-remarks-i18n-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.lab-request-remarks-i18n-r01.description',
  },
  {
    id: 'lab-request-status-tag-trim-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.lab-request-status-tag-trim-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.lab-request-status-tag-trim-r01.description',
  },
  {
    id: 'lab-request-outsource-price-r64',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.lab-request-outsource-price-r64.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.lab-request-outsource-price-r64.description',
  },
  {
    id: 'lab-request-create-button-label',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.lab-request-create-button-label.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.lab-request-create-button-label.description',
  },
  {
    id: 'menu-badge-sales-valueslist-iterable-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-badge-sales-valueslist-iterable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.menu-badge-sales-valueslist-iterable-r01.description',
  },
{
    id: 'data-scope-default-all-no-policy-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.data-scope-default-all-no-policy-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-scope-default-all-no-policy-r01.description',
  },
{
    id: 'material-delete-gate-docs-stock-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-delete-gate-docs-stock-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-delete-gate-docs-stock-r01.description',
  },
{
    id: 'demand-computation-group-one-per-order-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-computation-group-one-per-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-computation-group-one-per-order-r01.description',
  },
{
    id: 'uni-im-direct-no-orphan-notify-r02',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-direct-no-orphan-notify-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-im-direct-no-orphan-notify-r02.description',
  },
{
    id: 'kuaioa-hr-blank-requires-apps-route-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-blank-requires-apps-route-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hr-blank-requires-apps-route-r01.description',
  },
{
    id: 'uni-im-notify-channel-split-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-notify-channel-split-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-im-notify-channel-split-r01.description',
  },
{
    id: 'kuaioa-living-advance-form-editable-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-living-advance-form-editable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-living-advance-form-editable-r01.description',
  },
{
    id: 'kuaioa-living-advance-list-restore-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-living-advance-list-restore-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-living-advance-list-restore-r01.description',
  },
{
    id: 'kuaioa-living-advance-modal-excel-fields-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaioa-living-advance-modal-excel-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-living-advance-modal-excel-fields-r01.description',
  },
{
    id: 'kuaioa-living-advance-show-payout-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-living-advance-show-payout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-living-advance-show-payout-r01.description',
  },
{
    id: 'kuaioa-hr-excel-field-align-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-excel-field-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hr-excel-field-align-r01.description',
  },
{
    id: 'kuaioa-payroll-fields-picker-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-fields-picker-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-payroll-fields-picker-r01.description',
  },
{
    id: 'sidebar-menu-query-path-openkeys-r01',
    date: '2026-09-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sidebar-menu-query-path-openkeys-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sidebar-menu-query-path-openkeys-r01.description',
  },
{
    id: 'kuaioa-attendance-year-month-picker-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-year-month-picker-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-attendance-year-month-picker-r01.description',
  },
{
    id: 'kuaioa-employee-movements-filters-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-movements-filters-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-movements-filters-r01.description',
  },
{
    id: 'kuaioa-employee-list-rank-status-r01',
    date: '2026-09-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-list-rank-status-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-employee-list-rank-status-r01.description',
  },
{
    id: 'kuaioa-hr-gap-closure-r01',
    date: '2026-09-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-gap-closure-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-gap-closure-r01.description',
  },
{
    id: 'demand-computation-push-granularity-r01',
    date: '2026-09-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.demand-computation-push-granularity-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-computation-push-granularity-r01.description',
  },
{
    id: 'login-brute-force-guard-r01',
    date: '2026-09-22',
    type: 'security',
    titleKey: 'pages.dashboard.updateLog.entries.login-brute-force-guard-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.login-brute-force-guard-r01.description',
  },
{
    id: 'login-password-match-tenants-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.login-password-match-tenants-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.login-password-match-tenants-r01.description',
  },
{
    id: 'tenant-path-entry-literal-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-path-entry-literal-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-path-entry-literal-r01.description',
  },
{
    id: 'domain-verify-txt-query-not-tenant-r02',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.domain-verify-txt-query-not-tenant-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.domain-verify-txt-query-not-tenant-r02.description',
  },
{
    id: 'domain-verify-txt-not-tenant-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.domain-verify-txt-not-tenant-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.domain-verify-txt-not-tenant-r01.description',
  },
{
    id: 'cost-calc-result-i18n-overhead-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cost-calc-result-i18n-overhead-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.cost-calc-result-i18n-overhead-r01.description',
  },
{
    id: 'scheduling-card-border-scenario-r01',
    date: '2026-09-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.scheduling-card-border-scenario-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.scheduling-card-border-scenario-r01.description',
  },
{
    id: 'scheduling-toolbar-settings-pin-order-r01',
    date: '2026-09-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.scheduling-toolbar-settings-pin-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.scheduling-toolbar-settings-pin-order-r01.description',
  },
{
    id: 'scheduling-card-expand-label-r01',
    date: '2026-09-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.scheduling-card-expand-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.scheduling-card-expand-label-r01.description',
  },
{
    id: 'serial-menu-icon-hash-rootfix-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.serial-menu-icon-hash-rootfix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.serial-menu-icon-hash-rootfix-r01.description',
  },
{
    id: 'scheduling-card-lane-expand-global-r01',
    date: '2026-09-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.scheduling-card-lane-expand-global-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.scheduling-card-lane-expand-global-r01.description',
  },
{
    id: 'scheduling-card-lane-expand-r01',
    date: '2026-09-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.scheduling-card-lane-expand-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.scheduling-card-lane-expand-r01.description',
  },
{
    id: 'unitabs-navigate-in-render-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitabs-navigate-in-render-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitabs-navigate-in-render-r01.description',
  },
{
    id: 'serial-inventory-menu-icon-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.serial-inventory-menu-icon-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.serial-inventory-menu-icon-r01.description',
  },
{
    id: 'multi-tab-card-divider-dedupe-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.multi-tab-card-divider-dedupe-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.multi-tab-card-divider-dedupe-r01.description',
  },
{
    id: 'fai-drawing-under-attachments-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fai-drawing-under-attachments-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fai-drawing-under-attachments-r01.description',
  },
{
    id: 'file-manager-hide-platform-folders-r01',
    date: '2026-09-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.file-manager-hide-platform-folders-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.file-manager-hide-platform-folders-r01.description',
  },
{
    id: 'resource-category-tree-inline-actions-r01',
    date: '2026-09-22',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.resource-category-tree-inline-actions-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.resource-category-tree-inline-actions-r01.description',
  },
{
    id: 'resource-category-tree-switcher-align-r01',
    date: '2026-09-22',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.resource-category-tree-switcher-align-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.resource-category-tree-switcher-align-r01.description',
  },
{
    id: 'api-sync-direction-r01',
    date: '2026-09-22',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.api-sync-direction-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.api-sync-direction-r01.description',
  },
{
    id: 'dedicated-oa-master-data-menus-r01',
    date: '2026-09-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.dedicated-oa-master-data-menus-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dedicated-oa-master-data-menus-r01.description',
  },
{
    id: 'project-proposal-dedicated-split-r01',
    date: '2026-09-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.project-proposal-dedicated-split-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.project-proposal-dedicated-split-r01.description',
  },
{
    id: 'project-proposal-template-fields-r01',
    date: '2026-09-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.project-proposal-template-fields-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.project-proposal-template-fields-r01.description',
  },
{
    id: 'prototype-build-sheet-crud-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.prototype-build-sheet-crud-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.prototype-build-sheet-crud-r01.description',
  },
{
    id: 'rd-archive-upload-attachment-i18n-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.rd-archive-upload-attachment-i18n-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-archive-upload-attachment-i18n-r01.description',
  },
{
    id: 'kuaiplm-dashboard-gantt-gate-expand-r01',
    date: '2026-09-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-dashboard-gantt-gate-expand-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-dashboard-gantt-gate-expand-r01.description',
  },
{
    id: 'rd-project-system-archive-left-column-r01',
    date: '2026-09-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.rd-project-system-archive-left-column-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-project-system-archive-left-column-r01.description',
  },
{
    id: 'rework-position-plan-template-list-uuid-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.rework-position-plan-template-list-uuid-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-position-plan-template-list-uuid-r01.description',
  },
{
    id: 'kuaiplm-dashboard-pending-gates-live-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-dashboard-pending-gates-live-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-dashboard-pending-gates-live-r01.description',
  },
{
    id: 'uni-tabs-strip-placeholder-home-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-tabs-strip-placeholder-home-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-tabs-strip-placeholder-home-r01.description',
  },
{
    id: 'post-login-effective-home-no-flash-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.post-login-effective-home-no-flash-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.post-login-effective-home-no-flash-r01.description',
  },
{
    id: 'uni-tabs-active-route-source-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-tabs-active-route-source-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-tabs-active-route-source-r01.description',
  },
{
    id: 'boot-watchdog-no-flicker-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.boot-watchdog-no-flicker-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.boot-watchdog-no-flicker-r01.description',
  },
{
    id: 'uni-tabs-persistence-restore-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-tabs-persistence-restore-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-tabs-persistence-restore-r01.description',
  },
{
    id: 'uni-tabs-cloud-preference-r01',
    date: '2026-09-21',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-tabs-cloud-preference-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-tabs-cloud-preference-r01.description',
  },
{
    id: 'dedicated-shell-binding-scope-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dedicated-shell-binding-scope-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dedicated-shell-binding-scope-r01.description',
  },
{
    id: 'dedicated-shell-menu-sync-r01',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dedicated-shell-menu-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dedicated-shell-menu-sync-r01.description',
  },
{
    id: 'ind-prefix-migration-perm-dedupe-r02',
    date: '2026-09-21',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.ind-prefix-migration-perm-dedupe-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-prefix-migration-perm-dedupe-r02.description',
  },
{
    id: 'app-code-rename-dedupe-r01',
    date: '2026-09-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.app-code-rename-dedupe-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.app-code-rename-dedupe-r01.description',
  },
{
    id: 'app-center-industry-not-in-basic-r01',
    date: '2026-09-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.app-center-industry-not-in-basic-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-center-industry-not-in-basic-r01.description',
  },
{
    id: 'official-api-library-configured-host-r01',
    date: '2026-09-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.official-api-library-configured-host-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.official-api-library-configured-host-r01.description',
  },
{
    id: 'app-center-tab-order-application-layer-skill-r01',
    date: '2026-09-20',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.app-center-tab-order-application-layer-skill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.app-center-tab-order-application-layer-skill-r01.description',
  },
{
    id: 'ind-prefix-industry-app-codes-r01',
    date: '2026-09-20',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.ind-prefix-industry-app-codes-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-prefix-industry-app-codes-r01.description',
  },
{
    id: 'ind-mold-app-center-category-r01',
    date: '2026-09-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.ind-mold-app-center-category-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-mold-app-center-category-r01.description',
  },
{
    id: 'work-order-op-plan-time-expand-sync-r01',
    date: '2026-09-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-op-plan-time-expand-sync-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-op-plan-time-expand-sync-r01.description',
  },
{
    id: 'warehouse-hub-document-date-business-r01',
    date: '2026-09-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hub-document-date-business-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-hub-document-date-business-r01.description',
  },
{
    id: 'repo-layer-deploy-custom-projects-r01',
    date: '2026-09-20',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.repo-layer-deploy-custom-projects-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.repo-layer-deploy-custom-projects-r01.description',
  },
{
    id: 'dedicated-app-unbound-visible-r01',
    date: '2026-09-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dedicated-app-unbound-visible-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dedicated-app-unbound-visible-r01.description',
  },
{
    id: 'dedicated-oa-bundle-menu-r01',
    date: '2026-09-20',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.dedicated-oa-bundle-menu-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dedicated-oa-bundle-menu-r01.description',
  },
{
    id: 'application-layer-host-capabilities',
    date: '2026-09-20',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.application-layer-host-capabilities.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.application-layer-host-capabilities.description',
  },
{
    id: 'site-logo-round-crop-alpha-r01',
    date: '2026-09-20',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.site-logo-round-crop-alpha-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.site-logo-round-crop-alpha-r01.description',
  },
{
    id: 'login-logs-map-auto-center-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-map-auto-center-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-map-auto-center-r01.description',
  },
{
    id: 'login-logs-map-geo-accuracy-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-map-geo-accuracy-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-map-geo-accuracy-r01.description',
  },
{
    id: 'login-logs-map-initial-load-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-map-initial-load-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-map-initial-load-r01.description',
  },
{
    id: 'login-logs-map-city-cluster-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-map-city-cluster-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-map-city-cluster-r01.description',
  },
{
    id: 'login-logs-ip-geo-fallback-apis-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-ip-geo-fallback-apis-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-ip-geo-fallback-apis-r01.description',
  },
{
    id: 'login-logs-world-map-viewport-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-world-map-viewport-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-world-map-viewport-r01.description',
  },
{
    id: 'login-logs-world-map-geo-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-world-map-geo-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-world-map-geo-r01.description',
  },
{
    id: 'login-logs-ip-coords-write-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-ip-coords-write-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-ip-coords-write-r01.description',
  },
{
    id: 'login-logs-world-map-r01',
    date: '2026-09-19',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-world-map-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-world-map-r01.description',
  },
{
    id: 'outsource-issue-document-date-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-issue-document-date-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-issue-document-date-r01.description',
  },
{
    id: 'warehouse-doc-header-edit-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-doc-header-edit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-doc-header-edit-r01.description',
  },
{
    id: 'production-picking-document-date-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-document-date-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.production-picking-document-date-r01.description',
  },
{
    id: 'work-order-planned-window-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-planned-window-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-planned-window-r01.description',
  },
{
    id: 'themed-segmented-toolbar-height-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.themed-segmented-toolbar-height-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.themed-segmented-toolbar-height-r01.description',
  },
{
    id: 'visual-scheduling-board-prefs-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-board-prefs-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-board-prefs-r01.description',
  },
{
    id: 'visual-scheduling-card-view-r11',
    date: '2026-09-19',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r11.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r11.description',
  },
{
    id: 'visual-scheduling-card-view-r10',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r10.description',
  },
{
    id: 'visual-scheduling-card-view-r09',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r09.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r09.description',
  },
{
    id: 'visual-scheduling-card-view-r08',
    date: '2026-09-19',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r08.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r08.description',
  },
{
    id: 'visual-scheduling-card-view-r07',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r07.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r07.description',
  },
{
    id: 'visual-scheduling-card-view-r06',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r06.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r06.description',
  },
{
    id: 'visual-scheduling-card-view-r05',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r05.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r05.description',
  },
{
    id: 'visual-scheduling-segmented-size-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-segmented-size-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-segmented-size-r01.description',
  },
{
    id: 'visual-scheduling-segmented-theme-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-segmented-theme-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-segmented-theme-r01.description',
  },
{
    id: 'visual-scheduling-card-view-r04',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r04.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r04.description',
  },
{
    id: 'visual-scheduling-ai-trigger-header-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-ai-trigger-header-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-ai-trigger-header-r01.description',
  },
{
    id: 'visual-scheduling-load-table-hint-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-load-table-hint-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-load-table-hint-r01.description',
  },
{
    id: 'visual-scheduling-card-view-r03',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r03.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r03.description',
  },
{
    id: 'visual-scheduling-toolbar-layout-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-toolbar-layout-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-toolbar-layout-r01.description',
  },
{
    id: 'visual-scheduling-card-view-r02',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r02.description',
  },
{
    id: 'visual-scheduling-card-view-r01',
    date: '2026-09-19',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-card-view-r01.description',
  },
{
    id: 'scheduling-muju-inspired-r01',
    date: '2026-09-19',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.scheduling-muju-inspired-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.scheduling-muju-inspired-r01.description',
  },
{
    id: 'visual-scheduling-resource-filter-r01',
    date: '2026-09-19',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-resource-filter-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-resource-filter-r01.description',
  },
{
    id: 'visual-scheduling-worker-label-r01',
    date: '2026-09-19',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-worker-label-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-worker-label-r01.description',
  },
{
    id: 'visual-scheduling-resource-views-r01',
    date: '2026-09-19',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.visual-scheduling-resource-views-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.visual-scheduling-resource-views-r01.description',
  },
{
    id: 'outsource-settlement-r02',
    date: '2026-09-19',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-settlement-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-settlement-r02.description',
  },
{
    id: 'outsource-settlement-r01',
    date: '2026-09-19',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-settlement-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-settlement-r01.description',
  },
{
    id: 'role-users-add-remove-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.role-users-add-remove-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.role-users-add-remove-r01.description',
  },
{
    id: 'sales-outbound-document-date-business-r02',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-outbound-document-date-business-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-outbound-document-date-business-r02.description',
  },
{
    id: 'gl-voucher-events-i18n-r02',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-events-i18n-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-voucher-events-i18n-r02.description',
  },
{
    id: 'warehouse-inventory-location-name-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-inventory-location-name-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-inventory-location-name-r01.description',
  },
{
    id: 'gl-voucher-attachments-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-attachments-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-voucher-attachments-r01.description',
  },
{
    id: 'gl-voucher-list-detail-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-list-detail-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-voucher-list-detail-r01.description',
  },
{
    id: 'gl-books-balance-rollup-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-books-balance-rollup-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-books-balance-rollup-r01.description',
  },
{
    id: 'sales-order-repush-after-delivery-delete-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-repush-after-delivery-delete-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-repush-after-delivery-delete-r01.description',
  },
{
    id: 'sales-delivery-confirm-item-updates-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-confirm-item-updates-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-confirm-item-updates-r01.description',
  },
{
    id: 'material-shortage-purchase-action-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-shortage-purchase-action-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-shortage-purchase-action-r01.description',
  },
{
    id: 'timeconfig-extended-fields-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.timeconfig-extended-fields-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.timeconfig-extended-fields-r01.description',
  },
{
    id: 'sales-tax-exclusive-price-anchor-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-tax-exclusive-price-anchor-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-tax-exclusive-price-anchor-r01.description',
  },
{
    id: 'login-stale-default-home-tab-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.login-stale-default-home-tab-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-stale-default-home-tab-r01.description',
  },
{
    id: 'sales-order-lifecycle-invoice-vs-receivable-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-lifecycle-invoice-vs-receivable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-lifecycle-invoice-vs-receivable-r01.description',
  },
{
    id: 'config-center-notification-search-layout-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-notification-search-layout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.config-center-notification-search-layout-r01.description',
  },
{
    id: 'sales-due-soon-and-wo-assign-notify-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-due-soon-and-wo-assign-notify-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-due-soon-and-wo-assign-notify-r01.description',
  },
{
    id: 'warehouse-batch-serial-ledger-menu-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-batch-serial-ledger-menu-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-batch-serial-ledger-menu-r01.description',
  },
{
    id: 'traceability-serial-resolve-work-order-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.traceability-serial-resolve-work-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.traceability-serial-resolve-work-order-r01.description',
  },
{
    id: 'work-order-split-push-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-split-push-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-split-push-r01.description',
  },
{
    id: 'serial-generate-max-align-api-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.serial-generate-max-align-api-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.serial-generate-max-align-api-r01.description',
  },
{
    id: 'receipt-notice-badge-after-inbound-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.receipt-notice-badge-after-inbound-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-notice-badge-after-inbound-r01.description',
  },
{
    id: 'fqc-push-inbound-504-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fqc-push-inbound-504-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fqc-push-inbound-504-r01.description',
  },
{
    id: 'process-inspection-quantity-decimals-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.process-inspection-quantity-decimals-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-inspection-quantity-decimals-r01.description',
  },
{
    id: 'sales-order-term-group-picker-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-term-group-picker-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-term-group-picker-r01.description',
  },
{
    id: 'inventory-transfer-material-snapshot-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-transfer-material-snapshot-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-transfer-material-snapshot-r01.description',
  },
{
    id: 'gl-voucher-aux-partner-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-aux-partner-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-voucher-aux-partner-r01.description',
  },
{
    id: 'mold-tool-doc-code-rules-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mold-tool-doc-code-rules-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mold-tool-doc-code-rules-r01.description',
  },
{
    id: 'equipment-doc-code-rules-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-doc-code-rules-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-doc-code-rules-r01.description',
  },
{
    id: 'mold-trial-borrow-return-workflow-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mold-trial-borrow-return-workflow-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mold-trial-borrow-return-workflow-r01.description',
  },
{
    id: 'maintenance-execution-executor-picker-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.maintenance-execution-executor-picker-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.maintenance-execution-executor-picker-r01.description',
  },
{
    id: 'warehouse-dashboard-pending-outbound-link-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-dashboard-pending-outbound-link-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-dashboard-pending-outbound-link-r01.description',
  },
{
    id: 'sales-order-push-invoice-limit-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-invoice-limit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-push-invoice-limit-r01.description',
  },
{
    id: 'outsource-permission-modules-split-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-permission-modules-split-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-permission-modules-split-r01.description',
  },
{
    id: 'dashboard-todo-deep-link-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.dashboard-todo-deep-link-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dashboard-todo-deep-link-r01.description',
  },
{
    id: 'dashboard-quality-kpi-blank-route-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dashboard-quality-kpi-blank-route-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dashboard-quality-kpi-blank-route-r01.description',
  },
{
    id: 'mrp-push-preview-material-filter-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-push-preview-material-filter-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mrp-push-preview-material-filter-r01.description',
  },
{
    id: 'after-sales-ticket-push-sales-return-hang-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.after-sales-ticket-push-sales-return-hang-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.after-sales-ticket-push-sales-return-hang-r01.description',
  },
{
    id: 'sales-order-export-headers-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-export-headers-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-export-headers-r01.description',
  },
{
    id: 'after-sales-ticket-edit-items-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.after-sales-ticket-edit-items-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.after-sales-ticket-edit-items-r01.description',
  },
{
    id: 'oa-announcement-datetime-tzinfo-fix-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.oa-announcement-datetime-tzinfo-fix-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.oa-announcement-datetime-tzinfo-fix-r01.description',
  },
{
    id: 'after-sales-push-downstream-status-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.after-sales-push-downstream-status-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.after-sales-push-downstream-status-r01.description',
  },
{
    id: 'drawing-folder-rename-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-folder-rename-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-folder-rename-r01.description',
  },
{
    id: 'drawing-batch-upload-audit-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-batch-upload-audit-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-batch-upload-audit-r01.description',
  },
{
    id: 'after-sales-spare-requisition-audit-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.after-sales-spare-requisition-audit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.after-sales-spare-requisition-audit-r01.description',
  },
{
    id: 'delivery-note-push-freight-order-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-note-push-freight-order-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-note-push-freight-order-r01.description',
  },
{
    id: 'sales-outbound-push-delivery-notice-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-outbound-push-delivery-notice-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-outbound-push-delivery-notice-r01.description',
  },
{
    id: 'delivery-note-edit-blank-fix-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-note-edit-blank-fix-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-note-edit-blank-fix-r01.description',
  },
{
    id: 'shift-roster-publish-fix-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.shift-roster-publish-fix-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.shift-roster-publish-fix-r01.description',
  },
{
    id: 'po-push-change-order-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.po-push-change-order-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.po-push-change-order-r01.description',
  },
{
    id: 'sales-order-change-delivery-date-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-change-delivery-date-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-change-delivery-date-r01.description',
  },
{
    id: 'fqc-defect-scrap-accept-hint-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fqc-defect-scrap-accept-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fqc-defect-scrap-accept-hint-r01.description',
  },
{
    id: 'defect-scrap-inbound-warehouse-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.defect-scrap-inbound-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.defect-scrap-inbound-warehouse-r01.description',
  },
{
    id: 'outbound-multi-batch-unified-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-multi-batch-unified-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-multi-batch-unified-r01.description',
  },
{
    id: 'sales-outbound-multi-batch-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-outbound-multi-batch-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-outbound-multi-batch-r01.description',
  },
{
    id: 'inspection-defect-multi-line-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-defect-multi-line-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-defect-multi-line-r01.description',
  },
{
    id: 'purchase-return-skip-fifo-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-skip-fifo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-skip-fifo-r01.description',
  },
{
    id: 'iqc-push-purchase-receipt-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.iqc-push-purchase-receipt-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.iqc-push-purchase-receipt-r01.description',
  },
{
    id: 'outsource-issue-line-warehouse-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-issue-line-warehouse-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-issue-line-warehouse-r01.description',
  },
{
    id: 'gl-cashier-auto-load-reconcile-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-cashier-auto-load-reconcile-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-cashier-auto-load-reconcile-r01.description',
  },
{
    id: 'fa-depreciation-voucher-debit-credit-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fa-depreciation-voucher-debit-credit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fa-depreciation-voucher-debit-credit-r01.description',
  },
{
    id: 'gl-transfer-template-edit-delete-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.gl-transfer-template-edit-delete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-transfer-template-edit-delete-r01.description',
  },
{
    id: 'gl-pl-close-via-current-year-profit-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-pl-close-via-current-year-profit-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-pl-close-via-current-year-profit-r01.description',
  },
{
    id: 'material-over-qty-tolerance-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-over-qty-tolerance-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-over-qty-tolerance-r01.description',
  },
{
    id: 'nc-defect-quarantine-stay-draft-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.nc-defect-quarantine-stay-draft-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.nc-defect-quarantine-stay-draft-r01.description',
  },
{
    id: 'inbound-pull-from-qc-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-pull-from-qc-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inbound-pull-from-qc-r01.description',
  },
{
    id: 'fa-depr-syd-uop-calc-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fa-depr-syd-uop-calc-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-depr-syd-uop-calc-r01.description',
  },
{
    id: 'balance-sheet-child-accounts-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.balance-sheet-child-accounts-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.balance-sheet-child-accounts-r01.description',
  },
{
    id: 'po-push-incoming-inspection-r01',
    date: '2026-09-18',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.po-push-incoming-inspection-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.po-push-incoming-inspection-r01.description',
  },
{
    id: 'sales-outbound-document-date-display-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-outbound-document-date-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-outbound-document-date-display-r01.description',
  },
{
    id: 'warehouse-hub-document-date-display-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hub-document-date-display-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-hub-document-date-display-r01.description',
  },
{
    id: 'gl-cash-flow-statement-amounts-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-cash-flow-statement-amounts-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-cash-flow-statement-amounts-r01.description',
  },
{
    id: 'gl-voucher-account-show-non-leaf-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-account-show-non-leaf-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-voucher-account-show-non-leaf-r01.description',
  },
{
    id: 'gl-event-voucher-aux-optional-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-event-voucher-aux-optional-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-event-voucher-aux-optional-r01.description',
  },
{
    id: 'gl-voucher-events-source-type-label-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-events-source-type-label-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-voucher-events-source-type-label-r01.description',
  },
{
    id: 'purchase-receipt-withdraw-cleanup-payable-r01',
    date: '2026-09-18',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-withdraw-cleanup-payable-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-withdraw-cleanup-payable-r01.description',
  },
{
    id: 'picking-warehouse-select-stock-hint-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.picking-warehouse-select-stock-hint-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.picking-warehouse-select-stock-hint-r01.description',
  },
{
    id: 'kuaioa-hr-basics-menu-group-r01',
    date: '2026-09-18',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-basics-menu-group-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hr-basics-menu-group-r01.description',
  },
{
    id: 'fqc-push-inbound-nested-tx-hang-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fqc-push-inbound-nested-tx-hang-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fqc-push-inbound-nested-tx-hang-r01.description',
  },
{
    id: 'fqc-created-notify-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.fqc-created-notify-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fqc-created-notify-r01.description',
  },
{
    id: 'work-order-edit-operation-form-fill-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-edit-operation-form-fill-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-edit-operation-form-fill-r01.description',
  },
{
    id: 'warehouse-hub-list-document-date-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hub-list-document-date-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-hub-list-document-date-r01.description',
  },
{
    id: 'inbound-hub-sort-updated-at-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-hub-sort-updated-at-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-hub-sort-updated-at-r01.description',
  },
{
    id: 'auto-reload-guard-reason-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.auto-reload-guard-reason-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.auto-reload-guard-reason-r01.description',
  },
{
    id: 'measuring-instrument-calibration-edit-delete-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instrument-calibration-edit-delete-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.measuring-instrument-calibration-edit-delete-r01.description',
  },
{
    id: 'warehouse-inventory-location-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-inventory-location-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-inventory-location-r01.description',
  },
{
    id: 'build-web-single-dist-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.build-web-single-dist-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.build-web-single-dist-r01.description',
  },
{
    id: 'delivery-workbench-operation-column-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-operation-column-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-operation-column-r01.description',
  },
{
    id: 'delivery-workbench-table-three-bucket-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-table-three-bucket-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-table-three-bucket-r01.description',
  },
{
    id: 'delivery-node-report-detail-i18n-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-report-detail-i18n-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-node-report-detail-i18n-r01.description',
  },
{
    id: 'delivery-workbench-recent-issue-actions-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-recent-issue-actions-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-recent-issue-actions-r01.description',
  },
{
    id: 'delivery-workbench-recent-report-view-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-recent-report-view-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-recent-report-view-r01.description',
  },
{
    id: 'delivery-node-task-core-task-textarea-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-task-core-task-textarea-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-node-task-core-task-textarea-r01.description',
  },
{
    id: 'delivery-workbench-recent-report-actions-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-recent-report-actions-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-recent-report-actions-r01.description',
  },
{
    id: 'delivery-workbench-related-attachments-uni-detail-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-related-attachments-uni-detail-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-workbench-related-attachments-uni-detail-r01.description',
  },
{
    id: 'delivery-node-task-core-task-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-task-core-task-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-node-task-core-task-r01.description',
  },
{
    id: 'delivery-workbench-related-attachments-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-related-attachments-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-related-attachments-r01.description',
  },
{
    id: 'delivery-node-task-attachments-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-task-attachments-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-node-task-attachments-r01.description',
  },
{
    id: 'delivery-linked-doc-status-zh-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-status-zh-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-status-zh-r01.description',
  },
{
    id: 'delivery-linked-doc-progress-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-progress-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-progress-r01.description',
  },
{
    id: 'delivery-linked-doc-code-copy-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-code-copy-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-code-copy-r01.description',
  },
{
    id: 'delivery-linked-doc-type-nav-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-type-nav-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-type-nav-r01.description',
  },
{
    id: 'delivery-workbench-hooks-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-hooks-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-hooks-r01.description',
  },
{
    id: 'delivery-related-panel-slim-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-related-panel-slim-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-related-panel-slim-r01.description',
  },
{
    id: 'delivery-linked-doc-columns-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-columns-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-linked-doc-columns-r01.description',
  },
{
    id: 'delivery-node-schedule-revision-db-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-schedule-revision-db-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-node-schedule-revision-db-r01.description',
  },
{
    id: 'delivery-workbench-scroll-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-scroll-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-scroll-r01.description',
  },
{
    id: 'partner-fictional-names-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.partner-fictional-names-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-fictional-names-r01.description',
  },
{
    id: 'delivery-node-schedule-history-timeline-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-schedule-history-timeline-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-node-schedule-history-timeline-r01.description',
  },
{
    id: 'delivery-node-document-create-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-document-create-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-node-document-create-r01.description',
  },
{
    id: 'delivery-template-task-owner-members-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-template-task-owner-members-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-template-task-owner-members-r01.description',
  },
{
    id: 'delivery-node-task-operate-split-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-task-operate-split-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-node-task-operate-split-r01.description',
  },
{
    id: 'delivery-node-schedule-revision-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-schedule-revision-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-node-schedule-revision-r01.description',
  },
{
    id: 'delivery-task-participant-mode-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-task-participant-mode-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-task-participant-mode-r01.description',
  },
{
    id: 'delivery-product-model-duration-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-product-model-duration-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-product-model-duration-r01.description',
  },
{
    id: 'delivery-spec-tier-generic-labels-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-spec-tier-generic-labels-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-spec-tier-generic-labels-r01.description',
  },
{
    id: 'delivery-template-duration-rules-layout-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-template-duration-rules-layout-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-template-duration-rules-layout-r01.description',
  },
{
    id: 'delivery-template-duration-rules-form-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-template-duration-rules-form-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-template-duration-rules-form-r01.description',
  },
{
    id: 'delivery-procurement-parallel-schedule-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-procurement-parallel-schedule-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-procurement-parallel-schedule-r01.description',
  },
{
    id: 'delivery-dashboard-gantt-view-mode-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-dashboard-gantt-view-mode-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-dashboard-gantt-view-mode-r01.description',
  },
{
    id: 'delivery-dashboard-gantt-expand-height-r01',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-dashboard-gantt-expand-height-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-dashboard-gantt-expand-height-r01.description',
  },
{
    id: 'delivery-dashboard-gantt-project-dimension-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-dashboard-gantt-project-dimension-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-dashboard-gantt-project-dimension-r01.description',
  },
{
    id: 'delivery-project-list-sort-delivery-date-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-list-sort-delivery-date-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-project-list-sort-delivery-date-r01.description',
  },
{
    id: 'uni-warehouse-select-reference-display',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-warehouse-select-reference-display.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-warehouse-select-reference-display.description',
  },
{
    id: 'delivery-demo-spec-tier-board-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-demo-spec-tier-board-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-demo-spec-tier-board-r01.description',
  },
{
    id: 'delivery-workshop-board-drop-page-title-r01',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workshop-board-drop-page-title-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-workshop-board-drop-page-title-r01.description',
  },
{
    id: 'delivery-phase2-sideline-duration-wo-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-phase2-sideline-duration-wo-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.delivery-phase2-sideline-duration-wo-r01.description',
  },
{
    id: 'delivery-workshop-board-r01',
    date: '2026-09-17',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workshop-board-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workshop-board-r01.description',
  },
{
    id: 'infra-packages-pagesize-le-100',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.infra-packages-pagesize-le-100.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.infra-packages-pagesize-le-100.description',
  },
{
    id: 'production-files-hide-industry-checklist',
    date: '2026-09-17',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-files-hide-industry-checklist.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-files-hide-industry-checklist.description',
  },
{
    id: 'kuaiplm-system-archive-created-by',
    date: '2026-09-17',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-system-archive-created-by.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-system-archive-created-by.description',
  },
{
    id: 'rework-menu-restore-pack-menu-false',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.rework-menu-restore-pack-menu-false.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-menu-restore-pack-menu-false.description',
  },
{
    id: 'prototype-build-sheet-audit-cols',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.prototype-build-sheet-audit-cols.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.prototype-build-sheet-audit-cols.description',
  },
{
    id: 'bom-code-preview-wait-material',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-code-preview-wait-material.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-code-preview-wait-material.description',
  },
{
    id: 'bom-code-duplicate-preview-msg',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-code-duplicate-preview-msg.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-code-duplicate-preview-msg.description',
  },
{
    id: 'electronics-pack-menu-scope',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.electronics-pack-menu-scope.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.electronics-pack-menu-scope.description',
  },
{
    id: 'kuaiplm-router-import-fix-r15',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-router-import-fix-r15.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-router-import-fix-r15.description',
  },
{
    id: 'kuaioa-menu-hr-r01',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-menu-hr-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-menu-hr-r01.description',
  },
{
    id: 'kuaioa-hr-excel-remainder-r01',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-excel-remainder-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hr-excel-remainder-r01.description',
  },
{
    id: 'kuaioa-welfare-annual-r01',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-welfare-annual-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-welfare-annual-r01.description',
  },
{
    id: 'kuaioa-payroll-living-r01',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-living-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-payroll-living-r01.description',
  },
{
    id: 'it-admin-asset-lifecycle-r14',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.it-admin-asset-lifecycle-r14.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.it-admin-asset-lifecycle-r14.description',
  },
{
    id: 'rd-project-archive-phase-r10',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rd-project-archive-phase-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.rd-project-archive-phase-r10.description',
  },
{
    id: 'prototype-build-sheet-r10',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.prototype-build-sheet-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.prototype-build-sheet-r10.description',
  },
{
    id: 'kuaioa-attendance-monthly-r01',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-monthly-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-attendance-monthly-r01.description',
  },
{
    id: 'kuaioa-employee-profile-r01',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-profile-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-employee-profile-r01.description',
  },
{
    id: 'structure-trial-flow-13step-r09',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.structure-trial-flow-13step-r09.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.structure-trial-flow-13step-r09.description',
  },
{
    id: 'structure-form-approval-8h-r09',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.structure-form-approval-8h-r09.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.structure-form-approval-8h-r09.description',
  },
{
    id: 'rd-deliverable-approval-24h-r31',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rd-deliverable-approval-24h-r31.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-deliverable-approval-24h-r31.description',
  },
{
    id: 'hr-schedule-split-menu-r01',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.hr-schedule-split-menu-r01.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.hr-schedule-split-menu-r01.description',
  },
{
    id: 'ecn-doc-template-change-kind-r08',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ecn-doc-template-change-kind-r08.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ecn-doc-template-change-kind-r08.description',
  },
{
    id: 'rework-material-required-at-r11',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.rework-material-required-at-r11.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.rework-material-required-at-r11.description',
  },
{
    id: 'ecn-closed-notification-r04',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ecn-closed-notification-r04.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.ecn-closed-notification-r04.description',
  },
{
    id: 'training-approval-flow-r12',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.training-approval-flow-r12.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.training-approval-flow-r12.description',
  },
{
    id: 'qc-sop-domain-r01-55',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qc-sop-domain-r01-55.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qc-sop-domain-r01-55.description',
  },
{
    id: 'annual-lab-plan-next-month-reminder-r07',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.annual-lab-plan-next-month-reminder-r07.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.annual-lab-plan-next-month-reminder-r07.description',
  },
{
    id: 'rd-project-system-archive-r01-70',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rd-project-system-archive-r01-70.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rd-project-system-archive-r01-70.description',
  },
{
    id: 'training-plan-annual-distributed-notify',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.training-plan-annual-distributed-notify.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.training-plan-annual-distributed-notify.description',
  },
{
    id: 'phase2-acceptance-verify-script',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.phase2-acceptance-verify-script.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.phase2-acceptance-verify-script.description',
  },
{
    id: 'phase2-training-plan-supplier-schedule-guides',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.phase2-training-plan-supplier-schedule-guides.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.phase2-training-plan-supplier-schedule-guides.description',
  },
{
    id: 'phase2-annual-audit-production-checklist',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.phase2-annual-audit-production-checklist.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.phase2-annual-audit-production-checklist.description',
  },
{
    id: 'phase2-calibration-license-stubs',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.phase2-calibration-license-stubs.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.phase2-calibration-license-stubs.description',
  },
{
    id: 'phase2-training-license-industry-seeds',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.phase2-training-license-industry-seeds.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.phase2-training-license-industry-seeds.description',
  },
{
    id: 'phase2-industry-seeds-production-daily-supplier-eval',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.phase2-industry-seeds-production-daily-supplier-eval.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.phase2-industry-seeds-production-daily-supplier-eval.description',
  },
{
    id: 'phase1-acceptance-partial-product-line-ecn-validation',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.phase1-acceptance-partial-product-line-ecn-validation.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.phase1-acceptance-partial-product-line-ecn-validation.description',
  },
{
    id: 'uni-im-open-chat-scroll-bottom',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-open-chat-scroll-bottom.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-open-chat-scroll-bottom.description',
  },
{
    id: 'uni-im-direct-peer-title',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-direct-peer-title.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-direct-peer-title.description',
  },
{
    id: 'uni-im-react-hooks-300',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-react-hooks-300.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-react-hooks-300.description',
  },
{
    id: 'uni-im-pin-icon-right',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-pin-icon-right.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-pin-icon-right.description',
  },
{
    id: 'uni-im-realtime-refresh',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-realtime-refresh.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-realtime-refresh.description',
  },
{
    id: 'uni-im-ai-reply-markdown',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-ai-reply-markdown.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-ai-reply-markdown.description',
  },
{
    id: 'uni-im-print-modal-zindex-stack',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-print-modal-zindex-stack.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-print-modal-zindex-stack.description',
  },
{
    id: 'uni-im-conversation-pin',
    date: '2026-09-16',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-conversation-pin.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-conversation-pin.description',
  },
{
    id: 'uni-im-doc-detail-drawer-left',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-doc-detail-drawer-left.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-doc-detail-drawer-left.description',
  },
{
    id: 'uni-im-notify-list-icon-colors',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-notify-list-icon-colors.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-notify-list-icon-colors.description',
  },
{
    id: 'uni-im-list-avatar-32',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-list-avatar-32.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-list-avatar-32.description',
  },
{
    id: 'uni-im-window-max-half-viewport',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-window-max-half-viewport.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-window-max-half-viewport.description',
  },
{
    id: 'uni-im-nav-contrast-theme-pill',
    date: '2026-09-16',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-contrast-theme-pill.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-contrast-theme-pill.description',
  },
{
    id: 'uni-im-nav-active-token-primary',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-active-token-primary.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-active-token-primary.description',
  },
{
    id: 'uni-im-approval-inbox-split',
    date: '2026-09-16',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-approval-inbox-split.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-approval-inbox-split.description',
  },
{
    id: 'uni-im-group-chat',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-group-chat.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-group-chat.description',
  },
{
    id: 'guest-login-ban-message',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.guest-login-ban-message.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.guest-login-ban-message.description',
  },
{
    id: 'uni-im-peer-avatar-fetch',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-peer-avatar-fetch.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-peer-avatar-fetch.description',
  },
{
    id: 'uni-im-list-title-time-only',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-list-title-time-only.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-list-title-time-only.description',
  },
{
    id: 'uni-im-nav-active-theme-color',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-active-theme-color.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-active-theme-color.description',
  },
{
    id: 'uni-im-remind-cn-hour',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-remind-cn-hour.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-remind-cn-hour.description',
  },
{
    id: 'uni-im-remind-message-plain',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-remind-message-plain.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-remind-message-plain.description',
  },
{
    id: 'uni-im-remind-modal-fields',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-remind-modal-fields.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-remind-modal-fields.description',
  },
{
    id: 'uni-im-remind-modal-zindex',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-remind-modal-zindex.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-remind-modal-zindex.description',
  },
{
    id: 'float-fab-im-feedback-swap',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.float-fab-im-feedback-swap.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.float-fab-im-feedback-swap.description',
  },
{
    id: 'uni-im-doc-code-link',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-doc-code-link.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-doc-code-link.description',
  },
{
    id: 'uni-im-time-link-remind',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-time-link-remind.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-time-link-remind.description',
  },
{
    id: 'uni-im-bubble-side-icons',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-bubble-side-icons.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-bubble-side-icons.description',
  },
{
    id: 'uni-im-minimize-fab',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-minimize-fab.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-minimize-fab.description',
  },
{
    id: 'uni-im-auto-remind-from-time-text',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-auto-remind-from-time-text.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-auto-remind-from-time-text.description',
  },
{
    id: 'uni-im-bubble-actions-recall',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-bubble-actions-recall.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-bubble-actions-recall.description',
  },
{
    id: 'uni-im-nav-real-frosted-glass',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-real-frosted-glass.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-real-frosted-glass.description',
  },
{
    id: 'uni-im-todo-reminder',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-todo-reminder.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-todo-reminder.description',
  },
{
    id: 'uni-im-open-chat-perf',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-open-chat-perf.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-open-chat-perf.description',
  },
{
    id: 'uni-im-nav-opacity-align-settings',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-opacity-align-settings.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-opacity-align-settings.description',
  },
{
    id: 'uni-im-resize-col2-col3-only',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-resize-col2-col3-only.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-resize-col2-col3-only.description',
  },
{
    id: 'uni-im-resize-handle-overlay',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-resize-handle-overlay.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-resize-handle-overlay.description',
  },
{
    id: 'uni-im-window-expand-left',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-window-expand-left.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-window-expand-left.description',
  },
{
    id: 'uni-im-nav-frost-backdrop-fix',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-frost-backdrop-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-frost-backdrop-fix.description',
  },
{
    id: 'uni-im-nav-rail-resize',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-rail-resize.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-rail-resize.description',
  },
{
    id: 'uni-im-nav-dark-frost',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-dark-frost.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-dark-frost.description',
  },
{
    id: 'uni-im-direct-unread-sort',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-direct-unread-sort.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-direct-unread-sort.description',
  },
{
    id: 'uni-im-kuai-inline-chat',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-inline-chat.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-inline-chat.description',
  },
{
    id: 'uni-im-kuai-list-avatar-header-fit',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-list-avatar-header-fit.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-list-avatar-header-fit.description',
  },
{
    id: 'uni-im-kuai-list-avatar-size',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-list-avatar-size.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-list-avatar-size.description',
  },
{
    id: 'uni-im-kuai-lottie-avatar',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-lottie-avatar.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-lottie-avatar.description',
  },
{
    id: 'uni-im-chat-avatar-sender-fix',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-chat-avatar-sender-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-chat-avatar-sender-fix.description',
  },
{
    id: 'uni-im-message-order-fix',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-message-order-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-message-order-fix.description',
  },
{
    id: 'uni-im-avatar-circle',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-avatar-circle.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-avatar-circle.description',
  },
{
    id: 'uni-im-direct-contact-recent-sort',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-direct-contact-recent-sort.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-direct-contact-recent-sort.description',
  },
{
    id: 'uni-im-list-pane-resize-no-ticks',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-list-pane-resize-no-ticks.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-list-pane-resize-no-ticks.description',
  },
{
    id: 'uni-im-list-pane-resize',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-list-pane-resize.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-list-pane-resize.description',
  },
{
    id: 'uni-im-direct-kuai-users',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-direct-kuai-users.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-direct-kuai-users.description',
  },
{
    id: 'uni-im-nav-user-avatar',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-user-avatar.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-user-avatar.description',
  },
{
    id: 'uni-im-nav-frost-labels',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-nav-frost-labels.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-nav-frost-labels.description',
  },
{
    id: 'uni-im-merge-notification-bell',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-merge-notification-bell.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-merge-notification-bell.description',
  },
{
    id: 'uni-im-wechat-three-column',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-wechat-three-column.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-wechat-three-column.description',
  },
{
    id: 'uni-im-header-entry',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-header-entry.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-header-entry.description',
  },
{
    id: 'header-mobile-qr-balance',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.header-mobile-qr-balance.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.header-mobile-qr-balance.description',
  },
{
    id: 'uni-im-kuai-panel-style',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-panel-style.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-kuai-panel-style.description',
  },
{
    id: 'header-mobile-miniprogram-merge',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.header-mobile-miniprogram-merge.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.header-mobile-miniprogram-merge.description',
  },
{
    id: 'uni-im-wechat-dock-modal',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-im-wechat-dock-modal.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-im-wechat-dock-modal.description',
  },
{
    id: 'prometheus-http-metrics',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.prometheus-http-metrics.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.prometheus-http-metrics.description',
  },
{
    id: 'pdf-playwright-single-stack',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.pdf-playwright-single-stack.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.pdf-playwright-single-stack.description',
  },
{
    id: 'realtime-legacy-ws-collapse',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.realtime-legacy-ws-collapse.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.realtime-legacy-ws-collapse.description',
  },
{
    id: 'realtime-socketio-in-process',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.realtime-socketio-in-process.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.realtime-socketio-in-process.description',
  },
{
    id: 'realtime-centrifugo-im-p0',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.realtime-centrifugo-im-p0.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.realtime-centrifugo-im-p0.description',
  },
{
    id: 'mobile-server-settings-copy-plain',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-server-settings-copy-plain.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-server-settings-copy-plain.description',
  },
{
    id: 'sales-order-approve-approval-status-nameerror',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-approve-approval-status-nameerror.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-approve-approval-status-nameerror.description',
  },
{
    id: 'tenant-plan-pro-apps-gate-by-tier',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-plan-pro-apps-gate-by-tier.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-plan-pro-apps-gate-by-tier.description',
  },
{
    id: 'package-edit-change-plan',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.package-edit-change-plan.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.package-edit-change-plan.description',
  },
{
    id: 'numeric-display-format-contract-sweep',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.numeric-display-format-contract-sweep.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.numeric-display-format-contract-sweep.description',
  },
{
    id: 'sales-order-detail-qty-formatQuantity',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-detail-qty-formatQuantity.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-detail-qty-formatQuantity.description',
  },
{
    id: 'sales-review-status-converted',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-review-status-converted.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-review-status-converted.description',
  },
{
    id: 'variant-attr-enum-value-quick-add',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.variant-attr-enum-value-quick-add.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.variant-attr-enum-value-quick-add.description',
  },
{
    id: 'material-batch-serial-rule-quick-add',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-batch-serial-rule-quick-add.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-batch-serial-rule-quick-add.description',
  },
{
    id: 'material-inspection-plan-quick-add',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.material-inspection-plan-quick-add.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-inspection-plan-quick-add.description',
  },
{
    id: 'inspection-plan-step-modal-zindex-nested',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-plan-step-modal-zindex-nested.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-plan-step-modal-zindex-nested.description',
  },
{
    id: 'process-route-inspection-plan-quick-add',
    date: '2026-09-15',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.process-route-inspection-plan-quick-add.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-route-inspection-plan-quick-add.description',
  },
{
    id: 'inline-marker-tag-preview-shared',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inline-marker-tag-preview-shared.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inline-marker-tag-preview-shared.description',
  },
{
    id: 'inspection-plan-steps-tag-font-size',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-plan-steps-tag-font-size.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-plan-steps-tag-font-size.description',
  },
{
    id: 'bom-draft-delete-more-menu-confirm',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-draft-delete-more-menu-confirm.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-draft-delete-more-menu-confirm.description',
  },
{
    id: 'bom-version-switch-local-rebuild',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-version-switch-local-rebuild.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-version-switch-local-rebuild.description',
  },
{
    id: 'bom-list-hide-redundant-unit-column',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.bom-list-hide-redundant-unit-column.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-list-hide-redundant-unit-column.description',
  },
{
    id: 'bom-version-history-badge-gap',
    date: '2026-09-15',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-version-history-badge-gap.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.bom-version-history-badge-gap.description',
  },
{
    id: 'bom-list-material-source-column',
    date: '2026-09-15',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.bom-list-material-source-column.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-list-material-source-column.description',
  },
{
    id: 'equipment-spot-check-docno-collision-fix',
    date: '2026-09-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-spot-check-docno-collision-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-spot-check-docno-collision-fix.description',
  },
{
    id: 'units-load-preset-from-materials',
    date: '2026-09-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.units-load-preset-from-materials.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.units-load-preset-from-materials.description',
  },
{
    id: 'units-load-preset-after-create',
    date: '2026-09-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.units-load-preset-after-create.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.units-load-preset-after-create.description',
  },
{
    id: 'phase1-field-deepening-wrap-up',
    date: '2026-09-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.phase1-field-deepening-wrap-up.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.phase1-field-deepening-wrap-up.description',
  },
{
    id: 'industry-form-profile-gate-and-bom-collab-lines',
    date: '2026-09-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.industry-form-profile-gate-and-bom-collab-lines.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.industry-form-profile-gate-and-bom-collab-lines.description',
  },
{
    id: 'industry-pack-extension-menu-aggregation',
    date: '2026-09-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.industry-pack-extension-menu-aggregation.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.industry-pack-extension-menu-aggregation.description',
  },
{
    id: 'rework-order-form-profile-dynamic-fields',
    date: '2026-09-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.rework-order-form-profile-dynamic-fields.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-order-form-profile-dynamic-fields.description',
  },
{
    id: 'trial-flow-form-profile-dynamic-fields',
    date: '2026-09-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.trial-flow-form-profile-dynamic-fields.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.trial-flow-form-profile-dynamic-fields.description',
  },
{
    id: 'ecn-form-profile-dynamic-columns',
    date: '2026-09-14',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.ecn-form-profile-dynamic-columns.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ecn-form-profile-dynamic-columns.description',
  },
{
    id: 'ind-electronics-ecn-trial-rework-profiles',
    date: '2026-09-14',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ind-electronics-ecn-trial-rework-profiles.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ind-electronics-ecn-trial-rework-profiles.description',
  },
{
    id: 'inbound-hub-lifecycle-received-harden',
    date: '2026-09-14',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-hub-lifecycle-received-harden.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-hub-lifecycle-received-harden.description',
  },
{
    id: 'outbound-hub-purchase-return-lifecycle-done-key',
    date: '2026-09-14',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.outbound-hub-purchase-return-lifecycle-done-key.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-hub-purchase-return-lifecycle-done-key.description',
  },
{
    id: 'equipment-ledger-null-nature-exclude-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-ledger-null-nature-exclude-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-ledger-null-nature-exclude-fix.description',
  },
{
    id: 'menu-icon-pascal-lucide-resolve',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-icon-pascal-lucide-resolve.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-icon-pascal-lucide-resolve.description',
  },
{
    id: 'menu-sync-preserve-app-active-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-preserve-app-active-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-preserve-app-active-fix.description',
  },
{
    id: 'work-order-outsource-qty-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-outsource-qty-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-outsource-qty-fix.description',
  },
{
    id: 'purchase-return-confirm-unit-price-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-confirm-unit-price-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-confirm-unit-price-fix.description',
  },
{
    id: 'finance-note-create-date-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-note-create-date-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-note-create-date-fix.description',
  },
{
    id: 'sales-invoice-receivable-offset-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-invoice-receivable-offset-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-invoice-receivable-offset-fix.description',
  },
{
    id: 'purchase-return-pushed-qty-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-pushed-qty-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-pushed-qty-fix.description',
  },
{
    id: 'fa-depr-detail-report-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fa-depr-detail-report-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-depr-detail-report-fix.description',
  },
{
    id: 'fa-period-close-voucher-post',
    date: '2026-09-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.fa-period-close-voucher-post.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-period-close-voucher-post.description',
  },
{
    id: 'fa-monthly-depr-after-impairment',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fa-monthly-depr-after-impairment.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-monthly-depr-after-impairment.description',
  },
{
    id: 'fa-impairment-voucher-template',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fa-impairment-voucher-template.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-impairment-voucher-template.description',
  },
{
    id: 'fa-depreciation-methods-expand',
    date: '2026-09-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.fa-depreciation-methods-expand.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-depreciation-methods-expand.description',
  },
{
    id: 'gl-books-detail-ledger-load',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-books-detail-ledger-load.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-books-detail-ledger-load.description',
  },
{
    id: 'reporting-defect-create-quarantine-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.reporting-defect-create-quarantine-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.reporting-defect-create-quarantine-fix.description',
  },
{
    id: 'gl-voucher-delete-cancelled',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-delete-cancelled.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-voucher-delete-cancelled.description',
  },
{
    id: 'defect-accept-typed-inbound-receipt',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.defect-accept-typed-inbound-receipt.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.defect-accept-typed-inbound-receipt.description',
  },
{
    id: 'defect-accept-inbound-and-fqc-preview-qty',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.defect-accept-inbound-and-fqc-preview-qty.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.defect-accept-inbound-and-fqc-preview-qty.description',
  },
{
    id: 'outsource-receipt-qty-sync-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-receipt-qty-sync-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-receipt-qty-sync-fix.description',
  },
{
    id: 'warehouse-inventory-value-multi-unit',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-inventory-value-multi-unit.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-inventory-value-multi-unit.description',
  },
{
    id: 'sales-order-menu-badge-delivery-status',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-menu-badge-delivery-status.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-menu-badge-delivery-status.description',
  },
{
    id: 'equipment-create-code-preview-fix',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-create-code-preview-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-create-code-preview-fix.description',
  },
{
    id: 'work-order-planned-end-delivery-anchor',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-planned-end-delivery-anchor.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-planned-end-delivery-anchor.description',
  },
{
    id: 'sales-order-line-unit-display',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-line-unit-display.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-line-unit-display.description',
  },
{
    id: 'cost-calculation-guide-zh-labels',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.cost-calculation-guide-zh-labels.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.cost-calculation-guide-zh-labels.description',
  },
{
    id: 'cost-calculation-readiness-guide',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.cost-calculation-readiness-guide.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.cost-calculation-readiness-guide.description',
  },
{
    id: 'uni-report-default-page-size-preference',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-report-default-page-size-preference.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-report-default-page-size-preference.description',
  },
{
    id: 'inventory-alert-scheduled-cron-timezone',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-alert-scheduled-cron-timezone.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-alert-scheduled-cron-timezone.description',
  },
{
    id: 'approval-auto-pass-sync-batch',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-auto-pass-sync-batch.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.approval-auto-pass-sync-batch.description',
  },
{
    id: 'sales-delivery-approval-auto-pass-sync',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-approval-auto-pass-sync.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-approval-auto-pass-sync.description',
  },
{
    id: 'sales-delivery-edit-batch-select',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-batch-select.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-batch-select.description',
  },
{
    id: 'inventory-transfer-edit-form-hydration',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-transfer-edit-form-hydration.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-transfer-edit-form-hydration.description',
  },
{
    id: 'fg-receipt-withdraw-inventory-summary',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fg-receipt-withdraw-inventory-summary.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fg-receipt-withdraw-inventory-summary.description',
  },
{
    id: 'bom-pick-issue-method-kitting-align',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-pick-issue-method-kitting-align.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.bom-pick-issue-method-kitting-align.description',
  },
{
    id: 'purchase-order-repush-receipt-after-return',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-repush-receipt-after-return.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-repush-receipt-after-return.description',
  },
{
    id: 'purchase-return-outbound-hub-visibility',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-outbound-hub-visibility.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-outbound-hub-visibility.description',
  },
{
    id: 'purchase-return-po-pull-material-columns',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-po-pull-material-columns.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-po-pull-material-columns.description',
  },
{
    id: 'uni-report-search-filters',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-report-search-filters.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-report-search-filters.description',
  },
{
    id: 'uni-report-no-stat-cards',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-report-no-stat-cards.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-report-no-stat-cards.description',
  },
{
    id: 'warehouse-report-pagination-double-slice',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-report-pagination-double-slice.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-report-pagination-double-slice.description',
  },
{
    id: 'module-center-shortcut-monochrome',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.module-center-shortcut-monochrome.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.module-center-shortcut-monochrome.description',
  },
{
    id: 'module-center-masonry-drop-balanced',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.module-center-masonry-drop-balanced.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.module-center-masonry-drop-balanced.description',
  },
{
    id: 'module-center-masonry-declaration-order-pack',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.module-center-masonry-declaration-order-pack.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.module-center-masonry-declaration-order-pack.description',
  },
{
    id: 'module-center-masonry-card-order',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.module-center-masonry-card-order.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.module-center-masonry-card-order.description',
  },
{
    id: 'module-center-masonry-always-show',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.module-center-masonry-always-show.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.module-center-masonry-always-show.description',
  },
{
    id: 'outsource-center-kpi-masonry',
    date: '2026-09-13',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-center-kpi-masonry.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-center-kpi-masonry.description',
  },
{
    id: 'quick-entry-message-app-context',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quick-entry-message-app-context.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.quick-entry-message-app-context.description',
  },
{
    id: 'sidebar-icon-file-text-catalog',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sidebar-icon-file-text-catalog.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sidebar-icon-file-text-catalog.description',
  },
{
    id: 'quick-entry-drop-stale-menu',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quick-entry-drop-stale-menu.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.quick-entry-drop-stale-menu.description',
  },
{
    id: 'menu-sync-prompt-scan-merged',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-scan-merged.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-scan-merged.description',
  },
{
    id: 'menu-sync-prompt-bottom-right',
    date: '2026-09-13',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-bottom-right.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-bottom-right.description',
  },
{
    id: 'menu-sync-status-route-order',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-status-route-order.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-status-route-order.description',
  },
{
    id: 'menu-sync-consent-modal',
    date: '2026-09-13',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-consent-modal.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-consent-modal.description',
  },
{
    id: 'menu-sync-prompt-top-banner',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-top-banner.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-top-banner.description',
  },
{
    id: 'menu-sync-prompt-guest-admin',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-guest-admin.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-guest-admin.description',
  },
{
    id: 'menu-orphan-repair-on-sync',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-orphan-repair-on-sync.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-orphan-repair-on-sync.description',
  },
{
    id: 'menu-disable-preserve-hierarchy',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-disable-preserve-hierarchy.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-disable-preserve-hierarchy.description',
  },
{
    id: 'menu-sync-prompt-on-login',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-on-login.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-sync-prompt-on-login.description',
  },
{
    id: 'custom-menu-layout-persist-on-rename',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-menu-layout-persist-on-rename.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.custom-menu-layout-persist-on-rename.description',
  },
{
    id: 'production-hub-menu-label-align',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-hub-menu-label-align.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.production-hub-menu-label-align.description',
  },
{
    id: 'module-hub-pull-menu-scope',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.module-hub-pull-menu-scope.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.module-hub-pull-menu-scope.description',
  },
{
    id: 'module-hub-scoped-type-filter',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.module-hub-scoped-type-filter.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.module-hub-scoped-type-filter.description',
  },
{
    id: 'material-center-useeffect-import',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-center-useeffect-import.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-center-useeffect-import.description',
  },
{
    id: 'module-menu-business-flow-order',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.module-menu-business-flow-order.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.module-menu-business-flow-order.description',
  },
{
    id: 'outsource-menu-icon-order',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-menu-icon-order.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-menu-icon-order.description',
  },
{
    id: 'page-soft-refresh-no-flash',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.page-soft-refresh-no-flash.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.page-soft-refresh-no-flash.description',
  },
{
    id: 'outsource-module-hub-material-center',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-module-hub-material-center.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-module-hub-material-center.description',
  },
{
    id: 'purchase-return-push-qty-map',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-push-qty-map.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-push-qty-map.description',
  },
{
    id: 'inventory-transfer-edit-batch-warehouse-filter',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-transfer-edit-batch-warehouse-filter.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-transfer-edit-batch-warehouse-filter.description',
  },
{
    id: 'menu-admin-disabled-hierarchy',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-admin-disabled-hierarchy.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-admin-disabled-hierarchy.description',
  },
{
    id: 'sales-order-approval-callback-sync',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-approval-callback-sync.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-approval-callback-sync.description',
  },
{
    id: 'sales-delivery-edit-batch-picker',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-batch-picker.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-edit-batch-picker.description',
  },
{
    id: 'outsource-issue-outbound-lifecycle',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-issue-outbound-lifecycle.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-issue-outbound-lifecycle.description',
  },
{
    id: 'outsource-material-issue-operator',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-material-issue-operator.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-material-issue-operator.description',
  },
{
    id: 'sales-return-refund-gl-event',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-return-refund-gl-event.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-return-refund-gl-event.description',
  },
{
    id: 'outsource-issue-manual-lines',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-issue-manual-lines.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-issue-manual-lines.description',
  },
{
    id: 'fa-asset-depreciation-per-card',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fa-asset-depreciation-per-card.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-asset-depreciation-per-card.description',
  },
{
    id: 'fa-asset-form-full-fields',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.fa-asset-form-full-fields.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-asset-form-full-fields.description',
  },
{
    id: 'fa-asset-import-template',
    date: '2026-09-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.fa-asset-import-template.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-asset-import-template.description',
  },
{
    id: 'gl-balance-cashflow-excel-template',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-balance-cashflow-excel-template.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-balance-cashflow-excel-template.description',
  },
{
    id: 'gl-voucher-reorganize',
    date: '2026-09-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-reorganize.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-voucher-reorganize.description',
  },
{
    id: 'gl-voucher-draft-delete',
    date: '2026-09-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-draft-delete.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-voucher-draft-delete.description',
  },
{
    id: 'purchase-order-milestone-created-by-column',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-milestone-created-by-column.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-milestone-created-by-column.description',
  },
{
    id: 'gl-coa-cost-accounts-gap-fix',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-coa-cost-accounts-gap-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-coa-cost-accounts-gap-fix.description',
  },
{
    id: 'gl-chart-of-accounts-multi-level',
    date: '2026-09-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.gl-chart-of-accounts-multi-level.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-chart-of-accounts-multi-level.description',
  },
{
    id: 'tenant-expires-at-enforcement',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-expires-at-enforcement.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-expires-at-enforcement.description',
  },
{
    id: 'custom-document-date-off-by-one-backfill',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-document-date-off-by-one-backfill.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-document-date-off-by-one-backfill.description',
  },
{
    id: 'measuring-instrument-precision-measurement-range',
    date: '2026-09-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instrument-precision-measurement-range.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.measuring-instrument-precision-measurement-range.description',
  },
{
    id: 'equipment-card-batch-print-n-squared-pages',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-card-batch-print-n-squared-pages.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-card-batch-print-n-squared-pages.description',
  },
{
    id: 'spot-check-numeric-range-judgment-enforce',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.spot-check-numeric-range-judgment-enforce.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.spot-check-numeric-range-judgment-enforce.description',
  },
{
    id: 'spot-check-scan-auto-load-bound-scheme-lines',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.spot-check-scan-auto-load-bound-scheme-lines.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.spot-check-scan-auto-load-bound-scheme-lines.description',
  },
{
    id: 'equipment-create-modal-code-rule-preview',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-create-modal-code-rule-preview.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-create-modal-code-rule-preview.description',
  },
{
    id: 'tenant-effective-home-redirect-from-default-home',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-effective-home-redirect-from-default-home.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-effective-home-redirect-from-default-home.description',
  },
{
    id: 'equipment-dashboard-fault-link-blank-page',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-dashboard-fault-link-blank-page.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-dashboard-fault-link-blank-page.description',
  },
{
    id: 'spot-check-numeric-value-type-mobile-input',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.spot-check-numeric-value-type-mobile-input.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.spot-check-numeric-value-type-mobile-input.description',
  },
{
    id: 'inspection-item-boolean-hide-numeric-fields',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-item-boolean-hide-numeric-fields.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inspection-item-boolean-hide-numeric-fields.description',
  },
{
    id: 'equipment-responsible-person-user-picker-full-list',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-responsible-person-user-picker-full-list.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-responsible-person-user-picker-full-list.description',
  },
{
    id: 'equipment-status-update-attachments-persist',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-status-update-attachments-persist.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-status-update-attachments-persist.description',
  },
{
    id: 'equipment-ledger-default-code-sort',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-ledger-default-code-sort.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-ledger-default-code-sort.description',
  },
{
    id: 'equipment-calibration-reminder-advance-days-config',
    date: '2026-09-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-calibration-reminder-advance-days-config.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-calibration-reminder-advance-days-config.description',
  },
{
    id: 'measuring-instrument-calibration-modal-layout',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instrument-calibration-modal-layout.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.measuring-instrument-calibration-modal-layout.description',
  },
{
    id: 'measuring-instrument-calibration-list-layout',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instrument-calibration-list-layout.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.measuring-instrument-calibration-list-layout.description',
  },
{
    id: 'measuring-instruments-ledger-toolbar-layout',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instruments-ledger-toolbar-layout.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.measuring-instruments-ledger-toolbar-layout.description',
  },
{
    id: 'measuring-instruments-ledger-import-fix',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instruments-ledger-import-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.measuring-instruments-ledger-import-fix.description',
  },
{
    id: 'measuring-instrument-calibration-list-ux',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instrument-calibration-list-ux.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.measuring-instrument-calibration-list-ux.description',
  },
{
    id: 'measuring-instruments-menu-docs-reports',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instruments-menu-docs-reports.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.measuring-instruments-menu-docs-reports.description',
  },
{
    id: 'measuring-instruments-ledger',
    date: '2026-09-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.measuring-instruments-ledger.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.measuring-instruments-ledger.description',
  },
{
    id: 'module-chart-mount-masonry-offset-fix',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.module-chart-mount-masonry-offset-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.module-chart-mount-masonry-offset-fix.description',
  },
{
    id: 'equipment-ledger-responsible-spot-check-person',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-ledger-responsible-spot-check-person.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-ledger-responsible-spot-check-person.description',
  },
{
    id: 'demand-plan-delete-capability-return-row-select',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-plan-delete-capability-return-row-select.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-plan-delete-capability-return-row-select.description',
  },
{
    id: 'sales-order-return-delete-gate-batch-v2',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-return-delete-gate-batch-v2.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-return-delete-gate-batch-v2.description',
  },
{
    id: 'document-delete-gate-downstream-capabilities',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-delete-gate-downstream-capabilities.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-delete-gate-downstream-capabilities.description',
  },
{
    id: 'purchase-requisition-delete-block-when-po-linked',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-delete-block-when-po-linked.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-delete-block-when-po-linked.description',
  },
{
    id: 'warehouse-dashboard-stock-value-unified-v2',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-dashboard-stock-value-unified-v2.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-dashboard-stock-value-unified-v2.description',
  },
{
    id: 'purchase-order-push-require-supplier',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-push-require-supplier.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-order-push-require-supplier.description',
  },
{
    id: 'order-milestone-delivery-billing-merge',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.order-milestone-delivery-billing-merge.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.order-milestone-delivery-billing-merge.description',
  },
{
    id: 'purchase-order-basic-info-align-sales',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-basic-info-align-sales.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-order-basic-info-align-sales.description',
  },
{
    id: 'order-payment-milestones-sync',
    date: '2026-09-12',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.order-payment-milestones-sync.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.order-payment-milestones-sync.description',
  },
{
    id: 'sales-review-dept-opinions-tabs',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-review-dept-opinions-tabs.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-review-dept-opinions-tabs.description',
  },
{
    id: 'gl-income-statement-excel-template',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-income-statement-excel-template.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-income-statement-excel-template.description',
  },
{
    id: 'gl-voucher-event-update-date',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-event-update-date.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-voucher-event-update-date.description',
  },
{
    id: 'gl-voucher-events-source-type-filter',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-events-source-type-filter.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-voucher-events-source-type-filter.description',
  },
{
    id: 'gl-voucher-generate-from-events-select',
    date: '2026-09-12',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-generate-from-events-select.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.gl-voucher-generate-from-events-select.description',
  },
{
    id: 'sales-order-push-wo-planned-end',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-wo-planned-end.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-wo-planned-end.description',
  },
{
    id: 'quality-inspection-revoke-keep-plan',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-revoke-keep-plan.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-revoke-keep-plan.description',
  },
{
    id: 'quotation-push-sales-order-unit',
    date: '2026-09-12',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-push-sales-order-unit.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-push-sales-order-unit.description',
  },
{
    id: 'maintenance-spare-part-inventory-deduct',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.maintenance-spare-part-inventory-deduct.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.maintenance-spare-part-inventory-deduct.description',
  },
{
    id: 'work-order-cost-picking-status-fix',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-cost-picking-status-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-cost-picking-status-fix.description',
  },
{
    id: 'sales-order-push-wo-inventory-columns',
    date: '2026-09-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-wo-inventory-columns.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-wo-inventory-columns.description',
  },
{
    id: 'sales-order-push-work-order-inventory',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-work-order-inventory.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-work-order-inventory.description',
  },
{
    id: 'config-center-scheduled-tasks',
    date: '2026-09-11',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-scheduled-tasks.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.config-center-scheduled-tasks.description',
  },
{
    id: 'inventory-alert-auto-schedule',
    date: '2026-09-11',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-alert-auto-schedule.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-alert-auto-schedule.description',
  },
{
    id: 'sales-delivery-approval-status-sync',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-approval-status-sync.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-approval-status-sync.description',
  },
{
    id: 'inventory-transfer-warehouse-name-list',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-transfer-warehouse-name-list.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-transfer-warehouse-name-list.description',
  },
{
    id: 'kuaicaiwu-remove-management-analysis',
    date: '2026-09-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-remove-management-analysis.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-remove-management-analysis.description',
  },
{
    id: 'report-menu-order-and-labels',
    date: '2026-09-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.report-menu-order-and-labels.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.report-menu-order-and-labels.description',
  },
{
    id: 'fa-depr-report-columns',
    date: '2026-09-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.fa-depr-report-columns.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fa-depr-report-columns.description',
  },
{
    id: 'report-template-unification',
    date: '2026-09-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.report-template-unification.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.report-template-unification.description',
  },
{
    id: 'kuaicaiwu-fixed-assets-list-toolbar',
    date: '2026-09-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-fixed-assets-list-toolbar.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaicaiwu-fixed-assets-list-toolbar.description',
  },
{
    id: 'kuaicaiwu-fixed-assets-module',
    date: '2026-09-11',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-fixed-assets-module.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-fixed-assets-module.description',
  },
{
    id: 'production-return-delete-list-filter',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-return-delete-list-filter.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-return-delete-list-filter.description',
  },
{
    id: 'inbound-confirm-operator-date',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-confirm-operator-date.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-confirm-operator-date.description',
  },
{
    id: 'sales-delivery-confirm-operator-date',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-confirm-operator-date.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-delivery-confirm-operator-date.description',
  },
{
    id: 'warehouse-hub-quantity-unit-display',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hub-quantity-unit-display.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-hub-quantity-unit-display.description',
  },
{
    id: 'work-order-split-code-suffix-import',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-split-code-suffix-import.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-split-code-suffix-import.description',
  },
{
    id: 'work-order-op-start-inspection-mode',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-op-start-inspection-mode.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-op-start-inspection-mode.description',
  },
{
    id: 'sales-return-confirm-red-receivable',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-return-confirm-red-receivable.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-return-confirm-red-receivable.description',
  },
{
    id: 'sales-order-push-return-partial-qty',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-return-partial-qty.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-return-partial-qty.description',
  },
{
    id: 'partner-statement-preview-page2-select',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-preview-page2-select.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-preview-page2-select.description',
  },
{
    id: 'receivable-sales-return-offset-refund-display',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.receivable-sales-return-offset-refund-display.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receivable-sales-return-offset-refund-display.description',
  },
{
    id: 'partner-statement-return-offset-hierarchy',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-return-offset-hierarchy.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-return-offset-hierarchy.description',
  },
{
    id: 'payable-refund-offset-marker-display',
    date: '2026-09-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.payable-refund-offset-marker-display.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payable-refund-offset-marker-display.description',
  },
{
    id: 'purchase-order-push-return-warehouse-select',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-push-return-warehouse-select.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-push-return-warehouse-select.description',
  },
{
    id: 'payable-purchase-return-offset-display',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payable-purchase-return-offset-display.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payable-purchase-return-offset-display.description',
  },
{
    id: 'purchase-return-refund-order-bridge',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-refund-order-bridge.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-refund-order-bridge.description',
  },
{
    id: 'warehouse-menu-leaf-icons',
    date: '2026-09-11',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-menu-leaf-icons.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-menu-leaf-icons.description',
  },
{
    id: 'sidebar-pro-app-badge-restore',
    date: '2026-09-11',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sidebar-pro-app-badge-restore.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sidebar-pro-app-badge-restore.description',
  },
{
    id: 'ar-ap-return-open-balance-offset',
    date: '2026-09-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.ar-ap-return-open-balance-offset.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ar-ap-return-open-balance-offset.description',
  },
{
    id: 'purchase-order-return-preview-returnable',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-order-return-preview-returnable.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-return-preview-returnable.description',
  },
{
    id: 'finance-refund-unconfirm-and-view',
    date: '2026-09-10',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.finance-refund-unconfirm-and-view.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-refund-unconfirm-and-view.description',
  },
{
    id: 'bank-account-tx-drawer-cache-isolation',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.bank-account-tx-drawer-cache-isolation.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bank-account-tx-drawer-cache-isolation.description',
  },
{
    id: 'finance-refund-bank-flow-atomic',
    date: '2026-09-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-refund-bank-flow-atomic.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-refund-bank-flow-atomic.description',
  },
{
    id: 'purchase-return-pull-select-warehouse',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-return-pull-select-warehouse.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-pull-select-warehouse.description',
  },
{
    id: 'purchase-inquiry-approval-process-ensure',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-approval-process-ensure.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-approval-process-ensure.description',
  },
{
    id: 'purchase-inquiry-draft-no-simultaneous-submit-audit',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-draft-no-simultaneous-submit-audit.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-draft-no-simultaneous-submit-audit.description',
  },
{
    id: 'purchase-inquiry-duplicate-submit-action',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-duplicate-submit-action.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-inquiry-duplicate-submit-action.description',
  },
{
    id: 'ipqc-no-duplicate-plan-after-inspected',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.ipqc-no-duplicate-plan-after-inspected.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ipqc-no-duplicate-plan-after-inspected.description',
  },
{
    id: 'work-order-op-card-inspection-overview-hover',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.work-order-op-card-inspection-overview-hover.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-op-card-inspection-overview-hover.description',
  },
{
    id: 'quality-inspection-kind-plan-name-not-code-dup',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-inspection-kind-plan-name-not-code-dup.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-kind-plan-name-not-code-dup.description',
  },
{
    id: 'quality-inspection-kind-plan-name-code-stack',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-inspection-kind-plan-name-code-stack.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-kind-plan-name-code-stack.description',
  },
{
    id: 'quality-inspection-list-col-order-material-op-plan',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-inspection-list-col-order-material-op-plan.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-list-col-order-material-op-plan.description',
  },
{
    id: 'quality-inspection-kind-show-plan-name',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-inspection-kind-show-plan-name.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-kind-show-plan-name.description',
  },
{
    id: 'process-inspection-save-db-lock',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.process-inspection-save-db-lock.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-inspection-save-db-lock.description',
  },
{
    id: 'form-modal-save-loading-stuck',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.form-modal-save-loading-stuck.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.form-modal-save-loading-stuck.description',
  },
{
    id: 'ipqc-multi-plan-create-all-at-once',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.ipqc-multi-plan-create-all-at-once.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ipqc-multi-plan-create-all-at-once.description',
  },
{
    id: 'disposal-method-system-dictionary',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.disposal-method-system-dictionary.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.disposal-method-system-dictionary.description',
  },
{
    id: 'process-inspection-conduct-save-no-response',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.process-inspection-conduct-save-no-response.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-inspection-conduct-save-no-response.description',
  },
{
    id: 'wo-op-start-null-inspection-plan-ids',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.wo-op-start-null-inspection-plan-ids.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wo-op-start-null-inspection-plan-ids.description',
  },
{
    id: 'uni-push-mark-deleted-downstream',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.uni-push-mark-deleted-downstream.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.uni-push-mark-deleted-downstream.description',
  },
{
    id: 'wo-op-schedule-shift-no-default-hour',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.wo-op-schedule-shift-no-default-hour.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wo-op-schedule-shift-no-default-hour.description',
  },
{
    id: 'sidebar-app-group-unique-key',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sidebar-app-group-unique-key.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sidebar-app-group-unique-key.description',
  },
{
    id: 'operation-list-show-inspection-plans',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.operation-list-show-inspection-plans.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.operation-list-show-inspection-plans.description',
  },
{
    id: 'process-route-ipqc-reload-override',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.process-route-ipqc-reload-override.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-route-ipqc-reload-override.description',
  },
{
    id: 'operation-inspection-plan-options-unscoped',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.operation-inspection-plan-options-unscoped.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.operation-inspection-plan-options-unscoped.description',
  },
{
    id: 'operation-ipqc-ordered-multi-plan',
    date: '2026-09-10',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.operation-ipqc-ordered-multi-plan.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.operation-ipqc-ordered-multi-plan.description',
  },
{
    id: 'stale-chunk-auto-reload',
    date: '2026-09-10',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.stale-chunk-auto-reload.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.stale-chunk-auto-reload.description',
  },
{
    id: 'process-route-ipqc-ordered-multi-plan',
    date: '2026-09-10',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.process-route-ipqc-ordered-multi-plan.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-route-ipqc-ordered-multi-plan.description',
  },
{
    id: 'process-route-step-ipqc-override',
    date: '2026-09-10',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.process-route-step-ipqc-override.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-route-step-ipqc-override.description',
  },
{
    id: 'process-route-outsource-detail-columns-conditional',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.process-route-outsource-detail-columns-conditional.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-route-outsource-detail-columns-conditional.description',
  },
{
    id: 'process-route-detail-single-column',
    date: '2026-09-10',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.process-route-detail-single-column.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.process-route-detail-single-column.description',
  },
{
    id: 'kuaizhizao-reset-include-purchase-inquiry',
    date: '2026-09-10',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-reset-include-purchase-inquiry.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-reset-include-purchase-inquiry.description',
  },
{
    id: 'dashboard-quick-entry-icons-restore',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.dashboard-quick-entry-icons-restore.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.dashboard-quick-entry-icons-restore.description',
  },
{
    id: 'purchase-sales-return-confirm-nested-tx',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.purchase-sales-return-confirm-nested-tx.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-sales-return-confirm-nested-tx.description',
  },
{
    id: 'quality-inspection-auto-pass-sync-approve',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.quality-inspection-auto-pass-sync-approve.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-auto-pass-sync-approve.description',
  },
{
    id: 'bom-list-material-master-cache-merge',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-list-material-master-cache-merge.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-list-material-master-cache-merge.description',
  },
{
    id: 'bom-import-process-route-optional',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.bom-import-process-route-optional.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-import-process-route-optional.description',
  },
{
    id: 'bom-detail-show-base-quantity',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.bom-detail-show-base-quantity.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.bom-detail-show-base-quantity.description',
  },
{
    id: 'custom-menu-layout-disable-no-force-reopen',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.custom-menu-layout-disable-no-force-reopen.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-menu-layout-disable-no-force-reopen.description',
  },
{
    id: 'receivable-remaining-include-refund',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.receivable-remaining-include-refund.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receivable-remaining-include-refund.description',
  },
{
    id: 'sidebar-menu-icon-manifest-catalog-keys',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sidebar-menu-icon-manifest-catalog-keys.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sidebar-menu-icon-manifest-catalog-keys.description',
  },
{
    id: 'sales-order-submit-empty-approver-auto-pass',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-order-submit-empty-approver-auto-pass.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-submit-empty-approver-auto-pass.description',
  },
{
    id: 'sales-invoice-tax-amount-cents-math',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-invoice-tax-amount-cents-math.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-invoice-tax-amount-cents-math.description',
  },
{
    id: 'sales-doc-price-type-switch-preserve-amounts',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.sales-doc-price-type-switch-preserve-amounts.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-doc-price-type-switch-preserve-amounts.description',
  },
{
    id: 'quotation-convert-order-downstream-unpack',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.quotation-convert-order-downstream-unpack.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-convert-order-downstream-unpack.description',
  },
{
    id: 'incoming-inspect-conduct-payload-error-detail',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.incoming-inspect-conduct-payload-error-detail.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.incoming-inspect-conduct-payload-error-detail.description',
  },
{
    id: 'kuaiems-domain-prefixed-submenus',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiems-domain-prefixed-submenus.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiems-domain-prefixed-submenus.description',
  },
{
    id: 'kuaiems-workbench-icon-hardhat',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiems-workbench-icon-hardhat.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiems-workbench-icon-hardhat.description',
  },
{
    id: 'custom-menu-layout-disable-without-ref-validation',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.custom-menu-layout-disable-without-ref-validation.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-menu-layout-disable-without-ref-validation.description',
  },
{
    id: 'kuaiems-workbench-rename-ops-dashboard',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiems-workbench-rename-ops-dashboard.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiems-workbench-rename-ops-dashboard.description',
  },
{
    id: 'kuaiems-workbench-icon-equipment',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiems-workbench-icon-equipment.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiems-workbench-icon-equipment.description',
  },
{
    id: 'kuaioa-hr-training-submenu-group',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-training-submenu-group.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaioa-hr-training-submenu-group.description',
  },
{
    id: 'custom-menu-layout-save-respects-disable',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-menu-layout-save-respects-disable.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-menu-layout-save-respects-disable.description',
  },
{
    id: 'mobile-workplace-userinfo-undefined',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mobile-workplace-userinfo-undefined.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mobile-workplace-userinfo-undefined.description',
  },
{
    id: 'custom-menu-layout-hoist-ungrouped',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-menu-layout-hoist-ungrouped.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-menu-layout-hoist-ungrouped.description',
  },
{
    id: 'kuaireport-two-top-level-menu-groups',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaireport-two-top-level-menu-groups.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaireport-two-top-level-menu-groups.description',
  },
{
    id: 'kuaiqms-menu-fold-basic-data',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiqms-menu-fold-basic-data.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiqms-menu-fold-basic-data.description',
  },
{
    id: 'label-oem-single-entry-via-label-station',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.label-oem-single-entry-via-label-station.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.label-oem-single-entry-via-label-station.description',
  },
{
    id: 'kuaireport-offline-analysis-center',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaireport-offline-analysis-center.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaireport-offline-analysis-center.description',
  },
{
    id: 'kuaioa-menu-consolidate-groups',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-menu-consolidate-groups.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-menu-consolidate-groups.description',
  },
{
    id: 'industry-pack-split-sidebar-short',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.industry-pack-split-sidebar-short.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.industry-pack-split-sidebar-short.description',
  },
{
    id: 'kuaicaiwu-offline-management-analysis-menu',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaicaiwu-offline-management-analysis-menu.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaicaiwu-offline-management-analysis-menu.description',
  },
{
    id: 'custom-menu-layout-respect-enabled-toggle',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-menu-layout-respect-enabled-toggle.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-menu-layout-respect-enabled-toggle.description',
  },
{
    id: 'split-qms-ems-delivery-apps',
    date: '2026-09-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.split-qms-ems-delivery-apps.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.split-qms-ems-delivery-apps.description',
  },
{
    id: 'purchase-receipt-confirm-withdraw-reconfirm',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-receipt-confirm-withdraw-reconfirm.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-receipt-confirm-withdraw-reconfirm.description',
  },
{
    id: 'reminder-events-audit-columns',
    type: 'fix',
    date: '2026-09-09',
    titleKey: 'pages.dashboard.updateLog.entries.reminder-events-audit-columns.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.reminder-events-audit-columns.description',
  },
{
    id: 'equipment-ops-audit-columns-spot-check',
    type: 'fix',
    date: '2026-09-09',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-ops-audit-columns-spot-check.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.equipment-ops-audit-columns-spot-check.description',
  },
{
    id: 'supplier-delivery-ontime-site-date',
    type: 'fix',
    date: '2026-09-09',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-delivery-ontime-site-date.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.supplier-delivery-ontime-site-date.description',
  },
{
    id: 'purchase-return-confirm-popconfirm-v2',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-confirm-popconfirm-v2.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-confirm-popconfirm-v2.description',
  },
{
    id: 'ops-board-warehouse-total-stock-align',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.ops-board-warehouse-total-stock-align.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.ops-board-warehouse-total-stock-align.description',
  },
{
    id: 'warehouse-dashboard-inventory-value-formula',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-dashboard-inventory-value-formula.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-dashboard-inventory-value-formula.description',
  },
{
    id: 'mrp-warehouse-scope-strict-v2',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-warehouse-scope-strict-v2.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-warehouse-scope-strict-v2.description',
  },
{
    id: 'inbound-hub-pagination-total',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-hub-pagination-total.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inbound-hub-pagination-total.description',
  },
{
    id: 'sales-order-line-amount-tail-diff',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-line-amount-tail-diff.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-line-amount-tail-diff.description',
  },
{
    id: 'inbound-hub-page-partial-load-toast',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-hub-page-partial-load-toast.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-hub-page-partial-load-toast.description',
  },
{
    id: 'inbound-hub-search-keyword',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-hub-search-keyword.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inbound-hub-search-keyword.description',
  },
{
    id: 'partner-select-autofill-contact-v2',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-select-autofill-contact-v2.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-select-autofill-contact-v2.description',
  },
{
    id: 'customer-list-code-column-overlap',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.customer-list-code-column-overlap.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.customer-list-code-column-overlap.description',
  },
{
    id: 'warehouse-inbound-confirm-receiver-select-v2',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-inbound-confirm-receiver-select-v2.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-inbound-confirm-receiver-select-v2.description',
  },
{
    id: 'finance-recognition-manual-no-auto-ar-ap',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-recognition-manual-no-auto-ar-ap.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-recognition-manual-no-auto-ar-ap.description',
  },
{
    id: 'inventory-alert-rule-material-multi-filter-v2',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-alert-rule-material-multi-filter-v2.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-alert-rule-material-multi-filter-v2.description',
  },
{
    id: 'production-picking-confirm-multi-batch',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-confirm-multi-batch.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-confirm-multi-batch.description',
  },
{
    id: 'mrp-menu-relocate-persist-after-refresh-v2',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.mrp-menu-relocate-persist-after-refresh-v2.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mrp-menu-relocate-persist-after-refresh-v2.description',
  },
{
    id: 'batch-pick-merge-multi-work-order',
    date: '2026-09-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.batch-pick-merge-multi-work-order.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.batch-pick-merge-multi-work-order.description',
  },
{
    id: 'material-form-custom-field-save-before-leave',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.material-form-custom-field-save-before-leave.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-form-custom-field-save-before-leave.description',
  },
{
    id: 'material-management-keep-group-after-edit-v2',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.material-management-keep-group-after-edit-v2.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-management-keep-group-after-edit-v2.description',
  },
{
    id: 'vat-ledger-month-end-day-fix',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.vat-ledger-month-end-day-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.vat-ledger-month-end-day-fix.description',
  },
{
    id: 'work-order-edit-multi-unit-qty',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-edit-multi-unit-qty.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-edit-multi-unit-qty.description',
  },
{
    id: 'work-order-reporting-card-planned-time-follow-header',
    date: '2026-09-09',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.work-order-reporting-card-planned-time-follow-header.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-reporting-card-planned-time-follow-header.description',
  },
{
    id: 'mrp-detail-hide-push-time',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-detail-hide-push-time.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-detail-hide-push-time.description',
  },
{
    id: 'quality-exception-no-recreate-after-close',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-exception-no-recreate-after-close.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-exception-no-recreate-after-close.description',
  },
{
    id: 'assembly-disassembly-batch-outbound',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.assembly-disassembly-batch-outbound.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.assembly-disassembly-batch-outbound.description',
  },
{
    id: 'finance-ar-ap-voucher-correct',
    date: '2026-09-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.finance-ar-ap-voucher-correct.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-ar-ap-voucher-correct.description',
  },
{
    id: 'purchase-return-pull-batch-select',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-pull-batch-select.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-pull-batch-select.description',
  },
{
    id: 'return-refund-bridge',
    date: '2026-09-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.return-refund-bridge.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.return-refund-bridge.description',
  },
{
    id: 'receivable-sales-return-offset-ux',
    date: '2026-09-09',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.receivable-sales-return-offset-ux.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.receivable-sales-return-offset-ux.description',
  },
{
    id: 'purchase-invoice-delete-align-sales',
    date: '2026-09-09',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-invoice-delete-align-sales.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-invoice-delete-align-sales.description',
  },
{
    id: 'invoice-pull-amount-max-equal-fix',
    date: '2026-09-09',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.invoice-pull-amount-max-equal-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.invoice-pull-amount-max-equal-fix.description',
  },
{
    id: 'uni-push-show-pushed-docs',
    date: '2026-09-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.uni-push-show-pushed-docs.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-push-show-pushed-docs.description',
  },
{
    id: 'print-seal-no-page-break',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-seal-no-page-break.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.print-seal-no-page-break.description',
  },
{
    id: 'document-code-edit-global',
    date: '2026-09-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-code-edit-global.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.document-code-edit-global.description',
  },
{
    id: 'sales-order-code-edit-draft-no-downstream',
    date: '2026-09-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-code-edit-draft-no-downstream.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-code-edit-draft-no-downstream.description',
  },
{
    id: 'sales-order-push-wo-line-remarks',
    date: '2026-09-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-wo-line-remarks.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-push-wo-line-remarks.description',
  },
{
    id: 'drawing-form-main-file-upload',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-form-main-file-upload.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-form-main-file-upload.description',
  },
{
    id: 'wo-material-call-push-pr-over-issue',
    date: '2026-09-08',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.wo-material-call-push-pr-over-issue.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.wo-material-call-push-pr-over-issue.description',
  },
{
    id: 'demand-computation-no-push-needed-align',
    date: '2026-09-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.demand-computation-no-push-needed-align.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.demand-computation-no-push-needed-align.description',
  },
{
    id: 'work-order-kitting-received-short',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-kitting-received-short.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-kitting-received-short.description',
  },
{
    id: 'delivery-project-create-customer-grid',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-create-customer-grid.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-create-customer-grid.description',
  },
{
    id: 'delivery-project-create-customer-date',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-create-customer-date.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-create-customer-date.description',
  },
{
    id: 'sales-order-push-delivery-project-double-start',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-delivery-project-double-start.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-push-delivery-project-double-start.description',
  },
{
    id: 'sales-order-audit-log-decimal-noise',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-audit-log-decimal-noise.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-audit-log-decimal-noise.description',
  },
{
    id: 'doc-audit-revoke-resubmit-unify',
    date: '2026-09-08',
    type: 'major',
    titleKey: 'pages.dashboard.updateLog.entries.doc-audit-revoke-resubmit-unify.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.doc-audit-revoke-resubmit-unify.description',
  },
{
    id: 'finance-receipt-code-unique-collision',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-receipt-code-unique-collision.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-receipt-code-unique-collision.description',
  },
{
    id: 'reminder-event-orm-baseline-register',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.reminder-event-orm-baseline-register.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.reminder-event-orm-baseline-register.description',
  },
{
    id: 'purchase-requisition-qty-scale-list-500',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-qty-scale-list-500.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-requisition-qty-scale-list-500.description',
  },
{
    id: 'purchase-order-item-zero-qty-list-500',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-item-zero-qty-list-500.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-order-item-zero-qty-list-500.description',
  },
{
    id: 'drawing-step-bom-released-restore',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-step-bom-released-restore.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-step-bom-released-restore.description',
  },
{
    id: 'sales-print-require-audit-config',
    date: '2026-09-08',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-print-require-audit-config.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-print-require-audit-config.description',
  },
{
    id: 'sales-list-salesman-options-unwrap-fix',
    date: '2026-09-08',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-list-salesman-options-unwrap-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-list-salesman-options-unwrap-fix.description',
  },
{
    id: 'sales-list-salesman-from-documents',
    date: '2026-09-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-list-salesman-from-documents.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-list-salesman-from-documents.description',
  },
{
    id: 'sales-list-salesman-toolbar-filter',
    date: '2026-09-08',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-list-salesman-toolbar-filter.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-list-salesman-toolbar-filter.description',
  },
{
    id: 'master-data-time-rewrite-keep-clock',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-data-time-rewrite-keep-clock.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.master-data-time-rewrite-keep-clock.description',
  },
{
    id: 'master-data-time-rewrite-fields-map',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.master-data-time-rewrite-fields-map.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.master-data-time-rewrite-fields-map.description',
  },
{
    id: 'doc-code-use-business-date',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.doc-code-use-business-date.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.doc-code-use-business-date.description',
  },
{
    id: 'print-detail-image-square-center',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.print-detail-image-square-center.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.print-detail-image-square-center.description',
  },
{
    id: 'finance-ar-ap-reject-resubmit',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.finance-ar-ap-reject-resubmit.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-ar-ap-reject-resubmit.description',
  },
{
    id: 'quotation-print-image-mime',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-print-image-mime.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.quotation-print-image-mime.description',
  },
{
    id: 'nav-tree-kuaioa-orm-ready',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.nav-tree-kuaioa-orm-ready.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.nav-tree-kuaioa-orm-ready.description',
  },
{
    id: 'package-plan-allow-duplicate',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.package-plan-allow-duplicate.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.package-plan-allow-duplicate.description',
  },
{
    id: 'settlement-left-row-select',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.settlement-left-row-select.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.settlement-left-row-select.description',
  },
{
    id: 'package-builtin-plan-four-tiers',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.package-builtin-plan-four-tiers.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.package-builtin-plan-four-tiers.description',
  },
{
    id: 'sales-review-payment-cycle-dict-label',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-review-payment-cycle-dict-label.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-review-payment-cycle-dict-label.description',
  },
{
    id: 'sales-review-edit-load-items',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-review-edit-load-items.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-review-edit-load-items.description',
  },
{
    id: 'quotation-menu-badge-exclude-pushed',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-menu-badge-exclude-pushed.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.quotation-menu-badge-exclude-pushed.description',
  },
{
    id: 'quotation-push-progress-sales-review',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-push-progress-sales-review.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.quotation-push-progress-sales-review.description',
  },
{
    id: 'customer-supplier-name-width',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.customer-supplier-name-width.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.customer-supplier-name-width.description',
  },
{
    id: 'material-spec-middle-ellipsis',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-spec-middle-ellipsis.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-spec-middle-ellipsis.description',
  },
{
    id: 'plants-audit-operator-name',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.plants-audit-operator-name.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.plants-audit-operator-name.description',
  },
{
    id: 'plants-address-remainder',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.plants-address-remainder.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.plants-address-remainder.description',
  },
{
    id: 'dashboard-todos-limit-100',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.dashboard-todos-limit-100.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dashboard-todos-limit-100.description',
  },
{
    id: 'custom-menu-layout-reports-last',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-menu-layout-reports-last.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.custom-menu-layout-reports-last.description',
  },
{
    id: 'login-logs-location-remainder',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.login-logs-location-remainder.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.login-logs-location-remainder.description',
  },
{
    id: 'settlement-cancel-rematch',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.settlement-cancel-rematch.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.settlement-cancel-rematch.description',
  },
{
    id: 'playwright-chromium-deps-probe',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.playwright-chromium-deps-probe.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.playwright-chromium-deps-probe.description',
  },
{
    id: 'gl-voucher-edit-await-queryset',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-edit-await-queryset.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-voucher-edit-await-queryset.description',
  },
{
    id: 'ind-electronics-menu-leaf-no-icon',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.ind-electronics-menu-leaf-no-icon.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.ind-electronics-menu-leaf-no-icon.description',
  },
{
    id: 'kuaiai-menu-leaf-no-icon',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-menu-leaf-no-icon.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-menu-leaf-no-icon.description',
  },
{
    id: 'tenant-switch-unitabs-padding',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-switch-unitabs-padding.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tenant-switch-unitabs-padding.description',
  },
{
    id: 'tenant-selector-sort-id-height',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-selector-sort-id-height.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tenant-selector-sort-id-height.description',
  },
{
    id: 'tenant-list-tree-with-children',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-list-tree-with-children.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tenant-list-tree-with-children.description',
  },
{
    id: 'table-tree-expand-icon-center',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.table-tree-expand-icon-center.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.table-tree-expand-icon-center.description',
  },
{
    id: 'tenant-plan-tier-sort',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-plan-tier-sort.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tenant-plan-tier-sort.description',
  },
{
    id: 'tenant-edit-basic-info-gap',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-edit-basic-info-gap.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tenant-edit-basic-info-gap.description',
  },
{
    id: 'update-log-timeline-slide-anim',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.update-log-timeline-slide-anim.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.update-log-timeline-slide-anim.description',
  },
{
    id: 'update-log-timeline-edge-shift',
    date: '2026-09-07',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.update-log-timeline-edge-shift.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.update-log-timeline-edge-shift.description',
  },
{
    id: 'page-flash-poll-focus',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.page-flash-poll-focus.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.page-flash-poll-focus.description',
  },
{
    id: 'industry-pack-app-folder-title',
    date: '2026-09-07',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.industry-pack-app-folder-title.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.industry-pack-app-folder-title.description',
  },
{
    id: 'electronics-menu-ia',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.electronics-menu-ia.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.electronics-menu-ia.description',
  },
{
    id: 'industry-pack-menu-path-collision',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.industry-pack-menu-path-collision.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.industry-pack-menu-path-collision.description',
  },
{
    id: 'equipment-dashboard-kpi-ticker',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-dashboard-kpi-ticker.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-dashboard-kpi-ticker.description',
  },
{
    id: 'page-shell-no-duplicate-title',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.page-shell-no-duplicate-title.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.page-shell-no-duplicate-title.description',
  },
{
    id: 'kuaiiot-menu-two-groups',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiiot-menu-two-groups.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiiot-menu-two-groups.description',
  },
{
    id: 'label-station-multitab-shell',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.label-station-multitab-shell.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.label-station-multitab-shell.description',
  },
{
    id: 'print-label-unify',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.print-label-unify.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.print-label-unify.description',
  },
{
    id: 'system-infra-list-batch-row-selection',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.system-infra-list-batch-row-selection.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.system-infra-list-batch-row-selection.description',
  },
{
    id: 'plm-master-gl-list-batch-delete',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.plm-master-gl-list-batch-delete.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.plm-master-gl-list-batch-delete.description',
  },
{
    id: 'toolbar-print-right-slot',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.toolbar-print-right-slot.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.toolbar-print-right-slot.description',
  },
{
    id: 'create-button-alt-n-hint',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.create-button-alt-n-hint.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.create-button-alt-n-hint.description',
  },
{
    id: 'equipment-docs-batch-row-selection',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-docs-batch-row-selection.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-docs-batch-row-selection.description',
  },
{
    id: 'kuaioa-hr-training-menu-group',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-training-menu-group.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-hr-training-menu-group.description',
  },
{
    id: 'kuaiai-showcase-scrollbar-gutter',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiai-showcase-scrollbar-gutter.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiai-showcase-scrollbar-gutter.description',
  },
{
    id: 'kuaiiot-menu-icon-depth-contract',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiiot-menu-icon-depth-contract.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiiot-menu-icon-depth-contract.description',
  },
{
    id: 'unitable-empty-operation-column-width',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-empty-operation-column-width.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-empty-operation-column-width.description',
  },
{
    id: 'kuaiplm-production-file-multitab-rename',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-production-file-multitab-rename.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-production-file-multitab-rename.description',
  },
{
    id: 'production-daily-menu-order',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.production-daily-menu-order.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.production-daily-menu-order.description',
  },
{
    id: 'unitable-empty-measure-header-ghost',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-empty-measure-header-ghost.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitable-empty-measure-header-ghost.description',
  },
{
    id: 'equipment-line-rebind-menu-mount',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.equipment-line-rebind-menu-mount.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.equipment-line-rebind-menu-mount.description',
  },
{
    id: 'timezone-export-filename-site-day',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.timezone-export-filename-site-day.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.timezone-export-filename-site-day.description',
  },
{
    id: 'inf08-drawing-distribution-shell',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.inf08-drawing-distribution-shell.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inf08-drawing-distribution-shell.description',
  },
{
    id: 'kuaiplm-firmware-inf05',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-firmware-inf05.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-firmware-inf05.description',
  },
{
    id: 'ind-electronics-label-oem-pack',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ind-electronics-label-oem-pack.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.ind-electronics-label-oem-pack.description',
  },
{
    id: 'kuaizhizao-label-station-r16',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-label-station-r16.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-label-station-r16.description',
  },
{
    id: 'kuaioa-license-asset-r14',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-license-asset-r14.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-license-asset-r14.description',
  },
{
    id: 'kuaizhizao-production-daily-r13',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-production-daily-r13.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-production-daily-r13.description',
  },
{
    id: 'kuaioa-training-r12',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-training-r12.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-training-r12.description',
  },
{
    id: 'kuaizhizao-equipment-board-visit-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-board-visit-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-board-visit-r10.description',
  },
{
    id: 'ind-electronics-esd-pack-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ind-electronics-esd-pack-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.ind-electronics-esd-pack-r10.description',
  },
{
    id: 'kuaizhizao-equipment-board-plant-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-board-plant-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-board-plant-r10.description',
  },
{
    id: 'kuaizhizao-equipment-repair-arrival-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-repair-arrival-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-repair-arrival-r10.description',
  },
{
    id: 'kuaizhizao-route-patrol-capture-abc-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-route-patrol-capture-abc-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-route-patrol-capture-abc-r10.description',
  },
{
    id: 'kuaizhizao-equipment-line-rebind-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-line-rebind-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-line-rebind-r10.description',
  },
{
    id: 'kuaizhizao-spot-check-review-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-spot-check-review-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-spot-check-review-r10.description',
  },
{
    id: 'kuaizhizao-inspection-capture-abc-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-inspection-capture-abc-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-inspection-capture-abc-r10.description',
  },
{
    id: 'kuaizhizao-equipment-qr-bind-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-qr-bind-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-qr-bind-r10.description',
  },
{
    id: 'kuaizhizao-equipment-acceptance-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-acceptance-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-equipment-acceptance-r10.description',
  },
{
    id: 'kuaizhizao-mold-signback-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-mold-signback-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-mold-signback-r10.description',
  },
{
    id: 'kuaizhizao-tool-ledger-r10',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-tool-ledger-r10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-tool-ledger-r10.description',
  },
{
    id: 'kuaiplm-production-file-r06',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-production-file-r06.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-production-file-r06.description',
  },
{
    id: 'kuaiplm-lab-judgment-rules-detail-props',
    date: '2026-09-06',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaiplm-lab-judgment-rules-detail-props.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-lab-judgment-rules-detail-props.description',
  },
{
    id: 'kuaizhizao-quality-reports-menu-last',
    date: '2026-09-06',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-quality-reports-menu-last.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-quality-reports-menu-last.description',
  },
{
    id: 'kuaizhizao-supplier-eval-status-tag-trim',
    date: '2026-09-06',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-status-tag-trim.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-status-tag-trim.description',
  },
{
    id: 'kuaizhizao-supplier-eval-plan-summary-r03',
    date: '2026-09-06',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-plan-summary-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-plan-summary-r03.description',
  },
{
    id: 'kuaizhizao-supplier-eval-template-r03',
    date: '2026-09-06',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-template-r03.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-template-r03.description',
  },
{
    id: 'kuaizhizao-supplier-eval-r03',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-r03.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-supplier-eval-r03.description',
  },
{
    id: 'kuaizhizao-equipment-calibration-external-r09',
    date: '2026-09-06',
    type: 'feature',
    titleKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-equipment-calibration-external-r09.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-equipment-calibration-external-r09.description',
  },
{
    id: 'kuaiplm-rd-deliverable-version-r01',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverable-version-r01.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-rd-deliverable-version-r01.description',
  },
{
    id: 'kuaizhizao-inventory-verify-loop-r07',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-inventory-verify-loop-r07.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-inventory-verify-loop-r07.description',
  },
{
    id: 'kuaiplm-annual-lab-plan-r07',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-annual-lab-plan-r07.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-annual-lab-plan-r07.description',
  },
{
    id: 'kuaizhizao-rework-inventory-verify-r07',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-rework-inventory-verify-r07.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-rework-inventory-verify-r07.description',
  },
{
    id: 'kuaiplm-lab-judgment-rule-r02',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-lab-judgment-rule-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-lab-judgment-rule-r02.description',
  },
{
    id: 'kuaiplm-lab-report-notify-r02',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-lab-report-notify-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-lab-report-notify-r02.description',
  },
{
    id: 'kuaiplm-lab-report-ng-r02',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-lab-report-ng-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-lab-report-ng-r02.description',
  },
{
    id: 'kuaiplm-lab-measure-judgment-r02',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-lab-measure-judgment-r02.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-lab-measure-judgment-r02.description',
  },
{
    id: 'rework-plan-template-items-table',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.rework-plan-template-items-table.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.rework-plan-template-items-table.description',
  },
{
    id: 'rework-plan-template-form-two-col',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.rework-plan-template-form-two-col.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.rework-plan-template-form-two-col.description',
  },
{
    id: 'rework-plan-template-menu-create-label',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.rework-plan-template-menu-create-label.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-plan-template-menu-create-label.description',
  },
{
    id: 'kuaiplm-lab-request-r02',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-lab-request-r02.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-lab-request-r02.description',
  },
{
    id: 'qms-document-reject-inf05',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-document-reject-inf05.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-document-reject-inf05.description',
  },
{
    id: 'drawing-sop-inf05-revisions',
    date: '2026-09-06',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.drawing-sop-inf05-revisions.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.drawing-sop-inf05-revisions.description',
  },
{
    id: 'qms-document-inf05-zones',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.qms-document-inf05-zones.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.qms-document-inf05-zones.description',
  },
{
    id: 'tenant-access-path-only',
    date: '2026-09-06',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-access-path-only.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tenant-access-path-only.description',
  },
{
    id: 'rework-finance-sign-product-line',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rework-finance-sign-product-line.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-finance-sign-product-line.description',
  },
{
    id: 'quality-complaint-analysis-r05',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.quality-complaint-analysis-r05.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-complaint-analysis-r05.description',
  },
{
    id: 'rework-position-plan-template-master',
    date: '2026-09-06',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rework-position-plan-template-master.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-position-plan-template-master.description',
  },
{
    id: 'quality-complaint-due-reminder-defect',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.quality-complaint-due-reminder-defect.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-complaint-due-reminder-defect.description',
  },
{
    id: 'quality-complaint-shell-wp11b',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.quality-complaint-shell-wp11b.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-complaint-shell-wp11b.description',
  },
{
    id: 'rework-order-multi-signoff-children',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rework-order-multi-signoff-children.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-order-multi-signoff-children.description',
  },
{
    id: 'kuaiplm-trial-flow-notification-presets',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-notification-presets.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-notification-presets.description',
  },
{
    id: 'kuaiplm-trial-flow-reminder-inf03',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-reminder-inf03.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-reminder-inf03.description',
  },
{
    id: 'kuaiplm-trial-flow-reject-export',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-reject-export.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-reject-export.description',
  },
{
    id: 'kuaiplm-mold-sample-reject-export',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-mold-sample-reject-export.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-mold-sample-reject-export.description',
  },
{
    id: 'kuaiplm-project-proposal-reject-export',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-project-proposal-reject-export.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-project-proposal-reject-export.description',
  },
{
    id: 'kuaiplm-bom-collab-reject-export',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-bom-collab-reject-export.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-bom-collab-reject-export.description',
  },
{
    id: 'kuaiplm-material-review-reject-export',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-material-review-reject-export.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-material-review-reject-export.description',
  },
{
    id: 'kuaiplm-wave1-reject-export-pilot',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-wave1-reject-export-pilot.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-wave1-reject-export-pilot.description',
  },
{
    id: 'ind-electronics-esd-document-shell',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ind-electronics-esd-document-shell.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.ind-electronics-esd-document-shell.description',
  },
{
    id: 'menu-hideinmenu-leaf-restore',
    date: '2026-09-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-hideinmenu-leaf-restore.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-hideinmenu-leaf-restore.description',
  },
{
    id: 'industry-ext-profile-reconcile',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.industry-ext-profile-reconcile.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.industry-ext-profile-reconcile.description',
  },
{
    id: 'kuaiplm-bom-section-profile',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-bom-section-profile.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-bom-section-profile.description',
  },
{
    id: 'ind-electronics-sample-profile',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.ind-electronics-sample-profile.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.ind-electronics-sample-profile.description',
  },
{
    id: 'kuaiplm-wave1-menu-names',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-wave1-menu-names.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-wave1-menu-names.description',
  },
{
    id: 'kuaiplm-wave1-menu',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-wave1-menu.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-wave1-menu.description',
  },
{
    id: 'layout-frame-inset-shadow',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.layout-frame-inset-shadow.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.layout-frame-inset-shadow.description',
  },
{
    id: 'unitabs-rail-border-1px',
    date: '2026-09-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.unitabs-rail-border-1px.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.unitabs-rail-border-1px.description',
  },
{
    id: 'sidebar-search-rail-1px',
    date: '2026-09-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sidebar-search-rail-1px.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sidebar-search-rail-1px.description',
  },
{
    id: 'kuaiplm-wave1-integration',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-wave1-integration.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-wave1-integration.description',
  },
{
    id: 'layout-frame-color-unify',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.layout-frame-color-unify.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.layout-frame-color-unify.description',
  },
{
    id: 'kuaiplm-mold-sample',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-mold-sample.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-mold-sample.description',
  },
{
    id: 'kuaiplm-project-proposal',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-project-proposal.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-project-proposal.description',
  },
{
    id: 'kuaiplm-bom-collab',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-bom-collab.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-bom-collab.description',
  },
{
    id: 'breadcrumb-hover-single-bg',
    date: '2026-09-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.breadcrumb-hover-single-bg.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.breadcrumb-hover-single-bg.description',
  },
{
    id: 'site-logo-dark-variant',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.site-logo-dark-variant.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.site-logo-dark-variant.description',
  },
{
    id: 'kuaiplm-material-review',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-material-review.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-material-review.description',
  },
{
    id: 'header-logo-adaptive-width',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.header-logo-adaptive-width.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.header-logo-adaptive-width.description',
  },
{
    id: 'site-settings-show-site-name',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.site-settings-show-site-name.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.site-settings-show-site-name.description',
  },
{
    id: 'kuaiplm-sample-process',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-sample-process.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-sample-process.description',
  },
{
    id: 'infra-menu-empty-permission-restore',
    date: '2026-09-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.infra-menu-empty-permission-restore.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.infra-menu-empty-permission-restore.description',
  },
{
    id: 'kuaioa-form-business-type',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaioa-form-business-type.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaioa-form-business-type.description',
  },
{
    id: 'kuaiplm-ecn-api-import',
    date: '2026-09-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-ecn-api-import.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-ecn-api-import.description',
  },
{
    id: 'uni-audit-kuaiplm-handlers',
    date: '2026-09-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-audit-kuaiplm-handlers.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-audit-kuaiplm-handlers.description',
  },
{
    id: 'kuaiplm-ecn-merge-change-desk',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-ecn-merge-change-desk.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-ecn-merge-change-desk.description',
  },
{
    id: 'kuaiplm-ecn-shell',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-ecn-shell.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-ecn-shell.description',
  },
{
    id: 'kuaiplm-trial-flow-execute',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-execute.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow-execute.description',
  },
{
    id: 'kuaiplm-product-firmware-upload',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-product-firmware-upload.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-product-firmware-upload.description',
  },
{
    id: 'kuaiplm-trial-flow',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-trial-flow.description',
  },
{
    id: 'sidebar-entry-leaf-menu-restore',
    date: '2026-09-05',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sidebar-entry-leaf-menu-restore.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sidebar-entry-leaf-menu-restore.description',
  },
{
    id: 'kuaiplm-product-firmware',
    date: '2026-09-05',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-product-firmware.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-product-firmware.description',
  },
{
    id: 'platform-infra-capability',
    date: '2026-09-05',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.platform-infra-capability.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.platform-infra-capability.description',
  },
{
    id: 'material-variant-master-ensure',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-variant-master-ensure.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-variant-master-ensure.description',
  },
{
    id: 'kuaiplm-knowledge-base-space-switch-loop',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-knowledge-base-space-switch-loop.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-knowledge-base-space-switch-loop.description',
  },
{
    id: 'demand-computation-analysis-null-code',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-computation-analysis-null-code.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-computation-analysis-null-code.description',
  },
{
    id: 'kuaiplm-knowledge-base-null-title',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-knowledge-base-null-title.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaiplm-knowledge-base-null-title.description',
  },
{
    id: 'structured-cost-format-currency-import',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.structured-cost-format-currency-import.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.structured-cost-format-currency-import.description',
  },
{
    id: 'sales-order-push-delivery-project',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-delivery-project.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-delivery-project.description',
  },
{
    id: 'payment-voucher-handle-confirm-undefined',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-voucher-handle-confirm-undefined.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-voucher-handle-confirm-undefined.description',
  },
{
    id: 'detail-drawer-popconfirm-record-undefined',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.detail-drawer-popconfirm-record-undefined.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.detail-drawer-popconfirm-record-undefined.description',
  },
{
    id: 'purchase-return-detail-record-undefined',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-detail-record-undefined.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-return-detail-record-undefined.description',
  },
{
    id: 'document-time-rewrite-api',
    date: '2026-09-04',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.document-time-rewrite-api.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.document-time-rewrite-api.description',
  },
{
    id: 'data-scope-all-persisted-for-external-roles',
    date: '2026-09-04',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.data-scope-all-persisted-for-external-roles.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.data-scope-all-persisted-for-external-roles.description',
  },
{
    id: 'material-call-lifecycle-pending-i18n',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-call-lifecycle-pending-i18n.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-call-lifecycle-pending-i18n.description',
  },
{
    id: 'bom-list-remainder-bom-name',
    date: '2026-09-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.bom-list-remainder-bom-name.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.bom-list-remainder-bom-name.description',
  },
{
    id: 'bom-more-menu-icons',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-more-menu-icons.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.bom-more-menu-icons.description',
  },
{
    id: 'bom-list-three-bucket-layout',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-list-three-bucket-layout.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.bom-list-three-bucket-layout.description',
  },
{
    id: 'approval-or-sign-node-completion',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-or-sign-node-completion.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.approval-or-sign-node-completion.description',
  },
{
    id: 'inbound-hub-type-label-undefined',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-hub-type-label-undefined.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inbound-hub-type-label-undefined.description',
  },
{
    id: 'sales-order-audit-permission-gate',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-audit-permission-gate.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-audit-permission-gate.description',
  },
{
    id: 'user-list-reset-password-handler',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.user-list-reset-password-handler.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.user-list-reset-password-handler.description',
  },
{
    id: 'dashboard-update-log-timeline-date-window',
    date: '2026-09-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.dashboard-update-log-timeline-date-window.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dashboard-update-log-timeline-date-window.description',
  },
{
    id: 'core-data-scope-all-fix',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.core-data-scope-all-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.core-data-scope-all-fix.description',
  },
{
    id: 'popconfirm-migration-hotfix',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.popconfirm-migration-hotfix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.popconfirm-migration-hotfix.description',
  },
{
    id: 'uni-report-remove-view-switcher',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.uni-report-remove-view-switcher.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.uni-report-remove-view-switcher.description',
  },
{
    id: 'pure-confirm-popconfirm',
    date: '2026-09-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.pure-confirm-popconfirm.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.pure-confirm-popconfirm.description',
  },
{
    id: 'delivery-dashboard-masonry-balance',
    date: '2026-09-03',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-dashboard-masonry-balance.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-dashboard-masonry-balance.description',
  },
{
    id: 'delivery-node-document-select',
    date: '2026-09-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-node-document-select.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-node-document-select.description',
  },
{
    id: 'module-center-panel-title-no-icon',
    date: '2026-09-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.module-center-panel-title-no-icon.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.module-center-panel-title-no-icon.description',
  },
{
    id: 'delivery-dashboard-kpi-four',
    date: '2026-09-03',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-dashboard-kpi-four.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-dashboard-kpi-four.description',
  },
{
    id: 'delivery-project-deepening-ab',
    date: '2026-09-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-deepening-ab.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-deepening-ab.description',
  },
{
    id: 'dashboard-broadcast-source-icon',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.dashboard-broadcast-source-icon.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dashboard-broadcast-source-icon.description',
  },
{
    id: 'demand-submit-asyncpg-race-fix',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-submit-asyncpg-race-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.demand-submit-asyncpg-race-fix.description',
  },
{
    id: 'dashboard-approval-todo-orphan-clear',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.dashboard-approval-todo-orphan-clear.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.dashboard-approval-todo-orphan-clear.description',
  },
{
    id: 'purchase-return-confirm-modal-fix',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-confirm-modal-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-confirm-modal-fix.description',
  },
{
    id: 'mrp-warehouse-scope-main-batch',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-warehouse-scope-main-batch.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-warehouse-scope-main-batch.description',
  },
{
    id: 'reporting-source-and-proxy-mode',
    date: '2026-09-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.reporting-source-and-proxy-mode.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.reporting-source-and-proxy-mode.description',
  },
{
    id: 'warehouse-hide-batch-serial-when-disabled',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hide-batch-serial-when-disabled.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-hide-batch-serial-when-disabled.description',
  },
{
    id: 'quality-inspection-list-notes-remainder',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-list-notes-remainder.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.quality-inspection-list-notes-remainder.description',
  },
{
    id: 'sales-delivery-approval-task-sync',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-delivery-approval-task-sync.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-delivery-approval-task-sync.description',
  },
{
    id: 'supplier-delivery-period-basis',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.supplier-delivery-period-basis.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.supplier-delivery-period-basis.description',
  },
{
    id: 'work-order-detail-op-code-name-line',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-detail-op-code-name-line.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-detail-op-code-name-line.description',
  },
{
    id: 'inspection-judgment-default-pass',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-judgment-default-pass.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inspection-judgment-default-pass.description',
  },
{
    id: 'mrp-push-confirm-after-row-select',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-push-confirm-after-row-select.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-push-confirm-after-row-select.description',
  },
{
    id: 'list-scope-segmented-reload-lag',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.list-scope-segmented-reload-lag.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.list-scope-segmented-reload-lag.description',
  },
{
    id: 'sales-order-list-scope-filter',
    date: '2026-09-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-list-scope-filter.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-list-scope-filter.description',
  },
{
    id: 'quotation-list-scope-mine',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-list-scope-mine.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.quotation-list-scope-mine.description',
  },
{
    id: 'purchase-return-audit-setting',
    date: '2026-09-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-return-audit-setting.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-return-audit-setting.description',
  },
{
    id: 'material-inspection-plan-echo',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-inspection-plan-echo.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-inspection-plan-echo.description',
  },
{
    id: 'po-pull-receipt-select-warehouse',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.po-pull-receipt-select-warehouse.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.po-pull-receipt-select-warehouse.description',
  },
{
    id: 'partner-select-autofill-contact',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-select-autofill-contact.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.partner-select-autofill-contact.description',
  },
{
    id: 'tenant-switch-clear-tabs-cache',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-switch-clear-tabs-cache.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tenant-switch-clear-tabs-cache.description',
  },
{
    id: 'demand-computation-permission-resource-prefix',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-computation-permission-resource-prefix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.demand-computation-permission-resource-prefix.description',
  },
{
    id: 'demand-submit-approval-asyncpg-fix',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-submit-approval-asyncpg-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.demand-submit-approval-asyncpg-fix.description',
  },
{
    id: 'warehouse-inbound-form-import-fix',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-inbound-form-import-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-inbound-form-import-fix.description',
  },
{
    id: 'document-push-progress-numeric-restore',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-progress-numeric-restore.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.document-push-progress-numeric-restore.description',
  },
{
    id: 'work-order-without-bom-when-no-material',
    date: '2026-09-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-without-bom-when-no-material.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-without-bom-when-no-material.description',
  },
{
    id: 'warehouse-inbound-confirm-receiver-select',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-inbound-confirm-receiver-select.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-inbound-confirm-receiver-select.description',
  },
{
    id: 'config-center-material-shortage-block-level',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.config-center-material-shortage-block-level.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.config-center-material-shortage-block-level.description',
  },
{
    id: 'inventory-alert-rule-material-multi-filter',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-alert-rule-material-multi-filter.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inventory-alert-rule-material-multi-filter.description',
  },
{
    id: 'custom-menu-layout-sidebar-persist',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-menu-layout-sidebar-persist.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-menu-layout-sidebar-persist.description',
  },
{
    id: 'eight-d-d8-verification-result-save',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-d8-verification-result-save.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.eight-d-d8-verification-result-save.description',
  },
{
    id: 'material-form-custom-field-save',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-form-custom-field-save.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-form-custom-field-save.description',
  },
{
    id: 'material-form-unit-master-data-select',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-form-unit-master-data-select.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-form-unit-master-data-select.description',
  },
{
    id: 'hub-custom-field-column-dedupe',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.hub-custom-field-column-dedupe.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.hub-custom-field-column-dedupe.description',
  },
{
    id: 'warehouse-in-out-operator-column-no-time',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-in-out-operator-column-no-time.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-in-out-operator-column-no-time.description',
  },
{
    id: 'unitable-column-preference-bump-migration',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.unitable-column-preference-bump-migration.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.unitable-column-preference-bump-migration.description',
  },
{
    id: 'material-management-restore-group-after-edit',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-management-restore-group-after-edit.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-management-restore-group-after-edit.description',
  },
{
    id: 'mrp-work-order-source-planned-dates',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-work-order-source-planned-dates.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mrp-work-order-source-planned-dates.description',
  },
{
    id: 'material-batch-expiry-history-backfill',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-batch-expiry-history-backfill.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-batch-expiry-history-backfill.description',
  },
{
    id: 'material-batch-expiry-after-production-inbound',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-batch-expiry-after-production-inbound.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-batch-expiry-after-production-inbound.description',
  },
{
    id: 'batch-production-picking-ux',
    date: '2026-09-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.batch-production-picking-ux.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.batch-production-picking-ux.description',
  },
{
    id: 'document-push-progress-complete-no-numeric',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-push-progress-complete-no-numeric.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-push-progress-complete-no-numeric.description',
  },
{
    id: 'menu-badge-data-scope',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.menu-badge-data-scope.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.menu-badge-data-scope.description',
  },
{
    id: 'receivable-negative-invoiced-amount',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.receivable-negative-invoiced-amount.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receivable-negative-invoiced-amount.description',
  },
{
    id: 'gl-voucher-list-account-columns',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.gl-voucher-list-account-columns.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.gl-voucher-list-account-columns.description',
  },
{
    id: 'sales-contract-alert-feed-key',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-contract-alert-feed-key.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-contract-alert-feed-key.description',
  },
{
    id: 'remove-unused-link-preload',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.remove-unused-link-preload.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.remove-unused-link-preload.description',
  },
{
    id: 'sales-order-detail-descriptions-span',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-detail-descriptions-span.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-detail-descriptions-span.description',
  },
{
    id: 'antd6-api-migration',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.antd6-api-migration.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.antd6-api-migration.description',
  },
{
    id: 'float-button-opt-in-display',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.float-button-opt-in-display.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.float-button-opt-in-display.description',
  },
{
    id: 'platform-branding-clear-button',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.platform-branding-clear-button.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.platform-branding-clear-button.description',
  },
{
    id: 'kuaizhizao-orm-models-complete',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-orm-models-complete.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-orm-models-complete.description',
  },
{
    id: 'tortoise-bootstrap-two-phase',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tortoise-bootstrap-two-phase.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.tortoise-bootstrap-two-phase.description',
  },
{
    id: 'prod-memory-dynamic-trim',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.prod-memory-dynamic-trim.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.prod-memory-dynamic-trim.description',
  },
{
    id: 'outbound-pull-delivery-note-from-sales-delivery',
    date: '2026-09-02',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.outbound-pull-delivery-note-from-sales-delivery.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outbound-pull-delivery-note-from-sales-delivery.description',
  },
{
    id: 'warehouse-pull-invalid-only-fields',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-pull-invalid-only-fields.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-pull-invalid-only-fields.description',
  },
{
    id: 'sales-order-tax-exclusive-decimal-amount',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-tax-exclusive-decimal-amount.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-tax-exclusive-decimal-amount.description',
  },
{
    id: 'stocktaking-bulk-save-entries',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.stocktaking-bulk-save-entries.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.stocktaking-bulk-save-entries.description',
  },
{
    id: 'stocktaking-start-button-permission',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.stocktaking-start-button-permission.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.stocktaking-start-button-permission.description',
  },
{
    id: 'demand-computation-permission-align',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-computation-permission-align.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-computation-permission-align.description',
  },
{
    id: 'file-manager-toolbar-layout',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.file-manager-toolbar-layout.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.file-manager-toolbar-layout.description',
  },
{
    id: 'department-link-preset-managers-405-fix',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.department-link-preset-managers-405-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.department-link-preset-managers-405-fix.description',
  },
{
    id: 'approval-department-manager-setup',
    date: '2026-09-02',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.approval-department-manager-setup.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.approval-department-manager-setup.description',
  },
{
    id: 'approval-multi-approver-fix',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.approval-multi-approver-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.approval-multi-approver-fix.description',
  },
{
    id: 'kuaizhizao-doc-form-reference-display',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-doc-form-reference-display.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kuaizhizao-doc-form-reference-display.description',
  },
{
    id: 'sales-order-form-reference-display',
    date: '2026-09-02',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-form-reference-display.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-form-reference-display.description',
  },
{
    id: 'print-pdf-sigtrap-as-limit',
    date: '2026-09-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-pdf-sigtrap-as-limit.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.print-pdf-sigtrap-as-limit.description',
  },
{
    id: 'print-pdf-chromium-error-hint',
    date: '2026-09-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.print-pdf-chromium-error-hint.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.print-pdf-chromium-error-hint.description',
  },
{
    id: 'deploy-low-spec-mode-menu',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.deploy-low-spec-mode-menu.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.deploy-low-spec-mode-menu.description',
  },
{
    id: 'eight-d-unlock-edit-relock',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-unlock-edit-relock.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-unlock-edit-relock.description',
  },
{
    id: 'eight-d-save-current-stage-only',
    date: '2026-09-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-save-current-stage-only.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-save-current-stage-only.description',
  },
{
    id: 'eight-d-stage-html-blank-fix',
    date: '2026-09-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-stage-html-blank-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-stage-html-blank-fix.description',
  },
{
    id: 'eight-d-stage-unlock-history',
    date: '2026-09-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-stage-unlock-history.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-stage-unlock-history.description',
  },
{
    id: 'eight-d-stage-outline',
    date: '2026-09-01',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-stage-outline.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-stage-outline.description',
  },
{
    id: 'delivery-workbench-progress-detail',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-progress-detail.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-progress-detail.description',
  },
{
    id: 'project-workbench-overview-label',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.project-workbench-overview-label.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.project-workbench-overview-label.description',
  },
{
    id: 'eight-d-workbench-overview',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-workbench-overview.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-workbench-overview.description',
  },
{
    id: 'eight-d-list-edit-header',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-list-edit-header.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-list-edit-header.description',
  },
{
    id: 'workbench-row-action-label',
    date: '2026-09-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.workbench-row-action-label.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.workbench-row-action-label.description',
  },
{
    id: 'eight-d-workbench-header',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-workbench-header.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-workbench-header.description',
  },
{
    id: 'project-workbench-shell-radius',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.project-workbench-shell-radius.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.project-workbench-shell-radius.description',
  },
{
    id: 'project-workbench-toolbar',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.project-workbench-toolbar.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.project-workbench-toolbar.description',
  },
{
    id: 'eight-d-stage-stepper',
    date: '2026-09-01',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-stage-stepper.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-stage-stepper.description',
  },
{
    id: 'eight-d-history-transition',
    date: '2026-09-01',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-history-transition.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-history-transition.description',
  },
{
    id: 'eight-d-workbench-print',
    date: '2026-08-31',
    type: 'major',
    titleKey: 'pages.dashboard.updateLog.entries.eight-d-workbench-print.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.eight-d-workbench-print.description',
  },
{
    id: 'delivery-workbench-align-rd',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-align-rd.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-align-rd.description',
  },
{
    id: 'delivery-workbench-no-full-chain',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-workbench-no-full-chain.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-workbench-no-full-chain.description',
  },
{
    id: 'project-workbench-split-layout',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.project-workbench-split-layout.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.project-workbench-split-layout.description',
  },
{
    id: 'rd-project-withdraw-not-executed',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.rd-project-withdraw-not-executed.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.rd-project-withdraw-not-executed.description',
  },
{
    id: 'delivery-rd-project-workbench',
    date: '2026-08-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-rd-project-workbench.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-rd-project-workbench.description',
  },
{
    id: 'kuaiplm-rd-projects-hide-material-col',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-projects-hide-material-col.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-projects-hide-material-col.description',
  },
{
    id: 'kuaiplm-rd-projects-align-delivery',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-projects-align-delivery.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-rd-projects-align-delivery.description',
  },
{
    id: 'delivery-schedules-menu-rename',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-schedules-menu-rename.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-schedules-menu-rename.description',
  },
{
    id: 'delivery-projects-column-order-v10',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-projects-column-order-v10.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-projects-column-order-v10.description',
  },
{
    id: 'delivery-merge-follow-up-into-projects',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-merge-follow-up-into-projects.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-merge-follow-up-into-projects.description',
  },
{
    id: 'delivery-follow-up-node-progress-text',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-follow-up-node-progress-text.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-follow-up-node-progress-text.description',
  },
{
    id: 'delivery-list-audit-columns',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-list-audit-columns.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-list-audit-columns.description',
  },
{
    id: 'delivery-issue-badge-colors',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-issue-badge-colors.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-issue-badge-colors.description',
  },
{
    id: 'delivery-issue-title-remainder-flex',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-issue-title-remainder-flex.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-issue-title-remainder-flex.description',
  },
{
    id: 'delivery-status-tag-render-fix',
    date: '2026-08-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-status-tag-render-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-status-tag-render-fix.description',
  },
{
    id: 'delivery-rd-project-tasks-members-v1',
    date: '2026-08-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-rd-project-tasks-members-v1.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-rd-project-tasks-members-v1.description',
  },
{
    id: 'delivery-issue-list-layout-v1',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-issue-list-layout-v1.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-issue-list-layout-v1.description',
  },
{
    id: 'delivery-progress-column-unify',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-progress-column-unify.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-progress-column-unify.description',
  },
{
    id: 'delivery-list-batch-selection',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-list-batch-selection.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-list-batch-selection.description',
  },
{
    id: 'delivery-dashboard-gantt',
    date: '2026-08-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-dashboard-gantt.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-dashboard-gantt.description',
  },
{
    id: 'delivery-follow-up-node-progress-flex',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-follow-up-node-progress-flex.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-follow-up-node-progress-flex.description',
  },
{
    id: 'delivery-project-list-layout-v1',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-list-layout-v1.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-list-layout-v1.description',
  },
{
    id: 'delivery-project-backend-p1',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-backend-p1.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-backend-p1.description',
  },
{
    id: 'delivery-project-deferred-scope',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-deferred-scope.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-deferred-scope.description',
  },
{
    id: 'delivery-project-features-complete',
    date: '2026-08-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-features-complete.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-features-complete.description',
  },
{
    id: 'delivery-project-install-boundary',
    date: '2026-08-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-install-boundary.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-install-boundary.description',
  },
{
    id: 'delivery-project-documents-complete',
    date: '2026-08-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-documents-complete.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-documents-complete.description',
  },
{
    id: 'delivery-project-form-modal-grid',
    date: '2026-08-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.delivery-project-form-modal-grid.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.delivery-project-form-modal-grid.description',
  },
{
    id: 'two-column-layout-custom-pages-resizable',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.two-column-layout-custom-pages-resizable.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.two-column-layout-custom-pages-resizable.description',
  },
{
    id: 'two-column-layout-resizable-default',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.two-column-layout-resizable-default.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.two-column-layout-resizable-default.description',
  },
{
    id: 'kuaiplm-gate-templates-single-shell',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaiplm-gate-templates-single-shell.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaiplm-gate-templates-single-shell.description',
  },
{
    id: 'kuaizhizao-delivery-process-template-stage-ui',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-process-template-stage-ui.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-process-template-stage-ui.description',
  },
{
    id: 'kuaizhizao-delivery-project-deepening',
    date: '2026-08-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-project-deepening.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-project-deepening.description',
  },
{
    id: 'kuaizhizao-delivery-process-template-layout',
    date: '2026-08-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-process-template-layout.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-process-template-layout.description',
  },
{
    id: 'kuaizhizao-delivery-dashboard-layout',
    date: '2026-08-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-dashboard-layout.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-dashboard-layout.description',
  },
{
    id: 'kuaizhizao-delivery-project-page-contract',
    date: '2026-08-31',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-project-page-contract.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-project-page-contract.description',
  },
{
    id: 'app-sort-order-2xx-3xx-repair',
    date: '2026-08-31',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.app-sort-order-2xx-3xx-repair.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.app-sort-order-2xx-3xx-repair.description',
  },
{
    id: 'kuaizhizao-delivery-project-menu',
    date: '2026-08-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-project-menu.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.kuaizhizao-delivery-project-menu.description',
  },
{
    id: 'sync-mapping-add-more-fields',
    date: '2026-08-31',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sync-mapping-add-more-fields.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-mapping-add-more-fields.description',
  },
{
    id: 'start-menu-license-meta-tenant-admin-only',
    date: '2026-08-31',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.start-menu-license-meta-tenant-admin-only.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.start-menu-license-meta-tenant-admin-only.description',
  },
{
    id: 'sync-freshness-hover-only',
    date: '2026-08-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-freshness-hover-only.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-freshness-hover-only.description',
  },
{
    id: 'infra-official-api-library-toolbar-host',
    date: '2026-08-30',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.infra-official-api-library-toolbar-host.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.infra-official-api-library-toolbar-host.description',
  },
{
    id: 'infra-official-api-library-status-segmented',
    date: '2026-08-30',
    type: 'improvement',
    titleKey:
      'pages.dashboard.updateLog.entries.infra-official-api-library-status-segmented.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.infra-official-api-library-status-segmented.description',
  },
{
    id: 'infra-official-api-library-host-ui',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.infra-official-api-library-host-ui.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.infra-official-api-library-host-ui.description',
  },
{
    id: 'infra-official-api-library-admin',
    date: '2026-08-30',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.infra-official-api-library-admin.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.infra-official-api-library-admin.description',
  },
{
    id: 'sync-sales-order-write-batch-speed',
    date: '2026-08-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-sales-order-write-batch-speed.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-sales-order-write-batch-speed.description',
  },
{
    id: 'sync-doc-prereq-stop-force-full',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-doc-prereq-stop-force-full.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-doc-prereq-stop-force-full.description',
  },
{
    id: 'sync-sales-order-total-quantity-none-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-sales-order-total-quantity-none-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-sales-order-total-quantity-none-fix.description',
  },
{
    id: 'sync-material-group-empty-pull-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-material-group-empty-pull-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-material-group-empty-pull-fix.description',
  },
{
    id: 'sync-material-bulk-write',
    date: '2026-08-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-material-bulk-write.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-material-bulk-write.description',
  },
{
    id: 'sync-material-prereq-full-not-incremental',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-material-prereq-full-not-incremental.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-material-prereq-full-not-incremental.description',
  },
{
    id: 'sync-material-group-prereq-before-material',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-material-group-prereq-before-material.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-material-group-prereq-before-material.description',
  },
{
    id: 'sync-active-only-switch',
    date: '2026-08-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-active-only-switch.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sync-active-only-switch.description',
  },
{
    id: 'sync-customer-skip-invalid-kingdee',
    date: '2026-08-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-customer-skip-invalid-kingdee.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-customer-skip-invalid-kingdee.description',
  },
{
    id: 'sync-progress-gzip-buffer-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-progress-gzip-buffer-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-progress-gzip-buffer-fix.description',
  },
{
    id: 'sync-live-progress-transaction-display',
    date: '2026-08-30',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sync-live-progress-transaction-display.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-live-progress-transaction-display.description',
  },
{
    id: 'sync-kingdee-paginate-and-progress-stats',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-kingdee-paginate-and-progress-stats.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-kingdee-paginate-and-progress-stats.description',
  },
{
    id: 'sync-prerequisite-incremental-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-prerequisite-incremental-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-prerequisite-incremental-fix.description',
  },
{
    id: 'sync-freshness-tooltip-overflow-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sync-freshness-tooltip-overflow-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sync-freshness-tooltip-overflow-fix.description',
  },
{
    id: 'tabs-persistence-logout-session-cache-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tabs-persistence-logout-session-cache-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tabs-persistence-logout-session-cache-fix.description',
  },
{
    id: 'quality-exception-status-sync-on-nc-close-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-exception-status-sync-on-nc-close-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-exception-status-sync-on-nc-close-fix.description',
  },
{
    id: 'inventory-report-perf-pagination-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-report-perf-pagination-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-report-perf-pagination-fix.description',
  },
{
    id: 'custom-field-date-utc-off-by-one-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-field-date-utc-off-by-one-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-date-utc-off-by-one-fix.description',
  },
{
    id: 'custom-field-edit-after-unaudit-fix',
    date: '2026-08-30',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.custom-field-edit-after-unaudit-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.custom-field-edit-after-unaudit-fix.description',
  },
{
    id: 'external-erp-sync-platform',
    date: '2026-08-30',
    type: 'major',
    titleKey: 'pages.dashboard.updateLog.entries.external-erp-sync-platform.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.external-erp-sync-platform.description',
  },
{
    id: 'sales-invoice-red-letter-receivable',
    date: '2026-08-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-invoice-red-letter-receivable.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-invoice-red-letter-receivable.description',
  },
{
    id: 'doc-reconcil-chain-nested-index-fix',
    date: '2026-08-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.doc-reconcil-chain-nested-index-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.doc-reconcil-chain-nested-index-fix.description',
  },
{
    id: 'partner-statement-refund-under-ar',
    date: '2026-08-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-refund-under-ar.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-refund-under-ar.description',
  },
{
    id: 'finance-multi-source-refund',
    date: '2026-08-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.finance-multi-source-refund.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.finance-multi-source-refund.description',
  },
{
    id: 'nc-disposition-closed-loop',
    date: '2026-08-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.nc-disposition-closed-loop.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.nc-disposition-closed-loop.description',
  },
{
    id: 'detail-drawer-attachment-center-tab',
    date: '2026-08-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.detail-drawer-attachment-center-tab.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.detail-drawer-attachment-center-tab.description',
  },
{
    id: 'work-order-show-customer-name-param',
    date: '2026-08-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-show-customer-name-param.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-show-customer-name-param.description',
  },
{
    id: 'wo-next-operation-in-app-notify',
    date: '2026-08-29',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.wo-next-operation-in-app-notify.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.wo-next-operation-in-app-notify.description',
  },
{
    id: 'sales-order-lifecycle-audited-shows-dash-fix',
    date: '2026-08-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-lifecycle-audited-shows-dash-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-lifecycle-audited-shows-dash-fix.description',
  },
{
    id: 'margin-report-cost-from-purchase-and-bom-fix',
    date: '2026-08-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.margin-report-cost-from-purchase-and-bom-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.margin-report-cost-from-purchase-and-bom-fix.description',
  },
{
    id: 'purchase-overdue-warning-customer-feedback-fix',
    date: '2026-08-29',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-overdue-warning-customer-feedback-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-overdue-warning-customer-feedback-fix.description',
  },
{
    id: 'sales-contract-print-rmb-uppercase',
    date: '2026-08-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-contract-print-rmb-uppercase.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-contract-print-rmb-uppercase.description',
  },
{
    id: 'confidential-files-terminology',
    date: '2026-08-28',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.confidential-files-terminology.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.confidential-files-terminology.description',
  },
{
    id: 'private-files-vault-and-company-seal',
    date: '2026-08-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.private-files-vault-and-company-seal.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.private-files-vault-and-company-seal.description',
  },
{
    id: 'sales-order-framework-contract-merge',
    date: '2026-08-28',
    type: 'major',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-framework-contract-merge.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-framework-contract-merge.description',
  },
{
    id: 'warehouse-allow-negative-inventory',
    date: '2026-08-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-allow-negative-inventory.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-allow-negative-inventory.description',
  },
{
    id: 'mrp-dual-source-primary-and-net-cover',
    date: '2026-08-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-dual-source-primary-and-net-cover.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-dual-source-primary-and-net-cover.description',
  },
{
    id: 'mrp-process-route-resolve-priority',
    date: '2026-08-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-process-route-resolve-priority.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-process-route-resolve-priority.description',
  },
{
    id: 'sales-contract-amount-framework',
    date: '2026-08-28',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-contract-amount-framework.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-contract-amount-framework.description',
  },
{
    id: 'bom-create-version-unique-guard',
    date: '2026-08-28',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-create-version-unique-guard.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.bom-create-version-unique-guard.description',
  },
{
    id: 'inspection-plan-copy-create',
    date: '2026-08-27',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-plan-copy-create.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inspection-plan-copy-create.description',
  },
{
    id: 'fqc-linked-sales-order-detail-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fqc-linked-sales-order-detail-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fqc-linked-sales-order-detail-fix.description',
  },
{
    id: 'fqc-detail-customer-name-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.fqc-detail-customer-name-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.fqc-detail-customer-name-fix.description',
  },
{
    id: 'production-picking-decimal-overpick-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-picking-decimal-overpick-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-picking-decimal-overpick-fix.description',
  },
{
    id: 'purchase-arrival-warning-and-change-display-fixes',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-arrival-warning-and-change-display-fixes.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-arrival-warning-and-change-display-fixes.description',
  },
{
    id: 'inbound-detail-report-material-fields-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-detail-report-material-fields-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-detail-report-material-fields-fix.description',
  },
{
    id: 'batch-inventory-query-batch-no-display-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.batch-inventory-query-batch-no-display-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.batch-inventory-query-batch-no-display-fix.description',
  },
{
    id: 'fqc-push-inbound-receipt',
    date: '2026-08-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.fqc-push-inbound-receipt.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.fqc-push-inbound-receipt.description',
  },
{
    id: 'last-operation-auto-inbound-fqc-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.last-operation-auto-inbound-fqc-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.last-operation-auto-inbound-fqc-fix.description',
  },
{
    id: 'numeric-price-amount-precision-config-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.numeric-price-amount-precision-config-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.numeric-price-amount-precision-config-fix.description',
  },
{
    id: 'numeric-quantity-precision-config-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.numeric-quantity-precision-config-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.numeric-quantity-precision-config-fix.description',
  },
{
    id: 'material-call-push-production-picking-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-call-push-production-picking-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.material-call-push-production-picking-fix.description',
  },
{
    id: 'outsource-work-order-received-qualified-only-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey:
      'pages.dashboard.updateLog.entries.outsource-work-order-received-qualified-only-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.outsource-work-order-received-qualified-only-fix.description',
  },
{
    id: 'inbound-outsource-receipt-detail-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-outsource-receipt-detail-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-outsource-receipt-detail-fix.description',
  },
{
    id: 'work-order-kitting-related-doc-no-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-kitting-related-doc-no-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-kitting-related-doc-no-fix.description',
  },
{
    id: 'inbound-outsource-receipt-amount-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-outsource-receipt-amount-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inbound-outsource-receipt-amount-fix.description',
  },
{
    id: 'purchase-order-print-fields-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-print-fields-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-print-fields-fix.description',
  },
{
    id: 'purchase-requisition-print',
    date: '2026-08-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-print.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-requisition-print.description',
  },
{
    id: 'purchase-requisition-save-submit-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-requisition-save-submit-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-requisition-save-submit-fix.description',
  },
{
    id: 'product-sales-ranking-report-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.product-sales-ranking-report-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.product-sales-ranking-report-fix.description',
  },
{
    id: 'sales-contract-print-chinese-labels',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-contract-print-chinese-labels.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-contract-print-chinese-labels.description',
  },
{
    id: 'sales-contract-salesman-select',
    date: '2026-08-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.sales-contract-salesman-select.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-contract-salesman-select.description',
  },
{
    id: 'quotation-export-localized-columns',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-export-localized-columns.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-export-localized-columns.description',
  },
{
    id: 'sales-dashboard-follow-up-kpi-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-dashboard-follow-up-kpi-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-dashboard-follow-up-kpi-fix.description',
  },
{
    id: 'demand-computation-decimal-precision-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.demand-computation-decimal-precision-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.demand-computation-decimal-precision-fix.description',
  },
{
    id: 'purchase-order-change-arrival-warning-fixes',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-change-arrival-warning-fixes.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-change-arrival-warning-fixes.description',
  },
{
    id: 'incoming-inspection-posted-receipt-recheck',
    date: '2026-08-26',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.incoming-inspection-posted-receipt-recheck.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.incoming-inspection-posted-receipt-recheck.description',
  },
{
    id: 'mrp-readiness-source-validation-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-readiness-source-validation-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mrp-readiness-source-validation-fix.description',
  },
{
    id: 'quotation-toolbar-push-capabilities-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quotation-toolbar-push-capabilities-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quotation-toolbar-push-capabilities-fix.description',
  },
{
    id: 'work-order-draft-route-change-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-draft-route-change-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-draft-route-change-fix.description',
  },
{
    id: 'product-process-route-improvements',
    date: '2026-08-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.product-process-route-improvements.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.product-process-route-improvements.description',
  },
{
    id: 'work-order-readiness-rework-ui-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-readiness-rework-ui-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-readiness-rework-ui-fix.description',
  },
{
    id: 'purchase-arrival-delay-change-flow-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-arrival-delay-change-flow-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-arrival-delay-change-flow-fix.description',
  },
{
    id: 'report-advanced-search-period-filter-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.report-advanced-search-period-filter-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.report-advanced-search-period-filter-fix.description',
  },
{
    id: 'payment-refund-prepayment-reverse-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.payment-refund-prepayment-reverse-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.payment-refund-prepayment-reverse-fix.description',
  },
{
    id: 'receivable-receipt-button-draft-occupy-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.receivable-receipt-button-draft-occupy-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receivable-receipt-button-draft-occupy-fix.description',
  },
{
    id: 'partner-statement-generate-detail-crash-fix',
    date: '2026-08-26',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-generate-detail-crash-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-generate-detail-crash-fix.description',
  },
{
    id: 'finance-ar-ap-refund-execution-status',
    date: '2026-08-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-ar-ap-refund-execution-status.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-ar-ap-refund-execution-status.description',
  },
{
    id: 'finance-voucher-posting-unify',
    date: '2026-08-26',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-voucher-posting-unify.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-voucher-posting-unify.description',
  },
{
    id: 'partner-statement-preview-hierarchy-import-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-preview-hierarchy-import-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-preview-hierarchy-import-fix.description',
  },
{
    id: 'prepayment-balance-from-ar-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.prepayment-balance-from-ar-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.prepayment-balance-from-ar-fix.description',
  },
{
    id: 'finance-refund-partner-statement-links',
    date: '2026-08-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-refund-partner-statement-links.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-refund-partner-statement-links.description',
  },
{
    id: 'finance-ar-ap-invoice-status-detail-unify',
    date: '2026-08-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-ar-ap-invoice-status-detail-unify.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-ar-ap-invoice-status-detail-unify.description',
  },
{
    id: 'finance-voucher-refund-mirror',
    date: '2026-08-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.finance-voucher-refund-mirror.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-voucher-refund-mirror.description',
  },
{
    id: 'finance-note-bill-types-expand',
    date: '2026-08-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.finance-note-bill-types-expand.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.finance-note-bill-types-expand.description',
  },
{
    id: 'receipt-payment-method-note-unify',
    date: '2026-08-25',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.receipt-payment-method-note-unify.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-payment-method-note-unify.description',
  },
{
    id: 'sales-order-push-computation-demand-code-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-push-computation-demand-code-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-push-computation-demand-code-fix.description',
  },
{
    id: 'receipt-payment-amount-decimal-input-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.receipt-payment-amount-decimal-input-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.receipt-payment-amount-decimal-input-fix.description',
  },
{
    id: 'other-outbound-line-current-stock',
    date: '2026-08-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.other-outbound-line-current-stock.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.other-outbound-line-current-stock.description',
  },
{
    id: 'purchase-arrival-impact-assembly-from-sales-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-arrival-impact-assembly-from-sales-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-arrival-impact-assembly-from-sales-fix.description',
  },
{
    id: 'purchase-cost-order-trial-material-fields-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-cost-order-trial-material-fields-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-cost-order-trial-material-fields-fix.description',
  },
{
    id: 'sales-order-reminder-user-list-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-reminder-user-list-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sales-order-reminder-user-list-fix.description',
  },
{
    id: 'tenant-switch-connection-storm-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.tenant-switch-connection-storm-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.tenant-switch-connection-storm-fix.description',
  },
{
    id: 'purchase-order-progress-arrival-warning-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-progress-arrival-warning-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-progress-arrival-warning-fix.description',
  },
{
    id: 'purchase-center-overdue-receipt-feed-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-center-overdue-receipt-feed-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-center-overdue-receipt-feed-fix.description',
  },
{
    id: 'advanced-search-column-filters-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.advanced-search-column-filters-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.advanced-search-column-filters-fix.description',
  },
{
    id: 'document-detail-attachments-display-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-detail-attachments-display-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-detail-attachments-display-fix.description',
  },
{
    id: 'rework-report-unqualified-writeback-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.rework-report-unqualified-writeback-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.rework-report-unqualified-writeback-fix.description',
  },
{
    id: 'inventory-ledger-movement-snapshot-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inventory-ledger-movement-snapshot-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.inventory-ledger-movement-snapshot-fix.description',
  },
{
    id: 'kitting-outsource-related-doc-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.kitting-outsource-related-doc-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.kitting-outsource-related-doc-fix.description',
  },
{
    id: 'production-doc-data-scope-self-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-doc-data-scope-self-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-doc-data-scope-self-fix.description',
  },
{
    id: 'spoke-wheel-concentricity-api-fix',
    date: '2026-08-25',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.spoke-wheel-concentricity-api-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.spoke-wheel-concentricity-api-fix.description',
  },
{
    id: 'industry-pack-platform',
    date: '2026-08-25',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.industry-pack-platform.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.industry-pack-platform.description',
  },
{
    id: 'mrp-execute-core-exceptions-import-fix',
    date: '2026-08-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-execute-core-exceptions-import-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.mrp-execute-core-exceptions-import-fix.description',
  },
{
    id: 'purchase-price-trend-history-load-fix',
    date: '2026-08-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-price-trend-history-load-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-price-trend-history-load-fix.description',
  },
{
    id: 'production-return-hub-quantity-fix',
    date: '2026-08-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.production-return-hub-quantity-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.production-return-hub-quantity-fix.description',
  },
{
    id: 'sop-create-attachments-payload-fix',
    date: '2026-08-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.sop-create-attachments-payload-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.sop-create-attachments-payload-fix.description',
  },
{
    id: 'invoice-pull-tax-inclusive-rounding-fix',
    date: '2026-08-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.invoice-pull-tax-inclusive-rounding-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.invoice-pull-tax-inclusive-rounding-fix.description',
  },
{
    id: 'invoice-pull-amount-field-grid-fix',
    date: '2026-08-24',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.invoice-pull-amount-field-grid-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.invoice-pull-amount-field-grid-fix.description',
  },
{
    id: 'merge-settlement-code-batch-fix',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.merge-settlement-code-batch-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.merge-settlement-code-batch-fix.description',
  },
{
    id: 'merge-voucher-bank-summary-fix',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.merge-voucher-bank-summary-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.merge-voucher-bank-summary-fix.description',
  },
{
    id: 'merge-invoice-source-allocation-fix',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.merge-invoice-source-allocation-fix.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.merge-invoice-source-allocation-fix.description',
  },
{
    id: 'partner-statement-preview-line-selection',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-preview-line-selection.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-preview-line-selection.description',
  },
{
    id: 'partner-statement-partial-reconciliation',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.partner-statement-partial-reconciliation.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.partner-statement-partial-reconciliation.description',
  },
{
    id: 'document-reconciliation-gap-hierarchy',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-reconciliation-gap-hierarchy.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.document-reconciliation-gap-hierarchy.description',
  },
{
    id: 'warehouse-doc-edit-withdraw-unify',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-doc-edit-withdraw-unify.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.warehouse-doc-edit-withdraw-unify.description',
  },
{
    id: 'quality-traceability-ui-polish',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.quality-traceability-ui-polish.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.quality-traceability-ui-polish.description',
  },
{
    id: 'work-order-reporting-producer-card-sync',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-reporting-producer-card-sync.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-reporting-producer-card-sync.description',
  },
{
    id: 'quality-inspection-inspector-sync',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.quality-inspection-inspector-sync.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.quality-inspection-inspector-sync.description',
  },
{
    id: 'purchase-order-header-delivery-sync',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-header-delivery-sync.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-header-delivery-sync.description',
  },
{
    id: 'purchase-order-delivery-date-from-requisition',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-order-delivery-date-from-requisition.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.purchase-order-delivery-date-from-requisition.description',
  },
{
    id: 'purchase-price-auto-fill',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-price-auto-fill.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-price-auto-fill.description',
  },
{
    id: 'rich-page-help-views',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.rich-page-help-views.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.rich-page-help-views.description',
  },
{
    id: 'locale-pack-gap-sync',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.locale-pack-gap-sync.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.locale-pack-gap-sync.description',
  },
{
    id: 'notification-high-value-scenes',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.notification-high-value-scenes.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.notification-high-value-scenes.description',
  },
{
    id: 'read-path-performance-batch-two',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.read-path-performance-batch-two.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.read-path-performance-batch-two.description',
  },
{
    id: 'work-order-list-query-performance',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-list-query-performance.title',
    descriptionKey:
      'pages.dashboard.updateLog.entries.work-order-list-query-performance.description',
  },
{
    id: 'material-market-price-carry-forward-trend',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-market-price-carry-forward-trend.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-market-price-carry-forward-trend.description',
  },
{
    id: 'material-batch-picker-group-descendants',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-batch-picker-group-descendants.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-batch-picker-group-descendants.description',
  },
{
    id: 'bom-list-all-view-first-load',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-list-all-view-first-load.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.bom-list-all-view-first-load.description',
  },
{
    id: 'numeric-precision-decimal-places-4',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.numeric-precision-decimal-places-4.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.numeric-precision-decimal-places-4.description',
  },
{
    id: 'outsource-readiness-kitting-fix',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.outsource-readiness-kitting-fix.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.outsource-readiness-kitting-fix.description',
  },
{
    id: 'material-form-group-required-asterisk',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.material-form-group-required-asterisk.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-form-group-required-asterisk.description',
  },
{
    id: 'material-group-tree-resizable',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.material-group-tree-resizable.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.material-group-tree-resizable.description',
  },
{
    id: 'bom-list-export-detail',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.bom-list-export-detail.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.bom-list-export-detail.description',
  },
{
    id: 'inbound-hub-other-inbound-detail-qty',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inbound-hub-other-inbound-detail-qty.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inbound-hub-other-inbound-detail-qty.description',
  },
{
    id: 'last-operation-inbound-fqc-hints',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.last-operation-inbound-fqc-hints.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.last-operation-inbound-fqc-hints.description',
  },
{
    id: 'document-form-page-bold-labels',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.document-form-page-bold-labels.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.document-form-page-bold-labels.description',
  },
{
    id: 'global-select-dropdown-full-text',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.global-select-dropdown-full-text.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.global-select-dropdown-full-text.description',
  },
{
    id: 'warehouse-pull-entry-form-ux',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-pull-entry-form-ux.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-pull-entry-form-ux.description',
  },
{
    id: 'warehouse-list-print-toolbar-right',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-list-print-toolbar-right.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-list-print-toolbar-right.description',
  },
{
    id: 'warehouse-hub-show-amount-toggle',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-hub-show-amount-toggle.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-hub-show-amount-toggle.description',
  },
{
    id: 'warehouse-inbound-outbound-detail-reports',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.warehouse-inbound-outbound-detail-reports.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.warehouse-inbound-outbound-detail-reports.description',
  },
{
    id: 'inspection-conduct-decimal-qty',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.inspection-conduct-decimal-qty.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.inspection-conduct-decimal-qty.description',
  },
{
    id: 'reporting-correct-producer',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.reporting-correct-producer.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.reporting-correct-producer.description',
  },
{
    id: 'reporting-correct-reported-at',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.reporting-correct-reported-at.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.reporting-correct-reported-at.description',
  },
{
    id: 'mrp-dual-source-buy-priority',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-dual-source-buy-priority.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-dual-source-buy-priority.description',
  },
{
    id: 'work-order-list-scroll-preserve',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.work-order-list-scroll-preserve.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.work-order-list-scroll-preserve.description',
  },
{
    id: 'purchase-arrival-warning',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.purchase-arrival-warning.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.purchase-arrival-warning.description',
  },
{
    id: 'po-list-buyer-name',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-list-buyer-name.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.po-list-buyer-name.description',
  },
{
    id: 'po-batch-push-receipt-notice',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.po-batch-push-receipt-notice.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.po-batch-push-receipt-notice.description',
  },
{
    id: 'mrp-make-bom-route-gate',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-make-bom-route-gate.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-make-bom-route-gate.description',
  },
{
    id: 'mrp-inventory-netting-basis',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-inventory-netting-basis.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-inventory-netting-basis.description',
  },
{
    id: 'mrp-recompute-upstream-quantity',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.mrp-recompute-upstream-quantity.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.mrp-recompute-upstream-quantity.description',
  },
{
    id: 'order-line-price-trend',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.order-line-price-trend.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.order-line-price-trend.description',
  },
{
    id: 'sales-order-attachment-carry',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.sales-order-attachment-carry.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.sales-order-attachment-carry.description',
  },
{
    id: 'document-attachment-download',
    date: '2026-08-23',
    type: 'fix',
    titleKey: 'pages.dashboard.updateLog.entries.document-attachment-download.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.document-attachment-download.description',
  },
{
    id: 'approval-workflow-todos',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.approval-workflow-todos.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.approval-workflow-todos.description',
  },
{
    id: 'price-settlement',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.price-settlement.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.price-settlement.description',
  },
{
    id: 'update-log-panel',
    date: '2026-08-23',
    type: 'feature',
    titleKey: 'pages.dashboard.updateLog.entries.update-log-panel.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.update-log-panel.description',
  },
{
    id: 'workbench-calendar-weather-polish',
    date: '2026-08-23',
    type: 'improvement',
    titleKey: 'pages.dashboard.updateLog.entries.workbench-calendar-weather-polish.title',
    descriptionKey: 'pages.dashboard.updateLog.entries.workbench-calendar-weather-polish.description',
  },
];

/** 定制应用专属更新（scope 或 dedicatedAppCode 任一标记即可） */
export function isDedicatedPlatformUpdateEntry(entry: PlatformUpdateLogEntry): boolean {
  if (entry.scope === 'dedicated') return true;
  return String(entry.dedicatedAppCode || '').trim() !== '';
}

/** 从定制日志 catalog 收集 dedicatedAppCode（用于租户可见性匹配） */
export function collectDedicatedAppCodesFromEntries(
  entries: ReadonlyArray<PlatformUpdateLogEntry>,
): Set<string> {
  const codes = new Set<string>();
  for (const entry of entries) {
    if (!isDedicatedPlatformUpdateEntry(entry)) continue;
    const code = String(entry.dedicatedAppCode || '').trim();
    if (code) codes.add(code);
  }
  return codes;
}

/** 按日期降序合并；同一天内通用在前、定制在后 */
export function mergePlatformUpdateLogs(
  general: PlatformUpdateLogEntry[],
  dedicated: PlatformUpdateLogEntry[],
): PlatformUpdateLogEntry[] {
  const byDate = new Map<string, { general: PlatformUpdateLogEntry[]; dedicated: PlatformUpdateLogEntry[] }>();
  for (const entry of general) {
    const bucket = byDate.get(entry.date) ?? { general: [], dedicated: [] };
    bucket.general.push(entry);
    byDate.set(entry.date, bucket);
  }
  for (const entry of dedicated) {
    const bucket = byDate.get(entry.date) ?? { general: [], dedicated: [] };
    bucket.dedicated.push(entry);
    byDate.set(entry.date, bucket);
  }
  const merged: PlatformUpdateLogEntry[] = [];
  for (const date of [...byDate.keys()].sort((a, b) => b.localeCompare(a))) {
    const bucket = byDate.get(date)!;
    merged.push(...bucket.general, ...bucket.dedicated);
  }
  return merged;
}

export const PLATFORM_UPDATE_LOG: PlatformUpdateLogEntry[] = mergePlatformUpdateLogs(
  PLATFORM_UPDATE_LOG_GENERAL,
  PLATFORM_UPDATE_LOG_DEDICATED,
);

const DEDICATED_UPDATE_LOG_APP_CODES = collectDedicatedAppCodesFromEntries(
  PLATFORM_UPDATE_LOG_DEDICATED,
);

/** 已启用且出现在定制日志 catalog 中的应用 code */
export function resolveEnabledDedicatedAppCodes(
  apps: ReadonlyArray<Application>,
  dedicatedCatalogCodes: ReadonlySet<string> = DEDICATED_UPDATE_LOG_APP_CODES,
): Set<string> {
  const codes = new Set<string>();
  for (const app of apps) {
    if (!app.is_active) continue;
    const code = String(app.code || '').trim();
    if (code && dedicatedCatalogCodes.has(code)) {
      codes.add(code);
    }
  }
  return codes;
}

export function filterVisiblePlatformUpdates(
  entries: ReadonlyArray<PlatformUpdateLogEntry>,
  enabledDedicatedAppCodes: ReadonlySet<string>,
): PlatformUpdateLogEntry[] {
  return entries.filter((entry) => {
    if (!isDedicatedPlatformUpdateEntry(entry)) return true;
    const code = String(entry.dedicatedAppCode || '').trim();
    return code !== '' && enabledDedicatedAppCodes.has(code);
  });
}

export function getRecentPlatformUpdates(
  limit = 2,
  enabledDedicatedAppCodes: ReadonlySet<string> = new Set(),
): PlatformUpdateLogEntry[] {
  return filterVisiblePlatformUpdates(PLATFORM_UPDATE_LOG, enabledDedicatedAppCodes).slice(0, limit);
}

export type PlatformUpdateTabKey = 'all' | 'dedicated' | PlatformUpdateType;

export function filterPlatformUpdates(
  tab: PlatformUpdateTabKey,
  entries: PlatformUpdateLogEntry[] = PLATFORM_UPDATE_LOG,
): PlatformUpdateLogEntry[] {
  if (tab === 'all') return entries;
  if (tab === 'dedicated') {
    return entries.filter((entry) => isDedicatedPlatformUpdateEntry(entry));
  }
  return entries.filter((entry) => entry.type === tab);
}

export function getAvailableUpdateLogTabs(
  entries: PlatformUpdateLogEntry[] = PLATFORM_UPDATE_LOG,
): PlatformUpdateTabKey[] {
  const tabs: PlatformUpdateTabKey[] = ['all'];
  for (const type of PLATFORM_UPDATE_TYPE_ORDER) {
    if (entries.some((entry) => entry.type === type)) {
      tabs.push(type);
    }
  }
  if (entries.some((entry) => isDedicatedPlatformUpdateEntry(entry))) {
    tabs.push('dedicated');
  }
  return tabs;
}

export interface PlatformUpdateDateGroup {
  date: string;
  entries: PlatformUpdateLogEntry[];
}

/** 按日期分组（保持原数组顺序，同一天只出现一组） */
export function groupPlatformUpdatesByDate(
  entries: PlatformUpdateLogEntry[],
): PlatformUpdateDateGroup[] {
  const groups: PlatformUpdateDateGroup[] = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last?.date === entry.date) {
      last.entries.push(entry);
    } else {
      groups.push({ date: entry.date, entries: [entry] });
    }
  }
  return groups;
}

export function groupPlatformUpdatesByType(
  entries: PlatformUpdateLogEntry[] = PLATFORM_UPDATE_LOG,
): Partial<Record<PlatformUpdateType, PlatformUpdateLogEntry[]>> {
  const grouped: Partial<Record<PlatformUpdateType, PlatformUpdateLogEntry[]>> = {};
  for (const entry of entries) {
    if (!grouped[entry.type]) grouped[entry.type] = [];
    grouped[entry.type]!.push(entry);
  }
  return grouped;
}

export function resolveUpdateLogText(
  t: TFunction,
  key: string | undefined,
): string | undefined {
  if (!key) return undefined;
  const text = t(key);
  return text !== key ? text : undefined;
}

export function getUpdateTypeMarkerColor(type: PlatformUpdateType): string {
  switch (type) {
    case 'major':
      return 'purple';
    case 'feature':
      return 'success';
    case 'improvement':
      return 'processing';
    case 'fix':
      return 'warning';
    case 'security':
      return 'error';
    default:
      return 'default';
  }
}

