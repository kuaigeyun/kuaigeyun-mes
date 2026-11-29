export const SUPPLIER_EVAL_LIST_PATH =
  '/apps/kuaizhizao/quality-management/supplier-evaluations';

export type SupplierEvalFormKind = 'plan' | 'eval' | 'env' | 'template';

export const SUPPLIER_EVAL_TAB_BY_KIND: Record<SupplierEvalFormKind, string> = {
  plan: 'plan',
  eval: 'eval',
  env: 'env',
  template: 'template',
};

const SEGMENT_BY_KIND: Record<SupplierEvalFormKind, string> = {
  plan: 'evaluation-plans',
  eval: 'evaluations',
  env: 'env-documents',
  template: 'templates',
};

export const supplierEvalPlanCreatePath = () =>
  `${SUPPLIER_EVAL_LIST_PATH}/${SEGMENT_BY_KIND.plan}/new`;

export const supplierEvalPlanEditPath = (id: number) =>
  `${SUPPLIER_EVAL_LIST_PATH}/${SEGMENT_BY_KIND.plan}/${Number(id)}/edit`;

export const supplierEvalRecordCreatePath = () =>
  `${SUPPLIER_EVAL_LIST_PATH}/${SEGMENT_BY_KIND.eval}/new`;

export const supplierEvalRecordEditPath = (id: number) =>
  `${SUPPLIER_EVAL_LIST_PATH}/${SEGMENT_BY_KIND.eval}/${Number(id)}/edit`;

export const supplierEvalEnvCreatePath = () =>
  `${SUPPLIER_EVAL_LIST_PATH}/${SEGMENT_BY_KIND.env}/new`;

export const supplierEvalEnvEditPath = (id: number) =>
  `${SUPPLIER_EVAL_LIST_PATH}/${SEGMENT_BY_KIND.env}/${Number(id)}/edit`;

export const supplierEvalTemplateCreatePath = () =>
  `${SUPPLIER_EVAL_LIST_PATH}/${SEGMENT_BY_KIND.template}/new`;

export const supplierEvalTemplateEditPath = (id: number) =>
  `${SUPPLIER_EVAL_LIST_PATH}/${SEGMENT_BY_KIND.template}/${Number(id)}/edit`;

export type SupplierEvalFormRoute = {
  isFormPage: boolean;
  formKind: SupplierEvalFormKind | null;
  isCreatePage: boolean;
  isEditPage: boolean;
  editRouteId: number | null;
};

export function parseSupplierEvalFormRoute(pathname: string): SupplierEvalFormRoute {
  const base = SUPPLIER_EVAL_LIST_PATH;
  for (const kind of ['plan', 'eval', 'env', 'template'] as SupplierEvalFormKind[]) {
    const seg = SEGMENT_BY_KIND[kind];
    if (pathname === `${base}/${seg}/new`) {
      return {
        isFormPage: true,
        formKind: kind,
        isCreatePage: true,
        isEditPage: false,
        editRouteId: null,
      };
    }
    const editMatch = pathname.match(
      new RegExp(`^${base.replace(/\//g, '\\/')}\\/${seg}\\/(\\d+)\\/edit$`),
    );
    if (editMatch) {
      const editRouteId = Number(editMatch[1]);
      if (Number.isFinite(editRouteId) && editRouteId > 0) {
        return {
          isFormPage: true,
          formKind: kind,
          isCreatePage: false,
          isEditPage: true,
          editRouteId,
        };
      }
    }
  }
  return {
    isFormPage: false,
    formKind: null,
    isCreatePage: false,
    isEditPage: false,
    editRouteId: null,
  };
}

export function supplierEvalListPathWithTab(kind: SupplierEvalFormKind): string {
  const tab = SUPPLIER_EVAL_TAB_BY_KIND[kind];
  return `${SUPPLIER_EVAL_LIST_PATH}?tab=${tab}`;
}