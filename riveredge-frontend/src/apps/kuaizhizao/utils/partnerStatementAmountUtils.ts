import type { PartnerStatementLine } from '../services/finance/partnerStatement';
import type { Key } from 'react';
import { formatCurrencyAmount } from '../../../utils/format';

export const partnerStatementMoney = (v: number | string | undefined) => formatCurrencyAmount(v ?? 0, '¥0.00');

const MONEY_EPSILON = 0.00001;

function statementAmountEqualsRemaining(statementAmount: number, remaining: number): boolean {
  return remaining > 0 && statementAmount > 0 && Math.abs(statementAmount - remaining) <= MONEY_EPSILON;
}

/** 本次对账等于未对金额时自动标记完成（不覆盖部分对账已勾选的结案）。 */
export function autoReconciliationCompleteWhenFullyStated(
  line: PartnerStatementLine,
): PartnerStatementLine {
  const remaining = Number(line.remaining_amount ?? 0);
  const stmt = Number(line.statement_amount ?? line.debit ?? line.credit ?? 0);
  if (statementAmountEqualsRemaining(stmt, remaining)) {
    return { ...line, reconciliation_complete: true };
  }
  return line;
}

export function lineUsesDebitSide(line: PartnerStatementLine): boolean {
  if (Number(line.debit ?? 0) > 0) return true;
  if (Number(line.credit ?? 0) > 0) return false;
  return true;
}

/** 本次对账超过未对金额等异常，需按预览重对齐。 */
export function partnerStatementLinesNeedRealign(lines: PartnerStatementLine[]): boolean {
  return lines.some((ln) => {
    const remaining = Number(ln.remaining_amount ?? 0);
    const stmt = Number(ln.statement_amount ?? ln.debit ?? ln.credit ?? 0);
    return remaining > 0 && stmt > remaining + MONEY_EPSILON;
  });
}

export function partnerStatementLineCanCloseReconciliation(line: PartnerStatementLine): boolean {
  const remaining = Number(line.remaining_amount ?? 0);
  const stmt = Number(line.statement_amount ?? line.debit ?? line.credit ?? 0);
  if (!(remaining > 0)) return false;
  return stmt > 0 && remaining - stmt > 0.00001;
}

export function patchLineReconciliationComplete(
  line: PartnerStatementLine,
  complete: boolean,
): PartnerStatementLine {
  return { ...line, reconciliation_complete: complete };
}

export function patchLineStatementAmount(
  line: PartnerStatementLine,
  statementAmount: number,
): PartnerStatementLine {
  const amount = Math.max(0, Number(statementAmount) || 0);
  const isDebit = lineUsesDebitSide(line);
  const remaining = Number(line.remaining_amount ?? 0);
  let reconciliation_complete = Boolean(line.reconciliation_complete);
  if (statementAmountEqualsRemaining(amount, remaining)) {
    reconciliation_complete = true;
  } else if (remaining > 0 && amount < remaining - MONEY_EPSILON) {
    reconciliation_complete = false;
  }
  return {
    ...line,
    statement_amount: amount,
    debit: isDebit ? amount : 0,
    credit: isDebit ? 0 : amount,
    reconciliation_complete,
  };
}

/** 明细行「本次对账金额」合计（表外汇总用） */
export function sumPartnerStatementPeriodAmount(lines: PartnerStatementLine[]): number {
  return lines.reduce(
    (acc, ln) => acc + Number(ln.statement_amount ?? ln.debit ?? ln.credit ?? 0),
    0,
  );
}

export function recalcPartnerStatementLines(
  openingBalance: number,
  lines: PartnerStatementLine[],
): { lines: PartnerStatementLine[]; debitTotal: number; creditTotal: number; closingBalance: number } {
  let balance = Number(openingBalance) || 0;
  let debitTotal = 0;
  let creditTotal = 0;
  const next = lines.map((ln) => {
    const debit = Number(ln.debit ?? 0);
    const credit = Number(ln.credit ?? 0);
    debitTotal += debit;
    creditTotal += credit;
    balance += debit - credit;
    return autoReconciliationCompleteWhenFullyStated({ ...ln, balance });
  });
  return {
    lines: next,
    debitTotal,
    creditTotal,
    closingBalance: balance,
  };
}

export function isPartnerStatementMaterialTableLine(line: PartnerStatementLine): boolean {
  const sourceLineId = Number((line as { source_line_id?: number }).source_line_id ?? 0);
  if (sourceLineId > 0) return true;
  const kind = String((line as { line_kind?: string }).line_kind || '').trim();
  if (kind === 'material') return true;
  if (kind === 'finance') return false;
  return Boolean(line.material_code || line.material_name);
}

export function normalizePartnerStatementDisplayLine(line: PartnerStatementLine): PartnerStatementLine {
  const ext = line as PartnerStatementLine & { doc_date?: string; source_doc_id?: number };
  const next = { ...line };
  if (!next.date && ext.doc_date) {
    next.date = String(ext.doc_date).slice(0, 10);
  }
  if (next.doc_id == null && ext.source_doc_id != null) {
    next.doc_id = ext.source_doc_id;
  }
  return next;
}

/** 列表默认物料明细行；无物料行时回退 document_lines（历史单据头粒度） */
export function resolvePartnerStatementTableLines(
  details:
    | {
        document_lines?: PartnerStatementLine[];
        lines?: PartnerStatementLine[];
      }
    | null
    | undefined,
  fallbackLines: PartnerStatementLine[] = [],
): PartnerStatementLine[] {
  const raw = details?.lines ?? fallbackLines;
  const hasMaterial = raw.some(isPartnerStatementMaterialTableLine);
  if (hasMaterial && raw.length > 0) {
    return raw.map(normalizePartnerStatementDisplayLine);
  }
  const doc = details?.document_lines;
  if (doc?.length) {
    return doc.map(normalizePartnerStatementDisplayLine);
  }
  if (!raw.length) {
    return [];
  }
  return raw.map(normalizePartnerStatementDisplayLine);
}

/** 新建对账单「本期待纳入单据」表行键（按单据头） */
export function partnerStatementDocumentRowKey(line: PartnerStatementLine): string {
  const docType = String(line.doc_type || '').trim();
  const docId =
    line.doc_id != null
      ? line.doc_id
      : (line as { source_doc_id?: number }).source_doc_id ?? line.doc_code ?? '';
  return `${docType}-${docId}`;
}

export function filterMaterialLinesByDocumentRowKeys(
  lines: PartnerStatementLine[],
  selectedKeys: Key[],
): PartnerStatementLine[] {
  const selected = new Set(selectedKeys.map(String));
  return lines.filter((ln) => selected.has(partnerStatementDocumentRowKey(ln)));
}

export function previewLineKey(line: PartnerStatementLine, _index?: number): string {
  // 勿用数组下标：Ant Design Table 分页时传入的是页内 index，会导致第 2 页勾选键
  // 与 allPreviewLineKeys（全量下标）不一致，表现为「第二页点不上去」。
  const sourceLineId = Number((line as { source_line_id?: number }).source_line_id ?? 0);
  const docType = String(line.doc_type || '').trim();
  const docId =
    line.doc_id != null
      ? String(line.doc_id)
      : (line as { source_doc_id?: number }).source_doc_id != null
        ? String((line as { source_doc_id?: number }).source_doc_id)
        : String(line.doc_code || '');
  if (sourceLineId > 0) {
    return `${docType}-${docId}-${sourceLineId}`;
  }
  return `${docType}-${docId}`;
}

export function allPreviewLineKeys(lines: PartnerStatementLine[]): string[] {
  return lines.map((ln, idx) => previewLineKey(ln, idx));
}

export function filterLinesBySelectedKeys(
  lines: PartnerStatementLine[],
  selectedKeys: Key[],
): PartnerStatementLine[] {
  const selected = new Set(selectedKeys.map(String));
  return lines.filter((ln, idx) => selected.has(previewLineKey(ln, idx)));
}

export function buildLineAmountPayload(lines: PartnerStatementLine[]) {
  return lines
    .filter((ln) => {
      const docId = ln.doc_id ?? (ln as { source_doc_id?: number }).source_doc_id;
      return docId != null && ln.doc_type;
    })
    .map((ln) => {
      const docId = Number(ln.doc_id ?? (ln as { source_doc_id?: number }).source_doc_id);
      const sourceLineId = Number((ln as { source_line_id?: number }).source_line_id ?? 0);
      const base = {
        doc_type: ln.doc_type,
        doc_id: docId,
        statement_amount: Number(ln.statement_amount ?? ln.debit ?? ln.credit ?? 0),
        reconciliation_complete: Boolean(ln.reconciliation_complete),
      };
      return sourceLineId > 0 ? { ...base, source_line_id: sourceLineId } : base;
    });
}
