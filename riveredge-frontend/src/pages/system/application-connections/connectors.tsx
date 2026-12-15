/**
 * 应用连接器定义
 *
 * 预置连接器模板，用于应用连接器市场展示和快速配置
 */

import type { ReactNode } from 'react';
import {
  MessageOutlined,
  CloudOutlined,
  DatabaseOutlined,
  AppstoreOutlined,
  TeamOutlined,
  RocketOutlined,
  InteractionOutlined,
  ApartmentOutlined,
  RobotOutlined,
  CloudServerOutlined,
  HddOutlined,
  EnvironmentOutlined,
  CarOutlined,
} from '@ant-design/icons';

export type AppConnectorCategory =
  | 'collaboration'
  | 'erp'
  | 'plm'
  | 'crm'
  | 'oa'
  | 'iot'
  | 'wms'
  | 'storage'
  | 'ai'
  | 'other';

/** ERP Tab 内厂商分组（非顶层 Tab） */
export type ErpVendorGroup = 'kingdee' | 'yonyou' | 'digiwin' | 'sap' | 'other';

/** ERP 产品形态：云产品 / 传统产品 */
export type ErpDeploymentKind = 'cloud' | 'traditional';

export const ERP_VENDOR_GROUP_ORDER: ErpVendorGroup[] = [
  'kingdee',
  'yonyou',
  'digiwin',
  'sap',
  'other',
];

export const ERP_DEPLOYMENT_KIND_ORDER: ErpDeploymentKind[] = ['cloud', 'traditional'];

/** 云产品（SaaS / 云平台 / 云版） */
const ERP_CLOUD_TYPES = new Set([
  // 金蝶
  'kingdee_cosmic',
  'kingdee_xinghan',
  'kingdee_ai_suite',
  'kingdee_galaxy',
  'kingdee_xingchen',
  'kingdee_eas_cloud',
  'kingdee_kis_cloud',
  'kingdee_jingdouyun',
  // 用友
  'yonyou_yonbip',
  'yonyou_yonsuite',
  'yonyou_u8_cloud',
  'yonyou_u9_cloud',
  'yonyou_nc',
  // 鼎捷
  'digiwin_t100',
  'digiwin_e10',
  // SAP
  'sap_s4hana',
  'sap_bydesign',
  // 其他
  'oracle_netsuite',
  'oracle_fusion',
  'dynamics_365',
  'odoo',
  'inspur_gs',
  'inspur_ps',
  'chanjet_tplus',
  'erpnext',
]);

/** 金蝶苍穹 OpenAPI 族（星瀚 / AI套件 / 苍穹底座共用鉴权） */
export const KINGDEE_COSMIC_OPENAPI_TYPES = [
  'kingdee_cosmic',
  'kingdee_xinghan',
  'kingdee_ai_suite',
] as const;

export type KingdeeCosmicOpenApiType = (typeof KINGDEE_COSMIC_OPENAPI_TYPES)[number];

export function isKingdeeCosmicOpenApiType(type: string): type is KingdeeCosmicOpenApiType {
  return (KINGDEE_COSMIC_OPENAPI_TYPES as readonly string[]).includes(type);
}

/** OpenAI 兼容 LLM 应用连接类型（可多条不同 model；选用在 KU-AI → 模型设置） */
export const LLM_CONNECTION_TYPES = [
  'deepseek',
  'openai',
  'qwen',
  'zhipu',
  'moonshot',
  'siliconflow',
] as const;
export type LlmConnectionType = (typeof LLM_CONNECTION_TYPES)[number];

/** @deprecated 使用 LLM_CONNECTION_TYPES / isLlmConnectionType */
export const SITE_INTEGRATION_CONNECTOR_TYPES = LLM_CONNECTION_TYPES;
export type SiteIntegrationConnectorType = LlmConnectionType;

export function isLlmConnectionType(type: string): type is LlmConnectionType {
  return (LLM_CONNECTION_TYPES as readonly string[]).includes(type);
}

export const KUAIAI_OCR_CONNECTION_TYPE = 'kuaiai_ocr' as const;

export function isKuaiaiOcrConnectionType(type: string): boolean {
  return type === KUAIAI_OCR_CONNECTION_TYPE;
}

export const KUAIAI_WORKBUDDY_CONNECTION_TYPE = 'kuaiai_workbuddy' as const;

export function isKuaiaiWorkbuddyConnectionType(type: string): boolean {
  return type === KUAIAI_WORKBUDDY_CONNECTION_TYPE;
}

export function appConnectorTypeI18nKey(type: string): string {
  if (!type) return '';
  const tc = `type${type.charAt(0).toUpperCase()}${type.slice(1)}`;
  return `pages.system.applicationConnections.${tc}`;
}

export function getAppConnectorDefinitionByType(type: string): AppConnectorDefinition | undefined {
  return APP_CONNECTOR_DEFINITIONS.find((c) => c.type === type);
}

/** 列表/详情展示连接器类型：优先 i18n，缺失时回退 connectors 定义 name */
export function resolveAppConnectorTypeLabel(
  type: string,
  t: (key: string, options?: { defaultValue?: string }) => string,
): string {
  if (!type) return '';
  const definition = getAppConnectorDefinitionByType(type);
  const defaultValue = definition?.name ?? type;
  const key = appConnectorTypeI18nKey(type);
  if (!key) return defaultValue;
  const text = t(key, { defaultValue });
  return text === key ? defaultValue : text;
}

/** @deprecated 使用 isLlmConnectionType */
export function isSiteIntegrationConnector(type: string): type is LlmConnectionType {
  return isLlmConnectionType(type);
}

/** ready=可测连接/深对接；planned=市场占位，尚无同步或厂商 runtime */
export type ConnectorIntegrationDepth = 'ready' | 'planned';

export interface AppConnectorDefinition {
  id: string;
  name: string;
  type: string;
  category: AppConnectorCategory;
  description?: string;
  icon?: ReactNode;
  defaultConfig?: Record<string, any>;
  /** 市场卡片标题旁展示「实验室」徽章（与分类 Tag 并列） */
  marketLabBadge?: boolean;
  /** 显式覆盖；缺省由 resolveConnectorIntegrationDepth 推断 */
  integrationDepth?: ConnectorIntegrationDepth;
}

/** 已具备连接测试或入站/出站深对接的应用连接 type */
const READY_CONNECTOR_TYPES = new Set<string>([
  ...KINGDEE_COSMIC_OPENAPI_TYPES,
  'kingdee_galaxy',
  'wecom',
  'dingtalk',
  'feishu',
  ...LLM_CONNECTION_TYPES,
  KUAIAI_OCR_CONNECTION_TYPE,
  KUAIAI_WORKBUDDY_CONNECTION_TYPE,
  'amap',
  'kuaidi100',
  'kdniao',
  'rest_api',
  'webhook',
  'OAuth',
  'API',
]);

export function resolveConnectorIntegrationDepth(
  connector: Pick<AppConnectorDefinition, 'type' | 'category' | 'integrationDepth'>,
): ConnectorIntegrationDepth {
  if (connector.integrationDepth === 'ready' || connector.integrationDepth === 'planned') {
    return connector.integrationDepth;
  }
  const type = String(connector.type || '').trim();
  if (READY_CONNECTOR_TYPES.has(type)) return 'ready';
  // 数据源类不在本市场；ERP 未列入 ready 的一律规划中
  if (connector.category === 'erp') return 'planned';
  if (
    connector.category === 'collaboration' ||
    connector.category === 'ai' ||
    connector.category === 'storage'
  ) {
    return READY_CONNECTOR_TYPES.has(type) ? 'ready' : 'planned';
  }
  return 'planned';
}

export function resolveErpVendorGroup(
  connector: Pick<AppConnectorDefinition, 'id' | 'type' | 'category'>,
): ErpVendorGroup | null {
  if (connector.category !== 'erp') return null;
  const key = String(connector.type || connector.id || '').trim().toLowerCase();
  if (key.startsWith('kingdee_')) return 'kingdee';
  if (key.startsWith('yonyou_')) return 'yonyou';
  if (key.startsWith('digiwin_')) return 'digiwin';
  if (key.startsWith('sap_')) return 'sap';
  return 'other';
}

export function resolveErpDeploymentKind(
  connector: Pick<AppConnectorDefinition, 'id' | 'type' | 'category'>,
): ErpDeploymentKind | null {
  if (connector.category !== 'erp') return null;
  const key = String(connector.type || connector.id || '').trim().toLowerCase();
  return ERP_CLOUD_TYPES.has(key) ? 'cloud' : 'traditional';
}

export const APP_CONNECTOR_DEFINITIONS: AppConnectorDefinition[] = [
  // 协作（展示序：WorkBuddy → 企业微信 → 钉钉 → 飞书）
  {
    id: 'kuaiai_workbuddy',
    name: 'WorkBuddy',
    type: 'kuaiai_workbuddy',
    category: 'collaboration',
    description: '外部 Agent 经 MCP 调 Open API 只读查单',
    icon: <InteractionOutlined />,
    marketLabBadge: true,
    defaultConfig: {
      mcp_public_url: '',
      notes: '',
      tool_profile: 'read_ops_v1',
    },
  },
  {
    id: 'wecom',
    name: '企业微信',
    type: 'wecom',
    category: 'collaboration',
    description: '企业微信自建应用（登录、消息、通讯录同步）',
    icon: <MessageOutlined />,
    defaultConfig: {
      corp_id: '',
      corp_secret: '',
      agent_id: '',
      base_url: '',
      token: '',
      encoding_aes_key: '',
    },
  },
  {
    id: 'dingtalk',
    name: '钉钉',
    type: 'dingtalk',
    category: 'collaboration',
    description: '钉钉企业内部应用（Client ID / Client Secret）',
    icon: <MessageOutlined />,
    defaultConfig: { corpid: '', agent_id: '', app_key: '', app_secret: '', aes_key: '', token: '' },
  },
  {
    id: 'feishu',
    name: '飞书',
    type: 'feishu',
    category: 'collaboration',
    description: '飞书开放平台自建应用',
    icon: <MessageOutlined />,
    defaultConfig: { app_id: '', app_secret: '', encrypt_key: '', verification_token: '' },
  },
  // ERP（Tab 内按厂商 → 云产品/传统产品；各厂商内大型在前）
  // 金蝶云：苍穹 → 星瀚 → EAS Cloud → AI套件 → 星空 → 星辰 → KIS云 → 精斗云
  {
    id: 'kingdee_cosmic',
    name: '金蝶AI苍穹 OpenAPI',
    type: 'kingdee_cosmic',
    category: 'erp',
    description: '企业级 PaaS 技术底座',
    icon: <CloudOutlined />,
    defaultConfig: {
      base_url: '',
      account_id: '',
      client_id: '',
      client_secret: '',
      x_acgw_identity: '',
      username: '',
      org_number: '',
      language: 'zh_CN',
    },
  },
  {
    id: 'kingdee_xinghan',
    name: '金蝶AI星瀚',
    type: 'kingdee_xinghan',
    category: 'erp',
    description: '面向央国企及大型集团',
    icon: <CloudOutlined />,
    defaultConfig: {
      base_url: '',
      account_id: '',
      client_id: '',
      client_secret: '',
      x_acgw_identity: '',
      username: '',
      org_number: '',
      language: 'zh_CN',
    },
  },
  {
    id: 'kingdee_eas_cloud',
    name: '金蝶EAS Cloud',
    type: 'kingdee_eas_cloud',
    category: 'erp',
    description: '面向集团企业',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_id: '', app_secret: '', username: '', password: '' },
  },
  {
    id: 'kingdee_ai_suite',
    name: '金蝶AI套件',
    type: 'kingdee_ai_suite',
    category: 'erp',
    description: '面向大中型企业',
    icon: <CloudOutlined />,
    defaultConfig: {
      base_url: '',
      account_id: '',
      client_id: '',
      client_secret: '',
      x_acgw_identity: '',
      username: '',
      org_number: '',
      language: 'zh_CN',
    },
  },
  {
    id: 'kingdee_galaxy',
    name: '金蝶AI星空',
    type: 'kingdee_galaxy',
    category: 'erp',
    description: '面向中型企业',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_id: '', app_secret: '', acct_id: '', username: '', lcid: '2052' },
  },
  {
    id: 'kingdee_xingchen',
    name: '金蝶AI星辰',
    type: 'kingdee_xingchen',
    category: 'erp',
    description: '面向小微企业',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_id: '', app_secret: '', acct_id: '', lcid: '2052' },
  },
  {
    id: 'kingdee_kis_cloud',
    name: '金蝶KIS云',
    type: 'kingdee_kis_cloud',
    category: 'erp',
    description: '面向小微企业',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_id: '', app_secret: '', acct_id: '', lcid: '2052' },
  },
  {
    id: 'kingdee_jingdouyun',
    name: '金蝶精斗云',
    type: 'kingdee_jingdouyun',
    category: 'erp',
    description: '面向微型企业',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_id: '', app_secret: '', acct_id: '' },
  },
  // 金蝶传统：EAS → K/3 WISE → KIS
  {
    id: 'kingdee_eas',
    name: '金蝶EAS',
    type: 'kingdee_eas',
    category: 'erp',
    description: '面向大型集团',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', org_number: '' },
  },
  {
    id: 'kingdee_k3_wise',
    name: '金蝶K/3 WISE',
    type: 'kingdee_k3_wise',
    category: 'erp',
    description: '面向中型企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', database: '' },
  },
  {
    id: 'kingdee_kis',
    name: '金蝶KIS',
    type: 'kingdee_kis',
    category: 'erp',
    description: '面向小微企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', instance_id: '', app_secret: '' },
  },
  // 用友云：BIP → NC Cloud → U9 cloud → U8 cloud → YonSuite
  {
    id: 'yonyou_yonbip',
    name: '用友BIP',
    type: 'yonyou_yonbip',
    category: 'erp',
    description: '企业数智化商业创新平台',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '', corp_id: '', user_id: '' },
  },
  {
    id: 'yonyou_nc',
    name: '用友NC Cloud',
    type: 'yonyou_nc',
    category: 'erp',
    description: '面向大型企业',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '', corp_id: '', user_id: '' },
  },
  {
    id: 'yonyou_u9_cloud',
    name: '用友U9 cloud',
    type: 'yonyou_u9_cloud',
    category: 'erp',
    description: '面向中大型制造企业',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '', corp_id: '', user_id: '' },
  },
  {
    id: 'yonyou_u8_cloud',
    name: '用友U8 cloud',
    type: 'yonyou_u8_cloud',
    category: 'erp',
    description: '面向成长型集团',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '', corp_id: '', user_id: '' },
  },
  {
    id: 'yonyou_yonsuite',
    name: '用友YonSuite',
    type: 'yonyou_yonsuite',
    category: 'erp',
    description: '面向成长型创新企业',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '', corp_id: '', user_id: '' },
  },
  // 用友传统：NC → U9 → U8+
  {
    id: 'yonyou_nc5',
    name: '用友NC',
    type: 'yonyou_nc5',
    category: 'erp',
    description: '面向大型集团',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '', corp_id: '', user_id: '' },
  },
  {
    id: 'yonyou_u9',
    name: '用友U9',
    type: 'yonyou_u9',
    category: 'erp',
    description: '面向制造企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '', corp_id: '', user_id: '' },
  },
  {
    id: 'yonyou_u8',
    name: '用友U8+',
    type: 'yonyou_u8',
    category: 'erp',
    description: '面向成长型企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '', corp_id: '', user_id: '' },
  },
  // 鼎捷云
  {
    id: 'digiwin_t100',
    name: '鼎捷T100 AIGP',
    type: 'digiwin_t100',
    category: 'erp',
    description: '面向集团企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', company_id: '' },
  },
  {
    id: 'digiwin_e10',
    name: '鼎捷E10 AIGP',
    type: 'digiwin_e10',
    category: 'erp',
    description: '面向中大型成长企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', tenant_id: '' },
  },
  // 鼎捷传统
  {
    id: 'digiwin_yifei',
    name: '鼎捷易飞',
    type: 'digiwin_yifei',
    category: 'erp',
    description: '面向中小制造企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', company_id: '' },
  },
  {
    id: 'digiwin_yizhu',
    name: '鼎捷易助',
    type: 'digiwin_yizhu',
    category: 'erp',
    description: '面向小微企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', company_id: '' },
  },
  {
    id: 'digiwin_yituo',
    name: '鼎捷易拓',
    type: 'digiwin_yituo',
    category: 'erp',
    description: '面向中小企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', company_id: '' },
  },
  // SAP 云
  {
    id: 'sap_s4hana',
    name: 'SAP S/4HANA Cloud',
    type: 'sap_s4hana',
    category: 'erp',
    description: '面向大中型企业的云 ERP',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', client: '', username: '', password: '', language: 'ZH' },
  },
  {
    id: 'sap_bydesign',
    name: 'SAP Business ByDesign',
    type: 'sap_bydesign',
    category: 'erp',
    description: '面向成长型企业的云 ERP',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', language: 'ZH' },
  },
  // SAP 传统 / 本地
  {
    id: 'sap_s4hana_op',
    name: 'SAP S/4HANA',
    type: 'sap_s4hana_op',
    category: 'erp',
    description: '面向大中型企业的本地 ERP',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', client: '', username: '', password: '', language: 'ZH' },
  },
  {
    id: 'sap_ecc',
    name: 'SAP ECC',
    type: 'sap_ecc',
    category: 'erp',
    description: '面向大中型企业的传统 ERP',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', client: '', username: '', password: '', language: 'ZH' },
  },
  {
    id: 'sap_b1',
    name: 'SAP Business One',
    type: 'sap_b1',
    category: 'erp',
    description: '面向中小企业',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', company_db: '', username: '', password: '', language: 'ZH' },
  },
  // 其他云
  {
    id: 'oracle_fusion',
    name: 'Oracle Fusion Cloud ERP',
    type: 'oracle_fusion',
    category: 'erp',
    description: '面向大中型企业的云 ERP',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'oracle_netsuite',
    name: 'Oracle NetSuite',
    type: 'oracle_netsuite',
    category: 'erp',
    description: '面向成长型企业的云 ERP',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', account: '', consumer_key: '', consumer_secret: '', token_id: '', token_secret: '' },
  },
  {
    id: 'dynamics_365',
    name: 'Microsoft Dynamics 365',
    type: 'dynamics_365',
    category: 'erp',
    description: '面向大中型企业的云 ERP',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', tenant_id: '', client_id: '', client_secret: '' },
  },
  {
    id: 'inspur_gs',
    name: '浪潮海岳 GS Cloud',
    type: 'inspur_gs',
    category: 'erp',
    description: '面向大型企业的云 ERP',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '' },
  },
  {
    id: 'inspur_ps',
    name: '浪潮海岳 PS Cloud',
    type: 'inspur_ps',
    category: 'erp',
    description: '面向成长型企业的云 ERP',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '' },
  },
  {
    id: 'chanjet_tplus',
    name: '畅捷通T+',
    type: 'chanjet_tplus',
    category: 'erp',
    description: '面向小微企业的云产品',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '' },
  },
  {
    id: 'odoo',
    name: 'Odoo',
    type: 'odoo',
    category: 'erp',
    description: '开源企业管理套件',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', db: '', username: '', password: '' },
  },
  {
    id: 'erpnext',
    name: 'ERPNext',
    type: 'erpnext',
    category: 'erp',
    description: '开源企业管理套件',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', api_key: '', api_secret: '' },
  },
  // 其他传统
  {
    id: 'oracle_ebs',
    name: 'Oracle E-Business Suite',
    type: 'oracle_ebs',
    category: 'erp',
    description: '面向大中型企业的传统 ERP',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', responsibility: '' },
  },
  {
    id: 'grasp_huihuang',
    name: '管家婆辉煌',
    type: 'grasp_huihuang',
    category: 'erp',
    description: '面向小微企业的传统 ERP',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '' },
  },
  {
    id: 'super_erp',
    name: '速达ERP',
    type: 'super_erp',
    category: 'erp',
    description: '面向中小企业的传统 ERP',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'sunlike_erp',
    name: '天心天思ERP',
    type: 'sunlike_erp',
    category: 'erp',
    description: '面向中小企业的传统 ERP',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  // PLM
  {
    id: 'teamcenter',
    name: 'Teamcenter',
    type: 'teamcenter',
    category: 'plm',
    description: '西门子 Teamcenter',
    icon: <AppstoreOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', database: '' },
  },
  {
    id: 'windchill',
    name: 'Windchill',
    type: 'windchill',
    category: 'plm',
    description: 'PTC Windchill REST',
    icon: <AppstoreOutlined />,
    defaultConfig: { base_url: '', username: '', password: '', csrf_token: '' },
  },
  {
    id: 'caxa',
    name: 'CAXA',
    type: 'caxa',
    category: 'plm',
    description: 'CAXA 数码大方 PLM 数据服务',
    icon: <AppstoreOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'sipm',
    name: '思普 PLM',
    type: 'sipm',
    category: 'plm',
    description: '思普 PLM 开放接口',
    icon: <AppstoreOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'sanpin_plm',
    name: '三品 PLM',
    type: 'sanpin_plm',
    category: 'plm',
    description: '三品软件 PLM 系统',
    icon: <AppstoreOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'sunlike_plm',
    name: '天心天思 PLM',
    type: 'sunlike_plm',
    category: 'plm',
    description: '天心天思 PLM 管理系统',
    icon: <AppstoreOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'inteplm',
    name: '英特 PLM',
    type: 'inteplm',
    category: 'plm',
    description: '英特 PLM 数据服务',
    icon: <AppstoreOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  // CRM
  {
    id: 'xiaoshouyi',
    name: '销售易',
    type: 'xiaoshouyi',
    category: 'crm',
    description: '销售易开放 API',
    icon: <TeamOutlined />,
    defaultConfig: { base_url: '', app_id: '', app_secret: '', grant_type: 'client_credentials' },
  },
  {
    id: 'fenxiang',
    name: '纷享销客',
    type: 'fenxiang',
    category: 'crm',
    description: '纷享销客开放平台',
    icon: <TeamOutlined />,
    defaultConfig: { base_url: '', corp_id: '', corp_secret: '', app_id: '', app_secret: '' },
  },
  {
    id: 'salesforce',
    name: 'Salesforce',
    type: 'salesforce',
    category: 'crm',
    description: 'Salesforce CRM',
    icon: <TeamOutlined />,
    defaultConfig: {
      base_url: 'https://login.salesforce.com',
      client_id: '',
      client_secret: '',
      username: '',
      password: '',
      security_token: '',
    },
  },
  {
    id: 'qidian',
    name: '腾讯企点',
    type: 'qidian',
    category: 'crm',
    description: '腾讯企点 CRM API',
    icon: <TeamOutlined />,
    defaultConfig: { app_id: '', app_secret: '' },
  },
  {
    id: 'supra_crm',
    name: '超兔 CRM',
    type: 'supra_crm',
    category: 'crm',
    description: '超兔一体化云平台 CRM',
    icon: <TeamOutlined />,
    defaultConfig: { base_url: '', api_key: '', api_secret: '' },
  },
  // OA
  {
    id: 'weaver',
    name: '泛微 OA',
    type: 'weaver',
    category: 'oa',
    description: '泛微 e-cology API',
    icon: <ApartmentOutlined />,
    defaultConfig: { base_url: '', appid: '', appsecret: '' },
  },
  {
    id: 'seeyon',
    name: '致远 OA',
    type: 'seeyon',
    category: 'oa',
    description: '致远协同办公 API',
    icon: <ApartmentOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'landray',
    name: '蓝凌 OA',
    type: 'landray',
    category: 'oa',
    description: '蓝凌 EKp 协同办公平台',
    icon: <ApartmentOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'cloudhub',
    name: '云之家',
    type: 'cloudhub',
    category: 'oa',
    description: '金蝶云之家开放平台',
    icon: <ApartmentOutlined />,
    defaultConfig: { base_url: '', app_id: '', app_secret: '' },
  },
  {
    id: 'tongda_oa',
    name: '通达 OA',
    type: 'tongda_oa',
    category: 'oa',
    description: '通达 OA 办公系统',
    icon: <ApartmentOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  // IoT
  {
    id: 'alicloud_iot',
    name: '阿里云 IoT',
    type: 'alicloud_iot',
    category: 'iot',
    description: '阿里云 IoT 平台 API',
    icon: <CloudOutlined />,
    defaultConfig: { access_key_id: '', access_key_secret: '', region_id: 'cn-shanghai' },
  },
  {
    id: 'huaweicloud_iot',
    name: '华为云 IoT',
    type: 'huaweicloud_iot',
    category: 'iot',
    description: '华为云 IoT (OceanConnect)',
    icon: <CloudOutlined />,
    defaultConfig: { app_id: '', secret: '', base_url: '' },
  },
  {
    id: 'rootcloud',
    name: '树根互联',
    type: 'rootcloud',
    category: 'iot',
    description: '树根互联工业互联网平台',
    icon: <RocketOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '' },
  },
  {
    id: 'casicloud',
    name: '航天云网',
    type: 'casicloud',
    category: 'iot',
    description: '航天云网 INDICS 平台',
    icon: <InteractionOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '' },
  },
  {
    id: 'thingsboard',
    name: 'ThingsBoard',
    type: 'thingsboard',
    category: 'iot',
    description: 'ThingsBoard 开源 IoT 平台',
    icon: <RocketOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'jetlinks',
    name: 'JetLinks',
    type: 'jetlinks',
    category: 'iot',
    description: 'JetLinks 开源 IoT 平台',
    icon: <RocketOutlined />,
    defaultConfig: { base_url: '', token: '' },
  },
  // WMS
  {
    id: 'flux_wms',
    name: '富勒 WMS',
    type: 'flux_wms',
    category: 'wms',
    description: '富勒 WMS 仓储管理系统',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', app_key: '', app_secret: '', warehouse_id: '' },
  },
  {
    id: 'digiwin_wms',
    name: '鼎捷 WMS',
    type: 'digiwin_wms',
    category: 'wms',
    description: '鼎捷 WMS 仓储管理系统',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  {
    id: 'kejian_wms',
    name: '科箭 WMS',
    type: 'kejian_wms',
    category: 'wms',
    description: '科箭云仓储 WMS',
    icon: <CloudOutlined />,
    defaultConfig: { base_url: '', client_id: '', client_secret: '' },
  },
  {
    id: 'openwms',
    name: 'OpenWMS',
    type: 'openwms',
    category: 'wms',
    description: 'OpenWMS 开源仓储管理系统',
    icon: <DatabaseOutlined />,
    defaultConfig: { base_url: '', username: '', password: '' },
  },
  // 存储（对象存储 / NAS）
  {
    id: 'alicloud_oss',
    name: '阿里云 OSS',
    type: 'alicloud_oss',
    category: 'storage',
    description: '阿里云对象存储 OSS',
    icon: <CloudServerOutlined />,
    defaultConfig: {
      endpoint: '',
      access_key_id: '',
      access_key_secret: '',
      bucket: '',
      region: 'cn-hangzhou',
    },
  },
  {
    id: 'tencent_cos',
    name: '腾讯云 COS',
    type: 'tencent_cos',
    category: 'storage',
    description: '腾讯云对象存储 COS',
    icon: <CloudServerOutlined />,
    defaultConfig: {
      endpoint: '',
      secret_id: '',
      secret_key: '',
      bucket: '',
      region: '',
    },
  },
  {
    id: 'huaweicloud_obs',
    name: '华为云 OBS',
    type: 'huaweicloud_obs',
    category: 'storage',
    description: '华为云对象存储 OBS',
    icon: <CloudServerOutlined />,
    defaultConfig: {
      endpoint: '',
      access_key_id: '',
      secret_access_key: '',
      bucket: '',
      region: 'cn-north-4',
    },
  },
  {
    id: 'aws_s3',
    name: 'Amazon S3',
    type: 'aws_s3',
    category: 'storage',
    description: 'Amazon S3 对象存储',
    icon: <CloudServerOutlined />,
    defaultConfig: {
      endpoint: '',
      access_key_id: '',
      secret_access_key: '',
      bucket: '',
      region: 'us-east-1',
    },
  },
  {
    id: 'minio',
    name: 'MinIO',
    type: 'minio',
    category: 'storage',
    description: 'MinIO S3 兼容对象存储',
    icon: <HddOutlined />,
    defaultConfig: {
      endpoint: '',
      access_key: '',
      secret_key: '',
      bucket: '',
      region: 'us-east-1',
      use_path_style: true,
      /** 默认强制 HTTPS；内网 MinIO 仅 HTTP 时请关闭 */
      use_ssl: true,
    },
  },
  {
    id: 'rustfs',
    name: 'RustFS',
    type: 'rustfs',
    category: 'storage',
    description: 'RustFS S3 兼容对象存储',
    icon: <HddOutlined />,
    defaultConfig: {
      endpoint: '',
      access_key: '',
      secret_key: '',
      bucket: '',
      region: 'us-east-1',
      use_path_style: true,
      /** 默认强制 HTTPS；内网 RustFS 仅 HTTP 时请关闭 */
      use_ssl: true,
    },
  },
  {
    id: 'qiniu_kodo',
    name: '七牛云 Kodo',
    type: 'qiniu_kodo',
    category: 'storage',
    description: '七牛云对象存储 Kodo',
    icon: <CloudServerOutlined />,
    defaultConfig: {
      endpoint: '',
      access_key: '',
      secret_key: '',
      bucket: '',
      region: 'z0',
    },
  },
  {
    id: 'nas_webdav',
    name: 'NAS / WebDAV',
    type: 'nas_webdav',
    category: 'storage',
    description: '群晖 / 威联通等 NAS WebDAV 协议',
    icon: <HddOutlined />,
    defaultConfig: {
      base_url: '',
      webdav_port: undefined as number | undefined,
      username: '',
      password: '',
      root_path: '/',
      verify_ssl: false,
    },
  },
  {
    id: 'nas_smb',
    name: 'NAS / SMB',
    type: 'nas_smb',
    category: 'storage',
    description: 'NAS SMB/CIFS 共享目录',
    icon: <HddOutlined />,
    defaultConfig: { host: '', share: '', username: '', password: '', domain: '', port: 445 },
  },
  // AI（应用连接列表行；可建多条不同 model；选用在 KU-AI → 模型设置）
  {
    id: 'deepseek',
    name: 'DeepSeek',
    type: 'deepseek',
    category: 'ai',
    description: 'DeepSeek OpenAI 兼容 API（可建多条不同模型）',
    icon: <RobotOutlined />,
    defaultConfig: {
      base_url: 'https://api.deepseek.com',
      model: 'deepseek-v4-flash',
    },
  },
  {
    id: 'openai',
    name: 'OpenAI',
    type: 'openai',
    category: 'ai',
    description: 'OpenAI Chat Completions API（可建多条不同模型）',
    icon: <RobotOutlined />,
    defaultConfig: {
      base_url: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
    },
  },
  {
    id: 'qwen',
    name: '通义千问',
    type: 'qwen',
    category: 'ai',
    description: '阿里云百炼兼容模式（可建多条不同模型）',
    icon: <RobotOutlined />,
    defaultConfig: {
      base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-plus',
    },
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    type: 'zhipu',
    category: 'ai',
    description: '智谱开放平台 API（可建多条不同模型）',
    icon: <RobotOutlined />,
    defaultConfig: {
      base_url: 'https://open.bigmodel.cn/api/paas/v4',
      model: 'glm-4-flash',
    },
  },
  {
    id: 'moonshot',
    name: '月之暗面 Kimi',
    type: 'moonshot',
    category: 'ai',
    description: 'Moonshot OpenAI 兼容 API（可建多条不同模型）',
    icon: <RobotOutlined />,
    defaultConfig: {
      base_url: 'https://api.moonshot.cn/v1',
      model: 'moonshot-v1-auto',
    },
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    type: 'siliconflow',
    category: 'ai',
    description: 'SiliconFlow OpenAI 兼容 API（可建多条不同模型）',
    icon: <RobotOutlined />,
    defaultConfig: {
      base_url: 'https://api.siliconflow.cn/v1',
      model: 'deepseek-ai/DeepSeek-V3',
    },
  },
  {
    id: 'kuaiai_ocr',
    name: 'OCR 视觉识别',
    type: 'kuaiai_ocr',
    category: 'other',
    description: '智能录单与图片 OCR 视觉端点（OpenAI 兼容 image_url）',
    icon: <RobotOutlined />,
    defaultConfig: {
      base_url: 'https://api.siliconflow.cn/v1',
      model: 'deepseek-ai/DeepSeek-OCR',
      api_key: '',
    },
  },
  {
    id: 'amap',
    name: '高德地图',
    type: 'amap',
    category: 'other',
    description: '物流跟踪看板地图与地址地理编码（JS Key + REST Key）',
    icon: <EnvironmentOutlined />,
    defaultConfig: {
      js_key: '',
      security_code: '',
      rest_key: '',
    },
  },
  {
    id: 'kuaidi100',
    name: '快递100',
    type: 'kuaidi100',
    category: 'other',
    description: '实时快递轨迹查询（授权码 + API Key）',
    icon: <CarOutlined />,
    defaultConfig: {
      customer: '',
      api_key: '',
    },
  },
  {
    id: 'kdniao',
    name: '快递鸟',
    type: 'kdniao',
    category: 'other',
    description: '即时查询轨迹（用户 ID + API Key）',
    icon: <CarOutlined />,
    defaultConfig: {
      ebusiness_id: '',
      api_key: '',
    },
  },
  {
    id: 'aliyun_market',
    name: '阿里云市场',
    type: 'aliyun_market',
    category: 'other',
    description: '云市场 API（调用地址 + AppCode + 场景）',
    icon: <CloudOutlined />,
    defaultConfig: {
      scene: 'express_query',
      http_method: 'POST',
      query_url: '',
      app_code: '',
    },
  },
  {
    id: 'tencent_market',
    name: '腾讯云市场',
    type: 'tencent_market',
    category: 'other',
    description: '云市场 API（调用地址 + AppCode + 场景）',
    icon: <CloudOutlined />,
    defaultConfig: {
      scene: 'express_query',
      http_method: 'POST',
      query_url: '',
      app_code: '',
    },
  },
];

export const APP_CONNECTOR_CATEGORIES = [
  { key: 'all', label: '全部' },
  { key: 'collaboration', label: '协作' },
  { key: 'erp', label: 'ERP' },
  { key: 'plm', label: 'PLM' },
  { key: 'crm', label: 'CRM' },
  { key: 'oa', label: 'OA' },
  { key: 'iot', label: 'IoT' },
  { key: 'wms', label: 'WMS' },
  { key: 'storage', label: '存储' },
  { key: 'ai', label: 'AI' },
  { key: 'other', label: '其他' },
] as const;
