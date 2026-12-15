/**
 * 列表导出统一为 XLSX（禁止 JSON Blob 下载）。
 * 编码/名称/电话等身份列强制文本，避免 Excel 吞前导零或把特殊字符当公式。
 */

export type ExportXlsxColumn = {
  /** 记录字段名；支持 a.b 点路径 */
  key: string;
  title: string;
  /** 强制按文本写出（默认对 code/name/phone 等键自动开启） */
  text?: boolean;
};

function getByPath(record: Record<string, unknown>, key: string): unknown {
  if (!key.includes('.')) return record[key];
  let cur: unknown = record;
  for (const part of key.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function cellValue(value: unknown): string | number | boolean {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '';
    if (value.every((v) => v == null || ['string', 'number', 'boolean'].includes(typeof v))) {
      return value.map((v) => (v == null ? '' : String(v))).join(', ');
    }
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** 身份/文案列：默认按文本导出，避免 SheetJS/Excel 类型推断破坏编码 */
export function isExportTextColumnKey(key: string): boolean {
  const k = key.trim().toLowerCase().replace(/\./g, '_');
  if (!k) return false;
  if (
    /(^|_)(code|name|phone|mobile|tel|fax|address|spec|sku|barcode|notes?|remark|email|uuid|id_?card|contact)(_|$)/.test(
      k,
    )
  ) {
    return true;
  }
  return /(code|name|phone|address|spec|notes|remark|email)$/.test(k);
}

function inferColumns(records: Record<string, unknown>[]): ExportXlsxColumn[] {
  const keySet = new Set<string>();
  for (const record of records.slice(0, 80)) {
    for (const [key, value] of Object.entries(record)) {
      if (value != null && typeof value === 'object' && !(value instanceof Date) && !Array.isArray(value)) {
        continue;
      }
      if (
        Array.isArray(value) &&
        value.some((item) => item != null && typeof item === 'object' && !(item instanceof Date))
      ) {
        continue;
      }
      keySet.add(key);
    }
  }
  const preferred = [
    'code',
    'name',
    'status',
    'type',
    'category',
    'created_at',
    'updated_at',
  ];
  const keys = [...keySet];
  keys.sort((a, b) => {
    const ia = preferred.indexOf(a);
    const ib = preferred.indexOf(b);
    if (ia >= 0 || ib >= 0) {
      if (ia < 0) return 1;
      if (ib < 0) return -1;
      return ia - ib;
    }
    return a.localeCompare(b);
  });
  return keys.map((key) => ({ key, title: key }));
}

/** 追加的工作表（如单据导出附带的明细表）；没有记录的表不写入文件 */
export type ExportXlsxSheet = {
  /** 工作表名称，Excel 上限 31 个字符 */
  name: string;
  records: Array<Record<string, unknown>>;
  columns: ExportXlsxColumn[];
};

export type ExportXlsxOptions = {
  columns?: ExportXlsxColumn[];
  sheetName?: string;
  textKeys?: string[];
  extraSheets?: ExportXlsxSheet[];
};

const EXPORT_COL_MIN_WIDTH = 8;
const EXPORT_COL_MAX_WIDTH = 60;

/** 单元格显示宽度估算：全角字符（中文等）按 2 计 */
function estimateCellWidth(value: unknown): number {
  let width = 0;
  for (const ch of String(value ?? '')) {
    width += (ch.codePointAt(0) ?? 0) > 0xff ? 2 : 1;
  }
  return width;
}

function buildSheet(
  XLSX: typeof import('xlsx'),
  records: Array<Record<string, unknown>>,
  columns: ExportXlsxColumn[],
  extraTextKeys: string[],
): import('xlsx').WorkSheet {
  const textKeySet = new Set([
    ...columns
      .filter((c) => c.text === true || (c.text !== false && isExportTextColumnKey(c.key)))
      .map((c) => c.key),
    ...extraTextKeys,
  ]);

  const header = columns.map((c) => c.title);
  const body = records.map((record) =>
    columns.map((col) => {
      const raw = cellValue(getByPath(record, col.key));
      if (textKeySet.has(col.key)) {
        return raw == null || raw === '' ? '' : String(raw);
      }
      return raw;
    }),
  );
  const aoa = [header, ...body];
  const sheet = XLSX.utils.aoa_to_sheet(aoa);

  columns.forEach((col, c) => {
    if (!textKeySet.has(col.key)) return;
    for (let r = 1; r < aoa.length; r += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr] as { t?: string; v?: unknown; z?: string } | undefined;
      if (!cell) continue;
      const s = cell.v == null || cell.v === '' ? '' : String(cell.v);
      sheet[addr] = { t: 's', v: s, z: '@' };
    }
  });

  // 列宽按表头与内容取宽者自适应，上下限 8 ~ 60；不设的话整表挤在 Excel 默认列宽里看不清
  sheet['!cols'] = columns.map((col, idx) => {
    let width = estimateCellWidth(col.title);
    for (const row of body) {
      width = Math.max(width, estimateCellWidth(row[idx]));
    }
    return { wch: Math.min(EXPORT_COL_MAX_WIDTH, Math.max(EXPORT_COL_MIN_WIDTH, width + 2)) };
  });
  return sheet;
}

/**
 * 将对象数组导出为 XLSX 并触发下载。
 * 调用约定：`downloadRecordsAsXlsx(rows, columns, fileName)` 或
 * `downloadRecordsAsXlsx(rows, fileName, { columns, sheetName, extraSheets })`。
 */
export async function downloadRecordsAsXlsx(
  records: Array<Record<string, unknown>>,
  columnsOrFileName: ExportXlsxColumn[] | string,
  fileNameOrOptions?: string | ExportXlsxOptions,
): Promise<void> {
  if (!records.length) {
    throw new Error('没有可导出的数据');
  }
  let columns: ExportXlsxColumn[];
  let fileName: string;
  let options: ExportXlsxOptions | undefined;
  if (Array.isArray(columnsOrFileName)) {
    columns = columnsOrFileName;
    fileName = typeof fileNameOrOptions === 'string' ? fileNameOrOptions : 'export';
  } else {
    fileName = columnsOrFileName;
    options = fileNameOrOptions && typeof fileNameOrOptions === 'object' ? fileNameOrOptions : undefined;
    columns = options?.columns?.length ? options.columns : inferColumns(records);
  }

  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    buildSheet(XLSX, records, columns, options?.textKeys ?? []),
    options?.sheetName || '导出数据',
  );
  for (const extra of options?.extraSheets ?? []) {
    if (!extra.records.length) continue;
    XLSX.utils.book_append_sheet(workbook, buildSheet(XLSX, extra.records, extra.columns, []), extra.name);
  }
  const safeName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(workbook, safeName);
}
