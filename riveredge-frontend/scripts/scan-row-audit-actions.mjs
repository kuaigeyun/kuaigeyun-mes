/**
 * 门禁：操作列不得出现审核动作。
 *
 * 提交 / 撤销提交 / 提交审核 / 审核 / 撤回审核 / 反审核 / 驳回 只放功能区：
 *   - 统一审核的单据：buildDocumentAuditMenus / UniAuditBatchMenuButton；
 *   - 自有状态机的单据：UniTable 的 docAudit。
 * 详情抽屉 / 详情页里的审核按钮不在此列。
 *
 * 范围：基础应用（apps/kuaizhizao、apps/master-data）与 components。
 * kuaioa / kuaiplm / 定制应用（funide-oa、haoligo）行内仍走 UniWorkflowActions，不在范围。
 *
 * 判定（命中任一即报）：
 *   1. 操作列（或它调用的行操作渲染函数）里出现 <UniWorkflowActions>；
 *   2. 操作列里的按钮用审核类 kind（submit / audit / approve / reject）却没写自己的文案，
 *      显示出来就是「提交 / 审核 / 驳回」；
 *   3. 操作列里按钮的可见文案本身就是审核词。
 * 借用审核样式但自带业务文案的按钮（如「下达」「撤回检验」「确认收款」）不会被 2、3 命中。
 * 确属例外（详情页内嵌的记录表、没有功能区的工作台嵌入表）：在按钮的同一行或紧邻上一行
 * 写 `// row-audit-action-ok: 原因`（JSX 子节点里改用花括号包住的注释写法），原因必填。
 *
 * 用法：npm run scan:row-audit-actions
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** 自测用：ROW_AUDIT_SCAN_SRC 指向另一份 src 根（目录下同样按 apps/…、locales/zh-CN.ts 摆放） */
const SRC = process.env.ROW_AUDIT_SCAN_SRC
  ? path.resolve(process.env.ROW_AUDIT_SCAN_SRC)
  : path.join(HERE, '..', 'src');
const ROOTS = ['apps/kuaizhizao', 'apps/master-data', 'components'];
const SKIP_DIRS = [
  `${path.sep}components${path.sep}uni-action${path.sep}`,
  `${path.sep}components${path.sep}uni-document-actions${path.sep}`,
  `${path.sep}components${path.sep}uni-workflow-actions${path.sep}`,
];
/** 行内统一审核组 */
const WORKFLOW_TAGS = new Set(['UniWorkflowActions', 'UniDocumentActions']);
/** 用了就显示成「提交 / 审核 / 驳回 / 撤销审核」默认文案的 kind */
const AUDIT_KINDS = new Set(['submit', 'audit', 'approve', 'reject', 'revoke']);
/** 审核词（按钮可见文案与之完全一致才算） */
const AUDIT_LABELS = new Set([
  '提交',
  '撤销提交',
  '撤回提交',
  '提交审核',
  '送审',
  '审核',
  '撤回审核',
  '撤销审核',
  '反审核',
  '驳回',
  '通过',
  '审核通过',
  '审核驳回',
]);
const OPERATION_COLUMN_KEYS = new Set([
  'action',
  'option',
  'operations',
  'operation',
  '_action',
  'actions',
]);
const OPT_OUT = /row-audit-action-ok:\s*(\S.*)$/;

/** zh-CN 字典：'a.b.c': '中文' */
function loadDict() {
  const dict = new Map();
  const file = path.join(SRC, 'locales', 'zh-CN.ts');
  if (!fs.existsSync(file)) return dict;
  const re = /^\s*'?([A-Za-z0-9_.\-]+)'?\s*:\s*'((?:[^'\\]|\\.)*)'/gm;
  let m;
  const text = fs.readFileSync(file, 'utf8');
  while ((m = re.exec(text))) dict.set(m[1], m[2]);
  return dict;
}
const DICT = loadDict();

function walk(dir, files = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'node_modules') walk(p, files);
    } else if (/\.tsx$/.test(e.name)) files.push(p);
  }
  return files;
}

const strOf = (n) =>
  n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null;

function propName(p) {
  return p.name ? p.name.getText(sfOf(p)) : '';
}

function sfOf(node) {
  return node.getSourceFile();
}

/** 列对象字面量：有 render，且固定在右 / valueType 为 option / key 是操作列惯用名 */
function isOperationColumn(node) {
  if (!node || !ts.isObjectLiteralExpression(node)) return false;
  const props = node.properties.filter(ts.isPropertyAssignment);
  if (!props.some((p) => propName(p) === 'render')) return false;
  const get = (name) => {
    const p = props.find((x) => propName(x) === name);
    return p ? strOf(p.initializer) : null;
  };
  const fixed = get('fixed');
  if (fixed === 'right') return true;
  if (get('valueType') === 'option') return true;
  const key = get('key') ?? get('dataIndex');
  return key != null && OPERATION_COLUMN_KEYS.has(key);
}

function functionName(node, parent) {
  if (ts.isFunctionDeclaration(node) && node.name) return node.name.text;
  if (ts.isVariableDeclaration(parent)) return parent.name.getText();
  if (ts.isPropertyAssignment(parent)) return propName(parent);
  return null;
}

function scanFile(file, consts) {
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines = sf.text.split(/\r?\n/);
  const lineText = (node) => lines[sf.getLineAndCharacterOfPosition(node.getStart(sf)).line] ?? '';
  /** 例外声明写在元素同一行或紧邻上一行（JSX 子节点里的注释只能单独成行） */
  const hasOptOut = (node) => {
    const idx = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
    return OPT_OUT.test(lines[idx] ?? '') || OPT_OUT.test(lines[idx - 1] ?? '');
  };
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const issues = [];

  const resolveText = (key) => {
    let k = key;
    for (const [name, val] of consts) k = k.split('${' + name + '}').join(val);
    k = k.replace(/\$\{[^}]+\}/g, '*');
    return DICT.has(k) ? DICT.get(k) : null;
  };
  const exprText = (e) => {
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isConditionalExpression(e)) return `${exprText(e.condition)}?${exprText(e.whenTrue)}:${exprText(e.whenFalse)}`;
    if (ts.isBinaryExpression(e)) return `${exprText(e.left)}${exprText(e.right)}`;
    if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 't') {
      const a = e.arguments[0];
      return a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) ? resolveText(a.text) ?? '' : '';
    }
    return '';
  };
  const childrenText = (el) =>
    (el.children || [])
      .map((c) => {
        if (ts.isJsxText(c)) return c.text;
        if (ts.isJsxExpression(c) && c.expression) return exprText(c.expression);
        return '';
      })
      .join('');

  // 第一遍：收集操作列 render 里调用的行操作渲染函数名（如 renderXxxRowNodes / buildRowActionNodes）
  const rowRenderers = new Set();
  const visitCollect = (node) => {
    if (isOperationColumn(node)) {
      const render = node.properties.find((p) => ts.isPropertyAssignment(p) && propName(p) === 'render');
      const collect = (n) => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) rowRenderers.add(n.expression.text);
        ts.forEachChild(n, collect);
      };
      collect(render.initializer);
    }
    ts.forEachChild(node, visitCollect);
  };
  visitCollect(sf);

  const isRowRenderer = (node, parent) => {
    if (!(ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node))) return false;
    const name = functionName(node, parent);
    return name != null && rowRenderers.has(name);
  };

  const inOperationContext = (anc) => {
    for (let i = anc.length - 1; i >= 0; i--) {
      if (isOperationColumn(anc[i])) return true;
      if (isRowRenderer(anc[i], anc[i - 1])) return true;
    }
    return false;
  };

  const visit = (node, anc) => {
    let el = null;
    if (ts.isJsxElement(node)) el = node.openingElement;
    else if (ts.isJsxSelfClosingElement(node)) el = node;
    if (el) {
      const tag = el.tagName.getText(sf);
      const attrs = el.attributes.properties.map((a) => a.getText(sf).replace(/\s+/g, ' '));
      const attrsText = attrs.join(' ');
      const isButton = tag === 'Button' || tag === 'a' || tag.endsWith('Button');
      if ((WORKFLOW_TAGS.has(tag) || isButton) && inOperationContext(anc) && !hasOptOut(node)) {
        const where = `src/${path.relative(SRC, file).replace(/\\/g, '/')}:${lineOf(node)}`;
        if (WORKFLOW_TAGS.has(tag)) {
          issues.push({ where, reason: `操作列里放了行内审核组 <${tag}>` });
        } else {
          const kind = (attrsText.match(/rowActionKind\('([a-z_]+)'\)/) || [])[1] || '';
          const hasOwnLabel = /rowActionLabelKeep|data-row-action-label-keep/.test(attrsText);
          // 自带文案（哪怕是解析不出中文的 t(key)）就不算「显示成提交 / 审核」
          const hasChildrenText = (node.children || []).some(
            (c) => (ts.isJsxText(c) && c.text.trim() !== '') || ts.isJsxExpression(c),
          );
          const label = childrenText(node).replace(/\s+/g, '');
          if (AUDIT_KINDS.has(kind) && !hasOwnLabel && !hasChildrenText) {
            issues.push({
              where,
              reason: `操作列按钮用了 kind="${kind}" 又没写文案，显示成「提交 / 审核 / 驳回」的默认文案`,
            });
          } else if (label && AUDIT_LABELS.has(label)) {
            issues.push({ where, reason: `操作列按钮文案是审核词「${label}」` });
          }
        }
      }
    }
    ts.forEachChild(node, (c) => visit(c, [...anc, node]));
  };
  visit(sf, []);
  return issues;
}

const all = [];
for (const root of ROOTS) {
  const dir = path.join(SRC, root);
  if (!fs.existsSync(dir)) continue;
  for (const file of walk(dir)) {
    if (SKIP_DIRS.some((p) => file.includes(p))) continue;
    const text = fs.readFileSync(file, 'utf8');
    const consts = [];
    const re = /const\s+([A-Z_]{1,4})\s*=\s*'([^']+)'/g;
    let m;
    while ((m = re.exec(text))) consts.push([m[1], m[2]]);
    all.push(...scanFile(file, consts));
  }
}

if (all.length) {
  console.error('Audit actions must live in the toolbar, not in the operation column:');
  for (const i of all) console.error(`  ${i.where}  ${i.reason}`);
  process.exit(1);
}
console.log('No audit actions in operation columns.');
