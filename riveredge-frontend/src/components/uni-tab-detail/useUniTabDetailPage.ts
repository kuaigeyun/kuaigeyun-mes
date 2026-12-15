/**
 * UniTabDetail 页面级加载：按路由 :id 取单据 + 自定义字段，管好加载 / 失败 / 重载 / 回列表。
 * 详情页签的数据加载写法与销售订单一致（useState + useCallback，首屏失败给重试）。
 */

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCustomFieldsForList } from '../../hooks/useCustomFieldsForList';
import { getApiErrorMessage } from '../../utils/errorHandler';
import { useLeaveFormTab } from '../uni-tabs/navigateClosingTab';
import { useUniTabDetailId } from './UniTabDetail';

export interface UniTabDetailPageOptions<T> {
  listPath: string;
  /** 取单据详情（页面自己把明细等一并取好） */
  loader: (documentId: number) => Promise<T>;
  /** 自定义字段：表名 + 资源前缀；不传不取 */
  customFields?: { tableName: string; hostResource: string };
  /** 加载失败时的兜底提示 */
  loadFailedText?: string;
}

export function useUniTabDetailPage<T extends Record<string, any>>({
  listPath,
  loader,
  customFields,
  loadFailedText,
}: UniTabDetailPageOptions<T>) {
  const { t } = useTranslation();
  const { documentId, idOk } = useUniTabDetailId();
  const leaveToList = useLeaveFormTab(listPath);
  const {
    customFields: customFieldDefs,
    customFieldValues,
    loadFieldValuesForDetail,
  } = useCustomFieldsForList<T>({
    tableName: customFields?.tableName ?? '',
    hostResource: customFields?.hostResource,
  });

  const [record, setRecord] = useState<T | null>(null);
  const [loading, setLoading] = useState(idOk);
  const [error, setError] = useState<string | null>(null);
  const [trackingRefreshKey, setTrackingRefreshKey] = useState(0);

  const load = useCallback(async () => {
    if (!idOk) return;
    setLoading(true);
    setError(null);
    try {
      const [data] = await Promise.all([
        loader(documentId),
        customFields?.tableName ? loadFieldValuesForDetail(documentId) : Promise.resolve(null),
      ]);
      setRecord(data);
      setTrackingRefreshKey((key) => key + 1);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, loadFailedText ?? t('common.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [customFields?.tableName, documentId, idOk, loadFailedText, loadFieldValuesForDetail, loader, t]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    documentId,
    idOk,
    record,
    setRecord,
    loading,
    error,
    /** 重载：操作成功后调用，同时刷新右栏操作记录 */
    reload: load,
    trackingRefreshKey,
    customFields: customFieldDefs,
    customFieldValues,
    /** 关掉本页签回列表（删除等操作后用） */
    leaveToList,
  };
}
