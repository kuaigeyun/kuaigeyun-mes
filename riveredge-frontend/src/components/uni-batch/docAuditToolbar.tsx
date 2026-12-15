/**
 * 功能区审核按钮：自有状态机的单据（提交 / 审核 / 驳回 / 反审核打本单据自己的接口）。
 *
 * 统一审核体系的单据按 capabilities 门控，走 `buildDocumentAuditMenus` / `UniAuditBatchMenuButton`；
 * 没接入统一审核、靠本单据状态判定的页面由 UniTable 的 `docAudit` 挂这两个按钮，
 * 操作列不再放这些按钮。位置固定：新建 → … → 提交 → 审核 → 删除。
 */

import React from 'react';
import { App } from 'antd';
import type { ButtonProps } from 'antd';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage } from '../../utils/errorHandler';
import { UniBatchButton, UniBatchMenuButton, type UniBatchMenuItem } from './index';

export type UniTableDocAuditActionKey = 'submit' | 'withdraw' | 'approve' | 'reject' | 'revoke';

export interface UniTableDocAuditAction<Row> {
  /** 权限位（页面自己的权限判断，如 perms.canAction?.('submit')）；为 false 时该动作不出现 */
  perm: boolean;
  /** 业务态：该行当前可执行 */
  allowed: (row: Row) => boolean;
  /**
   * 执行；抛错即算该行失败，由按钮汇总提示并在有成功行时刷新列表。
   * `single` 动作（如驳回弹原因框）只负责打开页面自己的流程，提示与刷新由页面负责。
   */
  run: (row: Row) => void | Promise<unknown>;
  /** 只能对单条执行（如驳回要填原因）；默认对勾选的多条逐条执行 */
  single?: boolean;
  /** 文案；默认 提交 / 审核 / 驳回 / 反审核 */
  label?: React.ReactNode;
}

export interface UniTableDocAuditConfig<Row> {
  submit?: UniTableDocAuditAction<Row>;
  /** 撤回提交（已提交 → 可编辑态）；配置后「提交」变成下拉（提交 / 撤回提交） */
  withdraw?: UniTableDocAuditAction<Row>;
  approve?: UniTableDocAuditAction<Row>;
  reject?: UniTableDocAuditAction<Row>;
  /** 反审核 / 撤销审核 */
  revoke?: UniTableDocAuditAction<Row>;
}

/** 是否存在有权限的动作：决定功能区出不出审核按钮、表格要不要开行选择 */
export function hasPermittedDocAuditAction<Row>(
  config: UniTableDocAuditConfig<Row> | undefined,
): boolean {
  if (!config) return false;
  return [config.submit, config.withdraw, config.approve, config.reject, config.revoke].some(
    (spec) => Boolean(spec?.perm),
  );
}

type AuditMenuItem = UniBatchMenuItem & { disabled: boolean };

interface DocAuditButtonBaseProps<Row> {
  selectedRowKeys: React.Key[];
  /** 勾选的行（当前页数据里按行键解析出来的） */
  selectedRows: Row[];
  /** 批量动作有成功行之后：表格刷新并清空选中 */
  onSuccess: () => void;
  toolBarButtonSize?: ButtonProps['size'];
}

function docAuditDefaultLabel(
  t: ReturnType<typeof useTranslation>['t'],
  key: UniTableDocAuditActionKey,
): string {
  if (key === 'submit') return t('common.submit');
  if (key === 'withdraw') return t('components.uniAudit.withdrawSubmitAction');
  if (key === 'reject') return t('components.uniAction.reject');
  if (key === 'revoke') return t('components.uniBatch.auditHub.revoke');
  return t('common.audit');
}

/** 把一个动作定义变成菜单项 / 直出按钮共用的「可用行 + 执行」描述 */
function useDocAuditItem<Row>(
  key: UniTableDocAuditActionKey,
  spec: UniTableDocAuditAction<Row> | undefined,
  selectedRowKeys: React.Key[],
  selectedRows: Row[],
  onSuccess: () => void,
): AuditMenuItem | null {
  const { t } = useTranslation();
  const { message } = App.useApp();
  if (!spec || !spec.perm) return null;

  const text = spec.label ?? docAuditDefaultLabel(t, key);
  const eligible = selectedRows.filter((row) => spec.allowed(row));

  if (spec.single) {
    return {
      key,
      label: text,
      disabled: eligible.length !== 1,
      onClick: () => void Promise.resolve(spec.run(eligible[0])),
    };
  }

  return {
    key,
    label: text,
    disabled: selectedRows.length > 0 && eligible.length === 0,
    onClick: async () => {
      if (eligible.length === 0) {
        message.warning(t('components.uniBatch.capability.notAllowed'));
        return;
      }
      if (eligible.length < selectedRowKeys.length) {
        message.warning(
          t('components.uniBatch.audit.skippedIneligible', {
            count: selectedRowKeys.length - eligible.length,
          }),
        );
      }
      const action = typeof spec.label === 'string' ? spec.label : docAuditDefaultLabel(t, key);
      let success = 0;
      let failed = 0;
      let lastError: unknown = null;
      for (const row of eligible) {
        try {
          await spec.run(row);
          success += 1;
        } catch (error) {
          failed += 1;
          lastError = error;
        }
      }
      if (success > 0) {
        message.success(t('components.uniBatch.audit.success', { action, count: success }));
      }
      if (failed > 0) {
        const reason = getApiErrorMessage(lastError, '');
        if (reason) {
          message.warning(
            t('components.uniBatch.audit.partialWithReason', { action, success, failed, reason }),
          );
        } else {
          message.warning(t('components.uniBatch.audit.partial', { action, success, failed }));
        }
      }
      if (success > 0) onSuccess();
    },
  };
}

export interface UniDocAuditSubmitButtonProps<Row> extends DocAuditButtonBaseProps<Row> {
  config: UniTableDocAuditConfig<Row>;
}

/** 功能区「提交」：只做提交时直出按钮；配置了撤回提交时变成下拉（提交 / 撤回提交） */
export function UniDocAuditSubmitButton<Row>({
  config,
  selectedRowKeys,
  selectedRows,
  onSuccess,
  toolBarButtonSize = 'middle',
}: UniDocAuditSubmitButtonProps<Row>) {
  const { t } = useTranslation();
  const item = useDocAuditItem('submit', config.submit, selectedRowKeys, selectedRows, onSuccess);
  const withdrawItem = useDocAuditItem(
    'withdraw',
    config.withdraw,
    selectedRowKeys,
    selectedRows,
    onSuccess,
  );
  if (!item) return null;
  if (withdrawItem) {
    return (
      <UniBatchMenuButton
        selectedRowKeys={selectedRowKeys}
        menuItems={[item, withdrawItem]}
        buttonText={t('common.submit')}
        toolBarButtonSize={toolBarButtonSize}
        appendAuditDetail={false}
      />
    );
  }
  return (
    <UniBatchButton
      selectedRowKeys={selectedRowKeys}
      onAction={() => void item.onClick?.(selectedRowKeys)}
      // 未勾选时的禁用交给 UniBatchButton 自己算（显式 false 会盖掉它）
      disabled={item.disabled || undefined}
      size={toolBarButtonSize}
      // 与统一审核的「提交 / 审核」下拉按钮一致：两个汉字之间不自动插空格
      autoInsertSpace={false}
    >
      {item.label}
    </UniBatchButton>
  );
}
UniDocAuditSubmitButton.displayName = 'UniDocAuditSubmitButton';

export interface UniDocAuditMenuButtonProps<Row> extends DocAuditButtonBaseProps<Row> {
  config: UniTableDocAuditConfig<Row>;
}

/**
 * 功能区「审核」：审核 / 驳回 / 反审核收在一个下拉里；
 * 只有一个动作时直接出该动作的按钮。至少一个动作有权限才出现。
 */
export function UniDocAuditMenuButton<Row>({
  config,
  selectedRowKeys,
  selectedRows,
  onSuccess,
  toolBarButtonSize = 'middle',
}: UniDocAuditMenuButtonProps<Row>) {
  const { t } = useTranslation();
  const approve = useDocAuditItem('approve', config.approve, selectedRowKeys, selectedRows, onSuccess);
  const reject = useDocAuditItem('reject', config.reject, selectedRowKeys, selectedRows, onSuccess);
  const revoke = useDocAuditItem('revoke', config.revoke, selectedRowKeys, selectedRows, onSuccess);
  const items = [approve, reject, revoke].filter((item): item is AuditMenuItem => item != null);

  if (items.length === 0) return null;
  if (items.length === 1) {
    return (
      <UniBatchButton
        selectedRowKeys={selectedRowKeys}
        onAction={() => void items[0].onClick?.(selectedRowKeys)}
        // 未勾选时的禁用交给 UniBatchButton 自己算（显式 false 会盖掉它）
        disabled={items[0].disabled || undefined}
        size={toolBarButtonSize}
        autoInsertSpace={false}
      >
        {items[0].label}
      </UniBatchButton>
    );
  }
  return (
    <UniBatchMenuButton
      selectedRowKeys={selectedRowKeys}
      menuItems={items}
      buttonText={t('common.audit')}
      toolBarButtonSize={toolBarButtonSize}
      appendAuditDetail={false}
    />
  );
}
UniDocAuditMenuButton.displayName = 'UniDocAuditMenuButton';
