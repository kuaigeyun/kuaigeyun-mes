import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { MultiTabListPageTemplate } from '../../../../../components/layout-templates';
import { assemblyOrderApi } from '../../../services/assembly-order';
import { getAssemblyOrderLifecycle } from '../../../utils/assemblyOrderLifecycle';
import { AssemblyDisassemblyOrdersPage } from '../shared/assemblyDisassemblyOrdersPage';
import { AssemblyTemplatesTab } from '../assembly-templates/AssemblyTemplatesTab';
import { ASSEMBLY_ORDER_LIST_PATH } from './assemblyOrderPaths';

const AssemblyOrdersPage: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const isFormPage =
    location.pathname.endsWith('/assembly-orders/new') ||
    /\/assembly-orders\/\d+\/edit$/.test(location.pathname);
  const [activeTabKey, setActiveTabKey] = useState('orders');

  const assemblyConfig = useMemo(
    () => ({
      headerTitle: t('app.kuaizhizao.assemblyOrder.headerTitle'),
      persistenceId: 'apps.kuaizhizao.pages.warehouse-management.assembly-orders-width-v5',
      createButtonText: t('app.kuaizhizao.assemblyOrder.createButton'),
      createModalTitle: t('app.kuaizhizao.assemblyOrder.createModalTitle'),
      detailTitlePrefix: t('app.kuaizhizao.assemblyOrder.detailTitlePrefix'),
      dateField: 'assembly_date',
      dateLabel: t('app.kuaizhizao.assemblyOrder.dateLabel'),
      actionNoun: t('app.kuaizhizao.assemblyOrder.actionNoun'),
      executeActionLabel: t('app.kuaizhizao.assemblyOrder.executeAction'),
      createSuccessText: t('app.kuaizhizao.assemblyOrder.createSuccess'),
      addItemSuccessText: t('app.kuaizhizao.assemblyOrder.addItemSuccess'),
      executeSuccessText: t('app.kuaizhizao.assemblyOrder.executeSuccess'),
      deleteSuccessNoun: t('app.kuaizhizao.assemblyOrder.deleteSuccessNoun'),
      quantityLabel: t('app.kuaizhizao.assemblyOrder.quantityLabel'),
      listEmptyText: t('app.kuaizhizao.assemblyOrder.listEmpty'),
      orderCodeLabel: t('app.kuaizhizao.assemblyOrder.orderCode'),
      itemDoneStatus: 'consumed',
      attachmentCategory: 'assembly_order_attachments',
      getLifecycle: getAssemblyOrderLifecycle,
      enableTemplateApply: true,
      stockConsumeKind: 'items' as const,
      customFieldTableName: 'apps_kuaizhizao_assembly_orders',
      listPath: ASSEMBLY_ORDER_LIST_PATH,
      routeSegment: 'assembly-orders',
      menuNewTitleKey: 'app.kuaizhizao.menu.warehouse-management.assembly-orders.new',
      menuEditTitleKey: 'app.kuaizhizao.menu.warehouse-management.assembly-orders.edit',
    }),
    [t],
  );

  if (isFormPage) {
    return <AssemblyDisassemblyOrdersPage api={assemblyOrderApi} config={assemblyConfig} />;
  }

  return (
    <MultiTabListPageTemplate
      activeTabKey={activeTabKey}
      onTabChange={setActiveTabKey}
      preserveMounted
      tabs={[
        {
          key: 'orders',
          label: t('app.kuaizhizao.menu.warehouse-management.assembly-orders'),
          children: <AssemblyDisassemblyOrdersPage api={assemblyOrderApi} config={assemblyConfig} />,
        },
        {
          key: 'templates',
          label: t('app.kuaizhizao.menu.warehouse-management.assembly-templates'),
          children: <AssemblyTemplatesTab />,
        },
      ]}
    />
  );
};

export default AssemblyOrdersPage;