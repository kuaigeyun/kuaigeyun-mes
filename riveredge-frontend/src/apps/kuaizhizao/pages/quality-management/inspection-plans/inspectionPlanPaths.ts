import type { InspectionPlanStepItem } from '../../../components/InspectionPlanStepEditor';

export const INSPECTION_PLAN_LIST_PATH = '/apps/kuaizhizao/quality-management/inspection-plans';

export const inspectionPlanCreatePath = (search?: string) =>
  search ? `${INSPECTION_PLAN_LIST_PATH}/new?${search}` : `${INSPECTION_PLAN_LIST_PATH}/new`;

export const inspectionPlanEditPath = (id: number) =>
  `${INSPECTION_PLAN_LIST_PATH}/${Number(id)}/edit`;

export type InspectionPlanFormSeedState = {
  isCopyCreate?: boolean;
  inspectionPlanCopySeed?: Record<string, unknown>;
  inspectionPlanCopySteps?: InspectionPlanStepItem[];
};