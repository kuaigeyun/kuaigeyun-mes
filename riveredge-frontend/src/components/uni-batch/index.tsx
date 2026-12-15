/**
 * uni-batch：列表批量操作统一入口（不限于删除）。
 *
 * 推荐组合：
 * - `UniBatchDeleteButton` — 独立删除（带确认；工具栏文案统一「删除」，禁止「批量删除」）
 * - `UniBatchMenuButton` — 其它批量能力收拢到一个下拉按钮；保存/提交拆分页传
 *   `documentCommitAndSubmitReview` 即可自动出现「直接提交审核」（勿逐页手写该项）
 * - `UniAuditBatchMenuButton` — 审核流批量（提交/撤回/审核/反审），与行级 UniWorkflowActions 对称
 * - `UniBatchSplitToolbar` — 上述两者并排（兼容旧页，内部已按新形态拆分）
 *
 * 任意「依赖选中行」的批量能力可共用 `UniBatchButton` 基座。
 */

import React from 'react';
import { App, Button, Dropdown, Popconfirm, Space } from 'antd';
import type { ButtonProps, MenuProps, PopconfirmProps } from 'antd';
import { DeleteOutlined, DownOutlined } from '@ant-design/icons';
import { toolbarBatchMenuIcon } from '../uni-table/toolbarActionSpec';
import { useTranslation } from 'react-i18next';
import { ActionConfirmPopconfirm } from '../action-confirm';
import {
  withDocumentSubmitCombinedItem,
  type DocumentCommitAndSubmitReviewOptions,
} from './commitAndSubmitReview';
import {
  getAuditDetailMenuOpener,
  isAuditToolbarMenu,
} from './auditDetailMenuBridge';

export type UniBatchButtonProps = Omit<ButtonProps, 'onClick' | 'disabled'> & {
  selectedRowKeys: React.Key[];
  /** 对当前选中行执行操作（确认后或点击后直接调用） */
  onAction: (keys: React.Key[]) => void | Promise<void>;
  /** 覆盖禁用态；未传时由 disableWhenEmpty 与选中行数决定 */
  disabled?: boolean;
  /** 未显式设置 disabled 时，是否在无选中行时禁用按钮，默认 true */
  disableWhenEmpty?: boolean;
  /** 是否在操作前弹出确认框 */
  requireConfirm?: boolean;
  confirmTitle?: React.ReactNode | ((count: number) => React.ReactNode);
  confirmDescription?: React.ReactNode | ((count: number) => React.ReactNode);
  okText?: string;
  cancelText?: string;
  okButtonProps?: PopconfirmProps['okButtonProps'];
  cancelButtonProps?: PopconfirmProps['cancelButtonProps'];
};

export const UniBatchButton: React.FC<UniBatchButtonProps> = ({
  selectedRowKeys,
  onAction,
  disabled: disabledProp,
  disableWhenEmpty = true,
  requireConfirm = false,
  confirmTitle,
  confirmDescription,
  okText,
  cancelText,
  okButtonProps,
  cancelButtonProps,
  children,
  ...buttonProps
}) => {
  const { t } = useTranslation();
  const count = selectedRowKeys.length;
  const emptyDisabled = disableWhenEmpty && count === 0;
  const disabled = disabledProp ?? emptyDisabled;

  const run = () => void onAction(selectedRowKeys);

  const title =
    typeof confirmTitle === 'function' ? confirmTitle(count) : confirmTitle;
  const description =
    typeof confirmDescription === 'function'
      ? confirmDescription(count)
      : confirmDescription;

  const button = (
    <Button
      {...buttonProps}
      disabled={disabled}
      onClick={requireConfirm ? undefined : run}
    >
      {children}
    </Button>
  );

  if (!requireConfirm) {
    return button;
  }

  return (
    <Popconfirm
      title={title}
      description={description}
      onConfirm={run}
      okText={okText ?? t('common.confirm')}
      cancelText={cancelText ?? t('common.cancel')}
      okButtonProps={okButtonProps}
      cancelButtonProps={cancelButtonProps}
      disabled={disabled}
    >
      {button}
    </Popconfirm>
  );
};

export interface UniBatchDeleteButtonProps {
  selectedRowKeys: React.Key[];
  onConfirm: (keys: React.Key[]) => void | Promise<void>;
  toolBarButtonSize?: ButtonProps['size'];
  buttonText?: string;
  confirmTitle?: string | ((count: number) => string);
  confirmDescription?: string | ((count: number) => string);
  /** 业务态不可删除时置灰（无选中行时仍由 disableWhenEmpty 处理） */
  disabled?: boolean;
}

export const UniBatchDeleteButton: React.FC<UniBatchDeleteButtonProps> = ({
  selectedRowKeys,
  onConfirm,
  toolBarButtonSize = 'middle',
  buttonText,
  confirmTitle,
  confirmDescription,
  disabled: disabledProp,
}) => {
  const { t } = useTranslation();
  const count = selectedRowKeys.length;
  return (
    <UniBatchButton
      selectedRowKeys={selectedRowKeys}
      onAction={onConfirm}
      type="default"
      danger
      icon={<DeleteOutlined />}
      size={toolBarButtonSize}
      disabled={disabledProp}
      requireConfirm
      confirmTitle={
        typeof confirmTitle === 'function'
          ? confirmTitle
          : (confirmTitle ?? t('common.confirmBatchDelete'))
      }
      confirmDescription={
        typeof confirmDescription === 'function'
          ? confirmDescription
          : (confirmDescription ??
            t('common.confirmBatchDeleteContent', { count }))
      }
      okButtonProps={{ danger: true }}
    >
      {buttonText ?? t('common.delete')}
    </UniBatchButton>
  );
};

export type UniBatchMenuItem = {
  key: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  /** 点击菜单项；默认传入当前 selectedRowKeys */
  onClick: (keys: React.Key[]) => void | Promise<void>;
  disabled?: boolean;
  /** 未勾选列表行时仍可点击（条款管理、视图开关等）；默认须先勾选 */
  allowWhenNoSelection?: boolean;
  requireConfirm?: boolean;
  confirmTitle?: React.ReactNode | ((count: number) => React.ReactNode);
  confirmDescription?: React.ReactNode | ((count: number) => React.ReactNode);
  /**
   * 同一 groupKey 的连续项收成一个菜单分组。
   * 分组按数组顺序出现，所以要排在后面的组（如批量启停）放在菜单数组末尾。
   */
  groupKey?: string;
  /** 分组标题；同一组取第一项的 groupLabel */
  groupLabel?: React.ReactNode;
};

export type UniBatchDocumentCommitAndSubmitReviewProp<T extends { id?: number } = { id?: number }> =
  Omit<DocumentCommitAndSubmitReviewOptions<T>, 't' | 'message'>;

export interface UniBatchMenuButtonProps<T extends { id?: number } = { id?: number }> {
  selectedRowKeys: React.Key[];
  menuItems: UniBatchMenuItem[];
  toolBarButtonSize?: ButtonProps['size'];
  buttonText?: string;
  disabled?: boolean;
  /**
   * 保存/提交拆分页：传入后，若菜单已有 submit + submit-review，自动插入「直接提交审核」。
   * 合一步文案/次序只认 uni-batch 真源，页面禁止手写该项。
   */
  documentCommitAndSubmitReview?: UniBatchDocumentCommitAndSubmitReviewProp<T>;
  /**
   * 是否在审核类菜单末尾自动追加「审核详情」。默认 true（专用于「审核」工具栏下拉）。
   * 汇总型「批量操作」菜单应传 false，与独立「审核」按钮分工。
   */
  appendAuditDetail?: boolean;
}

/** 批量操作下拉：与 `UniBatchDeleteButton` 并列，承载除删除外的批量能力 */
export const UniBatchMenuButton = <T extends { id?: number } = { id?: number }>({
  selectedRowKeys,
  menuItems,
  toolBarButtonSize = 'middle',
  buttonText,
  disabled: disabledProp,
  documentCommitAndSubmitReview,
  appendAuditDetail = true,
}: UniBatchMenuButtonProps<T>) => {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [open, setOpen] = React.useState(false);
  /** 需确认的菜单项：确认气泡挂在触发按钮上（Dropdown 内嵌 Popconfirm 会随菜单关闭被卸载 → 点了没反应） */
  const [pendingConfirm, setPendingConfirm] = React.useState<UniBatchMenuItem | null>(null);

  const resolvedMenuItems = React.useMemo(() => {
    let items = menuItems;
    if (documentCommitAndSubmitReview) {
      const hasSubmit = items.some((it) => it.key === 'submit');
      const hasSubmitReview = items.some((it) => it.key === 'submit-review');
      if (hasSubmit && hasSubmitReview) {
        items = withDocumentSubmitCombinedItem(items, {
          ...documentCommitAndSubmitReview,
          t,
          message,
        });
      }
    }
    // 审核工具栏：组件级追加「审核详情」（查看整体流程进度），页面禁止手写平行项
    if (
      appendAuditDetail
      && isAuditToolbarMenu(items)
      && !items.some((it) => it.key === 'audit-detail')
    ) {
      items = [
        ...items,
        {
          key: 'audit-detail',
          label: t('components.uniBatch.audit.detail'),
          disabled: selectedRowKeys.length !== 1,
          onClick: (keys) => {
            const opener = getAuditDetailMenuOpener();
            if (!opener) {
              message.warning(t('components.uniBatch.audit.detailUnavailable'));
              return;
            }
            opener.openFromKeys(keys);
          },
        },
      ];
    }
    return items;
  }, [appendAuditDetail, documentCommitAndSubmitReview, menuItems, message, selectedRowKeys.length, t]);

  const count = selectedRowKeys.length;
  const batchEmpty = count === 0;
  const hasNoSelectionAction = resolvedMenuItems.some(
    (it) => it.allowWhenNoSelection === true && it.disabled !== true,
  );
  const disabled =
    disabledProp ??
    (resolvedMenuItems.length === 0 || (batchEmpty && !hasNoSelectionAction));

  const resolveMenuItemDisabled = (it: UniBatchMenuItem): boolean => {
    if (it.disabled === true) return true;
    if (batchEmpty && !it.allowWhenNoSelection) return true;
    return false;
  };

  // 批量成功后会清空选中 → Dropdown disabled；受控关闭，避免浮层挂住不消失
  React.useEffect(() => {
    if (disabled) {
      setOpen(false);
      setPendingConfirm(null);
    }
  }, [disabled]);

  const closeThenRun = React.useCallback((run: () => void) => {
    setOpen(false);
    run();
  }, []);

  const dropdownMenu: MenuProps = {
    items: (() => {
      const toEntry = (it: UniBatchMenuItem) => {
        const run = () => void it.onClick(selectedRowKeys);
        return {
          key: it.key,
          icon: it.icon,
          label: it.label,
          disabled: resolveMenuItemDisabled(it),
          onClick: () => {
            if (it.requireConfirm) {
              setOpen(false);
              setPendingConfirm(it);
              return;
            }
            closeThenRun(run);
          },
        };
      };
      const items: NonNullable<MenuProps['items']> = [];
      let index = 0;
      while (index < resolvedMenuItems.length) {
        const current = resolvedMenuItems[index];
        if (!current.groupKey) {
          items.push(toEntry(current));
          index += 1;
          continue;
        }
        const groupKey = current.groupKey;
        const children = [];
        while (index < resolvedMenuItems.length && resolvedMenuItems[index].groupKey === groupKey) {
          children.push(toEntry(resolvedMenuItems[index]));
          index += 1;
        }
        items.push({
          type: 'group',
          key: `group-${groupKey}`,
          label: current.groupLabel,
          children,
        });
      }
      return items;
    })(),
  };

  const pendingTitle =
    typeof pendingConfirm?.confirmTitle === 'function'
      ? pendingConfirm.confirmTitle(count)
      : pendingConfirm?.confirmTitle;
  const pendingDescription =
    typeof pendingConfirm?.confirmDescription === 'function'
      ? pendingConfirm.confirmDescription(count)
      : pendingConfirm?.confirmDescription;

  const genericBatchLabel = t('components.uniBatch.batchActions');
  const triggerLabel = buttonText ?? genericBatchLabel;
  const triggerButton = (
    <Button
      type="default"
      disabled={disabled}
      size={toolBarButtonSize}
      icon={triggerLabel === genericBatchLabel ? toolbarBatchMenuIcon() : undefined}
    >
      {triggerLabel}
      <DownOutlined style={{ fontSize: 10, marginLeft: 4, opacity: 0.75 }} />
    </Button>
  );

  return (
    <ActionConfirmPopconfirm
      open={pendingConfirm != null}
      title={pendingTitle}
      description={pendingDescription}
      onConfirm={() => {
        const item = pendingConfirm;
        setPendingConfirm(null);
        if (item) void item.onClick(selectedRowKeys);
      }}
      onCancel={() => setPendingConfirm(null)}
      onOpenChange={(next) => {
        if (!next) setPendingConfirm(null);
      }}
    >
      <Dropdown
        menu={dropdownMenu}
        trigger={['click']}
        disabled={disabled || pendingConfirm != null}
        open={open}
        onOpenChange={(next) => {
          if (disabled || pendingConfirm != null) {
            setOpen(false);
            return;
          }
          setOpen(next);
        }}
      >
        {/* Popconfirm 需要可点击子节点；Dropdown 触发器包一层 span 以免受控 open 冲突 */}
        <span style={{ display: 'inline-block' }}>{triggerButton}</span>
      </Dropdown>
    </ActionConfirmPopconfirm>
  );
};

/** @deprecated 请优先使用 `UniBatchDeleteButton` + `UniBatchMenuButton` 并列 */
export type UniBatchSplitMenuItem = UniBatchMenuItem;

export interface UniBatchSplitToolbarProps {
  selectedRowKeys: React.Key[];
  onDelete: (keys: React.Key[]) => void | Promise<void>;
  /** 下拉中的其它批量操作（不含删除） */
  menuItems?: UniBatchSplitMenuItem[];
  toolBarButtonSize?: ButtonProps['size'];
  deleteButtonText?: string;
  menuButtonText?: string;
  confirmTitle?: string | ((count: number) => string);
  confirmDescription?: string | ((count: number) => string);
}

/**
 * 批量操作工具条：左侧独立删除 + 右侧批量操作下拉（uni-batch 推荐形态）。
 */
export const UniBatchSplitToolbar: React.FC<UniBatchSplitToolbarProps> = ({
  selectedRowKeys,
  onDelete,
  menuItems = [],
  toolBarButtonSize = 'middle',
  deleteButtonText,
  menuButtonText,
  confirmTitle,
  confirmDescription,
}) => {
  return (
    <Space size={8}>
      <UniBatchDeleteButton
        selectedRowKeys={selectedRowKeys}
        onConfirm={onDelete}
        toolBarButtonSize={toolBarButtonSize}
        buttonText={deleteButtonText}
        confirmTitle={confirmTitle}
        confirmDescription={confirmDescription}
      />
      {menuItems.length > 0 ? (
        <UniBatchMenuButton
          selectedRowKeys={selectedRowKeys}
          menuItems={menuItems}
          toolBarButtonSize={toolBarButtonSize}
          buttonText={menuButtonText}
        />
      ) : null}
    </Space>
  );
};

export {
  createUniAuditBatchHandlers,
} from './createUniAuditBatchHandlers';
export {
  UniAuditBatchMenuButton,
  DEFAULT_AUDIT_BATCH_CAPABILITY_KEYS,
  DEFAULT_AUDIT_BATCH_PERMISSION_ACTIONS,
  buildAuditBatchMenuItems,
  defaultAuditBatchAllowed,
  pickCapability,
  useAuditBatchRunner,
} from './auditBatchMenu';
export type {
  AuditBatchAction,
  AuditBatchCapabilityKeys,
  AuditBatchHandlers,
  AuditBatchModalEntity,
  BulkAuditBatchHandlers,
  BulkAuditBatchResult,
  BuildAuditBatchMenuItemsOptions,
  UniAuditBatchMenuButtonProps,
} from './auditBatchMenu';
export {
  UniCapabilityBatchButton,
  UniCapabilityExclusiveBatchButton,
  runCapabilityBatchLoop,
  runCapabilityBatchBulk,
} from './capabilityBatchButton';
export { runDocumentBatchDelete } from './runDocumentBatchDelete';
export type {
  RunDocumentBatchDeleteOptions,
  RunDocumentBatchDeleteResult,
} from './runDocumentBatchDelete';
export type {
  BulkCapabilityResult,
  CapabilityBatchLabels,
  CapabilityExclusiveSide,
  UniCapabilityBatchButtonProps,
  UniCapabilityExclusiveBatchButtonProps,
} from './capabilityBatchButton';
export {
  buildCommitAndSubmitReviewMenuItem,
  buildDocumentSubmitMenuItems,
  insertCommitAndSubmitReviewMenuItem,
  runCommitThenSubmitReviewBatch,
  withDocumentSubmitCombinedItem,
} from './commitAndSubmitReview';
export type {
  BuildDocumentSubmitMenuItemsOptions,
  CommitAndSubmitReviewBatchOptions,
  DocumentCommitAndSubmitReviewOptions,
} from './commitAndSubmitReview';
