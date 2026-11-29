import React from 'react';
import MiscVoucherListPage from '../shared/MiscVoucherListPage';
import { OTHER_INCOME_RESOURCE, otherIncomeService } from '../../../services/finance/other-income';
import { KUAIZHIZAO_DOC_HOST } from '../../../../../utils/documentFormReferenceLoad';

const OTHER_INCOME_LIST_PATH = '/apps/kuaizhizao/finance-management/other-incomes';

const OtherIncomesPage: React.FC = () => (
  <MiscVoucherListPage
    listPath={OTHER_INCOME_LIST_PATH}
    formMenuNewTitleKey="app.kuaizhizao.menu.finance-management.other-incomes.new"
    formMenuEditTitleKey="app.kuaizhizao.menu.finance-management.other-incomes.edit"
    kind="income"
    auditEntityType="other_income"
    resource={OTHER_INCOME_RESOURCE}
    hostResource={KUAIZHIZAO_DOC_HOST.otherIncome}
    menuTitleKey="app.kuaicaiwu.menu.finance-management.other-incomes"
    i18nPrefix="app.kuaicaiwu.otherIncome"
    columnPersistenceId="apps.kuaizhizao.pages.finance-management.other-incomes.list-v3"
    service={otherIncomeService}
  />
);

export default OtherIncomesPage;
