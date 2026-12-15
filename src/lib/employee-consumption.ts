export const EMPLOYEE_CONSUMPTION_METHOD = 'Descontar de funcionário';

export type EmployeeConsumptionPerson = {
  key: string;
  name: string;
  label: string;
};

export type EmployeeConsumptionSelection = {
  person: string;
  entryId: string;
};

export const isEmployeeConsumptionMethod = (method: string) => method === EMPLOYEE_CONSUMPTION_METHOD;
