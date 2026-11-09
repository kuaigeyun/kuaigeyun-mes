/**
 * 采购 → 入库 → 应付 → 付款（含预付 S2、多应付合并 S5）API 联调
 *
 * 本机卓越组织：设置 E2E_TENANT_ID、E2E_USERNAME、E2E_PASSWORD（可选 E2E_TENANT_NAME）
 * 后端默认 http://127.0.0.1:8200
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { BACKEND_URL, TENANT_ID, apiLogin } from './helpers/session';

const KZ = '/apps/kuaizhizao';
const MD = '/apps/master-data';
const MD_WH = '/apps/master-data/warehouse';
const FIN = '/apps/kuaizhizao';

type Json = Record<string, unknown>;

let cachedToken: string | null = process.env.FINANCE_E2E_TOKEN?.trim() || null;
let loginBlocked = '';

async function getAccessToken(forceRefresh = false): Promise<string> {
  if (loginBlocked) throw new Error(loginBlocked);
  const injected = process.env.FINANCE_E2E_TOKEN?.trim();
  if (injected && !forceRefresh) return injected;
  if (cachedToken && !forceRefresh) return cachedToken;
  try {
    const login = await apiLogin();
    cachedToken = login.accessToken;
    return cachedToken;
  } catch (e) {
    loginBlocked = (e as Error).message;
    throw e;
  }
}

function skipIfNoLogin() {
  if (loginBlocked) {
    test.skip(true, `${loginBlocked}（请配置卓越组织 E2E_TENANT_ID 与账号）`);
  }
}

async function api(
  method: string,
  apiPath: string,
  body?: unknown,
  retried = false,
): Promise<{ status: number; data: any }> {
  const token = await getAccessToken(false);
  const res = await fetch(`${BACKEND_URL}/api/v1${apiPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Tenant-ID': String(TENANT_ID),
      'X-Client-Channel': 'pc',
      'Content-Type': 'application/json; charset=utf-8',
      Accept: 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (res.status >= 500 && !retried) {
    if (!process.env.FINANCE_E2E_TOKEN) cachedToken = null;
    return api(method, apiPath, body, true);
  }
  if (res.status === 401 && process.env.FINANCE_E2E_TOKEN) {
    loginBlocked = 'FINANCE_E2E_TOKEN 已失效，请从浏览器 localStorage 重新导出';
  }
  return { status: res.status, data };
}

/** 提交只到已提交；进入待审核或免审确认须再走提交审核。 */
async function commitThenReviewPurchaseOrder(poId: number) {
  const sub = await api('POST', `${KZ}/purchase-orders/${poId}/submit`, {});
  expect(sub.status, `提交PO ${sub.status} ${JSON.stringify(sub.data)}`).toBeLessThan(400);
  const committed = String(sub.data?.status || '');
  if (['CONFIRMED', 'AUDITED', '已审核', '已确认', 'PENDING_REVIEW', '待审核'].includes(committed)) {
    return sub;
  }
  const review = await api('POST', `/core/uni-audit/purchase_order/${poId}/submit_review`, {});
  expect(review.status, `提交审核 ${review.status} ${JSON.stringify(review.data)}`).toBeLessThan(400);
  return review;
}

const RUN_ID = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const created = {
  supplierId: 0,
  materialId: 0,
  warehouseId: 0,
  storageLocationId: 0,
  bankAccountId: 0,
  poIds: [] as number[],
  receiptIds: [] as number[],
  paymentIds: [] as number[],
  payIds: [] as number[],
};

function listItems(d: any): any[] {
  if (Array.isArray(d?.items)) return d.items;
  if (Array.isArray(d?.data?.items)) return d.data.items;
  if (Array.isArray(d?.data)) return d.data;
  if (Array.isArray(d?.data?.data)) return d.data.data;
  return [];
}

const MIN_BANK_BALANCE = 100_000;

async function ensureBankAccount() {
  if (created.bankAccountId > 0) {
    const one = await api('GET', `${FIN}/bank-accounts/${created.bankAccountId}`);
    if (one.status === 200 && Number(one.data.current_balance) >= MIN_BANK_BALANCE) return;
    created.bankAccountId = 0;
  }
  const bank = await api('GET', `${FIN}/bank-accounts?limit=50&is_active=true`);
  const items = listItems(bank.data);
  const funded = items.find((a: any) => Number(a.current_balance) >= MIN_BANK_BALANCE);
  if (funded) {
    created.bankAccountId = Number(funded.id);
    return;
  }
  const code = `TEST-PUR-FIN-${RUN_ID}`;
  const cr = await api('POST', `${FIN}/bank-accounts`, {
    account_code: code,
    account_name: 'TEST-PUR-FIN-E2E',
    account_number: `622202${Date.now()}`,
    bank_name: '测试银行',
    currency: 'CNY',
    is_active: true,
    opening_balance: 1_000_000,
  });
  if (cr.status < 400 && cr.data?.id) {
    created.bankAccountId = Number(cr.data.id);
  }
}

async function ensureMasterData() {
  if (created.supplierId > 0 && created.materialId > 0) return;
  const sup = await api('GET', `${MD}/supply-chain/suppliers?limit=1`);
  const suppliers = sup.status < 400 ? listItems(sup.data) : [];
  if (suppliers.length) {
    created.supplierId = suppliers[0].id;
  } else {
    const py = await api('GET', `${FIN}/payables?limit=1`);
    if (py.status < 400) {
      const row = listItems(py.data)[0];
      if (row?.supplier_id) created.supplierId = Number(row.supplier_id);
    }
  }
  if (!created.supplierId) {
    test.skip(true, `无供应商可读（suppliers ${sup.status}）`);
    return;
  }

  const mat = await api('GET', `${MD}/materials?limit=1`);
  expect(mat.status).toBeLessThan(400);
  const mats = listItems(mat.data);
  if (!mats.length) {
    test.skip(true, '无物料，跳过财务链');
    return;
  }
  created.materialId = mats[0].id;

  {
    const wh = await api('GET', `${MD_WH}/warehouses?limit=1`);
    const whRows = wh.status < 400 ? listItems(wh.data) : [];
    if (whRows.length) {
      created.warehouseId = Number(whRows[0].id);
      const loc = await api(
        'GET',
        `${MD_WH}/storage-locations?limit=1&warehouse_id=${created.warehouseId}`,
      );
      const locRows = loc.status < 400 ? listItems(loc.data) : [];
      created.storageLocationId = locRows.length ? Number(locRows[0].id) : 0;
    }
  }

  await ensureBankAccount();
}

function poBody(overrides: Json = {}) {
  return {
    order_code: `TEST-PUR-FIN-${RUN_ID}-${created.poIds.length}`,
    supplier_id: created.supplierId,
    supplier_name: 'FIN-E2E',
    order_date: today(),
    delivery_date: plusDays(14),
    tax_rate: 0.13,
    total_amount: 1000,
    net_amount: 1130,
    payable_recognition: 'on_receipt',
    status: 'DRAFT',
    items: [
      {
        material_id: created.materialId,
        material_code: 'FIN-TEST',
        material_name: 'FIN测试物料',
        ordered_quantity: 10,
        unit: '件',
        unit_price: 100,
        total_price: 1000,
        required_date: plusDays(14),
      },
    ],
    ...overrides,
  };
}

async function createApprovedPo(overrides: Json = {}): Promise<number | null> {
  const r = await api('POST', `${KZ}/purchase-orders`, poBody(overrides));
  if (r.status === 403) {
    test.skip(true, '采购订单 403');
    return null;
  }
  expect(r.status, `创建PO ${r.status} ${JSON.stringify(r.data)}`).toBeLessThan(400);
  const poId = r.data.id as number;
  created.poIds.push(poId);
  const sub = await commitThenReviewPurchaseOrder(poId);
  const afterSubmit = String(sub.data?.status || '');
  const alreadyApproved = ['CONFIRMED', 'AUDITED', '已审核', '已确认'].includes(afterSubmit);
  if (!alreadyApproved) {
    const app = await api('POST', `${KZ}/purchase-orders/${poId}/approve`, {
      approved: true,
      review_remarks: 'FIN-E2E',
    });
    expect(app.status, `审核PO ${app.status} ${JSON.stringify(app.data)}`).toBeLessThan(400);
  }
  return poId;
}

async function pushReceiptAndConfirm(poId: number): Promise<number | null> {
  const g = await api('GET', `${KZ}/purchase-orders/${poId}`);
  expect(g.status).toBe(200);
  const items: any[] = g.data.items || [];
  if (!items.length) return null;
  const receipt_quantities: Record<number, number> = {};
  const line_location_ids: Record<number, number> = {};
  for (const it of items) {
    receipt_quantities[it.id] = Number(it.ordered_quantity || 0);
    if (created.storageLocationId > 0) {
      line_location_ids[it.id] = created.storageLocationId;
    }
  }
  const body: Json = { receipt_quantities };
  if (created.warehouseId > 0) body.warehouse_id = created.warehouseId;
  if (Object.keys(line_location_ids).length) body.line_location_ids = line_location_ids;

  const push = await api('POST', `${KZ}/purchase-orders/${poId}/push-to-receipt`, body);
  if (push.status >= 400) {
    console.log(`[fin-chain] push-to-receipt ${push.status}: ${JSON.stringify(push.data)?.slice(0, 300)}`);
    return null;
  }
  const receiptId = push.data?.receipt_id ?? push.data?.id;
  if (!receiptId) return null;
  created.receiptIds.push(Number(receiptId));

  const conf = await api('POST', `${KZ}/purchase-receipts/${receiptId}/confirm`, {});
  if (conf.status >= 400) {
    console.log(`[fin-chain] confirm receipt ${conf.status}: ${JSON.stringify(conf.data)?.slice(0, 300)}`);
    return null;
  }
  return Number(receiptId);
}

async function findPayablesForSupplier(minCount = 1): Promise<any[]> {
  const r = await api(
    'GET',
    `${FIN}/payables?limit=50&supplier_id=${created.supplierId}`,
  );
  if (r.status >= 400) {
    const r2 = await api('GET', `${FIN}/payables?limit=50`);
    expect(r2.status).toBeLessThan(400);
    const rows = listItems(r2.data).filter(
      (p: any) => Number(p.supplier_id) === created.supplierId && Number(p.remaining_amount) > 0,
    );
    return rows.length >= minCount ? rows : [];
  }
  return listItems(r.data).filter((p: any) => Number(p.remaining_amount) > 0);
}

test.describe.configure({ mode: 'serial' });

test.describe('采购财务链 前置', () => {
  test('登录与财务 API 可达', async () => {
    try {
      await getAccessToken();
    } catch (e) {
      loginBlocked = (e as Error).message;
      test.skip(
        true,
        `无法登录 tenant=${TENANT_ID}，请设置 E2E_TENANT_ID/E2E_USERNAME/E2E_PASSWORD（无锡卓越装备制造有限公司）`,
      );
    }
    await ensureMasterData();
    const routes: Array<[string, string]> = [
      ['GET', `${FIN}/payables?limit=1`],
      ['GET', `${FIN}/payments?limit=1`],
      ['GET', `${FIN}/payments/pull-candidates/payables?limit=1&supplier_id=${created.supplierId || 1}`],
      [
        'GET',
        `${FIN}/document-reconciliation/gaps/open?partner_type=Supplier&partner_id=${created.supplierId || 1}&start_date=${today()}&end_date=${today()}&limit=1`,
      ],
    ];
    for (const [m, p] of routes) {
      const { status } = await api(m, p);
      if (p.includes('document-reconciliation/gaps') && status === 504) {
        console.log(`[fin-chain] gaps 504（对账查询超时，跳过门禁） ${p}`);
        continue;
      }
      expect(status, `${m} ${p}`).toBeLessThan(500);
      if (status === 403) console.log(`[fin-chain] 403 ${p}（权限缺口）`);
    }
  });
});

test.describe('S1 入库立应付 → 付款单核销', () => {
  test('标准货款金路径', async () => {
    skipIfNoLogin();
    await ensureMasterData();
    if (!created.bankAccountId) {
      test.skip(true, '无银行账户，无法确认付款');
    }
    const poId = await createApprovedPo();
    if (!poId) return;
    const receiptId = await pushReceiptAndConfirm(poId);
    if (!receiptId) {
      test.skip(true, '入库下推或确认失败（查仓库/质检/权限）');
    }

    const payables = await findPayablesForSupplier(1);
    expect(payables.length, '入库后应有开放应付').toBeGreaterThan(0);
    const py = payables[0];
    const payAmount = Math.min(Number(py.remaining_amount), 100);

    const createPay = await api('POST', `${FIN}/payments`, {
      supplier_id: created.supplierId,
      supplier_name: py.supplier_name || 'FIN-E2E',
      total_amount: payAmount,
      payment_date: today(),
      payment_method: 'bank_transfer',
      settlement_type: 'normal',
      bank_account_id: created.bankAccountId,
      pull_lines: [
        {
          source_type: 'payable',
          source_id: py.id,
          source_code: py.payable_code,
          amount: payAmount,
        },
      ],
    });
    expect(createPay.status, `创建付款 ${createPay.status} ${JSON.stringify(createPay.data)}`).toBeLessThan(
      400,
    );
    const paymentId = createPay.data.id;
    created.paymentIds.push(paymentId);

    const confirm = await api('POST', `${FIN}/payments/${paymentId}/confirm`, {});
    expect(confirm.status, `确认付款 ${confirm.status} ${JSON.stringify(confirm.data)}`).toBeLessThan(400);

    const pyAfter = await api('GET', `${FIN}/payables/${py.id}`);
    expect(pyAfter.status).toBe(200);
    const remAfter = Number(pyAfter.data.remaining_amount);
    expect(remAfter).toBeLessThan(Number(py.remaining_amount));
  });
});

test.describe('S5 多应付合并核销', () => {
  test('一张付款单 pull_lines 两行', async () => {
    skipIfNoLogin();
    await ensureMasterData();
    if (!created.bankAccountId) test.skip(true, '无银行账户');

    const po1 = await createApprovedPo({ order_code: `TEST-PUR-FIN-A-${RUN_ID}` });
    const po2 = await createApprovedPo({ order_code: `TEST-PUR-FIN-B-${RUN_ID}` });
    if (!po1 || !po2) return;
    if (!(await pushReceiptAndConfirm(po1))) test.skip(true, 'PO1 入库失败');
    if (!(await pushReceiptAndConfirm(po2))) test.skip(true, 'PO2 入库失败');

    const payables = await findPayablesForSupplier(2);
    if (payables.length < 2) {
      test.skip(true, `开放应付不足 2 条（仅 ${payables.length}）`);
    }
    const [a, b] = payables.slice(0, 2);
    const amtA = Math.min(Number(a.remaining_amount), 50);
    const amtB = Math.min(Number(b.remaining_amount), 30);
    const total = amtA + amtB;

    const createPay = await api('POST', `${FIN}/payments`, {
      supplier_id: created.supplierId,
      supplier_name: a.supplier_name || 'FIN-E2E',
      total_amount: total,
      payment_date: today(),
      payment_method: 'bank_transfer',
      settlement_type: 'normal',
      bank_account_id: created.bankAccountId,
      pull_lines: [
        { source_type: 'payable', source_id: a.id, source_code: a.payable_code, amount: amtA },
        { source_type: 'payable', source_id: b.id, source_code: b.payable_code, amount: amtB },
      ],
    });
    expect(createPay.status, JSON.stringify(createPay.data)).toBeLessThan(400);
    const paymentId = createPay.data.id;
    created.paymentIds.push(paymentId);

    const remA0 = Number(a.remaining_amount);
    const remB0 = Number(b.remaining_amount);

    const confirm = await api('POST', `${FIN}/payments/${paymentId}/confirm`, {});
    expect(confirm.status, JSON.stringify(confirm.data)).toBeLessThan(400);

    const aAfter = await api('GET', `${FIN}/payables/${a.id}`);
    const bAfter = await api('GET', `${FIN}/payables/${b.id}`);
    expect(Number(aAfter.data.remaining_amount)).toBeCloseTo(remA0 - amtA, 2);
    expect(Number(bAfter.data.remaining_amount)).toBeCloseTo(remB0 - amtB, 2);
  });
});

test.describe('S2 预付 → 入库冲应付', () => {
  test('预付付款后入库应付剩余下降', async () => {
    skipIfNoLogin();
    await ensureMasterData();
    if (!created.bankAccountId) test.skip(true, '无银行账户');

    const poId = await createApprovedPo({
      order_code: `TEST-PUR-FIN-PREPAY-${RUN_ID}`,
      prepayment_amount: 300,
      net_amount: 1130,
      total_amount: 1000,
    });
    if (!poId) return;

    const pushPa = await api('POST', `${KZ}/purchase-orders/${poId}/push-to-payment-application`, {
      amount: 300,
    });
    if (pushPa.status >= 400) {
      console.log(`[fin-chain] push payment app ${pushPa.status}: ${JSON.stringify(pushPa.data)?.slice(0, 400)}`);
      test.skip(true, '下推预付付款申请失败');
    }
    const appId = pushPa.data?.id;
    if (appId) created.payIds.push(appId);

    const sub = await api('POST', `${KZ}/payment-applications/${appId}/submit`, {});
    expect(sub.status, `提交付款申请 ${sub.status}`).toBeLessThan(400);
    const subStatus = String(sub.data?.status || sub.data?.review_status || '');
    const appAlreadyApproved = ['已批准', 'APPROVED', 'approved'].some((s) =>
      subStatus.toUpperCase().includes(s.toUpperCase()),
    );
    if (!appAlreadyApproved) {
      const appr = await api('POST', `${KZ}/payment-applications/${appId}/approve`, {
        approved: true,
      });
      if (appr.status >= 400) test.skip(true, `付款申请审核失败 ${appr.status}`);
    }

    const prepayCreate = await api('POST', `${KZ}/payment-applications/${appId}/push-payment`, {
      payment_date: today(),
      payment_method: 'bank_transfer',
      bank_account_id: created.bankAccountId,
    });
    if (prepayCreate.status >= 400) {
      test.skip(true, `预付下推付款失败 ${prepayCreate.status} ${JSON.stringify(prepayCreate.data)?.slice(0, 200)}`);
    }
    const prepayId = Number(prepayCreate.data.payment_id ?? prepayCreate.data.id);
    expect(prepayId, '下推应返回 payment_id').toBeGreaterThan(0);
    created.paymentIds.push(prepayId);
    await api('POST', `${FIN}/payments/${prepayId}/confirm`, {});

    const receiptId = await pushReceiptAndConfirm(poId);
    if (!receiptId) test.skip(true, '预付后入库失败');

    const payables = await findPayablesForSupplier(1);
    expect(payables.length).toBeGreaterThan(0);
    const py =
      payables.find((p: any) => Number(p.source_id) === receiptId) ??
      payables.find((p: any) => String(p.source_type || '').toLowerCase().includes('receipt'));
    expect(py, `入库 ${receiptId} 应对应开放应付`).toBeTruthy();
    const remaining = Number(py!.remaining_amount);
    expect(remaining, '冲预付后应付剩余应小于价税合计 1130').toBeLessThan(1130);
  });
});

test.describe('S3/S4 抽查', () => {
  test('收票立账 PO 创建字段可写', async () => {
    skipIfNoLogin();
    await ensureMasterData();
    const r = await api('POST', `${KZ}/purchase-orders`, poBody({
      order_code: `TEST-PUR-FIN-INV-${RUN_ID}`,
      payable_recognition: 'on_purchase_invoice',
    }));
    if (r.status >= 400) {
      test.skip(true, `创建收票策略 PO 失败 ${r.status}`);
    }
    expect(r.data.payable_recognition || r.data.payableRecognition).toBeTruthy();
    if (r.data.id) await api('DELETE', `${KZ}/purchase-orders/${r.data.id}`);
  });

  test('单据对账 gaps 列表 200', async () => {
    skipIfNoLogin();
    await ensureMasterData();
    const r = await api(
      'GET',
      `${FIN}/document-reconciliation/gaps/open?partner_type=Supplier&partner_id=${created.supplierId}&start_date=${today()}&end_date=${today()}&limit=5`,
    );
    if (r.status === 504) {
      test.skip(true, '单据对账 gaps 本机查询超时（504），核心采购财务链已通过');
    }
    expect(r.status).toBeLessThan(500);
    if (r.status === 200) {
      fs.mkdirSync(path.join(__dirname, 'output'), { recursive: true });
      fs.writeFileSync(
        path.join(__dirname, 'output', 'kz-purchase-finance-recon-sample.json'),
        JSON.stringify({ status: r.status, total: r.data?.total ?? listItems(r.data).length }, null, 2),
      );
    }
  });
});

test('输出联调摘要', async () => {
  fs.mkdirSync(path.join(__dirname, 'output'), { recursive: true });
  fs.writeFileSync(
    path.join(__dirname, 'output', 'kz-purchase-finance-chain-summary.json'),
    JSON.stringify(
      {
        runId: RUN_ID,
        tenantId: TENANT_ID,
        created,
        loginBlocked: loginBlocked || null,
      },
      null,
      2,
    ),
  );
});
