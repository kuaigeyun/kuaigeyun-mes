import { createContext, useContext } from 'react';

export type UniTableCellField = {
  /** 列 dataIndex */
  field: string;
  /** 报表等显式 skipLinkedDocumentLink 的列不挂链接 */
  link: boolean;
};

export const UniTableCellFieldContext = createContext<UniTableCellField | null>(null);

export function useUniTableCellField(): UniTableCellField | null {
  return useContext(UniTableCellFieldContext);
}
