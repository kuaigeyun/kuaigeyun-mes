/**
 * 打印模板数据模式定义
 * 用于在设计器中提示可用变量
 * 字段 key 与 API 返回的 snake_case 保持一致，确保数据绑定正确
 */

import { formatDateTime } from '../utils/format';

export interface FieldSchema {
  key: string;
  label: string;
  type: 'string' | 'number' | 'date' | 'boolean' | 'array' | 'object';
  children?: FieldSchema[]; // 用于对象或数组类型
}

export interface TemplateSchema {
  type: string;
  name: string;
  fields: FieldSchema[];
}

/** 客户主数据开票资料（销售订单/销售合同打印变量） */
export const CUSTOMER_INVOICE_PRINT_FIELDS: FieldSchema[] = [
  { key: 'tax_registration_no', label: '税号', type: 'string' },
  { key: 'invoice_title', label: '发票抬头', type: 'string' },
  { key: 'invoice_address', label: '开票地址', type: 'string' },
  { key: 'invoice_phone', label: '开票电话', type: 'string' },
  { key: 'invoice_bank_name', label: '开票开户银行', type: 'string' },
  { key: 'invoice_bank_account', label: '开票银行账号', type: 'string' },
  { key: 'invoice_bank_info', label: '开票银行资料', type: 'string' },
  { key: 'invoice_address_phone', label: '开票地址电话', type: 'string' },
  { key: 'invoice_type', label: '发票类型', type: 'string' },
  { key: 'invoice_type_code', label: '发票类型编码', type: 'string' },
  { key: 'taxpayer_type', label: '纳税人类型', type: 'string' },
  { key: 'taxpayer_type_code', label: '纳税人类型编码', type: 'string' },
];

/** 手机端扫描用单据二维码（打印页眉右上角） */
export const DOCUMENT_QRCODE_FIELD: FieldSchema = {
  key: 'document_qrcode',
  label: '单据二维码',
  type: 'string',
};

export const PRINT_TEMPLATE_SCHEMAS: Record<string, TemplateSchema> = {
  work_order: {
    type: 'work_order',
    name: '工单',
    fields: [
      { key: 'code', label: '工单编号', type: 'string' },
      { key: 'kingdee_bill_no', label: '金蝶单号', type: 'string' },
      { key: 'work_order_qrcode', label: '工单二维码', type: 'string' },
      { key: 'signature', label: '签名', type: 'string' },
      { key: 'name', label: '工单名称', type: 'string' },
      { key: 'product_code', label: '产品编号', type: 'string' },
      { key: 'product_name', label: '产品名称', type: 'string' },
      { key: 'quantity', label: '生产数量', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'production_mode', label: '生产模式', type: 'string' },
      { key: 'workshop_name', label: '车间名称', type: 'string' },
      { key: 'work_center_name', label: '工作中心名称', type: 'string' },
      { key: 'planned_start_date', label: '计划开始时间', type: 'date' },
      { key: 'planned_end_date', label: '计划结束时间', type: 'date' },
      { key: 'priority', label: '优先级', type: 'string' },
      { key: 'remarks', label: '备注', type: 'string' },
      { key: 'created_by_name', label: '创建人', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'operations',
        label: '工序列表',
        type: 'array',
        children: [
          { key: 'operations.0.operation_code', label: '工序编号（第1项）', type: 'string' },
          { key: 'operations.0.operation_name', label: '工序名称（第1项）', type: 'string' },
          { key: 'operations.0.sequence', label: '工序顺序（第1项）', type: 'number' },
          { key: 'operations.0.status', label: '工序状态（第1项）', type: 'string' },
          { key: 'operations.0.work_center_name', label: '工作中心（第1项）', type: 'string' },
          { key: 'operations.1.operation_name', label: '工序名称（第2项）', type: 'string' },
          { key: 'operations.2.operation_name', label: '工序名称（第3项）', type: 'string' },
        ],
      },
    ],
  },
  outsource_order: {
    type: 'outsource_order',
    name: '工序委外',
    fields: [
      { key: 'code', label: '工序委外单号', type: 'string' },
      { key: 'work_order_code', label: '工单编号', type: 'string' },
      { key: 'operation_code', label: '工序编号', type: 'string' },
      { key: 'operation_name', label: '工序名称', type: 'string' },
      { key: 'supplier_code', label: '供应商编号', type: 'string' },
      { key: 'supplier_name', label: '供应商名称', type: 'string' },
      { key: 'outsource_quantity', label: '委外数量', type: 'number' },
      { key: 'received_quantity', label: '已收货数量', type: 'number' },
      { key: 'unit_price', label: '单价', type: 'number' },
      { key: 'total_amount', label: '金额', type: 'number' },
      { key: 'planned_start_date', label: '计划开始', type: 'date' },
      { key: 'planned_end_date', label: '计划结束', type: 'date' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'remarks', label: '备注', type: 'string' },
      { key: 'created_by_name', label: '创建人', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
    ],
  },
  outsource_work_order: {
    type: 'outsource_work_order',
    name: '工单委外',
    fields: [
      { key: 'code', label: '工单委外单号', type: 'string' },
      { key: 'name', label: '名称', type: 'string' },
      { key: 'product_code', label: '产品编号', type: 'string' },
      { key: 'product_name', label: '产品名称', type: 'string' },
      { key: 'quantity', label: '计划数量', type: 'number' },
      { key: 'supplier_code', label: '供应商编号', type: 'string' },
      { key: 'supplier_name', label: '供应商名称', type: 'string' },
      { key: 'outsource_operation', label: '委外工序', type: 'string' },
      { key: 'unit_price', label: '单价', type: 'number' },
      { key: 'total_amount', label: '金额', type: 'number' },
      { key: 'priority', label: '优先级', type: 'string' },
      { key: 'planned_start_date', label: '计划开始', type: 'date' },
      { key: 'planned_end_date', label: '计划结束', type: 'date' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'remarks', label: '备注', type: 'string' },
      { key: 'created_by_name', label: '创建人', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
    ],
  },
  material: {
    type: 'material',
    name: '物料',
    fields: [
      { key: 'code', label: '物料编号', type: 'string' },
      { key: 'name', label: '物料名称', type: 'string' },
      { key: 'spec', label: '规格型号', type: 'string' },
      { key: 'unit', label: '单位', type: 'string' },
      { key: 'category', label: '分类', type: 'string' },
    ],
  },
  production_picking: {
    type: 'production_picking',
    name: '生产领料单',
    fields: [
      { key: 'code', label: '领料单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'kingdee_bill_no', label: '金蝶单号', type: 'string' },
      { key: 'work_order_code', label: '工单编号', type: 'string' },
      { key: 'workshop_name', label: '车间名称', type: 'string' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'picker_name', label: '领料人', type: 'string' },
      { key: 'picking_time', label: '领料时间', type: 'date' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.required_quantity', label: '需求数量（第1项）', type: 'number' },
          { key: 'items.0.picked_quantity', label: '已领数量（第1项）', type: 'number' },
          { key: 'items.0.remaining_quantity', label: '剩余数量（第1项）', type: 'number' },
          { key: 'items.0.warehouse_name', label: '仓库（第1项）', type: 'string' },
          { key: 'items.0.location_code', label: '库位（第1项）', type: 'string' },
          { key: 'items.0.batch_number', label: '批次号（第1项）', type: 'string' },
          { key: 'items.0.status', label: '行状态（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  production_return: {
    type: 'production_return',
    name: '生产退料单',
    fields: [
      { key: 'code', label: '退料单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'work_order_code', label: '工单编号', type: 'string' },
      { key: 'picking_code', label: '领料单号', type: 'string' },
      { key: 'workshop_name', label: '车间名称', type: 'string' },
      { key: 'warehouse_name', label: '仓库名称', type: 'string' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'returner_name', label: '退料人', type: 'string' },
      { key: 'return_time', label: '退料时间', type: 'date' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.return_quantity', label: '退料数量（第1项）', type: 'number' },
          { key: 'items.0.warehouse_name', label: '仓库（第1项）', type: 'string' },
          { key: 'items.0.location_code', label: '库位（第1项）', type: 'string' },
          { key: 'items.0.batch_number', label: '批次号（第1项）', type: 'string' },
          { key: 'items.0.status', label: '行状态（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  other_inbound: {
    type: 'other_inbound',
    name: '其他入库单',
    fields: [
      { key: 'code', label: '入库单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'kingdee_bill_no', label: '金蝶单号', type: 'string' },
      { key: 'reason_type', label: '原因类型', type: 'string' },
      { key: 'reason_desc', label: '原因说明', type: 'string' },
      { key: 'warehouse_name', label: '仓库名称', type: 'string' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'receiver_name', label: '入库人', type: 'string' },
      { key: 'receipt_time', label: '入库时间', type: 'date' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.inbound_quantity', label: '入库数量（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '单价（第1项）', type: 'number' },
          { key: 'items.0.total_amount', label: '金额（第1项）', type: 'number' },
          { key: 'items.0.batch_number', label: '批次号（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  quotation: {
    type: 'quotation',
    name: '报价单',
    fields: [
      { key: 'code', label: '报价单号', type: 'string' },
      { key: 'quotation_series_code', label: '报价系列号', type: 'string' },
      { key: 'version_no', label: '版本号', type: 'number' },
      { key: 'revision_label', label: '版本标签（如 第1版 / Revision 1）', type: 'string' },
      { key: 'is_latest_in_series', label: '是否系列内最新版', type: 'boolean' },
      { key: 'currency_code', label: '币别', type: 'string' },
      { key: 'review_status', label: '审核状态', type: 'string' },
      { key: 'formal_document_generated_at', label: '正式文档生成时间', type: 'date' },
      { key: 'customer_name', label: '客户名称', type: 'string' },
      { key: 'customer_contact', label: '客户联系人', type: 'string' },
      { key: 'customer_phone', label: '客户电话', type: 'string' },
      { key: 'quotation_date', label: '报价日期', type: 'date' },
      { key: 'valid_until', label: '报价有效期', type: 'date' },
      { key: 'delivery_date', label: '预计交货日期', type: 'date' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'salesman_name', label: '销售员', type: 'string' },
      { key: 'shipping_address', label: '收货地址', type: 'string' },
      { key: 'shipping_method', label: '发货方式', type: 'string' },
      { key: 'payment_terms', label: '付款条件', type: 'string' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.chinese_short_name', label: '中文简称（第1项）', type: 'string' },
          { key: 'items.0.model_number', label: '型号（第1项）', type: 'string' },
          { key: 'items.0.image_url', label: '图片（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.quote_quantity', label: '数量（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '单价（含税）（第1项）', type: 'number' },
          { key: 'items.0.total_amount', label: '总价（含税）（第1项）', type: 'number' },
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.partner_material_code', label: '客户料号（第1项）', type: 'string' },
          { key: 'items.0.partner_material_name', label: '客户品名（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.delivery_date', label: '行交货日（第1项）', type: 'date' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  material_borrow: {
    type: 'material_borrow',
    name: '借料单',
    fields: [
      { key: 'borrow_code', label: '借料单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'warehouse_name', label: '仓库名称', type: 'string' },
      { key: 'borrower_name', label: '借料人', type: 'string' },
      { key: 'department', label: '部门', type: 'string' },
      { key: 'expected_return_date', label: '预计归还日期', type: 'date' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'borrow_time', label: '借出时间', type: 'date' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.borrow_quantity', label: '借出数量（第1项）', type: 'number' },
          { key: 'items.0.returned_quantity', label: '已归还数量（第1项）', type: 'number' },
          { key: 'items.0.warehouse_name', label: '仓库（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  material_return: {
    type: 'material_return',
    name: '还料单',
    fields: [
      { key: 'return_code', label: '还料单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'borrow_code', label: '借料单号', type: 'string' },
      { key: 'warehouse_name', label: '仓库名称', type: 'string' },
      { key: 'returner_name', label: '归还人', type: 'string' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'return_time', label: '归还时间', type: 'date' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.return_quantity', label: '归还数量（第1项）', type: 'number' },
          { key: 'items.0.warehouse_name', label: '仓库（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  other_outbound: {
    type: 'other_outbound',
    name: '其他出库单',
    fields: [
      { key: 'code', label: '出库单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'kingdee_bill_no', label: '金蝶单号', type: 'string' },
      { key: 'reason_type', label: '原因类型', type: 'string' },
      { key: 'reason_desc', label: '原因说明', type: 'string' },
      { key: 'warehouse_name', label: '仓库名称', type: 'string' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'deliverer_name', label: '出库人', type: 'string' },
      { key: 'delivery_time', label: '出库时间', type: 'date' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.outbound_quantity', label: '出库数量（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '单价（第1项）', type: 'number' },
          { key: 'items.0.total_amount', label: '金额（第1项）', type: 'number' },
          { key: 'items.0.batch_number', label: '批次号（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  finished_goods_receipt: {
    type: 'finished_goods_receipt',
    name: '成品入库单',
    fields: [
      { key: 'code', label: '入库单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'kingdee_bill_no', label: '金蝶单号', type: 'string' },
      { key: 'work_order_code', label: '工单编号', type: 'string' },
      { key: 'warehouse_name', label: '仓库名称', type: 'string' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'receiver_name', label: '收货人', type: 'string' },
      { key: 'inspector_name', label: '质检员', type: 'string' },
      { key: 'receipt_time', label: '入库时间', type: 'date' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.receipt_quantity', label: '入库数量（第1项）', type: 'number' },
          { key: 'items.0.qualified_quantity', label: '合格数量（第1项）', type: 'number' },
          { key: 'items.0.unqualified_quantity', label: '不合格数量（第1项）', type: 'number' },
          { key: 'items.0.location_code', label: '库位（第1项）', type: 'string' },
          { key: 'items.0.batch_number', label: '批次号（第1项）', type: 'string' },
          { key: 'items.0.quality_status', label: '质量状态（第1项）', type: 'string' },
          { key: 'items.0.status', label: '行状态（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  semi_finished_goods_receipt: {
    type: 'semi_finished_goods_receipt',
    name: '半成品入库单',
    fields: [
      { key: 'code', label: '入库单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'work_order_code', label: '工单编号', type: 'string' },
      { key: 'warehouse_name', label: '仓库名称', type: 'string' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'receiver_name', label: '收货人', type: 'string' },
      { key: 'inspector_name', label: '质检员', type: 'string' },
      { key: 'receipt_time', label: '入库时间', type: 'date' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.receipt_quantity', label: '入库数量（第1项）', type: 'number' },
          { key: 'items.0.qualified_quantity', label: '合格数量（第1项）', type: 'number' },
          { key: 'items.0.unqualified_quantity', label: '不合格数量（第1项）', type: 'number' },
          { key: 'items.0.location_code', label: '库位（第1项）', type: 'string' },
          { key: 'items.0.batch_number', label: '批次号（第1项）', type: 'string' },
          { key: 'items.0.quality_status', label: '质量状态（第1项）', type: 'string' },
          { key: 'items.0.status', label: '行状态（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  sales_delivery: {
    type: 'sales_delivery',
    name: '销售出库单',
    fields: [
      { key: 'code', label: '出库单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'kingdee_bill_no', label: '金蝶单号', type: 'string' },
      { key: 'sales_order_code', label: '销售订单号', type: 'string' },
      { key: 'customer_name', label: '客户名称', type: 'string' },
      { key: 'warehouse_name', label: '仓库名称', type: 'string' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'deliverer_name', label: '发货人', type: 'string' },
      { key: 'inspector_name', label: '质检员', type: 'string' },
      { key: 'delivery_date', label: '出库日期', type: 'date' },
      { key: 'delivery_time', label: '发货时间', type: 'date' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.customer_order_no', label: '客户订单号（第1项）', type: 'string' },
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_model', label: '材质/型号（第1项）', type: 'string' },
          { key: 'items.0.partner_material_code', label: '客户料号（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.delivery_quantity', label: '出库数量（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '单价（第1项）', type: 'number' },
          { key: 'items.0.total_amount', label: '金额（第1项）', type: 'number' },
          { key: 'items.0.location_code', label: '库位（第1项）', type: 'string' },
          { key: 'items.0.batch_number', label: '批次号（第1项）', type: 'string' },
          { key: 'items.0.status', label: '行状态（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  purchase_order: {
    type: 'purchase_order',
    name: '采购订单',
    fields: [
      { key: 'code', label: '订单号', type: 'string' },
      { key: 'kingdee_bill_no', label: '金蝶单号', type: 'string' },
      { key: 'order_name', label: '订单名称', type: 'string' },
      { key: 'supplier_name', label: '供应商名称', type: 'string' },
      { key: 'department_name', label: '申请部门', type: 'string' },
      { key: 'settlement_terms', label: '供应商结算方式', type: 'string' },
      { key: 'payment_cycle', label: '付款周期', type: 'string' },
      { key: 'purchaser_name', label: '采购员', type: 'string' },
      { key: 'buyer_name', label: '归属采购员', type: 'string' },
      { key: 'order_date', label: '订单日期', type: 'date' },
      { key: 'required_date', label: '要求到货日期', type: 'date' },
      { key: 'delivery_date', label: '交货日期', type: 'date' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'tax_exclusive_amount', label: '不含税金额合计', type: 'number' },
      { key: 'tax_inclusive_amount', label: '含税金额合计', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.ordered_quantity', label: '数量（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '未税单价（第1项）', type: 'number' },
          { key: 'items.0.tax_exclusive_amount', label: '不含税金额（第1项）', type: 'number' },
          { key: 'items.0.tax_inclusive_unit_price', label: '含税单价（第1项）', type: 'number' },
          { key: 'items.0.total_amount', label: '未税金额（第1项）', type: 'number' },
          { key: 'items.0.tax_inclusive_amount', label: '含税金额（第1项）', type: 'number' },
          { key: 'items.0.received_quantity', label: '已到货数量（第1项）', type: 'number' },
          { key: 'items.0.outstanding_quantity', label: '未到货数量（第1项）', type: 'number' },
          { key: 'items.0.required_date', label: '要求到货日（第1项）', type: 'date' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  purchase_requisition: {
    type: 'purchase_requisition',
    name: '采购申请',
    fields: [
      { key: 'code', label: '申请编号', type: 'string' },
      { key: 'requisition_name', label: '申请名称', type: 'string' },
      { key: 'applicant_name', label: '申请人', type: 'string' },
      { key: 'requisition_date', label: '申请日期', type: 'date' },
      { key: 'required_date', label: '要求到货日期', type: 'date' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'source_type', label: '来源类型', type: 'string' },
      { key: 'source_code', label: '来源单号', type: 'string' },
      { key: 'reviewer_name', label: '审核人', type: 'string' },
      { key: 'review_time', label: '审核时间', type: 'date' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.line_no', label: '行号（第1项）', type: 'number' },
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.quantity', label: '申请数量（第1项）', type: 'number' },
          { key: 'items.0.suggested_unit_price', label: '建议单价（第1项）', type: 'number' },
          { key: 'items.0.required_date', label: '行到货日（第1项）', type: 'date' },
          { key: 'items.0.supplier_name', label: '建议供应商（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  other_expense: {
    type: 'other_expense',
    name: '其他费用支出',
    fields: [
      { key: 'code', label: '单号', type: 'string' },
      { key: 'expense_code', label: '单号（别名）', type: 'string' },
      { key: 'business_date', label: '业务日期', type: 'date' },
      { key: 'counterparty_name', label: '往来单位', type: 'string' },
      { key: 'counterparty_account_name', label: '收款户名', type: 'string' },
      { key: 'counterparty_bank_name', label: '开户行', type: 'string' },
      { key: 'counterparty_bank_account', label: '收款账号', type: 'string' },
      { key: 'counterparty_kind', label: '往来类型', type: 'string' },
      { key: 'department_name', label: '部门', type: 'string' },
      { key: 'payment_method', label: '收付方式', type: 'string' },
      { key: 'bank_account', label: '银行账户', type: 'string' },
      { key: 'total_amount', label: '金额', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'source_code', label: '来源单号', type: 'string' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.line_no', label: '行号（第1项）', type: 'number' },
          { key: 'items.0.category_name', label: '费用类别（第1项）', type: 'string' },
          { key: 'items.0.description', label: '摘要（第1项）', type: 'string' },
          { key: 'items.0.amount', label: '金额（第1项）', type: 'number' },
          { key: 'items.0.payee_name', label: '领款人（第1项）', type: 'string' },
        ],
      },
    ],
  },
  payment_application: {
    type: 'payment_application',
    name: '付款申请',
    fields: [
      { key: 'code', label: '申请单号', type: 'string' },
      { key: 'application_code', label: '申请单号（别名）', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'supplier_name', label: '供应商', type: 'string' },
      { key: 'applicant_name', label: '申请人', type: 'string' },
      { key: 'department_name', label: '申请部门', type: 'string' },
      { key: 'application_kind', label: '申请类型', type: 'string' },
      { key: 'application_date', label: '申请日期', type: 'date' },
      { key: 'expected_payment_date', label: '期望付款日', type: 'date' },
      { key: 'total_request_amount', label: '申请金额', type: 'number' },
      { key: 'paid_amount', label: '已付金额', type: 'number' },
      { key: 'remaining_amount', label: '待付金额', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'payment_method', label: '付款方式', type: 'string' },
      { key: 'invoice_status', label: '发票情况', type: 'string' },
      { key: 'payment_terms', label: '付款条件', type: 'string' },
      { key: 'supplier_account_name', label: '收款户名', type: 'string' },
      { key: 'supplier_bank_name', label: '开户行', type: 'string' },
      { key: 'supplier_bank_account', label: '收款账号', type: 'string' },
      { key: 'payment_reason', label: '付款事由', type: 'string' },
      { key: 'reviewer_name', label: '审核人', type: 'string' },
      { key: 'review_time', label: '审核时间', type: 'date' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      { key: 'site_name', label: '站点名', type: 'string' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.line_no', label: '行号（第1项）', type: 'number' },
          { key: 'items.0.source_type', label: '来源类型（第1项）', type: 'string' },
          { key: 'items.0.source_code', label: '来源单号（第1项）', type: 'string' },
          { key: 'items.0.payable_code', label: '应付单号（第1项）', type: 'string' },
          { key: 'items.0.line_kind', label: '行类型（第1项）', type: 'string' },
          { key: 'items.0.request_amount', label: '申请金额（第1项）', type: 'number' },
          { key: 'items.0.paid_amount', label: '已付金额（第1项）', type: 'number' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
      {
        key: 'purchase_order_items',
        label: '采购订单明细',
        type: 'array',
        children: [
          { key: 'purchase_order_items.0.purchase_order_code', label: '采购订单号（第1项）', type: 'string' },
          { key: 'purchase_order_items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'purchase_order_items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'purchase_order_items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'purchase_order_items.0.unit', label: '单位（第1项）', type: 'string' },
          { key: 'purchase_order_items.0.quantity', label: '数量（第1项）', type: 'number' },
          { key: 'purchase_order_items.0.unit_price', label: '单价（第1项）', type: 'number' },
          { key: 'purchase_order_items.0.total_price', label: '金额（第1项）', type: 'number' },
          { key: 'purchase_order_items.0.notes', label: '备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  purchase_receipt: {
    type: 'purchase_receipt',
    name: '采购入库单',
    fields: [
      { key: 'code', label: '入库单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'kingdee_bill_no', label: '金蝶单号', type: 'string' },
      { key: 'purchase_order_code', label: '采购订单号', type: 'string' },
      { key: 'supplier_name', label: '供应商名称', type: 'string' },
      { key: 'warehouse_name', label: '仓库名称', type: 'string' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'receiver_name', label: '收货人', type: 'string' },
      { key: 'receipt_time', label: '入库时间', type: 'date' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.receipt_quantity', label: '入库数量（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '单价（第1项）', type: 'number' },
          { key: 'items.0.total_amount', label: '金额（第1项）', type: 'number' },
          { key: 'items.0.qualified_quantity', label: '合格数量（第1项）', type: 'number' },
          { key: 'items.0.unqualified_quantity', label: '不合格数量（第1项）', type: 'number' },
          { key: 'items.0.warehouse_name', label: '行仓库（第1项）', type: 'string' },
          { key: 'items.0.location_code', label: '库位编码（第1项）', type: 'string' },
          { key: 'items.0.location_name', label: '库位（第1项）', type: 'string' },
          { key: 'items.0.batch_number', label: '批次号（第1项）', type: 'string' },
          { key: 'items.0.quality_status', label: '质量状态（第1项）', type: 'string' },
          { key: 'items.0.status', label: '行状态（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  delivery_notice: {
    type: 'delivery_notice',
    name: '送货单',
    fields: [
      { key: 'code', label: '通知单号', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'sales_delivery_code', label: '销售出库单号', type: 'string' },
      { key: 'sales_order_code', label: '销售订单号', type: 'string' },
      { key: 'customer_name', label: '客户名称', type: 'string' },
      { key: 'receiving_unit_initials', label: '收货单位简称', type: 'string' },
      { key: 'delivery_unit_name', label: '送货单位', type: 'string' },
      { key: 'delivery_date_label', label: '送货日期（点分）', type: 'string' },
      { key: 'customer_contact', label: '客户联系人', type: 'string' },
      { key: 'customer_phone', label: '客户电话', type: 'string' },
      { key: 'planned_delivery_date', label: '预计送达日期', type: 'date' },
      { key: 'carrier', label: '承运商/物流方式', type: 'string' },
      { key: 'tracking_number', label: '运单号', type: 'string' },
      { key: 'shipping_address', label: '收货地址', type: 'string' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'sent_at', label: '发送时间', type: 'date' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.notice_quantity', label: '通知数量（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '单价（第1项）', type: 'number' },
          { key: 'items.0.total_amount', label: '金额（第1项）', type: 'number' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  sales_review: {
    type: 'sales_review',
    name: '订单评审',
    fields: [
      { key: 'code', label: '评审单号', type: 'string' },
      { key: 'review_code', label: '评审单号', type: 'string' },
      { key: 'customer_name', label: '客户名称', type: 'string' },
      { key: 'customer_code', label: '客户编码', type: 'string' },
      { key: 'customer_contact', label: '联系人', type: 'string' },
      { key: 'customer_phone', label: '联系电话', type: 'string' },
      { key: 'project_name', label: '项目名称', type: 'string' },
      { key: 'review_date', label: '评审日期', type: 'date' },
      { key: 'delivery_date', label: '交付日期', type: 'date' },
      { key: 'urgency', label: '紧急程度', type: 'string' },
      { key: 'risk_level', label: '风险等级', type: 'string' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'review_round', label: '评审轮次', type: 'number' },
      { key: 'salesman_name', label: '业务员', type: 'string' },
      { key: 'quotation_code', label: '报价单号', type: 'string' },
      { key: 'sales_order_code', label: '销售订单号', type: 'string' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'final_conclusion', label: '最终结论', type: 'string' },
      { key: 'remarks', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.line_no', label: '行号（第1项）', type: 'number' },
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.quantity', label: '数量（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '单价（第1项）', type: 'number' },
          { key: 'items.0.amount', label: '金额（第1项）', type: 'number' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  sales_order: {
    type: 'sales_order',
    name: '销售订单',
    fields: [
      { key: 'code', label: '订单号', type: 'string' },
      { key: 'kingdee_bill_no', label: '金蝶单号', type: 'string' },
      { key: 'order_name', label: '订单名称', type: 'string' },
      { key: 'customer_name', label: '客户名称', type: 'string' },
      { key: 'customer_contact', label: '客户联系人', type: 'string' },
      { key: 'customer_phone', label: '客户电话', type: 'string' },
      ...CUSTOMER_INVOICE_PRINT_FIELDS,
      { key: 'order_date', label: '订单日期', type: 'date' },
      { key: 'delivery_date', label: '交货日期', type: 'date' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'total_amount_uppercase', label: '总金额大写', type: 'string' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.chinese_short_name', label: '中文简称（第1项）', type: 'string' },
          { key: 'items.0.model_number', label: '型号（第1项）', type: 'string' },
          { key: 'items.0.image_url', label: '图片（第1项）', type: 'string' },
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.partner_material_code', label: '客户料号（第1项）', type: 'string' },
          { key: 'items.0.partner_material_name', label: '客户品名（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.order_quantity', label: '订单数量（第1项）', type: 'number' },
          { key: 'items.0.quote_quantity', label: '数量（第1项）', type: 'number' },
          { key: 'items.0.delivered_quantity', label: '已交货数量（第1项）', type: 'number' },
          { key: 'items.0.remaining_quantity', label: '剩余数量（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '单价（第1项）', type: 'number' },
          { key: 'items.0.tax_rate', label: '税率（第1项）', type: 'number' },
          { key: 'items.0.total_amount', label: '价税合计（第1项）', type: 'number' },
          { key: 'items.0.delivery_date', label: '行交货日（第1项）', type: 'date' },
          { key: 'items.0.delivery_status', label: '交货状态（第1项）', type: 'string' },
          { key: 'items.0.work_order_code', label: '工单编号（第1项）', type: 'string' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  sales_contract: {
    type: 'sales_contract',
    name: '销售合同',
    fields: [
      { key: 'code', label: '合同编号', type: 'string' },
      { key: 'contract_code', label: '合同编号', type: 'string' },
      { key: 'contract_type', label: '合同类型', type: 'string' },
      { key: 'version_no', label: '版本号', type: 'number' },
      { key: 'review_status', label: '审核状态', type: 'string' },
      { key: 'currency_code', label: '币别', type: 'string' },
      { key: 'customer_name', label: '客户名称', type: 'string' },
      { key: 'customer_contact', label: '客户联系人', type: 'string' },
      { key: 'customer_phone', label: '客户电话', type: 'string' },
      ...CUSTOMER_INVOICE_PRINT_FIELDS,
      { key: 'contract_date', label: '合同日期', type: 'date' },
      { key: 'valid_from', label: '有效期起', type: 'date' },
      { key: 'valid_to', label: '有效期止', type: 'date' },
      { key: 'total_quantity', label: '总数量', type: 'number' },
      { key: 'total_amount', label: '总金额', type: 'number' },
      { key: 'total_amount_uppercase', label: '总金额大写', type: 'string' },
      { key: 'released_quantity', label: '已释放数量', type: 'number' },
      { key: 'released_amount', label: '已释放金额', type: 'number' },
      { key: 'released_amount_uppercase', label: '已释放金额大写', type: 'string' },
      { key: 'remaining_quantity', label: '剩余数量', type: 'number' },
      { key: 'remaining_amount', label: '剩余金额', type: 'number' },
      { key: 'remaining_amount_uppercase', label: '剩余金额大写', type: 'string' },
      { key: 'salesman_name', label: '销售员', type: 'string' },
      { key: 'shipping_address', label: '收货地址', type: 'string' },
      { key: 'shipping_method', label: '发货方式', type: 'string' },
      { key: 'payment_terms', label: '付款条件', type: 'string' },
      { key: 'quotation_code', label: '报价单号', type: 'string' },
      { key: 'contract_terms', label: '合同条款', type: 'string' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      {
        key: 'items',
        label: '明细列表',
        type: 'array',
        children: [
          { key: 'items.0.chinese_short_name', label: '中文简称（第1项）', type: 'string' },
          { key: 'items.0.model_number', label: '型号（第1项）', type: 'string' },
          { key: 'items.0.image_url', label: '图片（第1项）', type: 'string' },
          { key: 'items.0.material_code', label: '物料编号（第1项）', type: 'string' },
          { key: 'items.0.material_name', label: '物料名称（第1项）', type: 'string' },
          { key: 'items.0.partner_material_code', label: '客户料号（第1项）', type: 'string' },
          { key: 'items.0.partner_material_name', label: '客户品名（第1项）', type: 'string' },
          { key: 'items.0.material_spec', label: '规格（第1项）', type: 'string' },
          { key: 'items.0.material_unit', label: '单位（第1项）', type: 'string' },
          { key: 'items.0.contract_quantity', label: '合同数量（第1项）', type: 'number' },
          { key: 'items.0.quote_quantity', label: '数量（第1项）', type: 'number' },
          { key: 'items.0.released_quantity', label: '已释放数量（第1项）', type: 'number' },
          { key: 'items.0.tax_rate', label: '税率（第1项）', type: 'number' },
          { key: 'items.0.unit_price', label: '单价（第1项）', type: 'number' },
          { key: 'items.0.total_amount', label: '金额（第1项）', type: 'number' },
          { key: 'items.0.delivery_date', label: '行交货日（第1项）', type: 'date' },
          { key: 'items.0.notes', label: '行备注（第1项）', type: 'string' },
        ],
      },
    ],
  },
  product_quality_certificate: {
    type: 'product_quality_certificate',
    name: '产品合格证',
    fields: [
      { key: 'code', label: '检验单号', type: 'string' },
      { key: 'inspection_code', label: '检验单号', type: 'string' },
      { key: 'release_certificate', label: '证书编号', type: 'string' },
      { key: 'material_code', label: '产品编号', type: 'string' },
      { key: 'material_name', label: '产品名称', type: 'string' },
      { key: 'material_spec', label: '规格型号', type: 'string' },
      { key: 'batch_number', label: '生产批次', type: 'string' },
      { key: 'inspection_quantity', label: '检验数量', type: 'number' },
      { key: 'qualified_quantity', label: '合格数量', type: 'number' },
      { key: 'quality_status', label: '质量状态', type: 'string' },
      { key: 'inspection_result', label: '检验结果', type: 'string' },
      { key: 'inspector_name', label: '检验员', type: 'string' },
      { key: 'inspection_time', label: '检验时间', type: 'date' },
      { key: 'work_order_code', label: '工单编号', type: 'string' },
      { key: 'sales_order_code', label: '销售订单', type: 'string' },
      { key: 'customer_name', label: '客户名称', type: 'string' },
      { key: 'inspection_standard', label: '检验标准', type: 'string' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'print_time', label: '打印时间', type: 'date' },
    ],
  },
  eight_d_report: {
    type: 'eight_d_report',
    name: '8D 质量报告',
    fields: [
      { key: 'report_code', label: '报告编码', type: 'string' },
      { key: 'title', label: '标题', type: 'string' },
      { key: 'status', label: '当前阶段', type: 'string' },
      { key: 'severity', label: '严重度', type: 'string' },
      { key: 'owner_name', label: '负责人', type: 'string' },
      { key: 'due_date', label: '计划完成', type: 'date' },
      { key: 'verification_result', label: '验证结果', type: 'string' },
      { key: 'd0_prepare', label: 'D0 准备响应', type: 'string' },
      { key: 'd1_team', label: 'D1 组建团队', type: 'string' },
      { key: 'd2_problem', label: 'D2 问题描述', type: 'string' },
      { key: 'd3_containment', label: 'D3 临时遏制', type: 'string' },
      { key: 'd4_root_cause', label: 'D4 根因分析', type: 'string' },
      { key: 'd5_corrective_action', label: 'D5 纠正措施', type: 'string' },
      { key: 'd6_implement_result', label: 'D6 实施验证', type: 'string' },
      { key: 'd7_prevent_recurrence', label: 'D7 防再发', type: 'string' },
      { key: 'd8_team_congratulation', label: 'D8 团队总结', type: 'string' },
      { key: 'remarks', label: '备注', type: 'string' },
      { key: 'created_by_name', label: '创建人', type: 'string' },
      { key: 'created_at', label: '创建时间', type: 'date' },
      { key: 'closed_at', label: '关闭时间', type: 'date' },
      { key: 'print_time', label: '打印时间', type: 'date' },
    ],
  },
  finance_payment: {
    type: 'finance_payment',
    name: '付款单',
    fields: [
      { key: 'code', label: '付款单号', type: 'string' },
      { key: 'payment_code', label: '付款单号（别名）', type: 'string' },
      DOCUMENT_QRCODE_FIELD,
      { key: 'supplier_name', label: '供应商', type: 'string' },
      { key: 'payment_date', label: '付款日期', type: 'date' },
      { key: 'total_amount', label: '付款金额', type: 'number' },
      { key: 'settled_amount', label: '已核销', type: 'number' },
      { key: 'unsettled_amount', label: '待核销', type: 'number' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'payment_method', label: '付款方式', type: 'string' },
      { key: 'settlement_type', label: '结算类型', type: 'string' },
      { key: 'bank_account_label', label: '出账账户', type: 'string' },
      { key: 'bank_account', label: '出款备注', type: 'string' },
      { key: 'source_documents_text', label: '来源单据', type: 'string' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      {
        key: 'items',
        label: '来源明细',
        type: 'array',
        children: [
          { key: 'items.0.source_type_label', label: '来源类型（第1项）', type: 'string' },
          { key: 'items.0.code', label: '来源单号（第1项）', type: 'string' },
        ],
      },
    ],
  },
  fund_transfer: {
    type: 'fund_transfer',
    name: '资金调拨单',
    fields: [
      { key: 'code', label: '调拨单号', type: 'string' },
      { key: 'transfer_code', label: '调拨单号（别名）', type: 'string' },
      { key: 'transfer_date', label: '调拨日期', type: 'date' },
      { key: 'transfer_type_label', label: '调拨类型', type: 'string' },
      { key: 'payment_method', label: '付款方式', type: 'string' },
      { key: 'amount', label: '调拨金额', type: 'number' },
      { key: 'currency', label: '币种', type: 'string' },
      { key: 'from_account_label', label: '调出账户', type: 'string' },
      { key: 'to_account_label', label: '调入账户', type: 'string' },
      { key: 'external_account_name', label: '外部户名', type: 'string' },
      { key: 'external_bank_name', label: '外部开户行', type: 'string' },
      { key: 'external_account_number', label: '外部账号', type: 'string' },
      { key: 'status', label: '状态', type: 'string' },
      { key: 'review_status', label: '审核状态', type: 'string' },
      { key: 'created_by_name', label: '制单人', type: 'string' },
      { key: 'reviewer_name', label: '审核人', type: 'string' },
      { key: 'notes', label: '备注', type: 'string' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      { key: 'site_name', label: '站点名', type: 'string' },
    ],
  },
  equipment_card: {
    type: 'equipment_card',
    name: '设备卡',
    fields: [
      { key: 'card_title', label: '卡片标题', type: 'string' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      { key: 'item.code', label: '编号', type: 'string' },
      { key: 'item.name', label: '名称', type: 'string' },
      { key: 'item.model', label: '型号', type: 'string' },
      { key: 'item.type', label: '类型', type: 'string' },
      { key: 'item.affiliation', label: '所属', type: 'string' },
      { key: 'item.purchase_date', label: '购买', type: 'date' },
      { key: 'item.installation_date', label: '启用', type: 'date' },
      { key: 'item.qrcode_image', label: '二维码图片', type: 'image' },
      {
        key: 'items',
        label: '设备卡列表（批量）',
        type: 'array',
        children: [
          { key: 'items.0.code', label: '编号', type: 'string' },
          { key: 'items.0.name', label: '名称', type: 'string' },
          { key: 'items.0.model', label: '型号', type: 'string' },
          { key: 'items.0.type', label: '类型', type: 'string' },
          { key: 'items.0.affiliation', label: '所属', type: 'string' },
          { key: 'items.0.purchase_date', label: '购买', type: 'date' },
          { key: 'items.0.installation_date', label: '启用', type: 'date' },
          { key: 'items.0.qrcode_image', label: '二维码', type: 'image' },
        ],
      },
    ],
  },
  mold_card: {
    type: 'mold_card',
    name: '模具卡',
    fields: [
      { key: 'card_title', label: '卡片标题', type: 'string' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      { key: 'item.code', label: '编号', type: 'string' },
      { key: 'item.name', label: '名称', type: 'string' },
      { key: 'item.model', label: '型号', type: 'string' },
      { key: 'item.type', label: '类型', type: 'string' },
      { key: 'item.affiliation', label: '位置', type: 'string' },
      { key: 'item.purchase_date', label: '购买', type: 'date' },
      { key: 'item.installation_date', label: '启用', type: 'date' },
      { key: 'item.qrcode_image', label: '二维码图片', type: 'image' },
      {
        key: 'items',
        label: '模具卡列表（批量）',
        type: 'array',
        children: [
          { key: 'items.0.code', label: '编号', type: 'string' },
          { key: 'items.0.name', label: '名称', type: 'string' },
          { key: 'items.0.model', label: '型号', type: 'string' },
          { key: 'items.0.type', label: '类型', type: 'string' },
          { key: 'items.0.affiliation', label: '位置', type: 'string' },
          { key: 'items.0.purchase_date', label: '购买', type: 'date' },
          { key: 'items.0.installation_date', label: '启用', type: 'date' },
          { key: 'items.0.qrcode_image', label: '二维码', type: 'image' },
        ],
      },
    ],
  },
  equipment_spot_check: {
    type: 'equipment_spot_check',
    name: '设备点检单',
    fields: [
      { key: 'report_title', label: '报告标题', type: 'string' },
      { key: 'sheet_no', label: '点检单号', type: 'string' },
      { key: 'recorded_at', label: '点检时间', type: 'date' },
      { key: 'equipment_asset_code', label: '设备代号', type: 'string' },
      { key: 'equipment_name', label: '设备名称', type: 'string' },
      { key: 'inspection_param_set_label', label: '点检方案', type: 'string' },
      { key: 'abnormal_description', label: '异常说明', type: 'string' },
      { key: 'applied_operational_status_label', label: '调整后运行状态', type: 'string' },
      { key: 'line_count', label: '点检项数', type: 'number' },
      { key: 'abnormal_count', label: '异常项数', type: 'number' },
      {
        key: 'line_items',
        label: '点检明细',
        type: 'array',
        children: [
          { key: 'line_items.0.param_code', label: '点检编号', type: 'string' },
          { key: 'line_items.0.param_name', label: '点检项', type: 'string' },
          { key: 'line_items.0.measured_value', label: '实测值', type: 'string' },
          { key: 'line_items.0.result_label', label: '结果', type: 'string' },
          { key: 'line_items.0.remark', label: '备注', type: 'string' },
        ],
      },
      { key: 'created_at', label: '制单时间', type: 'date' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      { key: 'print_user', label: '打印人', type: 'string' },
      { key: 'company_name', label: '公司名称', type: 'string' },
    ],
  },
  equipment_upkeep_sheet: {
    type: 'equipment_upkeep_sheet',
    name: '设备维保单',
    fields: [
      { key: 'report_title', label: '报告标题', type: 'string' },
      { key: 'sheet_no', label: '维保单号', type: 'string' },
      { key: 'service_type', label: '业务类型', type: 'string' },
      { key: 'equipment_asset_code', label: '设备代号', type: 'string' },
      { key: 'equipment_name', label: '设备名称', type: 'string' },
      { key: 'applicant_name', label: '申请人', type: 'string' },
      { key: 'department_name', label: '申请部门', type: 'string' },
      { key: 'upkeep_param_set_label', label: '维保方案', type: 'string' },
      { key: 'description', label: '维保前情况', type: 'string' },
      { key: 'created_at', label: '制单时间', type: 'date' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      { key: 'print_user', label: '打印人', type: 'string' },
      { key: 'company_name', label: '公司名称', type: 'string' },
    ],
  },
  equipment_route_patrol: {
    type: 'equipment_route_patrol',
    name: '设备巡检单',
    fields: [
      { key: 'report_title', label: '报告标题', type: 'string' },
      { key: 'sheet_no', label: '巡检单号', type: 'string' },
      { key: 'recorded_at', label: '巡检时间', type: 'date' },
      { key: 'patrol_route_code', label: '路线编码', type: 'string' },
      { key: 'patrol_route_name', label: '路线名称', type: 'string' },
      { key: 'patrol_route_workshop_name', label: '所属车间', type: 'string' },
      { key: 'report_enabled_label', label: '启用汇报', type: 'string' },
      { key: 'line_count', label: '点检点数', type: 'number' },
      { key: 'abnormal_count', label: '异常点数', type: 'number' },
      {
        key: 'line_items',
        label: '巡检明细',
        type: 'array',
        children: [
          { key: 'line_items.0.asset_code', label: '设备代号', type: 'string' },
          { key: 'line_items.0.equipment_name', label: '设备名称', type: 'string' },
          { key: 'line_items.0.line_status_label', label: '结果', type: 'string' },
          { key: 'line_items.0.abnormal_description', label: '异常说明', type: 'string' },
        ],
      },
      { key: 'created_at', label: '制单时间', type: 'date' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      { key: 'print_user', label: '打印人', type: 'string' },
      { key: 'company_name', label: '公司名称', type: 'string' },
    ],
  },
  equipment_upkeep_complete: {
    type: 'equipment_upkeep_complete',
    name: '设备维保完成单',
    fields: [
      { key: 'report_title', label: '报告标题', type: 'string' },
      { key: 'sheet_no', label: '完成单号', type: 'string' },
      { key: 'service_type', label: '业务类型', type: 'string' },
      { key: 'source_order_no', label: '来源维保单号', type: 'string' },
      { key: 'equipment_asset_code', label: '设备代号', type: 'string' },
      { key: 'equipment_name', label: '设备名称', type: 'string' },
      { key: 'applicant_name', label: '申请人', type: 'string' },
      { key: 'department_name', label: '申请部门', type: 'string' },
      { key: 'source_description', label: '维保前说明', type: 'string' },
      { key: 'completion_content', label: '保养完成说明', type: 'string' },
      { key: 'repair_content', label: '维修内容', type: 'string' },
      { key: 'repair_result', label: '维修结果', type: 'string' },
      { key: 'created_at', label: '制单时间', type: 'date' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      { key: 'print_user', label: '打印人', type: 'string' },
      { key: 'company_name', label: '公司名称', type: 'string' },
    ],
  },
  mold_maintenance_complete: {
    type: 'mold_maintenance_complete',
    name: '模具维保完成单',
    fields: [
      { key: 'report_title', label: '报告标题', type: 'string' },
      { key: 'sheet_no', label: '完成单号', type: 'string' },
      { key: 'service_type', label: '业务类型', type: 'string' },
      { key: 'source_order_no', label: '来源维保单号', type: 'string' },
      { key: 'applicant_name', label: '申请人', type: 'string' },
      { key: 'department_name', label: '申请部门', type: 'string' },
      {
        key: 'line_items',
        label: '模具明细',
        type: 'array',
        children: [
          { key: 'line_items.0.mold_code', label: '模具代号', type: 'string' },
          { key: 'line_items.0.mold_name', label: '模具名称', type: 'string' },
          { key: 'line_items.0.repair_content', label: '维修内容', type: 'string' },
          { key: 'line_items.0.repair_cost', label: '维修金额', type: 'string' },
          { key: 'line_items.0.upkeep_summary', label: '保养摘要', type: 'string' },
        ],
      },
      { key: 'created_at', label: '制单时间', type: 'date' },
      { key: 'print_time', label: '打印时间', type: 'date' },
    ],
  },
  mold_outsource_maintenance_complete: {
    type: 'mold_outsource_maintenance_complete',
    name: '模具外协维保完成单',
    fields: [
      { key: 'report_title', label: '报告标题', type: 'string' },
      { key: 'sheet_no', label: '完成单号', type: 'string' },
      { key: 'outsourced_unit_name', label: '外协单位', type: 'string' },
      { key: 'sheet_status', label: '审核状态', type: 'string' },
      { key: 'source_order_no', label: '来源外协维保单号', type: 'string' },
      {
        key: 'line_items',
        label: '模具明细',
        type: 'array',
        children: [
          { key: 'line_items.0.mold_code', label: '模具代号', type: 'string' },
          { key: 'line_items.0.mold_name', label: '模具名称', type: 'string' },
          { key: 'line_items.0.repair_reason', label: '维修原因', type: 'string' },
          { key: 'line_items.0.repair_content', label: '维修内容', type: 'string' },
          { key: 'line_items.0.repair_result', label: '维修结果', type: 'string' },
          { key: 'line_items.0.repair_cost', label: '维修金额', type: 'string' },
        ],
      },
      { key: 'repair_cost_total', label: '维修费用合计', type: 'string' },
      { key: 'applicant_name', label: '申请人', type: 'string' },
      { key: 'department_name', label: '申请部门', type: 'string' },
      { key: 'created_at', label: '制单时间', type: 'date' },
      { key: 'print_time', label: '打印时间', type: 'date' },
    ],
  },
  common: {
    type: 'common',
    name: '通用',
    fields: [
      { key: 'company_name', label: '公司名称', type: 'string' },
      { key: 'company_logo', label: '公司 LOGO', type: 'string' },
      { key: 'logo', label: 'LOGO', type: 'string' },
      { key: 'company_seal', label: '公司印章', type: 'string' },
      { key: 'print_user', label: '打印人', type: 'string' },
      { key: 'print_time', label: '打印时间', type: 'date' },
      { key: 'tenant_name', label: '组织名称', type: 'string' },
    ],
  },
};

export const getSchemaByType = (type: string): TemplateSchema | undefined => {
  return PRINT_TEMPLATE_SCHEMAS[type];
};

export const DOCUMENT_TYPE_OPTIONS = Object.entries(PRINT_TEMPLATE_SCHEMAS).map(([value, schema]) => ({
  label: schema.name,
  value,
}));

export const DOCUMENT_TYPE_TO_CODE: Record<string, string> = {
  work_order: 'WORK_ORDER_PRINT',
  outsource_order: 'OUTSOURCE_ORDER_PRINT',
  outsource_work_order: 'OUTSOURCE_WORK_ORDER_PRINT',
  material: 'MATERIAL_PRINT',
  production_picking: 'PRODUCTION_PICKING_PRINT',
  production_return: 'PRODUCTION_RETURN_PRINT',
  other_inbound: 'OTHER_INBOUND_PRINT',
  other_outbound: 'OTHER_OUTBOUND_PRINT',
  material_borrow: 'MATERIAL_BORROW_PRINT',
  material_return: 'MATERIAL_RETURN_PRINT',
  finished_goods_receipt: 'FINISHED_GOODS_RECEIPT_PRINT',
  semi_finished_goods_receipt: 'SEMI_FINISHED_GOODS_RECEIPT_PRINT',
  sales_delivery: 'SALES_DELIVERY_PRINT',
  purchase_order: 'PURCHASE_ORDER_PRINT',
  purchase_requisition: 'PURCHASE_REQUISITION_PRINT',
  payment_application: 'PAYMENT_APPLICATION_PRINT',
  finance_payment: 'FINANCE_PAYMENT_PRINT',
  fund_transfer: 'FUND_TRANSFER_PRINT',
  other_expense: 'OTHER_EXPENSE_PRINT',
  purchase_receipt: 'PURCHASE_RECEIPT_PRINT',
  sales_forecast: 'SALES_FORECAST_PRINT',
  sales_order: 'SALES_ORDER_PRINT',
  quotation: 'QUOTATION_PRINT',
  sales_review: 'SALES_REVIEW_PRINT',
  sales_contract: 'SALES_CONTRACT_PRINT',
  delivery_notice: 'DELIVERY_NOTICE_PRINT',
  product_quality_certificate: 'PRODUCT_QUALITY_CERTIFICATE_PRINT',
  eight_d_report: 'EIGHT_D_REPORT_PRINT',
  equipment_card: 'EQUIPMENT_CARD_PRINT',
  mold_card: 'MOLD_CARD_PRINT',
  equipment_spot_check: 'HAOLIGO_EQUIPMENT_SPOT_CHECK_PRINT',
  equipment_upkeep_sheet: 'HAOLIGO_EQ_UPKEEP_SHEET_PRINT',
  equipment_route_patrol: 'HAOLIGO_EQ_ROUTE_PATROL_PRINT',
  equipment_upkeep_complete: 'HAOLIGO_EQUIPMENT_UPKEEP_COMPLETE_PRINT',
  mold_maintenance_complete: 'HAOLIGO_MOLD_MAINTENANCE_COMPLETE_PRINT',
  mold_outsource_maintenance_complete: 'HAOLIGO_MOLD_OS_COMPLETE_PRINT',
  finance_material_acceptance: 'HAOLIGO_FINANCE_MATERIAL_ACCEPTANCE_PRINT',
};

export interface TemplateVariableItem {
  key: string;
  label: string;
  /** 侧栏展示为「整块明细表」，点击插入结构化表格（绑定 items / operations 数组） */
  kind?: 'detailTable';
}

const getSampleValueByType = (type: string, key: string, label?: string): unknown => {
  const l = label || '';
  const k = key.toLowerCase();
  if (k.includes('qrcode')) return 'SAMPLE-QR-001';
  if (k.includes('barcode')) return '1234567890';
  if (k.includes('image_url') || (k.includes('image') && k.includes('url'))) {
    return 'https://placehold.co/120x80/f0f2f5/a8b1bd?text=IMG';
  }
  if (type === 'image') return 'https://placehold.co/400x400/f0f2f5/a8b1bd?text=Image';
  if (type === 'signature') return 'https://placehold.co/200x100/f0f2f5/a8b1bd?text=Signature';
  if (l.includes('日期') || l.includes('时间') || k.includes('date') || k.includes('time')) {
    return formatDateTime(new Date(), 'YYYY-MM-DD HH:mm');
  }
  if (l.includes('数量') || l.includes('额') || k.includes('quantity') || k.includes('amount') || k.includes('price')) {
    return '1,280.00';
  }
  if (l.includes('编号') || l.includes('代码') || k.includes('码') || k.includes('code') || k.includes('no')) {
    return 'SN-20240218-0001';
  }
  if (l.includes('简称') || k.includes('chinese_short_name') || k.includes('short_name')) {
    return 'M6-壳体';
  }
  if (l.includes('型号') || k.includes('model_number')) {
    return 'WL-2024-A';
  }
  if (l.includes('名称') || l.includes('规格') || k.includes('name')) {
    return `测试${l || '数据'}`;
  }
  if (l.includes('人') || l.includes('员') || k.includes('user') || k.includes('creator')) {
    return '管理员';
  }
  if (l.includes('状态') || k.includes('status')) {
    return '进行中';
  }
  if (l.includes('备注') || k.includes('remark')) {
    return '无';
  }
  switch (type) {
    case 'number': return 888;
    case 'boolean': return true;
    default: return `{${label || key}}`;
  }
};

export const getSamplePreviewVariables = (type: string): Record<string, unknown> => {
  const schema = getSchemaByType(type);
  const result: Record<string, unknown> = {};
  result['print_user'] = '系统管理员';
  result['print_time'] = formatDateTime(new Date(), 'YYYY-MM-DD HH:mm:ss');
  result['dateTime'] = formatDateTime(new Date(), 'YYYY-MM-DD HH:mm:ss');
  result['date'] = formatDateTime(new Date(), 'YYYY-MM-DD');
  result['company_name'] = 'RiverEdge 智能制造演示环境';
  result['document_type_label'] = type;
  if (!schema) return result;
  const commonFields = PRINT_TEMPLATE_SCHEMAS.common.fields;
  const allFields = [...schema.fields, ...commonFields];
  for (const field of allFields) {
    if (field.type === 'array' && field.children?.length) {
      const arrKey = field.key;
      const sampleItems: Record<string, unknown>[] = [];
      for (let i = 0; i < 3; i++) {
        const item: Record<string, unknown> = {};
        for (const child of field.children) {
          const prop = child.key.split('.').pop() || '';
          item[prop] = getSampleValueByType(child.type, prop, child.label);
        }
        sampleItems.push(item);
      }
      result[arrKey] = sampleItems;
      if (arrKey === 'line_items') {
        result.items = sampleItems;
      }
    } else {
      result[field.key] = getSampleValueByType(field.type, field.key, field.label);
    }
  }
  return result;
};

export interface ArrayTableTemplateConfig {
  arrayKey: string;
  label: string;
  maxRows?: number;
  columns: { key: string; label: string }[];
}

const ARRAY_TABLE_TEMPLATES: Record<string, ArrayTableTemplateConfig[]> = {
  work_order: [
    {
      arrayKey: 'operations',
      label: '工序列表',
      maxRows: 10,
      columns: [
        { key: 'sequence', label: '序号' },
        { key: 'operation_code', label: '工序编号' },
        { key: 'operation_name', label: '工序名称' },
        { key: 'status', label: '工序状态' },
        { key: 'workshop_name', label: '车间' },
        { key: 'work_center_name', label: '工作中心' },
        { key: 'completed_quantity', label: '完成数量' },
        { key: 'qualified_quantity', label: '合格数量' },
        { key: 'unqualified_quantity', label: '不合格数量' },
        { key: 'planned_start_date', label: '计划开始' },
        { key: 'planned_end_date', label: '计划结束' },
        { key: 'remarks', label: '备注' },
      ],
    },
  ],
  sales_review: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 12,
      columns: [
        { key: 'line_no', label: '行号' },
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'quantity', label: '数量' },
        { key: 'unit_price', label: '单价' },
        { key: 'amount', label: '金额' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  quotation: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 12,
      columns: [
        { key: 'chinese_short_name', label: '中文简称' },
        { key: 'model_number', label: '型号' },
        { key: 'image_url', label: '图片' },
        { key: 'material_unit', label: '单位' },
        { key: 'quote_quantity', label: '数量' },
        { key: 'unit_price', label: '单价（含税）' },
        { key: 'total_amount', label: '总价（含税）' },
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'partner_material_code', label: '客户料号' },
        { key: 'partner_material_name', label: '客户品名' },
        { key: 'material_spec', label: '规格' },
        { key: 'delivery_date', label: '行交货日' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  other_inbound: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 12,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_unit', label: '单位' },
        { key: 'inbound_quantity', label: '数量' },
        { key: 'unit_price', label: '单价' },
        { key: 'total_amount', label: '金额' },
        { key: 'batch_number', label: '批次号' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  other_outbound: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 12,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_unit', label: '单位' },
        { key: 'outbound_quantity', label: '数量' },
        { key: 'unit_price', label: '单价' },
        { key: 'total_amount', label: '金额' },
        { key: 'batch_number', label: '批次号' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  material_borrow: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 12,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'borrow_quantity', label: '借出数量' },
        { key: 'returned_quantity', label: '已归还' },
        { key: 'warehouse_name', label: '仓库' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  material_return: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 12,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'return_quantity', label: '归还数量' },
        { key: 'warehouse_name', label: '仓库' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  delivery_notice: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 12,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'notice_quantity', label: '通知数量' },
        { key: 'unit_price', label: '单价' },
        { key: 'total_amount', label: '金额' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  production_picking: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'required_quantity', label: '需求数量' },
        { key: 'picked_quantity', label: '已领数量' },
        { key: 'remaining_quantity', label: '剩余数量' },
        { key: 'warehouse_name', label: '仓库' },
        { key: 'location_code', label: '库位' },
        { key: 'batch_number', label: '批次号' },
        { key: 'status', label: '状态' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  production_return: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'return_quantity', label: '退料数量' },
        { key: 'warehouse_name', label: '仓库' },
        { key: 'location_code', label: '库位' },
        { key: 'batch_number', label: '批次号' },
        { key: 'status', label: '状态' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  finished_goods_receipt: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'receipt_quantity', label: '入库数量' },
        { key: 'qualified_quantity', label: '合格数量' },
        { key: 'unqualified_quantity', label: '不合格数量' },
        { key: 'location_code', label: '库位' },
        { key: 'batch_number', label: '批次号' },
        { key: 'quality_status', label: '质量状态' },
        { key: 'status', label: '状态' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  semi_finished_goods_receipt: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'receipt_quantity', label: '入库数量' },
        { key: 'qualified_quantity', label: '合格数量' },
        { key: 'unqualified_quantity', label: '不合格数量' },
        { key: 'location_code', label: '库位' },
        { key: 'batch_number', label: '批次号' },
        { key: 'quality_status', label: '质量状态' },
        { key: 'status', label: '状态' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  sales_delivery: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'customer_order_no', label: '客户订单号' },
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_model', label: '材质/型号' },
        { key: 'partner_material_code', label: '客户料号' },
        { key: 'material_unit', label: '单位' },
        { key: 'delivery_quantity', label: '出库数量' },
        { key: 'unit_price', label: '单价' },
        { key: 'total_amount', label: '金额' },
        { key: 'location_code', label: '库位' },
        { key: 'batch_number', label: '批次号' },
        { key: 'status', label: '状态' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  purchase_order: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'ordered_quantity', label: '数量' },
        { key: 'tax_exclusive_amount', label: '不含税金额' },
        { key: 'tax_inclusive_unit_price', label: '含税单价' },
        { key: 'tax_inclusive_amount', label: '含税金额' },
        { key: 'unit_price', label: '未税单价' },
        { key: 'total_amount', label: '未税金额' },
        { key: 'received_quantity', label: '已到货' },
        { key: 'outstanding_quantity', label: '未到货' },
        { key: 'required_date', label: '要求到货日' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  purchase_requisition: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'line_no', label: '行号' },
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'quantity', label: '申请数量' },
        { key: 'suggested_unit_price', label: '建议单价' },
        { key: 'required_date', label: '行到货日' },
        { key: 'supplier_name', label: '建议供应商' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  other_expense: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'line_no', label: '行号' },
        { key: 'category_name', label: '费用类别' },
        { key: 'description', label: '摘要' },
        { key: 'amount', label: '金额' },
        { key: 'payee_name', label: '领款人' },
      ],
    },
  ],
  payment_application: [
    {
      arrayKey: 'items',
      label: '申请明细',
      maxRows: 15,
      columns: [
        { key: 'line_no', label: '行号' },
        { key: 'source_type', label: '来源类型' },
        { key: 'source_code', label: '来源单号' },
        { key: 'payable_code', label: '应付单号' },
        { key: 'line_kind', label: '行类型' },
        { key: 'request_amount', label: '申请金额' },
        { key: 'paid_amount', label: '已付金额' },
        { key: 'notes', label: '备注' },
      ],
    },
    {
      arrayKey: 'purchase_order_items',
      label: '采购订单明细',
      maxRows: 30,
      columns: [
        { key: 'purchase_order_code', label: '采购订单号' },
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'unit', label: '单位' },
        { key: 'quantity', label: '数量' },
        { key: 'unit_price', label: '单价' },
        { key: 'total_price', label: '金额' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  purchase_receipt: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'receipt_quantity', label: '入库数量' },
        { key: 'unit_price', label: '单价' },
        { key: 'total_amount', label: '金额' },
        { key: 'qualified_quantity', label: '合格数量' },
        { key: 'unqualified_quantity', label: '不合格数量' },
        { key: 'warehouse_name', label: '行仓库' },
        { key: 'location_code', label: '库位编码' },
        { key: 'location_name', label: '库位' },
        { key: 'batch_number', label: '批次号' },
        { key: 'quality_status', label: '质量状态' },
        { key: 'status', label: '状态' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  sales_order: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'chinese_short_name', label: '中文简称' },
        { key: 'model_number', label: '型号' },
        { key: 'image_url', label: '图片' },
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'partner_material_code', label: '客户料号' },
        { key: 'partner_material_name', label: '客户品名' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'order_quantity', label: '订单数量' },
        { key: 'quote_quantity', label: '数量' },
        { key: 'delivered_quantity', label: '已交货' },
        { key: 'remaining_quantity', label: '剩余数量' },
        { key: 'unit_price', label: '单价' },
        { key: 'tax_rate', label: '税率' },
        { key: 'total_amount', label: '价税合计' },
        { key: 'delivery_date', label: '行交货日' },
        { key: 'delivery_status', label: '交货状态' },
        { key: 'work_order_code', label: '工单' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
  sales_contract: [
    {
      arrayKey: 'items',
      label: '明细列表',
      maxRows: 15,
      columns: [
        { key: 'image_url', label: '图片' },
        { key: 'chinese_short_name', label: '中文简称' },
        { key: 'model_number', label: '型号' },
        { key: 'material_code', label: '物料编号' },
        { key: 'material_name', label: '物料名称' },
        { key: 'partner_material_code', label: '客户料号' },
        { key: 'partner_material_name', label: '客户品名' },
        { key: 'material_spec', label: '规格' },
        { key: 'material_unit', label: '单位' },
        { key: 'contract_quantity', label: '合同数量' },
        { key: 'released_quantity', label: '已释放数量' },
        { key: 'unit_price', label: '单价' },
        { key: 'tax_rate', label: '税率' },
        { key: 'total_amount', label: '金额' },
        { key: 'delivery_date', label: '行交货日' },
        { key: 'notes', label: '备注' },
      ],
    },
  ],
};

export const getArrayTableTemplates = (type: string): ArrayTableTemplateConfig[] => {
  return ARRAY_TABLE_TEMPLATES[type] || [];
};

export const getArrayTableInsertText = (config: ArrayTableTemplateConfig): string => {
  const sep = ' | ';
  const header = config.columns.map((c) => c.label).join(sep);
  const lines: string[] = [header];
  const n = config.maxRows ?? 5;
  for (let i = 0; i < n; i++) {
    const cells = config.columns.map((c) => {
      const fullKey = `${config.arrayKey}.${i}.${c.key}`;
      return `{{${fullKey}}}`;
    });
    lines.push(cells.join(sep));
  }
  return lines.join('\r\n') + '\r\n';
};

export const getTemplateVariableItems = (type: string): TemplateVariableItem[] => {
  const schema = getSchemaByType(type);
  if (!schema) return [];
  const items: TemplateVariableItem[] = [];
  const commonFields = PRINT_TEMPLATE_SCHEMAS.common.fields;
  const allFields = [...schema.fields, ...commonFields];
  for (const field of allFields) {
    if (field.type === 'array' && field.children?.length) {
      items.push({ key: field.key, label: field.label, kind: 'detailTable' });
    } else {
      items.push({ key: field.key, label: field.label });
    }
  }
  return items;
};

export const getKeyByLabel = (label: string): string | undefined => {
  for (const group of Object.values(PRINT_TEMPLATE_SCHEMAS)) {
    for (const field of group.fields) {
      if (field.label === label) return field.key;
      if (field.type === 'array' && field.children) {
        for (const child of field.children) {
          if (child.label === label) return child.key;
        }
      }
    }
  }
  return undefined;
};
