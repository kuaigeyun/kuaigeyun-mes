/**
 * 甘特图排产组件
 *
 * 基于自建、可控的 RiverGantt 引擎。
 * 工位视图：splitTasks + segments[]，由 RiverGantt 原生渲染同一行分段（可按段拖拽/拉伸/改派）。
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Empty, Spin, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { RiverGantt } from '../../../../components/river-gantt';
import type {
  RiverGanttApi,
  RiverGanttColumn,
  RiverGanttScale,
  RiverGanttTask,
} from '../../../../components/river-gantt';
import '../gantt-scrollbar.less';
import type { WorkOrderForGantt, WorkstationResource } from './types';
import { workOrdersToGanttTasks } from './utils';
import type { ViewMode, GanttTaskLevel, GanttTask } from './types';
import {
  findOverlappingTaskIds,
  isOutsourceGanttOperation,
  isStationResourceTaskId,
  stationResourceId,
} from './stationResourceUtils';
import {
  isEquipmentResourceTaskId,
  parseEquipmentIdFromResourceRow,
  type EquipmentResource,
} from './equipmentResourceUtils';
import {
  isWorkerResourceTaskId,
  parseWorkerIdFromResourceRow,
  resolveWorkerIdsForOperation,
  type WorkerResource,
} from './workerResourceUtils';
import {
  buildWorkOrderOperationLinks,
  getWorkOrderOperationTaskIds,
  isOperationTaskId,
  resolveWorkOrderIdFromTask,
  resolveResourceRowIdForOperation,
} from './workOrderOperationLinks';
import dayjs from 'dayjs';
import { stationUnavailableApi, workCalendarApi } from '../../services/performance';
import type { StationUnavailableWindow } from '../../types/performance';
import { buildNonWorkTimeBands } from '../../utils/workCalendarBands';
import type { EffectiveWorkCalendar } from '../../types/performance';
import { ensureGanttIconsCssLoaded } from '../../../../utils/loadGanttIconsCss';
import { GanttTaskLabel } from './GanttTaskLabel';
import { scrollGanttToToday } from './scrollGanttToToday';
import { toApiDateTimeString } from '../../../../utils/formDate';

const GANTT_ROW_HEIGHT = 36;
const RESOURCE_LEVELS: GanttTaskLevel[] = ['station', 'equipment', 'worker'];

function isSplitResourceLevel(taskLevel: GanttTaskLevel): boolean {
  return taskLevel === 'station' || taskLevel === 'equipment' || taskLevel === 'worker';
}

function isResourceRowTaskId(id: number | string): boolean {
  return (
    isStationResourceTaskId(id) || isEquipmentResourceTaskId(id) || isWorkerResourceTaskId(id)
  );
}

function parseStationIdFromResourceRow(id: number | string): number | null {
  const text = String(id);
  const m = text.match(/^st-(\d+)$/i);
  if (!m) return null;
  return Number(m[1]);
}

function isResourceMergedTask(row: Pick<GanttTask, 'id' | 'segments'>): boolean {
  return isResourceRowTaskId(row.id) && Array.isArray(row.segments) && row.segments.length > 0;
}

function isStationMergedTask(row: Pick<GanttTask, 'id' | 'segments'>): boolean {
  return isResourceMergedTask(row);
}

function operationTaskIdFromSegment(segment: { operation_id?: number }, index: number): string {
  if (segment.operation_id != null) return `op-${segment.operation_id}`;
  return `seg-${index}`;
}

function expandStationTimelineTasks(task: GanttTask): GanttTask[] {
  if (task.segments?.length) {
    return task.segments.map((seg, index) => ({
      ...task,
      id: operationTaskIdFromSegment(seg, index),
      start: seg.start,
      end: seg.end,
      work_order_id: seg.work_order_id,
    }));
  }
  if (isOperationTaskId(task.id)) return [task];
  return [];
}

function resolveStationConflictGroupKey(
  task: GanttTask,
  taskLevel: GanttTaskLevel,
  unassignedStationLabel: string,
): string {
  if (taskLevel === 'operation') {
    return (task.assigned_station_name || unassignedStationLabel).trim();
  }
  if (taskLevel === 'station') {
    if (isStationResourceTaskId(task.id)) return String(task.id);
    if (task.assigned_station_id != null) return stationResourceId(task.assigned_station_id);
    return (task.assigned_station_name || '').trim();
  }
  if (taskLevel === 'equipment') {
    if (isEquipmentResourceTaskId(task.id)) return String(task.id);
    return String(task.parent ?? '');
  }
  if (taskLevel === 'worker') {
    if (isWorkerResourceTaskId(task.id)) return String(task.id);
    return String(task.parent ?? '');
  }
  return task.parent == null ? '' : String(task.parent);
}

function isStationTimelineBar(
  row: Pick<GanttTask, 'id' | 'type' | 'css' | 'segments' | 'unscheduled'>
): boolean {
  if (row.type === 'summary') return true;
  if (isResourceRowTaskId(row.id)) {
    return !isResourceMergedTask(row) && Boolean(row.unscheduled);
  }
  return (
    String(row.css || '').includes('gantt-station-resource') ||
    String(row.css || '').includes('gantt-equipment-resource') ||
    String(row.css || '').includes('gantt-worker-resource')
  );
}

function renderStationResourceRowLabel(
  row: Pick<
    GanttTask,
    | 'gantt_primary_label'
    | 'gantt_work_order_code'
    | 'gantt_station_label'
    | 'gantt_station_badge_count'
    | 'gantt_station_badge_tone'
  >
) {
  return (
    <GanttTaskLabel
      productName={row.gantt_station_label ?? row.gantt_primary_label}
      badgeCount={row.gantt_station_badge_count}
      badgeTone={row.gantt_station_badge_tone}
      badgeTitle={row.gantt_work_order_code}
      primaryClassName="gantt-station-resource-label"
    />
  );
}

function renderGanttGridLabel(
  row: Pick<
    GanttTask,
    | 'gantt_primary_label'
    | 'gantt_work_order_code'
    | 'gantt_station_label'
    | 'gantt_station_badge_count'
    | 'gantt_station_badge_tone'
    | 'type'
    | 'css'
    | 'id'
    | 'parent'
  >,
  taskLevel: GanttTaskLevel
) {
  if (taskLevel === 'station') {
    if (isOperationTaskId(row.id) && row.gantt_station_label) {
      return renderStationResourceRowLabel(row);
    }
    if (isStationResourceTaskId(row.id) || row.gantt_station_label) {
      return renderStationResourceRowLabel(row);
    }
    return null;
  }
  if (taskLevel === 'equipment' || taskLevel === 'worker') {
    if (isResourceRowTaskId(row.id) || row.gantt_station_label) {
      return renderStationResourceRowLabel(row);
    }
    return null;
  }
  if (isStationTimelineBar(row)) {
    return renderStationResourceRowLabel(row);
  }
  return (
    <GanttTaskLabel
      productName={row.gantt_primary_label}
      workOrderCode={row.gantt_work_order_code}
    />
  );
}

function renderGanttTimelineLabel(
  row: Pick<
    GanttTask,
    | 'gantt_primary_label'
    | 'gantt_work_order_code'
    | 'gantt_station_label'
    | 'gantt_station_badge_count'
    | 'gantt_station_badge_tone'
    | 'type'
    | 'css'
    | 'id'
    | 'assigned_station_name'
    | 'assigned_equipment_name'
    | 'assigned_mold_name'
  >,
  taskLevel: GanttTaskLevel
) {
  if (taskLevel === 'station') {
    if (!isOperationTaskId(row.id)) return null;
    const tooltip = [row.gantt_primary_label, row.gantt_work_order_code, row.assigned_station_name, row.assigned_equipment_name]
      .filter(Boolean)
      .join(' - ');
    return (
      <GanttTaskLabel
        productName={row.gantt_primary_label}
        workOrderCode={row.gantt_work_order_code}
        title={tooltip}
      />
    );
  }
  if (taskLevel === 'equipment' || taskLevel === 'worker') {
    if (!isOperationTaskId(row.id)) return null;
    const tooltip = [row.gantt_primary_label, row.gantt_work_order_code, row.assigned_equipment_name]
      .filter(Boolean)
      .join(' - ');
    return (
      <GanttTaskLabel
        productName={row.gantt_primary_label}
        workOrderCode={row.gantt_work_order_code}
        title={tooltip}
      />
    );
  }
  if (isStationTimelineBar(row)) {
    return renderStationResourceRowLabel(row);
  }
  const tooltip = [row.gantt_primary_label, row.gantt_work_order_code, row.assigned_equipment_name, row.assigned_mold_name]
    .filter(Boolean)
    .join(' - ');
  return (
    <GanttTaskLabel
      productName={row.gantt_primary_label}
      workOrderCode={row.gantt_work_order_code}
      title={tooltip}
    />
  );
}

const GANTT_I18N = 'app.kuaizhizao.scheduling.gantt';

function buildSchedulingGanttScales(t: TFunction, viewMode: ViewMode): RiverGanttScale[] {
  const monthYear = t(`${GANTT_I18N}.scale.monthYear`);
  const week = t(`${GANTT_I18N}.scale.week`);
  const year = t(`${GANTT_I18N}.scale.year`);
  const monthShort = t(`${GANTT_I18N}.scale.monthShort`);
  if (viewMode === 'day') {
    // 最小刻度为小时，列宽明显大于周视图（周视图最小刻度为日）
    return [
      { unit: 'day', step: 1, format: '%m-%d' },
      { unit: 'hour', step: 2, format: '%H' },
    ];
  }
  if (viewMode === 'month') {
    return [
      { unit: 'year', step: 1, format: year },
      { unit: 'month', step: 1, format: monthShort },
      { unit: 'week', step: 1, format: '%W' },
    ];
  }
  return [
    { unit: 'month', step: 1, format: monthYear },
    { unit: 'week', step: 1, format: week },
    { unit: 'day', step: 1, format: '%d' },
  ];
}

function resolveGanttColumnHeader(
  t: TFunction,
  taskLevel: GanttTaskLevel,
  resourceMode: 'workstation' | 'production_line' = 'workstation',
): string {
  if (taskLevel === 'station') {
    return resourceMode === 'production_line'
      ? t(`${GANTT_I18N}.col.productionLine`)
      : t(`${GANTT_I18N}.col.station`);
  }
  if (taskLevel === 'equipment') return t(`${GANTT_I18N}.col.equipment`);
  if (taskLevel === 'worker') return t(`${GANTT_I18N}.col.worker`);
  if (taskLevel === 'operation') return t(`${GANTT_I18N}.col.operation`);
  return t(`${GANTT_I18N}.col.workOrder`);
}

function resolveGanttEmptyCopy(
  t: TFunction,
  taskLevel: GanttTaskLevel,
  resourceMode: 'workstation' | 'production_line' = 'workstation',
): { title: string; description: string } {
  const titleKey =
    taskLevel === 'station' && resourceMode === 'production_line'
      ? `${GANTT_I18N}.empty.title.production_line`
      : `${GANTT_I18N}.empty.title.${taskLevel}`;
  const title = t(titleKey);
  const description =
    taskLevel === 'operation'
      ? t(`${GANTT_I18N}.empty.hint.operation`)
      : taskLevel === 'work_order'
        ? t(`${GANTT_I18N}.empty.hint.work_order`)
        : resourceMode === 'production_line' && taskLevel === 'station'
          ? t(`${GANTT_I18N}.empty.hint.productionLine`)
          : t(`${GANTT_I18N}.empty.hint.resource`);
  return { title, description };
}

function parseTaskId(rawId: number | string): { kind: 'operation' | 'work_order'; id: number } | null {
  if (typeof rawId === 'number') {
    return Number.isInteger(rawId) && rawId > 0 ? { kind: 'work_order', id: rawId } : null;
  }
  const text = String(rawId).trim();
  const opMatch = text.match(/^op-(\d+)$/i);
  if (opMatch) {
    const id = Number(opMatch[1]);
    return Number.isInteger(id) && id > 0 ? { kind: 'operation', id } : null;
  }
  const woMatch = text.match(/^wo-(\d+)$/i);
  if (woMatch) {
    const id = Number(woMatch[1]);
    return Number.isInteger(id) && id > 0 ? { kind: 'work_order', id } : null;
  }
  const woId = Number(text);
  if (Number.isInteger(woId) && woId > 0) {
    return { kind: 'work_order', id: woId };
  }
  return null;
}

export interface GanttDateUpdate {
  work_order_id: number;
  planned_start_date: string;
  planned_end_date: string;
}

export interface GanttOperationDateUpdate {
  operation_id: number;
  planned_start_date: string;
  planned_end_date: string;
}

export interface GanttOperationStationUpdate {
  operation_id: number;
  assigned_station_id: number;
}

export interface GanttOperationAssignmentUpdate {
  operation_id: number;
  assigned_equipment_id?: number | null;
  assigned_worker_ids?: number[] | null;
}

export interface GanttSchedulingChartProps {
  workOrders: WorkOrderForGantt[];
  workstations?: WorkstationResource[];
  equipments?: EquipmentResource[];
  workers?: WorkerResource[];
  loading?: boolean;
  viewMode?: ViewMode;
  taskLevel?: GanttTaskLevel;
  /** 按产线时左侧列/空态文案用「产线」而非「工位」 */
  resourceMode?: 'workstation' | 'production_line';
  equipmentTypeFilter?: string | 'all';
  workerRoleFilter?: string | 'all';
  freezeHorizonDays?: number;
  focusTaskId?: string | null;
  scrollToTodayToken?: number;
  onFocusTaskConsumed?: () => void;
  bottleneckWorkCenterIds?: number[];
  onViewModeChange?: (mode: ViewMode) => void;
  onBatchUpdate?: (updates: GanttDateUpdate[]) => void | Promise<void>;
  onBatchUpdateOperations?: (updates: GanttOperationDateUpdate[]) => void | Promise<void>;
  onBatchUpdateOperationStations?: (updates: GanttOperationStationUpdate[]) => void | Promise<void>;
  onBatchUpdateOperationAssignments?: (
    updates: GanttOperationAssignmentUpdate[]
  ) => void | Promise<void>;
  onWorkOrderSelect?: (workOrderId: number | null) => void;
  onOperationSelect?: (operationId: number, workOrderId: number | null) => void;
  /** 双击工序节点：打开整单设置 */
  onOperationDoubleClick?: (operationId: number, workOrderId: number | null) => void;
  onRefresh?: () => void;
  nonDraggableTaskIds?: Array<number | string>;
  onBlockedDragAttempt?: (taskId: number | string) => void;
  canUpdate?: boolean;
}

const GanttSchedulingChart: React.FC<GanttSchedulingChartProps> = ({
  workOrders,
  workstations = [],
  equipments = [],
  workers = [],
  loading = false,
  viewMode = 'week',
  taskLevel = 'station',
  resourceMode = 'workstation',
  equipmentTypeFilter = 'all',
  workerRoleFilter = 'all',
  freezeHorizonDays = 0,
  focusTaskId = null,
  scrollToTodayToken = 0,
  onFocusTaskConsumed,
  bottleneckWorkCenterIds = [],
  onBatchUpdate,
  onBatchUpdateOperations,
  onBatchUpdateOperationStations,
  onBatchUpdateOperationAssignments,
  onWorkOrderSelect,
  onOperationSelect,
  onOperationDoubleClick,
  onRefresh,
  nonDraggableTaskIds = [],
  onBlockedDragAttempt,
  canUpdate = true,
}) => {
  const { t } = useTranslation();
  const unassignedStationLabel = t(`${GANTT_I18N}.unassignedStation`);

  useEffect(() => {
    ensureGanttIconsCssLoaded();
  }, []);

  const pendingUpdatesRef = useRef<Map<number | string, { start: Date; end: Date }>>(new Map());
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const ganttApiRef = useRef<RiverGanttApi | null>(null);
  const tasksRef = useRef<GanttTask[]>([]);
  const safeWorkOrdersRef = useRef<WorkOrderForGantt[]>([]);
  const appliedFocusTaskRef = useRef<string | null>(null);
  const lockedTaskIds = useMemo(() => new Set(nonDraggableTaskIds.map((id) => String(id))), [nonDraggableTaskIds]);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<number | null>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Array<number | string>>([]);
  /** 当前点击的工序节点（同工单其余节点仅流程高亮） */
  const [primarySelectedTaskId, setPrimarySelectedTaskId] = useState<string | null>(null);
  const [dragConflictIds, setDragConflictIds] = useState<Set<string>>(new Set());

  const safeWorkOrders = workOrders ?? [];
  const bottleneckSet = useMemo(() => new Set(bottleneckWorkCenterIds), [bottleneckWorkCenterIds]);

  const tasks = useMemo(() => {
    const base = workOrdersToGanttTasks(
      safeWorkOrders,
      taskLevel,
      workstations ?? [],
      equipments ?? [],
      workers ?? [],
      {
        equipmentType: equipmentTypeFilter,
        workerRole: workerRoleFilter,
        resourceMode,
      }
    );
    if (bottleneckSet.size === 0) return base;
    return base.map((t) => {
      const wcId = safeWorkOrders.find((w) => w.id === t.work_order_id)?.work_center_id;
      if (wcId == null || !bottleneckSet.has(Number(wcId))) return t;
      const tag = 'gantt-bottleneck-wo';
      return {
        ...t,
        css: [t.css, tag].filter(Boolean).join(' '),
        class: [t.class, tag].filter(Boolean).join(' '),
      };
    });
  }, [
    safeWorkOrders,
    taskLevel,
    workstations,
    equipments,
    workers,
    equipmentTypeFilter,
    workerRoleFilter,
    resourceMode,
    bottleneckSet,
  ]);

  tasksRef.current = tasks;
  safeWorkOrdersRef.current = safeWorkOrders;

  const computeDragConflicts = useCallback(
    (pending: Map<number | string, { start: Date; end: Date }>) => {
      if (!RESOURCE_LEVELS.includes(taskLevel)) {
        setDragConflictIds(new Set());
        return;
      }
      const byGroup = new Map<string, GanttTask[]>();
      for (const t of tasks) {
        const expanded = expandStationTimelineTasks(t);
        for (const slice of expanded) {
          const key = resolveStationConflictGroupKey(t, taskLevel, unassignedStationLabel);
          if (!key) continue;
          if (!byGroup.has(key)) byGroup.set(key, []);
          const patch = pending.get(slice.id) ?? pending.get(t.id);
          byGroup.get(key)!.push(patch ? { ...slice, start: patch.start, end: patch.end } : slice);
        }
      }
      const conflictIds = new Set<string>();
      for (const siblings of byGroup.values()) {
        findOverlappingTaskIds(siblings).forEach((id) => conflictIds.add(id));
      }
      setDragConflictIds(conflictIds);
    },
    [taskLevel, tasks, unassignedStationLabel],
  );

  const displayTasks = useMemo(() => {
    return tasks.map((t) => {
      let next = t;
      const decorateSlice = (sliceId: string, css: string, className: string) => {
        if (t.segments?.length) {
          next = {
            ...next,
            segments: t.segments.map((seg, index) => {
              const segId = operationTaskIdFromSegment(seg, index);
              if (segId !== sliceId) return seg;
              return {
                ...seg,
                css: [seg.css, css].filter(Boolean).join(' '),
                class: [seg.class, className].filter(Boolean).join(' '),
              };
            }),
          };
          return;
        }
        next = {
          ...next,
          css: [next.css, css].filter(Boolean).join(' '),
          class: [next.class, className].filter(Boolean).join(' '),
        };
      };

      if (selectedWorkOrderId != null) {
        if (t.segments?.length) {
          const hasSelected = t.segments.some((seg) => seg.work_order_id === selectedWorkOrderId);
          if (hasSelected) {
            next = {
              ...next,
              segments: t.segments.map((seg, index) => {
                if (seg.work_order_id !== selectedWorkOrderId) return seg;
                const segId = operationTaskIdFromSegment(seg, index);
                const isPrimary = primarySelectedTaskId != null && segId === primarySelectedTaskId;
                const extra = isPrimary
                  ? 'gantt-wo-flow-selected gantt-wo-flow-primary'
                  : 'gantt-wo-flow-selected';
                return {
                  ...seg,
                  css: [seg.css, extra].filter(Boolean).join(' '),
                  class: [seg.class, extra].filter(Boolean).join(' '),
                };
              }),
            };
          }
        } else if (t.work_order_id === selectedWorkOrderId && isOperationTaskId(t.id)) {
          const tid = String(t.id);
          const isPrimary = primarySelectedTaskId != null && tid === primarySelectedTaskId;
          const extra = isPrimary
            ? 'gantt-wo-flow-selected gantt-wo-flow-primary'
            : 'gantt-wo-flow-selected';
          decorateSlice(tid, extra, extra);
        }
      }

      // 必须基于 next.segments，避免覆盖上面的流程/主节点高亮 class
      if (next.segments?.length) {
        next = {
          ...next,
          segments: next.segments.map((seg, index) => {
            const segId = operationTaskIdFromSegment(seg, index);
            if (!dragConflictIds.has(segId)) return seg;
            return {
              ...seg,
              css: [seg.css, 'gantt-drag-conflict', 'gantt-task-red'].filter(Boolean).join(' '),
              class: [seg.class, 'gantt-drag-conflict', 'gantt-task-red'].filter(Boolean).join(' '),
            };
          }),
        };
      } else if (dragConflictIds.has(String(next.id))) {
        decorateSlice(String(next.id), 'gantt-drag-conflict gantt-task-red', 'gantt-drag-conflict gantt-task-red');
      }
      return next;
    });
  }, [tasks, selectedWorkOrderId, primarySelectedTaskId, dragConflictIds]);

  const processFlowLinks = useMemo(() => {
    if (!RESOURCE_LEVELS.includes(taskLevel) || selectedWorkOrderId == null) return [];
    return buildWorkOrderOperationLinks(selectedWorkOrderId, safeWorkOrders);
  }, [taskLevel, selectedWorkOrderId, safeWorkOrders]);

  useEffect(() => {
    if (selectedWorkOrderId == null) return;
    if (!safeWorkOrders.some((w) => w.id === selectedWorkOrderId)) {
      setSelectedWorkOrderId(null);
      setSelectedTaskIds([]);
      setPrimarySelectedTaskId(null);
      onWorkOrderSelect?.(null);
    }
  }, [safeWorkOrders, selectedWorkOrderId, onWorkOrderSelect]);

  useEffect(() => {
    if (!isSplitResourceLevel(taskLevel)) return;
    if (!focusTaskId) {
      appliedFocusTaskRef.current = null;
      return;
    }
    if (!ganttApiRef.current) return;
    if (appliedFocusTaskRef.current === focusTaskId) return;

    const api = ganttApiRef.current;
    const targetFocusId = focusTaskId;
    appliedFocusTaskRef.current = targetFocusId;

    requestAnimationFrame(() => {
      if (!ganttApiRef.current) return;
      const parsed = parseTaskId(targetFocusId);
      let ganttSelectId: number | string = targetFocusId;
      if (parsed?.kind === 'operation') {
        const resourceRowId = resolveResourceRowIdForOperation(parsed.id, tasksRef.current);
        if (resourceRowId) ganttSelectId = resourceRowId;
      }
      api.exec('select-task', { id: ganttSelectId, show: true });
      const woId = resolveWorkOrderIdFromTask(
        targetFocusId,
        tasksRef.current,
        safeWorkOrdersRef.current
      );
      if (woId != null) {
        setSelectedWorkOrderId(woId);
        setSelectedTaskIds(getWorkOrderOperationTaskIds(woId, safeWorkOrdersRef.current));
        setPrimarySelectedTaskId(isOperationTaskId(targetFocusId) ? String(targetFocusId) : null);
        onWorkOrderSelect?.(woId);
      }
      onFocusTaskConsumed?.();
    });
  }, [focusTaskId, onFocusTaskConsumed, onWorkOrderSelect, taskLevel]);

  const scales = useMemo(() => buildSchedulingGanttScales(t, viewMode), [t, viewMode]);
  /** 日视图按小时放大；周视图保持日格，略宽于默认便于拖拽 */
  const cellWidth = viewMode === 'day' ? 36 : viewMode === 'week' ? 48 : undefined;

  // 切日/周/月或点「回到今天」：将今日线滚入视口（工位视图同样生效）
  useLayoutEffect(() => {
    if (!ganttApiRef.current) return;
    scrollGanttToToday(ganttApiRef.current, wrapperRef.current);
  }, [viewMode, cellWidth, scrollToTodayToken]);

  const ganttColumns = useMemo(() => {
    const taskHeader = resolveGanttColumnHeader(t, taskLevel, resourceMode);
    const cols: RiverGanttColumn[] = [
      {
        id: 'text',
        header: taskHeader,
        width: 168,
        align: 'left',
        cell: ({ row }: { row: RiverGanttTask }) =>
          renderGanttGridLabel(row as unknown as GanttTask, taskLevel),
      },
    ];
    return cols;
  }, [t, taskLevel, resourceMode]);

  const schedulingTaskTemplate = useMemo(
    () =>
      isSplitResourceLevel(taskLevel)
        ? undefined
        : function SchedulingTaskTemplate({ data }: { data: RiverGanttTask }) {
            return renderGanttTimelineLabel(data as unknown as GanttTask, taskLevel);
          },
    [taskLevel]
  );

  const { start, end } = useMemo(() => {
    if (tasks.length === 0) {
      const t = dayjs();
      return {
        start: t.subtract(7, 'day').toDate(),
        end: t.add(30, 'day').toDate(),
      };
    }
    const dates = tasks.flatMap((t) => [t.start.getTime(), t.end.getTime()]);
    const min = Math.min(...dates);
    const max = Math.max(...dates);
    return {
      start: new Date(min - 7 * 24 * 60 * 60 * 1000),
      end: new Date(max + 14 * 24 * 60 * 60 * 1000),
    };
  }, [tasks]);

  const freezeUntil = useMemo(
    () => (freezeHorizonDays > 0 ? dayjs().add(freezeHorizonDays, 'day').endOf('day').toDate() : null),
    [freezeHorizonDays]
  );
  const showTodayMarker = true;

  const [effectiveCalendar, setEffectiveCalendar] = useState<EffectiveWorkCalendar | null>(null);
  useEffect(() => {
    let cancelled = false;
    const dateFrom = dayjs(start).format('YYYY-MM-DD');
    const dateTo = dayjs(end).format('YYYY-MM-DD');
    workCalendarApi
      .getEffective({ dateFrom, dateTo })
      .then((data) => {
        if (!cancelled) setEffectiveCalendar(data);
      })
      .catch(() => {
        if (!cancelled) setEffectiveCalendar(null);
      });
    return () => {
      cancelled = true;
    };
  }, [start, end]);

  const timeBands = useMemo(() => {
    if (!effectiveCalendar) return [];
    const density = viewMode === 'month' ? 'month' : viewMode === 'day' ? 'day' : 'week';
    return buildNonWorkTimeBands(start, end, effectiveCalendar, density);
  }, [effectiveCalendar, start, end, viewMode]);

  const [stationDowntimes, setStationDowntimes] = useState<StationUnavailableWindow[]>([]);
  useEffect(() => {
    let cancelled = false;
    const dateFrom = dayjs(start).format('YYYY-MM-DD');
    const dateTo = dayjs(end).format('YYYY-MM-DD');
    stationUnavailableApi
      .list({ dateFrom, dateTo, limit: 500 })
      .then((res: any) => {
        const items = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
        if (!cancelled) setStationDowntimes(items as StationUnavailableWindow[]);
      })
      .catch(() => {
        if (!cancelled) setStationDowntimes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [start, end]);

  const resourceTimeBands = useMemo(
    () =>
      stationDowntimes
        .filter((w) => w.isActive !== false)
        .map((w) => ({
          resourceId: stationResourceId(w.stationId),
          start: new Date(w.startAt),
          end: new Date(w.endAt),
          className: 'gantt-station-downtime-band',
          title: w.reason || undefined,
        })),
    [stationDowntimes]
  );

  const selectWorkOrderGroup = useCallback(
    (woId: number | null, toggle?: boolean, primaryTaskId?: string | null) => {
      if (woId == null) {
        setSelectedWorkOrderId(null);
        setSelectedTaskIds([]);
        setPrimarySelectedTaskId(null);
        onWorkOrderSelect?.(null);
        return;
      }
      // 同工单再次点击另一节点：保持流程高亮，只切换当前节点
      if (selectedWorkOrderId === woId && toggle && primaryTaskId) {
        if (primarySelectedTaskId === primaryTaskId) {
          setSelectedWorkOrderId(null);
          setSelectedTaskIds([]);
          setPrimarySelectedTaskId(null);
          onWorkOrderSelect?.(null);
          return;
        }
        setPrimarySelectedTaskId(primaryTaskId);
        return;
      }
      if (selectedWorkOrderId === woId && toggle && !primaryTaskId) {
        setSelectedWorkOrderId(null);
        setSelectedTaskIds([]);
        setPrimarySelectedTaskId(null);
        onWorkOrderSelect?.(null);
        return;
      }
      setSelectedWorkOrderId(woId);
      const ids = getWorkOrderOperationTaskIds(woId, safeWorkOrders);
      setSelectedTaskIds(ids);
      setPrimarySelectedTaskId(primaryTaskId ?? (ids[0] != null ? String(ids[0]) : null));
      onWorkOrderSelect?.(woId);
    },
    [onWorkOrderSelect, primarySelectedTaskId, safeWorkOrders, selectedWorkOrderId]
  );

  const handleSelectTask = useCallback(
    (ev: { id: number | string; toggle?: boolean }) => {
      if (!RESOURCE_LEVELS.includes(taskLevel)) return;
      if (isOperationTaskId(ev.id)) {
        const woId = resolveWorkOrderIdFromTask(ev.id, tasks, safeWorkOrders);
        const opMatch = String(ev.id).match(/^op-(\d+)$/i);
        const opId = opMatch ? Number(opMatch[1]) : null;
        if (opId && onOperationSelect) {
          onOperationSelect(opId, woId);
        }
        selectWorkOrderGroup(woId, ev.toggle, String(ev.id));
        return;
      }
      const woParsed = parseTaskId(ev.id);
      if (woParsed?.kind === 'work_order') {
        selectWorkOrderGroup(woParsed.id, ev.toggle, `wo-${woParsed.id}`);
        return;
      }
      if (isResourceRowTaskId(ev.id)) {
        const resourceTask = tasks.find((t) => String(t.id) === String(ev.id));
        if (resourceTask?.segments?.length === 1 && resourceTask.segments[0].work_order_id != null) {
          const seg = resourceTask.segments[0];
          const opId = seg.operation_id;
          selectWorkOrderGroup(
            seg.work_order_id,
            ev.toggle,
            opId != null ? `op-${opId}` : `wo-${seg.work_order_id}`
          );
          return;
        }
        if (resourceTask?.segments && resourceTask.segments.length > 1) {
          return;
        }
      }
      selectWorkOrderGroup(null);
    },
    [taskLevel, tasks, safeWorkOrders, selectWorkOrderGroup, onOperationSelect]
  );

  const handleDoubleClickTask = useCallback(
    (ev: { id: number | string; segmentIndex?: number }) => {
      if (!RESOURCE_LEVELS.includes(taskLevel) || !onOperationDoubleClick) return;
      let opId: number | null = null;
      let woId: number | null = null;
      if (isOperationTaskId(ev.id)) {
        const opMatch = String(ev.id).match(/^op-(\d+)$/i);
        opId = opMatch ? Number(opMatch[1]) : null;
        woId = resolveWorkOrderIdFromTask(ev.id, tasks, safeWorkOrders);
      } else if (isResourceRowTaskId(ev.id) && ev.segmentIndex != null) {
        const resourceTask = tasks.find((t) => String(t.id) === String(ev.id));
        const seg = resourceTask?.segments?.[ev.segmentIndex];
        opId = seg?.operation_id != null ? Number(seg.operation_id) : null;
        if (opId == null && seg?.operation_ids?.length) {
          opId = Number(seg.operation_ids[0]);
        }
        woId = seg?.work_order_id != null ? Number(seg.work_order_id) : null;
      } else {
        const woParsed = parseTaskId(ev.id);
        if (woParsed?.kind === 'work_order') {
          woId = woParsed.id;
          const wo = safeWorkOrders.find((item) => item.id === woId);
          opId = Number(wo?.operations?.find((op) => op.id != null)?.id) || null;
        }
      }
      if (opId == null || opId <= 0) return;
      if (woId != null) {
        selectWorkOrderGroup(woId, false, `op-${opId}`);
      }
      onOperationDoubleClick(opId, woId);
    },
    [taskLevel, onOperationDoubleClick, tasks, safeWorkOrders, selectWorkOrderGroup]
  );

  const handleGanttInit = useCallback(
    (api: RiverGanttApi) => {
      ganttApiRef.current = api;
      if (!isSplitResourceLevel(taskLevel)) return;
      api.on(
        'move-task',
        (ev: {
          id: number | string;
          target?: number | string;
          source?: number | string;
          mode: string;
          inProgress?: boolean;
        }) => {
          if (ev.inProgress || ev.mode !== 'child' || !ev.target) return;
          const parsed = parseTaskId(ev.id);
          if (!parsed) return;

          if (taskLevel === 'station' && onBatchUpdateOperationStations) {
            const stationId = parseStationIdFromResourceRow(ev.target);
            if (stationId == null) return;
            // 产线工单条：RiverGantt 竖直改派只带首道工序 id，须扩成整单相关工序
            if (resourceMode === 'production_line') {
              const factoryOpIdsFromWo = (woId: number): number[] => {
                const wo = safeWorkOrdersRef.current.find((item) => item.id === woId);
                return (wo?.operations ?? [])
                  .filter((op) => !isOutsourceGanttOperation(op))
                  .map((op) => Number(op.id))
                  .filter((id) => Number.isInteger(id) && id > 0);
              };
              let opIds: number[] = [];
              if (parsed.kind === 'work_order') {
                opIds = factoryOpIdsFromWo(parsed.id);
              } else if (parsed.kind === 'operation') {
                for (const row of tasksRef.current) {
                  const seg = row.segments?.find(
                    (s) =>
                      s.operation_id === parsed.id || s.operation_ids?.includes(parsed.id)
                  );
                  if (seg?.operation_ids?.length) {
                    opIds = seg.operation_ids.filter((id) => Number.isInteger(id) && id > 0);
                    break;
                  }
                  if (seg?.work_order_id != null) {
                    opIds = factoryOpIdsFromWo(seg.work_order_id);
                    break;
                  }
                }
                if (opIds.length === 0) opIds = [parsed.id];
              }
              if (opIds.length === 0) return;
              onBatchUpdateOperationStations(
                opIds.map((operation_id) => ({
                  operation_id,
                  assigned_station_id: stationId,
                }))
              );
              return;
            }
            if (parsed.kind !== 'operation') return;
            onBatchUpdateOperationStations([
              { operation_id: parsed.id, assigned_station_id: stationId },
            ]);
            return;
          }
          if (parsed.kind !== 'operation') return;

          if (taskLevel === 'equipment' && onBatchUpdateOperationAssignments) {
            const equipmentId = parseEquipmentIdFromResourceRow(ev.target);
            if (equipmentId == null) return;
            onBatchUpdateOperationAssignments([
              { operation_id: parsed.id, assigned_equipment_id: equipmentId },
            ]);
            return;
          }

          if (taskLevel === 'worker' && onBatchUpdateOperationAssignments) {
            const targetWorkerId = parseWorkerIdFromResourceRow(ev.target);
            if (targetWorkerId == null) return;
            const sourceWorkerId = ev.source ? parseWorkerIdFromResourceRow(ev.source) : null;
            let op: NonNullable<WorkOrderForGantt['operations']>[number] | undefined;
            for (const wo of safeWorkOrdersRef.current) {
              op = (wo.operations || []).find((item) => item.id === parsed.id);
              if (op) break;
            }
            if (!op) return;
            let nextIds = resolveWorkerIdsForOperation(op);
            if (sourceWorkerId != null) {
              nextIds = nextIds.filter((id) => id !== sourceWorkerId);
            }
            if (!nextIds.includes(targetWorkerId)) {
              nextIds = [...nextIds, targetWorkerId];
            }
            onBatchUpdateOperationAssignments([
              { operation_id: parsed.id, assigned_worker_ids: nextIds },
            ]);
          }
        }
      );
    },
    [taskLevel, resourceMode, onBatchUpdateOperationAssignments, onBatchUpdateOperationStations]
  );

  const handleUpdateTask = useCallback(
    (ev: {
      id: number | string;
      segmentIndex?: number;
      inProgress?: boolean;
      task: { start?: Date; end?: Date; duration?: number };
    }) => {
      if (ev.inProgress) return;

      const id = ev.id;
      const stationTask = tasksRef.current.find((t) => String(t.id) === String(id));
      const segmentIndex = ev.segmentIndex;
      const segmentFromRef =
        stationTask?.segments && segmentIndex != null ? stationTask.segments[segmentIndex] : undefined;
      const segmentOpId = segmentFromRef?.operation_id;
      const segmentOpIds =
        segmentFromRef?.operation_ids && segmentFromRef.operation_ids.length > 0
          ? segmentFromRef.operation_ids
          : segmentOpId != null
            ? [segmentOpId]
            : [];
      const segmentWoId = segmentFromRef?.work_order_id;

      let newStart = ev.task.start ?? segmentFromRef?.start;
      let newEnd = ev.task.end ?? segmentFromRef?.end;

      const liveTask = ganttApiRef.current?.getTask(id);
      const liveSegment =
        liveTask?.segments && segmentIndex != null ? liveTask.segments[segmentIndex] : undefined;
      if (liveSegment?.start) newStart = liveSegment.start;
      if (liveSegment?.end) newEnd = liveSegment.end;

      if (!newStart || !newEnd) return;

      if (isResourceRowTaskId(id) && segmentIndex == null) {
        onBlockedDragAttempt?.(id);
        return;
      }
      const lockedOpId =
        segmentOpIds.length > 0
          ? `op-${segmentOpIds[0]}`
          : segmentWoId != null
            ? `wo-${segmentWoId}`
            : String(id);
      if (lockedTaskIds.has(lockedOpId) || (segmentWoId != null && lockedTaskIds.has(`wo-${segmentWoId}`))) {
        onBlockedDragAttempt?.(id);
        return;
      }

      // 产线工单条：一次拖拽写回该单全部相关工序
      if (segmentOpIds.length > 1 || (resourceMode === 'production_line' && segmentOpIds.length === 1)) {
        for (const opId of segmentOpIds) {
          pendingUpdatesRef.current.set(`op-${opId}`, { start: newStart, end: newEnd });
        }
        if (segmentWoId != null) {
          pendingUpdatesRef.current.set(`wo-${segmentWoId}`, { start: newStart, end: newEnd });
        }
      } else {
        const pendingId = segmentOpId != null ? (`op-${segmentOpId}` as const) : id;
        pendingUpdatesRef.current.set(pendingId, { start: newStart, end: newEnd });
      }
      computeDragConflicts(pendingUpdatesRef.current);

      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(async () => {
        debounceRef.current = null;
        const toApply = new Map(pendingUpdatesRef.current);
        pendingUpdatesRef.current.clear();
        setDragConflictIds(new Set());
        if (toApply.size === 0) return;

        const opUpdates: GanttOperationDateUpdate[] = [];
        const woUpdates: GanttDateUpdate[] = [];
        for (const [k, { start, end }] of toApply.entries()) {
          const parsed = parseTaskId(k);
          if (!parsed) continue;
          if (parsed.kind === 'operation') {
            opUpdates.push({
              operation_id: parsed.id,
              planned_start_date: toApiDateTimeString(start),
              planned_end_date: toApiDateTimeString(end),
            });
          } else {
            woUpdates.push({
              work_order_id: parsed.id,
              planned_start_date: toApiDateTimeString(start),
              planned_end_date: toApiDateTimeString(end),
            });
          }
        }
        try {
          if (opUpdates.length > 0 && onBatchUpdateOperations) await onBatchUpdateOperations(opUpdates);
          if (woUpdates.length > 0 && onBatchUpdate) await onBatchUpdate(woUpdates);
        } catch {
          toApply.forEach((v, k) => pendingUpdatesRef.current.set(k, v));
          computeDragConflicts(pendingUpdatesRef.current);
          onRefresh?.();
        }
      }, 400);
    },
    [
      computeDragConflicts,
      lockedTaskIds,
      onBatchUpdate,
      onBatchUpdateOperations,
      onBlockedDragAttempt,
      onRefresh,
      resourceMode,
    ]
  );

  if (loading) {
    return (
      <div className="gantt-chart-wrapper gantt-chart-wrapper--visual" style={{ padding: '48px 0', textAlign: 'center' }}>
        <Spin description={t('app.kuaizhizao.scheduling.pool.loadingGantt')} />
      </div>
    );
  }

  const readonly = !canUpdate || (!onBatchUpdate && !onBatchUpdateOperations);

  if (tasks.length === 0) {
    const emptyCopy = resolveGanttEmptyCopy(t, taskLevel, resourceMode);
    return (
      <div className="gantt-chart-wrapper gantt-chart-wrapper--visual" style={{ padding: '32px 16px' }}>
        <Empty
          description={
            <span>
              <div style={{ fontWeight: 500, marginBottom: 8 }}>{emptyCopy.title}</div>
              <Typography.Text type="secondary">{emptyCopy.description}</Typography.Text>
            </span>
          }
        />
      </div>
    );
  }

  return (
    <div
      className={`gantt-chart-wrapper gantt-chart-wrapper--visual${selectedWorkOrderId != null ? ' gantt-chart-wrapper--wo-flow-active' : ''}`}
      ref={wrapperRef}
    >
      <RiverGantt
        tasks={displayTasks}
        links={processFlowLinks}
        selected={selectedTaskIds}
        primarySelectedId={primarySelectedTaskId}
        scales={scales}
        start={start}
        end={end}
        zoom
        cellWidth={cellWidth}
        splitTasks={isSplitResourceLevel(taskLevel)}
        cellHeight={GANTT_ROW_HEIGHT}
        taskTemplate={schedulingTaskTemplate}
        todayMarker={showTodayMarker}
        freezeUntil={freezeUntil}
        timeBands={timeBands}
        resourceTimeBands={resourceTimeBands}
        nonDraggableTaskIds={nonDraggableTaskIds}
        onUpdateTask={handleUpdateTask}
        onSelectTask={handleSelectTask}
        onDoubleClickTask={handleDoubleClickTask}
        onBlockedDragAttempt={onBlockedDragAttempt}
        init={handleGanttInit}
        readonly={readonly}
        columns={ganttColumns}
      />
    </div>
  );
};

export default GanttSchedulingChart;
export type { WorkOrderForGantt, GanttTask, ViewMode, GanttTaskLevel, WorkstationResource } from './types';
export type { EquipmentResource } from './equipmentResourceUtils';
export type { WorkerResource } from './workerResourceUtils';
