export const EMPLOYEE_CONFIG_LIST_PATH = '/apps/kuaioa/hr/employee-configs';

export const employeeConfigCreatePath = () => `${EMPLOYEE_CONFIG_LIST_PATH}/new`;

export const employeeConfigEditPath = (id: number) =>
  `${EMPLOYEE_CONFIG_LIST_PATH}/${Number(id)}/edit`;