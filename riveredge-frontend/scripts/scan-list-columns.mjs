/**
 * 门禁：基础应用列表列规范（规范见 .agents/skills/basic-app-list-columns）。
 *
 * 列序真源 = *_LIST_FIELD_RANK + alignProColumns；列宽真源 = LIST_FIELD_COLUMN_WIDTHS（listFieldColumnWidths）。
 * 本脚本把真正的 alignProColumns 加载进来跑一遍（不是另写一套规则），逐个调用点核对：
 *
 *   unaligned-list              列表页（index.tsx / *ListPage.tsx / *Screen.tsx）没走 alignProColumns
 *   doc-no-not-first            排完序后第一列不是本页单号 / 编码（段位 > 10.9）
 *   page-owns-registered-width  已登记字段仍手写 width / minWidth（页面与字段表双写；同一定义处处被字段表接管才算）
 *   unregistered-field-widths   未登记字段在各页面手写了 3 种以上不同宽度（应进字段表）
 *   unranked-key                列的 key 没进 rank map（落在 91.5 未登记段）
 *   identity-conflict           同一列的 key 与 dataIndex 是两个不同的已登记字段（身份自相矛盾）
 *
 * 存量记在 scripts/scan-list-columns.baseline.json，只降不升：新增违规即失败；
 *   清掉存量后跑 `--update-baseline` 收口。确需页面自定宽度：展开 LIST_FIELD_PAGE_OWN_WIDTH_FLAGS 并写明原因。
 *
 * 范围：定制应用（funide-oa / haoligo 用各自的物理副本）不扫；unaligned-list / doc-no-not-first /
 *   unregistered-field-widths 只管基础应用（apps/kuaizhizao/pages、apps/master-data/pages），
 *   其余规则管所有调用共用 alignProColumns 的通用应用。
 *
 * 用法：
 *   npm run scan:list-columns                                  门禁
 *   node scripts/scan-list-columns.mjs --update-baseline      把当前存量写回基线
 *   node scripts/scan-list-columns.mjs --audit <tsv>          导出逐列明细（排查 / 定稿用）
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');
const BASELINE_FILE = path.join(HERE, 'scan-list-columns.baseline.json');
const ALIGN_FILE = path.join(SRC, 'apps/kuaizhizao/pages/sales-management/shared/documentFieldAlignment.ts');
const WIDTHS_FILE = path.join(SRC, 'apps/kuaizhizao/pages/sales-management/shared/listFieldColumnWidths.ts');
const WAREHOUSE_FILE = path.join(SRC, 'apps/kuaizhizao/pages/warehouse-management/shared/warehouseDocListFieldRank.ts');
const ENGINE_FILE = path.join(SRC, 'components/uni-table/uniTableLayoutEngine.ts');
const ENGINE_UTILS_FILE = path.join(SRC, 'utils/uniTableLayoutColumns.ts');
/** 基础应用范围（列序规则只管这里） */
const BASIC_ROOTS = ['apps/kuaizhizao/pages', 'apps/master-data/pages'];
/** 定制应用走各自副本，不扫 */
const SKIP_DIRS = new Set(['funide-oa', 'haoligo', 'node_modules']);
/** 列表页文件名（unaligned-list 用） */
const LIST_PAGE_FILE = /(^|[\\/])(index|[^\\/]*ListPage|[^\\/]*Screen)\.tsx$/;
/** 标识段上限（不含）：与 documentFieldAlignment 的排头段一致——10–14 是单号 / 编码 / 主标识，15 起是伙伴主称谓 */
const DOC_NO_MAX_RANK = 15;
/**
 * 编号类列：键以 code / no / number 结尾、叠列拆出的 `__code` 附列，或表头本身就是 单号 / 编码 / 图号 这类。
 * 来源单号 / 关联单据这类引用列段位在 15 之后，自然排除。
 */
const isDocNoColumn = (r) =>
  /(^|_)(code|no|number|No|Code|No|Number)$/.test(r.key || '') ||
  /__code$/.test(r.key || '') ||
  /单号|编号|编码|代码|图号|文号|票号|工号|账号|批号|箱号|车牌|证书号/.test(r.title || '');
const DEFAULT_UNRANKED_FIELD_RANK = 91.5;

const args = process.argv.slice(2);
const auditIndex = args.indexOf('--audit');
const AUDIT_FILE = auditIndex >= 0 ? args[auditIndex + 1] : null;
const UPDATE_BASELINE = args.includes('--update-baseline');

const rel = (file) => path.relative(SRC, file).split(path.sep).join('/');
const inBasic = (file) => BASIC_ROOTS.some((r) => rel(file).startsWith(`${r}/`));

// ———————————————— 静态语义（与布局引擎判定保持一致，供纯 Node 环境替代引擎） ————————————————
const OPERATION_KEYS = new Set(['action', 'operation', 'option']);
const LIFECYCLE_KEYS = new Set(['lifecycle', 'lifecycle_stage', 'alert_label']);
const FILLER_KEY = '__uni_table_filler__';
const dataIndexOf = (col) => (Array.isArray(col.dataIndex) ? col.dataIndex.join('.') : String(col.dataIndex ?? ''));

function isOperationColumn(col) {
  if (col.uniTableFillerColumn === true || col.key === FILLER_KEY) return false;
  const fieldName = dataIndexOf(col);
  const key = col.key ?? fieldName;
  return (
    col.valueType === 'option' ||
    OPERATION_KEYS.has(key) ||
    OPERATION_KEYS.has(fieldName) ||
    (!col.dataIndex && typeof col.render === 'function')
  );
}

/** 镜像 uniTableLayoutEngine.isUniTableLayoutColumn（纯 flag / 键判定） */
function isLayoutColumn(col) {
  const key = String(col.key ?? '');
  return (
    col.hideInTable === true ||
    col.uniTableFillerColumn === true ||
    col.key === FILLER_KEY ||
    isOperationColumn(col) ||
    col.uniTableAuditStackedColumn === true ||
    key === 'audit_phase' ||
    dataIndexOf(col) === 'audit.phase' ||
    key === 'payment_settlement' ||
    col.uniTableStackedBadgeDateColumn === true ||
    LIFECYCLE_KEYS.has(key) ||
    LIFECYCLE_KEYS.has(dataIndexOf(col)) ||
    col.uniTableMarkerBadgeColumn === true ||
    col.uniTableProgressColumn === true ||
    col.uniTableDetailProgressColumn === true
  );
}

/** 镜像 uniTableLayoutColumns.isUniTableFlatAuditTimeColumn */
function isFlatAuditTimeColumn(col) {
  if (col.hideInTable === true) return false;
  return /^updated_at$|^updatedAt$/.test(dataIndexOf(col));
}

// ———————————————— 加载真正的列序 / 列宽模块（纯 TS，引擎依赖用上面的静态语义顶替） ————————————————
const ENGINE_STUBS = new Map([
  [ENGINE_FILE, { isUniTableLayoutColumn: isLayoutColumn }],
  [ENGINE_UTILS_FILE, { isUniTableFlatAuditTimeColumn: isFlatAuditTimeColumn, UNI_TABLE_LEAD_COLUMN_FLAG: 'uniTableLeadColumn' }],
]);

/** 同一个加载器共用模块缓存：三处拿到的 listFieldColumnWidths 是同一实例（rank map 登记靠它内部的 WeakSet） */
function createTsLoader() {
  const cache = new Map();
  return (entry) => {
    const load = (file) => {
      const resolved = path.resolve(file);
      if (cache.has(resolved)) return cache.get(resolved).exports;
      const mod = { exports: {} };
      cache.set(resolved, mod);
      const out = ts.transpileModule(fs.readFileSync(resolved, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
      });
      const localRequire = (id) => {
        if (id.startsWith('.')) {
          const abs = path.resolve(path.dirname(resolved), `${id}.ts`);
          if (ENGINE_STUBS.has(abs)) return ENGINE_STUBS.get(abs);
          return load(abs);
        }
        throw new Error(`列规范模块应保持纯 TS（只允许 type import），遇到运行时依赖 ${id}：${rel(resolved)}`);
      };
      new Function('exports', 'require', 'module', out.outputText)(mod.exports, localRequire, mod);
      return mod.exports;
    };
    return load(entry);
  };
}

const loadTs = createTsLoader();
const alignment = loadTs(ALIGN_FILE);
const widths = loadTs(WIDTHS_FILE);
const warehouseRank = loadTs(WAREHOUSE_FILE);

if (!widths.isListFieldRankMap(alignment.GLOBAL_DOC_LIST_FIELD_RANK)) {
  console.error('GLOBAL_DOC_LIST_FIELD_RANK 未登记为列表 rank map（markListFieldRankMap）');
  process.exit(1);
}
if (!widths.isListFieldRankMap(warehouseRank.WAREHOUSE_DOC_LIST_FIELD_RANK)) {
  console.error('WAREHOUSE_DOC_LIST_FIELD_RANK 未登记为列表 rank map（markListFieldRankMap）');
  process.exit(1);
}
for (const [name, map] of [
  ['GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK', alignment.GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK],
  ['GLOBAL_DOC_DETAIL_BASIC_FIELD_RANK', alignment.GLOBAL_DOC_DETAIL_BASIC_FIELD_RANK],
]) {
  if (map && widths.isListFieldRankMap(map)) {
    console.error(`${name} 是详情 / 明细表 rank map，不应套用列表字段默认列宽`);
    process.exit(1);
  }
}

/** 镜像 documentFieldAlignment.normalizeFieldKey：显式 key 优先，其次 dataIndex（数组取末位） */
function fieldKeyOf(col) {
  const key = typeof col.key === 'string' ? col.key.trim() : '';
  if (key) return key;
  const last = Array.isArray(col.dataIndex) ? col.dataIndex[col.dataIndex.length - 1] : col.dataIndex;
  return typeof last === 'string' ? last.trim() : '';
}

/** 镜像 documentFieldAlignment.rankForFieldKey */
function rankOfFieldKey(key, rankMap) {
  if (key && rankMap[key] != null) return rankMap[key];
  const split = key.match(/^(.+)__(code|spec|end|name|partner)$/);
  if (split && rankMap[split[1]] != null) return rankMap[split[1]];
  return DEFAULT_UNRANKED_FIELD_RANK;
}

// ———————————————— zh-CN：拍平成「点分键 → 文案」（表头文案用） ————————————————
function unwrap(node) {
  let cur = node;
  while (cur && (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur) || ts.isNonNullExpression(cur) || ts.isTypeAssertionExpression(cur))) cur = cur.expression;
  return cur;
}

function loadI18n(file) {
  const out = new Map();
  if (!fs.existsSync(file)) return out;
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  let root = null;
  const findRoot = (node) => {
    if (root) return;
    if (ts.isExportAssignment(node) && ts.isObjectLiteralExpression(unwrap(node.expression))) root = unwrap(node.expression);
    ts.forEachChild(node, findRoot);
  };
  findRoot(sf);
  if (!root) return out;
  const walk = (node, prefix) => {
    for (const p of node.properties) {
      if (!ts.isPropertyAssignment(p)) continue;
      const name = p.name.getText(sf).replace(/^['"]|['"]$/g, '');
      if (/[^A-Za-z0-9_.-]/.test(name)) continue;
      const key = prefix ? `${prefix}.${name}` : name;
      if (ts.isObjectLiteralExpression(p.initializer)) walk(p.initializer, key);
      else if (ts.isStringLiteral(p.initializer)) out.set(key, p.initializer.text);
    }
  };
  walk(root, '');
  return out;
}
const i18n = loadI18n(path.join(SRC, 'locales/zh-CN.ts'));

// ———————————————— 源码静态解析 ————————————————
const fileCache = new Map();
function parseFile(file) {
  if (!file || !fs.existsSync(file)) return null;
  if (fileCache.has(file)) return fileCache.get(file);
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const decls = new Map();
  const imports = new Map();
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (!decls.has(node.name.text)) decls.set(node.name.text, node.initializer);
    } else if (ts.isFunctionDeclaration(node) && node.name) {
      if (!decls.has(node.name.text)) decls.set(node.name.text, node);
    } else if (ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
      for (const el of node.importClause.namedBindings.elements) {
        imports.set(el.name.text, { source: node.moduleSpecifier.text, imported: el.propertyName?.text ?? el.name.text });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  const info = { file, sf, decls, imports };
  fileCache.set(file, info);
  return info;
}

function resolveModule(fromFile, source) {
  let base;
  if (source.startsWith('.')) base = path.resolve(path.dirname(fromFile), source);
  else if (source.startsWith('@/')) base = path.join(SRC, source.slice(2));
  else return null;
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
  }
  return null;
}

/** 在源文件里找导出的常量初始化式或函数声明（含再导出）：解析 import 进来的列构建器 / 默认值用 */
function findExportedDecl(file, name, seen = new Set()) {
  const info = parseFile(file);
  if (!info || seen.has(file)) return null;
  seen.add(file);
  let found = null;
  const visit = (node) => {
    if (found) return;
    const exported = (node.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isVariableStatement(node) && exported) {
      for (const d of node.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.name.text === name && d.initializer) found = d.initializer;
      }
    } else if (ts.isFunctionDeclaration(node) && exported && node.name?.text === name) {
      found = node;
    }
    ts.forEachChild(node, visit);
  };
  visit(info.sf);
  if (found) return { info, node: found };
  let reexport = null;
  const visitReexport = (node) => {
    if (reexport) return;
    if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause) && node.moduleSpecifier) {
      for (const el of node.exportClause.elements) {
        const local = el.propertyName?.text ?? el.name.text;
        if (local === name || el.name.text === name) reexport = { source: node.moduleSpecifier.text, name: local };
      }
    }
    ts.forEachChild(node, visitReexport);
  };
  visitReexport(info.sf);
  if (reexport) {
    const next = resolveModule(file, reexport.source);
    if (next) return findExportedDecl(next, reexport.name, seen);
  }
  return null;
}

/** 标识符指向 import 进来的常量 / 函数时，取它在源文件里的定义 */
function importedDecl(ctx, name) {
  const imp = ctx.info.imports.get(name);
  if (!imp) return null;
  const target = resolveModule(ctx.info.file, imp.source);
  if (!target) return null;
  return findExportedDecl(target, imp.imported);
}

/**
 * 标识符绑定：函数形参（调用处的实参，连同调用处的源文件上下文）优先，其次本文件的变量 / 函数声明。
 * 返回 undefined 表示没找到；绑定的 node 为 undefined 表示该形参没传实参。
 */
function lookupBinding(ctx, name) {
  if (ctx.params?.has(name)) return ctx.params.get(name);
  const init = ctx.info.decls.get(name);
  return init ? { node: init, ctx } : undefined;
}

/** 调用列构建器时把形参名绑定到实参（按位置；不解构形参） */
function bindCallParams(fn, callNode, ctx) {
  const params = new Map();
  (fn.parameters ?? []).forEach((param, index) => {
    if (ts.isIdentifier(param.name)) params.set(param.name.text, { node: callNode.arguments[index], ctx });
  });
  return params;
}

function evalNumeric(node, ctx) {
  node = unwrap(node);
  if (!node) return null;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isStringLiteral(node) && /^\d+$/.test(node.text)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    const v = evalNumeric(node.operand, ctx);
    return v == null ? null : -v;
  }
  if (ts.isBinaryExpression(node)) {
    // a ?? b：左边解析不出（可选属性缺省）时取右边
    if (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) {
      const left = evalNumeric(node.left, ctx);
      return left == null ? evalNumeric(node.right, ctx) : left;
    }
    const a = evalNumeric(node.left, ctx);
    const b = evalNumeric(node.right, ctx);
    if (a == null || b == null) return null;
    if (node.operatorToken.kind === ts.SyntaxKind.PlusToken) return a + b;
    if (node.operatorToken.kind === ts.SyntaxKind.MinusToken) return a - b;
    if (node.operatorToken.kind === ts.SyntaxKind.AsteriskToken) return a * b;
    return null;
  }
  if (ts.isIdentifier(node)) {
    const binding = lookupBinding(ctx, node.text);
    if (binding) return binding.node ? evalNumeric(binding.node, binding.ctx) : null;
    const imp = importedDecl(ctx, node.text);
    return imp ? evalNumeric(imp.node, { info: imp.info }) : null;
  }
  if (ts.isPropertyAccessExpression(node)) {
    const obj = evalObject(node.expression, ctx);
    return obj?.props.has(node.name.text) ? evalNumeric(obj.props.get(node.name.text), obj.ctx) : null;
  }
  return null;
}

function evalString(node, ctx) {
  node = unwrap(node);
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    let s = node.head.text;
    for (const span of node.templateSpans) {
      const v = evalString(span.expression, ctx);
      if (v == null) return null;
      s += v + span.literal.text;
    }
    return s;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) {
    const left = evalString(node.left, ctx);
    return left == null ? evalString(node.right, ctx) : left;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const a = evalString(node.left, ctx);
    const b = evalString(node.right, ctx);
    return a == null || b == null ? null : a + b;
  }
  if (ts.isIdentifier(node)) {
    const binding = lookupBinding(ctx, node.text);
    if (binding) return binding.node ? evalString(binding.node, binding.ctx) : null;
    const imp = importedDecl(ctx, node.text);
    return imp ? evalString(imp.node, { info: imp.info }) : null;
  }
  if (ts.isPropertyAccessExpression(node)) {
    const obj = evalObject(node.expression, ctx);
    return obj?.props.has(node.name.text) ? evalString(obj.props.get(node.name.text), obj.ctx) : null;
  }
  if (ts.isCallExpression(node)) {
    const fn = node.expression.getText(ctx.info.sf);
    if (!/^(t|i18n\.t|i18next\.t|intl\.formatMessage)$/.test(fn) || node.arguments.length === 0) return null;
    const arg = unwrap(node.arguments[0]);
    if (ts.isObjectLiteralExpression(arg)) {
      const id = arg.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(ctx.info.sf) === 'id');
      return id ? evalString(id.initializer, ctx) : null;
    }
    return evalString(arg, ctx);
  }
  return null;
}

/** 解析常量对象（如 DOC_PINNED_TEXT_COLUMN_FLAGS）：本文件 → import 来源；条件展开按能判定的条件取命中的一支 */
function evalObject(node, ctx) {
  node = unwrap(node);
  if (!node) return null;
  if (ts.isObjectLiteralExpression(node)) return { node, props: objectProps(node, ctx), ctx };
  if (ts.isConditionalExpression(node)) {
    const taken = evalCondition(node.condition, ctx);
    if (taken == null) return null;
    return evalObject(taken ? node.whenTrue : node.whenFalse, ctx);
  }
  if (ts.isIdentifier(node)) {
    const binding = lookupBinding(ctx, node.text);
    const local = binding?.node ? evalObject(binding.node, binding.ctx) : null;
    if (local) return local;
    const imp = importedDecl(ctx, node.text);
    return imp ? evalObject(imp.node, { info: imp.info }) : null;
  }
  return null;
}

function objectProps(objNode, ctx) {
  const props = new Map();
  for (const p of objNode.properties) {
    if (ts.isPropertyAssignment(p)) props.set(p.name.getText(ctx.info.sf).replace(/^['"]|['"]$/g, ''), p.initializer);
    else if (ts.isShorthandPropertyAssignment(p)) props.set(p.name.text, p.name);
    else if (ts.isSpreadAssignment(p)) {
      const base = evalObject(p.expression, ctx);
      if (base) for (const [k, v] of base.props) if (!props.has(k)) props.set(k, v);
    }
  }
  return props;
}

/** 字面量求值：字符串 / 数字 / 布尔 / null，形参没传实参按 null；求不出时 known=false */
function evalLiteral(node, ctx) {
  node = unwrap(node);
  if (!node) return { known: false };
  if (node.kind === ts.SyntaxKind.NullKeyword) return { known: true, value: null };
  if (node.kind === ts.SyntaxKind.TrueKeyword) return { known: true, value: true };
  if (node.kind === ts.SyntaxKind.FalseKeyword) return { known: true, value: false };
  if (ts.isIdentifier(node)) {
    const binding = lookupBinding(ctx, node.text);
    if (binding && !binding.node) return { known: true, value: null };
  }
  const s = evalString(node, ctx);
  if (s != null) return { known: true, value: s };
  const n = evalNumeric(node, ctx);
  if (n != null) return { known: true, value: n };
  return { known: false };
}

/** 按字面量分支的条件（if (mode === 'remainder')、{ ...(minWidth == null ? {} : { width }) }，形参绑定了字面量实参）：能静态判定时返回真假，判不出返回 null */
function evalCondition(node, ctx) {
  node = unwrap(node);
  if (!node) return null;
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
    const v = evalCondition(node.operand, ctx);
    return v == null ? null : !v;
  }
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind;
    const isEqual = kind === ts.SyntaxKind.EqualsEqualsEqualsToken || kind === ts.SyntaxKind.EqualsEqualsToken;
    const isNotEqual = kind === ts.SyntaxKind.ExclamationEqualsEqualsToken || kind === ts.SyntaxKind.ExclamationEqualsToken;
    if (!isEqual && !isNotEqual) return null;
    const left = evalLiteral(node.left, ctx);
    const right = evalLiteral(node.right, ctx);
    if (!left.known || !right.known) return null;
    return isEqual ? left.value === right.value : left.value !== right.value;
  }
  const own = evalLiteral(node, ctx);
  return own.known && typeof own.value === 'boolean' ? own.value : null;
}

/** 函数体 / 回调体返回的列数组：表达式体直接取，块体取全部 return（含嵌套的提前 return） */
function resolveFunctionColumns(body, ctx, seen, meta) {
  const out = [];
  if (!body) return out;
  if (!ts.isBlock(body)) {
    out.push(...resolveColumnNodes(body, ctx, new Set(seen), meta));
    return out;
  }
  const returnsDirectly = (node) => ts.isReturnStatement(node) || (ts.isBlock(node) && node.statements.some(ts.isReturnStatement));
  const visit = (n) => {
    if (!n) return;
    if (ts.isReturnStatement(n) && n.expression) out.push(...resolveColumnNodes(n.expression, ctx, new Set(seen), meta));
    if (ts.isIfStatement(n)) {
      // 条件能静态判定时只走命中的分支：按模式分叉的构建器（keep / remainder）没执行的那一支不是列
      const taken = evalCondition(n.expression, ctx);
      if (taken != null) {
        visit(taken ? n.thenStatement : n.elseStatement);
        return;
      }
    }
    if (ts.isBlock(n)) {
      for (const st of n.statements) {
        visit(st);
        // 命中的分支里直接 return：同一块里其后的语句执行不到（if (mode === 'remainder') { return … } return …）
        if (ts.isIfStatement(st)) {
          const taken = evalCondition(st.expression, ctx);
          if (taken != null) {
            const branch = taken ? st.thenStatement : st.elseStatement;
            if (branch && returnsDirectly(branch)) break;
          }
        }
      }
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(body);
  return out;
}

/**
 * 解析列定义数组：数组字面量 / 变量 / 函数返回值（含 import 进来的共享列构建器）/ 条件分支 / spread / concat·filter。
 * 元素连同「它所在源文件的上下文」一起返回：共享构建器里的列，标题与宽度要按构建器文件解析。
 */
function resolveColumnNodes(node, ctx, seen = new Set(), meta = { mapped: false }) {
  node = unwrap(node);
  if (!node) return [];
  // 构建器返回的单个列对象（buildXxxCodeColumn(t) 这类），与数组字面量的元素同形
  if (ts.isObjectLiteralExpression(node)) return [{ node, ctx }];
  if (ts.isArrayLiteralExpression(node)) {
    const out = [];
    for (const el of node.elements) {
      if (ts.isSpreadElement(el)) out.push(...resolveColumnNodes(el.expression, ctx, seen, meta));
      // 数组元素本身是构建器调用 / 变量（返回单个列对象）时同样跟进去解析
      else if (ts.isObjectLiteralExpression(unwrap(el))) out.push({ node: el, ctx });
      else out.push(...resolveColumnNodes(el, ctx, seen, meta));
    }
    return out;
  }
  if (ts.isIdentifier(node)) {
    let binding = lookupBinding(ctx, node.text);
    if (!binding) {
      const imp = importedDecl(ctx, node.text);
      if (imp) binding = { node: imp.node, ctx: { info: imp.info } };
    }
    if (!binding?.node) return [];
    const k = `${binding.ctx.info.file}#${node.text}`;
    if (seen.has(k)) return [];
    seen.add(k);
    return resolveColumnNodes(binding.node, binding.ctx, seen, meta);
  }
  if (ts.isConditionalExpression(node)) {
    return [
      ...resolveColumnNodes(node.whenTrue, ctx, new Set(seen), meta),
      ...resolveColumnNodes(node.whenFalse, ctx, new Set(seen), meta),
    ];
  }
  if (ts.isCallExpression(node)) {
    const callee = unwrap(node.expression);
    // useMemo(() => [...], deps) / React.useMemo(() => { …; return [...]; }, deps)：列数组包在 memo 里，取回调返回的数组
    const calleeName = ts.isIdentifier(callee)
      ? callee.text
      : ts.isPropertyAccessExpression(callee)
        ? callee.name.text
        : '';
    if (calleeName === 'useMemo') {
      const callback = unwrap(node.arguments[0]);
      if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) {
        return resolveFunctionColumns(callback.body, ctx, seen, meta);
      }
    }
    if (ts.isIdentifier(callee)) {
      let binding = lookupBinding(ctx, callee.text);
      if (!binding) {
        const imp = importedDecl(ctx, callee.text);
        if (imp) binding = { node: imp.node, ctx: { info: imp.info } };
      }
      const fn = binding?.node;
      const body = fn
        ? ts.isFunctionDeclaration(fn)
          ? fn.body
          : ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)
            ? fn.body
            : undefined
        : undefined;
      if (!body) return [];
      // 形参绑定到本次调用的实参：构建器里的 key / dataIndex / 宽度按调用处求值
      const k = `${binding.ctx.info.file}#${callee.text}()`;
      if (seen.has(k)) return [];
      return resolveFunctionColumns(body, { info: binding.ctx.info, params: bindCallParams(fn, node, ctx) }, new Set([...seen, k]), meta);
    }
    if (ts.isPropertyAccessExpression(callee)) {
      const method = callee.name.text;
      const base = resolveColumnNodes(callee.expression, ctx, seen, meta);
      if (method === 'concat') {
        for (const a of node.arguments) base.push(...resolveColumnNodes(a, ctx, seen, meta));
        return base;
      }
      if (['map', 'flatMap', 'filter', 'slice', 'toReversed', 'toSorted'].includes(method)) {
        if (method !== 'filter' && method !== 'slice') meta.mapped = true;
        return base;
      }
    }
  }
  return [];
}

const FLAG_NAMES = [
  'uniTableKeepWidth', 'uniTableRemainderFlex', 'uniTablePrimaryFlex', 'uniTableMarkerBadgeColumn',
  'uniTableStackedBadgeDateColumn', 'uniTableProgressColumn', 'uniTableDetailProgressColumn',
  'uniTablePageWidth', 'uniTableUserResizable', 'uniTableAuditStackedColumn', 'uniTableFillerColumn',
  'hideInTable', 'resizable', 'ellipsis',
];

function describeColumn(el, ctx) {
  const line = ctx.info.sf.getLineAndCharacterOfPosition(el.getStart(ctx.info.sf)).line + 1;
  el = unwrap(el);
  if (!ts.isObjectLiteralExpression(el)) return null;
  // 属性表：值连同「求值上下文」一起存。展开进来的属性按基础对象所在处求值（构建器形参只在它的作用域里才有绑定）
  const merged = new Map();
  const own = (name, node, ownerCtx = ctx) => merged.set(name, { node, ctx: ownerCtx });
  for (const p of el.properties) {
    if (ts.isPropertyAssignment(p)) own(p.name.getText(ctx.info.sf).replace(/^['"]|['"]$/g, ''), p.initializer);
    // 简写属性 { title, key }：初始式就是同名标识符（构建器里的形参）
    else if (ts.isShorthandPropertyAssignment(p)) own(p.name.text, p.name);
    else if (ts.isSpreadAssignment(p)) {
      const base = evalObject(p.expression, ctx);
      if (base) for (const [k, v] of base.props) if (!merged.has(k)) own(k, v, base.ctx);
    }
  }
  const prop = (name) => merged.get(name)?.node;
  const evalProp = (evaluate, name) => {
    const entry = merged.get(name);
    return entry ? evaluate(entry.node, entry.ctx) : null;
  };
  const flag = (name) => {
    const n = prop(name);
    if (!n) return undefined;
    const u = unwrap(n);
    return u.kind === ts.SyntaxKind.FalseKeyword ? false : true;
  };
  const dataIndexEntry = merged.get('dataIndex');
  const dataIndexNode = dataIndexEntry?.node;
  let dataIndex;
  let rawKey;
  // key / dataIndex 可以是字符串字面量、常量（如 QUALITY_INSPECTION_KIND_KEY）或模板串，统一求值成字符串
  const keyText = evalProp(evalString, 'key');
  if (keyText) rawKey = keyText;
  // 与运行时一致：列宽只认字符串 dataIndex；数组路径（如 ['config', 'model']）不对应字段表的键，只用于识别系统列
  if (dataIndexNode && ts.isArrayLiteralExpression(unwrap(dataIndexNode)) && unwrap(dataIndexNode).elements.every((e) => ts.isStringLiteral(unwrap(e)))) {
    dataIndex = unwrap(dataIndexNode).elements.map((e) => unwrap(e).text);
  } else if (dataIndexEntry) {
    // 字符串字面量 / 常量 / 形参 / `options?.dataIndex ?? 缺省` 统一求值；求不出（如 primaryKeys[0]）留空
    const text = evalString(dataIndexEntry.node, dataIndexEntry.ctx);
    if (text != null && text.trim()) dataIndex = text;
  }

  const titleText = evalProp(evalString, 'title');
  // 模板串里拼了多个 t('key')（如「销售订单 / 报价单」）：逐个换成中文；仍有没解析的键名就不按它估表头宽度
  const resolveTitle = (text) => {
    if (text == null) return { text: null, resolved: false };
    if (i18n.has(text)) return { text: i18n.get(text), resolved: true };
    const translated = text.replace(/[a-zA-Z]\w*(?:\.\w+)+/g, (k) => (i18n.has(k) ? i18n.get(k) : k));
    return { text: translated, resolved: !/[a-zA-Z]\w*(?:\.\w+){2,}/.test(translated) };
  };
  const resolvedTitle = resolveTitle(titleText);
  const title = resolvedTitle.text;

  const raw = {
    key: rawKey,
    dataIndex,
    title: resolvedTitle.resolved ? title : undefined,
    valueType: undefined,
    width: undefined,
    minWidth: undefined,
  };
  const width = evalProp(evalNumeric, 'width');
  const minWidth = evalProp(evalNumeric, 'minWidth');
  // 只有 minWidth 没有 width：布局引擎按 minWidth 物化
  raw.width = width ?? minWidth;
  raw.minWidth = minWidth ?? width;
  raw.valueType = prop('valueType') && ts.isStringLiteral(unwrap(prop('valueType'))) ? unwrap(prop('valueType')).text : undefined;
  for (const name of FLAG_NAMES) {
    const v = flag(name);
    if (v !== undefined) raw[name] = v;
  }
  const sorterNode = prop('sorter');
  raw.sorter = !!sorterNode && unwrap(sorterNode).kind !== ts.SyntaxKind.FalseKeyword ? true : undefined;
  raw.filters = prop('filters') && ts.isArrayLiteralExpression(unwrap(prop('filters'))) && unwrap(prop('filters')).elements.length > 0 ? [1] : undefined;

  return {
    defFile: ctx.info.file,
    line,
    raw,
    key: fieldKeyOf(raw),
    rawKey,
    dataIndex,
    declaredWidth: raw.width ?? null,
    title,
    pageOwn: raw.uniTablePageWidth === true,
    staticOwns: isLayoutColumn(raw) || isFlatAuditTimeColumn(raw) || raw.uniTableRemainderFlex === true || raw.uniTablePrimaryFlex === true,
    /** 列自带 render：单元格内容可能不止字段本身（日期 + 标记、单号 + 图标），收窄后要实测 */
    hasRender: merged.has('render'),
  };
}

function walk(dir, files = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walk(p, files);
    } else if (/\.tsx?$/.test(e.name)) files.push(p);
  }
  return files;
}

const allFiles = walk(SRC);

// ———————————————— 逐调用点跑真正的 alignProColumns ————————————————
const rows = [];
const callSites = [];
const unresolved = [];
const approximate = [];

function resolveRankMap(text) {
  const t = (text || '').trim();
  const isList = new Set(['GLOBAL_DOC_LIST_FIELD_RANK', 'SALES_DOC_LIST_FIELD_RANK', 'MASTER_DATA_LIST_FIELD_RANK']);
  if (!t || isList.has(t)) return alignment.GLOBAL_DOC_LIST_FIELD_RANK;
  if (t === 'WAREHOUSE_DOC_LIST_FIELD_RANK') return warehouseRank.WAREHOUSE_DOC_LIST_FIELD_RANK;
  if (t === 'GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK') return alignment.GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK;
  return null;
}

for (const file of allFiles) {
  if (!/\balignProColumns\s*[<(]/.test(fs.readFileSync(file, 'utf8'))) continue;
  const info = parseFile(file);
  if (!info?.imports.has('alignProColumns')) continue;
  const ctx = { info };
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression);
      if (ts.isIdentifier(callee) && callee.text === 'alignProColumns') {
        const callLine = info.sf.getLineAndCharacterOfPosition(node.getStart(info.sf)).line + 1;
        const mapText = node.arguments[1] ? node.arguments[1].getText(info.sf) : '';
        const rankMap = resolveRankMap(mapText);
        const site = { file, callLine, mapText: mapText || '(默认)', rankMap, basic: inBasic(file) };
        callSites.push(site);
        if (!rankMap) {
          approximate.push(`${rel(file)}:${callLine}  rank map 实参无法静态解析：${mapText}`);
          return;
        }
        const meta = { mapped: false };
        const nodes = resolveColumnNodes(node.arguments[0], ctx, new Set(), meta);
        if (!nodes.length) {
          // 列数组来自函数调用（如 buildColumns('Customer')）等静态解不出的写法：明示出来，不静默当成「没问题」
          approximate.push(
            `${rel(file)}:${callLine}  列数组无法静态解析（该列表未经门禁核对）：${node.arguments[0].getText(info.sf).replace(/\s+/g, ' ').slice(0, 80)}`,
          );
          return;
        }
        if (meta.mapped) approximate.push(`${rel(file)}:${callLine}  列数组经 .map 改写，按改写前的列定义估算`);
        const descriptors = [];
        for (const item of nodes) {
          const el = item.node;
          try {
            const d = describeColumn(el, item.ctx);
            if (!d) {
              unresolved.push(`${rel(item.ctx.info.file)}:${item.ctx.info.sf.getLineAndCharacterOfPosition(el.getStart(item.ctx.info.sf)).line + 1}  ${unwrap(el)?.getText(item.ctx.info.sf).slice(0, 100).replace(/\s+/g, ' ')}`);
              continue;
            }
            descriptors.push(d);
          } catch (err) {
            unresolved.push(`${rel(item.ctx.info.file)}  解析失败 ${err.message}`);
          }
        }
        const rawColumns = descriptors.map((d, i) => ({ ...d.raw, __idx: i }));
        let aligned;
        try {
          aligned = alignment.alignProColumns(rawColumns, rankMap);
        } catch (err) {
          approximate.push(`${rel(file)}:${callLine}  alignProColumns 执行失败 ${err.message}`);
          return;
        }
        let visibleIndex = 0;
        for (const col of aligned) {
          const d = descriptors[col.__idx];
          if (!d) continue;
          const key = fieldKeyOf(col);
          const system = isLayoutColumn(col) || isFlatAuditTimeColumn(col) || col.uniTableRemainderFlex === true || col.uniTablePrimaryFlex === true;
          const visible = col.hideInTable !== true && !system;
          const identity = {
            key: typeof col.key === 'string' ? col.key : undefined,
            dataIndex: typeof col.dataIndex === 'string' ? col.dataIndex : undefined,
          };
          const registered = widths.resolveListFieldColumnWidthFor(identity) != null;
          const registryApplied = registered && visible && !d.pageOwn;
          rows.push({
            file,
            defFile: d.defFile,
            line: d.line,
            callLine,
            mapText: site.mapText,
            isListMap: widths.isListFieldRankMap(rankMap),
            basic: site.basic,
            key,
            rawKey: d.rawKey,
            dataIndex: Array.isArray(d.dataIndex) ? d.dataIndex.join('.') : d.dataIndex,
            title: d.title,
            visible,
            system,
            position: visible ? visibleIndex++ : -1,
            rank: rankOfFieldKey(key, rankMap),
            registered,
            registryApplied,
            /** 跑完真正的 alignProColumns 后字段表确实接管了这一列的宽度（页面手写的 width 已是死数据） */
            fieldWidth: col.uniTableFieldWidth === true,
            pageOwn: d.pageOwn,
            render: d.hasRender,
            declaredWidth: d.declaredWidth,
            finalWidth: col.width ?? null,
            sorter: col.sorter === true,
            flags: [
              col.hideInTable === true ? 'hidden' : '',
              col.uniTableRemainderFlex === true ? 'remainder' : '',
              col.uniTablePrimaryFlex === true ? 'primaryFlex' : '',
              col.uniTableMarkerBadgeColumn === true ? 'marker' : '',
              col.uniTableKeepWidth === true ? 'keep' : '',
              col.resizable === false ? 'noResize' : '',
              d.pageOwn ? 'pageOwn' : '',
            ].filter(Boolean).join(','),
          });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(info.sf);
}

// ———————————————— 规则 ————————————————
// 违规标识不带行号：行号随上方任何一次编辑漂移，会让基线失配。
const current = {
  'unaligned-list': new Set(),
  'doc-no-not-first': new Set(),
  'page-owns-registered-width': new Set(),
  'unregistered-field-widths': new Set(),
  'unranked-key': new Set(),
  'identity-conflict': new Set(),
};
const detail = new Map();

const note = (rule, id, message) => {
  if (!detail.has(rule)) detail.set(rule, new Map());
  const m = detail.get(rule);
  if (!m.has(id)) m.set(id, []);
  m.get(id).push(message);
};

// unaligned-list：基础应用的列表页没走 alignProColumns
for (const file of allFiles) {
  if (!inBasic(file) || !LIST_PAGE_FILE.test(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  if (/<UniTable\b/.test(text) && !/\balignProColumns\s*[<(]/.test(text)) {
    current['unaligned-list'].add(rel(file));
    note('unaligned-list', rel(file), '列表页没走 alignProColumns');
  }
}

// doc-no-not-first：列表里有编号类列时，排完序后第一列必须是编号类列（本页编号第一）
for (const site of callSites) {
  if (!site.basic || !site.rankMap || !widths.isListFieldRankMap(site.rankMap)) continue;
  const siteRows = rows.filter((r) => r.file === site.file && r.callLine === site.callLine && r.visible).sort((a, b) => a.position - b.position);
  const first = siteRows[0];
  if (!first || isDocNoColumn(first)) continue;
  // 只在标识段里找：15 起的来源单号 / 关联单据是引用列，没有编号的列表（人名 / 标题打头）不报
  const docNo = siteRows.find((r) => r.rank < DOC_NO_MAX_RANK && isDocNoColumn(r));
  if (!docNo) continue;
  const id = rel(site.file);
  current['doc-no-not-first'].add(id);
  note('doc-no-not-first', id, `${site.callLine} 行的表格第一列是 ${first.title || first.key || '(无键)'}，编号列 ${docNo.title || docNo.key}（段位 ${docNo.rank}）没排在第一`);
}

// page-owns-registered-width：已登记字段仍手写 width / minWidth（页面与字段表双写）。
// 按列定义位置归组：这一处定义的每一个使用处都被字段表接管了宽度，手写才是死数据。
// 同文件同 key 的另一处定义没被接管（明细视图 rank map、取单弹窗、叠列 key 未登记）时，手写宽度在那里仍生效，不报。
const ownedWidthPositions = new Map();
for (const r of rows) {
  if (!r.registryApplied || r.declaredWidth == null) continue;
  const position = `${r.defFile}:${r.line}#${r.key || '(无键)'}`;
  if (!ownedWidthPositions.has(position)) ownedWidthPositions.set(position, []);
  ownedWidthPositions.get(position).push(r);
}
for (const group of ownedWidthPositions.values()) {
  if (!group.every((r) => r.fieldWidth)) continue;
  const id = `${rel(group[0].defFile)}#${group[0].key || '(无键)'}`;
  current['page-owns-registered-width'].add(id);
  for (const r of group) {
    note('page-owns-registered-width', id, `${r.key} 手写 width ${r.declaredWidth}（默认 ${r.finalWidth ?? '-'}，${rel(r.defFile)}:${r.line}）；删掉它，确需例外展开 LIST_FIELD_PAGE_OWN_WIDTH_FLAGS`);
  }
}

// unregistered-field-widths：未登记字段被手写了 3 种以上宽度（基础应用）
const unregisteredWidths = new Map();
for (const r of rows) {
  if (!r.basic || !r.visible || r.registered || !r.key || r.declaredWidth == null) continue;
  if (!unregisteredWidths.has(r.key)) unregisteredWidths.set(r.key, new Map());
  const m = unregisteredWidths.get(r.key);
  if (!m.has(r.declaredWidth)) m.set(r.declaredWidth, []);
  m.get(r.declaredWidth).push(`${rel(r.file)}:${r.line}`);
}
for (const [key, m] of unregisteredWidths) {
  if (m.size < 3) continue;
  current['unregistered-field-widths'].add(key);
  note('unregistered-field-widths', key, `${key} 在各页面有 ${m.size} 种宽度：${[...m.keys()].sort((a, b) => a - b).join(' / ')}`);
}

// unranked-key：列的 key 没进 rank map
for (const r of rows) {
  if (!r.visible || !r.key || r.rank !== DEFAULT_UNRANKED_FIELD_RANK) continue;
  current['unranked-key'].add(r.key);
  note('unranked-key', r.key, `${r.key} 未进 rank map（${rel(r.file)}:${r.line}${r.title ? `「${r.title}」` : ''}）`);
}

// identity-conflict：key 与 dataIndex 是两个不同的已登记字段（列宽跟内容走 dataIndex，列序却按 key，容易各说各话）
for (const r of rows) {
  if (!r.visible || !r.rawKey || !r.dataIndex || r.rawKey === r.dataIndex) continue;
  const byKey = widths.resolveListFieldColumnWidth(r.rawKey);
  const byDataIndex = widths.resolveListFieldColumnWidth(r.dataIndex);
  if (byKey != null && byDataIndex != null && byKey !== byDataIndex) {
    const id = `${rel(r.defFile)}#${r.rawKey}>${r.dataIndex}`;
    current['identity-conflict'].add(id);
    note('identity-conflict', id, `key ${r.rawKey}（${byKey}）与 dataIndex ${r.dataIndex}（${byDataIndex}）是两个字段（${rel(r.defFile)}:${r.line}）`);
  }
}

// ———————————————— 输出 ————————————————
if (AUDIT_FILE) {
  const hdr = 'file\tline\tcallLine\trankMap\tkey\trawKey\tdataIndex\ttitle\trank\tposition\tdeclaredWidth\tfinalWidth\tregistered\tregistryApplied\tpageOwn\tsorter\tflags\tdefFile\trender\tfieldWidth';
  const body = rows.map((r) => [
    rel(r.file), r.line, r.callLine, r.mapText, r.key, r.rawKey ?? '', r.dataIndex ?? '', r.title ?? '', r.rank, r.position,
    r.declaredWidth ?? '', r.finalWidth ?? '', r.registered ? 'Y' : '', r.registryApplied ? 'Y' : '', r.pageOwn ? 'Y' : '', r.sorter ? 'S' : '', r.flags,
    r.defFile === r.file ? '' : rel(r.defFile), r.render ? 'R' : '', r.fieldWidth ? 'Y' : '',
  ].join('\t'));
  fs.writeFileSync(path.resolve(AUDIT_FILE), [hdr, ...body].join('\n'), 'utf8');
  fs.writeFileSync(`${path.resolve(AUDIT_FILE)}.unresolved.txt`, [...approximate, ...unresolved].join('\n'), 'utf8');
  console.log(`调用点 ${callSites.length} 处 / 文件 ${new Set(callSites.map((c) => c.file)).size}；列 ${rows.length}；默认列宽生效 ${rows.filter((r) => r.registryApplied).length}`);
}

let baseline = null;
if (fs.existsSync(BASELINE_FILE)) {
  baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
}
if (UPDATE_BASELINE) {
  const next = { _note: 'scan:list-columns 存量基线（只降不升）。清掉存量后跑 npm run scan:list-columns -- --update-baseline 收口。' };
  for (const rule of Object.keys(current)) next[rule] = [...current[rule]].sort();
  fs.writeFileSync(BASELINE_FILE, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  console.log('基线已更新：');
  for (const rule of Object.keys(current)) console.log(`  ${rule.padEnd(30)} ${current[rule].size}`);
  process.exit(0);
}

let newTotal = 0;
console.log(`调用点 ${callSites.length} 处 / 文件 ${new Set(callSites.map((c) => c.file)).size}；列 ${rows.length}`);
for (const rule of Object.keys(current)) {
  const allowed = new Set(baseline?.[rule] ?? []);
  const fresh = [...current[rule]].filter((id) => !allowed.has(id)).sort();
  const stale = [...allowed].filter((id) => !current[rule].has(id)).length;
  newTotal += fresh.length;
  console.log(`  ${rule.padEnd(30)} 现存 ${String(current[rule].size).padStart(4)} · 基线内 ${String(current[rule].size - fresh.length).padStart(4)} · 新增 ${fresh.length}${stale ? ` · 基线可收口 ${stale}` : ''}`);
  for (const id of fresh.slice(0, 40)) {
    for (const msg of detail.get(rule).get(id).slice(0, 3)) console.error(`    NEW ${rule}: ${id}  ${msg}`);
  }
  if (fresh.length > 40) console.error(`    …另有 ${fresh.length - 40} 条`);
}
if (approximate.length) console.log(`  （静态估算受限 ${approximate.length} 处，见 --audit 导出的 .unresolved.txt）`);

if (newTotal > 0) {
  console.error(`列规范门禁未通过：新增 ${newTotal} 处（规范见 .agents/skills/basic-app-list-columns）。`);
  process.exit(1);
}
console.log('列规范门禁通过（无新增违规）。');
