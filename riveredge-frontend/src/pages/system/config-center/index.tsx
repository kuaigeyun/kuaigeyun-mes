/**
 * 统一配置中心
 *
 * 提供「参数设置」「审核设置」「业务自动化」「消息提醒」「定时任务」等功能 Tab。
 * 每个 Tab 内部按业务模块（销售、计划、采购、生产、质量、设备、仓储）组织。
 */

import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Form, Card, Button, Space, Layout, Menu, InputNumber, ColorPicker, Typography, Spin, Switch, Select, theme, Modal } from 'antd';
import { SaveOutlined, ReloadOutlined, SettingOutlined, AuditOutlined, ControlOutlined, BellOutlined, ClockCircleOutlined } from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import { MultiTabListPageTemplate } from '../../../components/layout-templates';
import { MULTI_TAB_LIST_PAGE_CONTENT_PADDING_PX } from '../../../components/layout-templates/constants';
import { NotificationRulesPanel } from '../../../components/business-notification-rules/NotificationRulesPanel';
import { ScheduledTasksPanel } from '../../../components/scheduled-tasks/ScheduledTasksPanel';
import {
  getBusinessConfig,
  getBusinessConfigSchema,
  batchUpdateProcessParameters,
  previewInvoiceSettlementModeMigration,
} from '../../../services/businessConfig';
import {
  PARAMETER_CATEGORIES,
  AUDIT_CATEGORIES,
  FLOW_CATEGORIES,
  AUTOMATION_CATEGORIES,
  AUTOMATION_MANUAL_CREATE_DOCS_GROUP_KEY,
  type ConfigCategory,
  type ParamMeta,
} from './configTree';
import AuditSettingsPanel from './AuditSettingsPanel';
import {
  OrderedMultiselectParamControl,
  normalizePartnerPriceSourceFormValue,
} from './OrderedMultiselectParamControl';
import { TRIAL_RUN_MODE_QUERY_KEY } from '../../../hooks/useTrialRunMode';
import { DETAIL_DRAWER_FEATURES_QUERY_KEY } from '../../../hooks/useDetailDrawerFeatures';
import { NUMERIC_PRECISION_QUERY_KEY } from '../../../hooks/useNumericPrecision';
import { qualityApi } from '../../../apps/kuaizhizao/services/quality-execution';

import type { Color } from 'antd/es/color-picker';
import { getAntdModal } from '../../../utils/antdAppApis';
const { Sider, Content } = Layout;
const { Text, Paragraph } = Typography;
const { useToken } = theme;

/** 参数卡片网格列宽唯一真源（单卡与分组卡同宽） */
const PARAM_CARD_GRID_STYLE: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))',
  gap: 16,
};

/** 标题+控件一行，说明独占第二行 */
const PARAM_CARD_BODY_STYLE: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  minWidth: 0,
};
const PARAM_CARD_TITLE_ROW_STYLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
};
const PARAM_CARD_TITLE_STYLE: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
};
const PARAM_CARD_CONTROL_WRAP_STYLE: React.CSSProperties = {
  flexShrink: 0,
};
const PARAM_CARD_DESC_STYLE: React.CSSProperties = {
  fontSize: 12,
  margin: 0,
};

/** 组内紧凑开关：名称+开关并排，无单项说明时使用 */
const PARAM_GROUP_COMPACT_GRID_STYLE: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
  gap: '8px 16px',
  alignItems: 'center',
};

export const PARAM_GUIDANCE_I18N_KEY_MAP: Record<string, string> = {
  'work_order.material_shortage_block_level': 'pages.system.configCenter.param.work_order_material_shortage_block_level_guide',
  'purchase.tolerance_percentage': 'pages.system.configCenter.param.purchase_tolerance_percentage_guide',
};

export function getParamGuidanceI18nKey(paramKey: string): string | undefined {
  return PARAM_GUIDANCE_I18N_KEY_MAP[paramKey];
}

/** 质检参数：上级环节/模块关闭时禁用子项（与后端 validate_quality_business_parameters 一致） */
export function isQualityParamDisabled(paramKey: string, values: Record<string, any> | undefined): boolean {
  if (!values) return false;
  const incoming = values['quality.incoming_inspection'] !== false;
  const iqcStage = values['quality_stage.iqc_enabled'] !== false;
  const process = values['quality.process_inspection'] !== false;
  const ipqcStage = values['quality_stage.ipqc_enabled'] !== false;
  const finished = values['quality.finished_inspection'] !== false;
  const fqcStage = values['quality_stage.fqc_enabled'] !== false;
  const oqcStage = values['quality_stage.oqc_enabled'] !== false;

  if (
    paramKey === 'quality.require_incoming_inspection_for_receipt'
    || paramKey === 'quality.auto_create_iqc_on_purchase_receipt'
    || paramKey === 'quality.auto_push_purchase_receipt_after_iqc_pass'
    || paramKey === 'quality.require_incoming_inspection_for_customer_material'
  ) {
    return !(incoming && iqcStage);
  }
  if (
    paramKey === 'quality.require_fqc_before_finished_goods_receipt'
    || paramKey === 'quality.auto_create_fqc_on_last_reporting'
  ) {
    return !(finished && fqcStage);
  }
  if (
    paramKey === 'quality.auto_create_oqc_on_shipment_notice_notify'
    || paramKey === 'quality.auto_create_oqc_on_sales_delivery'
  ) {
    return !oqcStage;
  }
  return false;
}

/** 财务参数：收入/应付确认策略与自动生成开关互斥（与后端 coerce_finance_parameter_dict 一致） */
export function isFinanceParamDisabled(paramKey: string, values: Record<string, any> | undefined): boolean {
  if (!values) return false;
  const revenueRecognition = values['finance.revenue_recognition'] ?? 'on_shipment';
  const payableRecognition = values['finance.payable_recognition'] ?? 'on_receipt';

  if (paramKey === 'finance.auto_generate_receivable_from_sales_invoice') {
    return revenueRecognition !== 'on_invoice';
  }
  if (paramKey === 'finance.auto_generate_payable_from_purchase_invoice') {
    return payableRecognition !== 'on_purchase_invoice';
  }
  return false;
}

/** 从 business_config 提取 parameters 下的值到扁平 key */
function flattenBusinessParams(parameters: Record<string, Record<string, any>>): Record<string, any> {
  const flat: Record<string, any> = {};
  if (!parameters) return flat;
  for (const [cat, params] of Object.entries(parameters)) {
    if (!params || typeof params !== 'object') continue;
    for (const [key, value] of Object.entries(params)) {
      if (key === 'partner_price_source') {
        flat[`${cat}.${key}`] = normalizePartnerPriceSourceFormValue(value);
        continue;
      }
      flat[`${cat}.${key}`] = value;
    }
  }
  return flat;
}

/** 将扁平 form 值转回 business_config parameters 结构 */
function toBusinessParams(flat: Record<string, any>, bizParamKeys: string[]): Record<string, Record<string, any>> {
  const params: Record<string, Record<string, any>> = {};
  for (const key of bizParamKeys) {
    if (flat[key] === undefined) continue;
    const dot = key.indexOf('.');
    const cat = dot > 0 ? key.slice(0, dot) : key;
    const paramKey = dot > 0 ? key.slice(dot + 1) : key;
    if (!params[cat]) params[cat] = {};
    params[cat][paramKey] = flat[key];
  }
  return params;
}

type ParamRenderBlock =
  | { kind: 'section'; sectionKey: string; sectionNameKey: string; sectionDescriptionKey?: string }
  | { kind: 'single'; param: ParamMeta }
  | {
      kind: 'group';
      groupKey: string;
      groupNameKey: string;
      groupDescriptionKey?: string;
      params: ParamMeta[];
    };

/**
 * 按声明顺序构建渲染块：
 * 1) sectionKey 变化时插入通栏分区标题；
 * 2) groupKey 聚合同组参数为一张卡；无组参数保持单卡。
 */
function groupParamsForRender(params: ParamMeta[]): ParamRenderBlock[] {
  const blocks: ParamRenderBlock[] = [];
  const groupBuckets = new Map<string, ParamMeta[]>();
  let lastSectionKey = '';

  const emitSectionIfNeeded = (param: ParamMeta) => {
    const sk = param.sectionKey?.trim();
    if (!sk || sk === lastSectionKey) return;
    lastSectionKey = sk;
    blocks.push({
      kind: 'section',
      sectionKey: sk,
      sectionNameKey: param.sectionNameKey || sk,
      sectionDescriptionKey: param.sectionDescriptionKey,
    });
  };

  for (const param of params) {
    emitSectionIfNeeded(param);
    const gk = param.groupKey?.trim();
    if (!gk) {
      blocks.push({ kind: 'single', param });
      continue;
    }
    if (!groupBuckets.has(gk)) {
      const bucket: ParamMeta[] = [];
      groupBuckets.set(gk, bucket);
      blocks.push({
        kind: 'group',
        groupKey: gk,
        groupNameKey: param.groupNameKey || '',
        groupDescriptionKey: param.groupDescriptionKey,
        params: bucket,
      });
    }
    groupBuckets.get(gk)!.push(param);
  }

  return blocks.map((block) => {
    if (block.kind !== 'group') return block;
    const first = block.params[0];
    return {
      ...block,
      groupNameKey: first?.groupNameKey || '',
      groupDescriptionKey: first?.groupDescriptionKey || block.groupDescriptionKey,
    };
  });
}

const BUSINESS_CONFIG_QUERY_KEY = ['businessConfig'] as const;
const BUSINESS_CONFIG_SCHEMA_QUERY_KEY = ['businessConfigSchema'] as const;

const ConfigCenterPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { message: messageApi } = App.useApp();
  const { token } = useToken();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const tabFromUrl = searchParams.get('tab');
  const validTabs = useMemo(
    () => ['parameters', 'audit', 'automation', 'notification', 'scheduledTasks'],
    [],
  );
  // 兼容历史链接：tab=flow 归并到 parameters；已下线的 tab=graph（业务蓝图）归并到审核设置
  const normalizedInitialTab =
    tabFromUrl === 'flow' ? 'parameters' : tabFromUrl === 'graph' ? 'audit' : tabFromUrl;
  const initialTab = validTabs.includes(normalizedInitialTab || '') ? normalizedInitialTab! : 'parameters';
  const [activeMainTab, setActiveMainTab] = useState<string>(initialTab);

  const [form] = Form.useForm();
  const qualityFormValues = Form.useWatch([], form);
  const automationManualCreateAutoSubmitGlobal = Form.useWatch(
    'automation.manual_create_auto_submit',
    form,
  );
  const [saving, setSaving] = useState(false);

  // 为 4 个主 Tab 分别记录选中的侧边栏模块 ID
  const [selectedParamCat, setSelectedParamCat] = useState<string>(PARAMETER_CATEGORIES[0].id);
  const [selectedAuditCat, setSelectedAuditCat] = useState<string>(AUDIT_CATEGORIES[0].id);
  const [selectedAutoCat, setSelectedAutoCat] = useState<string>(AUTOMATION_CATEGORIES[0].id);
  const { data: bizRes, isLoading: configLoading, isFetching, refetch: refetchBusinessConfig } = useQuery({
    queryKey: BUSINESS_CONFIG_QUERY_KEY,
    queryFn: getBusinessConfig,
    staleTime: 60_000,
  });

  const { data: schemaRes } = useQuery({
    queryKey: BUSINESS_CONFIG_SCHEMA_QUERY_KEY,
    queryFn: getBusinessConfigSchema,
    staleTime: 300_000,
  });
  const loading = configLoading && !bizRes;

  const parameterImplementation = schemaRes?.parameterImplementation || {};
  const parameterControlMeta = useMemo(() => {
    const merged: Record<string, Record<string, { type?: string; min?: number; max?: number; options?: { value: string; labelKey: string }[] }>> = {};
    for (const src of [
      schemaRes?.parameterRegistryControlMeta,
      schemaRes?.processRegistryControlMeta,
    ]) {
      if (!src) continue;
      for (const [cat, keys] of Object.entries(src)) {
        merged[cat] = { ...(merged[cat] || {}), ...keys };
      }
    }
    return merged;
  }, [schemaRes?.parameterRegistryControlMeta, schemaRes?.processRegistryControlMeta]);

  const resolveParamBounds = (param: ParamMeta): { min?: number; max?: number } => {
    if (!param.sourcePath.startsWith('parameters.')) {
      return { min: param.min, max: param.max };
    }
    const parts = param.sourcePath.replace('parameters.', '').split('.');
    if (parts.length !== 2) return { min: param.min, max: param.max };
    const [cat, key] = parts;
    const meta = parameterControlMeta[cat]?.[key];
    return {
      min: param.min ?? meta?.min,
      max: param.max ?? meta?.max,
    };
  };

  const isImplementedParam = (sourcePath: string): boolean => {
    if (!sourcePath.startsWith('parameters.')) return true;
    const parts = sourcePath.replace('parameters.', '').split('.');
    if (parts.length !== 2) return true;
    const [categoryKey, parameterKey] = parts;
    const categoryImpl = parameterImplementation[categoryKey];
    if (!categoryImpl) return true;
    return categoryImpl[parameterKey] !== false;
  };
  const mergedParameterCategories = useMemo<ConfigCategory[]>(() => {
    // 将“参数设置 + 流程设置”在同一 Tab 内融合展示，按模块合并并按 key 去重。
    const fromFlow = PARAMETER_CATEGORIES.map((c) => ({ ...c, params: [] as typeof c.params }));
    const mergedByCat = new Map<string, ConfigCategory>();
    for (const c of fromFlow) mergedByCat.set(c.id, { ...c, params: [] });
    // 原参数
    for (const c of PARAMETER_CATEGORIES) {
      const target = mergedByCat.get(c.id) || { ...c, params: [] };
      const seen = new Set(target.params.map((p) => p.key));
      for (const p of c.params) {
        if (!seen.has(p.key)) {
          target.params.push(p);
          seen.add(p.key);
        }
      }
      mergedByCat.set(c.id, target);
    }
    // 流程参数（来自 configTree 的 FLOW_CATEGORIES）
    // 这里通过 schema 实际下发的 processRegistry 动态注入会更复杂；当前沿用静态树定义并做去重。
    for (const c of FLOW_CATEGORIES) {
      const target = mergedByCat.get(c.id) || { ...c, params: [] };
      const seen = new Set(target.params.map((p) => p.key));
      for (const p of c.params) {
        if (!seen.has(p.key)) {
          target.params.push(p);
          seen.add(p.key);
        }
      }
      mergedByCat.set(c.id, target);
    }
    // 无参数的模块侧栏不挂（如设备）；通用分类始终保留
    return Array.from(mergedByCat.values()).filter(
      (c) => c.id === 'common' || c.params.length > 0,
    );
  }, []);

  const visibleAutomationCategories = useMemo(
    () => AUTOMATION_CATEGORIES.filter((c) => c.id === 'common' || c.params.length > 0),
    [],
  );

  const renderText = (key: string | undefined, fallback?: string) => {
    if (!key) return fallback || '';
    if (i18n.exists(key)) return t(key);
    return fallback || key;
  };
  const getParamGuidance = (paramKey: string): string => {
    const key = getParamGuidanceI18nKey(paramKey);
    return key ? renderText(key, '') : '';
  };

  const renderParamControl = (
    param: ParamMeta,
    switchDisabled?: boolean,
  ) => {
    const implemented = isImplementedParam(param.sourcePath);
    const disabled =
      switchDisabled ??
      (!implemented
        || isQualityParamDisabled(param.key, qualityFormValues)
        || isFinanceParamDisabled(param.key, qualityFormValues));
    const bounds = resolveParamBounds(param);
    const numberRules =
      param.type === 'number'
        ? [
            {
              validator: async (_: unknown, value: unknown) => {
                if (value === undefined || value === null || value === '') return;
                const n = Number(value);
                if (Number.isNaN(n)) throw new Error(t('common.invalidValue') || '无效数值');
                if (bounds.min !== undefined && n < bounds.min) {
                  throw new Error(`${t('common.min') || '最小值'} ${bounds.min}`);
                }
                if (bounds.max !== undefined && n > bounds.max) {
                  throw new Error(`${t('common.max') || '最大值'} ${bounds.max}`);
                }
              },
            },
          ]
        : undefined;
    return (
      <Form.Item
        name={[param.key]}
        noStyle
        rules={numberRules}
        valuePropName={param.type === 'boolean' ? 'checked' : undefined}
        getValueFromEvent={
          param.type === 'color'
            ? (c: Color) => (typeof c?.toHexString === 'function' ? c.toHexString() : c)
            : undefined
        }
      >
        {param.type === 'boolean' ? <Switch disabled={disabled} /> :
         param.type === 'number' ? <InputNumber size="medium" min={bounds.min} max={bounds.max} style={{ width: 120 }} disabled={!implemented} /> :
         param.type === 'select' ? <Select size="medium" options={param.selectOptions?.map(o => ({ value: o.value, label: renderText(o.labelKey, o.value) }))} style={{ minWidth: 160, maxWidth: 280 }} disabled={!implemented} /> :
         param.type === 'multiselect' ? (
           <Select
             mode="multiple"
             size="medium"
             allowClear
             options={param.selectOptions?.map(o => ({ value: o.value, label: renderText(o.labelKey, o.value) }))}
             style={{ minWidth: 160, maxWidth: 280 }}
             disabled={!implemented}
           />
         ) :
         param.type === 'ordered_multiselect' ? (
           <OrderedMultiselectParamControl
             options={param.selectOptions ?? []}
             disabled={disabled || !implemented}
             renderLabel={renderText}
           />
         ) :
         param.type === 'tags' ? (
           <Select
             mode="tags"
             size="medium"
             tokenSeparators={[',', ' ']}
             style={{ minWidth: 160, maxWidth: 280 }}
             disabled={!implemented}
           />
         ) :
         param.type === 'color' ? <ColorPicker showText disabled={!implemented} /> : null}
      </Form.Item>
    );
  };

  const renderParamBody = (param: ParamMeta, switchDisabled?: boolean) => {
    const description = renderText(param.descriptionKey, '');
    const guidance = getParamGuidance(param.key);
    return (
      <div style={PARAM_CARD_BODY_STYLE}>
        <div style={PARAM_CARD_TITLE_ROW_STYLE}>
          <Text strong style={PARAM_CARD_TITLE_STYLE}>{renderText(param.nameKey, param.key)}</Text>
          <div style={PARAM_CARD_CONTROL_WRAP_STYLE}>{renderParamControl(param, switchDisabled)}</div>
        </div>
        {description ? (
          <Paragraph type="secondary" style={PARAM_CARD_DESC_STYLE}>{description}</Paragraph>
        ) : null}
        {guidance ? (
          <Paragraph type="secondary" style={PARAM_CARD_DESC_STYLE}>{guidance}</Paragraph>
        ) : null}
      </div>
    );
  };

  useEffect(() => {
    const tVal = searchParams.get('tab');
    const normalized = tVal === 'flow' ? 'parameters' : tVal;
    if (normalized && validTabs.includes(normalized) && activeMainTab !== normalized) setActiveMainTab(normalized);
    const moduleId = searchParams.get('module');
    if (moduleId) {
      setSelectedParamCat(moduleId);
      setSelectedAutoCat(moduleId);
    }
  }, [searchParams, activeMainTab, validTabs]);

  // 空分类已从侧栏剔除后，若当前选中不在可见列表，回落到首项
  useEffect(() => {
    if (!mergedParameterCategories.some((c) => c.id === selectedParamCat)) {
      setSelectedParamCat(mergedParameterCategories[0]?.id || 'common');
    }
  }, [mergedParameterCategories, selectedParamCat]);

  useEffect(() => {
    if (!visibleAutomationCategories.some((c) => c.id === selectedAutoCat)) {
      setSelectedAutoCat(visibleAutomationCategories[0]?.id || 'common');
    }
  }, [visibleAutomationCategories, selectedAutoCat]);

  useEffect(() => {
    const initialValues = flattenBusinessParams(bizRes?.parameters || {});
    form.setFieldsValue(initialValues);
    void qualityApi.stageToggles.get().then((toggles) => {
      form.setFieldsValue({
        'quality_stage.iqc_enabled': toggles.iqc_enabled,
        'quality_stage.ipqc_enabled': toggles.ipqc_enabled,
        'quality_stage.fqc_enabled': toggles.fqc_enabled,
        'quality_stage.oqc_enabled': toggles.oqc_enabled,
      });
    }).catch(() => {});
  }, [bizRes, form]);

  const handleSave = async (categories: ConfigCategory[]) => {
    try {
      await form.validateFields();
      const values = form.getFieldsValue(true);
      setSaving(true);

      const bizKeys: string[] = [];
      for (const cat of categories) {
        for (const param of cat.params) {
          if (param.source === 'business_config' && isImplementedParam(param.sourcePath)) {
            bizKeys.push(param.key);
          }
        }
      }

      const bizParams = toBusinessParams(values, bizKeys);
      if (Object.keys(bizParams).length > 0) {
        let migrateOppositeInvoices = false;
        const prevMode = bizRes?.parameters?.finance?.invoice_settlement_mode;
        const nextMode = bizParams?.finance?.invoice_settlement_mode;
        if (
          nextMode != null &&
          String(nextMode) !== String(prevMode ?? 'summary')
        ) {
          const preview = await previewInvoiceSettlementModeMigration(String(nextMode));
          if (preview.needs_migration) {
            const confirmed = await new Promise<boolean>((resolve) => {
              getAntdModal().confirm({
                title: t('pages.system.configCenter.invoiceSettlementMigrate.title'),
                content: (
                  <div>
                    <Paragraph>
                      {t('pages.system.configCenter.invoiceSettlementMigrate.body', {
                        purchase: preview.purchase_opposite_count,
                        sales: preview.sales_opposite_count,
                      })}
                    </Paragraph>
                    <Paragraph type="secondary">
                      {t('pages.system.configCenter.invoiceSettlementMigrate.hint')}
                    </Paragraph>
                  </div>
                ),
                okText: t('pages.system.configCenter.invoiceSettlementMigrate.ok'),
                cancelText: t('common.cancel'),
                onOk: () => resolve(true),
                onCancel: () => resolve(false),
              });
            });
            if (!confirmed) {
              return;
            }
            migrateOppositeInvoices = true;
          }
        }
        await batchUpdateProcessParameters({
          parameters: bizParams,
          migrate_opposite_invoices: migrateOppositeInvoices,
        });
      }

      const stageFieldMap: Record<string, keyof import('../../../apps/kuaizhizao/services/quality-execution').QualityInspectionStageToggles> = {
        'quality_stage.iqc_enabled': 'iqc_enabled',
        'quality_stage.ipqc_enabled': 'ipqc_enabled',
        'quality_stage.fqc_enabled': 'fqc_enabled',
        'quality_stage.oqc_enabled': 'oqc_enabled',
      };
      const stageUpdate: Partial<import('../../../apps/kuaizhizao/services/quality-execution').QualityInspectionStageToggles> = {};
      for (const cat of categories) {
        for (const param of cat.params) {
          if (param.source !== 'quality_stage_toggle') continue;
          const apiKey = stageFieldMap[param.key];
          if (apiKey && param.key in values) {
            stageUpdate[apiKey] = Boolean(values[param.key]);
          }
        }
      }
      if (Object.keys(stageUpdate).length > 0) {
        await qualityApi.stageToggles.update(stageUpdate);
      }
      messageApi.success(t('common.saveSuccess'));
      await refetchBusinessConfig();
      await queryClient.invalidateQueries({ queryKey: TRIAL_RUN_MODE_QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: DETAIL_DRAWER_FEATURES_QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: NUMERIC_PRECISION_QUERY_KEY });
    } catch (error: any) {
      if (error?.errorFields?.length) {
        const first = error.errorFields[0]?.errors?.[0];
        messageApi.error(first || t('common.saveFailed'));
      } else {
        messageApi.error(error?.message || t('common.saveFailed'));
      }
    } finally {
      setSaving(false);
    }
  };

  const renderTabContent = (
    categories: ConfigCategory[],
    selectedCatId: string,
    onSelectCat: (id: string) => void,
    tabKind?: 'automation',
  ) => {
    const currentCat = categories.find(c => c.id === selectedCatId) || categories[0];

    return (
      <Layout className="config-center-tab-layout" style={{ minHeight: 0, height: '100%', minWidth: 0, background: 'transparent' }}>
        <Sider
          width={200}
          className="config-center-category-sider"
          style={{ background: token.colorBgContainer }}
        >
          <Menu
            selectedKeys={[selectedCatId]}
            mode="inline"
            style={{ border: 'none', background: 'transparent' }}
            items={categories.map(c => ({ key: c.id, label: renderText(c.nameKey, c.id) }))}
            onClick={({ key }) => onSelectCat(key)}
          />
        </Sider>
        <Content
          style={{
            padding: `0 ${MULTI_TAB_LIST_PAGE_CONTENT_PADDING_PX}px ${MULTI_TAB_LIST_PAGE_CONTENT_PADDING_PX}px ${MULTI_TAB_LIST_PAGE_CONTENT_PADDING_PX}px`,
            height: '100%',
            minHeight: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div className="config-center-scrollable-content">
            <div style={{ marginBottom: 16 }}>
              <Text strong style={{ fontSize: 16 }}>{renderText(currentCat.nameKey, currentCat.id)}</Text>
              {currentCat.descriptionKey && <Paragraph type="secondary" style={{ marginTop: 4 }}>{renderText(currentCat.descriptionKey, '')}</Paragraph>}
            </div>

            <Spin spinning={loading}>
                  <Form
                    form={form}
                    layout="vertical"
                    onValuesChange={(changedValues) => {
                      if (
                        changedValues['quality.require_incoming_inspection_for_receipt'] === true
                        && !form.getFieldValue('quality.auto_create_iqc_on_purchase_receipt')
                      ) {
                        getAntdModal().confirm({
                          title: t('pages.system.configCenter.quality.gateRecommendAutoIqcTitle'),
                          content: t('pages.system.configCenter.quality.gateRecommendAutoIqcContent'),
                          okText: t('pages.system.configCenter.quality.gateRecommendAutoIqcEnableBoth'),
                          cancelText: t('pages.system.configCenter.quality.gateRecommendAutoIqcSkip'),
                          onOk: () => form.setFieldValue('quality.auto_create_iqc_on_purchase_receipt', true),
                        });
                      }
                    }}
                  >
                    <div style={PARAM_CARD_GRID_STYLE}>
                      {groupParamsForRender(
                        currentCat.params.filter((param) => {
                          if (
                            param.source !== 'quality_stage_toggle'
                            && !isImplementedParam(param.sourcePath)
                          ) {
                            return false;
                          }
                          if (
                            tabKind === 'automation'
                            && param.groupKey === AUTOMATION_MANUAL_CREATE_DOCS_GROUP_KEY
                            && automationManualCreateAutoSubmitGlobal === true
                          ) {
                            return false;
                          }
                          return true;
                        }),
                      ).map((block) => {
                        if (block.kind === 'section') {
                          const { sectionKey, sectionNameKey, sectionDescriptionKey } = block;
                          return (
                            <div
                              key={`section:${sectionKey}`}
                              style={{
                                gridColumn: '1 / -1',
                                marginTop: 12,
                                marginBottom: 4,
                                padding: '12px 14px',
                                borderRadius: token.borderRadiusLG,
                              }}
                            >
                              <Text strong style={{ fontSize: 14, color: token.colorPrimary }}>
                                {renderText(sectionNameKey, sectionKey)}
                              </Text>
                              {sectionDescriptionKey ? (
                                <Paragraph
                                  type="secondary"
                                  style={{ fontSize: 12, margin: '4px 0 0', color: token.colorTextSecondary }}
                                >
                                  {renderText(sectionDescriptionKey, '')}
                                </Paragraph>
                              ) : null}
                            </div>
                          );
                        }

                        if (block.kind === 'group') {
                          const { groupKey, groupNameKey, groupDescriptionKey, params } = block;
                          const hasGroupTitle = Boolean(groupNameKey?.trim());
                          const hasGroupDesc = Boolean(groupDescriptionKey?.trim());
                          const compactBooleans =
                            params.length > 0
                            && params.every(
                              (p) => p.type === 'boolean' && !String(p.descriptionKey || '').trim(),
                            );
                          // 外层占满一行；紧凑布尔组用细列并排，其余保持纵向
                          return (
                            <div key={groupKey} style={{ gridColumn: '1 / -1' }}>
                              <Card
                                size="small"
                                title={
                                  hasGroupTitle || hasGroupDesc ? (
                                    <div>
                                      {hasGroupTitle ? (
                                        <Text strong>{renderText(groupNameKey, groupKey)}</Text>
                                      ) : null}
                                      {hasGroupDesc ? (
                                        <Paragraph
                                          type="secondary"
                                          style={{
                                            fontSize: 12,
                                            margin: hasGroupTitle ? '4px 0 0' : 0,
                                          }}
                                        >
                                          {renderText(groupDescriptionKey!, '')}
                                        </Paragraph>
                                      ) : null}
                                    </div>
                                  ) : undefined
                                }
                              >
                                <div
                                  style={
                                    compactBooleans
                                      ? PARAM_GROUP_COMPACT_GRID_STYLE
                                      : { display: 'flex', flexDirection: 'column', gap: 12 }
                                  }
                                >
                                  {params.map((param) => (
                                    <div key={param.key}>{renderParamBody(param)}</div>
                                  ))}
                                </div>
                              </Card>
                            </div>
                          );
                        }

                        const param = block.param;
                        return (
                          <Card key={param.key} size="small">
                            {renderParamBody(param)}
                          </Card>
                        );
                      })}
                    </div>
                  </Form>
                </Spin>

            <Space style={{ marginTop: 24 }}>
              <Button icon={<ReloadOutlined />} onClick={() => refetchBusinessConfig()} loading={isFetching}>{t('common.refresh')}</Button>
              <Button type="primary" icon={<SaveOutlined />} onClick={() => handleSave(categories)} loading={saving}>{t('common.save')}</Button>
            </Space>
          </div>
        </Content>
      </Layout>
    );
  };

  const renderNotificationTab = () => <NotificationRulesPanel showPageHeader={false} />;

  const renderScheduledTasksTab = () => <ScheduledTasksPanel showPageHeader={false} />;

  return (
    <MultiTabListPageTemplate
      className="config-center-page"
      activeTabKey={activeMainTab}
      onTabChange={setActiveMainTab}
      tabs={[
        { key: 'parameters', label: <Space><SettingOutlined />{t('pages.system.configCenter.tabParameters')}</Space>, children: renderTabContent(mergedParameterCategories, selectedParamCat, setSelectedParamCat) },
        { key: 'audit', label: <Space><AuditOutlined />{t('pages.system.configCenter.tabAudit')}</Space>, children: <AuditSettingsPanel selectedCatId={selectedAuditCat} onSelectCat={setSelectedAuditCat} /> },
        { key: 'automation', label: <Space><ControlOutlined />{t('pages.system.configCenter.tabAutomation')}</Space>, children: renderTabContent(visibleAutomationCategories, selectedAutoCat, setSelectedAutoCat, 'automation') },
        { key: 'notification', label: <Space><BellOutlined />{t('pages.system.configCenter.notification.title')}</Space>, children: renderNotificationTab() },
        { key: 'scheduledTasks', label: <Space><ClockCircleOutlined />{t('pages.system.configCenter.scheduledTasks.title')}</Space>, children: renderScheduledTasksTab() },
      ]}
    />
  );
};

export default ConfigCenterPage;
