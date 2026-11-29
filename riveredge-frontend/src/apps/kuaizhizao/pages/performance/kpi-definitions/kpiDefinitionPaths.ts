export const KPI_DEFINITION_LIST_PATH = '/apps/kuaioa/hr/kpi-definitions';

export const kpiDefinitionCreatePath = () => `${KPI_DEFINITION_LIST_PATH}/new`;

export const kpiDefinitionEditPath = (id: number) =>
  `${KPI_DEFINITION_LIST_PATH}/${Number(id)}/edit`;