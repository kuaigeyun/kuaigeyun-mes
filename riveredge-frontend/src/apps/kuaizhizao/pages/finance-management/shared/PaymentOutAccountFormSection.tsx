import React from 'react';
import { useTranslation } from 'react-i18next';
import { LedgerAccountFormFields } from '../../../components/LedgerAccountFormFields';
import type { BankAccount } from '../../../services/finance/bank-account';
import type { FinanceNoteDirection } from '../../../services/finance/note';
import { FinanceFormFieldGroup } from './FinanceFormFieldGroup';

const P = 'app.kuaicaiwu.payment';

type Props = {
  accounts: BankAccount[];
  acceptanceNoteDirection?: FinanceNoteDirection;
  partnerFieldName?: 'customer_id' | 'supplier_id';
};

/** 付款单「出款账户」分组：出账账户 + 出款账号备注（同一行） */
export function PaymentOutAccountFormSection({
  accounts,
  acceptanceNoteDirection,
  partnerFieldName = 'supplier_id',
}: Props) {
  const { t } = useTranslation();
  return (
    <FinanceFormFieldGroup title={t(`${P}.outAccountSectionTitle`)}>
      <LedgerAccountFormFields
        accounts={accounts}
        accountLabel={t(`${P}.outBankAccount`)}
        noteLabel={t(`${P}.outAccountNote`)}
        omitColProps
        parentProvidesRow
        rowNestedSpans={{ account: 12, note: 12 }}
        acceptanceNoteDirection={acceptanceNoteDirection}
        partnerFieldName={partnerFieldName}
      />
    </FinanceFormFieldGroup>
  );
}
