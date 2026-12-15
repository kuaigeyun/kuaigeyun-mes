/** 登录页左侧内容容器宽度（像素）。默认与原先固定宽度一致。 */
export const LOGIN_CONTENT_WIDTH_DEFAULT = 400;
export const LOGIN_CONTENT_WIDTH_MIN = 240;
export const LOGIN_CONTENT_WIDTH_MAX = 720;

export function resolveLoginContentWidth(value: unknown): number {
  const width = Number(value);
  if (!Number.isFinite(width)) {
    return LOGIN_CONTENT_WIDTH_DEFAULT;
  }
  return Math.min(LOGIN_CONTENT_WIDTH_MAX, Math.max(LOGIN_CONTENT_WIDTH_MIN, Math.round(width)));
}
