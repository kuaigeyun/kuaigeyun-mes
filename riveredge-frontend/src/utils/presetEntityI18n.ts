import type { TFunction } from 'i18next';

import {
  PRESET_ENTITY_CODE_SETS,
  PRESET_OPERATION_UNIQUE_NAME_TO_KEY,
  type PresetEntityKind,
} from './generated/presetEntityRegistry';
import { contributedStringList } from './appContributions';

/** 应用登记的预置实体编码（平台与官方应用的在 generated 登记表） */
const CONTRIBUTED_PRESET_ENTITY_CODE_SETS: Partial<Record<PresetEntityKind, ReadonlySet<string>>> = {
  messageTemplate: new Set(contributedStringList('presetMessageTemplateCodes')),
  printTemplate: new Set(contributedStringList('presetPrintTemplateCodes')),
};

function translateOrFallback(t: TFunction, key: string, fallback: string): string {
  const translated = t(key);
  return translated !== key ? translated : fallback;
}

export function presetEntityKey(entity: PresetEntityKind, code: string, field: 'name' | 'desc'): string {
  return `preset.${entity}.${code}.${field}`;
}

export function isPresetEntityCode(entity: PresetEntityKind, code: string | undefined | null): boolean {
  if (!code) return false;
  return (
    PRESET_ENTITY_CODE_SETS[entity].has(code) ||
    (CONTRIBUTED_PRESET_ENTITY_CODE_SETS[entity]?.has(code) ?? false)
  );
}

function resolvePresetField(
  entity: PresetEntityKind,
  code: string | undefined,
  field: 'name' | 'desc',
  fallback: string,
  t: TFunction,
): string {
  if (!code || !isPresetEntityCode(entity, code)) return fallback;
  return translateOrFallback(t, presetEntityKey(entity, code, field), fallback);
}

/**
 * 部门名称以库内真源为准（租户可改）。
 * 预设目录预览请用 `resolvePresetDepartmentCatalogName`。
 */
export function resolvePresetDepartmentName(
  record: { code?: string; name?: string | null },
  _t?: TFunction,
): string {
  return record.name ?? '';
}

/** 预设部门目录预览：按 code 走 i18n，库内业务部门勿用 */
export function resolvePresetDepartmentCatalogName(
  record: { code?: string; name?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('department', record.code, 'name', record.name ?? '', t);
}

export function resolvePresetPositionName(
  record: { code?: string; name?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('position', record.code, 'name', record.name ?? '', t);
}

export function resolvePresetRoleName(
  record: { code?: string; name?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('role', record.code, 'name', record.name ?? '', t);
}

export function resolvePresetRoleDescription(
  record: { code?: string; description?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('role', record.code, 'desc', record.description ?? '', t);
}

/** 编辑表单展示：职位/角色预设用 i18n；部门名称始终用库内值 */
export function localizedPresetFormFields(
  entity: PresetEntityKind,
  record: { code?: string; name?: string | null; description?: string | null },
  t: TFunction,
): { name: string; description?: string } {
  const name =
    entity === 'department'
      ? (record.name ?? '')
      : entity === 'position'
        ? resolvePresetPositionName(record, t)
        : resolvePresetRoleName(record, t);
  const fields: { name: string; description?: string } = { name };
  if (entity === 'role') {
    fields.description = resolvePresetRoleDescription(record, t);
  }
  return fields;
}

/**
 * 保存预设实体时勿将界面译文写回库（职位/角色名称、角色描述仍以 code + 翻译为准）。
 * 部门名称是租户可改业务字段，不在此剥离。
 */
export function omitPresetLocalizedPayloadFields(
  entity: PresetEntityKind,
  code: string | undefined | null,
  values: Record<string, unknown>,
): Record<string, unknown> {
  if (!isPresetEntityCode(entity, code)) return values;
  if (entity === 'department') return values;
  const next = { ...values };
  delete next.name;
  if (entity === 'role') {
    delete next.description;
  }
  return next;
}

export function resolvePresetApprovalProcessName(
  record: { code?: string; name?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('approvalProcess', record.code, 'name', record.name ?? '', t);
}

export function resolvePresetApprovalProcessDescription(
  record: { code?: string; description?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('approvalProcess', record.code, 'desc', record.description ?? '', t);
}

export function resolvePresetMessageTemplateName(
  record: { code?: string; name?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('messageTemplate', record.code, 'name', record.name ?? '', t);
}

export function resolvePresetMessageTemplateDescription(
  record: { code?: string; description?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('messageTemplate', record.code, 'desc', record.description ?? '', t);
}

export function resolvePresetPrintTemplateName(
  record: { code?: string; name?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('printTemplate', record.code, 'name', record.name ?? '', t);
}

export function resolvePresetPrintTemplateDescription(
  record: { code?: string; description?: string | null },
  t: TFunction,
): string {
  return resolvePresetField('printTemplate', record.code, 'desc', record.description ?? '', t);
}

export function resolvePresetOperationIndustryName(
  industryId: string | undefined,
  fallback: string,
  t: TFunction,
): string {
  return resolvePresetField('operationIndustry', industryId, 'name', fallback, t);
}

export function resolvePresetOperationIndustryDescription(
  industryId: string | undefined,
  fallback: string,
  t: TFunction,
): string {
  return resolvePresetField('operationIndustry', industryId, 'desc', fallback, t);
}

export function resolvePresetOperationNameByKey(
  presetKey: string | undefined,
  fallback: string,
  t: TFunction,
): string {
  return resolvePresetField('operation', presetKey, 'name', fallback, t);
}

/** 已加载工序（无 preset_key）：仅当名称在预设目录中唯一时可解析 */
export function resolvePresetOperationNameByName(
  name: string | undefined,
  t: TFunction,
): string {
  const raw = name ?? '';
  if (!raw) return raw;
  const presetKey = PRESET_OPERATION_UNIQUE_NAME_TO_KEY[raw];
  if (!presetKey) return raw;
  return resolvePresetOperationNameByKey(presetKey, raw, t);
}

export function resolvePresetOperationDefectName(
  code: string | undefined,
  fallback: string,
  t: TFunction,
): string {
  return resolvePresetField('operationDefect', code, 'name', fallback, t);
}
