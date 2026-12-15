import { describe, expect, it } from 'vitest';
import { readApiResponseData, resolveApiResponseType } from './apiResponse';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const xlsxBytes = () => new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0xfe, 0x1f, 0x80]);

describe('resolveApiResponseType', () => {
  it('只有 blob / text 原样返回，其余一律按 json', () => {
    expect(resolveApiResponseType('blob')).toBe('blob');
    expect(resolveApiResponseType('text')).toBe('text');
    expect(resolveApiResponseType('json')).toBe('json');
    expect(resolveApiResponseType(undefined)).toBe('json');
    expect(resolveApiResponseType('arraybuffer')).toBe('json');
  });
});

describe('readApiResponseData', () => {
  it('缺省按 JSON 解析并走解包', async () => {
    const res = new Response(JSON.stringify({ success: true, data: { id: 1 } }), {
      headers: { 'content-type': 'application/json' },
    });
    expect(await readApiResponseData(res, 'json')).toEqual({
      data: { success: true, data: { id: 1 } },
      isRawBody: false,
    });
  });

  it('JSON 解析不了或响应体为空时得到 null（历史行为）', async () => {
    const invalid = new Response('name,amount\n张三,100', {
      headers: { 'content-type': 'text/csv; charset=utf-8' },
    });
    expect(await readApiResponseData(invalid, 'json')).toEqual({ data: null, isRawBody: false });
    expect(await readApiResponseData(new Response(''), 'json')).toEqual({
      data: null,
      isRawBody: false,
    });
  });

  it('blob：成功响应原样读成 Blob，字节不变', async () => {
    const res = new Response(xlsxBytes(), { headers: { 'content-type': XLSX_TYPE } });
    const { data, isRawBody } = await readApiResponseData(res, 'blob');
    expect(isRawBody).toBe(true);
    expect(data).toBeInstanceOf(Blob);
    expect((data as Blob).type).toBe(XLSX_TYPE);
    expect((data as Blob).size).toBe(xlsxBytes().length);
    expect([...new Uint8Array(await (data as Blob).arrayBuffer())]).toEqual([...xlsxBytes()]);
  });

  it('blob：成功响应没带 Content-Type 也按文件原样返回', async () => {
    const res = new Response(xlsxBytes());
    const { data, isRawBody } = await readApiResponseData(res, 'blob');
    expect(isRawBody).toBe(true);
    expect(data).toBeInstanceOf(Blob);
  });

  it('text：成功响应原样读成字符串，不做 JSON 解析', async () => {
    const csv = '员工,金额\n张三,100\n';
    const res = new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8' } });
    expect(await readApiResponseData(res, 'text')).toEqual({ data: csv, isRawBody: true });
  });

  it('blob / text：HTTP 错误且后端回 JSON 时读成 JSON，报错文案不丢', async () => {
    const detail = { detail: { message: '对账单不存在', trace_id: 't-1' } };
    for (const responseType of ['blob', 'text'] as const) {
      const res = new Response(JSON.stringify(detail), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
      expect(await readApiResponseData(res, responseType)).toEqual({
        data: detail,
        isRawBody: false,
      });
    }
  });

  it('blob / text：HTTP 200 但后端回的是 JSON 时仍按 JSON 处理', async () => {
    const body = { success: false, error: { message: '导出失败' } };
    for (const responseType of ['blob', 'text'] as const) {
      const res = new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/problem+json' },
      });
      expect(await readApiResponseData(res, responseType)).toEqual({
        data: body,
        isRawBody: false,
      });
    }
  });

  it('blob：HTTP 错误且回包不是 JSON 时得到 null（沿用统一的 HTTP 错误文案）', async () => {
    const res = new Response('<html>Bad Gateway</html>', {
      status: 502,
      headers: { 'content-type': 'text/html' },
    });
    expect(await readApiResponseData(res, 'blob')).toEqual({ data: null, isRawBody: false });
  });
});
