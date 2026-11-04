/**
 * 统一外推批次面板（标准形态以工单推送为准）：
 * UniPullQueryModal 多选候选 → profile 多选 →（金蝶）连接器/Save 接口 → 预览 dry-run → /document-push。
 * SyncPushHub 内嵌时设 embedded。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Empty, Flex, Modal, Select, Space, Switch, Table, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import type { TableColumnsType } from 'antd';
import { useTranslation } from 'react-i18next';
import {
  UniPullQueryModal,
  useUniPullQuery,
} from '../../../components/uni-pull-query';
import {
  getApplicationConnectionListAll,
  type ApplicationConnection,
} from '../../../services/applicationConnection';
import type { API } from '../../../services/apiManagement';
import { loadAllActiveApis, sortApisByPreferredHints } from '../../../utils/activeApiSelectOptions';
import { ThemedSegmented } from '../../../components/themed-segmented/ThemedSegmented';
import { getDataSourceListAllMatching, type DataSource } from '../../../services/dataSource';
import { getDatasetList, type Dataset } from '../../../services/dataset';
import {
  filterProfilesForSource,
  listDocumentPushProfiles,
  pushDocumentExternal,
} from '../services/document-push';
import { DocumentPushApiDefaultsModal } from './DocumentPushApiDefaultsModal';
import { getApiErrorMessage } from '../../../utils/errorHandler';

export const DOCUMENT_PUSH_PROFILE_LABEL_KEYS: Record<string, string> = {
  kingdee_prd_mo: 'app.kuaizhizao.documentPush.profile.kingdee_prd_mo',
  oa_http_webhook: 'app.kuaizhizao.documentPush.profile.oa_http_webhook',
  feishu_im_notify: 'app.kuaizhizao.documentPush.profile.feishu_im_notify',
  kingdee_prd_morpt: 'app.kuaizhizao.documentPush.profile.kingdee_prd_morpt',
  kingdee_sal_saleorder: 'app.kuaizhizao.documentPush.profile.kingdee_sal_saleorder',
  kingdee_pur_purchaseorder: 'app.kuaizhizao.documentPush.profile.kingdee_pur_purchaseorder',
  kingdee_im_purinbill: 'app.kuaizhizao.documentPush.profile.kingdee_im_purinbill',
  kingdee_im_saloutbill: 'app.kuaizhizao.documentPush.profile.kingdee_im_saloutbill',
  kingdee_im_otheroutbill: 'app.kuaizhizao.documentPush.profile.kingdee_im_otheroutbill',
  kingdee_im_otherinbill: 'app.kuaizhizao.documentPush.profile.kingdee_im_otherinbill',
  kingdee_im_surplusbill: 'app.kuaizhizao.documentPush.profile.kingdee_im_surplusbill',
  kingdee_im_deficitbill: 'app.kuaizhizao.documentPush.profile.kingdee_im_deficitbill',
  kingdee_stk_miscellaneous: 'app.kuaizhizao.documentPush.profile.kingdee_stk_miscellaneous',
  kingdee_bd_material: 'app.kuaizhizao.documentPush.profile.kingdee_bd_material',
  kingdee_eng_bom: 'app.kuaizhizao.documentPush.profile.kingdee_eng_bom',
  kingdee_eng_process: 'app.kuaizhizao.documentPush.profile.kingdee_eng_process',
};

export interface DocumentPushTargetBinding {
  connection_code?: string;
  save_api_uuid?: string;
  target_profile: string;
  push_mode?: 'auto' | 'manual';
  trigger_actions?: string[];
  destination_kind?: 'api' | 'data_source';
  data_source_uuid?: string;
  dataset_uuid?: string;
  /** 仅点过确认保存的目标。缺省的历史行不展示。 */
  user_saved?: boolean;
  /** 是否推送；关闭后自动外推/列表推送按钮/详情外推记录均关闭。缺省 true。 */
  push_enabled?: boolean;
}

export interface DocumentPushBindingState {
  targets?: DocumentPushTargetBinding[];
  /** 已保存过出站目标（含空列表）。未点确认的目标不展示。 */
  targets_configured?: boolean;
  trigger_actions?: string[];
  connection_code?: string;
  save_api_uuid?: string;
  sync_mode?: string;
  schedule_interval_minutes?: number;
}

export interface DocumentPushBatchPanelProps<T extends { id: number }> {
  open: boolean;
  onClose: () => void;
  onComplete?: () => void;
  embedded?: boolean;
  preferIds?: number[];
  sourceType: string;
  /**
   * 偏好勾选（与 GET /document-push/profiles ∩ source 求交）。
   * 空数组 = 该 source 接口返回的全部已知 profile 作为默认；禁止写死「仅金蝶」。
   */
  defaultProfiles?: string[];
  /** 勾选后需要金蝶连接器 + Save 接口的 profile */
  kingdeeProfiles?: string[];
  title: string;
  hint: string;
  pipelineDesc: string;
  searchPlaceholder: string;
  needSelectMessage: string;
  confirmText?: string;
  columns: TableColumnsType<T>;
  getRowLabel: (row: T) => string;
  loadCandidates: (params: {
    keyword: string;
    page: number;
    pageSize: number;
    preferIds: number[];
  }) => Promise<{ data: T[]; total: number }>;
  /** @deprecated 不再用于过滤下拉；写入接口列表与 sync-from-source 相同（全部启用接口，saveApiSearchHints 仅排序）。 */
  matchSaveApi?: (api: API, connection: ApplicationConnection) => boolean;
  preferSaveApi?: (items: API[]) => string | undefined;
  /** 多金蝶目标时按 profile 解析各自写入接口；缺省回落 preferSaveApi / 当前选中 */
  resolveSaveApiForProfile?: (profile: string, items: API[]) => string | undefined;
  saveApiSearchHints?: string[];
  loadBinding?: () => Promise<DocumentPushBindingState | null | undefined>;
  saveBinding?: (payload: DocumentPushBindingState) => Promise<unknown>;
  /** 自动推送时可选的触发动作；缺省为提交/审核 */
  bindActionOptions?: Array<{ label: string; value: string }>;
  showScheduleControls?: boolean;
  successCountKey?: string;
  partialCountKey?: string;
  failedTitleKey?: string;
  skippedHintKey?: string;
}

function defaultPreferSaveApi(items: API[]): string | undefined {
  return items[0]?.uuid;
}

const EMPTY_STRING_ARRAY: string[] = [];

export function DocumentPushBatchPanel<T extends { id: number }>({
  open,
  onClose,
  onComplete,
  embedded = false,
  preferIds,
  sourceType,
  defaultProfiles = EMPTY_STRING_ARRAY,
  kingdeeProfiles = EMPTY_STRING_ARRAY,
  title,
  hint,
  searchPlaceholder,
  needSelectMessage,
  confirmText,
  columns,
  getRowLabel,
  loadCandidates,
  preferSaveApi = defaultPreferSaveApi,
  resolveSaveApiForProfile,
  saveApiSearchHints = EMPTY_STRING_ARRAY,
  loadBinding,
  saveBinding,
  bindActionOptions,
  successCountKey = 'app.kuaizhizao.documentPush.batch.success',
  partialCountKey = 'app.kuaizhizao.documentPush.batch.partial',
  failedTitleKey = 'app.kuaizhizao.documentPush.pushFailed',
  skippedHintKey = 'app.kuaizhizao.documentPush.batch.skippedHint',
}: DocumentPushBatchPanelProps<T>): React.ReactElement | null {
  // 关闭态直接不渲染：hooks 仍执行，但下方网络 effect 均以 open 门控
  // （embedded Hub 在 push Tab 未激活时由上层不挂载本组件）
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const resolvedBindActionOptions = useMemo(
    () =>
      bindActionOptions?.length
        ? bindActionOptions
        : [
            { label: t('permission.action.submit'), value: 'submit' },
            { label: t('permission.action.approve'), value: 'approve' },
          ],
    [bindActionOptions, t],
  );
  /** 自动推送默认勾选全部绑定按钮（如确认入库），避免空 trigger_actions 导致无感外推永不触发 */
  const defaultAutoBindActions = useMemo(
    () => resolvedBindActionOptions.map((option) => String(option.value)).filter(Boolean),
    [resolvedBindActionOptions],
  );
  const [connectors, setConnectors] = useState<ApplicationConnection[]>([]);
  const [connectionCode, setConnectionCode] = useState<string | undefined>();
  const [saveApis, setSaveApis] = useState<API[]>([]);
  const [saveApiUuid, setSaveApiUuid] = useState<string | undefined>();
  /** 按目标记住写入接口；列表名称与落库均优先用它，避免只显示 profile 文案或被 prefer 冲掉 */
  const [saveApiUuids, setSaveApiUuids] = useState<Record<string, string | undefined>>({});
  const [syncMode, setSyncMode] = useState<string>('manual_full');
  const [targetModes, setTargetModes] = useState<Record<string, 'auto' | 'manual'>>({});
  const [targetPushEnabled, setTargetPushEnabled] = useState<Record<string, boolean>>({});
  const [targetActionMap, setTargetActionMap] = useState<Record<string, string[]>>({});
  const [destinationKinds, setDestinationKinds] = useState<Record<string, 'api' | 'data_source'>>({});
  const [dataSourceUuids, setDataSourceUuids] = useState<Record<string, string | undefined>>({});
  const [dataSources, setDataSources] = useState<DataSource[]>([]);
  const [dataSourcesLoading, setDataSourcesLoading] = useState(false);
  const [datasetUuids, setDatasetUuids] = useState<Record<string, string | undefined>>({});
  const [writeDatasets, setWriteDatasets] = useState<Dataset[]>([]);
  const [rememberBinding, setRememberBinding] = useState(true);
  const [settingProfile, setSettingProfile] = useState<string | null>(null);
  const [apiDefaultsOpen, setApiDefaultsOpen] = useState(false);
  const [apiDefaultsUuid, setApiDefaultsUuid] = useState<string | undefined>();
  const [scheduleIntervalMinutes, setScheduleIntervalMinutes] = useState<number>(15);
  const [connectorsLoading, setConnectorsLoading] = useState(false);
  const [apisLoading, setApisLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [targetProfiles, setTargetProfiles] = useState<string[]>([]);
  const [profileOptions, setProfileOptions] = useState<Array<{ label: string; value: string }>>([]);
  const preferIdsRef = useRef<number[]>([]);
  const prefilledRef = useRef(false);
  /** 添加目标：保存前只在设置弹窗，不进列表（对齐入站 pendingNewSourceDraft） */
  const [pendingNewProfile, setPendingNewProfile] = useState<string | null>(null);
  const connectionCodeRef = useRef<string | undefined>();
  const saveApiUuidRef = useRef<string | undefined>();
  const saveApiUuidsRef = useRef<Record<string, string | undefined>>({});
  const syncModeRef = useRef('manual_full');
  const settingSnapshotRef = useRef<{
    connection?: string;
    api?: string;
    mode: 'auto' | 'manual';
    pushEnabled: boolean;
    actions: string[];
    destination: 'api' | 'data_source';
    dataSourceUuid?: string;
  } | null>(null);
  const scheduleIntervalRef = useRef(15);
  const rememberBindingRef = useRef(true);
  const targetModesRef = useRef<Record<string, 'auto' | 'manual'>>({});
  const targetPushEnabledRef = useRef<Record<string, boolean>>({});
  const destinationKindsRef = useRef<Record<string, 'api' | 'data_source'>>({});
  const dataSourceUuidsRef = useRef<Record<string, string | undefined>>({});
  const datasetUuidsRef = useRef<Record<string, string | undefined>>({});
  const targetActionMapRef = useRef<Record<string, string[]>>({});
  const pushOnlyProfileRef = useRef<string | null>(null);
  const settingProfileRef = useRef<string | null>(null);
  const targetProfilesRef = useRef<string[]>([]);
  const profileOptionsRef = useRef<Array<{ label: string; value: string }>>([]);
  const saveApisRef = useRef<API[]>([]);
  const resolveSaveApiForProfileRef = useRef(resolveSaveApiForProfile);
  connectionCodeRef.current = connectionCode;
  saveApiUuidRef.current = saveApiUuid;
  saveApiUuidsRef.current = saveApiUuids;
  syncModeRef.current = syncMode;
  scheduleIntervalRef.current = scheduleIntervalMinutes;
  rememberBindingRef.current = rememberBinding;
  targetModesRef.current = targetModes;
  targetPushEnabledRef.current = targetPushEnabled;
  destinationKindsRef.current = destinationKinds;
  dataSourceUuidsRef.current = dataSourceUuids;
  datasetUuidsRef.current = datasetUuids;
  targetActionMapRef.current = targetActionMap;
  targetProfilesRef.current = targetProfiles;
  profileOptionsRef.current = profileOptions;
  saveApisRef.current = saveApis;
  resolveSaveApiForProfileRef.current = resolveSaveApiForProfile;

  const pickSaveApiUuidForProfile = useCallback(
    (profile: string, fallback?: string) => {
      const bound = String(saveApiUuidsRef.current[profile] || '').trim();
      if (bound) return bound;
      const resolve = resolveSaveApiForProfileRef.current;
      if (resolve) {
        const picked = resolve(profile, saveApisRef.current);
        if (picked) return picked;
      }
      return fallback || saveApiUuidRef.current;
    },
    [],
  );

  /** 含设置弹窗中的待添加目标；就绪判定与预览/推送不得只看已落列表的 targetProfiles */
  const readinessProfiles = useMemo(() => {
    const profiles = new Set(targetProfiles);
    if (settingProfile) profiles.add(settingProfile);
    if (pendingNewProfile) profiles.add(pendingNewProfile);
    return [...profiles];
  }, [pendingNewProfile, settingProfile, targetProfiles]);

  const needsKingdeeConnector = useMemo(
    () => readinessProfiles.some((p) => kingdeeProfiles.includes(p)),
    [kingdeeProfiles, readinessProfiles],
  );

  const selectedConnector = useMemo(
    () => connectors.find((row) => row.code === connectionCode),
    [connectionCode, connectors],
  );

  const profileLabel = useCallback(
    (profile: string) => {
      const key = DOCUMENT_PUSH_PROFILE_LABEL_KEYS[profile];
      if (key) return t(key);
      return profile;
    },
    [t],
  );

  const loadConnectors = useCallback(async () => {
    setConnectorsLoading(true);
    try {
      const rows = await getApplicationConnectionListAll({
        is_active: true,
      });
      setConnectors(rows);
      setConnectionCode((prev) => {
        if (prev && rows.some((row) => row.code === prev)) return prev;
        return rows.length === 1 ? rows[0]?.code : undefined;
      });
    } catch {
      setConnectors([]);
      setConnectionCode(undefined);
    } finally {
      setConnectorsLoading(false);
    }
  }, []);

  // 内容稳定的字符串 key：父页常传内联数组，引用变化不得触发重复请求
  const defaultProfilesKey = defaultProfiles.join('|');
  const saveApiHintsKey = saveApiSearchHints.join('|');
  const saveApiSearchHintsRef = useRef(saveApiSearchHints);
  saveApiSearchHintsRef.current = saveApiSearchHints;
  const defaultProfilesRef = useRef(defaultProfiles);
  defaultProfilesRef.current = defaultProfiles;
  const profileLabelRef = useRef(profileLabel);
  profileLabelRef.current = profileLabel;

  const loadSaveApis = useCallback(
    async (connection: ApplicationConnection | undefined) => {
      if (!connection) {
        setSaveApis([]);
        setSaveApiUuid(undefined);
        return;
      }
      setApisLoading(true);
      try {
        let items = await loadAllActiveApis();
        items = sortApisByPreferredHints(items, saveApiSearchHintsRef.current);
        setSaveApis(items);
        setSaveApiUuid((prev) => {
          if (prev && items.some((api) => api.uuid === prev)) return prev;
          const bound = Object.values(saveApiUuidsRef.current).find(
            (uuid) => uuid && items.some((api) => api.uuid === uuid),
          );
          if (bound) return bound;
          return preferSaveApi(items);
        });
      } catch {
        setSaveApis([]);
        setSaveApiUuid(undefined);
      } finally {
        setApisLoading(false);
      }
    },
    // saveApiHintsKey：内容变才重建；避免内联 ['生产汇报',…] 每帧换引用
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hints via ref + key
    [preferSaveApi, saveApiHintsKey],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const labelOf = profileLabelRef.current;
    setProfilesLoading(true);
    setProfilesLoaded(false);
    void (async () => {
      try {
        const rows = await listDocumentPushProfiles();
        if (cancelled) return;
        const available = filterProfilesForSource(rows, sourceType);
        setProfileOptions(
          available.map((value) => ({
            value,
            label: labelOf(value),
          })),
        );
      } catch {
        if (cancelled) return;
        setProfileOptions([]);
      } finally {
        if (!cancelled) {
          setProfilesLoading(false);
          setProfilesLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional stable keys
  }, [defaultProfilesKey, open, sourceType]);

  useEffect(() => {
    // 关闭态 / 非金蝶目标不拉 /core/apis，避免列表页或 sync Tab 误打
    if (!open || !needsKingdeeConnector) return;
    void loadSaveApis(selectedConnector);
  }, [loadSaveApis, needsKingdeeConnector, open, selectedConnector]);

  useEffect(() => {
    if (!open) return;
    // 对齐入站：打开先空表，只回填接口里已经保存的目标，绝不填默认 profile
    setTargetProfiles([]);
    setPendingNewProfile(null);
    setSettingProfile(null);
    if (!loadBinding) return;
    let cancelled = false;
    void (async () => {
      try {
        const binding = await loadBinding();
        if (cancelled) return;
        if (!binding) {
          setTargetProfiles([]);
          setSaveApiUuids({});
          return;
        }
        const rows = (binding.targets || []).filter((row) =>
          sourceType === 'purchase_order' ? row.user_saved === true : Boolean(row.target_profile),
        );
        setTargetProfiles(rows.map((row) => row.target_profile).filter(Boolean));
        const modes: Record<string, 'auto' | 'manual'> = {};
        const enabledMap: Record<string, boolean> = {};
        const actions: Record<string, string[]> = {};
        const kinds: Record<string, 'api' | 'data_source'> = {};
        const sources: Record<string, string | undefined> = {};
        const datasets: Record<string, string | undefined> = {};
        const apis: Record<string, string | undefined> = {};
        for (const row of rows) {
          modes[row.target_profile] = row.push_mode === 'manual' ? 'manual' : 'auto';
          enabledMap[row.target_profile] = row.push_enabled !== false;
          actions[row.target_profile] = row.trigger_actions?.length
            ? row.trigger_actions
            : binding.trigger_actions || [];
          kinds[row.target_profile] =
            row.destination_kind === 'data_source' ? 'data_source' : 'api';
          sources[row.target_profile] = row.data_source_uuid;
          datasets[row.target_profile] = row.dataset_uuid;
          if (row.save_api_uuid) apis[row.target_profile] = row.save_api_uuid;
        }
        setTargetModes(modes);
        setTargetPushEnabled(enabledMap);
        setTargetActionMap(actions);
        setDestinationKinds(kinds);
        setDataSourceUuids(sources);
        setDatasetUuids(datasets);
        setSaveApiUuids(apis);
        const kd = rows.find((row) => row.connection_code || row.save_api_uuid);
        if (kd?.connection_code) setConnectionCode(kd.connection_code);
        else if (binding.connection_code) setConnectionCode(binding.connection_code);
        if (kd?.save_api_uuid) setSaveApiUuid(kd.save_api_uuid);
        else if (binding.save_api_uuid) setSaveApiUuid(binding.save_api_uuid);
        if (binding.sync_mode) setSyncMode(binding.sync_mode);
        if (binding.schedule_interval_minutes) {
          setScheduleIntervalMinutes(binding.schedule_interval_minutes);
        }
      } catch {
        if (cancelled) return;
        setTargetProfiles([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadBinding, open, sourceType]);

  const allowedProfileSet = useMemo(
    () => new Set(profileOptions.map((o) => o.value)),
    [profileOptions],
  );

  const profilesReady = useMemo(() => {
    if (!profilesLoaded || profilesLoading) return false;
    if (!profileOptions.length || !readinessProfiles.length) return false;
    return readinessProfiles.every((p) => allowedProfileSet.has(p));
  }, [
    allowedProfileSet,
    profileOptions.length,
    profilesLoaded,
    profilesLoading,
    readinessProfiles,
  ]);

  const connectorReady = useMemo(() => {
    const needsApiConnector = readinessProfiles.some(
      (profile) => kingdeeProfiles.includes(profile) && (destinationKinds[profile] ?? 'api') === 'api',
    );
    if (!needsApiConnector) return true;
    if (connectorsLoading) return false;
    if (!connectionCode) return false;
    if (apisLoading) return false;
    const kdProfiles = readinessProfiles.filter(
      (profile) =>
        kingdeeProfiles.includes(profile) &&
        (destinationKinds[profile] ?? 'api') === 'api',
    );
    if (kdProfiles.some((profile) => !pickSaveApiUuidForProfile(profile, saveApiUuid))) {
      return false;
    }
    return true;
  }, [
    apisLoading,
    connectionCode,
    connectorsLoading,
    destinationKinds,
    kingdeeProfiles,
    pickSaveApiUuidForProfile,
    readinessProfiles,
    saveApiUuid,
  ]);

  const pushReady = profilesReady && connectorReady;
  const pushReadyRef = useRef(pushReady);
  pushReadyRef.current = pushReady;

  const notReadyReason = useMemo(() => {
    if (!profilesLoaded || profilesLoading) {
      return t('app.kuaizhizao.documentPush.batch.profilesLoading');
    }
    if (!profileOptions.length) {
      return t('app.kuaizhizao.documentPush.batch.noProfiles');
    }
    if (
      !readinessProfiles.length ||
      !readinessProfiles.every((p) => allowedProfileSet.has(p))
    ) {
      return t('app.kuaizhizao.documentPush.batch.needTargetProfile');
    }
    if (needsKingdeeConnector && !connectionCode) {
      return t('app.kuaizhizao.documentPush.batch.needConnector');
    }
    if (
      needsKingdeeConnector &&
      readinessProfiles.some(
        (profile) =>
          kingdeeProfiles.includes(profile) &&
          (destinationKinds[profile] ?? 'api') === 'api' &&
          !pickSaveApiUuidForProfile(profile, saveApiUuid),
      )
    ) {
      return t('app.kuaizhizao.documentPush.batch.needApi');
    }
    return null;
  }, [
    allowedProfileSet,
    connectionCode,
    destinationKinds,
    kingdeeProfiles,
    needsKingdeeConnector,
    pickSaveApiUuidForProfile,
    readinessProfiles,
    profileOptions.length,
    profilesLoaded,
    profilesLoading,
    saveApiUuid,
    t,
  ]);

  const pull = useUniPullQuery<T>({
    rowKey: 'id',
    selectionType: 'checkbox',
    loadData: async ({ keyword, page, pageSize }) => {
      const res = await loadCandidates({
        keyword,
        page,
        pageSize,
        preferIds: preferIdsRef.current,
      });
      return { data: res.data || [], total: res.total || 0 };
    },
    onConfirm: async (_keys, rows) => {
      // 未就绪禁止推送与成功 toast
      if (!pushReadyRef.current) {
        Modal.warning({
          title,
          content: notReadyReason || t('components.syncPushHub.pushNotReady'),
        });
        return;
      }
      const ids = rows.map((row) => Number(row.id)).filter((id) => Number.isFinite(id) && id > 0);
      if (!ids.length) {
        Modal.warning({ title, content: needSelectMessage });
        return;
      }
      const conn = connectionCodeRef.current;
      const apiUuid = saveApiUuidRef.current;
      const allowed = new Set(profileOptionsRef.current.map((o) => o.value));
      const onlyProfile = pushOnlyProfileRef.current;
      // 设置弹窗内推送：onlyProfile 可能仍是 pending，尚未写入 targetProfiles
      const profiles = (
        onlyProfile
          ? allowed.has(onlyProfile)
            ? [onlyProfile]
            : []
          : targetProfilesRef.current.filter(
              (p) => p && allowed.has(p) && (targetModesRef.current[p] ?? 'auto') === 'manual',
            )
      ).filter((p) => targetPushEnabledRef.current[p] !== false);
      if (!profiles.length) {
        Modal.warning({
          title,
          content:
            onlyProfile && targetPushEnabledRef.current[onlyProfile] === false
              ? t('app.kuaizhizao.documentPush.batch.pushEnabledOffHint')
              : t('app.kuaizhizao.documentPush.batch.needTargetProfile'),
        });
        return;
      }
      const dataSourceProfiles = profiles.filter(
        (profile) => (destinationKindsRef.current[profile] ?? 'api') === 'data_source',
      );
      if (dataSourceProfiles.some((profile) => !datasetUuidsRef.current[profile])) {
        Modal.warning({
          title,
          content: t('app.kuaizhizao.documentPush.batch.needWriteDataset'),
        });
        return;
      }
      const apiProfiles = profiles.filter(
        (profile) => (destinationKindsRef.current[profile] ?? 'api') !== 'data_source',
      );
      const needKd = apiProfiles.some((p) => kingdeeProfiles.includes(p));
      if (needKd && !conn) {
        Modal.warning({
          title,
          content: t('app.kuaizhizao.documentPush.batch.needConnector'),
        });
        return;
      }
      if (
        needKd &&
        apiProfiles.some(
          (profile) =>
            kingdeeProfiles.includes(profile) && !pickSaveApiUuidForProfile(profile, apiUuid),
        )
      ) {
        Modal.warning({
          title,
          content: t('app.kuaizhizao.documentPush.batch.needApi'),
        });
        return;
      }
      try {
        if (saveBinding && rememberBindingRef.current) {
          const listed = targetProfilesRef.current.filter((p) => p && allowed.has(p));
          const allProfiles =
            onlyProfile && allowed.has(onlyProfile) && !listed.includes(onlyProfile)
              ? [...listed, onlyProfile]
              : listed;
          const bound = allProfiles.map((profile) => {
            const mode = targetModesRef.current[profile] ?? 'auto';
            const actions =
              mode === 'auto'
                ? targetActionMapRef.current[profile]?.length
                  ? targetActionMapRef.current[profile]
                  : defaultAutoBindActions
                : [];
            return {
              target_profile: profile,
              push_mode: mode,
              push_enabled: targetPushEnabledRef.current[profile] !== false,
              destination_kind: destinationKindsRef.current[profile] ?? 'api',
              data_source_uuid:
                (destinationKindsRef.current[profile] ?? 'api') === 'data_source'
                  ? dataSourceUuidsRef.current[profile]
                  : undefined,
              dataset_uuid:
                (destinationKindsRef.current[profile] ?? 'api') === 'data_source'
                  ? datasetUuidsRef.current[profile]
                  : undefined,
              trigger_actions: actions,
              connection_code:
                kingdeeProfiles.includes(profile) &&
                (destinationKindsRef.current[profile] ?? 'api') === 'api'
                  ? conn
                  : undefined,
              save_api_uuid:
                kingdeeProfiles.includes(profile) &&
                (destinationKindsRef.current[profile] ?? 'api') === 'api'
                  ? pickSaveApiUuidForProfile(profile, apiUuid)
                  : undefined,
              user_saved: true,
            };
          });
          const autoActions = [
            ...new Set(
              bound
                .filter((row) => row.push_enabled !== false)
                .flatMap((row) => row.trigger_actions),
            ),
          ];
          await saveBinding({
            targets: bound,
            trigger_actions: autoActions,
            connection_code: conn,
            save_api_uuid: apiUuid,
            sync_mode: syncModeRef.current,
            schedule_interval_minutes: scheduleIntervalRef.current,
          });
        }

        let created = 0;
        let skipped = 0;
        let failed = 0;
        const errors: string[] = [];
        const alreadyPushedIds: number[] = [];
        const buildTargets = () =>
          profiles.map((profile) => ({
            target_profile: profile,
            destination_kind: destinationKindsRef.current[profile] ?? 'api',
            data_source_uuid:
              (destinationKindsRef.current[profile] ?? 'api') === 'data_source'
                ? dataSourceUuidsRef.current[profile]
                : undefined,
            dataset_uuid:
              (destinationKindsRef.current[profile] ?? 'api') === 'data_source'
                ? datasetUuidsRef.current[profile]
                : undefined,
            connection_code:
              kingdeeProfiles.includes(profile) &&
              (destinationKindsRef.current[profile] ?? 'api') === 'api'
                ? conn
                : undefined,
            save_api_uuid:
              kingdeeProfiles.includes(profile) &&
              (destinationKindsRef.current[profile] ?? 'api') === 'api'
                ? pickSaveApiUuidForProfile(profile, apiUuid)
                : undefined,
          }));

        for (const id of ids) {
          try {
            const result = await pushDocumentExternal({
              source_type: sourceType,
              source_id: id,
              targets: buildTargets(),
              dry_run: false,
            });
            if (result.multi) {
              created += Number(result.created || 0);
              skipped += Number(result.skipped || 0);
              failed += Number(result.failed || 0);
              for (const one of result.results || []) {
                if (one.success === false) {
                  errors.push(
                    `${id}/${one.target_profile}: ${one.message || t(failedTitleKey)}`,
                  );
                } else if (one.skipped && String(one.message || '').includes('已推送')) {
                  alreadyPushedIds.push(id);
                }
              }
            } else if (result.success === false) {
              failed += 1;
              errors.push(`${id}: ${result.message || t(failedTitleKey)}`);
            } else if (result.skipped) {
              skipped += 1;
              if (String(result.message || '').includes('已推送')) {
                alreadyPushedIds.push(id);
              }
            } else {
              created += 1;
            }
          } catch (err: unknown) {
            failed += 1;
            const msg = err instanceof Error ? err.message : String(err || '');
            errors.push(`${id}: ${msg || t(failedTitleKey)}`);
          }
        }

        const notify = embedded ? messageApi : null;
        const uniqueAlreadyPushed = [...new Set(alreadyPushedIds)];
        if (
          sourceType === 'purchase_receipt' &&
          uniqueAlreadyPushed.length > 0 &&
          created === 0 &&
          failed === 0
        ) {
          const confirmed = await new Promise<boolean>((resolve) => {
            Modal.confirm({
              title: t('app.kuaizhizao.warehouseInbound.msg.externalPushRepushTitle'),
              content: t('app.kuaizhizao.warehouseInbound.msg.externalPushRepushConfirm', {
                reason: t(skippedHintKey, { skipped: uniqueAlreadyPushed.length }),
              }),
              okText: t('app.kuaizhizao.warehouseInbound.action.repush'),
              onOk: () => resolve(true),
              onCancel: () => resolve(false),
            });
          });
          if (confirmed) {
            let forceCreated = 0;
            let forceFailed = 0;
            const forceErrors: string[] = [];
            for (const id of uniqueAlreadyPushed) {
              try {
                const result = await pushDocumentExternal({
                  source_type: sourceType,
                  source_id: id,
                  targets: buildTargets(),
                  dry_run: false,
                  force: true,
                });
                if (result.multi) {
                  forceCreated += Number(result.created || 0);
                  forceFailed += Number(result.failed || 0);
                  for (const one of result.results || []) {
                    if (one.success === false) {
                      forceErrors.push(
                        `${id}/${one.target_profile}: ${one.message || t(failedTitleKey)}`,
                      );
                    }
                  }
                } else if (result.success === false) {
                  forceFailed += 1;
                  forceErrors.push(`${id}: ${result.message || t(failedTitleKey)}`);
                } else if (!result.skipped) {
                  forceCreated += 1;
                }
              } catch (err: unknown) {
                forceFailed += 1;
                const msg = err instanceof Error ? err.message : String(err || '');
                forceErrors.push(`${id}: ${msg || t(failedTitleKey)}`);
              }
            }
            if (forceFailed > 0 && forceCreated === 0) {
              const detail = forceErrors.slice(0, 5).join('\n') || t(failedTitleKey);
              if (notify) notify.error(detail);
              else Modal.error({ title: t(failedTitleKey), content: detail });
              return;
            }
            const title = t('app.kuaizhizao.warehouseInbound.msg.externalPushRepushSuccess');
            if (notify) notify.success(title);
            else Modal.success({ title });
            onComplete?.();
            onClose();
            return;
          }
        }
        if (failed > 0 && created === 0) {
          const detail = errors.slice(0, 5).join('\n') || t(failedTitleKey);
          if (notify) notify.error(detail);
          else
            Modal.error({
              title: t(failedTitleKey),
              content: (
                <div>
                  {errors.slice(0, 5).map((err) => (
                    <Typography.Paragraph key={err} type="danger" style={{ marginBottom: 4 }}>
                      {err}
                    </Typography.Paragraph>
                  ))}
                </div>
              ),
            });
          return;
        }
        if (failed > 0) {
          const title = t(partialCountKey, { created, skipped, failed });
          if (notify) notify.warning(title);
          else Modal.warning({ title, content: errors.slice(0, 5).join('\n') || undefined });
        } else {
          const title = t(successCountKey, { count: created });
          if (notify) notify.success(title);
          else
            Modal.success({
              title,
              content: skipped > 0 ? t(skippedHintKey, { skipped }) : undefined,
            });
        }
        onComplete?.();
        onClose();
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error || '');
        Modal.error({
          title: t(failedTitleKey),
          content: msg || t(failedTitleKey),
        });
      }
    },
    onClose,
  });

  useEffect(() => {
    if (open) {
      preferIdsRef.current = (preferIds || []).filter((id) => Number.isFinite(id));
      prefilledRef.current = false;
      setPendingNewProfile(null);
      setSettingProfile(null);
      void loadConnectors();
      setDataSourcesLoading(true);
      void getDataSourceListAllMatching({ is_active: true })
        .then((rows) => setDataSources(rows))
        .catch(() => setDataSources([]))
        .finally(() => setDataSourcesLoading(false));
      void getDatasetList({ query_type: 'sql_write', is_active: true, page: 1, page_size: 200 })
        .then((res) => setWriteDatasets(res.items || []))
        .catch(() => setWriteDatasets([]));
      pull.openModal();
      return;
    }
    if (pull.open) {
      pull.resetModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只跟随外部 open
  }, [open]);

  useEffect(() => {
    if (!open || prefilledRef.current || !preferIdsRef.current.length || !pull.dataSource.length) {
      return;
    }
    const preferSet = new Set(preferIdsRef.current);
    const rows = pull.dataSource.filter((row) => preferSet.has(row.id));
    if (!rows.length) return;
    pull.handleSelectedRowKeysChange(
      rows.map((row) => row.id),
      rows,
    );
    prefilledRef.current = true;
  }, [open, pull.dataSource, pull.handleSelectedRowKeysChange]);

  const handlePreviewPayload = useCallback(async () => {
    if (!pushReadyRef.current) {
      Modal.warning({
        title: t('app.kuaizhizao.documentPush.previewTitle'),
        content: notReadyReason || t('components.syncPushHub.pushNotReady'),
      });
      return;
    }
    const rows = pull.selectedRows || [];
    const first = rows[0];
    if (!first?.id) {
      Modal.warning({
        title: t('app.kuaizhizao.documentPush.previewTitle'),
        content: t('app.kuaizhizao.documentPush.batch.previewNeedOne'),
      });
      return;
    }
    const conn = connectionCodeRef.current;
    const apiUuid = saveApiUuidRef.current;
    const allowed = new Set(profileOptionsRef.current.map((o) => o.value));
    const onlyProfile = settingProfileRef.current;
    // 设置弹窗内预览：当前目标可能尚未落列表
    const profiles = onlyProfile
      ? allowed.has(onlyProfile)
        ? [onlyProfile]
        : []
      : targetProfilesRef.current.filter((p) => p && allowed.has(p));
    if (!profiles.length) {
      Modal.warning({
        title: t('app.kuaizhizao.documentPush.previewTitle'),
        content: t('app.kuaizhizao.documentPush.batch.needTargetProfile'),
      });
      return;
    }
    const apiProfiles = profiles.filter(
      (profile) => (destinationKindsRef.current[profile] ?? 'api') !== 'data_source',
    );
    if (!apiProfiles.length) {
      Modal.info({
        title: t('app.kuaizhizao.documentPush.previewTitle'),
        content: t('app.kuaizhizao.documentPush.batch.dataSourceNoted'),
      });
      return;
    }
    const needKd = apiProfiles.some((p) => kingdeeProfiles.includes(p));
    if (needKd && !conn) {
      Modal.warning({
        title: t('app.kuaizhizao.documentPush.previewTitle'),
        content: t('app.kuaizhizao.documentPush.batch.needConnector'),
      });
      return;
    }
    if (
      needKd &&
      apiProfiles.some(
        (profile) =>
          kingdeeProfiles.includes(profile) && !pickSaveApiUuidForProfile(profile, apiUuid),
      )
    ) {
      Modal.warning({
        title: t('app.kuaizhizao.documentPush.previewTitle'),
        content: t('app.kuaizhizao.documentPush.batch.needApi'),
      });
      return;
    }
    setPreviewLoading(true);
    try {
      const result = await pushDocumentExternal({
        source_type: sourceType,
        source_id: Number(first.id),
        targets: apiProfiles.map((profile) => ({
          target_profile: profile,
          connection_code: needKd && kingdeeProfiles.includes(profile) ? conn : undefined,
          save_api_uuid:
            needKd && kingdeeProfiles.includes(profile)
              ? pickSaveApiUuidForProfile(profile, apiUuid)
              : undefined,
        })),
        dry_run: true,
      });
      const model = (result.model || {}) as Record<string, unknown>;
      const profileLabelText = result.multi
        ? (result.target_profiles || profiles).map(profileLabel).join(', ')
        : profileLabel(String(result.target_profile || profiles[0]));
      Modal.info({
        title: t('app.kuaizhizao.documentPush.previewTitle'),
        width: 720,
        content: (
          <div>
            <Typography.Paragraph>
              profile=<Typography.Text code>{profileLabelText}</Typography.Text>
              {' · '}
              form_id=<Typography.Text code>{String(result.form_id || '—')}</Typography.Text>
            </Typography.Paragraph>
            <Typography.Paragraph type="warning" style={{ marginBottom: 8 }}>
              {t('app.kuaizhizao.documentPush.previewSourceNote')}
            </Typography.Paragraph>
            <Typography.Paragraph>
              <pre style={{ maxHeight: 360, overflow: 'auto', fontSize: 12 }}>
                {JSON.stringify(result.multi ? result.results : model, null, 2)}
              </pre>
            </Typography.Paragraph>
          </div>
        ),
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error || '');
      Modal.error({
        title: t('app.kuaizhizao.documentPush.previewTitle'),
        content: msg || t(failedTitleKey),
      });
    } finally {
      setPreviewLoading(false);
    }
  }, [
    failedTitleKey,
    kingdeeProfiles,
    notReadyReason,
    profileLabel,
    pull.selectedRows,
    sourceType,
    t,
  ]);

  const connectorOptions = useMemo(
    () =>
      connectors.map((row) => ({
        value: row.code,
        label: row.name ? `${row.name}（${row.code}）` : row.code,
      })),
    [connectors],
  );

  const apiOptions = useMemo(
    () =>
      saveApis.map((api) => ({
        value: api.uuid,
        label: api.name ? `${api.name}（${api.code}）` : api.code,
      })),
    [saveApis],
  );

  settingProfileRef.current = settingProfile;

  const profileConfigNotReadyReason = useCallback(
    (profile: string): string | null => {
      const p = String(profile || '').trim();
      if (!p || !allowedProfileSet.has(p)) {
        return t('app.kuaizhizao.documentPush.batch.needTargetProfile');
      }
      // 关闭「是否推送」时仍允许保存，不强制校验连接器/接口
      if (targetPushEnabled[p] === false) {
        return null;
      }
      const kind = destinationKinds[p] ?? 'api';
      if (kind === 'data_source') {
        if (!dataSourceUuids[p]) {
          return t('app.kuaizhizao.documentPush.batch.needDataSource');
        }
        if (!datasetUuids[p]) {
          return t('app.kuaizhizao.documentPush.batch.needWriteDataset');
        }
        return null;
      }
      if (kingdeeProfiles.includes(p)) {
        if (!connectionCode) {
          return t('app.kuaizhizao.documentPush.batch.needConnector');
        }
        if (!pickSaveApiUuidForProfile(p, saveApiUuid)) {
          return t('app.kuaizhizao.documentPush.batch.needApi');
        }
      }
      return null;
    },
    [
      allowedProfileSet,
      connectionCode,
      dataSourceUuids,
      datasetUuids,
      destinationKinds,
      kingdeeProfiles,
      pickSaveApiUuidForProfile,
      saveApiUuid,
      t,
      targetPushEnabled,
    ],
  );

  const closeTargetSetting = (apply: boolean) => {
    if (!apply && settingSnapshotRef.current && settingProfile) {
      const snap = settingSnapshotRef.current;
      setConnectionCode(snap.connection);
      setSaveApiUuid(snap.api);
      setSaveApiUuids((prev) => ({ ...prev, [settingProfile]: snap.api }));
      setTargetModes((prev) => ({ ...prev, [settingProfile]: snap.mode }));
      setTargetPushEnabled((prev) => ({ ...prev, [settingProfile]: snap.pushEnabled }));
      setTargetActionMap((prev) => ({ ...prev, [settingProfile]: snap.actions }));
      setDestinationKinds((prev) => ({ ...prev, [settingProfile]: snap.destination }));
      setDataSourceUuids((prev) => ({ ...prev, [settingProfile]: snap.dataSourceUuid }));
    }
    if (apply && settingProfile) {
      const blockReason = profileConfigNotReadyReason(settingProfile);
      if (blockReason) {
        Modal.warning({
          title: t('app.kuaizhizao.documentPush.batch.targetSettingTitle'),
          content: blockReason,
        });
        return;
      }
      if (saveApiUuid) {
        setSaveApiUuids((prev) => ({ ...prev, [settingProfile]: saveApiUuid }));
      }
      if (pendingNewProfile) {
        setTargetProfiles((prev) =>
          prev.includes(settingProfile) ? prev : [...prev, settingProfile],
        );
      }
    }
    setPendingNewProfile(null);
    setSettingProfile(null);
  };

  const settingModal = settingProfile ? (
    <Modal
      title={t('app.kuaizhizao.documentPush.batch.targetSettingTitle')}
      open
      onCancel={() => closeTargetSetting(false)}
      width={1100}
      zIndex={1100}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={() => closeTargetSetting(false)}>
          {t('common.cancel')}
        </Button>,
        targetPushEnabled[settingProfile] !== false &&
        (targetModes[settingProfile] ?? 'auto') === 'manual' &&
        (destinationKinds[settingProfile] ?? 'api') === 'api' ? (
          <Button
            key="preview"
            loading={previewLoading}
            disabled={!pushReady}
            onClick={() => void handlePreviewPayload()}
          >
            {t('app.kuaizhizao.documentPush.preview')}
          </Button>
        ) : null,
        targetPushEnabled[settingProfile] !== false &&
        (targetModes[settingProfile] ?? 'auto') === 'manual' ? (
          <Button
            key="push"
            type="primary"
            loading={pull.confirmLoading}
            disabled={!pushReady || pull.confirmLoading}
            onClick={() => {
              pushOnlyProfileRef.current = settingProfile;
              void pull.handleConfirm().finally(() => {
                pushOnlyProfileRef.current = null;
              });
            }}
          >
            {confirmText || t('app.kuaizhizao.documentPush.batch.confirm')}
          </Button>
        ) : (
          <Button key="save" type="primary" onClick={() => closeTargetSetting(true)}>
            {t('common.save')}
          </Button>
        ),
      ]}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'max-content minmax(0, 1fr)',
          columnGap: 12,
          rowGap: 12,
          alignItems: 'center',
        }}
      >
        <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap', lineHeight: '32px' }}>
          {t('app.kuaizhizao.documentPush.batch.pushEnabled')}
        </Typography.Text>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Switch
            checked={targetPushEnabled[settingProfile] !== false}
            onChange={(checked) =>
              setTargetPushEnabled((prev) => ({ ...prev, [settingProfile]: checked }))
            }
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {targetPushEnabled[settingProfile] !== false
              ? t('app.kuaizhizao.documentPush.batch.pushEnabledOnHint')
              : t('app.kuaizhizao.documentPush.batch.pushEnabledOffHint')}
          </Typography.Text>
        </div>
        <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap', lineHeight: '32px' }}>
          {t('app.kuaizhizao.documentPush.batch.destinationKind')}
        </Typography.Text>
        <div style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
          <ThemedSegmented
            block
            style={{ width: 200, maxWidth: '100%' }}
            value={destinationKinds[settingProfile] ?? 'api'}
            onChange={(value) => {
              const kind = value === 'data_source' ? 'data_source' : 'api';
              setDestinationKinds((prev) => ({ ...prev, [settingProfile]: kind }));
              if (kind === 'data_source' && dataSources.length === 1 && !dataSourceUuids[settingProfile]) {
                setDataSourceUuids((prev) => ({ ...prev, [settingProfile]: dataSources[0]?.uuid }));
              }
            }}
            options={[
              { label: t('app.kuaizhizao.documentPush.batch.apiPlaceholder'), value: 'api' },
              { label: t('app.kuaizhizao.documentPush.batch.destinationDataset'), value: 'data_source' },
            ]}
          />
        </div>
        <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap', lineHeight: '32px' }}>
          {t('app.kuaizhizao.documentPush.batch.modeLabel')}
        </Typography.Text>
        <Select
          style={{ width: 220 }}
          value={targetModes[settingProfile] ?? 'auto'}
          onChange={(value: 'auto' | 'manual') =>
            setTargetModes((prev) => ({ ...prev, [settingProfile]: value }))
          }
          options={[
            { value: 'auto', label: t('app.kuaizhizao.documentPush.batch.modeAuto') },
            { value: 'manual', label: t('app.kuaizhizao.documentPush.batch.modeManual') },
          ]}
        />
        {(targetModes[settingProfile] ?? 'auto') === 'auto' ? (
          <>
            <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap', lineHeight: '32px' }}>
              {t('app.kuaizhizao.documentPush.batch.bindActions')}
            </Typography.Text>
            <Checkbox.Group
              options={resolvedBindActionOptions}
              value={targetActionMap[settingProfile] ?? []}
              onChange={(vals) =>
                setTargetActionMap((prev) => ({ ...prev, [settingProfile]: vals.map(String) }))
              }
            />
          </>
        ) : null}
        {(destinationKinds[settingProfile] ?? 'api') === 'data_source' ? (
          <>
            <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap', lineHeight: '32px' }}>
              {t('app.kuaizhizao.documentPush.batch.destinationDataSource')}
            </Typography.Text>
            <Select
              style={{ width: '100%', maxWidth: 520 }}
              loading={dataSourcesLoading}
              placeholder={t('app.kuaizhizao.documentPush.batch.dataSourcePlaceholder')}
              options={dataSources.map((row) => ({
                value: row.uuid,
                label: row.name ? `${row.name}（${row.code}）` : row.code,
              }))}
              value={dataSourceUuids[settingProfile]}
              onChange={(value) =>
                setDataSourceUuids((prev) => ({ ...prev, [settingProfile]: value }))
              }
              allowClear={false}
              showSearch
              optionFilterProp="label"
              notFoundContent={t('app.kuaizhizao.documentPush.batch.dataSourceEmpty')}
            />
            <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap', lineHeight: '32px' }}>
              {t('app.kuaizhizao.documentPush.batch.writeDatasetPlaceholder')}
            </Typography.Text>
            <Select
              style={{ width: '100%', maxWidth: 520 }}
              placeholder={t('app.kuaizhizao.documentPush.batch.writeDatasetPlaceholder')}
              options={writeDatasets
                .filter((row) => !dataSourceUuids[settingProfile] || row.data_source_uuid === dataSourceUuids[settingProfile])
                .map((row) => ({
                  value: row.uuid,
                  label: row.name ? `${row.name}（${row.code}）` : row.code,
                }))}
              value={datasetUuids[settingProfile]}
              onChange={(value) =>
                setDatasetUuids((prev) => ({ ...prev, [settingProfile]: value }))
              }
              allowClear={false}
              showSearch
              optionFilterProp="label"
              notFoundContent={t('app.kuaizhizao.documentPush.batch.writeDatasetEmpty')}
            />
          </>
        ) : null}
        {(destinationKinds[settingProfile] ?? 'api') === 'api' &&
        kingdeeProfiles.includes(settingProfile) ? (
          <>
        <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap', lineHeight: '32px' }}>
          {t('app.kuaizhizao.documentPush.batch.connectorPlaceholder')}
        </Typography.Text>
        <Select
          style={{ width: '100%', maxWidth: 520 }}
          loading={connectorsLoading}
          placeholder={t('app.kuaizhizao.documentPush.batch.connectorPlaceholder')}
          options={connectorOptions}
          value={connectionCode}
          onChange={(value) => setConnectionCode(value)}
          allowClear={false}
          showSearch
          optionFilterProp="label"
          notFoundContent={t('app.kuaizhizao.documentPush.batch.connectorEmpty')}
        />
        <>
          <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap', lineHeight: '32px' }}>
            {t('app.kuaizhizao.documentPush.batch.apiPlaceholder')}
          </Typography.Text>
          <Space wrap style={{ width: '100%', maxWidth: 520 }}>
            <Select
              style={{ minWidth: 320, flex: 1 }}
              loading={apisLoading}
              placeholder={t('app.kuaizhizao.documentPush.batch.apiPlaceholder')}
              options={apiOptions}
              value={saveApiUuid}
              onChange={(value) => {
                setSaveApiUuid(value);
                if (settingProfile) {
                  setSaveApiUuids((prev) => ({ ...prev, [settingProfile]: value }));
                }
              }}
              allowClear={false}
              showSearch
              optionFilterProp="label"
              notFoundContent={t('app.kuaizhizao.documentPush.batch.apiEmpty')}
            />
            <Button
              disabled={!saveApiUuid}
              onClick={() => {
                setApiDefaultsUuid(saveApiUuid);
                setApiDefaultsOpen(true);
              }}
            >
              {t('app.kuaizhizao.documentPush.apiDefaults.edit')}
            </Button>
          </Space>
        </>
          </>
        ) : null}
      </div>
      {(destinationKinds[settingProfile] ?? 'api') === 'api' &&
      kingdeeProfiles.includes(settingProfile) &&
      !connectionCode ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginTop: 12 }}
          title={t('app.kuaizhizao.documentPush.batch.needConnector')}
        />
      ) : null}
      {(destinationKinds[settingProfile] ?? 'api') === 'data_source' &&
      !dataSourceUuids[settingProfile] ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginTop: 12 }}
          title={t('app.kuaizhizao.documentPush.batch.needDataSource')}
        />
      ) : null}
      {(destinationKinds[settingProfile] ?? 'api') === 'data_source' &&
      dataSourceUuids[settingProfile] &&
      !datasetUuids[settingProfile] ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginTop: 12 }}
          title={t('app.kuaizhizao.documentPush.batch.needWriteDataset')}
        />
      ) : null}
      {(destinationKinds[settingProfile] ?? 'api') === 'data_source' &&
      datasetUuids[settingProfile] ? (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 12 }}
          title={t('app.kuaizhizao.documentPush.batch.writeDatasetNoted')}
        />
      ) : null}
      {(targetModes[settingProfile] ?? 'auto') === 'manual' ? (
        <div style={{ marginTop: 16 }}>
          <UniPullQueryModal<T>
            open
            embedded
            hideFooter
            title={title}
            onCancel={() => closeTargetSetting(false)}
            onOk={pull.handleConfirm}
            confirmLoading={pull.confirmLoading}
            rowKey="id"
            columns={columns}
            dataSource={pull.dataSource}
            loading={pull.loading}
            selectionType="checkbox"
            selectedRowKeys={pull.selectedRowKeys}
            onSelectedRowKeysChange={pull.handleSelectedRowKeysChange}
            selectedRows={pull.selectedRows}
            getRowLabel={getRowLabel}
            searchDraft={pull.searchDraft}
            onSearchDraftChange={pull.setSearchDraft}
            onSearchApply={pull.handleSearchApply}
            onSearchClear={pull.handleSearchClear}
            appliedKeyword={pull.appliedKeyword}
            searchPlaceholder={searchPlaceholder}
            page={pull.page}
            pageSize={pull.pageSize}
            total={pull.total}
            onPageChange={pull.handlePageChange}
          />
        </div>
      ) : null}
    </Modal>
  ) : null;

  if (!open) return null;

  const targetRows = targetProfiles.map((profile, index) => {
    const kind = destinationKinds[profile] ?? 'api';
    let name = profileLabel(profile);
    if (kind === 'api' && kingdeeProfiles.includes(profile)) {
      const apiUuid = pickSaveApiUuidForProfile(profile, saveApiUuid);
      const api = saveApis.find((row) => row.uuid === apiUuid);
      if (api?.name) name = api.name;
      else if (api?.code) name = api.code;
    } else if (kind === 'data_source') {
      const dataset = writeDatasets.find((row) => row.uuid === datasetUuids[profile]);
      const dataSource = dataSources.find((row) => row.uuid === dataSourceUuids[profile]);
      if (dataset?.name) name = dataset.name;
      else if (dataset?.code) name = dataset.code;
      else if (dataSource?.name) name = dataSource.name;
      else if (dataSource?.code) name = dataSource.code;
    }
    return {
      key: profile,
      index: index + 1,
      profile,
      name,
    };
  });

  const addTarget = () => {
    const preferred = (defaultProfilesRef.current || []).filter(Boolean);
    const used = new Set([...targetProfiles, pendingNewProfile].filter(Boolean) as string[]);
    const next =
      preferred
        .map((value) => profileOptions.find((option) => option.value === value))
        .find((option) => option && !used.has(option.value)) ||
      profileOptions.find((option) => !used.has(option.value));
    if (!next) {
      messageApi.info(t('app.kuaizhizao.documentPush.batch.noMoreTargets'));
      return;
    }
    setPendingNewProfile(next.value);
    setTargetModes((prev) => ({ ...prev, [next.value]: prev[next.value] ?? 'auto' }));
    setTargetPushEnabled((prev) => ({ ...prev, [next.value]: prev[next.value] !== false }));
    setTargetActionMap((prev) => ({
      ...prev,
      [next.value]: prev[next.value]?.length ? prev[next.value] : defaultAutoBindActions,
    }));
    settingSnapshotRef.current = {
      connection: connectionCode,
      api: saveApiUuid,
      mode: 'auto',
      pushEnabled: true,
      actions: defaultAutoBindActions,
      destination: destinationKinds[next.value] ?? 'api',
      dataSourceUuid: dataSourceUuids[next.value],
    };
    setSettingProfile(next.value);
  };

  const confirmAuto = async () => {
    if (!saveBinding) {
      messageApi.info(t('app.kuaizhizao.documentPush.batch.autoNeedBinding'));
      return;
    }
    if (!rememberBinding) {
      messageApi.warning(t('app.kuaizhizao.documentPush.batch.needRememberBinding'));
      return;
    }
    const profiles = targetProfiles.filter((profile) => allowedProfileSet.has(profile));
    if (!profiles.length) {
      Modal.warning({
        title,
        content: t('app.kuaizhizao.documentPush.batch.targetsEmpty'),
      });
      return;
    }
    const enabledProfiles = profiles.filter(
      (profile) => targetPushEnabled[profile] !== false,
    );
    if (enabledProfiles.length > 0 && !pushReady) {
      Modal.warning({
        title,
        content: notReadyReason || t('components.syncPushHub.pushNotReady'),
      });
      return;
    }
    if (
      enabledProfiles.some(
        (profile) =>
          (destinationKinds[profile] ?? 'api') === 'data_source' && !dataSourceUuids[profile],
      )
    ) {
      Modal.warning({
        title,
        content: t('app.kuaizhizao.documentPush.batch.needDataSource'),
      });
      return;
    }
    if (
      enabledProfiles.some(
        (profile) =>
          (destinationKinds[profile] ?? 'api') === 'data_source' && !datasetUuids[profile],
      )
    ) {
      Modal.warning({
        title,
        content: t('app.kuaizhizao.documentPush.batch.needWriteDataset'),
      });
      return;
    }
    const bound = profiles.map((profile) => {
      const mode = targetModes[profile] ?? 'auto';
      const enabled = targetPushEnabled[profile] !== false;
      const actions =
        mode === 'auto' && enabled
          ? targetActionMap[profile]?.length
            ? targetActionMap[profile]
            : defaultAutoBindActions
          : [];
      return {
        target_profile: profile,
        push_mode: mode,
        push_enabled: enabled,
        destination_kind: destinationKinds[profile] ?? 'api',
        data_source_uuid:
          (destinationKinds[profile] ?? 'api') === 'data_source'
            ? dataSourceUuids[profile]
            : undefined,
        dataset_uuid:
          (destinationKinds[profile] ?? 'api') === 'data_source' ? datasetUuids[profile] : undefined,
        trigger_actions: actions,
        connection_code:
          kingdeeProfiles.includes(profile) && (destinationKinds[profile] ?? 'api') === 'api'
            ? connectionCode
            : undefined,
        save_api_uuid:
          kingdeeProfiles.includes(profile) && (destinationKinds[profile] ?? 'api') === 'api'
            ? pickSaveApiUuidForProfile(profile, saveApiUuid)
            : undefined,
        user_saved: true,
      };
    });
    try {
      await saveBinding({
        targets: bound,
        trigger_actions: [
          ...new Set(
            bound.filter((row) => row.push_enabled !== false).flatMap((row) => row.trigger_actions),
          ),
        ],
        connection_code: connectionCode,
        save_api_uuid: saveApiUuid,
        sync_mode: syncMode,
        schedule_interval_minutes: scheduleIntervalMinutes,
      });
      messageApi.success(t('app.kuaizhizao.documentPush.batch.autoSaved'));
      onClose();
      onComplete?.();
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.documentPush.batch.autoSaveFailed')));
    }
  };

  const footer = (
    <Flex justify="flex-end" gap={8}>
      <Button onClick={onClose}>{t('common.cancel')}</Button>
      <Button
        type="primary"
        onClick={() => {
          void confirmAuto();
        }}
      >
        {t('app.kuaizhizao.documentPush.batch.confirmAuto')}
      </Button>
    </Flex>
  );

  const body = (
    <Space orientation="vertical" size="medium" style={{ width: '100%' }}>
      {hint ? <Alert type="info" showIcon title={hint} /> : null}
      <Flex justify="space-between" align="center" gap={12} wrap="wrap">
        <Space size={8} wrap align="center" style={{ flex: 1, minWidth: 200 }}>
          <Typography.Text strong>{t('app.kuaizhizao.documentPush.batch.targetProfiles')}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12, lineHeight: 1.5 }}>
            {t('app.kuaizhizao.documentPush.batch.targetsHint')}
          </Typography.Text>
        </Space>
        <Space wrap>
          <Button icon={<PlusOutlined />} onClick={addTarget} disabled={profilesLoading}>
            {t('app.kuaizhizao.documentPush.batch.addTarget')}
          </Button>
          <Checkbox checked={rememberBinding} onChange={(event) => setRememberBinding(event.target.checked)}>
            {t('app.kuaizhizao.documentPush.batch.rememberBinding')}
          </Checkbox>
        </Space>
      </Flex>
      <Table
        size="small"
        pagination={false}
        rowKey="key"
        dataSource={targetRows}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={t('app.kuaizhizao.documentPush.batch.targetsEmpty')}
            />
          ),
        }}
        columns={[
          {
            title: t('components.syncFromSource.sourceIndex'),
            dataIndex: 'index',
            width: 56,
          },
          {
            title: t('components.syncFromSource.sourceKind'),
            dataIndex: 'profile',
            width: 120,
            render: (profile: string) =>
              (destinationKinds[profile] ?? 'api') === 'data_source'
                ? t('app.kuaizhizao.documentPush.batch.destinationDataset')
                : t('app.kuaizhizao.documentPush.batch.apiPlaceholder'),
          },
          {
            title: t('components.syncFromSource.sourceName'),
            dataIndex: 'name',
            ellipsis: true,
          },
          {
            title: t('app.kuaizhizao.documentPush.batch.pushEnabled'),
            dataIndex: 'profile',
            width: 88,
            render: (profile: string) =>
              targetPushEnabled[profile] !== false
                ? t('app.kuaizhizao.documentPush.batch.pushEnabledOn')
                : t('app.kuaizhizao.documentPush.batch.pushEnabledOff'),
          },
          {
            title: t('app.kuaizhizao.documentPush.batch.modeLabel'),
            dataIndex: 'profile',
            width: 96,
            render: (profile: string) =>
              (targetModes[profile] ?? 'auto') === 'manual'
                ? t('app.kuaizhizao.documentPush.batch.modeManual')
                : t('app.kuaizhizao.documentPush.batch.modeAuto'),
          },
          {
            title: t('common.actions'),
            key: 'actions',
            width: 200,
            render: (_value, record: { profile: string }) => {
              const apiUuid = pickSaveApiUuidForProfile(record.profile, saveApiUuid);
              const showApiDefaults =
                kingdeeProfiles.includes(record.profile) &&
                (destinationKinds[record.profile] ?? 'api') === 'api';
              return (
                <Space size="small">
                  <Button
                    type="link"
                    size="small"
                    onClick={() => {
                      const apiForProfile =
                        saveApiUuids[record.profile] ||
                        pickSaveApiUuidForProfile(record.profile, saveApiUuid);
                      settingSnapshotRef.current = {
                        connection: connectionCode,
                        api: apiForProfile,
                        mode: targetModes[record.profile] ?? 'auto',
                        pushEnabled: targetPushEnabled[record.profile] !== false,
                        actions: targetActionMap[record.profile] ?? [],
                        destination: destinationKinds[record.profile] ?? 'api',
                        dataSourceUuid: dataSourceUuids[record.profile],
                      };
                      if (apiForProfile) setSaveApiUuid(apiForProfile);
                      setSettingProfile(record.profile);
                    }}
                  >
                    {t('components.syncFromSource.configureSource')}
                  </Button>
                  {showApiDefaults ? (
                    <Button
                      type="link"
                      size="small"
                      disabled={!apiUuid}
                      title={
                        apiUuid
                          ? undefined
                          : t('app.kuaizhizao.documentPush.apiDefaults.needApiFirst')
                      }
                      onClick={() => {
                        if (!apiUuid) {
                          messageApi.warning(t('app.kuaizhizao.documentPush.apiDefaults.needApiFirst'));
                          return;
                        }
                        setApiDefaultsUuid(apiUuid);
                        setApiDefaultsOpen(true);
                      }}
                    >
                      {t('app.kuaizhizao.documentPush.apiDefaults.edit')}
                    </Button>
                  ) : null}
                  <Button
                    type="link"
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => {
                      setTargetProfiles((prev) => prev.filter((item) => item !== record.profile));
                      if (settingProfile === record.profile) setSettingProfile(null);
                    }}
                  />
                </Space>
              );
            },
          },
        ]}
      />
      <DocumentPushApiDefaultsModal
        open={apiDefaultsOpen}
        apiUuid={apiDefaultsUuid}
        onClose={() => {
          setApiDefaultsOpen(false);
          setApiDefaultsUuid(undefined);
        }}
      />
    </Space>
  );

  if (!embedded) {
    return (
      <Modal
        title={title}
        open={open}
        onCancel={onClose}
        width={1100}
        destroyOnHidden
        footer={footer}
      >
        {body}
        {settingModal}
      </Modal>
    );
  }

  return (
    <div>
      {body}
      <div style={{ marginTop: 16 }}>{footer}</div>
      {settingModal}
    </div>
  );
}

export default DocumentPushBatchPanel;
