"""功能权限动作规范（RBAC 层）。"""

from __future__ import annotations

STANDARD_ACTIONS: set[str] = {
    "create",
    "read",
    "update",
    "delete",
    "assign",
    "audit",
    "submit",
    "approve",
    "reject",
    "revoke",
    "execute",
    "complete",
    "import",
    "export",
    "print",
    "display",
    # 列表工具栏 SyncPushHub 显隐（按角色分配，勿放业务配置）
    "sync",
    "push",
    # 已在应用 manifest 使用的业务动作（新增须先登记此处再写入 manifest）
    "claim",
    "recycle",
    "release",
    "collaborate",
    "publish",
    "close",
    "obsolete",
    # 试模单等业务子操作（manifest 声明后由路由路径映射，勿用 update 代替）
    "dispatch",
    "recall",
    "confirm_adjustment",
    # PLM 项目零件规格上传
    "upload-part-spec",
    # 应用管理破坏性操作（须搭配 RBAC + 二次确认）
    "reset-data",
    # 按销售订单生成全流程演示数据
    "flow-generate",
    # 开放 API 凭证管理
    "manage",
    # 详情抽屉附件中心 Tab（与单据 :read 解耦，工单等 manifest 单独声明）
    "view-attachments",
}

def canonical_action(action: str) -> str:
    return (action or "").strip().lower()


def is_standard_action(action: str) -> bool:
    return canonical_action(action) in STANDARD_ACTIONS


# 功能权限展示文案唯一真源（权限同步 name、角色矩阵 label）；排序见 manifest.permissions 数组顺序
ACTION_DISPLAY_LABELS: dict[str, str] = {
    "create": "新建",
    "read": "查看",
    "update": "编辑",
    "delete": "删除",
    "import": "导入",
    "export": "导出",
    "print": "打印",
    "display": "回显",
    "sync": "显示同步",
    "push": "显示推送",
    "submit": "提交",
    "audit": "审核",
    "approve": "审核",
    "reject": "审核",
    "assign": "分配",
    "execute": "执行",
    "complete": "完修",
    "revoke": "撤销",
    "dispatch": "发出",
    "confirm_adjustment": "确认调整",
    "recall": "确认收回",
    "reset-data": "重置数据",
    "flow-generate": "流程造数",
    "claim": "认领",
    "recycle": "回收",
    "release": "释放",
    "collaborate": "协作",
    "publish": "发布",
    "close": "关闭",
    "obsolete": "作废",
    "upload-part-spec": "上传部品规格书",
    "view-attachments": "详情附件",
}

PERMISSION_CODE_DISPLAY_LABELS: dict[str, str] = {
    "kuaizhizao:rework-order:release": "下达",
    "kuaizhizao:equipment-board-visit:display": "修订参观展示",
    "kuaizhizao:equipment-board-visit:read": "查看参观展示修订",
    "kuaizhizao:sales-review:submit": "下达",
    "kuaizhizao:sales-review:approve": "评审",
    "kuaizhizao:sales-review:execute": "下推订单",
    "kuaizhizao:inbound:execute": "确认入库",
    "kuaizhizao:outbound:execute": "确认出库",
    "kuaizhizao:quality-management-incoming-inspection:execute": "检验",
    "kuaizhizao:quality-management-process-inspection:execute": "检验",
    "kuaizhizao:quality-management-finished-goods-inspection:execute": "检验",
    "kuaizhizao:quality-management-oqc-inspection:execute": "检验",
    "master-data:process:drawing-loan:complete": "归还",
    "master-data:material-batch:execute": "生成批次号",
    "master-data:material-serial:execute": "生成序列号",
    "kuaiplm:mold-sample:execute": "用印",
    "kuaiplm:mold-sample:complete": "存档",
    "system:application-connection:execute": "同步通讯录",
    "system:open-api:manage": "管理开放凭证",
    "system:document-time-rewrite:read": "查看单据时间修正",
    "system:document-time-rewrite:execute": "执行单据时间修正",
    "system:document-global-view:read": "全局档案总查看",
    "system:document-senior-author:read": "资深制定方历史版本",
    "ind-foreign-trade:sales-team:read": "查看团队跟进",
}

# app_code → 该应用自有的「权限码 → 展示文案」（定制应用在 extension_hooks 导入时登记）
_APP_PERMISSION_CODE_DISPLAY_LABELS: dict[str, dict[str, str]] = {}


def register_app_permission_code_display_labels(app_code: str, labels: dict[str, str]) -> None:
    """登记某个应用自有的权限展示文案；权限码必须以 ``{app_code}:`` 开头，且不得与已有文案重复。"""
    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("权限展示文案登记必须提供 app_code")
    prefix = f"{owner}:"
    registered: dict[str, str] = {}
    for raw_code, label in labels.items():
        code = str(raw_code or "").strip().lower()
        if not code.startswith(prefix) or not str(label or "").strip():
            raise ValueError(f"应用 {owner} 的权限展示文案不合法: {raw_code!r}")
        if code in PERMISSION_CODE_DISPLAY_LABELS or code in registered:
            raise ValueError(f"应用 {owner} 的权限展示文案与已有登记重复: {code}")
        registered[code] = str(label).strip()
    _APP_PERMISSION_CODE_DISPLAY_LABELS[owner] = registered


def permission_code_display_label(code: str) -> str:
    """权限码的展示文案（内核 + 已登记应用）；未登记返回空串。"""
    from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded

    normalized = (code or "").strip().lower()
    label = PERMISSION_CODE_DISPLAY_LABELS.get(normalized, "")
    if label:
        return label
    ensure_dedicated_runtime_hooks_loaded()
    for app_labels in _APP_PERMISSION_CODE_DISPLAY_LABELS.values():
        if normalized in app_labels:
            return app_labels[normalized]
    return ""


# 编写 manifest.permissions 时的动作顺序参考
MANIFEST_ACTION_ORDER: tuple[str, ...] = (
    "read",
    "view-attachments",
    "create",
    "delete",
    "update",
    "display",
    "import",
    "export",
    "submit",
    "revoke",
    "approve",
    "audit",
    "reject",
    "print",
    "sync",
    "push",
    "assign",
    "execute",
    "complete",
    "close",
    "obsolete",
    "claim",
    "recycle",
    "release",
    "publish",
    "dispatch",
    "recall",
    "confirm_adjustment",
)


def action_display_label(action: str) -> str:
    act = canonical_action(action)
    return ACTION_DISPLAY_LABELS.get(act, act or "未知动作")
