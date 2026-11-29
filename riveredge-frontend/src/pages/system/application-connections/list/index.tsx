/**
 * 应用连接器管理列表页面
 *
 * 用于系统管理员查看和管理组织内的应用连接器（飞书、钉钉、ERP、PLM、CRM 等）。
 */

import React, { useEffect, useRef, useState, useMemo } from 'react';
import { rowActionKind, rowActionLabelKeep, rowActionTestConnection } from '../../../../components/uni-action';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ActionType,
  ProColumns,
  ProFormText,
  ProFormTextArea,
  ProFormSwitch,
  ProFormSelect,
  ProFormDependency,
  ProFormInstance,
} from '@ant-design/pro-components';
import {
  App,
  Popconfirm,
  Space,
  Badge,
  Alert,
  Button,
  Upload,
} from 'antd';
import type { UploadFile } from 'antd/es/upload/interface';
import { MarkerTag } from '../../../../constants/statusBadges';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../utils/uniTableLayoutColumns';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../../../apps/kuaizhizao/pages/sales-management/shared/documentFieldAlignment';
import { renderSystemActiveTag, renderSystemTypeMarker } from '../../utils/systemListPresentation';
import {
  DeleteOutlined,
  ApiOutlined,
  EditOutlined,
  AppstoreOutlined,
  MessageOutlined,
  CloudOutlined,
  DatabaseOutlined,
  TeamOutlined,
  RocketOutlined,
  RobotOutlined,
  InteractionOutlined,
  ApartmentOutlined,
  SyncOutlined,
  EnvironmentOutlined,
  CarOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { UniTable } from '../../../../components/uni-table';
import {
  DetailDrawerActions,
  ListPageTemplate,
  FormModalTemplate,
  FormModalGridBlock,
  MODAL_CONFIG,
} from '../../../../components/layout-templates';
import { SystemMasterDetailDrawer } from '../../shared/systemMasterDetailDrawer';
import { getApiErrorMessage } from '../../../../utils/errorHandler';
import AppConnectorMarket from '../AppConnectorMarket';
import { WeComDeploymentGuideBlock } from '../WeComDeploymentGuideBlock';
import type { AppConnectorDefinition } from '../connectors';
import {
  isKingdeeCosmicOpenApiType,
  isKuaiaiOcrConnectionType,
  isKuaiaiWorkbuddyConnectionType,
  isLlmConnectionType,
  resolveAppConnectorTypeLabel,
  getAppConnectorDefinitionByType,
} from '../connectors';
import { AppConnectorBrandIcon } from '../connectorBrandPresentation';
import {
  getApplicationConnectionList,
  getApplicationConnectionListAll,
  getApplicationConnectionByUuid,
  createApplicationConnection,
  updateApplicationConnection,
  deleteApplicationConnection,
  testApplicationConnection,
  testApplicationConnectionConfig,
  trialUploadNasWebdavConnection,
  syncApplicationConnectionContacts,
  loadApplicationConnectionApiPresets,
  ApplicationConnection,
} from '../../../../services/applicationConnection';
import {
  buildFactoryImportTemplate,
  resolveFactoryImportHeaderIndexMap,
} from '../../../../utils/spreadsheetImportTemplate';
import { downloadRecordsAsXlsx } from '../../../../utils/exportRecordsXlsx';
import {
  pickListSearchKeywordOrFields,
  pickSearchString,
  pickSearchTriStateBoolean,
} from '../../../../utils/tableQueryKey';
import { useResourcePermissions } from '../../../../hooks/useResourcePermissions';
import { todaySiteDateString } from '../../../../utils/format';
import {
  buildWorkbuddyMcpPublicUrl,
  parseWorkbuddyMcpPublicHost,
  validateWorkbuddyMcpPublicHostInput,
  WORKBUDDY_MCP_PUBLIC_PATH,
} from '../../../../utils/workbuddyMcpPublicUrl';
import { buildListPageHelpViewConfig } from '../../../../components/page-help-wiki';

const TYPE_COLORS: Record<string, { color: string; icon: React.ReactNode }> = {
  feishu: { color: 'blue', icon: <MessageOutlined /> },
  kuaiai_workbuddy: { color: 'purple', icon: <InteractionOutlined /> },
  dingtalk: { color: 'cyan', icon: <MessageOutlined /> },
  wecom: { color: 'green', icon: <MessageOutlined /> },
  kingdee_galaxy: { color: 'orange', icon: <CloudOutlined /> },
  kingdee_cosmic: { color: 'orange', icon: <CloudOutlined /> },
  kingdee_xinghan: { color: 'orange', icon: <CloudOutlined /> },
  kingdee_ai_suite: { color: 'orange', icon: <CloudOutlined /> },
  kingdee_xingchen: { color: 'orange', icon: <CloudOutlined /> },
  kingdee_eas_cloud: { color: 'orange', icon: <CloudOutlined /> },
  kingdee_kis_cloud: { color: 'orange', icon: <CloudOutlined /> },
  kingdee_jingdouyun: { color: 'orange', icon: <CloudOutlined /> },
  kingdee_k3_wise: { color: 'cyan', icon: <DatabaseOutlined /> },
  kingdee_eas: { color: 'cyan', icon: <DatabaseOutlined /> },
  kingdee_kis: { color: 'cyan', icon: <DatabaseOutlined /> },
  yonyou_yonbip: { color: 'purple', icon: <CloudOutlined /> },
  yonyou_yonsuite: { color: 'purple', icon: <CloudOutlined /> },
  yonyou_u9_cloud: { color: 'purple', icon: <CloudOutlined /> },
  yonyou_u8_cloud: { color: 'purple', icon: <CloudOutlined /> },
  yonyou_nc: { color: 'purple', icon: <CloudOutlined /> },
  yonyou_u8: { color: 'purple', icon: <DatabaseOutlined /> },
  yonyou_u9: { color: 'purple', icon: <DatabaseOutlined /> },
  yonyou_nc5: { color: 'purple', icon: <DatabaseOutlined /> },
  sap_s4hana: { color: 'gold', icon: <DatabaseOutlined /> },
  sap_bydesign: { color: 'gold', icon: <CloudOutlined /> },
  sap_s4hana_op: { color: 'gold', icon: <DatabaseOutlined /> },
  sap_ecc: { color: 'gold', icon: <DatabaseOutlined /> },
  sap_b1: { color: 'gold', icon: <DatabaseOutlined /> },
  oracle_fusion: { color: 'blue', icon: <CloudOutlined /> },
  oracle_netsuite: { color: 'blue', icon: <CloudOutlined /> },
  dynamics_365: { color: 'blue', icon: <CloudOutlined /> },
  odoo: { color: 'purple', icon: <CloudOutlined /> },
  inspur_gs: { color: 'cyan', icon: <CloudOutlined /> },
  inspur_ps: { color: 'cyan', icon: <CloudOutlined /> },
  digiwin_t100: { color: 'magenta', icon: <DatabaseOutlined /> },
  digiwin_e10: { color: 'blue', icon: <DatabaseOutlined /> },
  digiwin_yifei: { color: 'magenta', icon: <DatabaseOutlined /> },
  digiwin_yizhu: { color: 'magenta', icon: <DatabaseOutlined /> },
  digiwin_yituo: { color: 'magenta', icon: <DatabaseOutlined /> },
  chanjet_tplus: { color: 'blue', icon: <CloudOutlined /> },
  erpnext: { color: 'blue', icon: <CloudOutlined /> },
  oracle_ebs: { color: 'blue', icon: <DatabaseOutlined /> },
  grasp_huihuang: { color: 'orange', icon: <DatabaseOutlined /> },
  super_erp: { color: 'magenta', icon: <DatabaseOutlined /> },
  sunlike_erp: { color: 'cyan', icon: <DatabaseOutlined /> },
  teamcenter: { color: 'blue', icon: <AppstoreOutlined /> },
  windchill: { color: 'geekblue', icon: <AppstoreOutlined /> },
  caxa: { color: 'blue', icon: <AppstoreOutlined /> },
  sanpin_plm: { color: 'cyan', icon: <AppstoreOutlined /> },
  sunlike_plm: { color: 'geekblue', icon: <AppstoreOutlined /> },
  sipm: { color: 'cyan', icon: <AppstoreOutlined /> },
  inteplm: { color: 'geekblue', icon: <AppstoreOutlined /> },
  salesforce: { color: 'cyan', icon: <TeamOutlined /> },
  xiaoshouyi: { color: 'green', icon: <TeamOutlined /> },
  fenxiang: { color: 'orange', icon: <TeamOutlined /> },
  qidian: { color: 'blue', icon: <TeamOutlined /> },
  supra_crm: { color: 'volcano', icon: <TeamOutlined /> },
  weaver: { color: 'purple', icon: <ApartmentOutlined /> },
  seeyon: { color: 'geekblue', icon: <ApartmentOutlined /> },
  landray: { color: 'cyan', icon: <ApartmentOutlined /> },
  cloudhub: { color: 'blue', icon: <ApartmentOutlined /> },
  tongda_oa: { color: 'purple', icon: <ApartmentOutlined /> },
  rootcloud: { color: 'blue', icon: <RocketOutlined /> },
  casicloud: { color: 'cyan', icon: <InteractionOutlined /> },
  alicloud_iot: { color: 'orange', icon: <CloudOutlined /> },
  huaweicloud_iot: { color: 'red', icon: <CloudOutlined /> },
  thingsboard: { color: 'green', icon: <RocketOutlined /> },
  jetlinks: { color: 'blue', icon: <RocketOutlined /> },
  flux_wms: { color: 'gold', icon: <DatabaseOutlined /> },
  kejian_wms: { color: 'orange', icon: <CloudOutlined /> },
  digiwin_wms: { color: 'cyan', icon: <DatabaseOutlined /> },
  openwms: { color: 'green', icon: <DatabaseOutlined /> },
  alicloud_oss: { color: 'orange', icon: <CloudOutlined /> },
  tencent_cos: { color: 'blue', icon: <CloudOutlined /> },
  huaweicloud_obs: { color: 'red', icon: <CloudOutlined /> },
  aws_s3: { color: 'gold', icon: <CloudOutlined /> },
  minio: { color: 'geekblue', icon: <DatabaseOutlined /> },
  rustfs: { color: 'volcano', icon: <DatabaseOutlined /> },
  qiniu_kodo: { color: 'cyan', icon: <CloudOutlined /> },
  nas_webdav: { color: 'purple', icon: <DatabaseOutlined /> },
  nas_smb: { color: 'magenta', icon: <DatabaseOutlined /> },
  deepseek: { color: 'blue', icon: <RocketOutlined /> },
  openai: { color: 'green', icon: <RocketOutlined /> },
  qwen: { color: 'orange', icon: <RocketOutlined /> },
  zhipu: { color: 'purple', icon: <RocketOutlined /> },
  moonshot: { color: 'cyan', icon: <RocketOutlined /> },
  siliconflow: { color: 'geekblue', icon: <RocketOutlined /> },
  kuaiai_ocr: { color: 'purple', icon: <RobotOutlined /> },
  amap: { color: 'green', icon: <EnvironmentOutlined /> },
  kuaidi100: { color: 'orange', icon: <CarOutlined /> },
  kdniao: { color: 'cyan', icon: <CarOutlined /> },
  aliyun_market: { color: 'orange', icon: <CloudOutlined /> },
  tencent_market: { color: 'blue', icon: <CloudOutlined /> },
};


const SENSITIVE_KEYS = [
  'password',
  'token',
  'app_secret',
  'appsecret',
  'client_secret',
  'secret',
  'corp_secret',
  'encoding_aes_key',
  'aes_key',
  'encrypt_key',
  'verification_token',
  'security_token',
  'consumer_secret',
  'token_secret',
  'access_key_secret',
  'secret_access_key',
  'secret_key',
  'api_key',
  'api_secret',
  'rest_key',
  'security_code',
  'js_key',
  'app_code',
  'x_acgw_identity',
];

/** 编辑回填用脱敏哨兵：Password 显示为点点；提交时剔除，后端合并保留原密钥 */
const SENSITIVE_MASK = '****';

const ApplicationConnectionsListPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();

  const getConnectionStatus = (
    conn: ApplicationConnection
  ): { status: 'success' | 'error' | 'warning' | 'default'; text: string } => {
    if (!conn.is_active) return { status: 'default', text: t('pages.system.applicationConnections.statusDisabled') };
    if (conn.is_connected) return { status: 'success', text: t('pages.system.applicationConnections.statusConnected') };
    if (conn.last_error) return { status: 'error', text: t('pages.system.applicationConnections.statusFailed') };
    return { status: 'warning', text: t('pages.system.applicationConnections.statusDisconnected') };
  };

  const getTypeInfo = (type: string): { color: string; text: string; icon: React.ReactNode } => {
    const text = resolveAppConnectorTypeLabel(type, t);
    const info = TYPE_COLORS[type] || { color: 'default', icon: <AppstoreOutlined /> };
    return { ...info, text: text || type };
  };

  const renderConnectorTypeMarker = (type: string, options?: { hideIcon?: boolean }) => {
    const info = getTypeInfo(type);
    const connectorId = getAppConnectorDefinitionByType(type)?.id ?? type;
    const iconNode = options?.hideIcon ? null : (
      <AppConnectorBrandIcon
        connectorId={connectorId}
        fallbackIcon={info.icon}
        size={22}
      />
    );
    if (isKuaiaiWorkbuddyConnectionType(type)) {
      return (
        <Space size={6} wrap align="center">
          {iconNode}
          <MarkerTag color={info.color}>{info.text}</MarkerTag>
          <MarkerTag color="default">{t('app.kuaiai.hub.labBadge')}</MarkerTag>
        </Space>
      );
    }
    return (
      <Space size={6} wrap align="center">
        {iconNode}
        <MarkerTag color={info.color}>{info.text}</MarkerTag>
      </Space>
    );
  };
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [currentUuid, setCurrentUuid] = useState<string | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formInitialValues, setFormInitialValues] = useState<Record<string, any> | undefined>(undefined);
  /** 编辑时敏感字段是否已在库中配置（脱敏后不回显，用此提示避免误以为未保存） */
  const [sensitiveConfigured, setSensitiveConfigured] = useState<Record<string, boolean>>({});
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [detailData, setDetailData] = useState<ApplicationConnection | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRetryUuidRef = useRef<string | null>(null);
  const [testingConnection, setTestingConnection] = useState(false);
  const [nasTrialFile, setNasTrialFile] = useState<File | null>(null);
  const [nasTrialUploading, setNasTrialUploading] = useState(false);
  const [syncingContactsUuid, setSyncingContactsUuid] = useState<string | null>(null);
  const [loadingApiPresetsUuid, setLoadingApiPresetsUuid] = useState<string | null>(null);
  const [allConnections, setAllConnections] = useState<ApplicationConnection[]>([]);
  const [connectorMarketVisible, setConnectorMarketVisible] = useState(false);
  const [connectorMarketInitialCategory, setConnectorMarketInitialCategory] = useState('all');
  const connectionPerms = useResourcePermissions('system:application-connection');
  const apiPerms = useResourcePermissions('system:api');
  const canSyncContacts = !connectionPerms.enabled || !!connectionPerms.canAction?.('execute');
  const canLoadApiPresets = !apiPerms.enabled || !!apiPerms.canCreate;
  const canNasTrialUpload = !connectionPerms.enabled || !!connectionPerms.canUpdate;
  const formRef = useRef<ProFormInstance>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (searchParams.get('market') !== 'other') return;
    setConnectorMarketInitialCategory('other');
    setConnectorMarketVisible(true);
    const next = new URLSearchParams(searchParams);
    next.delete('market');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const applicationConnectionImportTemplate = useMemo(
    () =>
      buildFactoryImportTemplate(
        t,
        [
          { field: 'name', required: true, labelKey: 'common.name' },
          { field: 'code', required: true, labelKey: 'common.code' },
          { field: 'type', required: true, labelKey: 'pages.system.applicationConnections.importHeaderType' },
          {
            field: 'description',
            labelKey: 'common.remark',
            aliases: ['备注', '描述'],
          },
          {
            field: 'isActive',
            labelKey: 'pages.system.applicationConnections.importHeaderActive',
            aliases: ['启用状态'],
          },
          {
            field: 'configJson',
            labelKey: 'pages.system.applicationConnections.importHeaderConfigJson',
            aliases: ['连接配置(JSON)'],
          },
        ],
        [
          t('pages.system.applicationConnections.importExampleName'),
          'example_conn',
          'feishu',
          t('pages.system.applicationConnections.importExampleDescription'),
          t('common.yes'),
          '{}',
        ],
      ),
    [t, i18n.language],
  );

  const handleCreate = () => {
    setIsEdit(false);
    setCurrentUuid(null);
    setConnectorMarketInitialCategory('all');
    setConnectorMarketVisible(true);
  };

  const handleConnectorSelect = (connector: AppConnectorDefinition) => {
    const defaults = { ...(connector.defaultConfig || {}) };
    delete defaults.enabled;
    const modelHint = String(defaults.model || 'default')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .slice(0, 24);
    const suggestLlmLikeDefaults =
      isLlmConnectionType(connector.type) ||
      isKuaiaiOcrConnectionType(connector.type) ||
      isKuaiaiWorkbuddyConnectionType(connector.type);
    const suggestedCode = suggestLlmLikeDefaults
      ? `${connector.type}_${modelHint}`.slice(0, 50)
      : undefined;
    setSensitiveConfigured({});
    setFormInitialValues({
      type: connector.type,
      is_active: true,
      ...(suggestLlmLikeDefaults
        ? {
            name: `${connector.name} ${defaults.model || ''}`.trim(),
            code: suggestedCode,
          }
        : {}),
      ...defaults,
    });
    setModalVisible(true);
  };

  const handleEdit = async (record: ApplicationConnection) => {
    try {
      setIsEdit(true);
      setCurrentUuid(record.uuid);
      const detail = await getApplicationConnectionByUuid(record.uuid);
      const config = { ...(detail.config || {}) };
      delete config.api_key_configured;
      const configured: Record<string, boolean> = {};
      for (const key of SENSITIVE_KEYS) {
        const raw = config[key];
        const hasValue =
          raw === SENSITIVE_MASK ||
          Boolean(typeof raw === 'string' && raw.trim() && raw !== SENSITIVE_MASK);
        configured[key] = hasValue;
        // 已配置：保留脱敏哨兵，Password 显示点点；提交时会剔除，不会当真实密钥写入
        if (hasValue) {
          config[key] = SENSITIVE_MASK;
        }
      }
      setSensitiveConfigured(configured);
      if (isKuaiaiWorkbuddyConnectionType(detail.type)) {
        config.mcp_public_host = parseWorkbuddyMcpPublicHost(String(config.mcp_public_url ?? ''));
        delete config.mcp_public_url;
      }
      setFormInitialValues({
        name: detail.name,
        code: detail.code,
        description: detail.description,
        type: detail.type,
        is_active: detail.is_active,
        ...config,
      });
      setModalVisible(true);
    } catch (error: any) {
      messageApi.error(error.message || t('pages.system.applicationConnections.getDetailFailed'));
    }
  };

  const loadDetail = async (uuid: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const detail = await getApplicationConnectionByUuid(uuid);
      setDetailData(detail);
    } catch (error) {
      setDetailData(null);
      setDetailError(getApiErrorMessage(error, t('pages.system.applicationConnections.getDetailFailed')));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleView = async (record: ApplicationConnection) => {
    detailRetryUuidRef.current = record.uuid;
    setDrawerVisible(true);
    setDetailData(null);
    setDetailError(null);
    void loadDetail(record.uuid);
  };

  const handleBatchStatus = async (enable: boolean) => {
    if (selectedRowKeys.length === 0) {
      messageApi.warning(t('pages.system.applicationConnections.selectToOperate'));
      return;
    }
    try {
      let done = 0;
      for (const uuid of selectedRowKeys) {
        await updateApplicationConnection(String(uuid), { is_active: enable });
        done++;
      }
      messageApi.success(t('pages.system.applicationConnections.batchStatusSuccess', {
        action: enable ? t('common.enabled') : t('common.disabled'),
        count: done,
      }));
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('common.operationFailed'));
    }
  };

  const handleBatchTest = async () => {
    if (selectedRowKeys.length === 0) {
      messageApi.warning(t('pages.system.applicationConnections.selectToTest'));
      return;
    }
    let ok = 0;
    let fail = 0;
    for (const uuid of selectedRowKeys) {
      try {
        const r = await testApplicationConnection(String(uuid));
        if (r.success) ok++;
        else fail++;
      } catch {
        fail++;
      }
    }
    messageApi.info(t('pages.system.applicationConnections.testComplete', { ok, fail }));
    actionRef.current?.reload();
  };

  const handleDelete = async (record: ApplicationConnection) => {
    try {
      await deleteApplicationConnection(record.uuid);
      messageApi.success(t('common.deleteSuccess'));
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('common.deleteFailed'));
    }
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    try {
      let done = 0;
      let fail = 0;
      for (const uuid of keys) {
        try {
          await deleteApplicationConnection(String(uuid));
          done++;
        } catch {
          fail++;
        }
      }
      if (fail > 0) {
        messageApi.warning(t('pages.system.applicationConnections.batchDeletePartial', { done, fail }));
      } else {
        messageApi.success(t('pages.system.applicationConnections.batchDeleteSuccess', { count: done }));
      }
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('common.batchDeleteFailed'));
    }
  };

  const stripConnectorConfigForProbe = (values: Record<string, unknown>) => {
    const {
      type: _type,
      name: _name,
      code: _code,
      description: _description,
      is_active: _active,
      api_key_configured: _apiKeyConfigured,
      enabled: _enabled,
      ...restConfig
    } = values;
    const config = { ...restConfig } as Record<string, unknown>;
    for (const key of SENSITIVE_KEYS) {
      if (config[key] === SENSITIVE_MASK || config[key] === '') {
        delete config[key];
      }
    }
    return config;
  };

  const handleNasWebdavTrialUpload = async () => {
    if (!nasTrialFile) {
      messageApi.warning(t('pages.system.applicationConnections.nasTrialUploadSelectFirst'));
      return;
    }
    try {
      const values = await formRef.current?.validateFields([
        'base_url',
        'username',
        'password',
        'root_path',
        'verify_ssl',
      ]);
      if (!values) return;
      setNasTrialUploading(true);
      const config = stripConnectorConfigForProbe(values);
      const result = await trialUploadNasWebdavConnection(config, nasTrialFile, {
        connectionUuid: isEdit && currentUuid ? currentUuid : undefined,
      });
      messageApi.success(
        t('pages.system.applicationConnections.nasTrialUploadSuccess', {
          key: result.object_key,
          url: result.remote_url,
        }),
      );
    } catch (error: unknown) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        messageApi.warning(t('pages.system.applicationConnections.fillConfigFirst'));
      } else {
        const msg =
          error instanceof Error
            ? error.message
            : t('pages.system.applicationConnections.nasTrialUploadFailed');
        messageApi.error(msg);
      }
    } finally {
      setNasTrialUploading(false);
    }
  };

  const handleTestConnectionInForm = async () => {
    try {
      const values = await formRef.current?.validateFields();
      if (!values) return;
      const { type } = values;
      setTestingConnection(true);
      const result = await testApplicationConnectionConfig(type, stripConnectorConfigForProbe(values), {
        connectionUuid: isEdit && currentUuid ? currentUuid : undefined,
      });
      if (result.success) {
        messageApi.success(result.message || t('pages.system.applicationConnections.testSuccess'));
      } else {
        messageApi.error(result.message || result.error || t('pages.system.applicationConnections.testFailed'));
      }
    } catch (error: any) {
      if (error?.errorFields) {
        messageApi.warning(t('pages.system.applicationConnections.fillConfigFirst'));
      } else {
        messageApi.error(error?.message || t('pages.system.applicationConnections.testFailed'));
      }
    } finally {
      setTestingConnection(false);
    }
  };

  const handleTestConnection = async (record: ApplicationConnection) => {
    try {
      const result = await testApplicationConnection(record.uuid);
      if (result.success) {
        messageApi.success(result.message || t('pages.system.applicationConnections.testSuccess'));
      } else {
        messageApi.error(result.message || result.error || t('pages.system.applicationConnections.testFailed'));
      }
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('pages.system.applicationConnections.testFailed'));
    }
  };

  const handleSyncContacts = async (record: ApplicationConnection) => {
    if (record.type !== 'wecom') return;
    try {
      setSyncingContactsUuid(record.uuid);
      messageApi.loading({
        content: t('pages.system.applicationConnections.syncContactsRunning'),
        key: 'wecom-sync-contacts',
        duration: 0,
      });
      const result = await syncApplicationConnectionContacts(record.uuid);
      messageApi.destroy('wecom-sync-contacts');
      if (result.success) {
        messageApi.success(result.message || t('pages.system.applicationConnections.syncContactsSuccess'));
      } else {
        messageApi.error(result.message || result.error || t('pages.system.applicationConnections.syncContactsFailed'));
      }
      actionRef.current?.reload();
      if (detailData?.uuid === record.uuid) {
        const detail = await getApplicationConnectionByUuid(record.uuid);
        setDetailData(detail);
      }
    } catch (error: any) {
      messageApi.destroy('wecom-sync-contacts');
      messageApi.error(error?.message || t('pages.system.applicationConnections.syncContactsFailed'));
    } finally {
      setSyncingContactsUuid(null);
    }
  };

  const handleLoadApiPresets = async (record: ApplicationConnection) => {
    if (record.type !== 'kingdee_galaxy' && !isKingdeeCosmicOpenApiType(record.type)) return;
    try {
      setLoadingApiPresetsUuid(record.uuid);
      const result = await loadApplicationConnectionApiPresets(record.uuid);
      messageApi.success(
        t('pages.system.applicationConnections.loadApiPresetsSuccess', {
          created: result.created_count,
          skipped: result.skipped_count,
        }),
      );
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.applicationConnections.loadApiPresetsFailed'));
    } finally {
      setLoadingApiPresetsUuid(null);
    }
  };

  const handleSubmit = async (values: any): Promise<void> => {
    try {
      setFormLoading(true);
      const {
        name,
        code,
        description,
        type,
        is_active,
        api_key_configured: _apiKeyConfigured,
        enabled: _enabled,
        ...restConfig
      } = values;
      const config = { ...restConfig };
      for (const key of SENSITIVE_KEYS) {
        if (config[key] === SENSITIVE_MASK || config[key] === '') {
          // 编辑留空/点点占位：交给后端合并保留原密钥；新建则字段缺失由必填校验拦截
          delete config[key];
        }
      }
      if (isKuaiaiWorkbuddyConnectionType(type)) {
        const hostInput = String(config.mcp_public_host ?? config.mcp_public_url ?? '').trim();
        delete config.mcp_public_host;
        config.mcp_public_url = buildWorkbuddyMcpPublicUrl(hostInput);
      }
      if (isEdit && currentUuid) {
        await updateApplicationConnection(currentUuid, {
          name,
          description,
          config,
          is_active,
        });
        messageApi.success(t('common.updateSuccess'));
      } else {
        await createApplicationConnection({
          name,
          code,
          type,
          description,
          config,
          is_active,
        });
        messageApi.success(t('common.createSuccess'));
      }
      setModalVisible(false);
      setFormInitialValues(undefined);
      setSensitiveConfigured({});
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('common.operationFailed'));
      throw error;
    } finally {
      setFormLoading(false);
    }
  };

  const statCards = useMemo(() => {
    if (allConnections.length === 0) return undefined;
    const stats = {
      total: allConnections.length,
      connected: allConnections.filter((c) => c.is_connected && c.is_active).length,
      disconnected: allConnections.filter((c) => !c.is_connected && c.is_active).length,
      inactive: allConnections.filter((c) => !c.is_active).length,
    };
    return [
      { title: t('pages.system.applicationConnections.statTotal'), value: stats.total, valueStyle: { color: '#1890ff' } },
      { title: t('pages.system.applicationConnections.statConnected'), value: stats.connected, valueStyle: { color: '#52c41a' } },
      { title: t('pages.system.applicationConnections.statDisconnected'), value: stats.disconnected, valueStyle: { color: '#ff4d4f' } },
      { title: t('pages.system.applicationConnections.statInactive'), value: stats.inactive, valueStyle: { color: '#faad14' } },
    ];
  }, [allConnections, t]);

  const renderConfigForm = (type: string) => {
    /** 已配置密钥：编辑可留空/点点占位保存；新建仍必填（除非 requiredOnCreate=false） */
    const secretProps = (key: string, opts?: { requiredOnCreate?: boolean }) => {
      const requiredOnCreate = opts?.requiredOnCreate !== false;
      const keep = Boolean(isEdit && sensitiveConfigured[key]);
      return {
        rules: keep ? [] : requiredOnCreate ? [{ required: true }] : [],
        placeholder: keep
          ? t('pages.system.applicationConnections.formSecretKeepPlaceholder')
          : undefined,
        fieldProps: { autoComplete: 'new-password' as const },
      };
    };
    const common = (
      <>
        <ProFormText name="base_url" label="Base URL" placeholder="https://..." colProps={{ span: 24 }} />
      </>
    );
    switch (type) {
      case 'feishu':
        return (
          <>
            <ProFormText name="app_id" label="App ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret')} colProps={{ span: 12 }} />
            <ProFormText.Password name="encrypt_key" label="Encrypt Key" {...secretProps('encrypt_key', { requiredOnCreate: false })} colProps={{ span: 12 }} />
            <ProFormText.Password name="verification_token" label="Verification Token" {...secretProps('verification_token', { requiredOnCreate: false })} colProps={{ span: 12 }} />
          </>
        );
      case 'dingtalk':
        return (
          <>
            <ProFormText
              name="corpid"
              label={t('pages.system.applicationConnections.dingtalkAppIdLabel')}
              tooltip={t('pages.system.applicationConnections.dingtalkAppIdTooltip')}
              colProps={{ span: 12 }}
            />
            <ProFormText
              name="agent_id"
              label={t('pages.system.applicationConnections.dingtalkAgentIdLabel')}
              tooltip={t('pages.system.applicationConnections.dingtalkAgentIdTooltip')}
              colProps={{ span: 12 }}
            />
            <ProFormText
              name="app_key"
              label={t('pages.system.applicationConnections.dingtalkClientIdLabel')}
              tooltip={t('pages.system.applicationConnections.dingtalkClientIdTooltip')}
              rules={[{ required: true }]}
              colProps={{ span: 12 }}
            />
            <ProFormText.Password
              name="app_secret"
              label={t('pages.system.applicationConnections.dingtalkClientSecretLabel')}
              tooltip={t('pages.system.applicationConnections.dingtalkClientSecretTooltip')}
              {...secretProps('app_secret')}
              colProps={{ span: 12 }}
            />
            <ProFormText.Password
              name="aes_key"
              label={t('pages.system.applicationConnections.formAesKeyLabel')}
              {...secretProps('aes_key', { requiredOnCreate: false })}
              colProps={{ span: 12 }}
            />
            <ProFormText.Password
              name="token"
              label={t('pages.system.applicationConnections.formTokenLabel')}
              {...secretProps('token', { requiredOnCreate: false })}
              colProps={{ span: 12 }}
            />
          </>
        );
      case 'wecom':
        return (
          <>
            <ProFormText name="corp_id" label={t('pages.system.applicationConnections.formCorpIdLabel')} rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="corp_secret" label="Secret" {...secretProps('corp_secret')} colProps={{ span: 12 }} />
            <ProFormText name="agent_id" label="Agent ID" colProps={{ span: 12 }} />
            <ProFormText
              name="base_url"
              label={t('pages.system.applicationConnections.formWecomBaseUrlLabel')}
              tooltip={t('pages.system.applicationConnections.formWecomBaseUrlHint')}
              placeholder="https://erp.example.com"
              rules={[
                {
                  validator: async (_: unknown, value: unknown) => {
                    const text = String(value ?? '').trim();
                    if (!text) return;
                    if (!/^https?:\/\/.+/i.test(text)) {
                      throw new Error(
                        t('pages.system.applicationConnections.formWecomBaseUrlInvalid'),
                      );
                    }
                  },
                },
              ]}
              colProps={{ span: 12 }}
            />
            <ProFormText.Password name="token" label="Token" {...secretProps('token', { requiredOnCreate: false })} colProps={{ span: 12 }} />
            <ProFormText.Password
              name="encoding_aes_key"
              label="EncodingAESKey"
              {...secretProps('encoding_aes_key', { requiredOnCreate: false })}
              colProps={{ span: 12 }}
            />
            <ProFormDependency name={['corp_id', 'agent_id', 'base_url']}>
              {({ corp_id, agent_id, base_url }) => (
                <WeComDeploymentGuideBlock
                  corpId={typeof corp_id === 'string' ? corp_id : undefined}
                  agentId={agent_id != null ? String(agent_id) : undefined}
                  baseUrl={typeof base_url === 'string' ? base_url : undefined}
                />
              )}
            </ProFormDependency>
          </>
        );
      case 'sap_s4hana':
      case 'sap_s4hana_op':
      case 'sap_ecc':
      case 'sap_bydesign':
        return (
          <>
            {common}
            <ProFormText name="client" label="Client" colProps={{ span: 12 }} />
            <ProFormText name="username" label="Username" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label="Password" {...secretProps('password')} colProps={{ span: 12 }} />
            <ProFormText name="language" label="Language" initialValue="ZH" colProps={{ span: 12 }} />
          </>
        );
      case 'sap_b1':
        return (
          <>
            {common}
            <ProFormText name="company_db" label="Company DB" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText name="username" label="Username" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label="Password" {...secretProps('password')} colProps={{ span: 12 }} />
            <ProFormText name="language" label="Language" initialValue="ZH" colProps={{ span: 12 }} />
          </>
        );
      case 'kingdee_galaxy':
        return (
          <>
            <FormModalGridBlock>
              <Alert
                title={t('pages.system.applicationConnections.kingdeeGalaxyHint')}
                type="info"
              />
            </FormModalGridBlock>
            <ProFormText
              name="base_url"
              label="Base URL"
              placeholder="https://您的域名/K3Cloud/"
              rules={[{ required: true }]}
              extra={t('pages.system.applicationConnections.kingdeeGalaxyBaseUrlExtra')}
              colProps={{ span: 24 }}
            />
            <ProFormText
              name="acct_id"
              label="Acct ID"
              rules={[{ required: true }]}
              extra={t('pages.system.applicationConnections.kingdeeGalaxyAcctIdExtra')}
              colProps={{ span: 12 }}
            />
            <ProFormText
              name="username"
              label={t('pages.system.applicationConnections.kingdeeGalaxyUsername')}
              rules={[{ required: true }]}
              extra={t('pages.system.applicationConnections.kingdeeGalaxyUsernameExtra')}
              colProps={{ span: 12 }}
            />
            <ProFormText name="app_id" label="App ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret')} colProps={{ span: 12 }} />
            <ProFormText name="lcid" label="LCID" initialValue="2052" colProps={{ span: 12 }} />
          </>
        );
      case 'kingdee_cosmic':
      case 'kingdee_xinghan':
      case 'kingdee_ai_suite':
        return (
          <>
            <FormModalGridBlock>
              <Alert
                title={t('pages.system.applicationConnections.kingdeeCosmicHint')}
                type="info"
              />
            </FormModalGridBlock>
            <ProFormText
              name="base_url"
              label="Base URL"
              placeholder="https://xxx.kdgalaxy.com"
              rules={[{ required: true }]}
              extra={t('pages.system.applicationConnections.kingdeeCosmicBaseUrlExtra')}
              colProps={{ span: 24 }}
            />
            <ProFormText
              name="account_id"
              label="accountId"
              rules={[{ required: true }]}
              extra={t('pages.system.applicationConnections.kingdeeCosmicAccountIdExtra')}
              colProps={{ span: 12 }}
            />
            <ProFormText
              name="username"
              label={t('pages.system.applicationConnections.kingdeeCosmicUsername')}
              rules={[{ required: true }]}
              extra={t('pages.system.applicationConnections.kingdeeCosmicUsernameExtra')}
              colProps={{ span: 12 }}
            />
            <ProFormText
              name="client_id"
              label="client_id / appId"
              rules={[{ required: true }]}
              extra={t('pages.system.applicationConnections.kingdeeCosmicClientIdExtra')}
              colProps={{ span: 12 }}
            />
            <ProFormText.Password
              name="client_secret"
              label="client_secret"
              {...secretProps('client_secret')}
              extra={
                isEdit
                  ? sensitiveConfigured.client_secret
                    ? t('pages.system.applicationConnections.kingdeeCosmicClientSecretConfiguredExtra')
                    : t('pages.system.applicationConnections.kingdeeCosmicClientSecretMissingExtra')
                  : t('pages.system.applicationConnections.kingdeeCosmicClientSecretExtra')
              }
              colProps={{ span: 12 }}
            />
            <ProFormText.Password
              name="x_acgw_identity"
              label="x-acgw-identity"
              {...secretProps('x_acgw_identity')}
              extra={
                isEdit
                  ? sensitiveConfigured.x_acgw_identity
                    ? t('pages.system.applicationConnections.kingdeeCosmicIdentityConfiguredExtra')
                    : t('pages.system.applicationConnections.kingdeeCosmicIdentityMissingExtra')
                  : t('pages.system.applicationConnections.kingdeeCosmicIdentityExtra')
              }
              colProps={{ span: 24 }}
            />
            <ProFormText
              name="org_number"
              label={t('pages.system.applicationConnections.kingdeeCosmicOrgNumber')}
              extra={t('pages.system.applicationConnections.kingdeeCosmicOrgNumberExtra')}
              colProps={{ span: 12 }}
            />
            <ProFormText name="language" label="language" initialValue="zh_CN" colProps={{ span: 12 }} />
          </>
        );
      case 'kingdee_xingchen':
      case 'kingdee_kis_cloud':
      case 'kingdee_eas_cloud':
      case 'kingdee_jingdouyun':
        return (
          <>
            {common}
            <ProFormText name="app_id" label="App ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret')} colProps={{ span: 12 }} />
            <ProFormText name="acct_id" label="Acct ID" colProps={{ span: 12 }} />
            <ProFormText name="lcid" label="LCID" initialValue="2052" colProps={{ span: 12 }} />
          </>
        );
      case 'yonyou_yonbip':
      case 'yonyou_yonsuite':
      case 'yonyou_u9_cloud':
      case 'yonyou_u8_cloud':
      case 'yonyou_u8':
      case 'yonyou_u9':
      case 'yonyou_nc':
      case 'yonyou_nc5':
        return (
          <>
            {common}
            <ProFormText name="app_key" label="App Key" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret')} colProps={{ span: 12 }} />
            <ProFormText name="corp_id" label="Corp ID" colProps={{ span: 12 }} />
            <ProFormText name="user_id" label="User ID" colProps={{ span: 12 }} />
          </>
        );
      case 'digiwin_t100':
      case 'digiwin_yifei':
      case 'digiwin_yizhu':
      case 'digiwin_yituo':
      case 'digiwin_e10':
        return (
          <>
            {common}
            <ProFormText name="username" label="Username" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label="Password" {...secretProps('password')} colProps={{ span: 12 }} />
            <ProFormText name="company_id" label="Company/Tenant ID" colProps={{ span: 12 }} />
          </>
        );
      case 'teamcenter':
        return (
          <>
            {common}
            <ProFormText name="username" label="Username" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label="Password" {...secretProps('password')} colProps={{ span: 12 }} />
            <ProFormText name="database" label="Database" colProps={{ span: 12 }} />
          </>
        );
      case 'windchill':
        return (
          <>
            {common}
            <ProFormText name="username" label="Username" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label="Password" {...secretProps('password')} colProps={{ span: 12 }} />
            <ProFormText name="csrf_token" label="CSRF Token" colProps={{ span: 12 }} />
          </>
        );
      case 'inspur_gs':
      case 'inspur_ps':
      case 'grasp_huihuang':
      case 'chanjet_tplus':
      case 'sunlike_erp':
        return (
          <>
            {common}
            <ProFormText name="app_key" label="App Key" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret')} colProps={{ span: 12 }} />
          </>
        );
      case 'erpnext':
        return (
          <>
            {common}
            <ProFormText name="api_key" label="API Key" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="api_secret" label="API Secret" {...secretProps('api_secret')} colProps={{ span: 12 }} />
          </>
        );
      case 'caxa':
      case 'sanpin_plm':
      case 'sunlike_plm':
      case 'sipm':
      case 'inteplm':
      case 'seeyon':
      case 'landray':
      case 'super_erp':
      case 'tongda_oa':
      case 'digiwin_wms':
      case 'openwms':
      case 'thingsboard':
      case 'kingdee_k3_wise':
      case 'kingdee_eas':
      case 'oracle_fusion':
      case 'oracle_ebs':
        return (
          <>
            {common}
            <ProFormText name="username" label={t('pages.system.applicationConnections.formUsernameLabel')} rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label={t('pages.system.applicationConnections.formPasswordLabel')} {...secretProps('password')} colProps={{ span: 12 }} />
          </>
        );
      case 'dynamics_365':
        return (
          <>
            {common}
            <ProFormText name="tenant_id" label="Tenant ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText name="client_id" label="Client ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="client_secret" label="Client Secret" {...secretProps('client_secret')} colProps={{ span: 12 }} />
          </>
        );
      case 'kingdee_kis':
      case 'cloudhub':
        return (
          <>
            {common}
            <ProFormText name="instance_id" label={t('pages.system.applicationConnections.formInstanceIdLabel')} rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret')} colProps={{ span: 12 }} />
          </>
        );
      case 'weaver':
        return (
          <>
            {common}
            <ProFormText name="appid" label="AppID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="appsecret" label="AppSecret" {...secretProps('appsecret')} colProps={{ span: 12 }} />
          </>
        );
      case 'flux_wms':
        return (
          <>
            {common}
            <ProFormText name="app_key" label="App Key" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret')} colProps={{ span: 12 }} />
            <ProFormText name="warehouse_id" label="Warehouse ID" colProps={{ span: 12 }} />
          </>
        );
      case 'kejian_wms':
      case 'supra_crm':
        return (
          <>
            {common}
            <ProFormText name="client_id" label="Client ID / API Key" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="client_secret" label="Client Secret / API Secret" {...secretProps('client_secret')} colProps={{ span: 12 }} />
          </>
        );
      case 'oracle_netsuite':
        return (
          <>
            {common}
            <ProFormText name="account" label="Account ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText name="consumer_key" label="Consumer Key" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="consumer_secret" label="Consumer Secret" {...secretProps('consumer_secret')} colProps={{ span: 12 }} />
            <ProFormText name="token_id" label="Token ID" colProps={{ span: 12 }} />
            <ProFormText.Password name="token_secret" label="Token Secret" {...secretProps('token_secret', { requiredOnCreate: false })} colProps={{ span: 12 }} />
          </>
        );
      case 'odoo':
        return (
          <>
            {common}
            <ProFormText name="db" label="Database Name" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText name="username" label="Username" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label="Password" {...secretProps('password')} colProps={{ span: 12 }} />
          </>
        );
      case 'alicloud_iot':
        return (
          <>
            <ProFormText name="access_key_id" label="Access Key ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="access_key_secret" label="Access Key Secret" {...secretProps('access_key_secret')} colProps={{ span: 12 }} />
            <ProFormText name="region_id" label="Region ID" initialValue="cn-shanghai" colProps={{ span: 12 }} />
          </>
        );
      case 'huaweicloud_iot':
        return (
          <>
            {common}
            <ProFormText name="app_id" label="App ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="secret" label="App Secret" {...secretProps('secret')} colProps={{ span: 12 }} />
          </>
        );
      case 'jetlinks':
        return (
          <>
            {common}
            <ProFormText.Password name="token" label="Access Token" {...secretProps('token')} colProps={{ span: 24 }} />
          </>
        );
      case 'qidian':
      case 'rootcloud':
      case 'casicloud':
        return (
          <>
            {common}
            <ProFormText name="app_key" label="App Key" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret')} colProps={{ span: 12 }} />
          </>
        );
      case 'salesforce':
        return (
          <>
            <ProFormText name="base_url" label="Base URL" initialValue="https://login.salesforce.com" colProps={{ span: 24 }} />
            <ProFormText name="client_id" label="Client ID" colProps={{ span: 12 }} />
            <ProFormText.Password name="client_secret" label="Client Secret" {...secretProps('client_secret', { requiredOnCreate: false })} colProps={{ span: 12 }} />
            <ProFormText name="username" label="Username" colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label="Password" {...secretProps('password', { requiredOnCreate: false })} colProps={{ span: 12 }} />
            <ProFormText.Password name="security_token" label="Security Token" {...secretProps('security_token', { requiredOnCreate: false })} colProps={{ span: 12 }} />
          </>
        );
      case 'xiaoshouyi':
        return (
          <>
            {common}
            <ProFormText name="app_id" label="App ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret')} colProps={{ span: 12 }} />
            <ProFormText name="grant_type" label="Grant Type" initialValue="client_credentials" colProps={{ span: 12 }} />
          </>
        );
      case 'fenxiang':
        return (
          <>
            {common}
            <ProFormText name="corp_id" label="Corp ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="corp_secret" label="Corp Secret" {...secretProps('corp_secret')} colProps={{ span: 12 }} />
            <ProFormText name="app_id" label="App ID" colProps={{ span: 12 }} />
            <ProFormText.Password name="app_secret" label="App Secret" {...secretProps('app_secret', { requiredOnCreate: false })} colProps={{ span: 12 }} />
          </>
        );
      case 'alicloud_oss':
      case 'huaweicloud_obs':
      case 'aws_s3':
        return (
          <>
            <ProFormText name="endpoint" label="Endpoint" colProps={{ span: 24 }} />
            <ProFormText name="access_key_id" label="Access Key ID" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password
              name={type === 'alicloud_oss' ? 'access_key_secret' : 'secret_access_key'}
              label="Secret Key"
              {...secretProps(type === 'alicloud_oss' ? 'access_key_secret' : 'secret_access_key')}
              colProps={{ span: 12 }}
            />
            <ProFormText name="bucket" label="Bucket" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText name="region" label="Region" colProps={{ span: 12 }} />
          </>
        );
      case 'tencent_cos':
        return (
          <>
            <ProFormText
              name="endpoint"
              label="Endpoint"
              colProps={{ span: 24 }}
              placeholder="可留空，将按 Bucket+Region 自动拼 https://{bucket}.cos.{region}.myqcloud.com"
            />
            <ProFormText name="secret_id" label="SecretId" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="secret_key" label="SecretKey" {...secretProps('secret_key')} colProps={{ span: 12 }} />
            <ProFormText name="bucket" label="Bucket" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText
              name="region"
              label="Region"
              rules={[{ required: true }]}
              colProps={{ span: 12 }}
              placeholder="ap-guangzhou"
            />
          </>
        );
      case 'minio':
      case 'rustfs': {
        const product = type === 'rustfs' ? 'RustFS' : 'MinIO';
        return (
          <>
            <ProFormText
              name="endpoint"
              label="Endpoint"
              rules={[{ required: true }]}
              colProps={{ span: 24 }}
              placeholder={
                type === 'rustfs'
                  ? 'rustfs.example.com:9000 或 http://192.168.1.10:9000'
                  : 'minio.example.com:9000 或 http://192.168.1.10:9000'
              }
              extra="填 S3 API 地址（常见 :9000），不要填控制台端口，也不要带 Bucket 路径；未写协议时由「使用 HTTPS」补全"
            />
            <ProFormSwitch
              name="use_ssl"
              label="使用 HTTPS"
              initialValue={true}
              colProps={{ span: 12 }}
              extra={`强制走 TLS。若 ${product} 仅 HTTP（常见 9000 端口），请关闭，否则会报 WRONG_VERSION_NUMBER`}
            />
            <ProFormText
              name="region"
              label="Region"
              colProps={{ span: 12 }}
              placeholder="us-east-1"
              extra={`多数自建 ${product} 可填 us-east-1`}
            />
            <ProFormText name="access_key" label="Access Key" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="secret_key" label="Secret Key" {...secretProps('secret_key')} colProps={{ span: 12 }} />
            <ProFormText
              name="bucket"
              label="Bucket"
              rules={[{ required: true }]}
              colProps={{ span: 12 }}
              extra="桶名需符合 S3 规则（小写等）；探测走 path-style /{bucket}"
            />
          </>
        );
      }
      case 'qiniu_kodo':
        return (
          <>
            <ProFormText name="endpoint" label="Endpoint" rules={[{ required: true }]} colProps={{ span: 24 }} />
            <ProFormText name="access_key" label="Access Key" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="secret_key" label="Secret Key" {...secretProps('secret_key')} colProps={{ span: 12 }} />
            <ProFormText name="bucket" label="Bucket" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText name="region" label="Region" colProps={{ span: 12 }} />
          </>
        );
      case 'nas_webdav':
        return (
          <>
            <ProFormText name="base_url" label="WebDAV URL" rules={[{ required: true }]} colProps={{ span: 24 }} />
            <ProFormText name="username" label={t('pages.system.applicationConnections.formUsernameLabel')} rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label={t('pages.system.applicationConnections.formPasswordLabel')} {...secretProps('password')} colProps={{ span: 12 }} />
            <ProFormText name="root_path" label="Root Path" initialValue="/" colProps={{ span: 12 }} />
            <ProFormSwitch
              name="verify_ssl"
              label={t('pages.system.applicationConnections.nasVerifySsl')}
              initialValue={false}
              colProps={{ span: 12 }}
            />
            {canNasTrialUpload ? (
              <FormModalGridBlock>
                <Alert
                  title={t('pages.system.applicationConnections.nasTrialUploadHint')}
                  type="info"
                  showIcon
                  style={{ marginBottom: 12 }}
                />
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <Upload
                    maxCount={1}
                    beforeUpload={(file) => {
                      const max = 20 * 1024 * 1024;
                      if (file.size > max) {
                        messageApi.error(t('pages.system.applicationConnections.nasTrialUploadTooLarge'));
                        return Upload.LIST_IGNORE;
                      }
                      setNasTrialFile(file);
                      return false;
                    }}
                    onRemove={() => {
                      setNasTrialFile(null);
                    }}
                    fileList={
                      nasTrialFile
                        ? ([
                            {
                              uid: 'nas-trial',
                              name: nasTrialFile.name,
                              status: 'done',
                            },
                          ] as UploadFile[])
                        : []
                    }
                  >
                    <Button icon={<UploadOutlined />}>
                      {t('pages.system.applicationConnections.nasTrialUploadSelect')}
                    </Button>
                  </Upload>
                  <Button
                    type="default"
                    loading={nasTrialUploading}
                    disabled={!nasTrialFile || nasTrialUploading}
                    onClick={() => void handleNasWebdavTrialUpload()}
                  >
                    {t('pages.system.applicationConnections.nasTrialUploadButton')}
                  </Button>
                </Space>
              </FormModalGridBlock>
            ) : null}
          </>
        );
      case 'nas_smb':
        return (
          <>
            <ProFormText name="host" label="Host" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText name="share" label="Share" rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText name="username" label={t('pages.system.applicationConnections.formUsernameLabel')} rules={[{ required: true }]} colProps={{ span: 12 }} />
            <ProFormText.Password name="password" label={t('pages.system.applicationConnections.formPasswordLabel')} {...secretProps('password')} colProps={{ span: 12 }} />
            <ProFormText name="domain" label="Domain" colProps={{ span: 12 }} />
            <ProFormText name="port" label="Port" initialValue={445} colProps={{ span: 12 }} />
          </>
        );
      case 'aliyun_market':
      case 'tencent_market':
        return (
          <>
            <FormModalGridBlock>
              <Alert
                title={t('pages.system.applicationConnections.cloudMarketHint')}
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
              />
            </FormModalGridBlock>
            <ProFormSelect
              name="scene"
              label={t('pages.system.applicationConnections.cloudMarketScene')}
              rules={[{ required: true }]}
              colProps={{ span: 12 }}
              extra={t('pages.system.applicationConnections.cloudMarketSceneExtra')}
              options={[
                {
                  value: 'express_query',
                  label: t('pages.system.applicationConnections.cloudMarketSceneExpressQuery'),
                },
              ]}
            />
            <ProFormSelect
              name="http_method"
              label={t('pages.system.applicationConnections.cloudMarketMethod')}
              rules={[{ required: true }]}
              colProps={{ span: 12 }}
              extra={t('pages.system.applicationConnections.cloudMarketMethodExtra')}
              options={[
                { value: 'POST', label: 'POST' },
                { value: 'GET', label: 'GET' },
              ]}
            />
            <ProFormText
              name="query_url"
              label={t('pages.system.applicationConnections.cloudMarketQueryUrl')}
              rules={[
                { required: true },
                { pattern: /^https:\/\//, message: t('pages.system.applicationConnections.cloudMarketQueryUrlPattern') },
              ]}
              colProps={{ span: 24 }}
              extra={t('pages.system.applicationConnections.cloudMarketQueryUrlExtra')}
              placeholder={t('pages.system.applicationConnections.cloudMarketQueryUrlPlaceholder')}
            />
            <ProFormText.Password
              name="app_code"
              label={t('pages.system.applicationConnections.cloudMarketAppCode')}
              {...secretProps('app_code')}
              colProps={{ span: 24 }}
              extra={t('pages.system.applicationConnections.cloudMarketAppCodeExtra')}
            />
          </>
        );
      case 'kdniao':
        return (
          <>
            <FormModalGridBlock>
              <Alert
                title={t('pages.system.applicationConnections.kdniaoHint')}
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
              />
            </FormModalGridBlock>
            <ProFormText
              name="ebusiness_id"
              label={t('pages.system.applicationConnections.kdniaoEbusinessId')}
              rules={[{ required: true }]}
              colProps={{ span: 24 }}
              extra={t('pages.system.applicationConnections.kdniaoEbusinessIdExtra')}
            />
            <ProFormText.Password
              name="api_key"
              label={t('pages.system.applicationConnections.kdniaoApiKey')}
              {...secretProps('api_key')}
              colProps={{ span: 24 }}
              extra={t('pages.system.applicationConnections.kdniaoApiKeyExtra')}
            />
          </>
        );
      case 'kuaidi100':
        return (
          <>
            <FormModalGridBlock>
              <Alert
                title={t('pages.system.applicationConnections.kuaidi100Hint')}
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
              />
            </FormModalGridBlock>
            <ProFormText
              name="customer"
              label={t('pages.system.applicationConnections.kuaidi100Customer')}
              rules={[{ required: true }]}
              colProps={{ span: 24 }}
              extra={t('pages.system.applicationConnections.kuaidi100CustomerExtra')}
            />
            <ProFormText.Password
              name="api_key"
              label={t('pages.system.applicationConnections.kuaidi100ApiKey')}
              {...secretProps('api_key')}
              colProps={{ span: 24 }}
              extra={t('pages.system.applicationConnections.kuaidi100ApiKeyExtra')}
            />
          </>
        );
      case 'amap':
        return (
          <>
            <FormModalGridBlock>
              <Alert
                title={t('pages.system.applicationConnections.amapHint')}
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
              />
            </FormModalGridBlock>
            <ProFormText
              name="js_key"
              label={t('pages.system.applicationConnections.amapJsKey')}
              rules={[{ required: true }]}
              colProps={{ span: 24 }}
              extra={t('pages.system.applicationConnections.amapJsKeyExtra')}
            />
            <ProFormText.Password
              name="security_code"
              label={t('pages.system.applicationConnections.amapSecurityCode')}
              {...secretProps('security_code', { requiredOnCreate: false })}
              colProps={{ span: 24 }}
              extra={t('pages.system.applicationConnections.amapSecurityCodeExtra')}
            />
            <ProFormText.Password
              name="rest_key"
              label={t('pages.system.applicationConnections.amapRestKey')}
              {...secretProps('rest_key')}
              colProps={{ span: 24 }}
              extra={t('pages.system.applicationConnections.amapRestKeyExtra')}
            />
          </>
        );
      case 'kuaiai_workbuddy':
        return (
          <>
            <FormModalGridBlock style={{ marginBottom: 4 }}>
              <Alert
                type="warning"
                showIcon
                title={t('app.kuaiai.settings.workbuddyLabAlertTitle')}
                styles={{
                  body: { lineHeight: 1.625 },
                }}
                style={{ marginBottom: 0 }}
                description={
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 8,
                      lineHeight: 1.625,
                    }}
                  >
                    <span>{t('app.kuaiai.settings.workbuddyLabAlertDesc')}</span>
                    <Button
                      type="link"
                      style={{ paddingInline: 0, height: 'auto' }}
                      onClick={() => navigate('/infra/open-api')}
                    >
                      {t('app.kuaiai.settings.openOpenApi')}
                    </Button>
                  </div>
                }
              />
            </FormModalGridBlock>
            <ProFormText
              name="mcp_public_host"
              label={t('app.kuaiai.settings.workbuddyMcpHost')}
              rules={[
                { required: true, message: t('app.kuaiai.settings.workbuddyMcpHostRequired') },
                {
                  validator: async (_, value) => {
                    const result = validateWorkbuddyMcpPublicHostInput(value);
                    if (result === true) return;
                    throw new Error(result);
                  },
                },
              ]}
              colProps={{ span: 24 }}
              extra={t('app.kuaiai.settings.workbuddyMcpHostExtra', {
                path: WORKBUDDY_MCP_PUBLIC_PATH,
              })}
              placeholder="kuaigeyun.com"
              fieldProps={{
                addonBefore: 'https://',
                addonAfter: WORKBUDDY_MCP_PUBLIC_PATH,
              }}
              formItemProps={{
                style: { marginTop: 8 },
              }}
            />
            <ProFormText name="notes" hidden initialValue="" />
            <ProFormText name="tool_profile" hidden initialValue="read_ops_v1" />
          </>
        );
      case 'kuaiai_ocr':
        return (
          <>
            <FormModalGridBlock>
              <Alert
                type="info"
                showIcon
                title={t('pages.system.siteSettings.integrationsDeepseekOcrTitle')}
                description={t('pages.system.siteSettings.integrationsDeepseekOcrHint')}
                style={{ marginBottom: 16 }}
              />
            </FormModalGridBlock>
            <ProFormText
              name="base_url"
              label={t('pages.system.siteSettings.integrationsDeepseekOcrBaseUrl')}
              rules={[{ required: true }]}
              colProps={{ span: 24 }}
              placeholder="https://api.siliconflow.cn/v1"
            />
            <ProFormText
              name="model"
              label={t('pages.system.siteSettings.integrationsDeepseekOcrModel')}
              rules={[{ required: true }]}
              colProps={{ span: 12 }}
              placeholder="deepseek-ai/DeepSeek-OCR"
            />
            <ProFormText.Password
              name="api_key"
              label={t('pages.system.siteSettings.integrationsDeepseekOcrApiKey')}
              tooltip={t('pages.system.siteSettings.integrationsDeepseekOcrApiKeyTooltip')}
              {...secretProps('api_key')}
              colProps={{ span: 12 }}
              placeholder={
                isEdit && sensitiveConfigured.api_key
                  ? t('pages.system.applicationConnections.formSecretKeepPlaceholder')
                  : t('pages.system.siteSettings.integrationsDeepseekOcrApiKeyPlaceholder')
              }
            />
          </>
        );
      case 'deepseek':
      case 'openai':
      case 'qwen':
      case 'zhipu':
      case 'moonshot':
      case 'siliconflow':
        return (
          <>
            <ProFormText
              name="base_url"
              label="API Base URL"
              rules={[{ required: true }]}
              colProps={{ span: 24 }}
            />
            <ProFormText
              name="model"
              label={t('pages.system.applicationConnections.columnModel')}
              rules={[{ required: true }]}
              colProps={{ span: 12 }}
              placeholder="deepseek-v4-flash"
            />
            <ProFormText.Password
              name="api_key"
              label="API Key"
              {...secretProps('api_key')}
              colProps={{ span: 12 }}
              placeholder={
                isEdit && sensitiveConfigured.api_key
                  ? t('pages.system.applicationConnections.formSecretKeepPlaceholder')
                  : t('pages.system.applicationConnections.llmProviderKeyRequired')
              }
            />
          </>
        );
      default:
        return (
          <FormModalGridBlock>
            <Alert title={t('pages.system.applicationConnections.noVisualForm', { type })} type="info" />
          </FormModalGridBlock>
        );
    }
  };

  const canTestInForm = (type: string) => {
    return [
      'feishu', 'dingtalk', 'wecom', 'kuaiai_workbuddy',
      'kingdee_cosmic', 'kingdee_xinghan', 'kingdee_ai_suite', 'kingdee_galaxy', 'kingdee_xingchen',
      'kingdee_eas_cloud', 'kingdee_kis_cloud', 'kingdee_jingdouyun', 'kingdee_k3_wise', 'kingdee_eas', 'kingdee_kis',
      'yonyou_yonbip', 'yonyou_yonsuite', 'yonyou_u9_cloud', 'yonyou_u8_cloud', 'yonyou_nc',
      'yonyou_u8', 'yonyou_u9', 'yonyou_nc5',
      'sap_s4hana', 'sap_bydesign', 'sap_s4hana_op', 'sap_ecc', 'sap_b1',
      'oracle_fusion', 'oracle_netsuite', 'dynamics_365', 'odoo',
      'inspur_gs', 'inspur_ps',
      'digiwin_t100', 'digiwin_e10', 'digiwin_yifei', 'digiwin_yizhu', 'digiwin_yituo',
      'chanjet_tplus', 'erpnext', 'oracle_ebs', 'grasp_huihuang', 'super_erp', 'sunlike_erp',
      'teamcenter', 'windchill', 'caxa', 'sanpin_plm', 'sunlike_plm', 'sipm', 'inteplm',
      'salesforce', 'xiaoshouyi', 'fenxiang', 'qidian', 'supra_crm',
      'weaver', 'seeyon', 'landray', 'cloudhub', 'tongda_oa',
      'rootcloud', 'casicloud', 'alicloud_iot', 'huaweicloud_iot', 'thingsboard', 'jetlinks',
      'flux_wms', 'kejian_wms', 'digiwin_wms', 'openwms',
      'alicloud_oss', 'tencent_cos', 'huaweicloud_obs', 'aws_s3', 'minio', 'rustfs', 'qiniu_kodo',
      'nas_webdav', 'nas_smb', 'kuaiai_ocr', 'amap', 'kuaidi100', 'kdniao', 'aliyun_market', 'tencent_market',
      'deepseek', 'openai', 'qwen', 'zhipu', 'moonshot', 'siliconflow',
    ].includes(type);
  };

  const columns = useMemo<ProColumns<ApplicationConnection>[]>(() => alignProColumns([
    {
      title: t('pages.system.applicationConnections.columnName'),
      dataIndex: 'name',
      width: 180,
      minWidth: 180,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
    },
    {
      title: t('pages.system.applicationConnections.columnCode'),
      dataIndex: 'code',
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
    },
    {
      title: t('pages.system.applicationConnections.columnType'),
      dataIndex: 'type',
      width: 228,
      minWidth: 228,
      uniTableKeepWidth: true,
      resizable: false,
      render: (_, record) => renderConnectorTypeMarker(record.type),
    },
    {
      title: t('pages.system.applicationConnections.columnModel'),
      dataIndex: ['config', 'model'],
      width: 160,
      minWidth: 160,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
      render: (_, record) => {
        if (!isLlmConnectionType(record.type) && !isKuaiaiOcrConnectionType(record.type)) {
          return t('common.dash');
        }
        return record.config?.model || t('common.dash');
      },
    },
    {
      // 备注长短不一：唯一 RemainderFlex
      title: t('common.remark'),
      dataIndex: 'description',
      minWidth: 140,
      uniTableRemainderFlex: true,
      uniTablePrimaryFlex: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
    },
    {
      title: t('pages.system.applicationConnections.columnConnectionStatus'),
      dataIndex: 'is_connected',
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      render: (_, record) => {
        const s = getConnectionStatus(record);
        return <Badge status={s.status} text={s.text} />;
      },
    },
    {
      title: t('common.enabled'),
      dataIndex: 'is_active',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      render: (_, record) =>
        renderSystemActiveTag(
          t,
          record.is_active,
          'common.enabled',
          'common.disabled',
        ),
    },
    {
      title: t('pages.system.applicationConnections.columnLastConnected'),
      dataIndex: 'last_connected_at',
      width: 180,
      minWidth: 180,
      uniTableKeepWidth: true,
      resizable: false,
      valueType: 'dateTime',
      hideInSearch: true,
    },
    {
      title: t('common.createdAt'),
      dataIndex: 'created_at',
      width: 180,
      minWidth: 180,
      uniTableKeepWidth: true,
      resizable: false,
      valueType: 'dateTime',
      hideInSearch: true,
    },
    {
      title: t('common.actions'),
      key: 'action',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) =>
        [
            <Button {...rowActionKind('read')} key="view" onClick={() => handleView(record)} />,
            <Button {...rowActionKind('update')} key="edit" onClick={() => handleEdit(record)} />,
            <Button
              {...rowActionTestConnection('execute')}
              key="test"
              onClick={() => handleTestConnection(record)}
            />,
            record.type === 'wecom' && canSyncContacts ? (
              <Popconfirm
                key="sync-contacts"
                title={t('pages.system.applicationConnections.syncContactsConfirmTitle')}
                description={t('pages.system.applicationConnections.syncContactsConfirmContent')}
                onConfirm={() => handleSyncContacts(record)}
                okText={t('common.confirm')}
                cancelText={t('common.cancel')}
              >
                <Button
                  {...rowActionKind('skip')}
                  {...rowActionLabelKeep()}
                  loading={syncingContactsUuid === record.uuid}
                >
                  {t('pages.system.applicationConnections.syncContacts')}
                </Button>
              </Popconfirm>
            ) : null,
            (record.type === 'kingdee_galaxy' || isKingdeeCosmicOpenApiType(record.type)) &&
            canLoadApiPresets ? (
              <Button
                {...rowActionKind('execute')}
                {...rowActionLabelKeep()}
                key="load-api-presets"
                loading={loadingApiPresetsUuid === record.uuid}
                onClick={() => void handleLoadApiPresets(record)}
              >
                {t('pages.system.applicationConnections.loadApiPresets')}
              </Button>
            ) : null,
            <Popconfirm
              key="delete"
              title={t('pages.system.applicationConnections.deleteConfirmTitle')}
              onConfirm={() => handleDelete(record)}
              okText={t('common.confirm')}
              cancelText={t('common.cancel')}
            >
              <Button {...rowActionKind('delete')} />
            </Popconfirm>,
          ].filter(Boolean),
    },
  ], GLOBAL_DOC_LIST_FIELD_RANK), [t, canSyncContacts, canLoadApiPresets, syncingContactsUuid, loadingApiPresetsUuid, handleView, handleEdit, handleTestConnection, handleSyncContacts, handleLoadApiPresets, handleDelete]);

  const detailColumns = [
    { title: t('pages.system.applicationConnections.columnName'), dataIndex: 'name' },
    { title: t('pages.system.applicationConnections.columnCode'), dataIndex: 'code' },
    {
      title: t('pages.system.applicationConnections.columnType'),
      dataIndex: 'type',
      render: (v: string) => renderConnectorTypeMarker(v),
    },
    {
      title: t('pages.system.applicationConnections.columnModel'),
      dataIndex: 'config',
      render: (_: any, record: ApplicationConnection) =>
        isLlmConnectionType(record.type) || isKuaiaiOcrConnectionType(record.type)
          ? record.config?.model || t('common.dash')
          : t('common.dash'),
    },
    { title: t('common.remark'), dataIndex: 'description' },
    {
      title: t('pages.system.applicationConnections.columnConfig'),
      dataIndex: 'config',
      render: (value: any) => {
        const masked = value ? { ...value } : {};
        SENSITIVE_KEYS.forEach((k) => {
          if (masked[k]) masked[k] = '****';
        });
        return (
          <pre style={{ margin: 0, padding: 8, background: '#f5f5f5', borderRadius: 4, maxHeight: 300, overflow: 'auto', fontSize: 12 }}>
            {JSON.stringify(masked, null, 2)}
          </pre>
        );
      },
    },
    {
      title: t('pages.system.applicationConnections.columnConnectionStatus'),
      dataIndex: 'is_connected',
      render: (v: boolean) => (
        <Badge
          status={v ? 'success' : 'default'}
          text={v ? t('pages.system.applicationConnections.statusConnected') : t('pages.system.applicationConnections.statusDisconnected')}
        />
      ),
    },
    {
      title: t('common.enabled'),
      dataIndex: 'is_active',
      render: (v: boolean) =>
        renderSystemActiveTag(
          t,
          v,
          'common.enabled',
          'common.disabled',
        ),
    },
    { title: t('pages.system.applicationConnections.columnLastConnected'), dataIndex: 'last_connected_at', valueType: 'dateTime' },
    {
      title: t('pages.system.applicationConnections.columnLastError'),
      dataIndex: 'last_error',
      render: (v: string) => (v ? renderSystemTypeMarker(v, 'error') : t('common.dash')),
    },
    { title: t('common.createdAt'), dataIndex: 'created_at', valueType: 'dateTime' },
    { title: t('common.updatedAt'), dataIndex: 'updated_at', valueType: 'dateTime' },
  ];

  return (
    <>
      <ListPageTemplate statCards={statCards}>
        <UniTable<ApplicationConnection>
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('system.applicationConnections')}
          columnPersistenceId="pages.system.application-connections.list-v5"
          actionRef={actionRef}
          columns={columns}
          request={async (params, _sort, _filter, searchFormValues) => {
            const apiParams: any = {
              page: params.current || 1,
              page_size: params.pageSize || 20,
            };
            const search = pickListSearchKeywordOrFields(searchFormValues, 'search');
            if (search) apiParams.search = search;
            const type = pickSearchString(searchFormValues, 'type');
            if (type) apiParams.type = type;
            const isActive = pickSearchTriStateBoolean(searchFormValues, 'is_active');
            if (isActive !== undefined) {
              apiParams.is_active = isActive;
            }
            try {
              const result = await getApplicationConnectionList(apiParams);
              if ((params.current || 1) === 1) {
                try {
                  const allItems = await getApplicationConnectionListAll({
                    search: apiParams.search,
                    type: apiParams.type,
                    is_active: apiParams.is_active,
                  });
                  setAllConnections(allItems);
                } catch {
                  // ignore
                }
              }
              return { data: result.items, success: true, total: result.total };
            } catch (error: any) {
              messageApi.error(error?.message || t('pages.system.applicationConnections.getListFailed'));
              return { data: [], success: false, total: 0 };
            }
          }}
          rowKey="uuid"
          showAdvancedSearch={true}
          showCreateButton
          onCreate={handleCreate}
          createButtonText={t('pages.system.applicationConnections.createButton')}
          enableRowSelection
          onRowSelectionChange={setSelectedRowKeys}
          rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
          showDeleteButton
          onDelete={handleBatchDelete}
          deleteButtonText={t('common.batchDelete')}
          deleteConfirmTitle={t('pages.system.applicationConnections.batchDeleteTitle')}
          deleteConfirmDescription={(c) => t('pages.system.applicationConnections.batchDeleteDescription', { count: c })}
          toolBarRender={() =>
            selectedRowKeys.length > 0
              ? [
                  <Button {...rowActionKind('read')} key="batch-test" onClick={handleBatchTest}>{t('pages.system.applicationConnections.batchTestButton')}</Button>,
                  <Button {...rowActionKind('update')} key="batch-enable" onClick={() => handleBatchStatus(true)}>{t('pages.system.applicationConnections.batchEnableButton')}</Button>,
                  <Button {...rowActionKind('update')} key="batch-disable" onClick={() => handleBatchStatus(false)}>{t('pages.system.applicationConnections.batchDisableButton')}</Button>,
                ]
              : []
          }
          showImportButton
          onImport={async (data) => {
            if (!data || data.length < 2) {
              messageApi.warning(t('pages.system.applicationConnections.importDataRequired'));
              return;
            }
            const headers = (data[0] || []).map((h: any) => String(h || '').trim());
            const rows = data.slice(2).filter((row: any[]) =>
              row.some((c: any) => c != null && String(c).trim()),
            );
            const headerIndexMap = resolveFactoryImportHeaderIndexMap(
              headers,
              applicationConnectionImportTemplate.importHeaderMap,
            );
            const val = (row: any[], field: string) => {
              const idx = headerIndexMap[field];
              return idx !== undefined && row[idx] != null ? row[idx] : undefined;
            };
            let done = 0;
            const ts = Date.now();
            for (let i = 0; i < rows.length; i++) {
              const row = rows[i];
              const name = val(row, 'name');
              const code = val(row, 'code');
              const type = val(row, 'type');
              if (name && code && type) {
                let config: Record<string, any> = {};
                const configJson = val(row, 'configJson');
                if (configJson) {
                  try {
                    config = JSON.parse(String(configJson));
                  } catch {
                    config = {};
                  }
                }
                const isActiveRaw = val(row, 'isActive');
                await createApplicationConnection({
                  name: String(name),
                  code: `${String(code).replace(/[^a-z0-9_]/g, '_').slice(0, 30)}_${ts}${i}`,
                  type: String(type),
                  config,
                  description: val(row, 'description') ? String(val(row, 'description')) : undefined,
                  is_active:
                    isActiveRaw !== 'false' && isActiveRaw !== '0' && isActiveRaw !== '',
                });
                done++;
              }
            }
            messageApi.success(t('pages.system.applicationConnections.importSuccess', { count: done }));
    actionRef.current?.reload();
          }}
          importHeaders={applicationConnectionImportTemplate.importHeaders}
          importExampleRow={applicationConnectionImportTemplate.importExampleRow}
          importFieldMap={applicationConnectionImportTemplate.importHeaderMap}
          showExportButton
          onExport={async (type, keys, pageData) => {
            let items: ApplicationConnection[] = [];
            if (type === 'selected' && keys?.length) {
              items = await Promise.all(keys.map((k) => getApplicationConnectionByUuid(String(k))));
            } else if (type === 'currentPage' && pageData?.length) {
              items = pageData;
            } else {
              items = await getApplicationConnectionListAll();
            }
            if (items.length === 0) {
              messageApi.warning(t('common.exportNoData'));
              return;
            }
            await downloadRecordsAsXlsx(
              items as Array<Record<string, unknown>>,
              t('pages.system.applicationConnections.exportFileName', {
                date: todaySiteDateString(),
              }),
            );
            messageApi.success(t('common.exportSuccess', { count: items.length }));
          }}
        />
      </ListPageTemplate>

      <FormModalTemplate
        title={
          <Space size={8} align="center">
            <span>
              {isEdit
                ? t('pages.system.applicationConnections.editModalTitle')
                : t('pages.system.applicationConnections.createModalTitle')}
            </span>
            {formInitialValues?.type
              ? renderConnectorTypeMarker(String(formInitialValues.type), { hideIcon: true })
              : null}
          </Space>
        }
        open={modalVisible}
        onClose={() => {
          setModalVisible(false);
          setFormInitialValues(undefined);
          setSensitiveConfigured({});
          setNasTrialFile(null);
          setNasTrialUploading(false);
        }}
        onFinish={handleSubmit}
        isEdit={isEdit}
        initialValues={formInitialValues}
        loading={formLoading}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        formRef={formRef}
        grid
        extraFooter={
          <ProFormDependency name={['type']}>
            {({ type }) => {
              if (!type || !canTestInForm(type)) return null;
              return (
                <Button
                  type="default"
                  icon={<ApiOutlined />}
                  loading={testingConnection}
                  onClick={handleTestConnectionInForm}
                >
                  {t('pages.system.applicationConnections.testConnection')}
                </Button>
              );
            }}
          </ProFormDependency>
        }
      >
        <ProFormText name="type" hidden />
        <ProFormText
          name="code"
          label={t('pages.system.applicationConnections.columnCode')}
          rules={[
            { required: true },
            { pattern: /^[a-z0-9_]+$/, message: t('pages.system.applicationConnections.codePattern') },
          ]}
          placeholder={t('pages.system.applicationConnections.codePlaceholder')}
          disabled={isEdit}
          colProps={{ span: 12 }}
        />
        <ProFormText
          name="name"
          label={t('pages.system.applicationConnections.columnName')}
          rules={[{ required: true }]}
          placeholder={t('pages.system.applicationConnections.namePlaceholder')}
          colProps={{ span: 12 }}
        />
        <ProFormDependency name={['type']}>
          {({ type }) => {
            if (!type) return null;
            return renderConfigForm(type);
          }}
        </ProFormDependency>
        <ProFormTextArea
          name="description"
          label={t('common.remark')}
          placeholder={t('pages.system.applicationConnections.descPlaceholder')}
          fieldProps={{ rows: 3 }}
          colProps={{ span: 24 }}
        />
        <ProFormSwitch name="is_active" label={t('common.enabled')} colProps={{ span: 12 }} />
      </FormModalTemplate>

      <AppConnectorMarket
        open={connectorMarketVisible}
        onClose={() => setConnectorMarketVisible(false)}
        onSelect={handleConnectorSelect}
        initialCategory={connectorMarketInitialCategory}
      />

      <SystemMasterDetailDrawer
        title={t('pages.system.applicationConnections.detailTitle')}
        open={drawerVisible}
        onClose={() => {
          setDrawerVisible(false);
          setDetailData(null);
          setDetailError(null);
        }}
        detail={detailData}
        detailColumns={detailColumns}
        loading={detailLoading}
        error={detailError}
        onRetry={() => {
          const uuid = detailRetryUuidRef.current;
          if (uuid) void loadDetail(uuid);
        }}
        extra={
          detailData ? (
            <DetailDrawerActions
              items={[
                {
                  key: 'test',
                  visible: true,
                  render: (
                    <Button icon={<ApiOutlined />} onClick={() => handleTestConnection(detailData)}>
                      {t('pages.system.applicationConnections.testConnection')}
                    </Button>
                  ),
                },
                {
                  key: 'wecom-sync',
                  visible: detailData.type === 'wecom' && canSyncContacts,
                  render: (
                    <Popconfirm
                      title={t('pages.system.applicationConnections.syncContactsConfirmTitle')}
                      description={t('pages.system.applicationConnections.syncContactsConfirmContent')}
                      onConfirm={() => handleSyncContacts(detailData)}
                      okText={t('common.confirm')}
                      cancelText={t('common.cancel')}
                    >
                      <Button
                        icon={<SyncOutlined />}
                        loading={syncingContactsUuid === detailData.uuid}
                      >
                        {t('pages.system.applicationConnections.syncContacts')}
                      </Button>
                    </Popconfirm>
                  ),
                },
                {
                  key: 'load-api-presets',
                  visible:
                    (detailData.type === 'kingdee_galaxy' ||
                      isKingdeeCosmicOpenApiType(detailData.type)) &&
                    canLoadApiPresets,
                  render: (
                    <Button
                      icon={<ApiOutlined />}
                      loading={loadingApiPresetsUuid === detailData.uuid}
                      onClick={() => void handleLoadApiPresets(detailData)}
                    >
                      {t('pages.system.applicationConnections.loadApiPresets')}
                    </Button>
                  ),
                },
                {
                  key: 'edit',
                  visible: true,
                  render: (
                    <Button {...rowActionKind('update')} icon={<EditOutlined />} onClick={() => handleEdit(detailData)}>
                      {t('common.edit')}
                    </Button>
                  ),
                },
              ]}
            />
          ) : null
        }
      />
    </>
  );
};

export default ApplicationConnectionsListPage;
