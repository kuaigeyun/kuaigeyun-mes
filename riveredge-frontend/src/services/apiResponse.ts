/**
 * apiRequest 的响应体读取：按 responseType 决定读成什么。
 *
 * - json（缺省）：文本 → JSON.parse，解析不了得到 null（与历史行为一致）
 * - blob：文件类响应（Excel / PDF 等）读成 Blob 原样返回
 * - text：文本类响应（CSV 等）读成字符串原样返回，不做 JSON 解析
 *
 * blob / text 请求遇到 HTTP 错误、或后端以 JSON 回包时，仍读成 JSON 交给 apiRequest
 * 后面统一的错误解析与解包，调用方才能拿到接口真实的报错文案。
 */

export type ApiResponseType = 'json' | 'blob' | 'text';

export function resolveApiResponseType(value: unknown): ApiResponseType {
  return value === 'blob' || value === 'text' ? value : 'json';
}

export function parseJsonText(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export type ApiResponseBody = {
  /** json = 解析结果；blob = Blob；text = 字符串；读成 JSON 失败时为 null */
  data: unknown;
  /** 是否为原样返回的 blob / text：为 true 时调用方直接返回 data，不走 JSON 解包 */
  isRawBody: boolean;
};

export async function readApiResponseData(
  res: Response,
  responseType: ApiResponseType,
): Promise<ApiResponseBody> {
  if (responseType === 'json') {
    return { data: parseJsonText(await res.text()), isRawBody: false };
  }
  const blob = await res.blob();
  const isJson = (res.headers.get('content-type') || '').toLowerCase().includes('json');
  if (res.ok && !isJson) {
    return { data: responseType === 'blob' ? blob : await blob.text(), isRawBody: true };
  }
  return { data: parseJsonText(await blob.text()), isRawBody: false };
}
