export function miscVoucherRouteFromListPath(listPath: string): string {
  const parts = listPath.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

export const miscVoucherCreatePath = (listPath: string) => `${listPath}/new`;

export const miscVoucherEditPath = (listPath: string, id: number) =>
  `${listPath}/${Number(id)}/edit`;

export type MiscVoucherFormSeedState = {
  miscVoucherFormSeed?: Record<string, unknown>;
};