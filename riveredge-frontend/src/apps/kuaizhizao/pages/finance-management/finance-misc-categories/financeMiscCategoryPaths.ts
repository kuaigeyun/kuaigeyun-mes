import type { MiscCategoryKind } from '../../../services/finance/finance-misc-category';

export const FINANCE_MISC_CATEGORY_LIST_PATH =
  '/apps/kuaizhizao/finance-management/finance-misc-categories';

export const parseMiscCategoryKind = (raw: string | null): MiscCategoryKind | null => {
  if (raw === 'income' || raw === 'expense') return raw;
  return null;
};

export const financeMiscCategoryCreatePath = (kind: MiscCategoryKind) =>
  `${FINANCE_MISC_CATEGORY_LIST_PATH}/new?kind=${kind}`;

export const financeMiscCategoryEditPath = (kind: MiscCategoryKind, id: number) =>
  `${FINANCE_MISC_CATEGORY_LIST_PATH}/${Number(id)}/edit?kind=${kind}`;