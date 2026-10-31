/** 新建工单：将表单工序选择转为创建 API 载荷 */

function normalizeOverReportMode(raw: unknown): string {
  const m = String(raw ?? '').trim().toLowerCase()
  if (m === 'fixed' || m === 'percent' || m === 'none') return m
  return 'none'
}

/**
 * 创建弹窗仅有「工单默认超报」，无按行编辑。
 * 头上配了 fixed/percent → 写入每道工序行，保证开单设置生效；
 * 头为 none → 行传 none，由后端 merge（物料→档案→路线→头）落快照，勿把档案塞成「行显式」盖掉头。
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
  const lineOrm = headerExplicit ? headerOrm : 'none'
  const lineOrv = headerExplicit ? headerOrv : 0

  if (values.operations && Array.isArray(values.operations) && values.operations.length > 0) {
    return values.operations.map((opId: number, index: number) => {
      const operationDetail = operationList.find((op) => op.id === opId)
      if (!operationDetail) {
        throw new Error(`工序ID ${opId} 不存在`)
      }
      const so = selectedOperations.find((o) => o.operation_id === opId)
      const isNode = Boolean(so?.is_node_operation)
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
        allow_jump: woAllowJump && !isNode,
        is_node_operation: isNode,
        over_report_mode: lineOrm,
        over_report_value: lineOrv,
      }
    })
  }
  if (selectedOperations.length > 0) {
    return selectedOperations.map((op, i) => {
      return {
        operation_id: op.operation_id,
        operation_code: op.operation_code,
        operation_name: op.operation_name,
        sequence: op.sequence ?? i + 1,
        reporting_type: op.reporting_type ?? 'quantity',
        allow_jump: woAllowJump && !Boolean(op.is_node_operation),
        is_node_operation: op.is_node_operation ?? false,
        over_report_mode: lineOrm,
        over_report_value: lineOrv,
        ...(Array.isArray(op.assigned_worker_ids) && (op.assigned_worker_ids as unknown[]).length
          ? { assigned_worker_ids: op.assigned_worker_ids }
          : {}),
        ...(op.assigned_worker_id != null ? { assigned_worker_id: op.assigned_worker_id } : {}),
        ...(op.assigned_team_id != null ? { assigned_team_id: op.assigned_team_id } : {}),
        ...(op.assigned_equipment_id != null
          ? { assigned_equipment_id: op.assigned_equipment_id }
          : {}),
        ...(op.workshop_id != null ? { workshop_id: op.workshop_id } : {}),
      }
    })
  }
  return undefined
}
