import React from 'react';
import MiscVoucherListPage from '../shared/MiscVoucherListPage';
import { OTHER_EXPENSE_RESOURCE, otherExpenseService } from '../../../services/finance/other-expense';
import { KUAIZHIZAO_DOC_HOST } from '../../../../../utils/documentFormReferenceLoad';

const OTHER_EXPENSE_LIST_PATH = '/apps/kuaizhizao/finance-management/other-expenses';

const OtherExpensesPage: React.FC = () => (
  <MiscVoucherListPage
    listPath={OTHER_EXPENSE_LIST_PATH}
    formMenuNewTitleKey="app.kuaizhizao.menu.finance-management.other-expenses.new"
    formMenuEditTitleKey="app.kuaizhizao.menu.finance-management.other-expenses.edit"
    kind="expense"
    auditEntityType="other_expense"
    resource={OTHER_EXPENSE_RESOURCE}
    hostResource={KUAIZHIZAO_DOC_HOST.otherExpense}
    menuTitleKey="app.kuaicaiwu.menu.finance-management.other-expenses"
    i18nPrefix="app.kuaicaiwu.otherExpense"
    columnPersistenceId="apps.kuaizhizao.pages.finance-management.other-expenses.list-v4"
    service={otherExpenseService}
  />
);

export default OtherExpensesPage;
