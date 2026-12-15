/**
 * 统一配置中心 - 配置树结构定义
 *
 * 将配置拆分为 4 个功能大类：参数设置、审核设置、流程设置、业务自动化。
 * 每个大类内部按 8 个系统模块（销售、计划等）组织，实现 1 对 1 菜单映射。
 */

export type ConfigSource = 'business_config' | 'site_setting' | 'system_parameter' | 'quality_stage_toggle';
export type ParamType =
  | 'boolean'
  | 'number'
  | 'string'
  | 'color'
  | 'select'
  | 'multiselect'
  | 'ordered_multiselect'
  | 'tags';

/** 下拉选项（label 使用 i18n key，由页面 t(labelKey) 渲染） */
export interface ParamSelectOption {
  value: string;
  labelKey: string;
}

export interface ParamMeta {
  /** 参数唯一标识（用于 form 字段） */
  key: string;
  /** 显示名称 i18n 键 */
  nameKey: string;
  /** 描述 i18n 键 */
  descriptionKey: string;
  /** 数据源 */
  source: ConfigSource;
  /** 在源中的路径 */
  sourcePath: string;
  /** 参数类型 */
  type: ParamType;
  /** 数字类型：最小值 */
  min?: number;
  /** 数字类型：最大值 */
  max?: number;
  /** type 为 select 时的选项 */
  selectOptions?: ParamSelectOption[];
  /**
   * 同组参数共用 groupKey，配置页渲染为一张卡片内的多行控件。
   * 组标题/描述取同组首个参数的 groupNameKey / groupDescriptionKey。
   */
  groupKey?: string;
  groupNameKey?: string;
  groupDescriptionKey?: string;
  /**
   * 二级分区：同 sectionKey 的参数前插入通栏分区标题；各参数仍为独立卡片（或 group 卡）。
   * 分区标题/描述取该分区首次出现参数的 sectionNameKey / sectionDescriptionKey。
   */
  sectionKey?: string;
  sectionNameKey?: string;
  sectionDescriptionKey?: string;
}

export interface ConfigCategory {
  id: string;
  /** 分类名称 i18n 键（对齐侧边栏菜单） */
  nameKey: string;
  /** 分类描述 i18n 键 */
  descriptionKey?: string;
  params: ParamMeta[];
}

/** 通用分类（每个 Tab 固定置顶） */
const COMMON_CATEGORY = {
  id: 'common',
  nameKey: 'pages.system.configCenter.category.common',
  descriptionKey: 'pages.system.configCenter.category.commonDesc',
};

/** 8 个标准系统模块的基础定义（按快制造菜单顺序） */
const BASE_MODULES = [
  { id: 'sales', nameKey: 'app.kuaizhizao.menu.sales-management' },
  { id: 'planning', nameKey: 'app.kuaizhizao.menu.plan-management' },
  { id: 'procurement', nameKey: 'app.kuaizhizao.menu.purchase-management' },
  { id: 'production', nameKey: 'app.kuaizhizao.menu.production-execution' },
  { id: 'quality', nameKey: 'app.kuaizhizao.menu.quality-management' },
  { id: 'equipment', nameKey: 'app.kuaizhizao.menu.equipment-management' },
  { id: 'warehouse', nameKey: 'app.kuaizhizao.menu.warehouse-management' },
  { id: 'finance', nameKey: 'app.kuaizhizao.menu.finance-management' },
];

/** 辅助函数：根据模块 ID 快速创建分类列表 */
function createCategories(moduleParams: Record<string, ParamMeta[]>): ConfigCategory[] {
  return [COMMON_CATEGORY, ...BASE_MODULES].map(m => ({
    ...m,
    params: moduleParams[m.id] || [],
  }));
}

const MASTER_DATA_PARAMETER_CATEGORY: ConfigCategory = {
  id: 'master_data',
  nameKey: 'path.master-data',
  descriptionKey: 'pages.system.configCenter.category.master_dataDesc',
  params: [
    {
      key: 'master_data.drawing_max_upload_size_mb',
      nameKey: 'pages.system.configCenter.param.master_data_drawing_max_upload_size_mb',
      descriptionKey: 'pages.system.configCenter.param.master_data_drawing_max_upload_size_mb_desc',
      source: 'business_config',
      sourcePath: 'parameters.master_data.drawing_max_upload_size_mb',
      type: 'number',
      min: 1,
      max: 200,
    },
    {
      key: 'master_data.allow_material_quick_create',
      nameKey: 'pages.system.configCenter.param.master_data_allow_material_quick_create',
      descriptionKey:
        'pages.system.configCenter.param.master_data_allow_material_quick_create_desc',
      source: 'business_config',
      sourcePath: 'parameters.master_data.allow_material_quick_create',
      type: 'boolean',
    },
    {
      key: 'master_data.material_code_search_mode',
      nameKey: 'pages.system.configCenter.param.master_data_material_code_search_mode',
      descriptionKey:
        'pages.system.configCenter.param.master_data_material_code_search_mode_desc',
      source: 'business_config',
      sourcePath: 'parameters.master_data.material_code_search_mode',
      type: 'select',
      selectOptions: [
        {
          value: 'fuzzy',
          labelKey:
            'pages.system.configCenter.param.master_data_material_code_search_mode_opt_fuzzy',
        },
        {
          value: 'prefix',
          labelKey:
            'pages.system.configCenter.param.master_data_material_code_search_mode_opt_prefix',
        },
      ],
    },
  ],
};

const KUAI_PLM_PARAMETER_CATEGORY: ConfigCategory = {
  id: 'kuaiplm',
  nameKey: 'pages.system.configCenter.category.kuaiplm',
  descriptionKey: 'pages.system.configCenter.category.kuaiplmDesc',
  params: [
    {
      key: 'kuaiplm.lab_request_delegate_dept_uuids',
      nameKey: 'pages.system.configCenter.param.kuaiplm_lab_request_delegate_dept_uuids',
      descriptionKey: 'pages.system.configCenter.param.kuaiplm_lab_request_delegate_dept_uuids_desc',
      source: 'business_config',
      sourcePath: 'parameters.kuaiplm.lab_request_delegate_dept_uuids',
      type: 'tags',
    },
    {
      key: 'kuaiplm.lab_request_test_dept_uuids',
      nameKey: 'pages.system.configCenter.param.kuaiplm_lab_request_test_dept_uuids',
      descriptionKey: 'pages.system.configCenter.param.kuaiplm_lab_request_test_dept_uuids_desc',
      source: 'business_config',
      sourcePath: 'parameters.kuaiplm.lab_request_test_dept_uuids',
      type: 'tags',
    },
  ],
};

/** 1. 参数设置（设置业务本身） */
export const PARAMETER_CATEGORIES: ConfigCategory[] = [
  ...createCategories({
  common: [
    {
      key: 'common.trial_run_mode',
      nameKey: 'pages.system.configCenter.param.common_trial_run_mode',
      descriptionKey: 'pages.system.configCenter.param.common_trial_run_mode_desc',
      source: 'business_config',
      sourcePath: 'parameters.common.trial_run_mode',
      type: 'boolean',
    },
    {
      key: 'common.allow_print_unaudited',
      nameKey: 'pages.system.configCenter.param.common_allow_print_unaudited',
      descriptionKey: 'pages.system.configCenter.param.common_allow_print_unaudited_desc',
      source: 'business_config',
      sourcePath: 'parameters.common.allow_print_unaudited',
      type: 'boolean',
    },
    {
      key: 'common.admin_revoke_all_documents',
      nameKey: 'pages.system.configCenter.param.common_admin_revoke_all_documents',
      descriptionKey: 'pages.system.configCenter.param.common_admin_revoke_all_documents_desc',
      source: 'business_config',
      sourcePath: 'parameters.common.admin_revoke_all_documents',
      type: 'boolean',
    },
    {
      key: 'common.quantity_decimal_places',
      nameKey: 'pages.system.configCenter.param.common_quantity_decimal_places',
      descriptionKey: 'pages.system.configCenter.param.common_quantity_decimal_places_desc',
      source: 'business_config',
      sourcePath: 'parameters.common.quantity_decimal_places',
      type: 'number',
      min: 0,
      max: 6,
      sectionKey: 'common.numeric_precision',
      sectionNameKey: 'pages.system.configCenter.paramSection.common_numeric_precision',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.common_numeric_precision_desc',
    },
    {
      key: 'common.price_decimal_places',
      nameKey: 'pages.system.configCenter.param.common_price_decimal_places',
      descriptionKey: 'pages.system.configCenter.param.common_price_decimal_places_desc',
      source: 'business_config',
      sourcePath: 'parameters.common.price_decimal_places',
      type: 'number',
      min: 0,
      max: 6,
      sectionKey: 'common.numeric_precision',
      sectionNameKey: 'pages.system.configCenter.paramSection.common_numeric_precision',
    },
    {
      key: 'common.amount_decimal_places',
      nameKey: 'pages.system.configCenter.param.common_amount_decimal_places',
      descriptionKey: 'pages.system.configCenter.param.common_amount_decimal_places_desc',
      source: 'business_config',
      sourcePath: 'parameters.common.amount_decimal_places',
      type: 'number',
      min: 0,
      max: 6,
      sectionKey: 'common.numeric_precision',
      sectionNameKey: 'pages.system.configCenter.paramSection.common_numeric_precision',
    },
  ],
  sales: [
    {
      key: 'sales.partner_price_source',
      nameKey: 'pages.system.configCenter.param.sales_partner_price_source',
      descriptionKey: 'pages.system.configCenter.param.sales_partner_price_source_desc',
      source: 'business_config',
      sourcePath: 'parameters.sales.partner_price_source',
      type: 'ordered_multiselect',
      selectOptions: [
        {
          value: 'recent',
          labelKey: 'pages.system.configCenter.param.sales_partner_price_source_opt_recent',
        },
        {
          value: 'price_book',
          labelKey: 'pages.system.configCenter.param.sales_partner_price_source_opt_price_book',
        },
      ],
    },
    {
      key: 'sales.low_margin_threshold_percent',
      nameKey: 'pages.system.configCenter.param.sales_low_margin_threshold_percent',
      descriptionKey: 'pages.system.configCenter.param.sales_low_margin_threshold_percent_desc',
      source: 'business_config',
      sourcePath: 'parameters.sales.low_margin_threshold_percent',
      type: 'number',
      min: 0,
      max: 100,
    },
    {
      key: 'sales.price_deviation_approval_threshold_percent',
      nameKey: 'pages.system.configCenter.param.sales_price_deviation_approval_threshold_percent',
      descriptionKey: 'pages.system.configCenter.param.sales_price_deviation_approval_threshold_percent_desc',
      source: 'business_config',
      sourcePath: 'parameters.sales.price_deviation_approval_threshold_percent',
      type: 'number',
      min: 0,
      max: 100,
    },
  ],
  procurement: [],
  planning: [
    { key: 'bom.bom_multi_version_allowed', nameKey: 'pages.system.configCenter.param.bom_bom_multi_version_allowed', descriptionKey: 'pages.system.configCenter.param.bom_bom_multi_version_allowed_desc', source: 'business_config', sourcePath: 'parameters.bom.bom_multi_version_allowed', type: 'boolean' },
    { key: 'work_order.score_enabled', nameKey: 'pages.system.configCenter.param.work_order_score_enabled', descriptionKey: 'pages.system.configCenter.param.work_order_score_enabled_desc', source: 'business_config', sourcePath: 'parameters.work_order.score_enabled', type: 'boolean' },
    { key: 'work_order.score_stale_minutes', nameKey: 'pages.system.configCenter.param.work_order_score_stale_minutes', descriptionKey: 'pages.system.configCenter.param.work_order_score_stale_minutes_desc', source: 'business_config', sourcePath: 'parameters.work_order.score_stale_minutes', type: 'number', min: 5, max: 1440 },
  ],
  production: [
    // —— 工单 ——
    {
      key: 'work_order.split',
      nameKey: 'pages.system.configCenter.param.work_order_split',
      descriptionKey: 'pages.system.configCenter.param.work_order_split_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.split',
      type: 'boolean',
      sectionKey: 'production.work_order',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_work_order',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.production_work_order_desc',
    },
    {
      key: 'work_order.merge',
      nameKey: 'pages.system.configCenter.param.work_order_merge',
      descriptionKey: 'pages.system.configCenter.param.work_order_merge_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.merge',
      type: 'boolean',
      sectionKey: 'production.work_order',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_work_order',
    },
    {
      key: 'work_order.priority',
      nameKey: 'pages.system.configCenter.param.work_order_priority',
      descriptionKey: 'pages.system.configCenter.param.work_order_priority_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.priority',
      type: 'boolean',
      sectionKey: 'production.work_order',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_work_order',
    },
    {
      key: 'work_order.show_customer_name',
      nameKey: 'pages.system.configCenter.param.work_order_show_customer_name',
      descriptionKey: 'pages.system.configCenter.param.work_order_show_customer_name_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.show_customer_name',
      type: 'boolean',
      sectionKey: 'production.work_order',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_work_order',
    },
    {
      key: 'work_order.allow_work_order_without_bom',
      nameKey: 'pages.system.configCenter.param.work_order_allow_work_order_without_bom',
      descriptionKey: 'pages.system.configCenter.param.work_order_allow_work_order_without_bom_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.allow_work_order_without_bom',
      type: 'boolean',
      sectionKey: 'production.work_order',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_work_order',
    },
    {
      key: 'work_order.require_operation_dispatch',
      nameKey: 'pages.system.configCenter.param.work_order_require_operation_dispatch',
      descriptionKey: 'pages.system.configCenter.param.work_order_require_operation_dispatch_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.require_operation_dispatch',
      type: 'boolean',
      sectionKey: 'production.work_order',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_work_order',
    },
    // —— 报工 ——
    {
      key: 'reporting.quick_reporting',
      nameKey: 'pages.system.configCenter.param.reporting_quick_reporting',
      descriptionKey: 'pages.system.configCenter.param.reporting_quick_reporting_desc',
      source: 'business_config',
      sourcePath: 'parameters.reporting.quick_reporting',
      type: 'boolean',
      sectionKey: 'production.reporting',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_reporting',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.production_reporting_desc',
    },
    {
      key: 'reporting.parameter_reporting',
      nameKey: 'pages.system.configCenter.param.reporting_parameter_reporting',
      descriptionKey: 'pages.system.configCenter.param.reporting_parameter_reporting_desc',
      source: 'business_config',
      sourcePath: 'parameters.reporting.parameter_reporting',
      type: 'boolean',
      sectionKey: 'production.reporting',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_reporting',
    },
    {
      key: 'reporting.default_reporting_quantity_mode',
      nameKey: 'pages.system.configCenter.param.reporting_default_reporting_quantity_mode',
      descriptionKey: 'pages.system.configCenter.param.reporting_default_reporting_quantity_mode_desc',
      source: 'business_config',
      sourcePath: 'parameters.reporting.default_reporting_quantity_mode',
      type: 'select',
      selectOptions: [
        { value: 'zero', labelKey: 'pages.system.configCenter.param.reporting_default_reporting_quantity_mode_opt_zero' },
        { value: 'reportable', labelKey: 'pages.system.configCenter.param.reporting_default_reporting_quantity_mode_opt_reportable' },
      ],
      sectionKey: 'production.reporting',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_reporting',
    },
    {
      key: 'reporting.default_production_worker_mode',
      nameKey: 'pages.system.configCenter.param.reporting_default_production_worker_mode',
      descriptionKey: 'pages.system.configCenter.param.reporting_default_production_worker_mode_desc',
      source: 'business_config',
      sourcePath: 'parameters.reporting.default_production_worker_mode',
      type: 'select',
      selectOptions: [
        { value: 'current_user', labelKey: 'pages.system.configCenter.param.reporting_default_production_worker_mode_opt_current_user' },
        { value: 'operation_assigned', labelKey: 'pages.system.configCenter.param.reporting_default_production_worker_mode_opt_operation_assigned' },
        { value: 'auto', labelKey: 'pages.system.configCenter.param.reporting_default_production_worker_mode_opt_auto' },
      ],
      sectionKey: 'production.reporting',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_reporting',
    },
    {
      key: 'reporting.data_correction',
      nameKey: 'pages.system.configCenter.param.reporting_data_correction',
      descriptionKey: 'pages.system.configCenter.param.reporting_data_correction_desc',
      source: 'business_config',
      sourcePath: 'parameters.reporting.data_correction',
      type: 'boolean',
      sectionKey: 'production.reporting',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_reporting',
    },
    {
      key: 'reporting.auto_approve',
      nameKey: 'pages.system.configCenter.param.reporting_auto_approve',
      descriptionKey: 'pages.system.configCenter.param.reporting_auto_approve_desc',
      source: 'business_config',
      sourcePath: 'parameters.reporting.auto_approve',
      type: 'boolean',
      sectionKey: 'production.reporting',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_reporting',
    },
    // —— 领料与缺料（流程类领料参数合并后接在本段之后）——
    {
      key: 'work_order.material_shortage_block_level',
      nameKey: 'pages.system.configCenter.param.work_order_material_shortage_block_level',
      descriptionKey: 'pages.system.configCenter.param.work_order_material_shortage_block_level_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.material_shortage_block_level',
      type: 'select',
      selectOptions: [
        { value: 0, labelKey: 'pages.system.configCenter.param.work_order_material_shortage_block_level_opt_0' },
        { value: 1, labelKey: 'pages.system.configCenter.param.work_order_material_shortage_block_level_opt_1' },
        { value: 2, labelKey: 'pages.system.configCenter.param.work_order_material_shortage_block_level_opt_2' },
        { value: 3, labelKey: 'pages.system.configCenter.param.work_order_material_shortage_block_level_opt_3' },
      ],
      sectionKey: 'production.picking',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_picking',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.production_picking_desc',
    },
  ],
  warehouse: [
    {
      key: 'warehouse.batch_management',
      nameKey: 'pages.system.configCenter.param.warehouse_batch_management',
      descriptionKey: 'pages.system.configCenter.param.warehouse_batch_management_desc',
      source: 'business_config',
      sourcePath: 'parameters.warehouse.batch_management',
      type: 'boolean',
      sectionKey: 'warehouse.trace',
      sectionNameKey: 'pages.system.configCenter.paramSection.warehouse_trace',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.warehouse_trace_desc',
    },
    {
      key: 'warehouse.serial_management',
      nameKey: 'pages.system.configCenter.param.warehouse_serial_management',
      descriptionKey: 'pages.system.configCenter.param.warehouse_serial_management_desc',
      source: 'business_config',
      sourcePath: 'parameters.warehouse.serial_management',
      type: 'boolean',
      sectionKey: 'warehouse.trace',
      sectionNameKey: 'pages.system.configCenter.paramSection.warehouse_trace',
    },
    {
      key: 'warehouse.location_management',
      nameKey: 'pages.system.configCenter.param.warehouse_location_management',
      descriptionKey: 'pages.system.configCenter.param.warehouse_location_management_desc',
      source: 'business_config',
      sourcePath: 'parameters.warehouse.location_management',
      type: 'boolean',
      sectionKey: 'warehouse.trace',
      sectionNameKey: 'pages.system.configCenter.paramSection.warehouse_trace',
    },
    {
      key: 'warehouse.fifo',
      nameKey: 'pages.system.configCenter.param.warehouse_fifo',
      descriptionKey: 'pages.system.configCenter.param.warehouse_fifo_desc',
      source: 'business_config',
      sourcePath: 'parameters.warehouse.fifo',
      type: 'boolean',
      sectionKey: 'warehouse.issue_strategy',
      sectionNameKey: 'pages.system.configCenter.paramSection.warehouse_issue_strategy',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.warehouse_issue_strategy_desc',
    },
    {
      key: 'warehouse.fifo_mode',
      nameKey: 'pages.system.configCenter.param.warehouse_fifo_mode',
      descriptionKey: 'pages.system.configCenter.param.warehouse_fifo_mode_desc',
      source: 'business_config',
      sourcePath: 'parameters.warehouse.fifo_mode',
      type: 'select',
      selectOptions: [
        { value: 'batch_id', labelKey: 'pages.system.configCenter.param.warehouse_fifo_mode_opt_batch_id' },
        { value: 'production_date', labelKey: 'pages.system.configCenter.param.warehouse_fifo_mode_opt_production_date' },
        { value: 'expiry_date', labelKey: 'pages.system.configCenter.param.warehouse_fifo_mode_opt_expiry_date' },
      ],
      sectionKey: 'warehouse.issue_strategy',
      sectionNameKey: 'pages.system.configCenter.paramSection.warehouse_issue_strategy',
    },
    {
      key: 'warehouse.lifo',
      nameKey: 'pages.system.configCenter.param.warehouse_lifo',
      descriptionKey: 'pages.system.configCenter.param.warehouse_lifo_desc',
      source: 'business_config',
      sourcePath: 'parameters.warehouse.lifo',
      type: 'boolean',
      sectionKey: 'warehouse.issue_strategy',
      sectionNameKey: 'pages.system.configCenter.paramSection.warehouse_issue_strategy',
    },
    {
      key: 'warehouse.over_issue_allowance_ratio',
      nameKey: 'pages.system.configCenter.param.warehouse_over_issue_allowance_ratio',
      descriptionKey: 'pages.system.configCenter.param.warehouse_over_issue_allowance_ratio_desc',
      source: 'business_config',
      sourcePath: 'parameters.warehouse.over_issue_allowance_ratio',
      type: 'number',
      min: 0,
      max: 1,
      sectionKey: 'warehouse.over_issue',
      sectionNameKey: 'pages.system.configCenter.paramSection.warehouse_over_issue',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.warehouse_over_issue_desc',
    },
    {
      key: 'warehouse.allow_non_bom_production_issue',
      nameKey: 'pages.system.configCenter.param.warehouse_allow_non_bom_production_issue',
      descriptionKey: 'pages.system.configCenter.param.warehouse_allow_non_bom_production_issue_desc',
      source: 'business_config',
      sourcePath: 'parameters.warehouse.allow_non_bom_production_issue',
      type: 'boolean',
      sectionKey: 'warehouse.over_issue',
      sectionNameKey: 'pages.system.configCenter.paramSection.warehouse_over_issue',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.warehouse_over_issue_desc',
    },
    {
      key: 'warehouse.finished_goods_inbound_limit_mode',
      nameKey: 'pages.system.configCenter.param.warehouse_finished_goods_inbound_limit_mode',
      descriptionKey: 'pages.system.configCenter.param.warehouse_finished_goods_inbound_limit_mode_desc',
      source: 'business_config',
      sourcePath: 'parameters.warehouse.finished_goods_inbound_limit_mode',
      type: 'select',
      sectionKey: 'warehouse.over_issue',
      sectionNameKey: 'pages.system.configCenter.paramSection.warehouse_over_issue',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.warehouse_over_issue_desc',
    },
  ],
  quality: [
    {
      key: 'quality_stage.iqc_enabled',
      nameKey: 'pages.system.configCenter.param.quality_stage_iqc_enabled',
      descriptionKey: 'pages.system.configCenter.param.quality_stage_iqc_enabled_desc',
      source: 'quality_stage_toggle',
      sourcePath: 'quality_stage.iqc_enabled',
      type: 'boolean',
      sectionKey: 'quality.stage',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_stage',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.quality_stage_desc',
    },
    {
      key: 'quality_stage.osqc_enabled',
      nameKey: 'pages.system.configCenter.param.quality_stage_osqc_enabled',
      descriptionKey: 'pages.system.configCenter.param.quality_stage_osqc_enabled_desc',
      source: 'quality_stage_toggle',
      sourcePath: 'quality_stage.osqc_enabled',
      type: 'boolean',
      sectionKey: 'quality.stage',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_stage',
    },
    {
      key: 'quality_stage.ipqc_enabled',
      nameKey: 'pages.system.configCenter.param.quality_stage_ipqc_enabled',
      descriptionKey: 'pages.system.configCenter.param.quality_stage_ipqc_enabled_desc',
      source: 'quality_stage_toggle',
      sourcePath: 'quality_stage.ipqc_enabled',
      type: 'boolean',
      sectionKey: 'quality.stage',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_stage',
    },
    {
      key: 'quality_stage.fqc_enabled',
      nameKey: 'pages.system.configCenter.param.quality_stage_fqc_enabled',
      descriptionKey: 'pages.system.configCenter.param.quality_stage_fqc_enabled_desc',
      source: 'quality_stage_toggle',
      sourcePath: 'quality_stage.fqc_enabled',
      type: 'boolean',
      sectionKey: 'quality.stage',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_stage',
    },
    {
      key: 'quality_stage.oqc_enabled',
      nameKey: 'pages.system.configCenter.param.quality_stage_oqc_enabled',
      descriptionKey: 'pages.system.configCenter.param.quality_stage_oqc_enabled_desc',
      source: 'quality_stage_toggle',
      sourcePath: 'quality_stage.oqc_enabled',
      type: 'boolean',
      sectionKey: 'quality.stage',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_stage',
    },
    {
      key: 'quality.incoming_inspection',
      nameKey: 'pages.system.configCenter.param.quality_incoming_inspection',
      descriptionKey: 'pages.system.configCenter.param.quality_incoming_inspection_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.incoming_inspection',
      type: 'boolean',
      sectionKey: 'quality.capability',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_capability',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.quality_capability_desc',
    },
    {
      key: 'quality.outsource_inspection',
      nameKey: 'pages.system.configCenter.param.quality_outsource_inspection',
      descriptionKey: 'pages.system.configCenter.param.quality_outsource_inspection_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.outsource_inspection',
      type: 'boolean',
      sectionKey: 'quality.capability',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_capability',
    },
    {
      key: 'quality.process_inspection',
      nameKey: 'pages.system.configCenter.param.quality_process_inspection',
      descriptionKey: 'pages.system.configCenter.param.quality_process_inspection_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.process_inspection',
      type: 'boolean',
      sectionKey: 'quality.capability',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_capability',
    },
    {
      key: 'quality.finished_inspection',
      nameKey: 'pages.system.configCenter.param.quality_finished_inspection',
      descriptionKey: 'pages.system.configCenter.param.quality_finished_inspection_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.finished_inspection',
      type: 'boolean',
      sectionKey: 'quality.capability',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_capability',
    },
    {
      key: 'quality.quality_patrol',
      nameKey: 'pages.system.configCenter.param.quality_quality_patrol',
      descriptionKey: 'pages.system.configCenter.param.quality_quality_patrol_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.quality_patrol',
      type: 'boolean',
      sectionKey: 'quality.capability',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_capability',
    },
    {
      key: 'quality.defect_handling',
      nameKey: 'pages.system.configCenter.param.quality_defect_handling',
      descriptionKey: 'pages.system.configCenter.param.quality_defect_handling_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.defect_handling',
      type: 'boolean',
      sectionKey: 'quality.capability',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_capability',
    },
    {
      key: 'quality.require_incoming_inspection_for_receipt',
      nameKey: 'pages.system.configCenter.param.quality_require_incoming_inspection_for_receipt',
      descriptionKey: 'pages.system.configCenter.param.quality_require_incoming_inspection_for_receipt_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.require_incoming_inspection_for_receipt',
      type: 'boolean',
      sectionKey: 'quality.gate',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_gate',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.quality_gate_desc',
    },
    {
      key: 'quality.require_incoming_inspection_for_customer_material',
      nameKey: 'pages.system.configCenter.param.quality_require_incoming_inspection_for_customer_material',
      descriptionKey: 'pages.system.configCenter.param.quality_require_incoming_inspection_for_customer_material_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.require_incoming_inspection_for_customer_material',
      type: 'boolean',
      sectionKey: 'quality.gate',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_gate',
    },
    {
      key: 'quality.require_outsource_inspection_for_receipt',
      nameKey: 'pages.system.configCenter.param.quality_require_outsource_inspection_for_receipt',
      descriptionKey:
        'pages.system.configCenter.param.quality_require_outsource_inspection_for_receipt_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.require_outsource_inspection_for_receipt',
      type: 'boolean',
      sectionKey: 'quality.gate',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_gate',
    },
    {
      key: 'quality.require_fqc_before_finished_goods_receipt',
      nameKey: 'pages.system.configCenter.param.quality_require_fqc_before_finished_goods_receipt',
      descriptionKey: 'pages.system.configCenter.param.quality_require_fqc_before_finished_goods_receipt_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.require_fqc_before_finished_goods_receipt',
      type: 'boolean',
      sectionKey: 'quality.gate',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_gate',
    },
    {
      key: 'quality.require_fai_before_mass_reporting',
      nameKey: 'pages.system.configCenter.param.quality_require_fai_before_mass_reporting',
      descriptionKey: 'pages.system.configCenter.param.quality_require_fai_before_mass_reporting_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.require_fai_before_mass_reporting',
      type: 'boolean',
      sectionKey: 'quality.first_article',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_first_article',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.quality_first_article_desc',
    },
    {
      key: 'quality.fai_sample_quantity',
      nameKey: 'pages.system.configCenter.param.quality_fai_sample_quantity',
      descriptionKey: 'pages.system.configCenter.param.quality_fai_sample_quantity_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.fai_sample_quantity',
      type: 'number',
      min: 0.0001,
      max: 1000000,
      sectionKey: 'quality.first_article',
      sectionNameKey: 'pages.system.configCenter.paramSection.quality_first_article',
    },
  ],
  finance: [
    { key: 'finance.auto_write_off_precision_limit', nameKey: 'pages.system.configCenter.param.finance_auto_write_off_precision_limit', descriptionKey: 'pages.system.configCenter.param.finance_auto_write_off_precision_limit_desc', source: 'business_config', sourcePath: 'parameters.finance.auto_write_off_precision_limit', type: 'number', min: 0, max: 100 },
    {
      key: 'finance.allow_negative_balance',
      nameKey: 'pages.system.configCenter.param.finance_allow_negative_balance',
      descriptionKey: 'pages.system.configCenter.param.finance_allow_negative_balance_desc',
      source: 'business_config',
      sourcePath: 'parameters.finance.allow_negative_balance',
      type: 'boolean',
    },
    {
      key: 'finance.revenue_recognition',
      nameKey: 'pages.system.configCenter.param.finance_revenue_recognition',
      descriptionKey: 'pages.system.configCenter.param.finance_revenue_recognition_desc',
      source: 'business_config',
      sourcePath: 'parameters.finance.revenue_recognition',
      type: 'select',
      selectOptions: [
        { value: 'on_shipment', labelKey: 'pages.system.configCenter.param.finance_revenue_recognition_opt_on_shipment' },
        { value: 'on_invoice', labelKey: 'pages.system.configCenter.param.finance_revenue_recognition_opt_on_invoice' },
        { value: 'on_milestone', labelKey: 'pages.system.configCenter.param.finance_revenue_recognition_opt_on_milestone' },
        { value: 'mixed', labelKey: 'pages.system.configCenter.param.finance_revenue_recognition_opt_mixed' },
        { value: 'on_partner_statement', labelKey: 'pages.system.configCenter.param.finance_revenue_recognition_opt_on_partner_statement' },
        { value: 'manual', labelKey: 'pages.system.configCenter.param.finance_revenue_recognition_opt_manual' },
      ],
    },
    {
      key: 'finance.payable_recognition',
      nameKey: 'pages.system.configCenter.param.finance_payable_recognition',
      descriptionKey: 'pages.system.configCenter.param.finance_payable_recognition_desc',
      source: 'business_config',
      sourcePath: 'parameters.finance.payable_recognition',
      type: 'select',
      selectOptions: [
        { value: 'on_receipt', labelKey: 'pages.system.configCenter.param.finance_payable_recognition_opt_on_receipt' },
        { value: 'on_purchase_invoice', labelKey: 'pages.system.configCenter.param.finance_payable_recognition_opt_on_purchase_invoice' },
        { value: 'on_partner_statement', labelKey: 'pages.system.configCenter.param.finance_payable_recognition_opt_on_partner_statement' },
        { value: 'manual', labelKey: 'pages.system.configCenter.param.finance_payable_recognition_opt_manual' },
      ],
    },
    {
      key: 'finance.invoice_settlement_mode',
      nameKey: 'pages.system.configCenter.param.finance_invoice_settlement_mode',
      descriptionKey: 'pages.system.configCenter.param.finance_invoice_settlement_mode_desc',
      source: 'business_config',
      sourcePath: 'parameters.finance.invoice_settlement_mode',
      type: 'select',
      selectOptions: [
        {
          value: 'summary',
          labelKey: 'pages.system.configCenter.param.finance_invoice_settlement_mode_opt_summary',
        },
        {
          value: 'detail',
          labelKey: 'pages.system.configCenter.param.finance_invoice_settlement_mode_opt_detail',
        },
      ],
    },
  ],
  }),
  MASTER_DATA_PARAMETER_CATEGORY,
  KUAI_PLM_PARAMETER_CATEGORY,
];

/** 2. 审核设置侧栏分类（条目真源：manifest.audit.config_category） */
export const AUDIT_CATEGORIES: ConfigCategory[] = [
  COMMON_CATEGORY,
  {
    id: 'office',
    nameKey: 'pages.system.configCenter.category.office',
    descriptionKey: 'pages.system.configCenter.category.officeDesc',
    params: [],
  },
  {
    id: 'plm',
    nameKey: 'pages.system.configCenter.category.plm',
    descriptionKey: 'pages.system.configCenter.category.plmDesc',
    params: [],
  },
  ...BASE_MODULES.map((m) => ({ ...m, params: [] as ParamMeta[] })),
];

/** 3. 流程设置（设置业务之间的关系） */
export const FLOW_CATEGORIES: ConfigCategory[] = createCategories({
  sales: [
    {
      key: 'sales.require_shipment_notice_before_delivery',
      nameKey: 'pages.system.configCenter.param.sales_require_shipment_notice_before_delivery',
      descriptionKey: 'pages.system.configCenter.param.sales_require_shipment_notice_before_delivery_desc',
      source: 'business_config',
      sourcePath: 'parameters.sales.require_shipment_notice_before_delivery',
      type: 'boolean',
    },
    {
      key: 'sales.auto_confirm_sales_delivery',
      nameKey: 'pages.system.configCenter.param.sales_auto_confirm_sales_delivery',
      descriptionKey: 'pages.system.configCenter.param.sales_auto_confirm_sales_delivery_desc',
      source: 'business_config',
      sourcePath: 'parameters.sales.auto_confirm_sales_delivery',
      type: 'boolean',
    },
  ],
  procurement: [
    {
      key: 'procurement.require_purchase_requisition',
      nameKey: 'pages.system.configCenter.param.procurement_require_purchase_requisition',
      descriptionKey: 'pages.system.configCenter.param.procurement_require_purchase_requisition_desc',
      source: 'business_config',
      sourcePath: 'parameters.procurement.require_purchase_requisition',
      type: 'boolean',
      sectionKey: 'procurement.process',
      sectionNameKey: 'pages.system.configCenter.paramSection.procurement_process',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.procurement_process_desc',
    },
    {
      key: 'procurement.require_supplier_qualification',
      nameKey: 'pages.system.configCenter.param.procurement_require_supplier_qualification',
      descriptionKey: 'pages.system.configCenter.param.procurement_require_supplier_qualification_desc',
      source: 'business_config',
      sourcePath: 'parameters.procurement.require_supplier_qualification',
      type: 'boolean',
      sectionKey: 'procurement.process',
      sectionNameKey: 'pages.system.configCenter.paramSection.procurement_process',
    },
    {
      key: 'procurement.arrival_imminent_days',
      nameKey: 'pages.system.configCenter.param.procurement_arrival_imminent_days',
      descriptionKey: 'pages.system.configCenter.param.procurement_arrival_imminent_days_desc',
      source: 'business_config',
      sourcePath: 'parameters.procurement.arrival_imminent_days',
      type: 'number',
      sectionKey: 'procurement.process',
      sectionNameKey: 'pages.system.configCenter.paramSection.procurement_process',
    },
    {
      key: 'procurement.require_purchase_order_change_confirm',
      nameKey: 'pages.system.configCenter.param.procurement_require_purchase_order_change_confirm',
      descriptionKey: 'pages.system.configCenter.param.procurement_require_purchase_order_change_confirm_desc',
      source: 'business_config',
      sourcePath: 'parameters.procurement.require_purchase_order_change_confirm',
      type: 'boolean',
      sectionKey: 'procurement.process',
      sectionNameKey: 'pages.system.configCenter.paramSection.procurement_process',
    },
    {
      key: 'purchase.partner_price_source',
      nameKey: 'pages.system.configCenter.param.purchase_partner_price_source',
      descriptionKey: 'pages.system.configCenter.param.purchase_partner_price_source_desc',
      source: 'business_config',
      sourcePath: 'parameters.purchase.partner_price_source',
      type: 'ordered_multiselect',
      selectOptions: [
        {
          value: 'recent',
          labelKey: 'pages.system.configCenter.param.purchase_partner_price_source_opt_recent',
        },
        {
          value: 'price_book',
          labelKey: 'pages.system.configCenter.param.purchase_partner_price_source_opt_price_book',
        },
      ],
      sectionKey: 'procurement.tolerance',
      sectionNameKey: 'pages.system.configCenter.paramSection.procurement_tolerance',
    },
    {
      key: 'purchase.tolerance_percentage',
      nameKey: 'pages.system.configCenter.param.purchase_tolerance_percentage',
      descriptionKey: 'pages.system.configCenter.param.purchase_tolerance_percentage_desc',
      source: 'business_config',
      sourcePath: 'parameters.purchase.tolerance_percentage',
      type: 'number',
      min: 0,
      max: 100,
      sectionKey: 'procurement.tolerance',
      sectionNameKey: 'pages.system.configCenter.paramSection.procurement_tolerance',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.procurement_tolerance_desc',
    },
    {
      key: 'purchase.price_fluctuation_limit_percent',
      nameKey: 'pages.system.configCenter.param.purchase_price_fluctuation_limit_percent',
      descriptionKey: 'pages.system.configCenter.param.purchase_price_fluctuation_limit_percent_desc',
      source: 'business_config',
      sourcePath: 'parameters.purchase.price_fluctuation_limit_percent',
      type: 'number',
      min: 0,
      max: 100,
      sectionKey: 'procurement.tolerance',
      sectionNameKey: 'pages.system.configCenter.paramSection.procurement_tolerance',
    },
    {
      key: 'procurement.auto_confirm_purchase_receipt',
      nameKey: 'pages.system.configCenter.param.procurement_auto_confirm_purchase_receipt',
      descriptionKey: 'pages.system.configCenter.param.procurement_auto_confirm_purchase_receipt_desc',
      source: 'business_config',
      sourcePath: 'parameters.procurement.auto_confirm_purchase_receipt',
      type: 'boolean',
    },
  ],
  production: [
    {
      key: 'work_order.picking_confirm_warehouse_only',
      nameKey: 'pages.system.configCenter.param.work_order_picking_confirm_warehouse_only',
      descriptionKey: 'pages.system.configCenter.param.work_order_picking_confirm_warehouse_only_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.picking_confirm_warehouse_only',
      type: 'boolean',
      sectionKey: 'production.picking',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_picking',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.production_picking_desc',
    },
    {
      key: 'work_order.picking_confirm_allowed_functional_domains',
      nameKey: 'pages.system.configCenter.param.work_order_picking_confirm_allowed_functional_domains',
      descriptionKey: 'pages.system.configCenter.param.work_order_picking_confirm_allowed_functional_domains_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.picking_confirm_allowed_functional_domains',
      type: 'multiselect',
      selectOptions: [
        { value: 'sales', labelKey: 'field.role.functionalDomainSales' },
        { value: 'purchase', labelKey: 'field.role.functionalDomainPurchase' },
        { value: 'production', labelKey: 'field.role.functionalDomainProduction' },
        { value: 'equipment', labelKey: 'field.role.functionalDomainEquipment' },
        { value: 'warehouse', labelKey: 'field.role.functionalDomainWarehouse' },
        { value: 'quality', labelKey: 'field.role.functionalDomainQuality' },
        { value: 'rd', labelKey: 'field.role.functionalDomainRd' },
        { value: 'finance', labelKey: 'field.role.functionalDomainFinance' },
        { value: 'general', labelKey: 'field.role.functionalDomainGeneral' },
      ],
      sectionKey: 'production.picking',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_picking',
    },
    {
      key: 'work_order.picking_confirm_allowed_role_codes',
      nameKey: 'pages.system.configCenter.param.work_order_picking_confirm_allowed_role_codes',
      descriptionKey: 'pages.system.configCenter.param.work_order_picking_confirm_allowed_role_codes_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.picking_confirm_allowed_role_codes',
      type: 'tags',
      sectionKey: 'production.picking',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_picking',
    },
    {
      key: 'work_order.require_confirmed_picking_before_operation_start',
      nameKey: 'pages.system.configCenter.param.work_order_require_confirmed_picking_before_operation_start',
      descriptionKey: 'pages.system.configCenter.param.work_order_require_confirmed_picking_before_operation_start_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.require_confirmed_picking_before_operation_start',
      type: 'boolean',
      sectionKey: 'production.picking',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_picking',
    },
    {
      key: 'work_order.require_confirmed_picking_before_reporting',
      nameKey: 'pages.system.configCenter.param.work_order_require_confirmed_picking_before_reporting',
      descriptionKey: 'pages.system.configCenter.param.work_order_require_confirmed_picking_before_reporting_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.require_confirmed_picking_before_reporting',
      type: 'boolean',
      sectionKey: 'production.picking',
      sectionNameKey: 'pages.system.configCenter.paramSection.production_picking',
    },
  ],
});

/** 按单据手动建单自动提交：与全局开关联动，全局开启时配置页不展示本组 */
export const AUTOMATION_MANUAL_CREATE_DOCS_GROUP_KEY = 'automation.manual_create_docs';

/** 手动建单自动提交：单证开关（与后端 MANUAL_CREATE_LIFECYCLE_DOCS 对齐）；展示顺序按模块分组注释，均归通用配置） */
const MANUAL_CREATE_AUTO_SUBMIT_DOCS: Array<{ nodeKey: string }> = [
  { nodeKey: 'sales_order' },
  { nodeKey: 'sales_forecast' },
  { nodeKey: 'sales_contract' },
  { nodeKey: 'quotation' },
  { nodeKey: 'shipment_notice' },
  { nodeKey: 'sales_delivery' },
  { nodeKey: 'sales_return' },
  { nodeKey: 'demand' },
  { nodeKey: 'purchase_order' },
  { nodeKey: 'purchase_request' },
  { nodeKey: 'payment_application' },
  { nodeKey: 'purchase_inquiry' },
  { nodeKey: 'purchase_return' },
  { nodeKey: 'receipt_notice' },
  { nodeKey: 'purchase_receipt' },
  { nodeKey: 'work_order' },
  { nodeKey: 'rework_order' },
  { nodeKey: 'reporting_record' },
  { nodeKey: 'production_picking' },
  { nodeKey: 'freight_bill' },
  { nodeKey: 'other_income' },
  { nodeKey: 'other_expense' },
  { nodeKey: 'other_expense_application' },
];

function buildManualCreateDocParam(nodeKey: string): ParamMeta {
  return {
    key: `automation.manual_create_doc_${nodeKey}`,
    nameKey: `pages.system.configCenter.param.automation_manual_create_doc_${nodeKey}`,
    // 说明只放在分区标题；单项仅名称+开关，组内并排
    descriptionKey: '',
    source: 'business_config',
    sourcePath: `parameters.automation.manual_create_doc_${nodeKey}`,
    type: 'boolean',
    sectionKey: 'automation.auto_submit',
    groupKey: AUTOMATION_MANUAL_CREATE_DOCS_GROUP_KEY,
    groupNameKey: 'pages.system.configCenter.paramSection.automation_manual_create_docs',
    groupDescriptionKey: 'pages.system.configCenter.paramSection.automation_manual_create_docs_desc',
  };
}

function buildAllManualCreateDocParams(): ParamMeta[] {
  return MANUAL_CREATE_AUTO_SUBMIT_DOCS.map((d) => buildManualCreateDocParam(d.nodeKey));
}

/** 4. 业务自动化（配合taskiq进行业务按需的自动完成） */
export const AUTOMATION_CATEGORIES: ConfigCategory[] = createCategories({
  common: [
    {
      key: 'automation.push_default_mode',
      nameKey: 'pages.system.configCenter.param.automation_push_default_mode',
      descriptionKey: 'pages.system.configCenter.param.automation_push_default_mode_desc',
      source: 'business_config',
      sourcePath: 'parameters.automation.push_default_mode',
      type: 'select',
      selectOptions: [
        { value: 'draft', labelKey: 'pages.system.configCenter.param.automation_push_default_mode_opt_draft' },
        { value: 'confirm', labelKey: 'pages.system.configCenter.param.automation_push_default_mode_opt_confirm' },
      ],
    },
    {
      key: 'automation.manual_create_auto_submit',
      nameKey: 'pages.system.configCenter.param.automation_manual_create_auto_submit',
      descriptionKey: 'pages.system.configCenter.param.automation_manual_create_auto_submit_desc',
      source: 'business_config',
      sourcePath: 'parameters.automation.manual_create_auto_submit',
      type: 'boolean',
      sectionKey: 'automation.auto_submit',
      sectionNameKey: 'pages.system.configCenter.paramSection.automation_auto_submit',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.automation_auto_submit_desc',
    },
    ...buildAllManualCreateDocParams(),
  ],
  sales: [],
  planning: [
    {
      key: 'planning.auto_push_sales_to_computation_on_approve',
      nameKey: 'pages.system.configCenter.param.planning_auto_push_sales_to_computation_on_approve',
      descriptionKey: 'pages.system.configCenter.param.planning_auto_push_sales_to_computation_on_approve_desc',
      source: 'business_config',
      sourcePath: 'parameters.planning.auto_push_sales_to_computation_on_approve',
      type: 'boolean',
    },
    {
      key: 'planning.auto_execute_computation_on_create',
      nameKey: 'pages.system.configCenter.param.planning_auto_execute_computation_on_create',
      descriptionKey: 'pages.system.configCenter.param.planning_auto_execute_computation_on_create_desc',
      source: 'business_config',
      sourcePath: 'parameters.planning.auto_execute_computation_on_create',
      type: 'boolean',
    },
    {
      key: 'planning.auto_push_purchase_on_computation_complete',
      nameKey: 'pages.system.configCenter.param.planning_auto_push_purchase_on_computation_complete',
      descriptionKey: 'pages.system.configCenter.param.planning_auto_push_purchase_on_computation_complete_desc',
      source: 'business_config',
      sourcePath: 'parameters.planning.auto_push_purchase_on_computation_complete',
      type: 'boolean',
    },
    {
      key: 'planning.auto_push_work_order_on_computation_complete',
      nameKey: 'pages.system.configCenter.param.planning_auto_push_work_order_on_computation_complete',
      descriptionKey: 'pages.system.configCenter.param.planning_auto_push_work_order_on_computation_complete_desc',
      source: 'business_config',
      sourcePath: 'parameters.planning.auto_push_work_order_on_computation_complete',
      type: 'boolean',
    },
  ],
  procurement: [
    {
      key: 'procurement.auto_approve_purchase_order_on_create',
      nameKey: 'pages.system.configCenter.param.procurement_auto_approve_purchase_order_on_create',
      descriptionKey: 'pages.system.configCenter.param.procurement_auto_approve_purchase_order_on_create_desc',
      source: 'business_config',
      sourcePath: 'parameters.procurement.auto_approve_purchase_order_on_create',
      type: 'boolean',
    },
    {
      key: 'procurement.auto_push_receipt_notice_on_approve',
      nameKey: 'pages.system.configCenter.param.procurement_auto_push_receipt_notice_on_approve',
      descriptionKey: 'pages.system.configCenter.param.procurement_auto_push_receipt_notice_on_approve_desc',
      source: 'business_config',
      sourcePath: 'parameters.procurement.auto_push_receipt_notice_on_approve',
      type: 'boolean',
    },
    {
      key: 'procurement.auto_notify_warehouse_on_receipt_notice',
      nameKey: 'pages.system.configCenter.param.procurement_auto_notify_warehouse_on_receipt_notice',
      descriptionKey: 'pages.system.configCenter.param.procurement_auto_notify_warehouse_on_receipt_notice_desc',
      source: 'business_config',
      sourcePath: 'parameters.procurement.auto_notify_warehouse_on_receipt_notice',
      type: 'boolean',
    },
  ],
  production: [
    {
      key: 'work_order.last_operation_auto_inbound_mode',
      nameKey: 'pages.system.configCenter.param.work_order_last_operation_auto_inbound_mode',
      descriptionKey: 'pages.system.configCenter.param.work_order_last_operation_auto_inbound_mode_desc',
      source: 'business_config',
      sourcePath: 'parameters.work_order.last_operation_auto_inbound_mode',
      type: 'select',
      selectOptions: [
        { value: 'none', labelKey: 'common.close' },
        { value: 'direct_inbound', labelKey: 'pages.system.configCenter.param.work_order_last_operation_auto_inbound_mode_opt_direct' },
        { value: 'inbound_notice', labelKey: 'pages.system.configCenter.param.work_order_last_operation_auto_inbound_mode_opt_notice' },
      ],
    },
    {
      key: 'production.require_production_inbound_notice_before_confirm',
      nameKey: 'pages.system.configCenter.param.production_require_production_inbound_notice_before_confirm',
      descriptionKey:
        'pages.system.configCenter.param.production_require_production_inbound_notice_before_confirm_desc',
      source: 'business_config',
      sourcePath: 'parameters.production.require_production_inbound_notice_before_confirm',
      type: 'boolean',
    },
    {
      key: 'production.auto_notify_warehouse_on_production_inbound_notice',
      nameKey: 'pages.system.configCenter.param.production_auto_notify_warehouse_on_production_inbound_notice',
      descriptionKey:
        'pages.system.configCenter.param.production_auto_notify_warehouse_on_production_inbound_notice_desc',
      source: 'business_config',
      sourcePath: 'parameters.production.auto_notify_warehouse_on_production_inbound_notice',
      type: 'boolean',
    },
    {
      key: 'production.output_basis',
      nameKey: 'pages.system.configCenter.param.production_output_basis',
      descriptionKey: 'pages.system.configCenter.param.production_output_basis_desc',
      source: 'business_config',
      sourcePath: 'parameters.production.output_basis',
      type: 'select',
      selectOptions: [
        { value: 'all_operations', labelKey: 'pages.system.configCenter.param.production_output_basis_opt_all' },
        {
          value: 'last_operation_qualified',
          labelKey: 'pages.system.configCenter.param.production_output_basis_opt_last_qualified',
        },
        {
          value: 'last_operation_effective_qualified',
          labelKey: 'pages.system.configCenter.param.production_output_basis_opt_last_effective',
        },
      ],
    },
  ],
  warehouse: [
    { key: 'warehouse.auto_outbound', nameKey: 'pages.system.configCenter.param.warehouse_auto_outbound', descriptionKey: 'pages.system.configCenter.param.warehouse_auto_outbound_desc', source: 'business_config', sourcePath: 'parameters.warehouse.auto_outbound', type: 'boolean' },
    { key: 'warehouse.allow_negative_inventory', nameKey: 'pages.system.configCenter.param.warehouse_allow_negative_inventory', descriptionKey: 'pages.system.configCenter.param.warehouse_allow_negative_inventory_desc', source: 'business_config', sourcePath: 'parameters.warehouse.allow_negative_inventory', type: 'boolean' },
  ],
  finance: [
    {
      key: 'finance.auto_generate_receivable_from_sales_invoice',
      nameKey: 'pages.system.configCenter.param.finance_auto_generate_receivable_from_sales_invoice',
      descriptionKey: 'pages.system.configCenter.param.finance_auto_generate_receivable_from_sales_invoice_desc',
      source: 'business_config',
      sourcePath: 'parameters.finance.auto_generate_receivable_from_sales_invoice',
      type: 'boolean',
    },
    {
      key: 'finance.auto_generate_payable_from_purchase_invoice',
      nameKey: 'pages.system.configCenter.param.finance_auto_generate_payable_from_purchase_invoice',
      descriptionKey: 'pages.system.configCenter.param.finance_auto_generate_payable_from_purchase_invoice_desc',
      source: 'business_config',
      sourcePath: 'parameters.finance.auto_generate_payable_from_purchase_invoice',
      type: 'boolean',
    },
    {
      key: 'finance.auto_apply_supplier_prepayment_to_payable',
      nameKey: 'pages.system.configCenter.param.finance_auto_apply_supplier_prepayment_to_payable',
      descriptionKey:
        'pages.system.configCenter.param.finance_auto_apply_supplier_prepayment_to_payable_desc',
      source: 'business_config',
      sourcePath: 'parameters.finance.auto_apply_supplier_prepayment_to_payable',
      type: 'boolean',
    },
    {
      key: 'finance.credit_limit_enabled',
      nameKey: 'pages.system.configCenter.param.finance_credit_limit_enabled',
      descriptionKey: 'pages.system.configCenter.param.finance_credit_limit_enabled_desc',
      source: 'business_config',
      sourcePath: 'parameters.finance.credit_limit_enabled',
      type: 'boolean',
    },
    {
      key: 'finance.require_payment_application',
      nameKey: 'pages.system.configCenter.param.finance_require_payment_application',
      descriptionKey: 'pages.system.configCenter.param.finance_require_payment_application_desc',
      source: 'business_config',
      sourcePath: 'parameters.finance.require_payment_application',
      type: 'boolean',
    },
  ],
  quality: [
    {
      key: 'quality.auto_create_iqc_on_purchase_receipt',
      nameKey: 'pages.system.configCenter.param.quality_auto_create_iqc_on_purchase_receipt',
      descriptionKey: 'pages.system.configCenter.param.quality_auto_create_iqc_on_purchase_receipt_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.auto_create_iqc_on_purchase_receipt',
      type: 'boolean',
      sectionKey: 'automation.quality_auto_create',
      sectionNameKey: 'pages.system.configCenter.paramSection.automation_quality_auto_create',
      sectionDescriptionKey: 'pages.system.configCenter.paramSection.automation_quality_auto_create_desc',
    },
    {
      key: 'quality.auto_push_purchase_receipt_after_iqc_pass',
      nameKey: 'pages.system.configCenter.param.quality_auto_push_purchase_receipt_after_iqc_pass',
      descriptionKey:
        'pages.system.configCenter.param.quality_auto_push_purchase_receipt_after_iqc_pass_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.auto_push_purchase_receipt_after_iqc_pass',
      type: 'boolean',
      sectionKey: 'automation.quality_auto_create',
      sectionNameKey: 'pages.system.configCenter.paramSection.automation_quality_auto_create',
    },
    {
      key: 'quality.auto_create_ipqc_on_reporting',
      nameKey: 'pages.system.configCenter.param.quality_auto_create_ipqc_on_reporting',
      descriptionKey: 'pages.system.configCenter.param.quality_auto_create_ipqc_on_reporting_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.auto_create_ipqc_on_reporting',
      type: 'boolean',
      sectionKey: 'automation.quality_auto_create',
      sectionNameKey: 'pages.system.configCenter.paramSection.automation_quality_auto_create',
    },
    {
      key: 'quality.auto_create_fqc_on_last_reporting',
      nameKey: 'pages.system.configCenter.param.quality_auto_create_fqc_on_last_reporting',
      descriptionKey: 'pages.system.configCenter.param.quality_auto_create_fqc_on_last_reporting_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.auto_create_fqc_on_last_reporting',
      type: 'boolean',
      sectionKey: 'automation.quality_auto_create',
      sectionNameKey: 'pages.system.configCenter.paramSection.automation_quality_auto_create',
    },
    {
      key: 'quality.auto_create_oqc_on_shipment_notice_notify',
      nameKey: 'pages.system.configCenter.param.quality_auto_create_oqc_on_shipment_notice_notify',
      descriptionKey: 'pages.system.configCenter.param.quality_auto_create_oqc_on_shipment_notice_notify_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.auto_create_oqc_on_shipment_notice_notify',
      type: 'boolean',
      sectionKey: 'automation.quality_auto_create',
      sectionNameKey: 'pages.system.configCenter.paramSection.automation_quality_auto_create',
    },
    {
      key: 'quality.auto_create_oqc_on_sales_delivery',
      nameKey: 'pages.system.configCenter.param.quality_auto_create_oqc_on_sales_delivery',
      descriptionKey: 'pages.system.configCenter.param.quality_auto_create_oqc_on_sales_delivery_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.auto_create_oqc_on_sales_delivery',
      type: 'boolean',
      sectionKey: 'automation.quality_auto_create',
      sectionNameKey: 'pages.system.configCenter.paramSection.automation_quality_auto_create',
    },
    {
      key: 'quality.auto_create_fai_on_work_order',
      nameKey: 'pages.system.configCenter.param.quality_auto_create_fai_on_work_order',
      descriptionKey: 'pages.system.configCenter.param.quality_auto_create_fai_on_work_order_desc',
      source: 'business_config',
      sourcePath: 'parameters.quality.auto_create_fai_on_work_order',
      type: 'boolean',
      sectionKey: 'automation.quality_auto_create',
      sectionNameKey: 'pages.system.configCenter.paramSection.automation_quality_auto_create',
    },
  ],
});

/** 兼容旧逻辑：默认导出为参数分类 */
export const PROCESS_CATEGORIES = FLOW_CATEGORIES;
export const CONFIG_CATEGORIES = PARAMETER_CATEGORIES;
