/**
 * 快设备 E2E 业务测试（API 级，租户 3 / xiaofeng）
 * 范围：设备主链（新建→查询→编辑→删除）+ 必填校验 + 状态流转
 *      + 点检主数据（项/方案）+ 保养主数据（项/方案）+ 备件
 *      + 故障/维修状态流转 + 列表可用性扫描
 * 测试数据统一 TEST-EQP- 前缀；afterAll 清理自造数据
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { BACKEND_URL, TENANT_ID, apiLogin } from './helpers/session';

type Json = Record<string, unknown>;

let cachedToken: string | null = null;
async function getAccessToken(forceRefresh = false): Promise<string> {
  if (cachedToken && !forceRefresh) return cachedToken;
  const login = await apiLogin();
  cachedToken = login.accessToken;
  return cachedToken;
}

async function api(
  method: string,
  path: string,
  body?: unknown,
  retried = false,
): Promise<{ status: number; data: any }> {
  const token = await getAccessToken(retried);
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/api/v1${path}`, {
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
  } catch (err) {
    if (!retried) return api(method, path, body, true);
    throw err;
  }
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (res.status >= 500 && !retried) {
    cachedToken = null;
    return api(method, path, body, true);
  }
  return { status: res.status, data };
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}
const SUFFIX = uniqueSuffix();
const today = () => new Date().toISOString().slice(0, 10);

const KZ = '/apps/kuaizhizao';

// ---------------------------------------------------------------------------
// 测试数据追踪（cleanup 用）
// ---------------------------------------------------------------------------
const created = {
  equipmentUuid: null as string | null,
  inspectionItemId: 0,
  inspectionSchemeId: 0,
  maintenanceItemId: 0,
  maintenanceSchemeId: 0,
  sparePartId: null as string | null,
  faultUuid: null as string | null,
  repairUuid: null as string | null,
};

const cleanupFailures: string[] = [];
async function tryDel(label: string, p: string) {
  const r = await api('DELETE', p);
  if (r.status >= 400 && r.status !== 404) cleanupFailures.push(`${label} DELETE ${p} -> ${r.status}`);
}

test.afterAll(async () => {
  if (created.repairUuid) await tryDel('维修', `${KZ}/equipment-faults/repairs/${created.repairUuid}`);
  if (created.faultUuid) await tryDel('故障', `${KZ}/equipment-faults/${created.faultUuid}`);
  if (created.sparePartId) await tryDel('备件', `${KZ}/spare-parts/${created.sparePartId}`);
  if (created.maintenanceSchemeId) await tryDel('保养方案', `${KZ}/equipment-maintenance-schemes/${created.maintenanceSchemeId}`);
  if (created.maintenanceItemId) await tryDel('保养项', `${KZ}/equipment-maintenance-items/${created.maintenanceItemId}`);
  if (created.inspectionSchemeId) await tryDel('点检方案', `${KZ}/equipment-inspection-schemes/${created.inspectionSchemeId}`);
  if (created.inspectionItemId) await tryDel('点检项', `${KZ}/equipment-inspection-items/${created.inspectionItemId}`);
  if (created.equipmentUuid) await tryDel('设备', `${KZ}/equipment/${created.equipmentUuid}`);

  // 写清理日志供报告引用
  const outDir = path.join(__dirname, 'output');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, `kz-equipment-cleanup-${SUFFIX}.json`),
    JSON.stringify({ suffix: SUFFIX, created, cleanupFailures }, null, 2),
  );
});

// ---------------------------------------------------------------------------
// 列表/查询接口可用性扫描
// ---------------------------------------------------------------------------
const LIST_ROUTES: Array<{ label: string; path: string }> = [
  { label: '设备列表', path: `${KZ}/equipment` },
  { label: '设备校准列表', path: `${KZ}/equipment/calibrations` },
  { label: '校准提醒列表', path: `${KZ}/equipment/calibration-reminders` },
  { label: '点检项列表', path: `${KZ}/equipment-inspection-items` },
  { label: '点检方案列表', path: `${KZ}/equipment-inspection-schemes` },
  { label: '巡检路线列表', path: `${KZ}/equipment-patrol-routes` },
  { label: '保养项列表', path: `${KZ}/equipment-maintenance-items` },
  { label: '保养方案列表', path: `${KZ}/equipment-maintenance-schemes` },
  { label: '备件列表', path: `${KZ}/spare-parts` },
  { label: '点检单列表', path: `${KZ}/equipment-spot-checks` },
  { label: '巡检单列表', path: `${KZ}/equipment-route-patrols` },
  { label: '保养计划列表', path: `${KZ}/maintenance-plans` },
  { label: '保养执行列表', path: `${KZ}/maintenance-plans/executions` },
  { label: '保养提醒列表', path: `${KZ}/maintenance-reminders` },
  { label: '设备故障列表', path: `${KZ}/equipment-faults` },
  { label: '维修记录列表', path: `${KZ}/equipment-faults/repairs` },
  { label: '备件申领列表', path: `${KZ}/spare-part-requisitions` },
  { label: '设备调拨列表', path: `${KZ}/equipment-transfers` },
  { label: '报废申请列表', path: `${KZ}/equipment-scrap-applications` },
  { label: '设备验收列表', path: `${KZ}/equipment-acceptances` },
  { label: '换线记录列表', path: `${KZ}/equipment-line-rebinds` },
  { label: '状态监控列表', path: `${KZ}/equipment-status/monitors` },
  { label: '模具列表', path: `${KZ}/molds` },
  { label: '模具点检项列表', path: `${KZ}/mold-maintenance-items` },
  { label: '模具点检方案列表', path: `${KZ}/mold-maintenance-schemes` },
  { label: '模具修理项列表', path: `${KZ}/mold-repair-items` },
  { label: '模具修理方案列表', path: `${KZ}/mold-repair-schemes` },
  { label: '模具试模列表', path: `${KZ}/mold-trials` },
  { label: '模具借用列表', path: `${KZ}/mold-borrows` },
  { label: '模具归还列表', path: `${KZ}/mold-returns` },
  { label: '模具保养列表', path: `${KZ}/mold-maintenances` },
  { label: '模具修理列表', path: `${KZ}/mold-repairs` },
  { label: '模具保养提醒列表', path: `${KZ}/molds/maintenance-reminders` },
  { label: '模具校准列表', path: `${KZ}/molds/calibrations` },
  { label: '模具报废申请列表', path: `${KZ}/mold-scrap-applications` },
  { label: '刀具台账列表', path: `${KZ}/tools` },
  { label: '刀具点检项列表', path: `${KZ}/tool-maintenance-items` },
  { label: '刀具点检方案列表', path: `${KZ}/tool-maintenance-schemes` },
  { label: '刀具修理项列表', path: `${KZ}/tool-repair-items` },
  { label: '刀具修理方案列表', path: `${KZ}/tool-repair-schemes` },
  { label: '刀具借用列表', path: `${KZ}/tool-borrows` },
  { label: '刀具归还列表', path: `${KZ}/tool-returns` },
  { label: '刀具保养列表', path: `${KZ}/tool-maintenances` },
  { label: '刀具修理列表', path: `${KZ}/tool-repairs` },
  { label: '刀具保养提醒列表', path: `${KZ}/tool-maintenance-reminders` },
  { label: '刀具校准列表', path: `${KZ}/tool-calibrations` },
  { label: '刀具报废申请列表', path: `${KZ}/tool-scrap-applications` },
  { label: '计量校准提醒报表', path: `${KZ}/equipment/reports/measuring-instrument-calibration-alerts` },
  { label: '设备报表', path: `${KZ}/reports/equipment` },
];

const noPermissionRoutes: string[] = [];

test('列表/查询接口扫描：2xx 通过，403 记录为无权限，5xx 判定缺陷', async () => {
  const failures: string[] = [];
  for (const { label, path: p } of LIST_ROUTES) {
    const { status } = await api('GET', p);
    if (status >= 200 && status < 400) continue;
    if (status === 403) {
      noPermissionRoutes.push(label);
      continue;
    }
    failures.push(`${label} (${p}) -> ${status}`);
  }
  expect(failures, `以下路由 404/5xx: ${failures.join('; ')}`).toEqual([]);
});

// ---------------------------------------------------------------------------
// 设备主链：新建→查询→编辑→删除
// ---------------------------------------------------------------------------
test.describe('设备主链', () => {
  test('创建设备（最小必填）', async () => {
    const payload = {
      code: `TEST-EQP-${SUFFIX}`.slice(0, 50),
      name: `TEST-EQP设备-${SUFFIX}`,
      status: '正常',
      is_active: true,
    };
    const { status, data } = await api('POST', `${KZ}/equipment`, payload);
    expect(status, `创建设备 ${status}: ${JSON.stringify(data)}`).toBe(201);
    expect(data.uuid).toBeTruthy();
    expect(data.name).toBe(`TEST-EQP设备-${SUFFIX}`);
    created.equipmentUuid = data.uuid;
  });

  test('缺关键字段应被拒绝（4xx）', async () => {
    // 空 body / 缺 name
    const { status, data } = await api('POST', `${KZ}/equipment`, { brand: 'X' });
    expect(status, `缺 name 应 4xx，实际 ${status}: ${JSON.stringify(data)}`).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
  });

  test('非法设备状态应被拒绝（4xx）', async () => {
    const { status } = await api('POST', `${KZ}/equipment`, {
      code: `TEST-EQP-BAD-${SUFFIX}`,
      name: `TEST-EQP非法状态-${SUFFIX}`,
      status: '不存在的状态',
    });
    expect(status, `非法状态应 4xx，实际 ${status}`).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
  });

  test('按 uuid 查询刚创建的设备', async () => {
    expect(created.equipmentUuid).toBeTruthy();
    const { status, data } = await api('GET', `${KZ}/equipment/${created.equipmentUuid}`);
    expect(status, `查询设备 ${status}: ${JSON.stringify(data)}`).toBe(200);
    expect(data.code).toBe(`TEST-EQP-${SUFFIX}`.slice(0, 50));
  });

  test('编辑设备（改描述）', async () => {
    const { status, data } = await api('PUT', `${KZ}/equipment/${created.equipmentUuid}`, {
      description: 'TEST-EQP 编辑验证',
    });
    expect(status, `编辑设备 ${status}: ${JSON.stringify(data)}`).toBe(200);
  });

  test('查询已删除设备返回 404', async () => {
    // 先创建一个新设备专门用于删除验证
    const { status: cs, data: cdata } = await api('POST', `${KZ}/equipment`, {
      code: `TEST-EQP-DEL-${SUFFIX}`,
      name: `TEST-EQP待删-${SUFFIX}`,
    });
    expect(cs, `创建待删设备 ${cs}: ${JSON.stringify(cdata)}`).toBe(201);
    const delUuid = cdata.uuid as string;
    const { status: ds } = await api('DELETE', `${KZ}/equipment/${delUuid}`);
    expect(ds, `删除设备 ${ds}`).toBeLessThan(400);
    const { status: gs } = await api('GET', `${KZ}/equipment/${delUuid}`);
    expect(gs, `删除后查询应 404，实际 ${gs}`).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// 点检主数据：点检项 + 点检方案（含行）
// 测试账号在租户 3 可能缺少 kuaizhizao:equipment-inspection-item:* 权限
// 403 时跳过后续依赖用例；4xx/5xx 判为缺陷
// ---------------------------------------------------------------------------
test.describe('点检主数据', () => {
  test('创建点检项', async () => {
    const { status, data } = await api('POST', `${KZ}/equipment-inspection-items`, {
      code: `TEST-EQP-II-${SUFFIX}`,
      name: `TEST-EQP点检项-${SUFFIX}`,
      value_type: 'boolean',
      is_active: true,
    });
    if (status === 403) {
      test.skip(true, '无 kuaizhizao:equipment-inspection-item:create 权限（租户 3 角色未分配）');
      return;
    }
    expect(status, `创建点检项 ${status}: ${JSON.stringify(data)}`).toBe(201);
    expect(data.id).toBeGreaterThan(0);
    created.inspectionItemId = data.id;
  });

  test('点检项缺 name 应 4xx（非 403）', async () => {
    const { status, data } = await api('POST', `${KZ}/equipment-inspection-items`, {
      code: `TEST-EQP-II-BAD-${SUFFIX}`,
    });
    if (status === 403) {
      test.skip(true, '无 create 权限，无法测试字段校验');
      return;
    }
    expect(status, `缺 name 应 4xx，实际 ${status}: ${JSON.stringify(data)}`).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
  });

  test('创建点检方案（绑定点检项行）', async () => {
    if (created.inspectionItemId === 0) {
      test.skip(true, '点检项创建失败/无权限，跳过方案创建');
      return;
    }
    const { status, data } = await api('POST', `${KZ}/equipment-inspection-schemes`, {
      code: `TEST-EQP-IS-${SUFFIX}`,
      name: `TEST-EQP点检方案-${SUFFIX}`,
      is_active: true,
      lines: [
        {
          item_id: created.inspectionItemId,
          sort_order: 1,
          cycle_type: '按时间',
          cycle_value: 30,
          cycle_unit: '天',
        },
      ],
    });
    if (status === 403) {
      test.skip(true, '无 kuaizhizao:equipment-inspection-scheme:create 权限');
      return;
    }
    expect(status, `创建点检方案 ${status}: ${JSON.stringify(data)}`).toBe(201);
    created.inspectionSchemeId = data.id;
  });
});

// ---------------------------------------------------------------------------
// 保养主数据：保养项 + 保养方案
// ---------------------------------------------------------------------------
test.describe('保养主数据', () => {
  test('创建保养项', async () => {
    const { status, data } = await api('POST', `${KZ}/equipment-maintenance-items`, {
      code: `TEST-EQP-MI-${SUFFIX}`,
      name: `TEST-EQP保养项-${SUFFIX}`,
      is_active: true,
    });
    if (status === 403) {
      test.skip(true, '无 kuaizhizao:equipment-maintenance-item:create 权限');
      return;
    }
    expect(status, `创建保养项 ${status}: ${JSON.stringify(data)}`).toBe(201);
    created.maintenanceItemId = data.id;
  });

  test('创建保养方案（枚举校验）', async () => {
    const { status, data } = await api('POST', `${KZ}/equipment-maintenance-schemes`, {
      code: `TEST-EQP-MS-${SUFFIX}`,
      name: `TEST-EQP保养方案-${SUFFIX}`,
      maintenance_type: '日常保养',
      cycle_type: '按时间',
      cycle_value: 30,
      cycle_unit: '天',
      is_active: true,
      lines: created.maintenanceItemId ? [{ item_id: created.maintenanceItemId, sort_order: 1 }] : undefined,
    });
    if (status === 403) {
      test.skip(true, '无 kuaizhizao:equipment-maintenance-scheme:create 权限');
      return;
    }
    expect(status, `创建保养方案 ${status}: ${JSON.stringify(data)}`).toBe(201);
    created.maintenanceSchemeId = data.id;
  });

  test('保养方案非法维护类型应 4xx（非 403）', async () => {
    const { status, data } = await api('POST', `${KZ}/equipment-maintenance-schemes`, {
      code: `TEST-EQP-MS-BAD-${SUFFIX}`,
      name: `TEST-EQP非法保养-${SUFFIX}`,
      maintenance_type: '不存在的类型',
      cycle_type: '按时间',
    });
    if (status === 403) {
      test.skip(true, '无 create 权限，无法测试枚举校验');
      return;
    }
    expect(status, `非法维护类型应 4xx，实际 ${status}: ${JSON.stringify(data)}`).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
  });
});

// ---------------------------------------------------------------------------
// 备件
// ---------------------------------------------------------------------------
test.describe('备件', () => {
  test('创建备件', async () => {
    const { status, data } = await api('POST', `${KZ}/spare-parts`, {
      part_no: `TEST-EQP-SP-${SUFFIX}`,
      part_name: `TEST-EQP备件-${SUFFIX}`,
    });
    if (status === 403) {
      test.skip(true, '无 kuaizhizao:spare-part:create 权限');
      return;
    }
    expect(status, `创建备件 ${status}: ${JSON.stringify(data)}`).toBeLessThan(400);
    if (status < 400) created.sparePartId = data.uuid || data.id;
  });

  test('备件缺 part_no 应 4xx（非 403）', async () => {
    const { status, data } = await api('POST', `${KZ}/spare-parts`, { part_name: '无编号' });
    if (status === 403) {
      test.skip(true, '无 create 权限，无法测试必填校验');
      return;
    }
    expect(status, `缺 part_no 应 4xx，实际 ${status}: ${JSON.stringify(data)}`).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
  });
});

// ---------------------------------------------------------------------------
// 故障/维修状态流转
// ---------------------------------------------------------------------------
// ponytail: fullyParallel 模式下跨 describe 的模块级 created 状态不保证顺序，
// 故障主链 describe 自带 beforeAll 兜底创建一台设备，避免依赖"设备主链"describe 的执行时机。
test.describe('故障与维修状态流转', () => {
  test.beforeAll(async () => {
    if (created.equipmentUuid) return;
    const { status, data } = await api('POST', `${KZ}/equipment`, {
      code: `TEST-EQP-FX-${SUFFIX}`.slice(0, 50),
      name: `TEST-EQP故障链设备-${SUFFIX}`,
      status: '正常',
      is_active: true,
    });
    if (status === 201) created.equipmentUuid = data.uuid;
  });

  test('报修（创建故障）', async () => {
    expect(created.equipmentUuid, '故障主链前置设备未创建成功').toBeTruthy();
    const { status, data } = await api('POST', `${KZ}/equipment-faults`, {
      equipment_uuid: created.equipmentUuid,
      fault_date: today(),
      fault_type: '其他',
      fault_level: '一般',
      fault_description: `TEST-EQP故障-${SUFFIX}`,
      status: '待处理',
      repair_required: true,
    });
    if (status === 403) {
      test.skip(true, '无 kuaizhizao:equipment-fault:create 权限');
      return;
    }
    expect(status, `报修 ${status}: ${JSON.stringify(data)}`).toBeLessThan(400);
    created.faultUuid = data.uuid;
  });

  test('故障缺 equipment_uuid 应 4xx（非 403）', async () => {
    const { status, data } = await api('POST', `${KZ}/equipment-faults`, {
      fault_date: today(),
      fault_type: '其他',
      fault_level: '一般',
      fault_description: `TEST-EQP无设备-${SUFFIX}`,
      status: '待处理',
    });
    if (status === 403) {
      test.skip(true, '无 create 权限，无法测试必填校验');
      return;
    }
    expect(status, `缺 equipment_uuid 应 4xx，实际 ${status}: ${JSON.stringify(data)}`).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
  });

  test('到场签到→完工（状态流转 待处理→处理中→已完成）', async () => {
    expect(created.equipmentUuid).toBeTruthy();
    // 1. 到场签到（POST /equipment-faults/{faultUuid}/arrive）
    const { status: as, data: adata } = await api('POST', `${KZ}/equipment-faults/${created.faultUuid}/arrive`, {
      equipment_uuid: created.equipmentUuid,
      repair_type: '现场维修',
      repairer_name: 'TEST-EQP测试员',
    });
    if (as === 403) {
      test.skip(true, '无 kuaizhizao:equipment-repair:create 权限');
      return;
    }
    expect(as, `到场签到 ${as}: ${JSON.stringify(adata)}`).toBeLessThan(400);
    created.repairUuid = adata.uuid;

    // 2. 完工填报（POST /equipment-faults/repairs/{uuid}/complete）
    const { status: cs, data: cdata } = await api(
      'POST',
      `${KZ}/equipment-faults/repairs/${created.repairUuid}/complete`,
      {
        fault_cause: `TEST-EQP故障原因-${SUFFIX}`,
        repair_content: `TEST-EQP维修内容-${SUFFIX}`,
        repair_result: '成功',
      },
    );
    expect(cs, `完工填报 ${cs}: ${JSON.stringify(cdata)}`).toBeLessThan(400);
    expect(cdata.status, `完修后状态应为已完成，实际 ${cdata.status}`).toBe('已完成');
  });
});

// ---------------------------------------------------------------------------
// 设备状态机验证：正常→停用 合法流转
// 注：afterAll 先执行（删除主设备），此测试在 beforeAll 创建独立设备验证
// ---------------------------------------------------------------------------
let stateMachineEquipmentUuid: string | null = null;

test.beforeAll(async () => {
  const { status, data } = await api('POST', `${KZ}/equipment`, {
    code: `TEST-EQP-SM-${SUFFIX}`,
    name: `TEST-EQP状态机-${SUFFIX}`,
  });
  if (status === 201) stateMachineEquipmentUuid = data.uuid;
});

test.afterAll(async () => {
  if (stateMachineEquipmentUuid) await tryDel('状态机设备', `${KZ}/equipment/${stateMachineEquipmentUuid}`);
});

test('设备状态机：正常→停用 合法流转', async () => {
  if (!stateMachineEquipmentUuid) {
    test.skip(true, '状态机设备创建失败，跳过');
    return;
  }
  const { status, data } = await api('PUT', `${KZ}/equipment/${stateMachineEquipmentUuid}`, {
    status: '停用',
  });
  expect(status, `状态流转 正常→停用 ${status}: ${JSON.stringify(data)}`).toBe(200);
  expect(data.status).toBe('停用');
});

test('设备状态机：停用→正常 合法流转', async () => {
  if (!stateMachineEquipmentUuid) {
    test.skip(true, '状态机设备不可用，跳过');
    return;
  }
  const { status, data } = await api('PUT', `${KZ}/equipment/${stateMachineEquipmentUuid}`, {
    status: '正常',
  });
  expect(status, `状态流转 停用→正常 ${status}: ${JSON.stringify(data)}`).toBe(200);
  expect(data.status).toBe('正常');
});
