import { useTranslation } from 'react-i18next';
import { MODULE_CENTER_EMPTY_TEXT_KEY } from './constants';

/** 模块中心列表/待办空态文案，统一为 common.noData */
export function useModuleCenterEmptyText(override?: string): string {
  const { t } = useTranslation();
  return override ?? t(MODULE_CENTER_EMPTY_TEXT_KEY);
}