"""单据字段规范扫描（只读）：模型 → 接口 → 页面 的字段贯通比对，输出缺口矩阵。

不连数据库、不改任何代码。模型层用 Tortoise.init_models 只装载元数据。

用法（在 riveredge-backend 下）：
    PYTHONPATH=src python scripts/scan_document_fields.py models [--out 文件]      # 导出模型字段清单（JSON）
    PYTHONPATH=src python scripts/scan_document_fields.py scan [--family 销售] [--doc 单据键] [--out 目录]

登记表与词典在同目录 document_fields/ 下；缺口的业务判断来自人工维护的登记表，
本脚本只负责把事实摆出来。缺口码：
    M    模型缺列
    A录  接口未暴露（创建 / 更新类 schema 里没有）
    A返  接口未返回（响应类 schema 里没有）
    U    页面未使用：字段名（snake / camel）在该单据页面与同模块 shared 目录源码里完全没出现
         带 ? 表示源码里出现过但不是表单 / 列字段；带 ?共享 表示只在应用级共享组件里出现——都需人工确认
"""

from __future__ import annotations

import argparse
import importlib
import json
import re
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = BACKEND_ROOT / "src"
REPO_ROOT = BACKEND_ROOT.parent
SPEC_DIR = Path(__file__).resolve().parent / "document_fields"
DEFAULT_OUT_DIR = REPO_ROOT / ".zcode" / "probe" / "document_fields"

# Tortoise 的反向关系 / 多对多不是本表的列
_RELATION_PREFIXES = ("BackwardFKRelation", "BackwardOneToOneRelation", "ManyToManyRelation", "ThroughField")
_FK_TYPES = ("ForeignKeyFieldInstance", "OneToOneFieldInstance")

FRONTEND_APPS_DIR = REPO_ROOT / "riveredge-frontend" / "src" / "apps"
SHARED_TOKEN_DIRS = (
    FRONTEND_APPS_DIR / "kuaizhizao" / "components",
    FRONTEND_APPS_DIR / "master-data" / "components",
)
SCHEMA_DIRS = (
    SRC_DIR / "apps" / "kuaizhizao" / "schemas",
    SRC_DIR / "apps" / "kuaizhizao" / "finance" / "schemas",
    SRC_DIR / "apps" / "kuaizhizao" / "finance" / "api",  # 票据 / 资金调拨 / 银行账户 / 汇率的接口类内联在路由文件里
    SRC_DIR / "apps" / "master_data" / "schemas",
)
OPEN_SOURCE_APPS = ("kuaizhizao", "kuaiqms", "kuaiems", "master_data")
ID_TYPES = ("Int", "BigInt")
INPUT_CLASS_RE = re.compile(r"(Create|Update|Upsert|Input|Save|Submit)")
# 由服务端维护（状态机 / 审核 / 明细派生）的概念，只要求接口返回，不要求创建时可写
RESPONSE_ONLY_TOKENS = {
    "doc_code", "doc_status", "review", "doc_version", "line_status", "executed_qty", "remaining_qty",
    "total_quantity", "total_amount", "net_amount", "tax_amount", "discount_amount", "fee_amount", "settled_amount", "total_items",
}
# 表单 / 列字段：Form.Item 的 name、表格列的 dataIndex，以及把字段名交给通用组件接管的属性
# （payeeIdField="advancePayeeId"、statusField="status"、partnerIdField="supplierId" 这类 *Field）
PAGE_TOKEN_RE = re.compile(
    r"""\b(?P<kind>name|dataIndex|[A-Za-z]+Field)\s*[=:]\s*(?:"(?P<double>[^"]*)"|'(?P<single>[^']*)'|\{(?P<brace>[^{}]*)\}|\[(?P<bracket>[^\]]*)\])"""
)
STRING_LITERAL_RE = re.compile(r"""["'`](?P<value>[^"'`]+)["'`]""")
# 整块接管某个字段的通用组件：页面源码用到即视为该字段已在页面上结构化使用（字段名写在组件内部）
# 只认页面自身目录（与登记的 extra_page_dirs）；模块 shared 目录里放的是这些构件的定义，不代表页面用上了
_DUAL_QUANTITY_MARKERS = (
    "buildDocumentLineDualQuantityPairColumns",
    "buildDocumentLineDualQuantityFormColumns",
    "buildDocumentLineAuxQuantityDetailColumn",
    "buildDocumentLineDualQuantityDetailColumns",
    "pickDocumentLineDualQuantityFields",
    "documentLineDualQuantityForPush",
)
_PARTNER_MATERIAL_MARKERS = (
    "buildDocumentDetailPartnerMaterialFormColumns",
    "buildPartnerMaterialLineColumns",
)
# 规格 / 型号两列由同一个通用构件给出（只读，选料时按物料资料回填）
_SPEC_MODEL_MARKERS = ("buildDocumentDetailSpecModelFormColumns",)
COMPONENT_FIELD_EVIDENCE = {
    "header": {
        "attachments": ("DocumentAttachmentsField", "DocumentAttachmentsReadonly"),
    },
    "line": {
        "attachments": (
            "LineAttachmentsUpload",
            "buildDocumentLineAttachmentsFormColumn",
            "buildDocumentLineAttachmentsDrawerColumn",
        ),
        "aux_quantity": _DUAL_QUANTITY_MARKERS,
        "aux_unit": _DUAL_QUANTITY_MARKERS,
        "unit_conversion_rate": _DUAL_QUANTITY_MARKERS,
        "partner_material_code": _PARTNER_MATERIAL_MARKERS,
        "partner_material_name": _PARTNER_MATERIAL_MARKERS,
        "material_spec": _SPEC_MODEL_MARKERS,
        "material_model": _SPEC_MODEL_MARKERS,
        "variant_attributes": ("buildLineVariantAttributesColumn",),
    },
}
GAP_CODES = ("M", "A录", "A返", "U", "U?")
GRADE_MARK = {"required": "必填", "recommended": "建议"}


def _ensure_src_on_path() -> None:
    if str(SRC_DIR) not in sys.path:
        sys.path.insert(0, str(SRC_DIR))


def iter_model_modules() -> list[tuple[str, str]]:
    """(应用, 模块名)：以各自的 ORM 注册列表为准。"""
    _ensure_src_on_path()
    from apps.kuaizhizao.orm_models import ORM_MODEL_MODULES as kuaizhizao_modules
    from apps.master_data.orm_models import ORM_MODEL_MODULES as master_data_modules

    return [("kuaizhizao", name) for name in kuaizhizao_modules] + [("master_data", name) for name in master_data_modules]


def load_models() -> list[dict]:
    """装载全部业务模型（不连库），返回按定义顺序排列的模型清单。"""
    from tortoise import Tortoise
    from tortoise.models import Model

    modules = iter_model_modules()
    # 不初始化关系：注册列表之外还有被引用的模型（如 BatchRule），这里只需要列清单
    Tortoise.init_models([name for _, name in modules], "models", _init_relations=False)

    models: list[dict] = []
    for app, module_name in modules:
        module = importlib.import_module(module_name)
        for attr, cls in vars(module).items():
            if not (isinstance(cls, type) and issubclass(cls, Model)):
                continue
            if cls.__module__ != module_name or getattr(cls, "_meta", None) is None or cls._meta.abstract:
                continue
            meta = cls._meta
            fields: dict[str, dict] = {}
            for field_name, field in meta.fields_map.items():
                type_name = type(field).__name__
                if type_name.startswith(_RELATION_PREFIXES):
                    continue
                fields[field_name] = {
                    "type": type_name.replace("FieldInstance", "").replace("Field", "") or type_name,
                    "relation": type_name.startswith(_FK_TYPES),
                    "null": bool(getattr(field, "null", False)),
                    "pk": bool(getattr(field, "pk", False)),
                    "generated": bool(getattr(field, "generated", False)),
                    "desc": getattr(field, "_description", None),
                }
            bases = [base.__name__ for base in cls.__mro__[1:] if base.__module__.startswith(("apps.", "core.", "infra."))]
            doc_first = (cls.__doc__ or "").strip().splitlines()[0] if cls.__doc__ else ""
            models.append(
                {
                    "app": app,
                    "module": module_name,
                    "class": cls.__name__,
                    "table": getattr(meta, "table", None) or meta.db_table,
                    "title": doc_first,
                    "bases": bases,
                    "fields": fields,
                }
            )
    return models


def dump_models(out_file: Path) -> None:
    models = load_models()
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(models, ensure_ascii=False, indent=1), encoding="utf-8")
    total_fields = sum(len(m["fields"]) for m in models)
    print(f"模型 {len(models)} 个，字段 {total_fields} 个 → {out_file}")


# ───────── 词典 ─────────


class Dictionary:
    """词典：把一个列名归到「层 / 概念或实体 / 信息组」。"""

    def __init__(self, data: dict):
        self.groups = data["groups"]
        self.base = {layer: set(names) for layer, names in data["base_fields"].items()}
        self.concepts = data["concepts"]
        self.entities = data["entities"]
        self.alias_index: dict[str, dict[str, str]] = {}
        for layer, concepts in self.concepts.items():
            index: dict[str, str] = {}
            for key, spec in concepts.items():
                for name in spec["any"]:
                    index.setdefault(name, key)
            self.alias_index[layer] = index
        self._prefixes = sorted(
            ((prefix, key) for key, spec in self.entities.items() for prefix in spec["prefixes"]),
            key=lambda item: -len(item[0]),
        )
        self.suffix_rules = data.get("suffix_rules", [])
        # 表头概念可由哪些「落在表头的明细级概念」满足，如 required_date ← line_date
        self.header_equivalents: dict[str, set[str]] = {k: set(v) for k, v in data.get("header_equivalents", {}).items()}

    def classify(self, field: str, layer: str, self_prefixes: tuple[str, ...] = ()) -> dict | None:
        """返回 {kind, key, group, how}；归不了类返回 None。

        self_prefixes 是模型自身名字的前缀（报价单的 quotation、发货通知的 notice）：带它的编号 / 日期 / 名称
        是单据自己的属性，去掉前缀再归类，避免被当成「引用别的单据」。
        """
        if field in self.base[layer]:
            return {"kind": "base", "key": "audit", "group": "H13" if layer != "master" else "M10", "how": "base"}
        plain = self._classify_plain(field, layer)
        for prefix in self_prefixes:
            remainder = field[len(prefix) + 1 :] if field.startswith(prefix + "_") else None
            if remainder not in _SELF_ATTRIBUTES:
                continue
            # 只在该列原本被当成「实体引用」或仅靠后缀推断时才拆，review_status、invoice_type 这类本就正确的不动
            if plain is not None and plain["kind"] not in ("entity", "suffix"):
                break
            inner = self._classify_plain(remainder, layer)
            if inner is not None and inner["kind"] != "base":
                return inner
            direct_key = _DIRECT_ATTRIBUTES.get(layer, {}).get(remainder)
            if direct_key and direct_key in self.concepts[layer]:
                return {"kind": "concept", "key": direct_key, "group": self.concepts[layer][direct_key]["group"], "how": "concept"}
            break
        return plain

    def _classify_plain(self, field: str, layer: str) -> dict | None:
        key = self.alias_index[layer].get(field)
        if key is not None:
            return {"kind": "concept", "key": key, "group": self.concepts[layer][key]["group"], "how": "concept"}
        for prefix, entity_key in self._prefixes:
            if field == prefix or field.startswith(prefix + "_"):
                return {"kind": "entity", "key": entity_key, "group": self.entities[entity_key][layer], "how": "entity"}
        for rule in self.suffix_rules:
            if any(field.endswith(suffix) for suffix in rule["suffixes"]):
                return {"kind": "suffix", "key": rule[layer], "group": rule[layer], "how": "suffix"}
        return None

    def view(self, field: str, layer: str, self_prefixes: tuple[str, ...] = ()) -> dict:
        """表头层：明细级字段（S01）带上它在表身层的概念键；只靠后缀推断的列也补记表身概念键。

        如销售订单表头的 delivery_date：表头层只能按 _date 后缀推断，表身层能明确归到 line_date（行交期）。
        """
        cls = self.classify(field, layer, self_prefixes)
        line_key = None
        s01 = False
        if layer == "header" and (cls is None or cls["group"] == "S01" or cls["how"] == "suffix"):
            line_cls = self.classify(field, "line", self_prefixes)
            if line_cls is not None and line_cls["how"] != "suffix":
                line_key = line_cls["key"]
                if cls is None or cls["group"] == "S01":
                    cls, s01 = dict(line_cls), True
        return {"cls": cls, "s01": s01, "line_key": line_key}

    def resolve(self, token: str, aliases: dict[str, list[str]]) -> list[str] | None:
        """token → 概念 / 实体键列表；词典里没有这个 token 时返回 None。"""
        resolved: list[str] = []
        for key in aliases.get(token, [token]):
            if key not in self.entities and not any(key in self.concepts[layer] for layer in ("header", "line", "master")):
                return None
            resolved.append(key)
        return resolved


# 模型自身前缀后面只认这些「单据属性」，防止把 review_status、operation_id 之类拆坏
_SELF_ATTRIBUTES = {"code", "no", "number", "date", "name", "title", "type"}
# 拆掉自身前缀后仍归不了类时的直接归属（按层）
_DIRECT_ATTRIBUTES = {
    "header": {"code": "doc_code", "no": "doc_code", "number": "doc_code", "date": "doc_date", "name": "doc_title", "title": "doc_title", "type": "doc_type"},
    "master": {"code": "code", "no": "code", "number": "code", "date": "status", "name": "name", "title": "name", "type": "category"},
}
# 类名最后一个词太泛（SalesReview 的 review_time、InspectionPlanStep 的 step_），不单独当作自身前缀
_GENERIC_LAST_TOKENS = {"Item", "Items", "Line", "Lines", "Review", "Member", "Step", "Node", "Task", "Event"}
_LINE_SUFFIX_TOKENS = {"Item", "Items", "Line", "Lines"}


def self_prefixes_of(model_name: str) -> tuple[str, ...]:
    """ShipmentNotice → (shipment_notice, notice)；SalesContractItem → ()。

    表身模型不拆：行上的 sales_order_code 是父单编码快照（来源与关联），不是行自己的单号。
    """
    tokens = re.findall(r"[A-Z]+(?=[A-Z][a-z])|[A-Z][a-z0-9]*|[a-z0-9]+", model_name)
    if not tokens or tokens[-1] in _LINE_SUFFIX_TOKENS:
        return ()
    full_name = "_".join(token.lower() for token in tokens)
    if tokens[-1] in _GENERIC_LAST_TOKENS:
        return (full_name,)
    return (full_name, tokens[-1].lower())


class ModelViews:
    """按需缓存每个模型各层的归类结果，并提供「按键找列」。"""

    def __init__(
        self,
        dictionary: Dictionary,
        models: list[dict],
        self_prefix_overrides: dict[str, tuple[str, ...]] | None = None,
        field_meanings: dict[str, dict[str, dict[str, str]]] | None = None,
    ):
        self.dictionary = dictionary
        self.models = {model["class"]: model for model in models}
        self.self_prefix_overrides = self_prefix_overrides or {}
        # 逐单据的列含义改判：{模型名: {层: {列名: 概念键}}}。
        # 同名列在不同单据上含义可能相反：采购订单 total_amount 存未税、net_amount 存价税合计。
        self.field_meanings = field_meanings or {}
        self._views: dict[tuple[str, str], dict[str, dict]] = {}

    def view(self, model_name: str, layer: str) -> dict[str, dict]:
        cache_key = (model_name, layer)
        if cache_key not in self._views:
            self_prefixes = self_prefixes_of(model_name) + self.self_prefix_overrides.get(model_name, ())
            view = {
                field: self.dictionary.view(field, layer, self_prefixes) for field in self.models[model_name]["fields"]
            }
            for field, key in self.field_meanings.get(model_name, {}).get(layer, {}).items():
                spec = self.dictionary.concepts[layer].get(key)
                # 一单一对象的表头带着明细级概念的列（委外单表头的已收货数量 = 已执行数量）：表头层按表身概念改判
                line_concept = spec is None and layer == "header"
                if line_concept:
                    spec = self.dictionary.concepts["line"].get(key)
                if field in view and spec is not None:
                    view[field] = {
                        "cls": {"kind": "concept", "key": key, "group": spec["group"], "how": "concept"},
                        "s01": line_concept,
                        "line_key": key if line_concept else None,
                    }
            self._views[cache_key] = view
        return self._views[cache_key]

    def fields_for_keys(self, model_name: str, layer: str, keys: set[str]) -> list[str]:
        equivalents: set[str] = set()
        if layer == "header":
            for key in keys:
                equivalents |= self.dictionary.header_equivalents.get(key, set())
        matched = []
        for field, entry in self.view(model_name, layer).items():
            cls = entry["cls"]
            if cls is not None and cls["kind"] in ("concept", "entity") and cls["key"] in keys:
                matched.append(field)
            elif cls is not None and entry["line_key"] in equivalents:
                # 表头只靠后缀推断、但表身概念能对上的列（销售订单表头 delivery_date → line_date）
                matched.append(field)
            elif layer == "header" and cls is not None and cls["how"] == "suffix" and entry["line_key"] in keys:
                # 一单一对象的表头带着明细级价格列（委外单表头的 tax_rate 按 _rate 只能推断到金额组）：
                # 表身层正好是所请求的概念时也算对上
                matched.append(field)
        return matched


# ───────── 接口层 / 页面层 取证 ─────────


def load_schema_classes() -> dict[str, set[str]]:
    """AST 解析手写 pydantic：{类名: {字段名}}（只取类体一层的注解赋值与赋值）。"""
    import ast

    own_fields: dict[str, set[str]] = {}
    base_names: dict[str, list[str]] = {}
    for directory in SCHEMA_DIRS:
        for path in sorted(directory.rglob("*.py")):
            try:
                tree = ast.parse(path.read_text(encoding="utf-8"))
            except SyntaxError:
                continue
            for node in tree.body:
                if not isinstance(node, ast.ClassDef):
                    continue
                names: set[str] = set()
                base_names[node.name] = [base.id for base in node.bases if isinstance(base, ast.Name)]
                for stmt in node.body:
                    targets: list[ast.expr] = []
                    if isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name):
                        targets = [stmt.target]
                    elif isinstance(stmt, ast.Assign):
                        targets = [t for t in stmt.targets if isinstance(t, ast.Name)]
                    for target in targets:
                        if not target.id.startswith("_"):
                            names.add(target.id)
                own_fields.setdefault(node.name, set()).update(names)

    # Create / Update 类多继承自 XxxBase，字段定义在父类里：按类名把继承链上的字段并进来
    resolved: dict[str, set[str]] = {}

    def resolve(name: str, stack: tuple[str, ...] = ()) -> set[str]:
        if name in resolved:
            return resolved[name]
        fields = set(own_fields.get(name, set()))
        if name not in stack:
            for base in base_names.get(name, []):
                if base in own_fields:
                    fields |= resolve(base, stack + (name,))
        resolved[name] = fields
        return fields

    return {name: resolve(name) for name in own_fields}


def schema_classes_for(
    schema_classes: dict[str, set[str]],
    model_names: list[str],
    all_model_names: list[str] | None = None,
) -> list[tuple[str, str, set[str]]]:
    """把 schema 类归到 (模型名, 类名, 字段)：类名以本单据的某个模型名开头，剩余部分须以大写起头（驼峰边界）。

    别的单据已登记了更长的模型名前缀时不算本单据的：PaymentApplication* 的接口类不归到 Payment 名下，
    SalesOrderChangeOrder* 不归到 SalesOrder 名下。all_model_names 给全部已登记模型名，用来判断这种更长前缀。
    """
    own = set(model_names)
    ordered = sorted(own, key=len, reverse=True)
    foreign = sorted({name for name in (all_model_names or own) if name not in own}, key=len, reverse=True)
    matched: list[tuple[str, str, set[str]]] = []
    for class_name, fields in schema_classes.items():
        for model_name in ordered:
            if class_name == model_name:
                matched.append((model_name, class_name, fields))
                break
            if not class_name.startswith(model_name):
                continue
            remainder = class_name[len(model_name):]
            if not remainder[:1].isupper():
                continue
            if any(
                len(other) > len(model_name) and class_name.startswith(other)
                for other in foreign
            ):
                continue
            matched.append((model_name, class_name, fields))
            break
    return matched


def page_tokens(page_dir: Path) -> tuple[set[str], set[str], dict[str, set[str]]]:
    """页面目录（或登记进来的单个表单组件文件）的 (结构化字段名, 源码里出现过的全部标识符, 通用组件接管的字段 {层: {字段名}})。

    结构化字段名 = Form.Item 的 name 与表格列的 dataIndex（含 name={[...]} / dataIndex=[...] 里的字面量），
    以及经 *Field 属性交给通用组件接管的字段名（payeeIdField="advancePayeeId" 这类）；
    全部标识符用来兜底：字段名只要在页面源码里以 snake_case 或 camelCase 出现过，就不算「页面完全没用到」。
    """
    structured: set[str] = set()
    identifiers: set[str] = set()
    component_structured: dict[str, set[str]] = {"header": set(), "line": set()}
    if page_dir.is_file():
        paths = [page_dir]
    elif page_dir.is_dir():
        paths = sorted(page_dir.rglob("*"))
    else:
        return structured, identifiers, component_structured
    for path in paths:
        if path.suffix not in (".tsx", ".ts") or "reports" in path.parts:
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        identifiers.update(re.findall(r"[A-Za-z_][A-Za-z0-9_]+", text))
        for layer, evidence in COMPONENT_FIELD_EVIDENCE.items():
            for field, markers in evidence.items():
                if any(marker in text for marker in markers):
                    component_structured[layer].add(field)
        for match in PAGE_TOKEN_RE.finditer(text):
            literal = match.group("double") if match.group("double") is not None else match.group("single")
            if literal is not None:
                values = [literal]
            else:
                inner = match.group("brace") if match.group("brace") is not None else match.group("bracket") or ""
                values = STRING_LITERAL_RE.findall(inner)
            structured.update(values)
    return structured, identifiers, component_structured


def _is_specific(field: str) -> bool:
    """code / name / status 这类单词列名不算「页面源码里出现过」的证据。"""
    return "_" in field or any(ch.isupper() for ch in field) or len(field) >= 10


def camel_case(field: str) -> str:
    parts = field.split("_")
    return parts[0] + "".join(part[:1].upper() + part[1:] for part in parts[1:])


def field_in_tokens(field: str, tokens: set[str]) -> bool:
    """列名 snake_case ↔ 页面 snake_case / camelCase / 嵌套写法（header.customer_id、customer_id.name）。"""
    for candidate in (field, camel_case(field)):
        if any(token == candidate or token.startswith(candidate + ".") or token.startswith(candidate + "[") for token in tokens):
            return True
        if any(token.endswith("." + candidate) for token in tokens):
            return True
    return False


def page_sources_for(page: str) -> list[Path]:
    """登记的一个页面 → 实际要扫的目录：页面本身 + 同模块的 shared 目录。"""
    app, _, rest = page.partition("/")
    module = rest.split("/", 1)[0] if "/" in rest else ""
    directories = [page_dir_for(page)]
    if module:
        directories.append(FRONTEND_APPS_DIR / app / "pages" / module / "shared")
    if app == "master-data":
        directories.append(FRONTEND_APPS_DIR / app / "pages" / "shared")
    return directories


def page_dir_for(page: str) -> Path:
    app, _, rest = page.partition("/")
    return FRONTEND_APPS_DIR / app / "pages" / rest


def menu_pages() -> list[str]:
    """四个开源应用 manifest 菜单的全部叶子页面，格式同登记表的 pages（应用/模块/页面）。"""
    pages: list[str] = []

    def walk(node: dict, app: str) -> None:
        children = node.get("children") or []
        if children:
            for child in children:
                walk(child, app)
            return
        path = node.get("path") or ""
        if "/apps/" in path:
            pages.append(path.split("/apps/", 1)[1])

    for app in OPEN_SOURCE_APPS:
        manifest = json.loads((SRC_DIR / "apps" / app / "manifest.json").read_text(encoding="utf-8"))
        walk(manifest["menu_config"], app)
    return pages


# ───────── 扫描 ─────────


def _gap_code(result: dict) -> str:
    if not result["model_fields"]:
        return "M"
    codes = []
    if result["api_known"]:
        if not result["api_in"]:
            codes.append("A录")
        if not result["api_out"]:
            codes.append("A返")
    if not result["page_structured"]:
        if result["page_any"] or result["page_generic"]:
            codes.append("U?")
        elif result["shared_any"]:
            codes.append("U?共享")
        else:
            codes.append("U")
    return "/".join(codes)


def _doc_exclusions(doc: dict) -> set[str]:
    """not_applicable（list 或 dict 的键）与 accepted_gaps 的键，统一成 {'layer.token'}。"""
    excluded: set[str] = set()
    for section in ("not_applicable", "accepted_gaps"):
        value = doc.get(section)
        if isinstance(value, dict):
            excluded.update(value.keys())
        elif isinstance(value, list):
            excluded.update(value)
    return excluded


def scan(args: argparse.Namespace) -> None:
    import yaml

    dictionary = Dictionary(yaml.safe_load((SPEC_DIR / "field_dictionary.yaml").read_text(encoding="utf-8")))
    spec = yaml.safe_load((SPEC_DIR / "document_field_spec.yaml").read_text(encoding="utf-8"))
    models = load_models()
    # 类名最后一个词太泛时由登记表补充自身前缀（SalesReview 的 review_code / review_date）
    self_prefix_overrides = {
        doc["header"]: tuple(doc["self_prefixes"])
        for doc in spec["documents"].values()
        if doc.get("self_prefixes")
    }
    # 逐单据的列含义改判：header 段落到表头模型，line 段落到全部表身模型
    field_meanings: dict[str, dict[str, dict[str, str]]] = {}
    for doc in spec["documents"].values():
        for layer_key, mapping in (doc.get("field_meanings") or {}).items():
            targets = [doc["header"]] if layer_key == "header" else list(doc.get("lines", []))
            for model_name in targets:
                field_meanings.setdefault(model_name, {})[layer_key] = mapping
    views = ModelViews(dictionary, models, self_prefix_overrides, field_meanings)
    schema_classes = load_schema_classes()
    aliases = spec.get("aliases", {})
    # 登记表里出现过的全部模型名（表头 / 表身 / 子表），接口类归类时用来排除别处更长的模型名前缀
    registered_model_names = sorted(
        {
            name
            for doc in spec["documents"].values()
            for name in [doc["header"]] + list(doc.get("lines", [])) + list(doc.get("children", []))
        }
    )

    # 应用级共享组件：字段名只在这里出现时标「U?共享」，留给人工确认
    shared_structured: set[str] = set()
    shared_identifiers: set[str] = set()
    for directory in SHARED_TOKEN_DIRS:
        structured, identifiers, _ = page_tokens(directory)
        shared_structured |= structured
        shared_identifiers |= identifiers

    documents: dict[str, dict] = {}
    unknown_tokens: set[str] = set()
    missing_models: set[str] = set()
    missing_pages: set[str] = set()
    for doc_key, doc in spec["documents"].items():
        if args.family and args.family not in (doc["family"], spec["families"][doc["family"]]["title"]):
            continue
        if args.doc and doc_key != args.doc:
            continue
        family = spec["families"][doc["family"]]
        kind = doc.get("kind", "document")
        header_name = doc["header"]
        line_names = doc.get("lines", [])
        for model_name in [header_name] + line_names + doc.get("children", []):
            if model_name not in views.models:
                missing_models.add(model_name)
        if header_name not in views.models:
            continue
        level = "line" if line_names else "summary"

        structured: set[str] = set()
        identifiers: set[str] = set()
        component_structured: dict[str, set[str]] = {"header": set(), "line": set()}
        # 表单 / 明细表整块放在应用级组件目录里的单据（如变更单明细表），把组件目录一并当作页面取证；
        # 只有个别表单件放在应用级组件目录的（如委外表头字段），按文件登记取证范围
        extra_dirs = [FRONTEND_APPS_DIR / extra for extra in doc.get("extra_page_dirs", [])]
        extra_files = [FRONTEND_APPS_DIR / extra for extra in doc.get("extra_page_files", [])]
        for page in doc.get("pages", []):
            if not page_dir_for(page).is_dir():
                missing_pages.add(page)
            page_dirs = page_sources_for(page)
            for directory in page_dirs + extra_dirs + extra_files:
                page_structured, page_identifiers, page_component = page_tokens(directory)
                structured |= page_structured
                identifiers |= page_identifiers
                if directory == page_dirs[0] or directory in extra_dirs or directory in extra_files:
                    for component_layer in component_structured:
                        component_structured[component_layer] |= page_component[component_layer]
        # 页面用的字段名与模型列名不同时（接口对响应字段改了名）登记别名：{模型列名: [页面字段名]}
        page_aliases: dict[str, list[str]] = doc.get("page_field_aliases") or {}

        def page_names(field: str) -> list[str]:
            return [field] + list(page_aliases.get(field, []))

        input_fields: set[str] = set()
        output_fields: set[str] = set()
        schema_class_names: list[str] = []
        for _, class_name, fields in schema_classes_for(
            schema_classes,
            [header_name] + line_names + doc.get("schemas", []),
            registered_model_names,
        ):
            schema_class_names.append(class_name)
            if INPUT_CLASS_RE.search(class_name):
                input_fields |= fields
            else:
                output_fields |= fields

        excluded = _doc_exclusions(doc)
        results: list[dict] = []
        layers_to_check = [("master", "master")] if kind in ("master", "config") else [("header", "header"), ("line", "line")]
        if kind == "log":
            layers_to_check = []
        for section, layer in layers_to_check:
            for grade in ("required", "recommended"):
                for token in family.get(section, {}).get(grade, []):
                    if f"{layer}.{token}" in excluded:
                        continue
                    keys = dictionary.resolve(token, aliases)
                    if keys is None:
                        unknown_tokens.add(token)
                        continue
                    key_set = set(keys)
                    if layer == "line" and level == "summary":
                        # 汇总级单据：明细级概念落在表头上
                        fields = views.fields_for_keys(header_name, "header", key_set)
                    elif layer == "line":
                        fields = [f for line_name in line_names for f in views.fields_for_keys(line_name, "line", key_set)]
                    else:
                        fields = views.fields_for_keys(header_name, layer, key_set)
                    result = {
                        "layer": layer,
                        "token": token,
                        "grade": grade,
                        "model_fields": fields,
                        "api_known": bool(schema_class_names),
                        "api_in": token in RESPONSE_ONLY_TOKENS or any(f in input_fields for f in fields),
                        "api_out": any(f in output_fields for f in fields),
                    "page_structured": bool(doc.get("skip_page_check"))
                    or any(field_in_tokens(name, structured) for f in fields for name in page_names(f))
                    or any(f in component_structured.get(layer, ()) for f in fields),
                    # 太泛的列名（code / name / status / notes）在源码里到处都是，不拿「源码出现过」当证据
                    "page_any": any(
                        field_in_tokens(name, identifiers) for f in fields if _is_specific(f) for name in page_names(f)
                    ),
                    # 全是 code / unit 这类泛列名时，页面源码里出现与否不能当证据
                    "page_generic": all(not _is_specific(f) for f in fields),
                    "shared_any": any(
                        field_in_tokens(name, shared_identifiers) for f in fields if _is_specific(f) for name in page_names(f)
                    ),
                    }
                    result["gap"] = _gap_code(result)
                    results.append(result)

        s01: list[dict] = []
        if kind == "document" and level == "line":
            s01 = [
                {"field": field, "key": entry["cls"]["key"], "group": entry["cls"]["group"]}
                for field, entry in views.view(header_name, "header").items()
                if entry["s01"]
            ]
        documents[doc_key] = {
            "title": doc.get("title", doc_key),
            "family": doc["family"],
            "kind": kind,
            "level": level,
            "header": header_name,
            "lines": line_names,
            "has_schema": bool(schema_class_names),
            "schema_classes": schema_class_names,
            "results": results,
            "s01": s01,
        }

    # 文本人员字段：人员 / 部门实体的列里没有任何 id 列
    text_person_fields: list[dict] = []
    for doc_key, doc in spec["documents"].items():
        for model_name in [doc["header"]] + doc.get("lines", []):
            model = views.models.get(model_name)
            if model is None:
                continue
            layer = "master" if doc.get("kind") in ("master", "config", "log") else "line" if model_name in doc.get("lines", []) else "header"
            by_entity: dict[str, list[str]] = {}
            for field, entry in views.view(model_name, layer).items():
                cls = entry["cls"]
                # assigned_at 这类时间列只是前缀撞上了人员实体，不算姓名快照
                if cls and cls["kind"] == "entity" and dictionary.entities[cls["key"]].get("person") and not field.endswith(("_at", "_date", "_time")):
                    by_entity.setdefault(cls["key"], []).append(field)
            for entity_key, fields in by_entity.items():
                has_id = any(model["fields"][f]["relation"] or model["fields"][f]["type"] in ID_TYPES or f.endswith("_id") for f in fields)
                if not has_id:
                    text_person_fields.append({"doc": doc_key, "model": model_name, "entity": entity_key, "fields": sorted(fields)})

    # 未归类列
    unclassified: dict[str, list[str]] = {}
    for doc_key, doc in spec["documents"].items():
        for model_name in [doc["header"]] + doc.get("lines", []):
            if model_name not in views.models:
                continue
            layer = "master" if doc.get("kind") in ("master", "config", "log") else "line" if model_name in doc.get("lines", []) else "header"
            names = [field for field, entry in views.view(model_name, layer).items() if entry["cls"] is None]
            if names:
                unclassified[f"{doc_key}:{model_name}"] = names

    # 登记完整性
    out_prefixes = tuple(spec.get("out_of_scope_modules", []))
    out_suffixes = tuple(spec.get("out_of_scope_suffixes", []))
    registered = {n for d in spec["documents"].values() for n in [d["header"]] + d.get("lines", []) + d.get("children", [])}
    unregistered_models = [
        f"{m['class']}（{m['title']}，{m['module'].rsplit('.', 1)[-1]}）"
        for m in models
        if m["class"] not in registered and not m["module"].startswith(out_prefixes) and not m["class"].endswith(out_suffixes)
    ]
    all_model_names = [m["class"] for m in models]
    schema_unmatched = sorted(set(schema_classes) - {c for _, c, _ in schema_classes_for(schema_classes, all_model_names)})
    doc_pages = [p for d in spec["documents"].values() for p in d.get("pages", [])]
    skip_pages = tuple(spec.get("pages_without_fields", []))
    unregistered_pages = [
        p for p in menu_pages() if not p.startswith(skip_pages) and not any(p == q or p.startswith(q + "/") for q in doc_pages)
    ]

    summary = {
        "documents": len(documents),
        "gap_rows": sum(1 for d in documents.values() for r in d["results"] if r["gap"]),
        "by_code": {},
        "by_family": {},
        "unknown_tokens": sorted(unknown_tokens),
        "missing_models": sorted(missing_models),
        "missing_pages": sorted(missing_pages),
        "schema_unmatched_count": len(schema_unmatched),
        "docs_without_schema": sorted(k for k, d in documents.items() if d["kind"] != "log" and not d["has_schema"]),
        "unregistered_models": unregistered_models,
        "unregistered_pages": unregistered_pages,
    }
    for doc in documents.values():
        for result in doc["results"]:
            for code in GAP_CODES:
                hit = result["gap"] == "M" if code == "M" else any(part.startswith(code) for part in result["gap"].split("/"))
                if hit:
                    summary["by_code"][code] = summary["by_code"].get(code, 0) + 1
                    family_key = f"{doc['family']}:{code}"
                    summary["by_family"][family_key] = summary["by_family"].get(family_key, 0) + 1

    payload = {
        "summary": summary,
        "documents": documents,
        "text_person_fields": text_person_fields,
        "unclassified": unclassified,
        "schema_unmatched": schema_unmatched,
    }
    out_dir = Path(args.out) if args.out else DEFAULT_OUT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "scan_result.json").write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    (out_dir / "scan_report.md").write_text(_render_report(spec, payload), encoding="utf-8")

    print(f"单据 {summary['documents']} 张，缺口行 {summary['gap_rows']} 条 → {out_dir / 'scan_report.md'}")
    print("  缺口码：" + "，".join(f"{code} {summary['by_code'].get(code, 0)}" for code in GAP_CODES))
    print(f"  登记表里词典没有的 token：{summary['unknown_tokens']}")
    print(f"  登记表里找不到的模型：{summary['missing_models']}")
    print(f"  登记表里找不到的页面目录：{summary['missing_pages']}")
    print(f"  接口层没匹配到 schema 类的单据 {len(summary['docs_without_schema'])} 张：{summary['docs_without_schema']}")
    print(f"  未匹配到任何模型的 schema 类 {len(schema_unmatched)} 个")
    print(f"  未登记模型 {len(unregistered_models)} 个：{unregistered_models}")
    print(f"  未登记页面 {len(unregistered_pages)} 个：{unregistered_pages}")
    print(f"  文本人员字段（人员 / 部门实体没有 id 列）{len(text_person_fields)} 组；未归类列 {sum(len(v) for v in unclassified.values())} 个")


def _render_report(spec: dict, payload: dict) -> str:
    documents = payload["documents"]
    summary = payload["summary"]
    lines: list[str] = ["# 单据字段规范扫描报告", ""]
    lines.append(f"单据 {summary['documents']} 张，缺口行 {summary['gap_rows']} 条。")
    lines.append("")
    lines.append("## 缺口按族")
    lines.append("")
    lines.append("| 族 | M 模型缺列 | A录 | A返 | U 页面未使用 | U? 需人工确认 |")
    lines.append("|---|---|---|---|---|---|")
    for key, family in spec["families"].items():
        row = [summary["by_family"].get(f"{key}:{code}", 0) for code in GAP_CODES]
        if any(row):
            lines.append(f"| {key} {family['title']} | " + " | ".join(str(n) for n in row) + " |")
    lines.append("")
    lines.append("## 逐单据缺口")
    lines.append("")
    current_family = None
    for doc_key, doc in documents.items():
        gaps = [r for r in doc["results"] if r["gap"]]
        if doc["kind"] == "log" or (not gaps and not doc["s01"]):
            continue
        if doc["family"] != current_family:
            current_family = doc["family"]
            lines.append(f"### {current_family} — {spec['families'][current_family]['title']}")
            lines.append("")
        level_name = "明细级" if doc["level"] == "line" else "汇总级"
        lines.append(f"**{doc['title']}（{doc_key}，{level_name}，{doc['kind']}）**")
        lines.append("")
        if not doc["has_schema"]:
            lines.append("- 接口层：没有匹配到任何 schema 类，A 列无法判断")
        if doc["s01"]:
            lines.append("- 表头上的明细级字段（S01）：" + "、".join(f"{i['field']}→{i['group']}" for i in doc["s01"]))
        if gaps:
            lines.append("")
            lines.append("| 层 | 概念 | 级别 | 缺口 | 模型列 |")
            lines.append("|---|---|---|---|---|")
            for r in gaps:
                fields = "、".join(r["model_fields"][:5]) + ("…" if len(r["model_fields"]) > 5 else "")
                lines.append(f"| {r['layer']} | {r['token']} | {GRADE_MARK[r['grade']]} | {r['gap']} | {fields} |")
        lines.append("")
    lines.append("## 只有文本、没有 id 的人员 / 部门列（规范 R4）")
    lines.append("")
    for item in payload["text_person_fields"]:
        lines.append(f"- {item['doc']} / {item['model']} / {item['entity']}：{'、'.join(item['fields'])}")
    lines.append("")
    lines.append("## 未归类列（人工归并进词典）")
    lines.append("")
    for key, names in payload["unclassified"].items():
        lines.append(f"- {key}：{'、'.join(names)}")
    lines.append("")
    lines.append("## 登记表问题")
    lines.append("")
    lines.append(f"- 词典里没有的 token：{summary['unknown_tokens']}")
    lines.append(f"- 找不到的模型：{summary['missing_models']}")
    lines.append(f"- 找不到的页面目录：{summary['missing_pages']}")
    lines.append(f"- 接口层没匹配到 schema 类的单据：{summary['docs_without_schema']}")
    lines.append(f"- 未匹配到任何模型的 schema 类：{payload['schema_unmatched']}")
    lines.append(f"- 未登记模型：{summary['unregistered_models']}")
    lines.append(f"- 未登记页面：{summary['unregistered_pages']}")
    lines.append("")
    return "\n".join(lines)


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="单据字段规范扫描（只读）")
    sub = parser.add_subparsers(dest="command", required=True)
    p_models = sub.add_parser("models", help="导出模型字段清单")
    p_models.add_argument("--out", default=str(DEFAULT_OUT_DIR / "models.json"))
    p_scan = sub.add_parser("scan", help="输出四层缺口矩阵")
    p_scan.add_argument("--family", default=None)
    p_scan.add_argument("--doc", default=None)
    p_scan.add_argument("--out", default=None)
    args = parser.parse_args()
    if args.command == "models":
        dump_models(Path(args.out))
    else:
        scan(args)


if __name__ == "__main__":
    main()
