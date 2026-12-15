/**
 * UniTabDetail 基本信息区：表格式两列字段表 + 印章 + 自定义字段（从销售订单详情页抽出）。
 * 字段顺序由传入的列定义决定（各单据先经 alignDescriptionColumns 排好序）。
 * 在 UniTabDetail 里用只需给列定义；关联抽屉等场景把单据数据 / 类型 / 自定义字段显式传入。
 */

import React from 'react';
import { Descriptions } from 'antd';
import type { DescriptionsProps } from 'antd';
import type { ProDescriptionsItemProps } from '@ant-design/pro-components';
import { useDetailDrawerDescriptionItems } from '../layout-templates/detailDrawerDescriptionItems';
import { CustomFieldsDetailSection, hasCustomFieldsDetailContent } from '../custom-fields';
import { UniTabDetailStamps } from './UniTabDetailStamps';
import { useOptionalUniTabDetail } from './UniTabDetailContext';
import type { CustomField } from '../../services/customField';
import './UniTabDetail.less';

const BASIC_COLUMN = 2;
const BASIC_LABEL_WIDTH = 132;

export function UniTabDetailBasic<T extends Record<string, any>>({
  columns,
  record: recordProp,
  documentType: documentTypeProp,
  customFields: customFieldsProp,
  customFieldValues: customFieldValuesProp,
  stamps,
  children,
}: {
  columns: ProDescriptionsItemProps<T>[];
  /** 当前单据数据；不传读 UniTabDetail 上下文 */
  record?: T | null;
  /** 单据类型（关联单号自动链接 / 时间字段按类型隐藏用到）；不传读上下文 */
  documentType?: string;
  customFields?: CustomField[];
  customFieldValues?: Record<string, unknown>;
  /**
   * 印章：不传时在 UniTabDetail 里出状态章、在抽屉等场景不出；
   * 传节点可加打印章 / 单据专属章；传 null 不出印章
   */
  stamps?: React.ReactNode;
  /** 字段表之后的单据专属区块（如收款计划） */
  children?: React.ReactNode;
}) {
  const detail = useOptionalUniTabDetail();
  const record = recordProp === undefined ? detail?.record : recordProp;
  const documentType = documentTypeProp ?? detail?.documentType;
  const customFields = customFieldsProp ?? detail?.customFields ?? [];
  const customFieldValues = customFieldValuesProp ?? detail?.customFieldValues ?? {};

  const items = useDetailDrawerDescriptionItems(
    columns,
    record as T | null,
    documentType || undefined,
  );

  // 三列排法里的「整行」(span 3) 在两列表里就是 span 2，超出列数的 span 会把行排乱
  const normalizedItems = items.map((item) =>
    item.span != null && typeof item.span === 'number' && item.span > BASIC_COLUMN
      ? { ...item, span: BASIC_COLUMN }
      : item,
  );

  const showCustomFields = hasCustomFieldsDetailContent(customFields, customFieldValues);
  const stampNode =
    stamps === undefined || stamps === true ? (detail ? <UniTabDetailStamps /> : null) : stamps;

  return (
    <div className="uni-tab-detail-basic">
      <Descriptions
        className="uni-tab-detail-basic-table"
        bordered
        size="small"
        column={BASIC_COLUMN}
        colon={false}
        styles={{ label: { width: BASIC_LABEL_WIDTH } }}
        items={normalizedItems as DescriptionsProps['items']}
      />
      {stampNode != null && stampNode !== false ? stampNode : null}
      {showCustomFields ? (
        <CustomFieldsDetailSection customFields={customFields} customFieldValues={customFieldValues} />
      ) : null}
      {children}
    </div>
  );
}
