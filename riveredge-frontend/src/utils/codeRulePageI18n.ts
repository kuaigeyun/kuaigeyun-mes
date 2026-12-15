import type { TFunction } from 'i18next';

import { CODE_RULE_PAGE_CODES } from './generated/codeRulePageRegistry';
import { contributedStringList } from './appContributions';

/** 应用登记的编码规则页面 code（平台与官方应用的在 generated 登记表） */
const CONTRIBUTED_CODE_RULE_PAGE_CODES = new Set(contributedStringList('codeRulePageCodes'));

export function isCodeRulePageCode(pageCode: string | undefined | null): boolean {
  if (!pageCode) return false;
  return CODE_RULE_PAGE_CODES.has(pageCode) || CONTRIBUTED_CODE_RULE_PAGE_CODES.has(pageCode);
}

function translateOrFallback(t: TFunction, key: string, fallback: string): string {
  const translated = t(key);
  return translated !== key ? translated : fallback;
}

function pageFieldKey(pageCode: string, field: 'pageName' | 'codeFieldLabel'): string {
  return `codeRulePage.${pageCode}.${field}`;
}

function moduleKey(moduleZh: string): string {
  return `codeRulePage.module.${moduleZh}`;
}

export function resolveCodeRulePageName(
  page: { pageCode?: string; pageName?: string | null },
  t: TFunction,
): string {
  const fallback = page.pageName ?? '';
  if (!page.pageCode || !isCodeRulePageCode(page.pageCode)) return fallback;
  return translateOrFallback(t, pageFieldKey(page.pageCode, 'pageName'), fallback);
}

export function resolveCodeRulePageCodeFieldLabel(
  page: { pageCode?: string; codeFieldLabel?: string | null },
  t: TFunction,
): string {
  const fallback = page.codeFieldLabel ?? '';
  if (!page.pageCode || !isCodeRulePageCode(page.pageCode)) return fallback;
  return translateOrFallback(t, pageFieldKey(page.pageCode, 'codeFieldLabel'), fallback);
}

export function resolveCodeRulePageModule(module: string | undefined, t: TFunction): string {
  if (!module) return '';
  return translateOrFallback(t, moduleKey(module), module);
}
