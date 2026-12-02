import React from 'react';
import { Col, Row, Typography } from 'antd';
import { ProFormText } from '@ant-design/pro-components';
import { useTranslation } from 'react-i18next';
import type { SalesOrder } from '../../services/sales-order';
import {
  SALES_ORDER_CHANGE_HEADER_CUSTOMER_ORDER_NO_FIELD,
  resolveSourceCustomerOrderNo,
} from '../../utils/salesOrderChangeHeader';

export type SalesOrderChangeHeaderEditSectionProps = {
  sourceOrder: SalesOrder | null;
};

export const SalesOrderChangeHeaderEditSection: React.FC<SalesOrderChangeHeaderEditSectionProps> = ({
  sourceOrder,
}) => {
  const { t } = useTranslation();
  const beforeNo = resolveSourceCustomerOrderNo(sourceOrder);

  return (
    <div style={{ marginBottom: 20 }}>
      <Typography.Text strong style={{ display: 'block', marginBottom: 12 }}>
        {t('app.kuaizhizao.salesOrderChange.headerChangeTitle')}
      </Typography.Text>
      <Row gutter={16}>
        <Col span={8}>
          <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 4, fontSize: 12 }}>
            {t('app.kuaizhizao.salesOrderChange.headerCustomerOrderNoBefore')}
          </Typography.Text>
          <Typography.Text>{beforeNo || '—'}</Typography.Text>
        </Col>
        <Col span={16}>
          <ProFormText
            name={SALES_ORDER_CHANGE_HEADER_CUSTOMER_ORDER_NO_FIELD}
            label={t('app.kuaizhizao.salesOrderChange.headerCustomerOrderNoAfter')}
            fieldProps={{ maxLength: 100 }}
            placeholder={t('app.kuaizhizao.salesOrder.customerOrderNo')}
          />
        </Col>
      </Row>
    </div>
  );
};