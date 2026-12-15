/**
 * 实时推送（REALTIME_BACKEND=socketio | noop）
 */

import { apiRequest } from './api';

export interface RealtimeConfig {
  enabled: boolean;
  backend: 'noop' | 'socketio' | string;
  socket_path: string;
}

export interface RealtimeEnvelope {
  event?: string;
  payload?: Record<string, unknown>;
  ts?: string;
}

/** 布局 Socket 收到 kuaiiot.device.* 后转发到页面的浏览器事件名 */
export const KUAIIOT_DEVICE_REALTIME_EVENT = 'riveredge:kuaiiot-device-realtime';

export type KuaiiotDeviceRealtimePayload = {
  device_uuid?: string;
  device_id?: number;
  code?: string;
  external_device_id?: string | null;
  is_online?: boolean;
  last_seen_at?: string | null;
  equipment_uuid?: string | null;
  equipment_status?: string | null;
  synced_to_mes?: boolean;
};

export async function getRealtimeConfig(): Promise<RealtimeConfig> {
  return apiRequest<RealtimeConfig>('/core/realtime/config', { method: 'GET' });
}

export function resolveSocketIoOrigin(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  return window.location.origin;
}
