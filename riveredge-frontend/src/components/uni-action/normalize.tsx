import React from 'react'
import { Button, Dropdown, Popconfirm, Tooltip } from 'antd'
import { ActionConfirmPopconfirm } from '../action-confirm'

function isActionConfirmPopconfirmType(type: unknown): boolean {
  if (type === ActionConfirmPopconfirm) return true
  if (typeof type === 'function' && (type as { displayName?: string }).displayName === 'ActionConfirmPopconfirm') {
    return true
  }
  return false
}
import {
  HistoryOutlined,
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  UnorderedListOutlined,
  VerticalAlignBottomOutlined,
  SendOutlined,
  AuditOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  PlayCircleOutlined,
  CloudUploadOutlined,
  StopOutlined,
  SyncOutlined,
  CopyOutlined,
  PrinterOutlined,
  ExportOutlined,
  DownloadOutlined,
  ImportOutlined,
  BellOutlined,
  PlusOutlined,
  LinkOutlined,
  RollbackOutlined,
  FormOutlined,
  FilePdfOutlined,
  SaveOutlined,
  BranchesOutlined,
  CommentOutlined,
  ReloadOutlined,
  ApiOutlined,
  HighlightOutlined,
  SwapOutlined,
  AppstoreOutlined,
  NodeIndexOutlined,
  BookOutlined,
  PartitionOutlined,
  DiffOutlined,
  ContainerOutlined,
  TranslationOutlined,
} from '@ant-design/icons'
import type { NormalizeActionContext } from './types'
import {
  readNodeText,
  normalizeActionLabelText,
  resolveActionKind,
  resolveButtonToneFromNode,
  readExplicitActionKind,
  explicitKindToActionKind,
  type ResolvedRowActionTone,
  type RowActionPermissionKind,
  type RowActionVisualProfile,
  isAppLocalAuditAction,
  readActionVisualProfile,
} from './actionText'
import {
  ROW_ACTION_LABEL_KEEP_ATTR,
  rowActionLabel,
  rowActionVisualProfileLabel,
  shouldInjectRowActionCatalogLabel,
} from './actionCatalog'

function isAuditSemanticRowAction(node: React.ReactNode): boolean {
  const explicit = readExplicitActionKind(node)
  return explicit === 'audit' || explicit === 'approve' || explicit === 'reject'
}

function rowActionToneMatchesProps(tone: ResolvedRowActionTone, props: Record<string, unknown>): boolean {
  const danger =
    tone.mode === 'destructive' ? true : !!tone.danger
  return (
    props.type === tone.type &&
    !!props.danger === danger &&
    props.size === 'small' &&
    props.style == null &&
    props.color === undefined &&
    props.variant === undefined
  )
}

function clonePropsForRowTone(
  tone: ResolvedRowActionTone,
  extra: Record<string, unknown>,
): Record<string, unknown> {
  const danger = tone.mode === 'destructive' ? true : !!tone.danger
  return {
    ...extra,
    type: tone.type,
    danger,
    size: 'small',
    color: undefined,
    variant: undefined,
    style: undefined,
  }
}

const ROW_ACTION_SUCCESS_KINDS = new Set<RowActionPermissionKind>(['execute', 'complete', 'approve'])
/** 跨资源 / 无 :execute 码的正向动作：绿色靠 visual profile，RBAC 靠真实 manifest action */
const ROW_ACTION_SUCCESS_VISUAL_PROFILES = new Set<RowActionVisualProfile>([
  'collect-receipt',
  'make-payment',
  'run-computation',
  'packing-binding',
])

function rowActionClassName(
  kind: ReturnType<typeof resolveActionKind>,
  explicit?: RowActionPermissionKind | null,
  profile?: RowActionVisualProfile | null,
): string {
  const parts = ['ant-btn-row-action']
  if (kind === 'detail') parts.push('ant-btn-row-action-detail')
  if (
    (explicit && ROW_ACTION_SUCCESS_KINDS.has(explicit)) ||
    (profile && ROW_ACTION_SUCCESS_VISUAL_PROFILES.has(profile))
  ) {
    parts.push('ant-btn-row-action-success')
  }
  return parts.filter(Boolean).join(' ')
}

function resolveEffectiveActionKind(
  node: React.ReactNode,
  inheritedExplicit?: RowActionPermissionKind | null,
) {
  const explicit = readExplicitActionKind(node) ?? inheritedExplicit ?? null
  if (!explicit) return resolveActionKind(node)
  return explicitKindToActionKind(explicit)
}

function defaultIconForRowActionWithKind(
  node: React.ReactNode,
  inheritedExplicit?: RowActionPermissionKind | null,
): React.ReactNode | undefined {
  if (readActionVisualProfile(node) === 'open-workbench') {
    return <AppstoreOutlined />
  }
  if (readActionVisualProfile(node) === 'withdraw-project') {
    return <RollbackOutlined />
  }
  if (readActionVisualProfile(node) === 'add-follow-up-from-document') {
    return <CommentOutlined />
  }
  if (readActionVisualProfile(node) === 'reset-password') {
    return <ReloadOutlined />
  }
  if (readActionVisualProfile(node) === 'test-connection') {
    return <ApiOutlined />
  }
  if (readActionVisualProfile(node) === 'language-translations') {
    return <TranslationOutlined />
  }
  if (readActionVisualProfile(node) === 'dictionary-items') {
    return <UnorderedListOutlined />
  }
  if (readActionVisualProfile(node) === 'design') {
    return <HighlightOutlined />
  }
  if (readActionVisualProfile(node) === 'balloon-annotate') {
    return <HighlightOutlined />
  }
  if (readActionVisualProfile(node) === 'copy-create') {
    return <CopyOutlined />
  }
  if (readActionVisualProfile(node) === 'collect-receipt') {
    return <CheckCircleOutlined />
  }
  if (readActionVisualProfile(node) === 'make-payment') {
    return <CheckCircleOutlined />
  }
  if (readActionVisualProfile(node) === 'run-computation') {
    return <PlayCircleOutlined />
  }
  if (readActionVisualProfile(node) === 'pick-settlement') {
    return <CheckCircleOutlined />
  }
  if (readActionVisualProfile(node) === 'match-settlement') {
    return <LinkOutlined />
  }
  if (readActionVisualProfile(node) === 'transfer-settle') {
    return <SwapOutlined />
  }
  if (readActionVisualProfile(node) === 'view-doc-chain') {
    return <LinkOutlined />
  }
  if (readActionVisualProfile(node) === 'view-history') {
    return <HistoryOutlined />
  }
  if (readActionVisualProfile(node) === 'view-bank-flow') {
    return <UnorderedListOutlined />
  }
  if (readActionVisualProfile(node) === 'note-endorse') {
    return <FormOutlined />
  }
  if (readActionVisualProfile(node) === 'note-discount') {
    return <VerticalAlignBottomOutlined />
  }
  if (readActionVisualProfile(node) === 'note-collect') {
    return <CheckCircleOutlined />
  }
  if (readActionVisualProfile(node) === 'note-honor') {
    return <CheckCircleOutlined />
  }
  if (readActionVisualProfile(node) === 'tax-certify') {
    return <AuditOutlined />
  }
  if (readActionVisualProfile(node) === 'tax-transfer-out') {
    return <ExportOutlined />
  }
  if (readActionVisualProfile(node) === 'tax-red-flush') {
    return <StopOutlined />
  }
  if (readActionVisualProfile(node) === 'download-lab-report') {
    return <DownloadOutlined />
  }
  if (readActionVisualProfile(node) === 'download-firmware') {
    return <DownloadOutlined />
  }
  if (readActionVisualProfile(node) === 'drawing-where-used') {
    return <NodeIndexOutlined />
  }
  if (readActionVisualProfile(node) === 'drawing-distribute') {
    return <SendOutlined />
  }
  if (readActionVisualProfile(node) === 'drawing-loan') {
    return <BookOutlined />
  }
  if (readActionVisualProfile(node) === 'drawing-engineering-change') {
    return <DiffOutlined />
  }
  if (readActionVisualProfile(node) === 'drawing-new-revision') {
    return <CloudUploadOutlined />
  }
  if (readActionVisualProfile(node) === 'drawing-checkout') {
    return <ExportOutlined />
  }
  if (readActionVisualProfile(node) === 'drawing-checkin') {
    return <ImportOutlined />
  }
  if (readActionVisualProfile(node) === 'drawing-undo-checkout') {
    return <RollbackOutlined />
  }
  if (readActionVisualProfile(node) === 'drawing-import-step-bom') {
    return <PartitionOutlined />
  }
  if (readActionVisualProfile(node) === 'packing-binding') {
    return <ContainerOutlined />
  }
  const explicit = readExplicitActionKind(node) ?? inheritedExplicit ?? null
  if (explicit === 'read' || explicit === 'display') return <EyeOutlined />
  if (explicit === 'update') return <EditOutlined />
  if (explicit === 'delete' || explicit === 'obsolete') return <DeleteOutlined />
  if (explicit === 'print') return <PrinterOutlined />
  if (explicit === 'submit') return <SendOutlined />
  if (explicit === 'audit' || explicit === 'approve') return <AuditOutlined />
  if (explicit === 'reject') return <CloseCircleOutlined />
  if (explicit === 'revoke') return <RollbackOutlined />
  if (explicit === 'execute') return <PlayCircleOutlined />
  if (explicit === 'complete') return <CheckCircleOutlined />
  if (explicit === 'create') return <PlusOutlined />
  if (explicit === 'export') return <ExportOutlined />
  if (explicit === 'import') return <ImportOutlined />
  if (explicit === 'assign') return <BranchesOutlined />
  if (explicit === 'dispatch') return <SendOutlined />
  if (explicit === 'recall') return <RollbackOutlined />
  if (explicit === 'confirm_adjustment') return <CheckCircleOutlined />
  if (explicit === 'claim') return <BellOutlined />
  if (explicit === 'recycle') return <SyncOutlined />
  if (explicit === 'release') return <CloudUploadOutlined />
  if (explicit === 'close') return <StopOutlined />
  if (explicit === 'display') return <EyeOutlined />
  return undefined
}

function resolveCatalogButtonLabel(
  node: React.ReactNode,
  inheritedExplicit?: RowActionPermissionKind | null,
): string | null {
  if (!React.isValidElement(node)) return null
  const props = (node.props || {}) as Record<string, unknown>
  const rawChildrenText = readNodeText(props.children)
  const normalizedExistingText = normalizeActionLabelText(rawChildrenText)
  const labelKeep = props[ROW_ACTION_LABEL_KEEP_ATTR] === true
  const profile = readActionVisualProfile(node)
  if (profile && !labelKeep) {
    return rowActionVisualProfileLabel(profile)
  }
  const explicit = readExplicitActionKind(node) ?? inheritedExplicit ?? null
  if (!shouldInjectRowActionCatalogLabel(explicit, labelKeep, normalizedExistingText)) {
    return null
  }
  return rowActionLabel(explicit!)
}

/**
 * 统一操作树：text 幽灵按钮 + 语义图标 + 审核按钮按站点配置隐藏；与溢出路径视觉一致。
 */
export function normalizeActionTree(node: React.ReactNode, ctx: NormalizeActionContext): React.ReactNode {
  if (!node) return node
  if (Array.isArray(node)) {
    let mutated = false
    const next: React.ReactNode[] = []
    for (const child of node) {
      const normalized = normalizeActionTree(child, ctx)
      if (normalized !== child) mutated = true
      next.push(normalized)
    }
    return mutated ? next : node
  }
  if (!React.isValidElement(node)) return node

  const elementType = node.type as any
  const isButtonLike =
    elementType === Button || (typeof elementType === 'string' && elementType === 'button')

  const normalizeMenuLabel = (labelNode: React.ReactNode): React.ReactNode => {
    const text = normalizeActionLabelText(readNodeText(labelNode))
    return text || labelNode
  }

  if (isButtonLike) {
    const actionText = normalizeActionLabelText(readNodeText(node))
    const props = (node as React.ReactElement<any>).props || {}
    if (
      ctx.suppressAuditSemanticActions &&
      isAuditSemanticRowAction(node) &&
      !isAppLocalAuditAction(props as Record<string, unknown>)
    ) {
      return null
    }
    const inheritedExplicit = ctx.inheritedExplicitKind ?? null
    const tone = resolveButtonToneFromNode(node, inheritedExplicit)
    const rawChildrenText = readNodeText(props.children)
    const catalogLabel = resolveCatalogButtonLabel(node, inheritedExplicit)
    const normalizedText =
      catalogLabel ?? (normalizeActionLabelText(rawChildrenText) || props.children)
    const explicit = readExplicitActionKind(node) ?? inheritedExplicit ?? null
    const kind = resolveEffectiveActionKind(node, inheritedExplicit)
    const profile = readActionVisualProfile(node)
    const currentIcon = props.icon
    const defaultIcon = defaultIconForRowActionWithKind(node, inheritedExplicit)
    const nextIcon = defaultIcon ?? currentIcon
    const targetClass = rowActionClassName(kind, explicit, profile)

    const sameTone = rowActionToneMatchesProps(tone, props as Record<string, unknown>)
    const sameClass = String(props.className || '').trim() === targetClass
    const sameChildren =
      catalogLabel != null
        ? rawChildrenText !== catalogLabel
        : typeof normalizedText === 'string'
          ? normalizedText === rawChildrenText
          : normalizedText === props.children
    const sameIcon = nextIcon === currentIcon
    const needsRetype = props.type != null && props.type !== tone.type
    if (sameTone && sameClass && sameChildren && sameIcon && !needsRetype) {
      return node
    }

    const toneProps = clonePropsForRowTone(tone, {
      className: targetClass,
      icon: nextIcon,
      children: normalizedText,
    }) as Record<string, unknown>
    const merged = { ...(props as Record<string, unknown>), ...toneProps }
    return React.cloneElement(node as React.ReactElement<any>, merged as any)
  }

  if (typeof node.type === 'string' && node.type.toLowerCase() === 'a') {
    const props = (node.props || {}) as Record<string, unknown>
    const text = normalizeActionLabelText(readNodeText(node))
    const inheritedExplicit = ctx.inheritedExplicitKind ?? null
    const tone = resolveButtonToneFromNode(node, inheritedExplicit)
    const explicit = readExplicitActionKind(node) ?? inheritedExplicit ?? null
    const kind = resolveEffectiveActionKind(node, inheritedExplicit)
    const profile = readActionVisualProfile(node)
    const defaultIcon = defaultIconForRowActionWithKind(node, inheritedExplicit)
    if (
      ctx.suppressAuditSemanticActions &&
      isAuditSemanticRowAction(node) &&
      !isAppLocalAuditAction(props)
    ) {
      return null
    }
    return (
      <Button
        size="small"
        className={rowActionClassName(kind, explicit, profile)}
        type={tone.type}
        danger={tone.mode === 'destructive' ? true : tone.danger}
        icon={(props.icon as React.ReactNode) || defaultIcon}
        onClick={typeof props.onClick === 'function' ? (props.onClick as React.MouseEventHandler) : undefined}
        disabled={!!props.disabled}
      >
        {text != null ? String(text) : (props.children as React.ReactNode)}
      </Button>
    )
  }

  const hasDropdownMenuItems = Array.isArray(node.props?.menu?.items)
  if (hasDropdownMenuItems) {
    const rawItems = node.props.menu.items as Array<any>
    const nextItems = rawItems
      .map((item: any) => {
        if (!item || item.type === 'divider') return item
        const normalizedLabel = normalizeMenuLabel(item.label)
        if (!normalizedLabel) return null
        return {
          ...item,
          label: normalizedLabel,
        }
      })
      .filter(Boolean)
    const enabledItems = nextItems.filter((item: any) => item && item.type !== 'divider' && !item.disabled)
    const isPushAction = readNodeText(node).includes('下推')
    const disabledByMenu = isPushAction && enabledItems.length === 0

    const childrenArr = React.Children.toArray(node.props.children)
    const triggerChild = childrenArr[0]
    let nextTrigger: React.ReactNode = triggerChild
    if (React.isValidElement(triggerChild)) {
      nextTrigger = normalizeActionTree(triggerChild, ctx)
    }
    if (
      disabledByMenu &&
      React.isValidElement(nextTrigger) &&
      (nextTrigger.type as any) === Button
    ) {
      nextTrigger = React.cloneElement(nextTrigger as React.ReactElement<any>, {
        disabled: true,
      })
    }
    return React.cloneElement(node as React.ReactElement<any>, {
      menu: {
        ...node.props.menu,
        items: nextItems,
      },
      // antd Dropdown 仅接受单子元素触发器，多 child 会触发 React.Children.only
      children: nextTrigger,
    })
  }

  if (node.props?.children) {
    const inheritedExplicit =
      elementType === Popconfirm || elementType === Tooltip || isActionConfirmPopconfirmType(elementType)
        ? readExplicitActionKind(node) ?? ctx.inheritedExplicitKind ?? null
        : ctx.inheritedExplicitKind ?? null
    const childCtx: NormalizeActionContext = {
      suppressAuditSemanticActions: ctx.suppressAuditSemanticActions,
      inheritedExplicitKind: inheritedExplicit,
    }
    const originalArray = React.Children.toArray(node.props.children)
    let anyChildChanged = false
    const normalizedArray: React.ReactNode[] = []
    React.Children.forEach(node.props.children, (child) => {
      const normalizedChild = normalizeActionTree(child, childCtx)
      if (normalizedChild !== child) anyChildChanged = true
      normalizedArray.push(normalizedChild as React.ReactNode)
    })
    const stableArray = React.Children.toArray(normalizedArray)
    if (!anyChildChanged && stableArray.length === originalArray.length) {
      return node
    }
    const childCount = React.Children.count(stableArray)
    const needsSingleChild =
      elementType === Popconfirm ||
      elementType === Tooltip ||
      isActionConfirmPopconfirmType(elementType) ||
      elementType === Dropdown
    let nextChildren: React.ReactNode
    if (childCount <= 1) {
      nextChildren = stableArray[0]
    } else if (needsSingleChild) {
      nextChildren = (
        <span
          className="uni-action-single-child-host"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
        >
          {stableArray}
        </span>
      )
    } else {
      nextChildren = stableArray
    }
    return React.cloneElement(node as React.ReactElement<any>, {
      children: nextChildren,
    })
  }

  return node
}
