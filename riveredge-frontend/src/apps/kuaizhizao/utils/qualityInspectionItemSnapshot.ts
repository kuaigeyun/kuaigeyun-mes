import type { TFunction } from 'i18next';
import {
  applySamplingToValueSpec,
  appendCriteriaSupplement,
  defaultValueSpec,
  formatAcceptanceCriteriaPreview,
  formatSamplingCriteriaPreview,
  getSamplingSpec,
  normalizeSamplingSpec,
  normalizeValueType,
  type InspectionPlanStepItem,
  type SamplingSpec,
} from '../types/inspectionStepSpec';

export interface QualityInspectionItemRecord {
  id: number;
  item_code?: string;
  item_name: string;
  inspection_method?: string;
  acceptance_criteria?: string;
  value_type?: string;
  value_spec?: Record<string, unknown>;
  sampling_type?: 'full' | 'sampling';
  remarks?: string;
  is_active?: boolean;
}

function newStepKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `step-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function mapQualityInspectionItemToStep(
  item: QualityInspectionItemRecord,
  t?: TFunction,
): InspectionPlanStepItem {
  const vt = normalizeValueType(item.value_type);
  const samplingType = item.sampling_type || 'full';
  const spec = applySamplingToValueSpec(
    { ...defaultValueSpec(vt, t), ...(item.value_spec || {}) },
    samplingType,
    getSamplingSpec({
      value_spec: item.value_spec,
      sampling_type: samplingType,
    } as InspectionPlanStepItem),
  );
  const typeCriteria = formatAcceptanceCriteriaPreview(vt, spec, t);
  const samplingCriteria = formatSamplingCriteriaPreview(samplingType, spec, t);
  const autoCriteria = [typeCriteria, samplingCriteria].filter(Boolean).join(' / ');
  const criteria =
    item.acceptance_criteria ||
    appendCriteriaSupplement(autoCriteria, spec) ||
    undefined;
  return {
    sequence: 0,
    step_key: newStepKey(),
    inspection_item: item.item_name,
    inspection_method: item.inspection_method,
    acceptance_criteria: criteria,
    value_type: vt,
    value_spec: spec,
    sampling_type: samplingType,
    quality_inspection_item_id: item.id,
    remarks: item.remarks,
  };
}

export function buildQualityInspectionItemPayloadFromForm(
  values: Record<string, unknown>,
  t?: TFunction,
): Record<string, unknown> {
  const vt = normalizeValueType(values.value_type as string);
  const samplingType = (values.sampling_type as 'full' | 'sampling') || 'full';
  const spec = applySamplingToValueSpec(
    { ...defaultValueSpec(vt, t), ...((values.value_spec as object) || {}) },
    samplingType,
    values.sampling_spec as SamplingSpec | undefined,
  );
  const supplementRaw = (values.criteria_supplement as string)?.trim();
  if (supplementRaw) {
    spec.criteria_supplement = supplementRaw;
  } else {
    delete spec.criteria_supplement;
  }
  const typeCriteria = formatAcceptanceCriteriaPreview(vt, spec, t);
  const samplingCriteria = formatSamplingCriteriaPreview(samplingType, spec, t);
  const autoCriteria = [typeCriteria, samplingCriteria].filter(Boolean).join(' / ');
  const acceptance_criteria = appendCriteriaSupplement(autoCriteria, spec) || undefined;
  return {
    item_code: values.item_code,
    item_name: values.item_name,
    inspection_method: values.inspection_method,
    acceptance_criteria,
    value_type: vt,
    value_spec: spec,
    sampling_type: samplingType,
    remarks: values.remarks,
    is_active: values.is_active !== false,
  };
}

export function qualityInspectionItemToFormValues(
  item: QualityInspectionItemRecord,
  t?: TFunction,
): Record<string, unknown> {
  const vt = normalizeValueType(item.value_type);
  return {
    item_code: item.item_code,
    item_name: item.item_name,
    inspection_method: item.inspection_method,
    criteria_supplement:
      typeof item.value_spec?.criteria_supplement === 'string'
        ? item.value_spec.criteria_supplement
        : undefined,
    value_type: vt,
    value_spec: { ...defaultValueSpec(vt, t), ...(item.value_spec || {}) },
    sampling_type: item.sampling_type || 'full',
    sampling_spec: getSamplingSpec({
      value_spec: item.value_spec,
      sampling_type: item.sampling_type,
    } as InspectionPlanStepItem) ?? normalizeSamplingSpec(undefined),
    remarks: item.remarks,
    is_active: item.is_active !== false,
  };
}