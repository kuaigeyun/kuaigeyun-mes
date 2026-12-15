import { describe, expect, it } from 'vitest';

import { APP_CONTRIBUTIONS, contributedNotificationRules } from './appContributions';
import { DOCUMENT_TYPE_TO_CODE, PRINT_TEMPLATE_SCHEMAS } from '../config/printTemplateSchemas';
import { isDocumentAttachmentCategory } from '../constants/fileUploadCategories';
import { isCodeRulePageCode } from './codeRulePageI18n';
import { translateRegisteredPathTitle } from './menuTranslation';
import { resolveAppSolarIcon } from './appSolarIcons';
import { isPresetEntityCode } from './presetEntityI18n';

describe('app contributions reach the generic consumers', () => {
  it('discovers the composed apps that ship a platform.ts', () => {
    const appCodes = APP_CONTRIBUTIONS.map((contribution) => contribution.appCode);
    expect(new Set(appCodes).size).toBe(appCodes.length);
    expect(appCodes.length).toBeGreaterThan(0);
  });

  it('keeps contributed print document types addressable by type and before the common variables', () => {
    const schemaTypes = Object.keys(PRINT_TEMPLATE_SCHEMAS);
    for (const contribution of APP_CONTRIBUTIONS) {
      for (const [documentType, templateCode] of Object.entries(contribution.printDocumentTemplateCodes || {})) {
        expect(DOCUMENT_TYPE_TO_CODE[documentType]).toBe(templateCode);
      }
      for (const documentType of Object.keys(contribution.printTemplateSchemas || {})) {
        expect(PRINT_TEMPLATE_SCHEMAS[documentType]).toBeDefined();
        expect(schemaTypes.indexOf(documentType)).toBeLessThan(schemaTypes.indexOf('common'));
      }
    }
  });

  it('exposes contributed attachment categories, code-rule pages and preset template codes', () => {
    for (const contribution of APP_CONTRIBUTIONS) {
      for (const category of Object.keys(contribution.fileUploadCategories?.i18nKeys || {})) {
        expect(isDocumentAttachmentCategory(category)).toBe(true);
      }
      for (const pageCode of contribution.codeRulePageCodes || []) {
        expect(isCodeRulePageCode(pageCode)).toBe(true);
      }
      for (const code of contribution.presetMessageTemplateCodes || []) {
        expect(isPresetEntityCode('messageTemplate', code)).toBe(true);
      }
      for (const code of contribution.presetPrintTemplateCodes || []) {
        expect(isPresetEntityCode('printTemplate', code)).toBe(true);
      }
    }
  });

  it('translates a menu path through the key the app registered for it', () => {
    // 只把应用登记的文案键译成标记，其余键原样返回（原样返回 = 未命中）
    const registeredKeys = new Set(
      APP_CONTRIBUTIONS.flatMap((contribution) =>
        Object.values(contribution.menuPathTitleKeys || {}),
      ),
    );
    const translateRegistered = (key: string) => (registeredKeys.has(key) ? 'TRANSLATED' : key);
    for (const contribution of APP_CONTRIBUTIONS) {
      for (const relativePath of Object.keys(contribution.menuPathTitleKeys || {})) {
        expect(
          translateRegisteredPathTitle(`/apps/${contribution.appCode}/${relativePath}`, translateRegistered),
        ).toBe('TRANSLATED');
      }
    }
  });

  it('keeps contributed notification modules discoverable by app code', () => {
    const registered = contributedNotificationRules().map((entry) => entry.appCode);
    for (const contribution of APP_CONTRIBUTIONS) {
      if (contribution.notificationRules) {
        expect(registered).toContain(contribution.appCode);
      }
    }
  });

  it('matches manifest icon aliases regardless of letter case', () => {
    expect(resolveAppSolarIcon('smartphone', 'sample-app')).toBe('solar:smartphone-bold-duotone');
    expect(resolveAppSolarIcon('Smartphone', 'sample-app')).toBe('solar:smartphone-bold-duotone');
    expect(resolveAppSolarIcon('fileBarChart', 'sample-app')).toBe('solar:chart-2-bold-duotone');
    expect(resolveAppSolarIcon('Filebarchart', 'sample-app')).toBe('solar:chart-2-bold-duotone');
    expect(resolveAppSolarIcon('unknown-icon', 'sample-app')).toBeUndefined();
  });
});
