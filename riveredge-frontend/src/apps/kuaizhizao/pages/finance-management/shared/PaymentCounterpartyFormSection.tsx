import React from 'react';
import { Col } from 'antd';
import { ProFormDependency, ProFormText } from '@ant-design/pro-components';
import { useTranslation } from 'react-i18next';
import { EMPLOYEE_ADVANCE_PAYMENT_METHOD } from '../../../utils/financeSharedOptions';
import { FinanceFormFieldGroup } from './FinanceFormFieldGroup';

const P = 'app.kuaicaiwu.payment';

/** 付款单「对方账户」分组；员工垫付时不展示 */
export function PaymentCounterpartyFormSection() {
  const { t } = useTranslation();
  return (
    <ProFormDependency name={['payment_method']}>
      {({ payment_method: method }) => {
        if (method === EMPLOYEE_ADVANCE_PAYMENT_METHOD) {
          return null;
        }
        return (
          <FinanceFormFieldGroup title={t(`${P}.counterpartySectionTitle`)}>
            <Col span={12}>
              <ProFormText name="counterparty_account_name" label={t(`${P}.counterpartyAccountName`)} />
            </Col>
            <Col span={12}>
              <ProFormText name="counterparty_bank_name" label={t(`${P}.counterpartyBankName`)} />
            </Col>
            <Col span={12}>
              <ProFormText name="counterparty_bank_account" label={t(`${P}.counterpartyBankAccount`)} />
            </Col>
          </FinanceFormFieldGroup>
        );
      }}
    </ProFormDependency>
  );
}
