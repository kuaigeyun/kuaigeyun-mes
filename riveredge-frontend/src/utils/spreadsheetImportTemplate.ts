import type { TFunction } from 'i18next';

/** @deprecated 使用 string 字段名；保留联合类型供工厂层级页引用 */
export type FactoryImportFieldKey =
  | 'code'
  | 'name'
  | 'address'
  | 'description'
  | 'plantCode'
  | 'workshopCode'
  | 'productionLineCode'
  | 'warehouseType'
  | 'workCenterCode'
  | 'storageAreaCode'
  | 'warehouseCode'
  | 'category'
  | 'version'
  | 'isActive'
  | 'defectTypes'
  | 'parentCode'
  | 'componentCode'
  | 'quantity'
  | 'unit'
  | 'wasteRate'
  | 'isRequired'
  | 'remark';

export interface FactoryImportFieldDef {
  field: string;
  required?: boolean;
  /** i18n key for column title (shown in spreadsheet header) */
  labelKey: string;
  /** 已是最终列名时直接使用，不再走 i18n。用于租户可改名的字段。 */
  label?: string;
  /** 额外表头别名（兼容旧中文模板等） */
  aliases?: string[];
  /**
   * 下拉展示文案（当前语言 label；确认导入时需 parse 回存库值）。
   * 有值时导入弹窗该列启用 Univer 列表下拉（示例行 + 数据区）。
   */
  options?: string[];
  /**
   * Univer 列表下拉是否允许多选。Excel 模板仍是单选列表，手填逗号/顿号拼接由业务 parse 接受。
   */
  multiple?: boolean;
}

/** 导入列下拉：纯 string[] 为单选；带 multiple 时 Univer 可多选。 */
export type ImportColumnDropdownSpec =
  | string[]
  | {
      values: string[];
      multiple?: boolean;
    };

export function resolveImportColumnDropdown(
  spec: ImportColumnDropdownSpec | undefined | null,
): { values: string[]; multiple: boolean } | null {
  if (!spec) return null;
  const rawValues = Array.isArray(spec) ? spec : spec.values;
  const values = (rawValues ?? [])
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);
  if (!values.length) return null;
  return {
    values,
    multiple: Array.isArray(spec) ? false : Boolean(spec.multiple),
  };
}

const LEGACY_ENGLISH_HEADERS: Record<string, string[]> = {
  code: ['code', '*code'],
  name: ['name', '*name'],
  address: ['address'],
  description: ['description'],
  plantCode: ['plantCode', '*plantCode', '厂区编号', '厂区编码'],
  workshopCode: ['workshopCode', '*workshopCode', 'workshop_code', '车间编号', '车间编码'],
  productionLineCode: ['productionLineCode', '*productionLineCode', '产线编号', '产线编码'],
  warehouseType: ['warehouseType'],
  workCenterCode: ['workCenterCode'],
  storageAreaCode: ['storageAreaCode', '*storageAreaCode', '库区编号', '库区编码'],
  warehouseCode: ['warehouseCode', '*warehouseCode', '仓库编号', '仓库编码'],
  category: ['category'],
  version: ['version'],
  isActive: ['isActive', 'is_active'],
  defectTypes: ['defectTypes'],
  bomCode: ['bomCode', 'bom_code', 'BOM编号', 'BOM编码'],
  bomName: ['bomName', 'bom_name', 'BOM名称'],
  baseQuantity: ['baseQuantity', 'base_quantity', '基准数量'],
  parentCode: ['parentCode', '产品编号', '父件编码', '父项编号'],
  componentCode: ['componentCode', '子件编号', '子件编码'],
  quantity: ['quantity', 'qty', 'quote_quantity', '数量', '子件数量'],
  unit: ['unit', '单位', '子件单位'],
  unitPrice: ['unitPrice', 'unit_price'],
  wasteRate: ['wasteRate', '损耗率'],
  isRequired: ['isRequired'],
  remark: ['remark', 'notes', '备注'],
  customer: ['customer', 'customer_name', 'customerName'],
  supplier: ['supplier', 'supplier_name', 'supplierName'],
  material: ['material', 'material_code', 'materialCode', '物料编号', '物料编码', '物料代码'],
  date: ['date', 'quotation_date', 'order_date'],
  delivery: ['delivery_date', 'deliveryDate'],
  product: ['product_code', 'productCode'],
  amount: ['amount', 'total_amount', 'totalAmount'],
  dueDate: ['due_date', 'dueDate'],
  businessDate: ['business_date', 'businessDate'],
  workOrderCode: ['work_order_code', 'workOrderCode'],
  operationCode: ['operation_code', 'operationCode'],
  purchaseReceiptCode: ['purchase_receipt_code', 'purchaseReceiptCode'],
  inspectionQty: ['inspection_qty', 'inspectionQty'],
  qualifiedQty: ['qualified_qty', 'qualifiedQty'],
  unqualifiedQty: ['unqualified_qty', 'unqualifiedQty'],
  planCode: ['plan_code', 'planCode'],
  planName: ['plan_name', 'planName'],
  planType: ['plan_type', 'planType'],
  startDate: ['start_date', 'startDate'],
  endDate: ['end_date', 'endDate'],
  groupCode: ['groupCode', 'group_code', 'group code', 'materialGroup', 'material_group'],
  specification: ['specification', 'spec', '产品型号', '规格型号', '规格'],
  materialName: ['materialName', 'material_name', 'material name', '产品名称', '物料名称'],
  baseUnit: ['baseUnit', 'base_unit', 'base unit'],
  processRouteCode: ['processRouteCode', 'process_route_code', 'process route code'],
  processRouteName: ['processRouteName', 'process_route_name', 'process route name'],
  operationName: ['operationName', 'operation_name', 'operation name'],
  employeeId: ['employeeId', 'employee_id', 'employee id'],
  employee_code: ['employee_code', 'employeeCode', 'employee code', '员工编号', '工号'],
  employeeName: ['employeeName', 'employee_name', 'employee name'],
  calcMode: ['calcMode', 'calc_mode', 'calc mode'],
  hourlyRate: ['hourlyRate', 'hourly_rate', 'hourly rate'],
  defaultPieceRate: ['defaultPieceRate', 'default_piece_rate', 'default piece rate'],
  baseSalary: ['baseSalary', 'base_salary', 'base salary'],
  type: ['type'],
  brand: ['brand'],
  model: ['model'],
  invoiceNo: ['invoice_no', 'invoiceNo'],
  partner: ['partner', 'partner_name'],
  taxRate: ['tax_rate', 'taxRate'],
  invoiceDate: ['invoice_date', 'invoiceDate'],
};

/**
 * 构建导入表头、示例行与表头→字段映射（含当前语言与英文/别名旧模板兼容）。
 */
export function buildFactoryImportTemplate(
  t: TFunction,
  fields: FactoryImportFieldDef[],
  exampleValues: string[],
): {
  importHeaders: string[];
  importExampleRow: string[];
  importHeaderMap: Record<string, string>;
  /** 与 importHeaders 等长；某列非空则导入表该列启用下拉 */
  importColumnOptions: Array<ImportColumnDropdownSpec | undefined>;
} {
  const importHeaders: string[] = [];
  const importHeaderMap: Record<string, string> = {};
  const importColumnOptions: Array<ImportColumnDropdownSpec | undefined> = [];

  const addMapping = (header: string, field: string) => {
    if (!header) return;
    importHeaderMap[header] = field;
    const withoutStar = header.replace(/^\*+/, '').trim();
    if (withoutStar && withoutStar !== header) {
      importHeaderMap[withoutStar] = field;
    }
  };

  fields.forEach((f) => {
    const label = f.label?.trim() || t(f.labelKey);
    const header = f.required ? `*${label}` : label;
    importHeaders.push(header);
    addMapping(header, f.field);
    addMapping(label, f.field);
    for (const legacy of LEGACY_ENGLISH_HEADERS[f.field] ?? []) {
      addMapping(legacy, f.field);
    }
    for (const alias of f.aliases ?? []) {
      addMapping(alias, f.field);
    }
    const opts = (f.options ?? [])
      .map((v) => String(v ?? '').trim())
      .filter(Boolean);
    if (!opts.length) {
      importColumnOptions.push(undefined);
    } else if (f.multiple) {
      importColumnOptions.push({ values: opts, multiple: true });
    } else {
      importColumnOptions.push(opts);
    }
  });

  return {
    importHeaders,
    importExampleRow: exampleValues,
    importHeaderMap,
    importColumnOptions,
  };
}

/** 与 UniImport 一致：去掉表头内换行，便于匹配「1月份\\n工资」类客户模板 */
function normalizeImportHeaderKey(name: unknown): string {
  return String(name ?? '')
    .replace(/[\r\n\u2028\u2029]+/g, '')
    .replace(/[\t\u00a0]+/g, ' ')
    .trim()
    .replace(/^\*+/, '')
    .trim();
}

/** 根据表头行解析列索引（支持中/英文表头及带 * 的必填列）。 */
export function resolveFactoryImportHeaderIndexMap(
  headers: string[],
  importHeaderMap: Record<string, string>,
): Record<string, number> {
  const normalizedMap: Record<string, string> = {};
  Object.entries(importHeaderMap).forEach(([key, field]) => {
    const nk = normalizeImportHeaderKey(key);
    if (nk) normalizedMap[nk] = field;
  });
  const headerIndexMap: Record<string, number> = {};
  headers.forEach((header, index) => {
    const normalizedHeader = normalizeImportHeaderKey(header);
    let field =
      normalizedMap[normalizedHeader] ||
      importHeaderMap[String(header || '').trim()];
    if (!field && normalizedHeader) {
      field = normalizedMap[`*${normalizedHeader}`] || importHeaderMap[`*${normalizedHeader}`];
    }
    if (field) {
      headerIndexMap[field] = index;
    }
  });
  return headerIndexMap;
}
