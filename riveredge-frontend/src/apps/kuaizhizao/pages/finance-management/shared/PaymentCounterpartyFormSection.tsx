import React from 'react';
import { ProFormDependency } from '@ant-design/pro-components';
import { useTranslation } from 'react-i18next';
import { hidesSupplierPayeeAccount } from '../../../utils/financeSharedOptions';
import { PartnerSupplierPayeeFormFields } from './PartnerSupplierPayeeFormFields';

const P = 'app.kuaicaiwu.payment';

/** 付款单对方收款账户（从供应商收款账户带出；预付抵扣/员工垫付不展示） */
export function PaymentCounterpartyFormSection() {
  const { t } = useTranslation();
  return (
    <ProFormDependency name={['payment_method']}>
      {({ payment_method: method }) => {
        if (hidesSupplierPayeeAccount(method)) {
          return null;
        }
        return (
          <PartnerSupplierPayeeFormFields
            supplierFieldName="supplier_id"
            accountNameField="counterparty_account_name"
            bankNameField="counterparty_bank_name"
            bankAccountField="counterparty_bank_account"
            labelAccountPick={t(`${P}.counterpartyAccountPick`)}
            labelAccountPickPlaceholder={t(`${P}.counterpartyAccountPickPlaceholder`)}
            labelAccountEmpty={t(`${P}.counterpartyAccountEmpty`)}
            labelAccountNeedSupplier={t(`${P}.counterpartyAccountNeedSupplier`)}
            labelAccountDefaultMark={t(`${P}.counterpartyAccountDefaultMark`)}
            labelAccountName={t(`${P}.counterpartyAccountName`)}
            labelBankName={t(`${P}.counterpartyBankName`)}
            labelBankAccount={t(`${P}.counterpartyBankAccount`)}
          />
        );
      }}
    </ProFormDependency>
  );
}
