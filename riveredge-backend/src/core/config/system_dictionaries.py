"""
系统字典定义配置模块

定义所有系统字典及其字典项的配置，用于租户初始化时自动创建。

``SYSTEM_DICTIONARIES`` 只保存内核与通用应用的字典；定制应用在自己的 extension_hooks 导入时经
``register_app_system_dictionaries`` 登记，读取统一走 ``all_system_dictionaries`` /
``system_dictionary_config_by_code``（带版本号，登记后派生缓存按 ``system_dictionaries_version`` 失效）。

Author: Luigi Lu
Date: 2026-01-16
"""

from typing import Any, Dict, FrozenSet, Iterable, List, Optional

from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded


# 预置项即全集。同步时去掉不在预置中的项，以及同一 value 的重复行。
# 采购订单类型只允许标准采购、资产采购；旧预置「框架协议」不再显示。
EXACT_PRESET_DICTIONARY_CODES: FrozenSet[str] = frozenset({"ORDER_TYPE"})


# 系统字典定义
SYSTEM_DICTIONARIES: List[Dict[str, Any]] = [
    {
        "code": "MATERIAL_TYPE",
        "name": "物料类型",
        "description": "物料类型字典，用于物料主数据中的物料类型字段",
        "items": [
            {
                "label": "成品",
                "value": "FIN",
                "description": "最终产品，可直接销售的成品",
                "sort_order": 1,
            },
            {
                "label": "半成品",
                "value": "SEMI",
                "description": "需要进一步加工的半成品",
                "sort_order": 2,
            },
            {
                "label": "原材料",
                "value": "RAW",
                "description": "生产用的原材料",
                "sort_order": 3,
            },
            {
                "label": "包装材料",
                "value": "PACK",
                "description": "用于包装的材料",
                "sort_order": 4,
            },
            {
                "label": "辅助材料",
                "value": "AUX",
                "description": "辅助生产使用的材料",
                "sort_order": 5,
            },
        ],
    },
    {
        "code": "MATERIAL_UNIT",
        "name": "物料单位",
        "description": "物料单位字典：标签与取值一致；内置项为中小制造业最高频单位，可按组织增补",
        "items": [
            {"label": "个", "value": "个", "description": "件数", "sort_order": 1},
            {"label": "件", "value": "件", "description": "件数", "sort_order": 2},
            {"label": "台", "value": "台", "description": "设备/整机", "sort_order": 3},
            {"label": "套", "value": "套", "description": "成套", "sort_order": 4},
            {"label": "箱", "value": "箱", "description": "包装", "sort_order": 5},
            {"label": "包", "value": "包", "description": "包装", "sort_order": 6},
            {"label": "千克", "value": "千克", "description": "重量", "sort_order": 7},
            {"label": "克", "value": "克", "description": "重量", "sort_order": 8},
            {"label": "吨", "value": "吨", "description": "重量", "sort_order": 9},
            {"label": "米", "value": "米", "description": "长度", "sort_order": 10},
            {"label": "毫米", "value": "毫米", "description": "长度", "sort_order": 11},
            {"label": "平方米", "value": "平方米", "description": "面积", "sort_order": 12},
            {"label": "升", "value": "升", "description": "容积", "sort_order": 13},
            {"label": "立方米", "value": "立方米", "description": "容积", "sort_order": 14},
        ],
    },
    {
        "code": "CURRENCY",
        "name": "货币类型",
        "description": "系统支持的货币类型",
        "items": [
            {"label": "人民币 (CNY)", "value": "CNY", "description": "中国人民币", "sort_order": 1},
            {"label": "美元 (USD)", "value": "USD", "description": "美国美元", "sort_order": 2},
            {"label": "欧元 (EUR)", "value": "EUR", "description": "欧盟欧元", "sort_order": 3},
            {"label": "日元 (JPY)", "value": "JPY", "description": "日本日元", "sort_order": 4},
            {"label": "英镑 (GBP)", "value": "GBP", "description": "英国英镑", "sort_order": 5},
            {"label": "港币 (HKD)", "value": "HKD", "description": "香港港币", "sort_order": 6},
            {"label": "新加坡元 (SGD)", "value": "SGD", "description": "新加坡元", "sort_order": 7},
        ],
    },
    {
        "code": "TIMEZONE",
        "name": "时区设置",
        "description": "系统支持的时区设置",
        "items": [
            # UTC-12 to UTC-1
            {"label": "(UTC-12:00) 国际日期变更线西", "value": "Etc/GMT+12", "description": "国际日期变更线西", "sort_order": 1},
            {"label": "(UTC-11:00) 协调世界时-11", "value": "Etc/GMT+11", "description": "协调世界时-11", "sort_order": 2},
            {"label": "(UTC-10:00) 夏威夷", "value": "Pacific/Honolulu", "description": "夏威夷", "sort_order": 3},
            {"label": "(UTC-09:00) 阿拉斯加", "value": "America/Anchorage", "description": "阿拉斯加", "sort_order": 4},
            {"label": "(UTC-08:00) 太平洋时间 (美国和加拿大)", "value": "America/Los_Angeles", "description": "太平洋时间 (美国和加拿大)", "sort_order": 5},
            {"label": "(UTC-07:00) 山地时间 (美国和加拿大)", "value": "America/Denver", "description": "山地时间 (美国和加拿大)", "sort_order": 6},
            {"label": "(UTC-06:00) 中部时间 (美国和加拿大)", "value": "America/Chicago", "description": "中部时间 (美国和加拿大)", "sort_order": 7},
            {"label": "(UTC-05:00) 东部时间 (美国和加拿大)", "value": "America/New_York", "description": "东部时间 (美国和加拿大)", "sort_order": 8},
            {"label": "(UTC-04:00) 大西洋时间 (加拿大)", "value": "America/Halifax", "description": "大西洋时间 (加拿大)", "sort_order": 9},
            {"label": "(UTC-03:00) 巴西利亚", "value": "America/Sao_Paulo", "description": "巴西利亚", "sort_order": 10},
            {"label": "(UTC-03:00) 布宜诺斯艾利斯", "value": "America/Argentina/Buenos_Aires", "description": "布宜诺斯艾利斯", "sort_order": 11},
            {"label": "(UTC-02:00) 协调世界时-02", "value": "Etc/GMT+2", "description": "协调世界时-02", "sort_order": 12},
            {"label": "(UTC-01:00) 亚速尔群岛", "value": "Atlantic/Azores", "description": "亚速尔群岛", "sort_order": 13},
            
            # UTC+0
            {"label": "(UTC+00:00) 协调世界时", "value": "Etc/UTC", "description": "协调世界时", "sort_order": 14},
            {"label": "(UTC+00:00) 伦敦, 都柏林, 里斯本", "value": "Europe/London", "description": "格林威治标准时间", "sort_order": 15},
            
            # UTC+1 to UTC+12
            {"label": "(UTC+01:00) 巴黎, 柏林, 罗马, 马德里", "value": "Europe/Paris", "description": "中欧标准时间", "sort_order": 16},
            {"label": "(UTC+02:00) 雅典, 布加勒斯特", "value": "Europe/Athens", "description": "雅典, 布加勒斯特", "sort_order": 17},
            {"label": "(UTC+02:00) 开罗", "value": "Africa/Cairo", "description": "开罗", "sort_order": 18},
            {"label": "(UTC+02:00) 耶路撒冷", "value": "Asia/Jerusalem", "description": "耶路撒冷", "sort_order": 19},
            {"label": "(UTC+03:00) 莫斯科, 圣彼得堡", "value": "Europe/Moscow", "description": "莫斯科, 圣彼得堡", "sort_order": 20},
            {"label": "(UTC+03:00) 巴格达", "value": "Asia/Baghdad", "description": "巴格达", "sort_order": 21},
            {"label": "(UTC+04:00) 迪拜", "value": "Asia/Dubai", "description": "迪拜", "sort_order": 22},
            {"label": "(UTC+05:00) 卡拉奇", "value": "Asia/Karachi", "description": "卡拉奇", "sort_order": 23},
            {"label": "(UTC+05:30) 新德里, 孟买", "value": "Asia/Kolkata", "description": "印度标准时间", "sort_order": 24},
            {"label": "(UTC+06:00) 达卡", "value": "Asia/Dhaka", "description": "达卡", "sort_order": 25},
            {"label": "(UTC+07:00) 曼谷, 河内, 雅加达", "value": "Asia/Bangkok", "description": "曼谷, 河内, 雅加达", "sort_order": 26},
            {"label": "(UTC+08:00) 北京, 上海, 香港, 台北", "value": "Asia/Shanghai", "description": "中国标准时间", "sort_order": 27},
            {"label": "(UTC+08:00) 新加坡", "value": "Asia/Singapore", "description": "新加坡", "sort_order": 28},
            {"label": "(UTC+08:00) 珀斯", "value": "Australia/Perth", "description": "珀斯", "sort_order": 29},
            {"label": "(UTC+09:00) 东京, 大阪, 札幌", "value": "Asia/Tokyo", "description": "日本标准时间", "sort_order": 30},
            {"label": "(UTC+09:00) 首尔", "value": "Asia/Seoul", "description": "韩国标准时间", "sort_order": 31},
            {"label": "(UTC+09:30) 达尔文", "value": "Australia/Darwin", "description": "达尔文", "sort_order": 32},
            {"label": "(UTC+10:00) 悉尼, 墨尔本, 堪培拉", "value": "Australia/Sydney", "description": "悉尼, 墨尔本, 堪培拉", "sort_order": 33},
            {"label": "(UTC+10:00) 布里斯班", "value": "Australia/Brisbane", "description": "布里斯班", "sort_order": 34},
            {"label": "(UTC+11:00) 马加丹, 索罗门群岛", "value": "Pacific/Guadalcanal", "description": "马加丹, 索罗门群岛", "sort_order": 35},
            {"label": "(UTC+12:00) 奥克兰, 惠灵顿", "value": "Pacific/Auckland", "description": "奥克兰, 惠灵顿", "sort_order": 36},
            {"label": "(UTC+13:00) 努库阿洛法", "value": "Pacific/Tongatapu", "description": "努库阿洛法", "sort_order": 37},
        ],
    },
    {
        "code": "SHIPPING_METHOD",
        "name": "发货方式",
        "description": "销售订单、出库单等单据的发货方式",
        "items": [
            {"label": "快递", "value": "EXPRESS", "description": "快递配送", "sort_order": 1},
            {"label": "物流", "value": "LOGISTICS", "description": "物流配送", "sort_order": 2},
            {"label": "自提", "value": "SELF_PICKUP", "description": "客户自提", "sort_order": 3},
            {"label": "专车配送", "value": "DEDICATED", "description": "专车配送", "sort_order": 4},
            {"label": "空运", "value": "AIR", "description": "航空运输", "sort_order": 5},
            {"label": "海运", "value": "SEA", "description": "海运", "sort_order": 6},
        ],
    },
    {
        "code": "PAYMENT_TERMS",
        "name": "付款条件",
        "description": "销售订单、采购订单等单据的付款条件",
        "items": [
            {"label": "月结30天", "value": "NET30", "description": "月结30天", "sort_order": 1},
            {"label": "月结60天", "value": "NET60", "description": "月结60天", "sort_order": 2},
            {"label": "货到付款", "value": "COD", "description": "货到付款", "sort_order": 3},
            {"label": "预付", "value": "PREPAID", "description": "预付全款", "sort_order": 4},
            {"label": "预付30%", "value": "PREPAID_30", "description": "预付30%定金", "sort_order": 5},
            {"label": "账期30天", "value": "CREDIT_30", "description": "账期30天", "sort_order": 6},
            {"label": "账期60天", "value": "CREDIT_60", "description": "账期60天", "sort_order": 7},
        ],
    },
    {
        "code": "TRADE_MODE",
        "name": "成交方式",
        "description": "采购询价、采购订单等单据的成交方式",
        "items": [
            {"label": "含税送到", "value": "TAX_INCLUDED_DELIVERY", "description": "含税送到买方指定地点", "sort_order": 1},
            {"label": "买方自提", "value": "BUYER_PICKUP", "description": "买方到卖方仓库自提", "sort_order": 2},
            {"label": "FOB", "value": "FOB", "description": "船上交货", "sort_order": 3},
            {"label": "CIF", "value": "CIF", "description": "成本加运保费", "sort_order": 4},
            {"label": "EXW", "value": "EXW", "description": "工厂交货", "sort_order": 5},
            {"label": "其他", "value": "OTHER", "description": "其他成交方式", "sort_order": 99},
        ],
    },
    {
        "code": "ORDER_TYPE",
        "name": "订单类型",
        "description": "采购订单等业务单据的订单类型",
        "items": [
            {"label": "标准采购", "value": "标准采购", "description": "常规采购订单与标准采购入库", "sort_order": 1},
            {"label": "资产采购", "value": "资产采购", "description": "固定资产类采购订单与资产采购入库", "sort_order": 2},
            {"label": "服务采购", "value": "服务采购", "description": "服务费用劳务类采购，不入库存、不外推金蝶", "sort_order": 3},
        ],
    },
    {
        "code": "PURCHASE_RECEIPT_BILL_TYPE",
        "name": "采购入库单据类型",
        "description": "采购入库单推送金蝶单据类型编码（可自行新增）",
        "items": [
            {
                "label": "标准采购入库单",
                "value": "im_PurInBill_STD_BT_S",
                "description": "标准采购入库",
                "sort_order": 1,
            },
            {
                "label": "资产采购入库单",
                "value": "im_PurInBill_Asset_BT_S",
                "description": "资产采购入库",
                "sort_order": 2,
            },
            {
                "label": "费用采购入库单",
                "value": "im_PurInBill_Cost_BT_S",
                "description": "费用采购入库",
                "sort_order": 3,
            },
            {
                "label": "服务采购入库单",
                "value": "im_PurInBill_Serv_BT_S",
                "description": "服务采购入库",
                "sort_order": 4,
            },
            {
                "label": "直运采购入库单",
                "value": "im_PurInBill_ST_BT_S",
                "description": "直运采购入库",
                "sort_order": 5,
            },
            {
                "label": "VMI采购入库单",
                "value": "im_PurInBill_VMI_BT_S",
                "description": "VMI采购入库",
                "sort_order": 6,
            },
            {
                "label": "项目服务采购入库单",
                "value": "im_PurInBill_MPM_BT_S",
                "description": "项目服务采购入库",
                "sort_order": 7,
            },
            {
                "label": "农产品采购入库单",
                "value": "im_PurInBill_FARM_BT_S",
                "description": "农产品采购入库",
                "sort_order": 8,
            },
            {
                "label": "委外采购入库单",
                "value": "im_PurInBill_PSUB_BT_S",
                "description": "委外采购入库",
                "sort_order": 9,
            },
        ],
    },
    {
        "code": "RETURN_REASON",
        "name": "退货原因",
        "description": "销售退货、采购退货等业务的退货原因",
        "items": [
            {"label": "质量问题", "value": "QUALITY_ISSUE", "description": "产品存在质量问题", "sort_order": 1},
            {"label": "规格不符", "value": "SPEC_MISMATCH", "description": "规格型号不匹配", "sort_order": 2},
            {"label": "数量错误", "value": "QTY_ERROR", "description": "收发数量不一致", "sort_order": 3},
            {"label": "包装破损", "value": "PACKAGE_DAMAGE", "description": "包装或运输破损", "sort_order": 4},
            {"label": "错发漏发", "value": "WRONG_OR_MISSING", "description": "错发或漏发", "sort_order": 5},
            {"label": "客户取消", "value": "CUSTOMER_CANCEL", "description": "客户取消订单导致退货", "sort_order": 6},
            {"label": "订单退货", "value": "订单退货", "description": "从销售订单或采购订单下推生成的退货", "sort_order": 7},
            {"label": "出库退货", "value": "出库退货", "description": "从销售出库单下推生成的退货", "sort_order": 8},
            {"label": "其他", "value": "OTHER", "description": "其他原因", "sort_order": 99},
        ],
    },
    {
        "code": "RETURN_TYPE",
        "name": "退货类型",
        "description": "销售退货、采购退货等业务的退货类型",
        "items": [
            {"label": "换货", "value": "EXCHANGE", "description": "退货后重新发货", "sort_order": 1},
            {"label": "退款", "value": "REFUND", "description": "退货后退款", "sort_order": 2},
            {"label": "返修", "value": "REWORK", "description": "退货返修后回传", "sort_order": 3},
            {"label": "报废退货", "value": "SCRAP_RETURN", "description": "无法修复或复用，做报废处理", "sort_order": 4},
            {"label": "其他", "value": "OTHER", "description": "其他类型", "sort_order": 99},
        ],
    },
    # 设备/模具/工装 - 类型与状态
    {
        "code": "EQUIPMENT_TYPE",
        "name": "设备类型",
        "description": "设备管理中的设备类型",
        "items": [
            {"label": "加工设备", "value": "加工设备", "description": "加工设备", "sort_order": 1},
            {"label": "检测设备", "value": "检测设备", "description": "检测设备", "sort_order": 2},
            {"label": "包装设备", "value": "包装设备", "description": "包装设备", "sort_order": 3},
            {"label": "其他", "value": "其他", "description": "其他类型", "sort_order": 4},
        ],
    },
    {
        "code": "EQUIPMENT_NATURE",
        "name": "设备性质",
        "description": "设备台账分组与分类使用的设备性质",
        "items": [
            {"label": "通用设备", "value": "通用设备", "description": "通用生产设备", "sort_order": 1},
            {"label": "测量设备", "value": "测量设备", "description": "计量与测量类设备", "sort_order": 2},
            {"label": "特种设备", "value": "特种设备", "description": "特种设备", "sort_order": 3},
            {"label": "其他", "value": "其他", "description": "其他性质", "sort_order": 4},
        ],
    },
    {
        "code": "MOLD_TYPE",
        "name": "模具类型",
        "description": "模具管理中的模具类型",
        "items": [
            {"label": "注塑模具", "value": "注塑模具", "description": "注塑模具", "sort_order": 1},
            {"label": "压铸模具", "value": "压铸模具", "description": "压铸模具", "sort_order": 2},
            {"label": "冲压模具", "value": "冲压模具", "description": "冲压模具", "sort_order": 3},
            {"label": "其他", "value": "其他", "description": "其他类型", "sort_order": 4},
        ],
    },
    {
        "code": "TOOL_TYPE",
        "name": "工装类型",
        "description": "工装台账中的工装类型",
        "items": [
            {"label": "夹具", "value": "夹具", "description": "夹具", "sort_order": 1},
            {"label": "治具", "value": "治具", "description": "治具", "sort_order": 2},
            {"label": "检具", "value": "检具", "description": "检具", "sort_order": 3},
            {"label": "刀具", "value": "刀具", "description": "刀具", "sort_order": 4},
            {"label": "其他", "value": "其他", "description": "其他类型", "sort_order": 5},
        ],
    },
    {
        "code": "EQUIPMENT_STATUS",
        "name": "设备状态",
        "description": "设备管理中的设备状态",
        "items": [
            {"label": "正常", "value": "正常", "description": "正常", "sort_order": 1},
            {"label": "维修中", "value": "维修中", "description": "维修中", "sort_order": 2},
            {"label": "停用", "value": "停用", "description": "停用", "sort_order": 3},
            {"label": "校验中", "value": "校验中", "description": "校验中", "sort_order": 4},
            {"label": "报废", "value": "报废", "description": "报废", "sort_order": 5},
        ],
    },
    {
        "code": "MOLD_STATUS",
        "name": "模具状态",
        "description": "模具台账状态",
        "items": [
            {"label": "待启用", "value": "待启用", "description": "待启用", "sort_order": 1},
            {"label": "待用", "value": "待用", "description": "待用", "sort_order": 2},
            {"label": "在用", "value": "在用", "description": "在用", "sort_order": 3},
            {"label": "维修", "value": "维修", "description": "维修", "sort_order": 4},
            {"label": "保养", "value": "保养", "description": "保养", "sort_order": 5},
            {"label": "外协维修", "value": "外协维修", "description": "外协维修", "sort_order": 6},
            {"label": "报废", "value": "报废", "description": "报废", "sort_order": 7},
            {"label": "停用", "value": "停用", "description": "停用", "sort_order": 8},
        ],
    },
    {
        "code": "TOOL_STATUS",
        "name": "工装状态",
        "description": "工装台账中的工装状态",
        "items": [
            {"label": "正常", "value": "正常", "description": "正常", "sort_order": 1},
            {"label": "领用中", "value": "领用中", "description": "领用中", "sort_order": 2},
            {"label": "维修中", "value": "维修中", "description": "维修中", "sort_order": 3},
            {"label": "校验中", "value": "校验中", "description": "校验中", "sort_order": 4},
            {"label": "停用", "value": "停用", "description": "停用", "sort_order": 5},
            {"label": "报废", "value": "报废", "description": "报废", "sort_order": 6},
        ],
    },
    {
        "code": "INDUSTRY_SECTOR",
        "name": "行业分类",
        "description": "客户与供应商所属行业（可扩展）",
        "items": [
            {"label": "制造业", "value": "MFG", "description": "制造业", "sort_order": 1},
            {"label": "电子信息", "value": "ELEC", "description": "电子信息", "sort_order": 2},
            {"label": "汽车及零部件", "value": "AUTO", "description": "汽车及零部件", "sort_order": 3},
            {"label": "机械设备", "value": "MACH", "description": "机械设备", "sort_order": 4},
            {"label": "能源化工", "value": "CHEM", "description": "能源化工", "sort_order": 5},
            {"label": "批发零售", "value": "TRADE", "description": "批发零售", "sort_order": 6},
            {"label": "其他", "value": "OTHER", "description": "其他", "sort_order": 99},
        ],
    },
    {
        "code": "PARTNER_SOURCE_CHANNEL",
        "name": "伙伴来源渠道",
        "description": "客户线索与供应商引入来源",
        "items": [
            {"label": "展会", "value": "EXPO", "description": "展会", "sort_order": 1},
            {"label": "招投标", "value": "BID", "description": "招投标", "sort_order": 2},
            {"label": "老客户介绍", "value": "REF", "description": "老客户介绍", "sort_order": 3},
            {"label": "线上推广", "value": "ONLINE", "description": "线上推广", "sort_order": 4},
            {"label": "销售开发", "value": "SDR", "description": "销售开发", "sort_order": 5},
            {"label": "采购寻源", "value": "SOURCING", "description": "采购寻源", "sort_order": 6},
            {"label": "其他", "value": "OTHER", "description": "其他", "sort_order": 99},
        ],
    },
    {
        "code": "CUSTOMER_LEVEL",
        "name": "客户级别",
        "description": "客户分级",
        "items": [
            {"label": "战略客户", "value": "STRATEGIC", "description": "战略客户", "sort_order": 1},
            {"label": "A级", "value": "A", "description": "A级", "sort_order": 2},
            {"label": "B级", "value": "B", "description": "B级", "sort_order": 3},
            {"label": "C级", "value": "C", "description": "C级", "sort_order": 4},
            {"label": "D级", "value": "D", "description": "D级", "sort_order": 5},
            {"label": "已成交", "value": "DEAL", "description": "已成交客户", "sort_order": 6},
        ],
    },
    {
        "code": "CUSTOMER_CATEGORY",
        "name": "客户分类",
        "description": "客户与供应商档案中的客户/伙伴分类（可按组织在数据字典中增删）",
        "items": [
            {"label": "企业客户", "value": "ENTERPRISE", "description": "企业法人或组织客户", "sort_order": 1},
            {"label": "终端/OEM", "value": "OEM", "description": "终端品牌或 OEM 客户", "sort_order": 2},
            {"label": "贸易商/渠道", "value": "CHANNEL", "description": "分销、代理、贸易商", "sort_order": 3},
            {"label": "政府/事业单位", "value": "GOV", "description": "政府、事业单位等", "sort_order": 4},
            {"label": "个人客户", "value": "INDIVIDUAL", "description": "自然人客户", "sort_order": 5},
            {"label": "其他", "value": "OTHER", "description": "其他类型", "sort_order": 99},
        ],
    },
    {
        "code": "CONTACT_TITLE",
        "name": "联系人职位",
        "description": "客户与供应商联系人职务（可按组织在数据字典中增删）",
        "items": [
            {"label": "总经理/负责人", "value": "GM", "description": "总经理或主要负责人", "sort_order": 1},
            {"label": "采购", "value": "PROCUREMENT", "description": "采购相关岗位", "sort_order": 2},
            {"label": "销售/商务", "value": "SALES", "description": "销售或商务", "sort_order": 3},
            {"label": "技术/工程", "value": "TECH", "description": "技术、工程、研发", "sort_order": 4},
            {"label": "财务", "value": "FINANCE", "description": "财务、会计", "sort_order": 5},
            {"label": "仓储/物流", "value": "LOGISTICS", "description": "仓储、物流、计划", "sort_order": 6},
            {"label": "其他", "value": "OTHER", "description": "其他职务", "sort_order": 99},
        ],
    },
    {
        "code": "SALES_FOLLOW_UP_TYPE",
        "name": "销售跟进方式",
        "description": "客户跟进记录中的沟通方式",
        "items": [
            {"label": "电话", "value": "PHONE", "description": "电话", "sort_order": 1, "color": "blue"},
            {"label": "拜访", "value": "VISIT", "description": "上门拜访", "sort_order": 2, "color": "green"},
            {"label": "微信/即时通讯", "value": "IM", "description": "微信等", "sort_order": 3, "color": "cyan"},
            {"label": "邮件", "value": "EMAIL", "description": "邮件", "sort_order": 4, "color": "geekblue"},
            {"label": "展会/会议", "value": "EXPO", "description": "展会或会议", "sort_order": 5, "color": "purple"},
            {"label": "样品/技术沟通", "value": "SAMPLE_TECH", "description": "样品或技术交流", "sort_order": 6, "color": "gold"},
            {"label": "其他", "value": "OTHER", "description": "其他", "sort_order": 99, "color": "default"},
        ],
    },
    {
        "code": "SALES_OPPORTUNITY_STAGE",
        "name": "销售商机阶段",
        "description": "销售商机漏斗阶段（sort_order 为漏斗顺序）",
        "items": [
            {"label": "初步接洽", "value": "INITIAL", "description": "线索进入", "sort_order": 1},
            {"label": "需求确认", "value": "QUALIFIED", "description": "意向明确", "sort_order": 2},
            {"label": "方案报价", "value": "PROPOSAL", "description": "方案与报价", "sort_order": 3},
            {"label": "商务谈判", "value": "NEGOTIATION", "description": "议价与合同", "sort_order": 4},
            {"label": "赢单", "value": "WON", "description": "成交关闭", "sort_order": 5},
            {"label": "丢单", "value": "LOST", "description": "丢单关闭", "sort_order": 6},
        ],
    },
    {
        "code": "FEE_TYPE",
        "name": "费用类型",
        "description": "订单（销售/采购）涉及的附加费用类型",
        "items": [
            {"label": "物流费", "value": "LOGISTICS", "description": "运费、配送费", "sort_order": 1},
            {"label": "包装费", "value": "PACKAGING", "description": "包装、加固费", "sort_order": 2},
            {"label": "保险费", "value": "INSURANCE", "description": "运输保险费", "sort_order": 3},
            {"label": "报关费", "value": "CUSTOMS", "description": "报关、清关费用", "sort_order": 4},
            {"label": "手续费", "value": "HANDLING", "description": "装卸、手续费", "sort_order": 5},
            {"label": "其他", "value": "OTHER", "description": "其他杂费", "sort_order": 99},
        ],
    },
    {
        "code": "MATERIAL_CALL_TYPE",
        "name": "补料类型",
        "description": "单独补料为自选一种或多种物料；整单补料按工单齐套缺料生成一张补料单多行明细",
        "items": [
            {
                "label": "单独补料",
                "value": "CUSTOM_SELECTION",
                "description": "自选一种或多种物料及数量发起补料",
                "sort_order": 1,
            },
            {
                "label": "整单补料",
                "value": "FULL_ORDER",
                "description": "按工单齐套分析缺料生成一张补料单（多行明细）",
                "sort_order": 2,
            },
        ],
    },
    {
        "code": "MATERIAL_CALL_REASON",
        "name": "补料原因",
        "description": "单独补料时说明现场需求场景，便于仓库与计划追溯",
        "items": [
            {
                "label": "线边仓缺料",
                "value": "LINE_SIDE_SHORTAGE",
                "description": "线边库存不足，需从主仓等配送",
                "sort_order": 1,
            },
            {
                "label": "批量领料未领足",
                "value": "PICKING_SHORTAGE",
                "description": "按批量领料单领取的数量不足，需补料",
                "sort_order": 2,
            },
            {
                "label": "报废/质量异常补料",
                "value": "SCRAP_REPLENISH",
                "description": "报废、返工或质检异常导致的补料需求",
                "sort_order": 3,
            },
            {
                "label": "工艺或设计变更换料",
                "value": "ENGINEERING_CHANGE",
                "description": "工艺调整、设计变更引起的物料规格或数量变化",
                "sort_order": 4,
            },
            {
                "label": "计划变更/紧急插单",
                "value": "PLAN_CHANGE",
                "description": "计划变更、插单导致用料与领料计划不一致",
                "sort_order": 5,
            },
            {
                "label": "试制/打样加料",
                "value": "TRIAL_SAMPLE",
                "description": "试制、打样、小批量验证的额外用料",
                "sort_order": 6,
            },
            {
                "label": "其他",
                "value": "OTHER",
                "description": "其他原因（建议在备注中说明）",
                "sort_order": 99,
            },
        ],
    },
    {
        "code": "INSTALL_EXECUTION_STAGE",
        "name": "安装执行阶段",
        "description": "安装执行单进度阶段，可在系统数据字典中维护",
        "items": [
            {"label": "到货确认", "value": "arrival_confirm", "description": "设备物料到场确认", "sort_order": 1},
            {"label": "就位安装", "value": "installation", "description": "现场就位与安装", "sort_order": 2},
            {"label": "联调", "value": "commissioning", "description": "系统联调", "sort_order": 3},
            {"label": "试运行", "value": "trial_run", "description": "试运行验证", "sort_order": 4},
            {"label": "客户验收", "value": "customer_acceptance", "description": "客户验收签字", "sort_order": 5},
        ],
    },
    {
        "code": "WORK_ORDER_PRIORITY",
        "name": "工单优先级",
        "description": "生产工单、委外工单等业务单据的优先级",
        "items": [
            {"label": "低", "value": "low", "description": "低优先级", "sort_order": 1},
            {"label": "正常", "value": "normal", "description": "正常优先级", "sort_order": 2},
            {"label": "高", "value": "high", "description": "高优先级", "sort_order": 3},
            {"label": "紧急", "value": "urgent", "description": "紧急优先级", "sort_order": 4},
        ],
    },
    {
        "code": "DRAWING_TYPE",
        "name": "图纸类型",
        "description": "工程图纸类型；可在数据字典中维护，表单支持快速新增",
        "items": [
            {"label": "零件图", "value": "part", "description": "零件图纸", "sort_order": 1},
            {"label": "装配图", "value": "assembly", "description": "装配图纸", "sort_order": 2},
            {"label": "工艺图", "value": "process", "description": "工艺图纸", "sort_order": 3},
            {"label": "其他", "value": "other", "description": "其他图纸", "sort_order": 4},
            {"label": "产品规格书", "value": "product_spec", "description": "产品规格书", "sort_order": 5},
            {"label": "材料部品规格书", "value": "part_spec", "description": "材料部品规格书", "sort_order": 10},
            {"label": "软件开发规格书", "value": "software_spec", "description": "软件开发规格书", "sort_order": 11},
            {"label": "原理图", "value": "schematic", "description": "原理图", "sort_order": 12},
            {"label": "Layout", "value": "layout", "description": "PCB Layout", "sort_order": 13},
            {"label": "Gerber", "value": "gerber", "description": "Gerber 光绘/钢网", "sort_order": 14},
            {"label": "拼版资料", "value": "panelization", "description": "拼版资料", "sort_order": 15},
            {"label": "电子料评审单", "value": "material_review", "description": "电子料评审单", "sort_order": 16},
            {"label": "测试报告", "value": "test_report", "description": "测试报告（部品/整机）", "sort_order": 17},
            {"label": "3D", "value": "drawing_3d", "description": "3D 图档（结构）", "sort_order": 20},
            {"label": "2D CAD", "value": "drawing_cad", "description": "2D 图纸 CAD 档（结构）", "sort_order": 21},
            {"label": "2D PDF", "value": "drawing_pdf", "description": "2D 图纸 PDF 档（结构）", "sort_order": 22},
            {"label": "模具DFM", "value": "mold_dfm", "description": "模具 DFM（结构）", "sort_order": 23},
            {"label": "模具图", "value": "mold_drawing", "description": "模具图（结构）", "sort_order": 24},
            {"label": "模具验收报告", "value": "mold_acceptance", "description": "模具验收报告（结构）", "sort_order": 25},
            {"label": "修模资料", "value": "mold_repair", "description": "修模资料（结构）", "sort_order": 26},
            {"label": "可靠性试验报告", "value": "reliability_report", "description": "可靠性试验报告（结构）", "sort_order": 27},
        ],
    },
    {
        "code": "DISPOSAL_METHOD",
        "name": "不合格处置方式",
        "description": "来料/过程/成品检验及不良品台账的处置方式（value 为英文码，与质检业务一致）",
        "items": [
            {"label": "退货", "value": "return", "description": "退回供应商或客户", "sort_order": 1},
            {"label": "让步接收", "value": "accept", "description": "让步接收", "sort_order": 2},
            {"label": "隔离", "value": "quarantine", "description": "隔离待处理", "sort_order": 3},
            {"label": "返工", "value": "rework", "description": "返工返修", "sort_order": 4},
            {"label": "报废", "value": "scrap", "description": "报废", "sort_order": 5},
            {"label": "降级回用", "value": "downgrade", "description": "降级回用", "sort_order": 6},
            {"label": "其他", "value": "other", "description": "其他处置", "sort_order": 99},
        ],
    },
    {
        "code": "INBOUND_REASON_TYPE",
        "name": "其他入库原因类型",
        "description": "其他入库单原因类型；可在字典项中新增如不良品、不合格品等",
        "items": [
            {"label": "盘盈", "value": "盘盈", "description": "盘点盘盈入库", "sort_order": 1},
            {"label": "调拨", "value": "调拨", "description": "调拨入库", "sort_order": 2},
            {"label": "样品", "value": "样品", "description": "样品入库", "sort_order": 3},
            {"label": "报废", "value": "报废", "description": "报废相关入库", "sort_order": 4},
            {
                "label": "生产完工入库",
                "value": "生产完工入库",
                "description": "生产完工成品或其他物料入库",
                "sort_order": 5,
            },
            {"label": "其他", "value": "其他", "description": "其他原因入库", "sort_order": 99},
        ],
    },
    {
        "code": "OUTBOUND_REASON_TYPE",
        "name": "其他出库原因类型",
        "description": "其他出库单原因类型；可在字典项中扩展维护",
        "items": [
            {"label": "盘亏", "value": "盘亏", "description": "盘点盘亏出库", "sort_order": 1},
            {"label": "样品", "value": "样品", "description": "样品出库", "sort_order": 2},
            {"label": "报废", "value": "报废", "description": "报废出库", "sort_order": 3},
            {"label": "其他", "value": "其他", "description": "其他原因出库", "sort_order": 99},
        ],
    },
    {
        "code": "PROJECT_PROPOSAL_PRODUCT_LINE",
        "name": "项目建议产品类型",
        "description": "项目建议书产品类型（多选）；可在字典项中增补",
        "items": [
            {"label": "RF", "value": "rf", "description": "射频产品", "sort_order": 1},
            {"label": "IR", "value": "ir", "description": "红外产品", "sort_order": 2},
            {"label": "遥控器", "value": "remote", "description": "遥控器产品", "sort_order": 3},
        ],
    },
    {
        "code": "PROJECT_PROPOSAL_CUSTOMER_MATERIAL",
        "name": "项目建议客户产品资料",
        "description": "项目建议书客户产品资料类型（多选）；可在字典项中增补",
        "items": [
            {"label": "ID", "value": "id", "description": "工业设计资料", "sort_order": 1},
            {"label": "3D&2D", "value": "3d2d", "description": "三维/二维图纸", "sort_order": 2},
            {"label": "AI", "value": "ai", "description": "AI 设计稿", "sort_order": 3},
            {"label": "规格书", "value": "spec", "description": "规格书", "sort_order": 4},
            {"label": "E-mail", "value": "email", "description": "邮件资料", "sort_order": 5},
        ],
    },
    {
        "code": "PROJECT_PROPOSAL_DEV_REQ_TYPE",
        "name": "项目建议开发要求分类",
        "description": "项目建议书开发要求分类（多选）；D/E/F 须填供应商评审；可在字典项中增补",
        "items": [
            {
                "label": "A 新系列 新IC 新软件",
                "value": "A",
                "description": "新系列 新IC 新软件",
                "sort_order": 1,
            },
            {
                "label": "B 新系列 新IC 旧软件",
                "value": "B",
                "description": "新系列 新IC 旧软件",
                "sort_order": 2,
            },
            {
                "label": "C 新系列 旧IC 旧软件",
                "value": "C",
                "description": "新系列 旧IC 旧软件",
                "sort_order": 3,
            },
            {
                "label": "D 旧系列 新IC 新软件",
                "value": "D",
                "description": "旧系列 新IC 新软件；提交前须完整填写供应商评审表",
                "sort_order": 4,
            },
            {
                "label": "E 旧系列 新IC 旧软件",
                "value": "E",
                "description": "旧系列 新IC 旧软件；提交前须完整填写供应商评审表",
                "sort_order": 5,
            },
            {
                "label": "F 旧系列 旧IC 旧软件",
                "value": "F",
                "description": "旧系列 旧IC 旧软件；提交前须完整填写供应商评审表",
                "sort_order": 6,
            },
        ],
    },
    {
        "code": "LAB_REQUEST_BUSINESS_TYPE",
        "name": "实验委托类型",
        "description": "快研发实验委托单的委托类型（IQC/研发/材料试验/整机例试/委外/通用）",
        "items": [
            {
                "label": "IQC委托",
                "value": "iqc",
                "description": "IQC 来料委托实验",
                "sort_order": 1,
            },
            {
                "label": "研发委托",
                "value": "rd",
                "description": "研发电子等发起的委托实验（须经理审核）",
                "sort_order": 2,
            },
            {
                "label": "材料试验",
                "value": "project_material",
                "description": "项目侧材料试验委托",
                "sort_order": 3,
            },
            {
                "label": "整机例试",
                "value": "project_product",
                "description": "项目侧整机例试委托",
                "sort_order": 4,
            },
            {
                "label": "委外试验",
                "value": "outsource",
                "description": "委外试验（须采购填价后方可受理）",
                "sort_order": 5,
            },
            {
                "label": "通用委托",
                "value": "general",
                "description": "通用实验委托",
                "sort_order": 6,
            },
        ],
    },
    {
        "code": "RD_DELIVERABLE_TYPE",
        "name": "研发交付物类型",
        "description": "快研发研发交付物与项目交付物的类型（可在数据字典中增删自定义项）",
        "items": [
            {"label": "材料部品规格书", "value": "part_spec", "sort_order": 1},
            {"label": "软件开发规格书", "value": "software_spec", "sort_order": 2},
            {"label": "原理图", "value": "schematic", "sort_order": 3},
            {"label": "Layout", "value": "layout", "sort_order": 4},
            {"label": "Gerber", "value": "gerber", "sort_order": 5},
            {"label": "拼版资料", "value": "panelization", "sort_order": 6},
            {"label": "测试报告（部品）", "value": "test_report_part", "sort_order": 7},
            {"label": "测试报告（整机）", "value": "test_report_complete", "sort_order": 8},
            {"label": "3D", "value": "drawing_3d", "sort_order": 9},
            {"label": "2D CAD", "value": "drawing_cad", "sort_order": 10},
            {"label": "2D PDF", "value": "drawing_pdf", "sort_order": 11},
            {"label": "模具DFM", "value": "mold_dfm", "sort_order": 12},
            {"label": "模具图", "value": "mold_drawing", "sort_order": 13},
            {"label": "模具验收报告", "value": "mold_acceptance", "sort_order": 14},
            {"label": "可靠性试验报告", "value": "reliability_report", "sort_order": 15},
            {"label": "修模资料", "value": "mold_repair", "sort_order": 16},
            {"label": "丝印图纸", "value": "drawing_silkscreen", "sort_order": 17},
            {"label": "总装图纸", "value": "drawing_assembly", "sort_order": 18},
            {"label": "包装图纸", "value": "drawing_packaging", "sort_order": 19},
            {"label": "线路板组件图纸", "value": "drawing_pcb_assembly", "sort_order": 20},
            {"label": "规格书", "value": "customer_spec", "sort_order": 21},
            {"label": "承认书", "value": "customer_approval", "sort_order": 22},
            {"label": "项目文档", "value": "document", "sort_order": 23},
            {"label": "质量报告", "value": "quality", "sort_order": 24},
            {"label": "作业指导书", "value": "sop", "sort_order": 25},
            {"label": "BOM", "value": "bom", "sort_order": 26},
            {"label": "图纸包", "value": "drawing", "sort_order": 27},
            {"label": "工艺文件", "value": "process", "sort_order": 28},
            {"label": "测试报告", "value": "test", "sort_order": 29},
        ],
    },
    {
        "code": "USER_PERSON_CATEGORY",
        "name": "人员类型",
        "description": "账户人员类型，对应金蝶人员类型手工维护",
        "items": [
            {"label": "正式员工", "value": "formal", "description": "", "sort_order": 1},
            {"label": "外包人员", "value": "outsource", "description": "", "sort_order": 2},
            {"label": "实习", "value": "intern", "description": "", "sort_order": 3},
            {"label": "临时工", "value": "temp", "description": "", "sort_order": 4},
        ],
    },
    {
        "code": "USER_EMPLOYMENT_STATUS",
        "name": "人员使用状态",
        "description": "HR 在册状态，与账户启用（用户禁用）区分",
        "items": [
            {"label": "在职", "value": "active", "description": "", "sort_order": 1},
            {"label": "离职", "value": "left", "description": "", "sort_order": 2},
            {"label": "停薪留职", "value": "suspended", "description": "", "sort_order": 3},
        ],
    },
    {
        "code": "MISC_INCOME_CATEGORY",
        "name": "其他收入类别",
        "description": "其他费用收入的收支类别",
        "items": [
            {"label": "政府补助", "value": "GOVT_SUBSIDY", "sort_order": 10},
            {"label": "废品变卖", "value": "SCRAP_SALE", "sort_order": 20},
            {"label": "利息收入", "value": "INTEREST", "sort_order": 30},
            {"label": "租赁收入", "value": "RENT_INCOME", "sort_order": 40},
            {"label": "其他收入", "value": "OTHER_INCOME", "sort_order": 900},
        ],
    },
    {
        "code": "MISC_EXPENSE_CATEGORY",
        "name": "其他支出类别",
        "description": "其他费用支出的收支类别",
        "items": [
            {"label": "办公费", "value": "OFFICE", "sort_order": 10},
            {"label": "差旅费", "value": "TRAVEL", "sort_order": 20},
            {"label": "业务招待费", "value": "ENTERTAIN", "sort_order": 30},
            {"label": "福利费", "value": "WELFARE", "sort_order": 40},
            {"label": "其他支出", "value": "OTHER_EXPENSE", "sort_order": 900},
        ],
    },
]


# ---------------------------------------------------------------------------
# 应用登记：定制应用在 extension_hooks 导入时登记自己的系统字典
# ---------------------------------------------------------------------------
_APP_SYSTEM_DICTIONARIES: Dict[str, List[Dict]] = {}
_REGISTRY_VERSION = 0


def register_app_system_dictionaries(app_code: str, dictionaries: Iterable[Dict]) -> None:
    """登记某个应用自有的系统字典定义；同一应用重复登记时整体替换，与内核或其它应用的 code 重复即抛错。"""
    global _REGISTRY_VERSION
    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("系统字典登记必须提供 app_code")
    kernel_codes = {str(d.get("code") or "").strip() for d in SYSTEM_DICTIONARIES}
    other_codes: set[str] = set()
    for other_app, other in _APP_SYSTEM_DICTIONARIES.items():
        if other_app != owner:
            other_codes.update(str(d.get("code") or "").strip() for d in other)
    registered: List[Dict] = []
    seen: set[str] = set()
    for raw in dictionaries:
        code = str(raw.get("code") or "").strip()
        if not code or not raw.get("name") or not raw.get("items"):
            raise ValueError(f"应用 {owner} 的系统字典定义不完整: {raw!r}")
        if code in seen or code in kernel_codes or code in other_codes:
            raise ValueError(f"应用 {owner} 的系统字典 code 重复: {code}")
        seen.add(code)
        registered.append(dict(raw))
    _APP_SYSTEM_DICTIONARIES[owner] = registered
    _REGISTRY_VERSION += 1


def system_dictionaries_version() -> int:
    """登记版本号：每次应用登记递增，供派生缓存判断是否需要重算。"""
    return _REGISTRY_VERSION


def all_system_dictionaries() -> List[Dict]:
    """内核 + 已登记应用的系统字典定义（内核在前）。"""
    ensure_dedicated_runtime_hooks_loaded()
    merged: List[Dict] = list(SYSTEM_DICTIONARIES)
    for app_dictionaries in _APP_SYSTEM_DICTIONARIES.values():
        merged.extend(app_dictionaries)
    return merged


def system_dictionary_config_by_code(code: str) -> Optional[Dict]:
    key = (code or "").strip()
    if not key:
        return None
    for dict_config in all_system_dictionaries():
        if str(dict_config.get("code") or "").strip() == key:
            return dict_config
    return None
