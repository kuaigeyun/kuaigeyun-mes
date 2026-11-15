/** 新建工单：将表单工序选择转为创建 API 载荷 */

function normalizeOverReportMode(raw: unknown): string {
  const m = String(raw ?? '').trim().toLowerCase()
  if (m === 'fixed' || m === 'percent' || m === 'none') return m
  return 'none'
}

function resolveLineOverReport(
  headerExplicit: boolean,
  headerOrm: string,
  headerOrv: number,
  so?: Record<string, unknown> | null,
): { over_report_mode: string; over_report_value: number } {
  if (headerExplicit) {
    return { over_report_mode: headerOrm, over_report_value: headerOrv }
  }
  // 头未配超报：保留选路线时展开的节点超报；勿塞工序档案（档案由后端 merge）
  const soMode = normalizeOverReportMode(so?.over_report_mode ?? so?.overReportMode)
  if (soMode !== 'none') {
    return {
      over_report_mode: soMode,
      over_report_value: Number(so?.over_report_value ?? so?.overReportValue ?? 0) || 0,
    }
  }
  return { over_report_mode: 'none', over_report_value: 0 }
}

/**
 * 创建弹窗仅有「工单默认超报」，无按行编辑。
 * 头上配了 fixed/percent → 写入每道工序行，保证开单设置生效；
 * 头为 none → 行优先带选路线节点超报，否则传 none，由后端 merge（物料→档案→路线默认→节点→头）。
 */
export function buildOperationsForCreatePayload(
  values: {
    operations?: number[]
    allow_operation_jump?: boolean
    over_report_mode?: string
    over_report_value?: number
  },
  selectedOperations: Array<Record<string, unknown>>,
  operationList: Array<{
    id: number
    code: string
    name: string
    reportingType?: string
    reporting_type?: string
    overReportMode?: string
    over_report_mode?: string
    overReportValue?: number
    over_report_value?: number
  }>,
): Array<Record<string, unknown>> | undefined {
  const woAllowJump = Boolean(values.allow_operation_jump)
  const headerOrm = normalizeOverReportMode(values.over_report_mode)
  const headerOrv = Number(values.over_report_value ?? 0) || 0
  const headerExplicit = headerOrm !== 'none'

  if (values.operations && Array.isArray(values.operations) && values.operations.length > 0) {
    return values.operations.map((opId: number, index: number) => {
      const operationDetail = operationList.find((op) => op.id === opId)
      if (!operationDetail) {
        throw new Error(`工序ID ${opId} 不存在`)
      }
      const so = selectedOperations.find((o) => o.operation_id === opId)
      const isNode = Boolean(so?.is_node_operation)
      const lineOr = resolveLineOverReport(headerExplicit, headerOrm, headerOrv, so)
      return {
        operation_id: opId,
        operation_code: operationDetail.code,
        operation_name: operationDetail.name,
        sequence: index + 1,
        reporting_type:
          so?.reporting_type ??
          operationDetail.reportingType ??
          operationDetail.reporting_type ??
          'quantity',
        allow_jump: woAllowJump && isNode,
        is_node_operation: isNode,
        over_report_mode: lineOr.over_report_mode,
        over_report_value: lineOr.over_report_value,
      }
    })
  }
  if (selectedOperations.length > 0) {
    return selectedOperations.map((op, i) => {
      const lineOr = resolveLineOverReport(headerExplicit, headerOrm, headerOrv, op)
      return {
        operation_id: op.operation_id,
        operation_code: op.operation_code,
        operation_name: op.operation_name,
        sequence: op.sequence ?? i + 1,
        reporting_type: op.reporting_type ?? 'quantity',
        allow_jump: woAllowJump && Boolean(op.is_node_operation),
        is_node_operation: op.is_node_operation ?? false,
        over_report_mode: lineOr.over_report_mode,
        over_report_value: lineOr.over_report_value,
        ...(Array.isArray(op.assigned_worker_ids) && (op.assigned_worker_ids as unknown[]).length
          ? { assigned_worker_ids: op.assigned_worker_ids }
          : {}),
        ...(op.assigned_worker_id != null ? { assigned_worker_id: op.assigned_worker_id } : {}),
        ...(op.assigned_team_id != null ? { assigned_team_id: op.assigned_team_id } : {}),
        ...(op.assigned_equipment_id != null
          ? { assigned_equipment_id: op.assigned_equipment_id }
          : {}),
        ...(op.workshop_id != null ? { workshop_id: op.workshop_id } : {}),
        ...(op.workshop_name != null ? { workshop_name: op.workshop_name } : {}),
        ...(op.standard_time != null ? { standard_time: op.standard_time } : {}),
        ...(op.piece_rate != null ? { piece_rate: op.piece_rate } : {}),
        ...(op.work_requirement != null ? { work_requirement: op.work_requirement } : {}),
        ...(op.assigned_equipment_name != null
          ? { assigned_equipment_name: op.assigned_equipment_name }
          : {}),
        ...(op.assigned_worker_name != null ? { assigned_worker_name: op.assigned_worker_name } : {}),
      }
    })
  }
  return undefined
}
