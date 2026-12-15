import { rowActionKind } from '../uni-action';
import { ActionConfirmPopconfirm } from '../action-confirm';
/**
 * 业务配置 - 消息提醒（平台通用 + 已开通定制 APP 合并展示）
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Layout, Typography, Divider } from 'antd';
import type { ActionType, ProColumns, ProDescriptionsItemProps, ProFormInstance } from '@ant-design/pro-components';
import { ProFormSelect, ProFormDependency, ProFormCheckbox, ProFormSwitch, ProFormDigit } from '@ant-design/pro-components';
import { UniTable } from '../uni-table';
import { toolbarLoadPresetIcon } from '../uni-table/toolbarActionSpec';
import { FormModalTemplate } from '../layout-templates';
import { getBusinessConfig, batchUpdateProcessParameters } from '../../services/businessConfig';
import { getMessageConfigList, type MessageConfig } from '../../services/messageConfig';
import { getMessageTemplateList, type MessageTemplate } from '../../services/messageTemplate';
import { getUserList, resolveUserDisplay, type User } from '../../services/user';
import {
  getInstalledApplicationList,
  installedApplicationsQueryKey,
} from '../../services/application';
import { getTenantId } from '../../utils/auth';
import {
  CORE_NOTIFICATION_RECIPIENT_SCOPES,
  isRecommendedNotificationAction,
} from './coreNotificationRules';
import { buildNotificationConfig, ensureNotificationAppModules } from './notificationAppModules';
import {
  USER_SPECIFIED_NOTIFICATION_SCOPE,
  USER_SPECIFIED_SCOPE_OPTION,
} from './notificationRecipientConstants';
import {
  partitionRulesByAvailableDocuments,
  normalizeNotificationRulesFromParameters,
} from './notificationRulePartition';
import {
  getFixedRecipientUserIdsFromRule,
  getFormNotifyUserDefaultsFromRule,
  splitRuleRecipientUserFields,
  toRecipientUserIdFieldValues,
} from './notificationRuleRecipientFields';
import {
  BUILTIN_IN_APP_CHANNEL_UUID,
  findInAppChannelOption,
  getDefaultNotificationChannelRefs,
  normalizeNotificationChannelRefs,
} from './notificationChannelRefs';
import { stripMiddleDotSeparator } from './stripMiddleDotSeparator';
import { buildDetailDrawerEditExtra } from '../../apps/kuaizhizao/pages/equipment-management/shared/equipmentMasterDataDetail';
import { SystemMasterDetailDrawer } from '../../pages/system/shared/systemMasterDetailDrawer';
import { renderSystemActiveTag } from '../../pages/system/utils/systemListPresentation';
import {
  pickListSearchKeyword,
  pickSearchString,
  pickSearchTriStateBoolean,
} from '../../utils/tableQueryKey';

type NotificationRuleTableRow = {
  id: string;
  scene: string;
  document: string;
  action: string;
  trigger_document: string;
  trigger_action: string;
  channels: string;
  recipients: string;
  template: string;
  enabled: boolean;
  raw: Record<string, unknown>;
};

function filterNotificationRuleRows(
  rows: NotificationRuleTableRow[],
  searchFormValues?: Record<string, unknown> | null,
): NotificationRuleTableRow[] {
  let filtered = rows;
  const keyword = (pickListSearchKeyword(searchFormValues) ?? '').trim().toLowerCase();
  if (keyword) {
    filtered = filtered.filter((row) =>
      [row.scene, row.document, row.action, row.template, row.channels, row.recipients].some((v) =>
        String(v ?? '')
          .toLowerCase()
          .includes(keyword),
      ),
    );
  }
  const scene = pickSearchString(searchFormValues, 'scene');
  if (scene) {
    const s = scene.toLowerCase();
    filtered = filtered.filter((row) => row.scene.toLowerCase().includes(s));
  }
  const triggerDocument = pickSearchString(searchFormValues, 'trigger_document');
  if (triggerDocument) {
    filtered = filtered.filter((row) => row.trigger_document === triggerDocument);
  }
  const triggerAction = pickSearchString(searchFormValues, 'trigger_action');
  if (triggerAction) {
    filtered = filtered.filter((row) => row.trigger_action === triggerAction);
  }
  const template = pickSearchString(searchFormValues, 'template');
  if (template) {
    const tq = template.toLowerCase();
    filtered = filtered.filter((row) => row.template.toLowerCase().includes(tq));
  }
  const channels = pickSearchString(searchFormValues, 'channels');
  if (channels) {
    const cq = channels.toLowerCase();
    filtered = filtered.filter((row) => row.channels.toLowerCase().includes(cq));
  }
  const recipients = pickSearchString(searchFormValues, 'recipients');
  if (recipients) {
    const rq = recipients.toLowerCase();
    filtered = filtered.filter((row) => row.recipients.toLowerCase().includes(rq));
  }
  const enabled = pickSearchTriStateBoolean(searchFormValues, 'enabled');
  if (enabled !== undefined) {
    filtered = filtered.filter((row) => row.enabled === enabled);
  }
  return filtered;
}

function splitRecipientScopes(scopes: unknown): {
  recipient_role_scopes: string[];
  enable_form_user_notify: boolean;
} {
  const list = Array.isArray(scopes) ? scopes.map((s) => String(s)) : [];
  return {
    recipient_role_scopes: list.filter((s) => s !== USER_SPECIFIED_NOTIFICATION_SCOPE),
    enable_form_user_notify: list.includes(USER_SPECIFIED_NOTIFICATION_SCOPE),
  };
}

function mergeRecipientScopes(values: Record<string, unknown>): string[] {
  const roleScopes = toArrayValue(values.recipient_role_scopes);
  const enableForm = Boolean(values.enable_form_user_notify);
  return enableForm ? [...roleScopes, USER_SPECIFIED_NOTIFICATION_SCOPE] : roleScopes;
}

const { Content } = Layout;
const { Text, Paragraph } = Typography;

const BUSINESS_CONFIG_QUERY_KEY = ['businessConfig'] as const;

export type NotificationRulesPanelProps = {
  /** 为 false 时不渲染区块标题（外层 Tab 已展示页面名时） */
  showPageHeader?: boolean;
};

const toArrayValue = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map((v) => String(v));
  if (typeof value === 'string') return value.split(',').map((v) => v.trim()).filter(Boolean);
  return [];
};

export const NotificationRulesPanel: React.FC<NotificationRulesPanelProps> = ({ showPageHeader = true }) => {
  const { t, i18n } = useTranslation();
  const { message: messageApi } = App.useApp();
  const queryClient = useQueryClient();

  const notificationFormRef = useRef<ProFormInstance>();
  const notificationTableActionRef = useRef<ActionType>();
  const [notificationModalOpen, setNotificationModalOpen] = useState(false);
  const [notificationModalMode, setNotificationModalMode] = useState<'create' | 'edit'>('create');
  const [editingNotificationRuleId, setEditingNotificationRuleId] = useState<string | null>(null);
  const [notificationModalInitialValues, setNotificationModalInitialValues] = useState<Record<string, unknown>>({});
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);
  const [detailRule, setDetailRule] = useState<NotificationRuleTableRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingPresets, setLoadingPresets] = useState(false);
  const [notificationModulesReady, setNotificationModulesReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void ensureNotificationAppModules().then(() => {
      if (!cancelled) setNotificationModulesReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const { data: installedApps } = useQuery({
    queryKey: installedApplicationsQueryKey(getTenantId()),
    queryFn: () => getInstalledApplicationList({ is_active: true }),
    staleTime: 60_000,
  });

  const installedAppCodes = useMemo(
    () => new Set((installedApps || []).map((app) => String(app.code || '')).filter(Boolean)),
    [installedApps],
  );

  const cfg = useMemo(
    () => buildNotificationConfig(installedAppCodes),
    [installedAppCodes, notificationModulesReady],
  );

  const {
    data: bizResRaw,
    isLoading: configLoading,
    isFetching,
    isError: businessConfigError,
    error: businessConfigErr,
    refetch: refetchBusinessConfig,
  } = useQuery({
    queryKey: BUSINESS_CONFIG_QUERY_KEY,
    queryFn: getBusinessConfig,
    staleTime: 60_000,
  });
  // 加载失败时丢弃 keepPreviousData，避免展示过期组织的规则（模板 UUID 会对不上）
  const bizRes = businessConfigError ? undefined : bizResRaw;

  const { data: messageChannels = [] } = useQuery({
    queryKey: ['notificationRulesChannels'],
    queryFn: () => getMessageConfigList({ skip: 0, limit: 500, is_active: true }),
    staleTime: 300_000,
  });

  const { data: messageTemplates = [] } = useQuery({
    queryKey: ['notificationRulesTemplates'],
    // 列表展示需解析历史规则中的 template_uuid，不可仅拉启用模板
    queryFn: () => getMessageTemplateList({ skip: 0, limit: 500 }),
    staleTime: 300_000,
  });

  const loading = configLoading && !bizRes;

  const renderText = (key: string | undefined, fallback?: string) => {
    if (!key) return fallback || '';
    if (i18n.exists(key)) return t(key);
    return fallback || key;
  };

  const loadNotificationUserOptions = async (keyword: string, fieldName: string) => {
    const search = keyword.trim();
    const res = await getUserList({
      page: 1,
      page_size: 20,
      is_active: true,
      ...(search ? { keyword: search } : {}),
    });
    const page = (res.items || []).map((u: User) => ({
      value: u.id,
      label: `${u.full_name || u.username}${u.department?.name ? (i18n.language?.startsWith('zh') ? `（${u.department.name}）` : ` (${u.department.name})`) : ''}`,
    }));
    const selected = notificationFormRef.current?.getFieldValue(fieldName);
    const selectedIds = (Array.isArray(selected) ? selected : [])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0 && !page.some((opt) => opt.value === id));
    if (selectedIds.length) {
      const resolved = await resolveUserDisplay({ user_ids: selectedIds });
      for (const user of resolved) {
        page.unshift({
          value: user.id,
          label: user.full_name || user.username || String(user.id),
        });
      }
    }
    return page;
  };

  /** 渠道可选（邮件/短信等一并列出）；一期投递仍以站内信为准，选项可先配置备后续启用 */
  const channelOptions = useMemo(() => {
    const builtInName = t('pages.system.configCenter.notification.channel.inApp');
    const unknownLabel = t('pages.system.configCenter.notification.channel.unknown');
    const builtIn = {
      uuid: BUILTIN_IN_APP_CHANNEL_UUID,
      name: builtInName,
      code: 'IN_APP_DEFAULT',
      type: 'internal',
      is_active: true,
    } as Partial<MessageConfig>;
    const list = Array.isArray(messageChannels) ? messageChannels : [];
    const hasInternal = list.some(
      (it: { type?: string; code?: string; uuid?: string }) =>
        it?.type === 'internal' ||
        it?.code === 'IN_APP_DEFAULT' ||
        it?.uuid === BUILTIN_IN_APP_CHANNEL_UUID,
    );
    const merged = hasInternal ? list : [builtIn as MessageConfig, ...list];
    return merged.map((it: { uuid?: string; code?: string; name?: string; type?: string }) => ({
      value: String(it.uuid || it.code),
      label: String(it.name || it.code || unknownLabel),
      code: String(it.code || ''),
      type: String(it.type || ''),
    }));
  }, [messageChannels, t]);

  const templateOptions = useMemo(
    () =>
      (Array.isArray(messageTemplates) ? messageTemplates : [])
        .filter((it) => it.is_active !== false)
        .map((it: MessageTemplate) => ({
          value: String(it.uuid),
          label: it.name || it.code,
          code: it.code,
        })),
    [messageTemplates],
  );

  const defaultChannelValues = useMemo(
    () => getDefaultNotificationChannelRefs(channelOptions),
    [channelOptions],
  );

  const channelNameByKey = useMemo(() => {
    const m = new Map<string, string>();
    const inApp = findInAppChannelOption(channelOptions);
    const inAppLabel = inApp?.label ?? t('pages.system.configCenter.notification.channel.inApp');
    m.set(BUILTIN_IN_APP_CHANNEL_UUID, inAppLabel);
    m.set('IN_APP_DEFAULT', inAppLabel);
    for (const ch of channelOptions) {
      m.set(String(ch.value), String(ch.label));
      if (ch.code) m.set(String(ch.code), String(ch.label));
    }
    return m;
  }, [channelOptions, t]);

  const templateNameByKey = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of Array.isArray(messageTemplates) ? messageTemplates : []) {
      const label = String(it.name || it.code || '').trim();
      if (!label) continue;
      const uuid = String(it.uuid || '').trim();
      if (uuid) m.set(uuid, label);
      const code = String(it.code || '').trim();
      if (code) m.set(code, label);
    }
    return m;
  }, [messageTemplates]);

  const notificationDocumentOptions = useMemo(
    () =>
      cfg.documentOptions.map((it) => ({
        value: it.value,
        label: renderText(it.labelKey, it.fallback),
      })),
    [cfg.documentOptions, t, i18n.language],
  );

  const getNotificationActionOptions = (documentCode: string) => {
    const doc = String(documentCode || '');
    const recommendedLabel = t('pages.system.configCenter.notification.action.recommended', {
      defaultValue: '推荐',
    });
    const moreLabel = t('common.more', {
      defaultValue: '更多',
    });
    return (cfg.actionOptions[doc] || []).map((it) => {
      const base = renderText(it.labelKey, it.fallback);
      const recommended = isRecommendedNotificationAction(doc, it.value);
      return {
        value: it.value,
        label: recommended ? `${base}（${recommendedLabel}）` : `${base}（${moreLabel}）`,
      };
    });
  };

  const getRulePartitions = () => {
    const all = normalizeNotificationRulesFromParameters(bizRes?.parameters?.notifications);
    return partitionRulesByAvailableDocuments(all, cfg.availableDocuments);
  };

  const mergeAndSaveVisibleRules = async (visibleRules: any[]) => {
    const { hidden } = getRulePartitions();
    const sanitizeScene = (rules: any[]) =>
      rules.map((r) =>
        r && typeof r === 'object'
          ? { ...r, scene_name: stripMiddleDotSeparator(r.scene_name ?? r.scene) || r.scene_name }
          : r,
      );
    await batchUpdateProcessParameters({
      parameters: {
        notifications: { rules: [...sanitizeScene(hidden), ...sanitizeScene(visibleRules)] },
      },
    });
  };

  const notificationRuleRows = useMemo(() => {
    const { visible } = partitionRulesByAvailableDocuments(
      normalizeNotificationRulesFromParameters(bizRes?.parameters?.notifications),
      cfg.availableDocuments,
    );

    const getDocumentLabel = (code: string) => {
      const item = cfg.documentOptions.find((it) => it.value === code);
      return item ? renderText(item.labelKey, item.fallback) : code || '-';
    };
    const getActionLabel = (documentCode: string, actionCode: string) => {
      const found = (cfg.actionOptions[String(documentCode || '')] || []).find((it) => it.value === actionCode);
      if (found) return renderText(found.labelKey, found.fallback);
      return actionCode || '-';
    };
    const getScopeLabel = (code: string) => {
      if (code === USER_SPECIFIED_NOTIFICATION_SCOPE) {
        return renderText(USER_SPECIFIED_SCOPE_OPTION.labelKey, USER_SPECIFIED_SCOPE_OPTION.fallback);
      }
      const fromCore = CORE_NOTIFICATION_RECIPIENT_SCOPES.find((it) => it.value === code);
      if (fromCore) return renderText(fromCore.labelKey, fromCore.fallback);
      const fromExtra = cfg.extraRecipientScopes.find((it) => it.value === code);
      if (fromExtra) return renderText(fromExtra.labelKey, fromExtra.fallback);
      const key = `pages.system.configCenter.notification.scope.${code}`;
      return i18n.exists(key) ? t(key) : code;
    };

    return visible.map((rule: Record<string, unknown>, idx: number) => {
      const channelRefs = Array.isArray(rule?.channel_uuids)
        ? rule.channel_uuids
        : Array.isArray(rule?.channels)
          ? rule.channels
          : [];
      const channels =
        (channelRefs as string[])
          .map((v) => channelNameByKey.get(String(v)) || String(v))
          .join(' + ') ||
        channelNameByKey.get(BUILTIN_IN_APP_CHANNEL_UUID) ||
        '-';
      const scopeList = Array.isArray(rule?.recipient_scopes)
        ? rule.recipient_scopes.map((s) => String(s))
        : [];
      const hasUserSpecified = scopeList.includes(USER_SPECIFIED_NOTIFICATION_SCOPE);
      const roleScopes = scopeList.filter((s) => s !== USER_SPECIFIED_NOTIFICATION_SCOPE);
      const fixedUserCount = getFixedRecipientUserIdsFromRule(rule).length;
      const formDefaultCount = getFormNotifyUserDefaultsFromRule(rule).length;
      const scopePart = roleScopes.map((v) => getScopeLabel(v)).join(' + ');
      const userSpecifiedPart = hasUserSpecified
        ? formDefaultCount > 0
          ? t('pages.system.configCenter.notification.recipients.formUserWithDefaults', {
              count: formDefaultCount,
            })
          : renderText(USER_SPECIFIED_SCOPE_OPTION.labelKey, USER_SPECIFIED_SCOPE_OPTION.fallback)
        : '';
      const fixedUsersPart =
        fixedUserCount > 0
          ? t('pages.system.configCenter.notification.recipients.fixedUsers', {
              count: fixedUserCount,
            })
          : '';
      const recipients = [scopePart, fixedUsersPart, userSpecifiedPart].filter(Boolean).join(' + ') || '-';
      const templateKey = String(rule?.template_uuid || rule?.template || '').trim();
      const template =
        templateNameByKey.get(templateKey) ||
        (templateKey ? t('pages.system.configCenter.notification.template.unknown') : '-');
      const triggerDocument = String(rule?.trigger_document || '');
      const triggerAction = String(rule?.trigger_action || '');
      return {
        id: String(rule?.id || rule?.code || idx + 1),
        scene:
          stripMiddleDotSeparator(rule?.scene_name) ||
          t('pages.system.configCenter.notification.scene.default'),
        document: getDocumentLabel(triggerDocument) || triggerDocument || '-',
        action: getActionLabel(triggerDocument, triggerAction) || triggerAction || '-',
        trigger_document: triggerDocument,
        trigger_action: triggerAction,
        channels,
        recipients,
        template,
        enabled: rule?.enabled !== false,
        raw: rule,
      };
    });
  }, [bizRes, channelNameByKey, templateNameByKey, t, i18n, cfg]);

  const notificationActionSearchOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: { value: string; label: string }[] = [];
    for (const doc of Object.keys(cfg.actionOptions)) {
      for (const it of cfg.actionOptions[doc] || []) {
        const value = String(it.value);
        if (seen.has(value)) continue;
        seen.add(value);
        options.push({
          value,
          label: renderText(it.labelKey, it.fallback),
        });
      }
    }
    return options.sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));
  }, [cfg.actionOptions, t, i18n.language]);

  const handleCreateNotificationRule = async (values: Record<string, unknown>) => {
    try {
      setSaving(true);
      const { visible: existingVisible } = getRulePartitions();
      const channelRefs = normalizeNotificationChannelRefs(
        toArrayValue(values.channels).length > 0 ? toArrayValue(values.channels) : defaultChannelValues,
        channelOptions,
      );
      const newRule = {
        id: `rule_${Date.now()}`,
        scene_name: stripMiddleDotSeparator(
          t('pages.system.configCenter.notification.scene.default'),
        ),
        enabled: values.rule_enabled !== false,
        trigger_document: values.trigger_document || '',
        trigger_action: values.trigger_action || '',
        channel_uuids: channelRefs,
        channels: channelRefs,
        recipient_scopes: mergeRecipientScopes(values),
        ...toRecipientUserIdFieldValues(values),
        template_uuid: values.template || '',
        template: values.template || '',
        ...(String(values.trigger_document) === 'sales_order' &&
        String(values.trigger_action) === 'due_soon'
          ? {
              advance_days: Math.min(
                90,
                Math.max(1, Number(values.advance_days) || 3),
              ),
            }
          : {}),
      };
      const allowedActions = (cfg.actionOptions[String(newRule.trigger_document)] || []).map((it) => it.value);
      if (!allowedActions.includes(String(newRule.trigger_action))) {
        throw new Error(t('pages.system.configCenter.notification.error.actionMismatch'));
      }
      const nextVisible =
        notificationModalMode === 'edit' && editingNotificationRuleId
          ? existingVisible.map((r: { id?: string }) =>
              String(r?.id) === editingNotificationRuleId ? { ...r, ...newRule, id: editingNotificationRuleId } : r,
            )
          : [...existingVisible, newRule];
      await mergeAndSaveVisibleRules(nextVisible);
      messageApi.success(
        notificationModalMode === 'edit'
          ? t('pages.system.configCenter.notification.message.updated')
          : t('pages.system.configCenter.notification.message.created'),
      );
      setNotificationModalOpen(false);
      setNotificationModalMode('create');
      setEditingNotificationRuleId(null);
      await queryClient.invalidateQueries({ queryKey: BUSINESS_CONFIG_QUERY_KEY });
      await refetchBusinessConfig();
      notificationTableActionRef.current?.reload?.();
    } catch (error: unknown) {
      const err = error as { errorFields?: unknown; message?: string };
      if (!err?.errorFields) {
        messageApi.error(err.message || t('pages.system.configCenter.notification.message.createFailed'));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleEditNotificationRule = (row: { id: string; raw?: Record<string, unknown> }) => {
    setNotificationModalMode('edit');
    setEditingNotificationRuleId(String(row.id));
    const scopeSplit = splitRecipientScopes(row.raw?.recipient_scopes);
    const userFields = splitRuleRecipientUserFields(
      row.raw,
      scopeSplit.enable_form_user_notify,
    );
    const channelRefs = normalizeNotificationChannelRefs(
      (Array.isArray(row.raw?.channel_uuids)
        ? row.raw.channel_uuids
        : Array.isArray(row.raw?.channels)
          ? row.raw.channels
          : defaultChannelValues
      ).map((v) => String(v)),
      channelOptions,
    );
    setNotificationModalInitialValues({
      trigger_document: row.raw?.trigger_document,
      trigger_action: row.raw?.trigger_action,
      channels: channelRefs,
      recipient_role_scopes: scopeSplit.recipient_role_scopes,
      enable_form_user_notify: scopeSplit.enable_form_user_notify,
      recipient_user_ids: userFields.recipient_user_ids,
      form_notify_default_user_ids: userFields.form_notify_default_user_ids,
      template: row.raw?.template_uuid || row.raw?.template || undefined,
      rule_enabled: row.raw?.enabled !== false,
      advance_days:
        row.raw?.advance_days != null ? Number(row.raw.advance_days) || 3 : 3,
    });
    setNotificationModalOpen(true);
  };

  const handleViewNotificationRule = (row: NotificationRuleTableRow) => {
    setDetailRule(row);
    setDetailDrawerOpen(true);
  };

  const notificationDetailColumns = useMemo<ProDescriptionsItemProps<NotificationRuleTableRow>[]>(
    () => [
      {
        title: t('pages.system.configCenter.notification.detail.scene'),
        dataIndex: 'scene',
      },
      {
        title: t('common.status'),
        dataIndex: 'enabled',
        render: (_, record) =>
          renderSystemActiveTag(
            t,
            record.enabled,
            'common.enabled',
            'pages.system.configCenter.notification.status.disabled',
          ),
      },
      {
        title: t('pages.system.configCenter.notification.detail.document'),
        dataIndex: 'document',
      },
      {
        title: t('pages.system.configCenter.notification.detail.action'),
        dataIndex: 'action',
      },
      {
        title: t('pages.system.configCenter.notification.detail.channels'),
        dataIndex: 'channels',
      },
      {
        title: t('pages.system.configCenter.notification.detail.recipients'),
        dataIndex: 'recipients',
      },
      {
        title: t('pages.system.configCenter.notification.detail.template'),
        dataIndex: 'template',
      },
    ],
    [t],
  );

  const deleteNotificationRulesByIds = async (ids: string[]) => {
    const idSet = new Set(ids.map(String).filter(Boolean));
    if (idSet.size === 0) return;
    const { visible } = getRulePartitions();
    const nextVisible = visible.filter((r: { id?: string }) => !idSet.has(String(r?.id)));
    await mergeAndSaveVisibleRules(nextVisible);
    messageApi.success(
      idSet.size > 1
        ? t('common.batchDeleteSuccess', { count: idSet.size })
        : t('pages.system.configCenter.notification.message.deleted'),
    );
    await queryClient.invalidateQueries({ queryKey: BUSINESS_CONFIG_QUERY_KEY });
    await refetchBusinessConfig();
    notificationTableActionRef.current?.reload?.();
  };

  const executeDeleteNotificationRule = async (row: { id: string }) => {
    try {
          await deleteNotificationRulesByIds([row.id]);
        } catch (error: unknown) {
          messageApi.error(
            (error as Error)?.message || t('pages.system.configCenter.notification.message.deleteFailed'),
          );
        }
  };

  /** 批量删除（确认由 UniTable / UniBatchDeleteButton 承担，此处仅执行删除） */
  const handleBatchDeleteNotificationRules = async (keys: React.Key[]) => {
    const ids = (keys || []).map(String).filter(Boolean);
    if (ids.length === 0) {
      messageApi.warning(t('pages.system.configCenter.notification.message.selectToDelete'));
      return;
    }
    try {
      await deleteNotificationRulesByIds(ids);
    } catch (error: unknown) {
      messageApi.error(
        (error as Error)?.message || t('pages.system.configCenter.notification.message.deleteFailed'),
      );
      throw error;
    }
  };

  const handleLoadPresets = async () => {
    if (cfg.presetLoaders.length === 0) return;
    try {
      setLoadingPresets(true);
      let lastRes: {
        created: number;
        updated?: number;
        repaired_templates?: number;
        templates_created?: number;
        total_rules: number;
        skipped_missing_template?: number;
      } | null = null;
      for (const load of cfg.presetLoaders) {
        lastRes = await load();
      }
      await queryClient.invalidateQueries({ queryKey: BUSINESS_CONFIG_QUERY_KEY });
      queryClient.removeQueries({ queryKey: ['uniTable', 'notification-rules.config-center-r02'], exact: false });
      await refetchBusinessConfig();
      notificationTableActionRef.current?.reload?.();
      const res = lastRes || { created: 0, updated: 0, total_rules: 0 };
      const updated = res.updated ?? 0;
      const repairedTemplates = res.repaired_templates ?? 0;
      const templatesCreated = res.templates_created ?? 0;
      if (res.created > 0 || updated > 0 || repairedTemplates > 0 || templatesCreated > 0) {
        messageApi.success(
          repairedTemplates > 0 || templatesCreated > 0
            ? t('pages.system.configCenter.notification.preset.repairedTemplates', {
                templatesCreated,
                repaired: repairedTemplates,
                total: res.total_rules,
              })
            : updated > 0 && res.created > 0
              ? t('pages.system.configCenter.notification.preset.loadedAndUpdated', {
                  created: res.created,
                  updated,
                  total: res.total_rules,
                })
              : updated > 0
                ? t('pages.system.configCenter.notification.preset.scopesUpdated', {
                    updated,
                    total: res.total_rules,
                  })
                : t('pages.system.configCenter.notification.preset.loaded', {
                    created: res.created,
                    total: res.total_rules,
                  }),
        );
      } else if ((res.skipped_missing_template ?? 0) > 0) {
        messageApi.warning(t('pages.system.configCenter.notification.preset.missingTemplate'));
      } else {
        messageApi.info(t('pages.system.configCenter.notification.preset.alreadyExists'));
      }
    } catch (error: unknown) {
      messageApi.error((error as Error)?.message || t('pages.system.configCenter.notification.preset.failed'));
    } finally {
      setLoadingPresets(false);
    }
  };

  const baseRecipientScopeOptions = cfg.baseRecipientScopes.map((it) => ({
    value: it.value,
    label: renderText(it.labelKey, it.fallback),
  }));

  const extraRecipientScopeOptions = cfg.extraRecipientScopes.map((it) => ({
    value: it.value,
    label: renderText(it.labelKey, it.fallback),
  }));

  const showPresetButton = cfg.presetLoaders.length > 0;
  const hasDocumentOptions = cfg.documentOptions.length > 0;

  const rulesListSignature = useMemo(
    () =>
      notificationRuleRows
        .map((r) => String(r.id))
        .sort()
        .join(','),
    [notificationRuleRows],
  );

  const templateCatalogSignature = useMemo(
    () =>
      (Array.isArray(messageTemplates) ? messageTemplates : [])
        .map((it) => `${it.uuid}:${it.name || it.code}`)
        .sort()
        .join('|'),
    [messageTemplates],
  );

  useEffect(() => {
    notificationTableActionRef.current?.reload?.();
  }, [rulesListSignature, installedAppCodes.size, templateCatalogSignature]);

  /** 入库数据若仍含间隔号，打开本页时静默清洗落库（零容忍） */
  const middleDotPurgeRef = useRef(false);
  useEffect(() => {
    if (middleDotPurgeRef.current || loading || !bizRes) return;
    const { visible, hidden } = getRulePartitions();
    const all = [...hidden, ...visible];
    const dirty = all.some((r) => /[·・•]/.test(String(r?.scene_name || '')));
    if (!dirty) {
      middleDotPurgeRef.current = true;
      return;
    }
    middleDotPurgeRef.current = true;
    void (async () => {
      try {
        await mergeAndSaveVisibleRules(visible);
        await queryClient.invalidateQueries({ queryKey: BUSINESS_CONFIG_QUERY_KEY });
        await refetchBusinessConfig();
        notificationTableActionRef.current?.reload?.();
      } catch {
        middleDotPurgeRef.current = false;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅在配置首次就绪时清洗
  }, [bizRes, loading]);

  const notificationTableColumns = useMemo<ProColumns<NotificationRuleTableRow>[]>(
    () => [
      {
        title: t('pages.system.configCenter.notification.column.scene'),
        dataIndex: 'scene',
        minWidth: 200,
        uniTableRemainderFlex: true,
        ellipsis: true,
      },
      {
        title: t('pages.system.configCenter.notification.column.document'),
        dataIndex: 'trigger_document',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        ellipsis: true,
        valueType: 'select',
        fieldProps: {
          options: notificationDocumentOptions,
          showSearch: true,
        },
        render: (_: unknown, row) => row.document,
      },
      {
        title: t('pages.system.configCenter.notification.column.template'),
        dataIndex: 'template',
        width: 220,
        minWidth: 160,
        uniTableKeepWidth: true,
        ellipsis: true,
      },
      {
        title: t('pages.system.configCenter.notification.column.action'),
        dataIndex: 'trigger_action',
        width: 140,
        minWidth: 120,
        uniTableKeepWidth: true,
        ellipsis: true,
        valueType: 'select',
        fieldProps: {
          options: notificationActionSearchOptions,
          showSearch: true,
        },
        render: (_: unknown, row) => row.action,
      },
      {
        title: t('pages.system.configCenter.notification.column.channels'),
        dataIndex: 'channels',
        width: 180,
        minWidth: 140,
        uniTableKeepWidth: true,
        ellipsis: true,
      },
      {
        title: t('pages.system.configCenter.notification.column.recipients'),
        dataIndex: 'recipients',
        width: 220,
        minWidth: 160,
        uniTableKeepWidth: true,
        ellipsis: true,
      },
      {
        title: t('common.status'),
        dataIndex: 'enabled',
        width: 90,
        valueType: 'select',
        valueEnum: {
          true: { text: t('common.enabled'), status: 'Success' },
          false: {
            text: t('pages.system.configCenter.notification.status.disabled'),
            status: 'Default',
          },
        },
        render: (_: unknown, row: { enabled: boolean }) =>
          renderSystemActiveTag(
            t,
            row.enabled,
            'common.enabled',
            'pages.system.configCenter.notification.status.disabled',
          ),
      },
      {
        title: t('common.actions'),
        key: 'actions',
        width: 220,
        fixed: 'right' as const,
        hideInSearch: true,
        render: (_: unknown, row: { id: string }) => {
          const actions: React.ReactNode[] = [
            <Button {...rowActionKind('read')} key="detail" onClick={() => handleViewNotificationRule(row as never)}>
              {t('common.detail')}
            </Button>,
            <Button {...rowActionKind('update')} key="edit" onClick={() => handleEditNotificationRule(row as never)}>
              {t('common.edit')}
            </Button>,
            <ActionConfirmPopconfirm
              title={t('pages.system.configCenter.notification.modal.deleteTitle')}
              description={t('pages.system.configCenter.notification.modal.deleteConfirm')}
              onConfirm={() => executeDeleteNotificationRule(row)}
            >
              <Button {...rowActionKind('delete')} key="delete" onClick={(e) => e.stopPropagation()}>
                {t('common.delete')}
              </Button>
            </ActionConfirmPopconfirm>,
          ];
          return actions;
        },
      },
    ],
    [t, notificationDocumentOptions, notificationActionSearchOptions],
  );

  useEffect(() => {
    if (!notificationModalOpen || channelOptions.length === 0) return;
    const form = notificationFormRef.current;
    if (!form) return;
    const current = toArrayValue(form.getFieldValue('channels'));
    const next =
      current.length > 0
        ? normalizeNotificationChannelRefs(current, channelOptions)
        : defaultChannelValues;
    const sorted = (arr: string[]) => [...arr].map(String).sort().join(',');
    if (sorted(current) !== sorted(next)) {
      form.setFieldValue('channels', next);
    }
  }, [notificationModalOpen, channelOptions, defaultChannelValues]);

  const embedInConfigCenter = !showPageHeader;

  const notificationRulesTable = (
    <>
      {businessConfigError ? (
        <Paragraph type="danger" style={{ marginBottom: 12, flexShrink: 0 }}>
          {(businessConfigErr as Error)?.message ||
            t('pages.system.configCenter.notification.loadFailed')}
        </Paragraph>
      ) : null}
      <UniTable
        columnPersistenceId="notification-rules.config-center-r02"
        permissionResource="system:config-center"
        actionRef={notificationTableActionRef}
        tanstackQuery={{ enabled: false }}
        rowKey="id"
        fillViewportBody={embedInConfigCenter}
        loading={loading || isFetching}
        pagination={{ pageSize: 20 }}
        showFuzzySearch
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
        fuzzySearchPlaceholder={t('pages.system.configCenter.notification.searchPlaceholder')}
        options={false}
        enableRowSelection
        showCreateButton={hasDocumentOptions}
        createButtonText={t('pages.system.configCenter.notification.create')}
        showDeleteButton
        onDelete={handleBatchDeleteNotificationRules}
        deleteConfirmTitle={t('pages.system.configCenter.notification.modal.batchDeleteTitle')}
        deleteConfirmDescription={(count) =>
          t('common.confirmBatchDeleteContent', { count })
        }
        toolBarActionsAfterBatch={
          showPresetButton
            ? [
                <Button
                  {...rowActionKind('import')}
                  key="load-presets"
                  icon={toolbarLoadPresetIcon()}
                  loading={loadingPresets}
                  onClick={() => void handleLoadPresets()}
                >
                  {t('pages.system.configCenter.notification.preset.button')}
                </Button>,
              ]
            : []
        }
        onCreate={() => {
          notificationFormRef.current?.resetFields?.();
          setNotificationModalInitialValues({ channels: defaultChannelValues });
          setNotificationModalMode('create');
          setEditingNotificationRuleId(null);
          setNotificationModalOpen(true);
        }}
        columns={notificationTableColumns}
        request={async (_params, _sort, _filter, searchFormValues) => {
          const rows = notificationRuleRows as NotificationRuleTableRow[];
          const filtered = filterNotificationRuleRows(rows, searchFormValues);
          return {
            data: filtered,
            success: true,
            total: filtered.length,
          };
        }}
      />
    </>
  );

  return (
    <>
      {embedInConfigCenter ? (
        <div
          className="config-center-tab-layout-single-pane"
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
            height: '100%',
            minWidth: 0,
          }}
        >
          {notificationRulesTable}
        </div>
      ) : (
        <Layout
          className="config-center-tab-layout"
          style={{ minHeight: 0, height: '100%', minWidth: 0, background: 'transparent' }}
        >
          <Content
            style={{
              padding: 0,
              height: '100%',
              minHeight: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ marginBottom: 16 }}>
              <Text strong style={{ fontSize: 16 }}>
                {t('pages.system.configCenter.notification.title')}
              </Text>
              <Paragraph type="secondary" style={{ marginTop: 4 }}>
                {t('pages.system.configCenter.notification.desc')}
                {showPresetButton
                  ? ` ${t('pages.system.configCenter.notification.preset.hint')}`
                  : ''}
              </Paragraph>
            </div>
            <div className="config-center-scrollable-content">{notificationRulesTable}</div>
          </Content>
        </Layout>
      )}

      <SystemMasterDetailDrawer
        title={t('pages.system.configCenter.notification.modal.detailTitle')}
        open={detailDrawerOpen}
        onClose={() => {
          setDetailDrawerOpen(false);
          setDetailRule(null);
        }}
        detail={detailRule}
        detailColumns={notificationDetailColumns}
        extra={buildDetailDrawerEditExtra(t, Boolean(detailRule), () => {
          if (!detailRule) return;
          setDetailDrawerOpen(false);
          handleEditNotificationRule(detailRule);
        })}
      />

      <FormModalTemplate
        title={
          notificationModalMode === 'edit'
            ? t('pages.system.configCenter.notification.modal.editTitle')
            : t('pages.system.configCenter.notification.modal.createTitle')
        }
        open={notificationModalOpen}
        onClose={() => {
          setNotificationModalOpen(false);
          setNotificationModalMode('create');
          setEditingNotificationRuleId(null);
        }}
        onFinish={handleCreateNotificationRule}
        isEdit={notificationModalMode === 'edit'}
        formRef={notificationFormRef}
        width={860}
        layout="vertical"
        initialValues={notificationModalInitialValues}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <ProFormSelect
            name="trigger_document"
            label={t('pages.system.configCenter.notification.form.document')}
            rules={[{ required: true, message: t('pages.system.configCenter.notification.form.documentRequired') }]}
            options={notificationDocumentOptions}
          />
          <ProFormDependency name={['trigger_document']}>
            {({ trigger_document }) => (
              <ProFormSelect
                name="trigger_action"
                label={t('pages.system.configCenter.notification.form.action')}
                rules={[{ required: true, message: t('pages.system.configCenter.notification.form.actionRequired') }]}
                options={getNotificationActionOptions(String(trigger_document || ''))}
                fieldProps={{
                  placeholder: trigger_document
                    ? t('pages.system.configCenter.notification.form.actionPlaceholder')
                    : t('pages.system.configCenter.notification.form.selectDocumentFirst'),
                  disabled: !trigger_document,
                }}
              />
            )}
          </ProFormDependency>
          <ProFormDependency name={['trigger_document', 'trigger_action']}>
            {({ trigger_document, trigger_action }) => {
              const validValues = (cfg.actionOptions[String(trigger_document || '')] || []).map((it) => it.value);
              if (trigger_action && !validValues.includes(trigger_action)) {
                notificationFormRef.current?.setFieldValue?.('trigger_action', undefined);
              }
              return null;
            }}
          </ProFormDependency>
          <ProFormDependency name={['trigger_document', 'trigger_action']}>
            {({ trigger_document, trigger_action }) =>
              String(trigger_document) === 'sales_order' && String(trigger_action) === 'due_soon' ? (
                <ProFormDigit
                  name="advance_days"
                  label={t('pages.system.configCenter.notification.form.advanceDays')}
                  initialValue={3}
                  min={1}
                  max={90}
                  fieldProps={{ precision: 0 }}
                  rules={[
                    {
                      required: true,
                      message: t('pages.system.configCenter.notification.form.advanceDaysRequired'),
                    },
                  ]}
                  extra={t('pages.system.configCenter.notification.form.advanceDaysHint')}
                />
              ) : null
            }
          </ProFormDependency>
          <ProFormSelect
            name="template"
            label={t('pages.system.configCenter.notification.form.template')}
            options={templateOptions}
            initialValue={templateOptions[0]?.value}
          />
          <div>
            <ProFormSelect
              name="channels"
              label={t('pages.system.configCenter.notification.form.channels')}
              extra={t('pages.system.configCenter.notification.form.channelsWecomHint')}
              mode="multiple"
              options={channelOptions}
              rules={[
                {
                  required: true,
                  type: 'array',
                  min: 1,
                  message: t('pages.system.configCenter.notification.form.channelsRequired', {
                    defaultValue: '请至少选择一个通知渠道',
                  }),
                },
              ]}
              initialValue={defaultChannelValues}
              fieldProps={{
                placeholder: t('pages.system.configCenter.notification.form.channelsPlaceholder'),
              }}
            />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <Typography.Text strong>{t('pages.system.configCenter.notification.form.designatedSection')}</Typography.Text>
          </div>
          <ProFormDependency name={['trigger_document']}>
            {({ trigger_document }) => {
              const doc = String(trigger_document || '');
              const isAppDoc = cfg.extraScopeDocuments.has(doc);
              const scopeOptions = [
                ...baseRecipientScopeOptions,
                ...(isAppDoc ? extraRecipientScopeOptions : []),
              ];
              return (
                <ProFormSelect
                  name="recipient_role_scopes"
                  label={t('pages.system.configCenter.notification.form.roles')}
                  mode="multiple"
                  options={scopeOptions}
                  initialValue={isAppDoc ? ['creator'] : ['salesman', 'follower']}
                />
              );
            }}
          </ProFormDependency>
          <ProFormSelect
            name="recipient_user_ids"
            label={
              cfg.formUserScopeOption
                ? t('pages.system.configCenter.notification.form.fixedUsers')
                : t('pages.system.configCenter.notification.form.specifiedUsers')
            }
            mode="multiple"
            debounceTime={300}
            request={async ({ keyWords }) => loadNotificationUserOptions(String(keyWords ?? ''), 'recipient_user_ids')}
            fieldProps={{
              showSearch: true,
              filterOption: false,
              placeholder: cfg.formUserScopeOption
                ? t('pages.system.configCenter.notification.form.fixedUsersPlaceholder')
                : t('pages.system.configCenter.notification.form.specifiedUsersPlaceholder'),
            }}
          />
          {cfg.formUserScopeOption ? (
            <>
              <div style={{ gridColumn: '1 / -1' }}>
                <Divider style={{ margin: '4px 0 12px' }} />
                <Typography.Text strong>{t('pages.system.configCenter.notification.form.formUserSection')}</Typography.Text>
                <Typography.Paragraph type="secondary" style={{ marginTop: 4, marginBottom: 0 }}>
                  {t('pages.system.configCenter.notification.form.formUserSectionDesc')}
                </Typography.Paragraph>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <ProFormCheckbox name="enable_form_user_notify">
                  {renderText(cfg.formUserScopeOption.labelKey, cfg.formUserScopeOption.fallback)}
                </ProFormCheckbox>
              </div>
              <ProFormDependency name={['enable_form_user_notify']}>
                {({ enable_form_user_notify }) =>
                  enable_form_user_notify ? (
                    <ProFormSelect
                      name="form_notify_default_user_ids"
                      label={t('pages.system.configCenter.notification.form.formUserDefaultUsers')}
                      mode="multiple"
                      debounceTime={300}
                      request={async ({ keyWords }) =>
                        loadNotificationUserOptions(String(keyWords ?? ''), 'form_notify_default_user_ids')
                      }
                      fieldProps={{
                        showSearch: true,
                        filterOption: false,
                        placeholder: t(
                          'pages.system.configCenter.notification.form.formUserDefaultUsersPlaceholder',
                        ),
                      }}
                    />
                  ) : null
                }
              </ProFormDependency>
            </>
          ) : null}
          <div style={{ gridColumn: '1 / -1' }}>
            <ProFormSwitch
              name="rule_enabled"
              label={t('pages.system.configCenter.notification.form.enabled')}
              initialValue={true}
            />
          </div>
        </div>
      </FormModalTemplate>
    </>
  );
};
