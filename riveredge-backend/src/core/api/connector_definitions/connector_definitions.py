"""
连接器定义 API 路由

返回预置及可配置的应用连接器定义，供连接器市场展示。
首批仅返回预置连接器，预留从配置/数据库读取自定义连接器的扩展能力。

扩展预留（后续迭代）：
- 从系统配置或数据库读取自定义连接器（id、name、type、category、config_schema、default_config）
- 通过「连接器配置」管理页或配置文件增加自定义连接器
"""

from fastapi import APIRouter, Depends
from typing import List, Dict, Any, Optional

from core.api.deps.deps import get_current_tenant
from infra.api.deps.deps import get_current_user as soil_get_current_user
from infra.models.user import User

router = APIRouter(prefix="/connector-definitions", tags=["Core - Connector Definitions"])

# 预置应用连接器定义（与前端 connectors.tsx 保持一致，icon 为字符串供前端映射）
PRESET_APP_CONNECTORS: List[Dict[str, Any]] = [
    {"id": "kuaiai_workbuddy", "name": "WorkBuddy", "type": "kuaiai_workbuddy", "category": "collaboration", "description": "外部 Agent 经 MCP 调 Open API 只读查单", "icon": "InteractionOutlined", "default_config": {"mcp_public_url": "", "notes": "", "tool_profile": "read_ops_v1"}, "market_lab_badge": True},
    {"id": "wecom", "name": "企业微信", "type": "wecom", "category": "collaboration", "description": "企业微信自建应用（登录、消息、通讯录同步）", "icon": "MessageOutlined", "default_config": {"corp_id": "", "corp_secret": "", "agent_id": "", "token": "", "encoding_aes_key": ""}},
    {"id": "dingtalk", "name": "钉钉", "type": "dingtalk", "category": "collaboration", "description": "钉钉企业内部应用（Client ID / Client Secret）", "icon": "MessageOutlined", "default_config": {"corpid": "", "agent_id": "", "app_key": "", "app_secret": "", "aes_key": "", "token": ""}},
    {"id": "feishu", "name": "飞书", "type": "feishu", "category": "collaboration", "description": "飞书开放平台自建应用", "icon": "MessageOutlined", "default_config": {"app_id": "", "app_secret": "", "encrypt_key": "", "verification_token": ""}},
    # ERP（精确到具体产品；与前端 connectors.tsx 云/传统分组一致）
    {"id": "kingdee_cosmic", "name": "金蝶AI苍穹 OpenAPI", "type": "kingdee_cosmic", "category": "erp", "description": "企业级 PaaS 技术底座", "icon": "CloudOutlined", "default_config": {"base_url": "", "account_id": "", "client_id": "", "client_secret": "", "x_acgw_identity": "", "username": "", "org_number": "", "language": "zh_CN"}},
    {"id": "kingdee_xinghan", "name": "金蝶AI星瀚", "type": "kingdee_xinghan", "category": "erp", "description": "面向央国企及大型集团", "icon": "CloudOutlined", "default_config": {"base_url": "", "account_id": "", "client_id": "", "client_secret": "", "x_acgw_identity": "", "username": "", "org_number": "", "language": "zh_CN"}},
    {"id": "kingdee_eas_cloud", "name": "金蝶EAS Cloud", "type": "kingdee_eas_cloud", "category": "erp", "description": "面向集团企业", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_id": "", "app_secret": "", "username": "", "password": ""}},
    {"id": "kingdee_ai_suite", "name": "金蝶AI套件", "type": "kingdee_ai_suite", "category": "erp", "description": "面向大中型企业", "icon": "CloudOutlined", "default_config": {"base_url": "", "account_id": "", "client_id": "", "client_secret": "", "x_acgw_identity": "", "username": "", "org_number": "", "language": "zh_CN"}},
    {"id": "kingdee_galaxy", "name": "金蝶AI星空", "type": "kingdee_galaxy", "category": "erp", "description": "面向中型企业", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_id": "", "app_secret": "", "acct_id": "", "username": "", "lcid": "2052"}},
    {"id": "kingdee_xingchen", "name": "金蝶AI星辰", "type": "kingdee_xingchen", "category": "erp", "description": "面向小微企业", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_id": "", "app_secret": "", "acct_id": "", "lcid": "2052"}},
    {"id": "kingdee_kis_cloud", "name": "金蝶KIS云", "type": "kingdee_kis_cloud", "category": "erp", "description": "面向小微企业", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_id": "", "app_secret": "", "acct_id": "", "lcid": "2052"}},
    {"id": "kingdee_jingdouyun", "name": "金蝶精斗云", "type": "kingdee_jingdouyun", "category": "erp", "description": "面向微型企业", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_id": "", "app_secret": "", "acct_id": ""}},
    {"id": "kingdee_eas", "name": "金蝶EAS", "type": "kingdee_eas", "category": "erp", "description": "面向大型集团", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": "", "org_number": ""}},
    {"id": "kingdee_k3_wise", "name": "金蝶K/3 WISE", "type": "kingdee_k3_wise", "category": "erp", "description": "面向中型企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": "", "database": ""}},
    {"id": "kingdee_kis", "name": "金蝶KIS", "type": "kingdee_kis", "category": "erp", "description": "面向小微企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "instance_id": "", "app_secret": ""}},
    {"id": "yonyou_yonbip", "name": "用友BIP", "type": "yonyou_yonbip", "category": "erp", "description": "企业数智化商业创新平台", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": "", "corp_id": "", "user_id": ""}},
    {"id": "yonyou_nc", "name": "用友NC Cloud", "type": "yonyou_nc", "category": "erp", "description": "面向大型企业", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": "", "corp_id": "", "user_id": ""}},
    {"id": "yonyou_u9_cloud", "name": "用友U9 cloud", "type": "yonyou_u9_cloud", "category": "erp", "description": "面向中大型制造企业", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": "", "corp_id": "", "user_id": ""}},
    {"id": "yonyou_u8_cloud", "name": "用友U8 cloud", "type": "yonyou_u8_cloud", "category": "erp", "description": "面向成长型集团", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": "", "corp_id": "", "user_id": ""}},
    {"id": "yonyou_yonsuite", "name": "用友YonSuite", "type": "yonyou_yonsuite", "category": "erp", "description": "面向成长型创新企业", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": "", "corp_id": "", "user_id": ""}},
    {"id": "yonyou_nc5", "name": "用友NC", "type": "yonyou_nc5", "category": "erp", "description": "面向大型集团", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": "", "corp_id": "", "user_id": ""}},
    {"id": "yonyou_u9", "name": "用友U9", "type": "yonyou_u9", "category": "erp", "description": "面向制造企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": "", "corp_id": "", "user_id": ""}},
    {"id": "yonyou_u8", "name": "用友U8+", "type": "yonyou_u8", "category": "erp", "description": "面向成长型企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": "", "corp_id": "", "user_id": ""}},
    {"id": "digiwin_t100", "name": "鼎捷T100 AIGP", "type": "digiwin_t100", "category": "erp", "description": "面向集团企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": "", "company_id": ""}},
    {"id": "digiwin_e10", "name": "鼎捷E10 AIGP", "type": "digiwin_e10", "category": "erp", "description": "面向中大型成长企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": "", "tenant_id": ""}},
    {"id": "digiwin_yifei", "name": "鼎捷易飞", "type": "digiwin_yifei", "category": "erp", "description": "面向中小制造企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": "", "company_id": ""}},
    {"id": "digiwin_yizhu", "name": "鼎捷易助", "type": "digiwin_yizhu", "category": "erp", "description": "面向小微企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": "", "company_id": ""}},
    {"id": "digiwin_yituo", "name": "鼎捷易拓", "type": "digiwin_yituo", "category": "erp", "description": "面向中小企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": "", "company_id": ""}},
    {"id": "sap_s4hana", "name": "SAP S/4HANA Cloud", "type": "sap_s4hana", "category": "erp", "description": "面向大中型企业的云 ERP", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "client": "", "username": "", "password": "", "language": "ZH"}},
    {"id": "sap_bydesign", "name": "SAP Business ByDesign", "type": "sap_bydesign", "category": "erp", "description": "面向成长型企业的云 ERP", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": "", "language": "ZH"}},
    {"id": "sap_s4hana_op", "name": "SAP S/4HANA", "type": "sap_s4hana_op", "category": "erp", "description": "面向大中型企业的本地 ERP", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "client": "", "username": "", "password": "", "language": "ZH"}},
    {"id": "sap_ecc", "name": "SAP ECC", "type": "sap_ecc", "category": "erp", "description": "面向大中型企业的传统 ERP", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "client": "", "username": "", "password": "", "language": "ZH"}},
    {"id": "sap_b1", "name": "SAP Business One", "type": "sap_b1", "category": "erp", "description": "面向中小企业", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "company_db": "", "username": "", "password": "", "language": "ZH"}},
    {"id": "oracle_fusion", "name": "Oracle Fusion Cloud ERP", "type": "oracle_fusion", "category": "erp", "description": "面向大中型企业的云 ERP", "icon": "CloudOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "oracle_netsuite", "name": "Oracle NetSuite", "type": "oracle_netsuite", "category": "erp", "description": "面向成长型企业的云 ERP", "icon": "CloudOutlined", "default_config": {"base_url": "", "account": "", "consumer_key": "", "consumer_secret": "", "token_id": "", "token_secret": ""}},
    {"id": "dynamics_365", "name": "Microsoft Dynamics 365", "type": "dynamics_365", "category": "erp", "description": "面向大中型企业的云 ERP", "icon": "CloudOutlined", "default_config": {"base_url": "", "tenant_id": "", "client_id": "", "client_secret": ""}},
    {"id": "inspur_gs", "name": "浪潮海岳 GS Cloud", "type": "inspur_gs", "category": "erp", "description": "面向大型企业的云 ERP", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": ""}},
    {"id": "inspur_ps", "name": "浪潮海岳 PS Cloud", "type": "inspur_ps", "category": "erp", "description": "面向成长型企业的云 ERP", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": ""}},
    {"id": "chanjet_tplus", "name": "畅捷通T+", "type": "chanjet_tplus", "category": "erp", "description": "面向小微企业的云产品", "icon": "CloudOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": ""}},
    {"id": "odoo", "name": "Odoo", "type": "odoo", "category": "erp", "description": "开源企业管理套件", "icon": "CloudOutlined", "default_config": {"base_url": "", "db": "", "username": "", "password": ""}},
    {"id": "erpnext", "name": "ERPNext", "type": "erpnext", "category": "erp", "description": "开源企业管理套件", "icon": "CloudOutlined", "default_config": {"base_url": "", "api_key": "", "api_secret": ""}},
    {"id": "oracle_ebs", "name": "Oracle E-Business Suite", "type": "oracle_ebs", "category": "erp", "description": "面向大中型企业的传统 ERP", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": "", "responsibility": ""}},
    {"id": "grasp_huihuang", "name": "管家婆辉煌", "type": "grasp_huihuang", "category": "erp", "description": "面向小微企业的传统 ERP", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": ""}},
    {"id": "super_erp", "name": "速达ERP", "type": "super_erp", "category": "erp", "description": "面向中小企业的传统 ERP", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "sunlike_erp", "name": "天心天思ERP", "type": "sunlike_erp", "category": "erp", "description": "面向中小企业的传统 ERP", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    # PLM
    {"id": "teamcenter", "name": "Teamcenter", "type": "teamcenter", "category": "plm", "description": "西门子 Teamcenter", "icon": "AppstoreOutlined", "default_config": {"base_url": "", "username": "", "password": "", "database": ""}},
    {"id": "windchill", "name": "Windchill", "type": "windchill", "category": "plm", "description": "PTC Windchill REST", "icon": "AppstoreOutlined", "default_config": {"base_url": "", "username": "", "password": "", "csrf_token": ""}},
    {"id": "caxa", "name": "CAXA", "type": "caxa", "category": "plm", "description": "CAXA 数码大方 PLM 数据服务", "icon": "AppstoreOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "sipm", "name": "思普 PLM", "type": "sipm", "category": "plm", "description": "思普 PLM 开放接口", "icon": "AppstoreOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "sanpin_plm", "name": "三品 PLM", "type": "sanpin_plm", "category": "plm", "description": "三品软件 PLM 系统", "icon": "AppstoreOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "sunlike_plm", "name": "天心天思 PLM", "type": "sunlike_plm", "category": "plm", "description": "天心天思 PLM 管理系统", "icon": "AppstoreOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "inteplm", "name": "英特 PLM", "type": "inteplm", "category": "plm", "description": "英特 PLM 数据服务", "icon": "AppstoreOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    # CRM
    {"id": "xiaoshouyi", "name": "销售易", "type": "xiaoshouyi", "category": "crm", "description": "销售易开放 API", "icon": "TeamOutlined", "default_config": {"base_url": "", "app_id": "", "app_secret": "", "grant_type": "client_credentials"}},
    {"id": "fenxiang", "name": "纷享销客", "type": "fenxiang", "category": "crm", "description": "纷享销客开放平台", "icon": "TeamOutlined", "default_config": {"base_url": "", "corp_id": "", "corp_secret": "", "app_id": "", "app_secret": ""}},
    {"id": "salesforce", "name": "Salesforce", "type": "salesforce", "category": "crm", "description": "Salesforce CRM", "icon": "TeamOutlined", "default_config": {"base_url": "https://login.salesforce.com", "client_id": "", "client_secret": "", "username": "", "password": "", "security_token": ""}},
    {"id": "qidian", "name": "腾讯企点", "type": "qidian", "category": "crm", "description": "腾讯企点 CRM API", "icon": "TeamOutlined", "default_config": {"app_id": "", "app_secret": ""}},
    {"id": "supra_crm", "name": "超兔 CRM", "type": "supra_crm", "category": "crm", "description": "超兔一体化云平台 CRM", "icon": "TeamOutlined", "default_config": {"base_url": "", "api_key": "", "api_secret": ""}},
    # OA
    {"id": "weaver", "name": "泛微 OA", "type": "weaver", "category": "oa", "description": "泛微 e-cology API", "icon": "ApartmentOutlined", "default_config": {"base_url": "", "appid": "", "appsecret": ""}},
    {"id": "seeyon", "name": "致远 OA", "type": "seeyon", "category": "oa", "description": "致远协同办公 API", "icon": "ApartmentOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "landray", "name": "蓝凌 OA", "type": "landray", "category": "oa", "description": "蓝凌 EKp 协同办公平台", "icon": "ApartmentOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "cloudhub", "name": "云之家", "type": "cloudhub", "category": "oa", "description": "金蝶云之家开放平台", "icon": "ApartmentOutlined", "default_config": {"base_url": "", "app_id": "", "app_secret": ""}},
    {"id": "tongda_oa", "name": "通达 OA", "type": "tongda_oa", "category": "oa", "description": "通达 OA 办公系统", "icon": "ApartmentOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    # IoT
    {"id": "alicloud_iot", "name": "阿里云 IoT", "type": "alicloud_iot", "category": "iot", "description": "阿里云 IoT 平台 API", "icon": "CloudOutlined", "default_config": {"access_key_id": "", "access_key_secret": "", "region_id": "cn-shanghai"}},
    {"id": "huaweicloud_iot", "name": "华为云 IoT", "type": "huaweicloud_iot", "category": "iot", "description": "华为云 IoT (OceanConnect)", "icon": "CloudOutlined", "default_config": {"app_id": "", "secret": "", "base_url": ""}},
    {"id": "rootcloud", "name": "树根互联", "type": "rootcloud", "category": "iot", "description": "树根互联工业互联网平台", "icon": "RocketOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": ""}},
    {"id": "casicloud", "name": "航天云网", "type": "casicloud", "category": "iot", "description": "航天云网 INDICS 平台", "icon": "InteractionOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": ""}},
    {"id": "thingsboard", "name": "ThingsBoard", "type": "thingsboard", "category": "iot", "description": "ThingsBoard 开源 IoT 平台", "icon": "RocketOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "jetlinks", "name": "JetLinks", "type": "jetlinks", "category": "iot", "description": "JetLinks 开源 IoT 平台", "icon": "RocketOutlined", "default_config": {"base_url": "", "token": ""}},
    # WMS
    {"id": "flux_wms", "name": "富勒 WMS", "type": "flux_wms", "category": "wms", "description": "富勒 WMS 仓储管理系统", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "app_key": "", "app_secret": "", "warehouse_id": ""}},
    {"id": "digiwin_wms", "name": "鼎捷 WMS", "type": "digiwin_wms", "category": "wms", "description": "鼎捷 WMS 仓储管理系统", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    {"id": "kejian_wms", "name": "科箭 WMS", "type": "kejian_wms", "category": "wms", "description": "科箭云仓储 WMS", "icon": "CloudOutlined", "default_config": {"base_url": "", "client_id": "", "client_secret": ""}},
    {"id": "openwms", "name": "OpenWMS", "type": "openwms", "category": "wms", "description": "OpenWMS 开源仓储管理系统", "icon": "DatabaseOutlined", "default_config": {"base_url": "", "username": "", "password": ""}},
    # 存储（对象存储 / NAS）
    {"id": "alicloud_oss", "name": "阿里云 OSS", "type": "alicloud_oss", "category": "storage", "description": "阿里云对象存储 OSS", "icon": "CloudServerOutlined", "default_config": {"endpoint": "", "access_key_id": "", "access_key_secret": "", "bucket": "", "region": "cn-hangzhou"}},
    {"id": "tencent_cos", "name": "腾讯云 COS", "type": "tencent_cos", "category": "storage", "description": "腾讯云对象存储 COS", "icon": "CloudServerOutlined", "default_config": {"endpoint": "", "secret_id": "", "secret_key": "", "bucket": "", "region": ""}},
    {"id": "huaweicloud_obs", "name": "华为云 OBS", "type": "huaweicloud_obs", "category": "storage", "description": "华为云对象存储 OBS", "icon": "CloudServerOutlined", "default_config": {"endpoint": "", "access_key_id": "", "secret_access_key": "", "bucket": "", "region": "cn-north-4"}},
    {"id": "aws_s3", "name": "Amazon S3", "type": "aws_s3", "category": "storage", "description": "Amazon S3 对象存储", "icon": "CloudServerOutlined", "default_config": {"endpoint": "", "access_key_id": "", "secret_access_key": "", "bucket": "", "region": "us-east-1"}},
    {"id": "minio", "name": "MinIO", "type": "minio", "category": "storage", "description": "MinIO S3 兼容对象存储", "icon": "HddOutlined", "default_config": {"endpoint": "", "access_key": "", "secret_key": "", "bucket": "", "region": "us-east-1", "use_path_style": True, "use_ssl": True}},
    {"id": "rustfs", "name": "RustFS", "type": "rustfs", "category": "storage", "description": "RustFS S3 兼容对象存储", "icon": "HddOutlined", "default_config": {"endpoint": "", "access_key": "", "secret_key": "", "bucket": "", "region": "us-east-1", "use_path_style": True, "use_ssl": True}},
    {"id": "qiniu_kodo", "name": "七牛云 Kodo", "type": "qiniu_kodo", "category": "storage", "description": "七牛云对象存储 Kodo", "icon": "CloudServerOutlined", "default_config": {"endpoint": "", "access_key": "", "secret_key": "", "bucket": "", "region": "z0"}},
    {"id": "nas_webdav", "name": "NAS / WebDAV", "type": "nas_webdav", "category": "storage", "description": "铁威马 TOS、群晖、威联通等 NAS WebDAV；可用于文件存储与数据备份", "icon": "HddOutlined", "default_config": {"base_url": "", "webdav_port": None, "username": "", "password": "", "root_path": "/", "verify_ssl": False}},
    {"id": "nas_smb", "name": "NAS / SMB", "type": "nas_smb", "category": "storage", "description": "NAS SMB/CIFS 共享目录", "icon": "HddOutlined", "default_config": {"host": "", "share": "", "username": "", "password": "", "domain": "", "port": 445}},
    # AI（应用连接列表行，可多条不同 model；选用在 KU-AI → 模型设置）
    {"id": "deepseek", "name": "DeepSeek", "type": "deepseek", "category": "ai", "description": "DeepSeek OpenAI 兼容 API（可建多条不同模型）", "icon": "RobotOutlined", "default_config": {"base_url": "https://api.deepseek.com", "model": "deepseek-v4-flash"}},
    {"id": "openai", "name": "OpenAI", "type": "openai", "category": "ai", "description": "OpenAI Chat Completions API（可建多条不同模型）", "icon": "RobotOutlined", "default_config": {"base_url": "https://api.openai.com/v1", "model": "gpt-4o-mini"}},
    {"id": "qwen", "name": "通义千问", "type": "qwen", "category": "ai", "description": "阿里云百炼兼容模式（可建多条不同模型）", "icon": "RobotOutlined", "default_config": {"base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1", "model": "qwen-plus"}},
    {"id": "zhipu", "name": "智谱 GLM", "type": "zhipu", "category": "ai", "description": "智谱开放平台 API（可建多条不同模型）", "icon": "RobotOutlined", "default_config": {"base_url": "https://open.bigmodel.cn/api/paas/v4", "model": "glm-4-flash"}},
    {"id": "moonshot", "name": "月之暗面 Kimi", "type": "moonshot", "category": "ai", "description": "Moonshot OpenAI 兼容 API（可建多条不同模型）", "icon": "RobotOutlined", "default_config": {"base_url": "https://api.moonshot.cn/v1", "model": "moonshot-v1-auto"}},
    {"id": "siliconflow", "name": "硅基流动", "type": "siliconflow", "category": "ai", "description": "SiliconFlow OpenAI 兼容 API（可建多条不同模型）", "icon": "RobotOutlined", "default_config": {"base_url": "https://api.siliconflow.cn/v1", "model": "deepseek-ai/DeepSeek-V3"}},
    {"id": "kuaiai_ocr", "name": "OCR 视觉识别", "type": "kuaiai_ocr", "category": "other", "description": "智能录单与图片 OCR 视觉端点（OpenAI 兼容 image_url）", "icon": "RobotOutlined", "default_config": {"base_url": "https://api.siliconflow.cn/v1", "model": "deepseek-ai/DeepSeek-OCR", "api_key": ""}},
    {"id": "amap", "name": "高德地图", "type": "amap", "category": "other", "description": "物流跟踪看板地图与地址地理编码（JS Key + REST Key）", "icon": "EnvironmentOutlined", "default_config": {"js_key": "", "security_code": "", "rest_key": ""}},
    {"id": "kuaidi100", "name": "快递100", "type": "kuaidi100", "category": "other", "description": "实时快递轨迹查询（授权码 + API Key）", "icon": "CarOutlined", "default_config": {"customer": "", "api_key": ""}},
    {"id": "kdniao", "name": "快递鸟", "type": "kdniao", "category": "other", "description": "即时查询轨迹（用户 ID + API Key）", "icon": "CarOutlined", "default_config": {"ebusiness_id": "", "api_key": ""}},
    {"id": "aliyun_market", "name": "阿里云市场", "type": "aliyun_market", "category": "other", "description": "云市场 API（调用地址 + AppCode + 场景）", "icon": "CloudOutlined", "default_config": {"scene": "express_query", "http_method": "POST", "query_url": "", "app_code": ""}},
    {"id": "tencent_market", "name": "腾讯云市场", "type": "tencent_market", "category": "other", "description": "云市场 API（调用地址 + AppCode + 场景）", "icon": "CloudOutlined", "default_config": {"scene": "express_query", "http_method": "POST", "query_url": "", "app_code": ""}},
]

CATEGORIES = [
    {"key": "all", "label": "全部"},
    {"key": "collaboration", "label": "协作"},
    {"key": "erp", "label": "ERP"},
    {"key": "plm", "label": "PLM"},
    {"key": "crm", "label": "CRM"},
    {"key": "oa", "label": "OA"},
    {"key": "iot", "label": "IoT"},
    {"key": "wms", "label": "WMS"},
    {"key": "storage", "label": "存储"},
    {"key": "ai", "label": "AI"},
    {"key": "other", "label": "其他"},
]


@router.get("", response_model=dict)
async def list_connector_definitions(
    category: Optional[str] = None,
    current_user: User = Depends(soil_get_current_user),
    tenant_id: int = Depends(get_current_tenant),
):
    """
    获取连接器定义列表
    
    返回预置应用连接器定义，供连接器市场展示。
    后续可扩展：从系统配置或数据库读取自定义连接器。
    """
    items = list(PRESET_APP_CONNECTORS)
    if category and category != "all":
        items = [c for c in items if c.get("category") == category]
    return {
        "items": items,
        "categories": CATEGORIES,
    }
