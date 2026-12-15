/**
 * 应用对通用界面的登记（前端侧的登记入口）。
 *
 * 通用界面只带平台与官方应用自带的条目；应用自己的条目由应用在 `apps/<code>/platform.ts`
 * 默认导出一份登记，这里按约定路径在构建时发现（未 compose 的应用不进构建产物）。
 * 登记文件只放数据与返回 Promise 的懒加载函数：不要在 platform.ts 里静态 import 应用的服务代码
 * （会跟着进启动主图），也不要 import 回本文件以外的通用模块（会形成环）。
 */

import type { TemplateSchema } from '../config/printTemplateSchemas';

export type AppNotificationDocumentOption = { value: string; labelKey: string; fallback: string };

export type AppNotificationRulePresetsLoadResult = {
  created: number;
  total_rules: number;
  skipped_missing_template?: number;
};

export type AppPlatformContribution = {
  appCode: string;
  /** 应用在 manifest 里的默认名称（简体 / 繁体等）：库里还是这些名字时视为未改名，展示走 locale */
  appDisplayNameAliases?: readonly string[];
  /** 菜单路径（应用内相对路径）→ 文案键：路径与文案键命名不一致的菜单由应用自己登记 */
  menuPathTitleKeys?: Record<string, string>;
  /** 业务附件 category → 文案 i18n 键 / 功能页路径（文件管理侧栏「附件」子文件夹） */
  fileUploadCategories?: {
    i18nKeys: Record<string, string>;
    menuPaths: Record<string, string>;
  };
  /** 打印单据类型 → 预置模板编码（打印模板设计器的单据类型下拉） */
  printDocumentTemplateCodes?: Record<string, string>;
  /** 应用自带打印单据的变量 schema（设计器里的变量提示），键为单据类型 */
  printTemplateSchemas?: Record<string, TemplateSchema>;
  /** 完整权限码 → 动作文案 i18n 键（动作名不是标准动作的权限） */
  permissionCodeLabelI18nKeys?: Record<string, string>;
  /** 与生命周期列同款处理的列表列键（右固定 / 定宽居中） */
  uniTableLifecycleColumnKeys?: readonly string[];
  /** 消息提醒扩展：单据 / 动作 / 额外收件范围 / 预设加载 */
  notificationRules?: {
    documentOptions: readonly AppNotificationDocumentOption[];
    actionOptions: Record<string, Array<{ value: string; labelKey: string; fallback: string }>>;
    extraRecipientScopes?: Array<{ value: string; labelKey: string; fallback: string }>;
    loadPresets?: () => Promise<AppNotificationRulePresetsLoadResult>;
  };
  /** 外部合作方用户的维度 → 参照资源键（供应商 / 客户两个维度由平台自带） */
  partnerDimensionResources?: Record<string, string>;
  /** 模块中心富帮助的模块 key（文案在 help.moduleCenter.{key}.*） */
  moduleCenterHelpKeys?: readonly string[];
  /** 编码规则页面 code（页面名 / 编码字段名走 codeRulePage.{code}.* 文案） */
  codeRulePageCodes?: readonly string[];
  /** 应用自带的预置消息模板 / 打印模板编码（预置实体按 i18n 展示） */
  presetMessageTemplateCodes?: readonly string[];
  presetPrintTemplateCodes?: readonly string[];
  /** 数据权限「自定义范围」默认载荷：资源键命中第一条规则即用它 */
  dataPolicyCustomPayloadRules?: ReadonlyArray<{
    resourcePattern: RegExp;
    payload: Record<string, unknown>;
  }>;
};

const contributionModules = import.meta.glob('../apps/*/platform.ts', {
  eager: true,
  import: 'default',
}) as Record<string, AppPlatformContribution | undefined>;

const byAppCode = new Map<string, AppPlatformContribution>();
for (const contribution of Object.values(contributionModules)) {
  if (contribution?.appCode) {
    byAppCode.set(contribution.appCode, contribution);
  }
}

/** 已登记的应用贡献 */
export const APP_CONTRIBUTIONS: readonly AppPlatformContribution[] = [...byAppCode.values()];

type StringRecordField =
  | 'printDocumentTemplateCodes'
  | 'permissionCodeLabelI18nKeys'
  | 'partnerDimensionResources';

type StringListField =
  | 'uniTableLifecycleColumnKeys'
  | 'moduleCenterHelpKeys'
  | 'codeRulePageCodes'
  | 'presetMessageTemplateCodes'
  | 'presetPrintTemplateCodes';

/** 应用登记的 manifest 默认名称，键为 `app_code|名称` */
export function contributedAppDisplayNameAliases(): ReadonlySet<string> {
  const merged = new Set<string>();
  for (const contribution of APP_CONTRIBUTIONS) {
    for (const alias of contribution.appDisplayNameAliases || []) {
      merged.add(`${contribution.appCode}|${alias}`);
    }
  }
  return merged;
}

/** 应用登记的「应用内相对菜单路径 → 文案键」，键为 `app_code/相对路径`（路径只在应用内唯一） */
export function contributedMenuPathTitleKeys(): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const contribution of APP_CONTRIBUTIONS) {
    const records = contribution.menuPathTitleKeys;
    if (!records) continue;
    const scoped: Record<string, string> = {};
    for (const [relativePath, titleKey] of Object.entries(records)) {
      scoped[`${contribution.appCode}/${relativePath}`] = titleKey;
    }
    assignNoClobber(merged, scoped, 'menuPathTitleKeys', contribution.appCode);
  }
  return merged;
}

/** 汇总所有应用的同一类「键 → 值」登记；不同应用登记同一个键直接抛错（登记期错误要在启动时暴露） */
export function contributedStringRecord(field: StringRecordField): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const contribution of APP_CONTRIBUTIONS) {
    const records = contribution[field];
    if (records) assignNoClobber(merged, records, field, contribution.appCode);
  }
  return merged;
}

/** 汇总所有应用的同一类字符串清单（保持登记顺序） */
export function contributedStringList(field: StringListField): string[] {
  const merged: string[] = [];
  for (const contribution of APP_CONTRIBUTIONS) {
    const items = contribution[field];
    if (items) merged.push(...items);
  }
  return merged;
}

/** 业务附件登记（文案键 / 功能页路径各自合并；不同应用登记同一个 category 直接抛错） */
export function contributedFileUploadCategories(): {
  i18nKeys: Record<string, string>;
  menuPaths: Record<string, string>;
} {
  const i18nKeys: Record<string, string> = {};
  const menuPaths: Record<string, string> = {};
  for (const contribution of APP_CONTRIBUTIONS) {
    const categories = contribution.fileUploadCategories;
    if (!categories) continue;
    assignNoClobber(i18nKeys, categories.i18nKeys, 'fileUploadCategories.i18nKeys', contribution.appCode);
    assignNoClobber(menuPaths, categories.menuPaths, 'fileUploadCategories.menuPaths', contribution.appCode);
  }
  return { i18nKeys, menuPaths };
}

function assignNoClobber(
  target: Record<string, string>,
  source: Record<string, string>,
  label: string,
  appCode: string,
): void {
  for (const [key, value] of Object.entries(source)) {
    if (key in target) {
      throw new Error(`应用登记冲突：${label}.${key} 被 ${appCode} 重复登记`);
    }
    target[key] = value;
  }
}

/** 把应用登记合并到平台自带的键值表之后；应用登记了平台已有的键直接抛错 */
export function mergeWithPlatformRecord(
  platform: Record<string, string>,
  contributed: Record<string, string>,
  label: string,
): Record<string, string> {
  const merged: Record<string, string> = { ...platform };
  assignNoClobber(merged, contributed, label, '应用');
  return merged;
}

/** 汇总所有应用的打印单据变量 schema；不同应用登记同一个单据类型直接抛错 */
export function contributedPrintTemplateSchemas(): Record<string, TemplateSchema> {
  const merged: Record<string, TemplateSchema> = {};
  for (const contribution of APP_CONTRIBUTIONS) {
    const schemas = contribution.printTemplateSchemas;
    if (!schemas) continue;
    for (const [type, schema] of Object.entries(schemas)) {
      if (type in merged) {
        throw new Error(`应用登记冲突：printTemplateSchemas.${type} 被 ${contribution.appCode} 重复登记`);
      }
      merged[type] = schema;
    }
  }
  return merged;
}

/** 已登记消息提醒扩展的应用（保持登记顺序） */
export function contributedNotificationRules(): Array<{
  appCode: string;
  rules: NonNullable<AppPlatformContribution['notificationRules']>;
}> {
  const result: Array<{ appCode: string; rules: NonNullable<AppPlatformContribution['notificationRules']> }> = [];
  for (const contribution of APP_CONTRIBUTIONS) {
    if (contribution.notificationRules) {
      result.push({ appCode: contribution.appCode, rules: contribution.notificationRules });
    }
  }
  return result;
}

/** 数据权限「自定义范围」默认载荷：按登记顺序取第一条命中的规则 */
export function contributedDataPolicyCustomPayload(
  resource: string,
): Record<string, unknown> | undefined {
  for (const contribution of APP_CONTRIBUTIONS) {
    for (const rule of contribution.dataPolicyCustomPayloadRules || []) {
      if (rule.resourcePattern.test(resource)) return rule.payload;
    }
  }
  return undefined;
}
