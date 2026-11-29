/** 轻财务取单候选列表查询（与 UniPullQuery date_from/date_to 对齐） */
export type FinancePullCandidateListParams = {
  skip?: number;
  limit?: number;
  keyword?: string;
  date_from?: string;
  date_to?: string;
  supplier_id?: number;
  customer_id?: number;
  /** 入库行取单：true 时仅返回可加载行 */
  pullable_only?: boolean;
  /** false 时服务端扫到本页即止，不全表计数 */
  include_total?: boolean;
};
