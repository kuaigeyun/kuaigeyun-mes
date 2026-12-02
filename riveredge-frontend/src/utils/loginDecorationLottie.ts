import { getSiteLogoPreview } from '../services/file';
import { prepareLoginDecorationLottie } from './lottieTheme';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isLoginLottieJsonRef(ref: string): boolean {
  const trimmed = ref.trim();
  if (!trimmed) return false;
  return UUID_RE.test(trimmed) || /^https?:\/\//i.test(trimmed);
}

export function assertValidLottieJsonPayload(data: unknown): asserts data is Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('INVALID_LOTTIE_JSON');
  }
  const root = data as Record<string, unknown>;
  if (typeof root.v !== 'string' && typeof root.v !== 'number') {
    throw new Error('INVALID_LOTTIE_JSON');
  }
  if (!Array.isArray(root.layers) && !Array.isArray(root.assets)) {
    throw new Error('INVALID_LOTTIE_JSON');
  }
}

export async function parseLottieJsonFile(file: File): Promise<Record<string, unknown>> {
  const text = await file.text();
  const data = JSON.parse(text) as unknown;
  assertValidLottieJsonPayload(data);
  return data;
}

async function resolveLottieJsonFetchUrl(raw: string): Promise<string | null> {
  const trimmed = raw.trim();
  if (UUID_RE.test(trimmed)) {
    const preview = await getSiteLogoPreview(trimmed);
    return preview?.preview_url?.trim() || null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/** 从 URL / 文件 UUID 加载 Lottie；失败时返回 null，由调用方回退内置动画。 */
export async function fetchLoginDecorationLottieJson(
  raw: string | undefined | null,
): Promise<Record<string, unknown> | null> {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;
  const fetchUrl = await resolveLottieJsonFetchUrl(trimmed);
  if (!fetchUrl) return null;
  const response = await fetch(fetchUrl, { credentials: 'include' });
  if (!response.ok) return null;
  const data = (await response.json()) as unknown;
  assertValidLottieJsonPayload(data);
  return data;
}

export function prepareLoginDecorationAnimation(
  custom: Record<string, unknown> | null | undefined,
  builtin: object | null | undefined,
): object | null {
  if (custom) return custom;
  if (builtin) return prepareLoginDecorationLottie(builtin);
  return null;
}