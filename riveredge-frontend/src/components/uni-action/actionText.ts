import React from 'react'
import { Popconfirm, Tooltip } from 'antd'
import { ActionConfirmPopconfirm } from '../action-confirm'

function isActionConfirmPopconfirmType(type: unknown): boolean {
  if (type === ActionConfirmPopconfirm) return true
  if (typeof type === 'function' && (type as { displayName?: string }).displayName === 'ActionConfirmPopconfirm') {
    return true
  }
  return false
}

export function readNodeText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(readNodeText).join('')
  if (!React.isValidElement(node)) return ''
  return readNodeText(node.props?.children)
}

export function normalizeActionLabelText(text: string): string {
  const trimmed = (text || '').trim()
  if (!trimmed) return trimmed
  if (trimmed === '查看') return '详情'
  return trimmed
}

/** 行内操作显式权限标记（与 manifest 标准 action 对齐；skip = 组件自管 RBAC） */
export type RowActionPermissionKind =
  | 'skip'
  | 'create'
  | 'read'
  | 'update'
  | 'delete'
  | 'import'
  | 'export'
  | 'print'
  | 'display'
  | 'submit'
  | 'audit'
  | 'approve'
  | 'reject'
  | 'revoke'
  | 'execute'
  | 'complete'
  | 'assign'
  | 'dispatch'
  | 'recall'
  | 'confirm_adjustment'
  | 'claim'
  | 'recycle'
  | 'release'
  | 'close'
  | 'obsolete'

export const ROW_ACTION_KIND_ATTR = 'data-action-kind' as const
export const ROW_ACTION_TONE_ATTR = 'data-action-tone' as const
/** 与 manifest action 正交的统一视觉配置（禁止用文案推断） */
export const ROW_ACTION_VISUAL_PROFILE_ATTR = 'data-action-visual-profile' as const

export type RowActionVisualProfile =
  | 'add-follow-up-from-document'
  | 'reset-password'
  | 'test-connection'
  | 'balloon-annotate'
  | 'copy-create'
  | 'collect-receipt'
  | 'run-computation'
  | 'issue-invoice'
  | 'settle-voucher'
  | 'create-refund'
  | 'fill-invoice-number'
  | 'make-payment'
  | 'pick-settlement'
  | 'match-settlement'
  | 'transfer-settle'
  | 'view-doc-chain'
  | 'view-history'
  | 'view-bank-flow'
  | 'note-endorse'
  | 'note-discount'
  | 'note-collect'
  | 'note-honor'
  | 'tax-certify'
  | 'tax-transfer-out'
  | 'tax-red-flush'
  | 'open-workbench'
  | 'withdraw-project'
  | 'compile-lab-report'
  | 'submit-lab-report'
  | 'approve-lab-report'
  | 'reject-lab-report'
  | 'view-lab-report'
  | 'download-lab-report'
  | 'download-firmware'
  | 'drawing-where-used'
  | 'drawing-distribute'
  | 'drawing-loan'
  | 'drawing-engineering-change'
  | 'drawing-new-revision'
  | 'drawing-checkout'
  | 'drawing-checkin'
  | 'drawing-undo-checkout'
  | 'drawing-import-step-bom'
  | 'packing-binding'
  | 'language-translations'
  | 'dictionary-items'
  | 'design'

/** 设计器行内「设计」（审批流程 / 打印模板）；RBAC 与业务无关，默认 skip */
export function rowActionDesign(
  permission: 'skip' | 'update' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'design',
  }
}

/** 项目工作台：行内双字「工作台」；RBAC 默认 read */
export function rowActionOpenWorkbench(
  permission: 'skip' | 'read' = 'read',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'open-workbench',
  }
}

/** 未实际执行的项目撤回草稿：行内「撤回」；RBAC 默认 update */
export function rowActionWithdrawProject(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'withdraw-project',
  }
}

/** 实验委托编制报告：排在完成实验之后、提交报告审批之前 */
export function rowActionCompileLabReport(
  permission: 'execute' | 'skip' = 'execute',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'compile-lab-report',
  }
}

/** 实验委托提交报告审批：须排在编制报告之后 */
export function rowActionSubmitLabReport(
  permission: 'submit' | 'skip' = 'submit',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'submit-lab-report',
  }
}

/** 实验委托批准报告 */
export function rowActionApproveLabReport(
  permission: 'approve' | 'skip' = 'approve',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'approve-lab-report',
  }
}

/** 实验委托驳回报告 */
export function rowActionRejectLabReport(
  permission: 'reject' | 'skip' = 'reject',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'reject-lab-report',
  }
}

/** 实验委托查看已批准报告 */
export function rowActionViewLabReport(
  permission: 'read' | 'skip' = 'read',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'view-lab-report',
  }
}

/** 实验委托下载已批准报告 */
export function rowActionDownloadLabReport(
  permission: 'export' | 'read' | 'skip' = 'read',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'download-lab-report',
  }
}

/** 产品固件下载已审核/已发布文件 */
export function rowActionDownloadFirmware(
  permission: 'export' | 'read' | 'skip' = 'read',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'download-firmware',
  }
}

/** 图纸反查：跨模块 RBAC 用 skip */
export function rowActionDrawingWhereUsed(
  permission: 'skip' | 'read' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'drawing-where-used',
  }
}

/** 图纸发放 */
export function rowActionDrawingDistribute(
  permission: 'skip' | 'create' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'drawing-distribute',
  }
}

/** 图纸借阅 */
export function rowActionDrawingLoan(
  permission: 'skip' | 'create' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'drawing-loan',
  }
}

/** 图纸工程变更 */
export function rowActionDrawingEngineeringChange(
  permission: 'skip' | 'create' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'drawing-engineering-change',
  }
}

/** 图纸升版 */
export function rowActionDrawingNewRevision(
  permission: 'create' | 'skip' = 'create',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'drawing-new-revision',
  }
}

/** 图纸签出 */
export function rowActionDrawingCheckout(
  permission: 'update' | 'skip' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'drawing-checkout',
  }
}

/** 图纸签入 */
export function rowActionDrawingCheckin(
  permission: 'update' | 'skip' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'drawing-checkin',
  }
}

/** 图纸撤销签出 */
export function rowActionDrawingUndoCheckout(
  permission: 'update' | 'skip' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'drawing-undo-checkout',
  }
}

/** 图纸导入 STEP BOM */
export function rowActionDrawingImportStepBom(
  permission: 'import' | 'create' | 'skip' = 'import',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'drawing-import-step-bom',
  }
}

export function rowActionKind(
  kind: RowActionPermissionKind,
): { [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind } {
  return { [ROW_ACTION_KIND_ATTR]: kind }
}

/** 出入库行「装箱绑定」：antd ContainerOutlined；页侧按装箱模块 canRead 门控，默认 skip */
export function rowActionPackingBinding(
  permission: 'skip' | 'read' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'packing-binding',
  }
}

/** 单据行「添加跟进」：统一 CommentOutlined + RBAC（跨模块用 skip，本模块用 create） */
export function rowActionAddFollowUpFromDocument(
  permission: 'skip' | 'create' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'add-follow-up-from-document',
  }
}

/** 账户类行操作「重置」：统一视觉语义并在 overflow 排序靠后 */
export function rowActionResetPassword(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'reset-password',
  }
}

/** 行内「测试连接」：ApiOutlined；RBAC 默认 execute */
export function rowActionTestConnection(
  permission: 'skip' | 'execute' | 'read' = 'execute',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'test-connection',
  }
}

/** 语言管理行内「翻译」：TranslationOutlined */
export function rowActionLanguageTranslations(
  permission: 'skip' | 'read' | 'update' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'language-translations',
  }
}

/** 数据字典行内「字典项」：UnorderedListOutlined */
export function rowActionDictionaryItems(
  permission: 'skip' | 'read' | 'update' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'dictionary-items',
  }
}

/** 图纸气泡标注：排序紧随详情（与检验「执行检验」同级）；RBAC 由页面门控 */
export function rowActionBalloonAnnotate(
  permission: 'skip' | 'read' | 'update' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'balloon-annotate',
  }
}

/** 复制新建：行内双字「复制」；RBAC 默认 create */
export function rowActionCopyCreate(
  permission: 'skip' | 'create' = 'create',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'copy-create',
  }
}

/**
 * 应收下推收款：行内双字「收款」。
 * 默认 skip：列表页资源是应收，真实门控在页面侧 `receipt:create`（跨资源，禁止用本页 execute 冒充）。
 */
export function rowActionCollectReceipt(
  permission: 'skip' | 'create' | 'execute' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'collect-receipt',
  }
}

/**
 * 需求计算执行：行内「执行计算」。
 * 默认 update：与 `/demand-computations/{id}/execute` 的 manifest 权限码一致（模块无 :execute）。
 */
export function rowActionRunComputation(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'run-computation',
  }
}

/** 应收/应付下推开票：行内双字「开票」；RBAC 默认 create */
export function rowActionIssueInvoice(
  permission: 'skip' | 'create' = 'create',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'issue-invoice',
  }
}

/** 收/付款核销：行内双字「核销」；RBAC 默认 submit */
export function rowActionSettleVoucher(
  permission: 'skip' | 'submit' | 'execute' = 'submit',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'settle-voucher',
  }
}

/** 收/付款创建退款：行内双字「退款」；RBAC 默认 create */
export function rowActionCreateRefund(
  permission: 'skip' | 'create' | 'submit' = 'create',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'create-refund',
  }
}

/** 销售/采购发票填写号码：行内双字「填号」；RBAC 默认 update */
export function rowActionFillInvoiceNumber(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'fill-invoice-number',
  }
}

/**
 * 应付下推付款：行内双字「付款」。
 * 默认 skip：列表页资源是应付，真实门控在页面侧 `payment:create`（跨资源，禁止用本页 execute 冒充）。
 */
export function rowActionMakePayment(
  permission: 'skip' | 'create' | 'execute' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'make-payment',
  }
}

/** 往来核销：行内双字「选择」；UI 选侧单据，RBAC 默认 skip */
export function rowActionPickSettlement(
  permission: 'skip' | 'read' | 'update' = 'skip',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'pick-settlement',
  }
}

/** 往来核销：行内双字「匹配」；RBAC 默认 update */
export function rowActionMatchSettlement(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'match-settlement',
  }
}

/** 预收预付转核销：行内双字「转核」；RBAC 默认 update */
export function rowActionTransferSettle(
  permission: 'skip' | 'update' | 'execute' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'transfer-settle',
  }
}

/** 资产台账：行内双字「履历」；RBAC 默认 read */
export function rowActionViewHistory(
  permission: 'skip' | 'read' = 'read',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'view-history',
  }
}

/** 单据对账：行内双字「链路」；RBAC 默认 read */
export function rowActionViewDocChain(
  permission: 'skip' | 'read' = 'read',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'view-doc-chain',
  }
}

/** 银行账户：行内双字「流水」；RBAC 默认 read */
export function rowActionViewBankFlow(
  permission: 'skip' | 'read' = 'read',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'view-bank-flow',
  }
}

/** 应收票据背书：行内双字「背书」；RBAC 默认 update */
export function rowActionNoteEndorse(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'note-endorse',
  }
}

/** 应收票据贴现：行内双字「贴现」；RBAC 默认 update */
export function rowActionNoteDiscount(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'note-discount',
  }
}

/** 应收票据托收：行内双字「托收」；RBAC 默认 update */
export function rowActionNoteCollect(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'note-collect',
  }
}

/** 应付票据兑付：行内双字「兑付」；RBAC 默认 update */
export function rowActionNoteHonor(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'note-honor',
  }
}

/** 进项认证：行内双字「认证」；RBAC 默认 update */
export function rowActionTaxCertify(
  permission: 'skip' | 'update' | 'execute' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'tax-certify',
  }
}

/** 进项转出：行内双字「转出」；RBAC 默认 update */
export function rowActionTaxTransferOut(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'tax-transfer-out',
  }
}

/** 进项红冲：行内双字「红冲」；RBAC 默认 update */
export function rowActionTaxRedFlush(
  permission: 'skip' | 'update' = 'update',
): {
  [ROW_ACTION_KIND_ATTR]: RowActionPermissionKind
  [ROW_ACTION_VISUAL_PROFILE_ATTR]: RowActionVisualProfile
} {
  return {
    [ROW_ACTION_KIND_ATTR]: permission,
    [ROW_ACTION_VISUAL_PROFILE_ATTR]: 'tax-red-flush',
  }
}

export function readActionVisualProfile(node: React.ReactNode): RowActionVisualProfile | null {
  if (!React.isValidElement(node)) return null
  const raw = (node.props as Record<string, unknown>)?.[ROW_ACTION_VISUAL_PROFILE_ATTR]
  if (
    raw === 'add-follow-up-from-document' ||
    raw === 'reset-password' ||
    raw === 'test-connection' ||
    raw === 'balloon-annotate' ||
    raw === 'copy-create' ||
    raw === 'collect-receipt' ||
    raw === 'run-computation' ||
    raw === 'issue-invoice' ||
    raw === 'settle-voucher' ||
    raw === 'create-refund' ||
    raw === 'fill-invoice-number' ||
    raw === 'make-payment' ||
    raw === 'pick-settlement' ||
    raw === 'match-settlement' ||
    raw === 'transfer-settle' ||
    raw === 'view-doc-chain' ||
    raw === 'view-history' ||
    raw === 'view-bank-flow' ||
    raw === 'note-endorse' ||
    raw === 'note-discount' ||
    raw === 'note-collect' ||
    raw === 'note-honor' ||
    raw === 'tax-certify' ||
    raw === 'tax-transfer-out' ||
    raw === 'tax-red-flush' ||
    raw === 'open-workbench' ||
    raw === 'withdraw-project' ||
    raw === 'compile-lab-report' ||
    raw === 'submit-lab-report' ||
    raw === 'approve-lab-report' ||
    raw === 'reject-lab-report' ||
    raw === 'view-lab-report' ||
    raw === 'download-lab-report' ||
    raw === 'download-firmware' ||
    raw === 'drawing-where-used' ||
    raw === 'drawing-distribute' ||
    raw === 'drawing-loan' ||
    raw === 'drawing-engineering-change' ||
    raw === 'drawing-new-revision' ||
    raw === 'drawing-checkout' ||
    raw === 'drawing-checkin' ||
    raw === 'drawing-undo-checkout' ||
    raw === 'drawing-import-step-bom' ||
    raw === 'packing-binding' ||
    raw === 'language-translations' ||
    raw === 'dictionary-items' ||
    raw === 'design'
  ) {
    return raw
  }
  const children = (node.props as Record<string, unknown>)?.children
  if (children != null) {
    for (const child of React.Children.toArray(children)) {
      const found = readActionVisualProfile(child)
      if (found) return found
    }
  }
  return null
}

/** 行内高风险操作语义色（如重置密码）；RBAC 仍用 rowActionKind 的 manifest action */
export function rowActionToneDestructive(): { [ROW_ACTION_TONE_ATTR]: 'destructive' } {
  return { [ROW_ACTION_TONE_ATTR]: 'destructive' }
}

/** 溢出排序 / 样式用的语义分类（仅来自显式 `data-action-kind`） */
export type ActionKind = 'detail' | 'edit' | 'delete' | 'print' | 'items' | 'common' | 'other'

function readPropsActionKind(props: Record<string, unknown> | undefined): RowActionPermissionKind | null {
  const raw = props?.[ROW_ACTION_KIND_ATTR]
  if (typeof raw !== 'string') return null
  const kind = raw.trim().toLowerCase()
  return kind ? (kind as RowActionPermissionKind) : null
}

/** 从按钮树读取 `data-action-kind`（Popconfirm / Tooltip / 外层包裹均支持） */
export function readExplicitActionKind(node: React.ReactNode): RowActionPermissionKind | null {
  if (!React.isValidElement(node)) return null

  const props = node.props as Record<string, unknown>
  const onSelf = readPropsActionKind(props)
  // skip 仅表示“当前层不声明业务动作”，若子节点声明了真实动作，应以子节点为准。
  if (onSelf && onSelf !== 'skip') return onSelf

  const t = node.type
  if (t === Popconfirm || t === Tooltip || isActionConfirmPopconfirmType(t)) {
    const fromChild = readExplicitActionKind(props.children as React.ReactNode)
    if (fromChild) return fromChild
    return onSelf ?? null
  }

  const children = props.children
  if (children != null) {
    for (const child of React.Children.toArray(children)) {
      const found = readExplicitActionKind(child)
      if (found) return found
    }
  }

  return onSelf ?? null
}

/** 显式 manifest action → 溢出排序语义 */
export function explicitKindToActionKind(kind: RowActionPermissionKind): ActionKind {
  switch (kind) {
    case 'read':
    case 'display':
      return 'detail'
    case 'update':
      return 'edit'
    case 'delete':
    case 'obsolete':
      return 'delete'
    case 'print':
      return 'print'
    case 'create':
    case 'submit':
    case 'audit':
    case 'approve':
    case 'reject':
    case 'revoke':
    case 'execute':
    case 'complete':
    case 'import':
    case 'export':
    case 'assign':
    case 'dispatch':
    case 'recall':
    case 'confirm_adjustment':
    case 'claim':
    case 'recycle':
    case 'release':
    case 'close':
      return 'common'
    case 'skip':
    default:
      return 'other'
  }
}

export function resolveActionKind(node: React.ReactNode): ActionKind {
  const explicit = readExplicitActionKind(node)
  if (!explicit) return 'other'
  return explicitKindToActionKind(explicit)
}

export function readActionPriority(node: React.ReactNode): number | undefined {
  if (!React.isValidElement(node)) return undefined
  const raw = (node.props as any)?.['data-action-priority']
  const n = Number(raw)
  return Number.isFinite(n) ? n : undefined
}

/**
 * 行内按钮语义色：删除 / 重置 / 卸载 等高风险操作使用主题 **危险红**（`danger`，对应 `--ant-color-error`）。
 */
export type ResolvedRowActionTone =
  | { mode: 'destructive'; type: 'text'; danger: true }
  | { mode: 'default'; type: 'text'; danger?: boolean }

export function resolveButtonTone(_text: string): ResolvedRowActionTone {
  return { mode: 'default', type: 'text' }
}

export function resolveButtonToneFromNode(
  node: React.ReactNode,
  inheritedExplicit?: RowActionPermissionKind | null,
): ResolvedRowActionTone {
  if (React.isValidElement(node)) {
    const props = node.props as Record<string, unknown>
    if (props[ROW_ACTION_TONE_ATTR] === 'destructive') {
      return { mode: 'destructive', type: 'text', danger: true }
    }
  }

  const explicit = readExplicitActionKind(node) ?? inheritedExplicit ?? null
  if (
    explicit === 'delete' ||
    explicit === 'obsolete' ||
    explicit === 'reject' ||
    explicit === 'revoke' ||
    explicit === 'recycle'
  ) {
    return { mode: 'destructive', type: 'text', danger: true }
  }
  return { mode: 'default', type: 'text' }
}

/** 应用内简易审核按钮（如 haoligo 模具单），不受站点 business-config audit-required 压制 */
export function isAppLocalAuditAction(props: Record<string, unknown> | undefined): boolean {
  if (!props) return false
  return props['data-mold-sheet-audit'] != null
}
