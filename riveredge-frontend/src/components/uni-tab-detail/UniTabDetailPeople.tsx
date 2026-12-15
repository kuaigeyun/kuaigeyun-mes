/**
 * UniTabDetail 底部人员条：主栏标签页下方常驻的一行（业务员 / 制单人 / 审核人 / 更新人等），
 * 换标签仍可见。页面只传该单据确实有的人员字段，空人名显示占位符。
 */

import React from 'react';
import { Descriptions } from 'antd';
import { useTranslation } from 'react-i18next';
import { normalizeUserDisplayName } from '../../utils/userDisplay';
import type { UniTabDetailPerson } from './types';
import './UniTabDetail.less';

const PEOPLE_COLUMN = 4;

export function UniTabDetailPeople({ items }: { items: UniTabDetailPerson[] }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <div className="uni-tab-detail-people">
      <div className="uni-tab-detail-people-title">{t('components.uniTabDetail.groupPeople')}</div>
      <Descriptions
        column={Math.min(items.length, PEOPLE_COLUMN)}
        size="small"
        colon
        items={items.map((item) => ({
          key: item.key,
          label: item.label,
          children: item.value,
        }))}
      />
    </div>
  );
}

/** 人员名只显示姓名。空值显示占位符。 */
export function uniTabDetailPersonName(name?: string | null): string {
  const who = normalizeUserDisplayName(name);
  return who || '-';
}
