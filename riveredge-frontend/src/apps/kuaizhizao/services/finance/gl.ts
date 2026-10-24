/**
 * 总账 API（销售订单等宿主页只读引用）。
 * 真源：轻财务 Pro `/apps/kuaicaiwu/gl`（总账未迁入快制造财务管理）。
 */
import { apiRequest } from '../../../../services/api';

const BASE = '/apps/kuaicaiwu/gl';

export const glService = {
  getSettings: () =>
    apiRequest<Record<string, unknown>>(`${BASE}/settings`, { method: 'GET' }),
};
