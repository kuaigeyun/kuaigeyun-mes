"""
编码规则功能页面配置

定义系统中所有有编码字段的功能页面，用于在编码规则页面展示和配置。

``CODE_RULE_PAGES`` / ``PAGE_CODE_TO_FIXED_TEXT_PRESET`` 只保存内核与通用应用的页面；
定制应用在自己的 extension_hooks 导入时经 ``register_app_code_rule_pages`` 登记自己的页面、
固定字符预设与实体绑定。需要全部页面时用 ``iter_all_code_rule_pages`` / ``code_rule_pages_for_apps``，
按租户取固定字符预设用 ``fixed_text_presets_for_apps``，不要直接遍历内核列表。
"""

from typing import Iterable, Iterator, List, Dict, Any, Optional, Set, Tuple

from core.config.code_rule_entity_models import (
    ENTITY_MODEL_BY_RULE_CODE,
    merged_entity_models,
)
from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded

# 页面代码 -> 固定字符预设（汉语拼音缩写）
# 用于编码规则默认前缀和重置
PAGE_CODE_TO_FIXED_TEXT_PRESET: Dict[str, str] = {
    "master-data-factory-plant": "CQ",           # 厂区
    "master-data-factory-workshop": "CJ",        # 车间
    "master-data-factory-production-line": "CX", # 产线
    "master-data-factory-workstation": "GW",     # 工位
    "master-data-factory-work-center": "GZZX",   # 工作中心
    "master-data-factory-work-group": "GZXZ",    # 工作小组
    "master-data-warehouse-warehouse": "CK",     # 仓库
    "master-data-warehouse-storage-area": "KQ",  # 库区
    "master-data-warehouse-storage-location": "KW",  # 库位
    "master-data-material-group": "FZ",          # 分组
    "master-data-material": "WL",                # 物料
    "master-data-process-operation": "GX",       # 工序
    "master-data-process-route": "GY",           # 工艺
    "master-data-process-sop": "SOP",            # 标准操作SOP
    "master-data-engineering-bom": "GC",         # 物料清单BOM（沿用原工程BOM编码前缀）
    "master-data-defect-type": "BL",             # 不良
    "master-data-supply-chain-customer": "KH",   # 客户
    "master-data-supply-chain-supplier": "GYS",  # 供应商
    "master-data-performance-skill": "JN",       # 技能
    "kuaizhizao-production-work-order": "GD",    # 工单
    "kuaizhizao-production-packing-binding": "PB",  # 装箱绑定（与 INDUSTRY_PACKING_BOX 同号段）
    "kuaizhizao-production-rework-order": "FR", # 返工单（FR+产品线+年+流水）
    "kuaizhizao-production-daily": "PDR",
    "kuaizhizao-production-daily-template": "PDT",
    "kuaizhizao-production-outsource-order": "WW",   # 委外
    "kuaizhizao-production-outsource-work-order": "WWGD",  # 委外工单
    "kuaizhizao-production-outsource-material-receipt": "OWR",  # 委外收货
    "kuaizhizao-production-outsource-material-return": "OMR",  # 委外退料
    "kuaizhizao-production-outsource-product-return": "OPR",  # 委外退货
    "kuaizhizao-purchase-order": "CG",           # 采购
    "kuaizhizao-purchase-order-change": "CGBG",  # 采购变更单
    "kuaizhizao-purchase-arrival-delay": "PAD",  # 采购到货延期填报
    "kuaizhizao-purchase-requisition": "CGSQ",   # 采购申请
    "kuaizhizao-payment-application": "FKSQ",    # 付款申请
    "kuaizhizao-purchase-inquiry": "CGXJ",       # 采购询价单
    "kuaizhizao-purchase-receipt": "CGSD",      # 采购收货
    "kuaizhizao-purchase-return": "CGTH",       # 采购退货
    "kuaizhizao-sales-order": "XS",             # 销售
    "kuaizhizao-sales-order-change": "XSBG",    # 销售变更单
    "kuaizhizao-quotation": "BJ",              # 报价
    "kuaizhizao-sales-review": "SR",           # 订单评审
    "kuaizhizao-sales-contract": "XSHT",       # 销售合同
    "kuaizhizao-sales-contract-change": "XSHTBG",  # 销售合同变更
    "kuaizhizao-sales-delivery": "XSFH",        # 销售发货
    "kuaizhizao-delivery-notice": "SHD",        # 送货单
    "kuaizhizao-freight-order": "HYD",          # 货运单
    "kuaizhizao-freight-bill": "YFD",           # 运费单
    "kuaizhizao-logistics-carrier": "CYS",      # 承运商
    "kuaizhizao-logistics-driver": "JSY",       # 驾驶员
    "kuaizhizao-shipment-notice": "FHTZ",       # 发货通知单
    "kuaizhizao-receipt-notice": "SHTZ",        # 收货通知单
    "kuaizhizao-production-inbound-notice": "PIN",  # 生产入库通知单
    "kuaizhizao-sales-forecast": "XSYC",        # 销售预测
    "kuaizhizao-demand-plan": "XQJH",           # 需求计划（手工计划）
    "kuaizhizao-demand-computation": "MRP",     # 需求计算（MRP）
    "kuaizhizao-sales-return": "XSTH",          # 销售退货
    "kuaizhizao-warehouse-inbound": "LL",       # 领料
    "kuaizhizao-warehouse-production-return": "TL",       # 生产退料
    "kuaizhizao-warehouse-other-inbound": "QTRK",         # 其他入库
    "kuaizhizao-warehouse-customer-material-registration": "CMR",  # 代工来料（客供料入库）
    "kuaizhizao-warehouse-other-outbound": "QTCK",        # 其他出库
    "kuaizhizao-warehouse-material-borrow": "JL",        # 借料单
    "kuaizhizao-warehouse-material-return": "HL",        # 还料单
    "kuaizhizao-warehouse-material-call": "XLJL",        # 产线叫料
    "kuaizhizao-warehouse-finished-goods-inbound": "CPRK",  # 成品入库
    "kuaizhizao-warehouse-semi-finished-inbound": "BCPRK",  # 半成品入库
    "kuaizhizao-quality-incoming-inspection": "LLJY",   # 来料检验
    "kuaizhizao-quality-process-inspection": "GCJY",   # 过程检验
    "kuaizhizao-quality-finished-goods-inspection": "CPJY",  # 成品检验
    "kuaizhizao-quality-inspection-plan": "ZJFA",  # 质检方案
    "kuaizhizao-quality-oqc-inspection": "CHJY",  # 出货检验
    "kuaizhizao-quality-outsource-inspection": "OSQC",  # 委外检验
    "kuaizhizao-quality-quality-patrol": "PAT",  # 质量巡检
    "kuaizhizao-quality-eight-d-report": "BD",  # 8D报告
    "kuaizhizao-quality-complaint": "TS",  # 质量投诉（编码中心，禁止 RC 硬编码）
    "kuaizhizao-supplier-eval": "SE",  # 供应商评价（R-03）
    "kuaizhizao-supplier-eval-template": "SET",  # 供应商评价模板
    "kuaizhizao-supplier-eval-plan": "SEP",  # 供应商评价计划
    "kuaizhizao-quality-system-document": "TXWJ",  # 体系文件
    "kuaizhizao-quality-internal-audit": "NS",  # 内部审核
    "kuaizhizao-quality-corrective-action": "JZYF",  # 纠正预防
    "kuaizhizao-quality-objective": "ZLMB",  # 质量目标
    "kuaizhizao-quality-external-audit": "WS",  # 外审
    "kuaizhizao-quality-management-review": "GLPS",  # 管理评审
    "kuaizhizao-quality-fai-order": "FAI",  # FAI首件检验
    "kuaizhizao-quality-defect-record": "DF",  # 不合格品记录
    "kuaizhizao-quality-scrap-record": "BF",  # 报废记录
    "kuaizhizao-equipment-management-equipment": "EQ",    # 设备（仅此一处使用英文缩写，其余均为汉语拼音）
    "kuaizhizao-equipment-management-measuring-instruments": "EQ",  # 计量器具台账（与设备共用 EQUIPMENT_CODE）
    "kuaizhizao-equipment-management-mold": "MJ",        # 模具（拼音 muju）
    "kuaizhizao-equipment-management-tool": "GZ",       # 工装（拼音 gongzhuang）
    "kuaizhizao-equipment-management-acceptance": "YS",  # 设备工装验收
    "kuaizhizao-equipment-inspection-item": "DJX",  # 点检项
    "kuaizhizao-equipment-inspection-scheme": "DJFA",  # 点检方案
    "kuaizhizao-equipment-maintenance-item": "BYX",  # 保养项
    "kuaizhizao-equipment-maintenance-scheme": "BYFA",  # 保养方案
    "kuaizhizao-equipment-patrol-route": "XJLX",  # 巡检路线
    "kuaizhizao-mold-maintenance-item": "MJBYX",  # 模具保养项
    "kuaizhizao-mold-maintenance-scheme": "MJBYFA",  # 模具保养方案
    "kuaizhizao-mold-repair-item": "MJWXX",  # 模具维修项
    "kuaizhizao-mold-repair-scheme": "MJWXFA",  # 模具维修方案
    "kuaizhizao-tool-maintenance-item": "GZBYX",  # 工装保养项
    "kuaizhizao-tool-maintenance-scheme": "GZBYFA",  # 工装保养方案
    "kuaizhizao-tool-repair-item": "GZWXX",  # 工装修修项
    "kuaizhizao-tool-repair-scheme": "GZWXFA",  # 工装修修方案
    "kuaizhizao-equipment-spot-check": "DJ",  # 设备点检
    "kuaizhizao-equipment-route-patrol": "LX",  # 路线巡检
    "kuaizhizao-equipment-fault": "GZ",  # 设备故障报修
    "kuaizhizao-equipment-repair": "WX",  # 设备维修台账
    "kuaizhizao-maintenance-plan": "BYJH",  # 维护保养计划
    "kuaizhizao-maintenance-execution": "BYZX",  # 保养执行记录
    "kuaizhizao-equipment-scrap": "BFSQ",  # 设备报废申请
    "kuaizhizao-equipment-transfer": "SBDB",  # 设备调拨申请
    "kuaizhizao-mold-trial": "SM",  # 模具试模
    "kuaizhizao-mold-borrow": "MJLY",  # 模具领用
    "kuaizhizao-mold-return": "MJGH",  # 模具归还
    "kuaizhizao-mold-maintenance": "MJBY",  # 模具保养
    "kuaizhizao-mold-repair": "MJWX",  # 模具维修
    "kuaizhizao-mold-scrap": "MJBFSQ",  # 模具报废申请
    "kuaizhizao-tool-borrow": "GZLY",  # 工装领用
    "kuaizhizao-tool-return": "GZGH",  # 工装归还
    "kuaizhizao-tool-maintenance": "GZBY",  # 工装保养
    "kuaizhizao-tool-repair": "GZWX",  # 工装维修
    "kuaizhizao-tool-calibration": "GZJZ",  # 工装校准
    "kuaizhizao-tool-scrap": "GZBFSQ",  # 工装报废申请
    "kuaizhizao-warehouse-assembly-order": "ZZD",        # 组装单
    "kuaizhizao-warehouse-assembly-template": "ZZMB",   # 组装模板
    "kuaizhizao-warehouse-disassembly-order": "CXD",    # 拆卸单
    "kuaizhizao-warehouse-batching-order": "PL",        # 配料单
    "kuaizhizao-warehouse-stocktaking": "ST",         # 盘点单
    "kuaizhizao-warehouse-inventory-transfer": "TR",  # 调拨单
    "kuaizhizao-warehouse-inventory-alert": "AR",     # 库存预警规则
    # 系统配置 — 组织与权限
    "system-department": "BM",
    "system-position": "ZW",
    "system-role": "JS",
    # 轻管理会计 — 财务单据
    "kuaicaiwu-finance-receivable": "YS",           # 应收
    "kuaicaiwu-finance-payable": "PY",              # 应付
    "kuaicaiwu-finance-receipt": "SK",              # 收款单
    "kuaicaiwu-finance-payment": "PK",              # 付款单
    "kuaicaiwu-finance-receipt-refund": "TK",       # 收款退款
    "kuaicaiwu-finance-payment-refund": "TP",       # 付款退款
    "kuaicaiwu-finance-fund-transfer": "ZD",        # 资金调拨
    "kuaicaiwu-finance-other-income": "QS",         # 其他费用收入
    "kuaicaiwu-finance-other-expense": "QZ",        # 其他费用支出
    "kuaicaiwu-finance-other-expense-application": "QZSQ",  # 其他费用支出申请
    "kuaicaiwu-finance-purchase-invoice": "PI",     # 进项发票
    "kuaicaiwu-finance-settlement": "HX",           # 核销
    "kuaicaiwu-cost-calculations": "CC",            # 成本核算
    "kuaicaiwu-cost-rules": "CR",                   # 成本核算规则
    "kuaiplm-rd-project": "YFXM",                   # 研发项目
    "kuaizhizao-delivery-project": "JFXM",             # 交付项目
    "kuaizhizao-delivery-process-template": "DPT",    # 交付流程模板
    "kuaizhizao-delivery-node-report": "DNR",       # 交付节点汇报
    "kuaizhizao-delivery-issue": "DPI",             # 交付问题
    "kuaiplm-rd-requirement": "YFXQ",               # 研发需求
    "kuaiplm-design-review": "SJPJ",                # 设计评审
    "kuaiplm-fmea": "FMEA",                         # 失效分析 FMEA
    "kuaiplm-product-firmware": "GJRJ",             # 产品固件
    "kuaiplm-production-file": "SCWJ",              # 生产文件中心
    "kuaiplm-sample-process": "YPJG",               # 样品加工
    "kuaiplm-material-review": "WLPJ",              # 物料评审
    "kuaiplm-bom-collab": "BOMX",                   # BOM协同
    "kuaiplm-project-proposal": "XMJY",             # 项目建议
    "kuaiplm-mold-sample": "KMTY",                  # 开模打样
    "kuaiplm-prototype-build-sheet": "YJZZ",        # 样机制作书
}

# 页面配置数据结构
CodeRulePageConfig = Dict[str, Any]

# 功能页面配置列表
CODE_RULE_PAGES: List[CodeRulePageConfig] = [
    # 主数据管理 - 工厂建模
    {
        "page_code": "master-data-factory-plant",
        "page_name": "厂区管理",
        "page_path": "/apps/master-data/factory/plants",
        "code_field": "code",
        "code_field_label": "厂区编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "MASTER_DATA_FACTORY_PLANT",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-factory-workshop",
        "page_name": "车间管理",
        "page_path": "/apps/master-data/factory/workshops",
        "code_field": "code",
        "code_field_label": "车间编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "MASTER_DATA_FACTORY_WORKSHOP",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-factory-production-line",
        "page_name": "产线管理",
        "page_path": "/apps/master-data/factory/production-lines",
        "code_field": "code",
        "code_field_label": "产线编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "MASTER_DATA_FACTORY_PRODUCTION_LINE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-factory-workstation",
        "page_name": "工位管理",
        "page_path": "/apps/master-data/factory/workstations",
        "code_field": "code",
        "code_field_label": "工位编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "MASTER_DATA_FACTORY_WORKSTATION",
        "allow_manual_edit": True,
    },
    # 主数据管理 - 工作中心（GZZX+4位流水）
    {
        "page_code": "master-data-factory-work-center",
        "page_name": "工作中心",
        "page_path": "/apps/master-data/factory/work-centers",
        "code_field": "code",
        "code_field_label": "工作中心编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "WORK_CENTER_CODE",
        "allow_manual_edit": True,
        "skip_date": True,  # 工作中心：GZZX+4位流水，不含日期
    },
    # 主数据管理 - 工作小组（GZXZ+4位流水，参考工作中心）
    {
        "page_code": "master-data-factory-work-group",
        "page_name": "工作小组",
        "page_path": "/apps/master-data/factory/work-groups",
        "code_field": "code",
        "code_field_label": "工作小组编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "WORK_GROUP_CODE",
        "allow_manual_edit": True,
        "skip_date": True,  # 工作小组：GZXZ+4位流水，不含日期
    },
    # 主数据管理 - 仓库管理
    {
        "page_code": "master-data-warehouse-warehouse",
        "page_name": "仓库管理",
        "page_path": "/apps/master-data/warehouse/warehouses",
        "code_field": "code",
        "code_field_label": "仓库编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "MASTER_DATA_WAREHOUSE_WAREHOUSE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-warehouse-storage-area",
        "page_name": "库区管理",
        "page_path": "/apps/master-data/warehouse/storage-areas",
        "code_field": "code",
        "code_field_label": "库区编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "MASTER_DATA_WAREHOUSE_STORAGE_AREA",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-warehouse-storage-location",
        "page_name": "库位管理",
        "page_path": "/apps/master-data/warehouse/storage-locations",
        "code_field": "code",
        "code_field_label": "库位编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "MASTER_DATA_WAREHOUSE_STORAGE_LOCATION",
        "allow_manual_edit": True,
    },
    # 主数据管理 - 物料管理
    {
        "page_code": "master-data-material-group",
        "page_name": "物料分组",
        "page_path": "/apps/master-data/materials",
        "code_field": "code",
        "code_field_label": "分组编号",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "MASTER_DATA_MATERIAL_GROUP",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-material",
        "page_name": "物料管理",
        "page_path": "/apps/master-data/materials",
        "code_field": "main_code",
        "code_field_label": "物料主编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "MATERIAL_CODE",
        "available_fields": [
            {
                "field_name": "group_code",
                "field_label": "物料分组编号",
                "field_type": "string",
                "description": "物料所属分组的编号（参与编号生成）"
            },
            {
                "field_name": "group_name",
                "field_label": "物料分组名称",
                "field_type": "string",
                "description": "物料所属分组的名称"
            },
            {
                "field_name": "source_type",
                "field_label": "物料来源类型",
                "field_type": "string",
                "description": "物料来源类型（Make/Buy/Outsource/Phantom/Configure）"
            },
            {
                "field_name": "name",
                "field_label": "物料名称",
                "field_type": "string",
                "description": "物料名称"
            }
        ]
    },
    # 主数据管理 - 工艺管理
    {
        "page_code": "master-data-process-operation",
        "page_name": "工序管理",
        "page_path": "/apps/master-data/process/operations",
        "code_field": "code",
        "code_field_label": "工序编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "OPERATION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-process-route",
        "page_name": "工艺路线",
        "page_path": "/apps/master-data/process/routes",
        "code_field": "code",
        "code_field_label": "路线编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "PROCESS_ROUTE_CODE",
        "allow_manual_edit": True,
        "available_fields": [
            {
                "field_name": "name",
                "field_label": "工艺路线名称",
                "field_type": "string",
                "description": "工艺路线名称"
            }
        ]
    },
    {
        "page_code": "master-data-process-drawing",
        "page_name": "图纸管理",
        "page_path": "/apps/master-data/process/drawings",
        "code_field": "code",
        "code_field_label": "图号",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "ENGINEERING_DRAWING_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-process-sop",
        "page_name": "标准操作SOP",
        "page_path": "/apps/master-data/process/sop",
        "code_field": "code",
        "code_field_label": "SOP编号",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "SOP_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-engineering-bom",
        "page_name": "物料清单BOM",
        "page_path": "/apps/master-data/process/engineering-bom",
        "code_field": "bom_code",
        "code_field_label": "BOM编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "ENGINEERING_BOM_CODE",
        "allow_manual_edit": True,
        "available_fields": [
            {
                "field_name": "material_code",
                "field_label": "主物料编码",
                "field_type": "string",
                "description": "BOM主物料的编码"
            },
            {
                "field_name": "material_name",
                "field_label": "主物料名称",
                "field_type": "string",
                "description": "BOM主物料的名称"
            },
            {
                "field_name": "version",
                "field_label": "版本号",
                "field_type": "string",
                "description": "BOM版本号"
            }
        ]
    },
    {
        "page_code": "master-data-defect-type",
        "page_name": "不良品项",
        "page_path": "/apps/master-data/process/defect-types",
        "code_field": "code",
        "code_field_label": "不良品编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "DEFECT_TYPE_CODE",
        "allow_manual_edit": True,
    },
    # 主数据管理 - 供应链
    {
        "page_code": "master-data-supply-chain-customer",
        "page_name": "客户管理",
        "page_path": "/apps/master-data/supply-chain/customers",
        "code_field": "code",
        "code_field_label": "客户编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "customer",
        "allow_manual_edit": True,
    },
    {
        "page_code": "master-data-supply-chain-supplier",
        "page_name": "供应商管理",
        "page_path": "/apps/master-data/supply-chain/suppliers",
        "code_field": "code",
        "code_field_label": "供应商编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": True,
        "rule_code": "supplier",
        "allow_manual_edit": True,
    },
    # 主数据管理 - 绩效管理
    {
        "page_code": "master-data-performance-skill",
        "page_name": "技能管理",
        "page_path": "/apps/master-data/performance/skills",
        "code_field": "code",
        "code_field_label": "技能编码",
        "module": "主数据管理",
        "module_icon": "database",
        "auto_generate": False,
    },
    
    # ==================== 快格轻制造 APP ====================
    # 快格轻制造 - 生产执行
    {
        "page_code": "kuaizhizao-production-work-order",
        "page_name": "工单管理",
        "page_path": "/apps/kuaizhizao/production-execution/work-orders",
        "code_field": "code",
        "code_field_label": "工单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "WORK_ORDER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-production-rework-order",
        "page_name": "返工单",
        "page_path": "/apps/kuaizhizao/production-execution/rework-orders",
        "code_field": "code",
        "code_field_label": "返工单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "REWORK_ORDER_CODE",
        "allow_manual_edit": True,
        "code_rule_description": "返工单编码规则，格式：FR + 产品线码 + 两位年 + 3位流水（按产品线隔离）",
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-production-packing-binding",
        "page_name": "装箱绑定",
        "page_path": "/apps/kuaizhizao/production-execution/packing-binding",
        "code_field": "box_no",
        "code_field_label": "箱号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        # 与行业插件「装箱箱号」共用同一 rule_code，避免另建 PACKING_BINDING_BOX_CODE
        "rule_code": "INDUSTRY_PACKING_BOX",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-rework-position-plan-template",
        "page_name": "返工排位策划模板",
        "page_path": "/apps/kuaizhizao/production-execution/rework-position-plan-templates",
        "code_field": "template_code",
        "code_field_label": "模板编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "REWORK_POSITION_PLAN_TEMPLATE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-production-daily-template",
        "page_name": "生产日报模板",
        "page_path": "/apps/kuaizhizao/production-execution/production-daily-templates",
        "code_field": "template_code",
        "code_field_label": "模板编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PRODUCTION_DAILY_TEMPLATE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-production-daily",
        "page_name": "生产日报",
        "page_path": "/apps/kuaizhizao/production-execution/production-daily-reports",
        "code_field": "code",
        "code_field_label": "日报单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PRODUCTION_DAILY_REPORT_CODE",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-label-model-config",
        "page_name": "标签型号配置",
        "page_path": "/apps/kuaizhizao/production-execution/label-station",
        "code_field": "model_code",
        "code_field_label": "型号编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "LABEL_MODEL_CONFIG_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-label-station",
        "page_name": "标签工位",
        "page_path": "/apps/kuaizhizao/production-execution/label-station",
        "code_field": "station_code",
        "code_field_label": "工位编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "LABEL_STATION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-label-station-box",
        "page_name": "标签工位箱号",
        "page_path": "/apps/kuaizhizao/production-execution/label-station",
        "code_field": "box_no",
        "code_field_label": "箱号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "LABEL_STATION_BOX_CODE",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-label-station-job",
        "page_name": "标签打印任务号",
        "page_path": "/apps/kuaizhizao/production-execution/label-station",
        "code_field": "print_job_code",
        "code_field_label": "任务号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "LABEL_STATION_JOB_CODE",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-production-outsource-order",
        "page_name": "委外单",
        "page_path": "/apps/kuaizhizao/outsource-management/outsource-orders",
        "code_field": "code",
        "code_field_label": "委外单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "OUTSOURCE_ORDER_CODE",
        "allow_manual_edit": True,
    },
    # 快格轻制造 - 采购管理
    {
        "page_code": "kuaizhizao-purchase-order",
        "page_name": "采购订单",
        "page_path": "/apps/kuaizhizao/purchase-management/purchase-orders",
        "code_field": "order_code",
        "code_field_label": "采购订单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PURCHASE_ORDER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-purchase-order-change",
        "page_name": "采购变更单",
        "page_path": "/apps/kuaizhizao/purchase-management/purchase-order-changes",
        "code_field": "change_code",
        "code_field_label": "采购变更单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PURCHASE_ORDER_CHANGE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-purchase-arrival-delay",
        "page_name": "采购到货延期填报",
        "page_path": "/apps/kuaizhizao/purchase-management/arrival-warnings",
        "code_field": "report_code",
        "code_field_label": "延期填报单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PURCHASE_ARRIVAL_DELAY_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-purchase-requisition",
        "page_name": "采购申请",
        "page_path": "/apps/kuaizhizao/purchase-management/purchase-requisitions",
        "code_field": "requisition_code",
        "code_field_label": "采购申请编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PURCHASE_REQUISITION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-payment-application",
        "page_name": "付款申请",
        "page_path": "/apps/kuaizhizao/purchase-management/payment-applications",
        "code_field": "application_code",
        "code_field_label": "申请单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PAYMENT_APPLICATION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-purchase-inquiry",
        "page_name": "采购询价单",
        "page_path": "/apps/kuaizhizao/purchase-management/purchase-inquiries",
        "code_field": "inquiry_code",
        "code_field_label": "询价单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PURCHASE_INQUIRY_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-purchase-receipt",
        "page_name": "采购入库",
        "page_path": "/apps/kuaizhizao/warehouse-management/inbound",
        "code_field": "receipt_code",
        "code_field_label": "采购收货单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PURCHASE_RECEIPT_CODE",
        "allow_manual_edit": True,
    },
    # 快格轻制造 - 销售管理
    {
        "page_code": "kuaizhizao-quotation",
        "page_name": "报价单",
        "page_path": "/apps/kuaizhizao/sales-management/quotations",
        "code_field": "quotation_code",
        "seq_sync_code_field": "quotation_series_code",
        "code_field_label": "报价单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QUOTATION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-sales-review",
        "page_name": "订单评审",
        "page_path": "/apps/kuaizhizao/sales-management/sales-reviews",
        "code_field": "review_code",
        "code_field_label": "评审单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SALES_REVIEW_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-sales-contract",
        "page_name": "销售合同",
        "page_path": "/apps/kuaizhizao/sales-management/sales-contracts",
        "code_field": "contract_code",
        "code_field_label": "合同编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "KUAIZHIZAO_SALES_CONTRACT",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-sales-contract-change",
        "page_name": "销售合同变更",
        "page_path": "/apps/kuaizhizao/sales-management/sales-contracts",
        "code_field": "change_code",
        "code_field_label": "合同变更编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "KUAIZHIZAO_SALES_CONTRACT_CHANGE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-sales-order",
        "page_name": "销售订单",
        "page_path": "/apps/kuaizhizao/sales-management/sales-orders",
        "code_field": "order_code",
        "code_field_label": "销售订单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SALES_ORDER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-sales-order-change",
        "page_name": "销售变更单",
        "page_path": "/apps/kuaizhizao/sales-management/sales-order-changes",
        "code_field": "change_code",
        "code_field_label": "销售变更单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SALES_ORDER_CHANGE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-sales-delivery",
        "page_name": "销售发货",
        "page_path": "/apps/kuaizhizao/warehouse-management/outbound",
        "code_field": "delivery_code",
        "code_field_label": "销售发货单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SALES_DELIVERY_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-delivery-notice",
        "page_name": "送货单",
        "page_path": "/apps/kuaizhizao/warehouse-management/delivery-notes",
        "code_field": "notice_code",
        "code_field_label": "送货单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "DELIVERY_NOTICE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-freight-order",
        "page_name": "货运单",
        "page_path": "/apps/kuaizhizao/logistics-management/freight-orders",
        "code_field": "order_code",
        "code_field_label": "货运单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "FREIGHT_ORDER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-freight-bill",
        "page_name": "运费单",
        "page_path": "/apps/kuaizhizao/logistics-management/freight-bills",
        "code_field": "bill_code",
        "code_field_label": "运费单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "FREIGHT_BILL_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-logistics-carrier",
        "page_name": "承运商",
        "page_path": "/apps/kuaizhizao/logistics-management/carriers",
        "code_field": "code",
        "code_field_label": "承运商编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "LOGISTICS_CARRIER_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-logistics-driver",
        "page_name": "驾驶员",
        "page_path": "/apps/kuaizhizao/logistics-management/drivers",
        "code_field": "code",
        "code_field_label": "驾驶员编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "DRIVER_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-shipment-notice",
        "page_name": "发货通知单",
        "page_path": "/apps/kuaizhizao/sales-management/shipment-notices",
        "code_field": "notice_code",
        "code_field_label": "发货通知单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SHIPMENT_NOTICE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-receipt-notice",
        "page_name": "收货通知单",
        "page_path": "/apps/kuaizhizao/purchase-management/receipt-notices",
        "code_field": "notice_code",
        "code_field_label": "收货通知单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "RECEIPT_NOTICE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-production-inbound-notice",
        "page_name": "入库通知",
        "page_path": "/apps/kuaizhizao/production-execution/production-inbound-notices",
        "code_field": "notice_code",
        "code_field_label": "入库通知单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PRODUCTION_INBOUND_NOTICE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-sales-forecast",
        "page_name": "销售预测",
        "page_path": "/apps/kuaizhizao/sales-management/sales-forecasts",
        "code_field": "forecast_code",
        "code_field_label": "销售预测编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SALES_FORECAST_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-demand-plan",
        "page_name": "需求计划",
        "page_path": "/apps/kuaizhizao/plan-management/demand-management",
        "code_field": "demand_code",
        "code_field_label": "需求计划编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "DEMAND_PLAN_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-demand-computation",
        "page_name": "需求计算",
        "page_path": "/apps/kuaizhizao/plan-management/demand-computation",
        "code_field": "computation_code",
        "code_field_label": "需求计算编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "DEMAND_COMPUTATION_CODE",
        "allow_manual_edit": True,
    },
    # 快格轻制造 - 仓储管理
    {
        "page_code": "kuaizhizao-warehouse-inbound",
        "page_name": "生产领料",
        "page_path": "/apps/kuaizhizao/warehouse-management/inbound",
        "code_field": "picking_code",
        "code_field_label": "领料单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PRODUCTION_PICKING_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-production-return",
        "page_name": "生产退料",
        "page_path": "/apps/kuaizhizao/warehouse-management/production-returns",
        "code_field": "return_code",
        "code_field_label": "退料单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PRODUCTION_RETURN_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-other-inbound",
        "page_name": "其他入库",
        "page_path": "/apps/kuaizhizao/warehouse-management/other-inbound",
        "code_field": "inbound_code",
        "code_field_label": "入库单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "OTHER_INBOUND_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-customer-material-registration",
        "page_name": "代工来料",
        "page_path": "/apps/kuaizhizao/warehouse-management/customer-material-registration",
        "code_field": "registration_code",
        "code_field_label": "代工来料单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "CUSTOMER_MATERIAL_REGISTRATION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-other-outbound",
        "page_name": "其他出库",
        "page_path": "/apps/kuaizhizao/warehouse-management/other-outbound",
        "code_field": "outbound_code",
        "code_field_label": "出库单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "OTHER_OUTBOUND_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-material-borrow",
        "page_name": "借料单",
        "page_path": "/apps/kuaizhizao/warehouse-management/material-borrows",
        "code_field": "borrow_code",
        "code_field_label": "借料单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "MATERIAL_BORROW_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-material-return",
        "page_name": "还料单",
        "page_path": "/apps/kuaizhizao/warehouse-management/material-returns",
        "code_field": "return_code",
        "code_field_label": "还料单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "MATERIAL_RETURN_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-material-call",
        "page_name": "产线叫料",
        "page_path": "/apps/kuaizhizao/warehouse-management/material-calls",
        "code_field": "code",
        "code_field_label": "叫料单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "MATERIAL_CALL_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-assembly-order",
        "page_name": "组装单",
        "page_path": "/apps/kuaizhizao/warehouse-management/assembly-orders",
        "code_field": "code",
        "code_field_label": "组装单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "ASSEMBLY_ORDER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-assembly-template",
        "page_name": "组装模板",
        "page_path": "/apps/kuaizhizao/warehouse-management/assembly-orders",
        "code_field": "template_code",
        "code_field_label": "组装模板编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "ASSEMBLY_TEMPLATE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-disassembly-order",
        "page_name": "拆卸单",
        "page_path": "/apps/kuaizhizao/warehouse-management/disassembly-orders",
        "code_field": "code",
        "code_field_label": "拆卸单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "DISASSEMBLY_ORDER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-batching-order",
        "page_name": "配料单",
        "page_path": "/apps/kuaizhizao/warehouse-management/batching-center",
        "code_field": "code",
        "code_field_label": "配料单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "BATCHING_ORDER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-stocktaking",
        "page_name": "盘点单",
        "page_path": "/apps/kuaizhizao/warehouse-management/stocktaking",
        "code_field": "code",
        "code_field_label": "盘点单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "STOCKTAKING_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-inventory-transfer",
        "page_name": "调拨单",
        "page_path": "/apps/kuaizhizao/warehouse-management/inventory-transfer",
        "code_field": "code",
        "code_field_label": "调拨单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "INVENTORY_TRANSFER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-inventory-alert",
        "page_name": "库存预警规则",
        "page_path": "/apps/kuaizhizao/warehouse-management/inventory-alert",
        "code_field": "code",
        "code_field_label": "预警规则编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "ALERT_RULE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-finished-goods-inbound",
        "page_name": "成品入库",
        "page_path": "/apps/kuaizhizao/warehouse-management/product-inbound",
        "code_field": "receipt_code",
        "code_field_label": "成品入库单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "FINISHED_GOODS_RECEIPT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-warehouse-semi-finished-inbound",
        "page_name": "半成品入库",
        "page_path": "/apps/kuaizhizao/warehouse-management/product-inbound",
        "code_field": "receipt_code",
        "code_field_label": "半成品入库单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SEMI_FINISHED_GOODS_RECEIPT_CODE",
        "allow_manual_edit": True,
    },
    # 快格轻制造 - 质量管理
    {
        "page_code": "kuaizhizao-quality-incoming-inspection",
        "page_name": "来料检验",
        "page_path": "/apps/kuaizhizao/quality-management/incoming-inspection",
        "code_field": "inspection_code",
        "code_field_label": "来料检验单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "INCOMING_INSPECTION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-process-inspection",
        "page_name": "过程检验",
        "page_path": "/apps/kuaizhizao/quality-management/process-inspection",
        "code_field": "inspection_code",
        "code_field_label": "过程检验单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PROCESS_INSPECTION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-inspection-item",
        "page_name": "质检项",
        "page_path": "/apps/kuaizhizao/quality-management/inspection-items",
        "code_field": "item_code",
        "code_field_label": "质检项编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QUALITY_INSPECTION_ITEM_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-quality-inspection-plan",
        "page_name": "质检方案",
        "page_path": "/apps/kuaizhizao/quality-management/inspection-plans",
        "code_field": "plan_code",
        "code_field_label": "质检方案编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "INSPECTION_PLAN_CODE",
        "allow_manual_edit": True,
        "available_fields": [
            {
                "field_name": "plan_type",
                "field_label": "方案类型",
                "field_type": "string",
                "description": "方案类型内部枚举（incoming/outsource/process/finished/outbound/patrol）"
            },
            {
                "field_name": "plan_type_code",
                "field_label": "方案类型短码",
                "field_type": "string",
                "description": "编号段推荐字段：IQC/OSQC/IPQC/FQC/OQC/PATROL（与 plan_type 成对注入，勿与 plan_type 混用）"
            },
            {
                "field_name": "material_code",
                "field_label": "物料编码",
                "field_type": "string",
                "description": "适用物料编码"
            }
        ]
    },
    {
        "page_code": "kuaizhizao-quality-finished-goods-inspection",
        "page_name": "成品检验",
        "page_path": "/apps/kuaizhizao/quality-management/finished-goods-inspection",
        "code_field": "inspection_code",
        "code_field_label": "成品检验单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "FINISHED_GOODS_INSPECTION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-oqc-inspection",
        "page_name": "出货检验",
        "page_path": "/apps/kuaizhizao/quality-management/oqc-inspection",
        "code_field": "inspection_code",
        "code_field_label": "出货检验单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "OQC_INSPECTION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-outsource-inspection",
        "page_name": "委外检验",
        "page_path": "/apps/kuaizhizao/quality-management/outsource-inspection",
        "code_field": "inspection_code",
        "code_field_label": "委外检验单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "OUTSOURCE_INSPECTION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-quality-patrol",
        "page_name": "质量巡检",
        "page_path": "/apps/kuaizhizao/quality-management/quality-patrol",
        "code_field": "inspection_code",
        "code_field_label": "质量巡检单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QUALITY_PATROL_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-eight-d-report",
        "page_name": "8D报告",
        "page_path": "/apps/kuaizhizao/quality-management/eight-d-reports",
        "code_field": "report_code",
        "code_field_label": "8D报告编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EIGHT_D_REPORT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-complaint",
        "page_name": "质量投诉",
        "page_path": "/apps/kuaizhizao/quality-management/quality-complaints",
        "code_field": "code",
        "code_field_label": "投诉单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QUALITY_COMPLAINT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-complaint-iqc",
        "page_name": "IQC来料投诉单号",
        "page_path": "/apps/kuaizhizao/quality-management/quality-complaints",
        "code_field": "code",
        "code_field_label": "投诉单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QUALITY_COMPLAINT_IQC_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-complaint-line",
        "page_name": "产线来料投诉单号",
        "page_path": "/apps/kuaizhizao/quality-management/quality-complaints",
        "code_field": "code",
        "code_field_label": "投诉单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QUALITY_COMPLAINT_LINE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-complaint-pqc",
        "page_name": "PQC投诉单号",
        "page_path": "/apps/kuaizhizao/quality-management/quality-complaints",
        "code_field": "code",
        "code_field_label": "投诉单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QUALITY_COMPLAINT_PQC_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-complaint-oqc",
        "page_name": "OQC投诉单号",
        "page_path": "/apps/kuaizhizao/quality-management/quality-complaints",
        "code_field": "code",
        "code_field_label": "投诉单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QUALITY_COMPLAINT_OQC_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-complaint-customer",
        "page_name": "客户投诉单号",
        "page_path": "/apps/kuaizhizao/quality-management/quality-complaints",
        "code_field": "code",
        "code_field_label": "投诉单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QUALITY_COMPLAINT_CUSTOMER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-supplier-eval",
        "page_name": "供应商评价",
        "page_path": "/apps/kuaizhizao/quality-management/supplier-evaluations",
        "code_field": "code",
        "code_field_label": "评价单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SUPPLIER_EVALUATION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-supplier-eval-template",
        "page_name": "供应商评价模板",
        "page_path": "/apps/kuaizhizao/quality-management/supplier-evaluations",
        "code_field": "code",
        "code_field_label": "模板编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SUPPLIER_EVAL_TEMPLATE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-supplier-eval-plan",
        "page_name": "供应商评价计划",
        "page_path": "/apps/kuaizhizao/quality-management/supplier-evaluations",
        "code_field": "code",
        "code_field_label": "计划编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SUPPLIER_EVAL_PLAN_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-system-document",
        "page_name": "体系文件",
        "page_path": "/apps/kuaizhizao/quality-management/system-documents",
        "code_field": "document_code",
        "code_field_label": "体系文件编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QMS_SYSTEM_DOCUMENT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-internal-audit",
        "page_name": "内部审核",
        "page_path": "/apps/kuaizhizao/quality-management/internal-audits",
        "code_field": "audit_code",
        "code_field_label": "内审编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QMS_INTERNAL_AUDIT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-corrective-action",
        "page_name": "纠正预防",
        "page_path": "/apps/kuaizhizao/quality-management/corrective-actions",
        "code_field": "action_code",
        "code_field_label": "纠正预防编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QMS_CORRECTIVE_ACTION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-objective",
        "page_name": "质量目标",
        "page_path": "/apps/kuaizhizao/quality-management/quality-objectives",
        "code_field": "objective_code",
        "code_field_label": "质量目标编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QMS_QUALITY_OBJECTIVE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-external-audit",
        "page_name": "外审",
        "page_path": "/apps/kuaizhizao/quality-management/external-audits",
        "code_field": "audit_code",
        "code_field_label": "外审编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QMS_EXTERNAL_AUDIT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-nonconformity-report",
        "page_name": "不符合报告",
        "page_path": "/apps/kuaizhizao/quality-management/nonconformity-reports",
        "code_field": "report_code",
        "code_field_label": "不符合报告编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QMS_NONCONFORMITY_REPORT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-management-review",
        "page_name": "管理评审",
        "page_path": "/apps/kuaizhizao/quality-management/management-reviews",
        "code_field": "review_code",
        "code_field_label": "管理评审编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "QMS_MANAGEMENT_REVIEW_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-fai-order",
        "page_name": "FAI首件检验",
        "page_path": "/apps/kuaizhizao/quality-management/fai-orders",
        "code_field": "fai_code",
        "code_field_label": "FAI编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "FAI_ORDER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-drawing-balloon-sheet",
        "page_name": "图纸气泡标注",
        "page_path": "/apps/kuaizhizao/quality-management/drawing-balloon-sheets",
        "code_field": "sheet_code",
        "code_field_label": "标注单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "DRAWING_BALLOON_SHEET_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-defect-record",
        "page_name": "不合格品记录",
        "page_path": "/apps/kuaizhizao/quality-management/nonconforming-ledger",
        "code_field": "code",
        "code_field_label": "不合格品记录编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "DEFECT_RECORD_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-quality-scrap-record",
        "page_name": "报废记录",
        "page_path": "/apps/kuaizhizao/production-execution/reporting",
        "code_field": "code",
        "code_field_label": "报废单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SCRAP_RECORD_CODE",
        "allow_manual_edit": True,
    },
    # 快格轻制造 - 计划管理
    # 快格轻制造 - 采购管理（补充）
    {
        "page_code": "kuaizhizao-purchase-return",
        "page_name": "采购退货",
        "page_path": "/apps/kuaizhizao/purchase-management/purchase-returns",
        "code_field": "return_code",
        "code_field_label": "采购退货单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "PURCHASE_RETURN_CODE",
        "allow_manual_edit": True,
    },
    # 快格轻制造 - 销售管理（补充）
    {
        "page_code": "kuaizhizao-sales-return",
        "page_name": "销售退货",
        "page_path": "/apps/kuaizhizao/sales-management/sales-returns",
        "code_field": "return_code",
        "code_field_label": "销售退货单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "SALES_RETURN_CODE",
        "allow_manual_edit": True,
    },
    # 快格轻制造 - 计量器具台账（与设备共用 EQUIPMENT_CODE / Equipment 表，须排在设备页之前以免覆盖序号校准实体）
    {
        "page_code": "kuaizhizao-equipment-management-measuring-instruments",
        "page_name": "计量器具台账",
        "page_path": "/apps/kuaizhizao/equipment-management/measuring-instruments",
        "code_field": "code",
        "code_field_label": "器具编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EQUIPMENT_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    # 快格轻制造 - 设备管理（EQ+4位流水）
    {
        "page_code": "kuaizhizao-equipment-management-equipment",
        "page_name": "设备管理",
        "page_path": "/apps/kuaizhizao/equipment-management/equipment",
        "code_field": "code",
        "code_field_label": "设备编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EQUIPMENT_CODE",
        "allow_manual_edit": True,
        "skip_date": True,  # 设备：EQ+4位流水，不含日期
    },
    # 快格轻制造 - 模具管理（MOLD+4位流水）
    {
        "page_code": "kuaizhizao-equipment-management-mold",
        "page_name": "模具管理",
        "page_path": "/apps/kuaizhizao/equipment-management/molds",
        "code_field": "code",
        "code_field_label": "模具编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "MOLD_CODE",
        "allow_manual_edit": True,
        "skip_date": True,  # 模具：MOLD+4位流水，不含日期
    },
    # 快格轻制造 - 工装台账（TOOL+4位流水）
    {
        "page_code": "kuaizhizao-equipment-management-tool",
        "page_name": "工装台账",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-ledger",
        "code_field": "code",
        "code_field_label": "工装编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "TOOL_CODE",
        "allow_manual_edit": True,
        "skip_date": True,  # 工装：TOOL+4位流水，不含日期
    },
    # 快格轻制造 - 设备工装验收（YS+日期+流水）
    {
        "page_code": "kuaizhizao-equipment-management-acceptance",
        "page_name": "设备工装验收",
        "page_path": "/apps/kuaizhizao/equipment-management/equipment-acceptances",
        "code_field": "acceptance_no",
        "code_field_label": "验收单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EQUIPMENT_ACCEPTANCE_CODE",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-equipment-line-rebind",
        "page_name": "设备换线绑定",
        "page_path": "/apps/kuaizhizao/equipment-management/equipment-line-rebinds",
        "code_field": "document_no",
        "code_field_label": "换线单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EQUIPMENT_LINE_REBIND_CODE",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-equipment-inspection-item",
        "page_name": "点检项",
        "page_path": "/apps/kuaizhizao/equipment-management/inspection-items",
        "code_field": "code",
        "code_field_label": "点检项编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EQUIPMENT_INSPECTION_ITEM_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-equipment-inspection-scheme",
        "page_name": "点检方案",
        "page_path": "/apps/kuaizhizao/equipment-management/inspection-schemes",
        "code_field": "code",
        "code_field_label": "点检方案编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EQUIPMENT_INSPECTION_SCHEME_CODE",
        "allow_manual_edit": True,
        "skip_date": True,  # 点检方案：DJFA+4位流水，不含日期
    },
    {
        "page_code": "kuaizhizao-equipment-maintenance-item",
        "page_name": "保养项",
        "page_path": "/apps/kuaizhizao/equipment-management/maintenance-items",
        "code_field": "code",
        "code_field_label": "保养项编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EQUIPMENT_MAINTENANCE_ITEM_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-equipment-maintenance-scheme",
        "page_name": "保养方案",
        "page_path": "/apps/kuaizhizao/equipment-management/maintenance-schemes",
        "code_field": "code",
        "code_field_label": "保养方案编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EQUIPMENT_MAINTENANCE_SCHEME_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-equipment-patrol-route",
        "page_name": "巡检路线",
        "page_path": "/apps/kuaizhizao/equipment-management/patrol-routes",
        "code_field": "code",
        "code_field_label": "巡检路线编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "EQUIPMENT_PATROL_ROUTE_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-mold-maintenance-item",
        "page_name": "模具保养项",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-maintenance-items",
        "code_field": "code",
        "code_field_label": "模具保养项编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "MOLD_MAINTENANCE_ITEM_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-mold-maintenance-scheme",
        "page_name": "模具保养方案",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-maintenance-schemes",
        "code_field": "code",
        "code_field_label": "模具保养方案编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "MOLD_MAINTENANCE_SCHEME_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-mold-repair-item",
        "page_name": "模具维修项",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-repair-items",
        "code_field": "code",
        "code_field_label": "模具维修项编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "MOLD_REPAIR_ITEM_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-mold-repair-scheme",
        "page_name": "模具维修方案",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-repair-schemes",
        "code_field": "code",
        "code_field_label": "模具维修方案编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "MOLD_REPAIR_SCHEME_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-tool-maintenance-item",
        "page_name": "工装保养项",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-maintenance-items",
        "code_field": "code",
        "code_field_label": "工装保养项编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "TOOL_MAINTENANCE_ITEM_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-tool-maintenance-scheme",
        "page_name": "工装保养方案",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-maintenance-schemes",
        "code_field": "code",
        "code_field_label": "工装保养方案编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "TOOL_MAINTENANCE_SCHEME_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-tool-repair-item",
        "page_name": "工装修修项",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-repair-items",
        "code_field": "code",
        "code_field_label": "工装修修项编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "TOOL_REPAIR_ITEM_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-tool-repair-scheme",
        "page_name": "工装修修方案",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-repair-schemes",
        "code_field": "code",
        "code_field_label": "工装修修方案编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "TOOL_REPAIR_SCHEME_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "kuaizhizao-equipment-spot-check",
        "page_name": "设备点检",
        "page_path": "/apps/kuaizhizao/equipment-management/spot-checks",
        "code_field": "document_no",
        "code_field_label": "点检单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "equipment_spot_check_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-equipment-route-patrol",
        "page_name": "路线巡检",
        "page_path": "/apps/kuaizhizao/equipment-management/route-patrols",
        "code_field": "document_no",
        "code_field_label": "巡检单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "equipment_route_patrol_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-equipment-fault",
        "page_name": "报修维修",
        "page_path": "/apps/kuaizhizao/equipment-management/equipment-faults",
        "code_field": "fault_no",
        "code_field_label": "故障单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "equipment_fault_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-equipment-repair",
        "page_name": "维修台账",
        "page_path": "/apps/kuaizhizao/equipment-management/equipment-repairs",
        "code_field": "repair_no",
        "code_field_label": "维修单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "equipment_repair_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-maintenance-plan",
        "page_name": "维护保养计划",
        "page_path": "/apps/kuaizhizao/equipment-management/maintenance-plans",
        "code_field": "plan_no",
        "code_field_label": "计划编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "maintenance_plan_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-maintenance-execution",
        "page_name": "保养执行记录",
        "page_path": "/apps/kuaizhizao/equipment-management/maintenance-executions",
        "code_field": "execution_no",
        "code_field_label": "执行编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "maintenance_execution_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-equipment-scrap",
        "page_name": "设备报废",
        "page_path": "/apps/kuaizhizao/equipment-management/equipment-scrap",
        "code_field": "application_no",
        "code_field_label": "报废申请单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "equipment_scrap_application_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-equipment-transfer",
        "page_name": "设备调拨",
        "page_path": "/apps/kuaizhizao/equipment-management/equipment-transfers",
        "code_field": "application_no",
        "code_field_label": "调拨申请单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "equipment_transfer_application_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-mold-trial",
        "page_name": "模具试模",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-trials",
        "code_field": "document_no",
        "code_field_label": "试模单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "mold_trial_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-mold-borrow",
        "page_name": "模具领用",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-borrows",
        "code_field": "document_no",
        "code_field_label": "领用单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "mold_borrow_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-mold-return",
        "page_name": "模具归还",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-returns",
        "code_field": "document_no",
        "code_field_label": "归还单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "mold_return_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-mold-maintenance",
        "page_name": "模具保养",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-maintenances",
        "code_field": "document_no",
        "code_field_label": "保养单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "mold_maintenance_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-mold-repair",
        "page_name": "模具维修",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-repairs",
        "code_field": "document_no",
        "code_field_label": "维修单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "mold_repair_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-mold-scrap",
        "page_name": "模具报废",
        "page_path": "/apps/kuaizhizao/equipment-management/mold-scrap-applications",
        "code_field": "application_no",
        "code_field_label": "报废申请单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "mold_scrap_application_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-tool-borrow",
        "page_name": "工装领用",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-borrows",
        "code_field": "document_no",
        "code_field_label": "领用单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "tool_borrow_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-tool-return",
        "page_name": "工装归还",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-returns",
        "code_field": "document_no",
        "code_field_label": "归还单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "tool_return_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-tool-maintenance",
        "page_name": "工装保养",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-maintenances",
        "code_field": "document_no",
        "code_field_label": "保养单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "tool_maintenance_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-tool-repair",
        "page_name": "工装维修",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-repairs",
        "code_field": "document_no",
        "code_field_label": "维修单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "tool_repair_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-tool-calibration",
        "page_name": "工装校准",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-calibrations",
        "code_field": "document_no",
        "code_field_label": "校准单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "tool_calibration_code",
        "allow_manual_edit": False,
    },
    {
        "page_code": "kuaizhizao-tool-scrap",
        "page_name": "工装报废",
        "page_path": "/apps/kuaizhizao/equipment-management/tool-scrap-applications",
        "code_field": "application_no",
        "code_field_label": "报废申请单号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "tool_scrap_application_code",
        "allow_manual_edit": False,
    },
    # 快格轻制造 - 生产执行（补充）
    {
        "page_code": "kuaizhizao-production-outsource-work-order",
        "page_name": "委外工单",
        "page_path": "/apps/kuaizhizao/outsource-management/outsource-work-orders",
        "code_field": "code",
        "code_field_label": "委外工单编码",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "OUTSOURCE_WORK_ORDER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-production-outsource-material-receipt",
        "page_name": "委外收货",
        "page_path": "/apps/kuaizhizao/outsource-management/outsource-receipt",
        "code_field": "code",
        "code_field_label": "委外收货单编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "OUTSOURCE_MATERIAL_RECEIPT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-production-outsource-material-return",
        "page_name": "委外退料",
        "page_path": "/apps/kuaizhizao/outsource-management/outsource-material-return",
        "code_field": "code",
        "code_field_label": "委外退料单编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "OUTSOURCE_MATERIAL_RETURN_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-production-outsource-product-return",
        "page_name": "委外退货",
        "page_path": "/apps/kuaizhizao/outsource-management/outsource-product-return",
        "code_field": "code",
        "code_field_label": "委外退货单编号",
        "module": "快格轻制造",
        "module_icon": "tool",
        "auto_generate": True,
        "rule_code": "OUTSOURCE_PRODUCT_RETURN_CODE",
        "allow_manual_edit": True,
    },
    # 系统配置 — 用户管理（导入用户时自动创建部门/职位/角色）
    {
        "page_code": "system-department",
        "page_name": "部门管理",
        "page_path": "/system/departments",
        "code_field": "code",
        "code_field_label": "部门代码",
        "module": "系统配置",
        "module_icon": "setting",
        "auto_generate": True,
        "rule_code": "DEPARTMENT_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "system-position",
        "page_name": "职位管理",
        "page_path": "/system/positions",
        "code_field": "code",
        "code_field_label": "职位代码",
        "module": "系统配置",
        "module_icon": "setting",
        "auto_generate": True,
        "rule_code": "POSITION_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    {
        "page_code": "system-role",
        "page_name": "角色管理",
        "page_path": "/system/roles",
        "code_field": "code",
        "code_field_label": "角色代码",
        "module": "系统配置",
        "module_icon": "setting",
        "auto_generate": True,
        "rule_code": "ROLE_CODE",
        "allow_manual_edit": True,
        "skip_date": True,
    },
    # 轻管理会计 - 财务协同
    {
        "page_code": "kuaicaiwu-finance-receivable",
        "page_name": "应收账款",
        "page_path": "/apps/kuaicaiwu/finance-management/receivables",
        "code_field": "receivable_code",
        "code_field_label": "应收单编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "RECEIVABLE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-payable",
        "page_name": "应付账款",
        "page_path": "/apps/kuaicaiwu/finance-management/payables",
        "code_field": "payable_code",
        "code_field_label": "应付单编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "PAYABLE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-receipt",
        "page_name": "收款单",
        "page_path": "/apps/kuaicaiwu/finance-management/receipts",
        "code_field": "receipt_code",
        "code_field_label": "收款单编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "RECEIPT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-payment",
        "page_name": "付款单",
        "page_path": "/apps/kuaicaiwu/finance-management/payments",
        "code_field": "payment_code",
        "code_field_label": "付款单编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "PAYMENT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-receipt-refund",
        "page_name": "收款退款",
        "page_path": "/apps/kuaicaiwu/finance-management/receipt-refunds",
        "code_field": "receipt_code",
        "code_field_label": "收款退款编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "RECEIPT_REFUND_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-payment-refund",
        "page_name": "付款退款",
        "page_path": "/apps/kuaicaiwu/finance-management/payment-refunds",
        "code_field": "payment_code",
        "code_field_label": "付款退款编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "PAYMENT_REFUND_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-fund-transfer",
        "page_name": "资金调拨",
        "page_path": "/apps/kuaizhizao/finance-management/fund-transfers",
        "code_field": "transfer_code",
        "code_field_label": "资金调拨单号",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "FUND_TRANSFER_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-other-income",
        "page_name": "其他费用收入",
        "page_path": "/apps/kuaizhizao/finance-management/other-incomes",
        "code_field": "income_code",
        "code_field_label": "其他费用收入单号",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "OTHER_INCOME_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-other-expense",
        "page_name": "其他费用支出",
        "page_path": "/apps/kuaizhizao/finance-management/other-expenses",
        "code_field": "expense_code",
        "code_field_label": "其他费用支出单号",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "OTHER_EXPENSE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-other-expense-application",
        "page_name": "其他费用支出申请",
        "page_path": "/apps/kuaizhizao/finance-management/other-expense-applications",
        "code_field": "application_code",
        "code_field_label": "其他费用支出申请单号",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "OTHER_EXPENSE_APPLICATION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-purchase-invoice",
        "page_name": "进项发票",
        "page_path": "/apps/kuaicaiwu/finance-management/purchase-invoices",
        "code_field": "invoice_code",
        "code_field_label": "进项发票编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "PURCHASE_INVOICE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-sales-invoice",
        "page_name": "销售发票",
        "page_path": "/apps/kuaicaiwu/finance-management/sales-invoices",
        "code_field": "invoice_code",
        "code_field_label": "销售发票编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "SALES_INVOICE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-settlement",
        "page_name": "核销",
        "page_path": "/apps/kuaicaiwu/finance-management/settlement",
        "code_field": "settlement_code",
        "code_field_label": "核销单编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "SETTLEMENT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-finance-partner-statement",
        "page_name": "往来对账",
        "page_path": "/apps/kuaicaiwu/finance-management/partner-statements",
        "code_field": "statement_code",
        "code_field_label": "对账单编码",
        "module": "轻管理会计",
        "module_icon": "account-book",
        "auto_generate": True,
        "rule_code": "PARTNER_STATEMENT_CODE",
        "allow_manual_edit": True,
    },
    # 轻管理会计 - 成本管理
    {
        "page_code": "kuaicaiwu-cost-calculations",
        "page_name": "产品成本核算",
        "page_path": "/apps/kuaicaiwu/cost-management/cost-calculations",
        "code_field": "calculation_no",
        "code_field_label": "核算单号",
        "module": "轻管理会计",
        "module_icon": "calculator",
        "auto_generate": True,
        "rule_code": "COST_CALCULATION_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaicaiwu-cost-rules",
        "page_name": "成本核算规则",
        "page_path": "/apps/kuaicaiwu/cost-management/cost-rules",
        "code_field": "code",
        "code_field_label": "规则编码",
        "module": "轻管理会计",
        "module_icon": "calculator",
        "auto_generate": True,
        "rule_code": "COST_RULE_CODE",
        "allow_manual_edit": True,
    },
    # ==================== 快研发 APP ====================
    {
        "page_code": "kuaiplm-rd-project",
        "page_name": "研发项目",
        "page_path": "/apps/kuaiplm/rd-projects",
        "code_field": "project_code",
        "code_field_label": "项目编码",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "RD_PROJECT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-delivery-project",
        "page_name": "交付项目",
        "page_path": "/apps/kuaizhizao/delivery-project/projects",
        "code_field": "project_code",
        "code_field_label": "项目编码",
        "module": "快制造",
        "module_icon": "production",
        "auto_generate": True,
        "rule_code": "DELIVERY_PROJECT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-delivery-process-template",
        "page_name": "交付流程模板",
        "page_path": "/apps/kuaizhizao/delivery-project/process-templates",
        "code_field": "template_code",
        "code_field_label": "模板编码",
        "module": "快制造",
        "module_icon": "production",
        "auto_generate": True,
        "rule_code": "DELIVERY_PROCESS_TEMPLATE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-delivery-node-report",
        "page_name": "节点汇报",
        "page_path": "/apps/kuaizhizao/delivery-project/node-reports",
        "code_field": "report_code",
        "code_field_label": "汇报单号",
        "module": "快制造",
        "module_icon": "production",
        "auto_generate": True,
        "rule_code": "DELIVERY_NODE_REPORT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaizhizao-delivery-issue",
        "page_name": "交付问题",
        "page_path": "/apps/kuaizhizao/delivery-project/issues",
        "code_field": "issue_code",
        "code_field_label": "问题单号",
        "module": "快制造",
        "module_icon": "production",
        "auto_generate": True,
        "rule_code": "DELIVERY_ISSUE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-rd-requirement",
        "page_name": "研发需求",
        "page_path": "/apps/kuaiplm/phase2/requirements",
        "code_field": "requirement_code",
        "code_field_label": "需求编码",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "RD_REQUIREMENT_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-design-review",
        "page_name": "设计评审",
        "page_path": "/apps/kuaiplm/phase2/design-reviews",
        "code_field": "review_code",
        "code_field_label": "评审编码",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "RD_DESIGN_REVIEW_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-fmea",
        "page_name": "失效分析 (FMEA)",
        "page_path": "/apps/kuaiplm/phase2/fmea",
        "code_field": "fmea_code",
        "code_field_label": "FMEA编码",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "RD_FMEA_CODE",
        "allow_manual_edit": True,
    },
    # ==================== 快研发增量 + 行业插件预留编码（INF-06）====================
    {
        "page_code": "kuaiplm-product-firmware",
        "page_name": "产品固件",
        "page_path": "/apps/kuaiplm/product-firmwares",
        "code_field": "firmware_code",
        "code_field_label": "固件单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_PRODUCT_FIRMWARE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-production-file",
        "page_name": "生产文件中心",
        "page_path": "/apps/kuaiplm/production-files",
        "code_field": "file_code",
        "code_field_label": "文件单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_PRODUCTION_FILE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-trial-flow",
        "page_name": "试流管理",
        "page_path": "/apps/kuaiplm/trial-flows",
        "code_field": "trial_code",
        "code_field_label": "试流单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_TRIAL_FLOW_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-lab-request",
        "page_name": "实验委托",
        "page_path": "/apps/kuaiplm/lab-requests",
        "code_field": "code",
        "code_field_label": "委托单号",
        "module": "快研发",
        "module_icon": "experiment",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_LAB_REQUEST_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-lab-judgment-rule",
        "page_name": "判定规则",
        "page_path": "/apps/kuaiplm/lab-judgment-rules",
        "code_field": "rule_code",
        "code_field_label": "规则编码",
        "module": "快研发",
        "module_icon": "experiment",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_LAB_JUDGMENT_RULE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-annual-lab-plan",
        "page_name": "年度实验计划",
        "page_path": "/apps/kuaiplm/annual-lab-plans",
        "code_field": "plan_code",
        "code_field_label": "计划单号",
        "module": "快研发",
        "module_icon": "experiment",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_ANNUAL_LAB_PLAN_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-project-proposal",
        "page_name": "项目建议",
        "page_path": "/apps/kuaiplm/project-proposals",
        "code_field": "proposal_code",
        "code_field_label": "建议单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_PROJECT_PROPOSAL_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-mold-sample",
        "page_name": "开模打样",
        "page_path": "/apps/kuaiplm/mold-sample-orders",
        "code_field": "order_code",
        "code_field_label": "合同/订单单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_MOLD_SAMPLE_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-prototype-build-sheet",
        "page_name": "样机制作书",
        "page_path": "/apps/kuaiplm/prototype-build-sheets",
        "code_field": "sheet_code",
        "code_field_label": "制作书单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_PROTOTYPE_BUILD_SHEET_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-bom-collab",
        "page_name": "BOM协同",
        "page_path": "/apps/kuaiplm/bom-collaborations",
        "code_field": "collab_code",
        "code_field_label": "协同单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_BOM_COLLAB_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-material-review",
        "page_name": "物料评审",
        "page_path": "/apps/kuaiplm/material-reviews",
        "code_field": "review_code",
        "code_field_label": "评审单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_MATERIAL_REVIEW_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-sample-process",
        "page_name": "样品加工",
        "page_path": "/apps/kuaiplm/sample-process-applications",
        "code_field": "application_code",
        "code_field_label": "申请单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_SAMPLE_PROCESS_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "kuaiplm-ecn",
        "page_name": "工程变更单",
        "page_path": "/apps/kuaiplm/engineering-changes",
        "code_field": "ecn_code",
        "code_field_label": "工程变更单号",
        "module": "快研发",
        "module_icon": "layers",
        "auto_generate": True,
        "rule_code": "KUAI_PLM_ECN_CODE",
        "allow_manual_edit": True,
    },
    {
        "page_code": "industry-rework-fr",
        "page_name": "FR 流程单号",
        "page_path": "/plugins/industry/rework-fr",
        "code_field": "doc_code",
        "code_field_label": "FR 单号",
        "module": "行业插件",
        "module_icon": "layers",
        "auto_generate": False,
        "rule_code": "INDUSTRY_REWORK_FR",
        "allow_manual_edit": True,
    },
    {
        "page_code": "industry-complaint-rc",
        "page_name": "RC 投诉整改单号",
        "page_path": "/plugins/industry/complaint-rc",
        "code_field": "doc_code",
        "code_field_label": "RC 单号",
        "module": "行业插件",
        "module_icon": "layers",
        "auto_generate": False,
        "rule_code": "INDUSTRY_COMPLAINT_RC",
        "allow_manual_edit": True,
    },
    {
        "page_code": "industry-packing-box",
        "page_name": "装箱箱号",
        "page_path": "/plugins/industry/packing-box",
        "code_field": "box_code",
        "code_field_label": "箱号",
        "module": "行业插件",
        "module_icon": "layers",
        # 业务真源在装箱绑定；本页仅作行业插件侧展示入口，共用 INDUSTRY_PACKING_BOX
        "auto_generate": False,
        "rule_code": "INDUSTRY_PACKING_BOX",
        "allow_manual_edit": True,
    },
    {
        "page_code": "industry-label-job",
        "page_name": "标签打印任务号",
        "page_path": "/plugins/industry/label-job",
        "code_field": "job_code",
        "code_field_label": "任务号",
        "module": "行业插件",
        "module_icon": "layers",
        "auto_generate": False,
        "rule_code": "INDUSTRY_LABEL_JOB",
        "allow_manual_edit": True,
    },
]


# ---------------------------------------------------------------------------
# 应用登记：定制应用在 extension_hooks 导入时登记自己的编码规则页面
# ---------------------------------------------------------------------------
_APP_CODE_RULE_PAGES: Dict[str, List[CodeRulePageConfig]] = {}
_APP_FIXED_TEXT_PRESETS: Dict[str, Dict[str, str]] = {}


def _merged_pages(exclude_app: Optional[str] = None) -> List[CodeRulePageConfig]:
    merged: List[CodeRulePageConfig] = list(CODE_RULE_PAGES)
    for app_code, app_pages in _APP_CODE_RULE_PAGES.items():
        if app_code != exclude_app:
            merged.extend(app_pages)
    return merged


def build_rule_code_entity_for_seq_sync(
    pages: Optional[List[CodeRulePageConfig]] = None,
    entity_models: Optional[Dict[str, Tuple[str, str]]] = None,
) -> Dict[str, Tuple[str, str, str]]:
    """
    由编码规则页面 + 实体绑定派生序号校准映射（唯一路径）。

    - 每个 auto_generate 页面必须有 ORM 绑定
    - 校准字段默认取页面 code_field；修订版等场景用 seq_sync_code_field 覆盖

    缺省按「内核 + 已登记应用」的当前全集派生；应用登记前传入候选全集做一致性预检。
    """
    all_pages = _merged_pages() if pages is None else pages
    all_entity_models = merged_entity_models() if entity_models is None else entity_models

    auto_pages: Dict[str, CodeRulePageConfig] = {}
    for page in all_pages:
        rule_code = (page.get("rule_code") or "").strip()
        if not rule_code or not page.get("auto_generate"):
            continue
        auto_pages[rule_code] = page

    missing_entity = sorted(set(auto_pages) - set(all_entity_models))
    if missing_entity:
        raise RuntimeError(
            "编码规则页面已启用 auto_generate，但未配置实体绑定: " + ", ".join(missing_entity)
        )

    orphan_entity = sorted(set(all_entity_models) - set(auto_pages))
    if orphan_entity:
        raise RuntimeError(
            "实体绑定存在无对应 auto_generate 页面的 rule_code（请补页面或删除多余项）: "
            + ", ".join(orphan_entity)
        )

    mapping: Dict[str, Tuple[str, str, str]] = {}
    for rule_code, page in auto_pages.items():
        module_path, class_name = all_entity_models[rule_code]
        sync_field = (page.get("seq_sync_code_field") or page.get("code_field") or "").strip()
        if not sync_field:
            raise RuntimeError(
                f"编码规则 {rule_code} 页面 {page.get('page_code')} 缺少 code_field / seq_sync_code_field"
            )
        mapping[rule_code] = (module_path, class_name, sync_field)
    return mapping


# 规则代码 -> 实体模型（用于序列号校准：从库中取最大已用序号，使新编号为 max+1）
RULE_CODE_ENTITY_FOR_SEQ_SYNC: Dict[str, Tuple[str, str, str]] = build_rule_code_entity_for_seq_sync()


def register_app_code_rule_pages(
    app_code: str,
    pages: List[CodeRulePageConfig],
    *,
    fixed_text_presets: Optional[Dict[str, str]] = None,
    entity_models: Optional[Dict[str, Tuple[str, str]]] = None,
) -> None:
    """登记某个应用自有的编码规则页面、固定字符预设与实体绑定；同一应用重复登记时整体替换。

    校验全部通过后才落登记：page_code / rule_code 不得与内核或其它应用重复；固定字符预设只能指向
    本应用的页面；页面与实体绑定须一一对应（auto_generate 页面必须有 ORM 绑定，绑定不得无对应页面）。
    """
    from core.config.code_rule_entity_models import (
        merged_entity_models,
        store_app_entity_models,
        validate_app_code_rule_entity_models,
    )

    global RULE_CODE_ENTITY_FOR_SEQ_SYNC, _CODE_RULE_PAGE_BY_CODE

    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("编码规则页面登记必须提供 app_code")
    if not pages:
        raise ValueError(f"应用 {owner} 未提供编码规则页面")

    registered: List[CodeRulePageConfig] = []
    page_codes: Set[str] = set()
    rule_codes: Set[str] = set()
    for raw in pages:
        page_code = str(raw.get("page_code") or "").strip()
        rule_code = str(raw.get("rule_code") or "").strip()
        if not page_code or not rule_code:
            raise ValueError(f"应用 {owner} 的编码规则页面须同时提供 page_code 与 rule_code: {raw!r}")
        if page_code in page_codes or rule_code in rule_codes:
            raise ValueError(f"应用 {owner} 的编码规则页面重复: {page_code} / {rule_code}")
        page_codes.add(page_code)
        rule_codes.add(rule_code)
        registered.append({**raw, "app_code": owner})

    presets = {str(k).strip(): str(v).strip() for k, v in (fixed_text_presets or {}).items()}
    stray_presets = sorted(set(presets) - page_codes)
    if stray_presets:
        raise ValueError(f"应用 {owner} 的固定字符预设指向了不属于它的页面: {', '.join(stray_presets)}")

    kernel_page_codes = {str(page.get("page_code")) for page in CODE_RULE_PAGES if page.get("page_code")}
    kernel_rule_codes = {
        str(page.get("rule_code") or "").strip() for page in CODE_RULE_PAGES if page.get("rule_code")
    }
    for other_app, other_pages in _APP_CODE_RULE_PAGES.items():
        if other_app == owner:
            continue
        kernel_page_codes.update(str(page["page_code"]) for page in other_pages)
        kernel_rule_codes.update(str(page["rule_code"]) for page in other_pages)
    dup_pages = sorted(page_codes & kernel_page_codes)
    dup_rules = sorted(rule_codes & kernel_rule_codes)
    if dup_pages or dup_rules:
        raise ValueError(
            f"应用 {owner} 的编码规则页面与已有页面重复: page_code={dup_pages} rule_code={dup_rules}"
        )

    entities = validate_app_code_rule_entity_models(owner, entity_models or {})
    # 先按候选全集预检页面与实体绑定的一一对应，通过后再落登记；
    # 本应用重新登记时上一次的页面与实体不在候选里，否则被替换掉的规则码会留在派生表里
    seq_sync = build_rule_code_entity_for_seq_sync(
        _merged_pages(exclude_app=owner) + registered,
        merged_entity_models(exclude_app=owner) | entities,
    )

    store_app_entity_models(owner, entities)
    _APP_CODE_RULE_PAGES[owner] = registered
    _APP_FIXED_TEXT_PRESETS[owner] = presets
    RULE_CODE_ENTITY_FOR_SEQ_SYNC = seq_sync
    _CODE_RULE_PAGE_BY_CODE = None


def iter_all_code_rule_pages() -> Iterator[CodeRulePageConfig]:
    """内核与全部已登记应用的页面（应用页面带 app_code）。"""
    ensure_dedicated_runtime_hooks_loaded()
    return iter(_merged_pages())


def code_rule_pages_for_apps(installed_app_codes: Iterable[str]) -> List[CodeRulePageConfig]:
    """内核（通用应用）的页面全部返回；应用登记的页面只返回归属应用在 installed_app_codes 里的。"""
    ensure_dedicated_runtime_hooks_loaded()
    installed = {str(code).strip() for code in installed_app_codes if code}
    return [page for page in _merged_pages() if page.get("app_code") is None or page["app_code"] in installed]


def fixed_text_preset_for_page(page_code: str) -> Optional[str]:
    """页面的固定字符预设（拼音缩写）；内核与已登记应用合并查找。"""
    ensure_dedicated_runtime_hooks_loaded()
    key = (page_code or "").strip()
    if key in PAGE_CODE_TO_FIXED_TEXT_PRESET:
        return PAGE_CODE_TO_FIXED_TEXT_PRESET[key]
    for app_presets in _APP_FIXED_TEXT_PRESETS.values():
        if key in app_presets:
            return app_presets[key]
    return None


def fixed_text_presets_for_apps(installed_app_codes: Iterable[str]) -> Dict[str, str]:
    """按租户已安装应用取固定字符预设：内核的全部返回，应用登记的只返回已安装应用的。"""
    ensure_dedicated_runtime_hooks_loaded()
    installed = {str(code).strip() for code in installed_app_codes if code}
    merged: Dict[str, str] = dict(PAGE_CODE_TO_FIXED_TEXT_PRESET)
    for app_code, app_presets in _APP_FIXED_TEXT_PRESETS.items():
        if app_code in installed:
            merged.update(app_presets)
    return merged


def get_seq_sync_entity_for_rule(rule_code: str) -> Optional[Tuple[str, str, str]]:
    """按 rule_code 获取 (module_path, model_class, code_field)。"""
    if not rule_code:
        return None
    key = rule_code.strip()
    if key in RULE_CODE_ENTITY_FOR_SEQ_SYNC:
        return RULE_CODE_ENTITY_FOR_SEQ_SYNC[key]
    return None


_CODE_RULE_PAGE_BY_CODE: Optional[Dict[str, Dict[str, Any]]] = None


def get_page_config_by_code(page_code: str) -> Optional[CodeRulePageConfig]:
    """按 page_code 查找页面编码规则静态配置（含已登记应用的页面）。"""
    global _CODE_RULE_PAGE_BY_CODE
    if _CODE_RULE_PAGE_BY_CODE is None:
        ensure_dedicated_runtime_hooks_loaded()
        _CODE_RULE_PAGE_BY_CODE = {
            str(page.get("page_code")): page
            for page in _merged_pages()
            if page.get("page_code")
        }
    return _CODE_RULE_PAGE_BY_CODE.get(page_code)


def get_canonical_rule_code(page_code: str) -> Optional[str]:
    """
    功能页在 manifest 中声明的唯一 rule_code（单据编码规则真源）。
    未配置 rule_code 的页面返回 None（如仅手填编码的页面）。
    """
    page = get_page_config_by_code(page_code)
    if not page:
        return None
    rule_code = page.get("rule_code")
    if not rule_code or not str(rule_code).strip():
        return None
    return str(rule_code).strip()


def get_rule_code_to_page_code() -> Dict[str, str]:
    """
    rule_code → page_code（由全部编码规则页面派生，供单据单号生成反查 page_code）。
    同一 rule_code 出现多次时保留首次映射。
    """
    ensure_dedicated_runtime_hooks_loaded()
    mapping: Dict[str, str] = {}
    for page in _merged_pages():
        rule_code = page.get("rule_code")
        page_code = page.get("page_code")
        if not rule_code or not page_code:
            continue
        rc = str(rule_code).strip()
        pc = str(page_code).strip()
        if not rc or not pc or rc in mapping:
            continue
        mapping[rc] = pc
    return mapping
