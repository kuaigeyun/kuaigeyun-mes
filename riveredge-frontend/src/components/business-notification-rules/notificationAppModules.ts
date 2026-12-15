/**
 * 已开通应用的消息提醒扩展注册（单据/动作/收件范围按 app code 挂载）
 *
 * 开源应用静态注册；其它应用在自己的 apps/<code>/platform.ts 里登记 notificationRules，
 * 经 utils/appContributions 发现：未 compose 时不进入构建产物，预设加载保持懒加载。
 */

import {
  CORE_NOTIFICATION_ACTION_OPTIONS,
  CORE_NOTIFICATION_DOCUMENT_OPTIONS,
  CORE_NOTIFICATION_RECIPIENT_SCOPES,
} from './coreNotificationRules';
import { USER_SPECIFIED_SCOPE_OPTION } from './notificationRecipientConstants';
import { contributedNotificationRules } from '../../utils/appContributions';
import { loadKuaizhizaoNotificationRulePresets } from '../../apps/kuaizhizao/services/notification-rules';

export type NotificationDocumentOption = { value: string; labelKey: string; fallback: string };

export type NotificationPresetLoader = () => Promise<{
  created: number;
  total_rules: number;
  skipped_missing_template?: number;
}>;

export type NotificationAppModule = {
  appCode: string;
  documentOptions: readonly NotificationDocumentOption[];
  actionOptions: Record<string, Array<{ value: string; labelKey: string; fallback: string }>>;
  extraRecipientScopes: Array<{ value: string; labelKey: string; fallback: string }>;
  loadPresets?: NotificationPresetLoader;
};

/** 开源应用：静态注册。其它应用：ensureNotificationAppModules 后并入。 */
export const NOTIFICATION_APP_MODULES: Record<string, NotificationAppModule> = {
  kuaizhizao: {
    appCode: 'kuaizhizao',
    documentOptions: CORE_NOTIFICATION_DOCUMENT_OPTIONS,
    actionOptions: CORE_NOTIFICATION_ACTION_OPTIONS,
    extraRecipientScopes: [],
    loadPresets: loadKuaizhizaoNotificationRulePresets,
  },
};

const CONTRIBUTED_NOTIFICATION_MODULES: NotificationAppModule[] = contributedNotificationRules().map(
  ({ appCode, rules }) => ({
    appCode,
    documentOptions: rules.documentOptions,
    actionOptions: rules.actionOptions,
    extraRecipientScopes: [...(rules.extraRecipientScopes || [])],
    loadPresets: rules.loadPresets,
  }),
);

/** 确保其它应用登记的提醒模块已合并进 NOTIFICATION_APP_MODULES（可重复调用） */
export async function ensureNotificationAppModules(): Promise<void> {
  for (const mod of CONTRIBUTED_NOTIFICATION_MODULES) {
    if (!NOTIFICATION_APP_MODULES[mod.appCode]) {
      NOTIFICATION_APP_MODULES[mod.appCode] = mod;
    }
  }
}

export function buildNotificationConfig(installedAppCodes: ReadonlySet<string>) {
  const documentOptions: NotificationDocumentOption[] = [];
  const actionOptions: Record<string, Array<{ value: string; labelKey: string; fallback: string }>> = {};
  const extraRecipientScopes: Array<{ value: string; labelKey: string; fallback: string }> = [];
  const presetLoaders: NotificationPresetLoader[] = [];
  /** 所属应用登记了额外收件范围的单据：角色范围并入该应用的额外范围，默认只选创建人 */
  const extraScopeDocuments = new Set<string>();

  for (const code of installedAppCodes) {
    const mod = NOTIFICATION_APP_MODULES[code];
    if (!mod) continue;
    documentOptions.push(...mod.documentOptions);
    Object.assign(actionOptions, mod.actionOptions);
    extraRecipientScopes.push(...mod.extraRecipientScopes);
    if (mod.loadPresets) presetLoaders.push(mod.loadPresets);
    if (mod.extraRecipientScopes.length > 0) {
      mod.documentOptions.forEach((option) => extraScopeDocuments.add(option.value));
    }
  }

  const availableDocuments = new Set(documentOptions.map((d) => d.value));
  const baseRecipientScopes = installedAppCodes.has('kuaizhizao')
    ? [...CORE_NOTIFICATION_RECIPIENT_SCOPES]
    : documentOptions.length > 0
      ? CORE_NOTIFICATION_RECIPIENT_SCOPES.filter((s) => s.value === 'creator')
      : [];

  return {
    documentOptions,
    actionOptions,
    extraRecipientScopes,
    extraScopeDocuments,
    baseRecipientScopes,
    formUserScopeOption: documentOptions.length > 0 ? USER_SPECIFIED_SCOPE_OPTION : null,
    presetLoaders,
    availableDocuments,
  };
}
